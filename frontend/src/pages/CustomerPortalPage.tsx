import React, { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Home,
  Leaf,
  Minus,
  Package,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  Store,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { EquoraLogo } from "../components/EquoraLogo";
import type {
  AppRoute,
  CustomerCatalogResponse,
  QrReservationItem,
  QrReservationListResponse,
  StoreInfo,
} from "../types/equora";
import { formatNumber, formatTL } from "../utils/formatters";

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
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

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
        x.category.toLowerCase().includes(q) ||
        x.district.toLowerCase().includes(q)
    );
  }, [catalog, searchQuery]);

  const getQty = (id: string) => qtyMap[id] ?? 1;
  const setQty = (id: string, next: number, maxQty: number) => {
    setQtyMap((prev) => ({
      ...prev,
      [id]: Math.max(1, Math.min(maxQty, next)),
    }));
  };

  const handleReserve = async (
    type: "SURPRISE_BUNDLE" | "SINGLE_ITEM",
    itemRefId: string
  ) => {
    const qty = getQty(itemRefId);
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
      showToast(`QR biletiniz hazır: ${ticket.qr_code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rezervasyon başarısız.");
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
      showToast(`${qrCode} iptal edildi ve stok tekrar açıldı.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "İptal başarısız.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="min-h-screen bg-[#FBF6EC] text-[#1F4D36]">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#1F4D36] text-[#FBF6EC] px-5 py-3.5 rounded-[14px] shadow-lg border border-[#8FD3A8]/30 flex items-center gap-2.5 text-[14px] font-bold">
          <CheckCircle2 className="w-4 h-4 text-[#8FD3A8] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* QR Bilet Onay Modalı */}
      {modalTicket && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setModalTicket(null)}
        >
          <div
            className="bg-[#FBF6EC] border-2 border-[#1F4D36] rounded-[24px] max-w-md w-full p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="eq-chip-donation px-3 py-1 text-[11px]">
                  Rezervasyon Onaylandı ✓
                </span>
                <h2 className="text-[20px] font-extrabold text-[#1F4D36] mt-2 leading-snug">
                  {modalTicket.title}
                </h2>
                <p className="text-[12px] font-bold text-[#4A5A50] mt-0.5">
                  {modalTicket.store_label} · {modalTicket.pickup_window}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalTicket(null)}
                className="p-2 rounded-[10px] hover:bg-[#EADFC8]/60 text-[#4A5A50]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white rounded-[20px] p-5 border border-[#EADFC8] flex flex-col items-center gap-3">
              <QRCodeSVG
                value={modalTicket.qr_code}
                size={180}
                fgColor="#1F4D36"
                bgColor="#FFFFFF"
                level="M"
              />
              <button
                type="button"
                onClick={() => handleCopy(modalTicket.qr_code)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-[12px] bg-[#FBF6EC] border border-[#EADFC8] text-[15px] font-extrabold text-[#1F4D36] tracking-wider hover:border-[#2F7D4F]"
              >
                <span>{modalTicket.qr_code}</span>
                {copiedCode === modalTicket.qr_code ? (
                  <Check className="w-4 h-4 text-[#2F7D4F]" />
                ) : (
                  <Copy className="w-4 h-4 text-[#4A5A50]" />
                )}
              </button>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#2F7D4F]">
                <ShieldCheck className="w-3.5 h-3.5" />
                KVKK Anonim Bilet — İsim veya telefon içermez
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-[12px]">
              <div className="bg-white rounded-[12px] p-2.5 border border-[#EADFC8]">
                <div className="text-[#4A5A50] font-semibold">Kasada Ödenecek</div>
                <div className="text-[15px] font-extrabold text-[#1F4D36]">
                  {modalTicket.discounted_total_tl <= 0
                    ? "Ücretsiz (₺0)"
                    : formatTL(modalTicket.discounted_total_tl, 2)}
                </div>
              </div>
              <div className="bg-white rounded-[12px] p-2.5 border border-[#EADFC8]">
                <div className="text-[#4A5A50] font-semibold">Tasarruf</div>
                <div className="text-[15px] font-extrabold text-[#2F7D4F]">
                  {formatTL(modalTicket.savings_tl, 2)}
                </div>
              </div>
              <div className="bg-white rounded-[12px] p-2.5 border border-[#EADFC8]">
                <div className="text-[#4A5A50] font-semibold">Kurtarılan CO₂</div>
                <div className="text-[15px] font-extrabold text-[#2F7D4F]">
                  {modalTicket.co2_saved_kg.toFixed(1)} kg
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalTicket(null);
                  setActiveTab("tickets");
                }}
                className="eq-btn-primary flex-1 text-[13px]"
              >
                QR Kodlarıma Git
              </button>
              <button
                type="button"
                onClick={() => {
                  const code = modalTicket.qr_code;
                  setModalTicket(null);
                  onVerifyInMarket(code);
                }}
                className="eq-btn-orange flex-1 text-[13px] inline-flex items-center justify-center gap-1.5"
              >
                <span>Kasada Doğrula</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-[1296px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Müşteri Üst Barı (B2B'den tamamen izole sade tüketici başlığı) */}
        <header className="relative overflow-hidden bg-[#1F4D36] text-[#FBF6EC] rounded-[24px] px-6 py-5 shadow-sm">
          <EquoraLogo
            width={170}
            height={155}
            watermark
            className="pointer-events-none select-none absolute -right-4 -top-5 opacity-10"
          />

          <div className="relative z-10 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => onNavigate("/")}
                className="flex items-center gap-3 text-left group"
              >
                <EquoraLogo width={36} height={33} />
                <div>
                  <div className="text-[20px] font-extrabold tracking-[6px] leading-none text-[#FBF6EC]">
                    EQUORA
                  </div>
                  <div className="text-[12px] font-semibold text-[#8FD3A8] mt-1">
                    Kurtarma Pazarı · Müşteri &amp; Anonim QR
                  </div>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-[12px] px-3 py-1.5 min-h-[40px]">
                  <Store className="w-4 h-4 text-[#8FD3A8]" />
                  <select
                    aria-label="Müşteri şube seçimi"
                    value={selectedStoreId ?? ""}
                    onChange={(e) =>
                      setSelectedStoreId(e.target.value ? Number(e.target.value) : null)
                    }
                    className="bg-transparent text-[#FBF6EC] text-[13px] font-bold focus:outline-none cursor-pointer pr-1"
                  >
                    <option value="" className="text-[#1F4D36] bg-[#FBF6EC]">
                      Tüm İstanbul Şubeleri
                    </option>
                    {stores.map((s) => (
                      <option
                        key={s.store_id}
                        value={s.store_id}
                        className="text-[#1F4D36] bg-[#FBF6EC]"
                      >
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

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
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-[12px] bg-white/10 hover:bg-white/20 text-[#CFE3D6] hover:text-white text-[13px] font-bold transition-colors"
                >
                  <Store className="w-4 h-4" />
                  Market Paneli
                </button>
              </div>
            </div>

            {/* 3 Tüketici Sekmesi */}
            <nav className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/15">
              <button
                type="button"
                onClick={() => setActiveTab("bundles")}
                className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-[12px] text-[14px] font-bold transition-all ${
                  activeTab === "bundles"
                    ? "bg-[#FBF6EC] text-[#1F4D36]"
                    : "text-[#CFE3D6] hover:bg-white/10 hover:text-white"
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Sürpriz Paketler</span>
                {catalog && (
                  <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#2F7D4F] text-white">
                    {catalog.bundles.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("singles")}
                className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-[12px] text-[14px] font-bold transition-all ${
                  activeTab === "singles"
                    ? "bg-[#FBF6EC] text-[#1F4D36]"
                    : "text-[#CFE3D6] hover:bg-white/10 hover:text-white"
                }`}
              >
                <Tag className="w-4 h-4" />
                <span>Tekil İndirimli Ürünler</span>
                {catalog && (
                  <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#F08A3C] text-[#1A1208]">
                    {catalog.single_items.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("tickets")}
                className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-[12px] text-[14px] font-bold transition-all ${
                  activeTab === "tickets"
                    ? "bg-[#FBF6EC] text-[#1F4D36]"
                    : "text-[#CFE3D6] hover:bg-white/10 hover:text-white"
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>QR Kodlarım</span>
                {reservations && (
                  <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#8FD3A8] text-[#1F4D36]">
                    {reservations.active_count} aktif
                  </span>
                )}
              </button>
            </nav>
          </div>
        </header>

        {error && (
          <div className="bg-[#FDE3CC] border border-[#C2410C]/30 text-[#8A3F05] rounded-[16px] px-5 py-4 text-[14px] font-bold">
            {error}
          </div>
        )}

        {/* SEKME 1: Sürpriz Kurtarma Paketleri */}
        {activeTab === "bundles" && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-[28px] font-extrabold text-[#1F4D36]">
                  Sürpriz &amp; Ücretsiz Dayanışma Paketleri
                </h1>
                <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
                  Bağış havuzundan ayrılan <strong>ücretsiz (₺0)</strong> dayanışma kutularını
                  veya %35–%50 indirimli sürpriz paketleri tek tıkla ayırıp anonim QR biletinizi alın.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: "ALL", label: "Tüm Kutular" },
                    {
                      key: "FREE",
                      label: `Ücretsiz Kutular (₺0 · ${catalog?.summary.available_free_boxes ?? 0})`,
                    },
                    { key: "PAID", label: "RL İndirimli Paketler" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setBundleFilter(f.key)}
                    className={`px-3.5 min-h-[40px] rounded-[12px] text-[13px] font-extrabold transition-colors ${
                      bundleFilter === f.key
                        ? f.key === "FREE"
                          ? "bg-[#2F7D4F] text-white"
                          : "bg-[#1F4D36] text-[#FBF6EC]"
                        : "bg-white text-[#4A5A50] border border-[#EADFC8] hover:border-[#1F4D36]/40"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && !catalog ? (
              <div className="eq-card p-12 text-center text-[#4A5A50] font-bold">
                Sürpriz paketler yükleniyor...
              </div>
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
                        className={`rounded-[20px] p-5 flex flex-col justify-between gap-4 shadow-sm ${
                          isFree
                            ? "bg-gradient-to-b from-[#D9EFE1]/45 to-white border-2 border-[#2F7D4F]"
                            : "eq-card"
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            {isFree ? (
                              <span className="px-3 py-1 rounded-full bg-[#2F7D4F] text-white text-[12px] font-extrabold">
                                ÜCRETSİZ · ₺0
                              </span>
                            ) : (
                              <span className="eq-chip-discount px-3 py-1 text-[12px]">
                                -%{b.discount_pct} İndirim
                              </span>
                            )}
                            <span
                              className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full ${
                                isFree
                                  ? "bg-white text-[#1F4D36] border border-[#2F7D4F]/30"
                                  : "bg-[#D9EFE1] text-[#1F4D36]"
                              }`}
                            >
                              {isFree ? "KVKK Anonim Dayanışma" : b.badge}
                            </span>
                          </div>
                          <div>
                            <div className="text-[12px] font-bold text-[#2F7D4F]">
                              {b.store_label}
                            </div>
                            <h2 className="text-[18px] font-extrabold text-[#1F4D36] mt-0.5 leading-snug">
                              {b.title}
                            </h2>
                            <p className="text-[13px] font-semibold text-[#4A5A50] mt-1">
                              {b.description_tr}
                            </p>
                          </div>

                          <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70 space-y-1.5">
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                              Paket İçeriği
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {b.items_summary.map((item, idx) => (
                                <span
                                  key={`${b.bundle_id}-item-${idx}`}
                                  className="text-[11px] font-bold bg-white border border-[#EADFC8] text-[#1F4D36] px-2 py-0.5 rounded-full"
                                >
                                  {item}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold text-[#4A5A50]">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-[#2F7D4F]" />
                              {b.pickup_window}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[#2F7D4F]">
                              <Leaf className="w-3.5 h-3.5" />
                              {(b.co2_saved_kg * qty).toFixed(1)} kg CO₂e
                            </span>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#EADFC8] space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-[12px] font-bold text-[#4A5A50] line-through">
                                {formatTL(b.original_price_tl * qty, 2)}
                              </div>
                              <div
                                className={`text-[22px] font-extrabold leading-none ${
                                  isFree ? "text-[#2F7D4F]" : "text-[#1F4D36]"
                                }`}
                              >
                                {isFree
                                  ? "Ücretsiz (₺0)"
                                  : formatTL(b.discounted_price_tl * qty, 2)}
                              </div>
                              <div className="text-[11px] font-extrabold text-[#C2410C] mt-1">
                                Kalan {b.available_boxes} / {b.total_boxes} kutu
                              </div>
                            </div>

                            {!soldOut && isFree && (
                              <span className="text-[11px] font-extrabold bg-[#D9EFE1] text-[#1F4D36] px-2.5 py-1 rounded-[10px]">
                                Adil Paylaşım: 1 Kutu
                              </span>
                            )}

                            {!soldOut && !isFree && (
                              <div className="inline-flex items-center gap-1.5 bg-[#FBF6EC] border border-[#EADFC8] rounded-[12px] p-1">
                                <button
                                  type="button"
                                  onClick={() => setQty(b.bundle_id, qty - 1, maxQty)}
                                  className="w-8 h-8 rounded-[8px] hover:bg-white flex items-center justify-center text-[#1F4D36]"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-6 text-center text-[14px] font-extrabold">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setQty(b.bundle_id, qty + 1, maxQty)}
                                  className="w-8 h-8 rounded-[8px] hover:bg-white flex items-center justify-center text-[#1F4D36]"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={soldOut || busyId === b.bundle_id}
                            onClick={() => void handleReserve("SURPRISE_BUNDLE", b.bundle_id)}
                            className={`${
                              isFree ? "eq-btn-primary" : "eq-btn-orange"
                            } w-full text-[14px] inline-flex items-center justify-center gap-2 disabled:opacity-50`}
                          >
                            <QrCode className="w-4 h-4" />
                            {busyId === b.bundle_id
                              ? "QR Bilet Oluşturuluyor..."
                              : soldOut
                              ? "Tükendi"
                              : isFree
                              ? "Ücretsiz Ayır & QR Oluştur"
                              : "Paketi Ayır & QR Oluştur"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
              </div>
            )}
          </section>
        )}

        {/* SEKME 2: Tekil RL İndirimli Ürünler */}
        {activeTab === "singles" && (
          <section className="space-y-5">
            <div>
              <h1 className="text-[28px] font-extrabold text-[#1F4D36]">
                Tekil İndirimli Ürünler
              </h1>
              <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
                Dinamik fiyatlama ile indirime giren ürünleri tek tek seçip anonim QR biletinizle
                mağazadan teslim alın.
              </p>
            </div>

            <div className="eq-card p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#4A5A50] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ürün veya kategori ara..."
                  className="w-full min-h-[42px] pl-10 pr-4 rounded-[12px] bg-[#FBF6EC] border border-[#EADFC8] text-[14px] font-semibold text-[#1F4D36] focus:outline-none focus:border-[#2F7D4F]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-extrabold ${
                    selectedCategory === null
                      ? "bg-[#1F4D36] text-[#FBF6EC]"
                      : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8]"
                  }`}
                >
                  Tümü
                </button>
                {(catalog?.categories ?? []).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setSelectedCategory((prev) => (prev === cat ? null : cat))
                    }
                    className={`px-3 py-1.5 rounded-full text-[12px] font-extrabold ${
                      selectedCategory === cat
                        ? "bg-[#1F4D36] text-[#FBF6EC]"
                        : "bg-[#FBF6EC] text-[#4A5A50] border border-[#EADFC8]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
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
                    className="eq-card p-5 flex flex-col justify-between gap-3.5"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="eq-chip-discount px-2.5 py-0.5 text-[12px]">
                          -%{item.discount_pct} İndirim
                        </span>
                        {item.requires_cold_chain && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#8A3F05] bg-[#FDE3CC]/60 px-2 py-0.5 rounded-full">
                            <Snowflake className="w-3 h-3" />
                            +4°C
                          </span>
                        )}
                      </div>
                      <h2 className="text-[17px] font-extrabold text-[#1F4D36] leading-snug">
                        {item.product_name}
                      </h2>
                      <div className="text-[12px] font-semibold text-[#4A5A50]">
                        {item.store_label} · {item.category} · SKT: {item.days_to_expiry} gün
                      </div>
                      <div className="flex items-center justify-between text-[12px] font-bold">
                        <span className="inline-flex items-center gap-1 text-[#4A5A50]">
                          <Package className="w-3.5 h-3.5" />
                          {item.available_qty} adet mevcut
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#2F7D4F]">
                          <Leaf className="w-3.5 h-3.5" />
                          {(item.unit_co2_kg * qty).toFixed(2)} kg CO₂e
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#EADFC8] space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[12px] font-bold text-[#4A5A50] line-through">
                            {formatTL(item.original_price_tl * qty, 2)}
                          </div>
                          <div className="text-[20px] font-extrabold text-[#1F4D36]">
                            {formatTL(item.discounted_price_tl * qty, 2)}
                          </div>
                        </div>

                        {!soldOut && (
                          <div className="inline-flex items-center gap-1 bg-[#FBF6EC] border border-[#EADFC8] rounded-[10px] p-1">
                            <button
                              type="button"
                              onClick={() => setQty(item.batch_id, qty - 1, maxQty)}
                              className="w-7 h-7 rounded-[8px] hover:bg-white flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center text-[13px] font-extrabold">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => setQty(item.batch_id, qty + 1, maxQty)}
                              className="w-7 h-7 rounded-[8px] hover:bg-white flex items-center justify-center"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={soldOut || busyId === item.batch_id}
                        onClick={() => void handleReserve("SINGLE_ITEM", item.batch_id)}
                        className="eq-btn-primary w-full text-[13px] inline-flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        <QrCode className="w-4 h-4" />
                        {busyId === item.batch_id
                          ? "Ayrılıyor..."
                          : soldOut
                          ? "Tükendi"
                          : "Ayır & QR Oluştur"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* SEKME 3: QR Kodlarım */}
        {activeTab === "tickets" && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-[28px] font-extrabold text-[#1F4D36]">
                  QR Kurtarma Biletlerim
                </h1>
                <p className="text-[15px] font-medium text-[#4A5A50] mt-1">
                  Mağaza kasasında QR kodunuzu gösterin; kasiyer anonim kodu doğrulayınca
                  biletiniz otomatik <strong>Teslim Alındı ✓</strong> olur.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="eq-btn-secondary px-4 text-[13px]"
              >
                Durumları Yenile
              </button>
            </div>

            {/* Kişisel Etki Özeti */}
            {reservations && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="eq-card p-5">
                  <div className="text-[13px] font-bold text-[#4A5A50]">
                    Aktif / Teslim Alınan Bilet
                  </div>
                  <div className="text-[30px] font-extrabold text-[#1F4D36] mt-1">
                    {reservations.active_count} aktif{" "}
                    <span className="text-[16px] text-[#2F7D4F]">
                      · {reservations.picked_up_count} teslim
                    </span>
                  </div>
                </div>
                <div className="eq-card p-5">
                  <div className="text-[13px] font-bold text-[#4A5A50]">
                    Toplam Bütçe Tasarrufunuz
                  </div>
                  <div className="text-[30px] font-extrabold text-[#2F7D4F] mt-1">
                    {formatTL(reservations.total_savings_tl, 2)}
                  </div>
                </div>
                <div className="eq-card p-5">
                  <div className="text-[13px] font-bold text-[#4A5A50]">
                    Önlediğiniz Karbon Salımı
                  </div>
                  <div className="text-[30px] font-extrabold text-[#2F7D4F] mt-1">
                    {formatNumber(reservations.total_co2_saved_kg, 2)} kg CO₂e
                  </div>
                </div>
              </div>
            )}

            {!reservations || reservations.items.length === 0 ? (
              <div className="eq-card p-12 text-center space-y-4">
                <QrCode className="w-12 h-12 text-[#8FD3A8] mx-auto" />
                <div className="text-[19px] font-extrabold text-[#1F4D36]">
                  Henüz oluşturulmuş QR biletiniz yok
                </div>
                <p className="text-[14px] font-semibold text-[#4A5A50] max-w-md mx-auto">
                  Sürpriz Paketler veya Tekil İndirimli Ürünler sekmesinden dilediğiniz
                  paketi ayırarak anında anonim QR biletinizi oluşturabilirsiniz.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("bundles")}
                  className="eq-btn-orange px-6 text-[14px]"
                >
                  Sürpriz Paketlere Göz At
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {reservations.items.map((r) => {
                  const isReserved = r.status === "RESERVED";
                  const isPickedUp = r.status === "PICKED_UP";
                  return (
                    <article
                      key={r.qr_code}
                      className={`eq-card p-5 flex flex-col sm:flex-row gap-5 items-center sm:items-stretch ${
                        isPickedUp
                          ? "border-[#2F7D4F] bg-[#D9EFE1]/20"
                          : r.status === "CANCELLED"
                          ? "opacity-70"
                          : ""
                      }`}
                    >
                      {/* Sol: Gerçek SVG QR */}
                      <div className="bg-white rounded-[16px] p-3.5 border border-[#EADFC8] flex flex-col items-center justify-center gap-2 shrink-0">
                        <QRCodeSVG
                          value={r.qr_code}
                          size={146}
                          fgColor={isReserved ? "#1F4D36" : "#6B7280"}
                          bgColor="#FFFFFF"
                          level="M"
                        />
                        <button
                          type="button"
                          onClick={() => handleCopy(r.qr_code)}
                          className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-[#1F4D36] bg-[#FBF6EC] px-2.5 py-1 rounded-[8px] border border-[#EADFC8]"
                        >
                          <span>{r.qr_code}</span>
                          {copiedCode === r.qr_code ? (
                            <Check className="w-3.5 h-3.5 text-[#2F7D4F]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#4A5A50]" />
                          )}
                        </button>
                      </div>

                      {/* Sağ: Bilet Bilgisi & Durum */}
                      <div className="flex-1 flex flex-col justify-between gap-3 w-full">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {isReserved && (
                              <span className="eq-chip-discount px-3 py-1 text-[11px]">
                                Kasada Bekliyor
                              </span>
                            )}
                            {isPickedUp && (
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#2F7D4F] text-white text-[11px] font-extrabold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Teslim Alındı ✓
                              </span>
                            )}
                            {r.status === "CANCELLED" && (
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gray-200 text-gray-700 text-[11px] font-extrabold">
                                <XCircle className="w-3.5 h-3.5" />
                                İptal Edildi
                              </span>
                            )}
                            <span className="text-[12px] font-bold text-[#4A5A50]">
                              {r.quantity} adet
                            </span>
                          </div>

                          <h3 className="text-[17px] font-extrabold text-[#1F4D36] leading-snug">
                            {r.title}
                          </h3>
                          <div className="text-[12px] font-semibold text-[#4A5A50]">
                            {r.store_label} · {r.pickup_window}
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {r.items_summary.slice(0, 4).map((it, idx) => (
                              <span
                                key={`${r.qr_code}-s-${idx}`}
                                className="text-[11px] font-bold bg-[#FBF6EC] border border-[#EADFC8] text-[#1F4D36] px-2 py-0.5 rounded-full"
                              >
                                {it}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-[#EADFC8] space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                            <span className="font-extrabold text-[#1F4D36]">
                              {r.discounted_total_tl <= 0
                                ? "Ücretsiz Dayanışma (₺0)"
                                : `Ödenecek: ${formatTL(r.discounted_total_tl, 2)}`}
                            </span>
                            <span className="font-bold text-[#2F7D4F]">
                              -{formatTL(r.savings_tl, 2)} · {r.co2_saved_kg.toFixed(1)} kg CO₂e
                            </span>
                          </div>

                          {isReserved && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => onVerifyInMarket(r.qr_code)}
                                className="eq-btn-primary flex-1 !min-h-[38px] text-[12px] inline-flex items-center justify-center gap-1.5"
                              >
                                <span>Market Panelinde Doğrula</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busyId === r.qr_code}
                                onClick={() => void handleCancel(r.qr_code)}
                                className="eq-btn-secondary px-3 !min-h-[38px] text-[12px]"
                              >
                                İptal Et
                              </button>
                            </div>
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
      </div>
    </div>
  );
};
