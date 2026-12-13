import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  Car,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Home,
  Leaf,
  Lock,
  Search,
  ShieldCheck,
  Store,
  Trees,
  XCircle,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { CarbonCertificateModal } from "../components/CarbonCertificateModal";
import { EquoraLogo } from "../components/EquoraLogo";
import type {
  AppRoute,
  CarbonCertificateSummary,
  CertificateVerifyResponse,
} from "../types/equora";
import { formatNumber, formatProductNameTr, formatTL } from "../utils/formatters";

interface CertificateVerifyPageProps {
  initialCertNo: string | null;
  onNavigate: (route: AppRoute) => void;
  onChangeCertNo: (certNo: string) => void;
}

export const CertificateVerifyPage: React.FC<CertificateVerifyPageProps> = ({
  initialCertNo,
  onNavigate,
  onChangeCertNo,
}) => {
  const [inputCode, setInputCode] = useState<string>(initialCertNo ?? "");
  const [result, setResult] = useState<CertificateVerifyResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);
  const [modalCert, setModalCert] = useState<CarbonCertificateSummary | null>(null);

  const runVerify = useCallback(async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setNotFoundMsg(null);
    try {
      const res = await equoraApi.verifyCarbonCertificate(clean);
      setResult(res);
    } catch (err) {
      setResult(null);
      setNotFoundMsg(
        err instanceof Error
          ? err.message
          : `'${clean}' seri numaralı sertifika kayıt defterinde bulunamadı.`
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCertNo) {
      setInputCode(initialCertNo);
      void runVerify(initialCertNo);
    }
  }, [initialCertNo, runVerify]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputCode.trim().toUpperCase();
    if (!clean) return;
    onChangeCertNo(clean);
    void runVerify(clean);
  };

  const cert = result?.certificate ?? null;

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#12261C]">
      <CarbonCertificateModal
        certificate={modalCert}
        onClose={() => setModalCert(null)}
      />

      {/* Tam Genişlik Koyu Orman Denetim Üst Barı */}
      <header className="bg-[#133122] text-[#F8F6F1] border-b border-white/10">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <EquoraLogo width={32} height={29} />
            <div>
              <div className="text-[14px] font-semibold tracking-[0.2em] leading-none text-white">
                EQUORA dMRV
              </div>
              <div className="text-[11px] text-[#8FA89B] mt-0.5">
                Bağımsız Sertifika Doğrulama Kayıt Defteri
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("/")}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-[8px] text-[#C5D6CC] hover:text-white hover:bg-white/10 text-[12.5px] font-medium transition-colors"
            >
              <Home className="w-3.5 h-3.5" />
              Anasayfa
            </button>
            <button
              type="button"
              onClick={() => onNavigate("/market")}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-[8px] bg-[#F8F6F1] text-[#133122] hover:bg-white text-[12.5px] font-semibold transition-colors"
            >
              <Store className="w-3.5 h-3.5" />
              Market Paneli
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1120px] mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Seri No Sorgulama */}
        <section className="bg-white border border-[#E4DFD3] rounded-[12px] p-5 space-y-3">
          <div>
            <h1 className="font-serif text-[22px] font-semibold text-[#12261C]">
              Kriptografik Karbon Sertifikası Doğrulama
            </h1>
            <p className="text-[13px] text-[#52645B] mt-0.5">
              Seri numarasını girerek kilitli teslimat kalemlerinden canlı SHA-256 bütünlüğünü
              kontrol edin.
            </p>
          </div>
          <form onSubmit={handleSubmit} className="flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-[#52645B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                placeholder="Örn. EQ-CO2-2026-ALL-0001 veya EQ-CO2-2026-S1-0001"
                className="w-full h-10 pl-10 pr-4 rounded-[8px] bg-[#F8F6F1] border border-[#E4DFD3] text-[13.5px] font-mono font-semibold text-[#12261C] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !inputCode.trim()}
              className="eq-btn-primary px-5 !min-h-[40px] text-[13px] disabled:opacity-45"
            >
              {loading ? "Doğrulanıyor..." : "SHA-256 Doğrula"}
            </button>
          </form>
        </section>

        {/* Bulunamadı */}
        {notFoundMsg && (
          <section className="bg-[#FDF0EC] border border-[#B93815]/35 rounded-[12px] p-5 flex items-start gap-3.5">
            <XCircle className="w-6 h-6 text-[#B93815] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-serif text-[18px] font-semibold text-[#B93815]">
                Sertifika Kayıt Defterinde Bulunamadı
              </h2>
              <p className="text-[13px] text-[#8E2A10]">{notFoundMsg}</p>
            </div>
          </section>
        )}

        {/* Doğrulama Sonucu */}
        {result && cert && (
          <div className="space-y-6">
            {/* Bütünlük Bandı */}
            <section
              className={`rounded-[12px] p-6 border flex flex-wrap items-center justify-between gap-4 ${
                result.integrity_verified
                  ? "bg-[#E4F2EA] border-[#2D6A4F]/40 text-[#133122]"
                  : "bg-[#FDF0EC] border-[#B93815]/40 text-[#8E2A10]"
              }`}
            >
              <div className="flex items-start gap-3.5">
                {result.integrity_verified ? (
                  <CheckCircle2 className="w-7 h-7 text-[#2D6A4F] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-7 h-7 text-[#B93815] shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#2D6A4F]">
                    Canlı Denetim · {new Date(result.verified_at).toLocaleString("tr-TR")}
                  </div>
                  <h2 className="font-serif text-[21px] font-semibold mt-0.5">
                    {result.integrity_verified
                      ? "Belge Orijinal · Kriptografik Bütünlük Doğrulandı (SHA-256)"
                      : "Bütünlük Uyuşmazlığı Tespit Edildi"}
                  </h2>
                  <p className="text-[13px] mt-1">
                    {result.verification_message_tr} ·{" "}
                    <strong className="font-mono eq-num">{result.locked_items_count}</strong>{" "}
                    teslimat kalemi çifte sayıma karşı kilitlidir.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalCert(cert)}
                  className="eq-btn-primary px-4 text-[12.5px] inline-flex items-center gap-1.5"
                >
                  <Award className="w-3.5 h-3.5 text-[#74C69D]" />
                  Resmi A4 Belge / PDF
                </button>
                <a
                  href={equoraApi.getCertificateExportUrl(cert.cert_no, "json")}
                  download={`${cert.cert_no}_dmrv_audit.json`}
                  className="eq-btn-secondary px-3 text-[12px] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON
                </a>
                <a
                  href={equoraApi.getCertificateExportUrl(cert.cert_no, "csv")}
                  download={`${cert.cert_no}_dmrv_audit.csv`}
                  className="eq-btn-secondary px-3 text-[12px] inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  CSV
                </a>
              </div>
            </section>

            {/* Tek Yatay Hairline 4'lü Net Muhasebe Şeridi */}
            <section className="bg-white border border-[#E4DFD3] rounded-[12px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E4DFD3]">
              <div className="p-5 bg-[#133122] text-[#F8F6F1] rounded-tl-[12px] lg:rounded-l-[12px]">
                <div className="text-[12px] text-[#C5D6CC] flex items-center gap-1.5">
                  <Leaf className="w-3.5 h-3.5 text-[#74C69D]" />
                  Net Önlenen CO₂e
                </div>
                <div className="font-mono text-[26px] font-semibold text-[#74C69D] eq-num mt-1 leading-none">
                  {formatNumber(cert.net_avoided_co2_tons, 3)} t
                </div>
                <div className="font-mono text-[11.5px] text-[#C5D6CC] eq-num mt-1.5">
                  {formatNumber(cert.net_avoided_co2_kg, 2)} kg CO₂e
                </div>
              </div>

              <div className="p-5">
                <div className="text-[12px] text-[#52645B]">Brüt LCA − Nakliye</div>
                <div className="font-mono text-[18px] font-semibold text-[#12261C] eq-num mt-1">
                  {formatNumber(cert.gross_avoided_co2_kg, 2)} kg
                </div>
                <div className="font-mono text-[12px] font-semibold text-[#B93815] eq-num mt-1">
                  − {formatNumber(cert.transport_emissions_kg, 2)} kg nakliye
                </div>
              </div>

              <div className="p-5">
                <div className="text-[12px] text-[#52645B]">Kurtarılan Gıda &amp; Öğün</div>
                <div className="font-mono text-[22px] font-semibold text-[#12261C] eq-num mt-1 leading-none">
                  {formatNumber(cert.total_food_kg, 1)} kg
                </div>
                <div className="font-mono text-[11.5px] text-[#2D6A4F] eq-num mt-1.5">
                  ~{formatNumber(cert.total_meals_rescued, 0)} öğün ·{" "}
                  {formatNumber(cert.total_units_rescued)} ad
                </div>
              </div>

              <div className="p-5">
                <div className="text-[12px] text-[#52645B]">VCM Referansı</div>
                <div className="font-mono text-[22px] font-semibold text-[#12261C] eq-num mt-1 leading-none">
                  €{formatNumber(cert.estimated_vcm_value_eur, 2)}
                </div>
                <div className="font-mono text-[11.5px] text-[#2D6A4F] eq-num mt-1.5">
                  ≈ {formatTL(cert.estimated_vcm_value_tl, 0)} (@ €
                  {cert.vcm_ref_price_eur_ton.toFixed(0)}/t)
                </div>
              </div>
            </section>

            {/* Hash Karşılaştırma */}
            <section className="bg-white border border-[#E4DFD3] rounded-[12px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-[17px] font-semibold text-[#12261C] inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2D6A4F]" />
                  Kriptografik Parmak İzi Karşılaştırması
                </h3>
                <span className="inline-flex items-center gap-1.5 text-[12px] text-[#52645B] font-mono eq-num">
                  <Lock className="w-3.5 h-3.5 text-[#2D6A4F]" />
                  {cert.issuer_org_label} · {cert.period_start} → {cert.period_end}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="bg-[#F8F6F1] border border-[#E4DFD3] rounded-[8px] p-3">
                  <div className="font-semibold text-[#52645B] uppercase mb-1">
                    Kayıtlı Sertifika SHA-256 Mührü
                  </div>
                  <div className="font-mono break-all text-[#12261C]">
                    {result.stored_sha256}
                  </div>
                </div>
                <div className="bg-[#E4F2EA]/50 border border-[#2D6A4F]/30 rounded-[8px] p-3">
                  <div className="font-semibold text-[#1B4332] uppercase mb-1">
                    Kalemlerden Canlı Yeniden Hesaplanan SHA-256
                  </div>
                  <div className="font-mono break-all text-[#12261C]">
                    {result.recomputed_sha256}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-[12px] text-[#52645B]">
                <span className="inline-flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-[#2D6A4F]" />
                  <strong className="font-mono text-[#12261C] eq-num">
                    {formatNumber(cert.equivalent_car_km, 0)} km
                  </strong>{" "}
                  araç sürüş eşdeğeri
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Trees className="w-4 h-4 text-[#2D6A4F]" />
                  <strong className="font-mono text-[#12261C] eq-num">
                    {formatNumber(cert.equivalent_tree_years, 1)}
                  </strong>{" "}
                  yetişkin ağaç/yıl
                </span>
              </div>

              <p className="text-[12px] text-[#52645B] border-t border-[#E4DFD3] pt-3 leading-relaxed">
                {cert.legal_disclaimer_tr}
              </p>
            </section>

            {/* Kilitli Kalemler */}
            <section className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E4DFD3]">
                <h3 className="font-serif text-[17px] font-semibold text-[#12261C]">
                  Kilitli Teslimat Kalemleri ({cert.items.length} kayıt)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12.5px] min-w-[680px]">
                  <thead>
                    <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1] text-[11px] font-semibold uppercase text-[#52645B]">
                      <th className="py-2.5 pl-5 pr-2">Kaynak</th>
                      <th className="py-2.5 px-2">Ürün / Paket</th>
                      <th className="py-2.5 px-2">Teslim Alan</th>
                      <th className="py-2.5 px-2">Teslim Kodu</th>
                      <th className="py-2.5 px-2 text-right">Adet</th>
                      <th className="py-2.5 px-2 text-right">Brüt CO₂</th>
                      <th className="py-2.5 px-2 text-right">Nakliye</th>
                      <th className="py-2.5 pl-2 pr-5 text-right">Net CO₂ (kg)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4DFD3]">
                    {cert.items.slice(0, 40).map((it) => (
                      <tr key={`${it.source_type}-${it.source_ref_id}`}>
                        <td className="py-2.5 pl-5 pr-2 text-[12px] font-medium text-[#52645B]">
                          {it.source_type === "INSTITUTION_DONATION"
                            ? "Kurum Bağışı"
                            : "Müşteri QR"}
                        </td>
                        <td className="py-2.5 px-2 font-medium text-[#12261C]">
                          {formatProductNameTr(it.item_label)}
                        </td>
                        <td className="py-2.5 px-2 text-[#52645B]">{it.recipient_label}</td>
                        <td className="py-2.5 px-2 font-mono text-[11.5px] text-[#12261C]">
                          {it.delivery_code}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono eq-num">{it.quantity}</td>
                        <td className="py-2.5 px-2 text-right font-mono eq-num">
                          {formatNumber(it.gross_co2_kg, 2)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono eq-num text-[#B93815]">
                          -{formatNumber(it.transport_co2_kg, 2)}
                        </td>
                        <td className="py-2.5 pl-2 pr-5 text-right font-mono font-semibold eq-num text-[#1B4332]">
                          {formatNumber(it.net_co2_kg, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {cert.items.length > 40 && (
                <div className="px-5 py-3 border-t border-[#E4DFD3] text-[12px] text-[#52645B] bg-[#F8F6F1]/50">
                  İlk 40 kalem gösteriliyor; tüm {cert.items.length} kalem için yukarıdan{" "}
                  <strong>JSON</strong> veya <strong>CSV</strong> denetim paketini indirebilirsiniz.
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
