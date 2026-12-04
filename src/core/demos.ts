import { SCHEMA_VERSION, type StepGuideV1 } from './schema.js';

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function makeMockAdminDashboardSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#f8fafc"/>
  <rect x="0" y="0" width="240" height="720" fill="#0f172a"/>
  <text x="28" y="54" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="22" font-weight="700">Acme Admin</text>
  <rect x="16" y="88" width="208" height="44" rx="8" fill="#1e293b"/>
  <text x="36" y="116" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="16">Overview</text>
  <rect x="16" y="144" width="208" height="44" rx="8" fill="#1e293b"/>
  <text x="36" y="172" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="16">Team Members</text>
  <rect x="16" y="200" width="208" height="44" rx="8" fill="#2563eb"/>
  <text x="36" y="228" fill="#ffffff" font-family="system-ui, sans-serif" font-size="16" font-weight="600">Security &amp; 2FA</text>
  <rect x="16" y="256" width="208" height="44" rx="8" fill="#1e293b"/>
  <text x="36" y="284" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="16">Audit Logs</text>

  <rect x="280" y="36" width="960" height="72" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="312" y="80" fill="#0f172a" font-family="system-ui, sans-serif" font-size="24" font-weight="700">Workspace Overview</text>
  <rect x="970" y="54" width="240" height="36" rx="18" fill="#eff6ff" stroke="#bfdbfe"/>
  <text x="994" y="77" fill="#1d4ed8" font-family="system-ui, sans-serif" font-size="14">admin@acme-corp.internal</text>

  <rect x="280" y="136" width="300" height="160" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="308" y="176" fill="#64748b" font-family="system-ui, sans-serif" font-size="15">Active Seats</text>
  <text x="308" y="232" fill="#0f172a" font-family="system-ui, sans-serif" font-size="42" font-weight="700">48 / 50</text>

  <rect x="610" y="136" width="300" height="160" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="638" y="176" fill="#64748b" font-family="system-ui, sans-serif" font-size="15">2FA Coverage</text>
  <text x="638" y="232" fill="#d97706" font-family="system-ui, sans-serif" font-size="42" font-weight="700">81%</text>

  <rect x="940" y="136" width="300" height="160" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="968" y="176" fill="#64748b" font-family="system-ui, sans-serif" font-size="15">Open Alerts</text>
  <text x="968" y="232" fill="#059669" font-family="system-ui, sans-serif" font-size="42" font-weight="700">0</text>

  <rect x="280" y="330" width="960" height="330" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="312" y="376" fill="#0f172a" font-family="system-ui, sans-serif" font-size="20" font-weight="600">Recent Policy Activity</text>
  <line x1="312" y1="400" x2="1208" y2="400" stroke="#e2e8f0"/>
  <text x="312" y="446" fill="#334155" font-family="system-ui, sans-serif" font-size="16">SSO SAML certificate rotated by ops-bot</text>
  <text x="312" y="496" fill="#334155" font-family="system-ui, sans-serif" font-size="16">Hardware passkeys enabled for Engineering group</text>
  <text x="312" y="546" fill="#334155" font-family="system-ui, sans-serif" font-size="16">9 users still pending 2FA enrollment</text>
