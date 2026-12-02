"""Faz 3C — Canlı Müşteri Kurtarma Kataloğu & İki Taraflı Anonim QR Servisi (`src/api/qr_service.py`).

Girdi:
    - `EquoraDataRepository` üzerinden canlı `rl_discount_recommendations`
      ve Faz 2B `donation_allocations` kayıtları.
    - PostgreSQL `equora_db` (erişilemezse `data/ui/qr_reservations.json`).

Çıktı:
    - Mağaza bazlı dinamik **Sürpriz Kurtarma Paketleri** ve **Tekil RL İndirimli Ürünler**
      kataloğu (aktif rezervasyonlar canlı stoktan anlık düşülür).
    - KVKK uyumlu anonim QR rezervasyon (`EQ-RES-S{store}-{HEX4}`), iptal,
      birleşik kasiyer sorgulama (`EQ-RES-...` + Faz 2B `EQ-S...`) ve çift-okutma
      korumalı (`409 Conflict`) teslimat tamamlama akışı.

Rol:
    - Sıfır mock veri ve sıfır kişisel veri (PII) ile tüketici (`/musteri`) ve
      market kasiyeri (`/market`) arasındaki iki taraflı kurtarma döngüsünü kapatır.
    - Sıfır Pandas (saf Polars).
"""

from __future__ import annotations

import json
import secrets
import threading
from datetime import datetime, timezone
from typing import Any

import polars as pl
import psycopg2
from fastapi import HTTPException
from psycopg2.extras import RealDictCursor

from src.api.repository import EquoraDataRepository
from src.api.schemas import (
    CreateReservationRequest,
    get_store_label,
)
from src.ml_pipeline.esg_calculator import CO2ImpactCalculator


CREATE_QR_RESERVATIONS_SQL = """
CREATE TABLE IF NOT EXISTS qr_reservations (
    reservation_id      BIGSERIAL PRIMARY KEY,
    qr_code             VARCHAR(40) UNIQUE NOT NULL,
    reservation_type    VARCHAR(24) NOT NULL,
    store_id            INT NOT NULL,
    item_ref_id         VARCHAR(96) NOT NULL,
    title               VARCHAR(160) NOT NULL,
    items_summary_json  JSONB NOT NULL,
    quantity            INT NOT NULL CHECK (quantity > 0),
    original_total_tl   NUMERIC(10, 2) NOT NULL,
    discounted_total_tl NUMERIC(10, 2) NOT NULL,
    savings_tl          NUMERIC(10, 2) NOT NULL,
    co2_saved_kg        NUMERIC(10, 3) NOT NULL,
    pickup_window       VARCHAR(64) NOT NULL,
    status              VARCHAR(24) NOT NULL DEFAULT 'RESERVED',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    redeemed_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_qr_res_store_status
    ON qr_reservations (store_id, status, created_at DESC);
"""

BUNDLE_THEMES: tuple[dict[str, Any], ...] = (
    {
        "theme_key": "BAKERY_PRODUCE",
        "title_suffix": "Taze Fırın & Manav Kurtarma Kutusu",
        "description_tr": "Gün sonu taze fırın ürünleri ile seçilmiş manav ürünlerinden oluşan bereketli kurtarma kutusu.",
        "categories": ("Fırın & Unlu Mamul", "Meyve & Sebze"),
        "target_discount_rate": 0.40,
        "pickup_window": "Bugün 18:00 – 21:30",
        "badge": "En Popüler",
    },
    {
        "theme_key": "DAIRY_DELI",
        "title_suffix": "Kahvaltılık & Süt Ürünleri Sepeti",
        "description_tr": "Soğuk zincirde korunan süt, yoğurt, peynir ve şarküteri ürünlerinden oluşan günlük kahvaltılık sepeti.",
        "categories": ("Süt & Süt Ürünleri", "Şarküteri"),
        "target_discount_rate": 0.35,
        "pickup_window": "Bugün 18:00 – 21:00",
        "badge": "+4°C Soğuk Zincir",
    },
    {
        "theme_key": "CHEF_EVENING",
        "title_suffix": "Şefin Akşam Kurtarma Paketi",
        "description_tr": "Akşam sofrasına hazır taze et, piliç ve pratik hazır gıda ürünlerinden seçilen yüksek karbon tasarruflu paket.",
        "categories": ("Et & Tavuk", "Hazır Gıda"),
        "target_discount_rate": 0.35,
        "pickup_window": "Bugün 17:30 – 20:30",
        "badge": "Yüksek CO₂ Tasarrufu",
    },
)

