import React from "react";

interface RiskBarProps {
  probability: number; // 0.0 - 1.0
  compact?: boolean;
}

/**
 * Main.dc.html renk ölçeğine birebir uyumlu 8px risk çubuğu:
 * >= %65 -> #C2410C (yüksek risk)
 * %40 - %64 -> #B7791F (orta risk)
 * < %40 -> #2F7D4F (düşük risk)
 */
export const RiskBar: React.FC<RiskBarProps> = ({ probability, compact = false }) => {
  const pct = Math.max(0, Math.min(100, Math.round(probability * 100)));
  const fillColor =
    pct >= 65 ? "#C2410C" : pct >= 40 ? "#B7791F" : "#2F7D4F";

  return (
    <div className={compact ? "w-28" : "w-36"}>
      <div className="flex items-center justify-between text-[13px] mb-1">
        <span className="font-bold text-[#4A5A50]">İsraf riski</span>
        <span className="font-extrabold" style={{ color: fillColor }}>
          %{pct}
        </span>
      </div>
      <div className="h-[8px] w-full bg-[#EADFC8] rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: fillColor }}
        />
      </div>
    </div>
  );
};
