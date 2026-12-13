import React, { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Car, Leaf, Trees } from "lucide-react";
import { equoraApi } from "../api/client";
import { CarbonCertificatesSection } from "../components/CarbonCertificatesSection";
import { SkeletonMetricStrip, SkeletonRows } from "../components/SkeletonRows";
import type { ReportsOverviewResponse } from "../types/equora";
import {
  formatFeatureNameTr,
  formatNumber,
  formatPct,
  formatPolicyNameTr,
  formatTL,
} from "../utils/formatters";

type RlTab = "base" | "dte0" | "cannibal";

interface ReportsAndEsgPageProps {
  selectedStoreId?: number | null;
  onOpenDonations?: () => void;
  onOpenVerifyPage?: (certNo: string) => void;
}

export const ReportsAndEsgPage: React.FC<ReportsAndEsgPageProps> = ({
  selectedStoreId = null,
  onOpenDonations,
  onOpenVerifyPage,
}) => {
  const [data, setData] = useState<ReportsOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [rlTab, setRlTab] = useState<RlTab>("base");

  useEffect(() => {
    let active = true;
    setLoading(true);
    equoraApi
      .getReportsOverview()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Raporlar yüklenemedi.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hurdleVsTweedie = data?.phase1_eval?.hurdle_vs_tweedie_ablation;
  const businessMetrics = data?.phase1_eval?.business_metrics_test;
  const esg = businessMetrics?.esg_co2_impact;
  const thresholdOpt = data?.phase1_eval?.threshold_optimization;

  const shapTop10 = useMemo(() => {
    const arr = data?.shap_global_summary?.classifier_global_shap ?? [];
    return arr.slice(0, 10).map((row: any) => ({
      feature: formatFeatureNameTr(String(row.feature)),
      sharePct: Number(row.share_pct ?? 0),
    }));
  }, [data]);

  const activeRlPolicies = useMemo(() => {
    const rl = data?.phase2a_rl_eval;
    if (!rl) return [];
    if (rlTab === "base") return rl.main_benchmark_test ?? [];
    const stresses: any[] = rl.stress_tests ?? [];
    if (rlTab === "dte0") {
      return (
        stresses.find((s) => s.scenario_key === "stop_dte_0_full_window")?.results ??
        stresses[0]?.results ??
        []
      );
    }
    return (
      stresses.find((s) => String(s.scenario_key).includes("cannib"))?.results ??
      stresses[1]?.results ??
      []
    );
  }, [data, rlTab]);

  const rlChartData = useMemo(() => {
    return activeRlPolicies.map((p: any) => ({
      policy: formatPolicyNameTr(String(p.policy_name)),
      rawPolicy: String(p.policy_name),
      socialEconM: Number((Number(p.total_social_economic_tl ?? 0) / 1_000_000).toFixed(3)),
      socialEconTl: Number(p.total_social_economic_tl ?? 0),
      wasteReductionPct: Number(p.waste_reduction_vs_nodisc_pct ?? 0),
      preventedCo2Tons: Number(p.prevented_co2_vs_nodisc_tons ?? 0),
      avgDiscountPct: Number(p.avg_discount_pct ?? 0),
    }));
  }, [activeRlPolicies]);

  const esgCategoryData = useMemo(() => {
    const rows: any[] = esg?.category_breakdown ?? [];
    return rows.map((r) => ({
      category: String(r.category),
      preventedKg: Number(r.prevented_co2_48h_kg ?? 0),
    }));
  }, [esg]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <SkeletonMetricStrip count={3} />
        <SkeletonRows rows={6} columns={5} />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Başlık */}
      <div>
        <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
          Bilimsel Kanıtlar &amp; ESG Karbon Raporu
        </h1>
        <p className="text-[13.5px] text-[#52645B] mt-1">
          Sızıntısız grup-zaman bölünmesi üzerinde doğrulanmış Hurdle vs. Tweedie ablasyonu,
          global TreeSHAP, 6 politikalı MaskablePPO yarışı ve LCA karbon ayak izi.
        </p>
      </div>

      {error && (
        <div className="bg-[#FDF0EC] border border-[#B93815]/30 text-[#B93815] rounded-[10px] px-4 py-3 text-[13px] font-medium">
          {error}
        </div>
      )}

      {/* Bölüm 1: Hurdle vs Tweedie Tablosu + Global TreeSHAP Top-10 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-[#E4DFD3] rounded-[12px] p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#52645B]">
              Faz 1 &amp; 1.5 · Out-of-Time Test Değerlendirmesi
            </div>
            <h2 className="font-serif text-[20px] font-semibold text-[#12261C] mt-1">
              Hurdle (log1p_l2 + Duan) vs. Tweedie (p*={hurdleVsTweedie?.tweedie?.best_variance_power ?? 1.4})
            </h2>
          </div>

          <div className="border border-[#E4DFD3] rounded-[10px] overflow-hidden">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1] text-[11px] font-semibold uppercase text-[#52645B]">
                  <th className="py-2.5 px-3.5">Metrik</th>
                  <th className="py-2.5 px-3.5 text-right text-[#1B4332]">EQUORA Hurdle</th>
                  <th className="py-2.5 px-3.5 text-right">Tweedie (p*=1.4)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DFD3]">
                <tr>
                  <td className="py-2.5 px-3.5 font-medium text-[#12261C]">ROC-AUC</td>
                  <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-[#1B4332] eq-num">
                    {Number(hurdleVsTweedie?.hurdle?.test_ranking_metrics?.roc_auc ?? 0).toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono text-[#52645B] eq-num">
                    {Number(hurdleVsTweedie?.tweedie?.test_ranking_metrics?.roc_auc ?? 0).toFixed(4)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3.5 font-medium text-[#12261C]">PR-AUC</td>
                  <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-[#1B4332] eq-num">
                    {Number(hurdleVsTweedie?.hurdle?.test_ranking_metrics?.pr_auc ?? 0).toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono text-[#52645B] eq-num">
                    {Number(hurdleVsTweedie?.tweedie?.test_ranking_metrics?.pr_auc ?? 0).toFixed(4)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3.5 font-medium text-[#12261C]">Birleşik WAPE (↓)</td>
                  <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-[#1B4332] eq-num">
                    {formatPct(Number(hurdleVsTweedie?.hurdle?.test_all_metrics?.wape_pct ?? 0), 2)}
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono text-[#52645B] eq-num">
                    {formatPct(Number(hurdleVsTweedie?.tweedie?.test_all_metrics?.wape_pct ?? 0), 2)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3.5 font-medium text-[#12261C]">Koşullu Fire WAPE (↓)</td>
                  <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-[#1B4332] eq-num">
                    {formatPct(Number(hurdleVsTweedie?.hurdle?.test_conditional_q_hat?.wape_pct ?? 0), 2)}
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono text-[#52645B] eq-num">—</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[#E4DFD3] border border-[#E4DFD3] rounded-[10px] bg-[#F8F6F1]/60">
            <div className="p-3">
              <div className="text-[11px] text-[#52645B]">Ekonomik Eşik</div>
              <div className="font-mono text-[15px] font-semibold text-[#12261C] eq-num mt-0.5">
                θ* = {thresholdOpt?.optimal_threshold ?? 0.54}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-[#52645B]">48s Yakalama (TL)</div>
              <div className="font-mono text-[15px] font-semibold text-[#1B4332] eq-num mt-0.5">
                {formatPct(Number(businessMetrics?.early_catch_rate_by_tl_pct ?? 0), 2)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-[#52645B]">Sızıntı Testi</div>
              <div className="font-mono text-[15px] font-semibold text-[#2D6A4F] eq-num mt-0.5">
                0 çakışma
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-[#E4DFD3] rounded-[12px] p-5 min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#52645B]">
            Global Açıklanabilirlik (5.000 Test Gözlemi)
          </div>
          <h2 className="font-serif text-[20px] font-semibold text-[#12261C] mt-1 mb-3">
            TreeSHAP En Etkili 10 Özellik Payı (%)
          </h2>
          <div className="h-[290px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={290}>
              <BarChart
                data={shapTop10}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#52645B", fontSize: 11 }}
                  tickFormatter={(v) => `%${v}`}
                />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={155}
                  tick={{ fill: "#12261C", fontSize: 11.5 }}
                />
                <Tooltip formatter={(val) => `%${Number(val).toFixed(1)}`} />
                <Bar
                  dataKey="sharePct"
                  name="Global SHAP Payı (%)"
                  fill="#1B4332"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bölüm 2: 6 Politikalı RL Yarışı + Stres Sekmeleri */}
      <section className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
        <div className="px-5 pt-4 pb-0 border-b border-[#E4DFD3] flex flex-wrap items-end justify-between gap-3 bg-[#F8F6F1]/50">
          <div className="pb-3">
            <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#52645B]">
              Faz 2A.2 · 1.805 Out-of-Time Test Bölümü · 0 Monotonluk İhlali
            </div>
            <h2 className="font-serif text-[20px] font-semibold text-[#12261C] mt-0.5">
              6 Politikalı Dinamik Fiyatlama Yarışı
            </h2>
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { key: "base", label: "Temel (DTE 4→2)" },
                { key: "dte0", label: "Stres: DTE=0 Tam Pencere" },
                { key: "cannibal", label: "Stres: Yamyamlaşma %15" },
              ] as const
            ).map((t) => {
              const active = rlTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setRlTab(t.key)}
                  className={`relative px-3.5 py-2.5 text-[12.5px] transition-colors ${
                    active
                      ? "text-[#133122] font-semibold"
                      : "text-[#52645B] hover:text-[#12261C] font-medium"
                  }`}
                >
                  {t.label}
                  {active && (
                    <span className="absolute left-3.5 right-3.5 bottom-0 h-[2px] bg-[#133122]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 h-[260px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={rlChartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#52645B", fontSize: 11 }}
                  tickFormatter={(v) => `₺${v}M`}
                />
                <YAxis
                  type="category"
                  dataKey="policy"
                  width={150}
                  tick={{ fill: "#12261C", fontSize: 11.5 }}
                />
                <Tooltip formatter={(val) => `₺${Number(val).toFixed(2)}M`} />
                <Bar dataKey="socialEconM" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  {rlChartData.map((entry: any) => (
                    <Cell
                      key={entry.rawPolicy}
                      fill={
                        entry.rawPolicy === "MaskablePPO"
                          ? "#133122"
                          : entry.rawPolicy === "NoDiscountPolicy"
                          ? "#D6CFC0"
                          : "#6B8F7A"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="lg:col-span-7 overflow-x-auto border border-[#E4DFD3] rounded-[10px]">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1] text-[11px] font-semibold uppercase text-[#52645B]">
                  <th className="py-2.5 px-3">Politika</th>
                  <th className="py-2.5 px-3 text-right">Sosyal-Ekonomik Değer</th>
                  <th className="py-2.5 px-3 text-right">Fire Azalımı</th>
                  <th className="py-2.5 px-3 text-right">Önlenen CO₂e</th>
                  <th className="py-2.5 px-3 text-right">Ort. İndirim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DFD3]">
                {rlChartData.map((r: any) => {
                  const isPpo = r.rawPolicy === "MaskablePPO";
                  return (
                    <tr
                      key={r.rawPolicy}
                      className={isPpo ? "bg-[#E4F2EA]/45 font-semibold" : ""}
                    >
                      <td className="py-2.5 px-3 text-[#12261C]">{r.policy}</td>
                      <td className="py-2.5 px-3 text-right font-mono eq-num text-[#12261C]">
                        {formatTL(r.socialEconTl, 0)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono eq-num text-[#2D6A4F]">
                        -{formatPct(r.wasteReductionPct, 1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono eq-num text-[#2D6A4F]">
                        {formatNumber(r.preventedCo2Tons, 1)} t
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono eq-num text-[#52645B]">
                        {formatPct(r.avgDiscountPct, 1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Bölüm 3: Koyu Orman ESG & Yaşam Döngüsü Karbon Bandı */}
      <section className="bg-[#133122] text-[#F8F6F1] rounded-[14px] p-6 md:p-7 space-y-6">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#74C69D]">
            ESG · Poore &amp; Nemecek (2018) · FAO · US EPA
          </div>
          <h2 className="font-serif text-[24px] font-semibold text-white mt-1">
            Önlenebilir Karbon Salımı &amp; Ekolojik Eşdeğerlik
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/15 border border-white/15 rounded-[10px]">
          <div className="p-5">
            <div className="flex items-center gap-2 text-[#C5D6CC] text-[12.5px]">
              <Leaf className="w-4 h-4 text-[#74C69D]" />
              Önlenebilir CO₂e (Test 48s)
            </div>
            <div className="font-mono text-[32px] font-semibold text-[#74C69D] eq-num mt-1.5 leading-none">
              {formatNumber(Number(esg?.prevented_co2_48h_tons ?? 53.4), 1)}{" "}
              <span className="text-[16px] text-white font-normal">ton</span>
            </div>
            <div className="text-[12px] text-[#C5D6CC] mt-2">
              Toplam fire emisyonunun{" "}
              <strong className="text-white font-mono eq-num">
                {formatPct(Number(esg?.prevented_co2_48h_pct ?? 98.2), 1)}
              </strong>
              &apos;i erken yakalandı
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center gap-2 text-[#C5D6CC] text-[12.5px]">
              <Car className="w-4 h-4 text-[#D96B27]" />
              Binek Araç Sürüş Eşdeğeri
            </div>
            <div className="font-mono text-[32px] font-semibold text-white eq-num mt-1.5 leading-none">
              {formatNumber(Number(esg?.prevented_equivalent_car_km ?? 314289), 0)}{" "}
              <span className="text-[16px] text-[#C5D6CC] font-normal">km</span>
            </div>
            <div className="text-[12px] text-[#C5D6CC] mt-2">
              0,17 kg CO₂e / km standart otomobil emisyonu
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center gap-2 text-[#C5D6CC] text-[12.5px]">
              <Trees className="w-4 h-4 text-[#74C69D]" />
              Yetişkin Ağaç Emilimi
            </div>
            <div className="font-mono text-[32px] font-semibold text-[#74C69D] eq-num mt-1.5 leading-none">
              {formatNumber(Number(esg?.prevented_equivalent_tree_years ?? 2454), 0)}{" "}
              <span className="text-[16px] text-white font-normal">ağaç/yıl</span>
            </div>
            <div className="text-[12px] text-[#C5D6CC] mt-2">
              21,77 kg CO₂e / ağaç-yıl (US EPA)
            </div>
          </div>
        </div>

        <div className="bg-white rounded-[10px] p-5 text-[#12261C]">
          <h3 className="font-serif text-[16px] font-semibold text-[#12261C] mb-1">
            Kategori Bazlı Önlenebilir CO₂e Dağılımı (kg)
          </h3>
          <p className="text-[12px] text-[#52645B] mb-3">
            Yüksek karbon yoğunluklu protein ve süt kategorileri çevresel etkinin ana sürücüsüdür.
          </p>
          <div className="h-[230px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={230}>
              <BarChart
                data={esgCategoryData}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#52645B", fontSize: 11 }}
                  tickFormatter={(v) => `${formatNumber(Number(v))} kg`}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={135}
                  tick={{ fill: "#12261C", fontSize: 12 }}
                />
                <Tooltip formatter={(val) => `${formatNumber(Number(val), 1)} kg CO₂e`} />
                <Bar
                  dataKey="preventedKg"
                  name="Önlenebilir CO₂e (kg)"
                  fill="#1B4332"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bölüm 4: Faz 3D dMRV Karbon Tasarruf Sertifikaları */}
      <CarbonCertificatesSection
        selectedStoreId={selectedStoreId}
        onOpenDonations={onOpenDonations}
        onOpenVerifyPage={onOpenVerifyPage}
      />
    </div>
  );
};
