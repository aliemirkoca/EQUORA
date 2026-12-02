import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Leaf,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { equoraApi } from "../api/client";
import type {
  CarbonCertificateListResponse,
  CarbonCertificateSummary,
  EligibleCarbonSummaryResponse,
} from "../types/equora";
import { formatNumber, formatTL } from "../utils/formatters";
import { CarbonCertificateModal } from "./CarbonCertificateModal";

interface CarbonCertificatesSectionProps {
  selectedStoreId?: number | null;
  refreshTrigger?: number;
  onOpenDonations?: () => void;
  onOpenVerifyPage?: (certNo: string) => void;
}

export const CarbonCertificatesSection: React.FC<CarbonCertificatesSectionProps> = ({
  selectedStoreId = null,
  refreshTrigger = 0,
  onOpenDonations,
  onOpenVerifyPage,
}) => {
  const [eligible, setEligible] = useState<EligibleCarbonSummaryResponse | null>(null);
  const [listData, setListData] = useState<CarbonCertificateListResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [issuing, setIssuing] = useState<boolean>(false);
  const [includeDonations, setIncludeDonations] = useState<boolean>(true);
  const [includeCustomerQr, setIncludeCustomerQr] = useState<boolean>(true);
  const [activeCert, setActiveCert] = useState<CarbonCertificateSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [eligRes, certsRes] = await Promise.all([
        equoraApi.getEligibleCarbonSummary({ storeId: selectedStoreId }),
        equoraApi.listCarbonCertificates({ storeId: selectedStoreId }),
      ]);
      setEligible(eligRes);
      setListData(certsRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Karbon sertifika verileri yüklenemedi."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTrigger]);

  const handleIssue = async () => {
    setIssuing(true);
    setError(null);
    setNotice(null);
    try {
      const created = await equoraApi.issueCarbonCertificate({
        store_id: selectedStoreId,
        include_donations: includeDonations,
        include_customer_qr: includeCustomerQr,
        vcm_price_eur_ton: 20.0,
      });
      setActiveCert(created);
      setNotice(
        `${created.cert_no} sertifikası üretildi ve ${created.items.length} doğrulanmış teslimat çifte sayım kilidine alındı.`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Karbon sertifikası oluşturulamadı."
      );
    } finally {
      setIssuing(false);
    }
  };

  const hasEligible = Boolean(eligible && eligible.eligible_items_count > 0);

  return (
    <section className="space-y-5">
      <CarbonCertificateModal
        certificate={activeCert}
        onClose={() => setActiveCert(null)}
        onOpenVerifyPage={onOpenVerifyPage}
      />

      {/* Üst Koyu Yeşil dMRV Sertifika Kesme Paneli */}
      <div className="bg-[#1F4D36] text-[#FBF6EC] rounded-[24px] p-6 md:p-7 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-white/15 text-[#8FD3A8] px-3 py-1 rounded-full">
              <Award className="w-3.5 h-3.5" />
              Faz 3D · dMRV Karbon Sertifikası &amp; Denetim Merkezi
            </span>
            <h2 className="text-[22px] md:text-[26px] font-extrabold text-[#FBF6EC] leading-tight">
              Sertifika Kesmeye Hazır Doğrulanmış Tasarruf
            </h2>
            <p className="text-[13px] text-[#CFE3D6] font-medium max-w-3xl">
              Yalnızca gerçekleşmiş teslimatlar (<code>CONFIRMED</code>/<code>DISPATCHED</code>{" "}
              bağışlar ve <code>PICKED_UP</code> QR alımları) Net Karbon Muhasebesi (
              <strong>Brüt LCA − Nakliye Emisyonu</strong>) ve{" "}
              <strong>SHA-256 + Çifte Sayım Kilidi</strong> ile resmi sertifikaya dönüştürülür.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-[12px] bg-white/10 hover:bg-white/20 text-[#CFE3D6] hover:text-white text-[12px] font-bold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Havuzu Yenile
          </button>
        </div>

        {/* 4 Canlı Uygun Havuz Metriği */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
            <div className="text-[12px] font-bold text-[#CFE3D6]">
              Kilitlenmemiş Teslimat
            </div>
            <div className="text-[26px] font-extrabold text-[#8FD3A8] leading-tight mt-1">
              {eligible ? formatNumber(eligible.eligible_items_count) : "—"}
            </div>
            <div className="text-[11px] text-[#CFE3D6] mt-0.5">
              {eligible
                ? `${eligible.eligible_donations_cnt} kurum bağışı · ${eligible.eligible_qr_pickups_cnt} müşteri QR`
                : ""}
            </div>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
            <div className="text-[12px] font-bold text-[#CFE3D6]">
              Net Önlenen CO₂e
            </div>
            <div className="text-[26px] font-extrabold text-[#FBF6EC] leading-tight mt-1">
              {eligible ? `${formatNumber(eligible.net_avoided_co2_tons, 3)} t` : "—"}
            </div>
            <div className="text-[11px] text-[#8FD3A8] mt-0.5">
              {eligible
                ? `${formatNumber(eligible.net_avoided_co2_kg, 1)} kg Net CO₂e`
                : ""}
            </div>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
            <div className="text-[12px] font-bold text-[#CFE3D6]">
              Lojistik Emisyon Düşümü
            </div>
            <div className="text-[24px] font-extrabold text-[#F08A3C] leading-tight mt-1">
              {eligible ? `-${formatNumber(eligible.transport_emissions_kg, 2)} kg` : "—"}
            </div>
            <div className="text-[11px] text-[#CFE3D6] mt-0.5">
              {eligible
                ? `Brüt ${formatNumber(eligible.gross_avoided_co2_kg, 1)} kg LCA`
                : ""}
            </div>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
            <div className="text-[12px] font-bold text-[#CFE3D6]">
              Tahmini VCM Değeri (€20/t)
            </div>
            <div className="text-[24px] font-extrabold text-[#8FD3A8] leading-tight mt-1">
              {eligible ? `€${formatNumber(eligible.estimated_vcm_value_eur, 2)}` : "—"}
            </div>
            <div className="text-[11px] text-[#CFE3D6] mt-0.5">
              {eligible ? `≈ ${formatTL(eligible.estimated_vcm_value_tl, 0)}` : ""}
            </div>
          </div>
        </div>

        {/* Kapsam Kutucukları & Sertifika Kesme Butonu */}
        <div className="bg-white/10 border border-white/15 rounded-[16px] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-[13px] font-bold">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDonations}
                onChange={(e) => setIncludeDonations(e.target.checked)}
                className="w-4 h-4 accent-[#F08A3C] rounded cursor-pointer"
              />
              <span>
                Onaylı Kurum Bağışları ({eligible?.eligible_donations_cnt ?? 0})
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCustomerQr}
                onChange={(e) => setIncludeCustomerQr(e.target.checked)}
                className="w-4 h-4 accent-[#F08A3C] rounded cursor-pointer"
              />
              <span>
                Teslim Edilen Müşteri QR ({eligible?.eligible_qr_pickups_cnt ?? 0})
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!hasEligible &&
              eligible &&
              eligible.unconfirmed_proposed_donations_cnt > 0 &&
              onOpenDonations && (
                <button
                  type="button"
                  onClick={onOpenDonations}
                  className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-[12px] bg-[#FBF6EC] text-[#1F4D36] hover:bg-white text-[13px] font-extrabold transition-colors"
                >
                  <span>
                    Bağış Ekranında Onayla ({eligible.unconfirmed_proposed_donations_cnt}{" "}
                    bekleyen) →
                  </span>
                </button>
              )}

            <button
              type="button"
              disabled={issuing || !hasEligible || (!includeDonations && !includeCustomerQr)}
              onClick={() => void handleIssue()}
              className="eq-btn-orange px-5 text-[14px] inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Award className="w-4 h-4" />
              {issuing
                ? "SHA-256 Mühürleniyor..."
                : "Resmi Karbon Sertifikası Oluştur"}
            </button>
          </div>
        </div>

        {/* Boş Havuz / Çifte Sayım Kilidi Şeffaf Bilgilendirmesi */}
        {!loading && eligible && !hasEligible && (
          <div className="bg-white/10 border border-[#8FD3A8]/35 rounded-[14px] px-4 py-3 text-[12.5px] font-semibold text-[#CFE3D6] flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#8FD3A8] shrink-0 mt-0.5" />
            <span>
              {eligible.unconfirmed_proposed_donations_cnt > 0
                ? `Şu an sertifikalanmaya hazır yeni teslimat yok (henüz onaylanmamış ${eligible.unconfirmed_proposed_donations_cnt} önerilen bağış bulunuyor). Yeşil yıkama koruması gereği yalnızca onaylanan/teslim edilen kayıtlar sertifikaya girebilir.`
                : "Mevcut tüm doğrulanmış teslimatlar halihazırda kriptografik sertifikalara kilitlenmiştir (Çifte Sayım Koruması aktif). Yeni teslimat onaylandığında burada otomatik görünür."}
            </span>
          </div>
        )}

        {notice && (
          <div className="bg-[#D9EFE1] text-[#1F4D36] rounded-[14px] px-4 py-3 text-[13px] font-extrabold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#2F7D4F] shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="bg-[#FDE3CC] text-[#8A3F05] rounded-[14px] px-4 py-3 text-[13px] font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#C2410C] shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Alt Kart: Kesilmiş Sertifikalar Arşivi */}
      <div className="eq-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[19px] font-extrabold text-[#1F4D36]">
              Kesilmiş Sertifikalar Arşivi (dMRV Kayıt Defteri)
            </h3>
            <p className="text-[13px] font-semibold text-[#4A5A50]">
              Her sertifika benzersiz seri numarası, kilitli teslimat kalemleri ve canlı SHA-256 doğrulama bağlantısı içerir.
            </p>
          </div>
          {listData && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#D9EFE1] text-[#1F4D36] text-[12px] font-extrabold">
              <Leaf className="w-3.5 h-3.5 text-[#2F7D4F]" />
              Toplam {listData.total_count} belge ·{" "}
              {formatNumber(listData.total_net_co2_tons, 3)} t Net CO₂e
            </div>
          )}
        </div>

        {!listData || listData.items.length === 0 ? (
          <div className="bg-[#FBF6EC] border border-[#EADFC8] rounded-[16px] p-8 text-center space-y-2">
            <ShieldCheck className="w-9 h-9 text-[#8FD3A8] mx-auto" />
            <div className="text-[15px] font-extrabold text-[#1F4D36]">
              Henüz kesilmiş karbon sertifikası yok
            </div>
            <p className="text-[13px] font-semibold text-[#4A5A50] max-w-lg mx-auto">
              Yukarıdaki panelden onaylı bağışlar veya teslim edilen QR biletleri için ilk resmi dMRV karbon tasarruf sertifikanızı oluşturabilirsiniz.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] min-w-[780px]">
              <thead>
                <tr className="border-b border-[#EADFC8] text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                  <th className="py-2.5 pr-3">Seri No &amp; Birim</th>
                  <th className="py-2.5 px-2">Tarih</th>
                  <th className="py-2.5 px-2">Kapsam</th>
                  <th className="py-2.5 px-2 text-right">Net CO₂e</th>
                  <th className="py-2.5 px-2 text-right">VCM Referans</th>
                  <th className="py-2.5 px-2">SHA-256 Mühür</th>
                  <th className="py-2.5 pl-2 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EADFC8]/70">
                {listData.items.map((cert) => (
                  <tr key={cert.cert_no} className="hover:bg-[#FBF6EC]/60">
                    <td className="py-3 pr-3">
                      <div className="font-mono font-extrabold text-[#1F4D36]">
                        {cert.cert_no}
                      </div>
                      <div className="text-[11px] font-semibold text-[#4A5A50]">
                        {cert.issuer_org_label}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-[12px] font-semibold text-[#4A5A50] whitespace-nowrap">
                      {new Date(cert.issued_at).toLocaleDateString("tr-TR")}
                    </td>
                    <td className="py-3 px-2 text-[12px] font-bold text-[#1F4D36]">
                      {cert.included_donations_cnt} bağış · {cert.included_qr_pickups_cnt} QR
                    </td>
                    <td className="py-3 px-2 text-right">
                      <div className="font-extrabold text-[#2F7D4F]">
                        {formatNumber(cert.net_avoided_co2_tons, 3)} t
                      </div>
                      <div className="text-[11px] font-semibold text-[#4A5A50]">
                        {formatNumber(cert.net_avoided_co2_kg, 1)} kg
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right font-extrabold text-[#1F4D36]">
                      €{formatNumber(cert.estimated_vcm_value_eur, 2)}
                    </td>
                    <td className="py-3 px-2">
                      <span className="font-mono text-[11px] font-bold bg-[#FBF6EC] border border-[#EADFC8] px-2 py-1 rounded-[8px] text-[#1F4D36]">
                        {cert.sha256_hash.slice(0, 12)}…
                      </span>
                    </td>
                    <td className="py-3 pl-2">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveCert(cert)}
                          className="eq-btn-primary px-3 !min-h-[34px] text-[11px] inline-flex items-center gap-1"
                        >
                          <Award className="w-3.5 h-3.5" />
                          Belge / PDF
                        </button>
                        <a
                          href={equoraApi.getCertificateExportUrl(cert.cert_no, "json")}
                          download={`${cert.cert_no}_dmrv_audit.json`}
                          title="Denetim JSON İndir"
                          className="inline-flex items-center justify-center w-[34px] h-[34px] rounded-[10px] border border-[#EADFC8] bg-white hover:bg-[#FBF6EC] text-[#1F4D36]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={equoraApi.getCertificateExportUrl(cert.cert_no, "csv")}
                          download={`${cert.cert_no}_dmrv_audit.csv`}
                          title="Denetim CSV İndir"
                          className="inline-flex items-center justify-center w-[34px] h-[34px] rounded-[10px] border border-[#EADFC8] bg-white hover:bg-[#FBF6EC] text-[#1F4D36]"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenVerifyPage) {
                              onOpenVerifyPage(cert.cert_no);
                            } else {
                              window.open(
                                `/dogrula/${cert.cert_no}`,
                                "_blank",
                                "noopener"
                              );
                            }
                          }}
                          className="eq-btn-secondary px-2.5 !min-h-[34px] text-[11px] inline-flex items-center gap-1"
                        >
                          <span>Doğrula</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
