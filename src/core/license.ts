/**
 * Zero-backend, 100% offline Ed25519 license verification for Step Guide Studio Pro.
 *
 * Key format:
 *   SGS1.<base64url(JSON payload)>.<base64url(64-byte Ed25519 signature)>
 *
 * Verification uses standard Web Crypto (`crypto.subtle`) which runs natively in
 * modern browsers and Node 22+ with zero external dependencies and zero network calls.
 */

export type ProLicenseTier = 'pro' | 'team' | 'site';

export interface ProLicensePayload {
  v: 1;
  id: string;
  tier: ProLicenseTier;
  seats: number;
  holder?: string;
  issuedAt: string;
  updatesUntil?: string;
}

export interface LicenseVerificationResult {
  valid: boolean;
  payload?: ProLicensePayload;
  reason?: string;
}

export const PRO_CHECKOUT_URL =
  'https://buy.polar.sh/polar_cl_LtPQ6pPd9dYTcYR3AyV1t1vgAXmpgu54fc7DT1Laaz1';
export const POLAR_ORGANIZATION_ID = '9c59b4d6-f22f-4a84-ab7b-11d1d6a61d16';
export const POLAR_VALIDATE_URL =
  'https://api.polar.sh/v1/customer-portal/license-keys/validate';
export const POLAR_LICENSE_PREFIX = 'SGS-';
export const LICENSE_STORAGE_KEY = 'step-guide-studio:pro-license-v1';
export const LICENSE_CACHE_STORAGE_KEY = 'step-guide-studio:pro-license-cache-v1';
export const LICENSE_PREFIX = 'SGS1';

/**
 * Embedded Ed25519 SPKI public key (Base64 DER, 44 bytes).
 * Replace with your production public key generated via:
 *   node scripts/mint-license.mjs --init-keys
 * Keep the corresponding private key strictly offline and never commit it to Git.
 */
export const STUDIO_PUBLIC_KEY_SPKI_B64 =
  'MCowBQYDK2VwAyEAuV3J9hW9b2lS8k1q4mX7zR0pC6vN2tY8fL3dH5wK1eA=';

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function isValidPayload(raw: unknown): raw is ProLicensePayload {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const rec = raw as Record<string, unknown>;
  if (rec.v !== 1) return false;
  if (typeof rec.id !== 'string' || rec.id.trim().length < 3) return false;
  if (rec.tier !== 'pro' && rec.tier !== 'team' && rec.tier !== 'site') return false;
  if (typeof rec.seats !== 'number' || !Number.isInteger(rec.seats) || rec.seats < 1) {
    return false;
  }
  if (typeof rec.issuedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(rec.issuedAt)) {
    return false;
  }
  if (rec.holder !== undefined && typeof rec.holder !== 'string') return false;
  if (rec.updatesUntil !== undefined && typeof rec.updatesUntil !== 'string') return false;
  return true;
}

/**
 * Verifies an offline Ed25519-signed Step Guide Studio Pro license key.
 */
