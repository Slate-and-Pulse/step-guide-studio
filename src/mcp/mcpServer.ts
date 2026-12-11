import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  type FrameStyle,
  type GuideThemeId,
  type StepGuideV1,
  type ViewMode,
  createEmptyGuide,
  serializeStepGuide,
} from '../core/schema.js';
import {
  createCompactDigest,
  createFullDigest,
  lintStepGuide,
  validateStepGuide,
} from '../core/validate.js';
import { exportGuideToDocxBytes } from '../export/docxExporter.js';
import { exportGuideToInteractiveHtml } from '../export/htmlExporter.js';
import { exportGuideToMarkdown } from '../export/markdownExporter.js';
import { exportGuideToPptxBytes } from '../export/pptxExporter.js';
import {
  type ImportManifestEntry,
  importImagesBundleSync,
} from '../media/nodeBundleImport.js';
import { bakeStepGuideRedactionsInNode } from '../media/nodeRedactionBaker.js';
import {
  type LmEditOp,
  applyLmEditOps,
  buildStepFromAgentInput,
  collectChangedStepIds,
  findMissingSidecarAssets,
  resolveWorkspaceFilePath,
} from '../vscode/lmOps.js';
import {
  decodeDataUrlToBuffer,
  hydrateSidecarMedia,
} from '../vscode/sidecarBridge.js';

declare const __APP_VERSION__: string;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const MCP_PROTOCOL_VERSION = '2024-11-05';

const ANNOTATION_SCHEMA_DESC =
  'Normalized integer permille coordinates (0..10000 where 0=left/top edge, 5000=center, 10000=right/bottom edge) OR pass unit:"px" (auto-converted from natural screenshot dimensions, with optional viewport:{width,height} for DPR-scaled screenshots). ' +
  'Examples: ' +
  'hotspot: {"type":"hotspot","x":5000,"y":4200,"label":"Click Install","stepBadge":"1","advanceOnClick":true}; ' +
  'highlight: {"type":"highlight","x":2000,"y":3000,"w":2400,"h":800,"color":"amber"}; ' +
  'arrow: {"type":"arrow","x1":2000,"y1":2000,"x2":4800,"y2":4100,"color":"accent"}; ' +
  'callout: {"type":"callout","x":6200,"y":2800,"text":"Restart after install"}; ' +
  'redaction: {"type":"redaction","x":1500,"y":6000,"w":3000,"h":500,"mode":"pixelate","strength":6}; ' +
  'zoomLoupe: {"type":"zoomLoupe","x":4000,"y":3500,"w":1800,"h":1200,"zoomFactor":2}.';

const TARGETS_SCHEMA_DESC =
  'Shorthand array [{box:{x,y,w,h},unit?:"px"|"permille",viewport?:{width,height},label?,badge?,color?}] that auto-creates BOTH a highlight box and a centered numbered hotspot ("1","2",...) in one pass.';

const REDACT_BOXES_SCHEMA_DESC =
  'Shorthand array [{x,y,w,h,unit?:"px"|"permille",viewport?:{width,height},mode?:"pixelate"|"blur"|"solid",strength?}] that creates redaction annotations.';

const EDIT_OPS_EXAMPLE_DESC =
  'Strict per-op fields (unknown fields throw an actionable error; always prefer stepId): ' +
  'updateMeta {op,title?,subtitle?,author?,theme?,frameStyle?,defaultViewMode?,brand?}; ' +
  'addStep {op,stepId?,index?,kind?,title,bodyMarkdown?,imagePath?,callout?,codeBlock?,diagramSvg?,fileRef?,unit?,viewport?,annotations?,targets?,redactBoxes?,choices?,widgets?}; ' +
  'updateStep {op,stepId,title?,kind?,bodyMarkdown?,imagePath?,callout?,codeBlock?,diagramSvg?,fileRef?,unit?,viewport?,annotations?,targets?,redactBoxes?,choices?,widgets?}; ' +
  'duplicateStep {op,stepId,newStepId?,title?,index?,copyAnnotations?,copyWidgets?} (shares imagePath without copying files); ' +
  'deleteStep {op,stepId}; ' +
  'reorderSteps {op,order:[stepId...]}; ' +
  'addAnnotation {op,stepId,unit?,viewport?,annotation:{...}}; ' +
  'deleteAnnotation {op,stepId,annotationId}; ' +
  'addWidget {op,stepId,widget:{...}}; ' +
  'deleteWidget {op,stepId,widgetId}. ' +
  'Example: [{"op":"updateStep","stepId":"step-01","title":"Open Settings","bodyMarkdown":"Click the gear icon.","targets":[{"box":{"x":920,"y":40,"w":36,"h":36},"unit":"px","label":"Settings"}]}].';

