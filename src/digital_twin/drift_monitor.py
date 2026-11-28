r"""Bileşen 4 — Kapalı Döngü Concept/Feature Drift İzleyicisi (DriftMonitor).

Girdi:
    - Referans veri kümesi (Faz 1 Out-of-Time Test setinin `DTE = 2..4` kesiti:
      referans `risk_index`, `vel_7d` dağılımları ve referans `PR-AUC` skoru).
    - Digital Twin simülasyonu sırasında kaydedilen parti tahminleri (`p_hat`,
      `w_hat`, `risk_index`, `vel_7d`, `sim_day_idx`) ve partiler kapandığında
      gerçekleşen kesin fire miktarları (`actual_waste_qty`).

Çıktı:
    - Haftalık (7 günlük pencere) **PSI (Population Stability Index)**,
      **PR-AUC**, **ROC-AUC**, **Brier Score**, **WAPE (%)** ve otomatik
      **`retrain_recommended`** karar bayrağı raporu.

Rol:
    - RL dinamik indirim ve Smart Reorder politikaları devreye girdikten sonra
      gerçekleşen talep/fire dağılımı değiştiği için Faz 1 ML modelinde oluşan
      *"performative prediction / feedback-loop drift"* etkisini nicel olarak
      ölçer ve yeniden eğitim (retrain) alarmı üretir.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import polars as pl
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score

from src.digital_twin.config import DigitalTwinConfig


@dataclass
class TrackedPrediction:
    """Digital Twin'de DTE=2..4 anında kaydedilen tek bir Faz 1 tahmin gözlemi."""

    batch_key: str
    day_idx: int
    dte: int
    p_hat: float
    w_hat: float
    risk_index: float
    vel_7d: float


