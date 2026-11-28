"""Faz 3B — Faz 1 ML Pipeline & TreeSHAP Bilimsel Bütünlük Testleri (`tests/test_ml_pipeline.py`).

Girdi:
    - `data/ml/features.parquet`, `models/hurdle_v1/`, `reports/phase1_eval/`.

Çıktı:
    - Sızıntısız grup-zaman bölmesi, özellik sağlığı, Hurdle tahmin sınırları,
      TreeSHAP toplamsallık (efficiency) aksiyomu ve rapor şeması doğrulamaları.

Rol:
    - Mevcut eğitilmiş Faz 1 & Faz 1.5 artifact'lerinin veri sızıntısı olmadan ve
      matematiksel tutarlılıkla çalıştığını < 10 sn içinde garanti eder.
"""

from __future__ import annotations

import json

import numpy as np
import polars as pl

from src.ml_pipeline.config import MLConfig
from src.ml_pipeline.hurdle_model import EquoraHurdleModel
from src.ml_pipeline.splitter import GroupTemporalSplitter


def test_group_temporal_split_zero_leakage() -> None:
    cfg = MLConfig(USE_POSTGRES=False)
    lf = pl.scan_parquet(cfg.features_path)
    split = GroupTemporalSplitter(cfg).split(lf)

    tr_ids = set(split.train_df["batch_id"].unique().to_list())
    va_ids = set(split.val_df["batch_id"].unique().to_list())
    te_ids = set(split.test_df["batch_id"].unique().to_list())

    assert len(tr_ids & va_ids) == 0
    assert len(tr_ids & te_ids) == 0
    assert len(va_ids & te_ids) == 0

    assert split.train_df["first_in_date"].max() <= split.val_df["first_in_date"].min()
    assert split.val_df["first_in_date"].max() <= split.test_df["first_in_date"].min()


def test_features_no_nan_or_inf() -> None:
    cfg = MLConfig(USE_POSTGRES=False)
    df = pl.read_parquet(cfg.features_path)
    schema = json.loads(cfg.feature_columns_path.read_text(encoding="utf-8"))
    feat_cols: list[str] = list(schema["feature_columns"])
    assert len(feat_cols) == 27

    X = df.select([pl.col(c).cast(pl.Float64) for c in feat_cols]).to_numpy()
    assert np.all(np.isfinite(X)), "Özellik matrisinde NaN veya Inf tespit edildi!"

    risk_idx = df["risk_index"].to_numpy()
    rem_ratio = df["remaining_ratio"].to_numpy()
    assert float(np.min(risk_idx)) >= 0.0
    assert float(np.min(rem_ratio)) >= 0.0
    assert float(np.max(rem_ratio)) <= 1.0001


def test_hurdle_prediction_bounds() -> None:
    cfg = MLConfig(USE_POSTGRES=False)
    model = EquoraHurdleModel.load(cfg)
    df = pl.read_parquet(cfg.features_path).head(500)

    preds = model.predict_hurdle(df, threshold=0.54)
    rem = df["remaining_qty"].to_numpy().astype(np.float64)

    assert np.all((preds.waste_probability >= 0.0) & (preds.waste_probability <= 1.0))
    assert np.all(preds.predicted_waste_qty >= 0.0)
    assert np.all(preds.predicted_waste_qty <= rem + 1e-6)
    assert np.all(preds.expected_waste_qty >= 0.0)
    assert np.all(preds.expected_waste_qty <= rem + 1e-6)
    assert np.all(np.isfinite(preds.expected_waste_qty))


def test_treeshap_efficiency_axiom() -> None:
    """50 rastgele satırda base_value + sum(shap) == LightGBM raw_score (1e-4 tolerans)."""
    cfg = MLConfig(USE_POSTGRES=False)
    model = EquoraHurdleModel.load(cfg)
    assert model.classifier is not None

    df = pl.read_parquet(cfg.features_path).sample(n=50, seed=42)
    X = df.select([pl.col(c).cast(pl.Float64) for c in model.feature_columns]).to_numpy()

    booster = model.classifier.booster_
    contrib = booster.predict(X, pred_contrib=True)
    raw_margin = booster.predict(X, raw_score=True)

    # Son sütun base_value, ilk N sütun özellik Shapley katkılarıdır
    reconstructed = np.sum(contrib, axis=1)
    max_abs_err = float(np.max(np.abs(reconstructed - raw_margin)))
    assert max_abs_err < 1e-4, f"TreeSHAP toplamsallık hatası yüksek: {max_abs_err}"


def test_tweedie_and_eval_reports_exist() -> None:
    cfg = MLConfig(USE_POSTGRES=False)
    tweedie_path = cfg.MODEL_DIR / "tweedie_benchmark.pkl"
    shap_summary_path = cfg.REPORT_DIR / "shap_global_summary.json"

    assert tweedie_path.exists()
    assert cfg.eval_report_path.exists()
    assert shap_summary_path.exists()

    eval_rep = json.loads(cfg.eval_report_path.read_text(encoding="utf-8"))
    assert "hurdle_vs_tweedie_ablation" in eval_rep
    assert "business_metrics_test" in eval_rep

    shap_rep = json.loads(shap_summary_path.read_text(encoding="utf-8"))
    assert len(shap_rep.get("classifier_global_shap", [])) >= 10
