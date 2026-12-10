/**
 * Reusable Redaction Masks for Step Guide Studio Pro.
 *
 * Lets IT/MSP/compliance teams save recurring normalized 0..10000 redaction regions
 * (e.g. "Browser Header + Left Tenant Sidebar") and batch-apply them across every
 * screenshot step in a guide with 1 click.
 */

import {
  type RedactionAnnotation,
  type RedactionMode,
  type StepGuideV1,
  type StepItem,
  canonicalizeStepGuide,
  clampCoord,
  nextAnnotationId,
} from './schema.js';

export interface RedactionMaskRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  mode: RedactionMode;
  strength: number;
  label?: string;
}

export interface SavedRedactionMask {
  id: string;
  name: string;
  regions: RedactionMaskRegion[];
  updatedAt: string;
  builtIn?: boolean;
}

const REDACTION_MASKS_STORAGE_KEY = 'step-guide-studio:redaction-masks-v1';

export const BUILT_IN_REDACTION_MASKS: readonly SavedRedactionMask[] = [
  {
    id: 'builtin-browser-header',
    name: 'Browser Top Bar',
    regions: [
      {
        x: 0,
        y: 0,
        w: 10000,
        h: 800,
        mode: 'pixelate',
        strength: 6,
        label: 'Browser chrome',
      },
    ],
    updatedAt: '2026-12-09T00:00:00.000Z',
    builtIn: true,
  },
  {
    id: 'builtin-tenant-sidebar',
    name: 'Left Tenant Sidebar',
    regions: [
      {
        x: 0,
        y: 800,
        w: 1850,
        h: 9200,
        mode: 'pixelate',
        strength: 6,
        label: 'Tenant sidebar',
      },
    ],
    updatedAt: '2026-12-09T00:00:00.000Z',
    builtIn: true,
  },
];

function sanitizeMaskRegion(raw: unknown): RedactionMaskRegion | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const x = clampCoord(Number(r.x));
  const y = clampCoord(Number(r.y));
  const w = Math.max(50, clampCoord(Number(r.w)));
  const h = Math.max(50, clampCoord(Number(r.h)));
  const mode: RedactionMode =
    r.mode === 'solid' || r.mode === 'blur' || r.mode === 'pixelate' ? r.mode : 'pixelate';
  const strength = Math.max(1, Math.min(10, Math.round(Number(r.strength) || 6)));
  const label = typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 80) : undefined;
  return { x, y, w, h, mode, strength, ...(label ? { label } : {}) };
}

export function extractMaskRegionsFromStep(step: StepItem): RedactionMaskRegion[] {
  return step.annotations
    .filter((a): a is RedactionAnnotation => a.type === 'redaction')
    .map(a => ({
      x: clampCoord(a.x),
      y: clampCoord(a.y),
      w: Math.max(50, clampCoord(a.w)),
      h: Math.max(50, clampCoord(a.h)),
      mode: a.mode,
      strength: Math.max(1, Math.min(10, Math.round(a.strength ?? 6))),
    }));
}

export function loadSavedRedactionMasks(): SavedRedactionMask[] {
  try {
    const raw = localStorage.getItem(REDACTION_MASKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: SavedRedactionMask[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.id !== 'string' || typeof rec.name !== 'string' || !Array.isArray(rec.regions)) {
        continue;
      }
      const regions = rec.regions
        .map(sanitizeMaskRegion)
        .filter((r): r is RedactionMaskRegion => r !== null);
      if (regions.length === 0) continue;
      out.push({
        id: rec.id,
        name: rec.name.trim().slice(0, 80) || 'Redaction Mask',
        regions,
        updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function saveRedactionMask(
  name: string,
  regions: readonly RedactionMaskRegion[],
  existingList?: readonly SavedRedactionMask[]
): SavedRedactionMask[] {
  const trimmedName = name.trim().slice(0, 80);
  const existing = existingList ? [...existingList] : loadSavedRedactionMasks();
  const cleanRegions = regions
    .map(sanitizeMaskRegion)
    .filter((r): r is RedactionMaskRegion => r !== null);
  if (!trimmedName || cleanRegions.length === 0) return existing;

  const slug = trimmedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const id = `mask-${slug || Date.now().toString(36)}`;
  const entry: SavedRedactionMask = {
    id,
    name: trimmedName,
    regions: cleanRegions,
    updatedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing.filter(m => m.id !== id)].slice(0, 20);
  try {
    localStorage.setItem(REDACTION_MASKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteRedactionMask(
  id: string,
  existingList?: readonly SavedRedactionMask[]
): SavedRedactionMask[] {
  const existing = existingList ? [...existingList] : loadSavedRedactionMasks();
  const next = existing.filter(m => m.id !== id);
  try {
    localStorage.setItem(REDACTION_MASKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function isSameRegion(a: RedactionAnnotation, b: RedactionMaskRegion): boolean {
  return (
    Math.abs(a.x - b.x) <= 10 &&
    Math.abs(a.y - b.y) <= 10 &&
    Math.abs(a.w - b.w) <= 10 &&
    Math.abs(a.h - b.h) <= 10
  );
}

/**
 * Applies a SavedRedactionMask across every screenshot step in a guide.
 * Idempotent: skips regions that already match an existing redaction box on a step.
 */
export function applyRedactionMaskToGuide(
  guide: StepGuideV1,
  mask: SavedRedactionMask
): { guide: StepGuideV1; stepsUpdated: number; regionsAdded: number } {
  if (mask.regions.length === 0) {
    return { guide, stepsUpdated: 0, regionsAdded: 0 };
  }

  let stepsUpdated = 0;
  let regionsAdded = 0;

  const nextSteps = guide.steps.map(step => {
    if (!step.media?.src) return step;

    const existingRedactions = step.annotations.filter(
      (a): a is RedactionAnnotation => a.type === 'redaction'
    );
    const nextAnnotations = [...step.annotations];
    let addedOnStep = 0;

    for (const region of mask.regions) {
      if (existingRedactions.some(ex => isSameRegion(ex, region))) {
        continue;
      }
      const newRedaction: RedactionAnnotation = {
        id: nextAnnotationId(nextAnnotations, 'rd'),
        type: 'redaction',
        x: clampCoord(region.x),
        y: clampCoord(region.y),
        w: Math.max(50, clampCoord(region.w)),
        h: Math.max(50, clampCoord(region.h)),
        mode: region.mode,
        strength: region.strength,
      };
      nextAnnotations.push(newRedaction);
      addedOnStep += 1;
    }

    if (addedOnStep === 0) return step;

    stepsUpdated += 1;
    regionsAdded += addedOnStep;
    return {
      ...step,
      media: {
        ...step.media,
        redactionsBaked: false,
      },
      annotations: nextAnnotations,
    };
  });

  if (regionsAdded === 0) {
    return { guide, stepsUpdated: 0, regionsAdded: 0 };
  }

  return {
    guide: canonicalizeStepGuide({ ...guide, steps: nextSteps }),
    stepsUpdated,
    regionsAdded,
  };
}
