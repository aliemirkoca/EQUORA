import React from "react";

interface KpiCardProps {
  label: string;
  value: string;
  sublabel?: string;
  accent?: "default" | "green" | "orange";
  badgeText?: string;
  badgeTone?: "mint" | "peach";
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  sublabel,
  accent = "default",
  badgeText,
  badgeTone = "mint",
}) => {
  const valueColor =
    accent === "green"
      ? "text-[#2F7D4F]"
      : accent === "orange"
      ? "text-[#C2410C]"
      : "text-[#1F4D36]";

  return (
    <div className="eq-card p-6 flex flex-col justify-between gap-2 min-w-[200px]">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[14px] font-bold text-[#4A5A50] leading-snug">{label}</span>
        {badgeText && (
          <span
            className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full shrink-0 ${
              badgeTone === "mint"
                ? "bg-[#D9EFE1] text-[#1F4D36]"
                : "bg-[#FDE3CC] text-[#8A3F05]"
            }`}
          >
            {badgeText}
          </span>
        )}
      </div>

      <div className={`text-[34px] md:text-[38px] font-extrabold leading-tight tracking-tight ${valueColor}`}>
        {value}
      </div>

      {sublabel && (
        <div className="text-[13px] font-medium text-[#4A5A50] leading-snug">{sublabel}</div>
      )}
    </div>
  );
};
