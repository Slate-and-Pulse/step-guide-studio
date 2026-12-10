import {
  ATTACHMENT_WARN_BYTES,
  type AccordionWidgetItem,
  type AnnotationColor,
  type CalloutTone,
  COORD_MAX,
  type ChecklistWidgetItem,
  type FrameStyle,
  type GuideBrand,
  type GuideThemeId,
  type LinksWidgetItem,
  type MediaMimeType,
  type QuizWidgetOption,
  type RedactionMode,
  SCHEMA_VERSION,
  type StepAnnotation,
  type StepCallout,
  type StepChoice,
  type StepCodeBlock,
  type StepGuideV1,
  type StepItem,
  type StepKind,
  type StepMedia,
  type StepMetadata,
  type StepWidget,
  type ViewMode,
  canonicalizeStepGuide,
  clampCoord,
  clampDimension,
  sanitizeAttachmentFilename,
  slugifyId,
} from './schema.js';
import { isSafeHref, stripMarkdownToPlainText } from './safeMarkdown.js';
import { normalizeAnnotationColor } from './themes.js';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  path: string;
  code: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  guide?: StepGuideV1;
}

const VALID_THEMES = new Set<GuideThemeId>([
  'paper-light',
  'midnight-slate',
  'warm-editorial',
  'high-contrast',
]);
const VALID_FRAMES = new Set<FrameStyle>(['none', 'browser', 'window', 'minimal']);
const VALID_VIEW_MODES = new Set<ViewMode>(['tour', 'guide']);
const VALID_STEP_KINDS = new Set<StepKind>(['image', 'note', 'code', 'diagram']);
const VALID_REDACTION_MODES = new Set<RedactionMode>(['pixelate', 'blur', 'solid']);
const VALID_CALLOUT_TONES = new Set<CalloutTone>(['info', 'tip', 'warning']);
const VALID_MIME_TYPES = new Set<MediaMimeType>([
  'image/webp',
  'image/png',
  'image/jpeg',
  'image/svg+xml',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeAttachmentSrc(rawSrc: string): boolean {
  const trimmed = rawSrc.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (/^data:/i.test(trimmed)) {
    return trimmed.includes(',');
  }
  if (/^(?:javascript:|vbscript:|file:|https?:|blob:)/i.test(trimmed)) {
    return false;
  }
  const normalized = trimmed.replace(/\\/g, '/');
  if (normalized.startsWith('/') || normalized.split('/').some(seg => seg === '..')) {
    return false;
  }
  return true;
}

/**
 * Strict allowlist sanitizer for inline SVG diagram steps.
 * Removes script/foreignObject/iframe/object/embed tags, inline event handlers,
 * external URLs inside styles, and dangerous href protocols.
 */
export function sanitizeSvgMarkup(rawSvg: string): { svg: string; modified: boolean } {
  let svg = rawSvg.trim();
  const original = svg;

  // Strip dangerous elements completely (including contents)
  svg = svg.replace(
    /<\s*(script|foreignObject|iframe|object|embed|audio|video|link|meta|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  svg = svg.replace(
    /<\s*(script|foreignObject|iframe|object|embed|audio|video|link|meta|base)\b[^>]*\/?>/gi,
    ''
  );

  // Strip inline event handler attributes (onload=, onclick=, etc.)
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript:, vbscript:, or non-image data: URIs in href/xlink:href/src
  svg = svg.replace(
    /\s+(?:xlink:)?(?:href|src)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:(?!image\/(?:png|webp|jpeg);base64,))[^"]*"|'\s*(?:javascript:|vbscript:|data:(?!image\/(?:png|webp|jpeg);base64,))[^']*')/gi,
    ''
  );

  // Strip @import or external url(...) inside style tags or style attributes
  svg = svg.replace(/@import\b[^;]+;?/gi, '');
  svg = svg.replace(/url\s*\(\s*['"]?\s*(?:https?:|\/\/|javascript:|data:)[^)]*\)/gi, 'none');

  const sanitized = svg.trim();
  const modified = sanitized !== original;

  // Ensure the opening <svg ...> tag includes xmlns so data:image/svg+xml <img> elements render reliably
  const withXmlns = sanitized.replace(/<svg\b([^>]*)>/i, (full, attrs: string) =>
    /\bxmlns\s*=/i.test(attrs) ? full : `<svg xmlns="http://www.w3.org/2000/svg"${attrs}>`
  );

  return { svg: withXmlns, modified };
}

export function validateStepGuide(
  input: unknown,
  options?: { fix?: boolean }
): ValidationResult {
  const fix = Boolean(options?.fix);
  const issues: ValidationIssue[] = [];

  if (!isRecord(input)) {
    return {
      valid: false,
      issues: [
        {
          severity: 'error',
          path: '$',
          code: 'INVALID_ROOT',
          message: 'Step guide root must be a JSON object.',
        },
      ],
    };
  }

  if (input.schemaVersion !== SCHEMA_VERSION) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.schemaVersion',
      code: 'INVALID_SCHEMA_VERSION',
      message: `Expected schemaVersion ${SCHEMA_VERSION}.`,
    });
  }

  const rawTitle = typeof input.title === 'string' ? input.title.trim() : '';
  if (!rawTitle) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.title',
      code: 'MISSING_TITLE',
      message: 'Guide title must be a non-empty string.',
    });
  }
  const title = rawTitle || 'Untitled Step Guide';

  const rawId = typeof input.id === 'string' ? input.id.trim() : '';
  const id = rawId || slugifyId(title, 'guide');
  if (!rawId) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.id',
      code: 'MISSING_ID',
      message: 'Guide id must be a non-empty string.',
    });
  }

  const nowIso = new Date().toISOString();
  const createdAt =
    typeof input.createdAt === 'string' && !Number.isNaN(Date.parse(input.createdAt))
      ? input.createdAt
      : nowIso;
  if (typeof input.createdAt !== 'string' || Number.isNaN(Date.parse(input.createdAt))) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.createdAt',
      code: 'INVALID_TIMESTAMP',
      message: 'createdAt must be a valid ISO-8601 timestamp.',
    });
  }

  const updatedAt =
    typeof input.updatedAt === 'string' && !Number.isNaN(Date.parse(input.updatedAt))
      ? input.updatedAt
      : createdAt;
  if (typeof input.updatedAt !== 'string' || Number.isNaN(Date.parse(input.updatedAt))) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.updatedAt',
      code: 'INVALID_TIMESTAMP',
      message: 'updatedAt must be a valid ISO-8601 timestamp.',
    });
  }

  const theme: GuideThemeId =
    typeof input.theme === 'string' && VALID_THEMES.has(input.theme as GuideThemeId)
      ? (input.theme as GuideThemeId)
      : 'paper-light';
  if (typeof input.theme !== 'string' || !VALID_THEMES.has(input.theme as GuideThemeId)) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.theme',
      code: 'INVALID_THEME',
      message: `Unknown theme "${String(input.theme)}".`,
    });
  }

  const frameStyle: FrameStyle =
    typeof input.frameStyle === 'string' && VALID_FRAMES.has(input.frameStyle as FrameStyle)
      ? (input.frameStyle as FrameStyle)
      : 'browser';
  if (
    typeof input.frameStyle !== 'string' ||
    !VALID_FRAMES.has(input.frameStyle as FrameStyle)
  ) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.frameStyle',
      code: 'INVALID_FRAME_STYLE',
      message: `Unknown frameStyle "${String(input.frameStyle)}".`,
    });
  }

  const defaultViewMode: ViewMode =
    typeof input.defaultViewMode === 'string' &&
    VALID_VIEW_MODES.has(input.defaultViewMode as ViewMode)
      ? (input.defaultViewMode as ViewMode)
      : 'tour';
  if (
    typeof input.defaultViewMode !== 'string' ||
    !VALID_VIEW_MODES.has(input.defaultViewMode as ViewMode)
  ) {
    issues.push({
      severity: fix ? 'warning' : 'error',
      path: '$.defaultViewMode',
      code: 'INVALID_VIEW_MODE',
      message: `Unknown defaultViewMode "${String(input.defaultViewMode)}".`,
    });
  }

  if (!Array.isArray(input.steps)) {
    issues.push({
      severity: 'error',
      path: '$.steps',
      code: 'INVALID_STEPS',
      message: 'steps must be an array.',
    });
    return { valid: false, issues };
  }

  const seenStepIds = new Set<string>();
  const steps: StepItem[] = [];

  for (let i = 0; i < input.steps.length; i += 1) {
    const rawStep = input.steps[i];
    const stepPath = `$.steps[${i}]`;
    if (!isRecord(rawStep)) {
      issues.push({
        severity: 'error',
        path: stepPath,
        code: 'INVALID_STEP',
        message: 'Each step must be an object.',
      });
      continue;
    }

    let stepId =
      typeof rawStep.id === 'string' && rawStep.id.trim()
        ? rawStep.id.trim()
        : `step-${String(i + 1).padStart(2, '0')}`;
    if (typeof rawStep.id !== 'string' || !rawStep.id.trim()) {
      issues.push({
        severity: fix ? 'warning' : 'error',
        path: `${stepPath}.id`,
        code: 'MISSING_STEP_ID',
        message: 'Step id must be a non-empty string.',
      });
    }
    if (seenStepIds.has(stepId)) {
      issues.push({
        severity: fix ? 'warning' : 'error',
        path: `${stepPath}.id`,
        code: 'DUPLICATE_STEP_ID',
        message: `Duplicate step id "${stepId}".`,
      });
      if (fix) {
        let suffix = 2;
        while (seenStepIds.has(`${stepId}-${suffix}`)) suffix += 1;
        stepId = `${stepId}-${suffix}`;
      }
    }
    seenStepIds.add(stepId);

    const kind: StepKind =
      typeof rawStep.kind === 'string' && VALID_STEP_KINDS.has(rawStep.kind as StepKind)
        ? (rawStep.kind as StepKind)
        : 'note';
    if (
      typeof rawStep.kind !== 'string' ||
      !VALID_STEP_KINDS.has(rawStep.kind as StepKind)
    ) {
      issues.push({
        severity: fix ? 'warning' : 'error',
        path: `${stepPath}.kind`,
        code: 'INVALID_STEP_KIND',
        message: `Unknown step kind "${String(rawStep.kind)}".`,
      });
    }

    const stepTitle =
      typeof rawStep.title === 'string' && rawStep.title.trim()
        ? rawStep.title.trim()
        : `Step ${i + 1}`;
    if (typeof rawStep.title !== 'string' || !rawStep.title.trim()) {
      issues.push({
        severity: fix ? 'warning' : 'error',
        path: `${stepPath}.title`,
        code: 'MISSING_STEP_TITLE',
        message: 'Step title must be a non-empty string.',
      });
    }

    const annotations: StepAnnotation[] = [];
    const seenAnnIds = new Set<string>();
    const rawAnnotations = Array.isArray(rawStep.annotations) ? rawStep.annotations : [];
    if (rawStep.annotations !== undefined && !Array.isArray(rawStep.annotations)) {
      issues.push({
        severity: fix ? 'warning' : 'error',
        path: `${stepPath}.annotations`,
        code: 'INVALID_ANNOTATIONS',
        message: 'annotations must be an array.',
      });
    }

    for (let j = 0; j < rawAnnotations.length; j += 1) {
      const rawAnn = rawAnnotations[j];
      const annPath = `${stepPath}.annotations[${j}]`;
      if (!isRecord(rawAnn) || typeof rawAnn.type !== 'string') {
        issues.push({
          severity: fix ? 'warning' : 'error',
          path: annPath,
          code: 'INVALID_ANNOTATION',
          message: 'Annotation must be an object with a valid type.',
        });
        continue;
      }

      let annId =
        typeof rawAnn.id === 'string' && rawAnn.id.trim()
          ? rawAnn.id.trim()
          : `ann-${String(j + 1).padStart(2, '0')}`;
      if (seenAnnIds.has(annId)) {
        issues.push({
          severity: fix ? 'warning' : 'error',
          path: `${annPath}.id`,
          code: 'DUPLICATE_ANNOTATION_ID',
          message: `Duplicate annotation id "${annId}".`,
        });
        if (fix) {
          let suffix = 2;
          while (seenAnnIds.has(`${annId}-${suffix}`)) suffix += 1;
          annId = `${annId}-${suffix}`;
        }
      }
      seenAnnIds.add(annId);

      const checkCoord = (key: string, val: unknown): number => {
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          issues.push({
            severity: fix ? 'warning' : 'error',
            path: `${annPath}.${key}`,
            code: 'INVALID_COORDINATE',
            message: `${key} must be a finite number in 0..${COORD_MAX}.`,
          });
          return 0;
        }
        const rounded = clampCoord(val);
        if (rounded !== val) {
          issues.push({
            severity: 'warning',
            path: `${annPath}.${key}`,
            code: 'NON_CANONICAL_COORDINATE',
            message: `${key} (${val}) normalized to integer ${rounded} in 0..${COORD_MAX}.`,
          });
        }
        return rounded;
      };

      switch (rawAnn.type) {
        case 'hotspot': {
          const color = normalizeAnnotationColor(rawAnn.color);
          annotations.push({
            id: annId,
            type: 'hotspot',
            x: checkCoord('x', rawAnn.x),
            y: checkCoord('y', rawAnn.y),
            label: typeof rawAnn.label === 'string' ? rawAnn.label : undefined,
            stepBadge: typeof rawAnn.stepBadge === 'string' ? rawAnn.stepBadge : undefined,
            advanceOnClick:
              typeof rawAnn.advanceOnClick === 'boolean' ? rawAnn.advanceOnClick : true,
            color,
          });
          break;
        }
        case 'highlight': {
          const color = normalizeAnnotationColor(rawAnn.color);
          annotations.push({
            id: annId,
            type: 'highlight',
            x: checkCoord('x', rawAnn.x),
            y: checkCoord('y', rawAnn.y),
            w: Math.max(1, checkCoord('w', rawAnn.w)),
            h: Math.max(1, checkCoord('h', rawAnn.h)),
            color,
          });
          break;
        }
        case 'arrow': {
          const color = normalizeAnnotationColor(rawAnn.color);
          annotations.push({
            id: annId,
            type: 'arrow',
            x1: checkCoord('x1', rawAnn.x1),
            y1: checkCoord('y1', rawAnn.y1),
            x2: checkCoord('x2', rawAnn.x2),
            y2: checkCoord('y2', rawAnn.y2),
            color,
          });
          break;
        }
        case 'callout': {
          const text = typeof rawAnn.text === 'string' ? rawAnn.text.trim() : '';
          if (!text) {
            issues.push({
              severity: fix ? 'warning' : 'error',
              path: `${annPath}.text`,
              code: 'EMPTY_CALLOUT',
              message: 'Callout annotation requires non-empty text.',
            });
          }
          const color = normalizeAnnotationColor(rawAnn.color);
          annotations.push({
            id: annId,
            type: 'callout',
            x: checkCoord('x', rawAnn.x),
            y: checkCoord('y', rawAnn.y),
            text: text || 'Note',
            color,
          });
          break;
        }
        case 'redaction': {
          const mode: RedactionMode =
            typeof rawAnn.mode === 'string' &&
            VALID_REDACTION_MODES.has(rawAnn.mode as RedactionMode)
              ? (rawAnn.mode as RedactionMode)
              : 'pixelate';
          annotations.push({
            id: annId,
            type: 'redaction',
            x: checkCoord('x', rawAnn.x),
            y: checkCoord('y', rawAnn.y),
            w: Math.max(1, checkCoord('w', rawAnn.w)),
            h: Math.max(1, checkCoord('h', rawAnn.h)),
            mode,
            strength:
              typeof rawAnn.strength === 'number' && Number.isFinite(rawAnn.strength)
                ? Math.max(1, Math.min(10, Math.round(rawAnn.strength)))
                : 6,
          });
          break;
        }
        case 'zoomLoupe': {
          annotations.push({
            id: annId,
            type: 'zoomLoupe',
            x: checkCoord('x', rawAnn.x),
            y: checkCoord('y', rawAnn.y),
            w: Math.max(1, checkCoord('w', rawAnn.w)),
            h: Math.max(1, checkCoord('h', rawAnn.h)),
            zoomFactor:
              typeof rawAnn.zoomFactor === 'number' && Number.isFinite(rawAnn.zoomFactor)
                ? rawAnn.zoomFactor
                : 2,
          });
          break;
        }
        default:
          issues.push({
            severity: fix ? 'warning' : 'error',
            path: `${annPath}.type`,
            code: 'UNKNOWN_ANNOTATION_TYPE',
            message: `Unknown annotation type "${String(rawAnn.type)}".`,
          });
      }
    }

    const step: StepItem = {
      id: stepId,
      kind,
      title: stepTitle,
      annotations,
    };

    if (typeof rawStep.bodyMarkdown === 'string' && rawStep.bodyMarkdown.trim()) {
      step.bodyMarkdown = rawStep.bodyMarkdown;
    }

    if (isRecord(rawStep.callout) && typeof rawStep.callout.text === 'string') {
      const tone: CalloutTone =
        typeof rawStep.callout.tone === 'string' &&
        VALID_CALLOUT_TONES.has(rawStep.callout.tone as CalloutTone)
          ? (rawStep.callout.tone as CalloutTone)
          : 'info';
      step.callout = { tone, text: rawStep.callout.text };
    }

    if (isRecord(rawStep.media)) {
      const src = typeof rawStep.media.src === 'string' ? rawStep.media.src.trim() : '';
      const mimeType: MediaMimeType =
        typeof rawStep.media.mimeType === 'string' &&
        VALID_MIME_TYPES.has(rawStep.media.mimeType as MediaMimeType)
          ? (rawStep.media.mimeType as MediaMimeType)
          : 'image/webp';
      if (!src) {
        issues.push({
          severity: 'error',
          path: `${stepPath}.media.src`,
          code: 'MISSING_MEDIA_SRC',
          message: 'media.src must be a non-empty string.',
        });
      } else {
        const cleanScale =
          typeof rawStep.media.displayScale === 'number' &&
          Number.isFinite(rawStep.media.displayScale)
            ? Math.max(25, Math.min(100, Math.round(rawStep.media.displayScale)))
            : undefined;
        step.media = {
          src,
          mimeType,
          width: clampDimension(
            typeof rawStep.media.width === 'number' ? rawStep.media.width : 1280
          ),
          height: clampDimension(
            typeof rawStep.media.height === 'number' ? rawStep.media.height : 720
          ),
          alt:
            typeof rawStep.media.alt === 'string' && rawStep.media.alt.trim()
              ? rawStep.media.alt.trim()
              : stepTitle,
          redactionsBaked: Boolean(rawStep.media.redactionsBaked),
          ...(cleanScale !== undefined && cleanScale < 100 ? { displayScale: cleanScale } : {}),
        };
      }
    } else if (kind === 'image') {
      issues.push({
        severity: 'warning',
        path: `${stepPath}.media`,
        code: 'IMAGE_STEP_WITHOUT_MEDIA',
        message: 'Image step does not have media attached yet.',
      });
    }

    if (isRecord(rawStep.codeBlock) && typeof rawStep.codeBlock.code === 'string') {
      step.codeBlock = {
        language:
          typeof rawStep.codeBlock.language === 'string' && rawStep.codeBlock.language.trim()
            ? rawStep.codeBlock.language.trim()
            : 'text',
        code: rawStep.codeBlock.code,
        caption:
          typeof rawStep.codeBlock.caption === 'string'
            ? rawStep.codeBlock.caption
            : undefined,
      };
    } else if (kind === 'code') {
      issues.push({
        severity: 'warning',
        path: `${stepPath}.codeBlock`,
        code: 'CODE_STEP_WITHOUT_CODE',
        message: 'Code step does not have a codeBlock attached yet.',
      });
    }

    if (typeof rawStep.diagramSvg === 'string' && rawStep.diagramSvg.trim()) {
      const sanitized = sanitizeSvgMarkup(rawStep.diagramSvg);
      if (sanitized.modified) {
        issues.push({
          severity: fix ? 'warning' : 'error',
          path: `${stepPath}.diagramSvg`,
          code: 'UNSAFE_SVG_CONTENT',
          message: 'diagramSvg contained disallowed tags or attributes.',
        });
      }
      step.diagramSvg = fix ? sanitized.svg : rawStep.diagramSvg;
    } else if (kind === 'diagram') {
      issues.push({
        severity: 'warning',
        path: `${stepPath}.diagramSvg`,
        code: 'DIAGRAM_STEP_WITHOUT_SVG',
        message: 'Diagram step does not have diagramSvg attached yet.',
      });
    }

    if (isRecord(rawStep.metadata)) {
      let fileRef: StepItem['metadata'] extends infer M
        ? M extends { fileRef?: infer F }
          ? F
          : undefined
        : undefined;
      if (isRecord(rawStep.metadata.fileRef)) {
        const rawRef = rawStep.metadata.fileRef;
        const refPath = typeof rawRef.path === 'string' ? rawRef.path.trim() : '';
        if (refPath) {
          const normalizedPath = refPath.replace(/\\/g, '/');
          const hasTraversal =
            normalizedPath.startsWith('/') ||
            normalizedPath.split('/').some(seg => seg === '..');
          if (hasTraversal) {
            issues.push({
              severity: fix ? 'warning' : 'error',
              path: `${stepPath}.metadata.fileRef.path`,
              code: 'UNSAFE_FILE_REF_PATH',
              message: 'fileRef.path must be a workspace-relative path without ".." segments.',
            });
          } else {
            const startLine =
              typeof rawRef.startLine === 'number' &&
              Number.isFinite(rawRef.startLine) &&
              rawRef.startLine >= 1
                ? Math.round(rawRef.startLine)
                : undefined;
            const rawEnd =
              typeof rawRef.endLine === 'number' &&
              Number.isFinite(rawRef.endLine) &&
              rawRef.endLine >= 1
                ? Math.round(rawRef.endLine)
                : undefined;
            const endLine =
              rawEnd !== undefined && startLine !== undefined
                ? Math.max(startLine, rawEnd)
                : rawEnd;
            const symbol =
              typeof rawRef.symbol === 'string' && rawRef.symbol.trim()
                ? rawRef.symbol.trim()
                : undefined;
            fileRef = {
              path: normalizedPath,
              ...(startLine !== undefined ? { startLine } : {}),
              ...(endLine !== undefined ? { endLine } : {}),
              ...(symbol ? { symbol } : {}),
            };
          }
        }
      }
      step.metadata = {
        url: typeof rawStep.metadata.url === 'string' ? rawStep.metadata.url : undefined,
        selector:
          typeof rawStep.metadata.selector === 'string'
            ? rawStep.metadata.selector
            : undefined,
        source:
          rawStep.metadata.source === 'manual' ||
          rawStep.metadata.source === 'capture' ||
          rawStep.metadata.source === 'playwright' ||
          rawStep.metadata.source === 'agent'
            ? rawStep.metadata.source
            : undefined,
        ...(fileRef ? { fileRef } : {}),
      };
    }

    if (Array.isArray(rawStep.choices) && rawStep.choices.length > 0) {
      const parsedChoices: StepChoice[] = [];
      rawStep.choices.forEach((rawChoice, cIdx) => {
        if (!isRecord(rawChoice)) return;
        const label = typeof rawChoice.label === 'string' ? rawChoice.label.trim() : '';
        const targetStepId =
          typeof rawChoice.targetStepId === 'string' ? rawChoice.targetStepId.trim() : '';
        if (!label || !targetStepId) return;
        const cid =
          typeof rawChoice.id === 'string' && rawChoice.id.trim()
            ? rawChoice.id.trim()
            : `ch-${String(cIdx + 1).padStart(2, '0')}`;
        parsedChoices.push({ id: cid, label, targetStepId });
      });
      if (parsedChoices.length > 0) {
        step.choices = parsedChoices;
      }
    }

    if (rawStep.widgets !== undefined) {
      if (!Array.isArray(rawStep.widgets)) {
        issues.push({
          severity: fix ? 'warning' : 'error',
          path: `${stepPath}.widgets`,
          code: 'INVALID_WIDGETS',
          message: 'widgets must be an array.',
        });
      } else if (rawStep.widgets.length > 0) {
        const parsedWidgets: StepWidget[] = [];
        const seenWidgetIds = new Set<string>();
        rawStep.widgets.forEach((rawWidget, wIdx) => {
          const wPath = `${stepPath}.widgets[${wIdx}]`;
          if (!isRecord(rawWidget) || typeof rawWidget.type !== 'string') {
            issues.push({
              severity: fix ? 'warning' : 'error',
              path: wPath,
              code: 'INVALID_WIDGET',
              message: 'Widget must be an object with a valid type.',
            });
            return;
          }

          let wid =
            typeof rawWidget.id === 'string' && rawWidget.id.trim()
              ? rawWidget.id.trim()
              : `wdg-${String(wIdx + 1).padStart(2, '0')}`;
          if (seenWidgetIds.has(wid)) {
            issues.push({
              severity: fix ? 'warning' : 'error',
              path: `${wPath}.id`,
              code: 'DUPLICATE_WIDGET_ID',
              message: `Duplicate widget id "${wid}".`,
            });
            if (fix) {
              let suffix = 2;
              while (seenWidgetIds.has(`${wid}-${suffix}`)) suffix += 1;
              wid = `${wid}-${suffix}`;
            }
          }
          seenWidgetIds.add(wid);

          switch (rawWidget.type) {
            case 'attachment': {
              const filename =
                typeof rawWidget.filename === 'string' && rawWidget.filename.trim()
                  ? sanitizeAttachmentFilename(rawWidget.filename)
                  : '';
              const dataUrl =
                typeof rawWidget.dataUrl === 'string' ? rawWidget.dataUrl.trim() : '';
              if (!filename) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: `${wPath}.filename`,
                  code: 'MISSING_ATTACHMENT_FILENAME',
                  message: 'Attachment widget requires a non-empty filename.',
                });
              }
              if (!dataUrl || !isSafeAttachmentSrc(dataUrl)) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: `${wPath}.dataUrl`,
                  code: 'UNSAFE_WIDGET_ATTACHMENT_SRC',
                  message: 'Attachment dataUrl must be a data: URI or safe relative sidecar path.',
                });
                if (!dataUrl || !isSafeAttachmentSrc(dataUrl)) return;
              }
              const sizeBytes =
                typeof rawWidget.sizeBytes === 'number' && Number.isFinite(rawWidget.sizeBytes)
                  ? Math.max(0, Math.round(rawWidget.sizeBytes))
                  : 0;
              if (sizeBytes > ATTACHMENT_WARN_BYTES) {
                issues.push({
                  severity: 'warning',
                  path: `${wPath}.sizeBytes`,
                  code: 'LARGE_ATTACHMENT_WIDGET',
                  message: `Attachment "${filename || wid}" exceeds 2 MB (${Math.round(sizeBytes / 1024)} KB) and may make exported HTML large.`,
                });
              }
              parsedWidgets.push({
                id: wid,
                type: 'attachment',
                filename: filename || 'attachment.bin',
                mimeType:
                  typeof rawWidget.mimeType === 'string' && rawWidget.mimeType.trim()
                    ? rawWidget.mimeType.trim()
                    : 'application/octet-stream',
                sizeBytes,
                dataUrl,
                description:
                  typeof rawWidget.description === 'string' && rawWidget.description.trim()
                    ? rawWidget.description.trim()
                    : undefined,
              });
              break;
            }
            case 'checklist': {
              const rawItems = Array.isArray(rawWidget.items) ? rawWidget.items : [];
              const items: ChecklistWidgetItem[] = [];
              rawItems.forEach((rawItem, itemIdx) => {
                if (!isRecord(rawItem)) return;
                const text = typeof rawItem.text === 'string' ? rawItem.text.trim() : '';
                if (!text) return;
                items.push({
                  id:
                    typeof rawItem.id === 'string' && rawItem.id.trim()
                      ? rawItem.id.trim()
                      : `chk-${String(itemIdx + 1).padStart(2, '0')}`,
                  text,
                  ...(rawItem.checked ? { checked: true } : {}),
                });
              });
              if (items.length === 0) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: `${wPath}.items`,
                  code: 'EMPTY_CHECKLIST_WIDGET',
                  message: 'Checklist widget requires at least one non-empty item.',
                });
                return;
              }
              parsedWidgets.push({
                id: wid,
                type: 'checklist',
                heading:
                  typeof rawWidget.heading === 'string' && rawWidget.heading.trim()
                    ? rawWidget.heading.trim()
                    : undefined,
                items,
              });
              break;
            }
            case 'templateText': {
              const body = typeof rawWidget.body === 'string' ? rawWidget.body : '';
              if (!body.trim()) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: `${wPath}.body`,
                  code: 'EMPTY_TEMPLATE_WIDGET',
                  message: 'Message template widget requires non-empty body text.',
                });
                return;
              }
              const placeholders = Array.isArray(rawWidget.placeholders)
                ? rawWidget.placeholders
                    .filter((p): p is string => typeof p === 'string' && p.trim() !== '')
                    .map(p => p.trim())
                : undefined;
              parsedWidgets.push({
                id: wid,
                type: 'templateText',
                title:
                  typeof rawWidget.title === 'string' && rawWidget.title.trim()
                    ? rawWidget.title.trim()
                    : 'Message Template',
                body,
                ...(placeholders && placeholders.length > 0 ? { placeholders } : {}),
              });
              break;
            }
            case 'quiz': {
              const question =
                typeof rawWidget.question === 'string' ? rawWidget.question.trim() : '';
              const rawOpts = Array.isArray(rawWidget.options) ? rawWidget.options : [];
              const options: QuizWidgetOption[] = [];
              rawOpts.forEach((rawOpt, optIdx) => {
                if (!isRecord(rawOpt)) return;
                const label = typeof rawOpt.label === 'string' ? rawOpt.label.trim() : '';
                if (!label) return;
                options.push({
                  id:
                    typeof rawOpt.id === 'string' && rawOpt.id.trim()
                      ? rawOpt.id.trim()
                      : `opt-${String(optIdx + 1).padStart(2, '0')}`,
                  label,
                });
              });
              if (!question || options.length === 0) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: wPath,
                  code: 'INVALID_QUIZ_WIDGET',
                  message: 'Quiz widget requires a question and at least one option.',
                });
                return;
              }
              if (options.length < 2) {
                issues.push({
                  severity: 'warning',
                  path: `${wPath}.options`,
                  code: 'QUIZ_FEW_OPTIONS',
                  message: 'Quiz widgets work best with 2 to 4 options.',
                });
              }
              const rawCorrect =
                typeof rawWidget.correctOptionId === 'string'
                  ? rawWidget.correctOptionId.trim()
                  : '';
              const hasCorrect = options.some(o => o.id === rawCorrect);
              if (!hasCorrect) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: `${wPath}.correctOptionId`,
                  code: 'INVALID_QUIZ_CORRECT_OPTION',
                  message: 'Quiz correctOptionId must match one of its option IDs.',
                });
              }
              parsedWidgets.push({
                id: wid,
                type: 'quiz',
                question,
                options,
                correctOptionId: hasCorrect ? rawCorrect : options[0]!.id,
                explanation:
                  typeof rawWidget.explanation === 'string' && rawWidget.explanation.trim()
                    ? rawWidget.explanation.trim()
                    : undefined,
              });
              break;
            }
            case 'accordion': {
              const rawItems = Array.isArray(rawWidget.items) ? rawWidget.items : [];
              const items: AccordionWidgetItem[] = [];
              rawItems.forEach((rawItem, itemIdx) => {
                if (!isRecord(rawItem)) return;
                const itemTitle =
                  typeof rawItem.title === 'string' ? rawItem.title.trim() : '';
                if (!itemTitle) return;
                items.push({
                  id:
                    typeof rawItem.id === 'string' && rawItem.id.trim()
                      ? rawItem.id.trim()
                      : `acc-${String(itemIdx + 1).padStart(2, '0')}`,
                  title: itemTitle,
                  bodyMarkdown:
                    typeof rawItem.bodyMarkdown === 'string' ? rawItem.bodyMarkdown.trim() : '',
                });
              });
              if (items.length === 0) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: `${wPath}.items`,
                  code: 'EMPTY_ACCORDION_WIDGET',
                  message: 'Accordion widget requires at least one titled item.',
                });
                return;
              }
              parsedWidgets.push({
                id: wid,
                type: 'accordion',
                items,
              });
              break;
            }
            case 'links': {
              const rawItems = Array.isArray(rawWidget.items) ? rawWidget.items : [];
              const items: LinksWidgetItem[] = [];
              rawItems.forEach((rawItem, itemIdx) => {
                if (!isRecord(rawItem)) return;
                const label = typeof rawItem.label === 'string' ? rawItem.label.trim() : '';
                const url = typeof rawItem.url === 'string' ? rawItem.url.trim() : '';
                if (!label || !url) return;
                if (!isSafeHref(url)) {
                  issues.push({
                    severity: fix ? 'warning' : 'error',
                    path: `${wPath}.items[${itemIdx}].url`,
                    code: 'UNSAFE_WIDGET_URL',
                    message: `Link "${label}" uses an unsafe URL protocol.`,
                  });
                  return;
                }
                items.push({
                  id:
                    typeof rawItem.id === 'string' && rawItem.id.trim()
                      ? rawItem.id.trim()
                      : `lnk-${String(itemIdx + 1).padStart(2, '0')}`,
                  label,
                  url,
                });
              });
              if (items.length === 0) {
                issues.push({
                  severity: fix ? 'warning' : 'error',
                  path: `${wPath}.items`,
                  code: 'EMPTY_LINKS_WIDGET',
                  message: 'Links widget requires at least one valid link.',
                });
                return;
              }
              parsedWidgets.push({
                id: wid,
                type: 'links',
                heading:
                  typeof rawWidget.heading === 'string' && rawWidget.heading.trim()
                    ? rawWidget.heading.trim()
                    : undefined,
                items,
              });
              break;
            }
            default:
              issues.push({
                severity: fix ? 'warning' : 'error',
                path: `${wPath}.type`,
                code: 'UNKNOWN_WIDGET_TYPE',
                message: `Unknown widget type "${String(rawWidget.type)}".`,
              });
          }
        });
        if (parsedWidgets.length > 0) {
          step.widgets = parsedWidgets;
        }
      }
    }

    // Warn when unbaked redactions exist on source image so callers remember to bake on export
    if (
      step.media &&
      !step.media.redactionsBaked &&
      step.annotations.some(a => a.type === 'redaction')
    ) {
      issues.push({
        severity: 'warning',
        path: `${stepPath}.annotations`,
        code: 'UNBAKED_REDACTIONS',
        message:
          'Step has editable redaction boxes that must be destructively baked into image pixels before export.',
      });
    }

    steps.push(step);
  }

  const hasErrors = issues.some(i => i.severity === 'error');
  const guide = canonicalizeStepGuide({
    schemaVersion: SCHEMA_VERSION,
    id,
    title,
    subtitle: typeof input.subtitle === 'string' ? input.subtitle : undefined,
    author: typeof input.author === 'string' ? input.author : undefined,
    createdAt,
    updatedAt,
    theme,
    frameStyle,
    defaultViewMode,
    brand: isRecord(input.brand)
      ? {
          accentColor:
            typeof input.brand.accentColor === 'string'
              ? input.brand.accentColor
              : undefined,
          logoSrc:
            typeof input.brand.logoSrc === 'string' ? input.brand.logoSrc : undefined,
          footerText:
            typeof input.brand.footerText === 'string'
              ? input.brand.footerText
              : undefined,
          hideAttribution: Boolean(input.brand.hideAttribution),
          ctaLabel:
            typeof input.brand.ctaLabel === 'string' && input.brand.ctaLabel.trim()
              ? input.brand.ctaLabel.trim()
              : undefined,
          ctaUrl:
            typeof input.brand.ctaUrl === 'string' &&
            input.brand.ctaUrl.trim() &&
            isSafeHref(input.brand.ctaUrl.trim())
              ? input.brand.ctaUrl.trim()
              : undefined,
        }
      : undefined,
    steps,
  });

  return {
    valid: !hasErrors,
    issues,
    guide: !hasErrors || fix ? guide : undefined,
  };
}

