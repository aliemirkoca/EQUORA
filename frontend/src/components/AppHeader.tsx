import React from "react";
import {
  Activity,
  BarChart3,
  Database,
  HeartHandshake,
  Home,
  PackageCheck,
  QrCode,
  Sparkles,
  Store,
  UserCheck,
} from "lucide-react";
import type { AppRoute, DataSource, DemoRole, PageKey, StoreInfo } from "../types/equora";
import { formatDateTr } from "../utils/formatters";
import { EquoraLogo } from "./EquoraLogo";

interface AppHeaderProps {
  activePage: PageKey;
  onSelectPage: (page: PageKey) => void;
  role: DemoRole;
  onSelectRole: (role: DemoRole) => void;
  stores: StoreInfo[];
  selectedStoreId: number | null;
  onSelectStore: (storeId: number | null) => void;
  snapshotDate: string | null;
  dataSource: DataSource;
  onOpenQrModal?: () => void;
  onNavigateRoute?: (route: AppRoute) => void;
}

const ALL_NAV_ITEMS: {
  key: PageKey;
  label: string;
  roles: DemoRole[];
  icon: React.ReactNode;
}[] = [
  {
    key: "risk",
    label: "Risk & İndirim",
    roles: ["executive", "manager"],
    icon: <Sparkles className="w-4 h-4" />,
  },
  {
    key: "reorder",
    label: "Akıllı Sipariş",
    roles: ["executive", "manager"],
    icon: <PackageCheck className="w-4 h-4" />,
  },
  {
    key: "twin",
    label: "Digital Twin",
    roles: ["executive"],
    icon: <Activity className="w-4 h-4" />,
  },
  {
    key: "reports",
    label: "AI & ESG Raporları",
    roles: ["executive"],
    icon: <BarChart3 className="w-4 h-4" />,
  },
  {
    key: "donation_preview",
    label: "Bağış & Harita (Faz 2B)",
    roles: ["executive", "partner_preview"],
    icon: <HeartHandshake className="w-4 h-4" />,
  },
];