const WIDGET_SCHEMA_DESC =
  'Optional offline interactive step widgets. Supported types: ' +
  'attachment: {"type":"attachment","filename":"template.csv","mimeType":"text/csv","sizeBytes":244,"dataUrl":"./assets/template.csv","description":"Optional note"}; ' +
  'checklist: {"type":"checklist","heading":"Before submit","items":[{"id":"c1","text":"Attach receipts","checked":false}]}; ' +
  'templateText: {"type":"templateText","title":"Approval Note","body":"Hi {{Manager}}, ...","placeholders":["Manager"]}; ' +
  'quiz: {"type":"quiz","question":"Which button?","options":[{"id":"a","label":"Save"},{"id":"b","label":"Cancel"}],"correctOptionId":"a","explanation":"Save keeps your changes."}; ' +
  'accordion: {"type":"accordion","items":[{"id":"q1","title":"Need help?","bodyMarkdown":"Contact IT."}]}; ' +
  'links: {"type":"links","heading":"Quick Links","items":[{"id":"l1","label":"Open Portal","url":"https://example.com"}]}.';

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments?: Array<{
    name: string;
    description: string;
    required?: boolean;
  }>;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export const MCP_PROMPTS: readonly McpPromptDefinition[] = [
  {
    name: 'explain_as_walkthrough',
    description:
      'Generate a clickable offline HTML walkthrough instead of a long text wall for a multi-step setup, codebase/PR explanation, onboarding guide, or SOP. Works with or without screenshots.',
    arguments: [
      {
        name: 'topic',
        description: 'What process, PR, setup flow, or workflow to explain.',
        required: true,
      },
      {
        name: 'audience',
        description: 'Target reader (e.g. new engineer, IT admin, customer support, executive).',
        required: false,
      },
      {
        name: 'outputDir',
        description: 'Optional directory for the .stepguide and .html files (defaults to ./guides).',
        required: false,
      },
    ],
  },
];

export const MCP_RESOURCES: readonly McpResourceDefinition[] = [
  {
    uri: 'stepguide://schema',
    name: 'Step Guide Schema v1 Reference',
    description:
      'Canonical .stepguide v1 JSON schema structure, 0..10000 annotation coordinate examples, branching choices, and all 6 offline widget definitions.',
    mimeType: 'application/json',
  },
  {
    uri: 'stepguide://quickstart',
    name: 'Step Guide Studio Agent Quickstart',
    description:
      'Concise agent playbook for creating a one-shot offline interactive HTML walkthrough (with or without screenshots) via MCP or CLI.',
    mimeType: 'text/markdown',
  },
];

const STEPGUIDE_SCHEMA_RESOURCE = JSON.stringify(
  {
    schemaVersion: 1,
    coordinateSystem: {
      scale: '0..10000 integer permille',
      meaning: '0=left/top edge, 5000=center, 10000=right/bottom edge',
    },
    stepKinds: ['image', 'note', 'code', 'diagram'],
    themes: ['paper-light', 'midnight-slate', 'warm-editorial', 'high-contrast'],
    frameStyles: ['none', 'browser', 'window', 'minimal'],
    viewModes: ['tour', 'guide'],
    annotations: {
      hotspot: { type: 'hotspot', x: 5000, y: 4200, label: 'Click Save', advanceOnClick: true },
      highlight: { type: 'highlight', x: 2000, y: 3000, w: 2400, h: 800, color: 'amber' },
      arrow: { type: 'arrow', x1: 2000, y1: 2000, x2: 4800, y2: 4100, color: 'accent' },
      callout: { type: 'callout', x: 6200, y: 2800, text: 'Restart after saving' },
      redaction: { type: 'redaction', x: 1500, y: 6000, w: 3000, h: 500, mode: 'pixelate', strength: 6 },
      zoomLoupe: { type: 'zoomLoupe', x: 4000, y: 3500, w: 1800, h: 1200, zoomFactor: 2 },
    },
    choices: [{ id: 'ch-1', label: 'Using macOS', targetStepId: 'step-03' }],
    widgets: {
      checklist: {
        type: 'checklist',
        heading: 'Pre-flight checklist',
        items: [{ id: 'c1', text: 'Verify environment variables', checked: false }],
      },
      templateText: {
        type: 'templateText',
        title: 'Escalation Message',
        body: 'Hi {{Owner}}, please review {{Service}} before deploy.',
        placeholders: ['Owner', 'Service'],
      },
      quiz: {
        type: 'quiz',
        question: 'Which command validates the file?',
        options: [
          { id: 'a', label: 'npx -y step-guide-studio validate guide.stepguide --fix' },
          { id: 'b', label: 'rm -rf guide.stepguide' },
        ],
        correctOptionId: 'a',
        explanation: 'validate --fix normalizes coordinates and sanitizes SVG markup.',
      },
      accordion: {
        type: 'accordion',
        items: [{ id: 'q1', title: 'Troubleshooting', bodyMarkdown: 'Check Node 22+ is installed.' }],
      },
      links: {
        type: 'links',
        heading: 'References',
        items: [{ id: 'l1', label: 'Step Guide Studio', url: 'https://stepguide.studio' }],
      },
      attachment: {
        type: 'attachment',
        filename: 'template.csv',
        mimeType: 'text/csv',
        sizeBytes: 244,
        dataUrl: './assets/template.csv',
        description: 'Offline template',
      },
    },
    fileRef: { path: 'src/auth/login.ts', startLine: 10, endLine: 40, symbol: 'handleLogin' },
  },
  null,
  2
);

