import React from "react";

interface BrandMarkProps {
  size?: number;
  animated?: boolean;
}

/**
 * Minimal ForgeAI symbol: connected AI/network nodes subtly forming
 * an abstract navigation / anchor geometry.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 28 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Outer navigation ring */}
      <circle
        cx="18"
        cy="18"
        r="15"
        stroke="rgba(34, 211, 238, 0.28)"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      {/* Central vertical axis */}
      <line
        x1="18"
        y1="7"
        x2="18"
        y2="27"
        stroke="#22d3ee"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Upper crossbar */}
      <line
        x1="12"
        y1="13"
        x2="24"
        y2="13"
        stroke="#38bdf8"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Lower navigation arc */}
      <path
        d="M9.5 21C11.2 25.2 14.3 27.5 18 27.5C21.7 27.5 24.8 25.2 26.5 21"
        stroke="#14b8a6"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Network edges */}
      <line x1="12" y1="13" x2="9.5" y2="21" stroke="rgba(148,163,184,0.35)" strokeWidth="1" />
      <line x1="24" y1="13" x2="26.5" y2="21" stroke="rgba(148,163,184,0.35)" strokeWidth="1" />
      {/* Network nodes */}
      <circle cx="18" cy="7" r="2.2" fill="#22d3ee" />
      <circle cx="12" cy="13" r="1.6" fill="#38bdf8" />
      <circle cx="24" cy="13" r="1.6" fill="#38bdf8" />
      <circle cx="9.5" cy="21" r="1.6" fill="#14b8a6" />
      <circle cx="26.5" cy="21" r="1.6" fill="#14b8a6" />
      <circle cx="18" cy="27.5" r="1.8" fill="#22d3ee" />
    </svg>
  );
};
