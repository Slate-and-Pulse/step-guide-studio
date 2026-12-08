import { type StepGuideV1, createEmptyGuide } from './schema.js';

export interface GuideTemplate {
  id: string;
  name: string;
  summary: string;
  badge: string;
  create: () => StepGuideV1;
}

function makeFreshId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}`;
}

export const WORKFLOW_TEMPLATES: readonly GuideTemplate[] = [
  {
    id: 'pr-walkthrough',
    name: 'PR / Feature Walkthrough',
    summary: 'Context summary, before/after screenshot steps, code link, and verification checklist.',
    badge: 'Engineering',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('pr-walkthrough'),
        title: 'PR Walkthrough: Feature Summary',
        subtitle: 'Visual tour of changes, key files, and local verification steps',
        theme: 'paper-light',
        frameStyle: 'browser',
        defaultViewMode: 'tour',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Overview & Scope of Changes',
          bodyMarkdown:
            'Summarize **what changed**, **why**, and any breaking behavior.\n\n| Area | Change | Risk |\n| :--- | :--- | :--- |\n| UI | Updated layout & readability | Low |\n| API | Backward-compatible schema | Low |',
          callout: {
            tone: 'info',
            text: 'Use the file link below to jump straight to the primary entry point in VS Code.',
          },
          annotations: [],
          metadata: {
            source: 'manual',
            fileRef: { path: 'src/index.ts', startLine: 1, endLine: 25, symbol: 'init' },
          },
        },
        {
          id: 'step-02',
          kind: 'image',
          title: 'Visual UI Change (Paste Screenshot)',
          bodyMarkdown:
            'Paste (`Ctrl+V`) or drop a screenshot showing the updated screen, then drop a numbered hotspot on the key control.',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'code',
          title: 'Run Local Tests & Verify',
          bodyMarkdown: 'Execute the test suite before approving or merging:',
          codeBlock: {
            language: 'bash',
            code: 'npm run typecheck\nnpm test',
            caption: 'Verify build and tests pass locally',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-04',
          kind: 'note',
          title: 'Reviewer Verification Checklist',
          bodyMarkdown:
            '- [ ] Checked UI behavior in both Light and Dark themes\n- [ ] Verified no sensitive credentials or PII appear in screenshots\n- [ ] Confirmed unit and E2E tests pass',
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
  {
    id: 'bug-repro',
    name: 'Bug Reproduction Report',
    summary: 'Environment details, exact click path screenshots, expected vs actual, and logs.',
    badge: 'QA / Support',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('bug-repro'),
        title: 'Bug Report: Describe Issue Here',
        subtitle: 'Deterministic local reproduction steps with redacted screenshots',
        theme: 'warm-editorial',
        frameStyle: 'browser',
        defaultViewMode: 'tour',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Environment & Summary',
          bodyMarkdown:
            '**Expected:** Action completes without errors.\n\n**Actual:** Describe the failure or visual glitch.\n\n| Field | Value |\n| :--- | :--- |\n| Version | v0.3.0 |\n| Browser / OS | Chrome / Linux |',
          callout: {
            tone: 'warning',
            text: 'Use Redact PII (R) over customer emails, tokens, or account IDs before sharing.',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-02',
          kind: 'image',
          title: 'Step to Trigger Issue (Paste Screenshot)',
          bodyMarkdown: 'Paste the screenshot right before clicking the failing control.',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'code',
          title: 'Console Error / Stack Trace',
          codeBlock: {
            language: 'text',
            code: 'Error: Paste console output or HTTP 500 payload here',
            caption: 'Observed console error',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
  {
    id: 'it-runbook',
    name: 'IT / Ops SOP Runbook',
    summary: 'Prerequisites, clickable UI steps, terminal verification, and rollback checklist.',
    badge: 'IT / MSP',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('it-runbook'),
        title: 'SOP Runbook: Standard Procedure',
        subtitle: 'Offline-ready operational guide with interactive verification tasks',
        theme: 'paper-light',
        frameStyle: 'window',
        defaultViewMode: 'guide',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Prerequisites & Access Check',
          bodyMarkdown:
            'Confirm these requirements before starting:\n\n- [ ] VPN connected and admin role granted\n- [ ] Change ticket approved\n- [ ] Backup snapshot confirmed',
          callout: {
            tone: 'tip',
            text: 'Export to Single-File HTML to attach directly to your internal wiki or ticket.',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-02',
          kind: 'image',
          title: 'Configure Target Setting (Paste Screenshot)',
          bodyMarkdown:
            'Paste the admin console screen and highlight the exact toggle or form fields to update.',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'code',
          title: 'Post-Change Health Check',
          codeBlock: {
            language: 'bash',
            code: 'curl -fsS https://internal.example.local/healthz',
            caption: 'Confirm service returns HTTP 200 OK',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
  {
    id: 'onboarding-checklist',
    name: 'Onboarding Checklist',
    summary: 'Welcome guide, setup commands, and interactive first-day verification tasks.',
    badge: 'Team',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('onboarding-checklist'),
        title: 'New Team Member Onboarding',
        subtitle: 'Step-by-step workstation setup and first-week checklist',
        theme: 'midnight-slate',
        frameStyle: 'minimal',
        defaultViewMode: 'tour',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Day 1 Accounts & Access',
          bodyMarkdown:
            'Check off each item as you complete it:\n\n- [ ] Enable hardware/app 2FA on SSO account\n- [ ] Join core team channels\n- [ ] Verify repository SSH key access',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-02',
          kind: 'code',
          title: 'Bootstrap Local Dev Environment',
          codeBlock: {
            language: 'bash',
            code: 'git clone git@github.com:org/repo.git\ncd repo && npm install && npm test',
            caption: 'Clone repository and run initial verification',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'image',
          title: 'Verify Local App Running (Paste Screenshot)',
          bodyMarkdown: 'Drop a reference screenshot of the expected local dashboard.',
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
];
