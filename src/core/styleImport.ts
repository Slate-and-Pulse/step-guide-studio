/**
 * Offline style token parser (CSS custom properties & W3C DTCG / Figma Design Tokens JSON)
 * and shareable `.stepguide-kit.json` serializer / validator.
 */

import { sanitizeRunbookVariablesMap } from './runbookVars.js';
import { isSafeHref } from './safeMarkdown.js';
import type { GuideBrand, GuideThemeId } from './schema.js';
import { GUIDE_THEMES } from './themes.js';
import { sanitizeSvgMarkup } from './validate.js';

export const STEPGUIDE_KIT_SCHEMA_VERSION = 1 as const;
export const STEPGUIDE_KIT_FILE_TYPE = 'stepguide-brand-kit' as const;

const SAFE_LOGO_SRC_RE = /^(?:data:image\/(?:png|jpeg|webp|svg\+xml);|https:\/\/)/i;
const MAX_SWATCHES = 24;

export type SwatchRole = 'accent' | 'background' | 'text' | 'other';

export interface ParsedColorSwatch {
  name: string;
  hex: string;
  role: SwatchRole;
}

export interface StyleTokenImportResult {
  swatches: ParsedColorSwatch[];
  suggestedTheme?: GuideThemeId;
  sourceFormat: 'css' | 'dtcg-json' | 'json' | 'hex-list' | 'unknown';
  warnings: string[];
}

export interface StepGuideBrandKitFile {
  schemaVersion: typeof STEPGUIDE_KIT_SCHEMA_VERSION;
  type: typeof STEPGUIDE_KIT_FILE_TYPE;
  name: string;
  exportedAt: string;
  theme?: GuideThemeId;
  brand: GuideBrand;
  variables?: Record<string, string>;
}

export interface ValidatedBrandKitImport {
  valid: boolean;
  kit?: {
    name: string;
    brand: GuideBrand;
    theme?: GuideThemeId;
    variables?: Record<string, string>;
  };
  errors: string[];
  warnings: string[];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHexByte(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0');
}

/**
 * Normalizes #rgb, #rrggbb, #rgba, #rrggbbaa, or rgb(r, g, b) / rgb(r g b) to lowercase #rrggbb.
 */
export function normalizeColorToHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // #rrggbb or #rrggbbaa
  const hex6 = /^#([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/.exec(trimmed);
  if (hex6 && hex6[1]) {
    return `#${hex6[1].toLowerCase()}`;
  }

  // #rgb or #rgba
  const hex3 = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])(?:[0-9a-fA-F])?$/.exec(trimmed);
  if (hex3 && hex3[1] && hex3[2] && hex3[3]) {
    return `#${hex3[1]}${hex3[1]}${hex3[2]}${hex3[2]}${hex3[3]}${hex3[3]}`.toLowerCase();
  }

  // rgb(r, g, b) / rgba(r, g, b, a) / rgb(r g b / a)
  const rgbMatch =
    /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*[\d.%]+)?\s*\)$/i.exec(
      trimmed
    );
  if (rgbMatch && rgbMatch[1] && rgbMatch[2] && rgbMatch[3]) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
    }
  }

  return null;
}