const STEPGUIDE_QUICKSTART_RESOURCE = `# Step Guide Studio - Agent Quickstart

Use Step Guide Studio whenever explaining a multi-step setup, PR/codebase walkthrough, bug reproduction, or SOP to a human so they get a clickable offline HTML walkthrough instead of a long Markdown wall of text.

## No Screenshots Required
You can build rich walkthroughs immediately from:
- \`note\` steps (clean prose, Markdown tables, checklists)
- \`code\` steps (syntax-highlighted copyable commands/snippets)
- \`diagram\` steps (clean inline SVG architecture or flow diagrams)
- Interactive \`widgets\` (\`checklist\`, \`templateText\`, \`quiz\`, \`accordion\`, \`links\`, \`attachment\`)
- \`fileRef\` code links (\`{ path, startLine, endLine, symbol }\`)

## 1-Call Create + Export HTML
Call \`stepguide_create\` with \`filePath\`, \`title\`, \`steps\`, and \`exportHtmlPath\` to write both the editable \`.stepguide\` source and a self-contained zero-network \`.html\` walkthrough in a single tool call.

## Batch Image / ZIP Bundles
Call \`stepguide_import_images\` on a folder or \`.zip\` archive of screenshots or Canva/Figma slides, then layer titles, notes, hotspots, and redactions via \`stepguide_edit\`.
`;

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'stepguide_read',
    description:
      'Use when inspecting an existing .stepguide walkthrough in the workspace without blowing up context with raw base64 images. Returns metadata, step summaries, natural image dimensions, code links, branching choices, offline widgets, and 0..10000 annotations.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Path to the .stepguide file.' },
        stepId: { type: 'string', description: 'Optional step ID to inspect in full.' },
        includeFull: {
          type: 'boolean',
          description: 'Return full prose, code, choices, widgets, and coordinates (still strips base64 data URIs).',
        },
      },
      required: ['filePath'],
    },
  },
  {
    name: 'stepguide_create',
    description:
      'Use when explaining a multi-step setup, onboarding flow, codebase/PR walkthrough, bug reproduction, or UI SOP to a human so they receive a clickable offline HTML guide instead of a long wall of text. Screenshots are optional: build rich visual guides directly from note, code, inline SVG diagram steps, interactive widgets, branching choices, and fileRef links. For image steps, use targets:[{box:{x,y,w,h},unit:"px",label:"Click Save"}] to auto-create highlight + numbered hotspot pairs from pixel coordinates (auto-scaled via screenshot natural dimensions or viewport:{width,height}), or pass permille 0..10000 annotations. Unknown fields throw explicit errors. Pass exportHtmlPath to write both .stepguide and standalone .html in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Destination .stepguide file path.' },
        title: { type: 'string', description: 'Guide title.' },
        subtitle: { type: 'string' },
        author: { type: 'string' },
        theme: {
          type: 'string',
          enum: ['paper-light', 'midnight-slate', 'warm-editorial', 'high-contrast'],
        },
        frameStyle: {
          type: 'string',
          enum: ['none', 'browser', 'window', 'minimal'],
        },
        defaultViewMode: { type: 'string', enum: ['tour', 'guide'] },
        steps: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              stepId: { type: 'string', description: 'Optional step ID (alias: id).' },
              id: { type: 'string' },
              kind: { type: 'string', enum: ['image', 'note', 'code', 'diagram'] },
              title: { type: 'string' },
              bodyMarkdown: { type: 'string' },
              imagePath: {
                type: 'string',
                description:
                  'Guide-relative or workspace-relative path to a PNG/WebP/JPEG/SVG image. Actual pixel dimensions are auto-detected.',
              },
              unit: {
                type: 'string',
                enum: ['permille', 'px'],
                description: 'Default coordinate unit for annotations/targets/redactBoxes on this step.',
              },
              viewport: {
                type: 'object',
                description: 'Optional CSS viewport {width,height} when unit:"px" coordinates use CSS pixels instead of natural image pixels.',
                properties: {
                  width: { type: 'number' },
                  height: { type: 'number' },
                },
                required: ['width', 'height'],
              },
              annotations: {
                type: 'array',
                description: ANNOTATION_SCHEMA_DESC,
                items: { type: 'object' },
              },
              targets: {
                type: 'array',
                description: TARGETS_SCHEMA_DESC,
                items: { type: 'object' },
              },
              redactBoxes: {
                type: 'array',
                description: REDACT_BOXES_SCHEMA_DESC,
                items: { type: 'object' },
              },
              choices: {
                type: 'array',
                description:
                  'Optional branching buttons in Tour mode: [{"id":"ch-1","label":"Using macOS","targetStepId":"step-03"}].',
                items: { type: 'object' },
              },
              widgets: {
                type: 'array',
                description: WIDGET_SCHEMA_DESC,
                items: { type: 'object' },
              },
              callout: {
                type: 'object',
                description: 'Step banner callout, e.g. {"tone":"tip","text":"Press Ctrl+S to save."}',
              },
              codeBlock: {
                type: 'object',
                description: 'Code snippet, e.g. {"language":"bash","code":"npm test","caption":"Run tests"}',
              },
              diagramSvg: { type: 'string' },
              fileRef: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  startLine: { type: 'number' },
                  endLine: { type: 'number' },
                  symbol: { type: 'string' },
                },
                required: ['path'],
              },
            },
            required: ['title'],
          },
        },
        overwrite: { type: 'boolean' },
        exportHtmlPath: {
          type: 'string',
          description:
            'Optional path for one-shot single-file interactive HTML export immediately after creating the .stepguide file.',
        },
        exportViewMode: {
          type: 'string',
          enum: ['tour', 'guide'],
          description: 'Optional default presentation mode for the one-shot HTML export.',
        },
        bakeRedactions: {
          type: 'boolean',
          description: 'When true with exportHtmlPath, destructively bake PNG redaction regions into pixels before exporting.',
        },
        allowUnbaked: {
          type: 'boolean',
          description: 'Allow one-shot HTML export even when redactions are not baked.',
        },
        returnDigest: {
          type: 'boolean',
          description: 'When false, omit the full compact digest and return only stepCount/stepIds/summary.',
        },
      },
      required: ['filePath', 'title'],
    },
  },
  {
    name: 'stepguide_edit',
    description:
      `Apply strict batch edits (updateMeta, addStep, updateStep, duplicateStep, deleteStep, reorderSteps, addAnnotation, deleteAnnotation, addWidget, deleteWidget) to an existing .stepguide file. Unknown fields and missing stepIds throw explicit errors. ${EDIT_OPS_EXAMPLE_DESC}`,
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Path to the .stepguide file to edit.' },
        operations: {
          type: 'array',
          items: {
            type: 'object',
            description: `${EDIT_OPS_EXAMPLE_DESC} ${ANNOTATION_SCHEMA_DESC} ${WIDGET_SCHEMA_DESC}`,
          },
          description: 'Ordered list of strict edit operations.',
        },
        returnDigest: {
          type: 'boolean',
          description: 'When false, omit the full digest and return only stepCount and changedStepIds.',
        },
      },
      required: ['filePath', 'operations'],
    },
  },
  {
    name: 'stepguide_import_images',
    description:
      'Turn a directory or .zip bundle of screenshots, Canva slides, or Figma PNG/SVG exports into ordered steps inside a new or existing .stepguide file (natural numeric order, auto-detected dimensions, SVGs imported as diagrams). With create:true, fails if filePath already exists unless overwrite:true is passed. Optionally pass manifest:[{image,title,bodyMarkdown,callout,targets,redactBoxes,unit,viewport}] for single-pass annotated imports, and exportHtmlPath for one-shot HTML export.',
    inputSchema: {
      type: 'object',
      properties: {
        sourcePath: {
          type: 'string',
          description: 'Workspace-relative or absolute path to an image directory or .zip archive.',
        },
        filePath: {
          type: 'string',
          description: 'Destination .stepguide file path.',
        },
        create: {
          type: 'boolean',
          description: 'When true, create a new .stepguide file (fails if filePath exists unless overwrite:true).',
        },
        overwrite: {
          type: 'boolean',
          description: 'When true with create:true, replace an existing .stepguide file at filePath.',
        },
        title: { type: 'string', description: 'Optional guide title when creating a new guide.' },
        subtitle: { type: 'string' },
        author: { type: 'string' },
        theme: {
          type: 'string',
          enum: ['paper-light', 'midnight-slate', 'warm-editorial', 'high-contrast'],
        },
        inline: {
          type: 'boolean',
          description: 'Embed directory images as inline data URIs instead of relative sidecar paths.',
        },
        svgAsImage: {
          type: 'boolean',
          description: 'Import .svg files as image steps (so hotspots can be placed on them) instead of diagram steps.',
        },
        manifest: {
          type: 'array',
          description:
            'Optional per-image metadata [{image:"01-login.png",title:"Sign In",bodyMarkdown:"...",callout?,targets?,redactBoxes?,unit?,viewport?}] applied in a single pass.',
          items: { type: 'object' },
        },
        exportHtmlPath: {
          type: 'string',
          description: 'Optional path to immediately export a single-file interactive HTML walkthrough.',
        },
        exportViewMode: { type: 'string', enum: ['tour', 'guide'] },
        returnDigest: {
          type: 'boolean',
          description: 'When false, omit the compact digest and return only counts, addedStepIds, and warnings.',
        },
      },
      required: ['sourcePath', 'filePath'],
    },
  },
  {
    name: 'stepguide_validate',
    description:
      'Validate a .stepguide file against Schema v1 AND run blind-agent quality lint checks: flags tiny annotation boxes (<10 permille), out-of-bounds coordinates, steps still titled like raw filenames, image steps with 0 annotations, duplicate image paths, missing sidecar images, and unbaked redactions. Pass fix:true to repair schema issues in place.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Path to the .stepguide file to validate and lint.' },
        fix: {
          type: 'boolean',
          description: 'When true, canonicalize and repair fixable schema issues back to disk.',
        },
      },
      required: ['filePath'],
    },
  },
  {
    name: 'stepguide_export',
    description:
      'Use to export a .stepguide file to a self-contained zero-network interactive HTML walkthrough, Markdown, Word (.docx), or PowerPoint (.pptx). Supports autonomous headless PNG redaction baking (bakeRedactions: true).',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Source .stepguide file path.' },
        format: { type: 'string', enum: ['html', 'markdown', 'docx', 'pptx'] },
        outputPath: { type: 'string' },
        viewMode: { type: 'string', enum: ['tour', 'guide'] },
        inlineImages: { type: 'boolean' },
        bakeRedactions: {
          type: 'boolean',
          description: 'When true, destructively bake PNG redactions into pixels before export.',
        },
        allowUnbaked: { type: 'boolean' },
      },
      required: ['filePath', 'format'],
    },
  },
];

