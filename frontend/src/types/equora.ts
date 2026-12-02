export type DataSource = "postgres" | "parquet";
export type AppRoute = "/" | "/musteri" | "/market" | "/dogrula";
export type DemoRole = "executive" | "manager" | "partner_preview";
export type PageKey = "risk" | "reorder" | "twin" | "reports" | "donation_preview";

export interface StoreInfo {
  store_id: number;
  label: string;
}

export interface HealthResponse {
  status: "ok";
  data_source: DataSource;
  snapshot_date: string | null;
  stores: StoreInfo[];
  active_batches: number;
  smart_reorder_pairs: number;
  twin_mode: "precomputed" | "live_interactive";
}

// ---------------------------------------------------------------------------
// Ekran 1: Risk Tahmini & RL Dinamik İndirim + Human-in-the-Loop
// ---------------------------------------------------------------------------
export interface ShapReasonItem {
  feature: string;
  value: number;
  shap: number;
  reg_shap: number;
  direction: string;
  reason_tr: string;
}

export interface CounterfactualSummary {
  window_days?: number;
  no_discount?: {
    discount_rate?: number;
    expected_sales_qty?: number;
    expected_residual_qty?: number;
    expected_gross_revenue_tl?: number;
    expected_residual_co2_kg?: number;
  };
  recommended?: {
    discount_rate?: number;
    expected_sales_qty?: number;
    expected_residual_qty?: number;
    expected_gross_revenue_tl?: number;
    expected_commission_tl?: number;
    expected_residual_co2_kg?: number;
  };
  delta_sales_qty?: number;
  delta_waste_reduced_qty?: number;
  delta_net_value_tl?: number;
  delta_co2_saved_kg?: number;
  [key: string]: unknown;
}

export type ManagerBatchStatus = "PENDING" | "APPROVED" | "DONATED" | "OVERRIDDEN";

export interface RiskRecommendationItem {
  batch_id: string;
  store_id: number;
  store_label: string;
  product_id: number;
  product_name: string;
  category: string;
  snapshot_date: string;
  expiry_date: string;
  days_to_expiry: number;
  remaining_qty: number;
  unit_price: number;
  waste_probability: number;
  expected_waste_qty: number;
  estimated_co2_kg: number;
  recommended_action: string;
  recommended_discount_rate: number;
  expected_demand_lift: number;
  expected_sales_qty: number;
  expected_residual_qty: number;
  expected_revenue_tl: number;
  expected_commission_tl: number;
  expected_prevented_co2_kg: number;
  handoff_channel: string;
  shap_top_reasons: ShapReasonItem[];
  counterfactual_summary: CounterfactualSummary;
  decision_explanation_tr: string;
  manager_status: ManagerBatchStatus;
  applied_discount_rate: number | null;
  manager_note: string | null;
  acted_at: string | null;
}

export interface RiskDashboardKpis {
  total_active_batches: number;
  at_risk_count: number;
  discount_candidate_count: number;
  rescueable_value_tl: number;
  preventable_co2_kg: number;
  donation_ready_units: number;
  donation_ready_batches: number;
  expected_commission_tl: number;
  approved_count: number;
}

export interface DonationPreviewSummary {
  matched_org_count: number;
  confirmed_org_count: number;
  top_org_name: string | null;
  top_org_district: string | null;
  top_org_distance_km: number | null;
  top_org_pickup_window: string | null;
  total_matched_units: number;
}

export interface RiskRecommendationsResponse {
  data_source: DataSource;
  snapshot_date: string | null;
  kpis: RiskDashboardKpis;
  categories: string[];
  items: RiskRecommendationItem[];
  donation_preview_summary?: DonationPreviewSummary | null;
}

export interface ManagerActionRequest {
  batch_id: string;
  action_type: "APPLY_DISCOUNT" | "SEND_TO_DONATION" | "OVERRIDE_DISCOUNT" | "RESET";
  override_discount_rate?: number | null;
  note?: string | null;
}

export interface ManagerActionResponse {
  ok: boolean;
  batch_id: string;
  manager_status: ManagerBatchStatus;
  applied_discount_rate: number | null;
  acted_at: string;
  data_source: DataSource;
}