function relativeLuminance(hex: string): number {
  const toLinear = (c: number): number => {
    const srgb = c / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function inferSwatchRole(name: string): SwatchRole {
  const lower = name.toLowerCase();
  if (/(?:primary|accent|brand|cta|action|highlight|focus|link)/i.test(lower)) {
    return 'accent';
  }
  if (/(?:^|[-_.\s])(?:bg|background|surface|canvas|page|base)(?:$|[-_.\s])/i.test(lower)) {
    return 'background';
  }
  if (/(?:^|[-_.\s])(?:text|fg|foreground|ink|body)(?:$|[-_.\s])/i.test(lower)) {
    return 'text';
  }
  return 'other';
}

function formatTokenName(rawName: string): string {
  return rawName
    .replace(/^--+/, '')
    .replace(/[./]+/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function finalizeSwatches(
  rawList: ParsedColorSwatch[],
  sourceFormat: StyleTokenImportResult['sourceFormat'],
  warnings: string[]
): StyleTokenImportResult {
  const rolePriority: Record<SwatchRole, number> = {
    accent: 0,
    other: 1,
    background: 2,
    text: 3,
  };

  // Deduplicate by hex, keeping the higher-priority semantic role name
  const byHex = new Map<string, ParsedColorSwatch>();
  for (const swatch of rawList) {
    const existing = byHex.get(swatch.hex);
    if (!existing || rolePriority[swatch.role] < rolePriority[existing.role]) {
      byHex.set(swatch.hex, swatch);
    }
  }

  const swatches = Array.from(byHex.values())
    .sort((a, b) => rolePriority[a.role] - rolePriority[b.role])
    .slice(0, MAX_SWATCHES);

  let suggestedTheme: GuideThemeId | undefined;
  const bgSwatch = rawList.find(s => s.role === 'background');
  if (bgSwatch) {
    suggestedTheme = relativeLuminance(bgSwatch.hex) < 0.25 ? 'midnight-slate' : 'paper-light';
  }

  return {
    swatches,
    suggestedTheme,
    sourceFormat,
    warnings,
  };
}

function extractTokensFromJsonObject(
  node: unknown,
  pathParts: string[],
  out: ParsedColorSwatch[],
  state: { sawDtcg: boolean },
  depth: number
): void {
  if (depth > 8 || out.length >= MAX_SWATCHES * 3 || node === null || node === undefined) {
    return;
  }

  if (typeof node === 'string') {
    const hex = normalizeColorToHex(node);
    if (hex) {
      const name = formatTokenName(pathParts.join('.') || hex);
      out.push({
        name: name || hex,
        hex,
        role: inferSwatchRole(name),
      });
    }
    return;
  }

  if (typeof node !== 'object' || Array.isArray(node)) {
    return;
  }

  const record = node as Record<string, unknown>;

  // W3C DTCG token leaf: { "$value": "#2563eb", "$type": "color" }
  // or Figma Tokens Studio leaf: { "value": "#2563eb", "type": "color" }
  if (typeof record.$value === 'string') {
    state.sawDtcg = true;
    const hex = normalizeColorToHex(record.$value);
    if (hex) {
      const name = formatTokenName(pathParts.join('.') || hex);
      out.push({
        name: name || hex,
        hex,
        role: inferSwatchRole(name),
      });
    }
    return;
  }
  if (typeof record.value === 'string' && Object.keys(record).length <= 5) {
    const hex = normalizeColorToHex(record.value);
    if (hex) {
      state.sawDtcg = true;
      const name = formatTokenName(pathParts.join('.') || hex);
      out.push({
        name: name || hex,
        hex,
        role: inferSwatchRole(name),
      });
      return;
    }
  }

  for (const [key, val] of Object.entries(record)) {
    if (key.startsWith('$')) continue;
    extractTokensFromJsonObject(val, [...pathParts, key], out, state, depth + 1);
  }
}

/**
 * Parses pasted CSS custom properties (`--primary: #...`), W3C DTCG / Figma Design Tokens JSON,
 * flat brand JSON, or loose hex color lists into clickable swatches + optional theme suggestion.
 */
export function parseStyleTokensInput(raw: string): StyleTokenImportResult {
  const trimmed = raw.trim();
  const warnings: string[] = [];

  if (!trimmed) {
    return { swatches: [], sourceFormat: 'unknown', warnings };
  }

  // 1. Try JSON (Figma Design Tokens / W3C DTCG / flat JSON)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const extracted: ParsedColorSwatch[] = [];
      const state = { sawDtcg: false };
      extractTokensFromJsonObject(parsed, [], extracted, state, 0);
      if (extracted.length > 0) {
        return finalizeSwatches(
          extracted,
          state.sawDtcg ? 'dtcg-json' : 'json',
          warnings
        );
      }
      warnings.push('Valid JSON detected, but no hex or rgb() color tokens were found.');
      return { swatches: [], sourceFormat: state.sawDtcg ? 'dtcg-json' : 'json', warnings };
    } catch {
      warnings.push('Could not parse JSON cleanly; scanning for CSS variables or hex codes.');
    }
  }

  // 2. Try CSS custom properties (--token-name: #hex | rgb(...))
  const cssSwatches: ParsedColorSwatch[] = [];
  const cssVarRe = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;}\n]+)/g;
  let cssMatch: RegExpExecArray | null;
  while ((cssMatch = cssVarRe.exec(trimmed)) !== null) {
    const rawName = cssMatch[1]!;
    const rawVal = cssMatch[2]!.replace(/\/\*[\s\S]*?\*\//g, '').replace(/!important/i, '').trim();
    const hex = normalizeColorToHex(rawVal);
    if (hex) {
      const name = formatTokenName(rawName);
      cssSwatches.push({
        name: name || rawName,
        hex,
        role: inferSwatchRole(name),
      });
    }
  }
  if (cssSwatches.length > 0) {
    return finalizeSwatches(cssSwatches, 'css', warnings);
  }

  // 3. Fallback: extract bare hex codes from arbitrary snippets
  const hexSwatches: ParsedColorSwatch[] = [];
  const hexRe = /#[0-9a-fA-F]{3,8}\b/g;
  let hexMatch: RegExpExecArray | null;
  while ((hexMatch = hexRe.exec(trimmed)) !== null) {
    const hex = normalizeColorToHex(hexMatch[0]);
    if (hex) {
      hexSwatches.push({
        name: hex,
        hex,
        role: 'other',
      });
    }
  }
  if (hexSwatches.length > 0) {
    return finalizeSwatches(hexSwatches, 'hex-list', warnings);
  }

  return {
    swatches: [],
    sourceFormat: 'unknown',
    warnings:
      warnings.length > 0
        ? warnings
        : ['No valid CSS custom properties, Design Tokens JSON, or hex colors found.'],
  };
}