function resolveDistRuntimeDir(): string {
  const selfDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    selfDir,
    path.resolve(selfDir, '../../dist'),
    path.resolve('dist'),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'viewer.js')) &&
      fs.existsSync(path.join(dir, 'viewer.css'))
    ) {
      return dir;
    }
  }
  return path.resolve('dist');
}

function readGuide(absPath: string): StepGuideV1 {
  const parsed: unknown = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  const validated = validateStepGuide(parsed, { fix: true });
  if (!validated.guide) {
    throw new Error(`Invalid .stepguide file: ${absPath}`);
  }
  return validated.guide;
}

function writeGuide(absPath: string, guide: StepGuideV1): number {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const serialized = serializeStepGuide(guide);
  fs.writeFileSync(absPath, serialized, 'utf8');
  return Buffer.byteLength(serialized, 'utf8');
}

function exportHtmlForGuideFile(
  guide: StepGuideV1,
  guideAbsPath: string,
  exportHtmlPathRaw: string,
  roots: readonly string[],
  options?: {
    viewMode?: ViewMode;
    bakeRedactions?: boolean;
    allowUnbaked?: boolean;
  }
): {
  path: string;
  absolutePath: string;
  bytes: number;
  viewMode: ViewMode;
  bakedStepIds: string[];
  missingAssets: string[];
} {
  const { absPath: htmlAbsPath } = resolveWorkspaceFilePath(exportHtmlPathRaw, roots);
  const hydrated = hydrateSidecarMedia(guide, path.dirname(guideAbsPath), {
    allowedRootDir: roots[0],
  });
  let exportGuide = hydrated.guide;
  let bakedStepIds: string[] = [];
  if (options?.bakeRedactions) {
    const baked = bakeStepGuideRedactionsInNode(exportGuide);
    exportGuide = baked.guide;
    bakedStepIds = baked.bakedStepIds;
  }
  const distDir = resolveDistRuntimeDir();
  const viewerJs = fs.readFileSync(path.join(distDir, 'viewer.js'), 'utf8');
  const viewerCss = fs.readFileSync(path.join(distDir, 'viewer.css'), 'utf8');
  const viewMode = options?.viewMode ?? exportGuide.defaultViewMode;
  const html = exportGuideToInteractiveHtml(exportGuide, {
    viewerJs,
    viewerCss,
    defaultViewMode: viewMode,
    allowUnbakedRedactions: Boolean(options?.allowUnbaked),
  });
  fs.mkdirSync(path.dirname(htmlAbsPath), { recursive: true });
  fs.writeFileSync(htmlAbsPath, html, 'utf8');
  return {
    path: exportHtmlPathRaw,
    absolutePath: htmlAbsPath,
    bytes: Buffer.byteLength(html, 'utf8'),
    viewMode,
    bakedStepIds,
    missingAssets: hydrated.missingAssets,
  };
}

