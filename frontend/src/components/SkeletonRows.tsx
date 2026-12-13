import React from "react";

interface SkeletonRowsProps {
  rows?: number;
  columns?: number;
}

export const SkeletonRows: React.FC<SkeletonRowsProps> = ({
  rows = 6,
  columns = 5,
}) => {
  return (
    <div className="bg-white border border-[#E4DFD3] rounded-[12px] overflow-hidden">
      <div className="divide-y divide-[#E4DFD3]">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div
            key={`sk-row-${rowIdx}`}
            className="px-5 py-4 flex items-center gap-4"
          >
            {Array.from({ length: columns }).map((__, colIdx) => (
              <div
                key={`sk-col-${rowIdx}-${colIdx}`}
                className={`eq-skeleton h-4 rounded ${
                  colIdx === 0
                    ? "flex-[2]"
                    : colIdx === columns - 1
                    ? "w-24 shrink-0"
                    : "flex-1"
                }`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export const SkeletonMetricStrip: React.FC<{ count?: number }> = ({
  count = 4,
}) => (
  <div className="bg-white border border-[#E4DFD3] rounded-[12px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E4DFD3]">
    {Array.from({ length: count }).map((_, i) => (
      <div key={`sk-kpi-${i}`} className="p-5 space-y-2.5">
        <div className="eq-skeleton h-3 w-24 rounded" />
        <div className="eq-skeleton h-7 w-32 rounded" />
        <div className="eq-skeleton h-3 w-36 rounded" />
      </div>
    ))}
  </div>
);
