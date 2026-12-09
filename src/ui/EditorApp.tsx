import type { JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  type SavedBrandKit,
  deleteBrandKit,
  loadSavedBrandKits,
  saveBrandKit,
  serializeBrandKitFile,
  validateBrandKitImport,
} from '../core/brandKits.js';
import {
  type StyleTokenImportResult,
  parseStyleTokensInput,
} from '../core/styleImport.js';
import {
  POLAR_LICENSE_PREFIX,
  type ProLicensePayload,
  clearStoredLicenseKey,
  loadStoredLicenseKey,
  loadStoredLicensePayload,
  saveStoredLicenseKey,
  saveStoredLicensePayload,
  verifyProLicenseKey,
} from '../core/license.js';
import { STARTER_DEMOS } from '../core/demos.js';
import { BUILT_IN_HELP_GUIDES } from '../core/helpGuides.js';
import { type GuideTemplate, WORKFLOW_TEMPLATES } from '../core/templates.js';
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
import {
  ANNOTATION_COLOR_PRESETS,
  GUIDE_THEMES,
  THEME_LIST,
  getThemeCssVars,
  isHexColor,
} from '../core/themes.js';
import { sanitizeSvgMarkup, validateStepGuide } from '../core/validate.js';
import { exportGuideToDocxBytes } from '../export/docxExporter.js';
import {
  exportGuideToEncryptedHtml,
  exportGuideToInteractiveHtml,
  prepareBakedGuideForExport,
} from '../export/htmlExporter.js';
import { exportGuideToMarkdown } from '../export/markdownExporter.js';
import { exportGuideToPptxBytes } from '../export/pptxExporter.js';
import { exportGuideToVideoReel } from '../export/videoExporter.js';
import { sampleBrandColorFromImageSource } from '../media/colorSampler.js';
import {
  captureBrowserTabFrame,
  compareNaturalPaths,
  downloadTextOrBlob,
  filenameToStepTitle,
  readImageFileAsMedia,
} from '../media/imageCodec.js';
import { readImageBundleFromZip } from '../media/zipReader.js';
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
import { BrandLogoMark } from './BrandLogoMark.js';
import { attachDialogLightDismiss } from './dialogUtils.js';
import {
  DEFAULT_WEB_CAPABILITIES,
  type StudioHostAdapter,
} from './hostAdapter.js';
import {
  IconArrow,
  IconBookOpen,
  IconCallout,
  IconEdit,
  IconExport,
  IconFilePlus,
  IconFolderOpen,
  IconHighlight,
  IconHome,
  IconHotspot,
  IconImage,
  IconInfo,
  IconKeyboard,
  IconMoreVertical,
  IconPanelLeft,
  IconPanelRight,
  IconPlay,
  IconRedact,
  IconRedo,
  IconSave,
  IconSelect,
  IconSettings,
  IconSparkles,
  IconTemplates,
  IconTrash,
  IconUndo,
  IconZoomLoupe,
} from './Icons.js';
import { HelpGuidesDialog } from './HelpGuidesDialog.js';
import { InspectorPanel } from './InspectorPanel.js';
import { ProLicenseDialog } from './ProLicenseDialog.js';
import { type EditorTool, StageCanvas } from './StageCanvas.js';
import { StepSidebar } from './StepSidebar.js';
import { WelcomeScreen } from './WelcomeScreen.js';

declare const __APP_VERSION__: string | undefined;

export interface EditorAppProps {
  initialGuide: StepGuideV1;
  initialReadOnlyUrl?: string | null;
  initialError?: string | null;
  initialWorkspaceMode?: 'edit' | 'preview';
  initialShowWelcome?: boolean;
  host?: StudioHostAdapter;
}

type BusyKind = 'none' | 'ai' | 'bake' | 'export' | 'remote' | 'media';

const MAX_HISTORY = 40;
const TYPING_DEBOUNCE_MS = 600;

const TOOL_LIST: ReadonlyArray<{
  id: EditorTool;
  label: string;
  shortcut: string;
  hint: string;
  icon: () => JSX.Element;
}> = [
  {
    id: 'select',
    label: 'Select',
    shortcut: 'V',
    hint: 'Select, move, or resize callouts (V)',
    icon: () => <IconSelect />,
  },
  {
    id: 'hotspot',
    label: 'Hotspot',
    shortcut: '1',
    hint: 'Click to place a numbered click target (1)',
    icon: () => <IconHotspot />,
  },
  {
    id: 'highlight',
    label: 'Highlight',
    shortcut: '2',
    hint: 'Drag a box to highlight part of the screen (2)',
    icon: () => <IconHighlight />,
  },
  {
    id: 'arrow',
    label: 'Arrow',
    shortcut: '3',
    hint: 'Drag to draw a pointer arrow (3)',
    icon: () => <IconArrow />,
  },
  {
    id: 'callout',
    label: 'Callout',
    shortcut: '4',
    hint: 'Click to place a short floating note (4)',
    icon: () => <IconCallout />,
  },
  {
    id: 'zoomLoupe',
    label: 'Zoom',
    shortcut: '5',
    hint: 'Drag a box to magnify a small detail (5)',
    icon: () => <IconZoomLoupe />,
  },
  {
    id: 'redaction',
    label: 'Hide Info',
    shortcut: '6',
    hint: 'Drag a box to permanently cover private info (6)',
    icon: () => <IconRedact />,
  },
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

function isEmptyPlaceholderGuide(guide: StepGuideV1): boolean {
  if (guide.steps.length !== 1) return false;
  const only = guide.steps[0]!;
  return (
    !only.media &&
    !only.diagramSvg?.trim() &&
    !only.codeBlock?.code?.trim() &&
    !only.bodyMarkdown?.trim() &&
    !only.callout?.text?.trim() &&
    only.annotations.length === 0 &&
    (!only.widgets || only.widgets.length === 0) &&
    (!only.choices || only.choices.length === 0)
  );
}

function isSvgImageFile(file: File): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
}

function isSupportedImageOrSvgFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(?:png|jpe?g|webp|svg)$/i.test(file.name);
}