export async function verifyProLicenseKey(
  rawKey: string,
  publicKeySpkiB64: string = STUDIO_PUBLIC_KEY_SPKI_B64
): Promise<LicenseVerificationResult> {
  const trimmed = rawKey.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return { valid: false, reason: 'Enter a license key starting with SGS1.' };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) {
    return {
      valid: false,
      reason: 'Invalid key format. Expected SGS1.<payload>.<signature>.',
    };
  }

  const [, payloadB64Url, sigB64Url] = parts;
  if (!payloadB64Url || !sigB64Url) {
    return { valid: false, reason: 'License key is incomplete.' };
  }

  let payloadBytes: Uint8Array;
  let sigBytes: Uint8Array;
  try {
    payloadBytes = base64UrlToBytes(payloadB64Url);
    sigBytes = base64UrlToBytes(sigB64Url);
  } catch {
    return { valid: false, reason: 'License key contains invalid base64url encoding.' };
  }

  if (sigBytes.byteLength !== 64) {
    return { valid: false, reason: 'Invalid Ed25519 signature length.' };
  }

  let parsed: unknown;
  try {
    const jsonText = new TextDecoder().decode(payloadBytes);
    parsed = JSON.parse(jsonText) as unknown;
  } catch {
    return { valid: false, reason: 'License payload is not valid JSON.' };
  }

  if (!isValidPayload(parsed)) {
    return { valid: false, reason: 'License payload is missing required fields.' };
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return {
      valid: false,
      reason: 'Web Crypto API is unavailable in this environment.',
    };
  }

  try {
    const pubKeyBytes = base64ToBytes(publicKeySpkiB64);
    const cryptoKey = await subtle.importKey(
      'spki',
      toArrayBuffer(pubKeyBytes),
      { name: 'Ed25519' },
      false,
      ['verify']
    );

    const signingInput = new TextEncoder().encode(`${LICENSE_PREFIX}.${payloadB64Url}`);
    const ok = await subtle.verify(
      { name: 'Ed25519' },
      cryptoKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(signingInput)
    );
    if (!ok) {
      return { valid: false, reason: 'License signature check failed.' };
    }
    return { valid: true, payload: parsed };
  } catch (err) {
    return {
      valid: false,
      reason: `Signature verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function loadStoredLicenseKey(): string | null {
  try {
    const val = localStorage.getItem(LICENSE_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveStoredLicenseKey(key: string): void {
  try {
    localStorage.setItem(LICENSE_STORAGE_KEY, key.trim());
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function clearStoredLicenseKey(): void {
  try {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
    localStorage.removeItem(LICENSE_CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

interface CachedLicenseEntry {
  key: string;
  payload: ProLicensePayload;
}

export function loadStoredLicensePayload(expectedKey?: string | null): ProLicensePayload | null {
  try {
    const raw = localStorage.getItem(LICENSE_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedLicenseEntry>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.key !== 'string' ||
      !isValidPayload(parsed.payload)
    ) {
      return null;
    }
    if (expectedKey && parsed.key !== expectedKey.trim()) {
      return null;
    }
    return parsed.payload;
  } catch {
    return null;
  }
}

export function saveStoredLicensePayload(key: string, payload: ProLicensePayload): void {
  try {
    const entry: CachedLicenseEntry = { key: key.trim(), payload };
    localStorage.setItem(LICENSE_CACHE_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

interface PolarValidateResponse {
  id?: string;
  key?: string;
  display_key?: string;
  status?: string;
  limit_activations?: number | null;
  expires_at?: string | null;
  created_at?: string;
  customer?: {
    email?: string | null;
    name?: string | null;
  } | null;
  detail?: string | Array<{ msg?: string }>;
}

/**
 * Validates a Polar-issued license key (SGS-...) once against Polar's public
 * customer-portal validation endpoint. Callers cache the resulting payload
 * locally so Pro continues working 100% offline afterwards.
 */
export async function validatePolarLicenseKey(
  rawKey: string,
  fetchFn: typeof fetch = globalThis.fetch,
  organizationId: string = POLAR_ORGANIZATION_ID
): Promise<LicenseVerificationResult> {
  const trimmed = rawKey.trim().replace(/\s+/g, '');
  if (!trimmed.startsWith(POLAR_LICENSE_PREFIX) || trimmed.length < 8) {
    return { valid: false, reason: 'Invalid Polar license key format.' };
  }
  if (typeof fetchFn !== 'function') {
    return { valid: false, reason: 'Network fetch is unavailable to validate license key.' };
  }

  try {
    const response = await fetchFn(POLAR_VALIDATE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        key: trimmed,
        organization_id: organizationId,
      }),
    });

    const data = (await response.json().catch(() => null)) as PolarValidateResponse | null;
    if (!response.ok || !data) {
      const detail =
        typeof data?.detail === 'string'
          ? data.detail
          : Array.isArray(data?.detail)
            ? data.detail.map(d => d.msg).filter(Boolean).join('; ')
            : '';
      return {
        valid: false,
        reason: detail || `License key could not be validated (HTTP ${response.status}).`,
      };
    }

    if (data.status !== 'granted') {
      return {
        valid: false,
        reason: `License key is ${data.status ?? 'inactive'}.`,
      };
    }

    if (data.expires_at) {
      const expiresMs = Date.parse(data.expires_at);
      if (!Number.isNaN(expiresMs) && expiresMs < Date.now()) {
        return { valid: false, reason: 'This license key has expired.' };
      }
    }

    const holder =
      (typeof data.customer?.name === 'string' && data.customer.name.trim()) ||
      (typeof data.customer?.email === 'string' && data.customer.email.trim()) ||
      undefined;
    const issuedAt =
      typeof data.created_at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(data.created_at)
        ? data.created_at.slice(0, 10)
        : new Date().toISOString().slice(0, 10);
    const seats =
      typeof data.limit_activations === 'number' && data.limit_activations > 0
        ? data.limit_activations
        : 5;

    return {
      valid: true,
      payload: {
        v: 1,
        id: data.display_key || trimmed,
        tier: 'pro',
        seats,
        holder,
        issuedAt,
      },
    };
  } catch (err) {
    return {
      valid: false,
      reason: `Could not reach Polar to validate key: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export interface ActivateLicenseOptions {
  publicKeySpkiB64?: string;
  validatePolar?: (key: string) => Promise<LicenseVerificationResult>;
}

/**
 * Verifies either an offline Ed25519 key (SGS1...) or a Polar license key (SGS-...).
 */
export async function activateProLicenseKey(
  rawKey: string,
  options?: ActivateLicenseOptions
): Promise<LicenseVerificationResult> {
  const trimmed = rawKey.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return {
      valid: false,
      reason: 'Enter a Polar license key (SGS-...) or offline key (SGS1....).',
    };
  }
  if (trimmed.startsWith(`${LICENSE_PREFIX}.`)) {
    return verifyProLicenseKey(trimmed, options?.publicKeySpkiB64);
  }
  if (trimmed.startsWith(POLAR_LICENSE_PREFIX)) {
    return options?.validatePolar
      ? options.validatePolar(trimmed)
      : validatePolarLicenseKey(trimmed);
  }
  return {
    valid: false,
    reason: 'Invalid key format. Enter a Polar key (SGS-...) or offline key (SGS1....).',
  };
}

export function formatLicenseTierLabel(tier: ProLicenseTier): string {
  switch (tier) {
    case 'team':
      return 'Pro Team';
    case 'site':
      return 'Site License';
    case 'pro':
    default:
      return 'Pro Solo';
  }
}
