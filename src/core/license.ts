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

export const PRO_CHECKOUT_URL = 'https://stepguide.studio';
export const LICENSE_STORAGE_KEY = 'step-guide-studio:pro-license-v1';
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
  } catch {
    // Ignore storage restrictions
  }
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
