import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Award,
  Car,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Leaf,
  Lock,
  Printer,
  ShieldCheck,
  Trees,
  X,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { EquoraLogo } from "./EquoraLogo";
import type { CarbonCertificateSummary } from "../types/equora";
import { formatNumber, formatTL } from "../utils/formatters";

interface CarbonCertificateModalProps {
  certificate: CarbonCertificateSummary | null;
  onClose: () => void;
  onOpenVerifyPage?: (certNo: string) => void;
}

export const CarbonCertificateModal: React.FC<CarbonCertificateModalProps> = ({
  certificate,
  onClose,
  onOpenVerifyPage,
}) => {
  const [copiedHash, setCopiedHash] = useState(false);

  if (!certificate) return null;

  const verifyUrl = `${window.location.origin}/dogrula/${certificate.cert_no}`;
  const issuedDateFormatted = new Date(certificate.issued_at).toLocaleString("tr-TR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const handleCopyHash = () => {
    navigator.clipboard?.writeText(certificate.sha256_hash).catch(() => {});
    setCopiedHash(true);
    window.setTimeout(() => setCopiedHash(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-start justify-center p-3 sm:p-6 overflow-y-auto eq-cert-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[920px] my-2 space-y-3 eq-cert-modal-shell"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Üst Aksiyon Çubuğu (Yazdırmada tamamen gizlenir) */}
        <div className="print:hidden bg-[#1F4D36] text-[#FBF6EC] rounded-[18px] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xl border border-white/15">
          <div className="flex items-center gap-2 text-[13px] font-extrabold">
            <Award className="w-4 h-4 text-[#8FD3A8]" />
            <span>Resmi dMRV Sertifika Önizleme · {certificate.cert_no}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="eq-btn-orange px-4 !min-h-[38px] text-[12px] inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              Yazdır / PDF Olarak Kaydet
            </button>

            <a
              href={equoraApi.getCertificateExportUrl(certificate.cert_no, "json")}
              download={`${certificate.cert_no}_dmrv_audit.json`}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-[10px] bg-white/15 hover:bg-white/25 text-[#FBF6EC] text-[12px] font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Denetim JSON
            </a>

            <a
              href={equoraApi.getCertificateExportUrl(certificate.cert_no, "csv")}
              download={`${certificate.cert_no}_dmrv_audit.csv`}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-[10px] bg-white/15 hover:bg-white/25 text-[#FBF6EC] text-[12px] font-bold transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Denetim CSV
            </a>

            <button
              type="button"
              onClick={() => {
                if (onOpenVerifyPage) {
                  onOpenVerifyPage(certificate.cert_no);
                } else {
                  window.open(`/dogrula/${certificate.cert_no}`, "_blank", "noopener");
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-[10px] bg-[#8FD3A8] text-[#1F4D36] hover:bg-[#a6e0bc] text-[12px] font-extrabold transition-colors"
            >
              <span>Doğrulama Sayfası</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="p-2 rounded-[10px] hover:bg-white/15 text-[#CFE3D6]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* YAZDIRILABİLİR A4 RESMİ SERTİFİKA KAĞIDI */}
        <article className="eq-printable-certificate relative overflow-hidden bg-[#FBF6EC] text-[#1F4D36] rounded-[20px] p-4 sm:p-6 shadow-2xl border-4 border-[#1F4D36]">
          {/* İç İnce Çerçeve */}
          <div className="relative border-2 border-[#2F7D4F]/50 rounded-[14px] p-5 sm:p-7 space-y-5 bg-[#FBF6EC]">
            <EquoraLogo
              width={260}
              height={240}
              watermark
              className="pointer-events-none select-none absolute right-6 top-1/3 opacity-[0.06]"
            />

            {/* Altın-Turuncu Üst Şerit */}
            <div className="h-2 w-full rounded-full bg-gradient-to-r from-[#1F4D36] via-[#2F7D4F] to-[#F08A3C]" />

            {/* Sertifika Başlığı */}
            <header className="relative z-10 flex flex-wrap items-start justify-between gap-4 border-b border-[#EADFC8] pb-4">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-[16px] bg-[#1F4D36] flex items-center justify-center shrink-0">
                  <EquoraLogo width={38} height={35} />
                </div>
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-[3px] text-[#2F7D4F]">
                    EQUORA dMRV · ÇİFTE SAYIM KİLİTLİ BELGE
                  </div>
                  <h1 className="text-[20px] sm:text-[23px] font-extrabold text-[#1F4D36] leading-tight mt-0.5">
                    DOĞRULANABİLİR KARBON TASARRUFU &amp; dMRV SERTİFİKASI
                  </h1>
                  <div className="text-[12px] font-bold text-[#4A5A50] mt-0.5">
                    {certificate.methodology_version}
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right space-y-1 bg-white/90 border border-[#EADFC8] rounded-[12px] px-3.5 py-2.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                  Sertifika Seri No
                </div>
                <div className="text-[15px] font-extrabold text-[#1F4D36] tracking-wide font-mono">
                  {certificate.cert_no}
                </div>
                <div className="text-[11px] font-semibold text-[#4A5A50]">
                  Düzenleme: {issuedDateFormatted}
                </div>
              </div>
            </header>

            {/* Faydalanıcı & Kapsam Şeridi */}
            <section className="relative z-10 bg-white/90 border border-[#EADFC8] rounded-[14px] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                  Faydalanıcı Perakende Birimi
                </div>
                <div className="text-[14px] font-extrabold text-[#1F4D36] mt-0.5">
                  {certificate.issuer_org_label}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                  Doğrulama Dönemi
                </div>
                <div className="text-[14px] font-extrabold text-[#1F4D36] mt-0.5">
                  {certificate.period_start} → {certificate.period_end}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                  Kilitlenen Teslimat Kapsamı
                </div>
                <div className="text-[13px] font-extrabold text-[#2F7D4F] mt-0.5">
                  {certificate.included_donations_cnt} kurum teslimatı ·{" "}
                  {certificate.included_qr_pickups_cnt} müşteri QR alımı
                </div>
              </div>
            </section>

            {/* 4 Ana Doğrulama Metriği */}
            <section className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#1F4D36] text-[#FBF6EC] rounded-[14px] p-3.5">
                <div className="text-[11px] font-bold text-[#CFE3D6] flex items-center gap-1.5">
                  <Leaf className="w-3.5 h-3.5 text-[#8FD3A8]" />
                  Net Önlenen CO₂e
                </div>
                <div className="text-[24px] font-extrabold text-[#8FD3A8] leading-tight mt-1">
                  {formatNumber(certificate.net_avoided_co2_tons, 3)}{" "}
                  <span className="text-[13px] text-[#FBF6EC]">ton</span>
                </div>
                <div className="text-[11px] font-semibold text-[#CFE3D6]">
                  {formatNumber(certificate.net_avoided_co2_kg, 2)} kg CO₂e
                </div>
              </div>

              <div className="bg-white border border-[#EADFC8] rounded-[14px] p-3.5">
                <div className="text-[11px] font-bold text-[#4A5A50]">
                  Net Karbon Muhasebesi
                </div>
                <div className="text-[14px] font-extrabold text-[#1F4D36] mt-1">
                  Brüt: {formatNumber(certificate.gross_avoided_co2_kg, 1)} kg
                </div>
                <div className="text-[12px] font-bold text-[#C2410C]">
                  − Nakliye: {formatNumber(certificate.transport_emissions_kg, 2)} kg
                </div>
                <div className="text-[10px] font-semibold text-[#4A5A50] mt-0.5">
                  0,18 / 0,22 kg CO₂e/km düşüldü
                </div>
              </div>

              <div className="bg-white border border-[#EADFC8] rounded-[14px] p-3.5">
                <div className="text-[11px] font-bold text-[#4A5A50]">
                  Kurtarılan Gıda &amp; Öğün
                </div>
                <div className="text-[20px] font-extrabold text-[#1F4D36] leading-tight mt-1">
                  {formatNumber(certificate.total_food_kg, 1)} kg
                </div>
                <div className="text-[11px] font-bold text-[#2F7D4F]">
                  ~{formatNumber(certificate.total_meals_rescued, 0)} öğün ·{" "}
                  {formatNumber(certificate.total_units_rescued)} adet
                </div>
              </div>

              <div className="bg-white border border-[#EADFC8] rounded-[14px] p-3.5">
                <div className="text-[11px] font-bold text-[#4A5A50]">
                  Tahmini VCM Referans Değeri
                </div>
                <div className="text-[20px] font-extrabold text-[#1F4D36] leading-tight mt-1">
                  €{formatNumber(certificate.estimated_vcm_value_eur, 2)}
                </div>
                <div className="text-[11px] font-bold text-[#2F7D4F]">
                  ≈ {formatTL(certificate.estimated_vcm_value_tl, 0)} (@ €
                  {certificate.vcm_ref_price_eur_ton.toFixed(0)}/t)
                </div>
              </div>
            </section>

            {/* Ekolojik Eşdeğerlik Şeridi */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 bg-[#D9EFE1]/60 border border-[#2F7D4F]/25 rounded-[12px] px-4 py-2.5 text-[12px] font-bold text-[#1F4D36]">
              <span className="inline-flex items-center gap-1.5">
                <Car className="w-4 h-4 text-[#2F7D4F]" />
                Araç Sürüş Eşdeğeri:{" "}
                <strong>{formatNumber(certificate.equivalent_car_km, 0)} km</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Trees className="w-4 h-4 text-[#2F7D4F]" />
                Yetişkin Ağaç Emilimi:{" "}
                <strong>{formatNumber(certificate.equivalent_tree_years, 1)} ağaç/yıl</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#2F7D4F]">
                <Lock className="w-3.5 h-3.5" />
                Çifte Sayım Kilidi: Aktif (UNIQUE)
              </span>
            </div>

            {/* Kategori Kırılımı + Alıcı Kurumlar */}
            <section className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Kategori Kırılım Tablosu */}
              <div className="lg:col-span-7 bg-white border border-[#EADFC8] rounded-[14px] p-4 space-y-2">
                <h2 className="text-[13px] font-extrabold text-[#1F4D36] uppercase tracking-wider">
                  Kategori Bazlı Net Karbon Dökümü (LCA)
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[#EADFC8] text-[#4A5A50] font-extrabold">
                        <th className="py-1.5 pr-2">Kategori</th>
                        <th className="py-1.5 px-1.5 text-right">Adet</th>
                        <th className="py-1.5 px-1.5 text-right">Gıda (kg)</th>
                        <th className="py-1.5 px-1.5 text-right">Brüt CO₂</th>
                        <th className="py-1.5 px-1.5 text-right">Nakliye</th>
                        <th className="py-1.5 pl-1.5 text-right">Net CO₂ (kg)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EADFC8]/60">
                      {certificate.category_breakdown.map((c) => (
                        <tr key={c.category}>
                          <td className="py-1.5 pr-2 font-bold text-[#1F4D36]">
                            {c.category}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-semibold">
                            {formatNumber(c.units)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-semibold">
                            {formatNumber(c.food_kg, 1)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-semibold">
                            {formatNumber(c.gross_co2_kg, 1)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right text-[#C2410C] font-semibold">
                            -{formatNumber(c.transport_co2_kg, 2)}
                          </td>
                          <td className="py-1.5 pl-1.5 text-right font-extrabold text-[#2F7D4F]">
                            {formatNumber(c.net_co2_kg, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Alıcı Kurumlar & GVK Md. 40/10 Referans Kodları */}
              <div className="lg:col-span-5 bg-white border border-[#EADFC8] rounded-[14px] p-4 space-y-2">
                <h2 className="text-[13px] font-extrabold text-[#1F4D36] uppercase tracking-wider">
                  Teslim Alan Kurumlar &amp; GVK 40/10 Kodları
                </h2>
                <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                  {certificate.recipient_orgs.map((r) => (
                    <div
                      key={r.recipient_label}
                      className="bg-[#FBF6EC] border border-[#EADFC8]/80 rounded-[10px] p-2.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-[#1F4D36]">
                          {r.recipient_label}
                        </span>
                        <span className="font-extrabold text-[#2F7D4F]">
                          {formatNumber(r.net_co2_kg, 1)} kg CO₂e
                        </span>
                      </div>
                      <div className="text-[#4A5A50] font-semibold mt-0.5">
                        {r.district} · {formatNumber(r.units)} adet ({formatNumber(r.food_kg, 1)} kg)
                      </div>
                      {r.delivery_codes.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {r.delivery_codes.slice(0, 3).map((code) => (
                            <span
                              key={code}
                              className="font-mono text-[10px] font-bold bg-white border border-[#EADFC8] px-1.5 py-0.5 rounded"
                            >
                              {code}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Alt Kriptografik Mühür & Canlı Doğrulama QR Şeridi */}
            <footer className="relative z-10 border-t-2 border-[#1F4D36]/20 pt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-9 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#1F4D36] bg-[#D9EFE1] px-2.5 py-1 rounded-full">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#2F7D4F]" />
                    SHA-256 Kriptografik Bütünlük Mührü
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyHash}
                    className="print:hidden inline-flex items-center gap-1 text-[11px] font-bold text-[#4A5A50] hover:text-[#1F4D36]"
                  >
                    {copiedHash ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#2F7D4F]" />
                        Kopyalandı
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Hash Kopyala
                      </>
                    )}
                  </button>
                </div>

                <div className="font-mono text-[10px] sm:text-[11px] break-all bg-white border border-[#EADFC8] rounded-[10px] px-3 py-2 text-[#1F4D36] font-bold">
                  {certificate.sha256_hash}
                </div>

                <p className="text-[10.5px] leading-relaxed text-[#4A5A50] font-semibold">
                  {certificate.legal_disclaimer_tr}
                </p>
              </div>

              <div className="md:col-span-3 flex flex-col items-center justify-center bg-white border border-[#EADFC8] rounded-[14px] p-3 text-center gap-1.5">
                <QRCodeSVG
                  value={verifyUrl}
                  size={98}
                  fgColor="#1F4D36"
                  bgColor="#FFFFFF"
                  level="M"
                />
                <div className="text-[10px] font-extrabold text-[#1F4D36]">
                  Canlı Doğrulama QR
                </div>
                <div className="text-[9px] font-mono text-[#4A5A50] break-all">
                  /dogrula/{certificate.cert_no}
                </div>
              </div>
            </footer>
          </div>
        </article>
      </div>
    </div>
  );
};
