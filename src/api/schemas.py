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


class DonationPreviewSummary(BaseModel):
    matched_org_count: int = 0
    confirmed_org_count: int = 0
    top_org_name: str | None = None
    top_org_district: str | None = None
    top_org_distance_km: float | None = None
    top_org_pickup_window: str | None = None
    total_matched_units: int = 0


class RiskRecommendationsResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    snapshot_date: str | None
    kpis: RiskDashboardKpis
    categories: list[str]
    items: list[RiskRecommendationItem]
    donation_preview_summary: DonationPreviewSummary | None = None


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


# -----------------------------------------------------------------------------
# Faz 2B: Coğrafi Yardım Kuruluşu & Gıda Bankası Eşleştirme
# -----------------------------------------------------------------------------
class StoreLocationInfo(BaseModel):
    store_id: int
    store_name: str
    district: str
    lat: float
    lon: float
    allocated_units: int = 0
    allocated_batches: int = 0


class AidOrganizationInfo(BaseModel):
    org_id: str
    org_name: str
    org_type: str
    district: str
    lat: float
    lon: float
    has_cold_chain: bool
    daily_capacity_units: int
    accepted_categories: list[str]
    received_units_7d: int
    pickup_window: str
    contact_label: str
    allocated_units: int = 0
    allocated_batches: int = 0
    utilization_pct: float = 0.0
    avg_distance_km: float | None = None
    avg_eta_minutes: int | None = None
    estimated_meals: float = 0.0
    prevented_co2_kg: float = 0.0
    status: Literal["UNMATCHED", "PROPOSED", "CONFIRMED"] = "UNMATCHED"
    primary_pickup_code: str | None = None


class DonationAllocationItem(BaseModel):
    snapshot_date: str
    batch_id: str
    store_id: int
    store_name: str
    product_id: int
    product_name: str
    category: str
    days_to_expiry: int
    allocated_qty: int
    estimated_kg: float
    estimated_meals: float
    prevented_co2_kg: float
    requires_cold_chain: bool
    org_id: str
    org_name: str
    org_type: str
    org_district: str
    distance_km: float
    eta_minutes: int
    pickup_window: str
    match_score: float
    match_reason_tr: str
    pickup_code: str
    status: Literal["PROPOSED", "CONFIRMED"]
    confirmed_at: str | None = None


class DonationComparisonMetrics(BaseModel):
    naive_matched_orgs: int
    equora_matched_orgs: int
    total_orgs: int
    naive_gini_daily: float
    equora_gini_daily: float
    naive_gini_cum7d: float
    equora_gini_cum7d: float
    naive_capacity_violations: int
    naive_capacity_excess_units: int
    equora_capacity_violations: int
    equora_cold_chain_violations: int
    equora_distance_violations: int
    naive_avg_distance_km: float
    equora_avg_distance_km: float


class DonationKpis(BaseModel):
    matched_batches: int
    matched_units: int
    estimated_meals: float
    avg_distance_km: float
    prevented_co2_kg: float
    matched_orgs: int
    confirmed_orgs: int
    gini_equora: float
    gini_naive: float
    capacity_violations: int
    cold_chain_violations: int


class DonationOverviewResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    snapshot_date: str | None
    weights: dict[str, float]
    kpis: DonationKpis
    comparison: DonationComparisonMetrics
    stores: list[StoreLocationInfo]
    organizations: list[AidOrganizationInfo]
    allocations: list[DonationAllocationItem]


class RunMatchingRequest(BaseModel):
    w_distance: float = Field(default=0.45, ge=0.0, le=1.0)
    w_equity: float = Field(default=0.35, ge=0.0, le=1.0)
    w_urgency: float = Field(default=0.20, ge=0.0, le=1.0)
    preserve_confirmations: bool = True


class ConfirmDonationRequest(BaseModel):
    org_id: str | None = None
    reset: bool = False


class ConfirmDonationResponse(BaseModel):
    ok: bool = True
    affected_batches: int
    affected_orgs: list[str]
    status: Literal["PROPOSED", "CONFIRMED"]
    confirmed_at: str | None = None
    data_source: Literal["postgres", "parquet"]


# -----------------------------------------------------------------------------
# Faz 3C: Müşteri Kurtarma Kataloğu & İki Taraflı Anonim QR Sistemi
# -----------------------------------------------------------------------------
class SurpriseBundleItem(BaseModel):
    bundle_id: str
    theme_key: str
    store_id: int
    store_label: str
    district: str
    title: str
    description_tr: str
    categories: list[str]
    items_summary: list[str]
    original_price_tl: float
    discounted_price_tl: float
    discount_pct: int
    savings_tl: float
    co2_saved_kg: float
    total_boxes: int
    available_boxes: int
    pickup_window: str
    badge: str
    requires_cold_chain: bool
    is_free: bool = False


class SingleDiscountItem(BaseModel):
    batch_id: str
    store_id: int
    store_label: str
    district: str
    product_id: int
    product_name: str
    category: str
    days_to_expiry: int
    expiry_date: str
    original_price_tl: float
    discounted_price_tl: float
    discount_pct: int
    savings_tl: float
    unit_co2_kg: float
    available_qty: int
    pickup_window: str
    requires_cold_chain: bool


class CustomerCatalogSummary(BaseModel):
    active_bundle_types: int
    available_surprise_boxes: int
    available_free_boxes: int = 0
    discounted_single_products: int
    available_single_units: int
    preventable_co2_kg: float
    matched_aid_orgs: int
    active_reservations: int


class CustomerCatalogResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    snapshot_date: str | None
    categories: list[str]
    summary: CustomerCatalogSummary
    bundles: list[SurpriseBundleItem]
    single_items: list[SingleDiscountItem]


class CreateReservationRequest(BaseModel):
    reservation_type: Literal["SURPRISE_BUNDLE", "SINGLE_ITEM"]
    item_ref_id: str = Field(..., min_length=1, max_length=96)
    quantity: int = Field(default=1, ge=1, le=5)


class QrReservationItem(BaseModel):
    reservation_id: int
    qr_code: str
    reservation_type: Literal["SURPRISE_BUNDLE", "SINGLE_ITEM"]
    store_id: int
    store_label: str
    item_ref_id: str
    title: str
    items_summary: list[str]
    quantity: int
    original_total_tl: float
    discounted_total_tl: float
    savings_tl: float
    co2_saved_kg: float
    pickup_window: str
    status: Literal["RESERVED", "PICKED_UP", "CANCELLED"]
    created_at: str
    redeemed_at: str | None = None


class QrReservationListResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    total_count: int
    active_count: int
    picked_up_count: int
    total_savings_tl: float
    total_co2_saved_kg: float
    items: list[QrReservationItem]


class QrCodeRequest(BaseModel):
    qr_code: str = Field(..., min_length=3, max_length=64)


class QrLookupResponse(BaseModel):
    found: bool = True
    kvkk_anonymous: bool = True
    source_type: Literal["CUSTOMER_PACKAGE", "INSTITUTION_DONATION"]
    qr_code: str
    store_id: int
    store_label: str
    title: str
    items_summary: list[str]
    quantity: int
    payable_tl: float
    savings_tl: float
    co2_saved_kg: float
    pickup_window: str
    status: str
    is_redeemable: bool
    message_tr: str
    redeemed_at: str | None = None


# -----------------------------------------------------------------------------
# Faz 3D: dMRV Karbon Tasarruf Sertifikası & Kriptografik Doğrulama
# -----------------------------------------------------------------------------
class CertificateCategoryBreakdown(BaseModel):
    category: str
    items_count: int
    units: int
    food_kg: float
    gross_co2_kg: float
    transport_co2_kg: float
    net_co2_kg: float


class CertificateRecipientSummary(BaseModel):
    recipient_label: str
    recipient_type: str
    district: str
    units: int
    food_kg: float
    net_co2_kg: float
    delivery_codes: list[str]


class CarbonCertificateItemRecord(BaseModel):
    cert_item_id: int
    cert_no: str
    source_type: Literal["INSTITUTION_DONATION", "CUSTOMER_QR"]
    source_ref_id: str
    store_id: int
    category: str
    item_label: str
    recipient_label: str
    quantity: int
    food_kg: float
    gross_co2_kg: float
    transport_co2_kg: float
    net_co2_kg: float
    delivery_code: str
    delivered_at: str


class CarbonCertificateSummary(BaseModel):
    certificate_id: int
    cert_no: str
    store_id: int | None = None
    issuer_org_label: str
    period_start: str
    period_end: str
    included_donations_cnt: int
    included_qr_pickups_cnt: int
    total_units_rescued: int
    total_food_kg: float
    total_meals_rescued: float
    gross_avoided_co2_kg: float
    transport_emissions_kg: float
    net_avoided_co2_kg: float
    net_avoided_co2_tons: float
    vcm_ref_price_eur_ton: float
    estimated_vcm_value_eur: float
    estimated_vcm_value_tl: float
    equivalent_car_km: float
    equivalent_tree_years: float
    category_breakdown: list[CertificateCategoryBreakdown]
    recipient_orgs: list[CertificateRecipientSummary]
    methodology_version: str
    legal_disclaimer_tr: str
    sha256_hash: str
    status: str
    issued_at: str


class CarbonCertificateDetail(CarbonCertificateSummary):
    items: list[CarbonCertificateItemRecord]


class EligibleCarbonSummaryResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    store_id: int | None = None
    issuer_org_label: str
    eligible_items_count: int
    eligible_donations_cnt: int
    eligible_qr_pickups_cnt: int
    unconfirmed_proposed_donations_cnt: int
    already_certified_count: int
    total_units_rescued: int
    total_food_kg: float
    total_meals_rescued: float
    gross_avoided_co2_kg: float
    transport_emissions_kg: float
    net_avoided_co2_kg: float
    net_avoided_co2_tons: float
    vcm_ref_price_eur_ton: float
    estimated_vcm_value_eur: float
    estimated_vcm_value_tl: float
    equivalent_car_km: float
    equivalent_tree_years: float
    methodology_version: str


class IssueCertificateRequest(BaseModel):
    store_id: int | None = Field(default=None, ge=1, le=10)
    include_donations: bool = True
    include_customer_qr: bool = True
    vcm_price_eur_ton: float = Field(default=20.0, ge=1.0, le=500.0)


class CarbonCertificateListResponse(BaseModel):
    data_source: Literal["postgres", "parquet"]
    total_count: int
    total_net_co2_tons: float
    total_vcm_value_eur: float
    items: list[CarbonCertificateSummary]


class CertificateVerifyResponse(BaseModel):
    found: bool = True
    integrity_verified: bool
    recomputed_sha256: str
    stored_sha256: str
    verified_at: str
    locked_items_count: int
    verification_message_tr: str
    certificate: CarbonCertificateDetail
