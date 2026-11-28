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
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FastForward,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { equoraApi } from "../api/client";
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
  formatSignedPct,
  formatTL,
} from "../utils/formatters";

export const DigitalTwinPage: React.FC = () => {
  const [state, setState] = useState<TwinStateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const handleTriggerRetrain = async () => {
    setRetrainBusy(true);
    setError(null);
    try {
      const res = await equoraApi.triggerTwinRetrain(true, 60, 30);
      setRetrainReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kapalı döngü yeniden eğitim başarısız.");
    } finally {
      setRetrainBusy(false);
    }
  };

  useEffect(() => {
    void loadState(false);
  }, [loadState]);

  const handleSwitchToPrecomputed = async () => {
    setBusyAction("precomputed");
    try {
      const res = await equoraApi.getTwinState(true);
      setState(res);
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simülasyon ilerletilemedi.");
    } finally {
      setBusyAction(null);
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
      week: `Hafta ${w.week}`,
      "PSI (risk_index)": Number((w.psi_risk_index ?? 0).toFixed(3)),
      "PR-AUC": w.pr_auc !== null ? Number(w.pr_auc.toFixed(3)) : null,
    }));
  }, [activeDrift]);

  const isLive = state?.mode === "live_interactive";

  return (
    <div className="space-y-6">
      {/* Başlık */}
      <section>
        <h1 className="text-[28px] md:text-[32px] font-extrabold text-[#1F4D36] leading-tight">
          60 günlük kapalı döngü market ikizi
        </h1>
        <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
          Ortak Rastgele Sayılar (CRN) altında 3 senaryoyu paralel yarıştırın; dinamik fiyatlama, akıllı sipariş ve Performative Drift etkilerini gün gün izleyin.
        </p>
      </section>

      {error && (
        <div className="bg-[#FDE3CC] border border-[#C2410C]/30 text-[#8A3F05] rounded-[16px] px-5 py-4 text-[14px] font-bold">
          {error}
        </div>
      )}

      {/* Etkileşimli Kontrol Çubuğu */}
      <section className="eq-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Mod Seçici */}
          <div className="inline-flex bg-[#FBF6EC] p-1 rounded-[14px] border border-[#EADFC8]">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSwitchToPrecomputed()}
              className={`px-3.5 min-h-[38px] rounded-[10px] text-[13px] font-extrabold transition-colors ${
                !isLive
                  ? "bg-[#1F4D36] text-[#FBF6EC]"
                  : "text-[#4A5A50] hover:text-[#1F4D36]"
              }`}
            >
              60 Günlük Hazır Koşu
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleResetLive()}
              className={`px-3.5 min-h-[38px] rounded-[10px] text-[13px] font-extrabold transition-colors ${
                isLive
                  ? "bg-[#1F4D36] text-[#FBF6EC]"
                  : "text-[#4A5A50] hover:text-[#1F4D36]"
              }`}
            >
              Canlı Adım-Adım Mod
            </button>
          </div>

          {/* Gün Sayacı & Bütünlük Rozeti */}
          {state && (
            <div className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
              <span className="px-3.5 py-1.5 rounded-full bg-[#D9EFE1] text-[#1F4D36] font-extrabold">
                Gün {state.current_day} / {state.max_days}
              </span>
              {state.sim_start_date && (
                <span className="text-[#4A5A50]">
                  {formatDateTr(state.sim_start_date)} →{" "}
                  {state.sim_end_date ? formatDateTr(state.sim_end_date) : "Başlangıç"}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FBF6EC] border border-[#EADFC8] text-[#2F7D4F] text-[12px] font-extrabold">
                <ShieldCheck className="w-3.5 h-3.5" />
                {state.total_negative_stock_count} negatif stok
              </span>
            </div>
          )}
        </div>

        {/* Simülasyon Butonları */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null || (isLive && (state?.current_day ?? 0) >= (state?.max_days ?? 60))}
            onClick={() => void handleAdvance(1)}
            className="eq-btn-primary inline-flex items-center gap-1.5 px-4 text-[13px] disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {busyAction === "step-1" ? "Hesaplanıyor..." : "+1 Gün İlerlet"}
          </button>
          <button
            type="button"
            disabled={busyAction !== null || (isLive && (state?.current_day ?? 0) >= (state?.max_days ?? 60))}
            onClick={() => void handleAdvance(7)}
            className="eq-btn-orange inline-flex items-center gap-1.5 px-4 text-[13px] disabled:opacity-50"
          >
            <FastForward className="w-4 h-4" />
            {busyAction === "step-7" ? "7 Gün Koşuluyor..." : "+7 Gün İlerlet"}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleResetLive()}
            className="eq-btn-secondary inline-flex items-center gap-1.5 px-3.5 text-[13px] disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            {busyAction === "reset" ? "Başlatılıyor..." : "Sıfırla (Gün 0)"}
          </button>
        </div>
      </section>

      {/* 3 Senaryo Karşılaştırma Kartları */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {(state?.scenario_summaries ?? []).map((s: TwinScenarioSummary) => {
          const isFull = s.scenario === "EQUORA_FULL";
          const isPricing = s.scenario === "EQUORA_PRICING_ONLY";
          return (
            <div
              key={s.scenario}
              className={`rounded-[20px] p-6 transition-all ${
                isFull
                  ? "bg-white border-2 border-[#1F4D36] shadow-sm"
                  : "eq-card"
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-4">
                <div>
                  <div className="text-[12px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                    {s.scenario}
                  </div>
                  <h2 className="text-[18px] font-extrabold text-[#1F4D36] mt-0.5">
                    {formatScenarioNameTr(s.scenario)}
                  </h2>
                </div>
                {isFull && (
                  <span className="eq-chip-donation px-2.5 py-1 text-[11px] shrink-0">
                    Önerilen Tam Döngü
                  </span>
                )}
                {isPricing && (
                  <span className="eq-chip-discount px-2.5 py-1 text-[11px] shrink-0">
                    Sadece RL
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70">
                  <div className="text-[11px] font-bold text-[#4A5A50]">Toplam Fire</div>
                  <div className="text-[20px] font-extrabold text-[#1F4D36] mt-0.5">
                    {formatNumber(s.total_waste_units)}
                  </div>
                  <div
                    className={`text-[12px] font-extrabold ${
                      s.waste_reduction_vs_baseline_pct > 0
                        ? "text-[#2F7D4F]"
                        : "text-[#4A5A50]"
                    }`}
                  >
                    {s.scenario === "BASELINE_NO_ACTION"
                      ? "Referans"
                      : `-${formatPct(s.waste_reduction_vs_baseline_pct, 1)}`}
                  </div>
                </div>

                <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70">
                  <div className="text-[11px] font-bold text-[#4A5A50]">Önlenen CO₂e</div>
                  <div className="text-[20px] font-extrabold text-[#2F7D4F] mt-0.5">
                    {formatNumber(s.co2_saved_vs_baseline_kg / 1000, 1)} ton
                  </div>
                  <div className="text-[12px] font-bold text-[#4A5A50]">
                    Kalan: {formatNumber(s.total_waste_co2_kg / 1000, 1)} ton
                  </div>
                </div>

                <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70">
                  <div className="text-[11px] font-bold text-[#4A5A50]">
                    Sosyal-Ekonomik Değer
                  </div>
                  <div className="text-[17px] font-extrabold text-[#1F4D36] mt-0.5">
                    {formatTL(s.total_social_economic_value_tl)}
                  </div>
                  <div
                    className={`text-[12px] font-extrabold ${
                      s.social_econ_lift_vs_baseline_tl > 0
                        ? "text-[#2F7D4F]"
                        : s.social_econ_lift_vs_baseline_tl < 0
                        ? "text-[#C2410C]"
                        : "text-[#4A5A50]"
                    }`}
                  >
                    {s.scenario === "BASELINE_NO_ACTION"
                      ? "Referans"
                      : `${s.social_econ_lift_vs_baseline_tl >= 0 ? "+" : ""}${formatTL(
                          s.social_econ_lift_vs_baseline_tl
                        )}`}
                  </div>
                </div>

                <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70">
                  <div className="text-[11px] font-bold text-[#4A5A50]">
                    Ort. Stockout &amp; Bağış
                  </div>
                  <div className="text-[17px] font-extrabold text-[#1F4D36] mt-0.5">
                    {formatPct(s.avg_stockout_rate_pct, 2)}
                  </div>
                  <div className="text-[12px] font-bold text-[#4A5A50]">
                    Bağış: {formatNumber(s.total_social_aid_pool_units)} adet
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* 2x2 Recharts Zaman Serisi Grafikleri */}
      {loading && !state ? (
        <div className="eq-card p-12 text-center text-[#4A5A50] font-bold">
          Digital Twin grafikleri yükleniyor...
        </div>
      ) : (state?.daily_series ?? []).length === 0 ? (
        <div className="eq-card p-10 text-center space-y-2">
          <div className="text-[18px] font-extrabold text-[#1F4D36]">
            Simülasyon Gün 0&apos;da hazır!
          </div>
          <p className="text-[14px] font-semibold text-[#4A5A50]">
            Grafiklerin canlı akmasını görmek için yukarıdan <strong>+1 Gün İlerlet</strong>{" "}
            veya <strong>+7 Gün İlerlet</strong> butonuna tıklayın.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Grafik 1: Kümülatif Fire Adedi */}
          <div className="eq-card p-6 min-w-0">
            <h3 className="text-[17px] font-extrabold text-[#1F4D36]">
              Kümülatif Fire Adedi (3 Senaryo)
            </h3>
            <p className="text-[12px] font-semibold text-[#4A5A50] mb-3">
              EQUORA Tam Döngü (yeşil), 60 gün sonunda fireyi %51,15 azaltır.
            </p>
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={state?.daily_series ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" />
                  <XAxis dataKey="day_idx" tick={{ fill: "#4A5A50", fontSize: 12 }} />
                  <YAxis tick={{ fill: "#4A5A50", fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700 }} />
                  <Line
                    type="monotone"
                    dataKey="baseline_cum_waste"
                    name="Baseline"
                    stroke="#8B968F"
                    strokeDasharray="5 5"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="pricing_cum_waste"
                    name="Sadece RL İndirim"
                    stroke="#F08A3C"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="full_cum_waste"
                    name="EQUORA Tam Döngü"
                    stroke="#2F7D4F"
                    strokeWidth={3}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Grafik 2: Kümülatif Sosyal-Ekonomik Değer */}
          <div className="eq-card p-6 min-w-0">
            <h3 className="text-[17px] font-extrabold text-[#1F4D36]">
              Kümülatif Sosyal-Ekonomik Değer (₺)
            </h3>
            <p className="text-[12px] font-semibold text-[#4A5A50] mb-3">
              Net kâr + EQUORA komisyonu + karbon gölge değeri toplamı.
            </p>
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={state?.daily_series ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" />
                  <XAxis dataKey="day_idx" tick={{ fill: "#4A5A50", fontSize: 12 }} />
                  <YAxis
                    tick={{ fill: "#4A5A50", fontSize: 11 }}
                    tickFormatter={(v) => `${(Number(v) / 1_000_000).toFixed(1)}M`}
                  />
                  <Tooltip formatter={(val) => formatTL(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700 }} />
                  <Line
                    type="monotone"
                    dataKey="baseline_cum_social_econ_tl"
                    name="Baseline"
                    stroke="#8B968F"
                    strokeDasharray="5 5"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="pricing_cum_social_econ_tl"
                    name="Sadece RL İndirim"
                    stroke="#F08A3C"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="full_cum_social_econ_tl"
                    name="EQUORA Tam Döngü"
                    stroke="#2F7D4F"
                    strokeWidth={3}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Grafik 3: Kümülatif Önlenen CO2 (ton) */}
          <div className="eq-card p-6 min-w-0">
            <h3 className="text-[17px] font-extrabold text-[#1F4D36]">
              Kümülatif Önlenen Karbon Salımı (ton CO₂e)
            </h3>
            <p className="text-[12px] font-semibold text-[#4A5A50] mb-3">
              Baseline senaryosuna kıyasla engellenen toplam sera gazı salımı.
            </p>
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={state?.daily_series ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" />
                  <XAxis dataKey="day_idx" tick={{ fill: "#4A5A50", fontSize: 12 }} />
                  <YAxis tick={{ fill: "#4A5A50", fontSize: 12 }} />
                  <Tooltip formatter={(val) => `${formatNumber(Number(val), 2)} ton`} />
                  <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700 }} />
                  <Area
                    type="monotone"
                    dataKey="pricing_prevented_co2_tons"
                    name="Sadece RL İndirim"
                    stroke="#F08A3C"
                    fill="#FDE3CC"
                    fillOpacity={0.55}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="full_prevented_co2_tons"
                    name="EQUORA Tam Döngü"
                    stroke="#2F7D4F"
                    fill="#8FD3A8"
                    fillOpacity={0.55}
                    strokeWidth={2.5}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Grafik 4: Günlük Stockout (%) */}
          <div className="eq-card p-6 min-w-0">
            <h3 className="text-[17px] font-extrabold text-[#1F4D36]">
              Günlük Yok Satma (Stockout) Oranı (%)
            </h3>
            <p className="text-[12px] font-semibold text-[#4A5A50] mb-3">
              Sipariş azaltımında müşteri hizmet seviyesinin %3 bandı altında korunması.
            </p>
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={state?.daily_series ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" />
                  <XAxis dataKey="day_idx" tick={{ fill: "#4A5A50", fontSize: 12 }} />
                  <YAxis
                    tick={{ fill: "#4A5A50", fontSize: 12 }}
                    tickFormatter={(v) => `%${v}`}
                  />
                  <Tooltip formatter={(val) => `%${Number(val).toFixed(2)}`} />
                  <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700 }} />
                  <Line
                    type="monotone"
                    dataKey="baseline_stockout_pct"
                    name="Baseline"
                    stroke="#8B968F"
                    strokeDasharray="5 5"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="pricing_stockout_pct"
                    name="Sadece RL"
                    stroke="#F08A3C"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="full_stockout_pct"
                    name="EQUORA Tam"
                    stroke="#1F4D36"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {/* Feedback-Loop & Performative Drift İzleme Paneli */}
      {activeDrift && (
        <section className="eq-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[20px] font-extrabold text-[#1F4D36]">
                Feedback-Loop &amp; Performative Drift İzleyici
              </h2>
              <p className="text-[13px] font-semibold text-[#4A5A50] mt-0.5">
                AI kendi kararlarıyla satış dağılımını değiştirdiğinde oluşan özellik kayması (PSI) ve model performans değişimi (PR-AUC / WAPE).
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {["EQUORA_FULL", "EQUORA_PRICING_ONLY", "BASELINE_NO_ACTION"].map(
                (scen) => (
                  <button
                    key={scen}
                    type="button"
                    onClick={() => setDriftScenario(scen)}
                    className={`px-3 py-1.5 rounded-[10px] text-[12px] font-extrabold ${
                      driftScenario === scen
                        ? "bg-[#1F4D36] text-[#FBF6EC]"
                        : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8]"
                    }`}
                  >
                    {formatScenarioNameTr(scen)}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Retrain Uyarı Bandı */}
          {activeDrift.retrain_recommended ? (
            <div className="bg-[#FDE3CC] border border-[#C2410C]/40 rounded-[16px] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-[#C2410C] shrink-0 mt-0.5" />
                <div>
                  <div className="text-[14px] font-extrabold text-[#8A3F05]">
                    Yeniden Eğitim Öneriliyor (Performative Drift Tespit Edildi)
                  </div>
                  <div className="text-[13px] font-semibold text-[#8A3F05]/90 mt-0.5">
                    Maksimum haftalık PSI:{" "}
                    <strong>{activeDrift.max_weekly_psi.toFixed(3)}</strong> (eşik: 0.25) ·
                    Referans PR-AUC:{" "}
                    <strong>{activeDrift.reference_pr_auc.toFixed(4)}</strong> · En düşük
                    haftalık PR-AUC:{" "}
                    <strong>
                      {activeDrift.min_weekly_pr_auc !== null
                        ? activeDrift.min_weekly_pr_auc.toFixed(4)
                        : "—"}
                    </strong>
                    . Dinamik indirim ve yeni sipariş rejimi stok dağılımını iyileştirdiği için
                    Hurdle modelinin periyodik yeniden eğitilmesi önerilir.
                  </div>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#C2410C] text-white text-[12px] font-extrabold">
                Retrain Gerekli
              </span>
            </div>
          ) : (
            <div className="bg-[#D9EFE1] border border-[#2F7D4F]/30 rounded-[16px] p-4 flex items-center gap-3 text-[#1F4D36] text-[14px] font-bold">
              <CheckCircle2 className="w-5 h-5 text-[#2F7D4F]" />
              <span>
                Şu ana kadar gözlenen günlerde özellik dağılımı kararlı (Maks. PSI:{" "}
                {activeDrift.max_weekly_psi.toFixed(3)}).
              </span>
            </div>
          )}

          {/* Kapalı Döngü Yeniden Eğitim (Retrain) Kanıtı Kartı */}
          <div className="bg-[#FBF6EC] border border-[#EADFC8] rounded-[18px] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="eq-chip-donation px-3 py-0.5 text-[11px] uppercase tracking-wider">
                    MLOps Kapalı Döngü Çözümü
                  </span>
                  {retrainReport?.available && retrainReport.improvement?.alarm_cleared && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#2F7D4F] text-white text-[11px] font-extrabold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Performative Shift Toparlandı
                    </span>
                  )}
                </div>
                <h3 className="text-[18px] font-extrabold text-[#1F4D36] mt-1.5">
                  Kapalı Döngü Yeniden Eğitim (Retrain) Kanıtı — Statik v1 vs Adaptif v2
                </h3>
                <p className="text-[13px] font-semibold text-[#4A5A50]">
                  Gün 1..30 yeni rejim verisi (%100 ağırlık) + tarihsel eğitim (%30 ağırlık) harmanıyla eğitilip, Gün 31..60 (DTE 2..4) Out-of-Time penceresinde test edilmiştir.
                </p>
              </div>

              <button
                type="button"
                disabled={retrainBusy}
                onClick={() => void handleTriggerRetrain()}
                className="eq-btn-primary inline-flex items-center gap-2 px-4 text-[13px] disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${retrainBusy ? "animate-spin" : ""}`} />
                {retrainBusy ? "Yeni Rejim Eğitiliyor..." : "Yeni Rejime Göre Yeniden Eğit"}
              </button>
            </div>

            {retrainReport?.available &&
            retrainReport.before &&
            retrainReport.after &&
            retrainReport.improvement ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {/* PR-AUC */}
                <div className="bg-white rounded-[14px] p-4 border border-[#EADFC8]">
                  <div className="text-[12px] font-bold text-[#4A5A50]">PR-AUC (OOT 31–60)</div>
                  <div className="flex items-center gap-2 mt-1.5 text-[18px] font-extrabold text-[#1F4D36]">
                    <span className="text-[#4A5A50] text-[15px]">
                      {retrainReport.before.pr_auc.toFixed(4)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#2F7D4F]" />
                    <span>{retrainReport.after.pr_auc.toFixed(4)}</span>
                  </div>
                  <span
                    className={`inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                      retrainReport.improvement.pr_auc_delta >= 0
                        ? "bg-[#D9EFE1] text-[#2F7D4F]"
                        : "bg-[#FDE3CC] text-[#8A3F05]"
                    }`}
                  >
                    {retrainReport.improvement.pr_auc_delta >= 0 ? "+" : ""}
                    {retrainReport.improvement.pr_auc_delta.toFixed(4)}
                  </span>
                </div>

                {/* Brier Score */}
                <div className="bg-white rounded-[14px] p-4 border border-[#EADFC8]">
                  <div className="text-[12px] font-bold text-[#4A5A50]">Brier Score (Kalibrasyon ↓)</div>
                  <div className="flex items-center gap-2 mt-1.5 text-[18px] font-extrabold text-[#1F4D36]">
                    <span className="text-[#4A5A50] text-[15px]">
                      {retrainReport.before.brier_score.toFixed(4)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#2F7D4F]" />
                    <span className="text-[#2F7D4F]">
                      {retrainReport.after.brier_score.toFixed(4)}
                    </span>
                  </div>
                  <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-[#D9EFE1] text-[#2F7D4F] text-[11px] font-extrabold">
                    -%{retrainReport.improvement.brier_reduction_pct.toFixed(1)} hata azalımı
                  </span>
                </div>

                {/* WAPE */}
                <div className="bg-white rounded-[14px] p-4 border border-[#EADFC8]">
                  <div className="text-[12px] font-bold text-[#4A5A50]">Birleşik WAPE (↓)</div>
                  <div className="flex items-center gap-2 mt-1.5 text-[18px] font-extrabold text-[#1F4D36]">
                    <span className="text-[#4A5A50] text-[15px]">
                      %{retrainReport.before.wape_pct.toFixed(1)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#2F7D4F]" />
                    <span className="text-[#2F7D4F]">
                      %{retrainReport.after.wape_pct.toFixed(1)}
                    </span>
                  </div>
                  <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-[#D9EFE1] text-[#2F7D4F] text-[11px] font-extrabold">
                    {retrainReport.improvement.wape_delta_pp.toFixed(2)} puan
                  </span>
                </div>

                {/* Kalibrasyon Farkı & MAE */}
                <div className="bg-white rounded-[14px] p-4 border border-[#EADFC8]">
                  <div className="text-[12px] font-bold text-[#4A5A50]">MAE &amp; Olasılık Sapması (↓)</div>
                  <div className="flex items-center gap-2 mt-1.5 text-[18px] font-extrabold text-[#1F4D36]">
                    <span className="text-[#4A5A50] text-[15px]">
                      {retrainReport.before.mae_units.toFixed(2)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#2F7D4F]" />
                    <span className="text-[#2F7D4F]">
                      {retrainReport.after.mae_units.toFixed(2)} adet
                    </span>
                  </div>
                  <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-[#D9EFE1] text-[#1F4D36] text-[11px] font-extrabold">
                    Sapma: %{retrainReport.improvement.calibration_gap_before_pct.toFixed(1)} → %
                    {retrainReport.improvement.calibration_gap_after_pct.toFixed(1)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-[13px] font-semibold text-[#4A5A50]">
                Henüz kapalı döngü adaptif yeniden eğitim raporu üretilmedi. Yukarıdaki butonla
                `hurdle_v2_adapted` modelini eğitebilirsiniz.
              </div>
            )}
          </div>

          {driftChartData.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
              <div className="lg:col-span-2 h-[240px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={driftChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EADFC8" />
                    <XAxis dataKey="week" tick={{ fill: "#4A5A50", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#4A5A50", fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700 }} />
                    <Line
                      type="monotone"
                      dataKey="PSI (risk_index)"
                      stroke="#C2410C"
                      strokeWidth={2.5}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="PR-AUC"
                      stroke="#2F7D4F"
                      strokeWidth={2.5}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="lg:col-span-3 overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px] min-w-[540px]">
                  <thead>
                    <tr className="border-b border-[#EADFC8] text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                      <th className="py-2 pr-2">Hafta</th>
                      <th className="py-2 px-2">Gün</th>
                      <th className="py-2 px-2 text-right">Gözlem</th>
                      <th className="py-2 px-2 text-right">Fire %</th>
                      <th className="py-2 px-2 text-right">PSI</th>
                      <th className="py-2 px-2 text-right">PR-AUC</th>
                      <th className="py-2 px-2 text-right">WAPE %</th>
                      <th className="py-2 pl-2 text-right">Durum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EADFC8]/70">
                    {activeDrift.weekly_metrics.map((w) => (
                      <tr key={w.week}>
                        <td className="py-2 pr-2 font-extrabold text-[#1F4D36]">
                          Hafta {w.week}
                        </td>
                        <td className="py-2 px-2 text-[#4A5A50] font-semibold">
                          {w.day_range}
                        </td>
                        <td className="py-2 px-2 text-right font-bold">
                          {w.evaluated_obs}
                        </td>
                        <td className="py-2 px-2 text-right font-bold">
                          {formatPct(w.actual_waste_rate_pct, 1)}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-extrabold ${
                            w.max_psi >= 0.25 ? "text-[#C2410C]" : "text-[#2F7D4F]"
                          }`}
                        >
                          {w.max_psi.toFixed(3)}
                        </td>
                        <td className="py-2 px-2 text-right font-bold">
                          {w.pr_auc !== null ? w.pr_auc.toFixed(3) : "—"}
                        </td>
                        <td className="py-2 px-2 text-right font-bold">
                          {w.wape_pct !== null ? formatSignedPct(w.wape_pct, 1).replace("+", "") : "—"}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          {w.retrain_recommended ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#FDE3CC] text-[#8A3F05] text-[11px] font-extrabold">
                              Drift
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#D9EFE1] text-[#1F4D36] text-[11px] font-extrabold">
                              Normal
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
