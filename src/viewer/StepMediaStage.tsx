import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  type AnnotationColor,
  COORD_MAX,
  type FrameStyle,
  type StepItem,
} from '../core/schema.js';
import {
  ANNOTATION_COLOR_PRESETS,
  annotationMarkerId,
  getContrastTextColor,
  isHexColor,
  resolveAnnotationColor,
} from '../core/themes.js';
import { sanitizeSvgMarkup } from '../core/validate.js';
import { HighlightedCode } from '../ui/HighlightedCode.js';
import { IconExpand } from '../ui/Icons.js';
import type { CopyCodeHandler } from '../ui/SafeMarkdownView.js';

export interface StepMediaStageProps {
  step: StepItem;
  stepNumber: number;
  frameStyle: FrameStyle;
  interactive: boolean;
  nudgeHotspot?: boolean;
  onHotspotClick?: (stepIndexAdvance: boolean) => void;
  onStageBackgroundClick?: () => void;
  onCopyCode?: CopyCodeHandler;
  onOpenLightbox?: (step: StepItem, stepNumber: number) => void;
  inLightbox?: boolean;
}

function colorToken(color?: AnnotationColor): string {
  return resolveAnnotationColor(color);
}

function hotspotColorVars(color?: AnnotationColor): Record<string, string> {
  if (!color) return {};
  const resolved = resolveAnnotationColor(color);
  const contrast = isHexColor(color)
    ? getContrastTextColor(color)
    : color === 'accent'
      ? 'var(--sg-accent-contrast)'
      : color === 'green'
        ? 'var(--sg-green-contrast)'
        : '#ffffff';
  return {
    '--sg-hotspot': resolved,
    '--sg-hotspot-contrast': contrast,
  };
}

function pct(permille: number): string {
  return `${(permille / COORD_MAX) * 100}%`;
}

function renderFrameChrome(
  frameStyle: FrameStyle,
  title: string,
  url?: string,
  zoomBtn?: JSX.Element | null
): JSX.Element | null {
  if (frameStyle === 'none' || frameStyle === 'minimal') return null;
  return (
    <div class="sg-frame-chrome">
      <div class="sg-frame-dots" aria-hidden="true">
        <span class="sg-dot sg-dot-red" />
        <span class="sg-dot sg-dot-amber" />
        <span class="sg-dot sg-dot-green" />
      </div>
      {frameStyle === 'browser' ? (
        <div class="sg-frame-url" aria-hidden="true">{url || title}</div>
      ) : (
        <div class="sg-frame-title" aria-hidden="true">{title}</div>
      )}
      {zoomBtn}
    </div>
  );
}

