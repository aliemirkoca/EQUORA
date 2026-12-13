import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  RefreshCw,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { useToast } from "./ToastProvider";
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
  const { showToast } = useToast();
  const [eligible, setEligible] = useState<EligibleCarbonSummaryResponse | null>(null);
  const [listData, setListData] = useState<CarbonCertificateListResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [issuing, setIssuing] = useState<boolean>(false);
  const [includeDonations, setIncludeDonations] = useState<boolean>(true);
  const [includeCustomerQr, setIncludeCustomerQr] = useState<boolean>(true);
  const [activeCert, setActiveCert] = useState<CarbonCertificateSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    try {
      const created = await equoraApi.issueCarbonCertificate({
        store_id: selectedStoreId,
        include_donations: includeDonations,
        include_customer_qr: includeCustomerQr,
        vcm_price_eur_ton: 20.0,
      });
      setActiveCert(created);
      showToast(
        `${created.cert_no} sertifikası SHA-256 ile mühürlendi (${created.items.length} kalem kilitli).`
      );
      await loadData();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Karbon sertifikası oluşturulamadı.";
      setError(msg);
      showToast(msg, "error");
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

      {/* Koyu Orman dMRV Sertifika Kesme Bandı */}
      <div className="bg-[#133122] text-[#F8F6F1] rounded-[14px] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#74C69D]">
              dMRV Karbon Sertifikası · ISO 14064-2 / GHG Scope 3
            </div>
            <h2 className="font-serif text-[23px] font-semibold text-white leading-tight">
              Sertifika Kesmeye Hazır Doğrulanmış Tasarruf
            </h2>
            <p className="text-[13px] text-[#C5D6CC] max-w-3xl">
              Yalnızca gerçekleşmiş teslimatlar Net Karbon Muhasebesi (Brüt LCA − Nakliye) ve
              UNIQUE çifte sayım kilidi ile kriptografik SHA-256 belgesine dönüştürülür.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-[8px] border border-white/20 text-[#C5D6CC] hover:text-white hover:border-white/40 text-[12px] font-medium transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Yenile
          </button>
        </div>

        {/* Tek Yatay Hairline 4'lü Havuz Şeridi */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/15 border border-white/15 rounded-[10px]">
          <div className="p-4">
            <div className="text-[11.5px] text-[#C5D6CC]">Kilitlenmemiş Teslimat</div>
            <div className="font-mono text-[24px] font-semibold text-[#74C69D] eq-num mt-1 leading-none">
              {eligible ? formatNumber(eligible.eligible_items_count) : "—"}
            </div>
            <div className="text-[11px] text-[#C5D6CC] mt-1.5">
              {eligible
                ? `${eligible.eligible_donations_cnt} kurum · ${eligible.eligible_qr_pickups_cnt} QR`
                : ""}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11.5px] text-[#C5D6CC]">Net Önlenen CO₂e</div>
            <div className="font-mono text-[24px] font-semibold text-white eq-num mt-1 leading-none">
              {eligible ? `${formatNumber(eligible.net_avoided_co2_tons, 3)} t` : "—"}
            </div>
            <div className="font-mono text-[11px] text-[#74C69D] eq-num mt-1.5">
              {eligible ? `${formatNumber(eligible.net_avoided_co2_kg, 1)} kg Net` : ""}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11.5px] text-[#C5D6CC]">Lojistik Emisyon Düşümü</div>
            <div className="font-mono text-[24px] font-semibold text-[#F4A261] eq-num mt-1 leading-none">
              {eligible ? `-${formatNumber(eligible.transport_emissions_kg, 2)} kg` : "—"}
            </div>
            <div className="font-mono text-[11px] text-[#C5D6CC] eq-num mt-1.5">
              {eligible ? `Brüt ${formatNumber(eligible.gross_avoided_co2_kg, 1)} kg LCA` : ""}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11.5px] text-[#C5D6CC]">VCM Referansı (€20/t)</div>
            <div className="font-mono text-[24px] font-semibold text-[#74C69D] eq-num mt-1 leading-none">
              {eligible ? `€${formatNumber(eligible.estimated_vcm_value_eur, 2)}` : "—"}
            </div>
            <div className="font-mono text-[11px] text-[#C5D6CC] eq-num mt-1.5">
              {eligible ? `≈ ${formatTL(eligible.estimated_vcm_value_tl, 0)}` : ""}
            </div>
          </div>
        </div>

        {/* Kapsam & Aksiyon */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-5 text-[13px]">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[#F8F6F1]">
              <input
                type="checkbox"
                checked={includeDonations}
                onChange={(e) => setIncludeDonations(e.target.checked)}
                className="w-4 h-4 accent-[#74C69D] rounded cursor-pointer"
              />
              <span>
                Onaylı Kurum Bağışları (
                <span className="font-mono eq-num">{eligible?.eligible_donations_cnt ?? 0}</span>)
              </span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer text-[#F8F6F1]">
              <input
                type="checkbox"
                checked={includeCustomerQr}
                onChange={(e) => setIncludeCustomerQr(e.target.checked)}
                className="w-4 h-4 accent-[#74C69D] rounded cursor-pointer"
              />
              <span>
                Teslim Edilen Müşteri QR (
                <span className="font-mono eq-num">{eligible?.eligible_qr_pickups_cnt ?? 0}</span>)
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
                  className="px-4 h-10 rounded-[8px] bg-[#F8F6F1] text-[#133122] hover:bg-white text-[13px] font-semibold transition-colors"
                >
                  Bağış Ekranında Onayla ({eligible.unconfirmed_proposed_donations_cnt}) →
                </button>
              )}

            <button
              type="button"
              disabled={issuing || !hasEligible || (!includeDonations && !includeCustomerQr)}
              onClick={() => void handleIssue()}
              className="eq-btn-amber px-4 !min-h-[40px] text-[13px] inline-flex items-center gap-2 disabled:opacity-45"
            >
              <Award className="w-4 h-4" />
              {issuing ? "SHA-256 Mühürleniyor..." : "Resmi Karbon Sertifikası Oluştur"}
            </button>
          </div>
        </div>

        {!loading && eligible && !hasEligible && (
          <div className="border-t border-white/10 pt-3 text-[12px] text-[#C5D6CC] flex items-start gap-2">
            <Lock className="w-3.5 h-3.5 text-[#74C69D] shrink-0 mt-0.5" />
            <span>
              {eligible.unconfirmed_proposed_donations_cnt > 0
                ? `Henüz onaylanmamış ${eligible.unconfirmed_proposed_donations_cnt} önerilen bağış bulunuyor. Yeşil yıkama koruması gereği yalnızca onaylanmış teslimatlar sertifikaya girebilir.`
                : "Mevcut tüm doğrulanmış teslimatlar halihazırda sertifikalara kilitlenmiştir (Çifte Sayım Kilidi aktif)."}
            </span>
          </div>
        )}

        {error && (
          <div className="bg-[#FDF0EC] text-[#B93815] rounded-[8px] px-4 py-2.5 text-[12.5px] font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Sertifikalar Arşivi */}
      <div className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4DFD3] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-[18px] font-semibold text-[#12261C]">
              Kesilmiş Sertifikalar Arşivi (dMRV Kayıt Defteri)
            </h3>
            <p className="text-[12px] text-[#52645B]">
              Her belge benzersiz seri numarası, kilitli teslimat kalemleri ve canlı SHA-256 doğrulama bağlantısı içerir.
            </p>
          </div>
          {listData && (
            <div className="font-mono text-[12px] font-semibold text-[#1B4332] eq-num">
              {listData.total_count} belge · {formatNumber(listData.total_net_co2_tons, 3)} t Net CO₂e
            </div>
          )}
        </div>

        {!listData || listData.items.length === 0 ? (
          <div className="p-8 text-center text-[13px] text-[#52645B]">
            Henüz kesilmiş karbon sertifikası yok. Yukarıdan onaylı teslimatlar için ilk resmi belgeyi oluşturabilirsiniz.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px] min-w-[780px]">
              <thead>
                <tr className="border-b border-[#E4DFD3] bg-[#F8F6F1]/70 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52645B]">
                  <th className="py-2.5 pl-5 pr-3">Seri No &amp; Birim</th>
                  <th className="py-2.5 px-2">Tarih</th>
                  <th className="py-2.5 px-2">Kapsam</th>
                  <th className="py-2.5 px-2 text-right">Net CO₂e</th>
                  <th className="py-2.5 px-2 text-right">VCM Referans</th>
                  <th className="py-2.5 px-2">SHA-256</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4DFD3]">
                {listData.items.map((cert) => (
                  <tr key={cert.cert_no} className="hover:bg-[#F8F6F1]/70">
                    <td className="py-3 pl-5 pr-3">
                      <div className="font-mono font-semibold text-[#12261C]">
                        {cert.cert_no}
                      </div>
                      <div className="text-[11.5px] text-[#52645B]">{cert.issuer_org_label}</div>
                    </td>
                    <td className="py-3 px-2 font-mono text-[12px] text-[#52645B] whitespace-nowrap eq-num">
                      {new Date(cert.issued_at).toLocaleDateString("tr-TR")}
                    </td>
                    <td className="py-3 px-2 text-[12px] text-[#12261C]">
                      {cert.included_donations_cnt} bağış · {cert.included_qr_pickups_cnt} QR
                    </td>
                    <td className="py-3 px-2 text-right font-mono eq-num">
                      <div className="font-semibold text-[#1B4332]">
                        {formatNumber(cert.net_avoided_co2_tons, 3)} t
                      </div>
                      <div className="text-[11px] text-[#52645B]">
                        {formatNumber(cert.net_avoided_co2_kg, 1)} kg
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right font-mono font-semibold text-[#12261C] eq-num">
                      €{formatNumber(cert.estimated_vcm_value_eur, 2)}
                    </td>
                    <td className="py-3 px-2 font-mono text-[11.5px] text-[#52645B]">
                      {cert.sha256_hash.slice(0, 12)}…
                    </td>
                    <td className="py-3 pl-2 pr-5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveCert(cert)}
                          className="eq-btn-primary px-3 !min-h-[30px] text-[11.5px] inline-flex items-center gap-1"
                        >
                          <Award className="w-3.5 h-3.5" />
                          Belge / PDF
                        </button>
                        <a
                          href={equoraApi.getCertificateExportUrl(cert.cert_no, "json")}
                          download={`${cert.cert_no}_dmrv_audit.json`}
                          title="Denetim JSON İndir"
                          className="inline-flex items-center justify-center w-[30px] h-[30px] rounded-[6px] border border-[#E4DFD3] bg-white hover:border-[#1B4332] text-[#12261C]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={equoraApi.getCertificateExportUrl(cert.cert_no, "csv")}
                          download={`${cert.cert_no}_dmrv_audit.csv`}
                          title="Denetim CSV İndir"
                          className="inline-flex items-center justify-center w-[30px] h-[30px] rounded-[6px] border border-[#E4DFD3] bg-white hover:border-[#1B4332] text-[#12261C]"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenVerifyPage) {
                              onOpenVerifyPage(cert.cert_no);
                            } else {
                              window.open(`/dogrula/${cert.cert_no}`, "_blank", "noopener");
                            }
                          }}
                          className="eq-btn-secondary px-2.5 !min-h-[30px] text-[11.5px] inline-flex items-center gap-1"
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
