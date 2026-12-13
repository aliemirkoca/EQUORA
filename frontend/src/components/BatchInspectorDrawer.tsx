import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Gift,
  Leaf,
  RotateCcw,
  Tag,
  X,
} from "lucide-react";
import type { RiskRecommendationItem } from "../types/equora";
import {
  formatDateTr,
  formatFeatureNameTr,
  formatNumber,
  formatProductNameTr,
  formatTL,
} from "../utils/formatters";

interface BatchInspectorDrawerProps {
  item: RiskRecommendationItem | null;
  busy: boolean;
  onClose: () => void;
  onAction: (
    item: RiskRecommendationItem,
    actionType: "APPLY_DISCOUNT" | "SEND_TO_DONATION" | "OVERRIDE_DISCOUNT" | "RESET",
    overrideRate?: number
  ) => Promise<void>;
}

const CUSTOM_RATES = [0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5];

export const BatchInspectorDrawer: React.FC<BatchInspectorDrawerProps> = ({
  item,
  busy,
  onClose,
  onAction,
}) => {
  const [selectedRate, setSelectedRate] = useState<number>(0.2);

  useEffect(() => {
    if (!item) return;
    const base =
      item.applied_discount_rate ??
      (item.recommended_discount_rate > 0 ? item.recommended_discount_rate : 0.2);
    setSelectedRate(base);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item) return null;

  const cf = item.counterfactual_summary ?? {};
  const cf0 = cf.no_discount;
  const cfRec = cf.recommended;

  const recPct = Math.round(item.recommended_discount_rate * 100);
  const riskPct = Math.round(item.waste_probability * 100);
  const maxAbsShap = Math.max(
    0.1,
    ...item.shap_top_reasons.slice(0, 4).map((r) => Math.abs(r.shap))
  );

  const sales0 = Number(cf0?.expected_sales_qty ?? item.expected_sales_qty);
  const waste0 = Number(cf0?.expected_residual_qty ?? item.expected_waste_qty);
  const salesRec = Number(cfRec?.expected_sales_qty ?? item.expected_sales_qty);
  const wasteRec = Number(cfRec?.expected_residual_qty ?? item.expected_residual_qty);
  const netDeltaTl = Number(cf.delta_net_value_tl ?? item.expected_revenue_tl);
  const co2SavedKg = Number(
    cf.delta_co2_saved_kg ?? item.expected_prevented_co2_kg
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F271B]/45 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <aside
        aria-label="Parti inceleme çekmecesi"
        className="w-[440px] max-w-[96vw] h-full bg-white border-l border-[#E4DFD3] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Koyu Orman Yeşili Başlık */}
        <header className="bg-[#133122] text-[#F8F6F1] px-6 py-5 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[#8FA89B] font-mono">
                {item.batch_id} · {item.category}
              </div>
              <h2 className="font-serif text-[20px] font-semibold leading-snug text-white mt-1">
                {formatProductNameTr(item.product_name)}
              </h2>
              <div className="text-[12.5px] text-[#C5D6CC] mt-1">
                {item.store_label}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Çekmeceyi kapat"
              className="p-1.5 rounded-[8px] text-[#C5D6CC] hover:bg-white/10 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 4'lü Kompakt Parti Metrikleri */}
          <div className="grid grid-cols-4 gap-2 pt-3 border-t border-white/10 text-[11.5px]">
            <div>
              <div className="text-[#8FA89B]">SKT</div>
              <div className="font-mono font-semibold text-white eq-num mt-0.5">
                {item.days_to_expiry} gün
              </div>
            </div>
            <div>
              <div className="text-[#8FA89B]">Stok</div>
              <div className="font-mono font-semibold text-white eq-num mt-0.5">
                {formatNumber(item.remaining_qty)} ad
              </div>
            </div>
            <div>
              <div className="text-[#8FA89B]">Birim Fiyat</div>
              <div className="font-mono font-semibold text-white eq-num mt-0.5">
                {formatTL(item.unit_price, 2)}
              </div>
            </div>
            <div>
              <div className="text-[#8FA89B]">İsraf Riski</div>
              <div
                className={`font-mono font-semibold eq-num mt-0.5 ${
                  riskPct >= 75 ? "text-[#F4A261]" : "text-[#74C69D]"
                }`}
              >
                %{riskPct}
              </div>
            </div>
          </div>
        </header>

        {/* Kaydırılabilir İçerik */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* AI Karar Özeti */}
          <section className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
              Karar Özeti · SKT {formatDateTr(item.expiry_date)}
            </div>
            <p className="text-[13.5px] text-[#12261C] leading-relaxed">
              {item.decision_explanation_tr ||
                "Parti hızına ve FEFO kuyruğuna göre en yüksek net kâr + karbon tasarrufu sağlayan aksiyon önerildi."}
            </p>
          </section>

          {/* TreeSHAP Faktör Çubukları */}
          <section className="space-y-3 pt-4 border-t border-[#E4DFD3]">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                En Etkili 3 Risk Sürücüsü (TreeSHAP)
              </h3>
              <span className="text-[11px] font-mono text-[#52645B]">
                log-odds katkısı
              </span>
            </div>

            <div className="space-y-3">
              {item.shap_top_reasons.slice(0, 3).map((r, idx) => {
                const increases = r.shap >= 0;
                const widthPct = Math.min(100, Math.max(8, (Math.abs(r.shap) / maxAbsShap) * 100));
                return (
                  <div key={`${item.batch_id}-shap-${idx}`} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                      <span className="font-semibold text-[#12261C]">
                        {formatFeatureNameTr(r.feature)}
                      </span>
                      <span
                        className={`font-mono text-[12px] font-semibold eq-num ${
                          increases ? "text-[#B93815]" : "text-[#2D6A4F]"
                        }`}
                      >
                        {increases ? "+" : ""}
                        {r.shap.toFixed(2)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#F2EFE8] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          increases ? "bg-[#D96B27]" : "bg-[#2D6A4F]"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <p className="text-[11.5px] text-[#52645B] leading-snug">
                      {r.reason_tr}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Karşı-Olgusal Kıyaslama (%0 vs d*) */}
          <section className="space-y-3 pt-4 border-t border-[#E4DFD3]">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
              Karşı-Olgusal Etki (%0 İndirim vs {recPct > 0 ? `%${recPct} Öneri` : "Mevcut"})
            </h3>

            <div className="border border-[#E4DFD3] rounded-[10px] overflow-hidden">
              <table className="w-full text-[12.5px] border-collapse">
                <thead>
                  <tr className="bg-[#F8F6F1] border-b border-[#E4DFD3] text-[11px] text-[#52645B]">
                    <th className="py-2 px-3 text-left font-semibold">Metrik</th>
                    <th className="py-2 px-3 text-right font-semibold">%0 Bekleme</th>
                    <th className="py-2 px-3 text-right font-semibold text-[#1B4332]">
                      {recPct > 0 ? `%${recPct} Öneri` : "Önerilen"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4DFD3]">
                  <tr>
                    <td className="py-2 px-3 text-[#52645B]">Beklenen Satış</td>
                    <td className="py-2 px-3 text-right font-mono eq-num text-[#12261C]">
                      {formatNumber(sales0, 1)} ad
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold eq-num text-[#1B4332]">
                      {formatNumber(salesRec, 1)} ad
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 text-[#52645B]">Kalan Fire / Artık</td>
                    <td className="py-2 px-3 text-right font-mono eq-num text-[#B93815]">
                      {formatNumber(waste0, 1)} ad
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold eq-num text-[#12261C]">
                      {formatNumber(wasteRec, 1)} ad
                    </td>
                  </tr>
                  <tr className="bg-[#F8F6F1]/70">
                    <td className="py-2 px-3 font-medium text-[#12261C]">
                      Net Katkı &amp; Karbon
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-[#52645B]">
                      Referans
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold eq-num text-[#2D6A4F]">
                      {netDeltaTl >= 0 ? "+" : ""}
                      {formatTL(netDeltaTl, 1)} · {formatNumber(co2SavedKg, 2)} kg CO₂e
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Yönetici Kontrolleri */}
          <section className="space-y-3 pt-4 border-t border-[#E4DFD3]">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                Özel İndirim Oranı
              </h3>
              <span className="font-mono text-[12px] font-semibold text-[#1B4332] eq-num">
                Yeni Fiyat: {formatTL(item.unit_price * (1 - selectedRate), 2)}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {CUSTOM_RATES.map((rate) => {
                const active = Math.abs(selectedRate - rate) < 0.001;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setSelectedRate(rate)}
                    className={`h-9 rounded-[8px] font-mono text-[12px] font-semibold border transition-colors eq-num ${
                      active
                        ? "bg-[#133122] text-white border-[#133122]"
                        : "bg-white text-[#12261C] border-[#E4DFD3] hover:border-[#1B4332]"
                    }`}
                  >
                    %{Math.round(rate * 100)}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void onAction(item, "OVERRIDE_DISCOUNT", selectedRate)}
              className="eq-btn-secondary w-full text-[13px] inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Tag className="w-3.5 h-3.5" />
              Özel %{Math.round(selectedRate * 100)} İndirimi Kaydet
            </button>
          </section>
        </div>

        {/* Alt Sabit Aksiyon Çubuğu */}
        <footer className="border-t border-[#E4DFD3] bg-[#F8F6F1] px-6 py-4 shrink-0 space-y-2.5">
          {item.manager_status !== "PENDING" && (
            <div className="flex items-center justify-between text-[12px] text-[#2D6A4F] font-medium">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mevcut durum:{" "}
                <strong>
                  {item.manager_status === "APPROVED"
                    ? "Onaylandı"
                    : item.manager_status === "OVERRIDDEN"
                    ? `Özel %${Math.round((item.applied_discount_rate ?? 0) * 100)}`
                    : "Bağışa Ayrıldı"}
                </strong>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAction(item, "RESET")}
                className="inline-flex items-center gap-1 text-[#52645B] hover:text-[#12261C] underline underline-offset-2"
              >
                <RotateCcw className="w-3 h-3" />
                Geri Al
              </button>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            {item.recommended_discount_rate > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAction(item, "APPLY_DISCOUNT")}
                className="eq-btn-primary flex-1 text-[13px] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Leaf className="w-3.5 h-3.5 text-[#74C69D]" />
                %{recPct} İndirimi Onayla
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onAction(item, "SEND_TO_DONATION")}
              className={`${
                item.recommended_discount_rate > 0 ? "eq-btn-secondary px-4" : "eq-btn-primary flex-1"
              } text-[13px] inline-flex items-center justify-center gap-1.5 disabled:opacity-50`}
            >
              <Gift className="w-3.5 h-3.5" />
              Bağışa Ayır
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
};
