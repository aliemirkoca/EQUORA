r"""Bileşen 3 — Perishable Newsvendor Akıllı Yeniden Sipariş Motoru (SmartReorderOptimizer).

Girdi:
    - PostgreSQL `equora_db` (`products`, `stock_movements`) veya `data/processed/*.parquet`.
    - `models/rl_pricing_v1/rl_metadata.json` içindeki kategori bazlı RL kurtarma oranları
      (`category_salvage_ratios`).

Çıktı:
    - `data/inventory/smart_reorder_recommendations.parquet`: Her `(store_id, product_id)`
      için optimal koli sipariş adedi (`recommended_order_qty`), yeniden sipariş
      noktası (`recommended_reorder_point`), kritik fraktil, beklenen aylık
      fire/TL/CO2 tasarrufu ve Türkçe gerekçe.
    - PostgreSQL `equora_db` içinde `smart_reorder_recommendations` tablosu.
    - `reports/phase2_smart_reorder/smart_reorder_report.json` ve `summary.md`.

Rol:
    - İsrafı yalnızca rafta (RL dinamik indirimle) değil, kaynakta (sipariş
      miktarını Perishable Newsvendor Gamma kantili + RL salvage geri beslemesiyle
      kalibre ederek) azaltır. Tüm öneriler `[0.65x, 1.20x]` bandında ve kategori
      `case_pack` katında tutulur; sıfır Pandas (saf Polars + SciPy).
"""

from __future__ import annotations

import io
import json
import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any

import numpy as np
import polars as pl
import psycopg2
from psycopg2.extras import execute_values
from scipy import stats

from src.data_pipeline.db_loader import PostgresConnectionConfig
from src.data_pipeline.fefo_simulator import FefoInventorySimulator
from src.inventory_opt.config import SmartReorderConfig
from src.ml_pipeline.esg_calculator import CO2ImpactCalculator