STORE_SHORT_DISTRICT: dict[int, str] = {
    1: "Kadıköy",
    2: "Beşiktaş",
    3: "Üsküdar",
}


class CustomerQrService:
    """Canlı RL indirim stoklarından sürpriz paket derleyen ve iki taraflı QR yöneten servis."""

    def __init__(self, repo: EquoraDataRepository) -> None:
        self.repo = repo
        self._lock = threading.Lock()
        self.local_reservations_path = self.repo.ui_dir / "qr_reservations.json"
        self.co2_calc = CO2ImpactCalculator()
        self._ensure_pg_table()

    def _ensure_pg_table(self) -> None:
        if self.repo.data_source != "postgres":
            return
        try:
            conn = self.repo._connect()
            try:
                with conn:
                    with conn.cursor() as cur:
                        cur.execute(CREATE_QR_RESERVATIONS_SQL)
            finally:
                conn.close()
        except Exception:
            pass

    # -------------------------------------------------------------------------
    # Kalıcılık Yardımcıları (PostgreSQL-First + JSON Fallback)
    # -------------------------------------------------------------------------
    def _load_all_reservations(self) -> list[dict[str, Any]]:
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(CREATE_QR_RESERVATIONS_SQL)
                        cur.execute(
                            """
                            SELECT
                                reservation_id, qr_code, reservation_type, store_id,
                                item_ref_id, title, items_summary_json, quantity,
                                original_total_tl::DOUBLE PRECISION AS original_total_tl,
                                discounted_total_tl::DOUBLE PRECISION AS discounted_total_tl,
                                savings_tl::DOUBLE PRECISION AS savings_tl,
                                co2_saved_kg::DOUBLE PRECISION AS co2_saved_kg,
                                pickup_window, status, created_at, redeemed_at
                            FROM qr_reservations
                            ORDER BY created_at DESC, reservation_id DESC;
                            """
                        )
                        rows = cur.fetchall()
                    out: list[dict[str, Any]] = []
                    for r in rows:
                        items_raw = r["items_summary_json"]
                        if isinstance(items_raw, str):
                            items_list = json.loads(items_raw)
                        elif isinstance(items_raw, list):
                            items_list = items_raw
                        else:
                            items_list = []
                        out.append(
                            {
                                "reservation_id": int(r["reservation_id"]),
                                "qr_code": str(r["qr_code"]),
                                "reservation_type": str(r["reservation_type"]),
                                "store_id": int(r["store_id"]),
                                "store_label": get_store_label(int(r["store_id"])),
                                "item_ref_id": str(r["item_ref_id"]),
                                "title": str(r["title"]),
                                "items_summary": [str(x) for x in items_list],
                                "quantity": int(r["quantity"]),
                                "original_total_tl": round(float(r["original_total_tl"]), 2),
                                "discounted_total_tl": round(float(r["discounted_total_tl"]), 2),
                                "savings_tl": round(float(r["savings_tl"]), 2),
                                "co2_saved_kg": round(float(r["co2_saved_kg"]), 3),
                                "pickup_window": str(r["pickup_window"]),
                                "status": str(r["status"]),
                                "created_at": r["created_at"].isoformat() if r["created_at"] else "",
                                "redeemed_at": r["redeemed_at"].isoformat() if r["redeemed_at"] else None,
                            }
                        )
                    return out
                finally:
                    conn.close()
            except Exception:
                pass

        with self._lock:
            if not self.local_reservations_path.exists():
                return []
            try:
                raw = json.loads(self.local_reservations_path.read_text(encoding="utf-8"))
                return list(reversed(raw))
            except Exception:
                return []

    def _save_local_reservations(self, rows_asc: list[dict[str, Any]]) -> None:
        self.local_reservations_path.write_text(
            json.dumps(rows_asc, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def _insert_reservation(self, record: dict[str, Any]) -> dict[str, Any]:
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(CREATE_QR_RESERVATIONS_SQL)
                            cur.execute(
                                """
                                INSERT INTO qr_reservations (
                                    qr_code, reservation_type, store_id, item_ref_id,
                                    title, items_summary_json, quantity,
                                    original_total_tl, discounted_total_tl, savings_tl,
                                    co2_saved_kg, pickup_window, status, created_at
                                )
                                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s, %s, %s, %s)
                                RETURNING reservation_id;
                                """,
                                (
                                    record["qr_code"],
                                    record["reservation_type"],
                                    record["store_id"],
                                    record["item_ref_id"],
                                    record["title"],
                                    json.dumps(record["items_summary"], ensure_ascii=False),
                                    record["quantity"],
                                    record["original_total_tl"],
                                    record["discounted_total_tl"],
                                    record["savings_tl"],
                                    record["co2_saved_kg"],
                                    record["pickup_window"],
                                    record["status"],
                                    record["created_at"],
                                ),
                            )
                            new_id = int(cur.fetchone()[0])
                    record["reservation_id"] = new_id
                    return record
                finally:
                    conn.close()
            except Exception:
                pass

        with self._lock:
            existing: list[dict[str, Any]] = []
            if self.local_reservations_path.exists():
                try:
                    existing = json.loads(
                        self.local_reservations_path.read_text(encoding="utf-8")
                    )
                except Exception:
                    existing = []
            record["reservation_id"] = len(existing) + 1
            existing.append(record)
            self._save_local_reservations(existing)
            return record

    def _update_reservation_status(
        self,
        qr_code: str,
        new_status: str,
        redeemed_at: str | None = None,
    ) -> dict[str, Any] | None:
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(
                                """
                                UPDATE qr_reservations
                                SET status = %s,
                                    redeemed_at = COALESCE(%s, redeemed_at)
                                WHERE qr_code = %s;
                                """,
                                (new_status, redeemed_at, qr_code),
                            )
                finally:
                    conn.close()
                for r in self._load_all_reservations():
                    if r["qr_code"] == qr_code:
                        return r
                return None
            except Exception:
                pass

        with self._lock:
            if not self.local_reservations_path.exists():
                return None
            rows = json.loads(self.local_reservations_path.read_text(encoding="utf-8"))
            updated = None
            for r in rows:
                if r["qr_code"] == qr_code:
                    r["status"] = new_status
                    if redeemed_at is not None:
                        r["redeemed_at"] = redeemed_at
                    updated = r
                    break
            if updated is not None:
                self._save_local_reservations(rows)
            return updated

    def delete_reservation(self, qr_code: str) -> bool:
        """Test temizliği için tekil rezervasyon kaydını siler."""
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(
                                "DELETE FROM qr_reservations WHERE qr_code = %s;",
                                (qr_code,),
                            )
                            return cur.rowcount > 0
                finally:
                    conn.close()
            except Exception:
                pass

        with self._lock:
            if not self.local_reservations_path.exists():
                return False
            rows = json.loads(self.local_reservations_path.read_text(encoding="utf-8"))
            kept = [r for r in rows if r.get("qr_code") != qr_code]
            if len(kept) != len(rows):
                self._save_local_reservations(kept)
                return True
            return False

    # -------------------------------------------------------------------------
    # Canlı Sürpriz Paketler & Tekil RL İndirimli Ürünler
    # -------------------------------------------------------------------------
    def _load_enriched_live_batches(self) -> list[dict[str, Any]]:
        """Canlı RL önerilerini birim CO2 bilgisiyle zenginleştirir (sıfır Pandas)."""
        raw_rows = self.repo._fetch_raw_risk_rows()
        if not raw_rows:
            return []
        df = pl.DataFrame(raw_rows)
        df = self.co2_calc.add_co2_columns(
            df.with_columns(pl.lit(1.0).alias("_one")),
            qty_col="_one",
            output_col="unit_co2_kg",
        ).drop("_one")
        return [dict(r) for r in df.iter_rows(named=True)]

    def _reserved_counts_by_ref(self) -> dict[tuple[str, str], int]:
        """Aktif (RESERVED veya PICKED_UP) rezervasyon adetlerini (type, ref_id) bazında toplar."""
        counts: dict[tuple[str, str], int] = {}
        for r in self._load_all_reservations():
            if r["status"] in ("RESERVED", "PICKED_UP"):
                key = (r["reservation_type"], r["item_ref_id"])
                counts[key] = counts.get(key, 0) + int(r["quantity"])
        return counts

    def build_surprise_bundles(
        self,
        live_rows: list[dict[str, Any]],
        reserved_map: dict[tuple[str, str], int],
        store_id: int | None = None,
    ) -> list[dict[str, Any]]:
        """Her şube için canlı riskli/indirimli partilerden 3 temalı Sürpriz Kurtarma Paketi üretir."""
        bundles: list[dict[str, Any]] = []
        store_ids = [int(store_id)] if store_id is not None else [1, 2, 3]

        for sid in store_ids:
            district = STORE_SHORT_DISTRICT.get(sid, f"Şube {sid}")
            store_rows = [
                r
                for r in live_rows
                if int(r["store_id"]) == sid and int(r["remaining_qty"]) >= 2
            ]

            for theme in BUNDLE_THEMES:
                cats = set(theme["categories"])
                # Öncelik: RL indirim önerili veya yüksek riskli (p >= 0.54) partiler
                cands = [
                    r
                    for r in store_rows
                    if str(r["category"]) in cats
                    and (
                        float(r["recommended_discount_rate"]) > 0
                        or float(r["waste_probability"]) >= 0.54
                    )
                ]
                if not cands:
                    cands = [r for r in store_rows if str(r["category"]) in cats]
                if not cands:
                    continue

                cands.sort(
                    key=lambda x: (
                        -float(x["recommended_discount_rate"]),
                        -float(x["waste_probability"]),
                        int(x["days_to_expiry"]),
                    )
                )
                picked = cands[:4]
                bundle_id = f"BUNDLE-S{sid}-{theme['theme_key']}"

                # Paket başına her seçili üründen 1 adet içeren gerçek sepet değeri
                orig_price = round(sum(float(x["unit_price"]) for x in picked), 2)
                rl_avg_disc = sum(float(x["recommended_discount_rate"]) for x in picked) / len(picked)
                # Sürpriz kutu tüketici avantajı: en az tema hedef indirimi (%35-%40) veya RL + %15
                eff_disc = min(0.50, max(float(theme["target_discount_rate"]), rl_avg_disc + 0.15))
                disc_price = round(orig_price * (1.0 - eff_disc), 2)
                savings = round(orig_price - disc_price, 2)
                co2_kg = round(sum(float(x.get("unit_co2_kg") or 0.0) for x in picked), 2)

                # Kutu kapasitesi: seçilen partilerin en dar stoğundan türetilir (en fazla 12 kutu)
                min_rem = min(int(x["remaining_qty"]) for x in picked)
                total_boxes = max(3, min(12, min_rem // 2))
                used_boxes = reserved_map.get(("SURPRISE_BUNDLE", bundle_id), 0)
                avail_boxes = max(0, total_boxes - used_boxes)

                bundles.append(
                    {
                        "bundle_id": bundle_id,
                        "theme_key": theme["theme_key"],
                        "store_id": sid,
                        "store_label": get_store_label(sid),
                        "district": district,
                        "title": f"{district} · {theme['title_suffix']}",
                        "description_tr": theme["description_tr"],
                        "categories": list(theme["categories"]),
                        "items_summary": [str(x["product_name"]) for x in picked],
                        "original_price_tl": orig_price,
                        "discounted_price_tl": disc_price,
                        "discount_pct": int(round(eff_disc * 100)),
                        "savings_tl": savings,
                        "co2_saved_kg": co2_kg,
                        "total_boxes": total_boxes,
                        "available_boxes": avail_boxes,
                        "pickup_window": theme["pickup_window"],
                        "badge": theme["badge"],
                        "requires_cold_chain": theme["theme_key"] != "BAKERY_PRODUCE",
                        "is_free": False,
                    }
                )

            # Bağış havuzundan bireysel dayanışma için ayrılan küçük pay (%10 / şube başı 2–4 ücretsiz kutu)
            urgent_cands = [
                r
                for r in store_rows
                if int(r["days_to_expiry"]) <= 1
                or str(r.get("action_status") or "") == "DONATION_PRIORITY"
                or float(r.get("expected_residual_qty") or 0.0) >= 2.0
            ]
            if not urgent_cands:
                urgent_cands = list(store_rows)
            if urgent_cands:
                urgent_cands.sort(
                    key=lambda x: (
                        int(x["days_to_expiry"]),
                        -float(x.get("expected_residual_qty") or 0.0),
                        -float(x["waste_probability"]),
                    )
                )
                picked_free = urgent_cands[:3]
                free_bundle_id = f"FREE-S{sid}-SOLIDARITY"
                orig_free = round(sum(float(x["unit_price"]) for x in picked_free), 2)
                co2_free = round(
                    sum(float(x.get("unit_co2_kg") or 0.0) for x in picked_free), 2
                )
                residual_pool = sum(
                    max(1, int(round(float(x.get("expected_residual_qty") or 1.0))))
                    for x in urgent_cands
                )
                # Kurumsal bağışı aksatmadan havuzun küçük bir dayanışma payı (2–4 kutu/şube)
                total_free_boxes = max(2, min(4, max(2, residual_pool // 40)))
                used_free = reserved_map.get(("SURPRISE_BUNDLE", free_bundle_id), 0)
                avail_free = max(0, total_free_boxes - used_free)
                free_cats = sorted({str(x["category"]) for x in picked_free})
                cold_needed = any(
                    c in ("Et & Tavuk", "Süt & Süt Ürünleri", "Şarküteri", "Hazır Gıda")
                    for c in free_cats
                )
                bundles.append(
                    {
                        "bundle_id": free_bundle_id,
                        "theme_key": "FREE_SOLIDARITY",
                        "store_id": sid,
                        "store_label": get_store_label(sid),
                        "district": district,
                        "title": f"{district} · Ücretsiz Dayanışma Kutusu",
                        "description_tr": (
                            "Bağış havuzundan bireysel dayanışma için ayrılan son saat kurtarma kutusu. "
                            "Kimlik veya telefon gerekmeden anonim QR ile ₺0 olarak teslim alınır."
                        ),
                        "categories": free_cats,
                        "items_summary": [str(x["product_name"]) for x in picked_free],
                        "original_price_tl": orig_free,
                        "discounted_price_tl": 0.0,
                        "discount_pct": 100,
                        "savings_tl": orig_free,
                        "co2_saved_kg": co2_free,
                        "total_boxes": total_free_boxes,
                        "available_boxes": avail_free,
                        "pickup_window": "Bugün 19:30 – 21:30 (Son Saat)",
                        "badge": "Ücretsiz Dayanışma · ₺0",
                        "requires_cold_chain": cold_needed,
                        "is_free": True,
                    }
                )

        bundles.sort(
            key=lambda b: (
                0 if b.get("is_free") else 1,
                -b["available_boxes"],
                -b["discount_pct"],
                b["store_id"],
            )
        )
        return bundles

    def build_single_items(
        self,
        live_rows: list[dict[str, Any]],
        reserved_map: dict[tuple[str, str], int],
        store_id: int | None = None,
        category: str | None = None,
    ) -> list[dict[str, Any]]:
        """Canlı RL indirimli tekil ürünleri (rezerve adetler düşülmüş) listeler."""
        items: list[dict[str, Any]] = []
        for r in live_rows:
            rate = float(r["recommended_discount_rate"] or 0.0)
            if rate <= 0.0:
                continue
            sid = int(r["store_id"])
            cat = str(r["category"])
            if store_id is not None and sid != int(store_id):
                continue
            if category and category != "ALL" and cat != category:
                continue

            bid = str(r["batch_id"])
            rem_qty = int(r["remaining_qty"])
            used = reserved_map.get(("SINGLE_ITEM", bid), 0)
            avail_qty = max(0, rem_qty - used)

            orig_price = round(float(r["unit_price"]), 2)
            disc_price = round(orig_price * (1.0 - rate), 2)
            unit_co2 = round(float(r.get("unit_co2_kg") or 0.0), 3)

            items.append(
                {
                    "batch_id": bid,
                    "store_id": sid,
                    "store_label": get_store_label(sid),
                    "district": STORE_SHORT_DISTRICT.get(sid, f"Şube {sid}"),
                    "product_id": int(r["product_id"]),
                    "product_name": str(r["product_name"]),
                    "category": cat,
                    "days_to_expiry": int(r["days_to_expiry"]),
                    "expiry_date": str(r["expiry_date"]),
                    "original_price_tl": orig_price,
                    "discounted_price_tl": disc_price,
                    "discount_pct": int(round(rate * 100)),
                    "savings_tl": round(orig_price - disc_price, 2),
                    "unit_co2_kg": unit_co2,
                    "available_qty": avail_qty,
                    "pickup_window": "Bugün 17:30 – 21:30",
                    "requires_cold_chain": cat
                    in ("Et & Tavuk", "Süt & Süt Ürünleri", "Şarküteri", "Hazır Gıda"),
                }
            )

        items.sort(key=lambda x: (-x["discount_pct"], x["days_to_expiry"], -x["available_qty"]))
        return items

    def get_customer_catalog(
        self,
        store_id: int | None = None,
        category: str | None = None,
    ) -> dict[str, Any]:
        """Anasayfa (/) ve Müşteri (/musteri) ekranları için canlı kurtarma kataloğu."""
        live_rows = self._load_enriched_live_batches()
        reserved_map = self._reserved_counts_by_ref()
        bundles = self.build_surprise_bundles(live_rows, reserved_map, store_id=store_id)
        if category and category != "ALL":
            bundles = [b for b in bundles if category in b["categories"]]
        single_items = self.build_single_items(
            live_rows, reserved_map, store_id=store_id, category=category
        )

        # Ekosistem vitrin sayaçları
        don_summary = self.repo.get_donation_preview_summary(store_id=store_id)
        all_categories = sorted({str(r["category"]) for r in live_rows})
        snapshot_date = str(live_rows[0]["snapshot_date"]) if live_rows else None
        all_res = self._load_all_reservations()
        active_res_count = sum(1 for r in all_res if r["status"] == "RESERVED")

        total_bundle_boxes = sum(int(b["available_boxes"]) for b in bundles)
        total_free_boxes = sum(
            int(b["available_boxes"]) for b in bundles if bool(b.get("is_free"))
        )
        total_single_units = sum(int(i["available_qty"]) for i in single_items)
        preventable_co2 = round(
            sum(b["available_boxes"] * b["co2_saved_kg"] for b in bundles)
            + sum(i["available_qty"] * i["unit_co2_kg"] for i in single_items),
            1,
        )

        return {
            "data_source": self.repo.data_source,
            "snapshot_date": snapshot_date,
            "categories": all_categories,
            "summary": {
                "active_bundle_types": len(bundles),
                "available_surprise_boxes": total_bundle_boxes,
                "available_free_boxes": total_free_boxes,
                "discounted_single_products": len(single_items),
                "available_single_units": total_single_units,
                "preventable_co2_kg": preventable_co2,
                "matched_aid_orgs": int(don_summary.get("matched_org_count", 0)),
                "active_reservations": active_res_count,
            },
            "bundles": bundles,
            "single_items": single_items,
        }

    # -------------------------------------------------------------------------
    # Rezervasyon Oluşturma & İptal
    # -------------------------------------------------------------------------
    def _generate_unique_qr_code(self, store_id: int, is_free: bool = False) -> str:
        prefix = "EQ-FREE" if is_free else "EQ-RES"
        existing_codes = {r["qr_code"] for r in self._load_all_reservations()}
        for _ in range(30):
            token = secrets.token_hex(2).upper()
            code = f"{prefix}-S{store_id}-{token}"
            if code not in existing_codes:
                return code
        return f"{prefix}-S{store_id}-{secrets.token_hex(3).upper()}"

    def create_reservation(self, req: CreateReservationRequest) -> dict[str, Any]:
        """Canlı stok kontrolüyle anonim müşteri QR rezervasyonu oluşturur."""
        live_rows = self._load_enriched_live_batches()
        reserved_map = self._reserved_counts_by_ref()
        now_iso = datetime.now(timezone.utc).isoformat()
        is_free_box = False

        if req.reservation_type == "SURPRISE_BUNDLE":
            bundles = self.build_surprise_bundles(live_rows, reserved_map)
            target = next((b for b in bundles if b["bundle_id"] == req.item_ref_id), None)
            if target is None:
                raise HTTPException(status_code=404, detail="Seçilen sürpriz paket bulunamadı.")
            is_free_box = bool(target.get("is_free"))
            if is_free_box and req.quantity > 1:
                raise HTTPException(
                    status_code=400,
                    detail="Ücretsiz dayanışma kutuları adil paylaşım için tek seferde en fazla 1 adet ayrılabilir.",
                )
            if int(target["available_boxes"]) < req.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Yetersiz kutu stoğu (mevcut: {target['available_boxes']}).",
                )
            store_id = int(target["store_id"])
            orig_tot = round(float(target["original_price_tl"]) * req.quantity, 2)
            disc_tot = round(float(target["discounted_price_tl"]) * req.quantity, 2)
            savings = round(orig_tot - disc_tot, 2)
            co2_tot = round(float(target["co2_saved_kg"]) * req.quantity, 3)
            title = str(target["title"])
            items_summary = list(target["items_summary"])
            pickup_window = str(target["pickup_window"])
        else:
            singles = self.build_single_items(live_rows, reserved_map)
            target = next((s for s in singles if s["batch_id"] == req.item_ref_id), None)
            if target is None:
                raise HTTPException(status_code=404, detail="Seçilen indirimli ürün bulunamadı.")
            if int(target["available_qty"]) < req.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Yetersiz ürün stoğu (mevcut: {target['available_qty']}).",
                )
            store_id = int(target["store_id"])
            orig_tot = round(float(target["original_price_tl"]) * req.quantity, 2)
            disc_tot = round(float(target["discounted_price_tl"]) * req.quantity, 2)
            savings = round(orig_tot - disc_tot, 2)
            co2_tot = round(float(target["unit_co2_kg"]) * req.quantity, 3)
            title = f"{target['product_name']} (%{target['discount_pct']} İndirimli)"
            items_summary = [f"{req.quantity}x {target['product_name']} ({target['category']})"]
            pickup_window = str(target["pickup_window"])

        qr_code = self._generate_unique_qr_code(store_id, is_free=is_free_box)
        record: dict[str, Any] = {
            "reservation_id": 0,
            "qr_code": qr_code,
            "reservation_type": req.reservation_type,
            "store_id": store_id,
            "store_label": get_store_label(store_id),
            "item_ref_id": req.item_ref_id,
            "title": title,
            "items_summary": items_summary,
            "quantity": int(req.quantity),
            "original_total_tl": orig_tot,
            "discounted_total_tl": disc_tot,
            "savings_tl": savings,
            "co2_saved_kg": co2_tot,
            "pickup_window": pickup_window,
            "status": "RESERVED",
            "created_at": now_iso,
            "redeemed_at": None,
        }
        return self._insert_reservation(record)

    def list_reservations(
        self,
        store_id: int | None = None,
        status: str | None = None,
    ) -> dict[str, Any]:
        rows = self._load_all_reservations()
        if store_id is not None:
            rows = [r for r in rows if int(r["store_id"]) == int(store_id)]
        if status and status != "ALL":
            rows = [r for r in rows if str(r["status"]) == status]

        active_rows = [r for r in rows if r["status"] in ("RESERVED", "PICKED_UP")]
        return {
            "data_source": self.repo.data_source,
            "total_count": len(rows),
            "active_count": sum(1 for r in rows if r["status"] == "RESERVED"),
            "picked_up_count": sum(1 for r in rows if r["status"] == "PICKED_UP"),
            "total_savings_tl": round(sum(float(r["savings_tl"]) for r in active_rows), 2),
            "total_co2_saved_kg": round(sum(float(r["co2_saved_kg"]) for r in active_rows), 2),
            "items": rows,
        }

    def cancel_reservation(self, qr_code: str) -> dict[str, Any]:
        code = qr_code.strip().upper()
        existing = next(
            (r for r in self._load_all_reservations() if r["qr_code"] == code),
            None,
        )
        if existing is None:
            raise HTTPException(status_code=404, detail="QR rezervasyonu bulunamadı.")
        if existing["status"] != "RESERVED":
            raise HTTPException(
                status_code=400,
                detail=f"Yalnızca bekleyen (RESERVED) rezervasyonlar iptal edilebilir (mevcut: {existing['status']}).",
            )
        updated = self._update_reservation_status(code, "CANCELLED")
        assert updated is not None
        return updated

    # -------------------------------------------------------------------------
    # Birleşik Kasiyer QR Sorgulama & Teslim Onayı (KVKK Anonim)
    # -------------------------------------------------------------------------
    def _lookup_institution_qr(self, code: str) -> dict[str, Any] | None:
        allocs = self.repo._load_donation_allocations()
        matches = [a for a in allocs if str(a["pickup_code"]).upper() == code]
        if not matches:
            return None
        first = matches[0]
        total_qty = sum(int(m["allocated_qty"]) for m in matches)
        total_co2 = round(sum(float(m["prevented_co2_kg"]) for m in matches), 2)
        status = str(first["status"])
        is_redeemable = status in ("PROPOSED", "CONFIRMED")
        return {
            "found": True,
            "kvkk_anonymous": True,
            "source_type": "INSTITUTION_DONATION",
            "qr_code": code,
            "store_id": int(first["store_id"]),
            "store_label": str(first["store_name"]),
            "title": f"Kurum Bağış Teslimatı · {first['org_name']}",
            "items_summary": [
                f"{int(m['allocated_qty'])}x {m['product_name']} ({m['category']})"
                for m in matches
            ],
            "quantity": total_qty,
            "payable_tl": 0.0,
            "savings_tl": 0.0,
            "co2_saved_kg": total_co2,
            "pickup_window": str(first["pickup_window"]),
            "status": status,
            "is_redeemable": is_redeemable,
            "message_tr": (
                "Geçerli Faz 2B kurum bağış kodu (Sosyal Bağış — ₺0)."
                if is_redeemable
                else "Bu kurum teslimat kodu daha önce teslim edilmiş (DISPATCHED)."
            ),
            "redeemed_at": first.get("confirmed_at") if status == "DISPATCHED" else None,
        }

    def lookup_qr(self, qr_code: str) -> dict[str, Any]:
        """Müşteri (EQ-RES-... / EQ-FREE-...) veya Kurum (EQ-S...) QR kodunu KVKK anonim sorgular."""
        code = qr_code.strip().upper()
        if not code:
            raise HTTPException(status_code=400, detail="QR kodu boş olamaz.")

        if code.startswith("EQ-RES-") or code.startswith("EQ-FREE-"):
            rec = next(
                (r for r in self._load_all_reservations() if r["qr_code"] == code),
                None,
            )
            if rec is None:
                raise HTTPException(status_code=404, detail="Müşteri QR kodu bulunamadı.")
            st = str(rec["status"])
            is_redeemable = st == "RESERVED"
            is_free_ticket = code.startswith("EQ-FREE-") or float(rec["discounted_total_tl"]) <= 0.0
            msg = (
                (
                    "Geçerli ücretsiz dayanışma bileti (₺0 · KVKK anonim) — kasada kimlik sormadan teslim edilebilir."
                    if is_free_ticket
                    else "Geçerli müşteri kurtarma bileti — kasada teslim edilebilir."
                )
                if st == "RESERVED"
                else "Bu QR kod daha önce teslim alınmış (PICKED_UP)."
                if st == "PICKED_UP"
                else "Bu rezervasyon kullanıcı tarafından iptal edilmiş."
            )
            return {
                "found": True,
                "kvkk_anonymous": True,
                "source_type": "CUSTOMER_PACKAGE",
                "qr_code": rec["qr_code"],
                "store_id": rec["store_id"],
                "store_label": rec["store_label"],
                "title": rec["title"],
                "items_summary": rec["items_summary"],
                "quantity": rec["quantity"],
                "payable_tl": rec["discounted_total_tl"],
                "savings_tl": rec["savings_tl"],
                "co2_saved_kg": rec["co2_saved_kg"],
                "pickup_window": rec["pickup_window"],
                "status": st,
                "is_redeemable": is_redeemable,
                "message_tr": msg,
                "redeemed_at": rec["redeemed_at"],
            }

        inst = self._lookup_institution_qr(code)
        if inst is not None:
            return inst

        raise HTTPException(
            status_code=404,
            detail=f"'{code}' sistemde bulunamadı (EQ-RES-..., EQ-FREE-... veya EQ-S... formatında olmalıdır).",
        )

    def _update_institution_dispatch(self, code: str, new_status: str, ts_iso: str | None) -> None:
        """Faz 2B kurum bağış kodunun durumunu PG ve Parquet'te günceller."""
        if self.repo.data_source == "postgres":
            try:
                conn = self.repo._connect()
                try:
                    with conn:
                        with conn.cursor() as cur:
                            cur.execute(
                                """
                                UPDATE donation_allocations
                                SET status = %s, confirmed_at = %s
                                WHERE pickup_code = %s;
                                """,
                                (new_status, ts_iso, code),
                            )
                finally:
                    conn.close()
            except Exception:
                pass

        parquet_path = self.repo.root / "data" / "donations" / "allocations.parquet"
        if parquet_path.exists():
            with self._lock:
                df = pl.read_parquet(parquet_path)
                cond = pl.col("pickup_code") == code
                df = df.with_columns(
                    pl.when(cond).then(pl.lit(new_status)).otherwise(pl.col("status")).alias("status"),
                    pl.when(cond)
                    .then(pl.lit(ts_iso, dtype=pl.String))
                    .otherwise(pl.col("confirmed_at").cast(pl.String))
                    .alias("confirmed_at"),
                )
                df.write_parquet(parquet_path)

    def redeem_qr(self, qr_code: str) -> dict[str, Any]:
        """QR kodun teslimatını tamamlar; çift okutmada 409 Conflict döner."""
        code = qr_code.strip().upper()
        info = self.lookup_qr(code)
        now_iso = datetime.now(timezone.utc).isoformat()

        if info["source_type"] == "CUSTOMER_PACKAGE":
            if info["status"] == "PICKED_UP":
                raise HTTPException(
                    status_code=409,
                    detail="Bu QR kod daha önce teslim alınmış (çift okutma engellendi).",
                )
            if info["status"] == "CANCELLED":
                raise HTTPException(
                    status_code=400,
                    detail="İptal edilmiş QR kod teslim edilemez.",
                )
            self._update_reservation_status(code, "PICKED_UP", redeemed_at=now_iso)
            info["status"] = "PICKED_UP"
            info["is_redeemable"] = False
            info["redeemed_at"] = now_iso
            info["message_tr"] = "Teslimat onaylandı ve stoktan düşüldü (PICKED_UP ✓)."
            return info

        # Kurum bağışı (EQ-S...)
        if info["status"] == "DISPATCHED":
            raise HTTPException(
                status_code=409,
                detail="Bu kurum teslimat kodu daha önce teslim edilmiş (çift okutma engellendi).",
            )
        self._update_institution_dispatch(code, "DISPATCHED", now_iso)
        info["status"] = "DISPATCHED"
        info["is_redeemable"] = False
        info["redeemed_at"] = now_iso
        info["message_tr"] = "Kurum bağış teslimatı tamamlandı (DISPATCHED ✓)."
        return info
