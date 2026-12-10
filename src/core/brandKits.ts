import { sanitizeRunbookVariablesMap } from './runbookVars.js';
import type { GuideBrand, GuideThemeId } from './schema.js';
export {
  STEPGUIDE_KIT_FILE_TYPE,
  STEPGUIDE_KIT_SCHEMA_VERSION,
  type StepGuideBrandKitFile,
  type ValidatedBrandKitImport,
  serializeBrandKitFile,
  validateBrandKitImport,
} from './styleImport.js';

export interface SavedBrandKit {
  id: string;
  name: string;
  brand: GuideBrand;
  theme?: GuideThemeId;
  variables?: Record<string, string>;
  updatedAt: string;
}

const BRAND_KITS_STORAGE_KEY = 'step-guide-studio:brand-kits-v1';

export function loadSavedBrandKits(): SavedBrandKit[] {
  try {
    const raw = localStorage.getItem(BRAND_KITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedBrandKit =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SavedBrandKit).id === 'string' &&
        typeof (item as SavedBrandKit).name === 'string' &&
        typeof (item as SavedBrandKit).brand === 'object' &&
        (item as SavedBrandKit).brand !== null
    );
  } catch {
    return [];
  }
}

export function saveBrandKit(
  name: string,
  brand: GuideBrand,
  existingList?: readonly SavedBrandKit[],
  options?: { theme?: GuideThemeId; variables?: Readonly<Record<string, string>> }
): SavedBrandKit[] {
  const trimmedName = name.trim();
  const existing = existingList ? [...existingList] : loadSavedBrandKits();
  if (!trimmedName) return existing;
  const id = `kit-${trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || Date.now().toString(36)}`;
  const cleanVars = sanitizeRunbookVariablesMap(options?.variables);
  const entry: SavedBrandKit = {
    id,
    name: trimmedName,
    brand: structuredClone(brand),
    ...(options?.theme ? { theme: options.theme } : {}),
    ...(Object.keys(cleanVars).length > 0 ? { variables: cleanVars } : {}),
    updatedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing.filter(k => k.id !== id)].slice(0, 20);
  try {
    localStorage.setItem(BRAND_KITS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteBrandKit(
  id: string,
  existingList?: readonly SavedBrandKit[]
): SavedBrandKit[] {
  const existing = existingList ? [...existingList] : loadSavedBrandKits();
  const next = existing.filter(k => k.id !== id);
  try {
    localStorage.setItem(BRAND_KITS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
