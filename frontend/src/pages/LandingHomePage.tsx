import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Clock,
  Leaf,
  Package,
  QrCode,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Store,
  Tag,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { EquoraLogo } from "../components/EquoraLogo";
import type {
  AppRoute,
  CustomerCatalogResponse,
  QrReservationItem,
  SingleDiscountItem,
  SurpriseBundleItem,
} from "../types/equora";
import { formatNumber, formatTL } from "../utils/formatters";

interface LandingHomePageProps {
  onNavigate: (route: AppRoute) => void;
  onReservedFromHome: (reservation: QrReservationItem) => void;
}

const STORE_PILLS: { id: number | null; label: string }[] = [
  { id: null, label: "Tüm Şubeler" },
  { id: 1, label: "Kadıköy (Şube 1)" },
  { id: 2, label: "Beşiktaş (Şube 2)" },
  { id: 3, label: "Üsküdar (Şube 3)" },
];

export const LandingHomePage: React.FC<LandingHomePageProps> = ({
  onNavigate,
  onReservedFromHome,
}) => {
  const [catalog, setCatalog] = useState<CustomerCatalogResponse | null>(null);
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  const [bundleFilter, setBundleFilter] = useState<"ALL" | "FREE" | "PAID">("ALL");
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await equoraApi.getCustomerCatalog({ storeId: selectedStoreId });
      setCatalog(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Canlı paketler yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [selectedStoreId]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const handleQuickReserve = async (
    type: "SURPRISE_BUNDLE" | "SINGLE_ITEM",
    itemRefId: string
  ) => {
    setBusyId(itemRefId);
    setError(null);
    try {
      const created = await equoraApi.createReservation({
        reservation_type: type,
        item_ref_id: itemRefId,
        quantity: 1,
      });
      onReservedFromHome(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rezervasyon oluşturulamadı.");
    } finally {
      setBusyId(null);
    }
  };

  const featuredSingles: SingleDiscountItem[] = (catalog?.single_items ?? []).slice(0, 6);

  return (
    <div className="min-h-screen bg-[#FBF6EC] text-[#1F4D36]">
      <div className="max-w-[1296px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        {/* 1) Üst Portal Şeridi + Hero */}
        <header className="relative overflow-hidden bg-[#1F4D36] text-[#FBF6EC] rounded-[24px] p-6 md:p-9 shadow-sm">
          <EquoraLogo
            width={240}
            height={220}
            watermark
            className="pointer-events-none select-none absolute -right-6 -top-6 opacity-10"
          />

          <div className="relative z-10 space-y-7">
            {/* Üst bar */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <EquoraLogo width={42} height={38} />
                <div>
                  <div className="text-[24px] font-extrabold tracking-[8px] leading-none text-[#FBF6EC]">
                    EQUORA
                  </div>
                  <div className="text-[12px] font-semibold text-[#CFE3D6] mt-1">
                    Akıllı Gıda Kurtarma Ekosistemi · İki Taraflı B2B &amp; Tüketici Platformu
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate("/musteri")}
                  className="eq-btn-orange inline-flex items-center gap-2 px-5 text-[14px]"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Müşteri &amp; QR Ekranı
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("/market")}
                  className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-[12px] bg-[#FBF6EC] text-[#1F4D36] hover:bg-white text-[14px] font-extrabold transition-colors"
                >
                  <Store className="w-4 h-4" />
                  Market Yönetim Paneli
                </button>
              </div>
            </div>

            {/* Hero slogan & 4 canlı ekosistem sayacı */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end pt-2 border-t border-white/15">
              <div className="lg:col-span-7 space-y-3">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wider bg-white/15 text-[#8FD3A8] px-3.5 py-1 rounded-full">
                  <Sparkles className="w-3.5 h-3.5" />
                  Hurdle ML + MaskablePPO RL + Adil Bağış + Anonim QR
                </span>
                <h1 className="text-[32px] md:text-[42px] font-extrabold leading-tight text-[#FBF6EC]">
                  Çöpe gitmeden kurtaralım
                </h1>
                <p className="text-[15px] md:text-[16px] text-[#CFE3D6] font-medium max-w-2xl leading-relaxed">
                  Son tüketim tarihi yaklaşan taze gıdaları yapay zekâyla erken yakalıyor,
                  indirimli sürpriz paketlerle tüketiciye ve adil harita eşleştirmesiyle
                  yerel gıda bankalarına ulaştırıyoruz.
                </p>
              </div>

              <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
                  <div className="text-[12px] font-bold text-[#CFE3D6]">Aktif Kurtarma Kutusu</div>
                  <div className="text-[28px] font-extrabold text-[#8FD3A8] leading-tight mt-0.5">
                    {catalog ? formatNumber(catalog.summary.available_surprise_boxes) : "—"}
                  </div>
                  <div className="text-[11px] text-[#CFE3D6]">
                    {catalog?.summary.available_free_boxes
                      ? `${catalog.summary.available_free_boxes} ücretsiz dayanışma kutusu dahil`
                      : "3 İstanbul şubesinde"}
                  </div>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
                  <div className="text-[12px] font-bold text-[#CFE3D6]">RL İndirimli Ürün</div>
                  <div className="text-[28px] font-extrabold text-[#F08A3C] leading-tight mt-0.5">
                    {catalog ? formatNumber(catalog.summary.discounted_single_products) : "—"}
                  </div>
                  <div className="text-[11px] text-[#CFE3D6]">
                    {catalog ? `${formatNumber(catalog.summary.available_single_units)} adet stokta` : ""}
                  </div>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
                  <div className="text-[12px] font-bold text-[#CFE3D6]">Önlenebilir CO₂e</div>
                  <div className="text-[24px] font-extrabold text-[#FBF6EC] leading-tight mt-0.5">
                    {catalog
                      ? `${formatNumber(catalog.summary.preventable_co2_kg, 0)} kg`
                      : "—"}
                  </div>
                  <div className="text-[11px] text-[#CFE3D6]">Canlı vitrin etkisi</div>
                </div>
                <div className="bg-white/10 border border-white/15 rounded-[16px] p-4">
                  <div className="text-[12px] font-bold text-[#CFE3D6]">Eşleşen Kurum</div>
                  <div className="text-[24px] font-extrabold text-[#8FD3A8] leading-tight mt-0.5">
                    {catalog ? `${catalog.summary.matched_aid_orgs} kurum` : "—"}
                  </div>
                  <div className="text-[11px] text-[#CFE3D6]">Gıda Bankası &amp; Aşevi</div>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* 2) İki Büyük Ekosistem Kapısı */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="eq-card p-6 md:p-7 flex flex-col justify-between gap-5 border-2 border-[#EADFC8] hover:border-[#F08A3C] transition-colors">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FDE3CC] text-[#8A3F05] text-[12px] font-extrabold">
                <QrCode className="w-3.5 h-3.5" />
                Tüketici Uygulaması · /musteri
              </div>
              <h2 className="text-[24px] font-extrabold text-[#1F4D36]">
                Müşteri &amp; QR Kurtarma Pazarı
              </h2>
              <p className="text-[14px] font-semibold text-[#4A5A50] leading-relaxed">
                Mahallenizdeki marketlerin %40&apos;a varan indirimli sürpriz kurtarma
                kutularını ve tekil taze ürünlerini keşfedin; tek tıkla ayırıp KVKK uyumlu
                anonim QR kodunuzla kasadan teslim alın.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("/musteri")}
              className="eq-btn-orange inline-flex items-center justify-center gap-2 px-5 text-[15px] w-full sm:w-auto self-start"
            >
              <span>Müşteri Ekranına Gir</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-[#1F4D36] text-[#FBF6EC] rounded-[20px] p-6 md:p-7 flex flex-col justify-between gap-5 shadow-sm">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-[#8FD3A8] text-[12px] font-extrabold">
                <Store className="w-3.5 h-3.5" />
                B2B Yönetim &amp; Kasiyer · /market
              </div>
              <h2 className="text-[24px] font-extrabold text-[#FBF6EC]">
                Market Yönetim &amp; AI Paneli
              </h2>
              <p className="text-[14px] font-medium text-[#CFE3D6] leading-relaxed">
                Hurdle ML risk skorları, TreeSHAP açıklamaları, MaskablePPO dinamik fiyatlama,
                Perishable Newsvendor sipariş optimizasyonu, 60G Digital Twin, İstanbul Bağış
                Haritası ve Kasiyer QR Doğrulama ekranlarına erişin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("/market")}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-[12px] bg-[#FBF6EC] text-[#1F4D36] hover:bg-white text-[15px] font-extrabold transition-colors w-full sm:w-auto self-start"
            >
              <span>Market Paneline Gir</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {error && (
          <div className="bg-[#FDE3CC] border border-[#C2410C]/30 text-[#8A3F05] rounded-[16px] px-5 py-4 text-[14px] font-bold">
            {error}
          </div>
        )}

        {/* 3) Canlı Vitrin — Bugünün Kurtarma Paketleri */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="eq-chip-donation px-3 py-1 text-[11px] uppercase tracking-wider">
                Canlı Stok · Sıfır Mock Veri
              </span>
              <h2 className="text-[26px] font-extrabold text-[#1F4D36] mt-2">
                Bugünün Sürpriz Kurtarma Paketleri
              </h2>
              <p className="text-[14px] font-semibold text-[#4A5A50]">
                Her şubedeki gerçek RL indirimli partilerden anlık derlenir; ayırdığınız anda
                anonim QR biletiniz oluşur.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { key: "ALL", label: "Tüm Kutular" },
                  {
                    key: "FREE",
                    label: `Ücretsiz Dayanışma (₺0 · ${catalog?.summary.available_free_boxes ?? 0})`,
                  },
                  { key: "PAID", label: "RL İndirimli Paketler" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setBundleFilter(tab.key)}
                  className={`px-3.5 min-h-[40px] rounded-[12px] text-[13px] font-extrabold transition-colors ${
                    bundleFilter === tab.key
                      ? tab.key === "FREE"
                        ? "bg-[#2F7D4F] text-white"
                        : "bg-[#1F4D36] text-[#FBF6EC]"
                      : "bg-white text-[#4A5A50] border border-[#EADFC8] hover:border-[#1F4D36]/40"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <span className="hidden sm:inline-block w-px h-6 bg-[#EADFC8] mx-1" />
              {STORE_PILLS.map((sp) => (
                <button
                  key={String(sp.id)}
                  type="button"
                  onClick={() => setSelectedStoreId(sp.id)}
                  className={`px-3.5 min-h-[40px] rounded-[12px] text-[13px] font-extrabold transition-colors ${
                    selectedStoreId === sp.id
                      ? "bg-[#1F4D36] text-[#FBF6EC]"
                      : "bg-white text-[#4A5A50] border border-[#EADFC8] hover:border-[#1F4D36]/40"
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          </div>

          {loading && !catalog ? (
            <div className="eq-card p-12 text-center text-[#4A5A50] font-bold">
              Canlı sürpriz paketler hazırlanıyor...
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
                .slice(0, 6)
                .map((b: SurpriseBundleItem) => {
                  const soldOut = b.available_boxes <= 0;
                  const isFree = Boolean(b.is_free);
                  return (
                    <article
                      key={b.bundle_id}
                      className={`rounded-[20px] p-5 flex flex-col justify-between gap-4 transition-colors shadow-sm ${
                        isFree
                          ? "bg-gradient-to-b from-[#D9EFE1]/45 to-white border-2 border-[#2F7D4F]"
                          : "eq-card hover:border-[#2F7D4F]/60"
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
                                : b.requires_cold_chain
                                ? "bg-[#FDE3CC]/70 text-[#8A3F05]"
                                : "bg-[#D9EFE1] text-[#1F4D36]"
                            }`}
                          >
                            {isFree ? (
                              "KVKK Anonim Paylaşım"
                            ) : b.requires_cold_chain ? (
                              <span className="inline-flex items-center gap-1">
                                <Snowflake className="w-3 h-3" />
                                {b.badge}
                              </span>
                            ) : (
                              b.badge
                            )}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-[18px] font-extrabold text-[#1F4D36] leading-snug">
                            {b.title}
                          </h3>
                          <p className="text-[13px] font-semibold text-[#4A5A50] mt-1">
                            {b.description_tr}
                          </p>
                        </div>

                        <div className="bg-[#FBF6EC] rounded-[12px] p-3 border border-[#EADFC8]/70 space-y-1.5">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#4A5A50]">
                            Kutu İçeriği (Canlı Parti Seçkisi)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {b.items_summary.map((name, i) => (
                              <span
                                key={`${b.bundle_id}-${i}`}
                                className="text-[11px] font-bold bg-white border border-[#EADFC8] text-[#1F4D36] px-2 py-0.5 rounded-full"
                              >
                                {name}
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
                            {b.co2_saved_kg.toFixed(1)} kg CO₂e
                          </span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#EADFC8] flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[12px] font-bold text-[#4A5A50] line-through">
                            {formatTL(b.original_price_tl, 2)}
                          </div>
                          <div
                            className={`text-[22px] font-extrabold leading-none ${
                              isFree ? "text-[#2F7D4F]" : "text-[#1F4D36]"
                            }`}
                          >
                            {isFree ? "Ücretsiz (₺0)" : formatTL(b.discounted_price_tl, 2)}
                          </div>
                          <div className="text-[11px] font-extrabold text-[#C2410C] mt-1">
                            {isFree
                              ? `Son ${b.available_boxes} kutu · Kişi başı 1`
                              : `Son ${b.available_boxes} kutu`}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={soldOut || busyId === b.bundle_id}
                          onClick={() =>
                            void handleQuickReserve("SURPRISE_BUNDLE", b.bundle_id)
                          }
                          className={`${
                            isFree ? "eq-btn-primary" : "eq-btn-orange"
                          } px-4 text-[13px] inline-flex items-center gap-1.5 disabled:opacity-50`}
                        >
                          <QrCode className="w-4 h-4" />
                          {busyId === b.bundle_id
                            ? "Ayrılıyor..."
                            : soldOut
                            ? "Tükendi"
                            : isFree
                            ? "Ücretsiz QR Al"
                            : "Ayır & QR Al"}
                        </button>
                      </div>
                    </article>
                  );
                })}
            </div>
          )}
        </section>

        {/* 4) Öne Çıkan Tekil RL İndirimli Ürünler */}
        {featuredSingles.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[22px] font-extrabold text-[#1F4D36]">
                  Öne Çıkan Tekil RL İndirimli Ürünler
                </h2>
                <p className="text-[13px] font-semibold text-[#4A5A50]">
                  MaskablePPO motorunun bugüne özel indirim açtığı taze market ürünleri.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("/musteri")}
                className="eq-btn-secondary px-4 text-[13px] inline-flex items-center gap-1.5"
              >
                <span>
                  Tüm {catalog?.summary.discounted_single_products ?? 0} ürünü Müşteri
                  Ekranında Gör
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {featuredSingles.map((item) => (
                <article
                  key={item.batch_id}
                  className="eq-card p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="eq-chip-discount px-2.5 py-0.5 text-[11px] inline-flex items-center gap-1">
                        <Tag className="w-3 h-3" />-%{item.discount_pct}
                      </span>
                      <span className="text-[11px] font-bold text-[#4A5A50]">
                        {item.district} · SKT {item.days_to_expiry} gün
                      </span>
                    </div>
                    <h3 className="text-[16px] font-extrabold text-[#1F4D36] mt-2">
                      {item.product_name}
                    </h3>
                    <div className="text-[12px] font-semibold text-[#4A5A50] flex items-center gap-2 mt-0.5">
                      <span>{item.category}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-[#2F7D4F]">
                        <Package className="w-3 h-3" />
                        {item.available_qty} adet
                      </span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#EADFC8] flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[12px] font-bold text-[#4A5A50] line-through mr-2">
                        {formatTL(item.original_price_tl, 2)}
                      </span>
                      <span className="text-[18px] font-extrabold text-[#1F4D36]">
                        {formatTL(item.discounted_price_tl, 2)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={item.available_qty <= 0 || busyId === item.batch_id}
                      onClick={() => void handleQuickReserve("SINGLE_ITEM", item.batch_id)}
                      className="eq-btn-primary px-3.5 !min-h-[38px] text-[12px] inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      {busyId === item.batch_id ? "..." : "Ayır & QR"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <footer className="border-t border-[#EADFC8] pt-5 pb-8 flex flex-wrap items-center justify-between gap-3 text-[12px] font-semibold text-[#4A5A50]">
          <div>
            <strong className="text-[#1F4D36]">EQUORA</strong> · İki Taraflı Gıda Kurtarma &amp; Market AI Ekosistemi (Faz 1–3C)
          </div>
          <div>KVKK Uyumlu Anonim QR · Sıfır Kişisel Veri</div>
        </footer>
      </div>
    </div>
  );
};
