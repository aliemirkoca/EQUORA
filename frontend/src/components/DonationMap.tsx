import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type {
  AidOrganizationInfo,
  DonationAllocationItem,
  StoreLocationInfo,
} from "../types/equora";

interface DonationMapProps {
  stores: StoreLocationInfo[];
  organizations: AidOrganizationInfo[];
  allocations: DonationAllocationItem[];
  selectedStoreId: number | null;
  selectedOrgId: string | null;
  onSelectOrg: (orgId: string | null) => void;
}

const ORG_TYPE_COLORS: Record<string, { bg: string; label: string; short: string }> = {
  FOOD_BANK: { bg: "#2F7D4F", label: "Gıda Bankası", short: "GB" },
  SOUP_KITCHEN: { bg: "#F08A3C", label: "Aşevi", short: "AŞ" },
  DORM_CANTEEN: { bg: "#2563EB", label: "Öğrenci Yurdu", short: "OY" },
  SHELTER: { bg: "#8A3F05", label: "Barınak", short: "BR" },
};

export const DonationMap: React.FC<DonationMapProps> = ({
  stores,
  organizations,
  allocations,
  selectedStoreId,
  selectedOrgId,
  onSelectOrg,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  // Haritayı bir kez başlat
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [41.015, 29.035],
      zoom: 12,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Pinler ve rota çizgilerini güncelle
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const storeById = new Map<number, StoreLocationInfo>();
    stores.forEach((s) => storeById.set(s.store_id, s));

    const orgById = new Map<string, AidOrganizationInfo>();
    organizations.forEach((o) => orgById.set(o.org_id, o));

    // Mağaza -> Kurum bazlı toplulaştırılmış rota çizgileri
    const routeMap = new Map<
      string,
      {
        store: StoreLocationInfo;
        org: AidOrganizationInfo;
        units: number;
        meals: number;
        batches: number;
        distKm: number;
        etaMin: number;
        hasCold: boolean;
        avgScore: number;
      }
    >();

    for (const a of allocations) {
      const st = storeById.get(a.store_id);
      const org = orgById.get(a.org_id);
      if (!st || !org) continue;
      const key = `${st.store_id}->${org.org_id}`;
      const existing = routeMap.get(key) ?? {
        store: st,
        org,
        units: 0,
        meals: 0,
        batches: 0,
        distKm: a.distance_km,
        etaMin: a.eta_minutes,
        hasCold: false,
        avgScore: 0,
      };
      existing.units += a.allocated_qty;
      existing.meals += a.estimated_meals;
      existing.batches += 1;
      existing.hasCold = existing.hasCold || a.requires_cold_chain;
      existing.avgScore += a.match_score;
      routeMap.set(key, existing);
    }

    const boundsCoords: [number, number][] = [];

    // 1) Akış çizgileri (Polyline)
    routeMap.forEach((route) => {
      const isHighlighted =
        selectedOrgId === null || selectedOrgId === route.org.org_id;
      const orgStyle = ORG_TYPE_COLORS[route.org.org_type] ?? {
        bg: "#2F7D4F",
        label: route.org.org_type,
        short: "KR",
      };
      const meanScore = route.avgScore / Math.max(route.batches, 1);

      const line = L.polyline(
        [
          [route.store.lat, route.store.lon],
          [route.org.lat, route.org.lon],
        ],
        {
          color: isHighlighted ? orgStyle.bg : "#B9B2A2",
          weight: selectedOrgId === route.org.org_id ? 4.5 : isHighlighted ? 2.6 : 1.5,
          opacity: selectedOrgId === route.org.org_id ? 0.95 : isHighlighted ? 0.68 : 0.25,
          dashArray: route.org.status === "CONFIRMED" ? undefined : "7 6",
        }
      );

      line.bindPopup(
        `<div style="font-family: Nunito, sans-serif; min-width: 210px; color: #1F4D36;">
          <div style="font-weight: 800; font-size: 13px;">${route.store.store_name} → ${route.org.org_name}</div>
          <div style="font-size: 12px; color: #4A5A50; margin-top: 4px;">
            Mesafe: <strong>${route.distKm.toFixed(1)} km</strong> (~${route.etaMin} dk)<br/>
            Teslimat: <strong>${route.units} paket</strong> (~${Math.round(route.meals)} öğün)<br/>
            Lojistik: <strong>${route.hasCold ? "+4°C Soğuk Zincir" : "Standart Taşıma"}</strong><br/>
            Eşleştirme Skoru: <strong>${(meanScore * 100).toFixed(0)}/100</strong>
          </div>
        </div>`
      );
      line.on("click", () => onSelectOrg(route.org.org_id));
      line.addTo(group);
    });

    // 2) Kurum Pinleri
    organizations.forEach((org) => {
      const matched = org.allocated_units > 0;
      const isSelected = selectedOrgId === org.org_id;
      const style = ORG_TYPE_COLORS[org.org_type] ?? {
        bg: "#2F7D4F",
        label: org.org_type,
        short: "KR",
      };
      const size = isSelected ? 36 : matched ? 30 : 22;
      const opacity = matched ? 1 : 0.45;
      const border = isSelected
        ? "3px solid #1F4D36"
        : org.status === "CONFIRMED"
        ? "2.5px solid #8FD3A8"
        : "2px solid #FFFFFF";

      const icon = L.divIcon({
        className: "eq-org-pin",
        html: `<div style="
          width:${size}px;height:${size}px;border-radius:9999px;
          background:${style.bg};color:#FFFFFF;opacity:${opacity};
          border:${border};box-shadow:0 3px 10px rgba(31,77,54,0.28);
          display:flex;align-items:center;justify-content:center;
          font-family:Nunito,sans-serif;font-weight:800;font-size:${isSelected ? 12 : 10}px;
        ">${style.short}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([org.lat, org.lon], { icon });
      marker.bindPopup(
        `<div style="font-family: Nunito, sans-serif; min-width: 220px; color: #1F4D36;">
          <div style="font-size: 11px; font-weight: 800; color: ${style.bg}; text-transform: uppercase;">${style.label} · ${org.district}</div>
          <div style="font-weight: 800; font-size: 14px; margin-top: 2px;">${org.org_name}</div>
          <div style="font-size: 12px; color: #4A5A50; margin-top: 6px; line-height: 1.5;">
            Atanan: <strong>${org.allocated_units} / ${org.daily_capacity_units} paket</strong> (%${org.utilization_pct.toFixed(0)})<br/>
            Öğün: <strong>~${Math.round(org.estimated_meals)} öğün</strong> · ${org.avg_distance_km ? `${org.avg_distance_km.toFixed(1)} km` : "—"}<br/>
            Pencere: <strong>${org.pickup_window}</strong><br/>
            Soğuk Zincir: <strong>${org.has_cold_chain ? "+4°C Uygun ✓" : "Standart"}</strong>
            ${org.primary_pickup_code ? `<br/>Kod: <strong>${org.primary_pickup_code}</strong>` : ""}
          </div>
        </div>`
      );
      marker.on("click", () =>
        onSelectOrg(selectedOrgId === org.org_id ? null : org.org_id)
      );
      marker.addTo(group);

      if (matched || selectedStoreId === null) {
        boundsCoords.push([org.lat, org.lon]);
      }
    });

    // 3) Mağaza Pinleri (Üstte, #1F4D36 koyu orman yeşili)
    stores.forEach((st) => {
      const isActiveStore =
        selectedStoreId === null || selectedStoreId === st.store_id;
      const size = isActiveStore ? 38 : 28;
      const icon = L.divIcon({
        className: "eq-store-pin",
        html: `<div style="
          width:${size}px;height:${size}px;border-radius:12px;
          background:#1F4D36;color:#FBF6EC;opacity:${isActiveStore ? 1 : 0.45};
          border:2.5px solid #8FD3A8;box-shadow:0 4px 12px rgba(31,77,54,0.38);
          display:flex;align-items:center;justify-content:center;
          font-family:Nunito,sans-serif;font-weight:800;font-size:13px;
        ">M${st.store_id}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([st.lat, st.lon], { icon, zIndexOffset: 500 });
      marker.bindPopup(
        `<div style="font-family: Nunito, sans-serif; color: #1F4D36;">
          <div style="font-weight: 800; font-size: 14px;">${st.store_name}</div>
          <div style="font-size: 12px; color: #4A5A50; margin-top: 4px;">
            Çıkış Havuzu: <strong>${st.allocated_units} paket</strong> (${st.allocated_batches} parti)
          </div>
        </div>`
      );
      marker.addTo(group);
      if (isActiveStore) {
        boundsCoords.push([st.lat, st.lon]);
      }
    });

    if (boundsCoords.length >= 2) {
      map.fitBounds(boundsCoords, { padding: [36, 36], maxZoom: 13 });
    }
  }, [stores, organizations, allocations, selectedStoreId, selectedOrgId, onSelectOrg]);

  return (
    <div className="relative w-full">
      <div
        ref={containerRef}
        className="w-full h-[410px] rounded-[16px] border border-[#EADFC8] overflow-hidden z-0"
      />
      {/* Harita Lejantı */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold text-[#4A5A50]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-[4px] bg-[#1F4D36] border border-[#8FD3A8]" />
            EQUORA Şubesi (M1–M3)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#2F7D4F]" />
            Gıda Bankası (GB)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#F08A3C]" />
            Aşevi (AŞ)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#2563EB]" />
            Öğrenci Yurdu (OY)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#8A3F05]" />
            Barınak (BR)
          </span>
        </div>
        <span className="text-[11px] font-semibold">
          Kesikli hat: Önerilen rota · Düz hat: Onaylı teslimat
        </span>
      </div>
    </div>
  );
};
