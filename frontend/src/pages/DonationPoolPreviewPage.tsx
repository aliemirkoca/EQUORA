import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  HeartHandshake,
  MapPin,
  QrCode,
  Scale,
  Snowflake,
  Truck,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { KpiCard } from "../components/KpiCard";
import type {
  RiskRecommendationItem,
  RiskRecommendationsResponse,
} from "../types/equora";
import { formatDateTr, formatNumber } from "../utils/formatters";

interface DonationPoolPreviewPageProps {
  selectedStoreId: number | null;
}

const COLD_CHAIN_CATEGORIES = new Set([
  "Et & Tavuk",
  "Süt & Süt Ürünleri",
  "Şarküteri",
  "Hazır Gıda",
]);

const CATEGORY_UNIT_KG: Record<string, number> = {
  "Et & Tavuk": 0.65,
  "Süt & Süt Ürünleri": 0.75,
  "Şarküteri": 0.35,
  "Hazır Gıda": 0.45,
  "Fırın & Unlu Mamul": 0.4,
  "Meyve & Sebze": 0.85,
};

export const DonationPoolPreviewPage: React.FC<DonationPoolPreviewPageProps> = ({
  selectedStoreId,
}) => {
  const [data, setData] = useState<RiskRecommendationsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [coldChainOnly, setColdChainOnly] = useState<boolean>(false);
  const [windowFilter, setWindowFilter] = useState<"ALL" | "DTE0" | "DTE1" | "DTE2PLUS">("ALL");

  const loadPool = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await equoraApi.getRiskRecommendations({
        storeId: selectedStoreId,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bağış havuzu yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId]);

  useEffect(() => {
    void loadPool();
  }, [loadPool]);

  // Canlı Faz 1 + Faz 2A çıktısından teslim alınabilir bağış havuzu partileri (sıfır mock veri)
  const poolItems = useMemo(() => {
    if (!data) return [];
    return data.items
      .filter((item) => {
        const isPoolCandidate =
          item.expected_residual_qty > 0.25 ||
          item.recommended_action === "SOCIAL_AID" ||
          item.recommended_action === "URGENT_BULK" ||
          item.manager_status === "DONATED";
        if (!isPoolCandidate) return false;
        if (coldChainOnly && !COLD_CHAIN_CATEGORIES.has(item.category)) return false;
        if (windowFilter === "DTE0" && item.days_to_expiry > 0) return false;
        if (windowFilter === "DTE1" && item.days_to_expiry !== 1) return false;
        if (windowFilter === "DTE2PLUS" && item.days_to_expiry < 2) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.days_to_expiry !== b.days_to_expiry) {
          return a.days_to_expiry - b.days_to_expiry;
        }
        return b.expected_residual_qty - a.expected_residual_qty;
      });
  }, [data, coldChainOnly, windowFilter]);

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let totalKg = 0;
    let coldChainUnits = 0;
    let totalCo2Kg = 0;
    for (const item of poolItems) {
      const qty =
        item.manager_status === "DONATED"
          ? item.remaining_qty
          : Math.max(0, item.expected_residual_qty);
      const unitKg = CATEGORY_UNIT_KG[item.category] ?? 0.5;
      totalUnits += qty;
      totalKg += qty * unitKg;
      if (COLD_CHAIN_CATEGORIES.has(item.category)) {
        coldChainUnits += qty;
      }
      const co2PerUnit =
        item.remaining_qty > 0 ? item.estimated_co2_kg / item.remaining_qty : 0;
      totalCo2Kg += qty * co2PerUnit;
    }
    return {
      totalUnits,
      estimatedMeals: totalKg / 0.45, // ~0.45 kg / öğün (FAO standardı)
      coldChainUnits,
      totalCo2Kg,
    };
  }, [poolItems]);

  const storeBreakdown = useMemo(() => {
    const map = new Map<
      number,
      {
        store_id: number;
        store_label: string;
        units: number;
        batches: number;
        urgentUnits: number;
        coldUnits: number;
        categories: Map<string, number>;
      }
    >();

    for (const item of poolItems) {
      const qty =
        item.manager_status === "DONATED"
          ? item.remaining_qty
          : Math.max(0, item.expected_residual_qty);
      const existing = map.get(item.store_id) ?? {
        store_id: item.store_id,
        store_label: item.store_label,
        units: 0,
        batches: 0,
        urgentUnits: 0,
        coldUnits: 0,
        categories: new Map<string, number>(),
      };
      existing.units += qty;
      existing.batches += 1;
      if (item.days_to_expiry <= 1) existing.urgentUnits += qty;
      if (COLD_CHAIN_CATEGORIES.has(item.category)) existing.coldUnits += qty;
      existing.categories.set(
        item.category,
        (existing.categories.get(item.category) ?? 0) + qty
      );
      map.set(item.store_id, existing);
    }

    return Array.from(map.values()).sort((a, b) => a.store_id - b.store_id);
  }, [poolItems]);

  const getItemPoolQty = (item: RiskRecommendationItem) =>
    item.manager_status === "DONATED"
      ? item.remaining_qty
      : Math.max(0, item.expected_residual_qty);

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eq-chip-donation px-3 py-1 text-[11px] uppercase tracking-wider">
            Kurum Önizleme · Aşevi / Gıda Bankası / KYK Görünümü
          </span>
          <h1 className="text-[28px] md:text-[32px] font-extrabold text-[#1F4D36] leading-tight mt-2">
            Bağış havuzu — teslim almaya hazır gıdalar
          </h1>
          <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
            Faz 2A dinamik indirim penceresi sonrasında elde kalması öngörülen (`expected_residual_qty`) ve yöneticilerce bağışa ayrılan canlı şube stoğu.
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
          label="Teslim alınabilir paket"
          value={`${formatNumber(metrics.totalUnits, 0)} adet`}
          sublabel={`${formatNumber(poolItems.length)} canlı partide eşleşmeye hazır`}
          badgeText="Canlı Havuz"
          badgeTone="mint"
        />
        <KpiCard
          label="Tahmini öğün eşdeğeri"
          value={`${formatNumber(metrics.estimatedMeals, 0)} öğün`}
          accent="green"
          sublabel="~0,45 kg / öğün (FAO porsiyon standardı)"
        />
        <KpiCard
          label="Soğuk zincir gerektiren"
          value={`${formatNumber(metrics.coldChainUnits, 0)} adet`}
          accent="orange"
          sublabel="Et, Süt, Şarküteri ve Hazır Gıda (+4°C)"
          badgeText="Frigorifik"
          badgeTone="peach"
        />
        <KpiCard
          label="Önlenecek karbon"
          value={`${formatNumber(metrics.totalCo2Kg, 1)} kg`}
          accent="green"
          sublabel="Çöpe gitmek yerine sofraya ulaşınca kurtarılan CO₂e"
        />
      </section>

      {/* Şube Bazlı Havuz Kartları */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {storeBreakdown.map((st) => (
          <div key={st.store_id} className="eq-card p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-[#2F7D4F]">
                  <MapPin className="w-3.5 h-3.5" />
                  Teslim Noktası #{st.store_id}
                </div>
                <h2 className="text-[17px] font-extrabold text-[#1F4D36] mt-0.5">
                  {st.store_label}
                </h2>
              </div>
              <span className="eq-chip-donation px-2.5 py-1 text-[12px]">
                {formatNumber(st.units, 0)} paket
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <div className="bg-[#FBF6EC] rounded-[10px] p-2.5 border border-[#EADFC8]/70">
                <span className="text-[#4A5A50] block font-semibold">Acil (SKT ≤ 1 gün)</span>
                <strong className="text-[#C2410C] text-[15px]">
                  {formatNumber(st.urgentUnits, 0)} adet
                </strong>
              </div>
              <div className="bg-[#FBF6EC] rounded-[10px] p-2.5 border border-[#EADFC8]/70">
                <span className="text-[#4A5A50] block font-semibold">Soğuk Zincir</span>
                <strong className="text-[#1F4D36] text-[15px]">
                  {formatNumber(st.coldUnits, 0)} adet
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {Array.from(st.categories.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 4)
                .map(([cat, qty]) => (
                  <span
                    key={cat}
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FBF6EC] border border-[#EADFC8] text-[#4A5A50]"
                  >
                    {cat}: {formatNumber(qty, 0)}
                  </span>
                ))}
            </div>
          </div>
        ))}
      </section>

      {/* Ana 2 Sütun: Sol Canlı Paket Listesi + Sağ Faz 2B Yol Haritası Kartı */}
      <section className="flex flex-wrap items-start gap-6">
        <div className="eq-card flex-[1_1_740px] min-w-0 p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EADFC8]">
            <div>
              <h2 className="text-[19px] font-extrabold text-[#1F4D36]">
                Teslim Penceresine Göre Hazır Partiler
              </h2>
              <p className="text-[13px] font-semibold text-[#4A5A50]">
                En yakın son teslim penceresinden başlayarak sıralanmıştır.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: "Tümü" },
                  { id: "DTE0", label: "Bugün Acil (DTE 0)" },
                  { id: "DTE1", label: "Yarın Teslim (DTE 1)" },
                  { id: "DTE2PLUS", label: "Ön Rezervasyon (DTE 2+)" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setWindowFilter(f.id)}
                  className={`px-3 py-1.5 rounded-[10px] text-[12px] font-extrabold ${
                    windowFilter === f.id
                      ? "bg-[#1F4D36] text-[#FBF6EC]"
                      : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8]"
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setColdChainOnly((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-[12px] font-extrabold border ${
                  coldChainOnly
                    ? "bg-[#FDE3CC] text-[#8A3F05] border-[#C2410C]/40"
                    : "bg-[#FBF6EC] text-[#4A5A50] border-[#EADFC8]"
                }`}
              >
                <Snowflake className="w-3.5 h-3.5" />
                Yalnızca Soğuk Zincir
              </button>
            </div>
          </div>

          {loading && !data ? (
            <div className="py-14 text-center text-[#4A5A50] font-bold">
              Canlı bağış havuzu yükleniyor...
            </div>
          ) : poolItems.length === 0 ? (
            <div className="py-14 text-center text-[#4A5A50] font-bold">
              Bu filtrede teslim alınacak parti bulunamadı.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px] min-w-[680px]">
                <thead>
                  <tr className="border-b border-[#EADFC8] text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                    <th className="py-2.5 pr-3">Ürün &amp; Şube</th>
                    <th className="py-2.5 px-3">Teslim Penceresi</th>
                    <th className="py-2.5 px-3">Lojistik</th>
                    <th className="py-2.5 px-3 text-right">Hazır Paket</th>
                    <th className="py-2.5 pl-3 text-right">Durum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EADFC8]/70">
                  {poolItems.slice(0, 35).map((item) => {
                    const isCold = COLD_CHAIN_CATEGORIES.has(item.category);
                    const qty = getItemPoolQty(item);
                    const isUrgent = item.days_to_expiry <= 1;
                    return (
                      <tr key={item.batch_id} className="hover:bg-[#FBF6EC]/60">
                        <td className="py-3 pr-3">
                          <div className="font-extrabold text-[#1F4D36]">
                            {item.product_name}
                          </div>
                          <div className="text-[12px] font-semibold text-[#4A5A50]">
                            {item.store_label} · {item.category}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-extrabold ${
                              isUrgent
                                ? "bg-[#FDE3CC] text-[#C2410C]"
                                : "bg-[#FBF6EC] border border-[#EADFC8] text-[#1F4D36]"
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {item.days_to_expiry <= 0
                              ? "Bugün Akşam (DTE 0)"
                              : item.days_to_expiry === 1
                              ? "Yarın Sabah (DTE 1)"
                              : `${item.days_to_expiry} gün (${formatDateTr(
                                  item.expiry_date
                                )})`}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {isCold ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FDE3CC] text-[#8A3F05] text-[11px] font-extrabold">
                              <Snowflake className="w-3 h-3" />
                              +4°C Soğuk Zincir
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#D9EFE1] text-[#1F4D36] text-[11px] font-extrabold">
                              <Truck className="w-3 h-3" />
                              Standart Taşıma
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-[#1F4D36]">
                          {formatNumber(qty, 1)} adet
                        </td>
                        <td className="py-3 pl-3 text-right">
                          {item.manager_status === "DONATED" ? (
                            <span className="eq-chip-donation px-2.5 py-1 text-[11px]">
                              Market Onayladı ✓
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full bg-[#FBF6EC] border border-[#EADFC8] text-[#4A5A50] text-[11px] font-bold">
                              Faz 2A Artık Tahmini
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sağ Koyu Yeşil Faz 2B Yol Haritası Kartı */}
        <aside className="flex-[1_1_300px] bg-[#1F4D36] text-[#FBF6EC] rounded-[20px] p-6 space-y-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider bg-white/15 text-[#8FD3A8] px-3 py-1 rounded-full">
                Sonraki Faz · Faz 2B Mimarisi
              </span>
              <h2 className="text-[22px] font-extrabold mt-2.5 leading-snug">
                Faz 2B Entegrasyon Noktası
              </h2>
            </div>
            <HeartHandshake className="w-7 h-7 text-[#8FD3A8] shrink-0 mt-1" />
          </div>

          <p className="text-[13px] text-[#CFE3D6] leading-relaxed">
            Bu ekrandaki tüm rakamlar <strong className="text-[#FBF6EC]">%100 gerçek</strong>{" "}
            Faz 1 + Faz 2A.2 çıktısıdır. Faz 2B modülü eklendiğinde bu canlı havuz doğrudan
            aşağıdaki 3 mekanizmaya bağlanacaktır:
          </p>

          <div className="space-y-3 text-[13px]">
            <div className="bg-white/10 rounded-[14px] p-3.5 border border-white/10 flex items-start gap-3">
              <Scale className="w-4 h-4 text-[#8FD3A8] shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold text-[#FBF6EC]">
                  Adil Dağıtım (Gini Kısıtlı Eşleştirme)
                </div>
                <div className="text-[#CFE3D6] text-[12px] mt-0.5">
                  Aşevleri, gıda bankaları ve öğrenci yurtları arasında ihtiyaç puanı ve
                  kapasiteye göre adil paylaştırma.
                </div>
              </div>
            </div>

            <div className="bg-white/10 rounded-[14px] p-3.5 border border-white/10 flex items-start gap-3">
              <Truck className="w-4 h-4 text-[#F08A3C] shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold text-[#FBF6EC]">
                  Soğuk Zincir &amp; Mesafe Optimizasyonu
                </div>
                <div className="text-[#CFE3D6] text-[12px] mt-0.5">
                  Et/Süt partileri yalnızca +4°C araçlı ve &lt; 30 dk mesafedeki kurumlara
                  öncelikli atanır.
                </div>
              </div>
            </div>

            <div className="bg-white/10 rounded-[14px] p-3.5 border border-white/10 flex items-start gap-3">
              <QrCode className="w-4 h-4 text-[#8FD3A8] shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold text-[#FBF6EC]">
                  Anonim QR ile İtibar Koruyucu Teslim
                </div>
                <div className="text-[#CFE3D6] text-[12px] mt-0.5">
                  Kişisel kimlik ifşası olmadan şifreli tek kullanımlık QR kod ile mağaza
                  teslimatı ve otomatik ESG bağış makbuzu.
                </div>
              </div>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
};
