r"""Faz 2B — Kısıtlı Coğrafi & Adil Bağış Eşleştirme Motoru (`src/donation_matching/matcher.py`).

Girdi:
    - Canlı Faz 2A çıktısı (`rl_discount_recommendations` — PG veya Parquet) +
      yönetici `SEND_TO_DONATION` aksiyon kayıtları (`manager_action_logs`).
    - 3 İstanbul mağazası ve 14 yardım kuruluşu (`DonationCatalogManager`).

Çıktı:
    - `data/donations/allocations.parquet` ve PostgreSQL `donation_allocations` tablosu.
    - `reports/phase2b_matching/matching_report.json` ve `summary.md`
      (Naive En Yakına Yığ vs. EQUORA MILP Adil Eşleştirme kıyaslamasıyla).

Rol:
    - `scipy.optimize.milp` ile +4°C soğuk zincir, maksimum mesafe (8 km / 15 km),
      kategori kabulü, günlük kurum kapasitesi ve bölünmezlik kısıtları altında
      mesafe + son 7 günlük alım adaleti (Gini) + aciliyet uyumunu maksimize eder.
    - Sıfır Pandas (saf Polars + NumPy + SciPy).
"""

from __future__ import annotations

import hashlib
import json
import math
from datetime import datetime, timezone
from typing import Any

import numpy as np
import polars as pl
import psycopg2
from psycopg2.extras import RealDictCursor, execute_values
from scipy.optimize import Bounds, LinearConstraint, milp

from src.data_pipeline.db_loader import PostgresConnectionConfig
from src.donation_matching.catalog import DonationCatalogManager, haversine_km
from src.donation_matching.config import DonationMatchingConfig
from src.ml_pipeline.esg_calculator import CO2ImpactCalculator


CREATE_DONATION_ALLOCATIONS_SQL = """
CREATE TABLE IF NOT EXISTS donation_allocations (
    allocation_id           BIGSERIAL PRIMARY KEY,
    snapshot_date           DATE NOT NULL,
    batch_id                VARCHAR(128) NOT NULL,
    store_id                INT NOT NULL,
    store_name              VARCHAR(128) NOT NULL,
    product_id              INT NOT NULL,
    product_name            VARCHAR(200) NOT NULL,
    category                VARCHAR(64) NOT NULL,
    days_to_expiry          INT NOT NULL,
    allocated_qty           INT NOT NULL CHECK (allocated_qty > 0),
    estimated_kg            NUMERIC(10, 2) NOT NULL,
    estimated_meals         NUMERIC(10, 2) NOT NULL,
    prevented_co2_kg        NUMERIC(10, 3) NOT NULL,
    requires_cold_chain     BOOLEAN NOT NULL,
    org_id                  VARCHAR(32) NOT NULL,
    org_name                VARCHAR(160) NOT NULL,
    org_type                VARCHAR(32) NOT NULL,
    org_district            VARCHAR(64) NOT NULL,
    distance_km             NUMERIC(8, 2) NOT NULL,
    eta_minutes             INT NOT NULL,
    pickup_window           VARCHAR(64) NOT NULL,
    match_score             NUMERIC(6, 4) NOT NULL,
    match_reason_tr         TEXT NOT NULL,
    pickup_code             VARCHAR(32) NOT NULL,
    status                  VARCHAR(24) NOT NULL DEFAULT 'PROPOSED',
    confirmed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_donation_alloc_org
    ON donation_allocations (org_id, store_id, status);
"""

CATEGORY_UNIT_KG: dict[str, float] = {
    "Et & Tavuk": 0.65,
    "Süt & Süt Ürünleri": 0.75,
    "Şarküteri": 0.35,
    "Hazır Gıda": 0.45,
    "Fırın & Unlu Mamul": 0.40,
    "Meyve & Sebze": 0.85,
}


def compute_gini(values: list[float] | np.ndarray) -> float:
    """Standart Gini eşitsizlik katsayısını [0, 1] aralığında hesaplar (0 = tam eşitlik)."""
    arr = np.asarray(values, dtype=np.float64)
    if arr.size == 0:
        return 0.0
    arr = np.maximum(arr, 0.0)
    total = float(np.sum(arr))
    if total <= 1e-12:
        return 0.0
    sorted_vals = np.sort(arr)
    n = sorted_vals.size
    idx = np.arange(1, n + 1, dtype=np.float64)
    gini = float((2.0 * np.sum(idx * sorted_vals)) / (n * total) - (n + 1.0) / n)
    return float(max(0.0, min(1.0, gini)))


