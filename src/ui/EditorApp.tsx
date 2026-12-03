import type { JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { STARTER_DEMOS } from '../core/demos.js';
import {
  type AnnotationColor,
  type FrameStyle,
  type GuideThemeId,
  type RedactionAnnotation,
  type StepGuideV1,
  type StepItem,
  type StepKind,
  type StepMedia,
  type ViewMode,
  createEmptyGuide,
  nextStepId,
  serializeStepGuide,
  slugifyId,
} from '../core/schema.js';
import { GUIDE_THEMES, THEME_LIST, getThemeCssVars } from '../core/themes.js';
import { validateStepGuide } from '../core/validate.js';
import {
  exportGuideToInteractiveHtml,
  prepareBakedGuideForExport,
} from '../export/htmlExporter.js';
import { exportGuideToMarkdown } from '../export/markdownExporter.js';
import {
  captureBrowserTabFrame,
  downloadTextOrBlob,
  readImageFileAsMedia,
} from '../media/imageCodec.js';
import { bakeAndCompressImageDataUrl } from '../media/redactBaker.js';
import { stripRedactionAnnotations } from '../media/redactPixels.js';
import {
  type GuideAudience,
  draftGuideFromOutline,
  polishStepCopy,
  rewriteGuideForAudience,
} from '../ai/guideAssist.js';
import {
  type AiConfig,
  getProviderMeta,
  loadLocalAiConfig,
  saveLocalAiConfig,
} from '../ai/providers.js';
import { ViewerApp } from '../viewer/ViewerApp.js';
import { fetchRemoteStepGuide, saveActiveGuideLocally } from '../web/localStore.js';
import { AiAssistDialog } from './AiAssistDialog.js';
import { InspectorPanel } from './InspectorPanel.js';
import { type EditorTool, StageCanvas } from './StageCanvas.js';
import { StepSidebar } from './StepSidebar.js';

export interface EditorAppProps {
  initialGuide: StepGuideV1;
  initialReadOnlyUrl?: string | null;
}

const MAX_HISTORY = 40;

const TOOL_LIST: ReadonlyArray<{ id: EditorTool; label: string; hint: string }> = [
  { id: 'select', label: 'Select', hint: 'Select or drag hotspots and callouts' },
  { id: 'hotspot', label: 'Hotspot', hint: 'Click image to place interactive numbered hotspot' },
  { id: 'highlight', label: 'Highlight', hint: 'Drag box to highlight UI region' },
  { id: 'arrow', label: 'Arrow', hint: 'Drag to draw directional pointer arrow' },
  { id: 'callout', label: 'Callout', hint: 'Click to place short floating label' },
  { id: 'redaction', label: 'Redact PII', hint: 'Drag box to destructively pixelate sensitive data' },
];

export function EditorApp({
  initialGuide,
  initialReadOnlyUrl = null,
}: EditorAppProps): JSX.Element {
  const [guide, setGuide] = useState<StepGuideV1>(initialGuide);
  const [readOnlySource, setReadOnlySource] = useState<string | null>(initialReadOnlyUrl);
  const [historyPast, setHistoryPast] = useState<StepGuideV1[]>([]);
  const [historyFuture, setHistoryFuture] = useState<StepGuideV1[]>([]);
  const [workspaceMode, setWorkspaceMode] = useState<'edit' | 'preview'>('edit');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(
    initialGuide.steps[0]?.id ?? null
  );
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('accent');
  const [statusMessage, setStatusMessage] = useState<string>('Ready - all work stays local on your device.');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [exportDefaultMode, setExportDefaultMode] = useState<ViewMode>(
    initialGuide.defaultViewMode
  );
  const [exportMaxWidth, setExportMaxWidth] = useState<number>(1600);
  const [remoteUrlInput, setRemoteUrlInput] = useState<string>('');
  const [isDragOverWindow, setIsDragOverWindow] = useState<boolean>(false);
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => loadLocalAiConfig());

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const exportDialogRef = useRef<HTMLDialogElement | null>(null);
  const libraryDialogRef = useRef<HTMLDialogElement | null>(null);
  const aiDialogRef = useRef<HTMLDialogElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  const selectedStepIndex = guide.steps.findIndex(s => s.id === selectedStepId);
  const selectedStep =
    selectedStepIndex >= 0 ? guide.steps[selectedStepIndex]! : guide.steps[0] ?? null;

  // Apply active theme tokens to document root
  useEffect(() => {
    const theme = GUIDE_THEMES[guide.theme] ?? GUIDE_THEMES['paper-light'];
    const vars = getThemeCssVars(guide.theme, guide.brand?.accentColor);
    const root = document.documentElement;
    root.setAttribute('data-sg-theme', theme.id);
    root.style.colorScheme = theme.colorScheme;
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', theme.colorScheme);
  }, [guide.theme, guide.brand?.accentColor]);

  // Autosave to IndexedDB whenever guide changes in editable mode
  useEffect(() => {
    if (readOnlySource) return;
    const timer = window.setTimeout(() => {
      void saveActiveGuideLocally(guide);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [guide, readOnlySource]);

  // Roving tabindex fallback for toolbar when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button'));

    const items = getItems();
    items.forEach((b, i) => {
      b.tabIndex = i === 0 ? 0 : -1;
    });

    const onFocusIn = (e: FocusEvent) => {
      const current = getItems();
      const target = e.target as HTMLButtonElement | null;
      if (target && current.includes(target)) {
        current.forEach(b => {
          b.tabIndex = b === target ? 0 : -1;
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const current = getItems();
      const activeIdx = current.indexOf(document.activeElement as HTMLButtonElement);
      if (activeIdx < 0) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (activeIdx + 1) % current.length;
      else if (e.key === 'ArrowLeft')
        nextIdx = (activeIdx - 1 + current.length) % current.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = current.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        current[nextIdx]?.focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [workspaceMode, readOnlySource]);

  const commitGuide = useCallback((updater: (prev: StepGuideV1) => StepGuideV1) => {
    setGuide(prev => {
      const next = {
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      };
      setHistoryPast(past => [...past.slice(-(MAX_HISTORY - 1)), prev]);
      setHistoryFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1]!;
    setHistoryPast(past => past.slice(0, -1));
    setHistoryFuture(future => [guide, ...future.slice(0, MAX_HISTORY - 1)]);
    setGuide(previous);
    setStatusMessage('Undid last change.');
  }, [historyPast, guide]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0]!;
    setHistoryFuture(future => future.slice(1));
    setHistoryPast(past => [...past.slice(-(MAX_HISTORY - 1)), guide]);
    setGuide(next);
    setStatusMessage('Redid change.');
  }, [historyFuture, guide]);

  const updateSelectedStep = useCallback(
    (updater: (step: StepItem) => StepItem) => {
      if (!selectedStep) return;
      const targetId = selectedStep.id;
      commitGuide(prev => ({
        ...prev,
        steps: prev.steps.map(s => (s.id === targetId ? updater(s) : s)),
      }));
    },
    [selectedStep, commitGuide]
  );

  const attachMediaToGuide = useCallback(
    (media: StepMedia, mode: 'add-or-fill' | 'replace') => {
      if (mode === 'replace' && selectedStep) {
        updateSelectedStep(prev => ({
          ...prev,
          kind: 'image',
          media,
        }));
        setStatusMessage('Replaced screenshot while keeping all annotations aligned.');
        return;
      }

      if (selectedStep && selectedStep.kind === 'image' && !selectedStep.media) {
        updateSelectedStep(prev => ({
          ...prev,
          media,
        }));
        setStatusMessage(`Added screenshot to ${selectedStep.title}.`);
        return;
      }

      let newId = '';
      commitGuide(prev => {
        newId = nextStepId(prev.steps);
        const newStep: StepItem = {
          id: newId,
          kind: 'image',
          title: media.alt || `Step ${prev.steps.length + 1}`,
          media,
          annotations: [],
          metadata: { source: 'capture' },
        };
        return {
          ...prev,
          steps: [...prev.steps, newStep],
        };
      });
      if (newId) {
        setSelectedStepId(newId);
        setSelectedAnnotationId(null);
      }
      setStatusMessage('Added new screenshot step.');
    },
    [selectedStep, updateSelectedStep, commitGuide]
  );

  const handleImportImageFiles = useCallback(
    async (files: FileList | File[], mode: 'add-or-fill' | 'replace') => {
      const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      setBusyMessage('Optimizing image locally...');
      try {
        for (let i = 0; i < imageFiles.length; i += 1) {
          const media = await readImageFileAsMedia(imageFiles[i]!);
          attachMediaToGuide(media, i === 0 ? mode : 'add-or-fill');
        }
      } catch (err) {
        setStatusMessage(
          `Image import failed: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setBusyMessage(null);
      }
    },
    [attachMediaToGuide]
  );

  const handleLoadProjectFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validated = validateStepGuide(parsed, { fix: true });
      if (!validated.guide) {
        setStatusMessage('Could not open file: invalid .stepguide JSON.');
        return;
      }
      setGuide(validated.guide);
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelectedStepId(validated.guide.steps[0]?.id ?? null);
      setSelectedAnnotationId(null);
      setReadOnlySource(null);
      setWorkspaceMode('edit');
      setStatusMessage(`Opened "${validated.guide.title}".`);
      libraryDialogRef.current?.close();
    } catch (err) {
      setStatusMessage(
        `Failed to open .stepguide: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }, []);

  // Global clipboard paste (Ctrl/Cmd+V) and keyboard shortcuts (Undo/Redo/Delete)
  useEffect(() => {
    if (readOnlySource || workspaceMode !== 'edit') return;

    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void handleImportImageFiles(files, 'add-or-fill');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const target = e.target as HTMLElement | null;
      const isEditingText = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditingText) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !isEditingText &&
        selectedAnnotationId
      ) {
        e.preventDefault();
        updateSelectedStep(prev => ({
          ...prev,
          annotations: prev.annotations.filter(a => a.id !== selectedAnnotationId),
        }));
        setSelectedAnnotationId(null);
        setStatusMessage('Deleted annotation.');
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    readOnlySource,
    workspaceMode,
    handleImportImageFiles,
    handleUndo,
    handleRedo,
    selectedAnnotationId,
    updateSelectedStep,
  ]);

  const handleCaptureTab = async () => {
    setBusyMessage('Select a browser tab or window to capture...');
    try {
      const media = await captureBrowserTabFrame();
      attachMediaToGuide(media, 'add-or-fill');
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Browser tab capture was cancelled.'
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleAddStep = (kind: StepKind) => {
    let createdId = '';
    commitGuide(prev => {
      createdId = nextStepId(prev.steps);
      const num = prev.steps.length + 1;
      const base: StepItem = {
        id: createdId,
        kind,
        title:
          kind === 'image'
            ? `Step ${num}: Capture screen`
            : kind === 'code'
              ? `Step ${num}: Run command`
              : kind === 'diagram'
                ? `Step ${num}: Architecture overview`
                : `Step ${num}: Important notes`,
        annotations: [],
      };
      if (kind === 'code') {
        base.codeBlock = {
          language: 'bash',
          code: 'echo "Step verified"',
          caption: 'Run in terminal',
        };
      }
      if (kind === 'note') {
        base.bodyMarkdown = '- [ ] Confirm prerequisite\n- [ ] Complete action';
      }
      return {
        ...prev,
        steps: [...prev.steps, base],
      };
    });
    if (createdId) {
      setSelectedStepId(createdId);
      setSelectedAnnotationId(null);
    }
    setStatusMessage(`Added ${kind} step.`);
  };

  const handleDuplicateStep = (id: string) => {
    const idx = guide.steps.findIndex(s => s.id === id);
    if (idx < 0) return;
    let cloneId = '';
    commitGuide(prev => {
      const source = prev.steps[idx];
      if (!source) return prev;
      cloneId = nextStepId(prev.steps);
      const copy: StepItem = {
        ...structuredClone(source),
        id: cloneId,
        title: `${source.title} (Copy)`,
      };
      const nextSteps = [...prev.steps];
      nextSteps.splice(idx + 1, 0, copy);
      return { ...prev, steps: nextSteps };
    });
    if (cloneId) setSelectedStepId(cloneId);
    setStatusMessage('Duplicated step.');
  };

  const handleDeleteStep = (id: string) => {
    commitGuide(prev => {
      const nextSteps = prev.steps.filter(s => s.id !== id);
      return { ...prev, steps: nextSteps };
    });
    if (selectedStepId === id) {
      const remaining = guide.steps.filter(s => s.id !== id);
      setSelectedStepId(remaining[0]?.id ?? null);
      setSelectedAnnotationId(null);
    }
    setStatusMessage('Deleted step.');
  };

  const handleReorderSteps = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= guide.steps.length ||
      toIndex >= guide.steps.length
    ) {
      return;
    }
    commitGuide(prev => {
      const nextSteps = [...prev.steps];
      const [moved] = nextSteps.splice(fromIndex, 1);
      if (moved) nextSteps.splice(toIndex, 0, moved);
      return { ...prev, steps: nextSteps };
    });
    setStatusMessage(`Moved step ${fromIndex + 1} to position ${toIndex + 1}.`);
  };

  const handleBakeCurrentStepRedactions = async () => {
    if (!selectedStep?.media) return;
    const redactions = selectedStep.annotations.filter(
      (a): a is RedactionAnnotation => a.type === 'redaction'
    );
    if (redactions.length === 0) return;

    setBusyMessage('Destructively baking PII redactions into pixels...');
    try {
      const baked = await bakeAndCompressImageDataUrl(selectedStep.media.src, redactions, {
        maxWidth: selectedStep.media.width,
        quality: 0.9,
      });
      updateSelectedStep(prev =>
        stripRedactionAnnotations(
          {
            ...prev,
            media: prev.media
              ? {
                  ...prev.media,
                  src: baked.dataUrl,
                  mimeType: baked.mimeType,
                  width: baked.width,
                  height: baked.height,
                  redactionsBaked: true,
                }
              : undefined,
          },
          baked.dataUrl
        )
      );
      setSelectedAnnotationId(null);
      setStatusMessage('PII redactions permanently baked into image pixels.');
    } catch (err) {
      setStatusMessage(
        `Redaction baking failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportHtml = async () => {
    setBusyMessage('Baking redactions, compressing WebP images, and building offline HTML...');
    try {
      const [viewerJsRes, viewerCssRes] = await Promise.all([
        fetch('./viewer.js'),
        fetch('./viewer.css'),
      ]);
      if (!viewerJsRes.ok || !viewerCssRes.ok) {
        throw new Error('Could not load local viewer.js / viewer.css runtime bundle.');
      }
      const [viewerJs, viewerCss] = await Promise.all([
        viewerJsRes.text(),
        viewerCssRes.text(),
      ]);

      const bakedGuide = await prepareBakedGuideForExport(guide, {
        maxWidth: exportMaxWidth,
        quality: 0.82,
      });

      const html = exportGuideToInteractiveHtml(bakedGuide, {
        viewerJs,
        viewerCss,
        defaultViewMode: exportDefaultMode,
      });

      const filename = `${slugifyId(guide.title, 'step-guide')}.html`;
      downloadTextOrBlob(filename, html, 'text/html;charset=utf-8');
      const kb = Math.round(html.length / 1024);
      setStatusMessage(`Exported offline Interactive HTML (${filename}, ${kb} KB).`);
      exportDialogRef.current?.close();
    } catch (err) {
      setStatusMessage(
        `HTML export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportMarkdown = async () => {
    setBusyMessage('Baking redactions and generating Markdown...');
    try {
      const bakedGuide = await prepareBakedGuideForExport(guide, {
        maxWidth: exportMaxWidth,
        quality: 0.82,
      });
      const { markdown } = exportGuideToMarkdown(bakedGuide, { assetMode: 'inline' });
      const filename = `${slugifyId(guide.title, 'step-guide')}.md`;
      downloadTextOrBlob(filename, markdown, 'text/markdown;charset=utf-8');
      setStatusMessage(`Exported Markdown (${filename}).`);
      exportDialogRef.current?.close();
    } catch (err) {
      setStatusMessage(
        `Markdown export failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSaveStepGuideFile = () => {
    const json = serializeStepGuide(guide);
    const filename = `${slugifyId(guide.title, 'guide')}.stepguide`;
    downloadTextOrBlob(filename, json, 'application/json;charset=utf-8');
    setStatusMessage(`Saved ${filename} locally.`);
    exportDialogRef.current?.close();
  };

  const handleLoadDemo = (demo: StepGuideV1) => {
    const clone = structuredClone(demo);
    setGuide(clone);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedStepId(clone.steps[0]?.id ?? null);
    setSelectedAnnotationId(null);
    setReadOnlySource(null);
    setWorkspaceMode('edit');
    setStatusMessage(`Loaded starter demo "${clone.title}".`);
    libraryDialogRef.current?.close();
  };

  const handleNewBlankGuide = () => {
    const fresh = createEmptyGuide({ title: 'Untitled Step Guide' });
    fresh.steps.push({
      id: 'step-01',
      kind: 'image',
      title: 'Step 1: Paste or drop your first screenshot',
      annotations: [],
    });
    setGuide(fresh);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedStepId('step-01');
    setSelectedAnnotationId(null);
    setReadOnlySource(null);
    setWorkspaceMode('edit');
    setStatusMessage('Created a new blank step guide.');
    libraryDialogRef.current?.close();
  };

  const handleChangeAiConfig = (next: AiConfig) => {
    setAiConfig(next);
    saveLocalAiConfig(next);
  };

  const handlePolishCurrentStep = async () => {
    if (!selectedStep) return;
    const providerLabel = getProviderMeta(aiConfig.provider).shortLabel;
    setBusyMessage(`Polishing step with ${providerLabel}...`);
    try {
      const polished = await polishStepCopy(selectedStep, guide.title, aiConfig);
      updateSelectedStep(prev => ({
        ...prev,
        title: polished.title,
        bodyMarkdown: polished.bodyMarkdown,
        callout: polished.callout ?? prev.callout,
      }));
      setStatusMessage(`Polished step copy with ${providerLabel} (Undo available).`);
      aiDialogRef.current?.close();
    } catch (err) {
      setStatusMessage(
        `AI Polish failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRewriteForAudience = async (audience: GuideAudience) => {
    if (guide.steps.length === 0) return;
    const providerLabel = getProviderMeta(aiConfig.provider).shortLabel;
    setBusyMessage(`Rewriting guide with ${providerLabel}...`);
    try {
      const rewritten = await rewriteGuideForAudience(guide, audience, aiConfig);
      commitGuide(() => rewritten);
      setStatusMessage(`Rewrote guide for ${audience} with ${providerLabel} (Undo available).`);
      aiDialogRef.current?.close();
    } catch (err) {
      setStatusMessage(
        `AI Rewrite failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDraftFromOutline = async (outlineText: string) => {
    const providerLabel = getProviderMeta(aiConfig.provider).shortLabel;
    setBusyMessage(`Drafting guide outline with ${providerLabel}...`);
    try {
      const drafted = await draftGuideFromOutline(outlineText, aiConfig);
      commitGuide(() => drafted);
      setSelectedStepId(drafted.steps[0]?.id ?? null);
      setSelectedAnnotationId(null);
      setStatusMessage(
        `Drafted ${drafted.steps.length} steps with ${providerLabel} (Undo available).`
      );
      aiDialogRef.current?.close();
    } catch (err) {
      setStatusMessage(
        `AI Draft failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleOpenRemoteUrl = async () => {
    if (!remoteUrlInput.trim()) return;
    setBusyMessage('Loading remote .stepguide...');
    try {
      const remote = await fetchRemoteStepGuide(remoteUrlInput);
      setGuide(remote);
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelectedStepId(remote.steps[0]?.id ?? null);
      setSelectedAnnotationId(null);
      setReadOnlySource(remoteUrlInput.trim());
      setStatusMessage(`Opened remote guide "${remote.title}".`);
      libraryDialogRef.current?.close();
    } catch (err) {
      setStatusMessage(
        `Remote load failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  // Read-only ?src= view mode with 1-click "Open Editable Copy"
  if (readOnlySource) {
    return (
      <div class="sg-readonly-wrapper">
        <div class="sg-readonly-banner" role="region" aria-label="Read-only shared guide">
          <span>Viewing shared guide locally (read-only)</span>
          <button
            type="button"
            class="sg-btn sg-btn-primary sg-btn-xs"
            onClick={() => {
              setReadOnlySource(null);
              setWorkspaceMode('edit');
              setStatusMessage('Opened editable local copy in Step Guide Studio.');
            }}
          >
            Open Editable Copy
          </button>
        </div>
        <ViewerApp guide={guide} standalone={false} />
      </div>
    );
  }

  return (
    <div
      class={isDragOverWindow ? 'sg-app-shell sg-app-dragover' : 'sg-app-shell'}
      onDragOver={e => {
        if (e.dataTransfer?.types.includes('Files')) {
          e.preventDefault();
          setIsDragOverWindow(true);
        }
      }}
      onDragLeave={e => {
        if (e.currentTarget === e.target) {
          setIsDragOverWindow(false);
        }
      }}
      onDrop={e => {
        if (!e.dataTransfer?.files?.length) return;
        e.preventDefault();
        setIsDragOverWindow(false);
        const files = Array.from(e.dataTransfer.files);
        const projectFile = files.find(
          f => f.name.endsWith('.stepguide') || f.name.endsWith('.json')
        );
        if (projectFile) {
          void handleLoadProjectFile(projectFile);
          return;
        }
        void handleImportImageFiles(files, 'add-or-fill');
      }}
    >
      <p role="status" class="visually-hidden">
        {busyMessage || statusMessage}
      </p>

      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        multiple
        hidden
        onChange={e => {
          const files = (e.currentTarget as HTMLInputElement).files;
          if (files?.length) void handleImportImageFiles(files, 'add-or-fill');
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />
      <input
        ref={replaceImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        hidden
        onChange={e => {
          const files = (e.currentTarget as HTMLInputElement).files;
          if (files?.length) void handleImportImageFiles(files, 'replace');
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".stepguide,.json,application/json"
        hidden
        onChange={e => {
          const file = (e.currentTarget as HTMLInputElement).files?.[0];
          if (file) void handleLoadProjectFile(file);
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />

      <header class="sg-editor-header">
        <div class="sg-brand-group">
          <span class="sg-brand-mark" aria-hidden="true">
            SG
          </span>
          <label class="sg-title-input-wrap">
            <span class="visually-hidden">Guide title</span>
            <input
              type="text"
              class="sg-guide-title-input"
              value={guide.title}
              aria-label="Guide title"
              onInput={e => {
                const title = (e.currentTarget as HTMLInputElement).value;
                commitGuide(prev => ({ ...prev, title }));
              }}
              onKeyDown={e => {
                if (e.isComposing || e.keyCode === 229) return;
              }}
            />
          </label>
        </div>

        <nav class="sg-header-actions" aria-label="Workspace actions">
          <div class="sg-segmented" role="group" aria-label="Workspace mode">
            <button
              type="button"
              class={workspaceMode === 'edit' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
              aria-pressed={workspaceMode === 'edit'}
              onClick={() => setWorkspaceMode('edit')}
            >
              Edit
            </button>
            <button
              type="button"
              class={
                workspaceMode === 'preview' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'
              }
              aria-pressed={workspaceMode === 'preview'}
              onClick={() => setWorkspaceMode('preview')}
            >
              Preview
            </button>
          </div>

          <select
            class="sg-select sg-select-compact"
            aria-label="Guide theme"
            value={guide.theme}
            onChange={e => {
              const theme = (e.currentTarget as HTMLSelectElement).value as GuideThemeId;
              commitGuide(prev => ({ ...prev, theme }));
            }}
          >
            {THEME_LIST.map(t => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            class="sg-select sg-select-compact"
            aria-label="Screenshot frame style"
            value={guide.frameStyle}
            onChange={e => {
              const frameStyle = (e.currentTarget as HTMLSelectElement).value as FrameStyle;
              commitGuide(prev => ({ ...prev, frameStyle }));
            }}
          >
            <option value="browser">Browser Frame</option>
            <option value="window">Window Frame</option>
            <option value="minimal">Minimal Border</option>
            <option value="none">No Frame</option>
          </select>

          <button
            type="button"
            class="sg-btn sg-btn-ghost"
            onClick={() => aiDialogRef.current?.showModal()}
          >
            AI: {getProviderMeta(aiConfig.provider).shortLabel}
          </button>

          <button
            type="button"
            class="sg-btn sg-btn-ghost"
            onClick={() => libraryDialogRef.current?.showModal()}
          >
            Demos / Open
          </button>

          <button
            type="button"
            class="sg-btn sg-btn-primary"
            onClick={() => {
              setExportDefaultMode(guide.defaultViewMode);
              exportDialogRef.current?.showModal();
            }}
          >
            Export
          </button>
        </nav>
      </header>

      {workspaceMode === 'preview' ? (
        <div class="sg-preview-pane">
          <ViewerApp guide={guide} standalone={false} />
        </div>
      ) : (
        <>
          {/* Accessible annotation & capture toolbar */}
          <div
            ref={toolbarRef}
            role="toolbar"
            aria-label="Annotation and capture tools"
            class="sg-editor-toolbar"
            {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
          >
            <div role="group" aria-label="Annotation tools" class="sg-toolbar-group">
              {TOOL_LIST.map(tool => (
                <button
                  key={tool.id}
                  type="button"
                  class="sg-tool-btn"
                  aria-pressed={activeTool === tool.id}
                  title={tool.hint}
                  onClick={() => setActiveTool(tool.id)}
                >
                  {tool.label}
                </button>
              ))}
            </div>

            <span role="separator" aria-orientation="vertical" class="sg-toolbar-sep" />

            <div role="group" aria-label="Highlight color" class="sg-toolbar-group">
              {(['accent', 'amber', 'green', 'red'] as const).map(color => (
                <button
                  key={color}
                  type="button"
                  class={`sg-swatch-btn sg-swatch-${color}`}
                  aria-label={`Color ${color}`}
                  aria-pressed={activeColor === color}
                  title={`Color: ${color}`}
                  onClick={() => setActiveColor(color)}
                />
              ))}
            </div>

            <span role="separator" aria-orientation="vertical" class="sg-toolbar-sep" />

            <div role="group" aria-label="Capture media" class="sg-toolbar-group">
              <button
                type="button"
                class="sg-tool-btn"
                title="Upload screenshot image"
                onClick={() => imageInputRef.current?.click()}
              >
                + Image
              </button>
              <button
                type="button"
                class="sg-tool-btn"
                title="Capture a browser tab or window frame"
                onClick={() => void handleCaptureTab()}
              >
                Capture Tab
              </button>
            </div>

            <span role="separator" aria-orientation="vertical" class="sg-toolbar-sep" />

            <div role="group" aria-label="History" class="sg-toolbar-group">
              <button
                type="button"
                class="sg-tool-btn"
                aria-disabled={historyPast.length === 0 ? 'true' : undefined}
                title="Undo (Ctrl+Z)"
                onClick={() => {
                  if (historyPast.length > 0) handleUndo();
                }}
              >
                Undo
              </button>
              <button
                type="button"
                class="sg-tool-btn"
                aria-disabled={historyFuture.length === 0 ? 'true' : undefined}
                title="Redo (Ctrl+Shift+Z)"
                onClick={() => {
                  if (historyFuture.length > 0) handleRedo();
                }}
              >
                Redo
              </button>
            </div>

            <span class="sg-status-pill">{busyMessage || statusMessage}</span>
          </div>

          <div class="sg-editor-grid">
            <StepSidebar
              steps={guide.steps}
              selectedStepId={selectedStep?.id ?? null}
              onSelectStep={id => {
                setSelectedStepId(id);
                setSelectedAnnotationId(null);
              }}
              onAddStep={handleAddStep}
              onDuplicateStep={handleDuplicateStep}
              onDeleteStep={handleDeleteStep}
              onReorderSteps={handleReorderSteps}
            />

            <main class="sg-canvas-workspace" id="sg-editor-stage">
              {selectedStep ? (
                <StageCanvas
                  step={selectedStep}
                  stepNumber={selectedStepIndex >= 0 ? selectedStepIndex + 1 : 1}
                  frameStyle={guide.frameStyle}
                  activeTool={activeTool}
                  activeColor={activeColor}
                  selectedAnnotationId={selectedAnnotationId}
                  onSelectAnnotation={setSelectedAnnotationId}
                  onUpdateStep={updateSelectedStep}
                  onTriggerUploadImage={() => imageInputRef.current?.click()}
                  onTriggerCaptureTab={() => void handleCaptureTab()}
                />
              ) : (
                <div class="sg-dropzone-empty">
                  <h2>Start your first step</h2>
                  <p>Paste a screenshot, drop images here, or click + Screen in the sidebar.</p>
                </div>
              )}
            </main>

            <InspectorPanel
              step={selectedStep}
              selectedAnnotationId={selectedAnnotationId}
              onUpdateStep={updateSelectedStep}
              onDeleteAnnotation={id => {
                updateSelectedStep(prev => ({
                  ...prev,
                  annotations: prev.annotations.filter(a => a.id !== id),
                }));
                setSelectedAnnotationId(null);
                setStatusMessage('Deleted annotation.');
              }}
              onReplaceScreenshot={() => replaceImageInputRef.current?.click()}
              onBakeStepRedactions={() => void handleBakeCurrentStepRedactions()}
              onPolishStepWithAi={() => void handlePolishCurrentStep()}
              aiBusy={Boolean(busyMessage)}
              bakingRedactions={Boolean(busyMessage)}
            />
          </div>
        </>
      )}

      <AiAssistDialog
        dialogRef={aiDialogRef}
        config={aiConfig}
        busy={Boolean(busyMessage)}
        hasSelectedStep={Boolean(selectedStep)}
        hasSteps={guide.steps.length > 0}
        onChangeConfig={handleChangeAiConfig}
        onPolishCurrentStep={() => void handlePolishCurrentStep()}
        onRewriteForAudience={audience => void handleRewriteForAudience(audience)}
        onDraftFromOutline={outline => void handleDraftFromOutline(outline)}
      />

      {/* Native <dialog> for Demos / Open / New */}
      <dialog
        ref={libraryDialogRef}
        class="sg-dialog"
        aria-labelledby="sg-library-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-library-title" class="sg-dialog-title">
            Starter Demos & Local Files
          </h1>
          <form method="dialog">
            <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
              Close
            </button>
          </form>
        </div>

        <div class="sg-dialog-body">
          <div class="sg-dialog-actions-row">
            <button type="button" class="sg-btn sg-btn-primary" onClick={handleNewBlankGuide}>
              + New Blank Guide
            </button>
            <button
              type="button"
              class="sg-btn"
              onClick={() => projectInputRef.current?.click()}
            >
              Open Local .stepguide File
            </button>
          </div>

          <h2 class="sg-dialog-subhead">Built-in Starter Demos</h2>
          <div class="sg-demo-cards">
            {STARTER_DEMOS.map(demo => (
              <button
                key={demo.id}
                type="button"
                class="sg-demo-card"
                onClick={() => handleLoadDemo(demo)}
              >
                <strong>{demo.title}</strong>
                <span>{demo.subtitle}</span>
                <small>
                  {demo.steps.length} steps · {demo.theme} · {demo.defaultViewMode} mode
                </small>
              </button>
            ))}
          </div>

          <h2 class="sg-dialog-subhead">Open Public .stepguide URL</h2>
          <div class="sg-inline-row">
            <input
              type="url"
              class="sg-input"
              placeholder="https://github.com/org/repo/blob/main/guide.stepguide"
              value={remoteUrlInput}
              onInput={e => setRemoteUrlInput((e.currentTarget as HTMLInputElement).value)}
            />
            <button type="button" class="sg-btn" onClick={() => void handleOpenRemoteUrl()}>
              Load URL
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog> for Export */}
      <dialog
        ref={exportDialogRef}
        class="sg-dialog"
        aria-labelledby="sg-export-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-export-title" class="sg-dialog-title">
            Export Offline Walkthrough
          </h1>
          <form method="dialog">
            <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
              Close
            </button>
          </form>
        </div>

        <div class="sg-dialog-body">
          <p class="sg-dialog-note">
            Every export runs 100% locally in your browser. All PII redaction boxes are
            destructively baked into pixels before WebP compression so unblurred data never leaves your device.
          </p>

          <div class="sg-export-options">
            <label class="sg-field">
              <span class="sg-field-label">Default viewer mode</span>
              <select
                class="sg-select sg-input-full"
                value={exportDefaultMode}
                onChange={e =>
                  setExportDefaultMode(
                    (e.currentTarget as HTMLSelectElement).value as ViewMode
                  )
                }
              >
                <option value="tour">Interactive Click-Through Tour</option>
                <option value="guide">Scrollable Printable Guide</option>
              </select>
            </label>

            <label class="sg-field">
              <span class="sg-field-label">Max screenshot width</span>
              <select
                class="sg-select sg-input-full"
                value={exportMaxWidth}
                onChange={e =>
                  setExportMaxWidth(Number((e.currentTarget as HTMLSelectElement).value))
                }
              >
                <option value={1280}>1280px (Compact - smallest file)</option>
                <option value={1600}>1600px (Balanced - recommended)</option>
                <option value={2400}>2400px (High-DPI Retina)</option>
              </select>
            </label>
          </div>

          <div class="sg-export-buttons">
            <button
              type="button"
              class="sg-btn sg-btn-primary"
              disabled={Boolean(busyMessage)}
              onClick={() => void handleExportHtml()}
            >
              Export Single-File Interactive HTML
            </button>
            <button
              type="button"
              class="sg-btn"
              disabled={Boolean(busyMessage)}
              onClick={() => void handleExportMarkdown()}
            >
              Export Markdown (.md)
            </button>
            <button
              type="button"
              class="sg-btn sg-btn-ghost"
              onClick={handleSaveStepGuideFile}
            >
              Save Project (.stepguide JSON)
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
