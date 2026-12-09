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
    id: 'software-howto',
    name: 'Software How-To Guide',
    summary: 'Step-by-step screen walkthrough with click targets, helpful tips, and a quick wrap-up check.',
    badge: 'General',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('how-to-guide'),
        title: 'How to Complete [Task Name]',
        subtitle: 'Clear click-through guide for teammates and customers',
        theme: 'paper-light',
        frameStyle: 'browser',
        defaultViewMode: 'tour',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Before you begin',
          bodyMarkdown:
            'Briefly explain **who this guide is for**, **how long it takes**, and what people need before starting:\n\n- [ ] Signed in to the right workspace or portal\n- [ ] Any required files or approval details ready',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-02',
          kind: 'image',
          title: 'Open the starting screen (Paste Screenshot)',
          bodyMarkdown:
            'Press **Ctrl+V** (or drag an image here) to add your first screenshot, then place a numbered **Hotspot** on the button people should click.',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'image',
          title: 'Complete the key action (Paste Screenshot)',
          bodyMarkdown:
            'Add the next screenshot and use **Highlight** or **Arrow** to point out any important fields. Use **Hide Info** to cover customer names, emails, or account numbers.',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-04',
          kind: 'note',
          title: 'Wrap-up checklist',
          bodyMarkdown:
            'Confirm everything is complete:\n\n- [ ] Changes saved and confirmation message visible\n- [ ] Next team or stakeholder notified if needed',
          callout: {
            tone: 'tip',
            text: 'Export as Single-File HTML to share a click-through guide that opens in any browser.',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
  {
    id: 'process-sop',
    name: 'Team Process / SOP',
    summary: 'Standard procedure with prerequisites, owners table, key screen steps, and sign-off checklist.',
    badge: 'Operations',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('team-sop'),
        title: 'Standard Procedure: [Process Name]',
        subtitle: 'Printable team guide with ownership and verification checks',
        theme: 'paper-light',
        frameStyle: 'window',
        defaultViewMode: 'guide',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Purpose, timing & owners',
          bodyMarkdown:
            'Outline when this process runs and who is responsible.\n\n| Role | Responsibility | Timing |\n| :--- | :--- | :--- |\n| Owner | Prepares & submits | Weekly / Monthly |\n| Reviewer | Checks accuracy & approves | Within 2 business days |',
          callout: {
            tone: 'info',
            text: 'Switch to Scrollable Guide view to print or save a clean PDF copy for your team handbook.',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-02',
          kind: 'image',
          title: 'Update the main dashboard or form (Paste Screenshot)',
          bodyMarkdown:
            'Drop a screenshot of the screen your team uses and highlight the exact fields or controls to update.',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'note',
          title: 'Final review & sign-off',
          bodyMarkdown:
            'Complete these checks before closing out the task:\n\n- [ ] All required numbers or attachments verified\n- [ ] Private customer or employee data hidden before external sharing\n- [ ] Status updated in your team tracker',
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
  {
    id: 'onboarding-checklist',
    name: 'New Hire Onboarding',
    summary: 'Welcoming first-week handbook with checklists, key contacts table, and workspace setup.',
    badge: 'People & HR',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('onboarding-guide'),
        title: 'Welcome to the Team: First-Week Guide',
        subtitle: 'Everything you need to settle in during your first week',
        theme: 'warm-editorial',
        frameStyle: 'minimal',
        defaultViewMode: 'guide',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Day 1 essentials',
          bodyMarkdown:
            'Check off each item as you go:\n\n- [ ] Sign in to company email and team chat\n- [ ] Meet your onboarding buddy\n- [ ] Review your first-week calendar and intro sessions',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-02',
          kind: 'note',
          title: 'Key contacts & helpful links',
          bodyMarkdown:
            '| Topic | Who to contact | Where to reach them |\n| :--- | :--- | :--- |\n| Payroll & benefits | People Team | people@company.com |\n| Laptop & logins | IT Helpdesk | #it-help |\n| Role & goals | Your Manager | Weekly 1:1 |',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'image',
          title: 'Set up your main workspace tool (Paste Screenshot)',
          bodyMarkdown:
            'Add a screenshot of your company intranet, portal, or core app so new hires immediately recognize where to click.',
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
  {
    id: 'issue-report',
    name: 'Issue or Support Report',
    summary: 'Clear summary of what went wrong, annotated screenshot, and optional technical details.',
    badge: 'IT & Support',
    create: () => {
      const guide = createEmptyGuide({
        id: makeFreshId('issue-report'),
        title: 'Issue Report: [Short Summary]',
        subtitle: 'Exact steps to reproduce an issue with private details hidden',
        theme: 'midnight-slate',
        frameStyle: 'browser',
        defaultViewMode: 'tour',
      });
      guide.steps = [
        {
          id: 'step-01',
          kind: 'note',
          title: 'What happened vs. what was expected',
          bodyMarkdown:
            '**What should happen:** Describe the expected outcome.\n\n**What happened instead:** Describe the error message or unexpected behavior.\n\n| Detail | Value |\n| :--- | :--- |\n| App / Website | Name and page |\n| Browser & Device | e.g. Chrome on Windows |',
          callout: {
            tone: 'warning',
            text: 'Use Hide Info (6) to cover customer emails, phone numbers, or account IDs before sharing.',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-02',
          kind: 'image',
          title: 'Where the issue appeared (Paste Screenshot)',
          bodyMarkdown:
            'Paste a screenshot showing the screen right when the issue happened, and highlight the button or error message.',
          annotations: [],
          metadata: { source: 'manual' },
        },
        {
          id: 'step-03',
          kind: 'code',
          title: 'Error message or technical details (Optional)',
          bodyMarkdown: 'Paste any error code, reference ID, or log snippet if helpful for Support or IT.',
          codeBlock: {
            language: 'text',
            code: 'Paste error message or reference number here (optional)',
            caption: 'Error details',
          },
          annotations: [],
          metadata: { source: 'manual' },
        },
      ];
      return guide;
    },
  },
];