class FairDonationMatcher:
    """Haversine + Kısıtlı MILP Coğrafi & Adil Bağış Eşleştirme Motoru."""

    def __init__(self, config: DonationMatchingConfig | None = None) -> None:
        self.config = config or DonationMatchingConfig()
        self.config.ensure_directories()
        self.catalog_mgr = DonationCatalogManager(self.config)
        self.co2_calc = CO2ImpactCalculator()

    # -------------------------------------------------------------------------
    # Yardımcı: Canlı Bağış Havuzu ve Yönetici Aksiyonlarını Yükle
    # -------------------------------------------------------------------------
    def _load_manager_donation_overrides(self) -> set[str]:
        """Yöneticinin Ekran 1'de SEND_TO_DONATION olarak işaretlediği batch_id kümesini döndürür."""
        if self.config.USE_POSTGRES:
            try:
                db_cfg = PostgresConnectionConfig.from_env(self.config.ENV_PATH)
                conn = psycopg2.connect(connect_timeout=2, **db_cfg.as_kwargs())
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            """
                            SELECT DISTINCT ON (entity_key) entity_key, action_type
                            FROM manager_action_logs
                            WHERE entity_type = 'batch'
                            ORDER BY entity_key, acted_at DESC, action_log_id DESC;
                            """
                        )
                        rows = cur.fetchall()
                    return {
                        str(r["entity_key"])
                        for r in rows
                        if str(r["action_type"]) == "SEND_TO_DONATION"
                    }
                finally:
                    conn.close()
            except Exception:
                pass

        if self.config.LOCAL_ACTIONS_PATH.exists():
            try:
                raw = json.loads(self.config.LOCAL_ACTIONS_PATH.read_text(encoding="utf-8"))
                latest: dict[str, str] = {}
                for e in raw:
                    if e.get("entity_type") == "batch":
                        latest[str(e["entity_key"])] = str(e["action_type"])
                return {k for k, v in latest.items() if v == "SEND_TO_DONATION"}
            except Exception:
                return set()
        return set()

    def _load_live_donation_pool(self) -> tuple[list[dict[str, Any]], str]:
        """Canlı `rl_discount_recommendations` havuzundan bağışa uygun partileri çıkarır."""
        df: pl.DataFrame | None = None
        if self.config.USE_POSTGRES:
            try:
                db_cfg = PostgresConnectionConfig.from_env(self.config.ENV_PATH)
                conn = psycopg2.connect(connect_timeout=2, **db_cfg.as_kwargs())
                try:
                    with conn.cursor(cursor_factory=RealDictCursor) as cur:
                        cur.execute(
                            """
                            SELECT batch_id, store_id, product_id, product_name, category,
                                   snapshot_date::TEXT AS snapshot_date,
                                   days_to_expiry, remaining_qty,
                                   expected_residual_qty::DOUBLE PRECISION AS expected_residual_qty,
                                   recommended_action
                            FROM rl_discount_recommendations
                            ORDER BY days_to_expiry ASC, expected_residual_qty DESC;
                            """
                        )
                        rows = cur.fetchall()
                    if rows:
                        df = pl.DataFrame([dict(r) for r in rows])
                finally:
                    conn.close()
            except Exception:
                df = None

        if df is None:
            df = pl.read_parquet(self.config.RL_RECOMMENDATIONS_PATH).select(
                [
                    pl.col("batch_id").cast(pl.String),
                    pl.col("store_id").cast(pl.Int64),
                    pl.col("product_id").cast(pl.Int64),
                    pl.col("product_name").cast(pl.String),
                    pl.col("category").cast(pl.String),
                    pl.col("snapshot_date").cast(pl.String),
                    pl.col("days_to_expiry").cast(pl.Int64),
                    pl.col("remaining_qty").cast(pl.Int64),
                    pl.col("expected_residual_qty").cast(pl.Float64),
                    pl.col("recommended_action").cast(pl.String),
                ]
            )

        # Her ürün için birim kg CO2e katsayısını Poore & Nemecek LCA tablosundan ekle
        df = self.co2_calc.add_co2_columns(
            df.with_columns(pl.lit(1.0).alias("_unit_one")),
            qty_col="_unit_one",
            output_col="unit_co2_kg",
        ).drop("_unit_one")

        donated_ids = self._load_manager_donation_overrides()
        pool: list[dict[str, Any]] = []
        snapshot_date = str(df["snapshot_date"][0]) if df.height > 0 else datetime.now(timezone.utc).date().isoformat()

        for row in df.iter_rows(named=True):
            bid = str(row["batch_id"])
            rec_act = str(row["recommended_action"])
            exp_res = float(row["expected_residual_qty"] or 0.0)
            rem_qty = int(row["remaining_qty"] or 0)
            is_mgr_donated = bid in donated_ids

            if not (
                is_mgr_donated
                or rec_act in ("SOCIAL_AID", "URGENT_BULK")
                or exp_res >= 1.0
            ):
                continue

            qty = rem_qty if is_mgr_donated else max(1, int(round(exp_res)))
            if qty <= 0:
                continue

            cat = str(row["category"])
            unit_kg = float(row.get("unit_weight_kg") or CATEGORY_UNIT_KG.get(cat, 0.50))
            co2_per_unit = float(row.get("unit_co2_kg") or 0.0)

            pool.append(
                {
                    "batch_id": bid,
                    "store_id": int(row["store_id"]),
                    "product_id": int(row["product_id"]),
                    "product_name": str(row["product_name"]),
                    "category": cat,
                    "snapshot_date": str(row["snapshot_date"]),
                    "days_to_expiry": int(row["days_to_expiry"]),
                    "allocated_qty": int(qty),
                    "estimated_kg": round(qty * unit_kg, 2),
                    "estimated_meals": round((qty * unit_kg) / self.config.MEAL_KG_PER_PORTION, 2),
                    "prevented_co2_kg": round(qty * co2_per_unit, 3),
                    "requires_cold_chain": cat in self.config.COLD_CHAIN_CATEGORIES,
                    "manager_donated": is_mgr_donated,
                }
            )

        # Acil partiler (DTE 0..1) ve yüksek hacimli partiler öne
        pool.sort(key=lambda r: (r["days_to_expiry"], -r["allocated_qty"], r["batch_id"]))
        return pool, snapshot_date

    # -------------------------------------------------------------------------
    # Puanlama Fonksiyonu & Pickup Kodu
    # -------------------------------------------------------------------------
    @staticmethod
    def _urgency_fit(dte: int, org_type: str, pickup_window: str) -> float:
        """DTE=0 acil partiler için bugün teslim alan aşevi/barınak uyumunu puanlar."""
        same_day = "Bugün" in pickup_window
        if dte <= 0:
            if org_type in ("SOUP_KITCHEN", "SHELTER") and same_day:
                return 1.00
            if same_day:
                return 0.80
            return 0.35
        if dte == 1:
            if org_type in ("FOOD_BANK", "SOUP_KITCHEN", "DORM_CANTEEN") and same_day:
                return 0.95
            return 0.78
        # DTE >= 2: gıda bankası ve yurt mutfağı ön rezervasyon için ideal
        if org_type in ("FOOD_BANK", "DORM_CANTEEN"):
            return 0.92
        return 0.75

    @staticmethod
    def _make_pickup_code(store_id: int, org_id: str, batch_id: str) -> str:
        """Deterministik teslimat doğrulama kodu üretir: EQ-S{store}-{org_short}-{hash4}."""
        digest = hashlib.sha256(f"{store_id}|{org_id}|{batch_id}".encode("utf-8")).hexdigest()[:4].upper()
        org_tag = org_id.replace("ORG-", "")
        return f"EQ-S{store_id}-{org_tag}-{digest}"

    @staticmethod
    def _format_reason_tr(
        dist_km: float,
        eta_min: int,
        requires_cold: bool,
        org_received_7d: int,
        dte: int,
        org_type: str,
    ) -> str:
        parts: list[str] = [f"{dist_km:.1f} km (~{eta_min} dk)"]
        if requires_cold:
            parts.append("+4°C soğuk zincir uyumlu")
        if org_received_7d <= 200:
            parts.append("son 7 gün düşük alım önceliği (adalet dengesi)")
        if dte <= 0 and org_type in ("SOUP_KITCHEN", "SHELTER"):
            parts.append("DTE=0 aynı gün tüketim uyumu")
        return " · ".join(parts)

    # -------------------------------------------------------------------------
    # Naive Baseline (Kapasite ve Adalet Kısıtsız En Yakın Kuruma Yığma)
    # -------------------------------------------------------------------------
    def _run_naive_nearest_baseline(
        self,
        pool: list[dict[str, Any]],
        store_map: dict[int, dict[str, Any]],
        orgs: list[dict[str, Any]],
    ) -> dict[str, Any]:
        """Sert kapasite ve adalet kısıtı olmadan her partiyi en yakın uyumlu kuruma atar."""
        org_totals: dict[str, int] = {o["org_id"]: 0 for o in orgs}
        org_caps: dict[str, int] = {o["org_id"]: int(o["daily_capacity_units"]) for o in orgs}
        org_hist: dict[str, int] = {o["org_id"]: int(o["received_units_7d"]) for o in orgs}

        dists: list[float] = []
        matched_units = 0
        cold_violations = 0

        for item in pool:
            st = store_map[item["store_id"]]
            best_org = None
            best_dist = float("inf")
            for o in orgs:
                if item["category"] not in o["accepted_categories"]:
                    continue
                if item["requires_cold_chain"] and not o["has_cold_chain"]:
                    continue
                d = haversine_km(st["lat"], st["lon"], o["lat"], o["lon"])
                if d < best_dist:
                    best_dist = d
                    best_org = o

            if best_org is not None:
                org_totals[best_org["org_id"]] += item["allocated_qty"]
                matched_units += item["allocated_qty"]
                dists.append(best_dist)
                if item["requires_cold_chain"] and not best_org["has_cold_chain"]:
                    cold_violations += 1

        cap_violations = sum(
            1 for oid, tot in org_totals.items() if tot > org_caps[oid]
        )
        excess_units = sum(
            max(0, tot - org_caps[oid]) for oid, tot in org_totals.items()
        )
        # 7 günlük birikimli alım + bugünkü atama üzerinden Gini
        post_totals = [org_hist[o["org_id"]] + org_totals[o["org_id"]] for o in orgs]
        daily_totals = [org_totals[o["org_id"]] for o in orgs]

        return {
            "matched_units": int(matched_units),
            "matched_orgs": sum(1 for v in daily_totals if v > 0),
            "avg_distance_km": round(float(np.mean(dists)) if dists else 0.0, 2),
            "gini_daily": round(compute_gini(daily_totals), 4),
            "gini_cumulative_7d": round(compute_gini(post_totals), 4),
            "capacity_violations": int(cap_violations),
            "capacity_excess_units": int(excess_units),
            "cold_chain_violations": int(cold_violations),
        }

    # -------------------------------------------------------------------------
    # Ana MILP Optimizasyonu (scipy.optimize.milp)
    # -------------------------------------------------------------------------
    def run(
        self,
        w_distance: float | None = None,
        w_equity: float | None = None,
        w_urgency: float | None = None,
        preserve_confirmations: bool = True,
    ) -> dict[str, Any]:
        """Coğrafi & Adil MILP eşleştirmesini çalıştırır, DB/Parquet ve raporlara yazar."""
        # Katalog güncel olsun
        self.catalog_mgr.sync_all()
        stores, orgs = self.catalog_mgr.load_catalog()
        store_map = {int(s["store_id"]): s for s in stores}
        org_map = {str(o["org_id"]): o for o in orgs}

        pool, snapshot_date = self._load_live_donation_pool()

        # Ağırlıkları normalize et
        wd = self.config.W_DISTANCE if w_distance is None else float(w_distance)
        we = self.config.W_EQUITY if w_equity is None else float(w_equity)
        wu = self.config.W_URGENCY if w_urgency is None else float(w_urgency)
        w_sum = max(wd + we + wu, 1e-9)
        wd, we, wu = wd / w_sum, we / w_sum, wu / w_sum

        # Mevcut CONFIRMED durumlarını isteğe bağlı koru
        confirmed_orgs: dict[str, str] = {}
        if preserve_confirmations:
            confirmed_orgs = self._load_confirmed_orgs()

        max_rec_7d = max((int(o["received_units_7d"]) for o in orgs), default=1)
        n_batches = len(pool)
        n_orgs = len(orgs)

        # Yalnızca sert kısıtları sağlayan uygun (batch i, org j) çiftleri için değişken üret
        # Sert Kısıtlar:
        #   - Soğuk zincir kategorisi -> has_cold_chain == True
        #   - Mesafe -> soğuk zincir <= 8 km, standart <= 15 km
        #   - Kategori kurumun kabul listesinde
        var_pairs: list[tuple[int, int]] = []
        var_meta: list[dict[str, Any]] = []
        batch_to_vars: dict[int, list[int]] = {i: [] for i in range(n_batches)}
        org_to_vars: dict[int, list[tuple[int, int]]] = {j: [] for j in range(n_orgs)}

        for i, item in enumerate(pool):
            st = store_map[item["store_id"]]
            max_km = (
                self.config.COLD_CHAIN_MAX_KM
                if item["requires_cold_chain"]
                else self.config.AMBIENT_MAX_KM
            )
            for j, org in enumerate(orgs):
                if item["category"] not in org["accepted_categories"]:
                    continue
                if item["requires_cold_chain"] and not org["has_cold_chain"]:
                    continue
                dist_km = haversine_km(st["lat"], st["lon"], org["lat"], org["lon"])
                if dist_km > max_km:
                    continue

                dist_score = math.exp(-dist_km / self.config.DISTANCE_DECAY_KM)
                equity_score = 1.0 - (float(org["received_units_7d"]) / float(max_rec_7d + 1))
                urgency_score = self._urgency_fit(
                    item["days_to_expiry"], str(org["org_type"]), str(org["pickup_window"])
                )
                score = wd * dist_score + we * equity_score + wu * urgency_score

                v_idx = len(var_pairs)
                var_pairs.append((i, j))
                var_meta.append(
                    {
                        "dist_km": dist_km,
                        "eta_min": int(math.ceil(5.0 + dist_km * 3.2)),
                        "score": score,
                    }
                )
                batch_to_vars[i].append(v_idx)
                org_to_vars[j].append((v_idx, int(item["allocated_qty"])))

        n_vars = len(var_pairs)
        selected_vars: list[int] = []

        if n_vars > 0:
            # Amaç: max sum(q_i * S_{i,j} * y_{i,j}) + küçük bir adil yayılım (min-usage) bonusu
            # scipy.optimize.milp minimizasyon yaptığı için katsayılar negatif verilir.
            # Ek adalet değişkenleri: her kurum için 2 parçalı kapasite dilimi yerine
            # doğrudan yüksek skorlu partilerin her kuruma dengeli dağılması için
            # z_j in [0, 1] (kurumun en az 1 parti alması bonusu) ekliyoruz!
            total_vars = n_vars + n_orgs
            c = np.zeros(total_vars, dtype=np.float64)
            for v_idx, (i, _) in enumerate(var_pairs):
                q_i = float(pool[i]["allocated_qty"])
                s_ij = float(var_meta[v_idx]["score"])
                # Maksimum kurtarılan paket + uygunluk puanı
                c[v_idx] = -(q_i * (1.0 + s_ij))

            # Her kurumun boş kalmaması için yumuşak adalet katılım teşviki (we * 25.0)
            for j in range(n_orgs):
                c[n_vars + j] = -(we * 25.0)

            # Kısıt matrisi:
            # 1) Her parti en fazla 1 kuruma atanır: sum_j y_{i,j} <= 1
            # 2) Her kurum günlük kapasitesini aşamaz: sum_i q_i * y_{i,j} <= cap_j
            # 3) Katılım bağlantısı: z_j - sum_i y_{i,j} <= 0 (kuruma atama yoksa z_j = 0)
            rows_A: list[np.ndarray] = []
            ubs: list[float] = []

            for i in range(n_batches):
                v_list = batch_to_vars[i]
                if not v_list:
                    continue
                r = np.zeros(total_vars, dtype=np.float64)
                r[v_list] = 1.0
                rows_A.append(r)
                ubs.append(1.0)

            for j in range(n_orgs):
                v_q_list = org_to_vars[j]
                if not v_q_list:
                    continue
                r_cap = np.zeros(total_vars, dtype=np.float64)
                for v_idx, q_i in v_q_list:
                    r_cap[v_idx] = float(q_i)
                rows_A.append(r_cap)
                ubs.append(float(orgs[j]["daily_capacity_units"]))

                r_link = np.zeros(total_vars, dtype=np.float64)
                r_link[n_vars + j] = 1.0
                for v_idx, _ in v_q_list:
                    r_link[v_idx] = -1.0
                rows_A.append(r_link)
                ubs.append(0.0)

            A = np.vstack(rows_A)
            constraints = LinearConstraint(A, lb=-np.inf, ub=np.asarray(ubs, dtype=np.float64))
            bounds = Bounds(lb=np.zeros(total_vars), ub=np.ones(total_vars))
            integrality = np.ones(total_vars, dtype=np.int32)

            res = milp(
                c=c,
                integrality=integrality,
                bounds=bounds,
                constraints=constraints,
                options={"time_limit": 10.0},
            )
            if res.x is None:
                raise RuntimeError(f"MILP çözülemedi: {res.message}")

            selected_vars = [v for v in range(n_vars) if res.x[v] > 0.5]

        # Atama kayıtlarını üret ve sert kısıt ihlallerini 0 olarak doğrula
        alloc_rows: list[dict[str, Any]] = []
        org_allocated_qty: dict[str, int] = {o["org_id"]: 0 for o in orgs}
        cold_violations = 0
        dist_violations = 0

        for v_idx in selected_vars:
            i, j = var_pairs[v_idx]
            item = pool[i]
            org = orgs[j]
            st = store_map[item["store_id"]]
            meta = var_meta[v_idx]

            max_km = (
                self.config.COLD_CHAIN_MAX_KM
                if item["requires_cold_chain"]
                else self.config.AMBIENT_MAX_KM
            )
            if item["requires_cold_chain"] and not org["has_cold_chain"]:
                cold_violations += 1
            if meta["dist_km"] > max_km + 1e-6:
                dist_violations += 1

            oid = str(org["org_id"])
            org_allocated_qty[oid] += int(item["allocated_qty"])
            is_conf = oid in confirmed_orgs

            alloc_rows.append(
                {
                    "snapshot_date": snapshot_date,
                    "batch_id": item["batch_id"],
                    "store_id": item["store_id"],
                    "store_name": str(st["store_name"]),
                    "product_id": item["product_id"],
                    "product_name": item["product_name"],
                    "category": item["category"],
                    "days_to_expiry": item["days_to_expiry"],
                    "allocated_qty": item["allocated_qty"],
                    "estimated_kg": item["estimated_kg"],
                    "estimated_meals": item["estimated_meals"],
                    "prevented_co2_kg": item["prevented_co2_kg"],
                    "requires_cold_chain": item["requires_cold_chain"],
                    "org_id": oid,
                    "org_name": str(org["org_name"]),
                    "org_type": str(org["org_type"]),
                    "org_district": str(org["district"]),
                    "distance_km": round(meta["dist_km"], 2),
                    "eta_minutes": int(meta["eta_min"]),
                    "pickup_window": str(org["pickup_window"]),
                    "match_score": round(meta["score"], 4),
                    "match_reason_tr": self._format_reason_tr(
                        dist_km=meta["dist_km"],
                        eta_min=meta["eta_min"],
                        requires_cold=item["requires_cold_chain"],
                        org_received_7d=int(org["received_units_7d"]),
                        dte=item["days_to_expiry"],
                        org_type=str(org["org_type"]),
                    ),
                    "pickup_code": self._make_pickup_code(item["store_id"], oid, item["batch_id"]),
                    "status": "CONFIRMED" if is_conf else "PROPOSED",
                    "confirmed_at": confirmed_orgs.get(oid),
                }
            )

        cap_violations = sum(
            1
            for o in orgs
            if org_allocated_qty[o["org_id"]] > int(o["daily_capacity_units"])
        )
        assert cold_violations == 0, f"Soğuk zincir ihlali tespit edildi: {cold_violations}"
        assert dist_violations == 0, f"Mesafe ihlali tespit edildi: {dist_violations}"
        assert cap_violations == 0, f"Kapasite aşımı tespit edildi: {cap_violations}"

        # Parquet ve PostgreSQL'e kaydet
        alloc_df = pl.DataFrame(alloc_rows) if alloc_rows else pl.DataFrame()
        if alloc_df.height > 0:
            alloc_df.write_parquet(self.config.allocations_parquet_path)
        pg_written = self._persist_allocations_postgres(alloc_rows)

        # Naive vs EQUORA kıyaslama metrikleri
        naive = self._run_naive_nearest_baseline(pool, store_map, orgs)
        eq_daily_totals = [org_allocated_qty[o["org_id"]] for o in orgs]
        eq_cum_totals = [
            int(o["received_units_7d"]) + org_allocated_qty[o["org_id"]] for o in orgs
        ]

        total_matched_units = sum(r["allocated_qty"] for r in alloc_rows)
        total_pool_units = sum(p["allocated_qty"] for p in pool)
        total_meals = round(sum(r["estimated_meals"] for r in alloc_rows), 1)
        total_co2 = round(sum(r["prevented_co2_kg"] for r in alloc_rows), 2)
        avg_dist = round(
            float(np.mean([r["distance_km"] for r in alloc_rows])) if alloc_rows else 0.0,
            2,
        )
        gini_eq_daily = round(compute_gini(eq_daily_totals), 4)
        gini_eq_cum = round(compute_gini(eq_cum_totals), 4)

        report: dict[str, Any] = {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "snapshot_date": snapshot_date,
            "weights": {
                "w_distance": round(wd, 3),
                "w_equity": round(we, 3),
                "w_urgency": round(wu, 3),
            },
            "pool_summary": {
                "total_pool_batches": len(pool),
                "total_pool_units": int(total_pool_units),
                "matched_batches": len(alloc_rows),
                "matched_units": int(total_matched_units),
                "unmatched_batches": len(pool) - len(alloc_rows),
                "match_coverage_pct": round(
                    100.0 * total_matched_units / max(total_pool_units, 1), 2
                ),
                "estimated_meals": total_meals,
                "prevented_co2_kg": total_co2,
            },
            "equora_metrics": {
                "matched_units": int(total_matched_units),
                "matched_orgs": sum(1 for v in eq_daily_totals if v > 0),
                "total_orgs": len(orgs),
                "avg_distance_km": avg_dist,
                "gini_daily": gini_eq_daily,
                "gini_cumulative_7d": gini_eq_cum,
                "capacity_violations": int(cap_violations),
                "cold_chain_violations": int(cold_violations),
                "distance_violations": int(dist_violations),
            },
            "naive_baseline": naive,
            "comparison": {
                "gini_daily_improvement": round(naive["gini_daily"] - gini_eq_daily, 4),
                "gini_cum7d_improvement": round(naive["gini_cumulative_7d"] - gini_eq_cum, 4),
                "capacity_violations_prevented": int(naive["capacity_violations"] - cap_violations),
                "capacity_excess_units_prevented": int(naive["capacity_excess_units"]),
            },
            "postgres_rows_written": int(pg_written),
        }

        self.config.report_json_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self._write_markdown_summary(report, orgs, org_allocated_qty)
        return report

    def _load_confirmed_orgs(self) -> dict[str, str]:
        """Önceden CONFIRMED yapılmış kurumların onay zaman damgasını okur."""
        if self.config.USE_POSTGRES:
            try:
                db_cfg = PostgresConnectionConfig.from_env(self.config.ENV_PATH)
                conn = psycopg2.connect(connect_timeout=2, **db_cfg.as_kwargs())
                try:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            SELECT org_id, MAX(confirmed_at)
                            FROM donation_allocations
                            WHERE status = 'CONFIRMED'
                            GROUP BY org_id;
                            """
                        )
                        return {
                            str(r[0]): (r[1].isoformat() if r[1] else datetime.now(timezone.utc).isoformat())
                            for r in cur.fetchall()
                        }
                finally:
                    conn.close()
            except Exception:
                pass

        if self.config.allocations_parquet_path.exists():
            try:
                df = pl.read_parquet(self.config.allocations_parquet_path)
                if "status" in df.columns:
                    conf = df.filter(pl.col("status") == "CONFIRMED")
                    return {
                        str(r["org_id"]): str(r["confirmed_at"] or datetime.now(timezone.utc).isoformat())
                        for r in conf.select(["org_id", "confirmed_at"]).unique().iter_rows(named=True)
                    }
            except Exception:
                return {}
        return {}

    def _persist_allocations_postgres(self, rows: list[dict[str, Any]]) -> int:
        if not self.config.USE_POSTGRES:
            return 0
        try:
            db_cfg = PostgresConnectionConfig.from_env(self.config.ENV_PATH)
            conn = psycopg2.connect(connect_timeout=2, **db_cfg.as_kwargs())
            try:
                with conn:
                    with conn.cursor() as cur:
                        cur.execute(CREATE_DONATION_ALLOCATIONS_SQL)
                        cur.execute("TRUNCATE TABLE donation_allocations RESTART IDENTITY;")
                        if rows:
                            execute_values(
                                cur,
                                """
                                INSERT INTO donation_allocations (
                                    snapshot_date, batch_id, store_id, store_name,
                                    product_id, product_name, category, days_to_expiry,
                                    allocated_qty, estimated_kg, estimated_meals,
                                    prevented_co2_kg, requires_cold_chain,
                                    org_id, org_name, org_type, org_district,
                                    distance_km, eta_minutes, pickup_window,
                                    match_score, match_reason_tr, pickup_code,
                                    status, confirmed_at
                                )
                                VALUES %s;
                                """,
                                [
                                    (
                                        r["snapshot_date"],
                                        r["batch_id"],
                                        r["store_id"],
                                        r["store_name"],
                                        r["product_id"],
                                        r["product_name"],
                                        r["category"],
                                        r["days_to_expiry"],
                                        r["allocated_qty"],
                                        r["estimated_kg"],
                                        r["estimated_meals"],
                                        r["prevented_co2_kg"],
                                        r["requires_cold_chain"],
                                        r["org_id"],
                                        r["org_name"],
                                        r["org_type"],
                                        r["org_district"],
                                        r["distance_km"],
                                        r["eta_minutes"],
                                        r["pickup_window"],
                                        r["match_score"],
                                        r["match_reason_tr"],
                                        r["pickup_code"],
                                        r["status"],
                                        r["confirmed_at"],
                                    )
                                    for r in rows
                                ],
                            )
                return len(rows)
            finally:
                conn.close()
        except Exception:
            return 0

    def _write_markdown_summary(
        self,
        rep: dict[str, Any],
        orgs: list[dict[str, Any]],
        org_allocated_qty: dict[str, int],
    ) -> None:
        ps = rep["pool_summary"]
        eq = rep["equora_metrics"]
        nv = rep["naive_baseline"]
        cmp = rep["comparison"]

        org_lines = []
        for o in orgs:
            oid = str(o["org_id"])
            alloc = org_allocated_qty.get(oid, 0)
            cap = int(o["daily_capacity_units"])
            util = 100.0 * alloc / max(cap, 1)
            cold_tag = "+4°C" if o["has_cold_chain"] else "Standart"
            org_lines.append(
                f"| {o['org_name']} | {o['district']} | `{o['org_type']}` | {cold_tag} | {alloc} / {cap} (%{util:.1f}) |"
            )

        md = f"""# EQUORA Faz 2B — Coğrafi & Adil Yardım Kuruluşu Eşleştirme Raporu

