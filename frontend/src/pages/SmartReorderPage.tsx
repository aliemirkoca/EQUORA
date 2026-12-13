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
import { Info, RotateCcw, Search } from "lucide-react";
import { equoraApi } from "../api/client";
import { SkeletonMetricStrip, SkeletonRows } from "../components/SkeletonRows";
import { useToast } from "../components/ToastProvider";
import type { SmartReorderItem, SmartReorderResponse } from "../types/equora";
import {
  formatNumber,
  formatPct,
  formatProductNameTr,
  formatSignedPct,
  formatTL,
} from "../utils/formatters";

interface SmartReorderPageProps {
  selectedStoreId: number | null;
}

export const SmartReorderPage: React.FC<SmartReorderPageProps> = ({
  selectedStoreId,
}) => {
  const { showToast } = useToast();
  const [data, setData] = useState<SmartReorderResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(35);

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
    }, 140);
    return () => window.clearTimeout(t);
  }, [fetchData]);

  useEffect(() => {
    setVisibleCount(35);
  }, [selectedStoreId, selectedCategory, searchQuery]);

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.category_summary.map((c) => ({
      category: c.category,
      "Mevcut Ort. Sipariş": Number(c.avg_current_order.toFixed(1)),
      "Önerilen Newsvendor": Number(c.avg_recommended_order.toFixed(1)),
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
      const cleanName = formatProductNameTr(item.product_name);
      showToast(
        reset
          ? `${cleanName} sipariş onayı geri alındı.`
          : `${cleanName} için ${item.recommended_order_qty} adetlik sipariş planı onaylandı.`,
        reset ? "info" : "success"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sipariş onayı başarısız.";
      setError(msg);
      showToast(msg, "error");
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
      const msg = err instanceof Error ? err.message : "Toplu onay başarısız.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const kpis = data?.kpis;
  const visibleItems = (data?.items ?? []).slice(0, visibleCount);

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
            Akıllı Yeniden Sipariş
          </h1>
          <p className="text-[13.5px] text-[#52645B] mt-1">
            Perishable Newsvendor kritik fraktili ve koli kısıtlarıyla her şube-ürün için optimum
            sipariş miktarı (Q*) ve yeniden sipariş noktası (ROP).
          </p>
        </div>

        <button
          type="button"
          disabled={bulkBusy || !data || data.items.length === 0}
          onClick={() => void handleApproveAllFiltered()}
          className="eq-btn-primary px-4 text-[13px] disabled:opacity-45"
        >
          {bulkBusy
            ? "Onaylanıyor..."
            : `Filtrelenen Planı Onayla (${data ? data.items.length : 0})`}
        </button>
      </div>

      {error && (
        <div className="bg-[#FDF0EC] border border-[#B93815]/30 text-[#B93815] rounded-[10px] px-4 py-3 text-[13px] font-medium">
          {error}
        </div>
      )}

      {/* Tek Yatay Hairline Metrik Şeridi */}
      {loading && !data ? (
        <SkeletonMetricStrip count={4} />
      ) : (
        <section className="bg-white border border-[#E4DFD3] rounded-[12px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E4DFD3]">
          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Ortalama Sipariş Kalibrasyonu
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#1B4332] eq-num mt-1 leading-none">
              {kpis ? formatSignedPct(kpis.avg_qty_change_pct, 2) : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              {kpis ? `${formatNumber(kpis.total_pairs)} SKU-şube çifti` : ""}
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Aylık Önlenen Fire
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#12261C] eq-num mt-1 leading-none">
              {kpis ? `${formatNumber(kpis.total_monthly_waste_saved, 0)} ad` : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              Kaynakta fazla sipariş kesintisi
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Aylık Finansal Tasarruf
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#1B4332] eq-num mt-1 leading-none">
              {kpis ? formatTL(kpis.total_monthly_savings_tl, 0) : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              {kpis ? `${formatNumber(kpis.approved_count)} plan onaylandı` : ""}
            </div>
          </div>

          <div className="p-5">
            <div className="text-[12px] font-medium text-[#52645B]">
              Aylık Önlenen Karbon
            </div>
            <div className="font-mono text-[26px] font-semibold text-[#2D6A4F] eq-num mt-1 leading-none">
              {kpis
                ? `${formatNumber(kpis.total_monthly_co2_saved_kg / 1000, 1)} ton`
                : "—"}
            </div>
            <div className="text-[12px] text-[#52645B] mt-2">
              {kpis
                ? `${formatNumber(kpis.total_monthly_co2_saved_kg, 0)} kg CO₂e / ay`
                : ""}
            </div>
          </div>
        </section>
      )}

      {/* Kategori Karşılaştırma Grafiği + Özet Tablo */}
      {data && chartData.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-[#E4DFD3] rounded-[12px] p-5 min-w-0">
            <div className="mb-3">
              <h2 className="font-serif text-[18px] font-semibold text-[#12261C]">
                Kategori Bazlı Sipariş Kalibrasyonu
              </h2>
              <p className="text-[12.5px] text-[#52645B]">
                Mevcut ortalama sipariş alışkanlığı ile önerilen optimum Q* karşılaştırması (adet).
              </p>
            </div>
            <div className="h-[250px] w-full min-w-0">
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={chartData} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fill: "#52645B", fontSize: 11 }}
                    axisLine={{ stroke: "#E4DFD3" }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#52645B", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="Mevcut Ort. Sipariş"
                    fill="#D6CFC0"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="Önerilen Newsvendor"
                    fill="#1B4332"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E4DFD3] rounded-[12px] p-5 flex flex-col justify-between">
            <div>
              <h2 className="font-serif text-[18px] font-semibold text-[#12261C]">
                Kategori Tasarruf Dağılımı
              </h2>
              <p className="text-[12.5px] text-[#52645B] mb-3">
                Aylık finansal ve karbon kazanımının kategori kırılımı.
              </p>
            </div>

            <div className="divide-y divide-[#E4DFD3] text-[12.5px]">
              {data.category_summary.map((c) => (
                <div
                  key={c.category}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-[#12261C]">{c.category}</div>
                    <div className="text-[11.5px] text-[#52645B] font-mono eq-num">
                      {formatSignedPct(c.avg_qty_change_pct, 1)} ·{" "}
                      {formatNumber(c.monthly_co2_saved_kg, 0)} kg CO₂e
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-[#1B4332] eq-num">
                    {formatTL(c.monthly_savings_tl, 0)}/ay
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Filtre Şeridi */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4DFD3] pb-3">
        <div className="text-[13px] font-semibold text-[#12261C]">
          SKU-Şube Sipariş Planı{" "}
          <span className="font-mono text-[#52645B] font-normal eq-num">
            ({data ? data.items.length : 0} kayıt)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#52645B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ürün veya kategori ara..."
              className="h-9 w-56 pl-8 pr-3 rounded-[8px] bg-white border border-[#E4DFD3] text-[12.5px] text-[#12261C] focus:outline-none focus:border-[#1B4332]"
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

      {/* 252 SKU Tablosu */}
      {loading && !data ? (
        <SkeletonRows rows={8} columns={7} />
      ) : (
        <div className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1]/70 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52645B]">
                  <th className="py-3 pl-5 pr-3">Ürün &amp; Şube</th>
                  <th className="py-3 px-3 text-right">Mevcut Ort.</th>
                  <th className="py-3 px-3 text-right">Önerilen Q*</th>
                  <th className="py-3 px-3 text-right">Değişim</th>
                  <th className="py-3 px-3 text-right">ROP</th>
                  <th className="py-3 px-3 text-right">Geçmiş Fire</th>
                  <th className="py-3 px-3 text-right">Aylık Tasarruf</th>
                  <th className="py-3 pl-3 pr-5 text-right">Aksiyon</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DFD3] text-[13px]">
                {visibleItems.map((item) => {
                  const isApproved = item.manager_status === "APPROVED";
                  const isExpanded = expandedKey === item.entity_key;
                  const isBusy = busyKey === item.entity_key;
                  return (
                    <React.Fragment key={item.entity_key}>
                      <tr className="hover:bg-[#F8F6F1]/70 transition-colors">
                        <td className="py-3 pl-5 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#12261C]">
                              {formatProductNameTr(item.product_name)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedKey(isExpanded ? null : item.entity_key)
                              }
                              aria-label="Newsvendor gerekçesi"
                              className="p-0.5 text-[#52645B] hover:text-[#1B4332]"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="text-[11.5px] text-[#52645B]">
                            {item.store_label} · {item.category} · Raf ömrü{" "}
                            <span className="font-mono eq-num">{item.shelf_life_days}g</span>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-mono eq-num text-[#52645B]">
                          {formatNumber(item.current_avg_order_qty, 1)}
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-semibold eq-num text-[#12261C]">
                          {formatNumber(item.recommended_order_qty)}
                        </td>

                        <td
                          className={`py-3 px-3 text-right font-mono font-semibold eq-num ${
                            item.qty_change_pct < 0
                              ? "text-[#2D6A4F]"
                              : item.qty_change_pct > 0
                              ? "text-[#D96B27]"
                              : "text-[#52645B]"
                          }`}
                        >
                          {formatSignedPct(item.qty_change_pct, 1)}
                        </td>

                        <td className="py-3 px-3 text-right font-mono eq-num text-[#12261C]">
                          {formatNumber(item.recommended_reorder_point)}
                        </td>

                        <td className="py-3 px-3 text-right font-mono eq-num text-[#52645B]">
                          {formatPct(item.historical_waste_rate * 100, 1)}
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-semibold eq-num text-[#1B4332]">
                          {formatTL(item.expected_monthly_savings_tl, 0)}
                        </td>

                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          {isApproved ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleApprove(item)}
                              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#2D6A4F] hover:text-[#12261C] px-2 py-1"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[#2D6A4F]" />
                              Onaylı
                              <RotateCcw className="w-3 h-3 ml-0.5 text-[#52645B]" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleApprove(item)}
                              className="eq-btn-secondary px-3 !min-h-[30px] text-[12px] disabled:opacity-50"
                            >
                              {isBusy ? "..." : "Onayla"}
                            </button>
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[#F8F6F1]">
                          <td colSpan={8} className="px-5 py-3 text-[12.5px] text-[#52645B]">
                            <strong className="text-[#12261C]">Newsvendor Gerekçesi:</strong>{" "}
                            {item.recommendation_reason_tr} · Kritik Fraktil:{" "}
                            <span className="font-mono font-semibold text-[#12261C] eq-num">
                              {item.critical_fractile.toFixed(3)}
                            </span>{" "}
                            · Stoksuzluk günü:{" "}
                            <span className="font-mono eq-num">
                              {formatPct(item.stockout_day_rate * 100, 1)}
                            </span>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {(data?.items.length ?? 0) > visibleCount && (
            <div className="border-t border-[#E4DFD3] px-5 py-3 flex items-center justify-between text-[12.5px] bg-[#F8F6F1]/50">
              <span className="font-mono text-[#52645B] eq-num">
                {visibleItems.length} / {data?.items.length ?? 0} SKU gösteriliyor
              </span>
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 40)}
                className="font-semibold text-[#1B4332] hover:underline"
              >
                +40 SKU daha yükle
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
