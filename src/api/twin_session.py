"""Faz 3A — Etkileşimli Canlı Digital Twin Oturum Yöneticisi (`src/api/twin_session.py`).

Girdi:
    - `EquoraDataRepository` (60 günlük ön-hesaplanmış KPI verisi için) ve
      `EquoraDigitalTwin` (canlı gün-gün CRN adım simülasyonu için).

Çıktı:
    - `get_state()`: Ekran 3 için kümülatif zaman serisi, 3 senaryo özet kartları
      ve haftalık PSI / PR-AUC / WAPE Drift tablosunu döndürür.
    - `reset(max_days, seed)`: 3 paralel senaryoyu Gün 0'dan başlatır.
    - `advance(days=1..14)`: 3 senaryoyu CRN ile eşzamanlı ilerletir.

Rol:
    - İlk açılışta sıfır bekleme ile 60 günlük ön-hesaplanmış raporu gösterir;
      kullanıcı "Canlı Mod"a geçip "+1 Gün İlerlet" dediğinde gerçek
      `EquoraDigitalTwin.step_day()` motorunu thread-safe biçimde çalıştırır.
"""

from __future__ import annotations

import os
import tempfile
import threading
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING, Any

import polars as pl

from src.api.repository import EquoraDataRepository

if TYPE_CHECKING:
    from src.digital_twin.drift_monitor import DriftMonitor
    from src.digital_twin.twin_engine import EquoraDigitalTwin


