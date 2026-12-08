#!/usr/bin/env node
/**
 * Offline Ed25519 keypair generator and Step Guide Studio Pro license minter.
 *
 * Usage:
 *   # 1. Generate a production keypair (save private key outside Git!)
 *   node scripts/mint-license.mjs --init-keys
 *
 *   # 2. Mint a signed offline license key using your private PKCS8 key
 *   node scripts/mint-license.mjs \
 *     --private-key-file ~/.secrets/sgs-ed25519-private.pem \
 *     --tier pro --seats 1 --holder "Jane Doe"
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import { parseArgs } from 'node:util';

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

const { values } = parseArgs({
  options: {
    'init-keys': { type: 'boolean', default: false },
    'private-key-file': { type: 'string' },
    tier: { type: 'string', default: 'pro' },
    seats: { type: 'string', default: '1' },
    holder: { type: 'string' },
    id: { type: 'string' },
    'updates-until': { type: 'string' },
  },
});

if (values['init-keys']) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const pkcs8Pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  console.log('=== PUBLIC KEY (paste into STUDIO_PUBLIC_KEY_SPKI_B64 in src/core/license.ts) ===');
  console.log(Buffer.from(spkiDer).toString('base64'));
  console.log('');
  console.log('=== PRIVATE KEY (save strictly offline / in Cloudflare Worker secret; NEVER commit) ===');
  console.log(pkcs8Pem);
  process.exit(0);
}

const privPath = values['private-key-file'];
if (!privPath) {
  console.error('Missing --private-key-file <path-to-pkcs8.pem> (or pass --init-keys).');
  process.exit(1);
}

const tier = values.tier;
if (tier !== 'pro' && tier !== 'team' && tier !== 'site') {
  console.error('Invalid --tier. Expected pro, team, or site.');
  process.exit(1);
}

const seats = Number.parseInt(values.seats ?? '1', 10);
if (!Number.isInteger(seats) || seats < 1) {
  console.error('Invalid --seats. Expected positive integer.');
  process.exit(1);
}

const issuedAt = new Date().toISOString().slice(0, 10);
const nextYear = new Date();
nextYear.setUTCFullYear(nextYear.getUTCFullYear() + 1);
const updatesUntil = values['updates-until'] || nextYear.toISOString().slice(0, 10);

const payload = {
  v: 1,
  id: values.id || `lic_${crypto.randomBytes(6).toString('hex')}`,
  tier,
  seats,
  ...(values.holder ? { holder: values.holder } : {}),
  issuedAt,
  updatesUntil,
};

const privateKeyPem = fs.readFileSync(privPath, 'utf8');
const privateKey = crypto.createPrivateKey(privateKeyPem);
const payloadB64Url = toBase64Url(JSON.stringify(payload));
const signingInput = Buffer.from(`SGS1.${payloadB64Url}`, 'utf8');
const signature = crypto.sign(null, signingInput, privateKey);
const licenseKey = `SGS1.${payloadB64Url}.${toBase64Url(signature)}`;

console.log(licenseKey);