export interface BulkApproveResponse {
  ok: boolean;
  approved_count: number;
  batch_ids: string[];
  data_source: DataSource;
}

// ---------------------------------------------------------------------------
// Ekran 2: Akıllı Yeniden Sipariş (Perishable Newsvendor)
// ---------------------------------------------------------------------------
export interface SmartReorderItem {
  entity_key: string;
  as_of_date: string;
  store_id: number;
  store_label: string;
  product_id: number;
  product_name: string;
  category: string;
  unit_price: number;
  shelf_life_days: number;
  current_avg_order_qty: number;
  recommended_order_qty: number;
  recommended_reorder_point: number;
  qty_change_pct: number;
  historical_waste_rate: number;
  stockout_day_rate: number;
  critical_fractile: number;
  expected_monthly_waste_saved: number;
  expected_monthly_savings_tl: number;
  expected_monthly_co2_saved_kg: number;
  recommendation_reason_tr: string;
  manager_status: "PENDING" | "APPROVED";
  acted_at: string | null;
}

export interface SmartReorderCategorySummary {
  category: string;
  sku_store_pairs: number;
  avg_current_order: number;
  avg_recommended_order: number;
  avg_qty_change_pct: number;
  monthly_waste_saved: number;
  monthly_savings_tl: number;
  monthly_co2_saved_kg: number;
}

export interface SmartReorderKpis {
  total_pairs: number;
  avg_qty_change_pct: number;
  total_monthly_waste_saved: number;
  total_monthly_savings_tl: number;
  total_monthly_co2_saved_kg: number;
  approved_count: number;
}

export interface SmartReorderResponse {
  data_source: DataSource;
  as_of_date: string | null;
  kpis: SmartReorderKpis;
  categories: string[];
  category_summary: SmartReorderCategorySummary[];
  items: SmartReorderItem[];
}

// ---------------------------------------------------------------------------
// Ekran 3: Kapalı Döngü Digital Twin & Drift İzleyici
// ---------------------------------------------------------------------------
export interface TwinScenarioSummary {
  scenario: string;
  total_gross_revenue_tl: number;
  total_market_net_revenue_tl: number;
  total_equora_commission_tl: number;
  total_waste_units: number;
  total_waste_tl?: number;
  total_waste_co2_kg: number;
  total_sold_units: number;
  total_lost_sales_units: number;
  avg_stockout_rate_pct: number;
  total_social_aid_pool_units: number;
  total_net_profit_tl: number;
  total_social_economic_value_tl: number;
  waste_reduction_vs_baseline_pct: number;
  co2_saved_vs_baseline_kg: number;
  net_profit_lift_vs_baseline_tl: number;
  social_econ_lift_vs_baseline_tl: number;
}

export interface TwinDailyPoint {
  day_idx: number;
  sim_date: string;
  baseline_cum_waste: number;
  pricing_cum_waste: number;
  full_cum_waste: number;
  baseline_cum_co2_tons: number;
  pricing_cum_co2_tons: number;
  full_cum_co2_tons: number;
  pricing_prevented_co2_tons: number;
  full_prevented_co2_tons: number;
  baseline_cum_net_profit_tl: number;
  pricing_cum_net_profit_tl: number;
  full_cum_net_profit_tl: number;
  baseline_cum_social_econ_tl: number;
  pricing_cum_social_econ_tl: number;
  full_cum_social_econ_tl: number;
  baseline_stockout_pct?: number;
  pricing_stockout_pct?: number;
  full_stockout_pct?: number;
  baseline_social_aid_pool?: number;
  pricing_social_aid_pool?: number;
  full_social_aid_pool?: number;
}

export interface DriftWeeklyMetric {
  week: number;
  day_range: string;
  evaluated_obs: number;
  actual_waste_rate_pct: number;
  psi_risk_index: number;
  psi_vel_7d: number;
  max_psi: number;
  pr_auc: number | null;
  roc_auc: number | null;
  brier_score: number | null;
  wape_pct: number | null;
  prauc_drop_vs_ref: number | null;
  retrain_recommended: boolean;
}

