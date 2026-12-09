import fs from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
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
import { importImagesBundleSync } from '../media/nodeBundleImport.js';
import { bakeStepGuideRedactionsInNode } from '../media/nodeRedactionBaker.js';
import {
  type LmEditOp,
  applyLmEditOps,
  buildStepMediaFromPath,
  normalizeRawAnnotations,
  normalizeRawWidgets,
  resolveWorkspaceFilePath,
} from './lmOps.js';
import {
  decodeDataUrlToBuffer,
  hydrateSidecarMedia,
} from './sidecarBridge.js';
import {
  STEP_GUIDE_VIEW_TYPE,
  readExtensionDistText,
} from './stepGuideEditorProvider.js';

export { type LmEditOp, applyLmEditOps, resolveWorkspaceFilePath };

function getWorkspaceRootPaths(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).map(f => f.uri.fsPath);
}

function textResult(payload: unknown): vscode.LanguageModelToolResult {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(text)]);
}

async function readGuideFile(absPath: string): Promise<StepGuideV1> {
  const bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(absPath));
  const parsed: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'));
  const validated = validateStepGuide(parsed, { fix: true });
  if (!validated.guide) {
    throw new Error(`Invalid .stepguide file: ${absPath}`);
  }
  return validated.guide;
}

async function writeGuideFile(absPath: string, guide: StepGuideV1): Promise<void> {
  const dirUri = vscode.Uri.file(path.dirname(absPath));
  await vscode.workspace.fs.createDirectory(dirUri);
  const json = serializeStepGuide(guide);
  await vscode.workspace.fs.writeFile(vscode.Uri.file(absPath), Buffer.from(json, 'utf8'));
}

interface ReadToolInput {
  filePath?: string;
  path?: string;
  stepId?: string;
  includeFull?: boolean;
  full?: boolean;
}

interface CreateToolInput {
  filePath?: string;
  path?: string;
  title: string;
  subtitle?: string;
  author?: string;
  theme?: GuideThemeId;
  frameStyle?: FrameStyle;
  defaultViewMode?: ViewMode;
  steps?: Array<{
    id?: string;
    kind?: StepKind;
    title: string;
    bodyMarkdown?: string;
    imagePath?: string;
    callout?: StepItem['callout'];
    codeBlock?: StepItem['codeBlock'];
    diagramSvg?: string;
    fileRef?: StepFileRef;
    annotations?: Array<Record<string, unknown>>;
    choices?: StepChoice[];
    widgets?: Array<Record<string, unknown>>;
  }>;
  overwrite?: boolean;
  openInEditor?: boolean;
  exportHtmlPath?: string;
  exportViewMode?: ViewMode;
  bakeRedactions?: boolean;
  allowUnbaked?: boolean;
}

interface ImportImagesToolInput {
  sourcePath?: string;
  source?: string;
  filePath?: string;
  path?: string;
  create?: boolean;
  title?: string;
  subtitle?: string;
  author?: string;
  theme?: GuideThemeId;
  inline?: boolean;
  svgAsImage?: boolean;
  openInEditor?: boolean;
  exportHtmlPath?: string;
  exportViewMode?: ViewMode;
}

interface EditToolInput {
  filePath?: string;
  path?: string;
  operations?: LmEditOp[];
  ops?: LmEditOp[];
}

interface ExportToolInput {
  filePath?: string;
  path?: string;
  format: 'html' | 'markdown' | 'docx' | 'pptx';
  outputPath?: string;
  viewMode?: ViewMode;
  defaultMode?: ViewMode;
  inlineImages?: boolean;
  bakeRedactions?: boolean;
  allowUnbaked?: boolean;
}

