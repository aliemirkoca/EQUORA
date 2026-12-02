"""Faz 3D — dMRV Karbon Tasarruf Sertifikası & Kriptografik Denetim Servisi (`src/api/carbon_certificate_service.py`).

Girdi:
    - `EquoraDataRepository` üzerinden doğrulanmış Faz 2B kurum bağışları
      (`donation_allocations` -> `CONFIRMED` / `DISPATCHED`).
    - `CustomerQrService` üzerinden teslim alınmış müşteri QR kurtarmaları
      (`qr_reservations` -> `PICKED_UP`).
    - PostgreSQL `equora_db` (erişilemezse `data/ui/carbon_certificates.json`).

Çıktı:
    - Çifte sayım korumalı (`UNIQUE (source_type, source_ref_id)`) resmi
      `EQ-CO2-{YIL}-{ŞUBE}-{SERİ}` karbon tasarruf sertifikaları.
    - Net Karbon Muhasebesi: `Net CO2e = Brüt Gıda LCA CO2e - Lojistik Taşıma CO2e`.
    - Kanonik `SHA-256` kriptografik bütünlük mührü ve canlı doğrulama (`/dogrula/{cert_no}`).
    - Denetçi (VVB / TSRS / GVK Md. 40/10) JSON ve CSV dışa aktarım paketleri.

Rol:
    - Sıfır ek ağır bağımlılıkla (yalnızca Python `hashlib` + `csv` + saf Polars)
      denetlenebilir, yeşil yıkama (greenwashing) korumalı dMRV sertifika çekirdeğini sağlar.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import threading
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from psycopg2.extras import RealDictCursor

from src.api.qr_service import CustomerQrService
from src.api.repository import EquoraDataRepository
from src.api.schemas import get_store_label
from src.ml_pipeline.esg_calculator import ESGReferenceConstants


METHODOLOGY_VERSION = "EQUORA-dMRV-v1.0 (ISO 14064-2 / GHG Scope 3)"
TRANSPORT_KG_CO2_PER_KM_STD = 0.18
TRANSPORT_KG_CO2_PER_KM_COLD = 0.22
DEFAULT_VCM_EUR_PER_TON = 20.00
EUR_TO_TL_RATE = 38.50
KG_PER_MEAL_REF = 0.45

LEGAL_DISCLAIMER_TR = (
    "Bu belge EQUORA dMRV sistemi tarafından GHG Protocol Scope 3, ISO 14064-2 ve "
    "Poore & Nemecek (2018) / FAO LCA katsayıları baz alınarak üretilmiş denetime hazır "
    "(audit-ready) karbon tasarrufu kanıtıdır. Gönüllü Karbon Piyasasında (VCM — "
    "Verra/Gold Standard) satılabilir kredi (VCU/VER) ihracı için akredite doğrulayıcı "
    "kuruluş (VVB) tesciline temel oluşturur."
)


CREATE_CARBON_CERTIFICATES_SQL = """
CREATE TABLE IF NOT EXISTS carbon_certificates (
    certificate_id          BIGSERIAL PRIMARY KEY,
    cert_no                 VARCHAR(40) UNIQUE NOT NULL,
    store_id                INT,
    issuer_org_label        VARCHAR(160) NOT NULL,
    period_start            DATE NOT NULL,
    period_end              DATE NOT NULL,
    included_donations_cnt  INT NOT NULL DEFAULT 0,
    included_qr_pickups_cnt INT NOT NULL DEFAULT 0,
    total_units_rescued     INT NOT NULL,
    total_food_kg           NUMERIC(12, 2) NOT NULL,
    total_meals_rescued     NUMERIC(12, 2) NOT NULL,
    gross_avoided_co2_kg    NUMERIC(12, 3) NOT NULL,
    transport_emissions_kg  NUMERIC(12, 3) NOT NULL,
    net_avoided_co2_kg      NUMERIC(12, 3) NOT NULL,
    net_avoided_co2_tons    NUMERIC(12, 6) NOT NULL,
    vcm_ref_price_eur_ton   NUMERIC(8, 2) NOT NULL DEFAULT 20.00,
    estimated_vcm_value_eur NUMERIC(12, 2) NOT NULL,
    estimated_vcm_value_tl  NUMERIC(12, 2) NOT NULL,
    equivalent_car_km       NUMERIC(12, 1) NOT NULL,
    equivalent_tree_years   NUMERIC(12, 1) NOT NULL,
    category_breakdown_json JSONB NOT NULL,
    recipient_orgs_json     JSONB NOT NULL,
    methodology_version     VARCHAR(64) NOT NULL DEFAULT 'EQUORA-dMRV-v1.0 (ISO 14064-2 / GHG Scope 3)',
    sha256_hash             VARCHAR(64) NOT NULL,
    status                  VARCHAR(24) NOT NULL DEFAULT 'ISSUED',
    issued_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS carbon_certificate_items (
    cert_item_id            BIGSERIAL PRIMARY KEY,
    cert_no                 VARCHAR(40) NOT NULL REFERENCES carbon_certificates(cert_no) ON DELETE CASCADE,
    source_type             VARCHAR(24) NOT NULL,
    source_ref_id           VARCHAR(96) NOT NULL,
    store_id                INT NOT NULL,
    category                VARCHAR(64) NOT NULL,
    item_label              VARCHAR(200) NOT NULL,
    recipient_label         VARCHAR(160) NOT NULL,
    quantity                INT NOT NULL,
    food_kg                 NUMERIC(10, 2) NOT NULL,
    gross_co2_kg            NUMERIC(12, 3) NOT NULL,
    transport_co2_kg        NUMERIC(12, 3) NOT NULL,
    net_co2_kg              NUMERIC(12, 3) NOT NULL,
    delivery_code           VARCHAR(40) NOT NULL,
    delivered_at            TIMESTAMPTZ NOT NULL,
    UNIQUE (source_type, source_ref_id)
);

CREATE INDEX IF NOT EXISTS idx_carbon_cert_store_issued
    ON carbon_certificates (store_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_carbon_cert_items_cert
    ON carbon_certificate_items (cert_no);
"""


def compute_certificate_hash(
    *,
    cert_no: str,
    store_id: int | None,
    methodology_version: str,
    net_avoided_co2_kg: float,
    items: list[dict[str, Any]],
) -> str:
    """Sertifika metaverisi ve kilitli kalemlerden deterministik SHA-256 mührü üretir."""
    canonical_items = sorted(
        [
            {
                "source_type": str(it["source_type"]),
                "source_ref_id": str(it["source_ref_id"]),
                "store_id": int(it["store_id"]),
                "quantity": int(it["quantity"]),
                "gross_co2_kg": round(float(it["gross_co2_kg"]), 3),
                "transport_co2_kg": round(float(it["transport_co2_kg"]), 3),
                "net_co2_kg": round(float(it["net_co2_kg"]), 3),
                "delivery_code": str(it["delivery_code"]),
            }
            for it in items
        ],
        key=lambda x: (x["source_type"], x["source_ref_id"]),
    )
    payload = {
        "cert_no": str(cert_no),
        "store_id": int(store_id) if store_id is not None else None,
        "methodology_version": str(methodology_version),
        "net_avoided_co2_kg": round(float(net_avoided_co2_kg), 3),
        "items": canonical_items,
    }
    canonical_str = json.dumps(
        payload,
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical_str.encode("utf-8")).hexdigest()


class CarbonCertificateService:
    """dMRV Karbon Tasarruf Sertifikası, Çifte Sayım Kilidi ve SHA-256 Doğrulama Servisi."""

    def __init__(
        self,
        repo: EquoraDataRepository,
        qr_service: CustomerQrService,
    ) -> None:
        self.repo = repo
        self.qr_service = qr_service
        self._lock = threading.Lock()
        self.esg = ESGReferenceConstants()
        self.local_certs_path = self.repo.ui_dir / "carbon_certificates.json"
        self._ensure_pg_tables()

    def _ensure_pg_tables(self) -> None:
        if self.repo.data_source != "postgres":
            return
        try:
            conn = self.repo._connect()
            try:
                with conn:
                    with conn.cursor() as cur:
                        cur.execute(CREATE_CARBON_CERTIFICATES_SQL)
            finally:
                conn.close()
        except Exception:
            pass

    # -------------------------------------------------------------------------
    # Kalıcılık Yardımcıları (PostgreSQL-First + JSON Fallback)
    # -------------------------------------------------------------------------
    def _load_local_store(self) -> dict[str, Any]:
        if not self.local_certs_path.exists():
            return {"certificates": [], "items": []}
        try:
            raw = json.loads(self.local_certs_path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                raw.setdefault("certificates", [])
                raw.setdefault("items", [])
                return raw
        except Exception:
            pass
        return {"certificates": [], "items": []}

    def _save_local_store(self, data: dict[str, Any]) -> None:
        self.local_certs_path.parent.mkdir(parents=True, exist_ok=True)
        self.local_certs_path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def _load_locked_source_keys(self) -> set[tuple[str, str]]:
        """Daha önce sertifikalanmış (source_type, source_ref_id) çiftlerini döndürür."""
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn.cursor() as cur:
                        cur.execute(CREATE_CARBON_CERTIFICATES_SQL)
                        cur.execute(
                            "SELECT source_type, source_ref_id FROM carbon_certificate_items;"
                        )
                        return {(str(r[0]), str(r[1])) for r in cur.fetchall()}
                finally:
                    conn.close()
            except Exception:
                pass

        with self._lock:
            store = self._load_local_store()
            return {
                (str(it["source_type"]), str(it["source_ref_id"]))
                for it in store.get("items", [])
            }

    def _row_to_cert_dict(self, r: dict[str, Any]) -> dict[str, Any]:
        cat_raw = r["category_breakdown_json"]
        if isinstance(cat_raw, str):
            cat_list = json.loads(cat_raw)
        elif isinstance(cat_raw, list):
            cat_list = cat_raw
        else:
            cat_list = []

        rec_raw = r["recipient_orgs_json"]
        if isinstance(rec_raw, str):
            rec_list = json.loads(rec_raw)
        elif isinstance(rec_raw, list):
            rec_list = rec_raw
        else:
            rec_list = []

        return {
            "certificate_id": int(r["certificate_id"]),
            "cert_no": str(r["cert_no"]),
            "store_id": int(r["store_id"]) if r["store_id"] is not None else None,
            "issuer_org_label": str(r["issuer_org_label"]),
            "period_start": str(r["period_start"]),
            "period_end": str(r["period_end"]),
            "included_donations_cnt": int(r["included_donations_cnt"]),
            "included_qr_pickups_cnt": int(r["included_qr_pickups_cnt"]),
            "total_units_rescued": int(r["total_units_rescued"]),
            "total_food_kg": round(float(r["total_food_kg"]), 2),
            "total_meals_rescued": round(float(r["total_meals_rescued"]), 2),
            "gross_avoided_co2_kg": round(float(r["gross_avoided_co2_kg"]), 3),
            "transport_emissions_kg": round(float(r["transport_emissions_kg"]), 3),
            "net_avoided_co2_kg": round(float(r["net_avoided_co2_kg"]), 3),
            "net_avoided_co2_tons": round(float(r["net_avoided_co2_tons"]), 6),
            "vcm_ref_price_eur_ton": round(float(r["vcm_ref_price_eur_ton"]), 2),
            "estimated_vcm_value_eur": round(float(r["estimated_vcm_value_eur"]), 2),
            "estimated_vcm_value_tl": round(float(r["estimated_vcm_value_tl"]), 2),
            "equivalent_car_km": round(float(r["equivalent_car_km"]), 1),
            "equivalent_tree_years": round(float(r["equivalent_tree_years"]), 1),
            "category_breakdown": cat_list,
            "recipient_orgs": rec_list,
            "methodology_version": str(r["methodology_version"]),
            "legal_disclaimer_tr": LEGAL_DISCLAIMER_TR,
            "sha256_hash": str(r["sha256_hash"]),
            "status": str(r["status"]),
            "issued_at": (
                r["issued_at"].isoformat()
                if hasattr(r["issued_at"], "isoformat")
                else str(r["issued_at"])
            ),
        }

    def _row_to_item_dict(self, r: dict[str, Any]) -> dict[str, Any]:
        return {
            "cert_item_id": int(r.get("cert_item_id", 0)),
            "cert_no": str(r["cert_no"]),
            "source_type": str(r["source_type"]),
            "source_ref_id": str(r["source_ref_id"]),
            "store_id": int(r["store_id"]),
            "category": str(r["category"]),
            "item_label": str(r["item_label"]),
            "recipient_label": str(r["recipient_label"]),
            "quantity": int(r["quantity"]),
            "food_kg": round(float(r["food_kg"]), 2),
            "gross_co2_kg": round(float(r["gross_co2_kg"]), 3),
            "transport_co2_kg": round(float(r["transport_co2_kg"]), 3),
            "net_co2_kg": round(float(r["net_co2_kg"]), 3),
            "delivery_code": str(r["delivery_code"]),
            "delivered_at": (
                r["delivered_at"].isoformat()
                if hasattr(r["delivered_at"], "isoformat")
                else str(r["delivered_at"])
            ),
        }

    def _load_all_certificates(self) -> list[dict[str, Any]]:
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(CREATE_CARBON_CERTIFICATES_SQL)
                        cur.execute(
                            """
                            SELECT
                                certificate_id, cert_no, store_id, issuer_org_label,
                                period_start::TEXT AS period_start,
                                period_end::TEXT AS period_end,
                                included_donations_cnt, included_qr_pickups_cnt,
                                total_units_rescued,
                                total_food_kg::DOUBLE PRECISION AS total_food_kg,
                                total_meals_rescued::DOUBLE PRECISION AS total_meals_rescued,
                                gross_avoided_co2_kg::DOUBLE PRECISION AS gross_avoided_co2_kg,
                                transport_emissions_kg::DOUBLE PRECISION AS transport_emissions_kg,
                                net_avoided_co2_kg::DOUBLE PRECISION AS net_avoided_co2_kg,
                                net_avoided_co2_tons::DOUBLE PRECISION AS net_avoided_co2_tons,
                                vcm_ref_price_eur_ton::DOUBLE PRECISION AS vcm_ref_price_eur_ton,
                                estimated_vcm_value_eur::DOUBLE PRECISION AS estimated_vcm_value_eur,
                                estimated_vcm_value_tl::DOUBLE PRECISION AS estimated_vcm_value_tl,
                                equivalent_car_km::DOUBLE PRECISION AS equivalent_car_km,
                                equivalent_tree_years::DOUBLE PRECISION AS equivalent_tree_years,
                                category_breakdown_json, recipient_orgs_json,
                                methodology_version, sha256_hash, status, issued_at
                            FROM carbon_certificates
                            ORDER BY issued_at DESC, certificate_id DESC;
                            """
                        )
                        return [self._row_to_cert_dict(dict(r)) for r in cur.fetchall()]
                finally:
                    conn.close()
            except Exception:
                pass

        with self._lock:
            store = self._load_local_store()
            certs = list(reversed(store.get("certificates", [])))
            for c in certs:
                c.setdefault("legal_disclaimer_tr", LEGAL_DISCLAIMER_TR)
            return certs

    def _load_items_for_cert(self, cert_no: str) -> list[dict[str, Any]]:
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(CREATE_CARBON_CERTIFICATES_SQL)
                        cur.execute(
                            """
                            SELECT
                                cert_item_id, cert_no, source_type, source_ref_id,
                                store_id, category, item_label, recipient_label,
                                quantity,
                                food_kg::DOUBLE PRECISION AS food_kg,
                                gross_co2_kg::DOUBLE PRECISION AS gross_co2_kg,
                                transport_co2_kg::DOUBLE PRECISION AS transport_co2_kg,
                                net_co2_kg::DOUBLE PRECISION AS net_co2_kg,
                                delivery_code, delivered_at
                            FROM carbon_certificate_items
                            WHERE cert_no = %s
                            ORDER BY source_type ASC, source_ref_id ASC;
                            """,
                            (cert_no,),
                        )
                        return [self._row_to_item_dict(dict(r)) for r in cur.fetchall()]
                finally:
                    conn.close()
            except Exception:
                pass

        with self._lock:
            store = self._load_local_store()
            items = [
                it
                for it in store.get("items", [])
                if str(it.get("cert_no")) == cert_no
            ]
            items.sort(key=lambda x: (str(x["source_type"]), str(x["source_ref_id"])))
            return items

    def _persist_certificate(
        self,
        cert: dict[str, Any],
        items: list[dict[str, Any]],
    ) -> dict[str, Any]:
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(CREATE_CARBON_CERTIFICATES_SQL)
                            cur.execute(
                                """
                                INSERT INTO carbon_certificates (
                                    cert_no, store_id, issuer_org_label,
                                    period_start, period_end,
                                    included_donations_cnt, included_qr_pickups_cnt,
                                    total_units_rescued, total_food_kg, total_meals_rescued,
                                    gross_avoided_co2_kg, transport_emissions_kg,
                                    net_avoided_co2_kg, net_avoided_co2_tons,
                                    vcm_ref_price_eur_ton, estimated_vcm_value_eur,
                                    estimated_vcm_value_tl, equivalent_car_km,
                                    equivalent_tree_years, category_breakdown_json,
                                    recipient_orgs_json, methodology_version,
                                    sha256_hash, status, issued_at
                                )
                                VALUES (
                                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                                    %s, %s, %s, %s, %s, %s, %s, %s, %s,
                                    %s::jsonb, %s::jsonb, %s, %s, %s, %s
                                )
                                RETURNING certificate_id;
                                """,
                                (
                                    cert["cert_no"],
                                    cert["store_id"],
                                    cert["issuer_org_label"],
                                    cert["period_start"],
                                    cert["period_end"],
                                    cert["included_donations_cnt"],
                                    cert["included_qr_pickups_cnt"],
                                    cert["total_units_rescued"],
                                    cert["total_food_kg"],
                                    cert["total_meals_rescued"],
                                    cert["gross_avoided_co2_kg"],
                                    cert["transport_emissions_kg"],
                                    cert["net_avoided_co2_kg"],
                                    cert["net_avoided_co2_tons"],
                                    cert["vcm_ref_price_eur_ton"],
                                    cert["estimated_vcm_value_eur"],
                                    cert["estimated_vcm_value_tl"],
                                    cert["equivalent_car_km"],
                                    cert["equivalent_tree_years"],
                                    json.dumps(cert["category_breakdown"], ensure_ascii=False),
                                    json.dumps(cert["recipient_orgs"], ensure_ascii=False),
                                    cert["methodology_version"],
                                    cert["sha256_hash"],
                                    cert["status"],
                                    cert["issued_at"],
                                ),
                            )
                            cert["certificate_id"] = int(cur.fetchone()[0])

                            for idx, it in enumerate(items, start=1):
                                cur.execute(
                                    """
                                    INSERT INTO carbon_certificate_items (
                                        cert_no, source_type, source_ref_id, store_id,
                                        category, item_label, recipient_label,
                                        quantity, food_kg, gross_co2_kg,
                                        transport_co2_kg, net_co2_kg,
                                        delivery_code, delivered_at
                                    )
                                    VALUES (
                                        %s, %s, %s, %s, %s, %s, %s,
                                        %s, %s, %s, %s, %s, %s, %s
                                    )
                                    RETURNING cert_item_id;
                                    """,
                                    (
                                        cert["cert_no"],
                                        it["source_type"],
                                        it["source_ref_id"],
                                        it["store_id"],
                                        it["category"],
                                        it["item_label"],
                                        it["recipient_label"],
                                        it["quantity"],
                                        it["food_kg"],
                                        it["gross_co2_kg"],
                                        it["transport_co2_kg"],
                                        it["net_co2_kg"],
                                        it["delivery_code"],
                                        it["delivered_at"],
                                    ),
                                )
                                it["cert_item_id"] = int(cur.fetchone()[0])
                    return {**cert, "items": items}
                finally:
                    conn.close()
            except Exception as exc:
                # UNIQUE constraint violation -> çifte sayım koruması
                if "unique" in str(exc).lower() or "duplicate key" in str(exc).lower():
                    raise HTTPException(
                        status_code=409,
                        detail="Seçili teslimatlardan biri daha önce başka bir karbon sertifikasında kilitlenmiş (Çifte Sayım Koruması).",
                    ) from exc

        # Yerel JSON fallback
        with self._lock:
            store = self._load_local_store()
            existing_keys = {
                (str(x["source_type"]), str(x["source_ref_id"]))
                for x in store["items"]
            }
            for it in items:
                k = (str(it["source_type"]), str(it["source_ref_id"]))
                if k in existing_keys:
                    raise HTTPException(
                        status_code=409,
                        detail="Seçili teslimatlardan biri daha önce başka bir karbon sertifikasında kilitlenmiş (Çifte Sayım Koruması).",
                    )
            cert["certificate_id"] = len(store["certificates"]) + 1
            next_item_id = len(store["items"]) + 1
            for it in items:
                it["cert_item_id"] = next_item_id
                next_item_id += 1
            store["certificates"].append(cert)
            store["items"].extend(items)
            self._save_local_store(store)
            return {**cert, "items": items}

    def delete_certificate(self, cert_no: str) -> bool:
        """Test temizliği için tekil sertifikayı ve kilitli kalemlerini siler."""
        code = cert_no.strip().upper()
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(
                                "DELETE FROM carbon_certificates WHERE cert_no = %s;",
                                (code,),
                            )
                            return cur.rowcount > 0
                finally:
                    conn.close()
            except Exception:
                pass

        with self._lock:
            store = self._load_local_store()
            before_c = len(store["certificates"])
            store["certificates"] = [
                c for c in store["certificates"] if str(c.get("cert_no")) != code
            ]
            store["items"] = [
                it for it in store["items"] if str(it.get("cert_no")) != code
            ]
            if len(store["certificates"]) != before_c:
                self._save_local_store(store)
                return True
            return False

    # -------------------------------------------------------------------------
    # Uygun (Kilitlenmemiş & Gerçekleşmiş) Teslimat Havuzu & Net CO2e Hesabı
    # -------------------------------------------------------------------------
    def _collect_eligible_items(
        self,
        *,
        store_id: int | None = None,
        include_donations: bool = True,
        include_customer_qr: bool = True,
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        """Henüz sertifikalanmamış onaylı/teslim edilmiş kayıtları ve Net CO2e dökümünü toplar."""
        locked_keys = self._load_locked_source_keys()
        now_iso = datetime.now(timezone.utc).isoformat()
        items: list[dict[str, Any]] = []

        donations_cnt = 0
        qr_cnt = 0
        total_meals = 0.0
        recipient_agg: dict[str, dict[str, Any]] = {}

        # 1) Faz 2B Kurum Bağışları (yalnızca CONFIRMED veya DISPATCHED)
        if include_donations:
            allocs = self.repo._load_donation_allocations()
            eligible_allocs: list[dict[str, Any]] = []
            for a in allocs:
                if str(a.get("status", "")).upper() not in ("CONFIRMED", "DISPATCHED"):
                    continue
                sid = int(a["store_id"])
                if store_id is not None and sid != int(store_id):
                    continue
                ref_id = f"{a['snapshot_date']}::{a['batch_id']}::{a['org_id']}"
                if ("INSTITUTION_DONATION", ref_id) in locked_keys:
                    continue
                eligible_allocs.append({**a, "_ref_id": ref_id})

            # Lojistik emisyon: aynı (store_id, org_id) rotası tek araç seferi olarak hesaplanır
            route_groups: dict[tuple[int, str], list[dict[str, Any]]] = {}
            for a in eligible_allocs:
                route_key = (int(a["store_id"]), str(a["org_id"]))
                route_groups.setdefault(route_key, []).append(a)

            for (_, _), grp in route_groups.items():
                any_cold = any(bool(x.get("requires_cold_chain")) for x in grp)
                dist_km = float(grp[0].get("distance_km") or 0.0)
                trip_co2 = round(
                    dist_km
                    * (
                        TRANSPORT_KG_CO2_PER_KM_COLD
                        if any_cold
                        else TRANSPORT_KG_CO2_PER_KM_STD
                    ),
                    3,
                )
                total_grp_kg = sum(max(0.01, float(x.get("estimated_kg") or 0.0)) for x in grp)
                allocated_transport_so_far = 0.0

                for idx, a in enumerate(grp):
                    food_kg = round(float(a.get("estimated_kg") or 0.0), 2)
                    gross_co2 = round(float(a.get("prevented_co2_kg") or 0.0), 3)
                    if idx == len(grp) - 1:
                        item_transport = round(
                            max(0.0, trip_co2 - allocated_transport_so_far), 3
                        )
                    else:
                        share = max(0.01, float(a.get("estimated_kg") or 0.0)) / total_grp_kg
                        item_transport = round(trip_co2 * share, 3)
                        allocated_transport_so_far = round(
                            allocated_transport_so_far + item_transport, 3
                        )
                    # Taşıma emisyonu brüt tasarrufu aşamaz (fiziksel alt sınır 0)
                    item_transport = min(item_transport, gross_co2)
                    net_co2 = round(gross_co2 - item_transport, 3)

                    org_name = str(a["org_name"])
                    pickup_code = str(a["pickup_code"])
                    delivered_at = str(a.get("confirmed_at") or now_iso)
                    meals = float(a.get("estimated_meals") or (food_kg / KG_PER_MEAL_REF))
                    total_meals += meals
                    donations_cnt += 1

                    items.append(
                        {
                            "cert_item_id": 0,
                            "cert_no": "",
                            "source_type": "INSTITUTION_DONATION",
                            "source_ref_id": a["_ref_id"],
                            "store_id": int(a["store_id"]),
                            "category": str(a["category"]),
                            "item_label": str(a["product_name"]),
                            "recipient_label": org_name,
                            "quantity": int(a["allocated_qty"]),
                            "food_kg": food_kg,
                            "gross_co2_kg": gross_co2,
                            "transport_co2_kg": item_transport,
                            "net_co2_kg": net_co2,
                            "delivery_code": pickup_code,
                            "delivered_at": delivered_at,
                        }
                    )

                    r_entry = recipient_agg.setdefault(
                        org_name,
                        {
                            "recipient_label": org_name,
                            "recipient_type": str(a.get("org_type") or "INSTITUTION"),
                            "district": str(a.get("org_district") or ""),
                            "units": 0,
                            "food_kg": 0.0,
                            "net_co2_kg": 0.0,
                            "delivery_codes": set(),
                        },
                    )
                    r_entry["units"] += int(a["allocated_qty"])
                    r_entry["food_kg"] += food_kg
                    r_entry["net_co2_kg"] += net_co2
                    r_entry["delivery_codes"].add(pickup_code)

        # 2) Faz 3C Müşteri QR Teslimatları (yalnızca PICKED_UP)
        if include_customer_qr:
            all_qr = self.qr_service._load_all_reservations()
            for r in all_qr:
                if str(r.get("status", "")).upper() != "PICKED_UP":
                    continue
                sid = int(r["store_id"])
                if store_id is not None and sid != int(store_id):
                    continue
                code = str(r["qr_code"])
                if ("CUSTOMER_QR", code) in locked_keys:
                    continue

                gross_co2 = round(float(r.get("co2_saved_kg") or 0.0), 3)
                qty = int(r["quantity"])
                summary_items = list(r.get("items_summary") or [])
                is_free_qr = code.startswith("EQ-FREE-") or float(
                    r.get("discounted_total_tl") or 0.0
                ) <= 0.0
                if str(r.get("reservation_type")) == "SURPRISE_BUNDLE":
                    cat = (
                        "Ücretsiz Dayanışma Kutusu"
                        if is_free_qr
                        else "Sürpriz Kurtarma Paketi"
                    )
                    food_kg = round(max(0.5, len(summary_items) * 0.55 * qty), 2)
                else:
                    cat = "Tekil Kurtarma Ürünü"
                    if summary_items and "(" in summary_items[0] and summary_items[0].endswith(")"):
                        cat = summary_items[0].rsplit("(", 1)[-1].rstrip(")").strip() or cat
                    food_kg = round(max(0.35, 0.55 * qty), 2)

                meals = food_kg / KG_PER_MEAL_REF
                total_meals += meals
                qr_cnt += 1
                delivered_at = str(r.get("redeemed_at") or r.get("created_at") or now_iso)
                recipient_label = "Anonim Müşteri (KVKK)"

                items.append(
                    {
                        "cert_item_id": 0,
                        "cert_no": "",
                        "source_type": "CUSTOMER_QR",
                        "source_ref_id": code,
                        "store_id": sid,
                        "category": cat,
                        "item_label": str(r["title"]),
                        "recipient_label": recipient_label,
                        "quantity": qty,
                        "food_kg": food_kg,
                        "gross_co2_kg": gross_co2,
                        "transport_co2_kg": 0.0,
                        "net_co2_kg": gross_co2,
                        "delivery_code": code,
                        "delivered_at": delivered_at,
                    }
                )

                r_entry = recipient_agg.setdefault(
                    recipient_label,
                    {
                        "recipient_label": recipient_label,
                        "recipient_type": "ANONYMOUS_CITIZEN",
                        "district": "Yerinde Teslim (KVKK)",
                        "units": 0,
                        "food_kg": 0.0,
                        "net_co2_kg": 0.0,
                        "delivery_codes": set(),
                    },
                )
                r_entry["units"] += qty
                r_entry["food_kg"] += food_kg
                r_entry["net_co2_kg"] += gross_co2
                r_entry["delivery_codes"].add(code)

        # Kategori kırılımı
        cat_agg: dict[str, dict[str, Any]] = {}
        for it in items:
            c = str(it["category"])
            ce = cat_agg.setdefault(
                c,
                {
                    "category": c,
                    "items_count": 0,
                    "units": 0,
                    "food_kg": 0.0,
                    "gross_co2_kg": 0.0,
                    "transport_co2_kg": 0.0,
                    "net_co2_kg": 0.0,
                },
            )
            ce["items_count"] += 1
            ce["units"] += int(it["quantity"])
            ce["food_kg"] += float(it["food_kg"])
            ce["gross_co2_kg"] += float(it["gross_co2_kg"])
            ce["transport_co2_kg"] += float(it["transport_co2_kg"])
            ce["net_co2_kg"] += float(it["net_co2_kg"])

        category_breakdown = sorted(
            [
                {
                    **v,
                    "food_kg": round(v["food_kg"], 2),
                    "gross_co2_kg": round(v["gross_co2_kg"], 3),
                    "transport_co2_kg": round(v["transport_co2_kg"], 3),
                    "net_co2_kg": round(v["net_co2_kg"], 3),
                }
                for v in cat_agg.values()
            ],
            key=lambda x: -x["net_co2_kg"],
        )

        recipient_orgs = sorted(
            [
                {
                    "recipient_label": v["recipient_label"],
                    "recipient_type": v["recipient_type"],
                    "district": v["district"],
                    "units": int(v["units"]),
                    "food_kg": round(v["food_kg"], 2),
                    "net_co2_kg": round(v["net_co2_kg"], 3),
                    "delivery_codes": sorted(v["delivery_codes"])[:10],
                }
                for v in recipient_agg.values()
            ],
            key=lambda x: -x["net_co2_kg"],
        )

        gross_kg = round(sum(float(it["gross_co2_kg"]) for it in items), 3)
        transport_kg = round(sum(float(it["transport_co2_kg"]) for it in items), 3)
        net_kg = round(gross_kg - transport_kg, 3)
        net_tons = round(net_kg / 1000.0, 6)

        agg_meta = {
            "included_donations_cnt": donations_cnt,
            "included_qr_pickups_cnt": qr_cnt,
            "total_units_rescued": sum(int(it["quantity"]) for it in items),
            "total_food_kg": round(sum(float(it["food_kg"]) for it in items), 2),
            "total_meals_rescued": round(total_meals, 2),
            "gross_avoided_co2_kg": gross_kg,
            "transport_emissions_kg": transport_kg,
            "net_avoided_co2_kg": net_kg,
            "net_avoided_co2_tons": net_tons,
            "category_breakdown": category_breakdown,
            "recipient_orgs": recipient_orgs,
        }
        return items, agg_meta

    def get_eligible_summary(
        self,
        store_id: int | None = None,
        vcm_price_eur_ton: float = DEFAULT_VCM_EUR_PER_TON,
    ) -> dict[str, Any]:
        """Henüz sertifikalanmamış uygun doğrulanmış teslimat havuzunu özetler."""
        items, meta = self._collect_eligible_items(
            store_id=store_id,
            include_donations=True,
            include_customer_qr=True,
        )
        all_certs = self._load_all_certificates()
        if store_id is not None:
            all_certs = [
                c
                for c in all_certs
                if c["store_id"] is None or int(c["store_id"]) == int(store_id)
            ]

        vcm_eur = round(meta["net_avoided_co2_tons"] * float(vcm_price_eur_ton), 2)
        vcm_tl = round(vcm_eur * EUR_TO_TL_RATE, 2)
        car_km = round(
            meta["net_avoided_co2_kg"] / self.esg.CAR_EMISSION_KG_CO2_PER_KM, 1
        )
        tree_yrs = round(
            meta["net_avoided_co2_kg"] / self.esg.TREE_ABSORPTION_KG_CO2_PER_YEAR, 1
        )

        # Henüz onaylanmamış PROPOSED bağış sayısını bilgilendirme amaçlı ekle
        unconfirmed_donations = sum(
            1
            for a in self.repo._load_donation_allocations()
            if str(a.get("status", "")).upper() == "PROPOSED"
            and (store_id is None or int(a["store_id"]) == int(store_id))
        )

        return {
            "data_source": self.repo.data_source,
            "store_id": store_id,
            "issuer_org_label": (
                get_store_label(store_id)
                if store_id is not None
                else "EQUORA Zincir (3 İstanbul Şubesi)"
            ),
            "eligible_items_count": len(items),
            "eligible_donations_cnt": meta["included_donations_cnt"],
            "eligible_qr_pickups_cnt": meta["included_qr_pickups_cnt"],
            "unconfirmed_proposed_donations_cnt": unconfirmed_donations,
            "already_certified_count": len(all_certs),
            "total_units_rescued": meta["total_units_rescued"],
            "total_food_kg": meta["total_food_kg"],
            "total_meals_rescued": meta["total_meals_rescued"],
            "gross_avoided_co2_kg": meta["gross_avoided_co2_kg"],
            "transport_emissions_kg": meta["transport_emissions_kg"],
            "net_avoided_co2_kg": meta["net_avoided_co2_kg"],
            "net_avoided_co2_tons": meta["net_avoided_co2_tons"],
            "vcm_ref_price_eur_ton": round(float(vcm_price_eur_ton), 2),
            "estimated_vcm_value_eur": vcm_eur,
            "estimated_vcm_value_tl": vcm_tl,
            "equivalent_car_km": car_km,
            "equivalent_tree_years": tree_yrs,
            "methodology_version": METHODOLOGY_VERSION,
        }

    def _next_cert_no(self, store_id: int | None) -> str:
        year = datetime.now(timezone.utc).year
        scope = f"S{int(store_id)}" if store_id is not None else "ALL"
        prefix = f"EQ-CO2-{year}-{scope}-"
        existing = self._load_all_certificates()
        max_seq = 0
        for c in existing:
            cno = str(c.get("cert_no", ""))
            if cno.startswith(prefix):
                tail = cno[len(prefix) :]
                if tail.isdigit():
                    max_seq = max(max_seq, int(tail))
        return f"{prefix}{max_seq + 1:04d}"

    def issue_certificate(
        self,
        *,
        store_id: int | None = None,
        include_donations: bool = True,
        include_customer_qr: bool = True,
        vcm_price_eur_ton: float = DEFAULT_VCM_EUR_PER_TON,
    ) -> dict[str, Any]:
        """Uygun doğrulanmış teslimatları kilitler ve kriptografik mühürlü dMRV sertifikası basar."""
        if not include_donations and not include_customer_qr:
            raise HTTPException(
                status_code=400,
                detail="En az bir teslimat kaynağı (Kurum Bağışları veya Müşteri QR) seçilmelidir.",
            )

        items, meta = self._collect_eligible_items(
            store_id=store_id,
            include_donations=include_donations,
            include_customer_qr=include_customer_qr,
        )
        if not items or meta["net_avoided_co2_kg"] <= 0:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Sertifika kesilecek yeni doğrulanmış teslimat bulunamadı. "
                    "Önce Bağış & Harita ekranından teslimat onaylayın veya tüm mevcut teslimatlar zaten sertifikalandı (Çifte Sayım Koruması)."
                ),
            )

        now_utc = datetime.now(timezone.utc)
        now_iso = now_utc.isoformat()
        cert_no = self._next_cert_no(store_id)

        # Dönem aralığını teslimat tarihlerinden çıkar
        dates = sorted(str(it["delivered_at"])[:10] for it in items if it.get("delivered_at"))
        period_start = dates[0] if dates else now_utc.date().isoformat()
        period_end = dates[-1] if dates else now_utc.date().isoformat()

        for it in items:
            it["cert_no"] = cert_no

        sha256_hash = compute_certificate_hash(
            cert_no=cert_no,
            store_id=store_id,
            methodology_version=METHODOLOGY_VERSION,
            net_avoided_co2_kg=meta["net_avoided_co2_kg"],
            items=items,
        )

        vcm_eur = round(meta["net_avoided_co2_tons"] * float(vcm_price_eur_ton), 2)
        vcm_tl = round(vcm_eur * EUR_TO_TL_RATE, 2)
        car_km = round(
            meta["net_avoided_co2_kg"] / self.esg.CAR_EMISSION_KG_CO2_PER_KM, 1
        )
        tree_yrs = round(
            meta["net_avoided_co2_kg"] / self.esg.TREE_ABSORPTION_KG_CO2_PER_YEAR, 1
        )

        issuer_label = (
            get_store_label(store_id)
            if store_id is not None
            else "EQUORA Zincir (3 İstanbul Şubesi)"
        )

        cert_record: dict[str, Any] = {
            "certificate_id": 0,
            "cert_no": cert_no,
            "store_id": store_id,
            "issuer_org_label": issuer_label,
            "period_start": period_start,
            "period_end": period_end,
            "included_donations_cnt": meta["included_donations_cnt"],
            "included_qr_pickups_cnt": meta["included_qr_pickups_cnt"],
            "total_units_rescued": meta["total_units_rescued"],
            "total_food_kg": meta["total_food_kg"],
            "total_meals_rescued": meta["total_meals_rescued"],
            "gross_avoided_co2_kg": meta["gross_avoided_co2_kg"],
            "transport_emissions_kg": meta["transport_emissions_kg"],
            "net_avoided_co2_kg": meta["net_avoided_co2_kg"],
            "net_avoided_co2_tons": meta["net_avoided_co2_tons"],
            "vcm_ref_price_eur_ton": round(float(vcm_price_eur_ton), 2),
            "estimated_vcm_value_eur": vcm_eur,
            "estimated_vcm_value_tl": vcm_tl,
            "equivalent_car_km": car_km,
            "equivalent_tree_years": tree_yrs,
            "category_breakdown": meta["category_breakdown"],
            "recipient_orgs": meta["recipient_orgs"],
            "methodology_version": METHODOLOGY_VERSION,
            "legal_disclaimer_tr": LEGAL_DISCLAIMER_TR,
            "sha256_hash": sha256_hash,
            "status": "ISSUED",
            "issued_at": now_iso,
        }
        return self._persist_certificate(cert_record, items)

    # -------------------------------------------------------------------------
    # Listeleme, Detay, Canlı SHA-256 Doğrulama & Denetçi Dışa Aktarımı
    # -------------------------------------------------------------------------
    def list_certificates(self, store_id: int | None = None) -> dict[str, Any]:
        certs = self._load_all_certificates()
        if store_id is not None:
            certs = [
                c
                for c in certs
                if c["store_id"] is None or int(c["store_id"]) == int(store_id)
            ]
        return {
            "data_source": self.repo.data_source,
            "total_count": len(certs),
            "total_net_co2_tons": round(
                sum(float(c["net_avoided_co2_tons"]) for c in certs), 4
            ),
            "total_vcm_value_eur": round(
                sum(float(c["estimated_vcm_value_eur"]) for c in certs), 2
            ),
            "items": certs,
        }

    def get_certificate_detail(self, cert_no: str) -> dict[str, Any]:
        code = cert_no.strip().upper()
        cert = next(
            (c for c in self._load_all_certificates() if str(c["cert_no"]).upper() == code),
            None,
        )
        if cert is None:
            raise HTTPException(
                status_code=404,
                detail=f"'{code}' seri numaralı karbon sertifikası bulunamadı.",
            )
        items = self._load_items_for_cert(cert["cert_no"])
        return {**cert, "items": items}

    def verify_certificate(self, cert_no: str) -> dict[str, Any]:
        """Herkese açık doğrulama: kayıtlı kalemlerden SHA-256'yı canlı yeniden hesaplar."""
        code = cert_no.strip().upper()
        cert = next(
            (c for c in self._load_all_certificates() if str(c["cert_no"]).upper() == code),
            None,
        )
        if cert is None:
            raise HTTPException(
                status_code=404,
                detail=f"'{code}' seri numaralı sertifika kayıt defterinde bulunamadı.",
            )

        items = self._load_items_for_cert(cert["cert_no"])
        recomputed = compute_certificate_hash(
            cert_no=cert["cert_no"],
            store_id=cert["store_id"],
            methodology_version=cert["methodology_version"],
            net_avoided_co2_kg=cert["net_avoided_co2_kg"],
            items=items,
        )
        integrity_ok = recomputed == cert["sha256_hash"]
        return {
            "found": True,
            "integrity_verified": integrity_ok,
            "recomputed_sha256": recomputed,
            "stored_sha256": cert["sha256_hash"],
            "verified_at": datetime.now(timezone.utc).isoformat(),
            "locked_items_count": len(items),
            "verification_message_tr": (
                "BELGE ORİJİNAL · Kriptografik SHA-256 bütünlüğü ve çifte sayım kilidi canlı olarak doğrulandı."
                if integrity_ok
                else "UYARI · Kriptografik bütünlük uyuşmazlığı tespit edildi!"
            ),
            "certificate": {**cert, "items": items},
        }

    def export_audit_json(self, cert_no: str) -> str:
        """Akredite denetçi (VVB) için eksiksiz JSON denetim paketi üretir."""
        verified = self.verify_certificate(cert_no)
        return json.dumps(verified, ensure_ascii=False, indent=2)

    def export_audit_csv(self, cert_no: str) -> str:
        """Denetçi ve muhasebe (GVK Md. 40/10 / TSRS) için UTF-8 BOM CSV paketi üretir."""
        detail = self.get_certificate_detail(cert_no)
        buf = io.StringIO()
        buf.write("\ufeff")
        fieldnames = [
            "cert_no",
            "source_type",
            "source_ref_id",
            "store_id",
            "category",
            "item_label",
            "recipient_label",
            "quantity",
            "food_kg",
            "gross_co2_kg",
            "transport_co2_kg",
            "net_co2_kg",
            "delivery_code",
            "delivered_at",
            "sha256_hash",
        ]
        writer = csv.DictWriter(buf, fieldnames=fieldnames)
        writer.writeheader()
        for it in detail["items"]:
            writer.writerow(
                {
                    "cert_no": detail["cert_no"],
                    "source_type": it["source_type"],
                    "source_ref_id": it["source_ref_id"],
                    "store_id": it["store_id"],
                    "category": it["category"],
                    "item_label": it["item_label"],
                    "recipient_label": it["recipient_label"],
                    "quantity": it["quantity"],
                    "food_kg": it["food_kg"],
                    "gross_co2_kg": it["gross_co2_kg"],
                    "transport_co2_kg": it["transport_co2_kg"],
                    "net_co2_kg": it["net_co2_kg"],
                    "delivery_code": it["delivery_code"],
                    "delivered_at": it["delivered_at"],
                    "sha256_hash": detail["sha256_hash"],
                }
            )
        return buf.getvalue()
