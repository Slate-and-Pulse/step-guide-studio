import { type StepGuideV1, serializeStepGuide } from '../core/schema.js';
import { validateStepGuide } from '../core/validate.js';

const DB_NAME = 'step-guide-studio-db';
const DB_VERSION = 1;
const STORE_NAME = 'workspaces';
const ACTIVE_KEY = 'active-guide-v1';
const FALLBACK_LS_KEY = 'step-guide-studio:active-guide-v1';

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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveActiveGuideLocally(guide: StepGuideV1): Promise<void> {
  const json = serializeStepGuide(guide);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(json, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    try {
      localStorage.setItem(FALLBACK_LS_KEY, json);
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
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
