import type { JSX } from 'preact';

export interface BrandLogoMarkProps {
  size?: number;
  className?: string;
  decorative?: boolean;
  gradId?: string;
}

/**
 * Pulse Step vector brand mark: layered step frames + vibrant studio orange hotspot beacon.
 * Adapts cleanly to Light, Warm Editorial, Midnight Slate, and High Contrast themes via CSS vars.
 */
export function BrandLogoMark({
  size = 32,
  className = 'sg-brand-svg',
  decorative = false,
  gradId = 'sg-brand-orange',
}: BrandLogoMarkProps): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      class={className}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? 'true' : undefined}
      aria-label={decorative ? undefined : 'Step Guide Studio'}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="34"
          y1="31"
          x2="58"
          y2="55"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stop-color="#fb923c" />
          <stop offset="100%" stop-color="#ea580c" />
        </linearGradient>
      </defs>
      {/* Adaptive rounded tile */}
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="15"
        fill="var(--sg-logo-tile, #f1f5f9)"
        stroke="var(--sg-logo-tile-border, #cbd5e1)"
        stroke-width="2"
      />
      {/* Back step card */}
      <rect
        x="11"
        y="13"
        width="28"
        height="24"
        rx="6"
        fill="var(--sg-logo-back-fill, #e2e8f0)"
        stroke="var(--sg-logo-back-stroke, #94a3b8)"
        stroke-width="2"
      />
      <line
        x1="16"
        y1="20"
        x2="29"
        y2="20"
        stroke="var(--sg-logo-back-line, #64748b)"
        stroke-width="2.4"
        stroke-linecap="round"
      />
      {/* Front active step card */}
      <rect
        x="17"
        y="22"
        width="32"
        height="27"
        rx="7"
        fill="var(--sg-logo-front-fill, #0f172a)"
      />
      <line
        x1="23"
        y1="31"
        x2="36"
        y2="31"
        stroke="var(--sg-logo-front-line-1, #94a3b8)"
        stroke-width="2.6"
        stroke-linecap="round"
      />
      <line
        x1="23"
        y1="38"
        x2="32"
        y2="38"
        stroke="var(--sg-logo-front-line-2, #475569)"
        stroke-width="2.6"
        stroke-linecap="round"
      />
      {/* Studio orange click hotspot + pulse halo */}
      <circle cx="46" cy="43" r="12.5" fill={`url(#${gradId})`} fill-opacity="0.28" />
      <circle
        cx="46"
        cy="43"
        r="8.2"
        fill={`url(#${gradId})`}
        stroke="var(--sg-logo-ring-stroke, #ffffff)"
        stroke-width="2.2"
      />
      <circle cx="46" cy="43" r="2.5" fill="#ffffff" />
    </svg>
  );
}
