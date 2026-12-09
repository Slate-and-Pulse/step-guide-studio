/**
 * Built-in evergreen product guides explaining Step Guide Studio's workspace sections,
 * core workflows, visual annotations, widgets, and offline export options.
 *
 * Intentionally conceptual and schematic (using lightweight inline SVG diagrams instead of
 * brittle version-specific UI screenshots) so these guides stay accurate across releases.
 */

import { SCHEMA_VERSION, type StepGuideV1 } from './schema.js';

export interface BuiltInHelpGuideMeta {
  id: string;
  title: string;
  shortTitle: string;
  summary: string;
  badge: string;
  guide: StepGuideV1;
}

const FIXED_DATE = '2026-12-09T00:00:00.000Z';

const SVG_WORKSPACE_MAP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 420" width="880" height="420" role="img" aria-label="Step Guide Studio workspace map showing Top Bar, Steps List, Visual Stage, and Step Details panel">
  <rect x="8" y="8" width="864" height="404" rx="18" fill="#0f172a" stroke="#334155" stroke-width="2"/>
  <rect x="24" y="24" width="832" height="48" rx="10" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>
  <circle cx="48" cy="48" r="10" fill="#f97316"/>
  <text x="68" y="53" fill="#f8fafc" font-family="sans-serif" font-size="14" font-weight="700">Top Bar: Guide Title · Edit / Preview · New · Open · Export</text>
  <rect x="692" y="34" width="74" height="28" rx="7" fill="#2563eb"/>
  <text x="729" y="52" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="12" font-weight="700">Export</text>
  <rect x="776" y="34" width="66" height="28" rx="7" fill="#334155"/>
  <text x="809" y="52" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="12" font-weight="600">Preview</text>

  <rect x="24" y="88" width="186" height="308" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
  <text x="40" y="116" fill="#38bdf8" font-family="sans-serif" font-size="13" font-weight="700">1. Steps List (Left)</text>
  <text x="40" y="136" fill="#cbd5e1" font-family="sans-serif" font-size="11">Add, search, reorder</text>
  <rect x="38" y="152" width="158" height="42" rx="8" fill="#2563eb" fill-opacity="0.24" stroke="#60a5fa"/>
  <text x="50" y="177" fill="#f8fafc" font-family="sans-serif" font-size="12" font-weight="600">01. Welcome step</text>
  <rect x="38" y="204" width="158" height="42" rx="8" fill="#0f172a" stroke="#334155"/>
  <text x="50" y="229" fill="#cbd5e1" font-family="sans-serif" font-size="12">02. Configure item</text>
  <rect x="38" y="256" width="158" height="42" rx="8" fill="#0f172a" stroke="#334155"/>
  <text x="50" y="281" fill="#cbd5e1" font-family="sans-serif" font-size="12">03. Confirm &amp; share</text>
  <text x="40" y="378" fill="#94a3b8" font-family="sans-serif" font-size="11">Shortcut: [ to toggle</text>

  <rect x="226" y="88" width="398" height="308" rx="12" fill="#172033" stroke="#f97316" stroke-width="2"/>
  <text x="244" y="116" fill="#fb923c" font-family="sans-serif" font-size="13" font-weight="700">2. Visual Stage &amp; Toolbar (Center)</text>
  <text x="244" y="136" fill="#cbd5e1" font-family="sans-serif" font-size="11">Paste screenshots, draw hotspots, arrows, blur boxes</text>
  <rect x="244" y="152" width="362" height="30" rx="8" fill="#0f172a" stroke="#334155"/>
  <text x="260" y="171" fill="#e2e8f0" font-family="sans-serif" font-size="11" font-weight="600">Select · Hotspot · Highlight · Arrow · Callout · Zoom · Blur</text>
  <rect x="244" y="196" width="362" height="176" rx="10" fill="#0b1220" stroke="#475569" stroke-dasharray="6 4"/>
  <rect x="274" y="224" width="144" height="54" rx="8" fill="#1e293b" stroke="#f59e0b" stroke-width="2"/>
  <text x="346" y="255" text-anchor="middle" fill="#fde68a" font-family="sans-serif" font-size="12" font-weight="700">Highlight Box</text>
  <circle cx="516" cy="252" r="18" fill="#e11d48" fill-opacity="0.28"/>
  <circle cx="516" cy="252" r="9" fill="#e11d48" stroke="#ffffff" stroke-width="2"/>
  <text x="516" y="294" text-anchor="middle" fill="#fda4af" font-family="sans-serif" font-size="11" font-weight="700">Click Hotspot</text>
  <rect x="274" y="304" width="150" height="34" rx="6" fill="#334155"/>
  <text x="349" y="325" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="11">Baked Privacy Blur</text>

  <rect x="640" y="88" width="216" height="308" rx="12" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
  <text x="656" y="116" fill="#34d399" font-family="sans-serif" font-size="13" font-weight="700">3. Details Panel (Right)</text>
  <text x="656" y="136" fill="#cbd5e1" font-family="sans-serif" font-size="11">Title, instructions &amp; widgets</text>
  <rect x="654" y="152" width="188" height="56" rx="8" fill="#0f172a" stroke="#334155"/>
  <text x="666" y="174" fill="#f8fafc" font-family="sans-serif" font-size="11" font-weight="700">Step Title &amp; Markdown</text>
  <text x="666" y="193" fill="#94a3b8" font-family="sans-serif" font-size="11">Formatted notes &amp; callouts</text>
  <rect x="654" y="220" width="188" height="56" rx="8" fill="#0f172a" stroke="#334155"/>
  <text x="666" y="242" fill="#f8fafc" font-family="sans-serif" font-size="11" font-weight="700">Interactive Widgets</text>
  <text x="666" y="261" fill="#94a3b8" font-family="sans-serif" font-size="11">Checklists, quizzes, files</text>
  <rect x="654" y="288" width="188" height="56" rx="8" fill="#0f172a" stroke="#334155"/>
  <text x="666" y="310" fill="#f8fafc" font-family="sans-serif" font-size="11" font-weight="700">Branching Choices</text>
  <text x="666" y="329" fill="#94a3b8" font-family="sans-serif" font-size="11">Jump to matching step</text>
  <text x="656" y="378" fill="#94a3b8" font-family="sans-serif" font-size="11">Shortcut: ] to toggle</text>