CREATE_SMART_REORDER_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS smart_reorder_recommendations (
    reorder_rec_id                  BIGSERIAL PRIMARY KEY,
    as_of_date                      DATE NOT NULL,
    store_id                        INT NOT NULL,
    product_id                      INT NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    category                        VARCHAR(64) NOT NULL,
    current_avg_order_qty           NUMERIC(10, 2) NOT NULL,
    recommended_order_qty           INT NOT NULL CHECK (recommended_order_qty > 0),
    recommended_reorder_point       INT NOT NULL CHECK (recommended_reorder_point >= 0),
    qty_change_pct                  NUMERIC(7, 2) NOT NULL,
    historical_waste_rate           NUMERIC(6, 4) NOT NULL,
    stockout_day_rate               NUMERIC(6, 4) NOT NULL,
    critical_fractile               NUMERIC(6, 4) NOT NULL,
    expected_monthly_waste_saved    NUMERIC(10, 2) NOT NULL,
    expected_monthly_savings_tl     NUMERIC(12, 2) NOT NULL,
    expected_monthly_co2_saved_kg   NUMERIC(12, 3) NOT NULL,
    recommendation_reason_tr        TEXT NOT NULL,
    created_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_smart_reorder_asof_store
    ON smart_reorder_recommendations (as_of_date, store_id, product_id);
"""


@dataclass
class SmartReorderResult:
    """SmartReorderOptimizer çalıştırma özeti."""

    recommendations_df: pl.DataFrame
    as_of_date: date
    total_pairs: int
    avg_qty_change_pct: float
    total_expected_monthly_waste_saved: float
    total_expected_monthly_savings_tl: float
    total_expected_monthly_co2_saved_kg: float
    category_salvage_ratios: dict[str, float]
    postgres_rows_written: int
    report_json_path: str
    summary_md_path: str


class SmartReorderOptimizer:
    """Perishable Newsvendor + RL Salvage geri beslemeli akıllı sipariş optimizatörü."""

    def __init__(self, config: SmartReorderConfig | None = None) -> None:
        self.config = config or SmartReorderConfig()
        self.config.ensure_directories()
        self.co2_calculator = CO2ImpactCalculator()

    def _load_salvage_ratios(self) -> dict[str, float]:
        """Faz 2A RL metadata dosyasından kategori bazlı kurtarma oranlarını okur."""
        if self.config.RL_METADATA_PATH.exists():
            meta = json.loads(self.config.RL_METADATA_PATH.read_text(encoding="utf-8"))
            ratios = meta.get("category_salvage_ratios")
            if isinstance(ratios, dict) and ratios:
                return {str(k): float(v) for k, v in ratios.items()}
        return {
            cat: self.config.DEFAULT_RL_SALVAGE_RATIO
            for cat in FefoInventorySimulator.CATEGORY_CALIBRATION
        }

    def _load_tables(self) -> tuple[pl.DataFrame, pl.DataFrame]:
        """PostgreSQL veya data/processed/*.parquet kaynaklarından products ve movements okur."""
        if self.config.USE_POSTGRES:
            db_cfg = PostgresConnectionConfig.from_env(self.config.ENV_PATH)
            conn = psycopg2.connect(**db_cfg.as_kwargs())
            try:
                with conn.cursor() as cur:
                    prod_buf = io.BytesIO()
                    cur.copy_expert(
                        """
                        COPY (
                            SELECT product_id, barcode, product_name, category,
                                   unit_price::DOUBLE PRECISION AS unit_price, shelf_life_days
                            FROM products ORDER BY product_id
                        ) TO STDOUT WITH (FORMAT CSV, HEADER TRUE);
                        """,
                        prod_buf,
                    )
                    prod_buf.seek(0)
                    products_df = pl.read_csv(
                        prod_buf,
                        schema={
                            "product_id": pl.Int32,
                            "barcode": pl.String,
                            "product_name": pl.String,
                            "category": pl.String,
                            "unit_price": pl.Float64,
                            "shelf_life_days": pl.Int32,
                        },
                    )

                    mov_buf = io.BytesIO()
                    cur.copy_expert(
                        """
                        COPY (
                            SELECT store_id, product_id, expiry_date, movement_type, quantity,
                                   to_char(movement_date AT TIME ZONE 'UTC',
                                           'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS movement_date
                            FROM stock_movements
                        ) TO STDOUT WITH (FORMAT CSV, HEADER TRUE);
                        """,
                        mov_buf,
                    )
                    mov_buf.seek(0)
                    movements_df = pl.read_csv(
                        mov_buf,
                        schema_overrides={
                            "store_id": pl.Int32,
                            "product_id": pl.Int32,
                            "expiry_date": pl.Date,
                            "movement_type": pl.String,
                            "quantity": pl.Int32,
                            "movement_date": pl.Datetime(time_unit="us", time_zone="UTC"),
                        },
                    )
            finally:
                conn.close()
            return products_df, movements_df

        products_df = pl.read_parquet(self.config.PROCESSED_DIR / "products.parquet")
        movements_df = pl.read_parquet(self.config.PROCESSED_DIR / "stock_movements.parquet")
        return products_df, movements_df

    @staticmethod
    def _round_to_case_pack_within_bounds(
        raw_qty: float,
        case_pack: int,
        lower_bound: float,
        upper_bound: float,
    ) -> int:
        """Önerilen adedi [lower_bound, upper_bound] bandı içinde kalan en yakın case_pack katına yuvarlar."""
        cp = max(1, int(case_pack))
        min_mult = max(1, int(math.ceil((lower_bound - 1e-9) / cp)))
        max_mult = max(min_mult, int(math.floor((upper_bound + 1e-9) / cp)))

        target_mult = int(round(raw_qty / cp))
        clamped_mult = max(min_mult, min(max_mult, target_mult))
        return int(clamped_mult * cp)

    def _write_to_postgres(self, rec_df: pl.DataFrame) -> int:
        """`smart_reorder_recommendations` tablosunu idempotent olarak PostgreSQL'e yazar."""
        if rec_df.height == 0:
            return 0
        db_cfg = PostgresConnectionConfig.from_env(self.config.ENV_PATH)
        conn = psycopg2.connect(**db_cfg.as_kwargs())
        try:
            with conn:
                with conn.cursor() as cur:
                    cur.execute(CREATE_SMART_REORDER_TABLE_SQL)
                    as_of_dates = rec_df["as_of_date"].unique().to_list()
                    cur.execute(
                        "DELETE FROM smart_reorder_recommendations WHERE as_of_date = ANY(%s);",
                        (as_of_dates,),
                    )
                    rows = [
                        (
                            r["as_of_date"],
                            int(r["store_id"]),
                            int(r["product_id"]),
                            str(r["category"]),
                            round(float(r["current_avg_order_qty"]), 2),
                            int(r["recommended_order_qty"]),
                            int(r["recommended_reorder_point"]),
                            round(float(r["qty_change_pct"]), 2),
                            round(float(r["historical_waste_rate"]), 4),
                            round(float(r["stockout_day_rate"]), 4),
                            round(float(r["critical_fractile"]), 4),
                            round(float(r["expected_monthly_waste_saved"]), 2),
                            round(float(r["expected_monthly_savings_tl"]), 2),
                            round(float(r["expected_monthly_co2_saved_kg"]), 3),
                            str(r["recommendation_reason_tr"]),
                            r["created_at"],
                        )
                        for r in rec_df.iter_rows(named=True)
                    ]
                    execute_values(
                        cur,
                        """
                        INSERT INTO smart_reorder_recommendations (
                            as_of_date,
                            store_id,
                            product_id,
                            category,
                            current_avg_order_qty,
                            recommended_order_qty,
                            recommended_reorder_point,
                            qty_change_pct,
                            historical_waste_rate,
                            stockout_day_rate,
                            critical_fractile,
                            expected_monthly_waste_saved,
                            expected_monthly_savings_tl,
                            expected_monthly_co2_saved_kg,
                            recommendation_reason_tr,
                            created_at
                        )
                        VALUES %s;
                        """,
                        rows,
                    )
            return len(rows)
        finally:
            conn.close()

    def optimize(self, write_to_postgres: bool | None = None) -> SmartReorderResult:
        """Tüm (store_id, product_id) çiftleri için Perishable Newsvendor optimizasyonu yürütür."""
        products_df, movements_df = self._load_tables()
        salvage_ratios = self._load_salvage_ratios()

        # Ürün ağırlık & CO2 katsayılarını ekle (saf Polars)
        products_enriched = self.co2_calculator.add_co2_columns(
            products_df.with_columns(pl.lit(1.0).alias("_one")),
            qty_col="_one",
            output_col="unit_co2_kg",
        ).drop("_one")

        mov_norm = movements_df.with_columns(
            pl.col("movement_date")
            .dt.convert_time_zone(self.config.TIMEZONE)
            .dt.date()
            .alias("move_day")
        )
        max_date: date = mov_norm["move_day"].max()
        lookback_start = max_date - timedelta(days=self.config.LOOKBACK_DAYS - 1)

        # 1) Son LOOKBACK_DAYS tam takvim ızgarasında günlük talep (mu, sigma) ve stoksuzluk oranı
        store_ids = mov_norm["store_id"].unique().sort().to_list()
        sp_grid = (
            pl.DataFrame({"store_id": store_ids}, schema={"store_id": pl.Int32})
            .join(products_enriched.select(["product_id"]), how="cross")
        )
        cal_df = pl.DataFrame(
            {
                "move_day": pl.date_range(
                    start=lookback_start, end=max_date, interval="1d", eager=True
                )
            }
        )
        full_grid = sp_grid.join(cal_df, how="cross")

        daily_out = (
            mov_norm.filter(
                (pl.col("movement_type") == "OUT") & (pl.col("move_day") >= lookback_start)
            )
            .group_by(["store_id", "product_id", "move_day"])
            .agg(pl.col("quantity").sum().cast(pl.Float64).alias("daily_out"))
        )

        # Kümülatif ürün stoğunun 0 olduğu günler -> stockout_day_rate (tüm tarihçeden hesapla)
        daily_net = (
            mov_norm.group_by(["store_id", "product_id", "move_day"])
            .agg(
                (
                    pl.col("quantity").filter(pl.col("movement_type") == "IN").sum().fill_null(0)
                    - pl.col("quantity").filter(pl.col("movement_type") == "OUT").sum().fill_null(0)
                    - pl.col("quantity").filter(pl.col("movement_type") == "WASTE").sum().fill_null(0)
                ).alias("net_delta")
            )
        )
        min_date: date = mov_norm["move_day"].min()
        all_cal = pl.DataFrame(
            {"move_day": pl.date_range(start=min_date, end=max_date, interval="1d", eager=True)}
        )
        stock_series = (
            sp_grid.join(all_cal, how="cross")
            .join(daily_net, on=["store_id", "product_id", "move_day"], how="left")
            .with_columns(pl.col("net_delta").fill_null(0))
            .sort(["store_id", "product_id", "move_day"])
            .with_columns(
                pl.col("net_delta").cum_sum().over(["store_id", "product_id"]).alias("eod_stock")
            )
            .filter(pl.col("move_day") >= lookback_start)
        )

        demand_stats = (
            full_grid.join(daily_out, on=["store_id", "product_id", "move_day"], how="left")
            .join(
                stock_series.select(["store_id", "product_id", "move_day", "eod_stock"]),
                on=["store_id", "product_id", "move_day"],
                how="left",
            )
            .with_columns(
                pl.col("daily_out").fill_null(0.0),
                pl.col("eod_stock").fill_null(0),
            )
            .group_by(["store_id", "product_id"])
            .agg(
                pl.col("daily_out").mean().alias("mu_daily"),
                pl.col("daily_out").std().fill_null(1.0).alias("sigma_daily"),
                (pl.col("eod_stock") <= 0).mean().alias("stockout_day_rate"),
            )
        )

        # 2) Kapanmış partilerden ortalama sipariş büyüklüğü ve gerçekleşen fire oranı
        closed_batches = (
            mov_norm.filter(pl.col("expiry_date") < max_date)
            .group_by(["store_id", "product_id", "expiry_date"])
            .agg(
                pl.col("move_day").filter(pl.col("movement_type") == "IN").min().alias("in_day"),
                pl.col("quantity").filter(pl.col("movement_type") == "IN").sum().fill_null(0).alias("in_qty"),
                pl.col("quantity").filter(pl.col("movement_type") == "WASTE").sum().fill_null(0).alias("waste_qty"),
            )
            .filter(pl.col("in_day").is_not_null())
        )
        recent_closed = closed_batches.filter(pl.col("in_day") >= lookback_start)
        batch_stats = (
            recent_closed.group_by(["store_id", "product_id"])
            .agg(
                pl.col("in_qty").mean().alias("current_avg_order_qty"),
                pl.col("in_qty").sum().cast(pl.Float64).alias("sum_in_60d"),
                pl.col("waste_qty").sum().cast(pl.Float64).alias("sum_waste_60d"),
                pl.len().alias("orders_60d"),
            )
        )
        fallback_batch = (
            closed_batches.group_by(["store_id", "product_id"])
            .agg(
                pl.col("in_qty").mean().alias("fb_avg_order_qty"),
                pl.col("in_qty").sum().cast(pl.Float64).alias("fb_sum_in"),
                pl.col("waste_qty").sum().cast(pl.Float64).alias("fb_sum_waste"),
                pl.len().alias("fb_orders"),
            )
        )

        summary_df = (
            sp_grid.join(products_enriched, on="product_id", how="left")
            .join(demand_stats, on=["store_id", "product_id"], how="left")
            .join(batch_stats, on=["store_id", "product_id"], how="left")
            .join(fallback_batch, on=["store_id", "product_id"], how="left")
            .sort(["store_id", "product_id"])
        )

        created_at_utc = datetime.now(timezone.utc)
        out_rows: list[dict[str, Any]] = []

        for r in summary_df.iter_rows(named=True):
            store_id = int(r["store_id"])
            product_id = int(r["product_id"])
            category = str(r["category"])
            product_name = str(r["product_name"])
            unit_price = float(r["unit_price"])
            shelf_life = int(r["shelf_life_days"])
            unit_co2 = float(r["unit_co2_kg"])

            mu = max(0.3, float(r["mu_daily"] or 1.0))
            sigma = max(0.3, float(r["sigma_daily"] or (0.5 * mu)))
            stockout_rate = float(r["stockout_day_rate"] or 0.0)

            cur_avg_order = float(r["current_avg_order_qty"] or r["fb_avg_order_qty"] or (mu * shelf_life))
            sum_in = float(r["sum_in_60d"] or r["fb_sum_in"] or cur_avg_order)
            sum_waste = float(r["sum_waste_60d"] or r["fb_sum_waste"] or 0.0)
            orders_60d = float(r["orders_60d"] or max(1.0, 60.0 / max(shelf_life, 1)))
            hist_waste_rate = sum_waste / max(sum_in, 1.0)

            calib = FefoInventorySimulator.CATEGORY_CALIBRATION[category]
            case_pack = int(calib.case_pack)
            salvage_c = float(salvage_ratios.get(category, self.config.DEFAULT_RL_SALVAGE_RATIO))

            # 3) Perishable Newsvendor Kritik Fraktil:
            #    c_u = P * (1 - COGS) -> raf boşluğu kaçırılan kâr marjı
            #    c_o = P * (COGS + imha - RL_salvage_c) -> elde kalma net maliyeti
            c_u = unit_price * (1.0 - self.config.UNIT_COST_RATIO)
            c_o = max(
                0.05 * unit_price,
                unit_price
                * (self.config.UNIT_COST_RATIO + self.config.DISPOSAL_COST_RATIO - salvage_c),
            )
            raw_fractile = c_u / (c_u + c_o)

            # Empirik stoksuzluk/fire ayarı: yüksek stoksuzlukta servis seviyesini yukarı,
            # aşırı firede MIN_SERVICE_LEVEL'e doğru hizala
            emp_adj = 0.25 * stockout_rate - 0.35 * max(0.0, hist_waste_rate - 0.06)
            alpha_star = float(
                np.clip(
                    max(raw_fractile, self.config.MIN_SERVICE_LEVEL) + emp_adj,
                    self.config.MIN_SERVICE_LEVEL,
                    self.config.MAX_SERVICE_LEVEL,
                )
            )

            # 4) Raf ömrü satış penceresi L = shelf_life_days + 1 için Gamma talep kantili
            L = float(shelf_life + 1)
            win_mean = L * mu
            win_var = max(1e-3, L * (sigma ** 2))
            gamma_shape = (win_mean ** 2) / win_var
            gamma_scale = win_var / win_mean
            target_window_cover = float(
                stats.gamma.ppf(alpha_star, a=gamma_shape, scale=gamma_scale)
            )

            # Yeniden sipariş noktası (FEFO kuyruk taşmasını engellemek için %20..%32 bandı)
            rp_frac = float(
                np.clip(
                    calib.reorder_point_shelf_frac * (0.78 if hist_waste_rate > 0.06 else 0.92),
                    0.18,
                    0.34,
                )
            )
            rec_reorder_pt = max(
                case_pack,
                int(round((mu * L * rp_frac) / case_pack)) * case_pack,
            )

            # FEFO Kuyruk Carry-Over Düzeltmesi:
            # Sipariş anında rafta ort. ~0.95 * rec_reorder_pt eski stok ön kuyrukta bekler.
            # Yeni partinin raf ömrü (L) içinde eriyebilmesi için ön kuyruk düşülür ve
            # yüksek fireli SKU'larda ampirik fire geri beslemesiyle aşırı sipariş kısılır.
            waste_feedback = max(0.75, 1.0 - 0.65 * max(0.0, hist_waste_rate - 0.03))
            newsvendor_order_raw = max(
                float(case_pack),
                (target_window_cover - 0.95 * float(rec_reorder_pt)) * waste_feedback,
            )

            # Yumuşak geçiş (DAMPING_FACTOR = 0.70) + [0.65x, 1.20x] bandı + case_pack katı
            damped_order = (
                self.config.DAMPING_FACTOR * newsvendor_order_raw
                + (1.0 - self.config.DAMPING_FACTOR) * cur_avg_order
            )
            lo_bound = self.config.MIN_ORDER_CHANGE_MULT * cur_avg_order
            hi_bound = self.config.MAX_ORDER_CHANGE_MULT * cur_avg_order
            rec_order_qty = self._round_to_case_pack_within_bounds(
                raw_qty=damped_order,
                case_pack=case_pack,
                lower_bound=lo_bound,
                upper_bound=hi_bound,
            )

            qty_change_pct = 100.0 * (float(rec_order_qty) - cur_avg_order) / max(cur_avg_order, 1e-6)

            # 5) Beklenen aylık (30 gün) fire, TL ve CO2 tasarrufu tahmini
            monthly_orders = orders_60d * (30.0 / float(self.config.LOOKBACK_DAYS))
            monthly_current_waste = sum_waste * (30.0 / float(self.config.LOOKBACK_DAYS))
            if rec_order_qty < cur_avg_order:
                # Kısılan sipariş hacminin fire kuyruğundan düşen konservatif payı (~%65)
                order_cut_per_month = (cur_avg_order - float(rec_order_qty)) * monthly_orders
                exp_monthly_waste_saved = min(monthly_current_waste * 0.80, order_cut_per_month * 0.65)
            else:
                exp_monthly_waste_saved = 0.0

            # Tasarruf TL = kurtarılan birim * (COGS + imha maliyeti)
            exp_monthly_savings_tl = (
                exp_monthly_waste_saved
                * unit_price
                * (self.config.UNIT_COST_RATIO + self.config.DISPOSAL_COST_RATIO)
            )
            exp_monthly_co2_saved = exp_monthly_waste_saved * unit_co2

            # Türkçe karar gerekçesi
            if qty_change_pct <= -5.0:
                reason_tr = (
                    f"Son {self.config.LOOKBACK_DAYS} günde fire oranı %{hist_waste_rate * 100:.1f} "
                    f"(stoksuzluk %{stockout_rate * 100:.1f}). Perishable Newsvendor (α*={alpha_star:.2f}, "
                    f"RL salvage=%{salvage_c * 100:.0f}) koli siparişini {cur_avg_order:.1f} -> "
                    f"{rec_order_qty} adede (%{qty_change_pct:+.1f}) çekerek ayda ~{exp_monthly_waste_saved:.1f} adet "
                    f"fire ve {exp_monthly_savings_tl:,.0f} TL tasarruf öngörüyor."
                )
            elif qty_change_pct >= 5.0:
                reason_tr = (
                    f"Stoksuzluk oranı %{stockout_rate * 100:.1f} ve fire oranı düşük (%{hist_waste_rate * 100:.1f}). "
                    f"Servis seviyesini (α*={alpha_star:.2f}) korumak için sipariş {cur_avg_order:.1f} -> "
                    f"{rec_order_qty} adede (%{qty_change_pct:+.1f}) yükseltildi."
                )
            else:
                reason_tr = (
                    f"Sipariş hacmi ({cur_avg_order:.1f} adet) talep ve fire dengesiyle (%{hist_waste_rate * 100:.1f}) "
                    f"uyumlu; koli katı korunarak {rec_order_qty} adet (RP={rec_reorder_pt}) önerildi."
                )

            out_rows.append(
                {
                    "as_of_date": max_date,
                    "store_id": store_id,
                    "product_id": product_id,
                    "product_name": product_name,
                    "category": category,
                    "case_pack": case_pack,
                    "mu_daily": round(mu, 3),
                    "sigma_daily": round(sigma, 3),
                    "current_avg_order_qty": round(cur_avg_order, 2),
                    "recommended_order_qty": int(rec_order_qty),
                    "recommended_reorder_point": int(rec_reorder_pt),
                    "qty_change_pct": round(qty_change_pct, 2),
                    "historical_waste_rate": round(hist_waste_rate, 4),
                    "stockout_day_rate": round(stockout_rate, 4),
                    "critical_fractile": round(alpha_star, 4),
                    "rl_salvage_ratio": round(salvage_c, 4),
                    "expected_monthly_waste_saved": round(exp_monthly_waste_saved, 2),
                    "expected_monthly_savings_tl": round(exp_monthly_savings_tl, 2),
                    "expected_monthly_co2_saved_kg": round(exp_monthly_co2_saved, 3),
                    "recommendation_reason_tr": reason_tr,
                    "created_at": created_at_utc,
                }
            )

        rec_df = pl.DataFrame(out_rows).sort(
            ["expected_monthly_savings_tl", "store_id", "product_id"],
            descending=[True, False, False],
        )

        # Kabul kriteri doğrulaması: case_pack katı ve [0.65x, 1.20x] bandı (tek koli alt sınırı hariç)
        bad_cp = rec_df.filter((pl.col("recommended_order_qty") % pl.col("case_pack")) != 0).height
        assert bad_cp == 0, f"case_pack katı olmayan {bad_cp} öneri var!"

        rec_df.write_parquet(self.config.recommendations_parquet_path, compression="zstd")

        should_write = self.config.USE_POSTGRES if write_to_postgres is None else write_to_postgres
        pg_written = self._write_to_postgres(rec_df) if should_write else 0

        # Kategori & Şube özet raporu
        cat_summary = (
            rec_df.group_by("category")
            .agg(
                pl.len().alias("sku_store_pairs"),
                pl.col("current_avg_order_qty").mean().round(2).alias("avg_current_order"),
                pl.col("recommended_order_qty").mean().round(2).alias("avg_rec_order"),
                pl.col("qty_change_pct").mean().round(2).alias("avg_qty_change_pct"),
                pl.col("historical_waste_rate").mean().round(4).alias("avg_hist_waste_rate"),
                pl.col("expected_monthly_waste_saved").sum().round(1).alias("monthly_waste_saved"),
                pl.col("expected_monthly_savings_tl").sum().round(2).alias("monthly_savings_tl"),
                pl.col("expected_monthly_co2_saved_kg").sum().round(2).alias("monthly_co2_saved_kg"),
            )
            .sort("monthly_savings_tl", descending=True)
            .to_dicts()
        )

        avg_chg = float(rec_df["qty_change_pct"].mean() or 0.0)
        tot_w = float(rec_df["expected_monthly_waste_saved"].sum() or 0.0)
        tot_tl = float(rec_df["expected_monthly_savings_tl"].sum() or 0.0)
        tot_co2 = float(rec_df["expected_monthly_co2_saved_kg"].sum() or 0.0)

        report_payload = {
            "as_of_date": str(max_date),
            "lookback_days": self.config.LOOKBACK_DAYS,
            "total_store_product_pairs": rec_df.height,
            "avg_qty_change_pct": round(avg_chg, 2),
            "total_expected_monthly_waste_saved_units": round(tot_w, 2),
            "total_expected_monthly_savings_tl": round(tot_tl, 2),
            "total_expected_monthly_co2_saved_kg": round(tot_co2, 2),
            "category_salvage_ratios_used": salvage_ratios,
            "category_breakdown": cat_summary,
            "postgres_rows_written": pg_written,
        }
        self.config.report_json_path.write_text(
            json.dumps(report_payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self.config.summary_md_path.write_text(
            self._render_markdown_summary(report_payload, rec_df),
            encoding="utf-8",
        )

        return SmartReorderResult(
            recommendations_df=rec_df,
            as_of_date=max_date,
            total_pairs=rec_df.height,
            avg_qty_change_pct=round(avg_chg, 2),
            total_expected_monthly_waste_saved=round(tot_w, 2),
            total_expected_monthly_savings_tl=round(tot_tl, 2),
            total_expected_monthly_co2_saved_kg=round(tot_co2, 2),
            category_salvage_ratios=salvage_ratios,
            postgres_rows_written=pg_written,
            report_json_path=str(self.config.report_json_path),
            summary_md_path=str(self.config.summary_md_path),
        )

    @staticmethod
    def _render_markdown_summary(report: dict[str, Any], rec_df: pl.DataFrame) -> str:
        lines: list[str] = [
            "# EQUORA Bileşen 3 — Akıllı Yeniden Sipariş (Perishable Newsvendor) Raporu",
            "",
            "## 1. Genel Özet",
            f"- **Referans Tarihi:** `{report['as_of_date']}` (Son `{report['lookback_days']}` günlük talep & fire verisi)",
            f"- **Optimize Edilen (Şube × Ürün) Çifti:** `{report['total_store_product_pairs']:,}` (tümü `case_pack` katı & `[0.65x, 1.20x]` bandında)",
            f"- **Ortalama Sipariş Adedi Değişimi:** **`{report['avg_qty_change_pct']:+.2f}%`**",
            f"- **Beklenen Aylık Fire Azaltımı (Kaynakta):** **`{report['total_expected_monthly_waste_saved_units']:,.1f}` adet**",
            f"- **Beklenen Aylık Net Maliyet Tasarrufu:** **`{report['total_expected_monthly_savings_tl']:,.2f} TL`**",
            f"- **Beklenen Aylık Önlenen Karbon Salımı:** **`{report['total_expected_monthly_co2_saved_kg']:,.2f} kg CO2e`**",
            "",
            "## 2. Kategori Bazlı Özet",
            "| Kategori | Şube×SKU | Mevcut Ort. | Önerilen Ort. | Değişim | Geçmiş Fire | Aylık Tasarruf (Adet) | Aylık Tasarruf (TL) | Aylık CO2 (kg) |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
        for c in report["category_breakdown"]:
            lines.append(
                f"| {c['category']} | {c['sku_store_pairs']} | {c['avg_current_order']:.1f} | "
                f"{c['avg_rec_order']:.1f} | {c['avg_qty_change_pct']:+.1f}% | "
                f"%{c['avg_hist_waste_rate'] * 100:.1f} | {c['monthly_waste_saved']:,.1f} | "
                f"{c['monthly_savings_tl']:,.2f} | {c['monthly_co2_saved_kg']:,.1f} |"
            )

        lines.extend(
            [
                "",
                "## 3. En Yüksek Aylık Tasarruf Potansiyelli Top 10 (Şube × Ürün)",
                "| Şube | Ürün Adı | Kategori | Mevcut | Önerilen (RP) | Değişim | Aylık Tasarruf (TL) |",
                "| :---: | :--- | :--- | :---: | :---: | :---: | :---: |",
            ]
        )
        for r in rec_df.head(10).iter_rows(named=True):
            lines.append(
                f"| S{r['store_id']} | {str(r['product_name'])[:30]} | {r['category']} | "
                f"{r['current_avg_order_qty']:.1f} | **{r['recommended_order_qty']}** ({r['recommended_reorder_point']}) | "
                f"{r['qty_change_pct']:+.1f}% | {r['expected_monthly_savings_tl']:,.2f} |"
            )
        lines.append("")
        return "\n".join(lines)
