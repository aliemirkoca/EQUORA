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
      className="fixed inset-0 z-50 bg-[#0F271B]/60 backdrop-blur-[2px] flex items-start justify-center p-3 sm:p-6 overflow-y-auto eq-cert-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[920px] my-2 space-y-3 eq-cert-modal-shell"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Üst Aksiyon Çubuğu (Yazdırmada tamamen gizlenir) */}
        <div className="print:hidden bg-[#133122] text-[#F8F6F1] rounded-[12px] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xl border border-white/10">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <Award className="w-4 h-4 text-[#74C69D]" />
            <span>Resmi dMRV Sertifika ·</span>
            <span className="font-mono text-[#74C69D]">{certificate.cert_no}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="eq-btn-amber px-3.5 !min-h-[36px] text-[12px] inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Yazdır / PDF Kaydet
            </button>

            <a
              href={equoraApi.getCertificateExportUrl(certificate.cert_no, "json")}
              download={`${certificate.cert_no}_dmrv_audit.json`}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-[8px] bg-white/10 hover:bg-white/20 text-[#F8F6F1] text-[12px] font-medium transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </a>

            <a
              href={equoraApi.getCertificateExportUrl(certificate.cert_no, "csv")}
              download={`${certificate.cert_no}_dmrv_audit.csv`}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-[8px] bg-white/10 hover:bg-white/20 text-[#F8F6F1] text-[12px] font-medium transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV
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
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-[8px] bg-[#74C69D] text-[#0F271B] hover:bg-[#8ED3AF] text-[12px] font-semibold transition-colors"
            >
              <span>Doğrulama Sayfası</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="p-2 rounded-[8px] hover:bg-white/10 text-[#C5D6CC]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* YAZDIRILABİLİR A4 RESMİ SERTİFİKA KAĞIDI */}
        <article className="eq-printable-certificate relative overflow-hidden bg-[#F8F6F1] text-[#12261C] rounded-[14px] p-4 sm:p-6 shadow-2xl border-[3px] border-[#133122]">
          <div className="relative border border-[#133122]/30 rounded-[10px] p-5 sm:p-7 space-y-5 bg-[#F8F6F1]">
            <EquoraLogo
              width={250}
              height={230}
              watermark
              className="pointer-events-none select-none absolute right-6 top-1/3 opacity-[0.05]"
            />

            <div className="h-1.5 w-full bg-gradient-to-r from-[#133122] via-[#2D6A4F] to-[#D96B27]" />

            {/* Başlık */}
            <header className="relative z-10 flex flex-wrap items-start justify-between gap-4 border-b border-[#E4DFD3] pb-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-[10px] bg-[#133122] flex items-center justify-center shrink-0">
                  <EquoraLogo width={34} height={31} />
                </div>
                <div>
                  <div className="text-[10.5px] font-mono font-semibold uppercase tracking-[0.18em] text-[#2D6A4F]">
                    EQUORA dMRV · Çifte Sayım Kilitli Belge
                  </div>
                  <h1 className="font-serif text-[20px] sm:text-[23px] font-semibold text-[#12261C] leading-tight mt-0.5">
                    Doğrulanabilir Karbon Tasarrufu &amp; dMRV Sertifikası
                  </h1>
                  <div className="text-[11.5px] text-[#52645B] mt-0.5">
                    {certificate.methodology_version}
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right bg-white border border-[#E4DFD3] rounded-[10px] px-3.5 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                  Sertifika Seri No
                </div>
                <div className="text-[14px] font-mono font-semibold text-[#133122] mt-0.5">
                  {certificate.cert_no}
                </div>
                <div className="text-[11px] text-[#52645B] mt-0.5">
                  {issuedDateFormatted}
                </div>
              </div>
            </header>

            {/* Faydalanıcı & Kapsam */}
            <section className="relative z-10 bg-white border border-[#E4DFD3] rounded-[10px] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E4DFD3] text-[12px]">
              <div className="p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                  Faydalanıcı Birim
                </div>
                <div className="text-[13.5px] font-semibold text-[#12261C] mt-0.5">
                  {certificate.issuer_org_label}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                  Doğrulama Dönemi
                </div>
                <div className="font-mono text-[13px] font-semibold text-[#12261C] eq-num mt-0.5">
                  {certificate.period_start} → {certificate.period_end}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                  Kilitlenen Teslimatlar
                </div>
                <div className="text-[13px] font-semibold text-[#1B4332] mt-0.5">
                  {certificate.included_donations_cnt} kurum · {certificate.included_qr_pickups_cnt} QR
                </div>
              </div>
            </section>

            {/* 4 Ana Doğrulama Metriği */}
            <section className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#133122] text-[#F8F6F1] rounded-[10px] p-3.5">
                <div className="text-[11px] text-[#C5D6CC] flex items-center gap-1.5">
                  <Leaf className="w-3.5 h-3.5 text-[#74C69D]" />
                  Net Önlenen CO₂e
                </div>
                <div className="font-mono text-[22px] font-semibold text-[#74C69D] eq-num leading-tight mt-1">
                  {formatNumber(certificate.net_avoided_co2_tons, 3)}{" "}
                  <span className="text-[12px] text-white font-normal">ton</span>
                </div>
                <div className="font-mono text-[11px] text-[#C5D6CC] eq-num">
                  {formatNumber(certificate.net_avoided_co2_kg, 2)} kg CO₂e
                </div>
              </div>

              <div className="bg-white border border-[#E4DFD3] rounded-[10px] p-3.5">
                <div className="text-[11px] text-[#52645B]">Net Karbon Muhasebesi</div>
                <div className="font-mono text-[13px] font-semibold text-[#12261C] eq-num mt-1">
                  Brüt: {formatNumber(certificate.gross_avoided_co2_kg, 1)} kg
                </div>
                <div className="font-mono text-[12px] font-semibold text-[#B93815] eq-num">
                  − Nakliye: {formatNumber(certificate.transport_emissions_kg, 2)} kg
                </div>
                <div className="text-[10px] text-[#52645B] mt-0.5">
                  0,18 / 0,22 kg CO₂e/km düşümü
                </div>
              </div>

              <div className="bg-white border border-[#E4DFD3] rounded-[10px] p-3.5">
                <div className="text-[11px] text-[#52645B]">Kurtarılan Gıda</div>
                <div className="font-mono text-[19px] font-semibold text-[#12261C] eq-num leading-tight mt-1">
                  {formatNumber(certificate.total_food_kg, 1)} kg
                </div>
                <div className="font-mono text-[11px] text-[#2D6A4F] eq-num">
                  ~{formatNumber(certificate.total_meals_rescued, 0)} öğün ·{" "}
                  {formatNumber(certificate.total_units_rescued)} ad
                </div>
              </div>

              <div className="bg-white border border-[#E4DFD3] rounded-[10px] p-3.5">
                <div className="text-[11px] text-[#52645B]">VCM Referans Değeri</div>
                <div className="font-mono text-[19px] font-semibold text-[#12261C] eq-num leading-tight mt-1">
                  €{formatNumber(certificate.estimated_vcm_value_eur, 2)}
                </div>
                <div className="font-mono text-[11px] text-[#2D6A4F] eq-num">
                  ≈ {formatTL(certificate.estimated_vcm_value_tl, 0)} (@ €
                  {certificate.vcm_ref_price_eur_ton.toFixed(0)}/t)
                </div>
              </div>
            </section>

            {/* Ekolojik Eşdeğerlik */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 bg-[#E4F2EA] border border-[#2D6A4F]/20 rounded-[8px] px-4 py-2 text-[11.5px] font-medium text-[#133122]">
              <span className="inline-flex items-center gap-1.5">
                <Car className="w-3.5 h-3.5 text-[#2D6A4F]" />
                Araç Sürüş Eşdeğeri:{" "}
                <strong className="font-mono eq-num">
                  {formatNumber(certificate.equivalent_car_km, 0)} km
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Trees className="w-3.5 h-3.5 text-[#2D6A4F]" />
                Yetişkin Ağaç Emilimi:{" "}
                <strong className="font-mono eq-num">
                  {formatNumber(certificate.equivalent_tree_years, 1)} ağaç/yıl
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#1B4332]">
                <Lock className="w-3.5 h-3.5" />
                UNIQUE Çifte Sayım Kilidi Aktif
              </span>
            </div>

            {/* Kategori Kırılımı + Alıcı Kurumlar */}
            <section className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-white border border-[#E4DFD3] rounded-[10px] p-4 space-y-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                  Kategori Bazlı Net Karbon Dökümü (LCA)
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[#E4DFD3] text-[#52645B] font-semibold">
                        <th className="py-1.5 pr-2">Kategori</th>
                        <th className="py-1.5 px-1.5 text-right">Adet</th>
                        <th className="py-1.5 px-1.5 text-right">Gıda (kg)</th>
                        <th className="py-1.5 px-1.5 text-right">Brüt CO₂</th>
                        <th className="py-1.5 px-1.5 text-right">Nakliye</th>
                        <th className="py-1.5 pl-1.5 text-right">Net CO₂</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4DFD3]">
                      {certificate.category_breakdown.map((c) => (
                        <tr key={c.category}>
                          <td className="py-1.5 pr-2 font-medium text-[#12261C]">{c.category}</td>
                          <td className="py-1.5 px-1.5 text-right font-mono eq-num">
                            {formatNumber(c.units)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono eq-num">
                            {formatNumber(c.food_kg, 1)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono eq-num">
                            {formatNumber(c.gross_co2_kg, 1)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-mono eq-num text-[#B93815]">
                            -{formatNumber(c.transport_co2_kg, 2)}
                          </td>
                          <td className="py-1.5 pl-1.5 text-right font-mono font-semibold eq-num text-[#1B4332]">
                            {formatNumber(c.net_co2_kg, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-[#E4DFD3] rounded-[10px] p-4 space-y-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                  Teslim Alan Kurumlar &amp; GVK 40/10 Kodları
                </h2>
                <div className="divide-y divide-[#E4DFD3] max-h-[210px] overflow-y-auto pr-1">
                  {certificate.recipient_orgs.map((r) => (
                    <div key={r.recipient_label} className="py-2 text-[11px] first:pt-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#12261C]">{r.recipient_label}</span>
                        <span className="font-mono font-semibold text-[#1B4332] eq-num">
                          {formatNumber(r.net_co2_kg, 1)} kg
                        </span>
                      </div>
                      <div className="text-[#52645B] mt-0.5 font-mono text-[10.5px] eq-num">
                        {r.district} · {formatNumber(r.units)} ad ({formatNumber(r.food_kg, 1)} kg)
                      </div>
                      {r.delivery_codes.length > 0 && (
                        <div className="font-mono text-[10px] text-[#52645B] mt-0.5">
                          {r.delivery_codes.slice(0, 3).join(" · ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Alt Kriptografik Mühür & Canlı Doğrulama QR */}
            <footer className="relative z-10 border-t border-[#133122]/20 pt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-9 space-y-2">
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#133122]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#2D6A4F]" />
                    SHA-256 Kriptografik Bütünlük Mührü
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyHash}
                    className="print:hidden inline-flex items-center gap-1 text-[#52645B] hover:text-[#12261C]"
                  >
                    {copiedHash ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#2D6A4F]" />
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

                <div className="font-mono text-[10.5px] break-all bg-white border border-[#E4DFD3] rounded-[8px] px-3 py-2 text-[#12261C]">
                  {certificate.sha256_hash}
                </div>

                <p className="text-[10.5px] leading-relaxed text-[#52645B]">
                  {certificate.legal_disclaimer_tr}
                </p>
              </div>

              <div className="md:col-span-3 flex flex-col items-center justify-center bg-white border border-[#E4DFD3] rounded-[10px] p-3 text-center gap-1.5">
                <QRCodeSVG
                  value={verifyUrl}
                  size={94}
                  fgColor="#133122"
                  bgColor="#FFFFFF"
                  level="M"
                />
                <div className="text-[10px] font-semibold text-[#12261C]">
                  Canlı Doğrulama QR
                </div>
                <div className="text-[9px] font-mono text-[#52645B] break-all">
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
