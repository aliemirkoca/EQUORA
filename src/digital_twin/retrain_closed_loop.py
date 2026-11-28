r"""Faz 3B / Bileşen 1 — Kapalı Döngü Adaptif Yeniden Eğitim (ClosedLoopRetrainer).

Girdi:
    - Dondurulmuş Faz 1 referans modeli (`models/hurdle_v1/`).
    - Tarihsel Faz 1 özellik seti (`data/ml/features.parquet`).
    - Faz 2 Smart Reorder çıktısı (`data/inventory/smart_reorder_recommendations.parquet`)
      ve 60 günlük `EQUORA_FULL` kapalı döngü Digital Twin koşusu.

Çıktı:
    - `data/digital_twin/regime_train_d1_30.parquet`: Gün 1..30 yeni rejim kapanmış parti satırları.
    - `models/hurdle_v2_adapted/`: Tarihsel veri (%30 ağırlık) + yeni rejim (%100 ağırlık) ile
      domain-adapted eğitilmiş yeni Hurdle modeli (orijinal `models/hurdle_v1/` korunur!).
    - `reports/phase2_digital_twin/retrain_report.json`: Gün 31..60 (DTE 2..4) Out-of-Time
      penceresinde Retrain Öncesi (`hurdle_v1`) vs. Retrain Sonrası (`hurdle_v2_adapted`)
      PR-AUC, ROC-AUC, Brier Score, ECE, WAPE ve MAE karşılaştırması.
    - `reports/phase2_digital_twin/retrain_summary.md`: Jüriye hazır Türkçe özet rapor.

Rol:
    - `EQUORA_FULL` müdahalesinin fire oranını %61 -> %36 bandına çekmesiyle oluşan
      **Performative Shift** problemini çözer ve MLOps kapalı döngü yeniden eğitim
      toparlanmasını sızıntısız Out-of-Time deneyle kanıtlar. Sıfır Pandas (saf Polars).
"""

from __future__ import annotations

import argparse
import json
import os
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

os.environ.setdefault("KERAS_HOME", str(Path(tempfile.gettempdir()) / "keras_cache"))
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")

import numpy as np
import polars as pl
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    mean_absolute_error,
    roc_auc_score,
    root_mean_squared_error,
)

from src.digital_twin.config import DigitalTwinConfig
from src.digital_twin.twin_engine import EquoraDigitalTwin
from src.ml_pipeline.config import MLConfig
from src.ml_pipeline.hurdle_model import EquoraHurdleModel
from src.ml_pipeline.splitter import GroupTemporalSplitter