/**
 * Validates and sanitizes a brand logo URI.
 * Allows https:// URLs and data:image/(png|jpeg|webp|svg+xml); data URLs.
 * Inline SVG data URLs are sanitized via sanitizeSvgMarkup to strip scripts/event handlers.
 */
export function sanitizeBrandLogoSrc(raw: string): { src: string; modified: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (!SAFE_LOGO_SRC_RE.test(trimmed)) return null;

  if (/^data:image\/svg\+xml;/i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) return null;
    const meta = trimmed.slice(0, commaIdx);
    const payload = trimmed.slice(commaIdx + 1);
    try {
      let decoded: string;
      if (/;base64/i.test(meta)) {
        decoded =
          typeof Buffer !== 'undefined'
            ? Buffer.from(payload, 'base64').toString('utf8')
            : atob(payload);
      } else {
        decoded = decodeURIComponent(payload);
      }
      const { svg, modified } = sanitizeSvgMarkup(decoded);
      if (!/<svg\b/i.test(svg)) return null;
      return {
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
        modified,
      };
    } catch {
      return null;
    }
  }

  return { src: trimmed, modified: false };
}

/**
 * Serializes a shareable `.stepguide-kit.json` file for offline team sharing.
 */
export function serializeBrandKitFile(
  name: string,
  brand: GuideBrand,
  theme?: GuideThemeId,
  variables?: Readonly<Record<string, string>>
): string {
  const cleanBrand: GuideBrand = {};
  if (brand.accentColor) {
    const hex = normalizeColorToHex(brand.accentColor);
    if (hex) cleanBrand.accentColor = hex;
  }
  if (brand.logoSrc) {
    const safeLogo = sanitizeBrandLogoSrc(brand.logoSrc);
    if (safeLogo) cleanBrand.logoSrc = safeLogo.src;
  }
  if (brand.footerText?.trim()) {
    cleanBrand.footerText = brand.footerText.trim();
  }
  if (brand.hideAttribution) {
    cleanBrand.hideAttribution = true;
  }
  if (brand.ctaLabel?.trim()) {
    cleanBrand.ctaLabel = brand.ctaLabel.trim();
  }
  if (brand.ctaUrl?.trim() && isSafeHref(brand.ctaUrl.trim())) {
    cleanBrand.ctaUrl = brand.ctaUrl.trim();
  }

  const cleanVars = sanitizeRunbookVariablesMap(variables);

  const payload: StepGuideBrandKitFile = {
    schemaVersion: STEPGUIDE_KIT_SCHEMA_VERSION,
    type: STEPGUIDE_KIT_FILE_TYPE,
    name: name.trim() || 'Brand Kit',
    exportedAt: new Date().toISOString(),
    ...(theme && theme in GUIDE_THEMES ? { theme } : {}),
    brand: cleanBrand,
    ...(Object.keys(cleanVars).length > 0 ? { variables: cleanVars } : {}),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * Validates and sanitizes an imported `.stepguide-kit.json` payload (or bare GuideBrand object).
 */
export function validateBrandKitImport(raw: unknown): ValidatedBrandKitImport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['Brand Kit file must contain a JSON object.'],
      warnings,
    };
  }

  const obj = raw as Record<string, unknown>;

  if (obj.type !== undefined && obj.type !== STEPGUIDE_KIT_FILE_TYPE) {
    return {
      valid: false,
      errors: [`Unsupported kit type "${String(obj.type)}". Expected "${STEPGUIDE_KIT_FILE_TYPE}".`],
      warnings,
    };
  }

  // Accept envelope { name, brand, theme } or bare GuideBrand { accentColor, ... }
  const hasBrandObj =
    obj.brand !== undefined && typeof obj.brand === 'object' && obj.brand !== null && !Array.isArray(obj.brand);
  const brandSource = hasBrandObj ? (obj.brand as Record<string, unknown>) : obj;

  const name =
    typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : 'Imported Brand Kit';

  let theme: GuideThemeId | undefined;
  if (typeof obj.theme === 'string' && obj.theme.trim()) {
    if (obj.theme in GUIDE_THEMES) {
      theme = obj.theme as GuideThemeId;
    } else {
      warnings.push(`Ignored unknown theme "${obj.theme}".`);
    }
  }

  const brand: GuideBrand = {};

  if (typeof brandSource.accentColor === 'string' && brandSource.accentColor.trim()) {
    const hex = normalizeColorToHex(brandSource.accentColor);
    if (hex) {
      brand.accentColor = hex;
    } else {
      warnings.push(`Ignored invalid accentColor "${brandSource.accentColor}".`);
    }
  }

  if (typeof brandSource.logoSrc === 'string' && brandSource.logoSrc.trim()) {
    const safeLogo = sanitizeBrandLogoSrc(brandSource.logoSrc);
    if (safeLogo) {
      brand.logoSrc = safeLogo.src;
      if (safeLogo.modified) {
        warnings.push('Sanitized unsafe markup inside SVG brand logo.');
      }
    } else {
      warnings.push('Ignored unsafe logoSrc (only https:// or image data: URIs are allowed).');
    }
  }

  if (typeof brandSource.footerText === 'string' && brandSource.footerText.trim()) {
    brand.footerText = brandSource.footerText.trim().slice(0, 240);
  }

  if (typeof brandSource.hideAttribution === 'boolean' && brandSource.hideAttribution) {
    brand.hideAttribution = true;
  }

  if (typeof brandSource.ctaLabel === 'string' && brandSource.ctaLabel.trim()) {
    brand.ctaLabel = brandSource.ctaLabel.trim().slice(0, 80);
  }

  if (typeof brandSource.ctaUrl === 'string' && brandSource.ctaUrl.trim()) {
    const candidate = brandSource.ctaUrl.trim();
    if (isSafeHref(candidate)) {
      brand.ctaUrl = candidate;
    } else {
      warnings.push('Ignored unsafe ctaUrl (must start with https://, http://, mailto:, or #).');
    }
  }

  const cleanVars = sanitizeRunbookVariablesMap(obj.variables);
  const variables = Object.keys(cleanVars).length > 0 ? cleanVars : undefined;

  const hasAnyBrandValue =
    Object.keys(brand).length > 0 || theme !== undefined || variables !== undefined;
  if (!hasAnyBrandValue) {
    return {
      valid: false,
      errors: [
        'No valid brand properties found in file (expected accentColor, logoSrc, footerText, ctaLabel, ctaUrl, theme, or variables).',
      ],
      warnings,
    };
  }

  return {
    valid: true,
    kit: { name, brand, theme, ...(variables ? { variables } : {}) },
    errors,
    warnings,
  };
}