export function registerStepGuideLmTools(
  context: vscode.ExtensionContext
): vscode.Disposable[] {
  if (typeof vscode.lm?.registerTool !== 'function') {
    return [];
  }

  const disposables: vscode.Disposable[] = [];

  disposables.push(
    vscode.lm.registerTool<ReadToolInput>('stepguide_read', {
      prepareInvocation(options) {
        const target = options.input.filePath || options.input.path || '.stepguide';
        return { invocationMessage: `Reading Step Guide ${target}` };
      },
      async invoke(options) {
        const rawPath = options.input.filePath || options.input.path || '';
        const { absPath } = resolveWorkspaceFilePath(rawPath, getWorkspaceRootPaths());
        const guide = await readGuideFile(absPath);
        const wantFull = Boolean(options.input.includeFull || options.input.full || options.input.stepId);
        const digest = wantFull
          ? createFullDigest(guide, options.input.stepId)
          : createCompactDigest(guide);
        return textResult(digest);
      },
    })
  );

  disposables.push(
    vscode.lm.registerTool<CreateToolInput>('stepguide_create', {
      prepareInvocation(options) {
        const target = options.input.filePath || options.input.path || '.stepguide';
        return { invocationMessage: `Creating Step Guide at ${target}` };
      },
      async invoke(options) {
        const rawPath = options.input.filePath || options.input.path || '';
        const { absPath, rootDir } = resolveWorkspaceFilePath(rawPath, getWorkspaceRootPaths());

        if (!options.input.overwrite && fs.existsSync(absPath)) {
          throw new Error(
            `File already exists at ${rawPath}. Pass overwrite: true to replace it.`
          );
        }

        const guide = createEmptyGuide({
          title: options.input.title || 'Untitled Step Guide',
          subtitle: options.input.subtitle,
          author: options.input.author,
          theme: options.input.theme ?? 'paper-light',
          frameStyle: options.input.frameStyle ?? 'browser',
          defaultViewMode: options.input.defaultViewMode ?? 'tour',
        });

        if (Array.isArray(options.input.steps)) {
          const guideDir = path.dirname(absPath);
          for (const rawStep of options.input.steps) {
            const id = rawStep.id?.trim() || nextStepId(guide.steps);
            const stepTitle = rawStep.title || `Step ${guide.steps.length + 1}`;
            const media = rawStep.imagePath
              ? buildStepMediaFromPath(rawStep.imagePath, guideDir, stepTitle, rootDir)
              : undefined;
            const kind: StepKind =
              rawStep.kind ??
              (media
                ? 'image'
                : rawStep.codeBlock
                  ? 'code'
                  : rawStep.diagramSvg
                    ? 'diagram'
                    : 'note');
            const step: StepItem = {
              id,
              kind,
              title: stepTitle,
              ...(rawStep.bodyMarkdown ? { bodyMarkdown: rawStep.bodyMarkdown } : {}),
              ...(rawStep.callout ? { callout: rawStep.callout } : {}),
              ...(rawStep.codeBlock ? { codeBlock: rawStep.codeBlock } : {}),
              ...(rawStep.diagramSvg ? { diagramSvg: rawStep.diagramSvg } : {}),
              ...(media ? { media } : {}),
              annotations: Array.isArray(rawStep.annotations)
                ? normalizeRawAnnotations(rawStep.annotations)
                : [],
              ...(Array.isArray(rawStep.choices) && rawStep.choices.length > 0
                ? { choices: rawStep.choices }
                : {}),
              ...(Array.isArray(rawStep.widgets) && rawStep.widgets.length > 0
                ? { widgets: normalizeRawWidgets(rawStep.widgets) }
                : {}),
              metadata: {
                source: 'agent',
                ...(rawStep.fileRef ? { fileRef: rawStep.fileRef } : {}),
              },
            };
            guide.steps.push(step);
          }
        }

        const validated = validateStepGuide(guide, { fix: true });
        if (!validated.guide || !validated.valid) {
          throw new Error('Created guide failed validation.');
        }

        await writeGuideFile(absPath, validated.guide);

        let exportHtml:
          | {
              path: string;
              absolutePath: string;
              bytes: number;
              viewMode: ViewMode;
              bakedStepIds: string[];
              missingAssets: string[];
            }
          | undefined;
        if (options.input.exportHtmlPath?.trim()) {
          const exportRaw = options.input.exportHtmlPath.trim();
          const { absPath: htmlAbsPath } = resolveWorkspaceFilePath(
            exportRaw,
            getWorkspaceRootPaths()
          );
          const hydrated = hydrateSidecarMedia(validated.guide, path.dirname(absPath), {
            allowedRootDir: rootDir,
          });
          let exportGuide = hydrated.guide;
          let bakedStepIds: string[] = [];
          if (options.input.bakeRedactions) {
            const baked = bakeStepGuideRedactionsInNode(exportGuide);
            exportGuide = baked.guide;
            bakedStepIds = baked.bakedStepIds;
          }
          const [viewerJs, viewerCss] = await Promise.all([
            readExtensionDistText(context.extensionUri, 'viewer.js'),
            readExtensionDistText(context.extensionUri, 'viewer.css'),
          ]);
          const viewMode = options.input.exportViewMode ?? exportGuide.defaultViewMode;
          const html = exportGuideToInteractiveHtml(exportGuide, {
            viewerJs,
            viewerCss,
            defaultViewMode: viewMode,
            allowUnbakedRedactions: Boolean(options.input.allowUnbaked),
          });
          await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(htmlAbsPath)));
          await vscode.workspace.fs.writeFile(
            vscode.Uri.file(htmlAbsPath),
            Buffer.from(html, 'utf8')
          );
          exportHtml = {
            path: exportRaw,
            absolutePath: htmlAbsPath,
            bytes: Buffer.byteLength(html, 'utf8'),
            viewMode,
            bakedStepIds,
            missingAssets: hydrated.missingAssets,
          };
        }

        if (options.input.openInEditor) {
          await vscode.commands.executeCommand(
            'vscode.openWith',
            vscode.Uri.file(absPath),
            STEP_GUIDE_VIEW_TYPE
          );
        }

        const stepCount = validated.guide.steps.length;
        const summary = exportHtml
          ? `Created "${validated.guide.title}" (${stepCount} steps) at ${absPath} and exported offline HTML (${Math.round(exportHtml.bytes / 1024)} KB) to ${exportHtml.absolutePath}.`
          : `Created "${validated.guide.title}" (${stepCount} steps) at ${absPath}.`;

        return textResult({
          created: rawPath,
          absolutePath: absPath,
          stepCount,
          ...(exportHtml ? { exportHtml } : {}),
          summary,
          digest: createCompactDigest(validated.guide),
        });
      },
    })
  );

  disposables.push(
    vscode.lm.registerTool<ImportImagesToolInput>('stepguide_import_images', {
      prepareInvocation(options) {
        const src = options.input.sourcePath || options.input.source || 'images';
        const target = options.input.filePath || options.input.path || '.stepguide';
        return { invocationMessage: `Importing images from ${src} into ${target}` };
      },
      async invoke(options) {
        const roots = getWorkspaceRootPaths();
        const srcRaw = options.input.sourcePath || options.input.source || '';
        const guideRaw = options.input.filePath || options.input.path || '';
        const { absPath: sourceAbsPath } = resolveWorkspaceFilePath(srcRaw, roots);
        const { absPath: guideAbsPath, rootDir } = resolveWorkspaceFilePath(guideRaw, roots);

        const imported = importImagesBundleSync({
          sourceAbsPath,
          guideAbsPath,
          create: Boolean(options.input.create),
          title: options.input.title,
          subtitle: options.input.subtitle,
          author: options.input.author,
          theme: options.input.theme,
          inline: Boolean(options.input.inline),
          svgAsImage: Boolean(options.input.svgAsImage),
        });
        await writeGuideFile(guideAbsPath, imported.guide);

        let exportHtml:
          | {
              path: string;
              absolutePath: string;
              bytes: number;
              viewMode: ViewMode;
            }
          | undefined;
        if (options.input.exportHtmlPath?.trim()) {
          const exportRaw = options.input.exportHtmlPath.trim();
          const { absPath: htmlAbsPath } = resolveWorkspaceFilePath(exportRaw, roots);
          const hydrated = hydrateSidecarMedia(imported.guide, path.dirname(guideAbsPath), {
            allowedRootDir: rootDir,
          });
          const [viewerJs, viewerCss] = await Promise.all([
            readExtensionDistText(context.extensionUri, 'viewer.js'),
            readExtensionDistText(context.extensionUri, 'viewer.css'),
          ]);
          const viewMode = options.input.exportViewMode ?? hydrated.guide.defaultViewMode;
          const html = exportGuideToInteractiveHtml(hydrated.guide, {
            viewerJs,
            viewerCss,
            defaultViewMode: viewMode,
          });
          await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(htmlAbsPath)));
          await vscode.workspace.fs.writeFile(
            vscode.Uri.file(htmlAbsPath),
            Buffer.from(html, 'utf8')
          );
          exportHtml = {
            path: exportRaw,
            absolutePath: htmlAbsPath,
            bytes: Buffer.byteLength(html, 'utf8'),
            viewMode,
          };
        }

        if (options.input.openInEditor) {
          await vscode.commands.executeCommand(
            'vscode.openWith',
            vscode.Uri.file(guideAbsPath),
            STEP_GUIDE_VIEW_TYPE
          );
        }

        return textResult({
          guidePath: guideRaw,
          absolutePath: guideAbsPath,
          source: srcRaw,
          imageCount: imported.imageCount,
          diagramCount: imported.diagramCount,
          addedStepIds: imported.addedStepIds,
          stepCount: imported.guide.steps.length,
          warnings: imported.warnings,
          ...(exportHtml ? { exportHtml } : {}),
          digest: createCompactDigest(imported.guide),
        });
      },
    })
  );

  disposables.push(
    vscode.lm.registerTool<EditToolInput>('stepguide_edit', {
      prepareInvocation(options) {
        const target = options.input.filePath || options.input.path || '.stepguide';
        return { invocationMessage: `Updating Step Guide ${target}` };
      },
      async invoke(options) {
        const rawPath = options.input.filePath || options.input.path || '';
        const { absPath, rootDir } = resolveWorkspaceFilePath(rawPath, getWorkspaceRootPaths());
        const guide = await readGuideFile(absPath);
        const ops = options.input.operations ?? options.input.ops ?? [];
        const updated = applyLmEditOps(
          guide,
          ops,
          new Date().toISOString(),
          path.dirname(absPath),
          rootDir
        );
        await writeGuideFile(absPath, updated);
        return textResult({
          updated: rawPath,
          digest: createCompactDigest(updated),
        });
      },
    })
  );

  disposables.push(
    vscode.lm.registerTool<ExportToolInput>('stepguide_export', {
      prepareInvocation(options) {
        const target = options.input.filePath || options.input.path || '.stepguide';
        return {
          invocationMessage: `Exporting Step Guide ${target} as ${options.input.format}`,
        };
      },
      async invoke(options) {
        const rawPath = options.input.filePath || options.input.path || '';
        const roots = getWorkspaceRootPaths();
        const { absPath, rootDir } = resolveWorkspaceFilePath(rawPath, roots);
        const guide = await readGuideFile(absPath);
        const hydrated = hydrateSidecarMedia(guide, path.dirname(absPath), {
          allowedRootDir: rootDir,
        });

        let exportGuide = hydrated.guide;
        let bakedStepIds: string[] = [];
        if (options.input.bakeRedactions) {
          const baked = bakeStepGuideRedactionsInNode(exportGuide);
          exportGuide = baked.guide;
          bakedStepIds = baked.bakedStepIds;
        }

        const defaultExt =
          options.input.format === 'html'
            ? '.html'
            : options.input.format === 'docx'
              ? '.docx'
              : options.input.format === 'pptx'
                ? '.pptx'
                : '.md';
        const targetOutRaw =
          options.input.outputPath ||
          rawPath.replace(/\.stepguide$/i, '') + defaultExt;
        const { absPath: outAbsPath } = resolveWorkspaceFilePath(targetOutRaw, roots);

        if (options.input.format === 'docx' || options.input.format === 'pptx') {
          const bytes =
            options.input.format === 'docx'
              ? exportGuideToDocxBytes(exportGuide, {
                  allowUnbakedRedactions: Boolean(options.input.allowUnbaked),
                })
              : exportGuideToPptxBytes(exportGuide, {
                  allowUnbakedRedactions: Boolean(options.input.allowUnbaked),
                });
          await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(outAbsPath)));
          await vscode.workspace.fs.writeFile(vscode.Uri.file(outAbsPath), bytes);
          return textResult({
            exported: targetOutRaw,
            absolutePath: outAbsPath,
            format: options.input.format,
            stepCount: exportGuide.steps.length,
            bytes: bytes.byteLength,
            bakedStepIds,
            missingAssets: hydrated.missingAssets,
          });
        }

        if (options.input.format === 'html') {
          const [viewerJs, viewerCss] = await Promise.all([
            readExtensionDistText(context.extensionUri, 'viewer.js'),
            readExtensionDistText(context.extensionUri, 'viewer.css'),
          ]);
          const html = exportGuideToInteractiveHtml(exportGuide, {
            viewerJs,
            viewerCss,
            defaultViewMode:
              options.input.viewMode ??
              options.input.defaultMode ??
              exportGuide.defaultViewMode,
            allowUnbakedRedactions: Boolean(options.input.allowUnbaked),
          });
          await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(outAbsPath)));
          await vscode.workspace.fs.writeFile(
            vscode.Uri.file(outAbsPath),
            Buffer.from(html, 'utf8')
          );
          return textResult({
            exported: targetOutRaw,
            absolutePath: outAbsPath,
            format: 'html',
            stepCount: exportGuide.steps.length,
            bytes: Buffer.byteLength(html, 'utf8'),
            bakedStepIds,
            missingAssets: hydrated.missingAssets,
          });
        }

        const exported = exportGuideToMarkdown(exportGuide, {
          assetMode: options.input.inlineImages ? 'inline' : 'relative',
          assetsDir: './assets',
          allowUnbakedRedactions: Boolean(options.input.allowUnbaked),
        });
        await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(outAbsPath)));
        await vscode.workspace.fs.writeFile(
          vscode.Uri.file(outAbsPath),
          Buffer.from(exported.markdown, 'utf8')
        );

        let assetCount = 0;
        if (!options.input.inlineImages && exported.assets.length > 0) {
          const assetsDir = path.join(path.dirname(outAbsPath), 'assets');
          await vscode.workspace.fs.createDirectory(vscode.Uri.file(assetsDir));
          for (const asset of exported.assets) {
            const decoded = decodeDataUrlToBuffer(asset.dataUrl);
            if (!decoded) continue;
            await vscode.workspace.fs.writeFile(
              vscode.Uri.file(path.join(assetsDir, asset.filename)),
              decoded.buffer
            );
            assetCount += 1;
          }
        }

        return textResult({
          exported: targetOutRaw,
          format: 'markdown',
          assetsWritten: assetCount,
          bakedStepIds,
          missingAssets: hydrated.missingAssets,
        });
      },
    })
  );

  return disposables;
}
