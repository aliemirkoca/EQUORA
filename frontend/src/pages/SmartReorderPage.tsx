import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CheckCircle2, Info, RotateCcw, Search } from "lucide-react";
import { equoraApi } from "../api/client";
import { KpiCard } from "../components/KpiCard";
import type { SmartReorderItem, SmartReorderResponse } from "../types/equora";
import {
  formatNumber,
  formatPct,
  formatSignedPct,
  formatTL,
} from "../utils/formatters";

interface SmartReorderPageProps {
  selectedStoreId: number | null;
}

export const SmartReorderPage: React.FC<SmartReorderPageProps> = ({
  selectedStoreId,
}) => {
  const [data, setData] = useState<SmartReorderResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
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
      const res = await equoraApi.getSmartReorder({
        storeId: selectedStoreId,
        category: selectedCategory,
        search: searchQuery,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sipariş verisi yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, selectedCategory, searchQuery]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchData();
    }, 150);
    return () => window.clearTimeout(t);
  }, [fetchData]);

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.category_summary.map((c) => ({
      category: c.category,
      "Mevcut Ort. Sipariş": Number(c.avg_current_order.toFixed(1)),
      "Önerilen Newsvendor": Number(c.avg_recommended_order.toFixed(1)),
      savingsTl: c.monthly_savings_tl,
      co2Kg: c.monthly_co2_saved_kg,
    }));
  }, [data]);

  const handleToggleApprove = async (item: SmartReorderItem) => {
    setBusyKey(item.entity_key);
    try {
      const reset = item.manager_status === "APPROVED";
      await equoraApi.approveSmartReorder({
        entity_keys: [item.entity_key],
        reset,
        note: reset ? "Sipariş onayı geri alındı" : "Newsvendor sipariş planı onaylandı",
      });
      await fetchData();
      showToast(
        reset
          ? `${item.product_name} sipariş onayı geri alındı.`
          : `${item.product_name} için ${item.recommended_order_qty} adetlik sipariş planı onaylandı.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sipariş onayı başarısız.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleApproveAllFiltered = async () => {
    setBulkBusy(true);
    try {
      const res = await equoraApi.approveSmartReorder({
        store_id: selectedStoreId,
        category: selectedCategory,
        note: "Filtrelenen Newsvendor sipariş planı toplu onayı",
      });
      await fetchData();
      showToast(`${res.affected_count} ürün-şube sipariş planı onaylandı.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Toplu onay başarısız.");
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-6">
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
            İsrafı kaynağında önleyelim
          </h1>
          <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
            Perishable Newsvendor modeli ve RL indirim kurtarma oranları ile her şube-ürün için optimum sipariş miktarı (Q*) ve yeniden sipariş noktası (ROP).
          </p>
        </div>

        <button
          type="button"
          disabled={bulkBusy || !data || data.items.length === 0}
          onClick={() => void handleApproveAllFiltered()}
          className="eq-btn-primary px-5 text-[14px] disabled:opacity-50"
        >
          {bulkBusy
            ? "Onaylanıyor..."
            : `Filtrelenen planı onayla (${data ? data.items.length : 0} SKU)`}
        </button>
      </section>

      {error && (
        <div className="bg-[#FDE3CC] border border-[#C2410C]/30 text-[#8A3F05] rounded-[16px] px-5 py-4 text-[14px] font-bold">
          {error}
        </div>
      )}

      {/* 4 KPI Kartı */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Ortalama sipariş değişimi"
          value={data ? formatSignedPct(data.kpis.avg_qty_change_pct, 2) : "—"}
          sublabel={
            data
              ? `${formatNumber(data.kpis.total_pairs)} şube-ürün çifti optimize edildi`
              : "Yükleniyor..."
          }
          badgeText="Newsvendor"
          badgeTone="mint"
        />
        <KpiCard
          label="Aylık önlenen fire"
          value={data ? `${formatNumber(data.kpis.total_monthly_waste_saved, 0)} adet` : "—"}
          accent="green"
          sublabel="Fazla sipariş kaynaklı çöpü önleme"
        />
        <KpiCard
          label="Aylık beklenen tasarruf"
          value={data ? formatTL(data.kpis.total_monthly_savings_tl) : "—"}
          accent="green"
          sublabel="Satın alma ve imha maliyeti kazancı"
        />
        <KpiCard
          label="Aylık önlenen CO₂e"
          value={
            data
              ? `${formatNumber(data.kpis.total_monthly_co2_saved_kg / 1000, 1)} ton`
              : "—"
          }
          accent="green"
          sublabel={
            data
              ? `${formatNumber(data.kpis.total_monthly_co2_saved_kg, 0)} kg CO₂e · ${data.kpis.approved_count} onaylı`
              : ""
          }
          badgeText="ESG"
          badgeTone="mint"
        />
      </section>

      {/* Kategori Karşılaştırma Grafiği + Tasarruf Özeti */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="eq-card p-6 lg:col-span-2">
          <div className="mb-4">
            <h2 className="text-[18px] font-extrabold text-[#1F4D36]">
              Kategori Bazlı Ortalama Sipariş: Mevcut vs Önerilen (Adet)
            </h2>
            <p className="text-[13px] font-semibold text-[#4A5A50]">
              Yüksek fireli kategorilerde sipariş miktarı kontrollü biçimde aşağı çekilirken kritik stokout korunur.
            </p>
          </div>
          <div className="h-[290px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={290}>
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" />
                <XAxis
                  dataKey="category"
                  tick={{ fill: "#4A5A50", fontSize: 12, fontWeight: 700 }}
                  interval={0}
                  angle={-10}
                  textAnchor="end"
                  height={50}
                />
                <YAxis tick={{ fill: "#4A5A50", fontSize: 12, fontWeight: 700 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 13, fontWeight: 700 }} />
                <Bar
                  dataKey="Mevcut Ort. Sipariş"
                  fill="#D6C7A9"
                  radius={[8, 8, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="Önerilen Newsvendor"
                  fill="#2F7D4F"
                  radius={[8, 8, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="eq-card p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-[18px] font-extrabold text-[#1F4D36] mb-3">
              Kategori Tasarruf Dağılımı
            </h2>
            <div className="space-y-3">
              {(data?.category_summary ?? []).map((cat) => (
                <div
                  key={cat.category}
                  className="bg-[#FBF6EC] border border-[#EADFC8] rounded-[14px] p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-[14px] font-extrabold text-[#1F4D36]">
                      {cat.category}
                    </div>
                    <div className="text-[12px] font-semibold text-[#4A5A50]">
                      {formatSignedPct(cat.avg_qty_change_pct, 1)} ·{" "}
                      {formatNumber(cat.monthly_co2_saved_kg, 0)} kg CO₂e
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[15px] font-extrabold text-[#2F7D4F]">
                      {formatTL(cat.monthly_savings_tl)}
                    </div>
                    <div className="text-[11px] font-bold text-[#4A5A50]">
                      -{formatNumber(cat.monthly_waste_saved, 0)} adet/ay
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Filtre + SKU-Şube Tablosu */}
      <section className="eq-card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#4A5A50] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ürün veya kategori ara..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] bg-[#FBF6EC] border border-[#EADFC8] text-[14px] font-semibold text-[#1F4D36] focus:outline-none focus:border-[#2F7D4F]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className={`px-3 py-1.5 rounded-full text-[13px] font-bold ${
                selectedCategory === null
                  ? "bg-[#1F4D36] text-[#FBF6EC]"
                  : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8]"
              }`}
            >
              Tüm Kategoriler
            </button>
            {(data?.categories ?? []).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() =>
                  setSelectedCategory((prev) => (prev === cat ? null : cat))
                }
                className={`px-3 py-1.5 rounded-full text-[13px] font-bold ${
                  selectedCategory === cat
                    ? "bg-[#1F4D36] text-[#FBF6EC]"
                    : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="border-b border-[#EADFC8] text-[12px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                <th className="py-3 pr-3">Ürün &amp; Şube</th>
                <th className="py-3 px-3 text-right">Mevcut Ort.</th>
                <th className="py-3 px-3 text-right">Önerilen Q*</th>
                <th className="py-3 px-3 text-right">ROP</th>
                <th className="py-3 px-3 text-right">Değişim</th>
                <th className="py-3 px-3 text-right">Geçmiş Fire</th>
                <th className="py-3 px-3 text-right">Aylık Tasarruf</th>
                <th className="py-3 pl-3 text-right">Aksiyon</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EADFC8]/80 text-[14px]">
              {loading && !data ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#4A5A50] font-bold">
                    Sipariş önerileri yükleniyor...
                  </td>
                </tr>
              ) : (data?.items ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#4A5A50] font-bold">
                    Kayıt bulunamadı.
                  </td>
                </tr>
              ) : (
                (data?.items ?? []).map((item) => {
                  const isApproved = item.manager_status === "APPROVED";
                  const isExpanded = expandedKey === item.entity_key;
                  return (
                    <React.Fragment key={item.entity_key}>
                      <tr className="hover:bg-[#FBF6EC]/60 transition-colors">
                        <td className="py-3.5 pr-3">
                          <div className="font-extrabold text-[#1F4D36]">
                            {item.product_name}
                          </div>
                          <div className="text-[12px] font-semibold text-[#4A5A50]">
                            {item.store_label} · {item.category} · Raf ömrü{" "}
                            {item.shelf_life_days} gün
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-[#4A5A50]">
                          {formatNumber(item.current_avg_order_qty, 1)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-extrabold text-[#1F4D36]">
                          {item.recommended_order_qty} adet
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-[#4A5A50]">
                          {item.recommended_reorder_point}
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[12px] font-extrabold ${
                              item.qty_change_pct < 0
                                ? "bg-[#D9EFE1] text-[#1F4D36]"
                                : item.qty_change_pct > 0
                                ? "bg-[#FDE3CC] text-[#8A3F05]"
                                : "bg-[#FBF6EC] text-[#4A5A50]"
                            }`}
                          >
                            {formatSignedPct(item.qty_change_pct, 1)}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-[#C2410C]">
                          {formatPct(item.historical_waste_rate * 100, 1)}
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <div className="font-extrabold text-[#2F7D4F]">
                            {formatTL(item.expected_monthly_savings_tl)}
                          </div>
                          <div className="text-[11px] font-semibold text-[#4A5A50]">
                            {formatNumber(item.expected_monthly_co2_saved_kg, 1)} kg CO₂e
                          </div>
                        </td>
                        <td className="py-3.5 pl-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedKey((prev) =>
                                  prev === item.entity_key ? null : item.entity_key
                                )
                              }
                              className="p-2 rounded-[10px] bg-[#FBF6EC] border border-[#EADFC8] text-[#4A5A50] hover:text-[#1F4D36]"
                              title="Newsvendor gerekçesi"
                            >
                              <Info className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === item.entity_key}
                              onClick={() => void handleToggleApprove(item)}
                              className={
                                isApproved
                                  ? "inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-[10px] bg-[#D9EFE1] text-[#1F4D36] text-[12px] font-extrabold"
                                  : "eq-btn-primary px-3.5 !min-h-[38px] text-[12px]"
                              }
                            >
                              {isApproved ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#2F7D4F]" />
                                  <span>Onaylandı</span>
                                  <RotateCcw className="w-3 h-3 opacity-60 ml-0.5" />
                                </>
                              ) : (
                                "Planı onayla"
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[#FBF6EC]">
                          <td colSpan={8} className="px-4 py-3 text-[13px] text-[#1F4D36]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                <strong className="text-[#2F7D4F]">
                                  Newsvendor Gerekçesi:
                                </strong>{" "}
                                {item.recommendation_reason_tr}
                              </span>
                              <span className="text-[12px] font-bold text-[#4A5A50]">
                                Kritik Fraktil (CF): {item.critical_fractile.toFixed(3)} ·
                                Stockout gün oranı:{" "}
                                {formatPct(item.stockout_day_rate * 100, 1)}
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
