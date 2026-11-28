"""Faz 3B — RL Ortamı, Smart Reorder, Digital Twin & Retrain Kontrat Testleri (`tests/test_rl_and_twin.py`).

Girdi:
    - `EquoraDiscountEnv`, `SmartReorderOptimizer` Parquet çıktısı,
      `EquoraDigitalTwin` (5 günlük 3 senaryo CRN smoke koşusu) ve
      `reports/phase2_digital_twin/retrain_report.json`.

Çıktı:
    - 21-boyut gözlem/maske monotonluğu, 252 SKU koli/bant sınırları,
      5 günlük 0-negatif-stok bütünlüğü ve kapalı döngü retrain şeması doğrulaması.

Rol:
    - Faz 2A.2 + Faz 2 Smart Reorder + Faz 2 Digital Twin + Faz 3B Retrain
      katmanlarının regresyona uğramadığını hızlı biçimde garanti eder.
"""

from __future__ import annotations

import json
import math
import os
import tempfile
from pathlib import Path

os.environ.setdefault("KERAS_HOME", str(Path(tempfile.gettempdir()) / "keras_cache"))
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")

import numpy as np
import polars as pl

from src.data_pipeline.fefo_simulator import DemandProfileExtractor, FefoInventorySimulator
from src.digital_twin.config import DigitalTwinConfig
from src.digital_twin.twin_engine import EquoraDigitalTwin
from src.ml_pipeline.config import MLConfig
from src.ml_pipeline.hurdle_model import EquoraHurdleModel
from src.rl_pricing.config import RLPricingConfig
from src.rl_pricing.demand_model import CounterfactualDemandModel
from src.rl_pricing.discount_env import EquoraDiscountEnv
from src.rl_pricing.episode_builder import DiscountEpisodeBuilder


def test_discount_env_obs_shape_and_monotonic_mask() -> None:
    ml_cfg = MLConfig(USE_POSTGRES=False)
    rl_cfg = RLPricingConfig(USE_POSTGRES=False)
    pool = DiscountEpisodeBuilder(rl_cfg, ml_cfg).build()
    assert pool.batch_overlap == 0
    assert len(pool.test_episodes) >= 10

    hurdle = EquoraHurdleModel.load(ml_cfg)
    th_payload = json.loads(ml_cfg.threshold_path.read_text(encoding="utf-8"))
    theta = float(th_payload["optimal_threshold"])
    demand_model = CounterfactualDemandModel(rl_cfg, profile=DemandProfileExtractor().extract())

    env = EquoraDiscountEnv(
        episodes=pool.test_episodes[:20],
        config=rl_cfg,
        demand_model=demand_model,
        hurdle_model=hurdle,
        phase1_threshold=theta,
        seed=42,
    )

    rng = np.random.default_rng(42)
    total_monotonic_violations = 0

    for ep_idx in range(10):
        obs, _ = env.reset(options={"episode_idx": ep_idx})
        assert obs.shape == (21,)
        assert np.all(np.isfinite(obs))
        assert float(np.min(obs)) >= 0.0 - 1e-6
        assert float(np.max(obs)) <= 1.0 + 1e-6

        done = False
        prev_disc = 0.0
        while not done:
            mask = env.action_masks()
            valid_actions = np.flatnonzero(mask)
            assert len(valid_actions) >= 1
            act = int(rng.choice(valid_actions))
            chosen_disc = float(rl_cfg.DISCOUNT_GRID[act])
            assert chosen_disc >= prev_disc - 1e-9
            prev_disc = chosen_disc

            obs, reward, terminated, truncated, info = env.step(act)
            assert obs.shape == (21,)
            assert np.all(np.isfinite(obs))
            assert math.isfinite(float(reward))
            done = bool(terminated or truncated)
            if done:
                total_monotonic_violations += int(info.get("monotonic_violations", 0))

    assert total_monotonic_violations == 0


def test_smart_reorder_bounds_and_case_pack() -> None:
    ml_cfg = MLConfig(USE_POSTGRES=False)
    sr_path = ml_cfg.PROJECT_ROOT / "data" / "inventory" / "smart_reorder_recommendations.parquet"
    assert sr_path.exists()

    df = pl.read_parquet(sr_path)
    assert df.height == 252

    for row in df.iter_rows(named=True):
        cat = str(row["category"])
        cp = int(FefoInventorySimulator.CATEGORY_CALIBRATION[cat].case_pack)
        cur_ord = float(row["current_avg_order_qty"])
        rec_ord = int(row["recommended_order_qty"])
        assert rec_ord > 0
        assert rec_ord % cp == 0, f"case_pack ihlali: {cat} rec={rec_ord}, cp={cp}"

        # Koli yuvarlama toleransıyla [0.65x, 1.20x] bandı kontrolü
        lo = max(cp, int(math.floor((cur_ord * 0.65) / cp)) * cp)
        hi = max(cp, int(math.ceil((cur_ord * 1.20) / cp)) * cp)
        assert lo <= rec_ord <= hi, f"Bant dışı sipariş: {cat} cur={cur_ord}, rec={rec_ord}, [{lo}, {hi}]"


def test_digital_twin_5day_smoke_zero_negative_stock() -> None:
    ml_cfg = MLConfig(USE_POSTGRES=False)
    rl_cfg = RLPricingConfig(USE_POSTGRES=False)
    twin_cfg = DigitalTwinConfig(SIM_DAYS=5, SEED=101, USE_POSTGRES=False)
    sr_df = pl.read_parquet(
        ml_cfg.PROJECT_ROOT / "data" / "inventory" / "smart_reorder_recommendations.parquet"
    )

    suite, _, _ = EquoraDigitalTwin.build_scenario_suite(
        twin_config=twin_cfg,
        rl_config=rl_cfg,
        ml_config=ml_cfg,
        smart_reorder_df=sr_df,
    )
    assert set(suite.keys()) == {"BASELINE_NO_ACTION", "EQUORA_PRICING_ONLY", "EQUORA_FULL"}

    for scen, twin in suite.items():
        snaps = twin.run_days(5)
        assert len(snaps) == 5
        for s in snaps:
            assert s.negative_stock_count == 0, f"{scen} negatif stok!"
            assert math.isfinite(s.gross_revenue_tl)
            assert math.isfinite(s.net_profit_tl)
            assert math.isfinite(s.social_economic_value_tl)
            assert math.isfinite(s.waste_co2_kg)
            assert s.waste_units >= 0


def test_closed_loop_retrain_report_contract() -> None:
    ml_cfg = MLConfig(USE_POSTGRES=False)
    rep_path = ml_cfg.PROJECT_ROOT / "reports" / "phase2_digital_twin" / "retrain_report.json"
    v2_dir = ml_cfg.PROJECT_ROOT / "models" / "hurdle_v2_adapted"
    v1_dir = ml_cfg.PROJECT_ROOT / "models" / "hurdle_v1"

    assert v1_dir.exists() and (v1_dir / "classifier.pkl").exists()
    assert v2_dir.exists() and (v2_dir / "classifier.pkl").exists()
    assert rep_path.exists()

    rep = json.loads(rep_path.read_text(encoding="utf-8"))
    assert rep["available"] is True
    assert rep["zero_batch_overlap_verified"] is True
    for side in ("before", "after"):
        assert "pr_auc" in rep[side]
        assert "brier_score" in rep[side]
        assert "wape_pct" in rep[side]
        assert "mae_units" in rep[side]
    assert "improvement" in rep