</svg>
`);
}

function makeMockSecurityPanelSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#f8fafc"/>
  <rect x="0" y="0" width="240" height="720" fill="#0f172a"/>
  <text x="28" y="54" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="22" font-weight="700">Acme Admin</text>
  <rect x="16" y="200" width="208" height="44" rx="8" fill="#2563eb"/>
  <text x="36" y="228" fill="#ffffff" font-family="system-ui, sans-serif" font-size="16" font-weight="600">Security &amp; 2FA</text>

  <rect x="280" y="44" width="960" height="624" rx="14" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  <text x="320" y="100" fill="#0f172a" font-family="system-ui, sans-serif" font-size="26" font-weight="700">Two-Factor Authentication Policy</text>
  <text x="320" y="134" fill="#64748b" font-family="system-ui, sans-serif" font-size="16">Require authenticator app or hardware passkey for every workspace member.</text>

  <rect x="320" y="176" width="880" height="92" rx="10" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="348" y="216" fill="#0f172a" font-family="system-ui, sans-serif" font-size="18" font-weight="600">Enforce 2FA for all members</text>
  <text x="348" y="246" fill="#64748b" font-family="system-ui, sans-serif" font-size="14">Members have a 7-day grace window before sign-in requires a second factor.</text>
  <rect x="1096" y="202" width="76" height="40" rx="20" fill="#2563eb"/>
  <circle cx="1152" cy="222" r="15" fill="#ffffff"/>

  <rect x="320" y="300" width="880" height="128" rx="10" fill="#fffbeb" stroke="#fde68a"/>
  <text x="348" y="338" fill="#92400e" font-family="system-ui, sans-serif" font-size="16" font-weight="600">Emergency Recovery Key (Confidential)</text>
  <rect x="348" y="356" width="460" height="44" rx="6" fill="#ffffff" stroke="#fcd34d"/>
  <text x="368" y="384" fill="#1e293b" font-family="monospace" font-size="18">ACME-9941-K8Q2-77PL-SECRET</text>

  <rect x="960" y="576" width="240" height="52" rx="10" fill="#059669"/>
  <text x="1016" y="608" fill="#ffffff" font-family="system-ui, sans-serif" font-size="17" font-weight="600">Save Security Policy</text>
</svg>
`);
}

function makeMockCheckoutErrorSvg(): string {
  return svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#0f172a"/>
  <rect x="48" y="40" width="1184" height="640" rx="14" fill="#1e293b" stroke="#334155" stroke-width="2"/>
  <text x="88" y="96" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="24" font-weight="700">Checkout - Payment Confirmation</text>

  <rect x="88" y="132" width="520" height="492" rx="10" fill="#0f172a" stroke="#334155"/>
  <text x="116" y="176" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="18" font-weight="600">Order #ORD-88412</text>
  <text x="116" y="218" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="15">Subtotal: $149.00</text>
  <text x="116" y="250" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="15">Coupon: SPRING20 (-$29.80)</text>
  <text x="116" y="294" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="20" font-weight="700">Total: $119.20</text>

  <rect x="116" y="346" width="464" height="64" rx="8" fill="#450a0a" stroke="#ef4444"/>
  <text x="136" y="384" fill="#fecaca" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Error 504: Gateway timeout after 5000ms (retry disabled)</text>

  <rect x="116" y="532" width="464" height="54" rx="8" fill="#3b82f6"/>
  <text x="278" y="565" fill="#ffffff" font-family="system-ui, sans-serif" font-size="17" font-weight="600">Complete Order</text>

  <rect x="644" y="132" width="548" height="492" rx="10" fill="#0b1120" stroke="#334155"/>
  <text x="672" y="174" fill="#93c5fd" font-family="monospace" font-size="15">DevTools Network Trace</text>
  <text x="672" y="222" fill="#86efac" font-family="monospace" font-size="14">POST /api/cart/validate       200 OK      42ms</text>
  <text x="672" y="262" fill="#86efac" font-family="monospace" font-size="14">POST /api/coupon/apply        200 OK      68ms</text>
  <rect x="664" y="284" width="508" height="40" rx="6" fill="#450a0a"/>
  <text x="672" y="310" fill="#fca5a5" font-family="monospace" font-size="14">POST /api/payments/authorize  504 ERROR 5012ms</text>
  <text x="672" y="362" fill="#cbd5e1" font-family="monospace" font-size="13">idempotency-key: missing (caused duplicate lock)</text>
</svg>
`);
}

function makeCheckoutFlowDiagramSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 260" role="img" aria-label="Checkout retry flow with idempotency key">
  <rect width="860" height="260" rx="14" fill="#0f172a"/>
  <rect x="34" y="88" width="180" height="84" rx="10" fill="#1e293b" stroke="#60a5fa" stroke-width="2"/>
  <text x="124" y="124" text-anchor="middle" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Browser Checkout</text>
  <text x="124" y="148" text-anchor="middle" fill="#94a3b8" font-family="monospace" font-size="12">Idempotency-Key</text>

  <line x1="214" y1="130" x2="322" y2="130" stroke="#60a5fa" stroke-width="2.5"/>
  <polygon points="322,124 334,130 322,136" fill="#60a5fa"/>

  <rect x="336" y="76" width="210" height="108" rx="10" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
  <text x="441" y="114" text-anchor="middle" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="15" font-weight="600">API Payments Proxy</text>
  <text x="441" y="140" text-anchor="middle" fill="#34d399" font-family="monospace" font-size="12">12s timeout + 1 retry</text>
  <text x="441" y="162" text-anchor="middle" fill="#94a3b8" font-family="monospace" font-size="12">deduped by key</text>

  <line x1="546" y1="130" x2="646" y2="130" stroke="#34d399" stroke-width="2.5"/>
  <polygon points="646,124 658,130 646,136" fill="#34d399"/>

  <rect x="660" y="88" width="166" height="84" rx="10" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/>
  <text x="743" y="124" text-anchor="middle" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="15" font-weight="600">Card Processor</text>
  <text x="743" y="148" text-anchor="middle" fill="#fde68a" font-family="monospace" font-size="12">200 Authorized</text>
</svg>`;
}