export interface CompactStepDigest {
  index: number;
  id: string;
  kind: StepKind;
  title: string;
  summary?: string;
  media?: {
    storage: 'inline-data-uri' | 'sidecar-path';
    mimeType: MediaMimeType;
    width: number;
    height: number;
    bytesApprox?: number;
    path?: string;
    redactionsBaked: boolean;
  };
  codeLanguage?: string;
  hasDiagramSvg?: boolean;
  hotspotCount: number;
  redactionCount: number;
  choiceCount?: number;
  widgetCount?: number;
  widgetTypes?: StepWidget['type'][];
  annotationSummary: string[];
  selector?: string;
}

export interface CompactGuideDigest {
  schemaVersion: 1;
  id: string;
  title: string;
  subtitle?: string;
  theme: GuideThemeId;
  defaultViewMode: ViewMode;
  stepCount: number;
  unbakedRedactionStepIds: string[];
  steps: CompactStepDigest[];
}

/**
 * Produces a token-efficient digest for AI agents and CLI inspection,
 * stripping raw base64 image strings while preserving all structural semantics.
 */
export function createCompactDigest(guide: StepGuideV1): CompactGuideDigest {
  const unbakedRedactionStepIds: string[] = [];

  const steps: CompactStepDigest[] = guide.steps.map((step, index) => {
    const hotspotCount = step.annotations.filter(a => a.type === 'hotspot').length;
    const redactionCount = step.annotations.filter(a => a.type === 'redaction').length;
    if (redactionCount > 0 && !step.media?.redactionsBaked) {
      unbakedRedactionStepIds.push(step.id);
    }

    const annotationSummary = step.annotations.map(ann => {
      switch (ann.type) {
        case 'hotspot': {
          const badge = ann.stepBadge ? `,badge="${ann.stepBadge}"` : '';
          const label = ann.label ? `:"${ann.label}"` : '';
          return `hotspot#${ann.id}(${ann.x},${ann.y}${badge}${label})`;
        }
        case 'highlight': {
          const color = ann.color ? `,${ann.color}` : '';
          const tiny = ann.w < 10 || ann.h < 10 ? ' [TINY]' : '';
          return `highlight#${ann.id}(${ann.x},${ann.y},${ann.w}x${ann.h}${color})${tiny}`;
        }
        case 'arrow': {
          const color = ann.color ? `,${ann.color}` : '';
          return `arrow#${ann.id}(${ann.x1},${ann.y1}->${ann.x2},${ann.y2}${color})`;
        }
        case 'callout':
          return `callout#${ann.id}(${ann.x},${ann.y}:"${ann.text.slice(0, 48)}")`;
        case 'redaction': {
          const tiny = ann.w < 10 || ann.h < 10 ? ' [TINY]' : '';
          return `redaction#${ann.id}[${ann.mode}](${ann.x},${ann.y},${ann.w}x${ann.h})${tiny}`;
        }
        case 'zoomLoupe': {
          const tiny = ann.w < 10 || ann.h < 10 ? ' [TINY]' : '';
          return `zoomLoupe#${ann.id}[${ann.zoomFactor}x](${ann.x},${ann.y},${ann.w}x${ann.h})${tiny}`;
        }
      }
    });

    let mediaDigest: CompactStepDigest['media'];
    if (step.media) {
      const isInline = step.media.src.startsWith('data:');
      mediaDigest = {
        storage: isInline ? 'inline-data-uri' : 'sidecar-path',
        mimeType: step.media.mimeType,
        width: step.media.width,
        height: step.media.height,
        bytesApprox: isInline ? Math.round((step.media.src.length * 3) / 4) : undefined,
        path: isInline ? undefined : step.media.src,
        redactionsBaked: Boolean(step.media.redactionsBaked),
      };
    }

    const plainBody = step.bodyMarkdown
      ? stripMarkdownToPlainText(step.bodyMarkdown).slice(0, 180)
      : undefined;

    return {
      index: index + 1,
      id: step.id,
      kind: step.kind,
      title: step.title,
      summary: plainBody || undefined,
      media: mediaDigest,
      codeLanguage: step.codeBlock?.language,
      hasDiagramSvg: Boolean(step.diagramSvg),
      hotspotCount,
      redactionCount,
      ...(step.choices && step.choices.length > 0 ? { choiceCount: step.choices.length } : {}),
      ...(step.widgets && step.widgets.length > 0
        ? {
            widgetCount: step.widgets.length,
            widgetTypes: step.widgets.map(w => w.type),
          }
        : {}),
      annotationSummary,
      selector: step.metadata?.selector,
    };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    id: guide.id,
    title: guide.title,
    subtitle: guide.subtitle,
    theme: guide.theme,
    defaultViewMode: guide.defaultViewMode,
    stepCount: guide.steps.length,
    unbakedRedactionStepIds,
    steps,
  };
}

export interface FullStepDigest {
  index: number;
  id: string;
  kind: StepKind;
  title: string;
  bodyMarkdown?: string;
  callout?: StepCallout;
  media?: StepMedia;
  codeBlock?: StepCodeBlock;
  diagramSvg?: string;
  annotations: StepAnnotation[];
  choices?: StepChoice[];
  widgets?: StepWidget[];
  metadata?: StepMetadata;
}

export interface FullGuideDigest {
  schemaVersion: 1;
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  createdAt: string;
  updatedAt: string;
  theme: GuideThemeId;
  frameStyle: FrameStyle;
  defaultViewMode: ViewMode;
  brand?: GuideBrand;
  stepCount: number;
  unbakedRedactionStepIds: string[];
  steps: FullStepDigest[];
}

function redactInlineDataUri(src: string): string {
  return src.startsWith('data:') ? `[inline-data-uri: ${src.length} chars]` : src;
}

/**
 * Produces a full JSON-friendly guide digest (optionally filtered to a single stepId),
 * preserving complete step content while replacing inline data: URIs with short placeholders.
 */
export function createFullDigest(guide: StepGuideV1, stepId?: string): FullGuideDigest {
  const unbakedRedactionStepIds: string[] = [];
  const steps: FullStepDigest[] = [];

  for (let index = 0; index < guide.steps.length; index += 1) {
    const step = guide.steps[index]!;
    const hasUnbaked =
      step.annotations.some(a => a.type === 'redaction') && !step.media?.redactionsBaked;
    if (hasUnbaked) {
      unbakedRedactionStepIds.push(step.id);
    }
    if (stepId && step.id !== stepId) {
      continue;
    }

    const digestStep: FullStepDigest = {
      index: index + 1,
      id: step.id,
      kind: step.kind,
      title: step.title,
      annotations: structuredClone(step.annotations),
    };
    if (step.bodyMarkdown !== undefined) {
      digestStep.bodyMarkdown = step.bodyMarkdown;
    }
    if (step.callout) {
      digestStep.callout = { ...step.callout };
    }
    if (step.media) {
      digestStep.media = {
        ...step.media,
        src: redactInlineDataUri(step.media.src),
      };
    }
    if (step.codeBlock) {
      digestStep.codeBlock = { ...step.codeBlock };
    }
    if (step.diagramSvg !== undefined) {
      digestStep.diagramSvg = step.diagramSvg;
    }
    if (step.choices && step.choices.length > 0) {
      digestStep.choices = structuredClone(step.choices);
    }
    if (step.widgets && step.widgets.length > 0) {
      digestStep.widgets = step.widgets.map(w =>
        w.type === 'attachment'
          ? { ...w, dataUrl: redactInlineDataUri(w.dataUrl) }
          : structuredClone(w)
      );
    }
    if (step.metadata) {
      digestStep.metadata = { ...step.metadata };
    }
    steps.push(digestStep);
  }

  const out: FullGuideDigest = {
    schemaVersion: SCHEMA_VERSION,
    id: guide.id,
    title: guide.title,
    createdAt: guide.createdAt,
    updatedAt: guide.updatedAt,
    theme: guide.theme,
    frameStyle: guide.frameStyle,
    defaultViewMode: guide.defaultViewMode,
    stepCount: guide.steps.length,
    unbakedRedactionStepIds,
    steps,
  };
  if (guide.subtitle !== undefined) {
    out.subtitle = guide.subtitle;
  }
  if (guide.author !== undefined) {
    out.author = guide.author;
  }
  if (guide.brand) {
    out.brand = {
      ...guide.brand,
      logoSrc: guide.brand.logoSrc ? redactInlineDataUri(guide.brand.logoSrc) : undefined,
    };
  }
  return out;
}

export interface QualityLintIssue {
  severity: 'error' | 'warning' | 'info';
  code:
    | 'TINY_ANNOTATION_BOX'
    | 'TINY_ARROW'
    | 'OUT_OF_BOUNDS_ANNOTATION'
    | 'RAW_FILENAME_TITLE'
    | 'UNANNOTATED_IMAGE_STEP'
    | 'DUPLICATE_IMAGE_PATH'
    | 'UNBAKED_REDACTION'
    | 'MISSING_SIDECAR_IMAGE';
  stepId?: string;
  annotationId?: string;
  path: string;
  message: string;
}

export interface StepGuideLintOptions {
  /** Optional raw un-clamped JSON object to detect out-of-bounds coordinates before clamping. */
  rawInput?: unknown;
  /** Optional list of steps whose sidecar media files are missing on disk (checked by Node callers). */
  missingSidecarAssets?: readonly { stepId: string; src: string }[];
  /** Minimum permille width/height threshold before flagging a box as tiny (default: 10). */
  minBoxPermille?: number;
}

export interface StepGuideLintReport {
  issues: QualityLintIssue[];
  counts: {
    error: number;
    warning: number;
    info: number;
  };
}

const RAW_FILENAME_EXT_RE = /\.(png|jpe?g|webp|svg|gif|bmp)$/i;
const RAW_FILENAME_PREFIX_RE = /^(?:(?:step|img|image|screen|screenshot|capture|slide|frame)[-_ ]*\d+|\d{1,3}[-_][a-z0-9])/i;

function looksLikeRawFilenameTitle(title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed) return true;
  if (RAW_FILENAME_EXT_RE.test(trimmed)) return true;
  if (trimmed.includes('_')) return true;
  if (RAW_FILENAME_PREFIX_RE.test(trimmed)) return true;
  if (/^[a-z0-9]+(?:-[a-z0-9]+){2,}$/.test(trimmed)) return true;
  return false;
}

