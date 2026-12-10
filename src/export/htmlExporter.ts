import {
  type RedactionAnnotation,
  type StepGuideV1,
  type StepItem,
  type ViewMode,
  canonicalizeStepGuide,
} from '../core/schema.js';
import { GUIDE_THEMES, serializeThemeCssBlock } from '../core/themes.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { bakeAndCompressImageDataUrl, type BakeImageOptions } from '../media/redactBaker.js';
import { stripRedactionAnnotations } from '../media/redactPixels.js';

export class UnbakedRedactionError extends Error {
  readonly stepIds: readonly string[];

  constructor(stepIds: readonly string[]) {
    super(
      `Cannot export guide with unbaked redactions on step(s): ${stepIds.join(', ')}. Bake redactions into image pixels before exporting.`
    );
    this.name = 'UnbakedRedactionError';
    this.stepIds = stepIds;
  }
}

export interface HtmlExportOptions {
  viewerJs: string;
  viewerCss: string;
  defaultViewMode?: ViewMode;
  allowUnbakedRedactions?: boolean;
  watermarkText?: string;
}

export function findUnbakedRedactionStepIds(guide: StepGuideV1): string[] {
  const ids: string[] = [];
  for (const step of guide.steps) {
    const hasRedactions = step.annotations.some(a => a.type === 'redaction');
    if (hasRedactions && !step.media?.redactionsBaked) {
      ids.push(step.id);
    }
  }
  return ids;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely escapes JSON so it can never break out of a <script type="application/json"> tag.
 */
export function escapeJsonForScriptTag(jsonString: string): string {
  return jsonString
    .replace(/<\/script/gi, '<\\/script')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeInlineScript(jsSource: string): string {
  return jsSource.replace(/<\/script/gi, '<\\/script');
}

function sanitizeGuideForExport(guide: StepGuideV1, defaultViewMode?: ViewMode): StepGuideV1 {
  const canonical = canonicalizeStepGuide({
    ...guide,
    defaultViewMode: defaultViewMode ?? guide.defaultViewMode,
    steps: guide.steps.map(step => {
      const sanitizedStep: StepItem = {
        ...step,
        annotations: step.annotations.filter(a => a.type !== 'redaction'),
      };
      if (sanitizedStep.diagramSvg) {
        sanitizedStep.diagramSvg = sanitizeSvgMarkup(sanitizedStep.diagramSvg).svg;
      }
      return sanitizedStep;
    }),
  });
  return canonical;
}

/**
 * Browser-side helper that destructively bakes every redaction rectangle and
 * downscales/WebP-compresses all image steps prior to HTML/Markdown export.
 */
export async function prepareBakedGuideForExport(
  guide: StepGuideV1,
  options?: BakeImageOptions
): Promise<StepGuideV1> {
  const bakedSteps: StepItem[] = [];

  for (const step of guide.steps) {
    if (!step.media) {
      bakedSteps.push(step);
      continue;
    }

    const redactions = step.annotations.filter(
      (a): a is RedactionAnnotation => a.type === 'redaction'
    );

    const baked = await bakeAndCompressImageDataUrl(step.media.src, redactions, options);
    const updatedStep: StepItem = {
      ...step,
      media: {
        ...step.media,
        src: baked.dataUrl,
        mimeType: baked.mimeType,
        width: baked.width,
        height: baked.height,
        redactionsBaked: true,
      },
    };
    bakedSteps.push(stripRedactionAnnotations(updatedStep, baked.dataUrl));
  }

  return canonicalizeStepGuide({
    ...guide,
    steps: bakedSteps,
  });
}

/**
 * Generates a complete, self-contained, zero-network single-file Interactive HTML walkthrough.
 * Enforces that all redactions have already been destructively baked into pixels.
 */
export function exportGuideToInteractiveHtml(
  guide: StepGuideV1,
  options: HtmlExportOptions
): string {
  const unbaked = findUnbakedRedactionStepIds(guide);
  if (unbaked.length > 0 && !options.allowUnbakedRedactions) {
    throw new UnbakedRedactionError(unbaked);
  }

  const exportGuide = sanitizeGuideForExport(guide, options.defaultViewMode);
  const theme = GUIDE_THEMES[exportGuide.theme] ?? GUIDE_THEMES['paper-light'];
  const themeCss = serializeThemeCssBlock(
    exportGuide.theme,
    ':root',
    exportGuide.brand?.accentColor
  );
  const safeTitle = escapeHtmlText(exportGuide.title);
  const safeJson = escapeJsonForScriptTag(JSON.stringify(exportGuide));
  const safeViewerJs = escapeInlineScript(options.viewerJs);
  const safeViewerCss = options.viewerCss.replace(/<\/style/gi, '<\\/style');

  const safeWatermark = options.watermarkText?.trim()
    ? escapeHtmlText(options.watermarkText.trim().slice(0, 80))
    : '';
  const watermarkCss = safeWatermark
    ? `.sg-export-watermark-banner{position:sticky;top:0;z-index:999;text-align:center;padding:5px 12px;font:700 12px/1.3 system-ui,-apple-system,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#9a3412;background:#ffedd5;border-bottom:1px solid #fdba74;}@media print{.sg-export-watermark-banner{position:static;}}`
    : '';
  const watermarkBannerHtml = safeWatermark
    ? `  <div class="sg-export-watermark-banner" role="note">${safeWatermark}</div>`
    : '';

  const csp =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';";

  return [
    '<!DOCTYPE html>',
    `<html lang="en" data-sg-theme="${escapeHtmlText(exportGuide.theme)}">`,
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <meta http-equiv="Content-Security-Policy" content="${csp}">`,
    `  <meta name="color-scheme" content="${theme.colorScheme}">`,
    `  <title>${safeTitle} | Step Guide Studio</title>`,
    '  <style>',
    themeCss,
    safeViewerCss,
    watermarkCss,
    '  </style>',
    '</head>',
    '<body>',
    ...(watermarkBannerHtml ? [watermarkBannerHtml] : []),
    '  <noscript>',
    `    <div style="max-width:720px;margin:24px auto;padding:16px 20px;font-family:system-ui,sans-serif;border:1px solid #cbd5e1;border-radius:12px;background:#ffffff;color:#0f172a;"><strong>JavaScript is required for Interactive Tour mode.</strong> Enable JavaScript in your browser to step through ${safeTitle}.</div>`,
    '  </noscript>',
    '  <div id="app"></div>',
    `  <script type="application/json" id="stepguide-data">${safeJson}</script>`,
    `  <script>${safeViewerJs}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

export interface EncryptedGuideEnvelope {
  v: 1;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

export interface EncryptedHtmlExportOptions extends HtmlExportOptions {
  password: string;
  iterations?: number;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toExactBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function encryptGuidePayload(
  plaintextJson: string,
  password: string,
  iterations = 210000
): Promise<EncryptedGuideEnvelope> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is required for password-protected HTML export.');
  }
  const cleanPassword = password.trim();
  if (cleanPassword.length < 4) {
    throw new Error('Password must be at least 4 characters long.');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(cleanPassword),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  const aesKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const ciphertext = await subtle.encrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    aesKey,
    new TextEncoder().encode(plaintextJson)
  );

  return {
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptGuidePayload(
  envelope: EncryptedGuideEnvelope,
  password: string
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable.');
  }
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  const aesKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(salt),
      iterations: envelope.iter,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const plainBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    aesKey,
    toExactBuffer(ct)
  );
  return new TextDecoder().decode(plainBuf);
}

/**
 * Generates a password-protected, 100% offline single-file Interactive HTML walkthrough
 * encrypted with PBKDF2-SHA256 + AES-GCM-256 (Step Guide Studio Pro).
 */
export async function exportGuideToEncryptedHtml(
  guide: StepGuideV1,
  options: EncryptedHtmlExportOptions
): Promise<string> {
  const unbaked = findUnbakedRedactionStepIds(guide);
  if (unbaked.length > 0 && !options.allowUnbakedRedactions) {
    throw new UnbakedRedactionError(unbaked);
  }

  const exportGuide = sanitizeGuideForExport(guide, options.defaultViewMode);
  const theme = GUIDE_THEMES[exportGuide.theme] ?? GUIDE_THEMES['paper-light'];
  const themeCss = serializeThemeCssBlock(
    exportGuide.theme,
    ':root',
    exportGuide.brand?.accentColor
  );
  const envelope = await encryptGuidePayload(
    JSON.stringify(exportGuide),
    options.password,
    options.iterations ?? 210000
  );
  const safeEnvelopeJson = escapeJsonForScriptTag(JSON.stringify(envelope));
  const safeViewerJs = escapeInlineScript(options.viewerJs);
  const safeViewerCss = options.viewerCss.replace(/<\/style/gi, '<\\/style');
  const csp =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';";

  const unlockGateScript = `(function(){
  var form=document.getElementById('sg-unlock-form');
  var input=document.getElementById('sg-unlock-pw');
  var errEl=document.getElementById('sg-unlock-err');
  var btn=document.getElementById('sg-unlock-btn');
  var encEl=document.getElementById('stepguide-encrypted');
  if(!form||!input||!encEl)return;
  function b64ToBytes(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}
  form.addEventListener('submit',async function(e){
    e.preventDefault();
    var pw=input.value.trim();
    if(!pw){errEl.textContent='Enter the guide password.';return;}
    btn.disabled=true;btn.textContent='Decrypting locally...';errEl.textContent='';
    try{
      var env=JSON.parse(encEl.textContent||'{}');
      var km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),{name:'PBKDF2'},false,['deriveKey']);
      var key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64ToBytes(env.salt),iterations:env.iter,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['decrypt']);
      var plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64ToBytes(env.iv)},key,b64ToBytes(env.ct));
      var json=new TextDecoder().decode(plain);
      var dataScript=document.createElement('script');
      dataScript.type='application/json';
      dataScript.id='stepguide-data';
      dataScript.textContent=json;
      document.body.appendChild(dataScript);
      if(typeof window.__sgBootViewer==='function'){window.__sgBootViewer();}
    }catch(_err){
      errEl.textContent='Incorrect password. Please try again.';
      btn.disabled=false;btn.textContent='Unlock Guide';
      input.focus();input.select();
    }
  });
})();`;

  const safeWatermark = options.watermarkText?.trim()
    ? escapeHtmlText(options.watermarkText.trim().slice(0, 80))
    : '';
  const watermarkCss = safeWatermark
    ? `.sg-export-watermark-banner{position:sticky;top:0;z-index:999;text-align:center;padding:5px 12px;font:700 12px/1.3 system-ui,-apple-system,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#9a3412;background:#ffedd5;border-bottom:1px solid #fdba74;}@media print{.sg-export-watermark-banner{position:static;}}`
    : '';
  const watermarkBannerHtml = safeWatermark
    ? `  <div class="sg-export-watermark-banner" role="note">${safeWatermark}</div>`
    : '';

  return [
    '<!DOCTYPE html>',
    `<html lang="en" data-sg-theme="${escapeHtmlText(exportGuide.theme)}">`,
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <meta http-equiv="Content-Security-Policy" content="${csp}">`,
    `  <meta name="color-scheme" content="${theme.colorScheme}">`,
    '  <title>Protected Step Guide</title>',
    '  <style>',
    themeCss,
    safeViewerCss,
    watermarkCss,
    '  .sg-lock-shell{min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--sg-bg);color:var(--sg-text);font-family:system-ui,-apple-system,sans-serif;}',
    '  .sg-lock-card{width:100%;max-width:420px;background:var(--sg-surface);border:1px solid var(--sg-border);border-radius:16px;padding:24px;box-shadow:var(--sg-shadow);}',
    '  .sg-lock-title{margin:0 0 8px;font-size:1.2rem;}',
    '  .sg-lock-desc{margin:0 0 18px;font-size:0.88rem;color:var(--sg-text-muted);line-height:1.45;}',
    '  .sg-lock-input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid var(--sg-border);background:var(--sg-bg);color:var(--sg-text);font-size:0.95rem;margin-bottom:12px;}',
    '  .sg-lock-btn{width:100%;padding:10px 14px;border:none;border-radius:10px;background:var(--sg-accent);color:var(--sg-accent-contrast);font-weight:700;font-size:0.92rem;cursor:pointer;}',
    '  .sg-lock-err{min-height:1.2em;margin:10px 0 0;font-size:0.82rem;color:var(--sg-red);font-weight:600;}',
    '  </style>',
    '</head>',
    '<body>',
    ...(watermarkBannerHtml ? [watermarkBannerHtml] : []),
    '  <div id="app">',
    '    <main class="sg-lock-shell">',
    '      <section class="sg-lock-card" aria-labelledby="sg-lock-heading">',
    '        <h1 id="sg-lock-heading" class="sg-lock-title">Protected Step Guide</h1>',
    '        <p class="sg-lock-desc">This interactive walkthrough is encrypted with AES-GCM-256. Enter the password to decrypt it locally in your browser.</p>',
    '        <form id="sg-unlock-form">',
    '          <label for="sg-unlock-pw" class="visually-hidden">Password</label>',
    '          <input id="sg-unlock-pw" class="sg-lock-input" type="password" autocomplete="current-password" placeholder="Enter password" required />',
    '          <button id="sg-unlock-btn" class="sg-lock-btn" type="submit">Unlock Guide</button>',
    '          <p id="sg-unlock-err" class="sg-lock-err" role="alert"></p>',
    '        </form>',
    '      </section>',
    '    </main>',
    '  </div>',
    `  <script type="application/json" id="stepguide-encrypted">${safeEnvelopeJson}</script>`,
    `  <script>${safeViewerJs}</script>`,
    `  <script>${unlockGateScript}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
