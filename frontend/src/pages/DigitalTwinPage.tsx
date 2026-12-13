import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  FastForward,
  Play,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { SkeletonMetricStrip, SkeletonRows } from "../components/SkeletonRows";
import { useToast } from "../components/ToastProvider";
import type {
  DriftScenarioReport,
  TwinRetrainReport,
  TwinScenarioSummary,
  TwinStateResponse,
} from "../types/equora";
import {
  formatDateTr,
  formatNumber,
  formatPct,
  formatScenarioNameTr,
  formatTL,
} from "../utils/formatters";

type ChartTab = "waste_carbon" | "economic" | "stockout" | "drift_retrain";

const CHART_TABS: { key: ChartTab; label: string }[] = [
  { key: "waste_carbon", label: "Fire & Karbon" },
  { key: "economic", label: "Ekonomik Değer" },
  { key: "stockout", label: "Stoksuzluk" },
  { key: "drift_retrain", label: "Performative Drift & Retrain" },
];

export const DigitalTwinPage: React.FC = () => {
  const { showToast } = useToast();
  const [state, setState] = useState<TwinStateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeChartTab, setActiveChartTab] = useState<ChartTab>("waste_carbon");
  const [driftScenario, setDriftScenario] = useState<string>("EQUORA_FULL");
  const [retrainReport, setRetrainReport] = useState<TwinRetrainReport | null>(null);
  const [retrainBusy, setRetrainBusy] = useState<boolean>(false);

  const loadState = useCallback(async (forcePrecomputed = false) => {
    setLoading(true);
    setError(null);
    try {
      const [res, rt] = await Promise.all([
        equoraApi.getTwinState(forcePrecomputed),
        equoraApi.getTwinRetrainReport().catch(() => ({ available: false })),
      ]);
      setState(res);
      setRetrainReport(rt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Digital Twin verisi alınamadı.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState(false);
  }, [loadState]);

  const handleSwitchToPrecomputed = async () => {
    setBusyAction("precomputed");
    try {
      const res = await equoraApi.getTwinState(true);
      setState(res);
      showToast("60 günlük hazır CRN koşusu yüklendi.", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Hazır koşuya geçilemedi.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetLive = async () => {
    setBusyAction("reset");
    setError(null);
    try {
      const res = await equoraApi.resetTwin(60, 101);
      setState(res);
      showToast("Canlı adım-adım simülasyon Gün 0'da başlatıldı.", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Canlı simülasyon başlatılamadı.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdvance = async (days: number) => {
    setBusyAction(`step-${days}`);
    setError(null);
    try {
      const res = await equoraApi.advanceTwin(days);
      setState(res);
      showToast(`Simülasyon Gün ${res.current_day}/${res.max_days} adımına ilerletildi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simülasyon ilerletilemedi.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleTriggerRetrain = async () => {
    setRetrainBusy(true);
    setError(null);
    try {
      const res = await equoraApi.triggerTwinRetrain(true, 60, 30);
      setRetrainReport(res);
      showToast("Kapalı döngü adaptif yeniden eğitim (hurdle_v2_adapted) tamamlandı.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kapalı döngü yeniden eğitim başarısız.");
    } finally {
      setRetrainBusy(false);
    }
  };

  const activeDrift: DriftScenarioReport | null = useMemo(() => {
    if (!state || !state.drift_reports) return null;
    return (
      state.drift_reports[driftScenario] ??
      state.drift_reports["EQUORA_FULL"] ??
      Object.values(state.drift_reports)[0] ??
      null
    );
  }, [state, driftScenario]);

  const driftChartData = useMemo(() => {
    if (!activeDrift?.weekly_metrics) return [];
    return activeDrift.weekly_metrics.map((w) => ({
      week: `H${w.week}`,
      "PSI (risk_index)": Number((w.psi_risk_index ?? 0).toFixed(3)),
      "PR-AUC": w.pr_auc !== null ? Number(w.pr_auc.toFixed(3)) : null,
    }));
  }, [activeDrift]);

  const isLive = state?.mode === "live_interactive";

  return (
    <div className="space-y-6">
      {/* Başlık + Kompakt Kontrol Şeridi */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
            60 Günlük Kapalı Döngü Digital Twin
          </h1>
          <p className="text-[13.5px] text-[#52645B] mt-1">
            Ortak Rastgele Sayılar (CRN) altında 3 senaryonun paralel simülasyonu, stoksuzluk
            bütünlüğü ve Performative Shift MLOps adaptasyonu.
          </p>
        </div>

        {state && (
          <div className="flex items-center gap-4 text-[12.5px] font-mono text-[#52645B] eq-num">
            <span className="font-semibold text-[#12261C]">
              Gün {state.current_day} / {state.max_days}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5 text-[#2D6A4F]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2D6A4F]" />
              {state.total_negative_stock_count} negatif stok
            </span>
          </div>
        )}
      </div>

      {/* Tek Kompakt Simülasyon Kontrol Barı */}
      <section className="bg-white border border-[#E4DFD3] rounded-[12px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-[#F8F6F1] p-1 rounded-[8px] border border-[#E4DFD3]">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSwitchToPrecomputed()}
              className={`px-3 py-1.5 rounded-[6px] text-[12.5px] font-semibold transition-colors ${
                !isLive
                  ? "bg-[#133122] text-white"
                  : "text-[#52645B] hover:text-[#12261C]"
              }`}
            >
              60G Hazır
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleResetLive()}
              className={`px-3 py-1.5 rounded-[6px] text-[12.5px] font-semibold transition-colors ${
                isLive
                  ? "bg-[#133122] text-white"
                  : "text-[#52645B] hover:text-[#12261C]"
              }`}
            >
              Canlı Mod
            </button>
          </div>

          {state?.sim_start_date && (
            <span className="text-[12.5px] text-[#52645B] font-mono eq-num">
              {formatDateTr(state.sim_start_date)} →{" "}
              {state.sim_end_date ? formatDateTr(state.sim_end_date) : "Başlangıç"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={
              busyAction !== null ||
              (isLive && (state?.current_day ?? 0) >= (state?.max_days ?? 60))
            }
            onClick={() => void handleAdvance(1)}
            className="eq-btn-primary inline-flex items-center gap-1.5 px-3.5 !min-h-[34px] text-[12.5px] disabled:opacity-45"
          >
            <Play className="w-3.5 h-3.5" />
            {busyAction === "step-1" ? "Çalışıyor..." : "+1 Gün"}
          </button>
          <button
            type="button"
            disabled={
              busyAction !== null ||
              (isLive && (state?.current_day ?? 0) >= (state?.max_days ?? 60))
            }
            onClick={() => void handleAdvance(7)}
            className="eq-btn-secondary inline-flex items-center gap-1.5 px-3.5 !min-h-[34px] text-[12.5px] disabled:opacity-45"
          >
            <FastForward className="w-3.5 h-3.5" />
            {busyAction === "step-7" ? "Çalışıyor..." : "+7 Gün"}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleResetLive()}
            className="eq-btn-secondary inline-flex items-center gap-1.5 px-3 !min-h-[34px] text-[12.5px] disabled:opacity-45"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Sıfırla
          </button>
        </div>
      </section>

      {error && (
        <div className="bg-[#FDF0EC] border border-[#B93815]/30 text-[#B93815] rounded-[10px] px-4 py-3 text-[13px] font-medium">
          {error}
        </div>
      )}

      {/* 3 Senaryo Sakin Karşılaştırma Şeridi (0 iç içe gri kutu!) */}
      {loading && !state ? (
        <SkeletonMetricStrip count={3} />
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {(state?.scenario_summaries ?? []).map((s: TwinScenarioSummary) => {
            const isFull = s.scenario === "EQUORA_FULL";
            return (
              <div
                key={s.scenario}
                className={`rounded-[12px] p-5 border flex flex-col justify-between gap-4 ${
                  isFull
                    ? "bg-[#133122] text-[#F8F6F1] border-[#133122]"
                    : "bg-white text-[#12261C] border-[#E4DFD3]"
                }`}
              >
                <div>
                  <div
                    className={`text-[11px] font-mono uppercase tracking-[0.08em] ${
                      isFull ? "text-[#74C69D]" : "text-[#52645B]"
                    }`}
                  >
                    {isFull ? "Önerilen Tam Döngü" : s.scenario}
                  </div>
                  <h2
                    className={`font-serif text-[19px] font-semibold mt-0.5 ${
                      isFull ? "text-white" : "text-[#12261C]"
                    }`}
                  >
                    {formatScenarioNameTr(s.scenario)}
                  </h2>
                </div>

                <div
                  className={`divide-y text-[13px] ${
                    isFull ? "divide-white/10" : "divide-[#E4DFD3]"
                  }`}
                >
                  <div className="py-2 flex items-baseline justify-between gap-2">
                    <span className={isFull ? "text-[#C5D6CC]" : "text-[#52645B]"}>
                      Toplam Fire
                    </span>
                    <span className="font-mono font-semibold eq-num">
                      {formatNumber(s.total_waste_units)} ad{" "}
                      {s.scenario !== "BASELINE_NO_ACTION" && (
                        <span className={isFull ? "text-[#74C69D]" : "text-[#2D6A4F]"}>
                          (-{formatPct(s.waste_reduction_vs_baseline_pct, 1)})
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="py-2 flex items-baseline justify-between gap-2">
                    <span className={isFull ? "text-[#C5D6CC]" : "text-[#52645B]"}>
                      Önlenen CO₂e
                    </span>
                    <span
                      className={`font-mono font-semibold eq-num ${
                        isFull ? "text-[#74C69D]" : "text-[#2D6A4F]"
                      }`}
                    >
                      {formatNumber(s.co2_saved_vs_baseline_kg / 1000, 1)} ton
                    </span>
                  </div>

                  <div className="py-2 flex items-baseline justify-between gap-2">
                    <span className={isFull ? "text-[#C5D6CC]" : "text-[#52645B]"}>
                      Sosyal-Ekonomik Değer
                    </span>
                    <span className="font-mono font-semibold eq-num">
                      {formatTL(s.total_social_economic_value_tl)}
                      {s.scenario !== "BASELINE_NO_ACTION" && (
                        <span
                          className={`ml-1.5 text-[11.5px] ${
                            s.social_econ_lift_vs_baseline_tl >= 0
                              ? isFull
                                ? "text-[#74C69D]"
                                : "text-[#2D6A4F]"
                              : "text-[#D96B27]"
                          }`}
                        >
                          ({s.social_econ_lift_vs_baseline_tl >= 0 ? "+" : ""}
                          {formatTL(s.social_econ_lift_vs_baseline_tl)})
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="py-2 flex items-baseline justify-between gap-2">
                    <span className={isFull ? "text-[#C5D6CC]" : "text-[#52645B]"}>
                      Ort. Stockout · Bağış
                    </span>
                    <span className="font-mono eq-num">
                      {formatPct(s.avg_stockout_rate_pct, 2)} ·{" "}
                      {formatNumber(s.total_social_aid_pool_units)} ad
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Sekmeli Büyük Grafik Tuvali (Tek Odak Noktası) */}
      <section className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
        <div className="border-b border-[#E4DFD3] px-5 pt-2 flex flex-wrap items-center justify-between gap-3 bg-[#F8F6F1]/50">
          <div className="flex flex-wrap items-center gap-1">
            {CHART_TABS.map((tab) => {
              const active = activeChartTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveChartTab(tab.key)}
                  className={`relative px-3.5 py-2.5 text-[13px] transition-colors ${
                    active
                      ? "text-[#133122] font-semibold"
                      : "text-[#52645B] hover:text-[#12261C] font-medium"
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute left-3.5 right-3.5 bottom-0 h-[2px] bg-[#133122]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-6">
          {(state?.daily_series ?? []).length === 0 && activeChartTab !== "drift_retrain" ? (
            <div className="py-12 text-center space-y-1.5">
              <div className="font-serif text-[18px] font-semibold text-[#12261C]">
                Simülasyon Gün 0&apos;da hazır
              </div>
              <p className="text-[13px] text-[#52645B]">
                Zaman serilerini canlı izlemek için yukarıdan <strong>+1 Gün</strong> veya{" "}
                <strong>+7 Gün</strong> butonuna tıklayın.
              </p>
            </div>
          ) : (
            <>
              {activeChartTab === "waste_carbon" && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="min-w-0">
                    <h3 className="font-serif text-[17px] font-semibold text-[#12261C]">
                      Kümülatif Fire Adedi
                    </h3>
                    <p className="text-[12px] text-[#52645B] mb-3">
                      EQUORA Tam Döngü 60 gün sonunda toplam fireyi %51,15 azaltır.
                    </p>
                    <div className="h-[290px] w-full min-w-0">
                      <ResponsiveContainer width="100%" height={290}>
                        <LineChart data={state?.daily_series ?? []}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" />
                          <XAxis dataKey="day_idx" tick={{ fill: "#52645B", fontSize: 11 }} />
                          <YAxis tick={{ fill: "#52645B", fontSize: 11 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Line
                            type="monotone"
                            dataKey="baseline_cum_waste"
                            name="Baseline"
                            stroke="#9AA9A1"
                            strokeDasharray="5 5"
                            strokeWidth={2}
                            dot={false}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="pricing_cum_waste"
                            name="Sadece RL İndirim"
                            stroke="#D96B27"
                            strokeWidth={2}
                            dot={false}
                            isAnimationActive={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="full_cum_waste"
                            name="EQUORA Tam Döngü"
                            stroke="#1B4332"
                            strokeWidth={2.75}
                            dot={false}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <h3 className="font-serif text-[17px] font-semibold text-[#12261C]">
                      Kümülatif Önlenen Karbon (ton CO₂e)
                    </h3>
                    <p className="text-[12px] text-[#52645B] mb-3">
                      Baseline senaryosuna kıyasla engellenen toplam sera gazı salımı.
                    </p>
                    <div className="h-[290px] w-full min-w-0">
                      <ResponsiveContainer width="100%" height={290}>
                        <AreaChart data={state?.daily_series ?? []}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" />
                          <XAxis dataKey="day_idx" tick={{ fill: "#52645B", fontSize: 11 }} />
                          <YAxis tick={{ fill: "#52645B", fontSize: 11 }} />
                          <Tooltip formatter={(val) => `${formatNumber(Number(val), 2)} ton`} />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Area
                            type="monotone"
                            dataKey="pricing_prevented_co2_tons"
                            name="Sadece RL İndirim"
                            stroke="#D96B27"
                            fill="#FBF0E6"
                            fillOpacity={0.65}
                            strokeWidth={2}
                            isAnimationActive={false}
                          />
                          <Area
                            type="monotone"
                            dataKey="full_prevented_co2_tons"
                            name="EQUORA Tam Döngü"
                            stroke="#2D6A4F"
                            fill="#E4F2EA"
                            fillOpacity={0.85}
                            strokeWidth={2.5}
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}

              {activeChartTab === "economic" && (
                <div className="min-w-0">
                  <h3 className="font-serif text-[17px] font-semibold text-[#12261C]">
                    Kümülatif Sosyal-Ekonomik Değer (₺)
                  </h3>
                  <p className="text-[12.5px] text-[#52645B] mb-4">
                    Net mağaza kârı, EQUORA komisyonu ve 2,50 ₺/kg karbon gölge değerinin 60 günlük
                    birikimli seyri.
                  </p>
                  <div className="h-[340px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height={340}>
                      <LineChart data={state?.daily_series ?? []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" />
                        <XAxis dataKey="day_idx" tick={{ fill: "#52645B", fontSize: 11 }} />
                        <YAxis
                          tick={{ fill: "#52645B", fontSize: 11 }}
                          tickFormatter={(v) => `${(Number(v) / 1_000_000).toFixed(1)}M`}
                        />
                        <Tooltip formatter={(val) => formatTL(Number(val))} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line
                          type="monotone"
                          dataKey="baseline_cum_social_econ_tl"
                          name="Baseline"
                          stroke="#9AA9A1"
                          strokeDasharray="5 5"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="pricing_cum_social_econ_tl"
                          name="Sadece RL İndirim"
                          stroke="#D96B27"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="full_cum_social_econ_tl"
                          name="EQUORA Tam Döngü"
                          stroke="#1B4332"
                          strokeWidth={2.75}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {activeChartTab === "stockout" && (
                <div className="min-w-0">
                  <h3 className="font-serif text-[17px] font-semibold text-[#12261C]">
                    Günlük Yok Satma (Stockout) Oranı (%)
                  </h3>
                  <p className="text-[12.5px] text-[#52645B] mb-4">
                    Sipariş kalibrasyonu altında müşteri hizmet seviyesinin %3 bandı altında
                    korunması.
                  </p>
                  <div className="h-[340px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height={340}>
                      <LineChart data={state?.daily_series ?? []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" />
                        <XAxis dataKey="day_idx" tick={{ fill: "#52645B", fontSize: 11 }} />
                        <YAxis
                          tick={{ fill: "#52645B", fontSize: 11 }}
                          tickFormatter={(v) => `%${v}`}
                        />
                        <Tooltip formatter={(val) => `%${Number(val).toFixed(2)}`} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line
                          type="monotone"
                          dataKey="baseline_stockout_pct"
                          name="Baseline"
                          stroke="#9AA9A1"
                          strokeDasharray="5 5"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="pricing_stockout_pct"
                          name="Sadece RL"
                          stroke="#D96B27"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="full_stockout_pct"
                          name="EQUORA Tam Döngü"
                          stroke="#1B4332"
                          strokeWidth={2.5}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {activeChartTab === "drift_retrain" && (
                <div className="space-y-6">
                  {/* Retrain Öncesi / Sonrası 4'lü Hairline Özet Şeridi */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-serif text-[18px] font-semibold text-[#12261C]">
                          Kapalı Döngü Adaptif Yeniden Eğitim (hurdle_v1 → hurdle_v2_adapted)
                        </h3>
                        <p className="text-[12.5px] text-[#52645B]">
                          Gün 1–30 yeni rejim verisi (%100 ağırlık) + tarihsel harman (%30) ile
                          Gün 31–60 Out-of-Time penceresinde doğrulanmıştır.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={retrainBusy}
                        onClick={() => void handleTriggerRetrain()}
                        className="eq-btn-primary inline-flex items-center gap-2 px-4 text-[12.5px] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${retrainBusy ? "animate-spin" : ""}`}
                        />
                        {retrainBusy ? "Eğitiliyor..." : "Yeni Rejime Göre Yeniden Eğit"}
                      </button>
                    </div>

                    {retrainReport?.available &&
                    retrainReport.before &&
                    retrainReport.after &&
                    retrainReport.improvement ? (
                      <div className="border border-[#E4DFD3] rounded-[10px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E4DFD3] bg-[#F8F6F1]/50">
                        <div className="p-4">
                          <div className="text-[11.5px] text-[#52645B]">PR-AUC (OOT 31–60)</div>
                          <div className="font-mono text-[16px] font-semibold text-[#12261C] eq-num flex items-center gap-1.5 mt-1">
                            <span className="text-[#52645B] font-normal">
                              {retrainReport.before.pr_auc.toFixed(4)}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#2D6A4F]" />
                            <span>{retrainReport.after.pr_auc.toFixed(4)}</span>
                          </div>
                          <div className="font-mono text-[11.5px] text-[#2D6A4F] mt-1 eq-num">
                            {retrainReport.improvement.pr_auc_delta >= 0 ? "+" : ""}
                            {retrainReport.improvement.pr_auc_delta.toFixed(4)}
                          </div>
                        </div>

                        <div className="p-4">
                          <div className="text-[11.5px] text-[#52645B]">Brier Score (↓)</div>
                          <div className="font-mono text-[16px] font-semibold text-[#1B4332] eq-num flex items-center gap-1.5 mt-1">
                            <span className="text-[#52645B] font-normal">
                              {retrainReport.before.brier_score.toFixed(4)}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#2D6A4F]" />
                            <span>{retrainReport.after.brier_score.toFixed(4)}</span>
                          </div>
                          <div className="font-mono text-[11.5px] text-[#2D6A4F] mt-1 eq-num">
                            -%{retrainReport.improvement.brier_reduction_pct.toFixed(1)} azalım
                          </div>
                        </div>

                        <div className="p-4">
                          <div className="text-[11.5px] text-[#52645B]">Birleşik WAPE (↓)</div>
                          <div className="font-mono text-[16px] font-semibold text-[#1B4332] eq-num flex items-center gap-1.5 mt-1">
                            <span className="text-[#52645B] font-normal">
                              %{retrainReport.before.wape_pct.toFixed(1)}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#2D6A4F]" />
                            <span>%{retrainReport.after.wape_pct.toFixed(1)}</span>
                          </div>
                          <div className="font-mono text-[11.5px] text-[#2D6A4F] mt-1 eq-num">
                            {retrainReport.improvement.wape_delta_pp.toFixed(2)} puan
                          </div>
                        </div>

                        <div className="p-4">
                          <div className="text-[11.5px] text-[#52645B]">
                            MAE &amp; Kalibrasyon Sapması (↓)
                          </div>
                          <div className="font-mono text-[16px] font-semibold text-[#1B4332] eq-num flex items-center gap-1.5 mt-1">
                            <span className="text-[#52645B] font-normal">
                              {retrainReport.before.mae_units.toFixed(2)}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-[#2D6A4F]" />
                            <span>{retrainReport.after.mae_units.toFixed(2)} ad</span>
                          </div>
                          <div className="font-mono text-[11.5px] text-[#52645B] mt-1 eq-num">
                            Sapma: %{retrainReport.improvement.calibration_gap_before_pct.toFixed(1)} → %
                            {retrainReport.improvement.calibration_gap_after_pct.toFixed(1)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <SkeletonRows rows={2} columns={4} />
                    )}
                  </div>

                  {/* Haftalık Drift Grafiği & Tablosu (0 turuncu hap yığını!) */}
                  {activeDrift && (
                    <div className="pt-4 border-t border-[#E4DFD3] space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-[13px] text-[#52645B]">
                          Maks. haftalık PSI:{" "}
                          <strong className="font-mono text-[#12261C] eq-num">
                            {activeDrift.max_weekly_psi.toFixed(3)}
                          </strong>{" "}
                          · Referans PR-AUC:{" "}
                          <strong className="font-mono text-[#12261C] eq-num">
                            {activeDrift.reference_pr_auc.toFixed(4)}
                          </strong>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {["EQUORA_FULL", "EQUORA_PRICING_ONLY", "BASELINE_NO_ACTION"].map(
                            (scen) => (
                              <button
                                key={scen}
                                type="button"
                                onClick={() => setDriftScenario(scen)}
                                className={`px-3 py-1 rounded-[6px] text-[12px] font-medium border transition-colors ${
                                  driftScenario === scen
                                    ? "bg-[#133122] text-white border-[#133122]"
                                    : "bg-white text-[#52645B] border-[#E4DFD3] hover:text-[#12261C]"
                                }`}
                              >
                                {formatScenarioNameTr(scen)}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <div className="lg:col-span-5 h-[240px] w-full min-w-0">
                          <ResponsiveContainer width="100%" height={240}>
                            <LineChart data={driftChartData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD3" />
                              <XAxis dataKey="week" tick={{ fill: "#52645B", fontSize: 11 }} />
                              <YAxis tick={{ fill: "#52645B", fontSize: 11 }} />
                              <Tooltip />
                              <Legend wrapperStyle={{ fontSize: 12 }} />
                              <Line
                                type="monotone"
                                dataKey="PSI (risk_index)"
                                stroke="#B93815"
                                strokeWidth={2}
                                isAnimationActive={false}
                              />
                              <Line
                                type="monotone"
                                dataKey="PR-AUC"
                                stroke="#1B4332"
                                strokeWidth={2.5}
                                isAnimationActive={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>

                        <div className="lg:col-span-7 overflow-x-auto border border-[#E4DFD3] rounded-[10px]">
                          <table className="w-full text-left border-collapse text-[12.5px]">
                            <thead>
                              <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1] text-[11px] font-semibold uppercase text-[#52645B]">
                                <th className="py-2 px-3">Hafta</th>
                                <th className="py-2 px-3 text-right">PSI</th>
                                <th className="py-2 px-3 text-right">PR-AUC</th>
                                <th className="py-2 px-3 text-right">WAPE</th>
                                <th className="py-2 px-3 text-right">Durum</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E4DFD3]">
                              {(activeDrift.weekly_metrics ?? []).map((w) => {
                                const drifted = Boolean(
                                  w.retrain_recommended || (w.max_psi ?? 0) >= 0.25
                                );
                                return (
                                  <tr key={w.week}>
                                    <td className="py-2 px-3 font-medium text-[#12261C]">
                                      Hafta {w.week}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono eq-num">
                                      {(w.psi_risk_index ?? 0).toFixed(3)}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono eq-num">
                                      {w.pr_auc !== null ? w.pr_auc.toFixed(4) : "—"}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono eq-num">
                                      {w.wape_pct !== null ? `%${w.wape_pct.toFixed(1)}` : "—"}
                                    </td>
                                    <td className="py-2 px-3 text-right">
                                      <span
                                        className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                                          drifted ? "text-[#B93815]" : "text-[#2D6A4F]"
                                        }`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${
                                            drifted ? "bg-[#B93815]" : "bg-[#2D6A4F]"
                                          }`}
                                        />
                                        {drifted ? "Drift" : "Normal"}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
};