</svg>`;

const SVG_PRIVACY_BAKE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 340" width="880" height="340" role="img" aria-label="Diagram comparing editable privacy blur boxes during editing versus permanently baked pixels on export">
  <rect x="8" y="8" width="864" height="324" rx="18" fill="#0f172a" stroke="#334155" stroke-width="2"/>
  <rect x="34" y="42" width="350" height="256" rx="14" fill="#1e293b" stroke="#60a5fa" stroke-width="2"/>
  <text x="58" y="76" fill="#93c5fd" font-family="sans-serif" font-size="15" font-weight="700">While Editing (.stepguide)</text>
  <text x="58" y="100" fill="#cbd5e1" font-family="sans-serif" font-size="12">Privacy boxes stay movable &amp; resizable on your device</text>
  <rect x="58" y="124" width="302" height="148" rx="10" fill="#0b1220" stroke="#475569"/>
  <text x="76" y="158" fill="#94a3b8" font-family="sans-serif" font-size="12">Customer Account: ACME-882</text>
  <rect x="74" y="176" width="234" height="34" rx="6" fill="#334155" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>
  <text x="191" y="198" text-anchor="middle" fill="#fde68a" font-family="sans-serif" font-size="12" font-weight="700">Hide Info Box (Pixelate / Blur / Solid)</text>
  <text x="76" y="242" fill="#94a3b8" font-family="sans-serif" font-size="12">Drag corners anytime before exporting</text>

  <path d="M 402 170 L 474 170" stroke="#f97316" stroke-width="4" stroke-linecap="round"/>
  <polygon points="474,161 492,170 474,179" fill="#f97316"/>
  <text x="444" y="152" text-anchor="middle" fill="#fb923c" font-family="sans-serif" font-size="12" font-weight="700">Export</text>

  <rect x="506" y="42" width="340" height="256" rx="14" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
  <text x="530" y="76" fill="#6ee7b7" font-family="sans-serif" font-size="15" font-weight="700">Exported HTML / PDF / DOCX</text>
  <text x="530" y="100" fill="#cbd5e1" font-family="sans-serif" font-size="12">Sensitive pixels are permanently destroyed</text>
  <rect x="530" y="124" width="292" height="148" rx="10" fill="#0b1220" stroke="#475569"/>
  <text x="548" y="158" fill="#94a3b8" font-family="sans-serif" font-size="12">Customer Account: ACME-882</text>
  <rect x="546" y="176" width="234" height="34" rx="4" fill="#1e293b"/>
  <rect x="550" y="180" width="22" height="26" fill="#475569"/>
  <rect x="574" y="180" width="22" height="26" fill="#64748b"/>
  <rect x="598" y="180" width="22" height="26" fill="#334155"/>
  <rect x="622" y="180" width="22" height="26" fill="#475569"/>
  <rect x="646" y="180" width="22" height="26" fill="#64748b"/>
  <rect x="670" y="180" width="22" height="26" fill="#334155"/>
  <rect x="694" y="180" width="22" height="26" fill="#475569"/>
  <rect x="718" y="180" width="22" height="26" fill="#64748b"/>
  <rect x="742" y="180" width="34" height="26" fill="#334155"/>
  <text x="548" y="242" fill="#6ee7b7" font-family="sans-serif" font-size="12" font-weight="600">No CSS overlay - original pixels never leave</text>
</svg>`;

