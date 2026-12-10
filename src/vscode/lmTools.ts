import fs from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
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
  type AgentStepInput,
  type LmEditOp,
  applyLmEditOps,
  buildStepFromAgentInput,
  collectChangedStepIds,
  findMissingSidecarAssets,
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

function listUnbakedStepIds(guide: StepGuideV1): string[] {
  return guide.steps
    .filter(s => s.annotations.some(a => a.type === 'redaction') && !s.media?.redactionsBaked)
    .map(s => s.id);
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
  steps?: AgentStepInput[];
  overwrite?: boolean;
  openInEditor?: boolean;
  exportHtmlPath?: string;
  exportViewMode?: ViewMode;
  bakeRedactions?: boolean;
  allowUnbaked?: boolean;
  returnDigest?: boolean;
}

interface ImportImagesToolInput {
  sourcePath?: string;
  source?: string;
  filePath?: string;
  path?: string;
  create?: boolean;
  overwrite?: boolean;
  title?: string;
  subtitle?: string;
  author?: string;
  theme?: GuideThemeId;
  inline?: boolean;
  svgAsImage?: boolean;
  manifest?: ImportManifestEntry[];
  openInEditor?: boolean;
  exportHtmlPath?: string;
  exportViewMode?: ViewMode;
  returnDigest?: boolean;
}

interface EditToolInput {
  filePath?: string;
  path?: string;
  operations?: LmEditOp[];
  ops?: LmEditOp[];
  returnDigest?: boolean;
}

interface ValidateToolInput {
  filePath?: string;
  path?: string;
  fix?: boolean;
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
          for (let i = 0; i < options.input.steps.length; i += 1) {
            const rawStep = options.input.steps[i] as unknown as Record<string, unknown>;
            const step = buildStepFromAgentInput(
              rawStep,
              guide.steps,
              guideDir,
              rootDir,
              `steps[${i}]`
            );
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
          stepIds: validated.guide.steps.map(s => s.id),
          unbakedRedactionStepIds: listUnbakedStepIds(validated.guide),
          ...(exportHtml ? { exportHtml } : {}),
          summary,
          ...(options.input.returnDigest === false
            ? {}
            : { digest: createCompactDigest(validated.guide) }),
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
          overwrite: Boolean(options.input.overwrite),
          title: options.input.title,
          subtitle: options.input.subtitle,
          author: options.input.author,
          theme: options.input.theme,
          inline: Boolean(options.input.inline),
          svgAsImage: Boolean(options.input.svgAsImage),
          manifest: options.input.manifest,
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
          ...(options.input.returnDigest === false
            ? {}
            : { digest: createCompactDigest(imported.guide) }),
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
        const changedStepIds = collectChangedStepIds(guide, updated);
        return textResult({
          updated: rawPath,
          stepCount: updated.steps.length,
          changedStepIds,
          unbakedRedactionStepIds: listUnbakedStepIds(updated),
          ...(options.input.returnDigest === false
            ? {}
            : { digest: createCompactDigest(updated) }),
        });
      },
    })
  );

  disposables.push(
    vscode.lm.registerTool<ValidateToolInput>('stepguide_validate', {
      prepareInvocation(options) {
        const target = options.input.filePath || options.input.path || '.stepguide';
        return { invocationMessage: `Validating & linting Step Guide ${target}` };
      },
      async invoke(options) {
        const rawPath = options.input.filePath || options.input.path || '';
        const { absPath } = resolveWorkspaceFilePath(rawPath, getWorkspaceRootPaths());
        const bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(absPath));
        const rawParsed: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'));
        const fix = Boolean(options.input.fix);
        const validated = validateStepGuide(rawParsed, { fix });

        if (fix && validated.guide) {
          await writeGuideFile(absPath, validated.guide);
        }

        const lintGuide =
          validated.guide ?? validateStepGuide(rawParsed, { fix: true }).guide;
        const missingSidecarAssets = lintGuide
          ? findMissingSidecarAssets(lintGuide, path.dirname(absPath))
          : [];
        const lintReport = lintGuide
          ? lintStepGuide(lintGuide, { rawInput: rawParsed, missingSidecarAssets })
          : { issues: [], counts: { error: 0, warning: 0, info: 0 } };

        const summary = `Validation ${validated.valid ? 'passed' : 'failed'} (${validated.issues.length} schema issue(s), ${lintReport.issues.length} quality lint issue(s)).`;
        return textResult({
          filePath: rawPath,
          valid: validated.valid && lintReport.counts.error === 0,
          schemaValid: validated.valid,
          fixed: Boolean(fix && validated.guide),
          schemaIssues: validated.issues,
          lintIssues: lintReport.issues,
          lintCounts: lintReport.counts,
          summary,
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
