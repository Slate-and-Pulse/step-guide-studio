import type { JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { STARTER_DEMOS } from '../core/demos.js';
import {
  type AnnotationColor,
  COORD_MAX,
  type FrameStyle,
  type GuideThemeId,
  type RedactionAnnotation,
  type StepAnnotation,
  type StepGuideV1,
  type StepItem,
  type StepKind,
  type StepMedia,
  type ViewMode,
  clampCoord,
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
import {
  type SavedGuideSummary,
  deleteSavedGuide,
  fetchRemoteStepGuide,
  listSavedGuides,
  loadSavedGuide,
  saveActiveGuideLocally,
} from '../web/localStore.js';
import { AiAssistDialog } from './AiAssistDialog.js';
import {
  DEFAULT_WEB_CAPABILITIES,
  type StudioHostAdapter,
} from './hostAdapter.js';
import {
  BRAND_LOGO_DATA_URL,
  BRAND_LOGO_HEIGHT,
  BRAND_LOGO_WIDTH,
} from './brandLogo.js';
import { InspectorPanel } from './InspectorPanel.js';
import { type EditorTool, StageCanvas } from './StageCanvas.js';
import { StepSidebar } from './StepSidebar.js';

export interface EditorAppProps {
  initialGuide: StepGuideV1;
  initialReadOnlyUrl?: string | null;
  initialError?: string | null;
  initialWorkspaceMode?: 'edit' | 'preview';
  host?: StudioHostAdapter;
}

type BusyKind = 'none' | 'ai' | 'bake' | 'export' | 'remote' | 'media';

const MAX_HISTORY = 40;
const TYPING_DEBOUNCE_MS = 600;

const TOOL_LIST: ReadonlyArray<{ id: EditorTool; label: string; hint: string }> = [
  { id: 'select', label: 'Select', hint: 'Select, move, or resize annotations' },
  { id: 'hotspot', label: 'Hotspot', hint: 'Click image to place interactive numbered hotspot' },
  { id: 'highlight', label: 'Highlight', hint: 'Drag box to highlight UI region' },
  { id: 'arrow', label: 'Arrow', hint: 'Drag to draw directional pointer arrow' },
  { id: 'callout', label: 'Callout', hint: 'Click to place short floating label' },
  { id: 'redaction', label: 'Redact PII', hint: 'Drag box to destructively pixelate sensitive data' },
];

function nudgeAnnotationBy(
  ann: StepAnnotation,
  dx: number,
  dy: number
): StepAnnotation {
  switch (ann.type) {
    case 'hotspot':
    case 'callout':
      return {
        ...ann,
        x: clampCoord(ann.x + dx),
        y: clampCoord(ann.y + dy),
      };
    case 'highlight':
    case 'redaction':
    case 'zoomLoupe':
      return {
        ...ann,
        x: Math.max(0, Math.min(COORD_MAX - ann.w, ann.x + dx)),
        y: Math.max(0, Math.min(COORD_MAX - ann.h, ann.y + dy)),
      };
    case 'arrow': {
      const minDx = -Math.min(ann.x1, ann.x2);
      const maxDx = COORD_MAX - Math.max(ann.x1, ann.x2);
      const minDy = -Math.min(ann.y1, ann.y2);
      const maxDy = COORD_MAX - Math.max(ann.y1, ann.y2);
      const cDx = Math.max(minDx, Math.min(maxDx, dx));
      const cDy = Math.max(minDy, Math.min(maxDy, dy));
      return {
        ...ann,
        x1: ann.x1 + cDx,
        y1: ann.y1 + cDy,
        x2: ann.x2 + cDx,
        y2: ann.y2 + cDy,
      };
    }
  }
}

export function EditorApp({
  initialGuide,
  initialReadOnlyUrl = null,
  initialError = null,
  initialWorkspaceMode = 'edit',
  host,
}: EditorAppProps): JSX.Element {
  const caps = host?.capabilities ?? DEFAULT_WEB_CAPABILITIES;
  const isVsCodeHost = host?.kind === 'vscode';
  const [guide, setGuide] = useState<StepGuideV1>(initialGuide);
  const [readOnlySource, setReadOnlySource] = useState<string | null>(initialReadOnlyUrl);
  const [historyPast, setHistoryPast] = useState<StepGuideV1[]>([]);
  const [historyFuture, setHistoryFuture] = useState<StepGuideV1[]>([]);
  const [workspaceMode, setWorkspaceMode] = useState<'edit' | 'preview'>(initialWorkspaceMode);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(
    initialGuide.steps[0]?.id ?? null
  );
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('accent');
  const [statusMessage, setStatusMessage] = useState<string>('Ready - all work stays local on your device.');
  const [busyKind, setBusyKind] = useState<BusyKind>('none');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(initialError);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [savedGuides, setSavedGuides] = useState<SavedGuideSummary[]>([]);
  const [exportDefaultMode, setExportDefaultMode] = useState<ViewMode>(
    initialGuide.defaultViewMode
  );
  const [exportMaxWidth, setExportMaxWidth] = useState<number>(1600);
  const [remoteUrlInput, setRemoteUrlInput] = useState<string>('');
  const [isDragOverWindow, setIsDragOverWindow] = useState<boolean>(false);
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => loadLocalAiConfig());

  const guideRef = useRef<StepGuideV1>(initialGuide);
  const historyPastRef = useRef<StepGuideV1[]>([]);
  const historyFutureRef = useRef<StepGuideV1[]>([]);
  const pendingDebounceRef = useRef<{ snapshot: StepGuideV1; timer: number } | null>(null);
  const interactionSnapshotRef = useRef<StepGuideV1 | null>(null);
  const suppressNextSaveRef = useRef<boolean>(false);
  const didMountAutosaveRef = useRef<boolean>(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const exportDialogRef = useRef<HTMLDialogElement | null>(null);
  const libraryDialogRef = useRef<HTMLDialogElement | null>(null);
  const aiDialogRef = useRef<HTMLDialogElement | null>(null);
  const settingsDialogRef = useRef<HTMLDialogElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  const selectedStepIndex = guide.steps.findIndex(s => s.id === selectedStepId);
  const selectedStep =
    selectedStepIndex >= 0 ? guide.steps[selectedStepIndex]! : guide.steps[0] ?? null;

  const isImageStep = selectedStep?.kind === 'image';
  const effectiveTool: EditorTool = isImageStep ? activeTool : 'select';
  const colorToolsEnabled =
    isImageStep && (effectiveTool === 'highlight' || effectiveTool === 'arrow');

  const refreshSavedGuides = useCallback(async () => {
    const items = await listSavedGuides();
    setSavedGuides(items);
  }, []);

  useEffect(() => {
    if (!caps.canUseLibrary) return;
    void refreshSavedGuides();
  }, [caps.canUseLibrary, refreshSavedGuides]);

  useEffect(() => {
    return () => {
      if (pendingDebounceRef.current) {
        window.clearTimeout(pendingDebounceRef.current.timer);
      }
    };
  }, []);

  // Subscribe to external document updates from host (e.g. VS Code CustomTextEditor)
  useEffect(() => {
    const subscribe = host?.onExternalGuideUpdate;
    if (!subscribe) return;
    return subscribe(incomingGuide => {
      if (guideRef.current === incomingGuide) return;
      if (pendingDebounceRef.current) {
        window.clearTimeout(pendingDebounceRef.current.timer);
        pendingDebounceRef.current = null;
      }
      interactionSnapshotRef.current = null;
      suppressNextSaveRef.current = true;
      guideRef.current = incomingGuide;
      setGuide(incomingGuide);
      setSelectedStepId(prevId => {
        if (prevId && incomingGuide.steps.some(s => s.id === prevId)) {
          return prevId;
        }
        return incomingGuide.steps[0]?.id ?? null;
      });
      setSelectedAnnotationId(prevAnnId => {
        if (!prevAnnId) return null;
        const stillExists = incomingGuide.steps.some(s =>
          s.annotations.some(a => a.id === prevAnnId)
        );
        return stillExists ? prevAnnId : null;
      });
    });
  }, [host]);

  // Apply active theme tokens to document root (skipped in VS Code webview where theme is scoped to .sg-app-shell)
  useEffect(() => {
    if (isVsCodeHost) return;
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
  }, [guide.theme, guide.brand?.accentColor, isVsCodeHost]);

  // Autosave whenever guide changes in editable mode
  useEffect(() => {
    if (readOnlySource) return;
    if (!didMountAutosaveRef.current) {
      didMountAutosaveRef.current = true;
      if (host?.saveGuide) return;
    }
    if (suppressNextSaveRef.current) {
      suppressNextSaveRef.current = false;
      return;
    }
    const saveFn = host?.saveGuide;
    const delayMs = saveFn ? 250 : 350;
    const timer = window.setTimeout(() => {
      if (saveFn) {
        void saveFn(guide);
      } else {
        void saveActiveGuideLocally(guide);
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [guide, readOnlySource, host]);

  // Roving tabindex fallback for toolbar when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));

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
  }, [workspaceMode, readOnlySource, isImageStep, colorToolsEnabled]);

  const setPastSync = useCallback((nextPast: StepGuideV1[]) => {
    historyPastRef.current = nextPast;
    setHistoryPast(nextPast);
  }, []);

  const setFutureSync = useCallback((nextFuture: StepGuideV1[]) => {
    historyFutureRef.current = nextFuture;
    setHistoryFuture(nextFuture);
  }, []);

  const pushHistorySnapshot = useCallback(
    (previousGuide: StepGuideV1) => {
      const nextPast = [...historyPastRef.current.slice(-(MAX_HISTORY - 1)), previousGuide];
      setPastSync(nextPast);
      setFutureSync([]);
    },
    [setPastSync, setFutureSync]
  );

  const flushPendingHistory = useCallback(() => {
    const pending = pendingDebounceRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingDebounceRef.current = null;
    pushHistorySnapshot(pending.snapshot);
  }, [pushHistorySnapshot]);

  const resetWorkspaceWithGuide = useCallback(
    (nextGuide: StepGuideV1, nextReadOnly: string | null) => {
      if (pendingDebounceRef.current) {
        window.clearTimeout(pendingDebounceRef.current.timer);
        pendingDebounceRef.current = null;
      }
      interactionSnapshotRef.current = null;
      guideRef.current = nextGuide;
      setGuide(nextGuide);
      setPastSync([]);
      setFutureSync([]);
      setSelectedStepId(nextGuide.steps[0]?.id ?? null);
      setSelectedAnnotationId(null);
      setReadOnlySource(nextReadOnly);
      setWorkspaceMode('edit');
      setDialogError(null);
    },
    [setPastSync, setFutureSync]
  );

  const updateGuideTransient = useCallback(
    (updater: (prev: StepGuideV1) => StepGuideV1) => {
      const prev = guideRef.current;
      const next: StepGuideV1 = {
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      };
      guideRef.current = next;
      setGuide(next);
    },
    []
  );

  const updateStepTransient = useCallback(
    (stepId: string, updater: (step: StepItem) => StepItem) => {
      updateGuideTransient(prev => ({
        ...prev,
        steps: prev.steps.map(s => (s.id === stepId ? updater(s) : s)),
      }));
    },
    [updateGuideTransient]
  );

  const commitGuide = useCallback(
    (updater: (prev: StepGuideV1) => StepGuideV1) => {
      flushPendingHistory();
      const prev = guideRef.current;
      const next: StepGuideV1 = {
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      };
      guideRef.current = next;
      setGuide(next);
      pushHistorySnapshot(prev);
    },
    [flushPendingHistory, pushHistorySnapshot]
  );

  const updateGuideDebounced = useCallback(
    (updater: (prev: StepGuideV1) => StepGuideV1) => {
      const existing = pendingDebounceRef.current;
      const snapshot = existing ? existing.snapshot : guideRef.current;
      if (existing) {
        window.clearTimeout(existing.timer);
      }
      updateGuideTransient(updater);
      const timer = window.setTimeout(() => {
        pendingDebounceRef.current = null;
        pushHistorySnapshot(snapshot);
      }, TYPING_DEBOUNCE_MS);
      pendingDebounceRef.current = { snapshot, timer };
    },
    [updateGuideTransient, pushHistorySnapshot]
  );

  const updateStepDebounced = useCallback(
    (stepId: string, updater: (step: StepItem) => StepItem) => {
      updateGuideDebounced(prev => ({
        ...prev,
        steps: prev.steps.map(s => (s.id === stepId ? updater(s) : s)),
      }));
    },
    [updateGuideDebounced]
  );

  const handleUndo = useCallback(() => {
    if (pendingDebounceRef.current) {
      const pending = pendingDebounceRef.current;
      window.clearTimeout(pending.timer);
      pendingDebounceRef.current = null;
      const current = guideRef.current;
      guideRef.current = pending.snapshot;
      setGuide(pending.snapshot);
      setFutureSync([current, ...historyFutureRef.current.slice(0, MAX_HISTORY - 1)]);
      setStatusMessage('Undid last change.');
      return;
    }

    const past = historyPastRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1]!;
    const current = guideRef.current;
    setPastSync(past.slice(0, -1));
    setFutureSync([current, ...historyFutureRef.current.slice(0, MAX_HISTORY - 1)]);
    guideRef.current = previous;
    setGuide(previous);
    setStatusMessage('Undid last change.');
  }, [setPastSync, setFutureSync]);

  const handleRedo = useCallback(() => {
    flushPendingHistory();
    const future = historyFutureRef.current;
    if (future.length === 0) return;
    const next = future[0]!;
    const current = guideRef.current;
    setFutureSync(future.slice(1));
    setPastSync([...historyPastRef.current.slice(-(MAX_HISTORY - 1)), current]);
    guideRef.current = next;
    setGuide(next);
    setStatusMessage('Redid change.');
  }, [flushPendingHistory, setPastSync, setFutureSync]);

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

  const handleBeginStageInteraction = useCallback(() => {
    flushPendingHistory();
    interactionSnapshotRef.current = guideRef.current;
  }, [flushPendingHistory]);

  const handleEndStageInteraction = useCallback(
    (didChange: boolean) => {
      const snapshot = interactionSnapshotRef.current;
      interactionSnapshotRef.current = null;
      if (didChange && snapshot) {
        pushHistorySnapshot(snapshot);
      }
    },
    [pushHistorySnapshot]
  );

  const attachMediaToGuide = useCallback(
    (media: StepMedia, mode: 'add-or-fill' | 'replace') => {
      const currentGuide = guideRef.current;
      const currentStep =
        currentGuide.steps.find(s => s.id === selectedStepId) ??
        currentGuide.steps[0] ??
        null;

      if (mode === 'replace' && currentStep) {
        commitGuide(prev => ({
          ...prev,
          steps: prev.steps.map(s =>
            s.id === currentStep.id ? { ...s, kind: 'image', media } : s
          ),
        }));
        setStatusMessage('Replaced screenshot while keeping all annotations aligned.');
        return;
      }

      if (currentStep && currentStep.kind === 'image' && !currentStep.media) {
        commitGuide(prev => ({
          ...prev,
          steps: prev.steps.map(s =>
            s.id === currentStep.id ? { ...s, media } : s
          ),
        }));
        setStatusMessage(`Added screenshot to ${currentStep.title}.`);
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
    [selectedStepId, commitGuide]
  );

  const handleImportImageFiles = useCallback(
    async (files: FileList | File[], mode: 'add-or-fill' | 'replace') => {
      const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      setBusyKind('media');
      setBusyMessage('Optimizing image locally...');
      try {
        for (let i = 0; i < imageFiles.length; i += 1) {
          const media = await readImageFileAsMedia(imageFiles[i]!);
          attachMediaToGuide(media, i === 0 ? mode : 'add-or-fill');
        }
      } catch (err) {
        const msg = `Image import failed: ${err instanceof Error ? err.message : String(err)}`;
        setBannerError(msg);
        setStatusMessage(msg);
      } finally {
        setBusyKind('none');
        setBusyMessage(null);
      }
    },
    [attachMediaToGuide]
  );

  const handleLoadProjectFile = useCallback(
    async (file: File) => {
      try {
        if (!readOnlySource) {
          await saveActiveGuideLocally(guideRef.current);
        }
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        const validated = validateStepGuide(parsed, { fix: true });
        if (!validated.guide) {
          const msg = 'Could not open file: invalid .stepguide JSON.';
          if (libraryDialogRef.current?.open) setDialogError(msg);
          else setBannerError(msg);
          setStatusMessage(msg);
          return;
        }
        resetWorkspaceWithGuide(validated.guide, null);
        await saveActiveGuideLocally(validated.guide);
        await refreshSavedGuides();
        if (validated.issues.length > 0) {
          const count = validated.issues.length;
          setStatusMessage(
            `Opened "${validated.guide.title}" with ${count} validation warning${count > 1 ? 's' : ''}: ${validated.issues[0]!.message}`
          );
        } else {
          setStatusMessage(`Opened "${validated.guide.title}".`);
        }
        libraryDialogRef.current?.close();
      } catch (err) {
        const msg = `Failed to open .stepguide: ${err instanceof Error ? err.message : String(err)}`;
        if (libraryDialogRef.current?.open) setDialogError(msg);
        else setBannerError(msg);
        setStatusMessage(msg);
      }
    },
    [readOnlySource, resetWorkspaceWithGuide, refreshSavedGuides]
  );

  // Global clipboard paste (Ctrl/Cmd+V) and keyboard shortcuts (Undo/Redo/Escape/Nudge/Delete)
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
      const modalOpen = Boolean(
        exportDialogRef.current?.open ||
          libraryDialogRef.current?.open ||
          aiDialogRef.current?.open
      );
      const target = e.target as HTMLElement | null;
      const isEditingText = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      if (e.key === 'Escape') {
        if (modalOpen) return;
        if (selectedAnnotationId || activeTool !== 'select') {
          setSelectedAnnotationId(null);
          setActiveTool('select');
          setStatusMessage('Selection cleared (Select tool active).');
        }
        return;
      }

      if (modalOpen) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditingText) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !isEditingText) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (
        !isEditingText &&
        selectedAnnotationId &&
        selectedStep &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const delta = e.shiftKey ? 200 : 50;
        const dx = e.key === 'ArrowLeft' ? -delta : e.key === 'ArrowRight' ? delta : 0;
        const dy = e.key === 'ArrowUp' ? -delta : e.key === 'ArrowDown' ? delta : 0;
        updateStepDebounced(selectedStep.id, prev => ({
          ...prev,
          annotations: prev.annotations.map(a =>
            a.id === selectedAnnotationId ? nudgeAnnotationBy(a, dx, dy) : a
          ),
        }));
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
    selectedStep,
    activeTool,
    updateSelectedStep,
    updateStepDebounced,
  ]);

  const handleCaptureTab = async () => {
    setBusyKind('media');
    setBusyMessage('Select a browser tab or window to capture...');
    try {
      const media = await captureBrowserTabFrame();
      attachMediaToGuide(media, 'add-or-fill');
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Browser tab capture was cancelled.'
      );
    } finally {
      setBusyKind('none');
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
    const idx = guideRef.current.steps.findIndex(s => s.id === id);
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
    const currentSteps = guideRef.current.steps;
    const idx = currentSteps.findIndex(s => s.id === id);
    if (idx < 0) return;
    const remaining = currentSteps.filter(s => s.id !== id);
    commitGuide(prev => ({
      ...prev,
      steps: prev.steps.filter(s => s.id !== id),
    }));
    if (selectedStepId === id) {
      const neighbor = remaining[Math.min(idx, remaining.length - 1)] ?? null;
      setSelectedStepId(neighbor?.id ?? null);
      setSelectedAnnotationId(null);
    }
    setStatusMessage('Deleted step.');
  };

  const handleReorderSteps = (fromIndex: number, toIndex: number) => {
    const total = guideRef.current.steps.length;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= total ||
      toIndex >= total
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

    setBusyKind('bake');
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
      const msg = `Redaction baking failed: ${err instanceof Error ? err.message : String(err)}`;
      setBannerError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleExportHtml = async () => {
    setDialogError(null);
    setBusyKind('export');
    setBusyMessage('Baking redactions, compressing WebP images, and building offline HTML...');
    try {
      const bakedGuide = await prepareBakedGuideForExport(guideRef.current, {
        maxWidth: exportMaxWidth,
        quality: 0.82,
      });

      if (host?.exportHtml) {
        await host.exportHtml(bakedGuide, exportDefaultMode);
        setStatusMessage('Sent baked guide to host for Interactive HTML export.');
        exportDialogRef.current?.close();
        return;
      }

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

      const html = exportGuideToInteractiveHtml(bakedGuide, {
        viewerJs,
        viewerCss,
        defaultViewMode: exportDefaultMode,
      });

      const filename = `${slugifyId(guideRef.current.title, 'step-guide')}.html`;
      downloadTextOrBlob(filename, html, 'text/html;charset=utf-8');
      const kb = Math.round(html.length / 1024);
      setStatusMessage(`Exported offline Interactive HTML (${filename}, ${kb} KB).`);
      exportDialogRef.current?.close();
    } catch (err) {
      const msg = `HTML export failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleExportMarkdown = async () => {
    setDialogError(null);
    setBusyKind('export');
    setBusyMessage('Baking redactions and generating Markdown...');
    try {
      const bakedGuide = await prepareBakedGuideForExport(guideRef.current, {
        maxWidth: exportMaxWidth,
        quality: 0.82,
      });
      if (host?.exportMarkdown) {
        await host.exportMarkdown(bakedGuide, true);
        setStatusMessage('Sent baked guide to host for Markdown export.');
        exportDialogRef.current?.close();
        return;
      }
      const { markdown } = exportGuideToMarkdown(bakedGuide, { assetMode: 'inline' });
      const filename = `${slugifyId(guideRef.current.title, 'step-guide')}.md`;
      downloadTextOrBlob(filename, markdown, 'text/markdown;charset=utf-8');
      setStatusMessage(`Exported Markdown (${filename}).`);
      exportDialogRef.current?.close();
    } catch (err) {
      const msg = `Markdown export failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleSaveStepGuideFile = () => {
    const json = serializeStepGuide(guideRef.current);
    const filename = `${slugifyId(guideRef.current.title, 'guide')}.stepguide`;
    downloadTextOrBlob(filename, json, 'application/json;charset=utf-8');
    setStatusMessage(`Saved ${filename} locally.`);
    exportDialogRef.current?.close();
  };

  const handleLoadDemo = async (demo: StepGuideV1) => {
    if (!readOnlySource) {
      await saveActiveGuideLocally(guideRef.current);
    }
    const clone = structuredClone(demo);
    resetWorkspaceWithGuide(clone, null);
    await saveActiveGuideLocally(clone);
    await refreshSavedGuides();
    setStatusMessage(`Loaded starter demo "${clone.title}".`);
    libraryDialogRef.current?.close();
  };

  const handleNewBlankGuide = async () => {
    if (!readOnlySource) {
      await saveActiveGuideLocally(guideRef.current);
    }
    const fresh = createEmptyGuide({
      id: `guide-${Date.now().toString(36)}`,
      title: 'Untitled Step Guide',
    });
    fresh.steps.push({
      id: 'step-01',
      kind: 'image',
      title: 'Step 1: Paste or drop your first screenshot',
      annotations: [],
    });
    resetWorkspaceWithGuide(fresh, null);
    await saveActiveGuideLocally(fresh);
    await refreshSavedGuides();
    setStatusMessage('Created a new blank step guide.');
    libraryDialogRef.current?.close();
  };

  const handleOpenSavedGuide = async (id: string) => {
    setDialogError(null);
    if (!readOnlySource) {
      await saveActiveGuideLocally(guideRef.current);
    }
    const loaded = await loadSavedGuide(id);
    if (!loaded) {
      setDialogError('Could not load saved local guide.');
      await refreshSavedGuides();
      return;
    }
    resetWorkspaceWithGuide(loaded, null);
    await saveActiveGuideLocally(loaded);
    await refreshSavedGuides();
    setStatusMessage(`Opened saved guide "${loaded.title}".`);
    libraryDialogRef.current?.close();
  };

  const handleDeleteSavedGuide = async (id: string) => {
    await deleteSavedGuide(id);
    await refreshSavedGuides();
    setStatusMessage('Removed guide from local library.');
  };

  const handleChangeAiConfig = (next: AiConfig) => {
    setAiConfig(next);
    saveLocalAiConfig(next);
  };

  const reportAiFailure = (prefix: string, err: unknown) => {
    const msg = `${prefix}: ${err instanceof Error ? err.message : String(err)}`;
    if (aiDialogRef.current?.open) {
      aiDialogRef.current.close();
    }
    setBannerError(msg);
    setStatusMessage(msg);
  };

  const handlePolishCurrentStep = async () => {
    if (!selectedStep) return;
    const providerLabel = getProviderMeta(aiConfig.provider).shortLabel;
    setBusyKind('ai');
    setBusyMessage(`Polishing step with ${providerLabel}...`);
    try {
      const polished = await polishStepCopy(selectedStep, guideRef.current.title, aiConfig);
      updateSelectedStep(prev => ({
        ...prev,
        title: polished.title,
        bodyMarkdown: polished.bodyMarkdown,
        callout: polished.callout ?? prev.callout,
      }));
      setStatusMessage(`Polished step copy with ${providerLabel} (Undo available).`);
      aiDialogRef.current?.close();
    } catch (err) {
      reportAiFailure('AI Polish failed', err);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleRewriteForAudience = async (audience: GuideAudience) => {
    if (guideRef.current.steps.length === 0) return;
    const providerLabel = getProviderMeta(aiConfig.provider).shortLabel;
    setBusyKind('ai');
    setBusyMessage(`Rewriting guide with ${providerLabel}...`);
    try {
      const rewritten = await rewriteGuideForAudience(guideRef.current, audience, aiConfig);
      commitGuide(() => rewritten);
      setStatusMessage(`Rewrote guide for ${audience} with ${providerLabel} (Undo available).`);
      aiDialogRef.current?.close();
    } catch (err) {
      reportAiFailure('AI Rewrite failed', err);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleDraftFromOutline = async (outlineText: string) => {
    const providerLabel = getProviderMeta(aiConfig.provider).shortLabel;
    setBusyKind('ai');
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
      reportAiFailure('AI Draft failed', err);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleOpenRemoteUrl = async () => {
    if (!remoteUrlInput.trim()) return;
    setDialogError(null);
    setBusyKind('remote');
    setBusyMessage('Loading remote .stepguide...');
    try {
      if (!readOnlySource) {
        await saveActiveGuideLocally(guideRef.current);
      }
      const remote = await fetchRemoteStepGuide(remoteUrlInput);
      resetWorkspaceWithGuide(remote, remoteUrlInput.trim());
      setStatusMessage(`Opened remote guide "${remote.title}".`);
      libraryDialogRef.current?.close();
    } catch (err) {
      const msg = `Remote load failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const errorBannerNode = bannerError ? (
    <div class="sg-alert-banner" role="alert">
      <span>{bannerError}</span>
      <button
        type="button"
        class="sg-btn sg-btn-ghost sg-btn-xs"
        aria-label="Dismiss alert"
        onClick={() => setBannerError(null)}
      >
        Dismiss
      </button>
    </div>
  ) : null;

  // Read-only ?src= view mode with 1-click "Open Editable Copy"
  if (readOnlySource) {
    return (
      <div class="sg-readonly-wrapper">
        {errorBannerNode}
        <div class="sg-readonly-banner" role="region" aria-label="Read-only shared guide">
          <span>Viewing shared guide locally (read-only)</span>
          <button
            type="button"
            class="sg-btn sg-btn-primary sg-btn-xs"
            onClick={() => {
              setReadOnlySource(null);
              setWorkspaceMode('edit');
              if (window.location.search) {
                window.history.replaceState(null, '', window.location.pathname);
              }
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

  const activeTheme = GUIDE_THEMES[guide.theme] ?? GUIDE_THEMES['paper-light'];
  const scopedThemeStyle: JSX.CSSProperties = {
    ...(isVsCodeHost
      ? getThemeCssVars(guide.theme, guide.brand?.accentColor)
      : {}),
    colorScheme: activeTheme.colorScheme,
  } as unknown as JSX.CSSProperties;

  const canShowLibrary =
    caps.canOpenFiles || caps.canUseLibrary || caps.canUseRemoteUrl;

  return (
    <div
      class={isDragOverWindow ? 'sg-app-shell sg-app-dragover' : 'sg-app-shell'}
      data-sg-theme={guide.theme}
      style={scopedThemeStyle}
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

      {workspaceMode === 'edit' ? (
        <h1 class="visually-hidden">Step Guide Studio Editor: {guide.title}</h1>
      ) : null}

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
          <span class="sg-brand-mark" title="Step Guide Studio">
            <img
              src={BRAND_LOGO_DATA_URL}
              width={Math.round(BRAND_LOGO_WIDTH / 2)}
              height={Math.round(BRAND_LOGO_HEIGHT / 2)}
              alt="Step Guide Studio"
              class="sg-brand-logo"
              draggable={false}
            />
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
                updateGuideDebounced(prev => ({ ...prev, title }));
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

          <button
            type="button"
            class="sg-btn sg-btn-ghost"
            onClick={() => settingsDialogRef.current?.showModal()}
          >
            Settings
          </button>

          <button
            type="button"
            class="sg-btn sg-btn-ghost"
            onClick={() => aiDialogRef.current?.showModal()}
          >
            AI Assist
          </button>

          {canShowLibrary ? (
            <button
              type="button"
              class="sg-btn sg-btn-ghost"
              onClick={() => {
                setDialogError(null);
                void refreshSavedGuides();
                libraryDialogRef.current?.showModal();
              }}
            >
              Demos / Open
            </button>
          ) : null}

          <button
            type="button"
            class="sg-btn sg-btn-primary"
            onClick={() => {
              setDialogError(null);
              setExportDefaultMode(guide.defaultViewMode);
              exportDialogRef.current?.showModal();
            }}
          >
            Export
          </button>
        </nav>
      </header>

      {errorBannerNode}

      {workspaceMode === 'preview' ? (
        <div class="sg-preview-pane">
          <ViewerApp
            guide={guide}
            standalone={false}
            canPrint={caps.canPrint}
            onCopyText={host?.copyText}
            onOpenFileRef={host?.openFileRef ? ref => void host.openFileRef!(ref) : undefined}
          />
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
            {isImageStep ? (
              <>
                <div role="group" aria-label="Annotation tools" class="sg-toolbar-group">
                  {TOOL_LIST.map(tool => (
                    <button
                      key={tool.id}
                      type="button"
                      class="sg-tool-btn"
                      aria-pressed={effectiveTool === tool.id}
                      title={tool.hint}
                      onClick={() => setActiveTool(tool.id)}
                    >
                      {tool.label}
                    </button>
                  ))}
                </div>

                {colorToolsEnabled ? (
                  <>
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
                  </>
                ) : null}

                <span role="separator" aria-orientation="vertical" class="sg-toolbar-sep" />
              </>
            ) : null}

            <div role="group" aria-label="Capture media" class="sg-toolbar-group">
              <button
                type="button"
                class="sg-tool-btn"
                title="Upload screenshot image"
                onClick={() => imageInputRef.current?.click()}
              >
                + Image
              </button>
              {caps.canCaptureTab ? (
                <button
                  type="button"
                  class="sg-tool-btn"
                  title="Capture a browser tab or window frame"
                  onClick={() => void handleCaptureTab()}
                >
                  Capture Tab
                </button>
              ) : null}
            </div>

            <span role="separator" aria-orientation="vertical" class="sg-toolbar-sep" />

            <div role="group" aria-label="History" class="sg-toolbar-group">
              <button
                type="button"
                class="sg-tool-btn"
                aria-disabled={historyPast.length === 0 ? 'true' : undefined}
                title="Undo (Ctrl+Z)"
                onClick={() => {
                  if (historyPast.length > 0 || pendingDebounceRef.current) handleUndo();
                }}
              >
                Undo
              </button>
              <button
                type="button"
                class="sg-tool-btn"
                aria-disabled={historyFuture.length === 0 ? 'true' : undefined}
                title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
                onClick={() => {
                  if (historyFuture.length > 0) handleRedo();
                }}
              >
                Redo
              </button>
            </div>

            <span class="sg-status-pill">
              {busyMessage ||
                (!isImageStep && selectedStep
                  ? 'Edit step content on the right, or paste a screenshot (Ctrl+V) to add a visual step.'
                  : statusMessage)}
            </span>
          </div>

          <div class="sg-editor-grid sg-editor-body">
            <StepSidebar
              steps={guide.steps}
              selectedStepId={selectedStep?.id ?? null}
              onSelectStep={id => {
                flushPendingHistory();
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
                  activeTool={effectiveTool}
                  activeColor={activeColor}
                  selectedAnnotationId={selectedAnnotationId}
                  onSelectAnnotation={setSelectedAnnotationId}
                  onUpdateStep={updateSelectedStep}
                  onUpdateStepTransient={updater =>
                    updateStepTransient(selectedStep.id, updater)
                  }
                  onInteractionStart={handleBeginStageInteraction}
                  onInteractionEnd={handleEndStageInteraction}
                  onTriggerUploadImage={() => imageInputRef.current?.click()}
                  onTriggerCaptureTab={() => void handleCaptureTab()}
                />
              ) : (
                <div class="sg-stage-card-wrap">
                  <div class="sg-dropzone-empty">
                    <h2>Build your walkthrough</h2>
                    <p>
                      Paste a screenshot (<kbd>Ctrl+V</kbd> / <kbd>Cmd+V</kbd>), drop an image here, or start with a step below.
                    </p>
                    <div class="sg-dropzone-actions">
                      <button
                        type="button"
                        class="sg-btn sg-btn-primary"
                        onClick={() => imageInputRef.current?.click()}
                      >
                        Choose Screenshot
                      </button>
                      <button
                        type="button"
                        class="sg-btn"
                        onClick={() => handleAddStep('note')}
                      >
                        + Note
                      </button>
                      <button
                        type="button"
                        class="sg-btn"
                        onClick={() => handleAddStep('code')}
                      >
                        + Code
                      </button>
                      <button
                        type="button"
                        class="sg-btn"
                        onClick={() => handleAddStep('diagram')}
                      >
                        + Diagram
                      </button>
                    </div>
                    <p class="sg-muted-hint" style={{ marginTop: '12px' }}>
                      {isVsCodeHost
                        ? 'Tip: You can also ask your AI agent in chat to populate this guide using #stepguideEdit.'
                        : 'Tip: You can also click AI Assist in the top bar to draft steps from an outline.'}
                    </p>
                  </div>
                </div>
              )}
            </main>

            <InspectorPanel
              step={selectedStep}
              selectedAnnotationId={selectedAnnotationId}
              onSelectAnnotation={setSelectedAnnotationId}
              onUpdateStep={updateSelectedStep}
              onUpdateStepDebounced={updater => {
                if (selectedStep) updateStepDebounced(selectedStep.id, updater);
              }}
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
              aiBusy={busyKind === 'ai'}
              bakingRedactions={busyKind === 'bake'}
            />
          </div>
        </>
      )}

      <AiAssistDialog
        dialogRef={aiDialogRef}
        config={aiConfig}
        busy={busyKind === 'ai'}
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
          {dialogError ? (
            <div class="sg-dialog-error" role="alert">
              {dialogError}
            </div>
          ) : null}

          <div class="sg-dialog-actions-row">
            <button
              type="button"
              class="sg-btn sg-btn-primary"
              onClick={() => void handleNewBlankGuide()}
            >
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

          {savedGuides.length > 0 ? (
            <>
              <h2 class="sg-dialog-subhead">Saved Local Guides ({savedGuides.length})</h2>
              <ul class="sg-saved-guide-list">
                {savedGuides.map(item => {
                  const isCurrent = item.id === guide.id;
                  return (
                    <li
                      key={item.id}
                      class={
                        isCurrent
                          ? 'sg-saved-guide-row sg-saved-guide-current'
                          : 'sg-saved-guide-row'
                      }
                    >
                      <button
                        type="button"
                        class="sg-saved-guide-open"
                        aria-current={isCurrent ? 'true' : undefined}
                        onClick={() => void handleOpenSavedGuide(item.id)}
                      >
                        <strong>
                          {item.title}
                          {isCurrent ? ' (Active)' : ''}
                        </strong>
                        <small>
                          {item.stepCount} step{item.stepCount === 1 ? '' : 's'} · {item.theme} ·{' '}
                          {item.updatedAt.slice(0, 10)}
                        </small>
                      </button>
                      <button
                        type="button"
                        class="sg-btn sg-btn-danger sg-btn-xs"
                        aria-label={`Delete saved guide ${item.title}`}
                        onClick={() => void handleDeleteSavedGuide(item.id)}
                      >
                        Delete
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}

          <h2 class="sg-dialog-subhead">Built-in Starter Demos</h2>
          <div class="sg-demo-cards">
            {STARTER_DEMOS.map(demo => (
              <button
                key={demo.id}
                type="button"
                class="sg-demo-card"
                onClick={() => void handleLoadDemo(demo)}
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
              aria-label="Public .stepguide URL"
              placeholder="https://github.com/org/repo/blob/main/guide.stepguide"
              value={remoteUrlInput}
              onInput={e => setRemoteUrlInput((e.currentTarget as HTMLInputElement).value)}
              onKeyDown={e => {
                if (e.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleOpenRemoteUrl();
                }
              }}
            />
            <button
              type="button"
              class="sg-btn"
              disabled={busyKind === 'remote'}
              onClick={() => void handleOpenRemoteUrl()}
            >
              {busyKind === 'remote' ? 'Loading...' : 'Load URL'}
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog> for Guide Settings */}
      <dialog
        ref={settingsDialogRef}
        class="sg-dialog"
        aria-labelledby="sg-settings-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-settings-title" class="sg-dialog-title">
            Guide Settings
          </h1>
          <form method="dialog">
            <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
              Close
            </button>
          </form>
        </div>

        <div class="sg-dialog-body">
          <label class="sg-field">
            <span class="sg-field-label">Subtitle</span>
            <input
              type="text"
              class="sg-input"
              value={guide.subtitle ?? ''}
              placeholder="Optional short summary shown in header"
              onInput={e => {
                const val = (e.currentTarget as HTMLInputElement).value;
                updateGuideDebounced(prev => ({
                  ...prev,
                  subtitle: val.trim() ? val : undefined,
                }));
              }}
            />
          </label>

          <label class="sg-field">
            <span class="sg-field-label">Author</span>
            <input
              type="text"
              class="sg-input"
              value={guide.author ?? ''}
              placeholder="Team or author name"
              onInput={e => {
                const val = (e.currentTarget as HTMLInputElement).value;
                updateGuideDebounced(prev => ({
                  ...prev,
                  author: val.trim() ? val : undefined,
                }));
              }}
            />
          </label>

          <div class="sg-export-options">
            <label class="sg-field">
              <span class="sg-field-label">Default view mode</span>
              <select
                class="sg-select sg-input-full"
                value={guide.defaultViewMode}
                onChange={e => {
                  const defaultViewMode = (e.currentTarget as HTMLSelectElement)
                    .value as ViewMode;
                  commitGuide(prev => ({ ...prev, defaultViewMode }));
                }}
              >
                <option value="tour">Interactive Tour</option>
                <option value="guide">Scrollable Guide</option>
              </select>
            </label>

            <label class="sg-field">
              <span class="sg-field-label">Screenshot frame style</span>
              <select
                class="sg-select sg-input-full"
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
            </label>
          </div>

          <div class="sg-field">
            <span class="sg-field-label">Brand accent color</span>
            <div class="sg-inline-row">
              <input
                type="color"
                class="sg-color-picker"
                aria-label="Brand accent color picker"
                value={
                  /^#[0-9a-fA-F]{6}$/.test((guide.brand?.accentColor ?? '').trim())
                    ? (guide.brand?.accentColor ?? '').trim()
                    : (GUIDE_THEMES[guide.theme]?.vars['--sg-accent'] ?? '#2563eb')
                }
                onInput={e => {
                  const hex = (e.currentTarget as HTMLInputElement).value;
                  updateGuideDebounced(prev => ({
                    ...prev,
                    brand: { ...prev.brand, accentColor: hex },
                  }));
                }}
              />
              <input
                type="text"
                class="sg-input sg-mono"
                aria-label="Brand accent hex color"
                placeholder={GUIDE_THEMES[guide.theme]?.vars['--sg-accent'] ?? '#2563eb'}
                value={guide.brand?.accentColor ?? ''}
                onInput={e => {
                  const val = (e.currentTarget as HTMLInputElement).value;
                  updateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, accentColor: val || undefined };
                    if (!nextBrand.accentColor?.trim()) delete nextBrand.accentColor;
                    const hasAny = Boolean(
                      nextBrand.accentColor ||
                        nextBrand.footerText ||
                        nextBrand.logoSrc ||
                        nextBrand.hideAttribution
                    );
                    return { ...prev, brand: hasAny ? nextBrand : undefined };
                  });
                }}
              />
              {guide.brand?.accentColor ? (
                <button
                  type="button"
                  class="sg-btn sg-btn-ghost sg-btn-xs"
                  onClick={() =>
                    commitGuide(prev => {
                      const nextBrand = { ...prev.brand };
                      delete nextBrand.accentColor;
                      const hasAny = Boolean(
                        nextBrand.footerText ||
                          nextBrand.logoSrc ||
                          nextBrand.hideAttribution
                      );
                      return { ...prev, brand: hasAny ? nextBrand : undefined };
                    })
                  }
                >
                  Reset
                </button>
              ) : null}
            </div>
          </div>

          <label class="sg-field">
            <span class="sg-field-label">Footer text</span>
            <input
              type="text"
              class="sg-input"
              value={guide.brand?.footerText ?? ''}
              placeholder="Optional custom footer note"
              onInput={e => {
                const val = (e.currentTarget as HTMLInputElement).value;
                updateGuideDebounced(prev => {
                  const nextBrand = { ...prev.brand, footerText: val || undefined };
                  if (!nextBrand.footerText?.trim()) delete nextBrand.footerText;
                  const hasAny = Boolean(
                    nextBrand.accentColor ||
                      nextBrand.footerText ||
                      nextBrand.logoSrc ||
                      nextBrand.hideAttribution
                  );
                  return { ...prev, brand: hasAny ? nextBrand : undefined };
                });
              }}
            />
          </label>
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
          {dialogError ? (
            <div class="sg-dialog-error" role="alert">
              {dialogError}
            </div>
          ) : null}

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
              disabled={busyKind === 'export'}
              onClick={() => void handleExportHtml()}
            >
              Export Single-File Interactive HTML
            </button>
            <button
              type="button"
              class="sg-btn"
              disabled={busyKind === 'export'}
              onClick={() => void handleExportMarkdown()}
            >
              Export Markdown (.md)
            </button>
            {!caps.managesDocumentSync ? (
              <button
                type="button"
                class="sg-btn sg-btn-ghost"
                onClick={handleSaveStepGuideFile}
              >
                Save Project (.stepguide JSON)
              </button>
            ) : (
              <p class="sg-muted-hint">
                Changes sync directly to the open .stepguide file in VS Code.
              </p>
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}
