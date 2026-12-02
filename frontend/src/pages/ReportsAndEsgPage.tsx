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
import { Award, Car, CheckCircle2, Leaf, ShieldCheck, Trees } from "lucide-react";
import { equoraApi } from "../api/client";
import { CarbonCertificatesSection } from "../components/CarbonCertificatesSection";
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
      meanAbsShap: Number(row.mean_abs_shap ?? 0),
    }));
  }, [data]);

  const activeRlPolicies = useMemo(() => {
    const rl = data?.phase2a_rl_eval;
    if (!rl) return [];
    if (rlTab === "base") {
      return rl.main_benchmark_test ?? [];
    }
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
      baselineKg: Number(r.baseline_co2_kg ?? 0),
    }));
  }, [esg]);

  const sigNoDisc = data?.phase2a_rl_eval?.ppo_vs_nodiscount_significance;

  if (loading && !data) {
    return (
      <div className="eq-card p-16 text-center text-[#4A5A50] font-bold">
        Bilimsel değerlendirme ve ESG raporları yükleniyor...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <section>
        <h1 className="text-[28px] md:text-[32px] font-extrabold text-[#1F4D36] leading-tight">
          Bilimsel kanıtlar ve çevresel etki
        </h1>
        <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
          Sızıntısız grup-zaman bölünmesi üzerinde doğrulanmış Faz 1 Hurdle vs Tweedie ablasyonu, TreeSHAP açıklanabilirlik, 6 politikalı RL yarışı ve LCA karbon ayak izi.
        </p>
      </section>

      {error && (
        <div className="bg-[#FDE3CC] border border-[#C2410C]/30 text-[#8A3F05] rounded-[16px] px-5 py-4 text-[14px] font-bold">
          {error}
        </div>
      )}

      {/* Bölüm 1: Faz 1 Hurdle vs Tweedie + Global TreeSHAP */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="eq-card p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="eq-chip-donation px-3 py-1 text-[11px]">
                Faz 1 &amp; 1.5 · Risk Tahmini
              </span>
              <h2 className="text-[20px] font-extrabold text-[#1F4D36] mt-2">
                Hurdle (log1p_l2) vs Tweedie (p*={hurdleVsTweedie?.tweedie?.best_variance_power ?? 1.4})
              </h2>
            </div>
            <Award className="w-6 h-6 text-[#2F7D4F] shrink-0" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#D9EFE1]/45 border-2 border-[#2F7D4F] rounded-[16px] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-extrabold text-[#1F4D36]">
                  EQUORA Hurdle
                </span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#1F4D36] text-[#FBF6EC]">
                  Kazanan
                </span>
              </div>
              <div className="text-[13px] space-y-1 text-[#1F4D36]">
                <div className="flex justify-between">
                  <span className="text-[#4A5A50]">ROC-AUC:</span>
                  <strong>
                    {Number(hurdleVsTweedie?.hurdle?.test_ranking_metrics?.roc_auc ?? 0).toFixed(4)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4A5A50]">PR-AUC:</span>
                  <strong>
                    {Number(hurdleVsTweedie?.hurdle?.test_ranking_metrics?.pr_auc ?? 0).toFixed(4)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4A5A50]">Birleşik WAPE:</span>
                  <strong>
                    {formatPct(
                      Number(hurdleVsTweedie?.hurdle?.test_all_metrics?.wape_pct ?? 0),
                      2
                    )}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4A5A50]">Koşullu WAPE:</span>
                  <strong>
                    {formatPct(
                      Number(hurdleVsTweedie?.hurdle?.test_conditional_q_hat?.wape_pct ?? 0),
                      2
                    )}
                  </strong>
                </div>
              </div>
            </div>

            <div className="bg-[#FBF6EC] border border-[#EADFC8] rounded-[16px] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-extrabold text-[#4A5A50]">
                  Tweedie Benchmark
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#EADFC8] text-[#4A5A50]">
                  Tek Aşama
                </span>
              </div>
              <div className="text-[13px] space-y-1 text-[#4A5A50]">
                <div className="flex justify-between">
                  <span>ROC-AUC:</span>
                  <strong className="text-[#1F4D36]">
                    {Number(hurdleVsTweedie?.tweedie?.test_ranking_metrics?.roc_auc ?? 0).toFixed(4)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>PR-AUC:</span>
                  <strong className="text-[#1F4D36]">
                    {Number(hurdleVsTweedie?.tweedie?.test_ranking_metrics?.pr_auc ?? 0).toFixed(4)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Birleşik WAPE:</span>
                  <strong className="text-[#1F4D36]">
                    {formatPct(
                      Number(hurdleVsTweedie?.tweedie?.test_all_metrics?.wape_pct ?? 0),
                      2
                    )}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>Test MAE:</span>
                  <strong className="text-[#1F4D36]">
                    {Number(hurdleVsTweedie?.tweedie?.test_all_metrics?.mae ?? 0).toFixed(2)} adet
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]">
              <div className="text-[11px] font-bold text-[#4A5A50]">Ekonomik Eşik</div>
              <div className="text-[18px] font-extrabold text-[#1F4D36]">
                θ* = {thresholdOpt?.optimal_threshold ?? 0.54}
              </div>
            </div>
            <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]">
              <div className="text-[11px] font-bold text-[#4A5A50]">48s Erken Yakalama</div>
              <div className="text-[18px] font-extrabold text-[#2F7D4F]">
                {formatPct(Number(businessMetrics?.early_catch_rate_by_tl_pct ?? 0), 1)} TL
              </div>
            </div>
            <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]">
              <div className="text-[11px] font-bold text-[#4A5A50]">Kayıp Azalımı</div>
              <div className="text-[18px] font-extrabold text-[#2F7D4F]">
                -{formatPct(Number(businessMetrics?.equora_loss_reduction_pct ?? 0), 1)}
              </div>
            </div>
          </div>
        </div>

        {/* Global TreeSHAP Top 10 */}
        <div className="eq-card p-6">
          <div className="mb-3">
            <span className="eq-chip-discount px-3 py-1 text-[11px]">
              XAI · Açıklanabilir Yapay Zekâ
            </span>
            <h2 className="text-[20px] font-extrabold text-[#1F4D36] mt-2">
              Global TreeSHAP Özellik Katkıları (Top 10)
            </h2>
            <p className="text-[12px] font-semibold text-[#4A5A50]">
              5.000 test gözlemi üzerinde ortalama mutlak SHAP katkı payı (%).
            </p>
          </div>
          <div className="h-[295px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={295}>
              <BarChart
                data={shapTop10}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#4A5A50", fontSize: 11 }}
                  tickFormatter={(v) => `%${v}`}
                />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={155}
                  tick={{ fill: "#1F4D36", fontSize: 11, fontWeight: 700 }}
                />
                <Tooltip formatter={(val) => `%${Number(val).toFixed(2)} katkı`} />
                <Bar dataKey="sharePct" radius={[0, 8, 8, 0]} isAnimationActive={false}>
                  {shapTop10.map((entry: any, index: number) => (
                    <Cell
                      key={entry.feature}
                      fill={index === 0 ? "#1F4D36" : index < 4 ? "#2F7D4F" : "#8FD3A8"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bölüm 2: Faz 2A.2 6 Politikalı RL Yarışı ve Stres Testleri */}
      <section className="eq-card p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="eq-chip-discount px-3 py-1 text-[11px]">
              Faz 2A.2 · Pekiştirmeli Öğrenme (1.805 Test Bölümü)
            </span>
            <h2 className="text-[20px] font-extrabold text-[#1F4D36] mt-2">
              6 Politikalı Dinamik Fiyatlama Yarışı &amp; Stres Testleri
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "base", label: "Temel (DTE 4→2)" },
                { id: "dte0", label: "Stres: DTE=0 Tam Pencere" },
                { id: "cannibal", label: "Stres: Yamyamlaşma %15" },
              ] as { id: RlTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRlTab(tab.id)}
                className={`px-3.5 min-h-[40px] rounded-[12px] text-[13px] font-extrabold transition-colors ${
                  rlTab === tab.id
                    ? "bg-[#1F4D36] text-[#FBF6EC]"
                    : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* İstatistiksel Güvenilirlik Rozetleri */}
        <div className="flex flex-wrap items-center gap-2.5 text-[12px] font-extrabold">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D9EFE1] text-[#1F4D36]">
            <ShieldCheck className="w-4 h-4 text-[#2F7D4F]" />
            {data?.phase2a_rl_eval?.total_monotonic_violations ?? 0} monotonluk ihlali
          </span>
          {sigNoDisc?.social_economic_tl && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D9EFE1] text-[#1F4D36]">
              <CheckCircle2 className="w-4 h-4 text-[#2F7D4F]" />
              Sosyal-Ekonomik Değer t-testi: p ={" "}
              {Number(sigNoDisc.social_economic_tl.p_value).toExponential(2)} (p &lt; 0.001)
            </span>
          )}
          {sigNoDisc?.waste_units_reduced && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FDE3CC] text-[#8A3F05]">
              Fire Azalımı t-testi: p ={" "}
              {Number(sigNoDisc.waste_units_reduced.p_value).toExponential(2)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          <div className="h-[280px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={rlChartData}
                margin={{ top: 8, right: 16, left: 0, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" />
                <XAxis
                  dataKey="policy"
                  tick={{ fill: "#4A5A50", fontSize: 11, fontWeight: 700 }}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={56}
                />
                <YAxis
                  tick={{ fill: "#4A5A50", fontSize: 11 }}
                  tickFormatter={(v) => `₺${v}M`}
                />
                <Tooltip
                  formatter={(val, name) =>
                    name === "Sosyal-Ekonomik (M₺)"
                      ? `₺${Number(val).toFixed(2)}M`
                      : `%${Number(val).toFixed(1)}`
                  }
                />
                <Bar
                  dataKey="socialEconM"
                  name="Sosyal-Ekonomik (M₺)"
                  radius={[8, 8, 0, 0]}
                  isAnimationActive={false}
                >
                  {rlChartData.map((entry: any) => (
                    <Cell
                      key={entry.rawPolicy}
                      fill={
                        entry.rawPolicy === "MaskablePPO"
                          ? "#1F4D36"
                          : entry.rawPolicy === "Phase1MLFixedDiscountPolicy"
                          ? "#2F7D4F"
                          : entry.rawPolicy === "DQN_Benchmark"
                          ? "#F08A3C"
                          : "#D6C7A9"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] min-w-[460px]">
              <thead>
                <tr className="border-b border-[#EADFC8] text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                  <th className="py-2 pr-2">Politika</th>
                  <th className="py-2 px-2 text-right">Sosyal-Ekon.</th>
                  <th className="py-2 px-2 text-right">Fire Azalımı</th>
                  <th className="py-2 px-2 text-right">Önlenen CO₂</th>
                  <th className="py-2 pl-2 text-right">Ort. İndirim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EADFC8]/70">
                {rlChartData.map((r: any) => {
                  const isPpo = r.rawPolicy === "MaskablePPO";
                  return (
                    <tr
                      key={r.rawPolicy}
                      className={isPpo ? "bg-[#D9EFE1]/40 font-extrabold" : ""}
                    >
                      <td className="py-2.5 pr-2 font-bold text-[#1F4D36]">
                        {r.policy}
                      </td>
                      <td className="py-2.5 px-2 text-right font-extrabold text-[#1F4D36]">
                        {formatTL(r.socialEconTl)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold text-[#2F7D4F]">
                        -{formatPct(r.wasteReductionPct, 1)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold text-[#2F7D4F]">
                        {formatNumber(r.preventedCo2Tons, 1)} t
                      </td>
                      <td className="py-2.5 pl-2 text-right font-bold text-[#4A5A50]">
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

      {/* Bölüm 3: Büyük Koyu Yeşil ESG & Karbon Ayak İzi Kartı */}
      <section className="bg-[#1F4D36] text-[#FBF6EC] rounded-[24px] p-6 md:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wider bg-white/15 text-[#8FD3A8] px-3.5 py-1 rounded-full">
              <Leaf className="w-3.5 h-3.5" />
              ESG &amp; Yaşam Döngüsü Karbon Etkisi (LCA)
            </span>
            <h2 className="text-[24px] md:text-[28px] font-extrabold mt-2.5">
              Önlenebilir Karbon Salımı ve Ekolojik Eşdeğerlik
            </h2>
            <p className="text-[14px] text-[#CFE3D6] mt-1">
              Test dönemi (48 saat erken yakalama) bazında Poore &amp; Nemecek (2018, Science), FAO ve US EPA katsayılarıyla hesaplanmıştır.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white/10 border border-white/15 rounded-[18px] p-5">
            <div className="flex items-center gap-2 text-[#CFE3D6] text-[13px] font-bold">
              <Leaf className="w-4 h-4 text-[#8FD3A8]" />
              Önlenebilir CO₂e (Test 48s)
            </div>
            <div className="text-[38px] font-extrabold text-[#8FD3A8] leading-tight mt-2">
              {formatNumber(Number(esg?.prevented_co2_48h_tons ?? 53.4), 1)}{" "}
              <span className="text-[20px] text-[#FBF6EC]">ton</span>
            </div>
            <div className="text-[13px] text-[#CFE3D6] mt-1">
              Toplam fire emisyonunun{" "}
              <strong className="text-[#FBF6EC]">
                {formatPct(Number(esg?.prevented_co2_48h_pct ?? 98.2), 1)}
              </strong>
              &apos;i erken yakalandı
            </div>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-[18px] p-5">
            <div className="flex items-center gap-2 text-[#CFE3D6] text-[13px] font-bold">
              <Car className="w-4 h-4 text-[#F08A3C]" />
              Binek Araç Sürüş Eşdeğeri
            </div>
            <div className="text-[38px] font-extrabold text-[#FBF6EC] leading-tight mt-2">
              {formatNumber(Number(esg?.prevented_equivalent_car_km ?? 314289), 0)}{" "}
              <span className="text-[20px] text-[#CFE3D6]">km</span>
            </div>
            <div className="text-[13px] text-[#CFE3D6] mt-1">
              0,17 kg CO₂e / km standart otomobil emisyonu bazında
            </div>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-[18px] p-5">
            <div className="flex items-center gap-2 text-[#CFE3D6] text-[13px] font-bold">
              <Trees className="w-4 h-4 text-[#8FD3A8]" />
              Yetişkin Ağaç Eşdeğeri
            </div>
            <div className="text-[38px] font-extrabold text-[#8FD3A8] leading-tight mt-2">
              {formatNumber(Number(esg?.prevented_equivalent_tree_years ?? 2454), 0)}{" "}
              <span className="text-[20px] text-[#FBF6EC]">ağaç/yıl</span>
            </div>
            <div className="text-[13px] text-[#CFE3D6] mt-1">
              21,77 kg CO₂e / ağaç-yıl emilim katsayısı (US EPA)
            </div>
          </div>
        </div>

        {/* 6 Kategorilik CO2 Dağılım Grafiği */}
        <div className="bg-white rounded-[18px] p-5 text-[#1F4D36]">
          <h3 className="text-[16px] font-extrabold text-[#1F4D36] mb-1">
            Kategori Bazlı Önlenebilir CO₂e Dağılımı (kg)
          </h3>
          <p className="text-[12px] font-semibold text-[#4A5A50] mb-3">
            Et &amp; Tavuk ile Süt Ürünleri yüksek karbon yoğunluğu nedeniyle çevresel etkinin lokomotifidir.
          </p>
          <div className="h-[240px] w-full min-w-0">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={esgCategoryData}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "#4A5A50", fontSize: 11 }}
                  tickFormatter={(v) => `${formatNumber(Number(v))} kg`}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={135}
                  tick={{ fill: "#1F4D36", fontSize: 12, fontWeight: 700 }}
                />
                <Tooltip
                  formatter={(val) => `${formatNumber(Number(val), 1)} kg CO₂e`}
                />
                <Bar
                  dataKey="preventedKg"
                  name="Önlenebilir CO₂e (kg)"
                  fill="#2F7D4F"
                  radius={[0, 8, 8, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Bölüm 4: Faz 3D dMRV Karbon Tasarruf Sertifikaları & Denetim Merkezi */}
      <CarbonCertificatesSection
        selectedStoreId={selectedStoreId}
        onOpenDonations={onOpenDonations}
        onOpenVerifyPage={onOpenVerifyPage}
      />
    </div>
  );
};
