import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Clock,
  Leaf,
  QrCode,
} from "lucide-react";
import { equoraApi } from "../api/client";
import { EquoraLogo } from "../components/EquoraLogo";
import { SkeletonRows } from "../components/SkeletonRows";
import { useToast } from "../components/ToastProvider";
import type {
  AppRoute,
  CustomerCatalogResponse,
  QrReservationItem,
  SingleDiscountItem,
  SurpriseBundleItem,
} from "../types/equora";
import {
  formatNumber,
  formatProductNameTr,
  formatTL,
} from "../utils/formatters";

interface LandingHomePageProps {
  onNavigate: (route: AppRoute) => void;
  onReservedFromHome: (reservation: QrReservationItem) => void;
}

const STORE_OPTIONS: { id: number | null; label: string }[] = [
  { id: null, label: "Tüm Şubeler" },
  { id: 1, label: "Kadıköy" },
  { id: 2, label: "Beşiktaş" },
  { id: 3, label: "Üsküdar" },
];

export const LandingHomePage: React.FC<LandingHomePageProps> = ({
  onNavigate,
  onReservedFromHome,
}) => {
  const { showToast } = useToast();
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
      showToast(`Anonim QR biletiniz hazır: ${created.qr_code}`);
      onReservedFromHome(created);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Rezervasyon oluşturulamadı.";
      setError(msg);
      showToast(msg, "error");
    } finally {
      setBusyId(null);
    }
  };

  const visibleBundles = (catalog?.bundles ?? [])
    .filter((b) =>
      bundleFilter === "FREE"
        ? Boolean(b.is_free)
        : bundleFilter === "PAID"
        ? !b.is_free
        : true
    )
    .slice(0, 6);

  const featuredSingles: SingleDiscountItem[] = (catalog?.single_items ?? []).slice(0, 6);

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#12261C]">
      {/* 1) Tam Genişlik Editorial Üst Bar (64px) */}
      <header className="sticky top-0 z-40 h-16 bg-[#133122] text-[#F8F6F1] border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="flex items-center gap-3 text-left"
          >
            <EquoraLogo width={32} height={29} />
            <span className="text-[15px] font-semibold tracking-[0.24em] text-white">
              EQUORA
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[#C5D6CC]">
            <a href="#paketler" className="hover:text-white transition-colors">
              Paketler
            </a>
            <a href="#nasil-calisir" className="hover:text-white transition-colors">
              Nasıl Çalışır?
            </a>
            <button
              type="button"
              onClick={() => onNavigate("/market")}
              className="hover:text-white transition-colors"
            >
              Market Paneli
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("/market")}
              className="md:hidden px-3 h-9 rounded-[8px] border border-white/20 text-[#F8F6F1] text-[12.5px] font-medium"
            >
              Market Paneli
            </button>
            <button
              type="button"
              onClick={() => onNavigate("/musteri")}
              className="px-4 h-9 rounded-[8px] bg-[#F8F6F1] hover:bg-white text-[#133122] text-[13px] font-semibold transition-colors"
            >
              Kurtarma Pazarı
            </button>
          </div>
        </div>
      </header>

      {/* 2) Tam Genişlik Koyu Orman Hero Bandı (Kenardan Kenara Mimari Blok) */}
      <section className="relative overflow-hidden bg-[#133122] text-[#F8F6F1]">
        <EquoraLogo
          width={320}
          height={295}
          watermark
          className="pointer-events-none select-none absolute -right-12 -bottom-10 opacity-[0.05]"
        />

        <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-6 py-14 md:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Sol: Büyük Fraunces Serif Başlık + 2 Temiz CTA */}
          <div className="lg:col-span-7 space-y-5">
            <h1 className="font-serif text-[38px] sm:text-[48px] md:text-[54px] font-semibold leading-[1.08] tracking-[-0.02em] text-white">
              Taze gıdayı çöpten kurtaran akıllı perakende ağı.
            </h1>
            <p className="text-[16px] sm:text-[17px] text-[#C5D6CC] max-w-xl leading-relaxed">
              Son tüketim tarihi yaklaşan ürünleri gün içinde uygun fiyatlı sürpriz kutularla
              mahallenize, ihtiyaç fazlasını ise yerel dayanışma sofralarına ulaştırıyoruz.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate("/musteri")}
                className="inline-flex items-center gap-2 px-5 h-11 rounded-[8px] bg-[#F8F6F1] hover:bg-white text-[#133122] text-[14px] font-semibold transition-colors"
              >
                <span>Yakınımdaki Paketleri Gör</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("/market")}
                className="inline-flex items-center gap-2 px-5 h-11 rounded-[8px] border border-white/25 hover:border-white/50 text-[#F8F6F1] text-[14px] font-medium transition-colors"
              >
                Market Yönetimi
              </button>
            </div>
          </div>

          {/* Sağ: 1px Çizgili 2x2 Canlı Etki Özeti (0 iç içe kutu!) */}
          <div className="lg:col-span-5">
            <div className="grid grid-cols-2 border border-white/15 rounded-[12px] overflow-hidden divide-x divide-y divide-white/15 bg-[#0F271B]/35">
              <div className="p-5 sm:p-6">
                <div className="text-[12px] text-[#A8BFB2]">Aktif Kurtarma Kutusu</div>
                <div className="font-mono text-[30px] font-semibold text-[#74C69D] eq-num leading-none mt-2">
                  {catalog ? formatNumber(catalog.summary.available_surprise_boxes) : "—"}
                </div>
                <div className="text-[11.5px] text-[#A8BFB2] mt-2">
                  {catalog?.summary.available_free_boxes
                    ? `${catalog.summary.available_free_boxes} ücretsiz dayanışma dahil`
                    : "3 İstanbul şubesinde"}
                </div>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-[12px] text-[#A8BFB2]">İndirimli Taze Ürün</div>
                <div className="font-mono text-[30px] font-semibold text-white eq-num leading-none mt-2">
                  {catalog ? formatNumber(catalog.summary.discounted_single_products) : "—"}
                </div>
                <div className="text-[11.5px] text-[#A8BFB2] mt-2 font-mono eq-num">
                  {catalog ? `${formatNumber(catalog.summary.available_single_units)} adet stokta` : ""}
                </div>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-[12px] text-[#A8BFB2]">Önlenebilir Karbon</div>
                <div className="font-mono text-[26px] font-semibold text-white eq-num leading-none mt-2">
                  {catalog
                    ? `${formatNumber(catalog.summary.preventable_co2_kg, 0)} kg`
                    : "—"}
                </div>
                <div className="text-[11.5px] text-[#A8BFB2] mt-2">Bugünkü CO₂e etkisi</div>
              </div>

              <div className="p-5 sm:p-6">
                <div className="text-[12px] text-[#A8BFB2]">Yerel Yardım Kurumu</div>
                <div className="font-mono text-[26px] font-semibold text-[#74C69D] eq-num leading-none mt-2">
                  {catalog ? `${catalog.summary.matched_aid_orgs} kurum` : "—"}
                </div>
                <div className="text-[11.5px] text-[#A8BFB2] mt-2">Gıda bankası &amp; aşevi</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3) Monokrom Güven Şeridi */}
      <div className="border-b border-[#E4DFD3] bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-[12px] font-mono text-[#52645B]">
          <span>ISO 14064-2 · GHG Scope 3 Karbon Muhasebesi</span>
          <span>KVKK Uyumlu Anonim QR · Kimlik veya Telefon Gerekmez</span>
          <span>İstanbul 3 Şube · Kadıköy · Beşiktaş · Üsküdar</span>
        </div>
      </div>

      {/* 4) Bugün Mahallende Kurtar — Canlı Vitrin */}
      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 space-y-14">
        {error && (
          <div className="bg-[#FDF0EC] border border-[#B93815]/30 text-[#B93815] rounded-[10px] px-4 py-3 text-[13px] font-medium">
            {error}
          </div>
        )}

        <section id="paketler" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4DFD3] pb-4">
            <div>
              <h2 className="font-serif text-[30px] font-semibold tracking-tight text-[#12261C] leading-tight">
                Bugün Mahallende Kurtar
              </h2>
              <p className="text-[14px] text-[#52645B] mt-1">
                Şubelerdeki taze ürünlerden günlük hazırlanan indirimli sürpriz kutular ve
                ücretsiz dayanışma paketleri.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 border border-[#E4DFD3] bg-white rounded-[8px] p-0.5 text-[12.5px]">
                {(
                  [
                    { key: "ALL", label: "Tümü" },
                    {
                      key: "FREE",
                      label: `Ücretsiz (${catalog?.summary.available_free_boxes ?? 0})`,
                    },
                    { key: "PAID", label: "İndirimli" },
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

              <select
                aria-label="Semt seçimi"
                value={selectedStoreId ?? ""}
                onChange={(e) =>
                  setSelectedStoreId(e.target.value ? Number(e.target.value) : null)
                }
                className="h-9 px-3 rounded-[8px] bg-white border border-[#E4DFD3] text-[12.5px] font-medium text-[#12261C] focus:outline-none focus:border-[#1B4332]"
              >
                {STORE_OPTIONS.map((sp) => (
                  <option key={String(sp.id)} value={sp.id ?? ""}>
                    {sp.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading && !catalog ? (
            <SkeletonRows rows={4} columns={3} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleBundles.map((b: SurpriseBundleItem) => {
                const soldOut = b.available_boxes <= 0;
                const isFree = Boolean(b.is_free);
                return (
                  <article
                    key={b.bundle_id}
                    className="bg-white border border-[#E4DFD3] hover:border-[#1B4332]/60 rounded-[12px] overflow-hidden flex flex-col justify-between transition-colors"
                  >
                    <div>
                      {/* İnce Üst Vurgu Şeridi */}
                      <div
                        className={`h-1 w-full ${
                          isFree ? "bg-[#133122]" : "bg-[#D96B27]"
                        }`}
                      />

                      <div className="p-5 space-y-4">
                        {/* En fazla 1 anlamlı üst etiket + şube */}
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span
                            className={`font-mono font-semibold eq-num ${
                              isFree ? "text-[#1B4332]" : "text-[#D96B27]"
                            }`}
                          >
                            {isFree ? "Ücretsiz Dayanışma · ₺0" : `-%${b.discount_pct} İndirim`}
                          </span>
                          <span className="text-[#52645B] font-medium">{b.district}</span>
                        </div>

                        <div>
                          <h3 className="font-serif text-[19px] font-semibold text-[#12261C] leading-snug">
                            {b.title}
                          </h3>
                          <p className="text-[13px] text-[#52645B] mt-1 leading-relaxed">
                            {b.description_tr}
                          </p>
                        </div>

                        {/* Sade Noktalı İçerik Listesi (0 hap çorbası!) */}
                        <ul className="space-y-1.5 pt-2 border-t border-[#E4DFD3] text-[12.5px] text-[#12261C]">
                          {b.items_summary.slice(0, 4).map((name, i) => (
                            <li
                              key={`${b.bundle_id}-${i}`}
                              className="flex items-center gap-2"
                            >
                              <span className="w-1 h-1 rounded-full bg-[#2D6A4F] shrink-0" />
                              <span className="truncate">{formatProductNameTr(name)}</span>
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
                            {b.co2_saved_kg.toFixed(1)} kg CO₂e
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="px-5 py-4 border-t border-[#E4DFD3] bg-[#F8F6F1]/50 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span
                            className={`font-mono text-[20px] font-semibold eq-num leading-none ${
                              isFree ? "text-[#1B4332]" : "text-[#12261C]"
                            }`}
                          >
                            {isFree ? "₺0,00" : formatTL(b.discounted_price_tl, 2)}
                          </span>
                          <span className="font-mono text-[12px] text-[#52645B] line-through eq-num">
                            {formatTL(b.original_price_tl, 2)}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[#52645B] mt-1 font-mono eq-num">
                          Son {b.available_boxes} kutu{isFree ? " · Kişi başı 1" : ""}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={soldOut || busyId === b.bundle_id}
                        onClick={() =>
                          void handleQuickReserve("SURPRISE_BUNDLE", b.bundle_id)
                        }
                        className="eq-btn-primary px-4 !min-h-[38px] text-[12.5px] inline-flex items-center gap-1.5 disabled:opacity-45"
                      >
                        <QrCode className="w-3.5 h-3.5 text-[#74C69D]" />
                        {busyId === b.bundle_id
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
          )}
        </section>

        {/* 5) Nasıl Çalışır? — 3 Adımlı Sade Editorial Şerit */}
        <section id="nasil-calisir" className="border-y border-[#E4DFD3] py-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-1.5">
              <div className="font-mono text-[12px] font-semibold text-[#2D6A4F]">01</div>
              <h3 className="font-serif text-[19px] font-semibold text-[#12261C]">
                Yakınındaki paketi seç
              </h3>
              <p className="text-[13.5px] text-[#52645B] leading-relaxed">
                Kadıköy, Beşiktaş ve Üsküdar şubelerinden gün sonu taze sürpriz kutularını veya
                ücretsiz dayanışma paketlerini görüntüle.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="font-mono text-[12px] font-semibold text-[#2D6A4F]">02</div>
              <h3 className="font-serif text-[19px] font-semibold text-[#12261C]">
                Anonim QR biletini al
              </h3>
              <p className="text-[13.5px] text-[#52645B] leading-relaxed">
                İsim, telefon veya e-posta paylaşmadan tek tıkla rezervasyon oluştur; biletin
                anında stoktan ayrılır.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="font-mono text-[12px] font-semibold text-[#2D6A4F]">03</div>
              <h3 className="font-serif text-[19px] font-semibold text-[#12261C]">
                Kasadan hızlıca teslim al
              </h3>
              <p className="text-[13.5px] text-[#52645B] leading-relaxed">
                Teslim saatinde mağaza kasasında QR kodunu göster, taze gıdanı kurtar ve
                karbon ayak izini azalt.
              </p>
            </div>
          </div>
        </section>

        {/* 6) Öne Çıkan Tekil Taze Ürünler */}
        {featuredSingles.length > 0 && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-serif text-[24px] font-semibold text-[#12261C]">
                  Tekil İndirimli Taze Ürünler
                </h2>
                <p className="text-[13.5px] text-[#52645B]">
                  Bugüne özel fiyatlanan taze market ürünlerini adet bazlı ayırtın.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("/musteri")}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#1B4332] hover:underline"
              >
                <span>
                  Tüm {catalog?.summary.discounted_single_products ?? 0} ürünü gör
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-white border border-[#E4DFD3] rounded-[12px] divide-y divide-[#E4DFD3]">
              {featuredSingles.map((item) => (
                <div
                  key={item.batch_id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F8F6F1]/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[14px] text-[#12261C]">
                      {formatProductNameTr(item.product_name)}
                    </div>
                    <div className="text-[12px] text-[#52645B] mt-0.5">
                      {item.district} · {item.category} · SKT{" "}
                      <span className="font-mono eq-num">{item.days_to_expiry} gün</span> ·{" "}
                      <span className="font-mono eq-num">{item.available_qty} adet</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <span className="font-mono text-[12px] font-semibold text-[#D96B27] mr-2 eq-num">
                        -%{item.discount_pct}
                      </span>
                      <span className="font-mono text-[12px] text-[#52645B] line-through mr-2 eq-num">
                        {formatTL(item.original_price_tl, 2)}
                      </span>
                      <span className="font-mono text-[15px] font-semibold text-[#12261C] eq-num">
                        {formatTL(item.discounted_price_tl, 2)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={item.available_qty <= 0 || busyId === item.batch_id}
                      onClick={() => void handleQuickReserve("SINGLE_ITEM", item.batch_id)}
                      className="eq-btn-secondary px-3.5 !min-h-[34px] text-[12px] disabled:opacity-45"
                    >
                      {busyId === item.batch_id ? "..." : "QR ile Ayır"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-[#E4DFD3] bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#52645B]">
          <div>
            <strong className="text-[#12261C]">EQUORA</strong> · Akıllı Gıda Kurtarma &amp;
            Perakende Dayanışma Ağı
          </div>
          <div>KVKK Uyumlu Anonim QR · ISO 14064-2 Karbon Muhasebesi</div>
        </div>
      </footer>
    </div>
  );
};
