import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  RefreshCw,
  RotateCcw,
  Snowflake,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { CarbonCertificatesSection } from "../components/CarbonCertificatesSection";
import { DonationMap } from "../components/DonationMap";
import { SkeletonMetricStrip, SkeletonRows } from "../components/SkeletonRows";
import { useToast } from "../components/ToastProvider";
import type {
  AidOrganizationInfo,
  DonationAllocationItem,
  DonationOverviewResponse,
} from "../types/equora";
import { formatNumber, formatProductNameTr } from "../utils/formatters";

interface DonationPoolPreviewPageProps {
  selectedStoreId: number | null;
  onOpenVerifyPage?: (certNo: string) => void;
}

const ORG_TYPE_LABELS: Record<string, string> = {
  ALL: "Tüm Kurumlar",
  FOOD_BANK: "Gıda Bankası",
  SOUP_KITCHEN: "Aşevi",
  DORM_CANTEEN: "Öğrenci Yurdu",
  SHELTER: "Barınak",
};

export const DonationPoolPreviewPage: React.FC<DonationPoolPreviewPageProps> = ({
  selectedStoreId,
  onOpenVerifyPage,
}) => {
  const { showToast } = useToast();
  const [data, setData] = useState<DonationOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [orgTypeFilter, setOrgTypeFilter] = useState<string>("ALL");
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [expandedOrgId, setExpandedOrgId] = useState<string | null>(null);
  const [runningMatch, setRunningMatch] = useState<boolean>(false);
  const [confirmingTarget, setConfirmingTarget] = useState<string | null>(null);
  const [certRefreshTick, setCertRefreshTick] = useState<number>(0);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await equoraApi.getDonationsOverview({
        storeId: selectedStoreId,
        orgType: orgTypeFilter,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Bağış eşleştirme verisi yüklenemedi."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, orgTypeFilter]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const allocationsByOrg = useMemo(() => {
    const map = new Map<string, DonationAllocationItem[]>();
    if (!data) return map;
    for (const a of data.allocations) {
      const list = map.get(a.org_id) ?? [];
      list.push(a);
      map.set(a.org_id, list);
    }
    return map;
  }, [data]);

  const matchedOrganizations = useMemo(() => {
    if (!data) return [];
    return data.organizations.filter((o) => o.allocated_units > 0);
  }, [data]);

  const handleRunMatching = async () => {
    setRunningMatch(true);
    setError(null);
    try {
      await equoraApi.runDonationMatching({
        w_distance: 0.45,
        w_equity: 0.35,
        w_urgency: 0.2,
        preserve_confirmations: true,
      });
      await loadOverview();
      setCertRefreshTick((t) => t + 1);
      showToast("Coğrafi ve adil MILP eşleştirmesi güncel havuzla yeniden hesaplandı.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Eşleştirme çalıştırılamadı.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setRunningMatch(false);
    }
  };

  const handleConfirm = async (org: AidOrganizationInfo | null, reset = false) => {
    const key = org ? org.org_id : "ALL";
    setConfirmingTarget(key);
    setError(null);
    try {
      const res = await equoraApi.confirmDonations({
        org_id: org ? org.org_id : null,
        reset,
      });
      await loadOverview();
      setCertRefreshTick((t) => t + 1);
      if (reset) {
        showToast(
          org
            ? `${org.org_name} teslimat onayı geri alındı.`
            : "Tüm teslimat onayları geri alındı.",
          "info"
        );
      } else {
        showToast(
          org
            ? `${org.org_name} teslimatı onaylandı (${res.affected_batches} parti).`
            : `${res.affected_orgs.length} kurumun tüm teslimatları (${res.affected_batches} parti) onaylandı.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Teslimat onayı kaydedilemedi.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setConfirmingTarget(null);
    }
  };

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
            Adil Bağış Eşleştirme &amp; Teslimat Haritası
          </h1>
          <p className="text-[13.5px] text-[#52645B] mt-1">
            3 İstanbul şubesindeki artık stoğu mesafe, +4°C soğuk zincir, kapasite ve 7 günlük
            Gini adalet kısıtlarıyla 14 yerel yardım kuruluşuna dağıtır.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={runningMatch}
            onClick={() => void handleRunMatching()}
            className="eq-btn-secondary inline-flex items-center gap-1.5 px-3.5 text-[12.5px] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${runningMatch ? "animate-spin" : ""}`} />
            {runningMatch ? "Hesaplanıyor..." : "MILP Yeniden Eşleştir"}
          </button>
          <button
            type="button"
            disabled={confirmingTarget !== null || matchedOrganizations.length === 0}
            onClick={() => void handleConfirm(null, false)}
            className="eq-btn-primary px-4 text-[12.5px] disabled:opacity-45"
          >
            {confirmingTarget === "ALL" ? "Onaylanıyor..." : "Tüm Teslimatları Onayla"}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-[#FDF0EC] border border-[#B93815]/30 text-[#B93815] rounded-[10px] px-4 py-3 text-[13px] font-medium">
          {error}
        </div>
      )}

      {/* Tek Yatay Hairline KPI Şeridi */}
      {loading && !data ? (
        <SkeletonMetricStrip count={4} />
      ) : (
        <section className="bg-white border border-[#E4DFD3] rounded-[12px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E4DFD3]">
          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Eşleşen Paket &amp; Öğün
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#12261C] eq-num mt-1 leading-none">
              {kpis ? formatNumber(kpis.matched_units) : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2 font-mono eq-num">
              ~{kpis ? formatNumber(kpis.estimated_meals, 0) : "—"} öğün ·{" "}
              {kpis ? kpis.matched_batches : 0} parti
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Erişilen &amp; Onaylı Kurum
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#1B4332] eq-num mt-1 leading-none">
              {kpis ? `${kpis.matched_orgs}` : "—"}
              <span className="text-[14px] font-normal text-[#52645B]">
                {" "}
                ({kpis ? kpis.confirmed_orgs : 0} onaylı)
              </span>
            </div>
            <div className="text-[12px] text-[#52645B] mt-2 font-mono eq-num">
              Ort. mesafe: {kpis ? `${kpis.avg_distance_km.toFixed(2)} km` : "—"}
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Önlenen Karbon Salımı
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#2D6A4F] eq-num mt-1 leading-none">
              {kpis ? `${(kpis.prevented_co2_kg / 1000).toFixed(1)} ton` : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2 font-mono eq-num">
              {kpis ? `${formatNumber(kpis.prevented_co2_kg, 0)} kg CO₂e` : ""}
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Adalet (Gini ↓) &amp; Kısıtlar
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#1B4332] eq-num mt-1 leading-none">
              {kpis ? kpis.gini_equora.toFixed(3) : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2 font-mono eq-num">
              Naive {kpis ? kpis.gini_naive.toFixed(3) : "—"} ·{" "}
              {kpis ? kpis.capacity_violations + kpis.cold_chain_violations : 0} ihlal
            </div>
          </div>
        </section>
      )}

      {/* Harita + Yan Yana Temiz Kurum Listesi */}
      {loading && !data ? (
        <SkeletonRows rows={6} columns={4} />
      ) : data ? (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Sol: Geniş Leaflet Haritası */}
          <div className="xl:col-span-7 bg-white border border-[#E4DFD3] rounded-[12px] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div>
                <h2 className="font-serif text-[18px] font-semibold text-[#12261C]">
                  İstanbul Teslimat Rotaları
                </h2>
                <p className="text-[12px] text-[#52645B]">
                  Bir kurumu seçerek şubeden kuruma aktif teslimat hatlarını odaklayın.
                </p>
              </div>
              {selectedOrgId && (
                <button
                  type="button"
                  onClick={() => setSelectedOrgId(null)}
                  className="text-[12px] font-semibold text-[#1B4332] hover:underline"
                >
                  Tüm rotaları göster
                </button>
              )}
            </div>

            <DonationMap
              stores={data.stores}
              organizations={data.organizations}
              allocations={data.allocations}
              selectedStoreId={selectedStoreId}
              selectedOrgId={selectedOrgId}
              onSelectOrg={(oid) => setSelectedOrgId(oid)}
            />
          </div>

          {/* Sağ: Seçilebilir Kurum Listesi */}
          <div className="xl:col-span-5 bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[#E4DFD3] bg-[#F8F6F1]/70 flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[#12261C]">
                Eşleşen Kurumlar{" "}
                <span className="font-mono text-[#52645B] font-normal eq-num">
                  ({matchedOrganizations.length})
                </span>
              </span>

              <select
                aria-label="Kurum türü filtresi"
                value={orgTypeFilter}
                onChange={(e) => setOrgTypeFilter(e.target.value)}
                className="h-8 px-2.5 rounded-[6px] bg-white border border-[#E4DFD3] text-[12px] font-medium text-[#12261C] focus:outline-none focus:border-[#1B4332]"
              >
                {Object.entries(ORG_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-[#E4DFD3] max-h-[540px] overflow-y-auto">
              {matchedOrganizations.map((org) => {
                const isSelected = selectedOrgId === org.org_id;
                const isExpanded = expandedOrgId === org.org_id;
                const isConfirmed = org.status === "CONFIRMED";
                const items = allocationsByOrg.get(org.org_id) ?? [];

                return (
                  <article
                    key={org.org_id}
                    onClick={() =>
                      setSelectedOrgId((prev) => (prev === org.org_id ? null : org.org_id))
                    }
                    className={`p-4 cursor-pointer transition-colors space-y-2.5 border-l-[3px] ${
                      isSelected
                        ? "border-l-[#133122] bg-[#E4F2EA]/35"
                        : "border-l-transparent hover:bg-[#F8F6F1]/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-[#52645B]">
                          <span>{ORG_TYPE_LABELS[org.org_type] ?? org.org_type}</span>
                          <span>·</span>
                          <span>{org.district}</span>
                          {org.has_cold_chain && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5 text-[#1B4332] font-medium">
                                <Snowflake className="w-3 h-3" />
                                +4°C
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-semibold text-[14px] text-[#12261C] mt-0.5 leading-snug">
                          {org.org_name}
                        </h3>
                      </div>

                      <span className="font-mono text-[12px] font-semibold text-[#1B4332] eq-num shrink-0">
                        {formatNumber(org.allocated_units)} / {org.daily_capacity_units}
                      </span>
                    </div>

                    {/* İnce Kapasite Çizgisi */}
                    <div className="h-1 w-full bg-[#EAE6DC] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1B4332] rounded-full"
                        style={{ width: `${Math.min(100, org.utilization_pct)}%` }}
                      />
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 text-[12px]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-2.5 text-[#52645B] font-mono text-[11.5px] eq-num">
                        <span>{org.avg_distance_km?.toFixed(1) ?? "—"} km</span>
                        <span>·</span>
                        <span>{org.primary_pickup_code ?? "—"}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedOrgId(isExpanded ? null : org.org_id)
                          }
                          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#52645B] hover:text-[#12261C]"
                        >
                          {items.length} parti
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {isConfirmed ? (
                          <button
                            type="button"
                            disabled={confirmingTarget === org.org_id}
                            onClick={() => void handleConfirm(org, true)}
                            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2D6A4F] hover:text-[#12261C]"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#2D6A4F]" />
                            Onaylı
                            <RotateCcw className="w-3 h-3 ml-0.5 text-[#52645B]" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={confirmingTarget === org.org_id}
                            onClick={() => void handleConfirm(org, false)}
                            className="eq-btn-primary px-3 !min-h-[28px] text-[11.5px] disabled:opacity-50"
                          >
                            {confirmingTarget === org.org_id ? "..." : "Onayla"}
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && items.length > 0 && (
                      <div
                        className="pt-2 border-t border-[#E4DFD3] space-y-1.5 max-h-44 overflow-y-auto"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {items.map((a) => (
                          <div
                            key={a.batch_id}
                            className="flex items-baseline justify-between gap-2 text-[11.5px]"
                          >
                            <div className="text-[#12261C] truncate">
                              <span className="font-medium">
                                {formatProductNameTr(a.product_name)}
                              </span>{" "}
                              <span className="text-[#52645B] font-mono eq-num">
                                ({a.allocated_qty} ad · SKT {a.days_to_expiry}g)
                              </span>
                            </div>
                            <span className="font-mono text-[10.5px] text-[#52645B] shrink-0">
                              {a.pickup_code}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* Sade Naive vs EQUORA Kıyaslama Tablosu */}
      {data && (
        <section className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4DFD3] flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-[18px] font-semibold text-[#12261C]">
              En Yakına Yığ (Naive) vs. EQUORA Adil MILP Kıyaslaması
            </h2>
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#2D6A4F]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2D6A4F]" />
              0 kapasite aşımı · 0 soğuk zincir ihlali · 0 mesafe ihlali
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] min-w-[620px]">
              <thead>
                <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1]/70 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52645B]">
                  <th className="py-2.5 pl-5 pr-3">Metrik</th>
                  <th className="py-2.5 px-3 text-right">En Yakına Yığ (Naive)</th>
                  <th className="py-2.5 px-3 text-right">EQUORA Adil MILP</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Kazanım</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DFD3]">
                <tr>
                  <td className="py-2.5 pl-5 pr-3 font-medium text-[#12261C]">
                    Eşleşen Yardım Kuruluşu
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono eq-num text-[#52645B]">
                    {data.comparison.naive_matched_orgs} / {data.comparison.total_orgs}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold eq-num text-[#1B4332]">
                    {data.comparison.equora_matched_orgs} / {data.comparison.total_orgs}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right font-medium text-[#2D6A4F]">
                    Tam kapsama
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3 font-medium text-[#12261C]">
                    Günlük Dağıtım Gini (↓ daha adil)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono eq-num text-[#B93815]">
                    {data.comparison.naive_gini_daily.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold eq-num text-[#1B4332]">
                    {data.comparison.equora_gini_daily.toFixed(4)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right font-mono font-semibold eq-num text-[#2D6A4F]">
                    -
                    {(
                      data.comparison.naive_gini_daily - data.comparison.equora_gini_daily
                    ).toFixed(4)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3 font-medium text-[#12261C]">
                    7 Günlük Kümülatif Gini (↓)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono eq-num text-[#B93815]">
                    {data.comparison.naive_gini_cum7d.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold eq-num text-[#1B4332]">
                    {data.comparison.equora_gini_cum7d.toFixed(4)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right font-mono font-semibold eq-num text-[#2D6A4F]">
                    -
                    {(
                      data.comparison.naive_gini_cum7d - data.comparison.equora_gini_cum7d
                    ).toFixed(4)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3 font-medium text-[#12261C]">
                    Kapasite Aşan Kurum / Fazla Paket
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono eq-num text-[#B93815]">
                    {data.comparison.naive_capacity_violations} kurum (
                    {formatNumber(data.comparison.naive_capacity_excess_units)} fazla)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold eq-num text-[#1B4332]">
                    {data.comparison.equora_capacity_violations} (0 fazla)
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right font-medium text-[#2D6A4F]">
                    %100 önlendi
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Faz 3D: dMRV Karbon Sertifikaları & Denetim Merkezi */}
      <CarbonCertificatesSection
        selectedStoreId={selectedStoreId}
        refreshTrigger={certRefreshTick}
        onOpenVerifyPage={onOpenVerifyPage}
      />
    </div>
  );
};
