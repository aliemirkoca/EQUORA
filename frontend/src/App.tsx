import React, { useCallback, useEffect, useState } from "react";
import { equoraApi } from "./api/client";
import { AppHeader } from "./components/AppHeader";
import { CashierQrModal } from "./components/CashierQrModal";
import { CertificateVerifyPage } from "./pages/CertificateVerifyPage";
import { CustomerPortalPage } from "./pages/CustomerPortalPage";
import { DigitalTwinPage } from "./pages/DigitalTwinPage";
import { DonationPoolPreviewPage } from "./pages/DonationPoolPreviewPage";
import { LandingHomePage } from "./pages/LandingHomePage";
import { ReportsAndEsgPage } from "./pages/ReportsAndEsgPage";
import { RiskAndPricingPage } from "./pages/RiskAndPricingPage";
import { SmartReorderPage } from "./pages/SmartReorderPage";
import type {
  AppRoute,
  DataSource,
  DemoRole,
  PageKey,
  QrReservationItem,
  StoreInfo,
} from "./types/equora";

const DEFAULT_STORES: StoreInfo[] = [
  { store_id: 1, label: "Şube 1 · Merkez (Kadıköy)" },
  { store_id: 2, label: "Şube 2 · Mahalle (Beşiktaş)" },
  { store_id: 3, label: "Şube 3 · Ekspres (Üsküdar)" },
];

function parseRouteFromPath(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/musteri") return "/musteri";
  if (clean === "/market") return "/market";
  if (clean === "/dogrula" || clean.startsWith("/dogrula/")) return "/dogrula";
  return "/";
}