export function StepMediaStage({
  step,
  stepNumber,
  frameStyle,
  interactive,
  nudgeHotspot,
  onHotspotClick,
  onStageBackgroundClick,
  onCopyCode,
  onOpenLightbox,
  inLightbox = false,
}: StepMediaStageProps): JSX.Element | null {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    setCopied(false);
  }, [step.id]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== undefined) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const zoomActionButton =
    !inLightbox && onOpenLightbox ? (
      <button
        type="button"
        class={
          frameStyle === 'browser' || frameStyle === 'window'
            ? 'sg-frame-zoom-btn'
            : 'sg-stage-zoom-float'
        }
        aria-label={`Zoom step ${stepNumber} image`}
        title="Inspect full-size screenshot"
        onClick={e => {
          e.stopPropagation();
          onOpenLightbox(step, stepNumber);
        }}
      >
        <IconExpand size={13} />
        <span>Zoom</span>
      </button>
    ) : null;

  if (step.kind === 'code' && step.codeBlock) {
    const handleCopy = async () => {
      if (!onCopyCode) return;
      const result = await onCopyCode(step.codeBlock!.code);
      if (result === false) return;
      setCopied(true);
      if (copyTimerRef.current !== undefined) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    };

    return (
      <div class="sg-stage-card sg-stage-code">
        <div class="sg-code-header">
          <span class="sg-code-lang">{step.codeBlock.language}</span>
          {step.codeBlock.caption ? (
            <span class="sg-code-caption">{step.codeBlock.caption}</span>
          ) : null}
          {onCopyCode ? (
            <button
              type="button"
              class="sg-btn sg-btn-ghost sg-btn-xs"
              onClick={handleCopy}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          ) : null}
        </div>
        <pre class="sg-code-pre">
          <HighlightedCode code={step.codeBlock.code} language={step.codeBlock.language} />
        </pre>
      </div>
    );
  }

  if (step.kind === 'diagram' && step.diagramSvg) {
    // Double defense-in-depth: sanitize SVG and render via non-scriptable <img> data URI
    const safeSvg = sanitizeSvgMarkup(step.diagramSvg).svg;
    const svgUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
    const hasChrome = frameStyle === 'browser' || frameStyle === 'window';
    return (
      <figure class={`sg-frame sg-frame-${frameStyle} sg-stage-diagram`}>
        {renderFrameChrome(frameStyle, step.title, step.metadata?.url, hasChrome ? zoomActionButton : null)}
        <div class="sg-diagram-body">
          {!hasChrome ? zoomActionButton : null}
          <img src={svgUri} alt={step.title} class="sg-diagram-img" />
        </div>
      </figure>
    );
  }

  if (!step.media) {
    return null;
  }

  const highlights = step.annotations.filter(a => a.type === 'highlight');
  const arrows = step.annotations.filter(a => a.type === 'arrow');
  const callouts = step.annotations.filter(a => a.type === 'callout');
  const hotspots = step.annotations.filter(a => a.type === 'hotspot');
  const zoomLoupes = step.annotations.filter(a => a.type === 'zoomLoupe');
  const fallbackRedactions = step.media.redactionsBaked
    ? []
    : step.annotations.filter(a => a.type === 'redaction');

  const mediaW = step.media.width;
  const mediaH = step.media.height;
  const minDim = Math.min(mediaW, mediaH);
  const sx = (v: number): number => (v / COORD_MAX) * mediaW;
  const sy = (v: number): number => (v / COORD_MAX) * mediaH;
  const hlStroke = Math.max(2, minDim * 0.0045);
  const arrowStroke = Math.max(2.5, minDim * 0.0055);
  const rectRx = Math.max(4, minDim * 0.009);
  const escapedBgSrc = step.media.src.replace(/["\\]/g, '\\$&');
  const hasChrome = frameStyle === 'browser' || frameStyle === 'window';
  const multiHotspotClass = hotspots.length > 1 ? ' sg-stage-multi-hotspot' : '';
  const markerPrefix = inLightbox ? `sg-lb-arrow-${step.id}` : `sg-arrowhead-${step.id}`;
  const arrowMarkerColors: AnnotationColor[] = Array.from(
    new Set<AnnotationColor>([
      ...ANNOTATION_COLOR_PRESETS,
      ...arrows.map(a => a.color ?? 'accent'),
    ])
  );

  const displayScale =
    !inLightbox &&
    typeof step.media.displayScale === 'number' &&
    step.media.displayScale >= 25 &&
    step.media.displayScale < 100
      ? Math.round(step.media.displayScale)
      : undefined;
  const frameScaleStyle: JSX.CSSProperties | undefined = displayScale
    ? { width: `${displayScale}%`, maxWidth: `${displayScale}%`, marginInline: 'auto' }
    : undefined;

  return (
    <figure
      class={`sg-frame sg-frame-${frameStyle}${displayScale ? ' sg-frame-scaled' : ''}`}
      style={frameScaleStyle}
    >
      {renderFrameChrome(frameStyle, step.title, step.metadata?.url, hasChrome ? zoomActionButton : null)}
      <div
        class={`sg-media-stage${multiHotspotClass}`}
        style={{ aspectRatio: `${mediaW} / ${mediaH}` }}
        onClick={
          interactive && onStageBackgroundClick
            ? () => onStageBackgroundClick()
            : undefined
        }
      >
        {!hasChrome ? zoomActionButton : null}
        <img
          src={step.media.src}
          alt={step.media.alt}
          width={mediaW}
          height={mediaH}
          class="sg-stage-img"
          draggable={false}
        />

        {/* Vector annotation layer (highlights, arrows, defensive redaction mask) */}
        <svg
          class="sg-overlay-svg"
          viewBox={`0 0 ${mediaW} ${mediaH}`}
          aria-hidden="true"
        >
          <defs>
            {arrowMarkerColors.map(c => (
              <marker
                key={annotationMarkerId(c)}
                id={`${markerPrefix}-${annotationMarkerId(c)}`}
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="4"
                orient="auto"
              >
                <path d="M0,1 L7,4 L0,7 Z" fill={colorToken(c)} />
              </marker>
            ))}
          </defs>

          {fallbackRedactions.map(red => (
            <rect
              key={red.id}
              x={sx(red.x)}
              y={sy(red.y)}
              width={sx(red.w)}
              height={sy(red.h)}
              rx={rectRx * 0.75}
              fill="#181e29"
              fill-opacity="0.98"
            />
          ))}

          {highlights.map(hl => (
            <g key={hl.id}>
              {/* Contrast halo understroke keeps highlights crisp on bright or dark UI */}
              <rect
                x={sx(hl.x)}
                y={sy(hl.y)}
                width={sx(hl.w)}
                height={sy(hl.h)}
                rx={rectRx}
                fill="none"
                stroke="rgba(255, 255, 255, 0.78)"
                stroke-width={hlStroke * 1.8}
              />
              <rect
                x={sx(hl.x)}
                y={sy(hl.y)}
                width={sx(hl.w)}
                height={sy(hl.h)}
                rx={rectRx}
                fill={colorToken(hl.color)}
                fill-opacity="0.12"
                stroke={colorToken(hl.color)}
                stroke-width={hlStroke}
              />
            </g>
          ))}

          {arrows.map(ar => {
            const colorKey = ar.color ?? 'accent';
            return (
              <g key={ar.id}>
                <line
                  x1={sx(ar.x1)}
                  y1={sy(ar.y1)}
                  x2={sx(ar.x2)}
                  y2={sy(ar.y2)}
                  stroke="rgba(255, 255, 255, 0.75)"
                  stroke-width={arrowStroke * 1.8}
                  stroke-linecap="round"
                />
                <line
                  x1={sx(ar.x1)}
                  y1={sy(ar.y1)}
                  x2={sx(ar.x2)}
                  y2={sy(ar.y2)}
                  stroke={colorToken(colorKey)}
                  stroke-width={arrowStroke}
                  stroke-linecap="round"
                  marker-end={`url(#${markerPrefix}-${annotationMarkerId(colorKey)})`}
                />
              </g>
            );
          })}
        </svg>

        {/* Zoom loupe magnified insets */}
        {zoomLoupes.map(zl => {
          const safeW = Math.max(1, zl.w);
          const safeH = Math.max(1, zl.h);
          const zoom = Math.max(1.1, zl.zoomFactor);
          const scaleX = (zoom * COORD_MAX) / safeW;
          const scaleY = (zoom * COORD_MAX) / safeH;
          const cx = (zl.x + safeW / 2) / COORD_MAX;
          const cy = (zl.y + safeH / 2) / COORD_MAX;
          const posX =
            scaleX > 1 ? Math.max(0, Math.min(100, ((cx * scaleX - 0.5) / (scaleX - 1)) * 100)) : 50;
          const posY =
            scaleY > 1 ? Math.max(0, Math.min(100, ((cy * scaleY - 0.5) / (scaleY - 1)) * 100)) : 50;
          return (
            <div
              key={zl.id}
              class="sg-zoom-loupe"
              aria-hidden="true"
              style={{
                left: pct(zl.x),
                top: pct(zl.y),
                width: pct(zl.w),
                height: pct(zl.h),
                backgroundImage: `url("${escapedBgSrc}")`,
                backgroundSize: `${scaleX * 100}% ${scaleY * 100}%`,
                backgroundPosition: `${posX}% ${posY}%`,
              }}
            >
              <span class="sg-zoom-badge">{zl.zoomFactor}x</span>
            </div>
          );
        })}

        {/* Callout badges */}
        {callouts.map(co => {
          const coClass = [
            'sg-callout-badge',
            co.x < 1800 ? 'sg-callout-left' : co.x > 8200 ? 'sg-callout-right' : '',
            co.y < 1400 ? 'sg-callout-top' : co.y > 8600 ? 'sg-callout-bottom' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div
              key={co.id}
              class={coClass}
              style={{
                left: pct(co.x),
                top: pct(co.y),
                ...(co.color ? { borderColor: colorToken(co.color) } : {}),
              }}
            >
              {co.text}
            </div>
          );
        })}

        {/* Hotspots: native interactive <button> in Tour Mode, numbered static badge in Guide Mode */}
        {hotspots.map(hs => {
          const badge = hs.stepBadge || String(stepNumber);
          const nearTop = hs.y < 1600;
          const nearRight = hs.x > 7400;
          const nearLeft = hs.x < 2200;
          const tipClass = [
            'sg-hotspot-tip',
            nearTop ? 'sg-tip-below' : 'sg-tip-above',
            nearRight ? 'sg-tip-right' : nearLeft ? 'sg-tip-left' : 'sg-tip-center',
            nudgeHotspot ? 'sg-tip-visible' : '',
          ]
            .filter(Boolean)
            .join(' ');

          if (interactive) {
            return (
              <div
                key={hs.id}
                class="sg-hotspot-anchor"
                style={{
                  left: pct(hs.x),
                  top: pct(hs.y),
                  ...hotspotColorVars(hs.color),
                }}
              >
                <button
                  type="button"
                  class={nudgeHotspot ? 'sg-hotspot-btn sg-hotspot-nudge' : 'sg-hotspot-btn'}
                  aria-label={
                    hs.label
                      ? `Step ${stepNumber}: ${hs.label}`
                      : `Click hotspot for step ${stepNumber}: ${step.title}`
                  }
                  onClick={e => {
                    e.stopPropagation();
                    onHotspotClick?.(hs.advanceOnClick);
                  }}
                >
                  <span class="sg-hotspot-ring" aria-hidden="true" />
                  <span class="sg-hotspot-core">{badge}</span>
                </button>
                {hs.label ? <span class={tipClass}>{hs.label}</span> : null}
              </div>
            );
          }

          return (
            <div
              key={hs.id}
              class="sg-hotspot-anchor"
              style={{
                left: pct(hs.x),
                top: pct(hs.y),
                ...hotspotColorVars(hs.color),
              }}
              aria-hidden="true"
            >
              <span class="sg-hotspot-static">{badge}</span>
              {hs.label ? <span class={`${tipClass} sg-tip-static`}>{hs.label}</span> : null}
            </div>
          );
        })}
      </div>
    </figure>
  );
}
