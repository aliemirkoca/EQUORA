import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Leaf,
  Lock,
  QrCode,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { equoraApi } from "../api/client";
import type { QrLookupResponse, QrReservationItem } from "../types/equora";
import { formatTL } from "../utils/formatters";

interface CashierQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string | null;
  onRedeemed?: () => void;
}

export const CashierQrModal: React.FC<CashierQrModalProps> = ({
  isOpen,
  onClose,
  initialCode = null,
  onRedeemed,
}) => {
  const [codeInput, setCodeInput] = useState<string>(initialCode ?? "");
  const [lookupResult, setLookupResult] = useState<QrLookupResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [redeeming, setRedeeming] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [quickCodes, setQuickCodes] = useState<
    { code: string; label: string; kind: "CUSTOMER" | "INSTITUTION" }[]
  >([]);

  const loadQuickCodes = useCallback(async () => {
    try {
      const [resList, donOv] = await Promise.all([
        equoraApi.getCustomerReservations({ status: "RESERVED" }).catch(() => null),
        equoraApi.getDonationsOverview({}).catch(() => null),
      ]);
      const items: { code: string; label: string; kind: "CUSTOMER" | "INSTITUTION" }[] = [];
      (resList?.items ?? []).slice(0, 4).forEach((r: QrReservationItem) => {
        const isFree = r.qr_code.startsWith("EQ-FREE-") || r.discounted_total_tl <= 0;
        items.push({
          code: r.qr_code,
          label: isFree
            ? `${r.qr_code} · Ücretsiz Dayanışma (₺0)`
            : `${r.qr_code} · Müşteri (${r.quantity}x)`,
          kind: "CUSTOMER",
        });
      });
      (donOv?.organizations ?? [])
        .filter((o) => o.primary_pickup_code && o.allocated_units > 0)
        .slice(0, 2)
        .forEach((o) => {
          items.push({
            code: o.primary_pickup_code!,
            label: `${o.primary_pickup_code} · ${o.district} Kurum`,
            kind: "INSTITUTION",
          });
        });
      setQuickCodes(items);
    } catch {
      setQuickCodes([]);
    }
  }, []);

  const runLookup = useCallback(async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await equoraApi.lookupQr(clean);
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setError(err instanceof Error ? err.message : "QR kod sorgulanamadı.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void loadQuickCodes();
    if (initialCode) {
      setCodeInput(initialCode);
      void runLookup(initialCode);
    } else {
      setLookupResult(null);
      setError(null);
    }
  }, [isOpen, initialCode, loadQuickCodes, runLookup]);

  const handleRedeem = async () => {
    if (!lookupResult) return;
    setRedeeming(true);
    setError(null);
    try {
      const updated = await equoraApi.redeemQr(lookupResult.qr_code);
      setLookupResult(updated);
      await loadQuickCodes();
      onRedeemed?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Teslim onayı başarısız.");
    } finally {
      setRedeeming(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#FBF6EC] border-2 border-[#1F4D36] rounded-[24px] max-w-xl w-full p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Başlık */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-[14px] bg-[#1F4D36] text-[#8FD3A8] flex items-center justify-center shrink-0">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-[20px] font-extrabold text-[#1F4D36] leading-tight">
                Kasiyer QR Doğrulama &amp; Teslim
              </h2>
              <p className="text-[12px] font-bold text-[#4A5A50]">
                İndirimli müşteri biletleri (EQ-RES-...), ücretsiz dayanışma kutuları (EQ-FREE-...) ve Faz 2B kurum kodları (EQ-S...) tek ekranda doğrulanır.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[10px] hover:bg-[#EADFC8]/60 text-[#4A5A50]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Kod Giriş Formu */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLookup(codeInput);
          }}
          className="flex flex-wrap gap-2"
        >
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#4A5A50] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="EQ-FREE-S1-XXXX, EQ-RES-S1-XXXX veya EQ-S1-..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] bg-white border border-[#EADFC8] text-[14px] font-extrabold text-[#1F4D36] tracking-wide focus:outline-none focus:border-[#2F7D4F]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !codeInput.trim()}
            className="eq-btn-primary px-5 text-[14px] disabled:opacity-50"
          >
            {loading ? "Sorgulanıyor..." : "Kodu Sorgula"}
          </button>
        </form>

        {/* Hızlı Seç (Demo Kolaylığı) */}
        {quickCodes.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
              Bekleyen Aktif QR Kodları (Hızlı Seç)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickCodes.map((qc) => (
                <button
                  key={qc.code}
                  type="button"
                  onClick={() => {
                    setCodeInput(qc.code);
                    void runLookup(qc.code);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold border transition-colors ${
                    qc.kind === "CUSTOMER"
                      ? "bg-[#FDE3CC]/70 text-[#8A3F05] border-[#F08A3C]/40 hover:bg-[#FDE3CC]"
                      : "bg-[#D9EFE1]/80 text-[#1F4D36] border-[#2F7D4F]/30 hover:bg-[#D9EFE1]"
                  }`}
                >
                  {qc.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Hata / Çift Okutma Uyarısı */}
        {error && (
          <div className="bg-[#FDE3CC] border border-[#C2410C]/40 rounded-[14px] p-4 flex items-start gap-2.5 text-[13px] font-bold text-[#8A3F05]">
            <AlertTriangle className="w-5 h-5 text-[#C2410C] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* KVKK Anonim Doğrulama Sonuç Kartı */}
        {lookupResult && (
          <div className="bg-white rounded-[18px] p-5 border-2 border-[#EADFC8] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D9EFE1] text-[#1F4D36] text-[11px] font-extrabold">
                <Lock className="w-3.5 h-3.5 text-[#2F7D4F]" />
                Anonim Doğrulama · KVKK Uyumlu (Kişisel Veri Yok)
              </span>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-extrabold ${
                  lookupResult.is_redeemable
                    ? "bg-[#FDE3CC] text-[#8A3F05]"
                    : lookupResult.status === "PICKED_UP" ||
                      lookupResult.status === "DISPATCHED"
                    ? "bg-[#2F7D4F] text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                {lookupResult.status === "RESERVED"
                  ? "Teslime Hazır ✓"
                  : lookupResult.status === "PICKED_UP"
                  ? "Teslim Alındı ✓"
                  : lookupResult.status === "DISPATCHED"
                  ? "Kuruma Teslim Edildi ✓"
                  : lookupResult.status}
              </span>
            </div>

            <div>
              <div className="text-[12px] font-bold text-[#2F7D4F]">
                {lookupResult.source_type === "INSTITUTION_DONATION"
                  ? "Faz 2B Kurum Bağışı"
                  : "Müşteri Kurtarma Paketi"}{" "}
                · {lookupResult.store_label}
              </div>
              <h3 className="text-[18px] font-extrabold text-[#1F4D36] mt-0.5">
                {lookupResult.title}
              </h3>
              <p className="text-[13px] font-semibold text-[#4A5A50] mt-1">
                {lookupResult.message_tr}
              </p>
            </div>

            <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                Teslim Edilecek İçerik ({lookupResult.quantity} adet)
              </div>
              <ul className="text-[13px] font-bold text-[#1F4D36] list-disc list-inside space-y-0.5">
                {lookupResult.items_summary.map((it, idx) => (
                  <li key={`qr-item-${idx}`}>{it}</li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]">
                <div className="text-[11px] font-bold text-[#4A5A50]">Tahsil Edilecek</div>
                <div className="text-[18px] font-extrabold text-[#1F4D36]">
                  {lookupResult.payable_tl <= 0
                    ? lookupResult.source_type === "INSTITUTION_DONATION"
                      ? "₺0 (Sosyal Bağış)"
                      : "₺0 (Ücretsiz Dayanışma)"
                    : formatTL(lookupResult.payable_tl, 2)}
                </div>
              </div>
              <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]">
                <div className="text-[11px] font-bold text-[#4A5A50]">Kurtarılan CO₂e</div>
                <div className="text-[18px] font-extrabold text-[#2F7D4F] inline-flex items-center gap-1.5">
                  <Leaf className="w-4 h-4" />
                  {lookupResult.co2_saved_kg.toFixed(1)} kg
                </div>
              </div>
            </div>

            {lookupResult.is_redeemable ? (
              <button
                type="button"
                disabled={redeeming}
                onClick={() => void handleRedeem()}
                className="eq-btn-orange w-full text-[15px] inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ShieldCheck className="w-5 h-5" />
                {redeeming ? "Teslim Onaylanıyor..." : "Teslimi Onayla & Stoktan Düş"}
              </button>
            ) : (
              <div className="bg-[#D9EFE1] border border-[#2F7D4F]/30 rounded-[12px] p-3.5 flex items-center gap-2.5 text-[13px] font-extrabold text-[#1F4D36]">
                <CheckCircle2 className="w-5 h-5 text-[#2F7D4F] shrink-0" />
                <span>
                  Bu kod için teslim işlemi kapalıdır (çift okutma koruması aktif).
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
