import type { GuideThemeId, StepGuideV1 } from '../core/schema.js';
import { validateStepGuide } from '../core/validate.js';

const DB_NAME = 'step-guide-studio-db';
const DB_VERSION = 2;
const STORE_NAME = 'workspaces';
const LIBRARY_STORE = 'guides';
const ACTIVE_KEY = 'active-guide-v1';
const FALLBACK_LS_KEY = 'step-guide-studio:active-guide-v1';
const FALLBACK_LIB_KEY = 'step-guide-studio:library-v1';

export interface SavedGuideSummary {
  id: string;
  title: string;
  updatedAt: string;
  stepCount: number;
  theme: GuideThemeId;
}

interface StoredGuideRecord extends SavedGuideSummary {
  json: string;
}

function buildRecord(guide: StepGuideV1): StoredGuideRecord {
  return {
    id: guide.id,
    title: guide.title || 'Untitled Step Guide',
    updatedAt: guide.updatedAt || new Date().toISOString(),
    stepCount: guide.steps.length,
    theme: guide.theme,
    json: JSON.stringify(guide),
  };
}

function toSummary(rec: StoredGuideRecord): SavedGuideSummary {
  return {
    id: rec.id,
    title: rec.title,
    updatedAt: rec.updatedAt,
    stepCount: rec.stepCount,
    theme: rec.theme,
  };
}

function sortSummaries(items: SavedGuideSummary[]): SavedGuideSummary[] {
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function readFallbackLibrary(): Record<string, StoredGuideRecord> {
  try {
    const raw = localStorage.getItem(FALLBACK_LIB_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, StoredGuideRecord>;
    }
  } catch {
    // Ignore storage parse/access errors
  }
  return {};
}

function writeFallbackLibrary(lib: Record<string, StoredGuideRecord>): void {
  try {
    localStorage.setItem(FALLBACK_LIB_KEY, JSON.stringify(lib));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(LIBRARY_STORE)) {
        db.createObjectStore(LIBRARY_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function parseValidatedGuide(raw: string | null): StepGuideV1 | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    const validated = validateStepGuide(parsed, { fix: true });
    return validated.guide ?? null;
  } catch {
    return null;
  }
}

/**
 * Persists a guide into the multi-guide local library using compact JSON.
 */
export async function saveGuideToLibrary(guide: StepGuideV1): Promise<void> {
  const record = buildRecord(guide);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LIBRARY_STORE, 'readwrite');
      tx.objectStore(LIBRARY_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB library write failed'));
    });
    db.close();
  } catch {
    const lib = readFallbackLibrary();
    lib[record.id] = record;
    writeFallbackLibrary(lib);
  }
}

/**
 * Saves the active workspace guide and keeps its entry in the local library up to date.
 */
export async function saveActiveGuideLocally(guide: StepGuideV1): Promise<void> {
  const record = buildRecord(guide);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, LIBRARY_STORE], 'readwrite');
      tx.objectStore(STORE_NAME).put(record.json, ACTIVE_KEY);
      tx.objectStore(LIBRARY_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    try {
      localStorage.setItem(FALLBACK_LS_KEY, record.json);
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
    const lib = readFallbackLibrary();
    lib[record.id] = record;
    writeFallbackLibrary(lib);
  }
}

export async function loadActiveGuideLocally(): Promise<StepGuideV1 | null> {
  let raw: string | null = null;
  try {
    const db = await openDb();
    raw = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
    db.close();
  } catch {
    try {
      raw = localStorage.getItem(FALLBACK_LS_KEY);
    } catch {
      raw = null;
    }
  }

  return parseValidatedGuide(raw);
}

/**
 * Lists all locally saved guides ordered by most recently updated.
 */
export async function listSavedGuides(): Promise<SavedGuideSummary[]> {
  try {
    const db = await openDb();
    const records = await new Promise<StoredGuideRecord[]>((resolve, reject) => {
      const tx = db.transaction(LIBRARY_STORE, 'readonly');
      const req = tx.objectStore(LIBRARY_STORE).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as StoredGuideRecord[]) : []);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB library read failed'));
    });
    db.close();
    return sortSummaries(
      records
        .filter(r => r && typeof r.id === 'string' && typeof r.json === 'string')
        .map(toSummary)
    );
  } catch {
    const lib = readFallbackLibrary();
    return sortSummaries(
      Object.values(lib)
        .filter(r => r && typeof r.id === 'string' && typeof r.json === 'string')
        .map(toSummary)
    );
  }
}

/**
 * Loads a specific guide from the local multi-guide library by ID.
 */
export async function loadSavedGuide(id: string): Promise<StepGuideV1 | null> {
  let record: StoredGuideRecord | null = null;
  try {
    const db = await openDb();
    record = await new Promise<StoredGuideRecord | null>((resolve, reject) => {
      const tx = db.transaction(LIBRARY_STORE, 'readonly');
      const req = tx.objectStore(LIBRARY_STORE).get(id);
      req.onsuccess = () =>
        resolve(req.result && typeof req.result === 'object' ? (req.result as StoredGuideRecord) : null);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB guide load failed'));
    });
    db.close();
  } catch {
    const lib = readFallbackLibrary();
    record = lib[id] ?? null;
  }

  return parseValidatedGuide(record?.json ?? null);
}

/**
 * Removes a guide from the local multi-guide library by ID.
 */
export async function deleteSavedGuide(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LIBRARY_STORE, 'readwrite');
      tx.objectStore(LIBRARY_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB guide delete failed'));
    });
    db.close();
  } catch {
    const lib = readFallbackLibrary();
    delete lib[id];
    writeFallbackLibrary(lib);
  }
}

/**
 * Normalizes GitHub blob URLs to raw.githubusercontent.com so ?src= links work seamlessly.
 */
export function normalizeRemoteGuideUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const ghMatch = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/.exec(
    trimmed
  );
  if (ghMatch && ghMatch[1] && ghMatch[2] && ghMatch[3] && ghMatch[4]) {
    return `https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}/${ghMatch[3]}/${ghMatch[4]}`;
  }
  return trimmed;
}

export async function fetchRemoteStepGuide(rawUrl: string): Promise<StepGuideV1> {
  const normalized = normalizeRemoteGuideUrl(rawUrl);
  const parsedUrl = new URL(normalized);
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('Only HTTP(S) URLs are supported for remote .stepguide loading.');
  }

  const response = await fetch(normalized, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Could not fetch guide (HTTP ${response.status}).`);
  }
  const json = (await response.json()) as unknown;
  const validated = validateStepGuide(json, { fix: true });
  if (!validated.guide) {
    throw new Error('Remote file is not a valid .stepguide v1 document.');
  }
  return validated.guide;
}
