import React, { useCallback, useEffect, useState } from "react";
import { equoraApi } from "./api/client";
import { CashierQrModal } from "./components/CashierQrModal";
import { MarketSidebar } from "./components/MarketSidebar";
import { MarketTopbar } from "./components/MarketTopbar";
import { ToastProvider } from "./components/ToastProvider";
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

const AppShell: React.FC = () => {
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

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
      .catch(() => {});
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

  if (route === "/dogrula") {
    return (
      <CertificateVerifyPage
        initialCertNo={verifyCertNo}
        onNavigate={navigate}
        onChangeCertNo={openVerifyCertificate}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#12261C] flex">
      <CashierQrModal
        isOpen={qrModalOpen}
        onClose={() => {
          setQrModalOpen(false);
          setQrModalInitialCode(null);
        }}
        initialCode={qrModalInitialCode}
      />

      <MarketSidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        role={role}
        snapshotDate={snapshotDate}
        dataSource={dataSource}
        onNavigateRoute={navigate}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <MarketTopbar
          activePage={activePage}
          role={role}
          onSelectRole={handleSelectRole}
          stores={stores}
          selectedStoreId={selectedStoreId}
          onSelectStore={setSelectedStoreId}
          onOpenQrModal={() => {
            setQrModalInitialCode(null);
            setQrModalOpen(true);
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-7">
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
      </div>
    </div>
  );
};

export const App: React.FC = () => (
  <ToastProvider>
    <AppShell />
  </ToastProvider>
);

export default App;
