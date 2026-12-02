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
import { formatNumber, formatTL } from "../utils/formatters";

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
    <div className="min-h-screen bg-[#FBF6EC] text-[#1F4D36]">
      <CarbonCertificateModal
        certificate={modalCert}
        onClose={() => setModalCert(null)}
      />

      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Üst Bağımsız Denetim Başlığı */}
        <header className="relative overflow-hidden bg-[#1F4D36] text-[#FBF6EC] rounded-[24px] p-6 shadow-sm">
          <EquoraLogo
            width={180}
            height={165}
            watermark
            className="pointer-events-none select-none absolute -right-4 -top-4 opacity-10"
          />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <EquoraLogo width={40} height={36} />
              <div>
                <div className="text-[20px] font-extrabold tracking-[6px] leading-none text-[#FBF6EC]">
                  EQUORA dMRV
                </div>
                <div className="text-[12px] font-semibold text-[#8FD3A8] mt-1">
                  Herkese Açık Bağımsız Karbon Sertifikası Doğrulama Portalı (SHA-256)
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate("/")}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-[12px] bg-white/10 hover:bg-white/20 text-[#CFE3D6] hover:text-white text-[13px] font-bold transition-colors"
              >
                <Home className="w-4 h-4" />
                Anasayfa
              </button>
              <button
                type="button"
                onClick={() => onNavigate("/market")}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-[12px] bg-[#FBF6EC] text-[#1F4D36] hover:bg-white text-[13px] font-extrabold transition-colors"
              >
                <Store className="w-4 h-4" />
                Market Paneli
              </button>
            </div>
          </div>
        </header>

        {/* Manuel Seri No Sorgu Çubuğu */}
        <section className="eq-card p-5 space-y-3">
          <div className="text-[13px] font-extrabold text-[#1F4D36]">
            Sertifika Seri Numarası ile Canlı Kriptografik Doğrulama
          </div>
          <form onSubmit={handleSubmit} className="flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-[#4A5A50] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                placeholder="Örn. EQ-CO2-2026-ALL-0001 veya EQ-CO2-2026-S1-0001"
                className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] bg-[#FBF6EC] border border-[#EADFC8] text-[14px] font-mono font-extrabold text-[#1F4D36] tracking-wide focus:outline-none focus:border-[#2F7D4F]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !inputCode.trim()}
              className="eq-btn-primary px-6 text-[14px] disabled:opacity-50"
            >
              {loading ? "Doğrulanıyor..." : "SHA-256 Doğrula"}
            </button>
          </form>
        </section>

        {/* Bulunamadı Uyarısı */}
        {notFoundMsg && (
          <section className="bg-[#FDE3CC] border-2 border-[#C2410C]/50 rounded-[20px] p-6 flex items-start gap-4">
            <XCircle className="w-8 h-8 text-[#C2410C] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-[19px] font-extrabold text-[#8A3F05]">
                ✗ Sertifika Kayıt Defterinde Bulunamadı
              </h2>
              <p className="text-[13px] font-bold text-[#8A3F05]/90">{notFoundMsg}</p>
              <p className="text-[12px] font-semibold text-[#4A5A50]">
                Seri numarasının doğru yazıldığından emin olun (ör. <code>EQ-CO2-2026-ALL-0001</code>).
              </p>
            </div>
          </section>
        )}

        {/* Doğrulama Sonucu */}
        {result && cert && (
          <div className="space-y-5">
            {/* Büyük Doğrulama Bandı */}
            <section
              className={`rounded-[22px] p-6 border-2 flex flex-wrap items-center justify-between gap-4 shadow-sm ${
                result.integrity_verified
                  ? "bg-[#D9EFE1] border-[#2F7D4F] text-[#1F4D36]"
                  : "bg-[#FDE3CC] border-[#C2410C] text-[#8A3F05]"
              }`}
            >
              <div className="flex items-start gap-3.5">
                {result.integrity_verified ? (
                  <CheckCircle2 className="w-9 h-9 text-[#2F7D4F] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-9 h-9 text-[#C2410C] shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-[12px] font-extrabold uppercase tracking-wider text-[#2F7D4F]">
                    Canlı Kriptografik Denetim Sonucu ·{" "}
                    {new Date(result.verified_at).toLocaleString("tr-TR")}
                  </div>
                  <h1 className="text-[20px] sm:text-[23px] font-extrabold leading-snug mt-0.5">
                    {result.integrity_verified
                      ? "✓ BELGE ORİJİNAL · KRİPTOGRAFİK BÜTÜNLÜK DOĞRULANDI (SHA-256)"
                      : "✗ BÜTÜNLÜK UYUŞMAZLIĞI TESPİT EDİLDİ"}
                  </h1>
                  <p className="text-[13px] font-semibold mt-1">
                    {result.verification_message_tr} ·{" "}
                    <strong>{result.locked_items_count}</strong> teslimat kalemi çifte sayıma
                    karşı kilitli.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalCert(cert)}
                  className="eq-btn-primary px-4 text-[13px] inline-flex items-center gap-1.5"
                >
                  <Award className="w-4 h-4" />
                  Resmi A4 Belge / PDF
                </button>
                <a
                  href={equoraApi.getCertificateExportUrl(cert.cert_no, "json")}
                  download={`${cert.cert_no}_dmrv_audit.json`}
                  className="eq-btn-secondary px-3.5 text-[12px] inline-flex items-center gap-1.5 bg-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON
                </a>
                <a
                  href={equoraApi.getCertificateExportUrl(cert.cert_no, "csv")}
                  download={`${cert.cert_no}_dmrv_audit.csv`}
                  className="eq-btn-secondary px-3.5 text-[12px] inline-flex items-center gap-1.5 bg-white"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  CSV
                </a>
              </div>
            </section>

            {/* Net Karbon Muhasebesi Özeti */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#1F4D36] text-[#FBF6EC] rounded-[18px] p-5">
                <div className="text-[12px] font-bold text-[#CFE3D6] flex items-center gap-1.5">
                  <Leaf className="w-4 h-4 text-[#8FD3A8]" />
                  Net Önlenen CO₂e
                </div>
                <div className="text-[28px] font-extrabold text-[#8FD3A8] mt-1">
                  {formatNumber(cert.net_avoided_co2_tons, 3)} t
                </div>
                <div className="text-[12px] text-[#CFE3D6]">
                  {formatNumber(cert.net_avoided_co2_kg, 2)} kg CO₂e
                </div>
              </div>

              <div className="eq-card p-5">
                <div className="text-[12px] font-bold text-[#4A5A50]">
                  Brüt LCA − Lojistik Nakliye
                </div>
                <div className="text-[18px] font-extrabold text-[#1F4D36] mt-1">
                  {formatNumber(cert.gross_avoided_co2_kg, 2)} kg
                </div>
                <div className="text-[13px] font-extrabold text-[#C2410C]">
                  − {formatNumber(cert.transport_emissions_kg, 2)} kg nakliye düşüldü
                </div>
              </div>

              <div className="eq-card p-5">
                <div className="text-[12px] font-bold text-[#4A5A50]">
                  Kurtarılan Gıda &amp; Öğün
                </div>
                <div className="text-[22px] font-extrabold text-[#1F4D36] mt-1">
                  {formatNumber(cert.total_food_kg, 1)} kg
                </div>
                <div className="text-[12px] font-bold text-[#2F7D4F]">
                  ~{formatNumber(cert.total_meals_rescued, 0)} öğün ·{" "}
                  {formatNumber(cert.total_units_rescued)} adet
                </div>
              </div>

              <div className="eq-card p-5">
                <div className="text-[12px] font-bold text-[#4A5A50]">
                  Tahmini VCM Referansı
                </div>
                <div className="text-[22px] font-extrabold text-[#1F4D36] mt-1">
                  €{formatNumber(cert.estimated_vcm_value_eur, 2)}
                </div>
                <div className="text-[12px] font-bold text-[#2F7D4F]">
                  ≈ {formatTL(cert.estimated_vcm_value_tl, 0)} (@ €
                  {cert.vcm_ref_price_eur_ton.toFixed(0)}/t)
                </div>
              </div>
            </section>

            {/* Hash Karşılaştırma & Kurum Özeti */}
            <section className="eq-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[17px] font-extrabold text-[#1F4D36] inline-flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#2F7D4F]" />
                  Kriptografik Parmak İzi Karşılaştırması
                </h2>
                <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-[#2F7D4F] bg-[#D9EFE1] px-3 py-1 rounded-full">
                  <Lock className="w-3.5 h-3.5" />
                  {cert.issuer_org_label} · {cert.period_start} → {cert.period_end}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="bg-[#FBF6EC] border border-[#EADFC8] rounded-[12px] p-3">
                  <div className="font-extrabold text-[#4A5A50] uppercase mb-1">
                    Kayıtlı Sertifika SHA-256 Mührü
                  </div>
                  <div className="font-mono font-bold break-all text-[#1F4D36]">
                    {result.stored_sha256}
                  </div>
                </div>
                <div className="bg-[#D9EFE1]/40 border border-[#2F7D4F]/30 rounded-[12px] p-3">
                  <div className="font-extrabold text-[#2F7D4F] uppercase mb-1">
                    Kalemlerden Canlı Yeniden Hesaplanan SHA-256
                  </div>
                  <div className="font-mono font-bold break-all text-[#1F4D36]">
                    {result.recomputed_sha256}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[12px] font-bold text-[#4A5A50] pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-[#2F7D4F]" />
                  {formatNumber(cert.equivalent_car_km, 0)} km araç sürüş eşdeğeri
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Trees className="w-4 h-4 text-[#2F7D4F]" />
                  {formatNumber(cert.equivalent_tree_years, 1)} yetişkin ağaç/yıl
                </span>
              </div>

              <p className="text-[12px] font-semibold text-[#4A5A50] border-t border-[#EADFC8] pt-3 leading-relaxed">
                {cert.legal_disclaimer_tr}
              </p>
            </section>

            {/* Alıcı Kurumlar & Kilitli Kalem Önizlemesi */}
            <section className="eq-card p-6 space-y-4">
              <h2 className="text-[17px] font-extrabold text-[#1F4D36]">
                Kilitli Teslimat Kalemleri ({cert.items.length} kayıt)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12px] min-w-[680px]">
                  <thead>
                    <tr className="border-b border-[#EADFC8] text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                      <th className="py-2 pr-2">Kaynak</th>
                      <th className="py-2 px-2">Ürün / Paket</th>
                      <th className="py-2 px-2">Teslim Alan</th>
                      <th className="py-2 px-2">Teslim Kodu</th>
                      <th className="py-2 px-2 text-right">Adet</th>
                      <th className="py-2 px-2 text-right">Brüt CO₂</th>
                      <th className="py-2 px-2 text-right">Nakliye</th>
                      <th className="py-2 pl-2 text-right">Net CO₂ (kg)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EADFC8]/60">
                    {cert.items.slice(0, 40).map((it) => (
                      <tr key={`${it.source_type}-${it.source_ref_id}`}>
                        <td className="py-2 pr-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              it.source_type === "INSTITUTION_DONATION"
                                ? "bg-[#D9EFE1] text-[#1F4D36]"
                                : "bg-[#FDE3CC] text-[#8A3F05]"
                            }`}
                          >
                            {it.source_type === "INSTITUTION_DONATION"
                              ? "Kurum Bağışı"
                              : "Müşteri QR"}
                          </span>
                        </td>
                        <td className="py-2 px-2 font-bold text-[#1F4D36]">
                          {it.item_label}
                        </td>
                        <td className="py-2 px-2 font-semibold text-[#4A5A50]">
                          {it.recipient_label}
                        </td>
                        <td className="py-2 px-2 font-mono text-[11px] font-bold">
                          {it.delivery_code}
                        </td>
                        <td className="py-2 px-2 text-right font-bold">{it.quantity}</td>
                        <td className="py-2 px-2 text-right">
                          {formatNumber(it.gross_co2_kg, 2)}
                        </td>
                        <td className="py-2 px-2 text-right text-[#C2410C]">
                          -{formatNumber(it.transport_co2_kg, 2)}
                        </td>
                        <td className="py-2 pl-2 text-right font-extrabold text-[#2F7D4F]">
                          {formatNumber(it.net_co2_kg, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {cert.items.length > 40 && (
                  <div className="text-[12px] font-semibold text-[#4A5A50] mt-3">
                    İlk 40 kalem gösteriliyor; tüm {cert.items.length} kalem için yukarıdan{" "}
                    <strong>JSON</strong> veya <strong>CSV</strong> denetim paketini indirebilirsiniz.
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