class DriftMonitor:
    """Haftalık Feature Drift (PSI) ve Performans Drift (PR-AUC, Brier, WAPE) izleyicisi."""

    def __init__(
        self,
        config: DigitalTwinConfig,
        ref_risk_index: np.ndarray,
        ref_vel_7d: np.ndarray,
        ref_pr_auc: float,
    ) -> None:
        self.config = config
        self.ref_pr_auc = float(ref_pr_auc)
        self.risk_edges, self.risk_ref_props = self._fit_psi_bins(ref_risk_index, n_bins=10)
        self.vel_edges, self.vel_ref_props = self._fit_psi_bins(ref_vel_7d, n_bins=10)

        # Senaryo bazlı tahmin kayıtları ve kapanan parti gerçek fire sonuçları
        self._predictions: dict[str, list[TrackedPrediction]] = {}
        self._closed_outcomes: dict[str, dict[str, int]] = {}

    @staticmethod
    def _fit_psi_bins(values: np.ndarray, n_bins: int = 10) -> tuple[np.ndarray, np.ndarray]:
        """Referans dağılımdan 10 kantil sınırını ve referans kutu oranlarını çıkarır."""
        arr = np.asarray(values, dtype=np.float64)
        arr = arr[np.isfinite(arr)]
        if len(arr) < n_bins:
            edges = np.linspace(0.0, 5.0, n_bins + 1)
        else:
            qs = np.linspace(0.0, 1.0, n_bins + 1)
            edges = np.quantile(arr, qs)
            edges[0] = -np.inf
            edges[-1] = np.inf
            # Tekrarlı sınırları temizle
            edges = np.unique(edges)
            if len(edges) < 3:
                edges = np.array([-np.inf, float(np.median(arr)), np.inf])

        counts, _ = np.histogram(arr, bins=edges)
        props = np.maximum(counts / max(float(np.sum(counts)), 1.0), 1e-4)
        props = props / np.sum(props)
        return edges, props

    @staticmethod
    def _compute_psi(
        edges: np.ndarray,
        ref_props: np.ndarray,
        cur_values: np.ndarray,
    ) -> float:
        """Population Stability Index: sum((q_i - p_i) * ln(q_i / p_i))."""
        arr = np.asarray(cur_values, dtype=np.float64)
        arr = arr[np.isfinite(arr)]
        if len(arr) == 0:
            return 0.0
        counts, _ = np.histogram(arr, bins=edges)
        cur_props = np.maximum(counts / max(float(np.sum(counts)), 1.0), 1e-4)
        cur_props = cur_props / np.sum(cur_props)
        psi = float(np.sum((cur_props - ref_props) * np.log(cur_props / ref_props)))
        return max(0.0, psi)

    def record_prediction(
        self,
        scenario: str,
        batch_key: str,
        day_idx: int,
        dte: int,
        p_hat: float,
        w_hat: float,
        risk_index: float,
        vel_7d: float,
    ) -> None:
        """DTE 2..4 penceresindeki bir parti tahminini drift takibi için kaydeder."""
        if scenario not in self._predictions:
            self._predictions[scenario] = []
        self._predictions[scenario].append(
            TrackedPrediction(
                batch_key=batch_key,
                day_idx=int(day_idx),
                dte=int(dte),
                p_hat=float(p_hat),
                w_hat=float(w_hat),
                risk_index=float(risk_index),
                vel_7d=float(vel_7d),
            )
        )

    def record_batch_closed(
        self,
        scenario: str,
        batch_key: str,
        actual_waste_qty: int,
    ) -> None:
        """Bir parti tükendiğinde (actual_waste=0) veya SKT'si dolduğunda kesin sonucu kaydeder."""
        if scenario not in self._closed_outcomes:
            self._closed_outcomes[scenario] = {}
        # Eğer parti daha önce 0 ile işaretlenmediyse veya fire oluştuysa üzerine yaz
        prev = self._closed_outcomes[scenario].get(batch_key, 0)
        self._closed_outcomes[scenario][batch_key] = max(prev, int(actual_waste_qty))

    def summarize_scenario(self, scenario: str, sim_days: int) -> dict[str, Any]:
        """Bir senaryo için haftalık PSI, PR-AUC, Brier, WAPE ve retrain uyarısı üretir."""
        preds = self._predictions.get(scenario, [])
        outcomes = self._closed_outcomes.get(scenario, {})

        # Yalnızca simülasyon içinde yaşam döngüsü kapanmış partileri değerlendir (sansürsüz)
        matched = [
            (pr, outcomes[pr.batch_key])
            for pr in preds
            if pr.batch_key in outcomes
        ]

        window = self.config.DRIFT_WINDOW_DAYS
        n_weeks = max(1, (sim_days + window - 1) // window)
        weekly_rows: list[dict[str, Any]] = []

        for wk in range(n_weeks):
            d_start = wk * window
            d_end = min(sim_days - 1, (wk + 1) * window - 1)
            wk_items = [(pr, aw) for pr, aw in matched if d_start <= pr.day_idx <= d_end]
            if len(wk_items) < 15:
                continue

            p_arr = np.array([pr.p_hat for pr, _ in wk_items], dtype=np.float64)
            w_arr = np.array([pr.w_hat for pr, _ in wk_items], dtype=np.float64)
            r_arr = np.array([pr.risk_index for pr, _ in wk_items], dtype=np.float64)
            v_arr = np.array([pr.vel_7d for pr, _ in wk_items], dtype=np.float64)
            y_qty = np.array([aw for _, aw in wk_items], dtype=np.float64)
            y_bin = (y_qty > 0).astype(np.int32)

            psi_risk = self._compute_psi(self.risk_edges, self.risk_ref_props, r_arr)
            psi_vel = self._compute_psi(self.vel_edges, self.vel_ref_props, v_arr)
            max_psi = max(psi_risk, psi_vel)

            if 0 < int(np.sum(y_bin)) < len(y_bin):
                pr_auc = float(average_precision_score(y_bin, p_arr))
                roc_auc = float(roc_auc_score(y_bin, p_arr))
            else:
                pr_auc = 0.0
                roc_auc = 0.0

            brier = float(brier_score_loss(y_bin, np.clip(p_arr, 0.0, 1.0)))
            wape_pct = (
                100.0 * float(np.sum(np.abs(y_qty - w_arr)) / max(float(np.sum(y_qty)), 1e-6))
                if float(np.sum(y_qty)) > 0
                else 0.0
            )
            prauc_drop = self.ref_pr_auc - pr_auc
            retrain_flag = bool(
                (max_psi > self.config.DRIFT_PSI_WARN_THRESHOLD)
                or (prauc_drop > self.config.DRIFT_PRAUC_DROP_WARN)
            )

            weekly_rows.append(
                {
                    "week": wk + 1,
                    "day_range": f"{d_start + 1}-{d_end + 1}",
                    "evaluated_obs": len(wk_items),
                    "actual_waste_rate_pct": round(100.0 * float(np.mean(y_bin)), 2),
                    "psi_risk_index": round(psi_risk, 4),
                    "psi_vel_7d": round(psi_vel, 4),
                    "max_psi": round(max_psi, 4),
                    "pr_auc": round(pr_auc, 4),
                    "roc_auc": round(roc_auc, 4),
                    "brier_score": round(brier, 4),
                    "wape_pct": round(wape_pct, 2),
                    "prauc_drop_vs_ref": round(prauc_drop, 4),
                    "retrain_recommended": retrain_flag,
                }
            )

        # Genel senaryo drift özeti
        any_retrain = any(r["retrain_recommended"] for r in weekly_rows)
        max_psi_all = max((r["max_psi"] for r in weekly_rows), default=0.0)
        min_prauc = min((r["pr_auc"] for r in weekly_rows if r["pr_auc"] > 0), default=self.ref_pr_auc)
        avg_wape = float(np.mean([r["wape_pct"] for r in weekly_rows])) if weekly_rows else 0.0

        return {
            "scenario": scenario,
            "reference_pr_auc": round(self.ref_pr_auc, 4),
            "total_matched_closed_obs": len(matched),
            "max_weekly_psi": round(max_psi_all, 4),
            "min_weekly_pr_auc": round(min_prauc, 4),
            "max_prauc_drop": round(self.ref_pr_auc - min_prauc, 4),
            "avg_weekly_wape_pct": round(avg_wape, 2),
            "retrain_recommended": any_retrain,
            "weekly_metrics": weekly_rows,
        }

    @classmethod
    def from_phase1_reference(
        cls,
        config: DigitalTwinConfig,
        features_parquet_path: str | Any,
        ref_pr_auc: float,
    ) -> DriftMonitor:
        """Faz 1 `features.parquet` son %20 (test ufku, DTE 2..4) üzerinden referans dağılımını kurar."""
        df = (
            pl.scan_parquet(features_parquet_path)
            .filter((pl.col("days_to_expiry") >= 2) & (pl.col("days_to_expiry") <= 4))
            .sort("snapshot_date")
            .collect()
        )
        tail_n = max(100, int(df.height * 0.25))
        ref_df = df.tail(tail_n)
        return cls(
            config=config,
            ref_risk_index=ref_df["risk_index"].to_numpy().astype(np.float64),
            ref_vel_7d=ref_df["vel_7d"].to_numpy().astype(np.float64),
            ref_pr_auc=ref_pr_auc,
        )