/**
 * Quality linter tailored for blind AI agents and automated QA checks.
 * Flags tiny boxes (< 10 permille), out-of-bounds coordinates, filename-like titles,
 * unannotated image steps, duplicate image paths, and unbaked redactions.
 */
export function lintStepGuide(
  guide: StepGuideV1,
  options?: StepGuideLintOptions
): StepGuideLintReport {
  const issues: QualityLintIssue[] = [];
  const minBox = options?.minBoxPermille ?? 10;

  // 1. Detect out-of-bounds raw coordinates prior to clamping (if rawInput provided)
  const rawOobKeys = new Set<string>();
  if (isRecord(options?.rawInput) && Array.isArray(options.rawInput.steps)) {
    for (let si = 0; si < options.rawInput.steps.length; si += 1) {
      const rawStep = options.rawInput.steps[si];
      if (!isRecord(rawStep) || !Array.isArray(rawStep.annotations)) continue;
      const stepId = typeof rawStep.id === 'string' ? rawStep.id : `step[${si}]`;
      for (let ai = 0; ai < rawStep.annotations.length; ai += 1) {
        const ann = rawStep.annotations[ai];
        if (!isRecord(ann)) continue;
        const annId = typeof ann.id === 'string' ? ann.id : `ann[${ai}]`;
        const type = typeof ann.type === 'string' ? ann.type : 'unknown';
        const oobReasons: string[] = [];
        const checkPt = (name: string, val: unknown) => {
          if (typeof val === 'number' && Number.isFinite(val) && (val < 0 || val > COORD_MAX)) {
            oobReasons.push(`${name}=${val}`);
          }
        };
        checkPt('x', ann.x);
        checkPt('y', ann.y);
        checkPt('x1', ann.x1);
        checkPt('y1', ann.y1);
        checkPt('x2', ann.x2);
        checkPt('y2', ann.y2);
        if (
          typeof ann.x === 'number' &&
          typeof ann.w === 'number' &&
          Number.isFinite(ann.x) &&
          Number.isFinite(ann.w) &&
          (ann.w <= 0 || ann.x + ann.w > COORD_MAX)
        ) {
          oobReasons.push(`x+w=${ann.x + ann.w}`);
        }
        if (
          typeof ann.y === 'number' &&
          typeof ann.h === 'number' &&
          Number.isFinite(ann.y) &&
          Number.isFinite(ann.h) &&
          (ann.h <= 0 || ann.y + ann.h > COORD_MAX)
        ) {
          oobReasons.push(`y+h=${ann.y + ann.h}`);
        }
        if (oobReasons.length > 0) {
          rawOobKeys.add(`${stepId}:${annId}`);
          issues.push({
            severity: 'warning',
            code: 'OUT_OF_BOUNDS_ANNOTATION',
            stepId,
            annotationId: annId,
            path: `$.steps[${si}].annotations[${ai}]`,
            message: `${type} "${annId}" on ${stepId} has out-of-bounds coordinates (${oobReasons.join(', ')}; valid permille range is 0..${COORD_MAX}).`,
          });
        }
      }
    }
  }

  // Track shared image paths across steps
  const stepsByMediaSrc = new Map<string, string[]>();

  for (let si = 0; si < guide.steps.length; si += 1) {
    const step = guide.steps[si]!;

    // 2. Filename-like step title
    if (looksLikeRawFilenameTitle(step.title)) {
      issues.push({
        severity: 'warning',
        code: 'RAW_FILENAME_TITLE',
        stepId: step.id,
        path: `$.steps[${si}].title`,
        message: `Step "${step.id}" title ("${step.title}") looks like a raw filename. Replace it with a clear action title (e.g. "Click Save Changes").`,
      });
    }

    // 3. Unannotated image step
    if (step.kind === 'image' && step.annotations.length === 0) {
      issues.push({
        severity: 'warning',
        code: 'UNANNOTATED_IMAGE_STEP',
        stepId: step.id,
        path: `$.steps[${si}].annotations`,
        message: `Image step "${step.id}" ("${step.title}") has 0 annotations. Add targets, a highlight, or a hotspot to guide the reader.`,
      });
    }

    // 4. Track duplicate image paths
    if (step.media?.src && !step.media.src.startsWith('data:')) {
      const normalized = step.media.src.trim();
      const list = stepsByMediaSrc.get(normalized) ?? [];
      list.push(step.id);
      stepsByMediaSrc.set(normalized, list);
    }

    // 5. Inspect annotations (tiny boxes, tiny arrows, out-of-bounds, unbaked redactions)
    let hasRedaction = false;
    for (let ai = 0; ai < step.annotations.length; ai += 1) {
      const ann = step.annotations[ai]!;
      if (ann.type === 'redaction') hasRedaction = true;

      if (ann.type === 'highlight' || ann.type === 'redaction' || ann.type === 'zoomLoupe') {
        if (ann.w < minBox || ann.h < minBox) {
          issues.push({
            severity: 'warning',
            code: 'TINY_ANNOTATION_BOX',
            stepId: step.id,
            annotationId: ann.id,
            path: `$.steps[${si}].annotations[${ai}]`,
            message: `${ann.type} "${ann.id}" on "${step.id}" is tiny (${ann.w}x${ann.h} permille, < ${minBox}). Check if pixel or fractional coordinates were passed without unit: "px".`,
          });
        }
        if (
          !rawOobKeys.has(`${step.id}:${ann.id}`) &&
          (ann.x < 0 ||
            ann.y < 0 ||
            ann.x + ann.w > COORD_MAX ||
            ann.y + ann.h > COORD_MAX)
        ) {
          issues.push({
            severity: 'warning',
            code: 'OUT_OF_BOUNDS_ANNOTATION',
            stepId: step.id,
            annotationId: ann.id,
            path: `$.steps[${si}].annotations[${ai}]`,
            message: `${ann.type} "${ann.id}" on "${step.id}" extends outside 0..${COORD_MAX} bounds.`,
          });
        }
      } else if (ann.type === 'arrow') {
        const dist = Math.hypot(ann.x2 - ann.x1, ann.y2 - ann.y1);
        if (dist < minBox) {
          issues.push({
            severity: 'warning',
            code: 'TINY_ARROW',
            stepId: step.id,
            annotationId: ann.id,
            path: `$.steps[${si}].annotations[${ai}]`,
            message: `arrow "${ann.id}" on "${step.id}" is nearly zero length (${Math.round(dist)} permille).`,
          });
        }
      }
    }

    if (hasRedaction && !step.media?.redactionsBaked) {
      issues.push({
        severity: 'warning',
        code: 'UNBAKED_REDACTION',
        stepId: step.id,
        path: `$.steps[${si}].media.redactionsBaked`,
        message: `Step "${step.id}" has unbaked redactions. Run bake or pass bakeRedactions: true when exporting.`,
      });
    }
  }

  // 6. Duplicate image paths
  for (const [src, stepIds] of stepsByMediaSrc.entries()) {
    if (stepIds.length > 1) {
      issues.push({
        severity: 'warning',
        code: 'DUPLICATE_IMAGE_PATH',
        stepId: stepIds[1],
        path: '$.steps',
        message: `Image "${src}" is reused across ${stepIds.length} steps (${stepIds.join(', ')}). Confirm this is intentional (e.g. multi-callout breakdown) and not a missed screenshot.`,
      });
    }
  }

  // 7. Missing sidecar images passed by Node callers
  if (options?.missingSidecarAssets) {
    for (const missing of options.missingSidecarAssets) {
      issues.push({
        severity: 'error',
        code: 'MISSING_SIDECAR_IMAGE',
        stepId: missing.stepId,
        path: `$.steps`,
        message: `Sidecar image "${missing.src}" referenced by step "${missing.stepId}" was not found on disk.`,
      });
    }
  }

  let error = 0;
  let warning = 0;
  let info = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') error += 1;
    else if (issue.severity === 'warning') warning += 1;
    else info += 1;
  }

  return { issues, counts: { error, warning, info } };
}
