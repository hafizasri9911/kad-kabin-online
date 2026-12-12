import { useId } from 'react';
import { useSettings, type CardBackId } from '../game/settings';

interface CardBackProps {
  design?: CardBackId;
  className?: string;
}

const DESIGN_META: Record<
  CardBackId,
  {
    bg: string;
    stroke: string;
    accent: string;
    medallionFill: string;
    isSpade?: boolean;
  }
> = {
  merah: {
    bg: '#b91c1c',
    stroke: '#ffffff',
    accent: '#fca5a5',
    medallionFill: '#991b1b',
  },
  biru: {
    bg: '#1d4ed8',
    stroke: '#ffffff',
    accent: '#93c5fd',
    medallionFill: '#1e3a8a',
  },
  emerald: {
    bg: '#065f46',
    stroke: '#fbbf24',
    accent: '#fde68a',
    medallionFill: '#022c22',
    isSpade: true,
  },
  hitam: {
    bg: '#111827',
    stroke: '#f59e0b',
    accent: '#fde68a',
    medallionFill: '#1f2937',
  },
  songket: {
    bg: '#581c87',
    stroke: '#fbbf24',
    accent: '#fde68a',
    medallionFill: '#3b0764',
  },
};

export function CardBack({ design, className = 'w-14 h-20 rounded-xl' }: CardBackProps) {
  const { cardBack } = useSettings();
  const activeDesign = design ?? cardBack;
  const rawId = useId();
  const patId = `pat-${rawId.replace(/:/g, '')}-${activeDesign}`;
  const meta = DESIGN_META[activeDesign];

  return (
    <div
      className={[
        'relative overflow-hidden bg-[#fffdf7] shadow-[0_4px_12px_rgba(0,0,0,0.34)] border border-slate-200/90 select-none shrink-0',
        className,
      ].join(' ')}
    >
      <svg
        viewBox="0 0 100 140"
        className="w-full h-full block"
        aria-hidden="true"
        preserveAspectRatio="none"
      >
        <defs>
          {(activeDesign === 'merah' || activeDesign === 'biru' || activeDesign === 'emerald') && (
            <pattern id={patId} width="12" height="12" patternUnits="userSpaceOnUse">
              <path
                d="M0 6 L6 0 L12 6 L6 12 Z"
                fill="none"
                stroke={meta.stroke}
                strokeOpacity={activeDesign === 'emerald' ? 0.52 : 0.42}
                strokeWidth="1.1"
              />
              <circle
                cx="6"
                cy="6"
                r="1.1"
                fill={meta.accent}
                fillOpacity={0.55}
              />
            </pattern>
          )}

          {activeDesign === 'hitam' && (
            <pattern id={patId} width="14" height="14" patternUnits="userSpaceOnUse">
              <path
                d="M7 1 L13 7 L7 13 L1 7 Z"
                fill="none"
                stroke="#f59e0b"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
              <path
                d="M7 4 L10 7 L7 10 L4 7 Z"
                fill="#fbbf24"
                fillOpacity="0.3"
              />
            </pattern>
          )}

          {activeDesign === 'songket' && (
            <pattern id={patId} width="16" height="16" patternUnits="userSpaceOnUse">
              <path
                d="M8 0 L16 8 L8 16 L0 8 Z"
                fill="none"
                stroke="#fbbf24"
                strokeOpacity="0.6"
                strokeWidth="1"
              />
              <path
                d="M8 3 L13 8 L8 13 L3 8 Z"
                fill="none"
                stroke="#fde68a"
                strokeOpacity="0.45"
                strokeWidth="0.9"
              />
              <circle cx="8" cy="8" r="1.5" fill="#fbbf24" fillOpacity="0.65" />
            </pattern>
          )}
        </defs>

        {/* White card margin */}
        <rect x="0" y="0" width="100" height="140" rx="8" fill="#fffdf7" />
        {/* Inner colored card back */}
        <rect x="5" y="5" width="90" height="130" rx="6" fill={meta.bg} />
        {/* Pattern overlay */}
        <rect x="8" y="8" width="84" height="124" rx="4.5" fill={`url(#${patId})`} />
        {/* Crisp inner frame */}
        <rect
          x="8"
          y="8"
          width="84"
          height="124"
          rx="4.5"
          fill="none"
          stroke={meta.stroke}
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />

        {/* Center oval medallion */}
        <ellipse
          cx="50"
          cy="70"
          rx="20"
          ry="27"
          fill={meta.medallionFill}
          stroke={meta.stroke}
          strokeWidth="1.8"
          strokeOpacity="0.85"
        />
        <ellipse
          cx="50"
          cy="70"
          rx="15"
          ry="21"
          fill="none"
          stroke={meta.accent}
          strokeWidth="0.9"
          strokeOpacity="0.7"
        />

        {meta.isSpade ? (
          <g fill="#fbbf24">
            <path d="M50 54 C40 64 36 70 42 76 C45 79 49 77 50 74 C51 77 55 79 58 76 C64 70 60 64 50 54 Z" />
            <path d="M47.5 74 L52.5 74 L54.5 83 L45.5 83 Z" />
          </g>
        ) : (
          <path
            d="M50 56 L60 70 L50 84 L40 70 Z"
            fill={meta.accent}
            fillOpacity="0.85"
            stroke={meta.stroke}
            strokeWidth="1"
          />
        )}
      </svg>
    </div>
  );
}