const SVG_BRANCHING_FLOW = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 320" width="880" height="320" role="img" aria-label="Diagram showing a branching guide step leading to two audience-specific paths that converge on a final checklist step">
  <rect x="8" y="8" width="864" height="304" rx="18" fill="#0f172a" stroke="#334155" stroke-width="2"/>
  <rect x="42" y="114" width="210" height="92" rx="12" fill="#1e293b" stroke="#60a5fa" stroke-width="2"/>
  <text x="147" y="150" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="14" font-weight="700">Decision Step</text>
  <text x="147" y="174" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="12">Reader picks their path</text>

  <path d="M 252 142 C 310 142, 310 88, 368 88" fill="none" stroke="#38bdf8" stroke-width="3"/>
  <path d="M 252 178 C 310 178, 310 232, 368 232" fill="none" stroke="#fb923c" stroke-width="3"/>

  <rect x="368" y="44" width="216" height="88" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
  <text x="476" y="80" text-anchor="middle" fill="#7dd3fc" font-family="sans-serif" font-size="14" font-weight="700">Path A (e.g. macOS)</text>
  <text x="476" y="104" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="12">Platform-specific steps</text>

  <rect x="368" y="188" width="216" height="88" rx="12" fill="#1e293b" stroke="#fb923c" stroke-width="2"/>
  <text x="476" y="224" text-anchor="middle" fill="#fdba74" font-family="sans-serif" font-size="14" font-weight="700">Path B (e.g. Windows)</text>
  <text x="476" y="248" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="12">Alternative instructions</text>

  <path d="M 584 88 C 632 88, 632 142, 672 142" fill="none" stroke="#34d399" stroke-width="3"/>
  <path d="M 584 232 C 632 232, 632 178, 672 178" fill="none" stroke="#34d399" stroke-width="3"/>

  <rect x="672" y="114" width="166" height="92" rx="12" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
  <text x="755" y="150" text-anchor="middle" fill="#6ee7b7" font-family="sans-serif" font-size="14" font-weight="700">Final Step</text>
  <text x="755" y="174" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="12">Checklist + Quiz</text>
</svg>`;

const SVG_OFFLINE_PIPELINE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 320" width="880" height="320" role="img" aria-label="Diagram showing offline inputs on the left flowing into Step Guide Studio in the center and exporting to HTML, PDF, Word, PowerPoint, and Markdown on the right">
  <rect x="8" y="8" width="864" height="304" rx="18" fill="#0f172a" stroke="#334155" stroke-width="2"/>
  <rect x="34" y="46" width="218" height="228" rx="14" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
  <text x="54" y="80" fill="#7dd3fc" font-family="sans-serif" font-size="14" font-weight="700">Offline Inputs</text>
  <text x="54" y="114" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Clipboard Paste (Ctrl+V)</text>
  <text x="54" y="144" fill="#e2e8f0" font-family="sans-serif" font-size="12">• PNG / JPG / WebP / SVG</text>
  <text x="54" y="174" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Canva / Figma .zip Bundle</text>
  <text x="54" y="204" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Brand Kits &amp; CSS Tokens</text>
  <text x="54" y="234" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Saved .stepguide JSON</text>

  <path d="M 260 160 L 316 160" stroke="#94a3b8" stroke-width="3"/>
  <polygon points="316,153 330,160 316,167" fill="#94a3b8"/>

  <rect x="334" y="72" width="212" height="176" rx="16" fill="#172554" stroke="#60a5fa" stroke-width="2.5"/>
  <text x="440" y="128" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="15" font-weight="700">Step Guide Studio</text>
  <text x="440" y="156" text-anchor="middle" fill="#bfdbfe" font-family="sans-serif" font-size="12">100% Local in Browser</text>
  <text x="440" y="180" text-anchor="middle" fill="#bfdbfe" font-family="sans-serif" font-size="12">Zero Server Uploads</text>
  <text x="440" y="208" text-anchor="middle" fill="#93c5fd" font-family="sans-serif" font-size="11">Deterministic .stepguide</text>

  <path d="M 554 160 L 610 160" stroke="#94a3b8" stroke-width="3"/>
  <polygon points="610,153 624,160 610,167" fill="#94a3b8"/>

  <rect x="628" y="46" width="218" height="228" rx="14" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
  <text x="648" y="80" fill="#6ee7b7" font-family="sans-serif" font-size="14" font-weight="700">Shareable Outputs</text>
  <text x="648" y="114" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Single-File Interactive HTML</text>
  <text x="648" y="144" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Print / Save as PDF</text>
  <text x="648" y="174" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Markdown (.md)</text>
  <text x="648" y="204" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Word (.docx) &amp; Slides (.pptx)</text>
  <text x="648" y="234" fill="#e2e8f0" font-family="sans-serif" font-size="12">• Video Reel (.webm)</text>
</svg>`;

