"""Bileşen 2 — Karşı-Olgusal (Counterfactual) RL İndirim Gerekçe Üreticisi (DiscountDecisionExplainer).

Girdi:
    - `CounterfactualDemandModel`, `RLPricingConfig`, parti bilgileri,
      RL'in seçtiği indirim oranı (`d*`) ve `EquoraShapExplainer`'dan gelen
      Top-3 SHAP risk nedenleri.

Çıktı:
    - `counterfactual_summary`: `%0` (müdahalesiz), `d*` (RL seçimi) ve komşu
      kademe (`d_alt`) karşılaştırması ile delta metrikleri (`delta_sales_qty`,
      `delta_waste_reduced_qty`, `delta_net_value_tl`, `delta_co2_saved_kg`).
    - `decision_explanation_tr`: SHAP Top-2 risk nedeni + karşı-olgusal kazanç
      özetini birleştiren, Dashboard'da doğrudan gösterilebilir tek paragraf
      Türkçe karar gerekçesi.

Rol:
    - RL ajanının "neden %0 değil de %20 indirim önerdiğini" veya "neden henüz
      indirim yapmadığını" finansal ve çevresel (CO2) kanıtlarla şube müdürüne
      şeffaf biçimde açıklar.
"""

from __future__ import annotations

from typing import Any

from src.rl_pricing.config import RLPricingConfig
from src.rl_pricing.demand_model import CounterfactualDemandModel
from src.rl_pricing.episode_builder import BatchEpisode


