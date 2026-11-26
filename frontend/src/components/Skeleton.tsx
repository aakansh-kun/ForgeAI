import React from "react";

export const SkeletonBlock: React.FC<{
  height?: number | string;
  width?: number | string;
  borderRadius?: string;
}> = ({ height = 16, width = "100%", borderRadius = "var(--radius-sm)" }) => (
  <div
    aria-hidden="true"
    className="forge-skeleton"
    style={{
      height,
      width,
      borderRadius,
    }}
  />
);

export const CardSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="forge-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
    <SkeletonBlock width="42%" height={14} />
    {Array.from({ length: rows }).map((_, i) => (
      <SkeletonBlock key={i} width={i === rows - 1 ? "68%" : "100%"} height={12} />
    ))}
  </div>
);