class LiveTwinSessionManager:
    """Thread-safe ön-hesaplanmış + canlı adım-adım Digital Twin oturum yöneticisi."""

    def __init__(self, repo: EquoraDataRepository) -> None:
        self.repo = repo
        self._lock = threading.Lock()

        self.mode: str = "precomputed"
        self._max_days: int = 60
        self._current_day: int = 0
        self._sim_start_date: date | None = None
        self._suite: dict[str, EquoraDigitalTwin] | None = None
        self._drift_monitor: DriftMonitor | None = None
        self._live_rows: list[dict[str, Any]] = []
        self._scenarios: tuple[str, ...] = (
            "BASELINE_NO_ACTION",
            "EQUORA_PRICING_ONLY",
            "EQUORA_FULL",
        )

    @staticmethod
    def _build_chart_series(daily_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """3 senaryonun günlük ve kümülatif verilerini Recharts dostu gün-bazlı satırlara çevirir."""
        by_day: dict[int, dict[str, dict[str, Any]]] = {}
        for r in daily_rows:
            d = int(r["day_idx"])
            by_day.setdefault(d, {})[str(r["scenario"])] = r

        cum: dict[str, dict[str, float]] = {
            s: {
                "waste": 0.0,
                "co2": 0.0,
                "net_profit": 0.0,
                "social_econ": 0.0,
                "commission": 0.0,
            }
            for s in ("BASELINE_NO_ACTION", "EQUORA_PRICING_ONLY", "EQUORA_FULL")
        }

        series: list[dict[str, Any]] = []
        for day_idx in sorted(by_day.keys()):
            bucket = by_day[day_idx]
            sample = next(iter(bucket.values()))
            point: dict[str, Any] = {
                "day_idx": day_idx,
                "sim_date": str(sample["sim_date"]),
            }
            for scen, short in (
                ("BASELINE_NO_ACTION", "baseline"),
                ("EQUORA_PRICING_ONLY", "pricing"),
                ("EQUORA_FULL", "full"),
            ):
                row = bucket.get(scen)
                if row is not None:
                    cum[scen]["waste"] += float(row["waste_units"])
                    cum[scen]["co2"] += float(row["waste_co2_kg"])
                    cum[scen]["net_profit"] += float(row["net_profit_tl"])
                    cum[scen]["social_econ"] += float(row["social_economic_value_tl"])
                    cum[scen]["commission"] += float(row["equora_commission_tl"])
                    point[f"{short}_stockout_pct"] = round(float(row["stockout_rate"]) * 100.0, 2)
                    point[f"{short}_social_aid_pool"] = int(row["social_aid_ready_pool_units"])
                point[f"{short}_cum_waste"] = round(cum[scen]["waste"], 1)
                point[f"{short}_cum_co2_tons"] = round(cum[scen]["co2"] / 1000.0, 3)
                point[f"{short}_cum_net_profit_tl"] = round(cum[scen]["net_profit"], 2)
                point[f"{short}_cum_social_econ_tl"] = round(cum[scen]["social_econ"], 2)

            # Kümülatif önlenen CO2 (ton): Baseline - Senaryo
            base_co2 = cum["BASELINE_NO_ACTION"]["co2"]
            point["pricing_prevented_co2_tons"] = round(
                max(0.0, base_co2 - cum["EQUORA_PRICING_ONLY"]["co2"]) / 1000.0, 3
            )
            point["full_prevented_co2_tons"] = round(
                max(0.0, base_co2 - cum["EQUORA_FULL"]["co2"]) / 1000.0, 3
            )
            series.append(point)
        return series

    @staticmethod
    def _summarize_live_rows(
        daily_rows: list[dict[str, Any]],
        scenarios: tuple[str, ...],
    ) -> list[dict[str, Any]]:
        """Canlı oturumda şu ana kadar üretilen günler için 3 senaryo özetini hesaplar."""
        if not daily_rows:
            return [
                {
                    "scenario": scen,
                    "total_gross_revenue_tl": 0.0,
                    "total_market_net_revenue_tl": 0.0,
                    "total_equora_commission_tl": 0.0,
                    "total_waste_units": 0,
                    "total_waste_co2_kg": 0.0,
                    "total_sold_units": 0,
                    "total_lost_sales_units": 0,
                    "avg_stockout_rate_pct": 0.0,
                    "total_social_aid_pool_units": 0,
                    "total_net_profit_tl": 0.0,
                    "total_social_economic_value_tl": 0.0,
                    "waste_reduction_vs_baseline_pct": 0.0,
                    "co2_saved_vs_baseline_kg": 0.0,
                    "net_profit_lift_vs_baseline_tl": 0.0,
                    "social_econ_lift_vs_baseline_tl": 0.0,
                }
                for scen in scenarios
            ]

        df = pl.DataFrame(daily_rows)
        agg = (
            df.group_by("scenario", maintain_order=True)
            .agg(
                pl.col("gross_revenue_tl").sum().round(2).alias("total_gross_revenue_tl"),
                pl.col("market_net_revenue_tl").sum().round(2).alias("total_market_net_revenue_tl"),
                pl.col("equora_commission_tl").sum().round(2).alias("total_equora_commission_tl"),
                pl.col("waste_units").sum().alias("total_waste_units"),
                pl.col("waste_co2_kg").sum().round(2).alias("total_waste_co2_kg"),
                pl.col("sold_units").sum().alias("total_sold_units"),
                pl.col("lost_sales_units").sum().alias("total_lost_sales_units"),
                (pl.col("stockout_rate").mean() * 100.0).round(2).alias("avg_stockout_rate_pct"),
                pl.col("social_aid_ready_pool_units").sum().alias("total_social_aid_pool_units"),
                pl.col("net_profit_tl").sum().round(2).alias("total_net_profit_tl"),
                pl.col("social_economic_value_tl").sum().round(2).alias("total_social_economic_value_tl"),
            )
            .to_dicts()
        )
        by_s = {x["scenario"]: x for x in agg}
        ordered = [by_s[s] for s in scenarios if s in by_s]
        base = by_s.get("BASELINE_NO_ACTION")
        if base is not None:
            for s in ordered:
                s["waste_reduction_vs_baseline_pct"] = round(
                    100.0
                    * (base["total_waste_units"] - s["total_waste_units"])
                    / max(base["total_waste_units"], 1),
                    2,
                )
                s["co2_saved_vs_baseline_kg"] = round(
                    base["total_waste_co2_kg"] - s["total_waste_co2_kg"], 2
                )
                s["net_profit_lift_vs_baseline_tl"] = round(
                    s["total_net_profit_tl"] - base["total_net_profit_tl"], 2
                )
                s["social_econ_lift_vs_baseline_tl"] = round(
                    s["total_social_economic_value_tl"] - base["total_social_economic_value_tl"],
                    2,
                )
        return ordered

    def get_state(self, force_precomputed: bool = False) -> dict[str, Any]:
        """Güncel (ön-hesaplanmış veya canlı adım-adım) Digital Twin durumunu döndürür."""
        with self._lock:
            if force_precomputed or self.mode == "precomputed" or self._suite is None:
                self.mode = "precomputed"
                pre = self.repo.get_precomputed_twin_kpis()
                rep = pre["report"]
                daily_rows = pre["daily_rows"]
                return {
                    "mode": "precomputed",
                    "data_source": pre["data_source"],
                    "current_day": int(rep.get("sim_days", 60)),
                    "max_days": int(rep.get("sim_days", 60)),
                    "sim_start_date": rep.get("sim_start_date"),
                    "sim_end_date": rep.get("sim_end_date"),
                    "total_negative_stock_count": int(rep.get("total_negative_stock_count", 0)),
                    "scenario_summaries": rep.get("scenario_summaries", []),
                    "daily_series": self._build_chart_series(daily_rows),
                    "drift_reports": rep.get("drift_reports", {}),
                }

            # Canlı etkileşimli mod
            assert self._drift_monitor is not None
            drift_reps = {
                s: self._drift_monitor.summarize_scenario(s, sim_days=max(1, self._current_day))
                for s in self._scenarios
            }
            sim_end = str(self._live_rows[-1]["sim_date"]) if self._live_rows else None
            neg_tot = sum(int(r.get("negative_stock_count", 0)) for r in self._live_rows)
            return {
                "mode": "live_interactive",
                "data_source": self.repo.data_source,
                "current_day": self._current_day,
                "max_days": self._max_days,
                "sim_start_date": str(self._sim_start_date) if self._sim_start_date else None,
                "sim_end_date": sim_end,
                "total_negative_stock_count": neg_tot,
                "scenario_summaries": self._summarize_live_rows(self._live_rows, self._scenarios),
                "daily_series": self._build_chart_series(self._live_rows),
                "drift_reports": drift_reps,
            }

    def reset(self, max_days: int = 60, seed: int = 101) -> dict[str, Any]:
        """Canlı etkileşimli 3 senaryolu Digital Twin oturumunu Gün 0'dan başlatır."""
        with self._lock:
            os.environ.setdefault("KERAS_HOME", str(Path(tempfile.gettempdir()) / "keras_cache"))
            os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
            os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")

            from src.digital_twin.config import DigitalTwinConfig
            from src.digital_twin.twin_engine import EquoraDigitalTwin
            from src.ml_pipeline.config import MLConfig
            from src.rl_pricing.config import RLPricingConfig

            twin_cfg = DigitalTwinConfig(
                SIM_DAYS=max_days,
                SEED=seed,
                USE_POSTGRES=False,
            )
            rl_cfg = RLPricingConfig(USE_POSTGRES=False)
            ml_cfg = MLConfig(USE_POSTGRES=False)
            sr_df = pl.read_parquet(
                self.repo.root / "data" / "inventory" / "smart_reorder_recommendations.parquet"
            )
            suite, drift_mon, start_d = EquoraDigitalTwin.build_scenario_suite(
                twin_config=twin_cfg,
                rl_config=rl_cfg,
                ml_config=ml_cfg,
                smart_reorder_df=sr_df,
            )
            self._suite = suite
            self._drift_monitor = drift_mon
            self._sim_start_date = start_d
            self._max_days = int(max_days)
            self._current_day = 0
            self._live_rows = []
            self.mode = "live_interactive"

        return self.get_state()

    def advance(self, days: int = 1) -> dict[str, Any]:
        """Canlı Digital Twin'i 3 senaryoda eşzamanlı olarak `+days` gün ilerletir."""
        with self._lock:
            if self.mode != "live_interactive" or self._suite is None:
                # Henüz başlatılmadıysa otomatik Gün 0'dan başlat
                pass

        if self.mode != "live_interactive" or self._suite is None:
            self.reset(max_days=self._max_days)

        with self._lock:
            assert self._suite is not None
            remaining = max(0, self._max_days - self._current_day)
            steps = min(int(days), remaining)
            for _ in range(steps):
                for scen in self._scenarios:
                    snap = self._suite[scen].step_day()
                    d_dict = snap.to_dict()
                    d_dict["sim_date"] = str(d_dict["sim_date"])
                    self._live_rows.append(d_dict)
                self._current_day += 1

        return self.get_state()