export const STARTER_DEMOS: readonly StepGuideV1[] = [
  {
    schemaVersion: SCHEMA_VERSION,
    id: 'demo-configure-2fa',
    title: 'Configure Workspace 2FA Policy',
    subtitle: 'Offline IT / MSP walkthrough with interactive hotspots and PII redaction.',
    author: 'IT Operations',
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
    theme: 'paper-light',
    frameStyle: 'browser',
    defaultViewMode: 'tour',
    steps: [
      {
        id: 'step-01',
        kind: 'image',
        title: 'Open Security & 2FA from the left navigation',
        bodyMarkdown:
          'Sign in to **Acme Admin** with an Owner account and select **Security & 2FA** in the sidebar. Notice how the admin email in the top-right is marked for destructive redaction on export.',
        media: {
          src: makeMockAdminDashboardSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Acme Admin workspace dashboard highlighting Security and 2FA sidebar link',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'hotspot',
            x: 1580,
            y: 3083,
            label: 'Click Security & 2FA',
            stepBadge: '1',
            advanceOnClick: true,
          },
          {
            id: 'ann-02',
            type: 'highlight',
            x: 125,
            y: 2778,
            w: 1625,
            h: 611,
            color: 'amber',
          },
          {
            id: 'ann-03',
            type: 'redaction',
            x: 7578,
            y: 750,
            w: 1875,
            h: 500,
            mode: 'pixelate',
            strength: 7,
          },
        ],
      },
      {
        id: 'step-02',
        kind: 'image',
        title: 'Enable 2FA enforcement and save the policy',
        bodyMarkdown:
          'Toggle **Enforce 2FA for all members** to On, store the recovery key in your password vault, and click **Save Security Policy**.',
        callout: {
          tone: 'warning',
          text: 'Never share raw emergency recovery keys in public SOPs. The key below is automatically redacted on export.',
        },
        media: {
          src: makeMockSecurityPanelSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Two-Factor Authentication policy settings with toggle and Save Security Policy button',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'arrow',
            x1: 7900,
            y1: 3080,
            x2: 8500,
            y2: 3080,
            color: 'amber',
          },
          {
            id: 'ann-02',
            type: 'redaction',
            x: 2718,
            y: 4944,
            w: 3594,
            h: 611,
            mode: 'solid',
            strength: 8,
          },
          {
            id: 'ann-03',
            type: 'hotspot',
            x: 7720,
            y: 8361,
            label: 'Save Security Policy',
            stepBadge: '2',
            advanceOnClick: true,
          },
        ],
      },
      {
        id: 'step-03',
        kind: 'note',
        title: 'Verify rollout with your team',
        bodyMarkdown: [
          'After saving, confirm these final checks:',
          '',
          '- [x] Admin recovery key stored in offline vault',
          '- [x] 7-day enrollment grace period announced in `#it-updates`',
          '- [ ] Export this guide as a single-file HTML walkthrough for employees',
        ].join('\n'),
        callout: {
          tone: 'tip',
          text: 'Switch to Scrollable Guide at the top right to print or save this SOP as a clean PDF.',
        },
        annotations: [],
      },
    ],
  },
  {
    schemaVersion: SCHEMA_VERSION,
    id: 'demo-checkout-bug',
    title: 'Reproduce & Fix Checkout 504 Timeout',
    subtitle: 'Mixed-media Human <-> AI bug report combining UI screenshot, CLI repro, and SVG flow.',
    author: 'QA + Coding Agent',
    createdAt: '2026-12-02T14:30:00.000Z',
    updatedAt: '2026-12-02T14:30:00.000Z',
    theme: 'midnight-slate',
    frameStyle: 'window',
    defaultViewMode: 'tour',
    steps: [
      {
        id: 'step-01',
        kind: 'image',
        title: 'Click Complete Order with coupon SPRING20 applied',
        bodyMarkdown:
          'When the upstream card processor latency exceeds `5000ms`, the browser shows **Error 504** and leaves the order without an idempotency key.',
        media: {
          src: makeMockCheckoutErrorSvg(),
          mimeType: 'image/svg+xml',
          width: 1280,
          height: 720,
          alt: 'Checkout screen showing 504 gateway timeout alongside DevTools network trace',
        },
        annotations: [
          {
            id: 'ann-01',
            type: 'hotspot',
            x: 2718,
            y: 7764,
            label: 'Click Complete Order',
            stepBadge: '1',
            advanceOnClick: true,
          },
          {
            id: 'ann-02',
            type: 'highlight',
            x: 5188,
            y: 3944,
            w: 3969,
            h: 556,
            color: 'red',
          },
          {
            id: 'ann-03',
            type: 'callout',
            x: 7150,
            y: 5250,
            text: 'Missing Idempotency-Key blocked safe retry',
          },
        ],
        metadata: {
          selector: 'button[data-testid="complete-order"]',
          source: 'playwright',
        },
      },
      {
        id: 'step-02',
        kind: 'code',
        title: 'Run the deterministic Playwright reproduction test',
        bodyMarkdown:
          'Verify the timeout behavior locally before and after adding the idempotent retry header.',
        codeBlock: {
          language: 'bash',
          caption: 'Reproduce with simulated 5.5s gateway delay',
          code: 'npx playwright test tests/checkout-timeout.spec.ts --grep "SPRING20"',
        },
        annotations: [],
        metadata: {
          source: 'agent',
        },
      },
      {
        id: 'step-03',
        kind: 'diagram',
        title: 'Fixed architecture: Idempotent 12s retry path',
        bodyMarkdown:
          'The checkout client now generates a deterministic `Idempotency-Key` per cart revision so the payments proxy can safely retry once without double-charging.',
        diagramSvg: makeCheckoutFlowDiagramSvg(),
        annotations: [],
        metadata: {
          source: 'agent',
        },
      },
    ],
  },
  {
    schemaVersion: SCHEMA_VERSION,
    id: 'demo-client-onboarding',
    title: 'New Client Workspace Handover SOP',
    subtitle: 'Calm editorial scrollable guide ready for print or client PDF handoff.',
    author: 'Solutions Delivery',
    createdAt: '2026-12-03T10:15:00.000Z',
    updatedAt: '2026-12-03T10:15:00.000Z',
    theme: 'warm-editorial',
    frameStyle: 'minimal',
    defaultViewMode: 'guide',
    steps: [
      {
        id: 'step-01',
        kind: 'note',
        title: 'Pre-handover readiness checklist',
        bodyMarkdown: [
          'Confirm every deliverable before exporting the final client walkthrough:',
          '',
          '- [x] Staging DNS and TLS certificates verified',
          '- [x] Production API secrets rotated after UAT',
          '- [ ] Client admin accounts invited with 2FA enabled',
        ].join('\n'),
        annotations: [],
      },
      {
        id: 'step-02',
        kind: 'code',
        title: 'Export a clean offline HTML bundle via CLI',
        bodyMarkdown:
          'Run the zero-dependency CLI to generate a single offline HTML guide that opens in any browser with zero cloud accounts.',
        codeBlock: {
          language: 'bash',
          caption: 'Generate self-contained client handover walkthrough',
          code: 'stepguide export-html client-handover.stepguide -o client-handover.html --mode guide',
        },
        callout: {
          tone: 'info',
          text: 'Every exported HTML file runs completely offline with zero external scripts or network calls.',
        },
        annotations: [],
      },
    ],
  },
];
