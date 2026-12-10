import crypto from 'node:crypto';
import path from 'node:path';
import * as vscode from 'vscode';
import type { SavedBrandKit } from '../core/brandKits.js';
import { type ProLicensePayload, validatePolarLicenseKey } from '../core/license.js';
import {
  type StepFileRef,
  type StepGuideV1,
  createEmptyGuide,
  serializeStepGuide,
  slugifyId,
} from '../core/schema.js';
import { validateStepGuide } from '../core/validate.js';
import { exportGuideToDocxBytes } from '../export/docxExporter.js';
import { exportGuideToPptxBytes } from '../export/pptxExporter.js';
import {
  exportGuideToEncryptedHtml,
  exportGuideToInteractiveHtml,
} from '../export/htmlExporter.js';
import { exportGuideToMarkdown } from '../export/markdownExporter.js';
import {
  type ExtensionToWebviewMessage,
  isWebviewToExtensionMessage,
} from './protocol.js';
import {
  type SidecarMediaMap,
  createEmptySidecarMap,
  decodeDataUrlToBuffer,
  hydrateSidecarMedia,
  isPathInsideRoot,
  restoreSidecarMedia,
} from './sidecarBridge.js';

export const STEP_GUIDE_VIEW_TYPE = 'stepGuideStudio.editor';

const EXTERNAL_SYNC_DEBOUNCE_MS = 150;

export async function readExtensionDistText(
  extensionUri: vscode.Uri,
  ...segments: string[]
): Promise<string> {
  const fileUri = vscode.Uri.joinPath(extensionUri, 'dist', ...segments);
  const bytes = await vscode.workspace.fs.readFile(fileUri);
  return Buffer.from(bytes).toString('utf8');
}

export class StepGuideEditorProvider implements vscode.CustomTextEditorProvider {
  private activeDocumentUri: vscode.Uri | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {}

  getActiveDocumentUri(): vscode.Uri | undefined {
    return this.activeDocumentUri;
  }

  resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): void {
    this.activeDocumentUri = document.uri;

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist')],
    };

    webviewPanel.webview.html = this.buildWebviewHtml(webviewPanel.webview);

    let sidecarMap: SidecarMediaMap = createEmptySidecarMap();
    const pendingSelfWrites: string[] = [];
    let writeQueue: Promise<void> = Promise.resolve();
    let externalDebounceTimer: ReturnType<typeof setTimeout> | undefined;
    let isDisposed = false;

    const postToWebview = (message: ExtensionToWebviewMessage): void => {
      if (isDisposed) return;
      void webviewPanel.webview.postMessage(message);
    };

    const parseAndHydrateDocument = (): {
      guide: StepGuideV1;
      sidecarMap: SidecarMediaMap;
      error: string | null;
      parseFailed: boolean;
    } => {
      const rawText = document.getText();
      const fallbackTitle =
        path.basename(document.uri.fsPath, '.stepguide') || 'Untitled Step Guide';

      if (rawText.trim() === '') {
        return {
          guide: createEmptyGuide({ title: fallbackTitle }),
          sidecarMap: createEmptySidecarMap(),
          error: null,
          parseFailed: false,
        };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText) as unknown;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          guide: createEmptyGuide({ title: fallbackTitle }),
          sidecarMap: createEmptySidecarMap(),
          error: `Could not parse .stepguide JSON: ${msg}`,
          parseFailed: true,
        };
      }

      const validated = validateStepGuide(parsed, { fix: true });
      if (!validated.guide) {
        const issues = validated.issues.map(i => `${i.path}: ${i.message}`).join('; ');
        return {
          guide: createEmptyGuide({ title: fallbackTitle }),
          sidecarMap: createEmptySidecarMap(),
          error: `Invalid .stepguide document: ${issues || 'validation failed.'}`,
          parseFailed: true,
        };
      }

      const guideDir = path.dirname(document.uri.fsPath);
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
      const hydrated = hydrateSidecarMedia(validated.guide, guideDir, {
        strict: false,
        allowedRootDir: workspaceFolder?.uri.fsPath,
      });

      const warningMessage =
        hydrated.missingAssets.length > 0
          ? `Missing sidecar asset(s): ${hydrated.missingAssets.join(', ')}`
          : null;

      return {
        guide: hydrated.guide,
        sidecarMap: hydrated.sidecarMap,
        error: warningMessage,
        parseFailed: false,
      };
    };

    const applyGuideToDocument = (incomingGuide: StepGuideV1): void => {
      writeQueue = writeQueue
        .then(async () => {
          if (isDisposed) return;
          const restored = restoreSidecarMedia(incomingGuide, sidecarMap);
          const nextText = serializeStepGuide(restored);
          const currentText = document.getText();
          if (nextText === currentText) {
            return;
          }

          const edit = new vscode.WorkspaceEdit();
          const fullRange = new vscode.Range(
            document.positionAt(0),
            document.positionAt(currentText.length)
          );
          edit.replace(document.uri, fullRange, nextText);

          pendingSelfWrites.push(nextText);
          let applied = false;
          try {
            applied = await vscode.workspace.applyEdit(edit);
          } finally {
            if (!applied) {
              const idx = pendingSelfWrites.lastIndexOf(nextText);
              if (idx >= 0) {
                pendingSelfWrites.splice(idx, 1);
              }
            }
          }
        })
        .catch(err => {
          const msg = err instanceof Error ? err.message : String(err);
          void vscode.window.showErrorMessage(`Failed to sync Step Guide edit: ${msg}`);
        });
    };

    const handleExportHtml = async (
      bakedGuide: StepGuideV1,
      defaultMode: 'tour' | 'guide',
      password?: string,
      watermarkText?: string
    ): Promise<void> => {
      try {
        const [viewerJs, viewerCss] = await Promise.all([
          readExtensionDistText(this.context.extensionUri, 'viewer.js'),
          readExtensionDistText(this.context.extensionUri, 'viewer.css'),
        ]);

        const html = password?.trim()
          ? await exportGuideToEncryptedHtml(bakedGuide, {
              viewerJs,
              viewerCss,
              defaultViewMode: defaultMode,
              password: password.trim(),
              watermarkText,
            })
          : exportGuideToInteractiveHtml(bakedGuide, {
              viewerJs,
              viewerCss,
              defaultViewMode: defaultMode,
              watermarkText,
            });

        const dirPath = path.dirname(document.uri.fsPath);
        const suffix = password?.trim() ? '-protected.html' : '.html';
        const defaultName = `${slugifyId(bakedGuide.title, 'step-guide')}${suffix}`;
        const defaultUri = vscode.Uri.file(path.join(dirPath, defaultName));

        const saveUri = await vscode.window.showSaveDialog({
          defaultUri,
          saveLabel: password?.trim()
            ? 'Export Password-Protected HTML'
            : 'Export Interactive HTML',
          filters: { 'Interactive HTML': ['html'] },
        });
        if (!saveUri) return;

        await vscode.workspace.fs.writeFile(saveUri, Buffer.from(html, 'utf8'));
        const action = await vscode.window.showInformationMessage(
          `Exported Interactive HTML to ${path.basename(saveUri.fsPath)}.`,
          'Open in Browser'
        );
        if (action === 'Open in Browser') {
          await vscode.env.openExternal(saveUri);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        void vscode.window.showErrorMessage(`HTML export failed: ${msg}`);
      }
    };

    const handleExportDocx = async (
      bakedGuide: StepGuideV1,
      watermarkText?: string
    ): Promise<void> => {
      try {
        const bytes = exportGuideToDocxBytes(bakedGuide, {
          hideAttribution: Boolean(bakedGuide.brand?.hideAttribution),
          watermarkText,
        });
        const dirPath = path.dirname(document.uri.fsPath);
        const defaultName = `${slugifyId(bakedGuide.title, 'step-guide')}.docx`;
        const defaultUri = vscode.Uri.file(path.join(dirPath, defaultName));

        const saveUri = await vscode.window.showSaveDialog({
          defaultUri,
          saveLabel: 'Export Word SOP (.docx)',
          filters: { 'Word Document': ['docx'] },
        });
        if (!saveUri) return;

        await vscode.workspace.fs.writeFile(saveUri, Buffer.from(bytes));
        void vscode.window.showInformationMessage(
          `Exported Word SOP to ${path.basename(saveUri.fsPath)}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        void vscode.window.showErrorMessage(`DOCX export failed: ${msg}`);
      }
    };

    const handleExportPptx = async (
      bakedGuide: StepGuideV1,
      watermarkText?: string
    ): Promise<void> => {
      try {
        const bytes = exportGuideToPptxBytes(bakedGuide, {
          hideAttribution: Boolean(bakedGuide.brand?.hideAttribution),
          watermarkText,
        });
        const dirPath = path.dirname(document.uri.fsPath);
        const defaultName = `${slugifyId(bakedGuide.title, 'step-guide')}.pptx`;
        const defaultUri = vscode.Uri.file(path.join(dirPath, defaultName));

        const saveUri = await vscode.window.showSaveDialog({
          defaultUri,
          saveLabel: 'Export PowerPoint Deck (.pptx)',
          filters: { 'PowerPoint Presentation': ['pptx'] },
        });
        if (!saveUri) return;

        await vscode.workspace.fs.writeFile(saveUri, Buffer.from(bytes));
        void vscode.window.showInformationMessage(
          `Exported PowerPoint Deck to ${path.basename(saveUri.fsPath)}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        void vscode.window.showErrorMessage(`PPTX export failed: ${msg}`);
      }
    };

    const handleExportMarkdown = async (
      bakedGuide: StepGuideV1,
      inlineImages: boolean
    ): Promise<void> => {
      try {
        const result = exportGuideToMarkdown(bakedGuide, {
          assetMode: inlineImages ? 'inline' : 'relative',
          assetsDir: './assets',
        });

        const dirPath = path.dirname(document.uri.fsPath);
        const defaultName = `${slugifyId(bakedGuide.title, 'step-guide')}.md`;
        const defaultUri = vscode.Uri.file(path.join(dirPath, defaultName));

        const saveUri = await vscode.window.showSaveDialog({
          defaultUri,
          saveLabel: 'Export Markdown',
          filters: { Markdown: ['md'] },
        });
        if (!saveUri) return;

        await vscode.workspace.fs.writeFile(
          saveUri,
          Buffer.from(result.markdown, 'utf8')
        );

        if (!inlineImages && result.assets.length > 0) {
          const outDirUri = vscode.Uri.file(path.dirname(saveUri.fsPath));
          const assetsDirUri = vscode.Uri.joinPath(outDirUri, 'assets');
          await vscode.workspace.fs.createDirectory(assetsDirUri);
          for (const asset of result.assets) {
            const decoded = decodeDataUrlToBuffer(asset.dataUrl);
            if (!decoded) continue;
            const assetUri = vscode.Uri.joinPath(assetsDirUri, asset.filename);
            await vscode.workspace.fs.writeFile(assetUri, decoded.buffer);
          }
        }

        void vscode.window.showInformationMessage(
          `Exported Markdown to ${path.basename(saveUri.fsPath)}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        void vscode.window.showErrorMessage(`Markdown export failed: ${msg}`);
      }
    };

    const viewStateSub = webviewPanel.onDidChangeViewState(e => {
      if (e.webviewPanel.active) {
        this.activeDocumentUri = document.uri;
      }
    });

    const changeDocSub = vscode.workspace.onDidChangeTextDocument(e => {
      if (e.document.uri.toString() !== document.uri.toString()) return;
      if (e.contentChanges.length === 0) return;

      const updatedText = e.document.getText();
      const selfIdx = pendingSelfWrites.indexOf(updatedText);
      if (selfIdx >= 0) {
        pendingSelfWrites.splice(selfIdx, 1);
        return;
      }

      if (externalDebounceTimer !== undefined) {
        clearTimeout(externalDebounceTimer);
      }
      externalDebounceTimer = setTimeout(() => {
        externalDebounceTimer = undefined;
        const next = parseAndHydrateDocument();
        if (next.parseFailed) {
          return;
        }
        sidecarMap = next.sidecarMap;
        postToWebview({
          type: 'externalUpdate',
          guide: next.guide,
        });
      }, EXTERNAL_SYNC_DEBOUNCE_MS);
    });

    const messageSub = webviewPanel.webview.onDidReceiveMessage(raw => {
      if (!isWebviewToExtensionMessage(raw)) return;

      switch (raw.type) {
        case 'ready': {
          const initial = parseAndHydrateDocument();
          sidecarMap = initial.sidecarMap;
          const openMode: 'edit' | 'preview' =
            initial.guide.steps.length > 0 &&
            initial.guide.steps.some(
              s => s.metadata?.source === 'agent' || s.metadata?.source === 'playwright'
            )
              ? 'preview'
              : 'edit';
          postToWebview({
            type: 'init',
            guide: initial.guide,
            error: initial.error,
            openMode,
            proLicenseKey:
              this.context.globalState.get<string>('stepGuideStudio.proLicenseKey') ?? null,
            proLicensePayload:
              this.context.globalState.get<ProLicensePayload>(
                'stepGuideStudio.proLicensePayload'
              ) ?? null,
            brandKits:
              this.context.globalState.get<SavedBrandKit[]>('stepGuideStudio.brandKits') ?? [],
          });
          break;
        }
        case 'openFileRef': {
          void (async (ref: StepFileRef) => {
            try {
              const folder =
                vscode.workspace.getWorkspaceFolder(document.uri) ??
                vscode.workspace.workspaceFolders?.[0];
              const baseRoot = folder ? folder.uri.fsPath : path.dirname(document.uri.fsPath);
              const candidate = path.resolve(baseRoot, ref.path);
              if (!isPathInsideRoot(baseRoot, candidate)) {
                void vscode.window.showWarningMessage(
                  `Blocked code link outside workspace: ${ref.path}`
                );
                return;
              }
              const targetDoc = await vscode.workspace.openTextDocument(
                vscode.Uri.file(candidate)
              );
              const startLine = Math.max(0, (ref.startLine ?? 1) - 1);
              const endLine = Math.max(
                startLine,
                (ref.endLine ?? ref.startLine ?? 1) - 1
              );
              const selection = new vscode.Range(
                new vscode.Position(startLine, 0),
                new vscode.Position(endLine, 0)
              );
              await vscode.window.showTextDocument(targetDoc, {
                viewColumn: vscode.ViewColumn.Beside,
                preserveFocus: false,
                selection,
              });
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              void vscode.window.showWarningMessage(
                `Could not open linked file ${ref.path}: ${msg}`
              );
            }
          })(raw.fileRef);
          break;
        }
        case 'openGuide': {
          void vscode.commands.executeCommand('stepGuideStudio.openGuide');
          break;
        }
        case 'newGuide': {
          void vscode.commands.executeCommand('stepGuideStudio.newGuide');
          break;
        }
        case 'applyGuide': {
          applyGuideToDocument(raw.guide);
          break;
        }
        case 'exportHtml': {
          void handleExportHtml(raw.bakedGuide, raw.defaultMode, raw.password, raw.watermarkText);
          break;
        }
        case 'exportDocx': {
          void handleExportDocx(raw.bakedGuide, raw.watermarkText);
          break;
        }
        case 'exportPptx': {
          void handleExportPptx(raw.bakedGuide, raw.watermarkText);
          break;
        }
        case 'exportMarkdown': {
          void handleExportMarkdown(raw.bakedGuide, raw.inlineImages);
          break;
        }
        case 'copyText': {
          void Promise.resolve(vscode.env.clipboard.writeText(raw.text))
            .then(() => {
              postToWebview({ type: 'copyResult', requestId: raw.requestId, ok: true });
            })
            .catch(() => {
              postToWebview({ type: 'copyResult', requestId: raw.requestId, ok: false });
            });
          break;
        }
        case 'notify': {
          if (raw.level === 'error') {
            void vscode.window.showErrorMessage(raw.message);
          } else if (raw.level === 'warning') {
            void vscode.window.showWarningMessage(raw.message);
          } else {
            void vscode.window.showInformationMessage(raw.message);
          }
          break;
        }
        case 'saveProLicense': {
          void this.context.globalState.update(
            'stepGuideStudio.proLicenseKey',
            raw.key ?? undefined
          );
          void this.context.globalState.update(
            'stepGuideStudio.proLicensePayload',
            raw.key ? (raw.payload ?? undefined) : undefined
          );
          break;
        }
        case 'validatePolarLicense': {
          void validatePolarLicenseKey(raw.key).then(result => {
            postToWebview({
              type: 'polarLicenseResult',
              requestId: raw.requestId,
              result,
            });
          });
          break;
        }
        case 'saveBrandKits': {
          void this.context.globalState.update('stepGuideStudio.brandKits', raw.kits);
          break;
        }
      }
    });

    webviewPanel.onDidDispose(() => {
      isDisposed = true;
      if (externalDebounceTimer !== undefined) {
        clearTimeout(externalDebounceTimer);
        externalDebounceTimer = undefined;
      }
      if (this.activeDocumentUri?.toString() === document.uri.toString()) {
        this.activeDocumentUri = undefined;
      }
      viewStateSub.dispose();
      changeDocSub.dispose();
      messageSub.dispose();
    });
  }

  private buildWebviewHtml(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'vscode', 'webview.js')
    );
    const viewerCssUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'vscode', 'viewer.css')
    );
    const appCssUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'vscode', 'app.css')
    );

    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data: blob:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    return [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
      `  <meta http-equiv="Content-Security-Policy" content="${csp};">`,
      '  <title>Step Guide Studio</title>',
      `  <link rel="stylesheet" href="${viewerCssUri.toString()}">`,
      `  <link rel="stylesheet" href="${appCssUri.toString()}">`,
      '  <style>',
      '    html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }',
      '    #app { height: 100%; }',
      '  </style>',
      '</head>',
      '<body>',
      '  <div id="app"></div>',
      `  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>`,
      '</body>',
      '</html>',
    ].join('\n');
  }
}