function parseVerifyCertNoFromPath(pathname: string): string | null {
  const clean = pathname.replace(/\/+$/, "");
  if (clean.startsWith("/dogrula/")) {
    const seg = decodeURIComponent(clean.slice("/dogrula/".length)).trim();
    return seg || null;
  }
  return null;
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRouteFromPath(window.location.pathname)
  );
  const [verifyCertNo, setVerifyCertNo] = useState<string | null>(() =>
    parseVerifyCertNoFromPath(window.location.pathname)
  );
  const [role, setRole] = useState<DemoRole>("executive");
  const [activePage, setActivePage] = useState<PageKey>("risk");
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  const [stores, setStores] = useState<StoreInfo[]>(DEFAULT_STORES);
  const [snapshotDate, setSnapshotDate] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<DataSource>("postgres");

  // Faz 3C: Anasayfa -> Müşteri QR aktarım & Kasiyer QR Doğrulama Modalı
  const [pendingCustomerTicket, setPendingCustomerTicket] =
    useState<QrReservationItem | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [qrModalInitialCode, setQrModalInitialCode] = useState<string | null>(null);

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (nextRoute !== "/dogrula") {
      setVerifyCertNo(null);
    }
    if (window.location.pathname !== nextRoute) {
      window.history.pushState({}, "", nextRoute);
    }
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, []);

  const openVerifyCertificate = useCallback((certNo: string) => {
    const clean = certNo.trim().toUpperCase();
    setVerifyCertNo(clean);
    setRoute("/dogrula");
    const targetPath = `/dogrula/${encodeURIComponent(clean)}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, []);

  useEffect(() => {
    const handlePop = () => {
      setRoute(parseRouteFromPath(window.location.pathname));
      setVerifyCertNo(parseVerifyCertNoFromPath(window.location.pathname));
    };
    window.addEventListener("popstate", handlePop);
    return () => window.removeEventListener("popstate", handlePop);
  }, []);

  useEffect(() => {
    equoraApi
      .getHealth()
      .then((health) => {
        if (health.stores && health.stores.length > 0) {
          setStores(health.stores);
        }
        setSnapshotDate(health.snapshot_date);
        setDataSource(health.data_source);
      })
      .catch(() => {
        // Backend henüz ayağa kalkmadıysa varsayılan başlık korunur
      });
  }, []);

  const handleSelectRole = (nextRole: DemoRole) => {
    setRole(nextRole);
    if (nextRole === "manager") {
      if (activePage !== "risk" && activePage !== "reorder") {
        setActivePage("risk");
      }
    } else if (nextRole === "partner_preview") {
      setActivePage("donation_preview");
    } else if (activePage === "donation_preview") {
      setActivePage("risk");
    }
  };

  // 1) "/" — EQUORA Anasayfa & Canlı Paket Vitrini
  if (route === "/") {
    return (
      <LandingHomePage
        onNavigate={navigate}
        onReservedFromHome={(ticket) => {
          setPendingCustomerTicket(ticket);
          navigate("/musteri");
        }}
      />
    );
  }

  // 2) "/musteri" — B2B'den Tamamen İzole Müşteri & Anonim QR Uygulaması
  if (route === "/musteri") {
    return (
      <CustomerPortalPage
        stores={stores}
        onNavigate={navigate}
        initialTicket={pendingCustomerTicket}
        onClearInitialTicket={() => setPendingCustomerTicket(null)}
        onVerifyInMarket={(qrCode) => {
          setQrModalInitialCode(qrCode);
          setQrModalOpen(true);
          navigate("/market");
        }}
      />
    );
  }

  // 2.5) "/dogrula" veya "/dogrula/:certNo" — Herkese Açık dMRV Sertifika Doğrulama
  if (route === "/dogrula") {
    return (
      <CertificateVerifyPage
        initialCertNo={verifyCertNo}
        onNavigate={navigate}
        onChangeCertNo={openVerifyCertificate}
      />
    );
  }

  // 3) "/market" — Mevcut 5 Ekranlı B2B Market Yönetim Paneli + Kasiyer QR Doğrula
  return (
    <div className="min-h-screen bg-[#FBF6EC] text-[#1F4D36]">
      <CashierQrModal
        isOpen={qrModalOpen}
        onClose={() => {
          setQrModalOpen(false);
          setQrModalInitialCode(null);
        }}
        initialCode={qrModalInitialCode}
      />

      <div className="max-w-[1296px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <AppHeader
          activePage={activePage}
          onSelectPage={setActivePage}
          role={role}
          onSelectRole={handleSelectRole}
          stores={stores}
          selectedStoreId={selectedStoreId}
          onSelectStore={setSelectedStoreId}
          snapshotDate={snapshotDate}
          dataSource={dataSource}
          onOpenQrModal={() => {
            setQrModalInitialCode(null);
            setQrModalOpen(true);
          }}
          onNavigateRoute={navigate}
        />

        <main className="pb-10">
          {activePage === "risk" && (
            <RiskAndPricingPage
              selectedStoreId={selectedStoreId}
              onOpenDonations={() => setActivePage("donation_preview")}
            />
          )}
          {activePage === "reorder" && (
            <SmartReorderPage selectedStoreId={selectedStoreId} />
          )}
          {activePage === "twin" && <DigitalTwinPage />}
          {activePage === "reports" && (
            <ReportsAndEsgPage
              selectedStoreId={selectedStoreId}
              onOpenDonations={() => setActivePage("donation_preview")}
              onOpenVerifyPage={openVerifyCertificate}
            />
          )}
          {activePage === "donation_preview" && (
            <DonationPoolPreviewPage
              selectedStoreId={selectedStoreId}
              onOpenVerifyPage={openVerifyCertificate}
            />
          )}
        </main>

        <footer className="border-t border-[#EADFC8] pt-5 pb-8 flex flex-wrap items-center justify-between gap-3 text-[12px] font-semibold text-[#4A5A50]">
          <div>
            <strong className="text-[#1F4D36]">EQUORA</strong> · B2B Market Operasyon &amp; MLOps Paneli (Hurdle ML + MaskablePPO RL + Newsvendor + 60G Twin + Faz 2B Harita)
          </div>
          <div>İki Taraflı Anonim QR Doğrulama · KVKK Uyumlu</div>
        </footer>
      </div>
    </div>
  );
};

export default App;
