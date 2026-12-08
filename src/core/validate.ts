import {
  type AnnotationColor,
  type CalloutTone,
  COORD_MAX,
  type FrameStyle,
  type GuideBrand,
  type GuideThemeId,
  type MediaMimeType,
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
  type ViewMode,
  canonicalizeStepGuide,
  clampCoord,
  clampDimension,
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
        case 'hotspot':
          return `hotspot(${ann.x},${ann.y}${ann.label ? `:"${ann.label}"` : ''})`;
        case 'highlight':
          return `highlight(${ann.x},${ann.y},${ann.w}x${ann.h})`;
        case 'arrow':
          return `arrow(${ann.x1},${ann.y1}->${ann.x2},${ann.y2})`;
        case 'callout':
          return `callout(${ann.x},${ann.y}:"${ann.text.slice(0, 48)}")`;
        case 'redaction':
          return `redaction[${ann.mode}](${ann.x},${ann.y},${ann.w}x${ann.h})`;
        case 'zoomLoupe':
          return `zoomLoupe[${ann.zoomFactor}x](${ann.x},${ann.y},${ann.w}x${ann.h})`;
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
