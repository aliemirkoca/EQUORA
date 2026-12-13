import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Search,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { BatchInspectorDrawer } from "../components/BatchInspectorDrawer";
import { SkeletonMetricStrip, SkeletonRows } from "../components/SkeletonRows";
import { useToast } from "../components/ToastProvider";
import type {
  RiskRecommendationItem,
  RiskRecommendationsResponse,
} from "../types/equora";
import {
  formatNumber,
  formatProductNameTr,
  formatTL,
} from "../utils/formatters";

interface RiskAndPricingPageProps {
  selectedStoreId: number | null;
  onOpenDonations?: () => void;
}

type ActionFilter = "ALL" | "DISCOUNT_ACTIVE" | "SOCIAL_AID" | "HOLD" | "APPROVED";

const FILTER_TABS: { key: ActionFilter; label: string }[] = [
  { key: "ALL", label: "Tümü" },
  { key: "DISCOUNT_ACTIVE", label: "İndirim Önerili" },
  { key: "SOCIAL_AID", label: "Bağış / Acil" },
  { key: "HOLD", label: "İzleme" },
  { key: "APPROVED", label: "Onaylananlar" },
];

export const RiskAndPricingPage: React.FC<RiskAndPricingPageProps> = ({
  selectedStoreId,
  onOpenDonations,
}) => {
  const { showToast } = useToast();
  const [data, setData] = useState<RiskRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState<ActionFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [inspectedBatchId, setInspectedBatchId] = useState<string | null>(null);
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [visibleCount, setVisibleCount] = useState<number>(30);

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
    }, 140);
    return () => window.clearTimeout(timer);
  }, [fetchData]);

  useEffect(() => {
    setVisibleCount(30);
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

  const inspectedItem = useMemo(() => {
    if (!inspectedBatchId || !data) return null;
    return data.items.find((x) => x.batch_id === inspectedBatchId) ?? null;
  }, [inspectedBatchId, data]);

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
      await fetchData();
      const cleanName = formatProductNameTr(item.product_name);
      if (actionType === "APPLY_DISCOUNT") {
        showToast(`${cleanName} için dinamik indirim uygulandı.`);
      } else if (actionType === "SEND_TO_DONATION") {
        showToast(`${cleanName} bağış havuzuna ayrıldı.`);
      } else if (actionType === "OVERRIDE_DISCOUNT") {
        showToast(
          `${cleanName} için %${Math.round((overrideRate ?? 0) * 100)} özel indirim kaydedildi.`
        );
      } else {
        showToast(`${cleanName} aksiyonu geri alındı.`, "info");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Aksiyon kaydedilemedi.";
      setError(msg);
      showToast(msg, "error");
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
        showToast(`${res.approved_count} bekleyen indirim önerisi toplu onaylandı.`);
      } else {
        showToast("Seçili filtrede bekleyen indirim önerisi kalmadı.", "info");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Toplu onay başarısız oldu.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const kpis = data?.kpis;
  const donPreview = data?.donation_preview_summary;

  return (
    <div className="space-y-6">
      <BatchInspectorDrawer
        item={inspectedItem}
        busy={busyBatchId === inspectedItem?.batch_id}
        onClose={() => setInspectedBatchId(null)}
        onAction={handleAction}
      />

      {/* Sayfa Başlığı */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
            Risk Tahmini &amp; Dinamik Fiyatlama
          </h1>
          <p className="text-[13.5px] text-[#52645B] mt-1">
            Son tüketim tarihi yaklaşan partileri önceliklendirin; herhangi bir satıra tıklayarak
            karar gerekçesini ve özel indirim seçeneklerini inceleyin.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={bulkBusy || pendingDiscountCount === 0}
            onClick={() => void handleBulkApprove()}
            className="eq-btn-primary px-4 text-[13px] disabled:opacity-45"
          >
            {bulkBusy
              ? "Onaylanıyor..."
              : `Bekleyenleri Toplu Onayla (${pendingDiscountCount})`}
          </button>
        </div>
      </div>

      {/* Tek Yatay Hairline Metrik Şeridi (0 köşe hapı, 0 iç içe kutu) */}
      {loading && !data ? (
        <SkeletonMetricStrip count={4} />
      ) : (
        <section className="bg-white border border-[#E4DFD3] rounded-[12px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E4DFD3]">
          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Riskli Parti / Toplam
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#12261C] eq-num mt-1 leading-none">
              {kpis ? formatNumber(kpis.at_risk_count) : "—"}
              <span className="text-[14px] font-normal text-[#52645B]">
                {" "}
                / {kpis ? formatNumber(kpis.total_active_batches) : "—"}
              </span>
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              {kpis ? `${formatNumber(kpis.discount_candidate_count)} partide indirim açık` : ""}
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Kurtarılabilir Gelir
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#1B4332] eq-num mt-1 leading-none">
              {kpis ? formatTL(kpis.rescueable_value_tl, 0) : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              {kpis ? `${formatNumber(kpis.approved_count)} yönetici aksiyonu onaylı` : ""}
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Önlenebilir Karbon
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#2D6A4F] eq-num mt-1 leading-none">
              {kpis ? `${formatNumber(kpis.preventable_co2_kg, 0)} kg` : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              CO₂e yaşam döngüsü tahmini
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Bağış Havuzuna Aktarılabilir
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#12261C] eq-num mt-1 leading-none">
              {kpis ? `${formatNumber(kpis.donation_ready_units, 0)} ad` : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              {kpis ? `${formatNumber(kpis.donation_ready_batches)} partide artık stok` : ""}
            </div>
          </div>
        </section>
      )}

      {/* Koyu Orman Bağış Havuzu Özet Şeridi */}
      {donPreview && donPreview.matched_org_count > 0 && (
        <section className="bg-[#133122] text-[#F8F6F1] rounded-[12px] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px]">
            <span className="inline-flex items-center gap-2 font-semibold text-white">
              <span className="w-2 h-2 rounded-full bg-[#74C69D]" />
              Sosyal Yardım Köprüsü
            </span>
            <span className="text-[#C5D6CC]">
              <strong className="font-mono text-white eq-num">
                {formatNumber(donPreview.total_matched_units)}
              </strong>{" "}
              paket ·{" "}
              <strong className="text-white">{donPreview.matched_org_count} kurum</strong>
              {donPreview.top_org_name && (
                <>
                  {" "}
                  · Öncelikli rota: <strong className="text-white">{donPreview.top_org_name}</strong>
                  {donPreview.top_org_distance_km != null && (
                    <span className="font-mono text-[#74C69D] ml-1 eq-num">
                      ({donPreview.top_org_distance_km.toFixed(1)} km)
                    </span>
                  )}
                </>
              )}
            </span>
          </div>

          {onOpenDonations && (
            <button
              type="button"
              onClick={onOpenDonations}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#74C69D] hover:text-white transition-colors"
            >
              <span>Haritada Gör</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </section>
      )}

      {error && (
        <div className="bg-[#FDF0EC] border border-[#B93815]/30 text-[#B93815] rounded-[10px] px-4 py-3 text-[13px] font-medium">
          {error}
        </div>
      )}

      {/* Temiz Filtre Şeridi: Arama + Underline Sekmeler + Kategori Dropdown */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4DFD3] pb-3">
        <div className="flex flex-wrap items-center gap-1">
          {FILTER_TABS.map((tab) => {
            const active = actionFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActionFilter(tab.key)}
                className={`relative px-3 py-2 text-[13px] transition-colors ${
                  active
                    ? "text-[#133122] font-semibold"
                    : "text-[#52645B] hover:text-[#12261C] font-medium"
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute left-3 right-3 -bottom-[13px] h-[2px] bg-[#133122]" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#52645B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ürün veya parti ara..."
              className="h-9 w-52 pl-8 pr-3 rounded-[8px] bg-white border border-[#E4DFD3] text-[12.5px] text-[#12261C] focus:outline-none focus:border-[#1B4332]"
            />
          </div>

          <select
            aria-label="Kategori filtresi"
            value={selectedCategory ?? ""}
            onChange={(e) => setSelectedCategory(e.target.value || null)}
            className="h-9 px-3 rounded-[8px] bg-white border border-[#E4DFD3] text-[12.5px] font-medium text-[#12261C] focus:outline-none focus:border-[#1B4332] cursor-pointer"
          >
            <option value="">Tüm Kategoriler</option>
            {(data?.categories ?? []).map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Yüksek Yoğunluklu Master Tablo (Satır başı 1 birincil aksiyon + Detay ›) */}
      {loading && !data ? (
        <SkeletonRows rows={8} columns={6} />
      ) : visibleItems.length === 0 ? (
        <div className="bg-white border border-[#E4DFD3] rounded-[12px] p-12 text-center text-[13.5px] text-[#52645B]">
          Seçili filtrelerle eşleşen parti bulunamadı.
        </div>
      ) : (
        <div className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1]/70 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52645B]">
                  <th className="py-3 pl-5 pr-3">Ürün &amp; Şube</th>
                  <th className="py-3 px-3 text-right">SKT</th>
                  <th className="py-3 px-3 text-right">Stok</th>
                  <th className="py-3 px-3">İsraf Riski</th>
                  <th className="py-3 px-3">Öneri</th>
                  <th className="py-3 pl-3 pr-5 text-right">Aksiyon</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DFD3] text-[13px]">
                {visibleItems.map((item) => {
                  const riskPct = Math.round(item.waste_probability * 100);
                  const recPct = Math.round(item.recommended_discount_rate * 100);
                  const isBusy = busyBatchId === item.batch_id;
                  const isSelected = inspectedBatchId === item.batch_id;

                  const riskBarColor =
                    riskPct >= 75
                      ? "bg-[#B93815]"
                      : riskPct >= 54
                      ? "bg-[#D96B27]"
                      : "bg-[#2D6A4F]";

                  const isUrgentDte = item.days_to_expiry <= 1;

                  return (
                    <tr
                      key={item.batch_id}
                      onClick={() => setInspectedBatchId(item.batch_id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-[#E4F2EA]/40"
                          : "hover:bg-[#F8F6F1]/80"
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="font-semibold text-[#12261C] leading-snug">
                          {formatProductNameTr(item.product_name)}
                        </div>
                        <div className="text-[11.5px] text-[#52645B] mt-0.5">
                          {item.store_label} · {item.category} ·{" "}
                          <span className="font-mono eq-num">
                            {formatTL(item.unit_price, 2)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <span
                          className={`font-mono text-[12.5px] font-semibold eq-num ${
                            isUrgentDte ? "text-[#B93815]" : "text-[#12261C]"
                          }`}
                        >
                          {item.days_to_expiry} gün
                        </span>
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono text-[12.5px] text-[#12261C] eq-num">
                        {formatNumber(item.remaining_qty)} ad
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5 w-32">
                          <div className="flex-1 h-1 bg-[#EAE6DC] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${riskBarColor}`}
                              style={{ width: `${Math.min(100, riskPct)}%` }}
                            />
                          </div>
                          <span className="font-mono text-[12px] font-semibold text-[#12261C] eq-num w-9 text-right">
                            %{riskPct}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {recPct > 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#D96B27]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#D96B27]" />
                            <span className="font-mono eq-num">-%{recPct}</span> İndirim
                          </span>
                        ) : item.recommended_action === "SOCIAL_AID" ||
                          item.recommended_action === "URGENT_BULK" ? (
                          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1B4332]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#2D6A4F]" />
                            Bağış Öncelikli
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#52645B]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#9AA9A1]" />
                            İzleme
                          </span>
                        )}
                      </td>

                      <td
                        className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          {item.manager_status !== "PENDING" ? (
                            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#2D6A4F] px-2.5 py-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#2D6A4F]" />
                              {item.manager_status === "APPROVED"
                                ? `Onaylı (-%${Math.round(
                                    (item.applied_discount_rate ??
                                      item.recommended_discount_rate) * 100
                                  )})`
                                : item.manager_status === "OVERRIDDEN"
                                ? `Özel (-%${Math.round(
                                    (item.applied_discount_rate ?? 0) * 100
                                  )})`
                                : "Bağışta"}
                            </span>
                          ) : recPct > 0 ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item, "APPLY_DISCOUNT")}
                              className="eq-btn-primary px-3 !min-h-[32px] text-[12px] disabled:opacity-50"
                            >
                              {isBusy ? "..." : "Uygula"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item, "SEND_TO_DONATION")}
                              className="eq-btn-secondary px-3 !min-h-[32px] text-[12px] disabled:opacity-50"
                            >
                              {isBusy ? "..." : "Bağışa Ayır"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setInspectedBatchId(item.batch_id)}
                            aria-label="Parti detayını aç"
                            className="p-1.5 rounded-[6px] text-[#52645B] hover:text-[#12261C] hover:bg-[#E4DFD3]/60"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredItems.length > visibleCount && (
            <div className="border-t border-[#E4DFD3] px-5 py-3 flex items-center justify-between text-[12.5px] bg-[#F8F6F1]/50">
              <span className="text-[#52645B] font-mono eq-num">
                {visibleItems.length} / {filteredItems.length} parti gösteriliyor
              </span>
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 30)}
                className="font-semibold text-[#1B4332] hover:underline"
              >
                +30 parti daha yükle
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
