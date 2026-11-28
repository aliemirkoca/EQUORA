"""Bileşen 2 — LightGBM Yerleşik C++ TreeSHAP Açıklayıcısı (EquoraShapExplainer).

Girdi:
    - Eğitilmiş Faz 1 `EquoraHurdleModel` ve 27 özellik sütununu içeren Polars
      `DataFrame` (aktif stok veya test kesiti).

Çıktı:
    - Her satır/parti için en etkili `top_k` (varsayılan 3) risk faktörünü,
      gerçek özellik değerini, Shapley katkısını, yönünü (`risk_artirici` /
      `risk_azaltici`) ve okunabilir Türkçe açıklamasını içeren yapısal liste.
    - Tüm veri kümesi için global `mean(|shap|)` özeti
      (`reports/phase1_eval/shap_global_summary.json`).

Rol:
    - Ekstra `shap` kütüphanesi gerektirmeden LightGBM'in yerel C++ TreeSHAP
      (`booster_.predict(X, pred_contrib=True)`) motoruyla sıfır bağımlılık
      riskiyle milisaniyeler içinde kesin Shapley açıklamaları üretir.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl

from src.ml_pipeline.hurdle_model import EquoraHurdleModel


class EquoraShapExplainer:
    """LightGBM C++ TreeSHAP (`pred_contrib=True`) tabanlı Türkçe risk açıklayıcısı."""

    def __init__(self, hurdle_model: EquoraHurdleModel) -> None:
        if hurdle_model.classifier is None or hurdle_model.regressor is None:
            raise RuntimeError("TreeSHAP için eğitilmiş/yüklenmiş EquoraHurdleModel gereklidir.")
        self.hurdle_model = hurdle_model
        self.feature_columns = list(hurdle_model.feature_columns)

    @staticmethod
    def _format_reason_tr(feature: str, value: float, shap_val: float) -> str:
        """27 özelliğin tamamı için veri-sürümlü, şube müdürünün anlayacağı Türkçe gerekçe üretir."""
        pos = shap_val >= 0.0

        if feature == "risk_index":
            if pos:
                return f"Mevcut satış hızı SKT'ye yetişmiyor (Risk İndeksi: {value:.2f})"
            return f"Mevcut satış hızı SKT öncesi stoğu eritmeye yetiyor (Risk İndeksi: {value:.2f})"
        if feature == "upstream_fefo_qty":
            iv = int(round(value))
            if pos and iv > 0:
                return f"Rafta bu partiden önce satılması gereken {iv} adet yakın SKT'li stok var"
            if iv == 0:
                return "FEFO kuyruğunun en ön sırasında yer alıyor (önünde eski parti yok)"
            return f"Ön FEFO kuyruğundaki {iv} adetlik stok seviyesi yönetilebilir düzeyde"
        if feature == "effective_stock_qty":
            iv = int(round(value))
            if pos:
                return f"Ön kuyruk dahil eritilmesi gereken efektif stok yüksek ({iv} adet)"
            return f"Efektif stok seviyesi ({iv} adet) satış hızıyla dengeli"
        if feature == "active_batch_count":
            iv = int(round(value))
            if pos:
                return f"Rafta aynı üründen {iv} farklı SKT partisi aynı anda birikmiş"
            return f"Raftaki aktif parti sayısı ({iv}) normal aralıkta"
        if feature == "remaining_qty":
            iv = int(round(value))
            if pos:
                return f"Rafta hâlâ {iv} adet satılmamış stok bulunuyor"
            return f"Kalan stok adedi ({iv}) erime eşiğinin altında"
        if feature == "initial_in_qty":
            iv = int(round(value))
            if pos:
                return f"Parti giriş hacmi ({iv} adet) şube talebine göre yüksek kalmış"
            return f"Parti giriş hacmi ({iv} adet) şube talebiyle uyumlu"
        if feature == "daily_out_qty":
            iv = int(round(value))
            if pos:
                return f"Bugünkü parti satışı düşük kaldı ({iv} adet)"
            return f"Bugünkü güçlü satış temposu ({iv} adet) riski azaltıyor"
        if feature == "days_to_expiry":
            iv = int(round(value))
            if pos:
                return f"Son tüketim tarihine yalnızca {iv} gün kaldı"
            return f"SKT'ye hâlâ {iv} gün satış süresi bulunuyor"
        if feature == "remaining_ratio":
            pct = value * 100.0
            if pos:
                return f"Başlangıç stoğunun %{pct:.0f}'i hâlâ rafta bekliyor"
            return f"Başlangıç stoğunun büyük kısmı tükendi (kalan %{pct:.0f})"
        if feature == "life_ratio":
            pct = value * 100.0
            if pos:
                return f"Ürünün toplam raf ömrünün yalnızca %{pct:.0f}'i kaldı"
            return f"Toplam raf ömrünün %{pct:.0f}'i hâlâ aktif"
        if feature == "days_since_in":
            iv = int(round(value))
            if pos:
                return f"Parti {iv} gündür rafta olmasına rağmen yeterince erimedi"
            return f"Parti rafa yeni girdi ({iv}. gün)"
        if feature == "vel_3d":
            if pos:
                return f"Son 3 günlük satış hızı yavaşladı ({value:.1f} adet/gün)"
            return f"Son 3 günlük satış temposu yüksek ({value:.1f} adet/gün)"
        if feature == "vel_7d":
            if pos:
                return f"Son 7 günlük ortalama satış hızı ({value:.1f} adet/gün) stok için yetersiz"
            return f"Son 7 günlük satış hızı ({value:.1f} adet/gün) güçlü seyrediyor"
        if feature == "vel_14d":
            if pos:
                return f"Son 14 günlük talep tabanı düşük ({value:.1f} adet/gün)"
            return f"Son 14 günlük istikrarlı satış hızı ({value:.1f} adet/gün) destekleyici"
        if feature == "vel_std_7d":
            if pos:
                return f"Son 7 günde talep dalgalanması yüksek (std: {value:.1f})"
            return f"Talep oynaklığı düşük ve öngörülebilir (std: {value:.1f})"
        if feature == "demand_momentum":
            if pos:
                return f"Kısa vadeli talep ivmesi geriledi (momentum: {value:.2f}x)"
            return f"Kısa vadeli talep ivmesi artışta (momentum: {value:.2f}x)"
        if feature == "days_of_cover":
            if pos:
                return f"Mevcut hızla stoğun tükenmesi tahmini {value:.1f} gün sürer"
            return f"Stok karşılama süresi kısa ({value:.1f} gün)"
        if feature == "lag1_discount_rate":
            pct = value * 100.0
            if pos:
                return f"Dün uygulanan %{pct:.0f} indirime rağmen rafta stok kaldı"
            return f"Önceki gün indirim geçmişi (%{pct:.0f}) satış akışını destekledi"
        if feature == "rolling_3d_avg_discount":
            pct = value * 100.0
            if pos:
                return f"Son 3 gün ortalama %{pct:.0f} indirim geçmişi yüksek stok baskısına işaret ediyor"
            return f"Son 3 gün indirim geçmişi (%{pct:.0f}) normal düzeyde"
        if feature == "day_of_week":
            iv = int(round(value))
            return (
                f"Haftanın {iv}. günü talep profili riski artırıyor"
                if pos
                else f"Haftanın {iv}. günü talep profili satışı destekliyor"
            )
        if feature == "is_weekend":
            if pos:
                return "Hafta içi düşük mağaza trafiği satışı yavaşlatıyor" if value < 0.5 else "Hafta sonu stoğu beklenenden yavaş eridi"
            return "Hafta sonu yüksek mağaza trafiği satışı destekliyor"
        if feature == "is_payday_window":
            if pos:
                return "Maaş dönemi dışı sakin alışveriş penceresi" if value < 0.5 else "Maaş dönemi alışveriş temposu riski dengeliyor"
            return "Maaş dönemi yoğun alışveriş penceresi talebi artırıyor"
        if feature == "weekend_days_left":
            iv = int(round(value))
            if pos and iv == 0:
                return "SKT'ye kadar hafta sonu satış zirvesi kalmadı"
            if pos:
                return f"SKT'ye kadar yalnızca {iv} hafta sonu günü kaldı"
            return f"SKT öncesi {iv} hafta sonu zirve günü satışı destekliyor"
        if feature == "category_code":
            return (
                "Kategori tarihsel fire eğilimi yüksek"
                if pos
                else "Kategori tarihsel devir hızı yüksek"
            )
        if feature == "store_id":
            iv = int(round(value))
            return (
                f"Şube {iv} talep profili bu üründe fire riskini artırıyor"
                if pos
                else f"Şube {iv} yüksek trafik profili fire riskini düşürüyor"
            )
        if feature == "unit_price":
            return (
                f"Yüksek birim fiyat ({value:.2f} TL) fiyat duyarlılığı nedeniyle devri yavaşlatıyor"
                if pos
                else f"Erişilebilir birim fiyat ({value:.2f} TL) hızlı satışı destekliyor"
            )
        if feature == "shelf_life_days":
            iv = int(round(value))
            return (
                f"Kısa raf ömrü ({iv} gün) elde kalma baskısını artırıyor"
                if pos
                else f"Geniş raf ömrü ({iv} gün) satış esnekliği sağlıyor"
            )
        return f"{feature}={value:.2f} ({'riski artırıyor' if pos else 'riski azaltıyor'})"

    def explain_batch(
        self,
        df: pl.DataFrame,
        top_k: int = 3,
    ) -> tuple[list[list[dict[str, Any]]], dict[str, Any]]:
        """Polars DataFrame'deki tüm satırlar için TreeSHAP Top-K açıklamaları ve global özet üretir."""
        X = (
            df.select([pl.col(c).cast(pl.Float64) for c in self.feature_columns])
            .to_numpy()
        )
        # LightGBM yerel C++ TreeSHAP: son sütun base_value, ilk F sütun kesin Shapley katkısı
        clf_contrib = np.asarray(
            self.hurdle_model.classifier.booster_.predict(X, pred_contrib=True),
            dtype=np.float64,
        )
        reg_contrib = np.asarray(
            self.hurdle_model.regressor.booster_.predict(X, pred_contrib=True),
            dtype=np.float64,
        )

        n_feats = len(self.feature_columns)
        clf_shap = clf_contrib[:, :n_feats]
        reg_shap = reg_contrib[:, :n_feats]

        row_explanations: list[list[dict[str, Any]]] = []
        for i in range(X.shape[0]):
            shaps = clf_shap[i]
            order = np.argsort(np.abs(shaps))[::-1][:top_k]
            reasons: list[dict[str, Any]] = []
            for idx in order:
                feat = self.feature_columns[int(idx)]
                val = float(X[i, int(idx)])
                sv = float(shaps[int(idx)])
                rsv = float(reg_shap[i, int(idx)])
                reasons.append(
                    {
                        "feature": feat,
                        "value": round(val, 4),
                        "shap": round(sv, 4),
                        "reg_shap": round(rsv, 4),
                        "direction": "risk_artirici" if sv >= 0.0 else "risk_azaltici",
                        "reason_tr": self._format_reason_tr(feat, val, sv),
                    }
                )
            row_explanations.append(reasons)

        # Global mean(|shap|) özeti
        mean_abs_clf = np.mean(np.abs(clf_shap), axis=0)
        mean_abs_reg = np.mean(np.abs(reg_shap), axis=0)
        tot_clf = float(np.sum(mean_abs_clf)) or 1.0
        tot_reg = float(np.sum(mean_abs_reg)) or 1.0

        clf_global = sorted(
            [
                {
                    "feature": feat,
                    "mean_abs_shap": round(float(v), 5),
                    "share_pct": round(100.0 * float(v) / tot_clf, 2),
                }
                for feat, v in zip(self.feature_columns, mean_abs_clf)
            ],
            key=lambda r: r["mean_abs_shap"],
            reverse=True,
        )
        reg_global = sorted(
            [
                {
                    "feature": feat,
                    "mean_abs_shap": round(float(v), 5),
                    "share_pct": round(100.0 * float(v) / tot_reg, 2),
                }
                for feat, v in zip(self.feature_columns, mean_abs_reg)
            ],
            key=lambda r: r["mean_abs_shap"],
            reverse=True,
        )

        global_summary = {
            "sample_rows": int(X.shape[0]),
            "classifier_base_log_odds": round(float(np.mean(clf_contrib[:, -1])), 5),
            "regressor_base_value": round(float(np.mean(reg_contrib[:, -1])), 5),
            "classifier_global_shap": clf_global,
            "regressor_global_shap": reg_global,
        }
        return row_explanations, global_summary

    def save_global_summary(
        self,
        df: pl.DataFrame,
        output_path: Path,
    ) -> dict[str, Any]:
        """Verilen tablo (örn. Test seti) üzerinden global TreeSHAP özetini JSON kaydeder."""
        _, global_summary = self.explain_batch(df, top_k=3)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps(global_summary, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        return global_summary
