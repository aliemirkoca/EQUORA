import React from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  HeartHandshake,
  Home,
  PackageCheck,
  ShieldAlert,
  X,
} from "lucide-react";
import { EquoraLogo } from "./EquoraLogo";
import type { AppRoute, DataSource, DemoRole, PageKey } from "../types/equora";
import { formatDateTr } from "../utils/formatters";

interface MarketSidebarProps {
  activePage: PageKey;
  onSelectPage: (page: PageKey) => void;
  role: DemoRole;
  snapshotDate: string | null;
  dataSource: DataSource;
  onNavigateRoute: (route: AppRoute) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemDef {
  key: PageKey;
  label: string;
  group: "OPERASYON" | "ANALİTİK & ESG";
  icon: React.FC<{ className?: string }>;
  visibleFor: DemoRole[];
}

const NAV_ITEMS: NavItemDef[] = [
  {
    key: "risk",
    label: "Risk & Fiyatlama",
    group: "OPERASYON",
    icon: ShieldAlert,
    visibleFor: ["executive", "manager"],
  },
  {
    key: "reorder",
    label: "Akıllı Sipariş",
    group: "OPERASYON",
    icon: PackageCheck,
    visibleFor: ["executive", "manager"],
  },
  {
    key: "donation_preview",
    label: "Bağış & Harita",
    group: "OPERASYON",
    icon: HeartHandshake,
    visibleFor: ["executive", "partner_preview"],
  },
  {
    key: "twin",
    label: "Digital Twin",
    group: "ANALİTİK & ESG",
    icon: Activity,
    visibleFor: ["executive"],
  },
  {
    key: "reports",
    label: "AI & ESG Raporları",
    group: "ANALİTİK & ESG",
    icon: BarChart3,
    visibleFor: ["executive"],
  },
];

export const MarketSidebar: React.FC<MarketSidebarProps> = ({
  activePage,
  onSelectPage,
  role,
  snapshotDate,
  dataSource,
  onNavigateRoute,
  mobileOpen,
  onCloseMobile,
}) => {
  const visibleItems = NAV_ITEMS.filter((item) => item.visibleFor.includes(role));
  const opsItems = visibleItems.filter((i) => i.group === "OPERASYON");
  const analyticsItems = visibleItems.filter((i) => i.group === "ANALİTİK & ESG");

  const renderNavButton = (item: NavItemDef) => {
    const Icon = item.icon;
    const isActive = activePage === item.key;
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => {
          onSelectPage(item.key);
          onCloseMobile();
        }}
        className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[8px] text-[13.5px] transition-colors text-left ${
          isActive
            ? "bg-white/10 text-white font-semibold"
            : "text-[#C5D6CC] hover:bg-white/[0.06] hover:text-white font-medium"
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#74C69D]"
          />
        )}
        <Icon
          className={`w-4 h-4 shrink-0 ${
            isActive ? "text-[#74C69D]" : "text-[#8FA89B]"
          }`}
        />
        <span>{item.label}</span>
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#133122] text-[#F8F6F1] select-none">
      {/* Marka Üst Bölümü */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigateRoute("/");
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left group"
        >
          <EquoraLogo width={32} height={29} />
          <div>
            <div className="text-[15px] font-semibold tracking-[0.22em] leading-none text-white">
              EQUORA
            </div>
            <div className="text-[10.5px] font-medium text-[#8FA89B] mt-1">
              Market Operasyon
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Menüyü kapat"
          className="lg:hidden p-1.5 rounded-md text-[#C5D6CC] hover:bg-white/10 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigasyon Grupları */}
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {opsItems.length > 0 && (
          <div className="space-y-1">
            <div className="px-3.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#7D988A]">
              Operasyon
            </div>
            {opsItems.map(renderNavButton)}
          </div>
        )}

        {analyticsItems.length > 0 && (
          <div className="space-y-1">
            <div className="px-3.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#7D988A]">
              Analitik &amp; ESG
            </div>
            {analyticsItems.map(renderNavButton)}
          </div>
        )}
      </nav>

      {/* Alt Sabit Durum & Portal Bağlantıları */}
      <div className="border-t border-white/10 px-4 py-4 space-y-3 shrink-0 bg-[#0F271B]/60">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="inline-flex items-center gap-2 text-[#D5E3DB] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#74C69D]" />
            {dataSource === "postgres" ? "PostgreSQL · Canlı" : "Parquet · Yerel"}
          </span>
          <span className="font-mono text-[10.5px] text-[#8FA89B] eq-num">
            {snapshotDate ? formatDateTr(snapshotDate) : "—"}
          </span>
        </div>

        <div className="pt-2 border-t border-white/10 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => {
              onNavigateRoute("/");
              onCloseMobile();
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[6px] text-[12.5px] font-medium text-[#C5D6CC] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <Home className="w-3.5 h-3.5 text-[#8FA89B]" />
            <span>Anasayfaya Dön</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigateRoute("/musteri");
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[6px] text-[12.5px] font-medium text-[#C5D6CC] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <span>Tüketici Ekranı</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#74C69D]" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Masaüstü Sabit 248px Sol Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen border-r border-[#0F271B]">
        {sidebarContent}
      </aside>

      {/* Mobil Açılır Çekmece */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex"
          onClick={onCloseMobile}
        >
          <div
            className="w-[264px] max-w-[85vw] h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
