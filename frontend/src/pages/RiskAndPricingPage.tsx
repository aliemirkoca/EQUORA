import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gift,
  HeartHandshake,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { KpiCard } from "../components/KpiCard";
import { RiskBar } from "../components/RiskBar";
import type {
  RiskRecommendationItem,
  RiskRecommendationsResponse,
} from "../types/equora";
import {
  formatDateTr,
  formatFeatureNameTr,
  formatNumber,
  formatTL,
} from "../utils/formatters";

interface RiskAndPricingPageProps {
  selectedStoreId: number | null;
  onOpenDonations?: () => void;
}

type ActionFilter = "ALL" | "DISCOUNT_ACTIVE" | "SOCIAL_AID" | "HOLD" | "APPROVED";

const OVERRIDE_OPTIONS = [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5];

export const RiskAndPricingPage: React.FC<RiskAndPricingPageProps> = ({
  selectedStoreId,
  onOpenDonations,
}) => {
  const [data, setData] = useState<RiskRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState<ActionFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [overrideOpenBatchId, setOverrideOpenBatchId] = useState<string | null>(null);
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [visibleCount, setVisibleCount] = useState<number>(25);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiAction =
        actionFilter === "DISCOUNT_ACTIVE"
          ? "DISCOUNT_ACTIVE"
          : actionFilter === "SOCIAL_AID"
          ? "SOCIAL_AID"
          : actionFilter === "HOLD"
          ? "HOLD"
          : null;

      const res = await equoraApi.getRiskRecommendations({
        storeId: selectedStoreId,
        category: selectedCategory,
        action: apiAction,
        search: searchQuery,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Veri yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, selectedCategory, actionFilter, searchQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchData();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchData]);

  useEffect(() => {
    setVisibleCount(25);
  }, [selectedStoreId, selectedCategory, actionFilter, searchQuery]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    if (actionFilter === "APPROVED") {
      return data.items.filter((x) => x.manager_status !== "PENDING");
    }
    return data.items;
  }, [data, actionFilter]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );

  const pendingDiscountCount = useMemo(() => {
    if (!data) return 0;
    return data.items.filter(
      (x) => x.recommended_discount_rate > 0 && x.manager_status === "PENDING"
    ).length;
  }, [data]);

  const handleAction = async (
    item: RiskRecommendationItem,
    actionType: "APPLY_DISCOUNT" | "SEND_TO_DONATION" | "OVERRIDE_DISCOUNT" | "RESET",
    overrideRate?: number
  ) => {
    setBusyBatchId(item.batch_id);
    try {
      await equoraApi.postManagerAction({
        batch_id: item.batch_id,
        action_type: actionType,
        override_discount_rate: overrideRate ?? null,
        note:
          actionType === "APPLY_DISCOUNT"
            ? "RL önerisi onaylandı"
            : actionType === "SEND_TO_DONATION"
            ? "Bağış havuzuna ayrıldı"
            : actionType === "OVERRIDE_DISCOUNT"
            ? `Özel %${Math.round((overrideRate ?? 0) * 100)} indirim`
            : "Aksiyon geri alındı",
      });
      setOverrideOpenBatchId(null);
      await fetchData();
      if (actionType === "APPLY_DISCOUNT") {
        showToast(`${item.product_name} için dinamik indirim uygulandı.`);
      } else if (actionType === "SEND_TO_DONATION") {
        showToast(`${item.product_name} bağış havuzuna ayrıldı.`);
      } else if (actionType === "OVERRIDE_DISCOUNT") {
        showToast(
          `${item.product_name} için %${Math.round((overrideRate ?? 0) * 100)} özel indirim kaydedildi.`
        );
      } else {
        showToast(`${item.product_name} aksiyonu geri alındı.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aksiyon kaydedilemedi.");
    } finally {
      setBusyBatchId(null);
    }
  };

  const handleBulkApprove = async () => {
    setBulkBusy(true);
    try {
      const res = await equoraApi.bulkApproveDiscounts({
        store_id: selectedStoreId,
        category: selectedCategory,
        note: "Ekran 1 toplu RL indirim onayı",
      });
      await fetchData();
      if (res.approved_count > 0) {
        showToast(`${res.approved_count} bekleyen RL indirim önerisi toplu onaylandı.`);
      } else {
        showToast("Seçili filtrede bekleyen indirim önerisi kalmadı.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Toplu onay başarısız oldu.");
    } finally {
      setBulkBusy(false);
    }
  };

  const renderRecommendationChip = (item: RiskRecommendationItem) => {
    if (item.recommended_discount_rate > 0) {
      const pct = Math.round(item.recommended_discount_rate * 100);
      return (
        <span className="eq-chip-discount inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] whitespace-nowrap">
          <Tag className="w-3.5 h-3.5" />%{pct} RL indirim
        </span>
      );
    }
    if (item.recommended_action === "SOCIAL_AID") {
      return (
        <span className="eq-chip-donation inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] whitespace-nowrap">
          <Gift className="w-3.5 h-3.5" />
          Bağış havuzu
        </span>
      );
    }
    if (item.recommended_action === "URGENT_BULK") {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-extrabold rounded-full bg-[#C2410C]/15 text-[#C2410C] whitespace-nowrap">
          Acil toplu satış
        </span>
      );
    }
    if (item.recommended_action === "WAIT_WINDOW") {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-bold rounded-full bg-[#FBF6EC] border border-[#EADFC8] text-[#4A5A50] whitespace-nowrap">
          Pencere bekleniyor
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-bold rounded-full bg-[#D9EFE1]/60 text-[#2F7D4F] whitespace-nowrap">
        Normal satış (HOLD)
      </span>
    );
  };

  const renderManagerStatusBadge = (item: RiskRecommendationItem) => {
    if (item.manager_status === "APPROVED") {
      const pct = Math.round((item.applied_discount_rate ?? item.recommended_discount_rate) * 100);
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] bg-[#D9EFE1] text-[#1F4D36] text-[13px] font-extrabold">
          <CheckCircle2 className="w-4 h-4 text-[#2F7D4F]" />
          Uygulandı {pct > 0 ? `(%${pct})` : ""}
        </span>
      );
    }
    if (item.manager_status === "OVERRIDDEN") {
      const pct = Math.round((item.applied_discount_rate ?? 0) * 100);
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] bg-[#FDE3CC] text-[#8A3F05] text-[13px] font-extrabold">
          <CheckCircle2 className="w-4 h-4 text-[#C2410C]" />
          Özel indirim (%{pct})
        </span>
      );
    }
    if (item.manager_status === "DONATED") {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] bg-[#D9EFE1] text-[#1F4D36] text-[13px] font-extrabold">
          <HeartHandshake className="w-4 h-4 text-[#2F7D4F]" />
          Bağışa ayrıldı
        </span>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Toast bildirimi */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#1F4D36] text-[#FBF6EC] px-5 py-3.5 rounded-[14px] shadow-lg border border-[#8FD3A8]/30 flex items-center gap-2.5 text-[14px] font-bold">
          <CheckCircle2 className="w-4 h-4 text-[#8FD3A8] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Başlık */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold text-[#1F4D36] leading-tight">
            Çöpe gitmeden kurtaralım
          </h1>
          <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
            Faz 1 Hurdle ML risk skorları ve Faz 2A.2 MaskablePPO dinamik fiyat önerileri — tek tıkla onaylayın veya bağış havuzuna ayırın.
          </p>
        </div>
      </section>

      {error && (
        <div className="bg-[#FDE3CC] border border-[#C2410C]/30 text-[#8A3F05] rounded-[16px] px-5 py-4 text-[14px] font-bold">
          {error}
        </div>
      )}

      {/* 4 KPI Kartı */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Risk altındaki parti"
          value={data ? formatNumber(data.kpis.at_risk_count) : "—"}
          sublabel={
            data
              ? `${formatNumber(data.kpis.total_active_batches)} aktif parti içinde eşik üstü`
              : "Yükleniyor..."
          }
          badgeText={
            data ? `${data.kpis.discount_candidate_count} RL indirim` : undefined
          }
          badgeTone="peach"
        />
        <KpiCard
          label="Kurtarılabilir değer"
          value={data ? formatTL(data.kpis.rescueable_value_tl) : "—"}
          accent="green"
          sublabel="Dinamik fiyatlama ile beklenen brüt satış"
        />
        <KpiCard
          label="Önlenebilir CO₂e"
          value={data ? `${formatNumber(data.kpis.preventable_co2_kg, 1)} kg` : "—"}
          accent="green"
          sublabel="İndirimle satılacak ürünlerin karbon ayak izi"
          badgeText="LCA"
          badgeTone="mint"
        />
        <KpiCard
          label="Bağışa uygun havuz"
          value={data ? `${formatNumber(data.kpis.donation_ready_units, 0)} adet` : "—"}
          sublabel={
            data
              ? `${formatNumber(data.kpis.donation_ready_batches)} partide indirim sonrası kalan`
              : "Yükleniyor..."
          }
          badgeText="Faz 2B"
          badgeTone="mint"
        />
      </section>

      {/* Filtre Çubuğu */}
      <section className="eq-card p-4 md:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Arama */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#4A5A50] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ürün adı, kategori veya parti ID ara..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] bg-[#FBF6EC] border border-[#EADFC8] text-[14px] font-semibold text-[#1F4D36] placeholder:text-[#4A5A50]/70 focus:outline-none focus:border-[#2F7D4F]"
            />
          </div>

          {/* Aksiyon filtresi */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "Tümü" },
                { id: "DISCOUNT_ACTIVE", label: "RL İndirim Önerili" },
                { id: "SOCIAL_AID", label: "Bağış / Acil" },
                { id: "HOLD", label: "İzleme (HOLD)" },
                { id: "APPROVED", label: "Onaylananlar" },
              ] as { id: ActionFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActionFilter(f.id)}
                className={`px-3.5 min-h-[40px] rounded-[12px] text-[13px] font-bold transition-colors ${
                  actionFilter === f.id
                    ? "bg-[#1F4D36] text-[#FBF6EC]"
                    : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8] hover:border-[#1F4D36]/40"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Kategori hapları */}
        {data && data.categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#EADFC8]/70">
            <span className="text-[12px] font-extrabold uppercase tracking-wider text-[#4A5A50] mr-1">
              Kategori:
            </span>
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className={`px-3 py-1 rounded-full text-[13px] font-bold transition-colors ${
                selectedCategory === null
                  ? "bg-[#2F7D4F] text-white"
                  : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8] hover:text-[#1F4D36]"
              }`}
            >
              Tümü
            </button>
            {data.categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() =>
                  setSelectedCategory((prev) => (prev === cat ? null : cat))
                }
                className={`px-3 py-1 rounded-full text-[13px] font-bold transition-colors ${
                  selectedCategory === cat
                    ? "bg-[#2F7D4F] text-white"
                    : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8] hover:text-[#1F4D36]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Ana 2 Sütunlu Grid (Main.dc.html birebir oran: 760px liste + 300px koyu kart) */}
      <section className="flex flex-wrap items-start gap-6">
        {/* Sol: Ürün Öneri Listesi */}
        <div className="eq-card flex-[1_1_760px] min-w-0 p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EADFC8]">
            <div>
              <h2 className="text-[20px] font-extrabold text-[#1F4D36]">
                Bugün harekete geçilecek ürünler
              </h2>
              <p className="text-[13px] font-semibold text-[#4A5A50] mt-0.5">
                {loading
                  ? "Partiler yükleniyor..."
                  : `${formatNumber(filteredItems.length)} parti listeleniyor (risk olasılığına göre sıralı)`}
              </p>
            </div>
            {data && (
              <span className="eq-chip-donation px-3 py-1 text-[13px]">
                {data.kpis.approved_count} parti onaylandı
              </span>
            )}
          </div>

          {loading && !data ? (
            <div className="py-16 text-center text-[#4A5A50] font-bold">
              Risk ve RL önerileri getiriliyor...
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="py-16 text-center text-[#4A5A50] font-bold">
              Seçili filtreye uygun parti bulunamadı.
            </div>
          ) : (
            <div className="divide-y divide-[#EADFC8]">
              {visibleItems.map((item) => {
                const isExpanded = expandedBatchId === item.batch_id;
                const isOverrideOpen = overrideOpenBatchId === item.batch_id;
                const isBusy = busyBatchId === item.batch_id;
                const cf0 = item.counterfactual_summary?.no_discount;
                const cfRec = item.counterfactual_summary?.recommended;
                const deltaSales = Number(item.counterfactual_summary?.delta_sales_qty ?? 0);
                const deltaNetTl = Number(item.counterfactual_summary?.delta_net_value_tl ?? 0);

                return (
                  <article key={item.batch_id} className="py-4 first:pt-4 last:pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      {/* Ürün Bilgisi */}
                      <div className="flex-1 min-w-[240px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[17px] font-extrabold text-[#1F4D36] leading-snug">
                            {item.product_name}
                          </h3>
                          <span className="text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#FBF6EC] border border-[#EADFC8] text-[#4A5A50]">
                            {item.category}
                          </span>
                        </div>
                        <div className="text-[13px] font-semibold text-[#4A5A50] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{item.store_label}</span>
                          <span>·</span>
                          <span>
                            SKT:{" "}
                            <strong
                              className={
                                item.days_to_expiry <= 1
                                  ? "text-[#C2410C]"
                                  : "text-[#1F4D36]"
                              }
                            >
                              {item.days_to_expiry} gün
                            </strong>{" "}
                            ({formatDateTr(item.expiry_date)})
                          </span>
                          <span>·</span>
                          <span>{item.remaining_qty} adet</span>
                          <span>·</span>
                          <span>{formatTL(item.unit_price, 2)}</span>
                        </div>
                      </div>

                      {/* Risk Çubuğu + RL Öneri Rozeti */}
                      <div className="flex flex-wrap items-center gap-4">
                        <RiskBar probability={item.waste_probability} />
                        {renderRecommendationChip(item)}
                      </div>

                      {/* Aksiyon Butonları */}
                      <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:justify-end">
                        {item.manager_status !== "PENDING" ? (
                          <>
                            {renderManagerStatusBadge(item)}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item, "RESET")}
                              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-[12px] border border-[#EADFC8] text-[#4A5A50] hover:text-[#1F4D36] hover:bg-[#FBF6EC] text-[13px] font-bold transition-colors"
                              title="Aksiyonu geri al"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Geri al
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item, "APPLY_DISCOUNT")}
                              className="eq-btn-primary px-4 text-[13px] disabled:opacity-50"
                            >
                              {item.recommended_discount_rate > 0
                                ? `İndirimi uygula (%${Math.round(
                                    item.recommended_discount_rate * 100
                                  )})`
                                : "İndirimi uygula"}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item, "SEND_TO_DONATION")}
                              className="eq-btn-secondary px-3.5 text-[13px] disabled:opacity-50"
                            >
                              Bağışa ayır
                            </button>
                            <div className="relative">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setOverrideOpenBatchId((prev) =>
                                    prev === item.batch_id ? null : item.batch_id
                                  )
                                }
                                className="px-3 min-h-[44px] rounded-[12px] border border-[#EADFC8] bg-[#FBF6EC] text-[#1F4D36] text-[13px] font-bold hover:border-[#1F4D36]/50"
                                title="Özel indirim oranı seç"
                              >
                                Özel %
                              </button>
                              {isOverrideOpen && (
                                <div className="absolute right-0 mt-1.5 z-30 bg-white border border-[#EADFC8] rounded-[14px] shadow-lg p-2 flex gap-1.5">
                                  {OVERRIDE_OPTIONS.map((rate) => (
                                    <button
                                      key={rate}
                                      type="button"
                                      onClick={() =>
                                        void handleAction(item, "OVERRIDE_DISCOUNT", rate)
                                      }
                                      className="px-2.5 py-1.5 rounded-[10px] bg-[#FBF6EC] hover:bg-[#FDE3CC] text-[#1F4D36] hover:text-[#8A3F05] text-[12px] font-extrabold"
                                    >
                                      %{Math.round(rate * 100)}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedBatchId((prev) =>
                              prev === item.batch_id ? null : item.batch_id
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-[12px] text-[13px] font-bold border transition-colors ${
                            isExpanded
                              ? "bg-[#1F4D36] text-[#FBF6EC] border-[#1F4D36]"
                              : "bg-[#FBF6EC] text-[#1F4D36] border-[#EADFC8] hover:border-[#2F7D4F]"
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Neden? (AI)</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Genişletilebilir XAI (TreeSHAP + Counterfactual) Çekmecesi */}
                    {isExpanded && (
                      <div className="mt-4 bg-[#FBF6EC] border border-[#EADFC8] rounded-[16px] p-4 md:p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="text-[12px] font-extrabold uppercase tracking-wider text-[#2F7D4F]">
                              AI Karar Gerekçesi (TreeSHAP + MaskablePPO)
                            </div>
                            <p className="text-[14px] font-bold text-[#1F4D36] mt-1">
                              {item.decision_explanation_tr}
                            </p>
                          </div>
                          <span className="text-[12px] font-bold text-[#4A5A50] bg-white px-3 py-1 rounded-full border border-[#EADFC8]">
                            Parti: {item.batch_id}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {/* Top 3 TreeSHAP Etkeni */}
                          <div className="bg-white rounded-[14px] p-4 border border-[#EADFC8]">
                            <div className="text-[13px] font-extrabold text-[#1F4D36] mb-2.5">
                              En Etkili 3 Risk Faktörü (TreeSHAP)
                            </div>
                            <ul className="space-y-2">
                              {item.shap_top_reasons.slice(0, 3).map((r, idx) => {
                                const increases = r.shap >= 0;
                                return (
                                  <li
                                    key={`${item.batch_id}-shap-${idx}`}
                                    className="flex items-start justify-between gap-2 text-[13px] pb-2 last:pb-0 border-b last:border-b-0 border-[#EADFC8]/60"
                                  >
                                    <div>
                                      <div className="font-bold text-[#1F4D36]">
                                        {formatFeatureNameTr(r.feature)}
                                      </div>
                                      <div className="text-[12px] text-[#4A5A50]">
                                        {r.reason_tr}
                                      </div>
                                    </div>
                                    <span
                                      className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                                        increases
                                          ? "bg-[#FDE3CC] text-[#C2410C]"
                                          : "bg-[#D9EFE1] text-[#2F7D4F]"
                                      }`}
                                    >
                                      {increases ? "+" : ""}
                                      {r.shap.toFixed(2)}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>

                          {/* Karşı-Olgusal (Counterfactual) Karşılaştırma */}
                          <div className="bg-white rounded-[14px] p-4 border border-[#EADFC8] flex flex-col justify-between">
                            <div>
                              <div className="text-[13px] font-extrabold text-[#1F4D36] mb-2.5">
                                Karşı-Olgusal Etki (%0 İndirim vs Önerilen Karar)
                              </div>
                              <div className="grid grid-cols-2 gap-2.5 text-[13px]">
                                <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70">
                                  <div className="text-[11px] font-bold text-[#4A5A50]">
                                    %0 İndirim (Bekleme)
                                  </div>
                                  <div className="font-extrabold text-[#1F4D36] mt-1">
                                    Satış:{" "}
                                    {formatNumber(
                                      Number(cf0?.expected_sales_qty ?? item.expected_sales_qty),
                                      1
                                    )}{" "}
                                    adet
                                  </div>
                                  <div className="text-[12px] text-[#C2410C] font-bold">
                                    Kalan fire:{" "}
                                    {formatNumber(
                                      Number(cf0?.expected_residual_qty ?? item.expected_waste_qty),
                                      1
                                    )}{" "}
                                    adet
                                  </div>
                                </div>

                                <div className="bg-[#D9EFE1]/45 rounded-[12px] p-3 border border-[#2F7D4F]/25">
                                  <div className="text-[11px] font-bold text-[#2F7D4F]">
                                    Önerilen (%
                                    {Math.round(
                                      Number(
                                        cfRec?.discount_rate ?? item.recommended_discount_rate
                                      ) * 100
                                    )}
                                    )
                                  </div>
                                  <div className="font-extrabold text-[#1F4D36] mt-1">
                                    Satış: {formatNumber(item.expected_sales_qty, 1)} adet
                                  </div>
                                  <div className="text-[12px] text-[#2F7D4F] font-bold">
                                    Kalan bağış/fire:{" "}
                                    {formatNumber(item.expected_residual_qty, 1)} adet
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="mt-3 pt-2.5 border-t border-[#EADFC8] flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold text-[#4A5A50]">
                              <span>
                                Ek satış:{" "}
                                <strong className="text-[#2F7D4F]">
                                  +{formatNumber(deltaSales, 1)} adet
                                </strong>
                              </span>
                              <span>
                                Net değer:{" "}
                                <strong className="text-[#2F7D4F]">
                                  {deltaNetTl >= 0 ? "+" : ""}
                                  {formatTL(deltaNetTl, 1)}
                                </strong>
                              </span>
                              <span>
                                Önlenen CO₂e:{" "}
                                <strong className="text-[#2F7D4F]">
                                  {formatNumber(item.expected_prevented_co2_kg, 2)} kg
                                </strong>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* Daha fazla göster */}
          {filteredItems.length > visibleCount && (
            <div className="pt-5 mt-2 border-t border-[#EADFC8] flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 35)}
                className="eq-btn-secondary px-6 text-[14px]"
              >
                Daha fazla parti göster ({filteredItems.length - visibleCount} parti kaldı)
              </button>
            </div>
          )}
        </div>

        {/* Sağ: Koyu Orman Yeşili Bağış Havuzu & Toplu Onay Kartı (Main.dc.html birebir) */}
        <aside className="flex-[1_1_300px] bg-[#1F4D36] text-[#FBF6EC] rounded-[20px] p-6 space-y-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider bg-white/15 text-[#8FD3A8] px-3 py-1 rounded-full">
                Faz 2B Köprüsü · Canlı Havuz
              </span>
              <h2 className="text-[22px] font-extrabold mt-2.5 leading-snug">
                Bağış Havuzu
              </h2>
            </div>
            <HeartHandshake className="w-7 h-7 text-[#8FD3A8] shrink-0 mt-1" />
          </div>

          <div className="bg-white/10 rounded-[16px] p-4 border border-white/10">
            <div className="text-[13px] font-semibold text-[#CFE3D6]">
              İndirim sonrası beklenen bağış adedi
            </div>
            <div className="text-[36px] font-extrabold text-[#8FD3A8] leading-tight mt-1">
              {data ? formatNumber(data.kpis.donation_ready_units, 0) : "—"}{" "}
              <span className="text-[18px] font-bold text-[#FBF6EC]">adet</span>
            </div>
            <div className="text-[12px] text-[#CFE3D6] mt-1">
              {data
                ? `${formatNumber(data.kpis.donation_ready_batches)} aktif partiden SKT=1 gün sosyal yardım havuzuna aktarılabilir`
                : ""}
            </div>
          </div>

          <div className="space-y-2.5 text-[14px]">
            <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
              <span className="text-[#CFE3D6]">Beklenen EQUORA komisyonu (%8)</span>
              <span className="font-extrabold text-[#FBF6EC]">
                {data ? formatTL(data.kpis.expected_commission_tl) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
              <span className="text-[#CFE3D6]">Önlenebilir CO₂e</span>
              <span className="font-extrabold text-[#8FD3A8]">
                {data ? `${formatNumber(data.kpis.preventable_co2_kg, 1)} kg` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#CFE3D6]">Bekleyen RL indirim onayı</span>
              <span className="font-extrabold text-[#F08A3C]">
                {formatNumber(pendingDiscountCount)} parti
              </span>
            </div>
          </div>

          <div className="bg-white/10 rounded-[14px] p-4 border border-white/10 text-[13px] text-[#CFE3D6] leading-relaxed space-y-2">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-[#8FD3A8] text-[12px] uppercase tracking-wider">
                Eşleşen Öncelikli Kurum (Faz 2B)
              </strong>
              {data?.donation_preview_summary && (
                <span className="text-[11px] font-extrabold bg-white/15 text-[#FBF6EC] px-2 py-0.5 rounded-full">
                  {data.donation_preview_summary.matched_org_count} kurum aktif
                </span>
              )}
            </div>
            {data?.donation_preview_summary?.top_org_name ? (
              <>
                <div className="text-[15px] font-extrabold text-[#FBF6EC] leading-snug">
                  {data.donation_preview_summary.top_org_name}
                </div>
                <div className="text-[12px] text-[#CFE3D6]">
                  {data.donation_preview_summary.top_org_district} ·{" "}
                  <strong className="text-[#FBF6EC]">
                    {data.donation_preview_summary.top_org_distance_km?.toFixed(1)} km
                  </strong>{" "}
                  · {data.donation_preview_summary.top_org_pickup_window}
                </div>
                {onOpenDonations && (
                  <button
                    type="button"
                    onClick={onOpenDonations}
                    className="w-full mt-1 py-2 px-3 rounded-[10px] bg-white/15 hover:bg-white/25 text-[#FBF6EC] text-[12px] font-extrabold transition-colors"
                  >
                    İstanbul Haritasında &amp; Kurumlarda Gör →
                  </button>
                )}
              </>
            ) : (
              <span>
                RL dinamik fiyatlama penceresi (SKT 4→2 gün) sonunda elde kalması öngörülen
                ürünler otomatik olarak coğrafi bağış havuzunda eşleştirilir.
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={bulkBusy || pendingDiscountCount === 0}
            onClick={() => void handleBulkApprove()}
            className="eq-btn-orange w-full px-4 text-[15px] disabled:opacity-50"
          >
            {bulkBusy
              ? "Onaylanıyor..."
              : pendingDiscountCount > 0
              ? `Bekleyen ${pendingDiscountCount} indirimi toplu onayla`
              : "Tüm RL indirimleri onaylandı ✓"}
          </button>
        </aside>
      </section>
    </div>
  );
};
