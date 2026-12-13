import React, { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Leaf,
  Minus,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { EquoraLogo } from "../components/EquoraLogo";
import { SkeletonRows } from "../components/SkeletonRows";
import { useToast } from "../components/ToastProvider";
import type {
  AppRoute,
  CustomerCatalogResponse,
  QrReservationItem,
  QrReservationListResponse,
  StoreInfo,
} from "../types/equora";
import {
  formatNumber,
  formatProductNameTr,
  formatTL,
} from "../utils/formatters";

interface CustomerPortalPageProps {
  stores: StoreInfo[];
  onNavigate: (route: AppRoute) => void;
  onVerifyInMarket: (qrCode: string) => void;
  initialTicket?: QrReservationItem | null;
  onClearInitialTicket?: () => void;
}

type ConsumerTab = "bundles" | "singles" | "tickets";

export const CustomerPortalPage: React.FC<CustomerPortalPageProps> = ({
  stores,
  onNavigate,
  onVerifyInMarket,
  initialTicket = null,
  onClearInitialTicket,
}) => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<ConsumerTab>(
    initialTicket ? "tickets" : "bundles"
  );
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [bundleFilter, setBundleFilter] = useState<"ALL" | "FREE" | "PAID">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [catalog, setCatalog] = useState<CustomerCatalogResponse | null>(null);
  const [reservations, setReservations] = useState<QrReservationListResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalTicket, setModalTicket] = useState<QrReservationItem | null>(initialTicket);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [demoBarOpen, setDemoBarOpen] = useState<boolean>(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catRes, resList] = await Promise.all([
        equoraApi.getCustomerCatalog({
          storeId: selectedStoreId,
          category: selectedCategory,
        }),
        equoraApi.getCustomerReservations({ storeId: selectedStoreId }),
      ]);
      setCatalog(catRes);
      setReservations(resList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Katalog yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId, selectedCategory]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (initialTicket) {
      setModalTicket(initialTicket);
      setActiveTab("tickets");
      onClearInitialTicket?.();
    }
  }, [initialTicket, onClearInitialTicket]);

  const filteredSingles = useMemo(() => {
    const items = catalog?.single_items ?? [];
    if (!searchQuery.trim()) return items;
    const q = searchQuery.trim().toLowerCase();
    return items.filter(
      (x) =>
        x.product_name.toLowerCase().includes(q) ||
        formatProductNameTr(x.product_name).toLowerCase().includes(q) ||
        x.category.toLowerCase().includes(q) ||
        x.district.toLowerCase().includes(q)
    );
  }, [catalog, searchQuery]);

  const activeReservedTicket = useMemo(() => {
    return (reservations?.items ?? []).find((r) => r.status === "RESERVED") ?? null;
  }, [reservations]);

  const getQty = (id: string) => qtyMap[id] ?? 1;
  const setQty = (id: string, next: number, maxQty: number) => {
    setQtyMap((prev) => ({
      ...prev,
      [id]: Math.max(1, Math.min(maxQty, next)),
    }));
  };

  const handleReserve = async (
    type: "SURPRISE_BUNDLE" | "SINGLE_ITEM",
    itemRefId: string,
    forceQty?: number
  ) => {
    const qty = forceQty ?? getQty(itemRefId);
    setBusyId(itemRefId);
    setError(null);
    try {
      const ticket = await equoraApi.createReservation({
        reservation_type: type,
        item_ref_id: itemRefId,
        quantity: qty,
      });
      setModalTicket(ticket);
      await loadAll();
      showToast(`Anonim QR biletiniz oluşturuldu: ${ticket.qr_code}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Rezervasyon başarısız.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (qrCode: string) => {
    setBusyId(qrCode);
    setError(null);
    try {
      await equoraApi.cancelReservation(qrCode);
      await loadAll();
      showToast(`${qrCode} iptal edildi ve stok tekrar açıldı.`, "info");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "İptal başarısız.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    showToast(`${code} panoya kopyalandı.`, "info");
    window.setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#12261C] flex flex-col">
      {/* Biniş-Kartı Tarzı QR Bilet Onay Modalı */}
      {modalTicket && (
        <div
          className="fixed inset-0 z-50 bg-[#0F271B]/55 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setModalTicket(null)}
        >
          <div
            className="w-full max-w-sm bg-white border border-[#E4DFD3] rounded-[16px] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Üst Koyu Orman Şerit */}
            <div className="bg-[#133122] text-[#F8F6F1] px-5 py-4 flex items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#74C69D]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#74C69D]" />
                  Rezervasyon Onaylandı
                </div>
                <h2 className="font-serif text-[18px] font-semibold text-white mt-0.5 leading-snug">
                  {formatProductNameTr(modalTicket.title)}
                </h2>
                <div className="text-[12px] text-[#C5D6CC] mt-0.5">
                  {modalTicket.store_label} · {modalTicket.pickup_window}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalTicket(null)}
                aria-label="Kapat"
                className="p-1 rounded-[6px] text-[#C5D6CC] hover:bg-white/10 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Orta Özet */}
            <div className="px-5 py-4 grid grid-cols-3 divide-x divide-[#E4DFD3] text-center text-[11.5px]">
              <div>
                <div className="text-[#52645B]">Kasada</div>
                <div className="font-mono font-semibold text-[#12261C] eq-num mt-0.5">
                  {modalTicket.discounted_total_tl <= 0
                    ? "₺0,00"
                    : formatTL(modalTicket.discounted_total_tl, 2)}
                </div>
              </div>
              <div>
                <div className="text-[#52645B]">Tasarruf</div>
                <div className="font-mono font-semibold text-[#2D6A4F] eq-num mt-0.5">
                  {formatTL(modalTicket.savings_tl, 2)}
                </div>
              </div>
              <div>
                <div className="text-[#52645B]">CO₂e</div>
                <div className="font-mono font-semibold text-[#2D6A4F] eq-num mt-0.5">
                  {modalTicket.co2_saved_kg.toFixed(1)} kg
                </div>
              </div>
            </div>

            {/* Kesikli Yırtma Çizgisi */}
            <div className="eq-ticket-notch mx-0" />

            {/* Alt QR Alanı */}
            <div className="px-5 py-5 flex flex-col items-center gap-3.5 bg-white">
              <QRCodeSVG
                value={modalTicket.qr_code}
                size={168}
                fgColor="#133122"
                bgColor="#FFFFFF"
                level="M"
              />
              <button
                type="button"
                onClick={() => handleCopy(modalTicket.qr_code)}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[8px] bg-[#F8F6F1] border border-[#E4DFD3] font-mono text-[14px] font-semibold text-[#12261C] hover:border-[#1B4332]"
              >
                <span>{modalTicket.qr_code}</span>
                {copiedCode === modalTicket.qr_code ? (
                  <Check className="w-3.5 h-3.5 text-[#2D6A4F]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#52645B]" />
                )}
              </button>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-[#52645B]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#2D6A4F]" />
                KVKK Anonim Bilet · İsim veya telefon içermez
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalTicket(null);
                  setActiveTab("tickets");
                }}
                className="eq-btn-primary w-full text-[13px]"
              >
                QR Biletlerime Git
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hafif 60px Yapışkan Tüketici Üst Barı */}
      <header className="sticky top-0 z-40 h-[60px] bg-[#133122] text-[#F8F6F1] border-b border-white/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate("/")}
              className="flex items-center gap-2.5 shrink-0"
            >
              <EquoraLogo width={28} height={26} />
              <span className="text-[14px] font-semibold tracking-[0.22em] text-white">
                EQUORA
              </span>
            </button>

            <span className="hidden sm:inline-block w-px h-5 bg-white/15" />

            <select
              aria-label="Semt seçimi"
              value={selectedStoreId ?? ""}
              onChange={(e) =>
                setSelectedStoreId(e.target.value ? Number(e.target.value) : null)
              }
              className="bg-transparent text-[13px] font-medium text-[#D5E3DB] hover:text-white focus:outline-none cursor-pointer truncate max-w-[180px]"
            >
              <option value="" className="text-[#12261C] bg-white">
                Tüm İstanbul
              </option>
              {stores.map((s) => (
                <option key={s.store_id} value={s.store_id} className="text-[#12261C] bg-white">
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <nav className="hidden md:flex items-center gap-1 text-[13px]">
            {(
              [
                { key: "bundles", label: "Sürpriz Paketler" },
                { key: "singles", label: "Tekil Ürünler" },
                {
                  key: "tickets",
                  label:
                    reservations && reservations.active_count > 0
                      ? `QR Biletlerim (${reservations.active_count})`
                      : "QR Biletlerim",
                },
              ] as const
            ).map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`px-3.5 py-1.5 rounded-[7px] transition-colors ${
                    active
                      ? "bg-white/15 text-white font-semibold"
                      : "text-[#C5D6CC] hover:text-white font-medium"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="text-[12.5px] font-medium text-[#C5D6CC] hover:text-white transition-colors shrink-0"
          >
            Anasayfa
          </button>
        </div>
      </header>

      {/* Mobil Alt Sekme Şeridi */}
      <div className="md:hidden bg-white border-b border-[#E4DFD3] px-3 py-1.5 flex items-center justify-around text-[12.5px]">
        {(
          [
            { key: "bundles", label: "Paketler" },
            { key: "singles", label: "Tekil Ürünler" },
            {
              key: "tickets",
              label: `Biletlerim (${reservations?.active_count ?? 0})`,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`px-3 py-1.5 rounded-[6px] ${
              activeTab === t.key
                ? "bg-[#133122] text-white font-semibold"
                : "text-[#52645B] font-medium"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Ana İçerik */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {error && (
          <div className="bg-[#FDF0EC] border border-[#B93815]/30 text-[#B93815] rounded-[10px] px-4 py-3 text-[13px] font-medium">
            {error}
          </div>
        )}

        {/* SEKME 1: Sürpriz & Ücretsiz Dayanışma Paketleri */}
        {activeTab === "bundles" && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4DFD3] pb-4">
              <div>
                <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
                  Sürpriz &amp; Dayanışma Paketleri
                </h1>
                <p className="text-[13.5px] text-[#52645B] mt-1">
                  Ücretsiz dayanışma kutularını veya indirimli taze gıda paketlerini seçip tek
                  tıkla anonim QR biletinizi alın.
                </p>
              </div>

              <div className="inline-flex items-center gap-1 border border-[#E4DFD3] bg-white rounded-[8px] p-0.5 text-[12.5px]">
                {(
                  [
                    { key: "ALL", label: "Tümü" },
                    {
                      key: "FREE",
                      label: `Ücretsiz Dayanışma (${catalog?.summary.available_free_boxes ?? 0})`,
                    },
                    { key: "PAID", label: "İndirimli Paketler" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setBundleFilter(f.key)}
                    className={`px-3 py-1.5 rounded-[6px] font-medium transition-colors ${
                      bundleFilter === f.key
                        ? "bg-[#133122] text-white"
                        : "text-[#52645B] hover:text-[#12261C]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && !catalog ? (
              <SkeletonRows rows={4} columns={3} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {(catalog?.bundles ?? [])
                  .filter((b) =>
                    bundleFilter === "FREE"
                      ? Boolean(b.is_free)
                      : bundleFilter === "PAID"
                      ? !b.is_free
                      : true
                  )
                  .map((b) => {
                    const isFree = Boolean(b.is_free);
                    const qty = isFree ? 1 : getQty(b.bundle_id);
                    const maxQty = isFree ? 1 : Math.min(3, b.available_boxes);
                    const soldOut = b.available_boxes <= 0;

                    return (
                      <article
                        key={b.bundle_id}
                        className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div
                            className={`h-1 w-full ${
                              isFree ? "bg-[#133122]" : "bg-[#D96B27]"
                            }`}
                          />
                          <div className="p-5 space-y-3.5">
                            <div className="flex items-center justify-between gap-2 text-[12px]">
                              <span
                                className={`font-mono font-semibold eq-num ${
                                  isFree ? "text-[#1B4332]" : "text-[#D96B27]"
                                }`}
                              >
                                {isFree ? "Ücretsiz Dayanışma · ₺0" : `-%${b.discount_pct} İndirim`}
                              </span>
                              <span className="text-[#52645B]">{b.district}</span>
                            </div>

                            <div>
                              <h2 className="font-serif text-[18px] font-semibold text-[#12261C] leading-snug">
                                {b.title}
                              </h2>
                              <p className="text-[12.5px] text-[#52645B] mt-1 leading-relaxed">
                                {b.description_tr}
                              </p>
                            </div>

                            <ul className="space-y-1.5 pt-2 border-t border-[#E4DFD3] text-[12.5px] text-[#12261C]">
                              {b.items_summary.map((item, idx) => (
                                <li
                                  key={`${b.bundle_id}-item-${idx}`}
                                  className="flex items-center gap-2"
                                >
                                  <span className="w-1 h-1 rounded-full bg-[#2D6A4F] shrink-0" />
                                  <span className="truncate">{formatProductNameTr(item)}</span>
                                </li>
                              ))}
                            </ul>

                            <div className="flex items-center justify-between text-[12px] text-[#52645B] pt-1">
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-[#2D6A4F]" />
                                {b.pickup_window}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono text-[#2D6A4F] eq-num">
                                <Leaf className="w-3.5 h-3.5" />
                                {(b.co2_saved_kg * qty).toFixed(1)} kg CO₂e
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="px-5 py-4 border-t border-[#E4DFD3] bg-[#F8F6F1]/50 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="flex items-baseline gap-2">
                                <span
                                  className={`font-mono text-[20px] font-semibold eq-num leading-none ${
                                    isFree ? "text-[#1B4332]" : "text-[#12261C]"
                                  }`}
                                >
                                  {isFree
                                    ? "₺0,00"
                                    : formatTL(b.discounted_price_tl * qty, 2)}
                                </span>
                                <span className="font-mono text-[12px] text-[#52645B] line-through eq-num">
                                  {formatTL(b.original_price_tl * qty, 2)}
                                </span>
                              </div>
                              <div className="text-[11.5px] text-[#52645B] font-mono eq-num mt-1">
                                Kalan {b.available_boxes} / {b.total_boxes} kutu
                              </div>
                            </div>

                            {!soldOut && isFree && (
                              <span className="text-[11.5px] font-medium text-[#1B4332]">
                                Kişi başı 1 kutu
                              </span>
                            )}

                            {!soldOut && !isFree && (
                              <div className="inline-flex items-center gap-1 bg-white border border-[#E4DFD3] rounded-[8px] p-0.5">
                                <button
                                  type="button"
                                  onClick={() => setQty(b.bundle_id, qty - 1, maxQty)}
                                  className="w-7 h-7 rounded-[6px] hover:bg-[#F8F6F1] flex items-center justify-center text-[#12261C]"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-6 text-center font-mono text-[13px] font-semibold eq-num">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setQty(b.bundle_id, qty + 1, maxQty)}
                                  className="w-7 h-7 rounded-[6px] hover:bg-[#F8F6F1] flex items-center justify-center text-[#12261C]"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={soldOut || busyId === b.bundle_id}
                            onClick={() =>
                              void handleReserve("SURPRISE_BUNDLE", b.bundle_id, qty)
                            }
                            className="eq-btn-primary w-full text-[13px] inline-flex items-center justify-center gap-2 disabled:opacity-45"
                          >
                            <QrCode className="w-3.5 h-3.5 text-[#74C69D]" />
                            {busyId === b.bundle_id
                              ? "Bilet Hazırlanıyor..."
                              : soldOut
                              ? "Tükendi"
                              : isFree
                              ? "Ücretsiz QR Bilet Al"
                              : "QR ile Ayır"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
              </div>
            )}
          </section>
        )}

        {/* SEKME 2: Tekil İndirimli Ürünler */}
        {activeTab === "singles" && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4DFD3] pb-4">
              <div>
                <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
                  Tekil İndirimli Ürünler
                </h1>
                <p className="text-[13.5px] text-[#52645B] mt-1">
                  Bugüne özel fiyatlanan taze ürünleri adet bazlı seçin ve anonim QR biletinizle
                  kasadan alın.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#52645B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ürün veya semt ara..."
                    className="h-9 w-52 pl-8 pr-3 rounded-[8px] bg-white border border-[#E4DFD3] text-[12.5px] focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
                <select
                  aria-label="Kategori filtresi"
                  value={selectedCategory ?? ""}
                  onChange={(e) => setSelectedCategory(e.target.value || null)}
                  className="h-9 px-3 rounded-[8px] bg-white border border-[#E4DFD3] text-[12.5px] font-medium focus:outline-none focus:border-[#1B4332]"
                >
                  <option value="">Tüm Kategoriler</option>
                  {(catalog?.categories ?? []).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSingles.map((item) => {
                const qty = getQty(item.batch_id);
                const maxQty = Math.min(5, item.available_qty);
                const soldOut = item.available_qty <= 0;
                return (
                  <article
                    key={item.batch_id}
                    className="bg-white border border-[#E4DFD3] rounded-[12px] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-mono font-semibold text-[#D96B27] eq-num">
                          -%{item.discount_pct} İndirim
                        </span>
                        <span className="text-[#52645B] font-mono text-[11.5px] eq-num">
                          SKT {item.days_to_expiry} gün
                        </span>
                      </div>
                      <h2 className="font-semibold text-[15px] text-[#12261C] leading-snug">
                        {formatProductNameTr(item.product_name)}
                      </h2>
                      <div className="text-[12px] text-[#52645B]">
                        {item.store_label} · {item.category}
                      </div>
                      <div className="flex items-center justify-between text-[12px] text-[#52645B] font-mono eq-num pt-1">
                        <span>{item.available_qty} adet stokta</span>
                        <span className="text-[#2D6A4F]">
                          {(item.unit_co2_kg * qty).toFixed(2)} kg CO₂e
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#E4DFD3] space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-mono text-[11.5px] text-[#52645B] line-through eq-num">
                            {formatTL(item.original_price_tl * qty, 2)}
                          </div>
                          <div className="font-mono text-[18px] font-semibold text-[#12261C] eq-num leading-none mt-0.5">
                            {formatTL(item.discounted_price_tl * qty, 2)}
                          </div>
                        </div>

                        {!soldOut && (
                          <div className="inline-flex items-center gap-1 bg-[#F8F6F1] border border-[#E4DFD3] rounded-[8px] p-0.5">
                            <button
                              type="button"
                              onClick={() => setQty(item.batch_id, qty - 1, maxQty)}
                              className="w-7 h-7 rounded-[6px] hover:bg-white flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center font-mono text-[13px] font-semibold eq-num">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => setQty(item.batch_id, qty + 1, maxQty)}
                              className="w-7 h-7 rounded-[6px] hover:bg-white flex items-center justify-center"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={soldOut || busyId === item.batch_id}
                        onClick={() => void handleReserve("SINGLE_ITEM", item.batch_id, qty)}
                        className="eq-btn-primary w-full !min-h-[36px] text-[12.5px] disabled:opacity-45"
                      >
                        {busyId === item.batch_id
                          ? "Ayrılıyor..."
                          : soldOut
                          ? "Tükendi"
                          : "QR ile Ayır"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* SEKME 3: Boarding-Pass / Apple Wallet Tarzı QR Biletlerim */}
        {activeTab === "tickets" && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4DFD3] pb-4">
              <div>
                <h1 className="font-serif text-[28px] font-semibold tracking-tight text-[#12261C] leading-tight">
                  QR Kurtarma Biletlerim
                </h1>
                <p className="text-[13.5px] text-[#52645B] mt-1">
                  Mağaza kasasında biletinizi gösterin; teslim tamamlandığında durum otomatik
                  güncellenir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="eq-btn-secondary px-3.5 !min-h-[36px] text-[12.5px]"
              >
                Durumları Yenile
              </button>
            </div>

            {/* Tek Yatay Hairline Kişisel Etki Şeridi */}
            {reservations && (
              <div className="bg-white border border-[#E4DFD3] rounded-[12px] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E4DFD3]">
                <div className="p-4 sm:p-5">
                  <div className="text-[12px] text-[#52645B]">Aktif / Teslim Alınan Bilet</div>
                  <div className="font-mono text-[22px] font-semibold text-[#12261C] eq-num mt-1">
                    {reservations.active_count} aktif{" "}
                    <span className="text-[14px] text-[#2D6A4F] font-normal">
                      · {reservations.picked_up_count} teslim
                    </span>
                  </div>
                </div>
                <div className="p-4 sm:p-5">
                  <div className="text-[12px] text-[#52645B]">Toplam Bütçe Tasarrufunuz</div>
                  <div className="font-mono text-[22px] font-semibold text-[#1B4332] eq-num mt-1">
                    {formatTL(reservations.total_savings_tl, 2)}
                  </div>
                </div>
                <div className="p-4 sm:p-5">
                  <div className="text-[12px] text-[#52645B]">Önlediğiniz Karbon Salımı</div>
                  <div className="font-mono text-[22px] font-semibold text-[#2D6A4F] eq-num mt-1">
                    {formatNumber(reservations.total_co2_saved_kg, 2)} kg CO₂e
                  </div>
                </div>
              </div>
            )}

            {!reservations || reservations.items.length === 0 ? (
              <div className="bg-white border border-[#E4DFD3] rounded-[12px] p-12 text-center space-y-3">
                <QrCode className="w-10 h-10 text-[#8FA89B] mx-auto" />
                <div className="font-serif text-[20px] font-semibold text-[#12261C]">
                  Henüz QR biletiniz yok
                </div>
                <p className="text-[13.5px] text-[#52645B] max-w-md mx-auto">
                  Sürpriz Paketler veya Tekil Ürünler sekmesinden dilediğiniz ürünü ayırarak
                  anında anonim QR biletinizi oluşturabilirsiniz.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("bundles")}
                  className="eq-btn-primary px-5 text-[13px]"
                >
                  Paketlere Göz At
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {reservations.items.map((r) => {
                  const isReserved = r.status === "RESERVED";
                  const isPickedUp = r.status === "PICKED_UP";
                  const isCancelled = r.status === "CANCELLED";

                  return (
                    <article
                      key={r.qr_code}
                      className={`bg-white border border-[#E4DFD3] rounded-[16px] overflow-hidden flex flex-col justify-between shadow-sm ${
                        isCancelled ? "opacity-65" : ""
                      }`}
                    >
                      {/* Biniş Kartı Üst Koyu Orman Şerit */}
                      <div className="bg-[#133122] text-[#F8F6F1] px-5 py-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <span className="text-[#C5D6CC] truncate">{r.store_label}</span>
                          <span
                            className={`inline-flex items-center gap-1.5 font-medium shrink-0 ${
                              isReserved
                                ? "text-[#F4A261]"
                                : isPickedUp
                                ? "text-[#74C69D]"
                                : "text-[#8FA89B]"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isReserved
                                  ? "bg-[#F4A261]"
                                  : isPickedUp
                                  ? "bg-[#74C69D]"
                                  : "bg-[#8FA89B]"
                              }`}
                            />
                            {isReserved
                              ? "Kasada Bekliyor"
                              : isPickedUp
                              ? "Teslim Alındı"
                              : "İptal Edildi"}
                          </span>
                        </div>
                        <h3 className="font-serif text-[17px] font-semibold text-white leading-snug">
                          {formatProductNameTr(r.title)}
                        </h3>
                        <div className="text-[11.5px] text-[#C5D6CC] inline-flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-[#74C69D]" />
                          {r.pickup_window}
                        </div>
                      </div>

                      {/* Orta Bölüm: Ürünler + Tasarruf */}
                      <div className="px-5 py-4 space-y-3 flex-1">
                        <ul className="space-y-1 text-[12.5px] text-[#12261C]">
                          {r.items_summary.slice(0, 4).map((it, idx) => (
                            <li
                              key={`${r.qr_code}-it-${idx}`}
                              className="flex items-center gap-2"
                            >
                              <span className="w-1 h-1 rounded-full bg-[#2D6A4F] shrink-0" />
                              <span className="truncate">{formatProductNameTr(it)}</span>
                            </li>
                          ))}
                        </ul>

                        <div className="pt-2.5 border-t border-[#E4DFD3] flex items-baseline justify-between text-[12.5px]">
                          <span className="font-mono font-semibold text-[#12261C] eq-num">
                            {r.discounted_total_tl <= 0
                              ? "Ücretsiz (₺0)"
                              : formatTL(r.discounted_total_tl, 2)}
                          </span>
                          <span className="font-mono text-[#2D6A4F] text-[12px] eq-num">
                            -{formatTL(r.savings_tl, 2)} · {r.co2_saved_kg.toFixed(1)} kg CO₂e
                          </span>
                        </div>
                      </div>

                      {/* Kesikli Biniş-Kartı Yırtma Çizgisi */}
                      <div className="eq-ticket-notch" />

                      {/* Alt Bölüm: Merkezde SVG QR + Kod + Sade İptal Linki (0 geliştirici butonu!) */}
                      <div className="px-5 py-5 flex flex-col items-center gap-3 bg-white">
                        <QRCodeSVG
                          value={r.qr_code}
                          size={140}
                          fgColor={isReserved ? "#133122" : "#8FA89B"}
                          bgColor="#FFFFFF"
                          level="M"
                        />

                        <button
                          type="button"
                          onClick={() => handleCopy(r.qr_code)}
                          className="inline-flex items-center gap-1.5 font-mono text-[13px] font-semibold text-[#12261C] bg-[#F8F6F1] border border-[#E4DFD3] px-3 py-1 rounded-[6px] hover:border-[#1B4332]"
                        >
                          <span>{r.qr_code}</span>
                          {copiedCode === r.qr_code ? (
                            <Check className="w-3.5 h-3.5 text-[#2D6A4F]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#52645B]" />
                          )}
                        </button>

                        <div className="w-full flex items-center justify-between text-[11.5px] text-[#52645B] pt-1">
                          <span>{r.quantity} adet · KVKK Anonim</span>
                          {isReserved && (
                            <button
                              type="button"
                              disabled={busyId === r.qr_code}
                              onClick={() => void handleCancel(r.qr_code)}
                              className="text-[#B93815] hover:underline font-medium disabled:opacity-45"
                            >
                              İptal Et
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Sayfa Altında Zarif, Daraltılabilir Jüri Demo Çubuğu (Biletin dışına alındı) */}
      <footer className="border-t border-[#E4DFD3] bg-white mt-auto">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#52645B]">
            <span>KVKK Uyumlu Anonim Kurtarma · Kişisel veri toplanmaz</span>
            <button
              type="button"
              onClick={() => setDemoBarOpen((o) => !o)}
              className="inline-flex items-center gap-1 text-[#52645B] hover:text-[#12261C] font-medium"
            >
              <span>Jüri Demo Kısayolu</span>
              {demoBarOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {demoBarOpen && (
            <div className="mt-2.5 pt-2.5 border-t border-[#E4DFD3] flex flex-wrap items-center justify-between gap-3 text-[12px]">
              <span className="text-[#52645B]">
                {activeReservedTicket
                  ? `Aktif bilet (${activeReservedTicket.qr_code}) kasiyer doğrulama ekranında test edilebilir.`
                  : "Kasiyer QR doğrulamasını denemek için önce bir paket ayırtın veya doğrudan mağaza panelini açın."}
              </span>
              <button
                type="button"
                onClick={() =>
                  activeReservedTicket
                    ? onVerifyInMarket(activeReservedTicket.qr_code)
                    : onNavigate("/market")
                }
                className="inline-flex items-center gap-1.5 font-semibold text-[#1B4332] hover:underline"
              >
                <span>
                  {activeReservedTicket
                    ? `${activeReservedTicket.qr_code} kodunu kasiyer ekranında test et`
                    : "Mağaza paneline geç"}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
};
