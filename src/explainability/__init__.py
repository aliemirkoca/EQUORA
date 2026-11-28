"""EQUORA Açıklanabilir AI (XAI) Katmanı (`src/explainability/`).

LightGBM'in yerleşik C++ TreeSHAP motoru (`pred_contrib=True`) ile parti bazlı
risk açıklamaları (`EquoraShapExplainer`) ve RL indirim kararları için
karşı-olgusal Türkçe gerekçeler (`DiscountDecisionExplainer`) üretir.
"""

from src.explainability.counterfactual_explainer import DiscountDecisionExplainer
from src.explainability.shap_explainer import EquoraShapExplainer

__all__ = [
    "EquoraShapExplainer",
    "DiscountDecisionExplainer",
]
