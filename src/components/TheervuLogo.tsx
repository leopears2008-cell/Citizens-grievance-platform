import React from 'react';

interface TheervuLogoProps {
  size?: number;
  showText?: boolean;
  subtitle?: boolean;
  dark?: boolean;
}

/**
 * Original THEERVU AI 2.0 (தீர்வு AI) brand mark.
 * Geometric civic shield with a smart solution checkmark-pulse node.
 */
export const TheervuLogo: React.FC<TheervuLogoProps> = ({
  size = 40,
  showText = true,
  subtitle = false,
  dark = true,
}) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="theervu-grad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#0F766E" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="44" height="44" rx="12" fill="url(#theervu-grad)" />
        <path
          d="M24 9L36 14V24.5C36 31.8 30.8 36.8 24 39.5C17.2 36.8 12 31.8 12 24.5V14L24 9Z"
          fill="#10243A"
          fillOpacity="0.92"
        />
        <path
          d="M17.5 24.2L22 28.7L30.8 19.5"
          stroke="#10B981"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="31.5" cy="18.8" r="2.2" fill="#FFFFFF" />
      </svg>
      {showText && (
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span className={`font-extrabold tracking-tight text-lg ${dark ? 'text-white' : 'text-[#10243A]'}`}>
              THEERVU <span className="text-[#10B981]">AI</span>
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30">
              2.0
            </span>
          </div>
          {subtitle && (
            <p className={`text-[11px] font-medium ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
              தீர்வு AI · Civic Intelligence
            </p>
          )}
        </div>
      )}
    </div>
  );
};