export const BUILT_IN_HELP_GUIDES: readonly BuiltInHelpGuideMeta[] = [
  {
    id: 'help-workspace-map',
    title: 'Quick Start & Workspace Map',
    shortTitle: 'Workspace Map',
    summary: 'Learn the 3 editor sections, how to add steps quickly, and how local saving works.',
    badge: 'Start Here · 4 steps',
    guide: {
      schemaVersion: SCHEMA_VERSION,
      id: 'help-workspace-map',
      title: 'Quick Start & Workspace Map',
      subtitle: 'An evergreen tour of how Step Guide Studio is organized so you can create your first guide in minutes.',
      author: 'Step Guide Studio',
      createdAt: FIXED_DATE,
      updatedAt: FIXED_DATE,
      theme: 'paper-light',
      frameStyle: 'minimal',
      defaultViewMode: 'tour',
      steps: [
        {
          id: 'step-01',
          kind: 'diagram',
          title: 'The 3 main workspace sections',
          diagramSvg: SVG_WORKSPACE_MAP,
          bodyMarkdown:
            'The editor is split into three focused areas:\n\n' +
            '- **Steps List (Left):** Add new steps, search/filter long guides, reorder steps, or switch between card previews and a compact list.\n' +
            '- **Visual Stage & Toolbar (Center):** View your screenshot or diagram and draw hotspots, highlights, arrows, callouts, zoom magnifiers, or privacy blur boxes.\n' +
            '- **Step Details (Right):** Edit the step title, Markdown instructions, callout banners, interactive widgets, and branching choices.',
          callout: {
            tone: 'tip',
            text: 'Need more screen room? Press [ to toggle the Steps List or ] to toggle the Details panel anytime.',
          },
          annotations: [],
        },
        {
          id: 'step-02',
          kind: 'note',
          title: 'Fastest ways to add steps',
          bodyMarkdown:
            'Every step uses one of four content types:\n\n' +
            '1. **Screenshot (`Image`):** Press `Ctrl+V` / `Cmd+V` anywhere in the editor to paste from your clipboard, drag-and-drop PNG/JPG/WebP images, or import a multi-page `.zip` bundle.\n' +
            '2. **Text / Note (`Note`):** Clean Markdown instructions, policies, or checklists without needing an image.\n' +
            '3. **Code (`Code`):** Syntax-highlighted commands, scripts, or config snippets with a 1-click Copy button.\n' +
            '4. **Diagram (`Diagram`):** Crisp vector `.svg` graphics imported from Figma, Canva, Mermaid, or architecture tools.',
          callout: {
            tone: 'info',
            text: 'Dropping multiple screenshots or a .zip archive sorts pages in natural numeric order (1, 2, ... 10) automatically.',
          },
          annotations: [],
        },
        {
          id: 'step-03',
          kind: 'note',
          title: 'Edit mode vs. Preview mode',
          bodyMarkdown:
            'Use the **Edit / Preview** switch in the top bar whenever you want to experience your guide exactly as a reader will:\n\n' +
            '- Test **click-to-advance hotspots** and **branching choice buttons**.\n' +
            '- Try interactive **checklists, quizzes, message templates, and accordions**.\n' +
            '- Press `F` (or click the expand icon) for **Full-Screen Preview**, or switch between **Interactive Tour** and **Scrollable Guide** layouts.',
          annotations: [],
        },
        {
          id: 'step-04',
          kind: 'note',
          title: 'Private local storage & .stepguide files',
          bodyMarkdown:
            'Step Guide Studio is **100% local-first**:\n\n' +
            '- Your guides save automatically inside your browser on this device (open **My Guides & Files** from **Open** in the top bar to switch between saved guides).\n' +
            '- No account is required and no screenshots are uploaded to any cloud server.\n' +
            '- To back up or commit a guide to Git, save it as a deterministic `.stepguide` file from the **Export** menu and reopen it anytime by dragging it onto the window.',
          widgets: [
            {
              id: 'wdg-qs-check',
              type: 'checklist',
              heading: 'Ready to build your first guide?',
              items: [
                { id: 'c1', text: 'Paste a screenshot (Ctrl+V) or import a .zip bundle' },
                { id: 'c2', text: 'Add a click hotspot or privacy blur box on the stage' },
                { id: 'c3', text: 'Test in Preview mode, then export a single-file HTML walkthrough' },
              ],
            },
          ],
          annotations: [],
        },
      ],
    },
  },
  {
    id: 'help-annotations-privacy',
    title: 'Annotations & Permanent Privacy Blur',
    shortTitle: 'Annotations & Privacy',
    summary: 'How hotspots, arrows, zoom loupes, and destructively baked privacy redactions work.',
    badge: 'Visuals · 4 steps',
    guide: {
      schemaVersion: SCHEMA_VERSION,
      id: 'help-annotations-privacy',
      title: 'Visual Annotations & Permanent Privacy Blur',
      subtitle: 'Guide your reader visually while keeping sensitive customer or internal details permanently redacted.',
      author: 'Step Guide Studio',
      createdAt: FIXED_DATE,
      updatedAt: FIXED_DATE,
      theme: 'paper-light',
      frameStyle: 'minimal',
      defaultViewMode: 'tour',
      steps: [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Interactive Hotspots (click-to-advance)',
          bodyMarkdown:
            'Use the **Hotspot** tool (`1`) to place pulsing click targets directly over buttons or menu items in a screenshot.\n\n' +
            '- In **Interactive Tour** mode, clicking a hotspot advances the reader smoothly to the next step.\n' +
            '- Double-click any hotspot or callout on the canvas to edit its label inline.\n' +
            '- Pick preset colors or custom brand hex colors from the toolbar.',
          callout: {
            tone: 'tip',
            text: 'Press V to switch back to the Select tool so you can drag, resize, or nudge annotations with Arrow keys.',
          },
          annotations: [],
        },
        {
          id: 'step-02',
          kind: 'note',
          title: 'Highlights, Arrows, Callouts & Zoom Loupe',
          bodyMarkdown:
            'Combine lightweight visual cues so readers never have to guess where to look:\n\n' +
            '- **Highlight (`2`):** Draw a crisp framed rectangle around a form section or panel.\n' +
            '- **Arrow (`3`):** Point cleanly from an explanation toward a small UI control.\n' +
            '- **Callout (`4`):** Pin a short floating note right next to the relevant area.\n' +
            '- **Zoom Magnifier (`5`):** Magnify tiny text, numbers, or icons inside dense dashboards without cropping the full screen.',
          annotations: [],
        },
        {
          id: 'step-03',
          kind: 'diagram',
          title: 'How permanent Privacy Blur protects sensitive data',
          diagramSvg: SVG_PRIVACY_BAKE,
          bodyMarkdown:
            'Use **Hide Info** (`6`) to cover emails, account numbers, API keys, or customer names.\n\n' +
            '- Choose between **Pixelate**, **Blur**, or **Solid** cover modes.\n' +
            '- While editing, boxes stay adjustable so you can fine-tune placement.\n' +
            '- **On export, redactions are destructively baked into the exported image pixels.** Original unblurred pixels are never hidden beneath CSS overlays in exported HTML, PDF, Word, PowerPoint, or Markdown.',
          callout: {
            tone: 'warning',
            text: 'Keep your unbaked .stepguide source file private if it contains unredacted screenshots; always share exported files (or bake redactions first).',
          },
          annotations: [],
        },
        {
          id: 'step-04',
          kind: 'note',
          title: 'Replace screenshots without losing annotations',
          bodyMarkdown:
            'All overlay positions are stored in resolution-independent normalized coordinates (`0..10000`).\n\n' +
            'When an app screen changes slightly, click **Replace Image** on that step to drop in a fresh screenshot: every existing hotspot, highlight, arrow, and privacy blur box stays proportionally aligned so you do not have to rebuild the step from scratch.',
          annotations: [],
        },
      ],
    },
  },
  {
    id: 'help-widgets-branching',
    title: 'Interactive Widgets & Branching Tours',
    shortTitle: 'Widgets & Branching',
    summary: 'Turn passive SOPs into actionable checklists, templates, quizzes, FAQs, and branched paths.',
    badge: 'Interactive · 4 steps',
    guide: {
      schemaVersion: SCHEMA_VERSION,
      id: 'help-widgets-branching',
      title: 'Interactive Widgets & Branching Tours',
      subtitle: 'Add offline interactive building blocks that work inside standalone exported HTML without any backend.',
      author: 'Step Guide Studio',
      createdAt: FIXED_DATE,
      updatedAt: FIXED_DATE,
      theme: 'paper-light',
      frameStyle: 'minimal',
      defaultViewMode: 'tour',
      steps: [
        {
          id: 'step-01',
          kind: 'note',
          title: 'Six offline interactive Step Widgets',
          bodyMarkdown:
            'Open the **Step Widgets** section in the right Details panel to attach interactive blocks to any step:\n\n' +
            '- **Checklist:** Trackable task boxes with a live completion counter.\n' +
            '- **Message Template:** Fill-in-the-blank email/Slack drafts using `{{Placeholder}}` fields and a 1-click Copy button.\n' +
            '- **Knowledge Check Quiz:** Multiple-choice self-check with instant feedback and explanation.\n' +
            '- **Collapsible FAQ / Accordion:** Keep edge-case troubleshooting tucked away until needed.\n' +
            '- **Offline File Attachment:** Embed small CSV, JSON, or template files for offline download.\n' +
            '- **Quick Links:** Curated safe HTTPS or mailto reference buttons.',
          widgets: [
            {
              id: 'wdg-example-acc',
              type: 'accordion',
              items: [
                {
                  id: 'acc-1',
                  title: 'Do Step Widgets work offline in exported HTML?',
                  bodyMarkdown:
                    'Yes. Every widget runs 100% client-side inside the single exported `.html` file with zero external scripts or network calls.',
                },
                {
                  id: 'acc-2',
                  title: 'What happens to widgets in Word, PowerPoint, and PDF?',
                  bodyMarkdown:
                    'Document exports automatically render clean static equivalents (checklists, formatted templates, Q&A sections, and attachment lists) so nothing is lost when printing.',
                },
              ],
            },
          ],
          annotations: [],
        },
        {
          id: 'step-02',
          kind: 'diagram',
          title: 'Branching paths for multi-option workflows',
          diagramSvg: SVG_BRANCHING_FLOW,
          bodyMarkdown:
            'When a process depends on the reader\'s situation (for example **macOS vs. Windows** or **Domestic vs. International**), add **Branching Choices** in the right Details panel.\n\n' +
            'In **Interactive Tour** mode, each choice renders as a clear decision button that jumps directly to the matching target step, while the **Back** button remembers the exact path the reader took.',
          annotations: [],
        },
        {
          id: 'step-03',
          kind: 'note',
          title: 'Rich Markdown instructions & callout banners',
          bodyMarkdown:
            'Write clear step notes using the built-in Markdown toolbar (headings, bold, lists, checklists, tables, inline code, and safe links).\n\n' +
            '- Click the **Expand** button on the Markdown editor for a larger **Split Write / Preview** modal when drafting longer SOP sections.\n' +
            '- Add a **Callout Banner** (`Info`, `Tip`, or `Warning`) to highlight prerequisites or safety reminders.',
          annotations: [],
        },
        {
          id: 'step-04',
          kind: 'note',
          title: 'Interactive Tour vs. Scrollable Guide mode',
          bodyMarkdown:
            'Every guide supports two reader layouts (choose the default inside **This Guide Settings**):\n\n' +
            '- **Interactive Tour:** One focused step at a time with clickable hotspots, branching decisions, and Next/Back progress. Best for onboarding and walkthroughs.\n' +
            '- **Scrollable Guide:** All steps in a clean vertical document with a sticky step navigator. Best for reference manuals, SOPs, and printing to PDF.\n\n' +
            'Readers can always switch between both views in the exported HTML header.',
          annotations: [],
        },
      ],
    },
  },
  {
    id: 'help-import-export',
    title: 'Bundles, Branding & Offline Sharing',
    shortTitle: 'Bundles & Sharing',
    summary: 'Import Canva/Figma .zip exports, match your brand colors, and pick the best export format.',
    badge: 'Sharing · 4 steps',
    guide: {
      schemaVersion: SCHEMA_VERSION,
      id: 'help-import-export',
      title: 'Bundles, Branding & Offline Sharing',
      subtitle: 'Go from raw design exports to branded, offline-ready walkthroughs without cloud lock-in.',
      author: 'Step Guide Studio',
      createdAt: FIXED_DATE,
      updatedAt: FIXED_DATE,
      theme: 'paper-light',
      frameStyle: 'minimal',
      defaultViewMode: 'tour',
      steps: [
        {
          id: 'step-01',
          kind: 'diagram',
          title: 'From offline inputs to shareable outputs',
          diagramSvg: SVG_OFFLINE_PIPELINE,
          bodyMarkdown:
            'Import multi-page exports from **Canva**, **Figma**, or local screenshot folders without connecting any third-party OAuth account:\n\n' +
            '- Drop a `.zip` archive onto the window or click **Import Image Bundle (.zip)**.\n' +
            '- Files are automatically sorted in natural numeric order (`1.png, 2.png, ... 10.png`), stripped of OS metadata (`__MACOSX`), and given clean step titles.\n' +
            '- Raster images become optimized `Image` steps, while `.svg` exports become sanitized `Diagram` steps.',
          annotations: [],
        },
        {
          id: 'step-02',
          kind: 'note',
          title: 'Brand colors, logo sampling & shareable Brand Kits',
          bodyMarkdown:
            'Open **This Guide Settings** (the gear icon beside the guide title) to match your organization\'s style:\n\n' +
            '- **1-Click Logo Color:** Upload a logo and click the detected **"Use logo color"** suggestion pill.\n' +
            '- **Import Colors / Tokens:** Paste CSS custom properties (`--primary: #...`) or Figma / W3C DTCG Design Tokens JSON to extract clickable accent swatches and light/dark theme suggestions.\n' +
            '- **Shareable Brand Kits:** Export or import `.stepguide-kit.json` files to reuse accent colors, logos, footers, and end-of-guide CTAs offline across your team.',
          annotations: [],
        },
        {
          id: 'step-03',
          kind: 'note',
          title: 'Choosing the right export format',
          bodyMarkdown:
            'Click **Export** in the top bar to generate offline deliverables:\n\n' +
            '| Format | Best For |\n' +
            '| :--- | :--- |\n' +
            '| **Single-File Interactive HTML** | Sharing via Slack, email, intranet, or LMS; opens offline in any browser with full interactivity. |\n' +
            '| **Print / Save as PDF** | Clean paginated handouts and archival compliance copies. |\n' +
            '| **Markdown (`.md`)** | Git repositories, wikis, Notion, and developer docs. |\n' +
            '| **Word (`.docx`) & PowerPoint (`.pptx`)** | Editable corporate SOPs and training slide decks (Pro). |\n' +
            '| **Video Reel (`.webm`)** | Auto-advancing animated walkthrough clip (Pro). |\n' +
            '| **Password-Protected HTML** | Offline AES-GCM encrypted walkthroughs unlocked with a passphrase (Pro). |',
          annotations: [],
        },
        {
          id: 'step-04',
          kind: 'code',
          title: 'Optional CLI & automation workflow',
          bodyMarkdown:
            'For repeatable documentation pipelines, the zero-dependency `stepguide` CLI can build, validate, and export `.stepguide` files directly from your terminal or CI.',
          codeBlock: {
            language: 'bash',
            caption: 'Turn a local Canva/Figma export ZIP into a single-file interactive HTML guide',
            code:
              'stepguide import-images ./canva-slides.zip --guide ./onboarding.stepguide --create --title "Team Onboarding"\n' +
              'stepguide export-html ./onboarding.stepguide -o ./onboarding.html --bake',
          },
          annotations: [],
        },
      ],
    },
  },
];