export const AppHeader: React.FC<AppHeaderProps> = ({
  activePage,
  onSelectPage,
  role,
  onSelectRole,
  stores,
  selectedStoreId,
  onSelectStore,
  snapshotDate,
  dataSource,
  onOpenQrModal,
  onNavigateRoute,
}) => {
  const visibleNav = ALL_NAV_ITEMS.filter((item) => item.roles.includes(role));

  return (
    <header className="relative overflow-hidden bg-[#1F4D36] text-[#FBF6EC] rounded-[24px] px-6 py-5 md:px-8 md:py-6 shadow-sm">
      {/* Sağ üst dekoratif yaprak watermark (Main.dc.html birebir) */}
      <EquoraLogo
        width={190}
        height={175}
        watermark
        className="pointer-events-none select-none absolute -right-4 -top-6 opacity-10"
      />

      <div className="relative z-10 flex flex-col gap-5">
        {/* Üst satır: Marka + Rol Değiştirici + Şube Seçici + Canlı Tarih / DB Rozeti */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() =>
              onSelectPage(role === "partner_preview" ? "donation_preview" : "risk")
            }
            className="flex items-center gap-3.5 text-left focus:outline-none group"
          >
            <EquoraLogo width={38} height={35} />
            <div>
              <div className="text-[22px] font-extrabold tracking-[7px] leading-none text-[#FBF6EC] group-hover:text-white transition-colors">
                EQUORA
              </div>
              <div className="text-[12px] font-semibold tracking-wide text-[#CFE3D6] mt-1">
                Akıllı Gıda Kurtarma &amp; Market Operasyon Paneli
              </div>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Demo Rol Değiştirici */}
            <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-[12px] px-3 py-1.5 min-h-[40px]">
              <UserCheck className="w-4 h-4 text-[#F08A3C] shrink-0" />
              <select
                aria-label="Görünüm rolü seçimi"
                value={role}
                onChange={(e) => onSelectRole(e.target.value as DemoRole)}
                className="bg-transparent text-[#FBF6EC] text-[13px] font-bold focus:outline-none cursor-pointer pr-1"
              >
                <option value="executive" className="text-[#1F4D36] bg-[#FBF6EC]">
                  Rol: Yönetim &amp; Jüri (Tümü)
                </option>
                <option value="manager" className="text-[#1F4D36] bg-[#FBF6EC]">
                  Rol: Market Yöneticisi
                </option>
                <option value="partner_preview" className="text-[#1F4D36] bg-[#FBF6EC]">
                  Rol: Kurum Önizleme (Faz 2B)
                </option>
              </select>
            </div>

            {/* Şube Seçici */}
            <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-[12px] px-3 py-1.5 min-h-[40px]">
              <Store className="w-4 h-4 text-[#8FD3A8] shrink-0" />
              <select
                aria-label="Şube seçimi"
                value={selectedStoreId ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  onSelectStore(val ? Number(val) : null);
                }}
                className="bg-transparent text-[#FBF6EC] text-[13px] font-bold focus:outline-none cursor-pointer pr-1"
              >
                <option value="" className="text-[#1F4D36] bg-[#FBF6EC]">
                  Tüm Şubeler (3 Şube)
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

            {/* Kasiyer QR Doğrula + Anasayfa Butonları */}
            {onOpenQrModal && (
              <button
                type="button"
                onClick={onOpenQrModal}
                className="eq-btn-orange inline-flex items-center gap-1.5 px-3.5 !min-h-[40px] text-[13px]"
              >
                <QrCode className="w-4 h-4" />
                <span>QR Doğrula</span>
              </button>
            )}
            {onNavigateRoute && (
              <button
                type="button"
                onClick={() => onNavigateRoute("/")}
                className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-[12px] bg-white/10 hover:bg-white/20 border border-white/15 text-[#FBF6EC] text-[12px] font-bold transition-colors"
                title="EQUORA Anasayfa"
              >
                <Home className="w-4 h-4 text-[#8FD3A8]" />
                <span>Anasayfa</span>
              </button>
            )}

            {/* Tarih & Veri Kaynağı Rozeti */}
            <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-full px-3.5 py-1.5 text-[12px] font-bold text-[#CFE3D6]">
              <Database className="w-3.5 h-3.5 text-[#8FD3A8]" />
              <span>{formatDateTr(snapshotDate)}</span>
              <span className="opacity-40">·</span>
              <span className="inline-flex items-center gap-1.5 text-[#8FD3A8]">
                <span className="w-2 h-2 rounded-full bg-[#8FD3A8]" />
                {dataSource === "postgres" ? "PostgreSQL · Canlı" : "Parquet · Yerel"}
              </span>
            </div>
          </div>
        </div>

        {/* Alt satır: Role göre dinamik ekran navigasyonu */}
        <nav
          aria-label="Ana ekranlar"
          className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/15"
        >
          <div className="flex flex-wrap items-center gap-2">
            {visibleNav.map((item) => {
              const isActive = activePage === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectPage(item.key)}
                  className={`inline-flex items-center gap-2 px-4 min-h-[42px] rounded-[12px] text-[14px] font-bold transition-all ${
                    isActive
                      ? "bg-[#FBF6EC] text-[#1F4D36] shadow-sm"
                      : "text-[#CFE3D6] hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-[12px] font-semibold text-[#CFE3D6]/90 hidden md:inline">
            {role === "executive"
              ? "Tam Yetkili Görünüm · 4 Modül + Faz 2B Önizleme"
              : role === "manager"
              ? "Mağaza Operasyon Modu · Risk & Sipariş Onayları"
              : "Alıcı Kurum Önizlemesi · Aşevi / Gıda Bankası Görünümü"}
          </span>
        </nav>
      </div>
    </header>
  );
};