export function EditorApp({
  initialGuide,
  initialReadOnlyUrl = null,
  initialError = null,
  initialWorkspaceMode = 'edit',
  initialShowWelcome = false,
  host,
}: EditorAppProps): JSX.Element {
  const caps = host?.capabilities ?? DEFAULT_WEB_CAPABILITIES;
  const isVsCodeHost = host?.kind === 'vscode';
  const [showWelcome, setShowWelcome] = useState<boolean>(
    Boolean(initialShowWelcome) && !isVsCodeHost && !initialReadOnlyUrl
  );
  const [hasEnteredEditor, setHasEnteredEditor] = useState<boolean>(
    !(Boolean(initialShowWelcome) && !isVsCodeHost && !initialReadOnlyUrl)
  );
  const [guide, setGuide] = useState<StepGuideV1>(initialGuide);
  const [readOnlySource, setReadOnlySource] = useState<string | null>(initialReadOnlyUrl);
  const [historyPast, setHistoryPast] = useState<StepGuideV1[]>([]);
  const [historyFuture, setHistoryFuture] = useState<StepGuideV1[]>([]);
  const [workspaceMode, setWorkspaceMode] = useState<'edit' | 'preview'>(initialWorkspaceMode);
  const [previewFullscreen, setPreviewFullscreen] = useState<boolean>(false);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(
    initialGuide.steps[0]?.id ?? null
  );
  const [newlyCreatedStepId, setNewlyCreatedStepId] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('accent');
  const [statusMessage, setStatusMessage] = useState<string>('Ready - your guides stay private on your device.');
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
  const [leftPaneOpen, setLeftPaneOpen] = useState<boolean>(true);
  const [rightPaneOpen, setRightPaneOpen] = useState<boolean>(true);
  const [hasPendingEdit, setHasPendingEdit] = useState<boolean>(false);
  const [proLicense, setProLicense] = useState<ProLicensePayload | null>(null);
  const [proHighlightFeature, setProHighlightFeature] = useState<string | null>(null);
  const [brandKits, setBrandKits] = useState<SavedBrandKit[]>(() =>
    host?.initialBrandKits !== undefined ? host.initialBrandKits : loadSavedBrandKits()
  );
  const [newKitName, setNewKitName] = useState<string>('');
  const [zipSvgAsImage, setZipSvgAsImage] = useState<boolean>(false);
  const [sampledLogoColor, setSampledLogoColor] = useState<string | null>(null);
  const [styleTokensText, setStyleTokensText] = useState<string>('');
  const [styleTokenResult, setStyleTokenResult] = useState<StyleTokenImportResult | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [helpGuidesOpen, setHelpGuidesOpen] = useState<boolean>(false);
  const [activeHelpGuideId, setActiveHelpGuideId] = useState<string>(
    BUILT_IN_HELP_GUIDES[0]!.id
  );
  const [exportEncryptEnabled, setExportEncryptEnabled] = useState<boolean>(false);
  const [exportPassword, setExportPassword] = useState<string>('');
  const [printGuide, setPrintGuide] = useState<StepGuideV1 | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [savedFileName, setSavedFileName] = useState<string | null>(null);
  const isPro = proLicense !== null;

  const guideRef = useRef<StepGuideV1>(initialGuide);
  const fileHandleRef = useRef<{
    name?: string;
    createWritable: () => Promise<{
      write: (data: string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  } | null>(null);
  const historyPastRef = useRef<StepGuideV1[]>([]);
  const historyFutureRef = useRef<StepGuideV1[]>([]);
  const pendingDebounceRef = useRef<{ snapshot: StepGuideV1; timer: number } | null>(null);
  const interactionSnapshotRef = useRef<StepGuideV1 | null>(null);
  const suppressNextSaveRef = useRef<boolean>(false);
  const didMountAutosaveRef = useRef<boolean>(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const kitInputRef = useRef<HTMLInputElement | null>(null);
  const exportDialogRef = useRef<HTMLDialogElement | null>(null);
  const filesDialogRef = useRef<HTMLDialogElement | null>(null);
  const templatesDialogRef = useRef<HTMLDialogElement | null>(null);
  const aiDialogRef = useRef<HTMLDialogElement | null>(null);
  const settingsDialogRef = useRef<HTMLDialogElement | null>(null);
  const shortcutsDialogRef = useRef<HTMLDialogElement | null>(null);
  const aboutDialogRef = useRef<HTMLDialogElement | null>(null);
  const helpGuidesDialogRef = useRef<HTMLDialogElement | null>(null);
  const proDialogRef = useRef<HTMLDialogElement | null>(null);
  const clearDialogRef = useRef<HTMLDialogElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const printSheetRef = useRef<HTMLDivElement | null>(null);
  const stageWorkspaceRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!newlyCreatedStepId) return;
    const timer = window.setTimeout(() => setNewlyCreatedStepId(null), 1600);
    return () => window.clearTimeout(timer);
  }, [newlyCreatedStepId]);

  useEffect(() => {
    const logoSrc = guide.brand?.logoSrc?.trim();
    if (!logoSrc) {
      setSampledLogoColor(null);
      return;
    }
    let cancelled = false;
    void sampleBrandColorFromImageSource(logoSrc).then(hex => {
      if (!cancelled) {
        setSampledLogoColor(hex);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [guide.brand?.logoSrc]);

  useEffect(() => {
    if (!selectedStepId || workspaceMode !== 'edit') return;
    stageWorkspaceRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selectedStepId, workspaceMode]);

  useEffect(() => {
    if (!printGuide || typeof window === 'undefined') return;
    let cancelled = false;
    const cleanupPrint = () => setPrintGuide(null);
    window.addEventListener('afterprint', cleanupPrint, { once: true });

    const waitAndPrint = async () => {
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      if (cancelled) return;
      const imgs = Array.from(
        printSheetRef.current?.querySelectorAll('img') ?? []
      );
      if (imgs.length > 0) {
        await Promise.race([
          Promise.all(
            imgs.map(img =>
              typeof img.decode === 'function'
                ? img.decode().catch(() => undefined)
                : Promise.resolve()
            )
          ),
          new Promise<void>(resolve => window.setTimeout(resolve, 1500)),
        ]);
      }
      if (!cancelled) {
        window.print();
      }
    };

    void waitAndPrint();
    return () => {
      cancelled = true;
      window.removeEventListener('afterprint', cleanupPrint);
    };
  }, [printGuide]);

  const togglePreviewFullscreen = useCallback(() => {
    setPreviewFullscreen(prev => {
      const next = !prev;
      if (typeof document !== 'undefined') {
        if (next) {
          const el = document.documentElement;
          if (el?.requestFullscreen && !document.fullscreenElement) {
            void el.requestFullscreen().catch(() => {
              // CSS full-viewport mode still works even if Fullscreen API is unavailable
            });
          }
        } else if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {
            // Ignore exit error
          });
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setPreviewFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (workspaceMode !== 'preview' || showWelcome) {
      setPreviewFullscreen(false);
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {
          // Ignore exit error
        });
      }
    }
  }, [workspaceMode, showWelcome]);

  const closeMoreMenu = useCallback(() => {
    const el = moreMenuRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    try {
      el?.hidePopover?.();
    } catch {
      // Ignore if popover is already closed or unsupported
    }
  }, []);

  const selectedStepIndex = guide.steps.findIndex(s => s.id === selectedStepId);
  const selectedStep =
    selectedStepIndex >= 0 ? guide.steps[selectedStepIndex]! : guide.steps[0] ?? null;

  const isImageStep = selectedStep?.kind === 'image';
  const effectiveTool: EditorTool = isImageStep ? activeTool : 'select';
  const selectedAnnotation =
    selectedStep?.annotations.find(a => a.id === selectedAnnotationId) ?? null;
  const selectedAnnSupportsColor =
    selectedAnnotation !== null &&
    (selectedAnnotation.type === 'highlight' ||
      selectedAnnotation.type === 'arrow' ||
      selectedAnnotation.type === 'hotspot' ||
      selectedAnnotation.type === 'callout');
  const colorToolsEnabled =
    isImageStep &&
    (effectiveTool === 'highlight' ||
      effectiveTool === 'arrow' ||
      selectedAnnSupportsColor);
  const displayedColor: AnnotationColor =
    selectedAnnSupportsColor && selectedAnnotation
      ? (selectedAnnotation.color ?? 'accent')
      : activeColor;
  const totalUnbakedRedactions = guide.steps.reduce((acc, s) => {
    if (s.media?.redactionsBaked) return acc;
    return acc + s.annotations.filter(a => a.type === 'redaction').length;
  }, 0);

  useEffect(() => {
    const cleanups = [
      attachDialogLightDismiss(exportDialogRef.current),
      attachDialogLightDismiss(filesDialogRef.current),
      attachDialogLightDismiss(templatesDialogRef.current),
      attachDialogLightDismiss(settingsDialogRef.current),
      attachDialogLightDismiss(shortcutsDialogRef.current),
      attachDialogLightDismiss(aboutDialogRef.current),
      attachDialogLightDismiss(helpGuidesDialogRef.current),
      attachDialogLightDismiss(proDialogRef.current),
      attachDialogLightDismiss(clearDialogRef.current),
    ];
    return () => cleanups.forEach(fn => fn());
  }, []);

  useEffect(() => {
    const stored =
      host?.initialProLicenseKey !== undefined
        ? host.initialProLicenseKey
        : loadStoredLicenseKey();
    if (!stored) return;
    if (stored.startsWith(POLAR_LICENSE_PREFIX)) {
      const cached = host?.initialProLicensePayload ?? loadStoredLicensePayload(stored);
      if (cached) {
        setProLicense(cached);
      }
      return;
    }
    void verifyProLicenseKey(stored).then(res => {
      if (res.valid && res.payload) {
        setProLicense(res.payload);
      }
    });
  }, [host]);

  const openProModal = useCallback((featureLabel?: string) => {
    setProHighlightFeature(featureLabel ?? null);
    proDialogRef.current?.showModal();
  }, []);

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
    if (readOnlySource || showWelcome) return;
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
    setSaveState('saving');
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const done = () => {
        if (!cancelled) setSaveState('saved');
      };
      if (saveFn) {
        void Promise.resolve(saveFn(guide)).finally(done);
      } else {
        void saveActiveGuideLocally(guide).finally(done);
      }
    }, delayMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [guide, readOnlySource, showWelcome, host]);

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
    setHasPendingEdit(false);
    pushHistorySnapshot(pending.snapshot);
  }, [pushHistorySnapshot]);

  const resetWorkspaceWithGuide = useCallback(
    (nextGuide: StepGuideV1, nextReadOnly: string | null) => {
      if (pendingDebounceRef.current) {
        window.clearTimeout(pendingDebounceRef.current.timer);
        pendingDebounceRef.current = null;
        setHasPendingEdit(false);
      }
      interactionSnapshotRef.current = null;
      fileHandleRef.current = null;
      setSavedFileName(null);
      setSaveState('saved');
      guideRef.current = nextGuide;
      setGuide(nextGuide);
      setPastSync([]);
      setFutureSync([]);
      setSelectedStepId(nextGuide.steps[0]?.id ?? null);
      setSelectedAnnotationId(null);
      setReadOnlySource(nextReadOnly);
      setWorkspaceMode('edit');
      setShowWelcome(false);
      setHasEnteredEditor(true);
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
      setHasPendingEdit(true);
      const timer = window.setTimeout(() => {
        pendingDebounceRef.current = null;
        setHasPendingEdit(false);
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
      setHasPendingEdit(false);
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

  const handleSaveGuide = useCallback(async () => {
    flushPendingHistory();
    const current = guideRef.current;
    setSaveState('saving');
    try {
      if (host?.saveGuide) {
        await host.saveGuide(current);
        setSaveState('saved');
        setStatusMessage('Saved .stepguide file.');
        return;
      }

      if (!readOnlySource) {
        await saveActiveGuideLocally(current);
        if (caps.canUseLibrary) {
          void refreshSavedGuides();
        }
      }

      const json = serializeStepGuide(current);
      const suggestedName = `${slugifyId(current.title)}.stepguide`;
      const win = window as Window & {
        showSaveFilePicker?: (opts?: Record<string, unknown>) => Promise<{
          name?: string;
          createWritable: () => Promise<{
            write: (data: string) => Promise<void>;
            close: () => Promise<void>;
          }>;
        }>;
      };

      let savedToDiskName: string | null = null;
      if (typeof win.showSaveFilePicker === 'function') {
        try {
          const handle =
            fileHandleRef.current ??
            (await win.showSaveFilePicker({
              suggestedName,
              types: [
                {
                  description: 'Step Guide Studio File',
                  accept: { 'application/json': ['.stepguide'] },
                },
              ],
            }));
          const writable = await handle.createWritable();
          await writable.write(json);
          await writable.close();
          fileHandleRef.current = handle;
          savedToDiskName = handle.name || suggestedName;
          setSavedFileName(savedToDiskName);
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            setSaveState('saved');
            setStatusMessage('Saved locally in browser.');
            return;
          }
          // Fall back to direct file download when picker is blocked or unavailable
          fileHandleRef.current = null;
          downloadTextOrBlob(suggestedName, json, 'application/json');
          savedToDiskName = suggestedName;
        }
      } else {
        downloadTextOrBlob(suggestedName, json, 'application/json');
        savedToDiskName = suggestedName;
      }

      setSaveState('saved');
      setStatusMessage(
        savedToDiskName
          ? `Saved ${savedToDiskName} (and updated local browser copy).`
          : 'Saved locally in browser.'
      );
    } catch (err) {
      setSaveState('saved');
      setBannerError(err instanceof Error ? err.message : 'Failed to save guide.');
    }
  }, [flushPendingHistory, host, readOnlySource, caps.canUseLibrary, refreshSavedGuides]);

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
            s.id === currentStep.id
              ? {
                  ...s,
                  kind: 'image',
                  media:
                    s.media?.displayScale !== undefined
                      ? { ...media, displayScale: s.media.displayScale }
                      : media,
                }
              : s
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
        setNewlyCreatedStepId(newId);
        setSelectedAnnotationId(null);
      }
      setStatusMessage('Added new screenshot step.');
    },
    [selectedStepId, commitGuide]
  );

  const appendImportedStepsToGuide = useCallback(
    (drafts: Array<Omit<StepItem, 'id'>>, summaryMessage: string) => {
      if (drafts.length === 0) return;
      let firstCreatedId = '';
      commitGuide(prev => {
        const replacePlaceholder = isEmptyPlaceholderGuide(prev);
        const baseSteps = replacePlaceholder ? [] : [...prev.steps];
        const added: StepItem[] = [];
        for (const draft of drafts) {
          const id = nextStepId([...baseSteps, ...added]);
          if (!firstCreatedId) firstCreatedId = id;
          added.push({ ...draft, id });
        }
        return {
          ...prev,
          steps: [...baseSteps, ...added],
        };
      });
      if (firstCreatedId) {
        setSelectedStepId(firstCreatedId);
        setNewlyCreatedStepId(firstCreatedId);
        setSelectedAnnotationId(null);
      }
      setStatusMessage(summaryMessage);
    },
    [commitGuide]
  );

  const handleImportImageFiles = useCallback(
    async (files: FileList | File[], mode: 'add-or-fill' | 'replace') => {
      const imageFiles = Array.from(files)
        .filter(isSupportedImageOrSvgFile)
        .sort((a, b) => compareNaturalPaths(a.name, b.name));
      if (imageFiles.length === 0) return;

      setBusyKind('media');
      setBusyMessage(
        imageFiles.length > 1
          ? `Importing ${imageFiles.length} images locally...`
          : 'Optimizing image locally...'
      );
      try {
        if (showWelcome) {
          setShowWelcome(false);
          setHasEnteredEditor(true);
        }
        setWorkspaceMode('edit');

        if (mode === 'replace') {
          const first = imageFiles[0]!;
          const media = await readImageFileAsMedia(first);
          attachMediaToGuide(media, 'replace');
          return;
        }

        if (imageFiles.length === 1 && !isSvgImageFile(imageFiles[0]!)) {
          const onlyFile = imageFiles[0]!;
          const media = await readImageFileAsMedia(onlyFile);
          if (isEmptyPlaceholderGuide(guideRef.current)) {
            appendImportedStepsToGuide(
              [
                {
                  kind: 'image',
                  title: filenameToStepTitle(onlyFile.name, 1),
                  media,
                  annotations: [],
                  metadata: { source: 'capture' },
                },
              ],
              `Added "${filenameToStepTitle(onlyFile.name, 1)}".`
            );
          } else {
            attachMediaToGuide(media, 'add-or-fill');
          }
          return;
        }

        const drafts: Array<Omit<StepItem, 'id'>> = [];
        let imageCount = 0;
        let diagramCount = 0;

        for (let i = 0; i < imageFiles.length; i += 1) {
          const file = imageFiles[i]!;
          const title = filenameToStepTitle(file.name, i + 1);
          if (imageFiles.length > 1) {
            setBusyMessage(`Importing assets (${i + 1}/${imageFiles.length})...`);
          }
          if (isSvgImageFile(file) && !zipSvgAsImage) {
            const rawSvg = await file.text();
            const safeSvg = sanitizeSvgMarkup(rawSvg).svg;
            if (!/<svg\b/i.test(safeSvg)) {
              throw new Error(`"${file.name}" does not contain a valid <svg> graphic.`);
            }
            diagramCount += 1;
            drafts.push({
              kind: 'diagram',
              title,
              diagramSvg: safeSvg,
              annotations: [],
              metadata: { source: 'capture' },
            });
          } else {
            const media = await readImageFileAsMedia(file, { alt: title });
            imageCount += 1;
            drafts.push({
              kind: 'image',
              title,
              media,
              annotations: [],
              metadata: { source: 'capture' },
            });
          }
        }

        const parts: string[] = [];
        if (imageCount > 0) parts.push(`${imageCount} image${imageCount === 1 ? '' : 's'}`);
        if (diagramCount > 0) {
          parts.push(`${diagramCount} SVG diagram${diagramCount === 1 ? '' : 's'}`);
        }
        appendImportedStepsToGuide(
          drafts,
          `Imported ${drafts.length} step${drafts.length === 1 ? '' : 's'} (${parts.join(', ')}).`
        );
      } catch (err) {
        const msg = `Image import failed: ${err instanceof Error ? err.message : String(err)}`;
        setBannerError(msg);
        setStatusMessage(msg);
      } finally {
        setBusyKind('none');
        setBusyMessage(null);
      }
    },
    [attachMediaToGuide, appendImportedStepsToGuide, showWelcome, zipSvgAsImage]
  );

  const handleImportZipBundle = useCallback(
    async (file: File) => {
      setDialogError(null);
      setBannerError(null);
      setBusyKind('media');
      setBusyMessage(`Reading "${file.name}" locally...`);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const bundle = await readImageBundleFromZip(bytes, {
          svgAsImage: zipSvgAsImage,
        });
        if (bundle.assets.length === 0) {
          const msg = `No supported images or SVGs (.png, .jpg, .webp, .svg) found in "${file.name}".`;
          if (filesDialogRef.current?.open) setDialogError(msg);
          else setBannerError(msg);
          setStatusMessage(msg);
          return;
        }

        if (showWelcome) {
          setShowWelcome(false);
          setHasEnteredEditor(true);
        }
        setWorkspaceMode('edit');

        const drafts: Array<Omit<StepItem, 'id'>> = [];
        const decoder = new TextDecoder('utf-8', { fatal: false });
        let imageCount = 0;
        let diagramCount = 0;

        for (let i = 0; i < bundle.assets.length; i += 1) {
          const asset = bundle.assets[i]!;
          setBusyMessage(`Importing bundle (${i + 1}/${bundle.assets.length}): ${asset.filename}`);
          if (asset.kind === 'diagram') {
            const rawSvg = decoder.decode(asset.data);
            const safeSvg = sanitizeSvgMarkup(rawSvg).svg;
            if (!/<svg\b/i.test(safeSvg)) {
              continue;
            }
            diagramCount += 1;
            drafts.push({
              kind: 'diagram',
              title: asset.title,
              diagramSvg: safeSvg,
              annotations: [],
              metadata: { source: 'capture' },
            });
          } else {
            const copyBytes = new Uint8Array(asset.data.byteLength);
            copyBytes.set(asset.data);
            const blob = new Blob([copyBytes], { type: asset.mimeType });
            const media = await readImageFileAsMedia(blob, { alt: asset.title });
            imageCount += 1;
            drafts.push({
              kind: 'image',
              title: asset.title,
              media,
              annotations: [],
              metadata: { source: 'capture' },
            });
          }
        }

        if (drafts.length === 0) {
          const msg = `No valid image or SVG entries could be decoded from "${file.name}".`;
          if (filesDialogRef.current?.open) setDialogError(msg);
          else setBannerError(msg);
          setStatusMessage(msg);
          return;
        }

        const parts: string[] = [];
        if (imageCount > 0) parts.push(`${imageCount} image${imageCount === 1 ? '' : 's'}`);
        if (diagramCount > 0) {
          parts.push(`${diagramCount} SVG diagram${diagramCount === 1 ? '' : 's'}`);
        }
        const summary = `Imported ${drafts.length} step${drafts.length === 1 ? '' : 's'} from "${file.name}" (${parts.join(', ')}).`;
        appendImportedStepsToGuide(drafts, summary);
        filesDialogRef.current?.close();
      } catch (err) {
        const msg = `ZIP bundle import failed: ${err instanceof Error ? err.message : String(err)}`;
        if (filesDialogRef.current?.open) setDialogError(msg);
        else setBannerError(msg);
        setStatusMessage(msg);
      } finally {
        setBusyKind('none');
        setBusyMessage(null);
      }
    },
    [appendImportedStepsToGuide, showWelcome, zipSvgAsImage]
  );

  const handleImportBrandKitFile = useCallback(
    async (file: File) => {
      setDialogError(null);
      setSettingsNotice(null);
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        const result = validateBrandKitImport(parsed);
        if (!result.valid || !result.kit) {
          const msg = result.errors[0] || 'Invalid .stepguide-kit.json file.';
          if (settingsDialogRef.current?.open) setDialogError(msg);
          else setBannerError(msg);
          setStatusMessage(msg);
          return;
        }
        const importedKit = result.kit;
        const appliedBrand = structuredClone(importedKit.brand);
        if (!isPro && appliedBrand.hideAttribution) {
          delete appliedBrand.hideAttribution;
        }

        commitGuide(prev => ({
          ...prev,
          ...(importedKit.theme ? { theme: importedKit.theme } : {}),
          brand: Object.keys(appliedBrand).length > 0 ? appliedBrand : prev.brand,
        }));

        if (isPro && Object.keys(appliedBrand).length > 0) {
          const next = saveBrandKit(importedKit.name, appliedBrand, brandKits);
          setBrandKits(next);
          host?.saveBrandKits?.(next);
        }

        const warnNote =
          result.warnings.length > 0 ? ` (${result.warnings.join(' ')})` : '';
        const msg = `Imported Brand Kit "${importedKit.name}".${warnNote}`;
        setSettingsNotice(msg);
        setStatusMessage(msg);
      } catch (err) {
        const msg = `Brand Kit import failed: ${err instanceof Error ? err.message : String(err)}`;
        if (settingsDialogRef.current?.open) setDialogError(msg);
        else setBannerError(msg);
        setStatusMessage(msg);
      }
    },
    [brandKits, commitGuide, host, isPro]
  );

  const handleExportBrandKitFile = useCallback(() => {
    const kitName =
      newKitName.trim() || `${guideRef.current.title || 'Step Guide'} Brand Kit`;
    const json = serializeBrandKitFile(
      kitName,
      guideRef.current.brand ?? {},
      guideRef.current.theme
    );
    const filename = `${slugifyId(kitName, 'brand-kit')}.stepguide-kit.json`;
    downloadTextOrBlob(filename, json, 'application/json;charset=utf-8');
    const msg = `Exported Brand Kit (${filename}).`;
    setSettingsNotice(msg);
    setStatusMessage(msg);
  }, [newKitName]);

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
          if (filesDialogRef.current?.open) setDialogError(msg);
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
        filesDialogRef.current?.close();
      } catch (err) {
        const msg = `Failed to open .stepguide: ${err instanceof Error ? err.message : String(err)}`;
        if (filesDialogRef.current?.open) setDialogError(msg);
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
      if (showWelcome || e.isComposing || e.keyCode === 229) return;
      const modalOpen = Boolean(
        exportDialogRef.current?.open ||
          filesDialogRef.current?.open ||
          templatesDialogRef.current?.open ||
          aiDialogRef.current?.open ||
          settingsDialogRef.current?.open ||
          shortcutsDialogRef.current?.open ||
          aboutDialogRef.current?.open ||
          helpGuidesDialogRef.current?.open ||
          proDialogRef.current?.open ||
          clearDialogRef.current?.open ||
          document.querySelector('dialog[open]')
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
        if (modalOpen || isEditingText) return;
        if (selectedAnnotationId || activeTool !== 'select') {
          setSelectedAnnotationId(null);
          setActiveTool('select');
          setStatusMessage('Selection cleared (Select tool active).');
        }
        return;
      }

      if (modalOpen) return;

      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's' && !isVsCodeHost) {
        e.preventDefault();
        void handleSaveGuide();
        return;
      }

      if (!isEditingText && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === '?') {
          e.preventDefault();
          shortcutsDialogRef.current?.showModal();
          return;
        }
        if (e.key === '[') {
          e.preventDefault();
          setLeftPaneOpen(prev => !prev);
          return;
        }
        if (e.key === ']') {
          e.preventDefault();
          setRightPaneOpen(prev => !prev);
          return;
        }
        if (isImageStep) {
          const toolKeyMap: Record<string, EditorTool> = {
            v: 'select',
            '1': 'hotspot',
            '2': 'highlight',
            '3': 'arrow',
            '4': 'callout',
            '5': 'zoomLoupe',
            '6': 'redaction',
          };
          const mapped = toolKeyMap[e.key.toLowerCase()];
          if (mapped) {
            e.preventDefault();
            setActiveTool(mapped);
            return;
          }
        }
      }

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
    handleSaveGuide,
    isVsCodeHost,
    selectedAnnotationId,
    selectedStep,
    isImageStep,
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
      setNewlyCreatedStepId(createdId);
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
    if (cloneId) {
      setSelectedStepId(cloneId);
      setNewlyCreatedStepId(cloneId);
    }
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
    setBusyMessage('Permanently hiding sensitive areas in this screenshot...');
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
      setStatusMessage('Hidden areas are now permanently removed from this screenshot.');
    } catch (err) {
      const msg = `Could not lock in hidden areas: ${err instanceof Error ? err.message : String(err)}`;
      setBannerError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleBakeAllRedactions = async () => {
    const current = guideRef.current;
    const targets = current.steps.filter(
      s => s.media && !s.media.redactionsBaked && s.annotations.some(a => a.type === 'redaction')
    );
    if (targets.length === 0) return;

    setBusyKind('bake');
    setBusyMessage(`Permanently hiding sensitive areas across ${targets.length} step${targets.length > 1 ? 's' : ''}...`);
    try {
      const nextSteps: StepItem[] = [];
      for (const step of current.steps) {
        const redactions = step.annotations.filter(
          (a): a is RedactionAnnotation => a.type === 'redaction'
        );
        if (!step.media || step.media.redactionsBaked || redactions.length === 0) {
          nextSteps.push(step);
          continue;
        }
        const baked = await bakeAndCompressImageDataUrl(step.media.src, redactions, {
          maxWidth: step.media.width,
          quality: 0.9,
        });
        nextSteps.push(
          stripRedactionAnnotations(
            {
              ...step,
              media: {
                ...step.media,
                src: baked.dataUrl,
                mimeType: baked.mimeType,
                width: baked.width,
                height: baked.height,
                redactionsBaked: true,
              },
            },
            baked.dataUrl
          )
        );
      }
      commitGuide(prev => ({ ...prev, steps: nextSteps }));
      setSelectedAnnotationId(null);
      setStatusMessage(
        `Hidden areas permanently locked in across ${targets.length} step${targets.length > 1 ? 's' : ''}.`
      );
    } catch (err) {
      const msg = `Could not lock in hidden areas: ${err instanceof Error ? err.message : String(err)}`;
      setBannerError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleExportHtml = async () => {
    setDialogError(null);
    if (exportEncryptEnabled) {
      if (!isPro) {
        openProModal('Password-Protected Offline HTML');
        return;
      }
      if (exportPassword.trim().length < 4) {
        setDialogError('Enter a password of at least 4 characters for encrypted HTML export.');
        return;
      }
    }
    setBusyKind('export');
    setBusyMessage(
      exportEncryptEnabled
        ? 'Baking redactions, compressing images, and encrypting with AES-GCM-256...'
        : 'Baking redactions, compressing WebP images, and building offline HTML...'
    );
    try {
      const bakedRaw = await prepareBakedGuideForExport(guideRef.current, {
        maxWidth: exportMaxWidth,
        quality: 0.82,
      });
      const bakedGuide: StepGuideV1 =
        !isPro && bakedRaw.brand?.hideAttribution
          ? { ...bakedRaw, brand: { ...bakedRaw.brand, hideAttribution: false } }
          : bakedRaw;

      if (host?.exportHtml) {
        await host.exportHtml(
          bakedGuide,
          exportDefaultMode,
          exportEncryptEnabled ? exportPassword.trim() : undefined
        );
        setStatusMessage(
          exportEncryptEnabled
            ? 'Sent baked guide to host for encrypted HTML export.'
            : 'Sent baked guide to host for Interactive HTML export.'
        );
        setExportPassword('');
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

      const html = exportEncryptEnabled
        ? await exportGuideToEncryptedHtml(bakedGuide, {
            viewerJs,
            viewerCss,
            defaultViewMode: exportDefaultMode,
            password: exportPassword.trim(),
          })
        : exportGuideToInteractiveHtml(bakedGuide, {
            viewerJs,
            viewerCss,
            defaultViewMode: exportDefaultMode,
          });

      const suffix = exportEncryptEnabled ? '-protected.html' : '.html';
      const filename = `${slugifyId(guideRef.current.title, 'step-guide')}${suffix}`;
      downloadTextOrBlob(filename, html, 'text/html;charset=utf-8');
      const kb = Math.round(html.length / 1024);
      setStatusMessage(
        exportEncryptEnabled
          ? `Exported AES-GCM encrypted Interactive HTML (${filename}, ${kb} KB).`
          : `Exported offline Interactive HTML (${filename}, ${kb} KB).`
      );
      setExportPassword('');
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

  const handleExportDocx = async () => {
    if (!isPro) {
      openProModal('Native Word (.docx) SOP Export');
      return;
    }
    setDialogError(null);
    setBusyKind('export');
    setBusyMessage('Baking PNG screenshots and generating Word (.docx) SOP...');
    try {
      const bakedGuide = await prepareBakedGuideForExport(guideRef.current, {
        maxWidth: exportMaxWidth,
        quality: 0.9,
        preferredMimeType: 'image/png',
      });
      if (host?.exportDocx) {
        await host.exportDocx(bakedGuide);
        setStatusMessage('Sent baked guide to host for Word (.docx) export.');
        exportDialogRef.current?.close();
        return;
      }
      const docxBytes = exportGuideToDocxBytes(bakedGuide, {
        hideAttribution: Boolean(bakedGuide.brand?.hideAttribution),
      });
      const filename = `${slugifyId(guideRef.current.title, 'step-guide')}.docx`;
      const copy = new Uint8Array(docxBytes.byteLength);
      copy.set(docxBytes);
      const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      downloadTextOrBlob(filename, new Blob([copy.buffer], { type: mime }), mime);
      const kb = Math.round(docxBytes.byteLength / 1024);
      setStatusMessage(`Exported Word SOP (${filename}, ${kb} KB).`);
      exportDialogRef.current?.close();
    } catch (err) {
      const msg = `DOCX export failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleExportPptx = async () => {
    if (!isPro) {
      openProModal('PowerPoint (.pptx) Slide Deck Export');
      return;
    }
    setDialogError(null);
    setBusyKind('export');
    setBusyMessage('Baking PNG screenshots and building PowerPoint (.pptx) deck...');
    try {
      const bakedGuide = await prepareBakedGuideForExport(guideRef.current, {
        maxWidth: exportMaxWidth,
        quality: 0.9,
        preferredMimeType: 'image/png',
      });
      if (host?.exportPptx) {
        await host.exportPptx(bakedGuide);
        setStatusMessage('Sent baked guide to host for PowerPoint (.pptx) export.');
        exportDialogRef.current?.close();
        return;
      }
      const pptxBytes = exportGuideToPptxBytes(bakedGuide, {
        hideAttribution: Boolean(bakedGuide.brand?.hideAttribution),
      });
      const filename = `${slugifyId(guideRef.current.title, 'step-guide')}.pptx`;
      const copy = new Uint8Array(pptxBytes.byteLength);
      copy.set(pptxBytes);
      const mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      downloadTextOrBlob(filename, new Blob([copy.buffer], { type: mime }), mime);
      const kb = Math.round(pptxBytes.byteLength / 1024);
      setStatusMessage(`Exported PowerPoint Deck (${filename}, ${kb} KB).`);
      exportDialogRef.current?.close();
    } catch (err) {
      const msg = `PPTX export failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleExportVideoReel = async () => {
    if (!isPro) {
      openProModal('Animated Video Step-Reel Export');
      return;
    }
    setDialogError(null);
    setBusyKind('export');
    setBusyMessage('Baking screenshots and recording local HD video reel...');
    try {
      const bakedGuide = await prepareBakedGuideForExport(guideRef.current, {
        maxWidth: Math.min(exportMaxWidth, 1600),
        quality: 0.86,
      });
      const reel = await exportGuideToVideoReel(bakedGuide, {
        secondsPerStep: 2.2,
        onProgress: (cur, total) => {
          setBusyMessage(`Recording local HD video reel (Step ${cur} of ${total})...`);
        },
      });
      const filename = `${slugifyId(guideRef.current.title, 'step-guide')}-reel.${reel.ext}`;
      downloadTextOrBlob(filename, reel.blob, reel.mimeType);
      const kb = Math.round(reel.blob.size / 1024);
      setStatusMessage(`Exported animated video reel (${filename}, ${kb} KB).`);
      exportDialogRef.current?.close();
    } catch (err) {
      const msg = `Video reel export failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
  };

  const handleUploadBrandLogo = async (file: File) => {
    setDialogError(null);
    setSettingsNotice(null);
    try {
      const media = await readImageFileAsMedia(file, { maxWidth: 320, quality: 0.88 });
      const sampled = await sampleBrandColorFromImageSource(media.src);
      setSampledLogoColor(sampled);
      commitGuide(prev => ({
        ...prev,
        brand: { ...prev.brand, logoSrc: media.src },
      }));
      const msg = sampled
        ? `Updated brand logo locally (detected brand color ${sampled}).`
        : 'Updated brand logo image locally.';
      setSettingsNotice(msg);
      setStatusMessage(msg);
    } catch (err) {
      const msg = `Logo upload failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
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

  const handlePrintPdf = async () => {
    if (!caps.canPrint) return;
    setDialogError(null);
    setBusyKind('export');
    setBusyMessage('Baking privacy redactions for printable PDF view...');
    try {
      const bakedGuide = await prepareBakedGuideForExport(guideRef.current, {
        maxWidth: exportMaxWidth,
        quality: 0.9,
      });
      setPrintGuide(bakedGuide);
      exportDialogRef.current?.close();
      setStatusMessage('Opened print / Save as PDF dialog with privacy redactions baked.');
    } catch (err) {
      const msg = `Print / PDF failed: ${err instanceof Error ? err.message : String(err)}`;
      setDialogError(msg);
      setStatusMessage(msg);
    } finally {
      setBusyKind('none');
      setBusyMessage(null);
    }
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
    templatesDialogRef.current?.close();
  };

  const handleLoadTemplate = async (template: GuideTemplate) => {
    if (!readOnlySource) {
      await saveActiveGuideLocally(guideRef.current);
    }
    const fresh = template.create();
    resetWorkspaceWithGuide(fresh, null);
    await saveActiveGuideLocally(fresh);
    await refreshSavedGuides();
    setStatusMessage(`Created "${template.name}" walkthrough from template.`);
    templatesDialogRef.current?.close();
  };

  const handleNewBlankGuide = async () => {
    if (!readOnlySource && caps.canUseLibrary) {
      await saveActiveGuideLocally(guideRef.current);
    }
    const fresh = createEmptyGuide({
      id: `guide-${Date.now().toString(36)}`,
      title: 'Untitled Guide',
      theme: guideRef.current.theme,
    });
    fresh.steps.push({
      id: 'step-01',
      kind: 'image',
      title: 'Step 1: Add your first screenshot',
      annotations: [],
    });
    resetWorkspaceWithGuide(fresh, null);
    setWorkspaceMode('edit');
    if (caps.canUseLibrary) {
      await saveActiveGuideLocally(fresh);
      await refreshSavedGuides();
    }
    setStatusMessage('Started a new blank guide.');
    filesDialogRef.current?.close();
  };

  const handleNewGuideAction = () => {
    if (host?.newGuide) {
      void host.newGuide();
      return;
    }
    void handleNewBlankGuide();
  };

  const handleClearCurrentGuide = () => {
    const freshStep: StepItem = {
      id: 'step-01',
      kind: 'image',
      title: 'Step 1: Add your first screenshot',
      annotations: [],
    };
    commitGuide(prev => ({
      ...prev,
      subtitle: undefined,
      steps: [freshStep],
    }));
    setSelectedStepId(freshStep.id);
    setSelectedAnnotationId(null);
    setActiveTool('select');
    setWorkspaceMode('edit');
    setStatusMessage('Cleared all steps from this guide (press Ctrl+Z to undo).');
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
    filesDialogRef.current?.close();
  };

  const handleDeleteSavedGuide = async (id: string) => {
    const deletingActive = id === guideRef.current.id;
    await deleteSavedGuide(id);
    const remaining = await listSavedGuides();
    setSavedGuides(remaining);
    if (deletingActive) {
      if (remaining.length > 0) {
        const nextGuide = await loadSavedGuide(remaining[0]!.id);
        if (nextGuide) {
          resetWorkspaceWithGuide(nextGuide, null);
          setStatusMessage(`Deleted guide and switched to "${nextGuide.title}".`);
          return;
        }
      }
      const blank = createEmptyGuide({
        id: `guide-${Date.now().toString(36)}`,
        title: 'Untitled Guide',
        theme: guideRef.current.theme,
      });
      blank.steps.push({
        id: 'step-01',
        kind: 'image',
        title: 'Step 1: Add your first screenshot',
        annotations: [],
      });
      resetWorkspaceWithGuide(blank, null);
      setStatusMessage('Deleted guide and started a fresh blank guide.');
      return;
    }
    setStatusMessage('Removed guide from this device.');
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
      filesDialogRef.current?.close();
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
        const kitFile = files.find(f => /\.stepguide-kit\.json$/i.test(f.name));
        if (kitFile) {
          void handleImportBrandKitFile(kitFile);
          return;
        }
        const zipFile = files.find(
          f => /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed'
        );
        if (zipFile) {
          void handleImportZipBundle(zipFile);
          return;
        }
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

      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        data-testid="brand-logo-input"
        hidden
        onChange={e => {
          const file = (e.currentTarget as HTMLInputElement).files?.[0];
          if (file) void handleUploadBrandLogo(file);
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed"
        data-testid="zip-bundle-input"
        hidden
        onChange={e => {
          const file = (e.currentTarget as HTMLInputElement).files?.[0];
          if (file) void handleImportZipBundle(file);
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />
      <input
        ref={kitInputRef}
        type="file"
        accept=".stepguide-kit.json,.json,application/json"
        data-testid="brand-kit-input"
        hidden
        onChange={e => {
          const file = (e.currentTarget as HTMLInputElement).files?.[0];
          if (file) void handleImportBrandKitFile(file);
          (e.currentTarget as HTMLInputElement).value = '';
        }}
      />

      {showWelcome ? (
        <WelcomeScreen
          activeThemeId={guide.theme}
          savedGuides={savedGuides}
          canReturnToGuide={hasEnteredEditor}
          isPro={isPro}
          bannerError={bannerError}
          onDismissError={() => setBannerError(null)}
          onSelectTheme={themeId => {
            updateGuideTransient(prev => ({ ...prev, theme: themeId }));
          }}
          onOpenProDialog={() => openProModal()}
          onOpenHelpGuide={guideId => {
            setActiveHelpGuideId(guideId);
            setHelpGuidesOpen(true);
            helpGuidesDialogRef.current?.showModal();
          }}
          onStartBlank={() => {
            const blank = createEmptyGuide({
              title: 'Untitled Step Guide',
              theme: guide.theme,
            });
            resetWorkspaceWithGuide(blank, null);
            setStatusMessage('Started a blank guide. Paste (Ctrl+V) or drop a screenshot to add Step 1.');
          }}
          onOpenProjectFile={() => projectInputRef.current?.click()}
          onUploadScreenshot={() => imageInputRef.current?.click()}
          onImportZipBundle={() => zipInputRef.current?.click()}
          onLoadTemplate={tpl => {
            const fresh = tpl.create();
            resetWorkspaceWithGuide(fresh, null);
            setStatusMessage(`Created "${fresh.title}" from ${tpl.name} template.`);
          }}
          onLoadDemo={(demo, mode) => {
            const copy = structuredClone(demo);
            resetWorkspaceWithGuide(copy, null);
            setWorkspaceMode(mode);
            setStatusMessage(
              mode === 'preview'
                ? `Previewing demo "${copy.title}". Switch to Edit anytime.`
                : `Loaded demo "${copy.title}".`
            );
          }}
          onOpenSavedGuide={id => {
            void (async () => {
              const loaded = await loadSavedGuide(id);
              if (loaded) {
                resetWorkspaceWithGuide(loaded, null);
                setStatusMessage(`Opened "${loaded.title}".`);
              }
            })();
          }}
          onReturnToGuide={() => setShowWelcome(false)}
        />
      ) : (
        <>
          {!(workspaceMode === 'preview' && previewFullscreen) ? (
            <header class="sg-editor-header">
        <div class="sg-brand-group">
          <button
            type="button"
            class="sg-brand-btn"
            aria-label="About Step Guide Studio"
            title="About Step Guide Studio"
            onClick={() => aboutDialogRef.current?.showModal()}
          >
            <BrandLogoMark size={30} decorative={true} gradId="sg-header-orange" />
          </button>
          {caps.canUseLibrary ? (
            <button
              type="button"
              class="sg-header-icon-btn"
              aria-label="Home & Welcome Screen"
              title="Home & Welcome screen"
              data-testid="header-home-btn"
              onClick={() => {
                void refreshSavedGuides();
                setShowWelcome(true);
              }}
            >
              <IconHome size={16} />
            </button>
          ) : null}
          <div class="sg-title-bar">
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
            <button
              type="button"
              class="sg-title-edit-btn"
              aria-label="This guide settings"
              title="Guide settings (subtitle, author, frame, logo & footer)"
              onClick={() => {
                setDialogError(null);
                setSettingsNotice(null);
                settingsDialogRef.current?.showModal();
              }}
            >
              <IconSettings size={14} />
            </button>
          </div>
          {!readOnlySource ? (
            <span
              class={
                saveState === 'saving'
                  ? 'sg-save-status-pill sg-save-status-saving'
                  : 'sg-save-status-pill'
              }
              role="status"
              aria-live="polite"
              data-testid="save-status-pill"
              title={
                saveState === 'saving'
                  ? 'Saving changes locally...'
                  : savedFileName
                    ? `Auto-saved in browser and linked to ${savedFileName}`
                    : isVsCodeHost
                      ? 'Synced with your workspace .stepguide file'
                      : 'Changes auto-save privately in your browser. Click Save (Ctrl/Cmd+S) to save a .stepguide file to disk.'
              }
            >
              <span class="sg-save-dot" aria-hidden="true" />
              <span class="sg-save-status-text">
                {saveState === 'saving'
                  ? 'Saving...'
                  : isVsCodeHost
                    ? 'Saved'
                    : savedFileName
                      ? 'Saved to file'
                      : 'Saved locally'}
              </span>
            </span>
          ) : null}
        </div>

        <nav class="sg-header-actions" aria-label="Workspace actions">
          <div class="sg-segmented" role="group" aria-label="Workspace mode">
            <button
              type="button"
              class={workspaceMode === 'edit' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'}
              aria-pressed={workspaceMode === 'edit'}
              aria-label="Edit"
              title="Edit mode"
              onClick={() => setWorkspaceMode('edit')}
            >
              <IconEdit size={14} />
              <span>Edit</span>
            </button>
            <button
              type="button"
              class={
                workspaceMode === 'preview' ? 'sg-seg-btn sg-seg-active' : 'sg-seg-btn'
              }
              aria-pressed={workspaceMode === 'preview'}
              aria-label="Preview"
              title="Preview your guide"
              onClick={() => setWorkspaceMode('preview')}
            >
              <IconPlay size={14} />
              <span>Preview</span>
            </button>
          </div>

          <span class="sg-header-sep" aria-hidden="true" />

          <div
            class="sg-header-icon-bar"
            role="group"
            aria-label="Guide actions"
            data-testid="header-guide-actions"
          >
            {canShowLibrary || host?.newGuide ? (
              <button
                type="button"
                class="sg-header-action-btn"
                aria-label="New Guide"
                title="Start a new blank guide"
                onClick={handleNewGuideAction}
              >
                <IconFilePlus size={15} />
                <span>New</span>
              </button>
            ) : null}

            {canShowLibrary ? (
              <button
                type="button"
                class="sg-header-action-btn"
                aria-label="My Guides & Files"
                title="Open saved guides, a .stepguide file, or a shared link"
                onClick={() => {
                  setDialogError(null);
                  void refreshSavedGuides();
                  filesDialogRef.current?.showModal();
                }}
              >
                <IconFolderOpen size={15} />
                <span>Open</span>
              </button>
            ) : host?.openGuide ? (
              <button
                type="button"
                class="sg-header-action-btn"
                aria-label="Open .stepguide file"
                title="Open an existing .stepguide file from workspace or disk"
                onClick={() => void host.openGuide?.()}
              >
                <IconFolderOpen size={15} />
                <span>Open</span>
              </button>
            ) : null}

            {!isVsCodeHost ? (
              <button
                type="button"
                class="sg-header-action-btn"
                aria-label="Save Guide"
                title="Save .stepguide file to disk (Ctrl/Cmd+S) - also auto-saved in browser"
                data-testid="header-save-btn"
                onClick={() => void handleSaveGuide()}
              >
                <IconSave size={15} />
                <span>Save</span>
              </button>
            ) : null}

            <button
              type="button"
              class="sg-header-icon-btn"
              aria-label="AI Assist"
              title="Optional AI writing assistant"
              onClick={() => aiDialogRef.current?.showModal()}
            >
              <IconSparkles size={16} />
            </button>

            <button
              type="button"
              class="sg-header-icon-btn sg-header-icon-primary"
              aria-label="Export"
              title="Export Interactive HTML, Word, PowerPoint, or guide file"
              onClick={() => {
                setDialogError(null);
                setExportDefaultMode(guide.defaultViewMode);
                exportDialogRef.current?.showModal();
              }}
            >
              <IconExport size={16} />
            </button>
          </div>

          <span class="sg-header-sep" aria-hidden="true" />

          <div
            class="sg-header-icon-bar"
            role="group"
            aria-label="Guides and info"
            data-testid="header-guides-info"
          >
            {canShowLibrary ? (
              <button
                type="button"
                class="sg-header-icon-btn"
                aria-label="Templates & Examples"
                title="Starter templates and example guides"
                onClick={() => {
                  setDialogError(null);
                  templatesDialogRef.current?.showModal();
                }}
              >
                <IconTemplates size={16} />
              </button>
            ) : null}

            <button
              type="button"
              class="sg-header-icon-btn"
              aria-label="App Guides & Help"
              title="Interactive guides to Step Guide Studio"
              data-testid="header-help-guides-btn"
              onClick={() => {
                setHelpGuidesOpen(true);
                helpGuidesDialogRef.current?.showModal();
              }}
            >
              <IconBookOpen size={16} />
            </button>

            <button
              type="button"
              class="sg-header-icon-btn"
              aria-label="More options and settings"
              title="More options, theme & shortcuts"
              {...({ popovertarget: 'sg-more-menu' } as Record<string, string>)}
            >
              <IconMoreVertical size={16} />
            </button>
          </div>

          {/* Native Popover API menu anchored to the three-dots button */}
          <div
            ref={moreMenuRef}
            id="sg-more-menu"
            class="sg-more-popover"
            {...({ popover: 'auto' } as Record<string, string>)}
          >
            <div class="sg-popover-section">
              <div class="sg-popover-heading">Theme</div>
              <div class="sg-theme-chip-grid" role="group" aria-label="Guide theme">
                {THEME_LIST.map(t => {
                  const isActive = guide.theme === t.id;
                  const bg = t.vars['--sg-bg'] ?? '#ffffff';
                  const acc = t.vars['--sg-accent'] ?? '#2563eb';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      class={isActive ? 'sg-theme-chip sg-theme-chip-active' : 'sg-theme-chip'}
                      aria-pressed={isActive}
                      onClick={() => {
                        commitGuide(prev => ({ ...prev, theme: t.id }));
                        closeMoreMenu();
                      }}
                    >
                      <span
                        class="sg-theme-chip-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${bg} 50%, ${acc} 50%)`,
                        }}
                        aria-hidden="true"
                      />
                      <span class="sg-theme-chip-label">
                        {t.label}
                        {isActive ? ' ✓' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div class="sg-popover-divider" />

            <div class="sg-popover-actions">
              {canShowLibrary || host?.newGuide ? (
                <button
                  type="button"
                  class="sg-popover-item"
                  onClick={() => {
                    closeMoreMenu();
                    handleNewGuideAction();
                  }}
                >
                  <IconFilePlus size={15} />
                  <span>New Blank Guide</span>
                </button>
              ) : null}
              <button
                type="button"
                class="sg-popover-item sg-popover-item-danger"
                onClick={() => {
                  closeMoreMenu();
                  clearDialogRef.current?.showModal();
                }}
              >
                <IconTrash size={15} />
                <span>Clear Current Guide...</span>
              </button>
              {caps.canUseLibrary ? (
                <button
                  type="button"
                  class="sg-popover-item"
                  onClick={() => {
                    closeMoreMenu();
                    void refreshSavedGuides();
                    setShowWelcome(true);
                  }}
                >
                  <IconTemplates size={15} />
                  <span>Start Screen</span>
                </button>
              ) : null}
            </div>

            <div class="sg-popover-divider" />

            <div class="sg-popover-actions">
              <button
                type="button"
                class="sg-popover-item"
                onClick={() => {
                  closeMoreMenu();
                  openProModal();
                }}
              >
                <IconSparkles size={15} />
                <span>{isPro ? 'Pro License (Active)' : 'Step Guide Studio Pro'}</span>
                {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
              </button>
              <button
                type="button"
                class="sg-popover-item"
                onClick={() => {
                  closeMoreMenu();
                  setHelpGuidesOpen(true);
                  helpGuidesDialogRef.current?.showModal();
                }}
              >
                <IconBookOpen size={15} />
                <span>App Guides &amp; Walkthroughs</span>
              </button>
              <button
                type="button"
                class="sg-popover-item"
                onClick={() => {
                  closeMoreMenu();
                  shortcutsDialogRef.current?.showModal();
                }}
              >
                <IconKeyboard size={15} />
                <span>Keyboard Shortcuts</span>
                <kbd class="sg-tool-kbd" aria-hidden="true">?</kbd>
              </button>
              <button
                type="button"
                class="sg-popover-item"
                onClick={() => {
                  closeMoreMenu();
                  aboutDialogRef.current?.showModal();
                }}
              >
                <IconInfo size={15} />
                <span>About Step Guide Studio</span>
              </button>
            </div>
          </div>
        </nav>
            </header>
          ) : null}

      {errorBannerNode}

      {workspaceMode === 'preview' ? (
        <div class={previewFullscreen ? 'sg-preview-pane sg-preview-pane-fullscreen' : 'sg-preview-pane'}>
          <ViewerApp
            guide={guide}
            standalone={false}
            canPrint={caps.canPrint}
            isFullscreen={previewFullscreen}
            onToggleFullscreen={togglePreviewFullscreen}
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
            <div role="group" aria-label="Layout panes" class="sg-toolbar-group">
              <button
                type="button"
                class="sg-tool-btn sg-tool-btn-pane"
                aria-pressed={leftPaneOpen}
                aria-label="Toggle steps sidebar"
                aria-keyshortcuts="["
                title={leftPaneOpen ? 'Hide steps sidebar ([)' : 'Show steps sidebar ([)'}
                onClick={() => setLeftPaneOpen(prev => !prev)}
              >
                <IconPanelLeft />
              </button>
            </div>

            <span role="separator" aria-orientation="vertical" class="sg-toolbar-sep" />

            {isImageStep ? (
              <>
                <div role="group" aria-label="Annotation tools" class="sg-toolbar-group">
                  {TOOL_LIST.map(tool => (
                    <button
                      key={tool.id}
                      type="button"
                      class="sg-tool-btn"
                      aria-pressed={effectiveTool === tool.id}
                      aria-keyshortcuts={tool.shortcut}
                      title={tool.hint}
                      onClick={() => setActiveTool(tool.id)}
                    >
                      {tool.icon()}
                      <span>{tool.label}</span>
                      <kbd class="sg-tool-kbd" aria-hidden="true">
                        {tool.shortcut}
                      </kbd>
                    </button>
                  ))}
                </div>

                {colorToolsEnabled ? (
                  <>
                    <span role="separator" aria-orientation="vertical" class="sg-toolbar-sep" />
                    <div role="group" aria-label="Annotation color" class="sg-toolbar-group">
                      {ANNOTATION_COLOR_PRESETS.map(color => (
                        <button
                          key={color}
                          type="button"
                          class={`sg-swatch-btn sg-swatch-${color}`}
                          aria-label={`Color ${color}`}
                          aria-pressed={displayedColor === color}
                          title={`Color: ${color}`}
                          onClick={() => {
                            setActiveColor(color);
                            if (selectedStep && selectedAnnSupportsColor && selectedAnnotation) {
                              updateSelectedStep(prev => ({
                                ...prev,
                                annotations: prev.annotations.map(a =>
                                  a.id === selectedAnnotation.id &&
                                  (a.type === 'highlight' ||
                                    a.type === 'arrow' ||
                                    a.type === 'hotspot' ||
                                    a.type === 'callout')
                                    ? { ...a, color }
                                    : a
                                ),
                              }));
                            }
                          }}
                        />
                      ))}
                      <label
                        class={
                          isHexColor(displayedColor)
                            ? 'sg-swatch-custom sg-swatch-custom-active'
                            : 'sg-swatch-custom'
                        }
                        title="Pick custom annotation color"
                      >
                        <input
                          type="color"
                          class="sg-swatch-color-input"
                          aria-label="Custom annotation color"
                          value={isHexColor(displayedColor) ? displayedColor : '#ea580c'}
                          onInput={e => {
                            const hex = (e.currentTarget as HTMLInputElement).value.toLowerCase();
                            if (!isHexColor(hex)) return;
                            setActiveColor(hex);
                            if (selectedStep && selectedAnnSupportsColor && selectedAnnotation) {
                              updateStepDebounced(selectedStep.id, prev => ({
                                ...prev,
                                annotations: prev.annotations.map(a =>
                                  a.id === selectedAnnotation.id &&
                                  (a.type === 'highlight' ||
                                    a.type === 'arrow' ||
                                    a.type === 'hotspot' ||
                                    a.type === 'callout')
                                    ? { ...a, color: hex }
                                    : a
                                ),
                              }));
                            }
                          }}
                        />
                      </label>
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
                <IconImage size={14} />
                <span>+ Image</span>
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
                aria-disabled={historyPast.length === 0 && !hasPendingEdit ? 'true' : undefined}
                title="Undo (Ctrl+Z)"
                onClick={() => {
                  if (historyPast.length > 0 || pendingDebounceRef.current) handleUndo();
                }}
              >
                <IconUndo />
                <span>Undo</span>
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
                <IconRedo />
                <span>Redo</span>
              </button>
            </div>

            <span class="sg-status-pill">
              {busyMessage ||
                (!isImageStep && selectedStep
                  ? 'Edit title, text, code, or widgets directly on the stage - or paste a screenshot (Ctrl+V).'
                  : statusMessage)}
            </span>

            <div role="group" aria-label="Inspector pane" class="sg-toolbar-group">
              <button
                type="button"
                class="sg-tool-btn sg-tool-btn-pane"
                aria-pressed={rightPaneOpen}
                aria-label="Toggle step inspector"
                aria-keyshortcuts="]"
                title={rightPaneOpen ? 'Hide inspector (])' : 'Show inspector (])'}
                onClick={() => setRightPaneOpen(prev => !prev)}
              >
                <IconPanelRight />
              </button>
            </div>
          </div>

          <div
            class="sg-editor-grid sg-editor-body"
            data-left-open={leftPaneOpen ? 'true' : 'false'}
            data-right-open={rightPaneOpen ? 'true' : 'false'}
          >
            {leftPaneOpen ? (
              <StepSidebar
                steps={guide.steps}
                selectedStepId={selectedStep?.id ?? null}
                newlyCreatedStepId={newlyCreatedStepId}
                onSelectStep={id => {
                  flushPendingHistory();
                  setNewlyCreatedStepId(null);
                  setSelectedStepId(id);
                  setSelectedAnnotationId(null);
                }}
                onAddStep={handleAddStep}
                onDuplicateStep={handleDuplicateStep}
                onDeleteStep={handleDeleteStep}
                onReorderSteps={handleReorderSteps}
                onRequestClearGuide={() => clearDialogRef.current?.showModal()}
              />
            ) : null}

            <main ref={stageWorkspaceRef} class="sg-canvas-workspace" id="sg-editor-stage">
              {selectedStep ? (
                <StageCanvas
                  step={selectedStep}
                  stepNumber={selectedStepIndex >= 0 ? selectedStepIndex + 1 : 1}
                  frameStyle={guide.frameStyle}
                  activeTool={effectiveTool}
                  activeColor={activeColor}
                  selectedAnnotationId={selectedAnnotationId}
                  canCaptureTab={caps.canCaptureTab}
                  onSelectAnnotation={setSelectedAnnotationId}
                  onUpdateStep={updateSelectedStep}
                  onUpdateStepDebounced={updater => {
                    if (selectedStep) updateStepDebounced(selectedStep.id, updater);
                  }}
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
                    <h2>Start building your guide</h2>
                    <p>
                      Paste a screenshot (<kbd>Ctrl+V</kbd> / <kbd>Cmd+V</kbd>), drop an image here, or add a step below.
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
                        onClick={() => zipInputRef.current?.click()}
                      >
                        Import .zip Bundle
                      </button>
                      <button
                        type="button"
                        class="sg-btn"
                        onClick={() => handleAddStep('note')}
                      >
                        + Text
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
                        ? 'Tip: You can also ask your AI assistant in chat to build this guide using #stepguideEdit.'
                        : 'Tip: You can also click AI Assist in the top bar to turn rough notes into structured steps.'}
                    </p>
                  </div>
                </div>
              )}
            </main>

            {rightPaneOpen ? (
              <InspectorPanel
                step={selectedStep}
                allSteps={guide.steps}
                isPro={isPro}
                onRequestPro={label => openProModal(label)}
                selectedAnnotationId={selectedAnnotationId}
                totalUnbakedRedactions={totalUnbakedRedactions}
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
                onBakeAllRedactions={() => void handleBakeAllRedactions()}
                onPolishStepWithAi={() => void handlePolishCurrentStep()}
                aiBusy={busyKind === 'ai'}
                bakingRedactions={busyKind === 'bake'}
              />
            ) : null}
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

      {/* Native <dialog> for My Guides & Files (New / Saved / Open Local / Open URL) */}
      <dialog
        ref={filesDialogRef}
        class="sg-dialog"
        aria-labelledby="sg-files-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-files-title" class="sg-dialog-title">
            My Guides & Files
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
              Open .stepguide File
            </button>
            <button
              type="button"
              class="sg-btn"
              onClick={() => zipInputRef.current?.click()}
            >
              Import Image Bundle (.zip)
            </button>
            <button
              type="button"
              class="sg-btn sg-btn-ghost"
              onClick={() => {
                filesDialogRef.current?.close();
                clearDialogRef.current?.showModal();
              }}
            >
              Clear Current Guide
            </button>
          </div>
          <label class="sg-checkbox-row sg-bundle-option-row">
            <input
              type="checkbox"
              checked={zipSvgAsImage}
              onChange={e => setZipSvgAsImage((e.currentTarget as HTMLInputElement).checked)}
            />
            <span>Import .svg files as raster image steps (unchecked keeps editable diagram steps)</span>
          </label>

          {savedGuides.length > 0 ? (
            <>
              <h2 class="sg-dialog-subhead">Saved on This Device ({savedGuides.length})</h2>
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
          ) : (
            <p class="sg-muted-hint" style={{ marginTop: '14px' }}>
              Your guides save automatically in this browser as you work.
            </p>
          )}

          <h2 class="sg-dialog-subhead">Open from a Web Link (.stepguide)</h2>
          <div class="sg-inline-row">
            <input
              type="url"
              class="sg-input"
              aria-label="Public .stepguide URL"
              placeholder="https://example.com/guides/expense-report.stepguide"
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
              {busyKind === 'remote' ? 'Loading...' : 'Open Link'}
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog> for Templates & Example Guides */}
      <dialog
        ref={templatesDialogRef}
        class="sg-dialog"
        aria-labelledby="sg-templates-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-templates-title" class="sg-dialog-title">
            Templates & Example Guides
          </h1>
          <form method="dialog">
            <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
              Close
            </button>
          </form>
        </div>

        <div class="sg-dialog-body">
          <h2 class="sg-dialog-subhead" style={{ marginTop: 0 }}>Starter Templates</h2>
          <div class="sg-template-grid">
            {WORKFLOW_TEMPLATES.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                class="sg-demo-card sg-template-card"
                onClick={() => void handleLoadTemplate(tpl)}
              >
                <div class="sg-template-head">
                  <strong>{tpl.name}</strong>
                  <small>{tpl.badge}</small>
                </div>
                <span>{tpl.summary}</span>
              </button>
            ))}
          </div>

          <h2 class="sg-dialog-subhead">Example Guides</h2>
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
                  {demo.steps.length} steps · {demo.defaultViewMode === 'tour' ? 'Interactive Tour' : 'Scrollable Guide'}
                </small>
              </button>
            ))}
          </div>
        </div>
      </dialog>

      {/* Native <dialog> for About Step Guide Studio */}
      <dialog
        ref={aboutDialogRef}
        class="sg-dialog"
        aria-labelledby="sg-about-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-about-title" class="sg-dialog-title">
            About Step Guide Studio
          </h1>
          <form method="dialog">
            <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
              Close
            </button>
          </form>
        </div>

        <div class="sg-dialog-body">
          <div class="sg-about-hero">
            <BrandLogoMark size={56} decorative={true} gradId="sg-about-orange" />
            <div class="sg-about-hero-text">
              <div class="sg-about-name-row">
                <strong>Step Guide Studio</strong>
                <span class="sg-about-version">
                  v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.3.4'}
                </span>
              </div>
              <p class="sg-about-tagline">
                Create step-by-step guides and interactive click-through walkthroughs privately on your device.
              </p>
            </div>
          </div>

          <p class="sg-dialog-note" style={{ marginBottom: '14px' }}>
            Every screenshot, note, and export stays 100% on your computer. No accounts, no tracking, and sensitive details are permanently hidden before you share.
          </p>

          <div class="sg-about-pills">
            <span class="sg-meta-chip">Works 100% Offline</span>
            <span class="sg-meta-chip">Permanent Privacy Blur</span>
            <span class="sg-meta-chip">Interactive HTML, Word & Slides</span>
            <span class="sg-meta-chip">Also for VS Code & CLI</span>
          </div>

          <div class="sg-about-footer">
            <div class="sg-dialog-actions-row">
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-sm"
                onClick={() => {
                  aboutDialogRef.current?.close();
                  setHelpGuidesOpen(true);
                  helpGuidesDialogRef.current?.showModal();
                }}
              >
                Open App Guides
              </button>
              <a
                href="https://stepguide.studio"
                target="_blank"
                rel="noopener noreferrer"
                class="sg-btn sg-btn-primary sg-btn-sm"
                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
              >
                stepguide.studio
              </a>
              <a
                href="https://github.com/Slate-and-Pulse/step-guide-studio"
                target="_blank"
                rel="noopener noreferrer"
                class="sg-btn sg-btn-sm"
                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
              >
                GitHub
              </a>
            </div>
            <p class="sg-muted-hint" style={{ margin: '10px 0 0' }}>
              License: PolyForm Shield 1.0.0
            </p>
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
            This Guide Settings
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
          {settingsNotice ? (
            <div class="sg-settings-notice" role="status">
              {settingsNotice}
            </div>
          ) : null}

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
                        nextBrand.hideAttribution ||
                        nextBrand.ctaLabel ||
                        nextBrand.ctaUrl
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
                          nextBrand.hideAttribution ||
                          nextBrand.ctaLabel ||
                          nextBrand.ctaUrl
                      );
                      return { ...prev, brand: hasAny ? nextBrand : undefined };
                    })
                  }
                >
                  Reset
                </button>
              ) : null}
            </div>
            {sampledLogoColor ? (
              <div class="sg-style-suggestion-row">
                <button
                  type="button"
                  class="sg-swatch-pill"
                  data-testid="use-logo-color-btn"
                  onClick={() => {
                    commitGuide(prev => ({
                      ...prev,
                      brand: { ...prev.brand, accentColor: sampledLogoColor },
                    }));
                    setSettingsNotice(`Applied logo color (${sampledLogoColor}) as accent.`);
                    setStatusMessage(`Applied logo accent color (${sampledLogoColor}).`);
                  }}
                >
                  <span
                    class="sg-swatch-dot"
                    aria-hidden="true"
                    style={{ backgroundColor: sampledLogoColor }}
                  />
                  <span>Use logo color ({sampledLogoColor})</span>
                </button>
              </div>
            ) : null}
          </div>

          <details class="sg-details sg-style-import-details">
            <summary class="sg-details-summary">
              Import Colors / Tokens (CSS or Figma JSON)
            </summary>
            <div class="sg-details-body">
              <label class="sg-field">
                <span class="sg-field-label">
                  Paste CSS variables (--primary: #...) or Figma / W3C DTCG JSON
                </span>
                <textarea
                  class="sg-textarea sg-mono"
                  rows={4}
                  data-testid="style-tokens-input"
                  placeholder={':root { --primary: #2563eb; --surface: #0f172a; }\nor { "color": { "primary": { "$value": "#e11d48" } } }'}
                  value={styleTokensText}
                  onInput={e => {
                    const val = (e.currentTarget as HTMLTextAreaElement).value;
                    setStyleTokensText(val);
                    setStyleTokenResult(val.trim() ? parseStyleTokensInput(val) : null);
                  }}
                />
              </label>
              {styleTokenResult && styleTokenResult.swatches.length > 0 ? (
                <div class="sg-swatch-list" role="group" aria-label="Extracted brand colors">
                  {styleTokenResult.swatches.map(swatch => (
                    <button
                      key={`${swatch.hex}-${swatch.name}`}
                      type="button"
                      class="sg-swatch-pill"
                      data-testid="imported-swatch-pill"
                      onClick={() => {
                        commitGuide(prev => ({
                          ...prev,
                          brand: { ...prev.brand, accentColor: swatch.hex },
                        }));
                        setSettingsNotice(`Applied "${swatch.name}" (${swatch.hex}) as brand accent.`);
                        setStatusMessage(`Applied brand accent ${swatch.hex}.`);
                      }}
                    >
                      <span
                        class="sg-swatch-dot"
                        aria-hidden="true"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span class="sg-swatch-name">{swatch.name}</span>
                      <span class="sg-swatch-hex sg-mono">{swatch.hex}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {styleTokenResult?.suggestedTheme ? (
                <div class="sg-style-suggestion-row">
                  <button
                    type="button"
                    class="sg-btn sg-btn-secondary sg-btn-xs"
                    data-testid="apply-suggested-theme-btn"
                    onClick={() => {
                      const nextTheme = styleTokenResult.suggestedTheme!;
                      commitGuide(prev => ({ ...prev, theme: nextTheme }));
                      const label = GUIDE_THEMES[nextTheme]?.label ?? nextTheme;
                      setSettingsNotice(`Switched theme to ${label} based on background token.`);
                      setStatusMessage(`Switched theme to ${label}.`);
                    }}
                  >
                    Apply suggested theme:{' '}
                    {GUIDE_THEMES[styleTokenResult.suggestedTheme]?.label ??
                      styleTokenResult.suggestedTheme}
                  </button>
                </div>
              ) : null}
              {styleTokenResult &&
              styleTokenResult.swatches.length === 0 &&
              styleTokenResult.warnings.length > 0 ? (
                <p class="sg-muted-hint">{styleTokenResult.warnings[0]}</p>
              ) : null}
            </div>
          </details>

          <div class="sg-field">
            <span class="sg-field-label">Brand logo (HTTPS URL or local upload)</span>
            <div class="sg-inline-row">
              <input
                type="url"
                class="sg-input sg-mono"
                value={guide.brand?.logoSrc ?? ''}
                placeholder="https://example.com/logo.png"
                onInput={e => {
                  const val = (e.currentTarget as HTMLInputElement).value;
                  updateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, logoSrc: val.trim() || undefined };
                    if (!nextBrand.logoSrc) delete nextBrand.logoSrc;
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
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-xs"
                onClick={() => logoInputRef.current?.click()}
              >
                Upload
              </button>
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

          <div class="sg-field-row">
            <label class="sg-field">
              <span class="sg-field-label">End-of-guide button text</span>
              <input
                type="text"
                class="sg-input"
                value={guide.brand?.ctaLabel ?? ''}
                placeholder="e.g. Open Help Portal"
                onInput={e => {
                  const val = (e.currentTarget as HTMLInputElement).value;
                  updateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, ctaLabel: val || undefined };
                    if (!nextBrand.ctaLabel?.trim()) delete nextBrand.ctaLabel;
                    const hasAny = Boolean(
                      nextBrand.accentColor ||
                        nextBrand.footerText ||
                        nextBrand.logoSrc ||
                        nextBrand.hideAttribution ||
                        nextBrand.ctaLabel ||
                        nextBrand.ctaUrl
                    );
                    return { ...prev, brand: hasAny ? nextBrand : undefined };
                  });
                }}
              />
            </label>
            <label class="sg-field">
              <span class="sg-field-label">End-of-guide button link (HTTPS)</span>
              <input
                type="url"
                class="sg-input sg-mono"
                value={guide.brand?.ctaUrl ?? ''}
                placeholder="https://example.com/help"
                onInput={e => {
                  const val = (e.currentTarget as HTMLInputElement).value;
                  updateGuideDebounced(prev => {
                    const nextBrand = { ...prev.brand, ctaUrl: val.trim() || undefined };
                    if (!nextBrand.ctaUrl) delete nextBrand.ctaUrl;
                    const hasAny = Boolean(
                      nextBrand.accentColor ||
                        nextBrand.footerText ||
                        nextBrand.logoSrc ||
                        nextBrand.hideAttribution ||
                        nextBrand.ctaLabel ||
                        nextBrand.ctaUrl
                    );
                    return { ...prev, brand: hasAny ? nextBrand : undefined };
                  });
                }}
              />
            </label>
          </div>

          <div class="sg-brand-kits-box">
            <div class="sg-inline-row" style={{ justifyContent: 'space-between' }}>
              <span class="sg-field-label">White-Label &amp; Saved Brand Kits</span>
              {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
            </div>
            <label class="sg-checkbox-row sg-pro-row">
              <input
                type="checkbox"
                checked={Boolean(isPro && guide.brand?.hideAttribution)}
                onChange={e => {
                  const checked = (e.currentTarget as HTMLInputElement).checked;
                  if (!isPro) {
                    (e.currentTarget as HTMLInputElement).checked = false;
                    openProModal('White-Label Exports (Hide Attribution)');
                    return;
                  }
                  commitGuide(prev => {
                    const nextBrand = { ...prev.brand, hideAttribution: checked || undefined };
                    if (!nextBrand.hideAttribution) delete nextBrand.hideAttribution;
                    const hasAny = Boolean(
                      nextBrand.accentColor ||
                        nextBrand.footerText ||
                        nextBrand.logoSrc ||
                        nextBrand.hideAttribution ||
                        nextBrand.ctaLabel ||
                        nextBrand.ctaUrl
                    );
                    return { ...prev, brand: hasAny ? nextBrand : undefined };
                  });
                }}
              />
              <span>Hide &quot;Created offline with Step Guide Studio&quot; footer badge</span>
            </label>
            <div class="sg-inline-row">
              <input
                type="text"
                class="sg-input"
                placeholder="e.g. Acme Client Kit"
                value={newKitName}
                onInput={e => setNewKitName((e.currentTarget as HTMLInputElement).value)}
                onKeyDown={e => {
                  if (e.isComposing || e.keyCode === 229) return;
                }}
              />
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-xs"
                onClick={() => {
                  if (!isPro) {
                    openProModal('Saved Brand Kits');
                    return;
                  }
                  if (!newKitName.trim()) return;
                  const next = saveBrandKit(newKitName, guide.brand ?? {}, brandKits);
                  setBrandKits(next);
                  host?.saveBrandKits?.(next);
                  setNewKitName('');
                  setStatusMessage(`Saved Brand Kit "${newKitName.trim()}".`);
                }}
              >
                Save Kit
              </button>
            </div>
            <div class="sg-inline-row sg-kit-file-actions">
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-xs"
                data-testid="export-brand-kit-btn"
                onClick={handleExportBrandKitFile}
              >
                Export Kit (.json)
              </button>
              <button
                type="button"
                class="sg-btn sg-btn-secondary sg-btn-xs"
                data-testid="import-brand-kit-btn"
                onClick={() => kitInputRef.current?.click()}
              >
                Import Kit (.json)
              </button>
              <span class="sg-muted-hint">Share offline as .stepguide-kit.json</span>
            </div>
            {brandKits.length > 0 ? (
              <div class="sg-brand-kit-list">
                {brandKits.map(kit => (
                  <div key={kit.id} class="sg-brand-kit-chip">
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      onClick={() => {
                        if (!isPro) {
                          openProModal('Saved Brand Kits');
                          return;
                        }
                        commitGuide(prev => ({ ...prev, brand: structuredClone(kit.brand) }));
                        setStatusMessage(`Applied Brand Kit "${kit.name}".`);
                      }}
                    >
                      {kit.name}
                    </button>
                    <button
                      type="button"
                      class="sg-btn sg-btn-ghost sg-btn-xs"
                      aria-label={`Delete brand kit ${kit.name}`}
                      onClick={() => {
                        const next = deleteBrandKit(kit.id, brandKits);
                        setBrandKits(next);
                        host?.saveBrandKits?.(next);
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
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
            Export Guide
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
            Every export is built privately on your device. Any hidden areas are permanently
            removed from the screenshots so private details never leave your computer.
          </p>

          <div class="sg-export-options">
            <label class="sg-field">
              <span class="sg-field-label">Opening view</span>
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
              <span class="sg-field-label">Image quality / size</span>
              <select
                class="sg-select sg-input-full"
                value={exportMaxWidth}
                onChange={e =>
                  setExportMaxWidth(Number((e.currentTarget as HTMLSelectElement).value))
                }
              >
                <option value={1280}>Compact (1280px)</option>
                <option value={1600}>Balanced (1600px)</option>
                <option value={2400}>High Detail (2400px)</option>
              </select>
            </label>
          </div>

          <div class="sg-export-pro-box">
            <label class="sg-checkbox-row sg-pro-row">
              <input
                type="checkbox"
                checked={isPro && exportEncryptEnabled}
                onChange={e => {
                  const checked = (e.currentTarget as HTMLInputElement).checked;
                  if (!isPro) {
                    (e.currentTarget as HTMLInputElement).checked = false;
                    openProModal('Password-Protected Offline HTML');
                    return;
                  }
                  setExportEncryptEnabled(checked);
                }}
              />
              <span>Protect HTML with a password (unlocks offline in any browser)</span>
              {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
            </label>
            {isPro && exportEncryptEnabled ? (
              <label class="sg-field" style={{ marginTop: '8px' }}>
                <span class="sg-field-label">Password (at least 4 characters)</span>
                <input
                  type="password"
                  class="sg-input"
                  placeholder="Enter a password to share with readers"
                  value={exportPassword}
                  onInput={e => setExportPassword((e.currentTarget as HTMLInputElement).value)}
                  onKeyDown={e => {
                    if (e.isComposing || e.keyCode === 229) return;
                  }}
                />
              </label>
            ) : null}
          </div>

          <div class="sg-export-buttons">
            <button
              type="button"
              class="sg-btn sg-btn-primary"
              disabled={busyKind === 'export'}
              onClick={() => void handleExportHtml()}
            >
              {isPro && exportEncryptEnabled
                ? 'Export Password-Protected Interactive HTML'
                : 'Export Single-File Interactive HTML'}
            </button>
            <button
              type="button"
              class="sg-btn sg-export-btn-row"
              disabled={busyKind === 'export'}
              onClick={() => void handleExportDocx()}
            >
              <span>Export Word Document (.docx)</span>
              {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
            </button>
            <button
              type="button"
              class="sg-btn sg-export-btn-row"
              disabled={busyKind === 'export'}
              onClick={() => void handleExportPptx()}
            >
              <span>Export PowerPoint Slides (.pptx)</span>
              {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
            </button>
            <button
              type="button"
              class="sg-btn sg-export-btn-row"
              disabled={busyKind === 'export'}
              onClick={() => void handleExportVideoReel()}
            >
              <span>Export Video Walkthrough (.webm)</span>
              {!isPro ? <span class="sg-pro-pill">PRO</span> : null}
            </button>
            <button
              type="button"
              class="sg-btn sg-export-btn-row"
              disabled={busyKind === 'export'}
              onClick={() => void handleExportMarkdown()}
            >
              <span>Export Markdown (.md)</span>
            </button>
            {caps.canPrint ? (
              <button
                type="button"
                class="sg-btn sg-export-btn-row"
                disabled={busyKind === 'export'}
                onClick={() => void handlePrintPdf()}
              >
                <span>Print / Save as PDF</span>
              </button>
            ) : null}
            {!caps.managesDocumentSync ? (
              <button
                type="button"
                class="sg-btn sg-btn-ghost"
                onClick={handleSaveStepGuideFile}
              >
                Save Editable Guide (.stepguide)
              </button>
            ) : (
              <p class="sg-muted-hint">
                Changes save automatically to the open .stepguide file in VS Code.
              </p>
            )}
          </div>
        </div>
      </dialog>

      {/* Native <dialog> for Clear Guide confirmation (safe action autofocused per Modern Web Guidance) */}
      <dialog
        ref={clearDialogRef}
        class="sg-dialog sg-confirm-dialog"
        aria-labelledby="sg-clear-title"
        aria-describedby="sg-clear-desc"
        onClose={() => {
          const dlg = clearDialogRef.current;
          if (!dlg) return;
          const choice = dlg.returnValue;
          dlg.returnValue = '';
          if (choice === 'clear') {
            handleClearCurrentGuide();
          }
        }}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-clear-title" class="sg-dialog-title">
            Clear this guide?
          </h1>
          <form method="dialog">
            <button type="submit" value="cancel" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
              Close
            </button>
          </form>
        </div>

        <div class="sg-dialog-body">
          <p id="sg-clear-desc" class="sg-dialog-note">
            This clears all {guide.steps.length} {guide.steps.length === 1 ? 'step' : 'steps'} from{' '}
            <strong>{guide.title || 'this guide'}</strong> and resets it to a single blank step. You
            can press <kbd>Ctrl+Z</kbd> right after to undo.
          </p>
          <form method="dialog" class="sg-confirm-actions">
            <button type="submit" value="cancel" class="sg-btn sg-btn-ghost" autoFocus>
              Cancel
            </button>
            <button type="submit" value="clear" class="sg-btn sg-btn-danger">
              Clear Guide
            </button>
          </form>
        </div>
      </dialog>

      {/* Native <dialog> for Keyboard Shortcuts (?) */}
      <dialog
        ref={shortcutsDialogRef}
        class="sg-dialog"
        aria-labelledby="sg-shortcuts-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="sg-dialog-head">
          <h1 id="sg-shortcuts-title" class="sg-dialog-title">
            Keyboard Shortcuts
          </h1>
          <form method="dialog">
            <button type="submit" class="sg-btn sg-btn-ghost sg-btn-xs" aria-label="Close dialog">
              Close
            </button>
          </form>
        </div>

        <div class="sg-dialog-body">
          <h2 class="sg-dialog-subhead" style={{ marginTop: 0 }}>Screenshot Tools</h2>
          <dl class="sg-shortcut-list">
            <div class="sg-shortcut-row"><dt><kbd>V</kbd></dt><dd>Select, move, or resize</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>1</kbd></dt><dd>Hotspot click target</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>2</kbd></dt><dd>Highlight box</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>3</kbd></dt><dd>Pointer arrow</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>4</kbd></dt><dd>Callout note</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>5</kbd></dt><dd>Zoom magnifier</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>6</kbd></dt><dd>Hide Info privacy box</dd></div>
            <div class="sg-shortcut-row"><dt>Double-click</dt><dd>Edit hotspot or callout text directly</dd></div>
          </dl>

          <h2 class="sg-dialog-subhead">Editing & Layout</h2>
          <dl class="sg-shortcut-list">
            <div class="sg-shortcut-row"><dt><kbd>Ctrl/Cmd</kbd> + <kbd>S</kbd></dt><dd>Save editable .stepguide file to disk</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>Ctrl/Cmd</kbd> + <kbd>V</kbd></dt><dd>Paste screenshot into guide</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>Ctrl/Cmd</kbd> + <kbd>Z</kbd></dt><dd>Undo</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd></dt><dd>Redo</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>Arrow Keys</kbd></dt><dd>Nudge selected item (<kbd>Shift</kbd> for bigger steps)</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>Delete</kbd> / <kbd>Backspace</kbd></dt><dd>Remove selected item</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>[</kbd> / <kbd>]</kbd></dt><dd>Show or hide left Steps / right Details panel</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>Esc</kbd></dt><dd>Clear selection and switch to Select tool</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>?</kbd></dt><dd>Open keyboard shortcuts</dd></div>
          </dl>

          <h2 class="sg-dialog-subhead">Preview & Reader View</h2>
          <dl class="sg-shortcut-list">
            <div class="sg-shortcut-row"><dt><kbd>←</kbd> / <kbd>→</kbd></dt><dd>Previous / Next step</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>F</kbd></dt><dd>Toggle full-screen preview</dd></div>
            <div class="sg-shortcut-row"><dt><kbd>Home</kbd> / <kbd>End</kbd></dt><dd>Jump to first / last step</dd></div>
          </dl>
        </div>
      </dialog>
        </>
      )}

      <HelpGuidesDialog
        dialogRef={helpGuidesDialogRef}
        isOpen={helpGuidesOpen}
        activeGuideId={activeHelpGuideId}
        activeThemeId={guide.theme}
        onSelectGuide={setActiveHelpGuideId}
        onClose={() => setHelpGuidesOpen(false)}
      />

      <ProLicenseDialog
        dialogRef={proDialogRef}
        license={proLicense}
        highlightFeature={proHighlightFeature}
        onValidatePolar={host?.validatePolarLicenseKey}
        onActivate={(rawKey, payload) => {
          saveStoredLicenseKey(rawKey);
          saveStoredLicensePayload(rawKey, payload);
          host?.saveProLicenseKey?.(rawKey, payload);
          setProLicense(payload);
          setProHighlightFeature(null);
          setStatusMessage(`Activated Step Guide Studio Pro (${payload.id}).`);
        }}
        onRemove={() => {
          clearStoredLicenseKey();
          host?.saveProLicenseKey?.(null, null);
          setProLicense(null);
          setExportEncryptEnabled(false);
          setStatusMessage('Removed Pro license.');
        }}
      />
      {printGuide ? (
        <div ref={printSheetRef} class="sg-print-sheet" aria-hidden="true">
          <ViewerApp
            guide={printGuide}
            initialMode="guide"
            standalone={false}
            canPrint={false}
            printTitleHeader={true}
          />
        </div>
      ) : null}
    </div>
  );
}
