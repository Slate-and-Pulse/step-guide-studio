/**
 * Cross-platform PWA installation helpers for Step Guide Studio:
 * - Captures beforeinstallprompt synchronously at page boot (before async
 *   IndexedDB hydration) so Chromium's native 1-click install prompt is never missed.
 * - Detects standalone / already-installed mode across desktop, Android, and iOS.
 * - Detects iOS / iPadOS (including iPad desktop-class UA) for tailored 2-step guide.
 * - Persists user dismissal of the top install recommendation strip in localStorage.
 */

export interface BeforeInstallPromptEventLike extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

type PromptListener = (
  prompt: BeforeInstallPromptEventLike | null,
  installed: boolean
) => void;

const INSTALL_BANNER_DISMISSED_KEY = 'stepguide-install-banner-dismissed-v1';

let capturedPrompt: BeforeInstallPromptEventLike | null = null;
let installedFlag = false;
let initialized = false;
const listeners = new Set<PromptListener>();

function notifyListeners(): void {
  for (const fn of listeners) {
    fn(capturedPrompt, installedFlag);
  }
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia('(display-mode: window-controls-overlay)').matches) return true;
    }
  } catch {
    // Ignore matchMedia errors in restricted environments
  }
  const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as
    | (Navigator & { standalone?: boolean })
    | undefined;
  return nav?.standalone === true;
}

export function initEarlyPwaCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installedFlag = isRunningStandalone();

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    capturedPrompt = e as BeforeInstallPromptEventLike;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    installedFlag = true;
    capturedPrompt = null;
    notifyListeners();
  });

  try {
    if (typeof window.matchMedia === 'function') {
      const standaloneMq = window.matchMedia('(display-mode: standalone)');
      standaloneMq.addEventListener?.('change', () => {
        if (isRunningStandalone()) {
          installedFlag = true;
          capturedPrompt = null;
          notifyListeners();
        }
      });
    }
  } catch {
    // Ignore matchMedia errors
  }
}

export function getCapturedInstallPrompt(): BeforeInstallPromptEventLike | null {
  return capturedPrompt;
}

export function getPwaInstalledState(): boolean {
  return installedFlag || isRunningStandalone();
}

export function clearCapturedInstallPrompt(markInstalled = false): void {
  capturedPrompt = null;
  if (markInstalled) {
    installedFlag = true;
  }
  notifyListeners();
}

export function subscribePwaInstallState(listener: PromptListener): () => void {
  initEarlyPwaCapture();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isIosDevice(navOverride?: {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}): boolean {
  const nav =
    navOverride ??
    (typeof navigator !== 'undefined'
      ? {
          userAgent: navigator.userAgent,
          platform: navigator.platform,
          maxTouchPoints: navigator.maxTouchPoints,
        }
      : null);
  if (!nav) return false;
  const ua = nav.userAgent ?? '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ reports MacIntel with touch points
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1;
}

export function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  if (isIosDevice()) return true;
  if (typeof navigator !== 'undefined' && /Android|Mobile/i.test(navigator.userAgent)) {
    return true;
  }
  try {
    return typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 768px)').matches
      : false;
  } catch {
    return false;
  }
}

export function loadInstallBannerDismissed(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(INSTALL_BANNER_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveInstallBannerDismissed(dismissed: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (dismissed) {
      localStorage.setItem(INSTALL_BANNER_DISMISSED_KEY, '1');
    } else {
      localStorage.removeItem(INSTALL_BANNER_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function resetPwaInstallStateForTests(): void {
  capturedPrompt = null;
  installedFlag = false;
  initialized = false;
  listeners.clear();
}