export interface DriftScenarioReport {
  scenario: string;
  reference_pr_auc: number;
  total_matched_closed_obs: number;
  max_weekly_psi: number;
  min_weekly_pr_auc: number | null;
  max_prauc_drop: number | null;
  avg_weekly_wape_pct: number | null;
  retrain_recommended: boolean;
  weekly_metrics: DriftWeeklyMetric[];
}

export interface TwinStateResponse {
  mode: "precomputed" | "live_interactive";
  data_source: DataSource;
  current_day: number;
  max_days: number;
  sim_start_date: string | null;
  sim_end_date: string | null;
  total_negative_stock_count: number;
  scenario_summaries: TwinScenarioSummary[];
  daily_series: TwinDailyPoint[];
  drift_reports: Record<string, DriftScenarioReport>;
}

export interface RetrainMetricsWindow {
  eval_rows: number;
  unique_batches: number;
  actual_waste_rate_pct: number;
  predicted_mean_prob_pct: number;
  calibration_gap_pct: number;
  pr_auc: number;
  roc_auc: number;
  brier_score: number;
  ece_10bin: number;
  wape_pct: number;
  mae_units: number;
  rmse_units: number;
  conditional_wape_pct: number;
  conditional_mae_units: number;
}

export interface TwinRetrainReport {
  available: boolean;
  generated_at_utc?: string;
  elapsed_sec?: number;
  scenario?: string;
  sim_days?: number;
  split_day?: number;
  sim_start_date?: string;
  seed?: number;
  zero_batch_overlap_verified?: boolean;
  models?: {
    before_version: string;
    after_version: string;
    after_regressor_mode: string;
    after_calibrator_active: boolean;
  };
  training_blend?: {
    historical_train_rows: number;
    historical_sample_weight: number;
    new_regime_train_rows_d1_30: number;
    new_regime_val_rows_d1_30: number;
    new_regime_sample_weight: number;
    oot_eval_rows_d31_60_dte2_4: number;
    oot_unique_batches: number;
  };
  before?: RetrainMetricsWindow;
  after?: RetrainMetricsWindow;
  improvement?: {
    pr_auc_delta: number;
    roc_auc_delta: number;
    brier_delta: number;
    brier_reduction_pct: number;
    ece_reduction_pct: number;
    wape_delta_pp: number;
    mae_reduction_pct: number;
    calibration_gap_before_pct: number;
    calibration_gap_after_pct: number;
    retrain_alarm_status: string;
    alarm_cleared: boolean;
  };
}

// ---------------------------------------------------------------------------
// Ekran 4: AI & ESG Jüri Raporları
// ---------------------------------------------------------------------------
export interface ReportsOverviewResponse {
  data_source: DataSource;
  phase1_eval: Record<string, any>;
  shap_global_summary: Record<string, any>;
  phase2a_rl_eval: Record<string, any>;
  smart_reorder_report: Record<string, any>;
  digital_twin_report: Record<string, any>;
}

// ---------------------------------------------------------------------------
// Faz 2B: Coğrafi Yardım Kuruluşu & Gıda Bankası Eşleştirme
// ---------------------------------------------------------------------------
export interface StoreLocationInfo {
  store_id: number;
  store_name: string;
  district: string;
  lat: number;
  lon: number;
  allocated_units: number;
  allocated_batches: number;
}

export interface AidOrganizationInfo {
  org_id: string;
  org_name: string;
  org_type: "FOOD_BANK" | "SOUP_KITCHEN" | "DORM_CANTEEN" | "SHELTER" | string;
  district: string;
  lat: number;
  lon: number;
  has_cold_chain: boolean;
  daily_capacity_units: number;
  accepted_categories: string[];
  received_units_7d: number;
  pickup_window: string;
  contact_label: string;
  allocated_units: number;
  allocated_batches: number;
  utilization_pct: number;
  avg_distance_km: number | null;
  avg_eta_minutes: number | null;
  estimated_meals: number;
  prevented_co2_kg: number;
  status: "UNMATCHED" | "PROPOSED" | "CONFIRMED";
  primary_pickup_code: string | null;
}