class DiscountDecisionExplainer:
    """RL indirim kararları için karşı-olgusal senaryo ve Türkçe gerekçe üreticisi."""

    def __init__(
        self,
        demand_model: CounterfactualDemandModel,
        rl_config: RLPricingConfig,
    ) -> None:
        self.demand_model = demand_model
        self.rl_config = rl_config

    def _simulate_window_analytic(
        self,
        ep: BatchEpisode,
        base_mu: float,
        discount_rate: float,
        window_days: int,
    ) -> dict[str, float]:
        """Verilen indirim oranı için pencere sonuna kadar analitik beklenen metrikleri hesaplar."""
        is_weekend = ep.snapshot_date.isoweekday() >= 6
        is_payday = ep.snapshot_date.day in (1, 2, 3, 15, 16, 17)
        exp_daily_sales, lift = self.demand_model.expected_batch_sales(
            base_mu=base_mu,
            category=ep.category,
            discount_rate=discount_rate,
            days_to_expiry=ep.days_to_expiry,
            is_weekend=is_weekend,
            is_payday_window=is_payday,
            remaining_qty=ep.remaining_qty,
            upstream_fefo_qty=ep.upstream_fefo_qty,
            prev_discount_rate=ep.lag1_discount_rate,
        )
        total_sales = min(float(ep.remaining_qty), exp_daily_sales * float(max(1, window_days)))
        residual_qty = max(0.0, float(ep.remaining_qty) - total_sales)
        gross_rev_tl = total_sales * ep.unit_price * (1.0 - discount_rate)
        comm_tl = (
            gross_rev_tl * self.rl_config.EQUORA_COMMISSION_RATE
            if discount_rate > 1e-9
            else 0.0
        )
        unit_co2 = ep.unit_weight_kg * ep.co2_factor_kg_per_kg
        res_co2_kg = residual_qty * unit_co2
        # Sosyal-ekonomik değer: Brüt Gelir - Artık Stok İmha/Devir Cezası - CO2 Gölge Maliyeti
        social_val_tl = (
            gross_rev_tl
            - residual_qty * ep.unit_price * self.rl_config.RESIDUAL_WASTE_PENALTY_MULT
            - res_co2_kg * self.rl_config.CO2_SHADOW_PRICE_TL_PER_KG
        )
        return {
            "discount_rate": round(discount_rate, 4),
            "demand_lift": round(lift, 4),
            "expected_sales_qty": round(total_sales, 2),
            "expected_residual_qty": round(residual_qty, 2),
            "expected_gross_revenue_tl": round(gross_rev_tl, 2),
            "expected_commission_tl": round(comm_tl, 2),
            "expected_residual_co2_kg": round(res_co2_kg, 3),
            "expected_social_value_tl": round(social_val_tl, 2),
        }

    def explain_decision(
        self,
        ep: BatchEpisode,
        base_mu: float,
        p1_action: str,
        p_hat: float,
        recommended_discount: float,
        handoff_channel: str,
        shap_top_reasons: list[dict[str, Any]],
    ) -> tuple[dict[str, Any], str]:
        """Karşı-olgusal JSON özetini ve tek paragraf Türkçe karar gerekçesini üretir."""
        window_days = (
            max(1, ep.days_to_expiry - self.rl_config.DISCOUNT_STOP_DTE + 1)
            if (
                p1_action == "DYNAMIC_DISCOUNT"
                and self.rl_config.DISCOUNT_STOP_DTE
                <= ep.days_to_expiry
                <= self.rl_config.DISCOUNT_START_MAX_DTE
            )
            else max(1, min(ep.days_to_expiry, 4))
        )

        no_disc = self._simulate_window_analytic(ep, base_mu, 0.0, window_days)
        rec_scen = self._simulate_window_analytic(ep, base_mu, recommended_discount, window_days)

        # Komşu alternatif kademe (örn. d*=20% ise d_alt=30% veya d*=0% ise d_alt=10%)
        grid = list(self.rl_config.DISCOUNT_GRID)
        try:
            cur_idx = min(range(len(grid)), key=lambda i: abs(grid[i] - recommended_discount))
        except ValueError:
            cur_idx = 0
        alt_idx = cur_idx + 1 if cur_idx + 1 < len(grid) else max(0, cur_idx - 1)
        alt_scen = self._simulate_window_analytic(ep, base_mu, grid[alt_idx], window_days)

        delta_sales = round(rec_scen["expected_sales_qty"] - no_disc["expected_sales_qty"], 2)
        delta_waste = round(no_disc["expected_residual_qty"] - rec_scen["expected_residual_qty"], 2)
        delta_net_val = round(
            rec_scen["expected_social_value_tl"] - no_disc["expected_social_value_tl"], 2
        )
        delta_co2 = round(
            no_disc["expected_residual_co2_kg"] - rec_scen["expected_residual_co2_kg"], 3
        )

        cf_summary: dict[str, Any] = {
            "window_days": int(window_days),
            "no_discount": no_disc,
            "recommended": rec_scen,
            "neighbor_alternative": alt_scen,
            "delta_sales_qty": delta_sales,
            "delta_waste_reduced_qty": delta_waste,
            "delta_net_value_tl": delta_net_val,
            "delta_co2_saved_kg": delta_co2,
        }

        # Top-2 SHAP nedenini doğal Türkçe cümleye bağla
        top2_text = "; ".join(r["reason_tr"] for r in shap_top_reasons[:2])
        disc_pct = int(round(recommended_discount * 100))

        if recommended_discount > 1e-9:
            explanation_tr = (
                f"Elde kalma riski %{p_hat * 100:.1f} (SKT'ye {ep.days_to_expiry} gün). "
                f"Başlıca nedenler: {top2_text}. "
                f"RL motoru %{disc_pct} indirim öneriyor: müdahalesiz (%0) senaryoya kıyasla "
                f"+{delta_sales:.1f} adet ek satış, -{delta_waste:.1f} adet fire azalışı, "
                f"{delta_net_val:+.1f} TL net sosyal-ekonomik katkı ve {delta_co2:.1f} kg CO2e tasarrufu bekleniyor."
            )
            if rec_scen["expected_residual_qty"] >= 1.0:
                explanation_tr += (
                    f" İndirim penceresi sonunda kalan tahmini {rec_scen['expected_residual_qty']:.1f} adet "
                    f"Faz 2B {handoff_channel} kanalına hazırlandı."
                )
        elif p1_action == "SOCIAL_AID":
            explanation_tr = (
                f"Elde kalma riski %{p_hat * 100:.1f} ve SKT'ye 1 gün kaldı. "
                f"Başlıca nedenler: {top2_text}. "
                f"Dinamik indirim penceresi kapandığı için parti doğrudan Faz 2B Sosyal Yardım "
                f"kanalına (tahmini {rec_scen['expected_residual_qty']:.1f} adet) yönlendirildi."
            )
        elif p1_action == "URGENT_BULK":
            explanation_tr = (
                f"Bugün son tüketim günü (DTE={ep.days_to_expiry}, risk %{p_hat * 100:.1f}). "
                f"Başlıca nedenler: {top2_text}. "
                f"Raftaki {ep.remaining_qty} adet acil toplu kurtarma (aşevi/KYK/barınak — Faz 2B URGENT_BULK) "
                f"kanalına aktarıldı."
            )
        elif handoff_channel == "WAIT_WINDOW":
            explanation_tr = (
                f"Elde kalma riski %{p_hat * 100:.1f}, ancak SKT'ye {ep.days_to_expiry} gün var "
                f"(indirim penceresi DTE 2-4). Başlıca nedenler: {top2_text}. "
                f"Erken marj erimesini önlemek için şimdilik %0 fiyat korunuyor; DTE=4'te RL indirime geçecek."
            )
        else:
            explanation_tr = (
                f"Elde kalma riski düşük (%{p_hat * 100:.1f} < eşik). "
                f"Başlıca göstergeler: {top2_text}. "
                f"Stok normal raf fiyatıyla (%0 indirim) erimeye uygun olduğundan HOLD kararı verildi."
            )

        return cf_summary, explanation_tr
