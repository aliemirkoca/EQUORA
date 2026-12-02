import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Snowflake,
  Truck,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { CarbonCertificatesSection } from "../components/CarbonCertificatesSection";
import { DonationMap } from "../components/DonationMap";
import { KpiCard } from "../components/KpiCard";
import type {
  AidOrganizationInfo,
  DonationAllocationItem,
  DonationOverviewResponse,
} from "../types/equora";
import { formatNumber } from "../utils/formatters";

interface DonationPoolPreviewPageProps {
  selectedStoreId: number | null;
  onOpenVerifyPage?: (certNo: string) => void;
}

const ORG_TYPE_LABELS: Record<string, { label: string; chipClass: string }> = {
  FOOD_BANK: {
    label: "Gıda Bankası",
    chipClass: "bg-[#D9EFE1] text-[#1F4D36]",
  },
  SOUP_KITCHEN: {
    label: "Aşevi",
    chipClass: "bg-[#FDE3CC] text-[#8A3F05]",
  },
  DORM_CANTEEN: {
    label: "Öğrenci Yurdu",
    chipClass: "bg-blue-100 text-blue-900",
  },
  SHELTER: {
    label: "Barınak",
    chipClass: "bg-amber-100 text-amber-900",
  },
};

export const DonationPoolPreviewPage: React.FC<DonationPoolPreviewPageProps> = ({
  selectedStoreId,
  onOpenVerifyPage,
}) => {
  const [data, setData] = useState<DonationOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [orgTypeFilter, setOrgTypeFilter] = useState<string>("ALL");
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [expandedOrgId, setExpandedOrgId] = useState<string | null>(null);
  const [runningMatch, setRunningMatch] = useState<boolean>(false);
  const [confirmingTarget, setConfirmingTarget] = useState<string | null>(null);
  const [certRefreshTick, setCertRefreshTick] = useState<number>(0);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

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
      showToast("Coğrafi & adil MILP eşleştirmesi güncel havuzla yeniden hesaplandı.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eşleştirme çalıştırılamadı.");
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
            : "Tüm teslimat onayları geri alındı."
        );
      } else {
        showToast(
          org
            ? `${org.org_name} teslimatı onaylandı (${res.affected_batches} parti · Kod: ${
                org.primary_pickup_code ?? "EQ"
              }).`
            : `${res.affected_orgs.length} kurumun tüm teslimatları (${res.affected_batches} parti) onaylandı.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Teslimat onayı kaydedilemedi.");
    } finally {
      setConfirmingTarget(null);
    }
  };

  const giniDrop =
    data && data.kpis.gini_naive > 0
      ? data.kpis.gini_naive - data.kpis.gini_equora
      : 0;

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
          <span className="eq-chip-donation px-3 py-1 text-[11px] uppercase tracking-wider">
            Faz 2B · Coğrafi &amp; Adil Yardım Kuruluşu Eşleştirme (MILP)
          </span>
          <h1 className="text-[28px] md:text-[32px] font-extrabold text-[#1F4D36] leading-tight mt-2">
            Bağış havuzu ve İstanbul teslimat haritası
          </h1>
          <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
            İndirim sonrası elde kalacak ürünler; Haversine mesafesi, +4°C soğuk zincir kısıtı, kurum kapasitesi ve Gini adalet dengesiyle en uygun gıda bankası, aşevi, yurt ve barınaklara atanır.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={runningMatch}
            onClick={() => void handleRunMatching()}
            className="eq-btn-primary inline-flex items-center gap-2 px-4 text-[13px] disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${runningMatch ? "animate-spin" : ""}`} />
            {runningMatch ? "Eşleştiriliyor..." : "Eşleştirmeyi Yeniden Çalıştır"}
          </button>
          <button
            type="button"
            disabled={confirmingTarget !== null || !data || data.kpis.matched_batches === 0}
            onClick={() => void handleConfirm(null, false)}
            className="eq-btn-orange inline-flex items-center gap-2 px-4 text-[13px] disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {confirmingTarget === "ALL"
              ? "Onaylanıyor..."
              : "Tüm Teslimatları Onayla"}
          </button>
        </div>
      </section>

      {error && (
        <div className="bg-[#FDE3CC] border border-[#C2410C]/30 text-[#8A3F05] rounded-[16px] px-5 py-4 text-[14px] font-bold">
          {error}
        </div>
      )}

      {/* Üst 4 KPI Kartı */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Eşleşen paket"
          value={data ? `${formatNumber(data.kpis.matched_units)} adet` : "—"}
          sublabel={
            data
              ? `${formatNumber(data.kpis.matched_batches)} parti · ${data.kpis.matched_orgs} kurum (${data.kpis.confirmed_orgs} onaylı)`
              : "Yükleniyor..."
          }
          badgeText="0 ihlal"
          badgeTone="mint"
        />
        <KpiCard
          label="Kurtarılan öğün"
          value={data ? `${formatNumber(data.kpis.estimated_meals, 0)} öğün` : "—"}
          accent="green"
          sublabel={
            data
              ? `${formatNumber(data.kpis.prevented_co2_kg / 1000, 1)} ton CO₂e önlendi (~0,45 kg/öğün)`
              : ""
          }
        />
        <KpiCard
          label="Ort. teslim mesafesi"
          value={data ? `${data.kpis.avg_distance_km.toFixed(2)} km` : "—"}
          sublabel="Soğuk zincir ≤ 8 km · Standart ≤ 15 km sert kısıtı"
          badgeText="+4°C Güvenli"
          badgeTone="peach"
        />
        <KpiCard
          label="Gini adalet skoru"
          value={data ? data.kpis.gini_equora.toFixed(3) : "—"}
          accent="green"
          sublabel={
            data
              ? `Naive (${data.kpis.gini_naive.toFixed(3)}) → EQUORA (${data.kpis.gini_equora.toFixed(3)})`
              : ""
          }
          badgeText={giniDrop > 0 ? `-${giniDrop.toFixed(2)} iyileşme` : undefined}
          badgeTone="mint"
        />
      </section>

      {/* Etkileşimli İstanbul Haritası Kartı */}
      <section className="eq-card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-extrabold text-[#1F4D36]">
              İstanbul Mağaza → Yardım Kuruluşu Teslimat Haritası
            </h2>
            <p className="text-[13px] font-semibold text-[#4A5A50]">
              Bir kurum pinine, rotaya veya aşağıdaki kurum kartına tıklayarak o kurumun teslimat hatlarını öne çıkarabilirsiniz.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "Tümü" },
                { id: "FOOD_BANK", label: "Gıda Bankası" },
                { id: "SOUP_KITCHEN", label: "Aşevi" },
                { id: "DORM_CANTEEN", label: "Öğrenci Yurdu" },
                { id: "SHELTER", label: "Barınak" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setOrgTypeFilter(f.id);
                  setSelectedOrgId(null);
                }}
                className={`px-3 py-1.5 rounded-[10px] text-[12px] font-extrabold transition-colors ${
                  orgTypeFilter === f.id
                    ? "bg-[#1F4D36] text-[#FBF6EC]"
                    : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8] hover:border-[#1F4D36]/40"
                }`}
              >
                {f.label}
              </button>
            ))}
            {selectedOrgId && (
              <button
                type="button"
                onClick={() => setSelectedOrgId(null)}
                className="px-3 py-1.5 rounded-[10px] text-[12px] font-extrabold bg-[#FDE3CC] text-[#8A3F05]"
              >
                Seçimi temizle
              </button>
            )}
          </div>
        </div>

        {loading && !data ? (
          <div className="h-[410px] rounded-[16px] bg-[#FBF6EC] border border-[#EADFC8] flex items-center justify-center text-[#4A5A50] font-bold">
            İstanbul teslimat haritası yükleniyor...
          </div>
        ) : (
          <DonationMap
            stores={data?.stores ?? []}
            organizations={data?.organizations ?? []}
            allocations={data?.allocations ?? []}
            selectedStoreId={selectedStoreId}
            selectedOrgId={selectedOrgId}
            onSelectOrg={setSelectedOrgId}
          />
        )}
      </section>

      {/* Kurum Bazlı Teslimat Kartları */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[20px] font-extrabold text-[#1F4D36]">
              Kurum Bazlı Teslimat Kartları ({matchedOrganizations.length} Aktif Kurum)
            </h2>
            <p className="text-[13px] font-semibold text-[#4A5A50]">
              Her kurumun günlük kapasite doluluğu, soğuk zincir uyumu ve onaylı teslimat kodu aşağıda yer alır.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {matchedOrganizations.map((org) => {
            const typeMeta = ORG_TYPE_LABELS[org.org_type] ?? {
              label: org.org_type,
              chipClass: "bg-[#FBF6EC] text-[#1F4D36]",
            };
            const isSelected = selectedOrgId === org.org_id;
            const isExpanded = expandedOrgId === org.org_id;
            const isConfirmed = org.status === "CONFIRMED";
            const items = allocationsByOrg.get(org.org_id) ?? [];
            const utilWidth = Math.min(100, Math.round(org.utilization_pct));

            return (
              <article
                key={org.org_id}
                onClick={() =>
                  setSelectedOrgId((prev) => (prev === org.org_id ? null : org.org_id))
                }
                className={`rounded-[20px] p-5 bg-white transition-all cursor-pointer space-y-3.5 ${
                  isSelected
                    ? "border-2 border-[#1F4D36] shadow-md"
                    : "border border-[#EADFC8] hover:border-[#2F7D4F]/60"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${typeMeta.chipClass}`}
                      >
                        {typeMeta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4A5A50]">
                        <MapPin className="w-3 h-3 text-[#2F7D4F]" />
                        {org.district}
                      </span>
                      {org.has_cold_chain ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#FDE3CC] text-[#8A3F05]">
                          <Snowflake className="w-3 h-3" />
                          +4°C Soğuk Zincir
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FBF6EC] border border-[#EADFC8] text-[#4A5A50]">
                          <Truck className="w-3 h-3" />
                          Standart
                        </span>
                      )}
                    </div>
                    <h3 className="text-[17px] font-extrabold text-[#1F4D36] mt-1.5 leading-snug">
                      {org.org_name}
                    </h3>
                    <div className="text-[12px] font-semibold text-[#4A5A50] mt-0.5 flex flex-wrap items-center gap-x-2">
                      <span>
                        Ort. <strong>{org.avg_distance_km?.toFixed(1) ?? "—"} km</strong> (~
                        {org.avg_eta_minutes ?? "—"} dk)
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {org.pickup_window}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[22px] font-extrabold text-[#1F4D36] leading-none">
                      {formatNumber(org.allocated_units)}
                      <span className="text-[13px] font-bold text-[#4A5A50] ml-1">paket</span>
                    </div>
                    <div className="text-[12px] font-bold text-[#2F7D4F] mt-1">
                      ~{formatNumber(org.estimated_meals, 0)} öğün ·{" "}
                      {formatNumber(org.prevented_co2_kg, 0)} kg CO₂e
                    </div>
                  </div>
                </div>

                {/* Kapasite Doluluk Çubuğu */}
                <div>
                  <div className="flex items-center justify-between text-[12px] font-bold text-[#4A5A50] mb-1">
                    <span>
                      Günlük kapasite doluluğu ({org.allocated_units} /{" "}
                      {org.daily_capacity_units} paket)
                    </span>
                    <span className="text-[#1F4D36] font-extrabold">
                      %{org.utilization_pct.toFixed(0)}
                    </span>
                  </div>
                  <div className="h-[8px] w-full bg-[#EADFC8] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2F7D4F]"
                      style={{ width: `${utilWidth}%` }}
                    />
                  </div>
                </div>

                {/* Alt Aksiyon Şeridi */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EADFC8]/70"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedOrgId((prev) => (prev === org.org_id ? null : org.org_id))
                    }
                    className="inline-flex items-center gap-1.5 text-[13px] font-extrabold text-[#1F4D36] hover:text-[#2F7D4F]"
                  >
                    <span>Atanan {items.length} parti &amp; gerekçe</span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    {isConfirmed ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] bg-[#D9EFE1] text-[#1F4D36] text-[12px] font-extrabold">
                          <CheckCircle2 className="w-4 h-4 text-[#2F7D4F]" />
                          Onaylandı ✓ · Kod: {org.primary_pickup_code}
                        </span>
                        <button
                          type="button"
                          disabled={confirmingTarget === org.org_id}
                          onClick={() => void handleConfirm(org, true)}
                          className="p-2 rounded-[10px] border border-[#EADFC8] text-[#4A5A50] hover:text-[#1F4D36] hover:bg-[#FBF6EC]"
                          title="Onayı geri al"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={confirmingTarget === org.org_id}
                        onClick={() => void handleConfirm(org, false)}
                        className="eq-btn-primary px-4 !min-h-[40px] text-[13px] disabled:opacity-50"
                      >
                        {confirmingTarget === org.org_id
                          ? "Onaylanıyor..."
                          : "Teslimatı Onayla"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Genişletilebilir Parti Listesi & Eşleştirme Gerekçesi */}
                {isExpanded && (
                  <div
                    className="bg-[#FBF6EC] rounded-[14px] p-3.5 border border-[#EADFC8] space-y-2 max-h-[260px] overflow-y-auto"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {items.map((a) => (
                      <div
                        key={a.batch_id}
                        className="bg-white rounded-[10px] p-2.5 border border-[#EADFC8]/80 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                      >
                        <div>
                          <div className="font-extrabold text-[#1F4D36]">
                            {a.product_name}{" "}
                            <span className="font-bold text-[#4A5A50]">
                              ({a.allocated_qty} adet · SKT {a.days_to_expiry}g)
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-[#4A5A50]">
                            {a.store_name} → {a.match_reason_tr}
                          </div>
                        </div>
                        <span className="font-extrabold text-[#2F7D4F] bg-[#D9EFE1]/60 px-2 py-0.5 rounded-full text-[11px]">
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
      </section>

      {/* Alt Kıyaslama Bandı: En Yakına Yığ (Naive) vs EQUORA Adil Eşleştirme */}
      {data && (
        <section className="eq-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="eq-chip-donation px-3 py-1 text-[11px]">
                Bilimsel Kıyaslama · MILP Optimizasyon Kanıtı
              </span>
              <h2 className="text-[19px] font-extrabold text-[#1F4D36] mt-2">
                En Yakına Yığ (Naive) vs. EQUORA Adil Eşleştirme
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D9EFE1] text-[#1F4D36] text-[12px] font-extrabold">
              <ShieldCheck className="w-4 h-4 text-[#2F7D4F]" />
              0 kapasite aşımı · 0 soğuk zincir ihlali · 0 mesafe ihlali
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] min-w-[620px]">
              <thead>
                <tr className="border-b border-[#EADFC8] text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                  <th className="py-2.5 pr-3">Metrik</th>
                  <th className="py-2.5 px-3 text-right">En Yakına Yığ (Naive)</th>
                  <th className="py-2.5 px-3 text-right">EQUORA Adil MILP</th>
                  <th className="py-2.5 pl-3 text-right">Kazanım</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EADFC8]/70">
                <tr>
                  <td className="py-2.5 pr-3 font-bold text-[#1F4D36]">
                    Eşleşen Yardım Kuruluşu
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-[#4A5A50]">
                    {data.comparison.naive_matched_orgs} / {data.comparison.total_orgs}
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-[#2F7D4F]">
                    {data.comparison.equora_matched_orgs} / {data.comparison.total_orgs}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-extrabold text-[#2F7D4F]">
                    Tam kapsama
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-bold text-[#1F4D36]">
                    Günlük Dağıtım Gini Katsayısı (↓ daha adil)
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-[#C2410C]">
                    {data.comparison.naive_gini_daily.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-[#2F7D4F]">
                    {data.comparison.equora_gini_daily.toFixed(4)}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-extrabold text-[#2F7D4F]">
                    -
                    {(
                      data.comparison.naive_gini_daily - data.comparison.equora_gini_daily
                    ).toFixed(4)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-bold text-[#1F4D36]">
                    7 Günlük Kümülatif Gini (↓ daha adil)
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-[#C2410C]">
                    {data.comparison.naive_gini_cum7d.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-[#2F7D4F]">
                    {data.comparison.equora_gini_cum7d.toFixed(4)}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-extrabold text-[#2F7D4F]">
                    -
                    {(
                      data.comparison.naive_gini_cum7d - data.comparison.equora_gini_cum7d
                    ).toFixed(4)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-bold text-[#1F4D36]">
                    Kapasite Aşan Kurum / Fazla Paket
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-[#C2410C]">
                    {data.comparison.naive_capacity_violations} kurum (
                    {formatNumber(data.comparison.naive_capacity_excess_units)} fazla paket)
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-[#2F7D4F]">
                    {data.comparison.equora_capacity_violations} (0 fazla)
                  </td>
                  <td className="py-2.5 pl-3 text-right font-extrabold text-[#2F7D4F]">
                    %100 önlendi
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-bold text-[#1F4D36]">
                    Ortalama Teslimat Mesafesi
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-[#4A5A50]">
                    {data.comparison.naive_avg_distance_km.toFixed(2)} km
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-[#1F4D36]">
                    {data.comparison.equora_avg_distance_km.toFixed(2)} km
                  </td>
                  <td className="py-2.5 pl-3 text-right font-bold text-[#4A5A50]">
                    Dengeli + sert kısıtlı
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Faz 3D: dMRV Karbon Tasarruf Sertifikaları & Denetim Merkezi */}
      <CarbonCertificatesSection
        selectedStoreId={selectedStoreId}
        refreshTrigger={certRefreshTick}
        onOpenVerifyPage={onOpenVerifyPage}
      />
    </div>
  );
};
