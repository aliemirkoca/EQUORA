r"""Bileşen 4 — Stateful Kapalı Döngü Market Digital Twin Motoru (EquoraDigitalTwin).

Girdi:
    - Tarihsel `products` ve `stock_movements` (gerçek son gün `T_max` aktif FEFO
      kuyrukları ve 14 günlük satış/indirim geçmişi için).
    - Dondurulmuş Faz 1 `EquoraHurdleModel` + optimal eşik `theta*`.
    - Eğitilmiş Faz 2A.2 `MaskablePPO` (21-boyut).
    - Bileşen 3 `SmartReorderOptimizer` çıktısı (`smart_reorder_recommendations.parquet`).

Çıktı:
    - Gün-gün ilerleyen `step_day() -> DailyTwinSnapshot` API'si (ileride Faz 3
      FastAPI `POST /api/twin/next-day` endpoint'ine doğrudan bağlanabilir).
    - 3 senaryonun (`BASELINE_NO_ACTION`, `EQUORA_PRICING_ONLY`, `EQUORA_FULL`)
      aynı CRN şok matrisi altında 60 günlük KPI serisi (`daily_kpis.parquet`)
      ve haftalık Drift raporu.

Rol:
    - Fiyatlama + Sipariş optimizasyonunun birleşik kapalı döngü etkisini
      (stoksuzluk / lost_sales_units dahil!) dürüstçe ölçer ve 0 negatif stok
      tutarlılığını her gün doğrular.
"""

from __future__ import annotations

import json
import os
import tempfile
from collections import deque
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path
from typing import Any

os.environ.setdefault("KERAS_HOME", str(Path(tempfile.gettempdir()) / "keras_cache"))
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")

import numpy as np
import polars as pl
from sb3_contrib import MaskablePPO

from src.data_pipeline.fefo_simulator import DemandProfileExtractor, FefoInventorySimulator
from src.digital_twin.config import DigitalTwinConfig
from src.digital_twin.drift_monitor import DriftMonitor
from src.ml_pipeline.config import MLConfig
from src.ml_pipeline.esg_calculator import CO2ImpactCalculator
from src.ml_pipeline.hurdle_model import EquoraHurdleModel
from src.rl_pricing.config import RLPricingConfig
from src.rl_pricing.demand_model import CounterfactualDemandModel


@dataclass
class TwinBatch:
    """Digital Twin rafındaki tekil SKT partisi."""

    batch_key: str
    store_id: int
    product_id: int
    in_date: date
    expiry_date: date
    initial_in_qty: int
    remaining_qty: int
    prev_discount: float = 0.0
    daily_out_qty: int = 0


@dataclass
class DailyTwinSnapshot:
    """Tek bir senaryonun tek bir simülasyon gününe ait tam KPI fotoğrafı."""

    scenario: str
    day_idx: int
    sim_date: date
    gross_revenue_tl: float
    market_net_revenue_tl: float
    equora_commission_tl: float
    cogs_tl: float
    waste_units: int
    waste_tl: float
    waste_co2_kg: float
    sold_units: int
    lost_sales_units: int
    lost_sales_tl: float
    stockout_sku_count: int
    total_sku_stores: int
    stockout_rate: float
    discounted_batches: int
    avg_discount_pct: float
    social_aid_ready_pool_units: int
    net_profit_tl: float
    social_economic_value_tl: float
    negative_stock_count: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "scenario": self.scenario,
            "day_idx": self.day_idx,
            "sim_date": self.sim_date,
            "gross_revenue_tl": round(self.gross_revenue_tl, 2),
            "market_net_revenue_tl": round(self.market_net_revenue_tl, 2),
            "equora_commission_tl": round(self.equora_commission_tl, 2),
            "cogs_tl": round(self.cogs_tl, 2),
            "waste_units": int(self.waste_units),
            "waste_tl": round(self.waste_tl, 2),
            "waste_co2_kg": round(self.waste_co2_kg, 3),
            "sold_units": int(self.sold_units),
            "lost_sales_units": int(self.lost_sales_units),
            "lost_sales_tl": round(self.lost_sales_tl, 2),
            "stockout_sku_count": int(self.stockout_sku_count),
            "total_sku_stores": int(self.total_sku_stores),
            "stockout_rate": round(self.stockout_rate, 4),
            "discounted_batches": int(self.discounted_batches),
            "avg_discount_pct": round(self.avg_discount_pct, 2),
            "social_aid_ready_pool_units": int(self.social_aid_ready_pool_units),
            "net_profit_tl": round(self.net_profit_tl, 2),
            "social_economic_value_tl": round(self.social_economic_value_tl, 2),
            "negative_stock_count": int(self.negative_stock_count),
        }


def _weekend_days_left(cur: date, dte: int) -> int:
    n = max(0, int(dte))
    if n == 0:
        return 0
    dow = cur.isoweekday()
    full_w = n // 7
    rem = n % 7
    d_sat = ((6 - dow + 6) % 7) + 1
    d_sun = ((7 - dow + 6) % 7) + 1
    return 2 * full_w + int(rem >= d_sat) + int(rem >= d_sun)