export interface DonationAllocationItem {
  snapshot_date: string;
  batch_id: string;
  store_id: number;
  store_name: string;
  product_id: number;
  product_name: string;
  category: string;
  days_to_expiry: number;
  allocated_qty: number;
  estimated_kg: number;
  estimated_meals: number;
  prevented_co2_kg: number;
  requires_cold_chain: boolean;
  org_id: string;
  org_name: string;
  org_type: string;
  org_district: string;
  distance_km: number;
  eta_minutes: number;
  pickup_window: string;
  match_score: number;
  match_reason_tr: string;
  pickup_code: string;
  status: "PROPOSED" | "CONFIRMED";
  confirmed_at: string | null;
}

export interface DonationComparisonMetrics {
  naive_matched_orgs: number;
  equora_matched_orgs: number;
  total_orgs: number;
  naive_gini_daily: number;
  equora_gini_daily: number;
  naive_gini_cum7d: number;
  equora_gini_cum7d: number;
  naive_capacity_violations: number;
  naive_capacity_excess_units: number;
  equora_capacity_violations: number;
  equora_cold_chain_violations: number;
  equora_distance_violations: number;
  naive_avg_distance_km: number;
  equora_avg_distance_km: number;
}

export interface DonationKpis {
  matched_batches: number;
  matched_units: number;
  estimated_meals: number;
  avg_distance_km: number;
  prevented_co2_kg: number;
  matched_orgs: number;
  confirmed_orgs: number;
  gini_equora: number;
  gini_naive: number;
  capacity_violations: number;
  cold_chain_violations: number;
}

export interface DonationOverviewResponse {
  data_source: DataSource;
  snapshot_date: string | null;
  weights: Record<string, number>;
  kpis: DonationKpis;
  comparison: DonationComparisonMetrics;
  stores: StoreLocationInfo[];
  organizations: AidOrganizationInfo[];
  allocations: DonationAllocationItem[];
}

export interface ConfirmDonationResponse {
  ok: boolean;
  affected_batches: number;
  affected_orgs: string[];
  status: "PROPOSED" | "CONFIRMED";
  confirmed_at: string | null;
  data_source: DataSource;
}

// ---------------------------------------------------------------------------
// Faz 3C: Müşteri Kurtarma Kataloğu & İki Taraflı Anonim QR Sistemi
// ---------------------------------------------------------------------------
export interface SurpriseBundleItem {
  bundle_id: string;
  theme_key: string;
  store_id: number;
  store_label: string;
  district: string;
  title: string;
  description_tr: string;
  categories: string[];
  items_summary: string[];
  original_price_tl: number;
  discounted_price_tl: number;
  discount_pct: number;
  savings_tl: number;
  co2_saved_kg: number;
  total_boxes: number;
  available_boxes: number;
  pickup_window: string;
  badge: string;
  requires_cold_chain: boolean;
  is_free?: boolean;
}

export interface SingleDiscountItem {
  batch_id: string;
  store_id: number;
  store_label: string;
  district: string;
  product_id: number;
  product_name: string;
  category: string;
  days_to_expiry: number;
  expiry_date: string;
  original_price_tl: number;
  discounted_price_tl: number;
  discount_pct: number;
  savings_tl: number;
  unit_co2_kg: number;
  available_qty: number;
  pickup_window: string;
  requires_cold_chain: boolean;
}

export interface CustomerCatalogSummary {
  active_bundle_types: number;
  available_surprise_boxes: number;
  available_free_boxes?: number;
  discounted_single_products: number;
  available_single_units: number;
  preventable_co2_kg: number;
  matched_aid_orgs: number;
  active_reservations: number;
}

export interface CustomerCatalogResponse {
  data_source: DataSource;
  snapshot_date: string | null;
  categories: string[];
  summary: CustomerCatalogSummary;
  bundles: SurpriseBundleItem[];
  single_items: SingleDiscountItem[];
}

export interface QrReservationItem {
  reservation_id: number;
  qr_code: string;
  reservation_type: "SURPRISE_BUNDLE" | "SINGLE_ITEM";
  store_id: number;
  store_label: string;
  item_ref_id: string;
  title: string;
  items_summary: string[];
  quantity: number;
  original_total_tl: number;
  discounted_total_tl: number;
  savings_tl: number;
  co2_saved_kg: number;
  pickup_window: string;
  status: "RESERVED" | "PICKED_UP" | "CANCELLED";
  created_at: string;
  redeemed_at: string | null;
}