export function executeMcpToolCall(
  name: string,
  args: Record<string, unknown>,
  rootDir: string
): unknown {
  const roots = [path.resolve(rootDir)];

  switch (name) {
    case 'stepguide_read': {
      const rawPath = String(args.filePath ?? args.path ?? '');
      const { absPath } = resolveWorkspaceFilePath(rawPath, roots);
      const guide = readGuide(absPath);
      const stepId = typeof args.stepId === 'string' ? args.stepId : undefined;
      const wantFull = Boolean(args.includeFull || args.full || stepId);
      return wantFull ? createFullDigest(guide, stepId) : createCompactDigest(guide);
    }

    case 'stepguide_create': {
      const rawPath = String(args.filePath ?? args.path ?? '');
      const { absPath } = resolveWorkspaceFilePath(rawPath, roots);
      if (!args.overwrite && fs.existsSync(absPath)) {
        throw new Error(`File already exists at ${rawPath}. Pass overwrite: true to replace it.`);
      }

      const guide = createEmptyGuide({
        title: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Untitled Step Guide',
        subtitle: typeof args.subtitle === 'string' ? args.subtitle : undefined,
        author: typeof args.author === 'string' ? args.author : undefined,
        theme: (args.theme as GuideThemeId | undefined) ?? 'paper-light',
        frameStyle: (args.frameStyle as FrameStyle | undefined) ?? 'browser',
        defaultViewMode: (args.defaultViewMode as ViewMode | undefined) ?? 'tour',
      });

      const guideDir = path.dirname(absPath);
      const rawSteps = Array.isArray(args.steps)
        ? (args.steps as Array<Record<string, unknown>>)
        : [];
      for (let i = 0; i < rawSteps.length; i += 1) {
        const step = buildStepFromAgentInput(
          rawSteps[i]!,
          guide.steps,
          guideDir,
          roots[0],
          `steps[${i}]`
        );
        guide.steps.push(step);
      }

      const validated = validateStepGuide(guide, { fix: true });
      if (!validated.guide || !validated.valid) {
        throw new Error('Created guide failed validation.');
      }
      const bytes = writeGuide(absPath, validated.guide);
      const exportHtmlPathRaw =
        typeof args.exportHtmlPath === 'string' && args.exportHtmlPath.trim()
          ? args.exportHtmlPath.trim()
          : undefined;
      const exportHtml = exportHtmlPathRaw
        ? exportHtmlForGuideFile(validated.guide, absPath, exportHtmlPathRaw, roots, {
            viewMode: args.exportViewMode as ViewMode | undefined,
            bakeRedactions: Boolean(args.bakeRedactions),
            allowUnbaked: Boolean(args.allowUnbaked),
          })
        : undefined;
      const stepCount = validated.guide.steps.length;
      const unbakedRedactionStepIds = validated.guide.steps
        .filter(s => s.annotations.some(a => a.type === 'redaction') && !s.media?.redactionsBaked)
        .map(s => s.id);
      const summary = exportHtml
        ? `Created "${validated.guide.title}" (${stepCount} steps) at ${absPath} and exported offline HTML (${Math.round(exportHtml.bytes / 1024)} KB) to ${exportHtml.absolutePath}.`
        : `Created "${validated.guide.title}" (${stepCount} steps) at ${absPath}.`;
      return {
        created: rawPath,
        absolutePath: absPath,
        stepCount,
        stepIds: validated.guide.steps.map(s => s.id),
        unbakedRedactionStepIds,
        bytes,
        ...(exportHtml ? { exportHtml } : {}),
        summary,
        ...(args.returnDigest === false ? {} : { digest: createCompactDigest(validated.guide) }),
      };
    }

    case 'stepguide_import_images': {
      const sourceRaw = String(args.sourcePath ?? args.source ?? '');
      const guideRaw = String(args.filePath ?? args.path ?? '');
      const { absPath: sourceAbsPath } = resolveWorkspaceFilePath(sourceRaw, roots);
      const { absPath: guideAbsPath } = resolveWorkspaceFilePath(guideRaw, roots);
      const imported = importImagesBundleSync({
        sourceAbsPath,
        guideAbsPath,
        create: Boolean(args.create),
        overwrite: Boolean(args.overwrite),
        title: typeof args.title === 'string' ? args.title : undefined,
        subtitle: typeof args.subtitle === 'string' ? args.subtitle : undefined,
        author: typeof args.author === 'string' ? args.author : undefined,
        theme: args.theme as GuideThemeId | undefined,
        inline: Boolean(args.inline),
        svgAsImage: Boolean(args.svgAsImage),
        manifest: Array.isArray(args.manifest)
          ? (args.manifest as ImportManifestEntry[])
          : undefined,
      });
      const bytes = writeGuide(guideAbsPath, imported.guide);
      const exportHtmlPathRaw =
        typeof args.exportHtmlPath === 'string' && args.exportHtmlPath.trim()
          ? args.exportHtmlPath.trim()
          : undefined;
      const exportHtml = exportHtmlPathRaw
        ? exportHtmlForGuideFile(imported.guide, guideAbsPath, exportHtmlPathRaw, roots, {
            viewMode: args.exportViewMode as ViewMode | undefined,
          })
        : undefined;
      const stepCount = imported.guide.steps.length;
      const summary = exportHtml
        ? `Imported ${imported.imageCount} image(s) and ${imported.diagramCount} diagram(s) into ${guideAbsPath} (${stepCount} total steps) and exported offline HTML to ${exportHtml.absolutePath}.`
        : `Imported ${imported.imageCount} image(s) and ${imported.diagramCount} diagram(s) into ${guideAbsPath} (${stepCount} total steps).`;
      return {
        guidePath: guideRaw,
        absolutePath: guideAbsPath,
        source: sourceRaw,
        imageCount: imported.imageCount,
        diagramCount: imported.diagramCount,
        addedStepIds: imported.addedStepIds,
        stepCount,
        bytes,
        warnings: imported.warnings,
        ...(exportHtml ? { exportHtml } : {}),
        summary,
        ...(args.returnDigest === false ? {} : { digest: createCompactDigest(imported.guide) }),
      };
    }

    case 'stepguide_edit': {
      const rawPath = String(args.filePath ?? args.path ?? '');
      const { absPath } = resolveWorkspaceFilePath(rawPath, roots);
      const guide = readGuide(absPath);
      const ops = (Array.isArray(args.operations)
        ? args.operations
        : Array.isArray(args.ops)
          ? args.ops
          : []) as LmEditOp[];
      const updated = applyLmEditOps(
        guide,
        ops,
        new Date().toISOString(),
        path.dirname(absPath),
        roots[0]
      );
      writeGuide(absPath, updated);
      const changedStepIds = collectChangedStepIds(guide, updated);
      const unbakedRedactionStepIds = updated.steps
        .filter(s => s.annotations.some(a => a.type === 'redaction') && !s.media?.redactionsBaked)
        .map(s => s.id);
      return {
        updated: rawPath,
        stepCount: updated.steps.length,
        changedStepIds,
        unbakedRedactionStepIds,
        ...(args.returnDigest === false ? {} : { digest: createCompactDigest(updated) }),
      };
    }

    case 'stepguide_validate': {
      const rawPath = String(args.filePath ?? args.path ?? '');
      const { absPath } = resolveWorkspaceFilePath(rawPath, roots);
      const rawParsed: unknown = JSON.parse(fs.readFileSync(absPath, 'utf8'));
      const fix = Boolean(args.fix);
      const validated = validateStepGuide(rawParsed, { fix });
      if (fix && validated.guide) {
        writeGuide(absPath, validated.guide);
      }
      const lintGuide =
        validated.guide ?? validateStepGuide(rawParsed, { fix: true }).guide;
      const missingSidecarAssets = lintGuide
        ? findMissingSidecarAssets(lintGuide, path.dirname(absPath))
        : [];
      const lintReport = lintGuide
        ? lintStepGuide(lintGuide, { rawInput: rawParsed, missingSidecarAssets })
        : { issues: [], counts: { error: 0, warning: 0, info: 0 } };
      return {
        filePath: rawPath,
        valid: validated.valid && lintReport.counts.error === 0,
        schemaValid: validated.valid,
        fixed: Boolean(fix && validated.guide),
        schemaIssues: validated.issues,
        lintIssues: lintReport.issues,
        lintCounts: lintReport.counts,
        summary: `Validation ${validated.valid ? 'passed' : 'failed'} (${validated.issues.length} schema issue(s), ${lintReport.issues.length} quality lint issue(s)).`,
      };
    }

    case 'stepguide_export': {
      const rawPath = String(args.filePath ?? args.path ?? '');
      const format =
        args.format === 'markdown' ||
        args.format === 'docx' ||
        args.format === 'pptx'
          ? args.format
          : 'html';
      const { absPath, rootDir: resolvedRoot } = resolveWorkspaceFilePath(rawPath, roots);
      const guide = readGuide(absPath);
      const hydrated = hydrateSidecarMedia(guide, path.dirname(absPath), {
        allowedRootDir: resolvedRoot,
      });

      let exportGuide = hydrated.guide;
      let bakedStepIds: string[] = [];
      if (args.bakeRedactions) {
        const baked = bakeStepGuideRedactionsInNode(exportGuide);
        exportGuide = baked.guide;
        bakedStepIds = baked.bakedStepIds;
      }

      const defaultExt =
        format === 'html'
          ? '.html'
          : format === 'docx'
            ? '.docx'
            : format === 'pptx'
              ? '.pptx'
              : '.md';
      const targetOutRaw =
        typeof args.outputPath === 'string' && args.outputPath.trim()
          ? args.outputPath.trim()
          : rawPath.replace(/\.stepguide$/i, '') + defaultExt;
      const { absPath: outAbsPath } = resolveWorkspaceFilePath(targetOutRaw, roots);
      fs.mkdirSync(path.dirname(outAbsPath), { recursive: true });

      if (format === 'docx' || format === 'pptx') {
        const bytes =
          format === 'docx'
            ? exportGuideToDocxBytes(exportGuide, {
                allowUnbakedRedactions: Boolean(args.allowUnbaked),
              })
            : exportGuideToPptxBytes(exportGuide, {
                allowUnbakedRedactions: Boolean(args.allowUnbaked),
              });
        fs.writeFileSync(outAbsPath, bytes);
        return {
          exported: targetOutRaw,
          absolutePath: outAbsPath,
          format,
          stepCount: exportGuide.steps.length,
          bytes: bytes.byteLength,
          bakedStepIds,
          missingAssets: hydrated.missingAssets,
          summary: `Exported "${exportGuide.title}" (${exportGuide.steps.length} steps) as ${format.toUpperCase()} (${Math.round(bytes.byteLength / 1024)} KB) to ${outAbsPath}.`,
        };
      }

      if (format === 'html') {
        const distDir = resolveDistRuntimeDir();
        const viewerJs = fs.readFileSync(path.join(distDir, 'viewer.js'), 'utf8');
        const viewerCss = fs.readFileSync(path.join(distDir, 'viewer.css'), 'utf8');
        const html = exportGuideToInteractiveHtml(exportGuide, {
          viewerJs,
          viewerCss,
          defaultViewMode:
            (args.viewMode as ViewMode | undefined) ??
            (args.defaultMode as ViewMode | undefined) ??
            exportGuide.defaultViewMode,
          allowUnbakedRedactions: Boolean(args.allowUnbaked),
        });
        fs.writeFileSync(outAbsPath, html, 'utf8');
        const htmlBytes = Buffer.byteLength(html, 'utf8');
        return {
          exported: targetOutRaw,
          absolutePath: outAbsPath,
          format: 'html',
          stepCount: exportGuide.steps.length,
          bytes: htmlBytes,
          bakedStepIds,
          missingAssets: hydrated.missingAssets,
          summary: `Exported "${exportGuide.title}" (${exportGuide.steps.length} steps) as offline interactive HTML (${Math.round(htmlBytes / 1024)} KB) to ${outAbsPath}.`,
        };
      }

      const exported = exportGuideToMarkdown(exportGuide, {
        assetMode: args.inlineImages ? 'inline' : 'relative',
        assetsDir: './assets',
        allowUnbakedRedactions: Boolean(args.allowUnbaked),
      });
      fs.writeFileSync(outAbsPath, exported.markdown, 'utf8');

      let assetsWritten = 0;
      if (!args.inlineImages && exported.assets.length > 0) {
        const assetsDir = path.join(path.dirname(outAbsPath), 'assets');
        fs.mkdirSync(assetsDir, { recursive: true });
        for (const asset of exported.assets) {
          const decoded = decodeDataUrlToBuffer(asset.dataUrl);
          if (!decoded) continue;
          fs.writeFileSync(path.join(assetsDir, asset.filename), decoded.buffer);
          assetsWritten += 1;
        }
      }

      const mdBytes = Buffer.byteLength(exported.markdown, 'utf8');
      return {
        exported: targetOutRaw,
        absolutePath: outAbsPath,
        format: 'markdown',
        stepCount: exportGuide.steps.length,
        bytes: mdBytes,
        assetsWritten,
        bakedStepIds,
        missingAssets: hydrated.missingAssets,
        summary: `Exported "${exportGuide.title}" (${exportGuide.steps.length} steps) as Markdown to ${outAbsPath}.`,
      };
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export function handleMcpRequest(
  req: JsonRpcRequest,
  rootDir: string
): JsonRpcResponse | null {
  const id = req.id ?? null;

  // Notifications have no id and require no response
  if (req.id === undefined && req.method.startsWith('notifications/')) {
    return null;
  }

  try {
    switch (req.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: {},
              prompts: {},
              resources: {},
            },
            serverInfo: {
              name: 'step-guide-studio',
              version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.5.2',
            },
          },
        };

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: MCP_TOOLS,
          },
        };

      case 'prompts/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            prompts: MCP_PROMPTS,
          },
        };

      case 'prompts/get': {
        const params = req.params ?? {};
        const promptName = typeof params.name === 'string' ? params.name : '';
        const promptArgs =
          params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        if (promptName !== 'explain_as_walkthrough') {
          return {
            jsonrpc: '2.0',
            id,
            error: {
              code: -32602,
              message: `Unknown prompt: ${promptName}`,
            },
          };
        }
        const topic =
          typeof promptArgs.topic === 'string' && promptArgs.topic.trim()
            ? promptArgs.topic.trim()
            : 'this workflow';
        const audience =
          typeof promptArgs.audience === 'string' && promptArgs.audience.trim()
            ? promptArgs.audience.trim()
            : 'a teammate';
        const outputDir =
          typeof promptArgs.outputDir === 'string' && promptArgs.outputDir.trim()
            ? promptArgs.outputDir.trim()
            : './guides';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            description: MCP_PROMPTS[0]!.description,
            messages: [
              {
                role: 'user',
                content: {
                  type: 'text',
                  text:
                    `Explain "${topic}" for ${audience} as a crisp, clickable offline interactive walkthrough using the stepguide_create tool (with exportHtmlPath set so both .stepguide and standalone .html are written under ${outputDir} in one call).\n\n` +
                    `Guidelines:\n` +
                    `- No screenshots are required: combine note steps, copyable code steps, clean inline SVG diagram steps, interactive checklists/quizzes/FAQ accordions, and fileRef code links.\n` +
                    `- If screenshots exist in the workspace, attach them via imagePath and add 0..10000 permille hotspots or redactions (with bakeRedactions: true).\n` +
                    `- Finish by giving the human the exact output path to open the standalone .html walkthrough in their browser.`,
                },
              },
            ],
          },
        };
      }

      case 'resources/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resources: MCP_RESOURCES,
          },
        };

      case 'resources/read': {
        const params = req.params ?? {};
        const uri = typeof params.uri === 'string' ? params.uri : '';
        if (uri === 'stepguide://schema') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: STEPGUIDE_SCHEMA_RESOURCE,
                },
              ],
            },
          };
        }
        if (uri === 'stepguide://quickstart') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'text/markdown',
                  text: STEPGUIDE_QUICKSTART_RESOURCE,
                },
              ],
            },
          };
        }
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32602,
            message: `Unknown resource URI: ${uri}`,
          },
        };
      }

      case 'tools/call': {
        const params = req.params ?? {};
        const toolName = typeof params.name === 'string' ? params.name : '';
        const toolArgs =
          params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        try {
          const output = executeMcpToolCall(toolName, toolArgs, rootDir);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(output, null, 2),
                },
              ],
            },
          };
        } catch (err) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: err instanceof Error ? err.message : String(err),
                },
              ],
            },
          };
        }
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32601,
            message: `Method not found: ${req.method}`,
          },
        };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

/**
 * Starts the newline-delimited JSON-RPC 2.0 MCP server over stdin/stdout.
 */
export function runStdioMcpServer(rootDir: string): void {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on('line', line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      const errResp: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON' },
      };
      process.stdout.write(JSON.stringify(errResp) + '\n');
      return;
    }

    const response = handleMcpRequest(parsed, rootDir);
    if (response) {
      process.stdout.write(JSON.stringify(response) + '\n');
    }
  });
}
