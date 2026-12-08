import type {
  AnnotationColor,
  AnnotationColorPreset,
  GuideThemeId,
} from './schema.js';

export interface GuideThemeTokens {
  id: GuideThemeId;
  label: string;
  colorScheme: 'light' | 'dark';
  vars: Record<string, string>;
}

export const GUIDE_THEMES: Record<GuideThemeId, GuideThemeTokens> = {
  'paper-light': {
    id: 'paper-light',
    label: 'Paper Light',
    colorScheme: 'light',
    vars: {
      '--sg-bg': '#f6f7f9',
      '--sg-surface': '#ffffff',
      '--sg-surface-muted': '#eef1f5',
      '--sg-border': '#d7dde6',
      '--sg-text': '#17202a',
      '--sg-text-muted': '#516072',
      '--sg-accent': '#2563eb',
      '--sg-accent-contrast': '#ffffff',
      '--sg-hotspot': '#e11d48',
      '--sg-hotspot-contrast': '#ffffff',
      '--sg-amber': '#d97706',
      '--sg-green': '#047857',
      '--sg-green-contrast': '#ffffff',
      '--sg-red': '#dc2626',
      '--sg-code-bg': '#f1f5f9',
      '--sg-shadow': '0 10px 30px rgba(15, 23, 42, 0.08)',
    },
  },
  'midnight-slate': {
    id: 'midnight-slate',
    label: 'Midnight Slate',
    colorScheme: 'dark',
    vars: {
      '--sg-bg': '#0f141c',
      '--sg-surface': '#171e29',
      '--sg-surface-muted': '#202938',
      '--sg-border': '#2d3a4f',
      '--sg-text': '#edf2f7',
      '--sg-text-muted': '#9fb0c7',
      '--sg-accent': '#60a5fa',
      '--sg-accent-contrast': '#0b1220',
      '--sg-hotspot': '#fb7185',
      '--sg-hotspot-contrast': '#0b1220',
      '--sg-amber': '#fbbf24',
      '--sg-green': '#34d399',
      '--sg-green-contrast': '#0b1220',
      '--sg-red': '#f87171',
      '--sg-code-bg': '#111827',
      '--sg-shadow': '0 12px 34px rgba(0, 0, 0, 0.42)',
    },
  },
  'warm-editorial': {
    id: 'warm-editorial',
    label: 'Warm Editorial',
    colorScheme: 'light',
    vars: {
      '--sg-bg': '#f8f4ec',
      '--sg-surface': '#fffdf9',
      '--sg-surface-muted': '#efe8dc',
      '--sg-border': '#ddd3c2',
      '--sg-text': '#231f1b',
      '--sg-text-muted': '#64594c',
      '--sg-accent': '#b45309',
      '--sg-accent-contrast': '#ffffff',
      '--sg-hotspot': '#c2410c',
      '--sg-hotspot-contrast': '#ffffff',
      '--sg-amber': '#d97706',
      '--sg-green': '#15803d',
      '--sg-green-contrast': '#ffffff',
      '--sg-red': '#b91c1c',
      '--sg-code-bg': '#f3ede2',
      '--sg-shadow': '0 10px 28px rgba(45, 31, 14, 0.09)',
    },
  },
  'high-contrast': {
    id: 'high-contrast',
    label: 'High Contrast',
    colorScheme: 'dark',
    vars: {
      '--sg-bg': '#000000',
      '--sg-surface': '#0d0d0d',
      '--sg-surface-muted': '#1a1a1a',
      '--sg-border': '#ffffff',
      '--sg-text': '#ffffff',
      '--sg-text-muted': '#e5e7eb',
      '--sg-accent': '#38bdf8',
      '--sg-accent-contrast': '#000000',
      '--sg-hotspot': '#facc15',
      '--sg-hotspot-contrast': '#000000',
      '--sg-amber': '#facc15',
      '--sg-green': '#4ade80',
      '--sg-green-contrast': '#000000',
      '--sg-red': '#f87171',
      '--sg-code-bg': '#141414',
      '--sg-shadow': '0 0 0 2px #ffffff',
    },
  },
};

export const THEME_LIST: readonly GuideThemeTokens[] = Object.values(GUIDE_THEMES);

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function relativeLuminance(hex: string): number {
  const toLinear = (channel: number): number => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getThemeCssVars(
  themeId: GuideThemeId,
  accentOverride?: string
): Record<string, string> {
  const theme = GUIDE_THEMES[themeId] ?? GUIDE_THEMES['paper-light'];
  const vars: Record<string, string> = { ...theme.vars };
  const trimmed = accentOverride?.trim();
  if (trimmed && SAFE_HEX_COLOR_RE.test(trimmed)) {
    vars['--sg-accent'] = trimmed;
    vars['--sg-accent-contrast'] = relativeLuminance(trimmed) > 0.35 ? '#0b1220' : '#ffffff';
  }
  return vars;
}

export const ANNOTATION_COLOR_PRESETS: readonly AnnotationColorPreset[] = [
  'accent',
  'amber',
  'green',
  'red',
];

const ANNOTATION_PRESET_SET = new Set<string>(ANNOTATION_COLOR_PRESETS);

export function isHexColor(value: string): value is `#${string}` {
  return SAFE_HEX_COLOR_RE.test(value.trim());
}

export function normalizeAnnotationColor(value: unknown): AnnotationColor | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (ANNOTATION_PRESET_SET.has(trimmed)) {
    return trimmed as AnnotationColorPreset;
  }
  if (SAFE_HEX_COLOR_RE.test(trimmed)) {
    return trimmed.toLowerCase() as `#${string}`;
  }
  return undefined;
}

export function resolveAnnotationColor(
  color?: AnnotationColor,
  fallback = 'var(--sg-accent)'
): string {
  switch (color) {
    case 'amber':
      return 'var(--sg-amber)';
    case 'green':
      return 'var(--sg-green)';
    case 'red':
      return 'var(--sg-red)';
    case 'accent':
      return 'var(--sg-accent)';
    default:
      if (color && SAFE_HEX_COLOR_RE.test(color)) {
        return color;
      }
      return fallback;
  }
}

export function annotationMarkerId(color?: AnnotationColor): string {
  if (!color || color === 'accent') return 'accent';
  if (color === 'amber' || color === 'green' || color === 'red') return color;
  if (SAFE_HEX_COLOR_RE.test(color)) {
    return `hex-${color.slice(1).toLowerCase()}`;
  }
  return 'accent';
}

export function getContrastTextColor(hex: string): '#ffffff' | '#0b1220' {
  return relativeLuminance(hex) > 0.35 ? '#0b1220' : '#ffffff';
}

export function serializeThemeCssBlock(
  themeId: GuideThemeId,
  selector = ':root',
  accentOverride?: string
): string {
  const theme = GUIDE_THEMES[themeId] ?? GUIDE_THEMES['paper-light'];
  const vars = getThemeCssVars(themeId, accentOverride);
  const decls = [
    `  color-scheme: ${theme.colorScheme};`,
    ...Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`),
  ];
  return `${selector} {\n${decls.join('\n')}\n}`;
}