export interface QrReservationListResponse {
  data_source: DataSource;
  total_count: number;
  active_count: number;
  picked_up_count: number;
  total_savings_tl: number;
  total_co2_saved_kg: number;
  items: QrReservationItem[];
}

export interface QrLookupResponse {
  found: boolean;
  kvkk_anonymous: boolean;
  source_type: "CUSTOMER_PACKAGE" | "INSTITUTION_DONATION";
  qr_code: string;
  store_id: number;
  store_label: string;
  title: string;
  items_summary: string[];
  quantity: number;
  payable_tl: number;
  savings_tl: number;
  co2_saved_kg: number;
  pickup_window: string;
  status: string;
  is_redeemable: boolean;
  message_tr: string;
  redeemed_at: string | null;
}

// ---------------------------------------------------------------------------
// Faz 3D: dMRV Karbon Tasarruf Sertifikası & Kriptografik Doğrulama
// ---------------------------------------------------------------------------
export interface CertificateCategoryBreakdown {
  category: string;
  items_count: number;
  units: number;
  food_kg: number;
  gross_co2_kg: number;
  transport_co2_kg: number;
  net_co2_kg: number;
}

export interface CertificateRecipientSummary {
  recipient_label: string;
  recipient_type: string;
  district: string;
  units: number;
  food_kg: number;
  net_co2_kg: number;
  delivery_codes: string[];
}

export interface CarbonCertificateItemRecord {
  cert_item_id: number;
  cert_no: string;
  source_type: "INSTITUTION_DONATION" | "CUSTOMER_QR";
  source_ref_id: string;
  store_id: number;
  category: string;
  item_label: string;
  recipient_label: string;
  quantity: number;
  food_kg: number;
  gross_co2_kg: number;
  transport_co2_kg: number;
  net_co2_kg: number;
  delivery_code: string;
  delivered_at: string;
}

export interface CarbonCertificateSummary {
  certificate_id: number;
  cert_no: string;
  store_id: number | null;
  issuer_org_label: string;
  period_start: string;
  period_end: string;
  included_donations_cnt: number;
  included_qr_pickups_cnt: number;
  total_units_rescued: number;
  total_food_kg: number;
  total_meals_rescued: number;
  gross_avoided_co2_kg: number;
  transport_emissions_kg: number;
  net_avoided_co2_kg: number;
  net_avoided_co2_tons: number;
  vcm_ref_price_eur_ton: number;
  estimated_vcm_value_eur: number;
  estimated_vcm_value_tl: number;
  equivalent_car_km: number;
  equivalent_tree_years: number;
  category_breakdown: CertificateCategoryBreakdown[];
  recipient_orgs: CertificateRecipientSummary[];
  methodology_version: string;
  legal_disclaimer_tr: string;
  sha256_hash: string;
  status: string;
  issued_at: string;
}

export interface CarbonCertificateDetail extends CarbonCertificateSummary {
  items: CarbonCertificateItemRecord[];
}

export interface EligibleCarbonSummaryResponse {
  data_source: DataSource;
  store_id: number | null;
  issuer_org_label: string;
  eligible_items_count: number;
  eligible_donations_cnt: number;
  eligible_qr_pickups_cnt: number;
  unconfirmed_proposed_donations_cnt: number;
  already_certified_count: number;
  total_units_rescued: number;
  total_food_kg: number;
  total_meals_rescued: number;
  gross_avoided_co2_kg: number;
  transport_emissions_kg: number;
  net_avoided_co2_kg: number;
  net_avoided_co2_tons: number;
  vcm_ref_price_eur_ton: number;
  estimated_vcm_value_eur: number;
  estimated_vcm_value_tl: number;
  equivalent_car_km: number;
  equivalent_tree_years: number;
  methodology_version: string;
}

export interface CarbonCertificateListResponse {
  data_source: DataSource;
  total_count: number;
  total_net_co2_tons: number;
  total_vcm_value_eur: number;
  items: CarbonCertificateSummary[];
}

export interface CertificateVerifyResponse {
  found: boolean;
  integrity_verified: boolean;
  recomputed_sha256: string;
  stored_sha256: string;
  verified_at: string;
  locked_items_count: number;
  verification_message_tr: string;
  certificate: CarbonCertificateDetail;
}
