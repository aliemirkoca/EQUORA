import React from "react";
import { Menu, QrCode, Store, UserCheck } from "lucide-react";
import type { DemoRole, PageKey, StoreInfo } from "../types/equora";

interface MarketTopbarProps {
  activePage: PageKey;
  role: DemoRole;
  onSelectRole: (role: DemoRole) => void;
  stores: StoreInfo[];
  selectedStoreId: number | null;
  onSelectStore: (storeId: number | null) => void;
  onOpenQrModal: () => void;
  onOpenMobileMenu: () => void;
}

const PAGE_TITLES: Record<PageKey, string> = {
  risk: "Risk & Fiyatlama",
  reorder: "Akıllı Sipariş",
  donation_preview: "Bağış & Harita",
  twin: "Digital Twin",
  reports: "AI & ESG Raporları",
};

const ROLE_OPTIONS: { key: DemoRole; label: string }[] = [
  { key: "executive", label: "Yönetim & Jüri" },
  { key: "manager", label: "Market Yöneticisi" },
  { key: "partner_preview", label: "Kurum Önizleme" },
];

export const MarketTopbar: React.FC<MarketTopbarProps> = ({
  activePage,
  role,
  onSelectRole,
  stores,
  selectedStoreId,
  onSelectStore,
  onOpenQrModal,
  onOpenMobileMenu,
}) => {
  return (
    <header className="sticky top-0 z-30 h-14 bg-[#F8F6F1]/90 backdrop-blur-md border-b border-[#E4DFD3] px-4 sm:px-6 flex items-center justify-between gap-3">
      {/* Sol: Mobil Menü + Sayfa Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Navigasyon menüsünü aç"
          className="lg:hidden p-2 -ml-1.5 rounded-[8px] text-[#12261C] hover:bg-[#E4DFD3]/60"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-[13px] truncate">
          <span className="hidden sm:inline text-[#52645B] font-medium">
            Market Paneli
          </span>
          <span className="hidden sm:inline text-[#C9C2B3]">/</span>
          <span className="font-semibold text-[#12261C] truncate">
            {PAGE_TITLES[activePage]}
          </span>
        </div>
      </div>

      {/* Sağ: Kompakt Şube + Rol + Tek Vurgulu QR Doğrula */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden sm:flex items-center gap-1.5 bg-white border border-[#E4DFD3] rounded-[8px] px-2.5 h-9">
          <Store className="w-3.5 h-3.5 text-[#52645B] shrink-0" />
          <select
            aria-label="Şube seçimi"
            value={selectedStoreId ?? ""}
            onChange={(e) =>
              onSelectStore(e.target.value ? Number(e.target.value) : null)
            }
            className="bg-transparent text-[12.5px] font-medium text-[#12261C] focus:outline-none cursor-pointer pr-1"
          >
            <option value="">Tüm Şubeler (3)</option>
            {stores.map((s) => (
              <option key={s.store_id} value={s.store_id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="hidden md:flex items-center gap-1.5 bg-white border border-[#E4DFD3] rounded-[8px] px-2.5 h-9">
          <UserCheck className="w-3.5 h-3.5 text-[#52645B] shrink-0" />
          <select
            aria-label="Görünüm rolü"
            value={role}
            onChange={(e) => onSelectRole(e.target.value as DemoRole)}
            className="bg-transparent text-[12.5px] font-medium text-[#12261C] focus:outline-none cursor-pointer pr-1"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenQrModal}
          className="inline-flex items-center gap-2 px-3.5 h-9 rounded-[8px] bg-[#1B4332] hover:bg-[#133122] text-white text-[12.5px] font-semibold transition-colors"
        >
          <QrCode className="w-3.5 h-3.5 text-[#74C69D]" />
          <span>QR Doğrula</span>
        </button>
      </div>
    </header>
  );
};
