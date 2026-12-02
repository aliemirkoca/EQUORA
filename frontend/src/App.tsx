import React, { useEffect, useState } from "react";
import { equoraApi } from "./api/client";
import { AppHeader } from "./components/AppHeader";
import { DigitalTwinPage } from "./pages/DigitalTwinPage";
import { DonationPoolPreviewPage } from "./pages/DonationPoolPreviewPage";
import { ReportsAndEsgPage } from "./pages/ReportsAndEsgPage";
import { RiskAndPricingPage } from "./pages/RiskAndPricingPage";
import { SmartReorderPage } from "./pages/SmartReorderPage";
import type { DataSource, DemoRole, PageKey, StoreInfo } from "./types/equora";

const DEFAULT_STORES: StoreInfo[] = [
  { store_id: 1, label: "Şube 1 · Merkez (Kadıköy)" },
  { store_id: 2, label: "Şube 2 · Mahalle (Beşiktaş)" },
  { store_id: 3, label: "Şube 3 · Ekspres (Üsküdar)" },
];

export const App: React.FC = () => {
  const [role, setRole] = useState<DemoRole>("executive");
  const [activePage, setActivePage] = useState<PageKey>("risk");
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  const [stores, setStores] = useState<StoreInfo[]>(DEFAULT_STORES);
  const [snapshotDate, setSnapshotDate] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<DataSource>("postgres");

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

  return (
    <div className="min-h-screen bg-[#FBF6EC] text-[#1F4D36]">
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
          {activePage === "reports" && <ReportsAndEsgPage />}
          {activePage === "donation_preview" && (
            <DonationPoolPreviewPage selectedStoreId={selectedStoreId} />
          )}
        </main>

        <footer className="border-t border-[#EADFC8] pt-5 pb-8 flex flex-wrap items-center justify-between gap-3 text-[12px] font-semibold text-[#4A5A50]">
          <div>
            <strong className="text-[#1F4D36]">EQUORA</strong> · Faz 3A/3B B2B Market Operasyon &amp; MLOps Paneli (Hurdle ML + MaskablePPO RL + Perishable Newsvendor + 60G Digital Twin)
          </div>
          <div>Faz 2B Sosyal Yardım &amp; Anonim QR Modülü: Canlı Havuz Entegrasyonuna Hazır</div>
        </footer>
      </div>
    </div>
  );
};

export default App;
