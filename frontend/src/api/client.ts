import type {
  BulkApproveResponse,
  CarbonCertificateDetail,
  CarbonCertificateListResponse,
  CertificateVerifyResponse,
  ConfirmDonationResponse,
  CustomerCatalogResponse,
  DonationOverviewResponse,
  EligibleCarbonSummaryResponse,
  HealthResponse,
  ManagerActionRequest,
  ManagerActionResponse,
  QrLookupResponse,
  QrReservationItem,
  QrReservationListResponse,
  ReportsOverviewResponse,
  RiskRecommendationsResponse,
  SmartReorderResponse,
  TwinRetrainReport,
  TwinStateResponse,
} from "../types/equora";

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export const equoraApi = {
  getHealth(): Promise<HealthResponse> {
    return apiFetch<HealthResponse>("/api/health");
  },

  getRiskRecommendations(params: {
    storeId?: number | null;
    category?: string | null;
    action?: string | null;
    minRisk?: number;
    search?: string;
  }): Promise<RiskRecommendationsResponse> {
    const q = new URLSearchParams();
    if (params.storeId) q.set("store_id", String(params.storeId));
    if (params.category) q.set("category", params.category);
    if (params.action) q.set("action", params.action);
    if (params.minRisk && params.minRisk > 0) q.set("min_risk", String(params.minRisk));
    if (params.search && params.search.trim()) q.set("search", params.search.trim());
    const qs = q.toString();
    return apiFetch<RiskRecommendationsResponse>(
      `/api/dashboard/risk-recommendations${qs ? `?${qs}` : ""}`
    );
  },

  postManagerAction(payload: ManagerActionRequest): Promise<ManagerActionResponse> {
    return apiFetch<ManagerActionResponse>("/api/dashboard/actions", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  bulkApproveDiscounts(payload: {
    store_id?: number | null;
    category?: string | null;
    batch_ids?: string[] | null;
    note?: string;
  }): Promise<BulkApproveResponse> {
    return apiFetch<BulkApproveResponse>("/api/dashboard/actions/bulk-approve", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getSmartReorder(params: {
    storeId?: number | null;
    category?: string | null;
    search?: string;
  }): Promise<SmartReorderResponse> {
    const q = new URLSearchParams();
    if (params.storeId) q.set("store_id", String(params.storeId));
    if (params.category) q.set("category", params.category);
    if (params.search && params.search.trim()) q.set("search", params.search.trim());
    const qs = q.toString();
    return apiFetch<SmartReorderResponse>(`/api/smart-reorder${qs ? `?${qs}` : ""}`);
  },

  approveSmartReorder(payload: {
    entity_keys?: string[] | null;
    store_id?: number | null;
    category?: string | null;
    reset?: boolean;
    note?: string;
  }): Promise<{ ok: boolean; affected_count: number; status: "APPROVED" | "PENDING" }> {
    return apiFetch("/api/smart-reorder/approve", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getTwinState(precomputed = false): Promise<TwinStateResponse> {
    return apiFetch<TwinStateResponse>(
      `/api/twin/state${precomputed ? "?precomputed=true" : ""}`
    );
  },

  resetTwin(maxDays = 60, seed = 101): Promise<TwinStateResponse> {
    return apiFetch<TwinStateResponse>("/api/twin/reset", {
      method: "POST",
      body: JSON.stringify({ max_days: maxDays, seed }),
    });
  },

  advanceTwin(days = 1): Promise<TwinStateResponse> {
    return apiFetch<TwinStateResponse>("/api/twin/next-day", {
      method: "POST",
      body: JSON.stringify({ days }),
    });
  },

  getTwinRetrainReport(): Promise<TwinRetrainReport> {
    return apiFetch<TwinRetrainReport>("/api/twin/retrain-report");
  },

  triggerTwinRetrain(force = true, days = 60, splitDay = 30): Promise<TwinRetrainReport> {
    return apiFetch<TwinRetrainReport>("/api/twin/retrain", {
      method: "POST",
      body: JSON.stringify({ force, days, split_day: splitDay }),
    });
  },

  getReportsOverview(): Promise<ReportsOverviewResponse> {
    return apiFetch<ReportsOverviewResponse>("/api/reports/overview");
  },

  getDonationsOverview(params: {
    storeId?: number | null;
    orgType?: string | null;
  }): Promise<DonationOverviewResponse> {
    const q = new URLSearchParams();
    if (params.storeId) q.set("store_id", String(params.storeId));
    if (params.orgType && params.orgType !== "ALL") q.set("org_type", params.orgType);
    const qs = q.toString();
    return apiFetch<DonationOverviewResponse>(
      `/api/donations/overview${qs ? `?${qs}` : ""}`
    );
  },

  runDonationMatching(payload?: {
    w_distance?: number;
    w_equity?: number;
    w_urgency?: number;
    preserve_confirmations?: boolean;
  }): Promise<DonationOverviewResponse> {
    return apiFetch<DonationOverviewResponse>("/api/donations/run-matching", {
      method: "POST",
      body: JSON.stringify({
        w_distance: payload?.w_distance ?? 0.45,
        w_equity: payload?.w_equity ?? 0.35,
        w_urgency: payload?.w_urgency ?? 0.2,
        preserve_confirmations: payload?.preserve_confirmations ?? true,
      }),
    });
  },

  confirmDonations(payload: {
    org_id?: string | null;
    reset?: boolean;
  }): Promise<ConfirmDonationResponse> {
    return apiFetch<ConfirmDonationResponse>("/api/donations/confirm", {
      method: "POST",
      body: JSON.stringify({
        org_id: payload.org_id ?? null,
        reset: payload.reset ?? false,
      }),
    });
  },

  // -------------------------------------------------------------------------
  // Faz 3C: Müşteri Kurtarma Kataloğu & İki Taraflı Anonim QR Sistemi
  // -------------------------------------------------------------------------
  getCustomerCatalog(params?: {
    storeId?: number | null;
    category?: string | null;
  }): Promise<CustomerCatalogResponse> {
    const q = new URLSearchParams();
    if (params?.storeId) q.set("store_id", String(params.storeId));
    if (params?.category && params.category !== "ALL") q.set("category", params.category);
    const qs = q.toString();
    return apiFetch<CustomerCatalogResponse>(
      `/api/customer/catalog${qs ? `?${qs}` : ""}`
    );
  },

  createReservation(payload: {
    reservation_type: "SURPRISE_BUNDLE" | "SINGLE_ITEM";
    item_ref_id: string;
    quantity?: number;
  }): Promise<QrReservationItem> {
    return apiFetch<QrReservationItem>("/api/customer/reservations", {
      method: "POST",
      body: JSON.stringify({
        reservation_type: payload.reservation_type,
        item_ref_id: payload.item_ref_id,
        quantity: payload.quantity ?? 1,
      }),
    });
  },

  getCustomerReservations(params?: {
    storeId?: number | null;
    status?: string | null;
  }): Promise<QrReservationListResponse> {
    const q = new URLSearchParams();
    if (params?.storeId) q.set("store_id", String(params.storeId));
    if (params?.status && params.status !== "ALL") q.set("status", params.status);
    const qs = q.toString();
    return apiFetch<QrReservationListResponse>(
      `/api/customer/reservations${qs ? `?${qs}` : ""}`
    );
  },

  cancelReservation(qrCode: string): Promise<QrReservationItem> {
    return apiFetch<QrReservationItem>(
      `/api/customer/reservations/${encodeURIComponent(qrCode)}/cancel`,
      { method: "POST" }
    );
  },

  lookupQr(qrCode: string): Promise<QrLookupResponse> {
    return apiFetch<QrLookupResponse>("/api/qr/lookup", {
      method: "POST",
      body: JSON.stringify({ qr_code: qrCode }),
    });
  },

  redeemQr(qrCode: string): Promise<QrLookupResponse> {
    return apiFetch<QrLookupResponse>("/api/qr/redeem", {
      method: "POST",
      body: JSON.stringify({ qr_code: qrCode }),
    });
  },

  // -------------------------------------------------------------------------
  // Faz 3D: dMRV Karbon Tasarruf Sertifikası & Kriptografik Doğrulama
  // -------------------------------------------------------------------------
  getEligibleCarbonSummary(params?: {
    storeId?: number | null;
    vcmPriceEurTon?: number;
  }): Promise<EligibleCarbonSummaryResponse> {
    const q = new URLSearchParams();
    if (params?.storeId) q.set("store_id", String(params.storeId));
    if (params?.vcmPriceEurTon) q.set("vcm_price_eur_ton", String(params.vcmPriceEurTon));
    const qs = q.toString();
    return apiFetch<EligibleCarbonSummaryResponse>(
      `/api/certificates/eligible${qs ? `?${qs}` : ""}`
    );
  },

  issueCarbonCertificate(payload: {
    store_id?: number | null;
    include_donations?: boolean;
    include_customer_qr?: boolean;
    vcm_price_eur_ton?: number;
  }): Promise<CarbonCertificateDetail> {
    return apiFetch<CarbonCertificateDetail>("/api/certificates/issue", {
      method: "POST",
      body: JSON.stringify({
        store_id: payload.store_id ?? null,
        include_donations: payload.include_donations ?? true,
        include_customer_qr: payload.include_customer_qr ?? true,
        vcm_price_eur_ton: payload.vcm_price_eur_ton ?? 20.0,
      }),
    });
  },

  listCarbonCertificates(params?: {
    storeId?: number | null;
  }): Promise<CarbonCertificateListResponse> {
    const q = new URLSearchParams();
    if (params?.storeId) q.set("store_id", String(params.storeId));
    const qs = q.toString();
    return apiFetch<CarbonCertificateListResponse>(
      `/api/certificates${qs ? `?${qs}` : ""}`
    );
  },

  getCarbonCertificateDetail(certNo: string): Promise<CarbonCertificateDetail> {
    return apiFetch<CarbonCertificateDetail>(
      `/api/certificates/${encodeURIComponent(certNo)}`
    );
  },

  verifyCarbonCertificate(certNo: string): Promise<CertificateVerifyResponse> {
    return apiFetch<CertificateVerifyResponse>(
      `/api/certificates/verify/${encodeURIComponent(certNo)}`
    );
  },

  getCertificateExportUrl(certNo: string, format: "json" | "csv"): string {
    return `/api/certificates/${encodeURIComponent(certNo)}/export?format=${format}`;
  },
};
