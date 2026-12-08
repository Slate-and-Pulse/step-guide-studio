import path from 'node:path';
import * as vscode from 'vscode';
import {
  createEmptyGuide,
  serializeStepGuide,
  slugifyId,
} from '../core/schema.js';
import { WORKFLOW_TEMPLATES } from '../core/templates.js';
import { validateStepGuide } from '../core/validate.js';
import { exportGuideToInteractiveHtml } from '../export/htmlExporter.js';
import { registerStepGuideLmTools } from './lmTools.js';
import { hydrateSidecarMedia } from './sidecarBridge.js';
import {
  STEP_GUIDE_VIEW_TYPE,
  StepGuideEditorProvider,
  readExtensionDistText,
} from './stepGuideEditorProvider.js';

function resolveActiveStepGuideUri(
  provider: StepGuideEditorProvider,
  argUri?: unknown
): vscode.Uri | undefined {
  if (argUri && typeof argUri === 'object' && 'fsPath' in argUri) {
    return argUri as vscode.Uri;
  }
  const activeTabInput = vscode.window.tabGroups?.activeTabGroup?.activeTab?.input;
  if (
    activeTabInput &&
    typeof activeTabInput === 'object' &&
    'uri' in activeTabInput
  ) {
    const candidate = (activeTabInput as { uri?: vscode.Uri }).uri;
    if (candidate?.fsPath.toLowerCase().endsWith('.stepguide')) {
      return candidate;
    }
  }
  const activeDocUri = vscode.window.activeTextEditor?.document.uri;
  if (activeDocUri?.fsPath.toLowerCase().endsWith('.stepguide')) {
    return activeDocUri;
  }
  return provider.getActiveDocumentUri();
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new StepGuideEditorProvider(context);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(STEP_GUIDE_VIEW_TYPE, provider, {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
      supportsMultipleEditorsPerDocument: false,
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('stepGuideStudio.newGuide', async () => {
      const templateChoices = [
        {
          label: 'Blank Step Guide',
          description: 'Empty canvas',
          detail: 'Start fresh and paste or drop screenshots.',
          templateId: 'blank',
        },
        ...WORKFLOW_TEMPLATES.map(tpl => ({
          label: tpl.name,
          description: tpl.badge,
          detail: tpl.summary,
          templateId: tpl.id,
        })),
      ];
      const picked = await vscode.window.showQuickPick(templateChoices, {
        title: 'New Step Guide - Choose a Starting Template',
        placeHolder: 'Select Blank Guide or a workflow template',
      });
      if (!picked) return;

      const defaultTitle =
        picked.templateId === 'blank' ? 'New Walkthrough' : picked.label;
      const title = await vscode.window.showInputBox({
        title: 'New Step Guide',
        prompt: 'Enter a title for the new .stepguide walkthrough',
        value: defaultTitle,
        validateInput: v => (v.trim() ? undefined : 'Title is required'),
      });
      if (!title) return;

      const rootUri = vscode.workspace.workspaceFolders?.[0]?.uri;
      const defaultFileName = `${slugifyId(title)}.stepguide`;
      const defaultUri = rootUri
        ? vscode.Uri.joinPath(rootUri, defaultFileName)
        : undefined;

      const targetUri = await vscode.window.showSaveDialog({
        title: 'Create Step Guide (.stepguide)',
        defaultUri,
        filters: { 'Step Guide': ['stepguide'] },
      });
      if (!targetUri) return;

      const matchedTemplate = WORKFLOW_TEMPLATES.find(t => t.id === picked.templateId);
      const guide = matchedTemplate
        ? { ...matchedTemplate.create(), title: title.trim(), id: slugifyId(title.trim()) }
        : createEmptyGuide({ title: title.trim() });
      const json = serializeStepGuide(guide);
      await vscode.workspace.fs.writeFile(targetUri, Buffer.from(json, 'utf8'));
      await vscode.commands.executeCommand(
        'vscode.openWith',
        targetUri,
        STEP_GUIDE_VIEW_TYPE
      );
    })
  );

  async function pickAndOpenExistingGuide(): Promise<void> {
    try {
      const hasWorkspace = Boolean(vscode.workspace.workspaceFolders?.length);
      const found = hasWorkspace
        ? await vscode.workspace.findFiles('**/*.stepguide', '**/node_modules/**', 50)
        : [];

      let targetUri: vscode.Uri | undefined;
      if (found.length > 0) {
        const items: Array<{ label: string; description?: string; uri?: vscode.Uri }> = found
          .sort((a, b) => a.fsPath.localeCompare(b.fsPath))
          .map(uri => ({
            label: path.basename(uri.fsPath),
            description: vscode.workspace.asRelativePath(uri, false),
            uri,
          }));
        items.push({
          label: '$(folder-opened) Browse from disk...',
          description: 'Select any .stepguide file on your computer',
        });

        const picked = await vscode.window.showQuickPick(items, {
          placeHolder: 'Select a .stepguide file from this workspace or browse disk',
        });
        if (!picked) return;
        targetUri = picked.uri;
      }

      if (!targetUri) {
        const chosen = await vscode.window.showOpenDialog({
          canSelectMany: false,
          openLabel: 'Open Step Guide',
          filters: { 'Step Guide': ['stepguide'] },
        });
        targetUri = chosen?.[0];
      }
      if (!targetUri) return;

      await vscode.commands.executeCommand(
        'vscode.openWith',
        targetUri,
        STEP_GUIDE_VIEW_TYPE
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      void vscode.window.showErrorMessage(`Could not open guide: ${msg}`);
    }
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('stepGuideStudio.openGuide', async () => {
      await pickAndOpenExistingGuide();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'stepGuideStudio.openPreview',
      async (argUri?: unknown) => {
        const uri = resolveActiveStepGuideUri(provider, argUri);
        if (!uri) {
          await pickAndOpenExistingGuide();
          return;
        }
        await vscode.commands.executeCommand(
          'vscode.openWith',
          uri,
          STEP_GUIDE_VIEW_TYPE
        );
      }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'stepGuideStudio.exportHtml',
      async (argUri?: unknown) => {
        const uri = resolveActiveStepGuideUri(provider, argUri);
        if (!uri) {
          void vscode.window.showWarningMessage(
            'Open or select a .stepguide file first.'
          );
          return;
        }

        try {
          const rawBytes = await vscode.workspace.fs.readFile(uri);
          const parsed: unknown = JSON.parse(Buffer.from(rawBytes).toString('utf8'));
          const validated = validateStepGuide(parsed, { fix: true });
          if (!validated.guide) {
            throw new Error('The selected .stepguide file could not be parsed.');
          }

          const folder = vscode.workspace.getWorkspaceFolder(uri);
          const hydrated = hydrateSidecarMedia(
            validated.guide,
            path.dirname(uri.fsPath),
            folder ? { allowedRootDir: folder.uri.fsPath } : undefined
          );

          const [viewerJs, viewerCss] = await Promise.all([
            readExtensionDistText(context.extensionUri, 'viewer.js'),
            readExtensionDistText(context.extensionUri, 'viewer.css'),
          ]);

          const html = exportGuideToInteractiveHtml(hydrated.guide, {
            viewerJs,
            viewerCss,
            defaultViewMode: hydrated.guide.defaultViewMode,
          });

          const defaultHtmlPath = uri.fsPath.replace(/\.stepguide$/i, '') + '.html';
          const outUri = await vscode.window.showSaveDialog({
            title: 'Export Single-File Interactive HTML',
            defaultUri: vscode.Uri.file(defaultHtmlPath),
            filters: { 'HTML Document': ['html'] },
          });
          if (!outUri) return;

          await vscode.workspace.fs.writeFile(outUri, Buffer.from(html, 'utf8'));
          const choice = await vscode.window.showInformationMessage(
            `Exported Interactive HTML to ${path.basename(outUri.fsPath)}.`,
            'Open in Browser'
          );
          if (choice === 'Open in Browser') {
            await vscode.env.openExternal(outUri);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          void vscode.window.showErrorMessage(`Export HTML failed: ${message}`);
        }
      }
    )
  );

  for (const disposable of registerStepGuideLmTools(context)) {
    context.subscriptions.push(disposable);
  }
}

export function deactivate(): void {
  // No persistent background resources to tear down.
}
