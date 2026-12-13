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
import { useToast } from "./ToastProvider";
import type { QrLookupResponse, QrReservationItem } from "../types/equora";
import { formatProductNameTr, formatTL } from "../utils/formatters";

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
  const { showToast } = useToast();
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
          label: isFree ? `${r.qr_code} · Ücretsiz ₺0` : `${r.qr_code} · Müşteri`,
          kind: "CUSTOMER",
        });
      });
      (donOv?.organizations ?? [])
        .filter((o) => o.primary_pickup_code && o.allocated_units > 0)
        .slice(0, 2)
        .forEach((o) => {
          items.push({
            code: o.primary_pickup_code!,
            label: `${o.primary_pickup_code} · ${o.district}`,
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
      showToast(`${updated.qr_code} teslimatı onaylandı ve stoktan düşüldü.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Teslim onayı başarısız.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setRedeeming(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F271B]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E4DFD3] rounded-[14px] max-w-xl w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Koyu Orman Başlık */}
        <header className="bg-[#133122] text-[#F8F6F1] px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <QrCode className="w-5 h-5 text-[#74C69D] shrink-0" />
            <div>
              <h2 className="font-serif text-[19px] font-semibold leading-tight text-white">
                Kasiyer QR Doğrulama &amp; Teslim
              </h2>
              <p className="text-[12px] text-[#C5D6CC]">
                Müşteri (EQ-RES / EQ-FREE) ve kurum bağış (EQ-S) kodlarını anonim doğrular.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-[8px] text-[#C5D6CC] hover:bg-white/10 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-6 space-y-5 overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(codeInput);
            }}
            className="flex flex-wrap gap-2"
          >
            <div className="relative flex-1 min-w-[210px]">
              <Search className="w-4 h-4 text-[#52645B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="EQ-RES-S1-XXXX, EQ-FREE-S1-XXXX veya EQ-S1-..."
                className="w-full h-10 pl-9 pr-3 rounded-[8px] bg-[#F8F6F1] border border-[#E4DFD3] text-[13px] font-mono font-semibold text-[#12261C] tracking-wide focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !codeInput.trim()}
              className="eq-btn-primary px-4 !min-h-[40px] text-[13px] disabled:opacity-45"
            >
              {loading ? "Sorgulanıyor..." : "Kodu Sorgula"}
            </button>
          </form>

          {quickCodes.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52645B]">
                Bekleyen Aktif Kodlar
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
                    className="px-2.5 py-1 rounded-[6px] text-[11.5px] font-mono font-medium bg-[#F8F6F1] border border-[#E4DFD3] text-[#12261C] hover:border-[#1B4332] transition-colors"
                  >
                    {qc.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="bg-[#FDF0EC] border border-[#B93815]/30 rounded-[10px] p-3.5 flex items-start gap-2.5 text-[12.5px] font-medium text-[#B93815]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {lookupResult && (
            <div className="border border-[#E4DFD3] rounded-[12px] p-5 space-y-4 bg-[#F8F6F1]/40">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 text-[#2D6A4F] font-medium">
                  <Lock className="w-3.5 h-3.5" />
                  KVKK Anonim Doğrulama · Kişisel veri içermez
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    lookupResult.is_redeemable
                      ? "text-[#D96B27]"
                      : lookupResult.status === "PICKED_UP" ||
                        lookupResult.status === "DISPATCHED"
                      ? "text-[#2D6A4F]"
                      : "text-[#52645B]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      lookupResult.is_redeemable
                        ? "bg-[#D96B27]"
                        : lookupResult.status === "PICKED_UP" ||
                          lookupResult.status === "DISPATCHED"
                        ? "bg-[#2D6A4F]"
                        : "bg-[#9AA9A1]"
                    }`}
                  />
                  {lookupResult.status === "RESERVED"
                    ? "Teslime Hazır"
                    : lookupResult.status === "PICKED_UP"
                    ? "Teslim Alındı"
                    : lookupResult.status === "DISPATCHED"
                    ? "Kuruma Teslim Edildi"
                    : lookupResult.status}
                </span>
              </div>

              <div>
                <div className="text-[11.5px] text-[#52645B]">
                  {lookupResult.source_type === "INSTITUTION_DONATION"
                    ? "Kurum Bağış Teslimatı"
                    : "Müşteri Kurtarma Bileti"}{" "}
                  · {lookupResult.store_label}
                </div>
                <h3 className="font-serif text-[18px] font-semibold text-[#12261C] mt-0.5">
                  {formatProductNameTr(lookupResult.title)}
                </h3>
                <p className="text-[12.5px] text-[#52645B] mt-1">
                  {lookupResult.message_tr}
                </p>
              </div>

              <div className="bg-white border border-[#E4DFD3] rounded-[10px] p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52645B]">
                  Teslim İçeriği ({lookupResult.quantity} adet)
                </div>
                <ul className="text-[12.5px] text-[#12261C] space-y-1">
                  {lookupResult.items_summary.map((it, idx) => (
                    <li key={`qr-it-${idx}`} className="flex items-center gap-2">
                      <span className="w-1 h-1 rounded-full bg-[#2D6A4F] shrink-0" />
                      <span>{formatProductNameTr(it)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-2 divide-x divide-[#E4DFD3] bg-white border border-[#E4DFD3] rounded-[10px]">
                <div className="p-3.5">
                  <div className="text-[11px] text-[#52645B]">Tahsil Edilecek</div>
                  <div className="font-mono text-[17px] font-semibold text-[#12261C] eq-num mt-0.5">
                    {lookupResult.payable_tl <= 0
                      ? lookupResult.source_type === "INSTITUTION_DONATION"
                        ? "₺0 · Sosyal Bağış"
                        : "₺0 · Dayanışma"
                      : formatTL(lookupResult.payable_tl, 2)}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] text-[#52645B]">Kurtarılan CO₂e</div>
                  <div className="font-mono text-[17px] font-semibold text-[#2D6A4F] eq-num inline-flex items-center gap-1.5 mt-0.5">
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
                  className="eq-btn-primary w-full text-[13.5px] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4 text-[#74C69D]" />
                  {redeeming ? "Teslim Onaylanıyor..." : "Teslimi Onayla & Stoktan Düş"}
                </button>
              ) : (
                <div className="bg-[#E4F2EA] border border-[#2D6A4F]/25 rounded-[10px] px-4 py-3 flex items-center gap-2.5 text-[12.5px] font-medium text-[#133122]">
                  <CheckCircle2 className="w-4 h-4 text-[#2D6A4F] shrink-0" />
                  <span>
                    Bu kod için teslim işlemi kapatılmıştır (çift okutma koruması aktif).
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
