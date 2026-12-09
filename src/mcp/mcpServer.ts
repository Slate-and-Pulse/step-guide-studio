import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  type FrameStyle,
  type GuideThemeId,
  type StepChoice,
  type StepFileRef,
  type StepGuideV1,
  type StepItem,
  type StepKind,
  type ViewMode,
  createEmptyGuide,
  nextStepId,
  serializeStepGuide,
} from '../core/schema.js';
import {
  createCompactDigest,
  createFullDigest,
  validateStepGuide,
} from '../core/validate.js';
import { exportGuideToDocxBytes } from '../export/docxExporter.js';
import { exportGuideToInteractiveHtml } from '../export/htmlExporter.js';
import { exportGuideToMarkdown } from '../export/markdownExporter.js';
import { exportGuideToPptxBytes } from '../export/pptxExporter.js';
import { bakeStepGuideRedactionsInNode } from '../media/nodeRedactionBaker.js';
import {
  type LmEditOp,
  applyLmEditOps,
  buildStepMediaFromPath,
  normalizeRawAnnotations,
  normalizeRawWidgets,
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
  'Normalized integer permille coordinates (0..10000 where 0=left/top edge, 5000=center, 10000=right/bottom edge; scales cleanly across any screenshot size). ' +
  'Examples: ' +
  'hotspot: {"type":"hotspot","x":5000,"y":4200,"label":"Click Install","advanceOnClick":true}; ' +
  'highlight: {"type":"highlight","x":2000,"y":3000,"w":2400,"h":800,"color":"amber"}; ' +
  'arrow: {"type":"arrow","x1":2000,"y1":2000,"x2":4800,"y2":4100,"color":"accent"}; ' +
  'callout: {"type":"callout","x":6200,"y":2800,"text":"Restart after install"}; ' +
  'redaction: {"type":"redaction","x":1500,"y":6000,"w":3000,"h":500,"mode":"pixelate","strength":6}; ' +
  'zoomLoupe: {"type":"zoomLoupe","x":4000,"y":3500,"w":1800,"h":1200,"zoomFactor":2}.';

const WIDGET_SCHEMA_DESC =
  'Optional offline interactive step widgets. Supported types: ' +
  'attachment: {"type":"attachment","filename":"template.csv","mimeType":"text/csv","sizeBytes":244,"dataUrl":"./assets/template.csv","description":"Optional note"}; ' +
  'checklist: {"type":"checklist","heading":"Before submit","items":[{"id":"c1","text":"Attach receipts","checked":false}]}; ' +
  'templateText: {"type":"templateText","title":"Approval Note","body":"Hi {{Manager}}, ...","placeholders":["Manager"]}; ' +
  'quiz: {"type":"quiz","question":"Which button?","options":[{"id":"a","label":"Save"},{"id":"b","label":"Cancel"}],"correctOptionId":"a","explanation":"Save keeps your changes."}; ' +
  'accordion: {"type":"accordion","items":[{"id":"q1","title":"Need help?","bodyMarkdown":"Contact IT."}]}; ' +
  'links: {"type":"links","heading":"Quick Links","items":[{"id":"l1","label":"Open Portal","url":"https://example.com"}]}.';

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'stepguide_read',
    description:
      'Read and inspect a .stepguide file in the workspace. Returns metadata, step summaries, natural image dimensions, code links, branching choices, offline step widgets, and annotations (0..10000 permille coordinates) without large base64 blobs.',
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
      'Create a new deterministic .stepguide walkthrough in one pass with screenshots (actual PNG/WebP/JPEG/SVG dimensions auto-detected), annotations (0..10000 normalized permille scale), notes, code blocks, SVG diagrams, branching choices, offline step widgets, and clickable workspace fileRef links.',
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
              id: { type: 'string' },
              kind: { type: 'string', enum: ['image', 'note', 'code', 'diagram'] },
              title: { type: 'string' },
              bodyMarkdown: { type: 'string' },
              imagePath: {
                type: 'string',
                description:
                  'Guide-relative or workspace-relative path to a PNG/WebP/JPEG/SVG image. Actual pixel dimensions are auto-detected.',
              },
              annotations: {
                type: 'array',
                description: ANNOTATION_SCHEMA_DESC,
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
      },
      required: ['filePath', 'title'],
    },
  },
  {
    name: 'stepguide_edit',
    description:
      'Apply batch edit operations (updateMeta, addStep, updateStep, deleteStep, reorderSteps, addAnnotation, deleteAnnotation, addWidget, deleteWidget) to an existing .stepguide file. Passing imagePath in updateStep replaces the screenshot (auto-detecting new dimensions) while preserving all existing 0..10000 annotations.',
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Path to the .stepguide file to edit.' },
        operations: {
          type: 'array',
          items: {
            type: 'object',
            description: `${ANNOTATION_SCHEMA_DESC} ${WIDGET_SCHEMA_DESC}`,
          },
          description: 'Ordered list of edit operations.',
        },
      },
      required: ['filePath', 'operations'],
    },
  },
  {
    name: 'stepguide_export',
    description:
      'Export a .stepguide file to a self-contained single-file interactive HTML walkthrough, Markdown, Word (.docx), or PowerPoint (.pptx). Supports autonomous headless PNG redaction baking (bakeRedactions: true).',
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

function writeGuide(absPath: string, guide: StepGuideV1): void {
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, serializeStepGuide(guide), 'utf8');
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
      for (const rawStep of rawSteps) {
        const id =
          typeof rawStep.id === 'string' && rawStep.id.trim()
            ? rawStep.id.trim()
            : nextStepId(guide.steps);
        const title =
          typeof rawStep.title === 'string' && rawStep.title.trim()
            ? rawStep.title.trim()
            : `Step ${guide.steps.length + 1}`;
        const imagePath =
          typeof rawStep.imagePath === 'string' && rawStep.imagePath.trim()
            ? rawStep.imagePath.trim()
            : undefined;
        const media = imagePath
          ? buildStepMediaFromPath(imagePath, guideDir, title, roots[0])
          : undefined;
        const kind: StepKind =
          (rawStep.kind as StepKind | undefined) ??
          (media
            ? 'image'
            : rawStep.codeBlock
              ? 'code'
              : rawStep.diagramSvg
                ? 'diagram'
                : 'note');
        const fileRef =
          rawStep.fileRef && typeof rawStep.fileRef === 'object'
            ? (rawStep.fileRef as StepFileRef)
            : undefined;
        const annotations = Array.isArray(rawStep.annotations)
          ? normalizeRawAnnotations(rawStep.annotations as Record<string, unknown>[])
          : [];

        const step: StepItem = {
          id,
          kind,
          title,
          ...(typeof rawStep.bodyMarkdown === 'string'
            ? { bodyMarkdown: rawStep.bodyMarkdown }
            : {}),
          ...(rawStep.callout && typeof rawStep.callout === 'object'
            ? { callout: rawStep.callout as StepItem['callout'] }
            : {}),
          ...(media ? { media } : {}),
          ...(rawStep.codeBlock && typeof rawStep.codeBlock === 'object'
            ? { codeBlock: rawStep.codeBlock as StepItem['codeBlock'] }
            : {}),
          ...(typeof rawStep.diagramSvg === 'string'
            ? { diagramSvg: rawStep.diagramSvg }
            : {}),
          annotations,
          ...(Array.isArray(rawStep.choices) && rawStep.choices.length > 0
            ? { choices: rawStep.choices as StepChoice[] }
            : {}),
          ...(Array.isArray(rawStep.widgets) && rawStep.widgets.length > 0
            ? { widgets: normalizeRawWidgets(rawStep.widgets as Record<string, unknown>[]) }
            : {}),
          metadata: {
            source: 'agent',
            ...(fileRef ? { fileRef } : {}),
          },
        };
        guide.steps.push(step);
      }

      const validated = validateStepGuide(guide, { fix: true });
      if (!validated.guide || !validated.valid) {
        throw new Error('Created guide failed validation.');
      }
      writeGuide(absPath, validated.guide);
      return {
        created: rawPath,
        digest: createCompactDigest(validated.guide),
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
      return {
        updated: rawPath,
        digest: createCompactDigest(updated),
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
          format,
          bytes: bytes.byteLength,
          bakedStepIds,
          missingAssets: hydrated.missingAssets,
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
        return {
          exported: targetOutRaw,
          format: 'html',
          bytes: Buffer.byteLength(html, 'utf8'),
          bakedStepIds,
          missingAssets: hydrated.missingAssets,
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

      return {
        exported: targetOutRaw,
        format: 'markdown',
        assetsWritten,
        bakedStepIds,
        missingAssets: hydrated.missingAssets,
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
            },
            serverInfo: {
              name: 'step-guide-studio',
              version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.3.3',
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
