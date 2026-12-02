import type {
  BulkApproveResponse,
  ConfirmDonationResponse,
  DonationOverviewResponse,
  HealthResponse,
  ManagerActionRequest,
  ManagerActionResponse,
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
};
