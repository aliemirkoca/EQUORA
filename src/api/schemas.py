"""Faz 3A — FastAPI Pydantic v2 İstek ve Yanıt Şemaları (`src/api/schemas.py`).

Girdi:
    - REST API istek gövdeleri ve `EquoraDataRepository` / `LiveTwinSessionManager`
      sözlük çıktıları.

Çıktı:
    - Frontend (`frontend/src/types/equora.ts`) ile birebir uyumlu, kesin tip
      güvenli Pydantic v2 şema sınıfları.

Rol:
    - 4 ekranın (Risk & İndirim, Akıllı Sipariş, Digital Twin, AI & ESG Raporları)
      tüm API sözleşmelerini doğrular ve OpenAPI (`/docs`) belgesini üretir.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


STORE_LABELS: dict[int, str] = {
    1: "Şube 1 · Merkez (Kadıköy)",
    2: "Şube 2 · Mahalle (Beşiktaş)",
    3: "Şube 3 · Ekspres (Üsküdar)",
}


def get_store_label(store_id: int) -> str:
    return STORE_LABELS.get(int(store_id), f"Şube {store_id}")


class StoreInfo(BaseModel):
    store_id: int
    label: str


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    data_source: Literal["postgres", "parquet"]
    snapshot_date: str | None = None
    stores: list[StoreInfo]
    active_batches: int
    smart_reorder_pairs: int
    twin_mode: Literal["precomputed", "live_interactive"]


# -----------------------------------------------------------------------------
# Ekran 1: Risk Tahmini, RL Dinamik İndirim & Human-in-the-Loop Onay
# -----------------------------------------------------------------------------
class ShapReasonItem(BaseModel):
    feature: str
    value: float
    shap: float
    reg_shap: float = 0.0
    direction: str
    reason_tr: str


class RiskRecommendationItem(BaseModel):
    batch_id: str
    store_id: int
    store_label: str
    product_id: int
    product_name: str
    category: str
    snapshot_date: str
    expiry_date: str
    days_to_expiry: int
    remaining_qty: int
    unit_price: float
    waste_probability: float
    expected_waste_qty: float
    estimated_co2_kg: float
    recommended_action: str
    recommended_discount_rate: float
    expected_demand_lift: float
    expected_sales_qty: float
    expected_residual_qty: float
    expected_revenue_tl: float
    expected_commission_tl: float
    expected_prevented_co2_kg: float
    handoff_channel: str
    shap_top_reasons: list[ShapReasonItem] = Field(default_factory=list)
    counterfactual_summary: dict[str, Any] = Field(default_factory=dict)
    decision_explanation_tr: str = ""
    manager_status: Literal["PENDING", "APPROVED", "DONATED", "OVERRIDDEN"] = "PENDING"
    applied_discount_rate: float | None = None
    manager_note: str | None = None
    acted_at: str | None = None


class RiskDashboardKpis(BaseModel):
    total_active_batches: int
    at_risk_count: int
    discount_candidate_count: int
    rescueable_value_tl: float
    preventable_co2_kg: float
    donation_ready_units: float
    donation_ready_batches: int
    expected_commission_tl: float
    approved_count: int


class RiskRecommendationsResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    snapshot_date: str | None
    kpis: RiskDashboardKpis
    categories: list[str]
    items: list[RiskRecommendationItem]


class ManagerActionRequest(BaseModel):
    batch_id: str = Field(..., min_length=1, max_length=128)
    action_type: Literal[
        "APPLY_DISCOUNT",
        "SEND_TO_DONATION",
        "OVERRIDE_DISCOUNT",
        "RESET",
    ]
    override_discount_rate: float | None = Field(default=None, ge=0.0, le=0.50)
    note: str | None = Field(default=None, max_length=500)


class ManagerActionResponse(BaseModel):
    ok: bool = True
    batch_id: str
    manager_status: Literal["PENDING", "APPROVED", "DONATED", "OVERRIDDEN"]
    applied_discount_rate: float | None = None
    acted_at: str
    data_source: Literal["postgres", "parquet"]


class BulkApproveRequest(BaseModel):
    store_id: int | None = None
    category: str | None = None
    batch_ids: list[str] | None = None
    note: str | None = Field(default="Toplu RL indirim onayı", max_length=500)


class BulkApproveResponse(BaseModel):
    ok: bool = True
    approved_count: int
    batch_ids: list[str]
    data_source: Literal["postgres", "parquet"]


# -----------------------------------------------------------------------------
# Ekran 2: Akıllı Yeniden Sipariş (Perishable Newsvendor)
# -----------------------------------------------------------------------------
class SmartReorderItem(BaseModel):
    entity_key: str
    as_of_date: str
    store_id: int
    store_label: str
    product_id: int
    product_name: str
    category: str
    unit_price: float
    shelf_life_days: int
    current_avg_order_qty: float
    recommended_order_qty: int
    recommended_reorder_point: int
    qty_change_pct: float
    historical_waste_rate: float
    stockout_day_rate: float
    critical_fractile: float
    expected_monthly_waste_saved: float
    expected_monthly_savings_tl: float
    expected_monthly_co2_saved_kg: float
    recommendation_reason_tr: str
    manager_status: Literal["PENDING", "APPROVED"] = "PENDING"
    acted_at: str | None = None


class SmartReorderCategorySummary(BaseModel):
    category: str
    sku_store_pairs: int
    avg_current_order: float
    avg_recommended_order: float
    avg_qty_change_pct: float
    monthly_waste_saved: float
    monthly_savings_tl: float
    monthly_co2_saved_kg: float


class SmartReorderKpis(BaseModel):
    total_pairs: int
    avg_qty_change_pct: float
    total_monthly_waste_saved: float
    total_monthly_savings_tl: float
    total_monthly_co2_saved_kg: float
    approved_count: int


class SmartReorderResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    as_of_date: str | None
    kpis: SmartReorderKpis
    categories: list[str]
    category_summary: list[SmartReorderCategorySummary]
    items: list[SmartReorderItem]


class SmartReorderApproveRequest(BaseModel):
    entity_keys: list[str] | None = None
    store_id: int | None = None
    category: str | None = None
    reset: bool = False
    note: str | None = Field(default="Sipariş planı onaylandı", max_length=500)


class SmartReorderApproveResponse(BaseModel):
    ok: bool = True
    affected_count: int
    status: Literal["APPROVED", "PENDING"]
    data_source: Literal["postgres", "parquet"]


# -----------------------------------------------------------------------------
# Ekran 3: Kapalı Döngü Digital Twin & Drift İzleyici
# -----------------------------------------------------------------------------
class TwinAdvanceRequest(BaseModel):
    days: int = Field(default=1, ge=1, le=14)


class TwinResetRequest(BaseModel):
    max_days: int = Field(default=60, ge=7, le=90)
    seed: int = Field(default=101, ge=1, le=999999)


class TwinStateResponse(BaseModel):
    mode: Literal["precomputed", "live_interactive"]
    data_source: Literal["postgres", "parquet"]
    current_day: int
    max_days: int
    sim_start_date: str | None = None
    sim_end_date: str | None = None
    total_negative_stock_count: int = 0
    scenario_summaries: list[dict[str, Any]]
    daily_series: list[dict[str, Any]]
    drift_reports: dict[str, Any]


class TwinRetrainRequest(BaseModel):
    force: bool = False
    days: int = Field(default=60, ge=30, le=90)
    split_day: int = Field(default=30, ge=14, le=60)


class TwinRetrainReportResponse(BaseModel):
    available: bool
    generated_at_utc: str | None = None
    elapsed_sec: float | None = None
    scenario: str | None = None
    sim_days: int | None = None
    split_day: int | None = None
    sim_start_date: str | None = None
    seed: int | None = None
    zero_batch_overlap_verified: bool | None = None
    models: dict[str, Any] | None = None
    training_blend: dict[str, Any] | None = None
    before: dict[str, Any] | None = None
    after: dict[str, Any] | None = None
    improvement: dict[str, Any] | None = None


# -----------------------------------------------------------------------------
# Ekran 4: AI & ESG Jüri Raporları
# -----------------------------------------------------------------------------
class ReportsOverviewResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    phase1_eval: dict[str, Any]
    shap_global_summary: dict[str, Any]
    phase2a_rl_eval: dict[str, Any]
    smart_reorder_report: dict[str, Any]
    digital_twin_report: dict[str, Any]
