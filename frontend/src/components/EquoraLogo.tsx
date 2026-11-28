import React from "react";

interface EquoraLogoProps {
  width?: number;
  height?: number;
  watermark?: boolean;
  className?: string;
}

/**
 * EQUORA iki yapraklı resmi SVG logosu (Main.dc.html & Logo.html birebir).
 * - Normal mod: Sol yaprak #8FD3A8 (-32°), Sağ yaprak #F08A3C (+32°), Merkez daire #FBF6EC.
 * - Watermark mod: Üst koyu yeşil header sağ köşesinde #FFFFFF, opacity 0.10.
 */
export const EquoraLogo: React.FC<EquoraLogoProps> = ({
  width = 36,
  height = 33,
  watermark = false,
  className = "",
}) => {
  if (watermark) {
    return (
      <svg
        width={width}
        height={height}
        viewBox="-60 -100 120 110"
        aria-hidden="true"
        className={className}
      >
        <g transform="rotate(-32, 0, 0)">
          <path
            d="M 0,0 C -34,-26 -34,-74 0,-94 C 24,-70 24,-26 0,0 Z"
            fill="#FFFFFF"
          />
        </g>
        <g transform="rotate(32, 0, 0)">
          <path
            d="M 0,0 C 34,-26 34,-74 0,-94 C -24,-70 -24,-26 0,0 Z"
            fill="#FFFFFF"
          />
        </g>
        <circle cx="0" cy="-60" r="9" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox="-60 -100 120 110"
      aria-label="EQUORA Logo"
      className={className}
    >
      <g transform="rotate(-32, 0, 0)">
        <path
          d="M 0,0 C -34,-26 -34,-74 0,-94 C 24,-70 24,-26 0,0 Z"
          fill="#8FD3A8"
        />
      </g>
      <g transform="rotate(32, 0, 0)">
        <path
          d="M 0,0 C 34,-26 34,-74 0,-94 C -24,-70 -24,-26 0,0 Z"
          fill="#F08A3C"
        />
      </g>
      <circle cx="0" cy="-60" r="9" fill="#FBF6EC" />
    </svg>
  );
};