- **Snapshot Tarihi:** `{rep['snapshot_date']}`
- **Ağırlıklar:** Mesafe `{rep['weights']['w_distance']}` · Adalet `{rep['weights']['w_equity']}` · Aciliyet `{rep['weights']['w_urgency']}`
- **Eşleşen Hacim:** `{ps['matched_batches']}` parti / `{ps['matched_units']}` paket (**%{ps['match_coverage_pct']}** kapsama) · `~{ps['estimated_meals']}` öğün · `{ps['prevented_co2_kg']} kg CO₂e`

## En Yakına Yığ (Naive Baseline) vs. EQUORA MILP Adil Eşleştirme

| Metrik | En Yakına Yığ (Naive) | EQUORA Adil MILP | İyileşme |
|---|---:|---:|---:|
| **Eşleşen Kurum Sayısı** | {nv['matched_orgs']} / {eq['total_orgs']} | **{eq['matched_orgs']} / {eq['total_orgs']}** | Geniş erişim |
| **Günlük Dağıtım Gini ↓** | {nv['gini_daily']:.4f} | **{eq['gini_daily']:.4f}** | **{cmp['gini_daily_improvement']:+.4f}** |
| **7 Günlük Kümülatif Gini ↓** | {nv['gini_cumulative_7d']:.4f} | **{eq['gini_cumulative_7d']:.4f}** | **{cmp['gini_cum7d_improvement']:+.4f}** |
| **Kapasite Aşan Kurum ↓** | {nv['capacity_violations']} ({nv['capacity_excess_units']} fazla paket) | **{eq['capacity_violations']} (0)** | **-%100 aşım** |
| **Soğuk Zincir İhlali ↓** | {nv['cold_chain_violations']} | **{eq['cold_chain_violations']}** | Sert kısıt |
| **Mesafe İhlali ↓** | — | **{eq['distance_violations']}** | Sert kısıt |
| **Ortalama Teslimat Mesafesi** | {nv['avg_distance_km']} km | **{eq['avg_distance_km']} km** | Dengeli rota |

## Kurum Bazlı Dağıtım Özeti

| Kurum | İlçe | Tip | Lojistik | Atanan / Kapasite |
|---|---|---|---|---:|
{chr(10).join(org_lines)}
"""
        self.config.summary_md_path.write_text(md, encoding="utf-8")


def main() -> None:
    matcher = FairDonationMatcher()
    rep = matcher.run()
    print(json.dumps(rep, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