class ClosedLoopRetrainer:
    """Performative Shift adaptasyonu için ağırlıklı harmanlama (domain adaptation) motoru."""

    def __init__(
        self,
        sim_days: int = 60,
        split_day: int = 30,
        seed: int = 101,
        hist_weight: float = 0.30,
        new_regime_weight: float = 1.00,
    ) -> None:
        self.sim_days = int(sim_days)
        self.split_day = int(split_day)
        self.seed = int(seed)
        self.hist_weight = float(hist_weight)
        self.new_regime_weight = float(new_regime_weight)

        self.ml_cfg = MLConfig(USE_POSTGRES=False)
        self.twin_cfg = DigitalTwinConfig(
            SIM_DAYS=self.sim_days,
            SEED=self.seed,
            USE_POSTGRES=False,
        )
        self.adapted_model_dir = self.ml_cfg.PROJECT_ROOT / "models" / "hurdle_v2_adapted"
        self.regime_train_path = (
            self.twin_cfg.OUTPUT_DIR / f"regime_train_d1_{self.split_day}.parquet"
        )
        self.retrain_report_path = self.twin_cfg.REPORT_DIR / "retrain_report.json"
        self.retrain_summary_path = self.twin_cfg.REPORT_DIR / "retrain_summary.md"

    @staticmethod
    def _evaluate_model_on_window(
        model: EquoraHurdleModel,
        eval_df: pl.DataFrame,
    ) -> dict[str, Any]:
        """Verilen Out-of-Time penceresinde sınıflandırma, kalibrasyon ve regresyon metriklerini ölçer."""
        preds = model.predict_hurdle(eval_df, threshold=0.54)
        y_cls = eval_df["will_expire_unsold"].to_numpy().astype(np.int32)
        y_qty = eval_df["final_waste_qty"].to_numpy().astype(np.float64)

        p_hat = np.clip(preds.waste_probability.astype(np.float64), 0.0, 1.0)
        w_hat = preds.expected_waste_qty.astype(np.float64)
        q_hat = preds.predicted_waste_qty.astype(np.float64)

        roc_auc = float(roc_auc_score(y_cls, p_hat)) if len(np.unique(y_cls)) >= 2 else 0.0
        pr_auc = float(average_precision_score(y_cls, p_hat)) if len(np.unique(y_cls)) >= 2 else 0.0
        brier = float(brier_score_loss(y_cls, p_hat))
        ece = EquoraHurdleModel.compute_ece(y_cls, p_hat, n_bins=10)

        mae = float(mean_absolute_error(y_qty, w_hat))
        rmse = float(root_mean_squared_error(y_qty, w_hat))
        wape = float(np.sum(np.abs(y_qty - w_hat)) / max(float(np.sum(np.abs(y_qty))), 1e-9))

        pos_mask = y_qty > 0
        if int(np.sum(pos_mask)) > 0:
            cond_wape = float(
                np.sum(np.abs(y_qty[pos_mask] - q_hat[pos_mask]))
                / max(float(np.sum(np.abs(y_qty[pos_mask]))), 1e-9)
            )
            cond_mae = float(mean_absolute_error(y_qty[pos_mask], q_hat[pos_mask]))
        else:
            cond_wape = 0.0
            cond_mae = 0.0

        return {
            "eval_rows": int(eval_df.height),
            "unique_batches": int(eval_df["batch_id"].n_unique()),
            "actual_waste_rate_pct": round(float(np.mean(y_cls)) * 100.0, 2),
            "predicted_mean_prob_pct": round(float(np.mean(p_hat)) * 100.0, 2),
            "calibration_gap_pct": round(abs(float(np.mean(p_hat)) - float(np.mean(y_cls))) * 100.0, 2),
            "pr_auc": round(pr_auc, 4),
            "roc_auc": round(roc_auc, 4),
            "brier_score": round(brier, 5),
            "ece_10bin": round(ece, 5),
            "wape_pct": round(wape * 100.0, 2),
            "mae_units": round(mae, 4),
            "rmse_units": round(rmse, 4),
            "conditional_wape_pct": round(cond_wape * 100.0, 2),
            "conditional_mae_units": round(cond_mae, 4),
        }

    def run(self) -> dict[str, Any]:
        """60G EQUORA_FULL toplama -> Gün 1..30 harmanlı eğitim -> Gün 31..60 OOT kıyaslama."""
        t0 = time.perf_counter()
        from src.rl_pricing.config import RLPricingConfig

        self.twin_cfg.ensure_directories()
        self.adapted_model_dir.mkdir(parents=True, exist_ok=True)
        rl_cfg = RLPricingConfig(USE_POSTGRES=False)

        sr_path = (
            self.ml_cfg.PROJECT_ROOT
            / "data"
            / "inventory"
            / "smart_reorder_recommendations.parquet"
        )
        smart_reorder_df = pl.read_parquet(sr_path)

        # 1) 60 günlük EQUORA_FULL koşusunu özellik toplayıcı açık şekilde yürüt
        suite, _, sim_start = EquoraDigitalTwin.build_scenario_suite(
            twin_config=self.twin_cfg,
            rl_config=rl_cfg,
            ml_config=self.ml_cfg,
            smart_reorder_df=smart_reorder_df,
            collect_training_samples=True,
        )
        twin_full = suite["EQUORA_FULL"]
        twin_full.run_days(self.sim_days)

        regime_df = twin_full.export_closed_regime_df()
        if regime_df.height == 0:
            raise RuntimeError("Digital Twin koşusunda kapanmış yeni-rejim örneği toplanamadı.")

        # 2) Parti bazlı kesin Out-of-Time bölünme (sıfır batch_id sızıntısı!)
        #    Adaptasyon penceresi: close_day_idx <= split_day (Gün 1..30 içinde kapanmış partiler)
        #    Gelecek test penceresi: close_day_idx > split_day VE day_idx > split_day (Gün 31..60)
        adapt_pool_df = regime_df.filter(pl.col("close_day_idx") <= self.split_day)
        adapt_pool_df.write_parquet(self.regime_train_path)

        oot_eval_df = regime_df.filter(
            (pl.col("close_day_idx") > self.split_day)
            & (pl.col("day_idx") > self.split_day)
            & (pl.col("days_to_expiry") >= 2)
            & (pl.col("days_to_expiry") <= 4)
        )

        adapt_batches = set(adapt_pool_df["batch_id"].unique().to_list())
        oot_batches = set(oot_eval_df["batch_id"].unique().to_list())
        assert len(adapt_batches & oot_batches) == 0, "Adaptasyon ve OOT test partileri çakışıyor!"

        # Adaptasyon havuzunu kronolojik parti bazında %80 train / %20 val ayır
        batch_order = (
            adapt_pool_df.group_by("batch_id")
            .agg(pl.col("close_day_idx").max().alias("close_day"))
            .sort(["close_day", "batch_id"])
        )
        n_adapt_b = batch_order.height
        val_cut = max(1, int(round(n_adapt_b * 0.78)))
        new_train_ids = batch_order.head(val_cut).select("batch_id")
        new_val_ids = batch_order.tail(max(1, n_adapt_b - val_cut)).select("batch_id")

        new_train_df = adapt_pool_df.join(new_train_ids, on="batch_id", how="semi")
        new_val_df = adapt_pool_df.join(new_val_ids, on="batch_id", how="semi")

        # 3) Tarihsel Faz 1 Train seti (%30 ağırlık) + Yeni Rejim Train (%100 ağırlık) harmanlama
        hist_features_lf = pl.scan_parquet(self.ml_cfg.features_path)
        hist_split = GroupTemporalSplitter(self.ml_cfg).split(hist_features_lf)
        hist_train_df = hist_split.train_df

        v1_model = EquoraHurdleModel.load(self.ml_cfg)
        feat_cols = list(v1_model.feature_columns)
        cat_cols = list(v1_model.categorical_features)

        def _align_schema(df: pl.DataFrame) -> pl.DataFrame:
            exprs = [
                pl.col("batch_id").cast(pl.String),
                pl.col("first_in_date").cast(pl.Date),
                pl.col("final_waste_qty").cast(pl.Float64),
                pl.col("will_expire_unsold").cast(pl.Int32),
            ]
            for c in feat_cols:
                exprs.append(pl.col(c).cast(pl.Float64))
            return df.select(exprs)

        hist_aligned = _align_schema(hist_train_df)
        new_train_aligned = _align_schema(new_train_df)
        new_val_aligned = _align_schema(new_val_df)

        blended_train_df = pl.concat([hist_aligned, new_train_aligned], how="vertical")
        sample_weights = np.concatenate(
            [
                np.full(hist_aligned.height, self.hist_weight, dtype=np.float64),
                np.full(new_train_aligned.height, self.new_regime_weight, dtype=np.float64),
            ]
        )

        # 4) Adaptif Modeli (hurdle_v2_adapted) Eğit — Orijinal hurdle_v1'e DOKUNMA!
        v2_cfg = MLConfig(
            USE_POSTGRES=False,
            MODEL_DIR=self.adapted_model_dir,
            ENABLE_PROBABILITY_CALIBRATION=True,
            CALIBRATION_METHOD="isotonic",
            RUN_REGRESSOR_ABLATION=True,
        )
        v2_model = EquoraHurdleModel(
            config=v2_cfg,
            feature_columns=feat_cols,
            categorical_features=cat_cols,
        )
        v2_meta = v2_model.fit(
            train_df=blended_train_df,
            val_df=new_val_aligned,
            sample_weight=sample_weights,
        )
        v2_meta["model_version"] = "hurdle_v2_adapted"
        v2_meta["adaptation_scheme"] = {
            "scenario": "EQUORA_FULL",
            "hist_rows": int(hist_aligned.height),
            "hist_weight": self.hist_weight,
            "new_regime_train_rows": int(new_train_aligned.height),
            "new_regime_val_rows": int(new_val_aligned.height),
            "new_regime_weight": self.new_regime_weight,
            "split_day": self.split_day,
        }
        v2_model.metadata = v2_meta
        v2_model.save(model_dir=self.adapted_model_dir)

        # 5) Gün 31..60 (DTE 2..4) Out-of-Time Karşılaştırma: Statik v1 vs Adaptif v2
        before_metrics = self._evaluate_model_on_window(v1_model, oot_eval_df)
        after_metrics = self._evaluate_model_on_window(v2_model, oot_eval_df)

        pr_auc_delta = round(after_metrics["pr_auc"] - before_metrics["pr_auc"], 4)
        roc_auc_delta = round(after_metrics["roc_auc"] - before_metrics["roc_auc"], 4)
        brier_delta = round(after_metrics["brier_score"] - before_metrics["brier_score"], 5)
        brier_reduction_pct = round(
            100.0
            * (before_metrics["brier_score"] - after_metrics["brier_score"])
            / max(before_metrics["brier_score"], 1e-9),
            2,
        )
        ece_reduction_pct = round(
            100.0
            * (before_metrics["ece_10bin"] - after_metrics["ece_10bin"])
            / max(before_metrics["ece_10bin"], 1e-9),
            2,
        )
        wape_delta_pp = round(after_metrics["wape_pct"] - before_metrics["wape_pct"], 2)
        mae_reduction_pct = round(
            100.0
            * (before_metrics["mae_units"] - after_metrics["mae_units"])
            / max(before_metrics["mae_units"], 1e-9),
            2,
        )

        alarm_cleared = bool(
            (after_metrics["brier_score"] < before_metrics["brier_score"])
            and (after_metrics["wape_pct"] < before_metrics["wape_pct"])
        )
        elapsed = round(time.perf_counter() - t0, 2)

        report: dict[str, Any] = {
            "available": True,
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "elapsed_sec": elapsed,
            "scenario": "EQUORA_FULL",
            "sim_days": self.sim_days,
            "split_day": self.split_day,
            "sim_start_date": str(sim_start),
            "seed": self.seed,
            "zero_batch_overlap_verified": True,
            "models": {
                "before_version": "hurdle_v1 (statik referans)",
                "before_dir": str(self.ml_cfg.MODEL_DIR),
                "after_version": "hurdle_v2_adapted (kapalı döngü adaptif)",
                "after_dir": str(self.adapted_model_dir),
                "after_regressor_mode": v2_model.regressor_target_mode,
                "after_calibrator_active": v2_model.calibrator_active,
            },
            "training_blend": {
                "historical_train_rows": int(hist_aligned.height),
                "historical_sample_weight": self.hist_weight,
                "new_regime_train_rows_d1_30": int(new_train_aligned.height),
                "new_regime_val_rows_d1_30": int(new_val_aligned.height),
                "new_regime_sample_weight": self.new_regime_weight,
                "oot_eval_rows_d31_60_dte2_4": int(oot_eval_df.height),
                "oot_unique_batches": int(oot_eval_df["batch_id"].n_unique()),
            },
            "before": before_metrics,
            "after": after_metrics,
            "improvement": {
                "pr_auc_delta": pr_auc_delta,
                "roc_auc_delta": roc_auc_delta,
                "brier_delta": brier_delta,
                "brier_reduction_pct": brier_reduction_pct,
                "ece_reduction_pct": ece_reduction_pct,
                "wape_delta_pp": wape_delta_pp,
                "mae_reduction_pct": mae_reduction_pct,
                "calibration_gap_before_pct": before_metrics["calibration_gap_pct"],
                "calibration_gap_after_pct": after_metrics["calibration_gap_pct"],
                "retrain_alarm_status": (
                    "RESOLVED (Yeni Rejime Adapte Edildi)"
                    if alarm_cleared
                    else "MONITORING (Kısmi İyileşme)"
                ),
                "alarm_cleared": alarm_cleared,
            },
        }

        self.retrain_report_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        self._write_markdown_summary(report)
        return report

    def _write_markdown_summary(self, rep: dict[str, Any]) -> None:
        b = rep["before"]
        a = rep["after"]
        imp = rep["improvement"]
        tb = rep["training_blend"]
        md = f"""# EQUORA — Kapalı Döngü Adaptif Yeniden Eğitim (Performative Shift Çözümü)

- **Senaryo:** `{rep['scenario']}` ({rep['sim_days']} gün, Seed `{rep['seed']}`)
- **Adaptasyon Penceresi:** Gün `1..{rep['split_day']}` (Yeni rejim train: `{tb['new_regime_train_rows_d1_30']}`, val: `{tb['new_regime_val_rows_d1_30']}`, tarihsel harman: `{tb['historical_train_rows']}` satır @ ağırlık `{tb['historical_sample_weight']}`)
- **Out-of-Time Değerlendirme Penceresi:** Gün `{rep['split_day'] + 1}..{rep['sim_days']}`, `DTE = 2..4` (`{tb['oot_eval_rows_d31_60_dte2_4']}` satır, `{tb['oot_unique_batches']}` benzersiz parti, `0` parti kesişimi)
- **Adaptif Model:** `models/hurdle_v2_adapted/` (`{rep['models']['after_regressor_mode']}`, kalibratör aktif: `{rep['models']['after_calibrator_active']}`) — orijinal `models/hurdle_v1/` korunmuştur.

## Retrain Öncesi (`hurdle_v1`) vs. Retrain Sonrası (`hurdle_v2_adapted`)

| Metrik (Gün 31..60, DTE 2..4) | Statik `hurdle_v1` | Adaptif `hurdle_v2_adapted` | Değişim / İyileşme |
|---|---:|---:|---:|
| Gerçek Fire Oranı (%) | %{b['actual_waste_rate_pct']} | %{a['actual_waste_rate_pct']} | Referans yeni rejim |
| Tahmin Ort. Olasılık (%) | %{b['predicted_mean_prob_pct']} | %{a['predicted_mean_prob_pct']} | Kalibrasyon farkı: %{b['calibration_gap_pct']} → %{a['calibration_gap_pct']} |
| **PR-AUC** | **{b['pr_auc']}** | **{a['pr_auc']}** | **{imp['pr_auc_delta']:+.4f}** |
| **ROC-AUC** | **{b['roc_auc']}** | **{a['roc_auc']}** | **{imp['roc_auc_delta']:+.4f}** |
| **Brier Score** ↓ | **{b['brier_score']}** | **{a['brier_score']}** | **-%{imp['brier_reduction_pct']}** |
| **ECE (10-Bin)** ↓ | **{b['ece_10bin']}** | **{a['ece_10bin']}** | **-%{imp['ece_reduction_pct']}** |
| **Birleşik WAPE (%)** ↓ | **%{b['wape_pct']}** | **%{a['wape_pct']}** | **{imp['wape_delta_pp']:+.2f} puan** |
| **MAE (Adet)** ↓ | **{b['mae_units']}** | **{a['mae_units']}** | **-%{imp['mae_reduction_pct']}** |
| **Drift Alarm Durumu** | `RETRAIN_RECOMMENDED` | `{imp['retrain_alarm_status']}` | — |
"""
        self.retrain_summary_path.write_text(md, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="EQUORA Kapalı Döngü Performative Shift Adaptif Yeniden Eğitim Deneyi"
    )
    parser.add_argument("--days", type=int, default=60, help="Toplam simülasyon günü (varsayılan: 60)")
    parser.add_argument("--split-day", type=int, default=30, help="Adaptasyon/OOT bölünme günü (varsayılan: 30)")
    parser.add_argument("--seed", type=int, default=101, help="CRN simülasyon tohumu")
    parser.add_argument("--hist-weight", type=float, default=0.30, help="Tarihsel veri ağırlığı")
    args = parser.parse_args()

    retrainer = ClosedLoopRetrainer(
        sim_days=args.days,
        split_day=args.split_day,
        seed=args.seed,
        hist_weight=args.hist_weight,
    )
    rep = retrainer.run()
    print(json.dumps(rep["improvement"], ensure_ascii=False, indent=2))
    print(
        f"Before (v1) -> PR-AUC={rep['before']['pr_auc']}, Brier={rep['before']['brier_score']}, "
        f"WAPE={rep['before']['wape_pct']}%, MAE={rep['before']['mae_units']}"
    )
    print(
        f"After  (v2) -> PR-AUC={rep['after']['pr_auc']}, Brier={rep['after']['brier_score']}, "
        f"WAPE={rep['after']['wape_pct']}%, MAE={rep['after']['mae_units']}"
    )


if __name__ == "__main__":
    main()