class EquoraDigitalTwin:
    """Stateful, CRN uyumlu kapalı döngü market Digital Twin simülatörü."""

    def __init__(
        self,
        scenario: str,
        twin_config: DigitalTwinConfig,
        rl_config: RLPricingConfig,
        ml_config: MLConfig,
        hurdle_model: EquoraHurdleModel,
        phase1_threshold: float,
        ppo_model: MaskablePPO,
        demand_model: CounterfactualDemandModel,
        products_meta: dict[int, dict[str, Any]],
        category_mapping: dict[str, int],
        smart_reorder_map: dict[tuple[int, int], tuple[int, int]],
        baseline_order_map: dict[tuple[int, int], tuple[int, int]],
        base_mu_map: dict[tuple[int, int], float],
        crn_weather_shocks: dict[tuple[int, int], float],
        crn_demand_seeds: dict[tuple[int, int, int], int],
        crn_order_jitters: dict[tuple[int, int, int], float],
        drift_monitor: DriftMonitor | None = None,
        collect_training_samples: bool = False,
    ) -> None:
        self.scenario = scenario
        self.twin_config = twin_config
        self.rl_config = rl_config
        self.ml_config = ml_config
        self.hurdle_model = hurdle_model
        self.phase1_threshold = float(phase1_threshold)
        self.ppo_model = ppo_model
        self.demand_model = demand_model
        self.products_meta = products_meta
        self.category_mapping = category_mapping
        self.smart_reorder_map = smart_reorder_map
        self.baseline_order_map = baseline_order_map
        self.base_mu_map = base_mu_map
        self.crn_weather_shocks = crn_weather_shocks
        self.crn_demand_seeds = crn_demand_seeds
        self.crn_order_jitters = crn_order_jitters
        self.drift_monitor = drift_monitor
        self.collect_training_samples = bool(collect_training_samples)

        self._feature_index = {
            name: idx for idx, name in enumerate(self.hurdle_model.feature_columns)
        }
        self._n_p1_feats = len(self.hurdle_model.feature_columns)
        self._discount_grid = np.asarray(rl_config.DISCOUNT_GRID, dtype=np.float64)

        # Stateful iç durum
        self.current_day_idx: int = 0
        self.current_date: date = date.today()
        self.store_product_keys: list[tuple[int, int]] = []
        self.queues: dict[tuple[int, int], list[TwinBatch]] = {}
        self.sales_hist: dict[tuple[int, int], deque[float]] = {}
        self.disc_hist: dict[tuple[int, int], deque[float]] = {}
        self.daily_history: list[DailyTwinSnapshot] = []
        self._batch_seq: int = 0
        # Kapalı döngü yeniden eğitim (MLOps Retrain) için yeni rejim örnek tamponları
        self._pending_regime_samples: dict[str, list[dict[str, Any]]] = {}
        self._closed_regime_samples: list[dict[str, Any]] = []

    def initialize_state(
        self,
        start_date: date,
        initial_queues: dict[tuple[int, int], list[TwinBatch]],
        initial_sales_hist: dict[tuple[int, int], list[float]],
        initial_disc_hist: dict[tuple[int, int], list[float]],
    ) -> None:
        """Tarihsel T_max son gününden tüm FEFO kuyruklarını ve 14 günlük geçmişi derin kopyalar."""
        self.current_day_idx = 0
        self.current_date = start_date
        self.store_product_keys = sorted(initial_queues.keys())
        self.queues = {
            k: [
                TwinBatch(
                    batch_key=b.batch_key,
                    store_id=b.store_id,
                    product_id=b.product_id,
                    in_date=b.in_date,
                    expiry_date=b.expiry_date,
                    initial_in_qty=b.initial_in_qty,
                    remaining_qty=b.remaining_qty,
                    prev_discount=b.prev_discount,
                    daily_out_qty=b.daily_out_qty,
                )
                for b in batches
            ]
            for k, batches in initial_queues.items()
        }
        self.sales_hist = {
            k: deque(list(v)[-14:], maxlen=14) for k, v in initial_sales_hist.items()
        }
        self.disc_hist = {
            k: deque(list(v)[-3:], maxlen=3) for k, v in initial_disc_hist.items()
        }
        self.daily_history = []
        self._pending_regime_samples = {}
        self._closed_regime_samples = []

    def _finalize_regime_batch(self, batch_key: str, final_waste_qty: int, close_day_idx: int) -> None:
        """Kapanan partinin bekleyen yeni-rejim özellik satırlarını kesin fire etiketiyle eşler."""
        if not self.collect_training_samples:
            return
        rows = self._pending_regime_samples.pop(batch_key, None)
        if not rows:
            return
        will_expire = 1 if final_waste_qty > 0 else 0
        for row in rows:
            row["final_waste_qty"] = int(final_waste_qty)
            row["will_expire_unsold"] = int(will_expire)
            row["close_day_idx"] = int(close_day_idx)
            self._closed_regime_samples.append(row)

    def export_closed_regime_df(self) -> pl.DataFrame:
        """Kapalı döngüde kapanmış tüm yeni-rejim özellik + hedef satırlarını Polars DataFrame döndürür."""
        if not self._closed_regime_samples:
            return pl.DataFrame()
        return pl.DataFrame(self._closed_regime_samples)

    def _compute_vel_stats(self, key: tuple[int, int]) -> tuple[float, float, float, float, float, float]:
        """Son 14 gün satış ve 3 gün gecikmeli indirim istatistiklerini hesaplar."""
        sh = self.sales_hist[key]
        dh = self.disc_hist[key]
        arr = np.asarray(sh, dtype=np.float64) if len(sh) > 0 else np.zeros(1, dtype=np.float64)
        vel_3d = float(np.mean(arr[-3:])) if len(arr) >= 1 else 0.0
        vel_7d = float(np.mean(arr[-7:])) if len(arr) >= 1 else 0.0
        vel_14d = float(np.mean(arr)) if len(arr) >= 1 else 0.0
        vel_std_7d = float(np.std(arr[-7:], ddof=1)) if len(arr[-7:]) >= 2 else 0.0

        lag1_disc = float(dh[-1]) if len(dh) >= 1 else 0.0
        roll3_disc = float(np.mean(dh)) if len(dh) >= 1 else 0.0
        return vel_3d, vel_7d, vel_14d, vel_std_7d, lag1_disc, roll3_disc

    def _score_batch_phase1_and_rl(
        self,
        batch: TwinBatch,
        upstream_qty: int,
        active_batch_count: int,
        vel_3d: float,
        vel_7d: float,
        vel_14d: float,
        vel_std_7d: float,
        lag1_disc: float,
        roll3_disc: float,
        sim_day: date,
        choose_rl_discount: bool,
        day_idx: int | None = None,
    ) -> tuple[float, float, float, float, float]:
        """Tek bir parti için Faz 1 (p_hat, q_hat, w_hat, risk_index) ve opsiyonel RL indirimini üretir."""
        pmeta = self.products_meta[batch.product_id]
        dte = (batch.expiry_date - sim_day).days
        rem = float(batch.remaining_qty)
        up = float(upstream_qty)
        eff = rem + up
        init_in = float(max(batch.initial_in_qty, 1))
        shelf = float(max(int(pmeta["shelf_life_days"]), 1))
        days_since_in = float(max(0, (sim_day - batch.in_date).days))
        remaining_ratio = rem / init_in
        life_ratio = float(dte) / shelf
        demand_momentum = vel_3d / (vel_14d + 1e-5)
        days_of_cover = eff / (vel_7d + 1e-5)
        risk_index = days_of_cover / max(float(dte), 0.5)

        dow = sim_day.isoweekday()
        is_weekend = 1.0 if dow >= 6 else 0.0
        is_payday = 1.0 if sim_day.day in (1, 2, 3, 15, 16, 17) else 0.0
        wknd_left = float(_weekend_days_left(sim_day, dte))
        cat_code = float(self.category_mapping.get(str(pmeta["category"]), 0))
        unit_price = float(pmeta["unit_price"])

        feat_map = {
            "upstream_fefo_qty": up,
            "effective_stock_qty": eff,
            "active_batch_count": float(active_batch_count),
            "remaining_qty": rem,
            "initial_in_qty": init_in,
            "daily_out_qty": float(batch.daily_out_qty),
            "days_to_expiry": float(dte),
            "remaining_ratio": remaining_ratio,
            "life_ratio": life_ratio,
            "days_since_in": days_since_in,
            "vel_3d": vel_3d,
            "vel_7d": vel_7d,
            "vel_14d": vel_14d,
            "vel_std_7d": vel_std_7d,
            "demand_momentum": demand_momentum,
            "days_of_cover": days_of_cover,
            "risk_index": risk_index,
            "lag1_discount_rate": lag1_disc,
            "rolling_3d_avg_discount": roll3_disc,
            "day_of_week": float(dow),
            "is_weekend": is_weekend,
            "is_payday_window": is_payday,
            "weekend_days_left": wknd_left,
            "category_code": cat_code,
            "store_id": float(batch.store_id),
            "unit_price": unit_price,
            "shelf_life_days": shelf,
        }
        x = np.zeros(self._n_p1_feats, dtype=np.float64)
        for name, idx in self._feature_index.items():
            x[idx] = feat_map.get(name, 0.0)

        p_hat, q_hat, w_hat = self.hurdle_model.predict_single_fast(x, rem)

        # Kapalı döngü adaptif yeniden eğitim için 27 özellik vektörünü sakla (0 <= DTE <= 6)
        if self.collect_training_samples and 0 <= dte <= 6:
            sample_row: dict[str, Any] = {
                "batch_id": batch.batch_key,
                "first_in_date": batch.in_date,
                "snapshot_date": sim_day,
                "day_idx": int((day_idx + 1) if day_idx is not None else (self.current_day_idx + 1)),
                "p_hat_v1": float(p_hat),
                "q_hat_v1": float(q_hat),
                "w_hat_v1": float(w_hat),
            }
            sample_row.update(feat_map)
            self._pending_regime_samples.setdefault(batch.batch_key, []).append(sample_row)

        if not choose_rl_discount:
            return p_hat, q_hat, w_hat, risk_index, 0.0

        # Operasyonel Perakende Koruma Kuralları (Kapalı Döngü Marj Koruması):
        # 1) Yeni kamyondan inmiş taze stoğa (days_since_in == 0) veya raf ömrünün
        #    ilk 1/3'ündeki ürüne (life_ratio > 0.67) indirim etiketi basılmaz.
        # 2) Yalnızca FEFO kuyruğunun en önündeki (upstream_qty == 0) ve indirim
        #    penceresindeki (2 <= DTE <= 4) yüksek riskli partiler indirime girer.
        # 3) DTE <= 1 gününde mevcut indirim korunur (monotonluk) ve kalan Faz 2B'ye hazırlanır.
        if dte > self.rl_config.DISCOUNT_START_MAX_DTE:
            return p_hat, q_hat, w_hat, risk_index, batch.prev_discount
        if dte < self.rl_config.DISCOUNT_STOP_DTE:
            return p_hat, q_hat, w_hat, risk_index, batch.prev_discount
        if (days_since_in < 1.0 or life_ratio > 0.67 or upstream_qty > 0) and batch.prev_discount <= 1e-9:
            return p_hat, q_hat, w_hat, risk_index, 0.0

        # 21 boyutlu Faz 2A.2 RL gözlem vektörü (EquoraDiscountEnv._get_obs ile birebir aynı)
        cat_elast = self.demand_model.get_category_elasticity(str(pmeta["category"]))
        store_mult = self.demand_model.get_store_multiplier(batch.store_id)
        steps_left = max(1, dte - self.rl_config.DISCOUNT_STOP_DTE + 1)
        max_win_steps = max(
            1, self.rl_config.DISCOUNT_START_MAX_DTE - self.rl_config.DISCOUNT_STOP_DTE + 1
        )
        unit_co2_shadow = (
            float(pmeta["unit_weight_kg"])
            * float(pmeta["co2_factor_kg_per_kg"])
            * self.rl_config.CO2_SHADOW_PRICE_TL_PER_KG
        )

        obs = np.array(
            [
                np.clip(remaining_ratio, 0.0, 1.0),
                np.clip(eff / (2.0 * init_in), 0.0, 1.0),
                np.clip(up / max(eff, 1.0), 0.0, 1.0),
                np.clip(float(dte) / float(max(self.rl_config.DISCOUNT_START_MAX_DTE, 1)), 0.0, 1.0),
                np.clip(life_ratio, 0.0, 1.0),
                np.clip(p_hat, 0.0, 1.0),
                np.clip(q_hat / max(rem, 1.0), 0.0, 1.0),
                np.clip(risk_index / 4.0, 0.0, 1.0),
                np.clip(vel_7d / 35.0, 0.0, 1.0),
                np.clip(demand_momentum / 2.5, 0.0, 1.0),
                np.clip(unit_price / 850.0, 0.0, 1.0),
                np.clip((cat_elast - 0.5) / 1.5, 0.0, 1.0),
                np.clip(batch.prev_discount / 0.50, 0.0, 1.0),
                is_weekend,
                np.clip(wknd_left / 2.0, 0.0, 1.0),
                is_payday,
                np.clip(cat_code / 5.0, 0.0, 1.0),
                np.clip((store_mult - 0.70) / 0.60, 0.0, 1.0),
                np.clip(float(steps_left) / float(max_win_steps), 0.0, 1.0),
                np.clip((vel_7d * float(steps_left)) / max(eff, 1.0), 0.0, 2.0) / 2.0,
                np.clip(unit_co2_shadow / max(unit_price, 1.0), 0.0, 1.0),
            ],
            dtype=np.float32,
        )
        obs = np.nan_to_num(obs, nan=0.0, posinf=1.0, neginf=0.0)

        # Aksiyon maskesi: monotonluk + Faz 1 eşik kapısı
        mask = np.ones(len(self._discount_grid), dtype=bool)
        if self.rl_config.ENFORCE_MONOTONIC_DISCOUNT:
            mask &= self._discount_grid >= (batch.prev_discount - 1e-9)
        if (
            self.rl_config.GATE_WITH_PHASE1_THRESHOLD
            and p_hat < self.phase1_threshold
            and batch.prev_discount <= 1e-9
        ):
            mask[:] = False
            mask[0] = True
        if not np.any(mask):
            mask[0] = True

        act_idx, _ = self.ppo_model.predict(obs, action_masks=mask, deterministic=True)
        chosen_disc = float(self._discount_grid[int(act_idx)])
        return p_hat, q_hat, w_hat, risk_index, chosen_disc

    # -------------------------------------------------------------------------
    # Günlük Kapalı Döngü Adımı — Faz 3 FastAPI `POST /api/twin/next-day` Uyumlu
    # -------------------------------------------------------------------------
    def step_day(self) -> DailyTwinSnapshot:
        """Simülasyonu tam 1 iş günü ilerletir ve gün sonu KPI fotoğrafını döndürür."""
        sim_day = self.current_date
        d_idx = self.current_day_idx
        is_weekend = sim_day.isoweekday() >= 6
        is_payday = sim_day.day in (1, 2, 3, 15, 16, 17)

        use_rl_pricing = self.scenario in ("EQUORA_PRICING_ONLY", "EQUORA_FULL")
        use_smart_reorder = self.scenario == "EQUORA_FULL"

        day_gross_rev = 0.0
        day_market_net = 0.0
        day_comm = 0.0
        day_cogs = 0.0
        day_waste_units = 0
        day_waste_tl = 0.0
        day_waste_co2 = 0.0
        day_sold_units = 0
        day_lost_units = 0
        day_lost_tl = 0.0
        stockout_skus = 0
        discounted_batches = 0
        disc_rate_sum = 0.0
        social_aid_pool = 0
        neg_stock_cnt = 0

        for key in self.store_product_keys:
            store_id, product_id = key
            pmeta = self.products_meta[product_id]
            cat = str(pmeta["category"])
            unit_price = float(pmeta["unit_price"])
            shelf_life = int(pmeta["shelf_life_days"])
            unit_co2 = float(pmeta["unit_weight_kg"]) * float(pmeta["co2_factor_kg_per_kg"])
            calib = FefoInventorySimulator.CATEGORY_CALIBRATION[cat]
            case_pack = int(calib.case_pack)

            batches = self.queues[key]

            # -----------------------------------------------------------------
            # 1) 00:01 — Süresi dolan partileri WASTE kaydet ve DriftMonitor'a bildir
            # -----------------------------------------------------------------
            fresh_batches: list[TwinBatch] = []
            for b in batches:
                if b.expiry_date < sim_day and b.remaining_qty > 0:
                    w_qty = int(b.remaining_qty)
                    day_waste_units += w_qty
                    day_waste_tl += float(w_qty) * unit_price
                    day_waste_co2 += float(w_qty) * unit_co2
                    if self.drift_monitor is not None:
                        self.drift_monitor.record_batch_closed(self.scenario, b.batch_key, w_qty)
                    self._finalize_regime_batch(b.batch_key, w_qty, close_day_idx=d_idx + 1)
                    b.remaining_qty = 0
                elif b.remaining_qty > 0:
                    fresh_batches.append(b)
            batches = fresh_batches

            # -----------------------------------------------------------------
            # 2) 07:00 — Stok Yenileme (IN): Baseline Kuralı vs. Smart Reorder
            # -----------------------------------------------------------------
            active_stock = sum(b.remaining_qty for b in batches)
            if use_smart_reorder:
                order_qty, reorder_point = self.smart_reorder_map[key]
            else:
                order_qty, reorder_point = self.baseline_order_map[key]

            if active_stock <= reorder_point:
                jitter = self.crn_order_jitters[(store_id, product_id, d_idx)]
                in_qty = max(
                    case_pack,
                    int(round((order_qty * jitter) / case_pack)) * case_pack,
                )
                exp_date = sim_day + timedelta(days=shelf_life)
                merged = False
                for b in batches:
                    if b.expiry_date == exp_date:
                        b.remaining_qty += in_qty
                        b.initial_in_qty += in_qty
                        merged = True
                        break
                if not merged:
                    self._batch_seq += 1
                    batches.append(
                        TwinBatch(
                            batch_key=f"TWIN_{self.scenario}_{store_id}_{product_id}_{exp_date.strftime('%Y%m%d')}_{self._batch_seq}",
                            store_id=store_id,
                            product_id=product_id,
                            in_date=sim_day,
                            expiry_date=exp_date,
                            initial_in_qty=in_qty,
                            remaining_qty=in_qty,
                        )
                    )
                batches.sort(key=lambda x: x.expiry_date)

            if not batches:
                self.queues[key] = []
                self.sales_hist[key].append(0.0)
                self.disc_hist[key].append(0.0)
                stockout_skus += 1
                continue

            # -----------------------------------------------------------------
            # 3) 07:30 — Fiyatlama Kararı (Faz 1 -> MaskablePPO + Drift Kaydı)
            # -----------------------------------------------------------------
            vel_3d, vel_7d, vel_14d, vel_std_7d, lag1_disc, roll3_disc = self._compute_vel_stats(key)
            active_cnt = len(batches)
            cum_up = 0
            batch_discounts: list[float] = []

            for b in batches:
                dte = (b.expiry_date - sim_day).days
                p_hat, _, w_hat, risk_idx, chosen_d = self._score_batch_phase1_and_rl(
                    batch=b,
                    upstream_qty=cum_up,
                    active_batch_count=active_cnt,
                    vel_3d=vel_3d,
                    vel_7d=vel_7d,
                    vel_14d=vel_14d,
                    vel_std_7d=vel_std_7d,
                    lag1_disc=lag1_disc,
                    roll3_disc=roll3_disc,
                    sim_day=sim_day,
                    choose_rl_discount=use_rl_pricing,
                    day_idx=d_idx,
                )
                # DriftMonitor kaydı: DTE 2..4 penceresindeki tüm partiler izlenir
                if self.drift_monitor is not None and 2 <= dte <= 4:
                    self.drift_monitor.record_prediction(
                        scenario=self.scenario,
                        batch_key=b.batch_key,
                        day_idx=d_idx,
                        dte=dte,
                        p_hat=p_hat,
                        w_hat=w_hat,
                        risk_index=risk_idx,
                        vel_7d=vel_7d,
                    )
                batch_discounts.append(chosen_d)
                if chosen_d > 1e-9:
                    discounted_batches += 1
                    disc_rate_sum += chosen_d
                cum_up += b.remaining_qty

            # -----------------------------------------------------------------
            # 4) 08:00-22:00 — FEFO Satış (OUT) ve Stoksuzluk (Lost Sales)
            # -----------------------------------------------------------------
            earliest = batches[0]
            earliest_d = batch_discounts[0]
            earliest_dte = (earliest.expiry_date - sim_day).days
            w_shock = self.crn_weather_shocks[(store_id, d_idx)]
            base_mu = self.base_mu_map[key]

            exp_mu, _ = self.demand_model.expected_daily_demand(
                base_mu=base_mu,
                category=cat,
                discount_rate=earliest_d,
                days_to_expiry=earliest_dte,
                is_weekend=is_weekend,
                is_payday_window=is_payday,
                prev_discount_rate=lag1_disc,
                weather_multiplier=w_shock,
            )

            # Ortak Rastgele Sayılarla (CRN) Gamma-Poisson talep örneklemesi
            rng = np.random.default_rng(self.crn_demand_seeds[(store_id, product_id, d_idx)])
            if exp_mu <= 0.05 or rng.random() < self.demand_model.profile.zero_sale_prob * 0.5:
                realized_demand = 0
            else:
                disp = self.demand_model.get_dispersion(cat)
                shape = 1.0 / max(disp * disp, 0.05)
                scale = exp_mu / shape
                lam = float(rng.gamma(shape=shape, scale=scale))
                realized_demand = int(rng.poisson(max(lam, 0.0)))

            rem_demand = realized_demand
            sku_total_sold = 0
            sku_weighted_disc = 0.0
            remaining_batches: list[TwinBatch] = []

            for b, b_disc in zip(batches, batch_discounts):
                b.prev_discount = b_disc
                if rem_demand > 0 and b.remaining_qty > 0:
                    sold = min(b.remaining_qty, rem_demand)
                    b.remaining_qty -= sold
                    b.daily_out_qty = sold
                    rem_demand -= sold
                    sku_total_sold += sold
                    sku_weighted_disc += float(sold) * b_disc

                    g_rev = float(sold) * unit_price * (1.0 - b_disc)
                    comm = g_rev * self.twin_config.EQUORA_COMMISSION_RATE if b_disc > 1e-9 else 0.0
                    day_gross_rev += g_rev
                    day_comm += comm
                    day_market_net += g_rev - comm
                    day_cogs += float(sold) * unit_price * self.twin_config.UNIT_COST_RATIO
                else:
                    b.daily_out_qty = 0

                if b.remaining_qty < 0:
                    neg_stock_cnt += 1

                if b.remaining_qty == 0:
                    # Parti SKT'den önce tamamen tükendi -> 0 fire ile kapandı
                    if self.drift_monitor is not None:
                        self.drift_monitor.record_batch_closed(self.scenario, b.batch_key, 0)
                    self._finalize_regime_batch(b.batch_key, 0, close_day_idx=d_idx + 1)
                else:
                    # Faz 2B hazırlığı: EQUORA senaryolarında DTE=1 gün sonu artık havuzu
                    if use_rl_pricing and (b.expiry_date - sim_day).days == 1:
                        social_aid_pool += b.remaining_qty
                    remaining_batches.append(b)

            day_sold_units += sku_total_sold
            if rem_demand > 0:
                day_lost_units += rem_demand
                day_lost_tl += float(rem_demand) * unit_price
                stockout_skus += 1

            self.queues[key] = remaining_batches
            self.sales_hist[key].append(float(sku_total_sold))
            avg_day_disc = (sku_weighted_disc / float(sku_total_sold)) if sku_total_sold > 0 else 0.0
            self.disc_hist[key].append(avg_day_disc)

        assert neg_stock_cnt == 0, f"Digital Twin negatif stok hatası ({self.scenario}, gün {d_idx})"

        # 5) Gün Sonu Net Kâr ve Sosyal-Ekonomik Değer Muhasebesi
        #    Net Kâr = Market Net Cirosu - Satılan Malın Maliyeti (COGS) - Fire Maliyeti (COGS + İmha)
        waste_cost_tl = day_waste_tl * (
            self.twin_config.UNIT_COST_RATIO + self.twin_config.DISPOSAL_COST_RATIO
        )
        net_profit_tl = day_market_net - day_cogs - waste_cost_tl
        # Ekosistem Sosyal-Ekonomik Değer = Brüt Gelir - COGS - Fire Maliyeti - CO2 Gölge Maliyeti
        social_econ_tl = (
            day_gross_rev
            - day_cogs
            - waste_cost_tl
            - day_waste_co2 * self.twin_config.CO2_SHADOW_PRICE_TL_PER_KG
        )

        total_skus = max(len(self.store_product_keys), 1)
        snap = DailyTwinSnapshot(
            scenario=self.scenario,
            day_idx=d_idx + 1,
            sim_date=sim_day,
            gross_revenue_tl=day_gross_rev,
            market_net_revenue_tl=day_market_net,
            equora_commission_tl=day_comm,
            cogs_tl=day_cogs,
            waste_units=day_waste_units,
            waste_tl=day_waste_tl,
            waste_co2_kg=day_waste_co2,
            sold_units=day_sold_units,
            lost_sales_units=day_lost_units,
            lost_sales_tl=day_lost_tl,
            stockout_sku_count=stockout_skus,
            total_sku_stores=total_skus,
            stockout_rate=float(stockout_skus) / float(total_skus),
            discounted_batches=discounted_batches,
            avg_discount_pct=(
                100.0 * disc_rate_sum / float(discounted_batches) if discounted_batches > 0 else 0.0
            ),
            social_aid_ready_pool_units=social_aid_pool,
            net_profit_tl=net_profit_tl,
            social_economic_value_tl=social_econ_tl,
            negative_stock_count=neg_stock_cnt,
        )
        self.daily_history.append(snap)
        self.current_day_idx += 1
        self.current_date = self.current_date + timedelta(days=1)
        return snap

    def run_days(self, n_days: int) -> list[DailyTwinSnapshot]:
        """N ardışık günü kapalı döngüde yürütür."""
        return [self.step_day() for _ in range(n_days)]

    # -------------------------------------------------------------------------
    # Fabrika Metodu: Tarihsel Veriden 3 Özdeş Başlangıçlı CRN Twin Oluşturucu
    # -------------------------------------------------------------------------
    @classmethod
    def build_scenario_suite(
        cls,
        twin_config: DigitalTwinConfig,
        rl_config: RLPricingConfig,
        ml_config: MLConfig,
        smart_reorder_df: pl.DataFrame,
        collect_training_samples: bool = False,
    ) -> tuple[dict[str, EquoraDigitalTwin], DriftMonitor, date]:
        """Tarihsel T_max son gününden 3 senaryo için birebir aynı CRN başlangıcını kurar."""
        products_df = pl.read_parquet(ml_config.products_parquet_path)
        movements_df = pl.read_parquet(ml_config.movements_parquet_path)

        co2_calc = CO2ImpactCalculator()
        products_enriched = co2_calc.add_co2_columns(
            products_df.with_columns(pl.lit(1.0).alias("_one")),
            qty_col="_one",
            output_col="_u_co2",
        ).drop("_u_co2", "_one")

        products_meta: dict[int, dict[str, Any]] = {
            int(r["product_id"]): dict(r) for r in products_enriched.iter_rows(named=True)
        }

        feat_schema = json.loads(ml_config.feature_columns_path.read_text(encoding="utf-8"))
        category_mapping: dict[str, int] = {
            str(k): int(v) for k, v in feat_schema["category_mapping"].items()
        }
        th_payload = json.loads(ml_config.threshold_path.read_text(encoding="utf-8"))
        # Kapalı döngüde aynı parti ardışık günlerde tekrar değerlendirildiği için
        # kümülatif yanlış alarm marj erimesini önleyen parti-bazlı ekonomik eşik (theta*_batch) kullanılır.
        phase1_theta = float(
            th_payload.get("economic_action_window_batch", {}).get(
                "optimal_threshold",
                th_payload["optimal_threshold"],
            )
        )

        eval_rep = json.loads(ml_config.eval_report_path.read_text(encoding="utf-8"))
        ref_pr_auc = float(eval_rep["test_classification_dte_ge_2"]["optimal_theta"]["pr_auc"])

        hurdle_model = EquoraHurdleModel.load(ml_config)
        ppo_model = MaskablePPO.load(
            str(rl_config.ppo_model_path),
            device="cpu",
            custom_objects={
                "learning_rate": 0.0,
                "lr_schedule": lambda _: 0.0,
                "clip_range": lambda _: 0.2,
            },
        )
        profile = DemandProfileExtractor().extract()
        demand_model = CounterfactualDemandModel(rl_config, profile=profile)

        # Tarihsel hareketleri TR iş gününe normalize et
        mov_norm = movements_df.with_columns(
            pl.col("movement_date")
            .dt.convert_time_zone(twin_config.TIMEZONE)
            .dt.date()
            .alias("move_day")
        )
        t_max: date = mov_norm["move_day"].max()
        sim_start_date = t_max + timedelta(days=1)
        hist_start = t_max - timedelta(days=13)
        store_ids = sorted(int(s) for s in mov_norm["store_id"].unique().to_list())
        product_ids = sorted(products_meta.keys())

        # Aktif FEFO kuyruklarını T_max gün sonu itibarıyla çıkar
        batch_bal = (
            mov_norm.group_by(["store_id", "product_id", "expiry_date"])
            .agg(
                pl.col("move_day").filter(pl.col("movement_type") == "IN").min().alias("in_date"),
                pl.col("quantity").filter(pl.col("movement_type") == "IN").sum().fill_null(0).alias("tot_in"),
                pl.col("quantity").filter(pl.col("movement_type") == "OUT").sum().fill_null(0).alias("tot_out"),
                pl.col("quantity").filter(pl.col("movement_type") == "WASTE").sum().fill_null(0).alias("tot_waste"),
            )
            .with_columns((pl.col("tot_in") - pl.col("tot_out") - pl.col("tot_waste")).alias("rem"))
            .filter((pl.col("expiry_date") >= t_max) & (pl.col("rem") > 0))
            .sort(["store_id", "product_id", "expiry_date"])
        )

        initial_queues: dict[tuple[int, int], list[TwinBatch]] = {
            (s, p): [] for s in store_ids for p in product_ids
        }
        for r in batch_bal.iter_rows(named=True):
            k = (int(r["store_id"]), int(r["product_id"]))
            exp_d = r["expiry_date"]
            initial_queues[k].append(
                TwinBatch(
                    batch_key=f"INIT_S{k[0]}_P{k[1]}_{exp_d.strftime('%Y%m%d')}",
                    store_id=k[0],
                    product_id=k[1],
                    in_date=r["in_date"],
                    expiry_date=exp_d,
                    initial_in_qty=int(r["tot_in"]),
                    remaining_qty=int(r["rem"]),
                )
            )

        # Son 14 gün satış & indirim geçmişi
        daily_out = (
            mov_norm.filter((pl.col("movement_type") == "OUT") & (pl.col("move_day") >= hist_start))
            .group_by(["store_id", "product_id", "move_day"])
            .agg(
                pl.col("quantity").sum().cast(pl.Float64).alias("qty"),
                (
                    (pl.col("quantity").cast(pl.Float64) * pl.col("discount_rate")).sum()
                    / pl.col("quantity").sum().cast(pl.Float64)
                ).alias("disc"),
            )
        )
        out_map = {
            (int(r["store_id"]), int(r["product_id"]), r["move_day"]): (float(r["qty"]), float(r["disc"]))
            for r in daily_out.iter_rows(named=True)
        }
        hist_days = [hist_start + timedelta(days=i) for i in range(14)]
        initial_sales_hist: dict[tuple[int, int], list[float]] = {}
        initial_disc_hist: dict[tuple[int, int], list[float]] = {}
        for k in initial_queues:
            initial_sales_hist[k] = [out_map.get((k[0], k[1], d), (0.0, 0.0))[0] for d in hist_days]
            initial_disc_hist[k] = [out_map.get((k[0], k[1], d), (0.0, 0.0))[1] for d in hist_days[-3:]]

        # Smart Reorder vs. Baseline sipariş haritaları + ürün baz talep hızı (mu_base)
        smart_map: dict[tuple[int, int], tuple[int, int]] = {}
        baseline_map: dict[tuple[int, int], tuple[int, int]] = {}
        base_mu_map: dict[tuple[int, int], float] = {}

        for r in smart_reorder_df.iter_rows(named=True):
            k = (int(r["store_id"]), int(r["product_id"]))
            cat = str(r["category"])
            calib = FefoInventorySimulator.CATEGORY_CALIBRATION[cat]
            cp = int(calib.case_pack)
            shelf = int(products_meta[k[1]]["shelf_life_days"])
            mu_est = max(0.5, float(r["mu_daily"]))
            base_mu_map[k] = mu_est

            # Baseline sipariş: tarihsel ortalama sipariş adedi + standart reorder point
            cur_ord = max(cp, int(round(float(r["current_avg_order_qty"]) / cp)) * cp)
            base_rp = max(
                cp,
                int(round((mu_est * (shelf + 1) * calib.reorder_point_shelf_frac) / cp)) * cp,
            )
            baseline_map[k] = (cur_ord, base_rp)
            smart_map[k] = (int(r["recommended_order_qty"]), int(r["recommended_reorder_point"]))

        # Ortak Rastgele Sayılar (CRN): Tüm 3 senaryo birebir aynı hava, talep ve koli şoklarını görür
        rng = np.random.default_rng(twin_config.SEED)
        crn_weather: dict[tuple[int, int], float] = {}
        for s in store_ids:
            for d_idx in range(twin_config.SIM_DAYS):
                w_mult = (
                    profile.weather_shock_multiplier
                    if rng.random() < profile.weather_shock_prob
                    else 1.0
                )
                seasonal = 1.0 + 0.08 * float(np.sin(2.0 * np.pi * d_idx / 45.0 + s))
                crn_weather[(s, d_idx)] = float(w_mult * seasonal)

        crn_seeds: dict[tuple[int, int, int], int] = {}
        crn_jitters: dict[tuple[int, int, int], float] = {}
        for s in store_ids:
            for p in product_ids:
                for d_idx in range(twin_config.SIM_DAYS):
                    crn_seeds[(s, p, d_idx)] = int(rng.integers(1, 2**31 - 1))
                    crn_jitters[(s, p, d_idx)] = float(rng.choice([0.9, 1.0, 1.0, 1.15]))

        drift_monitor = DriftMonitor.from_phase1_reference(
            config=twin_config,
            features_parquet_path=ml_config.features_path,
            ref_pr_auc=ref_pr_auc,
        )

        suite: dict[str, EquoraDigitalTwin] = {}
        for scen in twin_config.SCENARIOS:
            twin = cls(
                scenario=scen,
                twin_config=twin_config,
                rl_config=rl_config,
                ml_config=ml_config,
                hurdle_model=hurdle_model,
                phase1_threshold=phase1_theta,
                ppo_model=ppo_model,
                demand_model=demand_model,
                products_meta=products_meta,
                category_mapping=category_mapping,
                smart_reorder_map=smart_map,
                baseline_order_map=baseline_map,
                base_mu_map=base_mu_map,
                crn_weather_shocks=crn_weather,
                crn_demand_seeds=crn_seeds,
                crn_order_jitters=crn_jitters,
                drift_monitor=drift_monitor,
                collect_training_samples=collect_training_samples,
            )
            twin.initialize_state(
                start_date=sim_start_date,
                initial_queues=initial_queues,
                initial_sales_hist=initial_sales_hist,
                initial_disc_hist=initial_disc_hist,
            )
            suite[scen] = twin

        return suite, drift_monitor, sim_start_date
