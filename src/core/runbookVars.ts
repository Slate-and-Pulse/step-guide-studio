/**
 * Parameterized Runbooks ({{VAR}}) for Step Guide Studio Pro.
 *
 * Extracts {{VARIABLE}} placeholders from a master .stepguide template and
 * substitutes client/environment values cleanly without mutating the source guide.
 */

import {
  type StepAnnotation,
  type StepGuideV1,
  type StepItem,
  type StepWidget,
  canonicalizeStepGuide,
} from './schema.js';

const VAR_TOKEN_RE = /\{\{\s*([A-Za-z0-9_][A-Za-z0-9_.-]{0,47})\s*\}\}/g;
const VALID_VAR_KEY_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,47}$/;

function collectFromString(text: string | undefined, seen: Set<string>, out: string[]): void {
  if (!text) return;
  VAR_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = VAR_TOKEN_RE.exec(text)) !== null) {
    const key = match[1]?.trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
}

function collectFromWidget(widget: StepWidget, seen: Set<string>, out: string[]): void {
  switch (widget.type) {
    case 'attachment':
      collectFromString(widget.description, seen, out);
      break;
    case 'checklist':
      collectFromString(widget.heading, seen, out);
      for (const item of widget.items) collectFromString(item.text, seen, out);
      break;
    case 'templateText':
      collectFromString(widget.title, seen, out);
      collectFromString(widget.body, seen, out);
      break;
    case 'quiz':
      collectFromString(widget.question, seen, out);
      collectFromString(widget.explanation, seen, out);
      for (const opt of widget.options) collectFromString(opt.label, seen, out);
      break;
    case 'accordion':
      for (const item of widget.items) {
        collectFromString(item.title, seen, out);
        collectFromString(item.bodyMarkdown, seen, out);
      }
      break;
    case 'links':
      collectFromString(widget.heading, seen, out);
      for (const item of widget.items) collectFromString(item.label, seen, out);
      break;
  }
}

/**
 * Extracts unique {{VARIABLE}} placeholder names across a guide in deterministic first-seen order.
 */
export function extractRunbookVariables(guide: StepGuideV1): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  collectFromString(guide.title, seen, out);
  collectFromString(guide.subtitle, seen, out);
  collectFromString(guide.brand?.footerText, seen, out);
  collectFromString(guide.brand?.ctaLabel, seen, out);

  for (const step of guide.steps) {
    collectFromString(step.title, seen, out);
    collectFromString(step.bodyMarkdown, seen, out);
    collectFromString(step.callout?.text, seen, out);
    collectFromString(step.codeBlock?.caption, seen, out);
    collectFromString(step.codeBlock?.code, seen, out);

    for (const ann of step.annotations) {
      if (ann.type === 'hotspot') collectFromString(ann.label, seen, out);
      else if (ann.type === 'callout') collectFromString(ann.text, seen, out);
    }

    for (const choice of step.choices ?? []) {
      collectFromString(choice.label, seen, out);
    }

    for (const widget of step.widgets ?? []) {
      collectFromWidget(widget, seen, out);
    }
  }

  return out;
}

function replaceInString(
  text: string,
  lookup: Map<string, string>,
  ciLookup: Map<string, string>,
  substituted: Set<string>
): string {
  VAR_TOKEN_RE.lastIndex = 0;
  return text.replace(VAR_TOKEN_RE, (full, rawKey: string) => {
    const key = rawKey.trim();
    const exact = lookup.get(key);
    if (exact !== undefined && exact !== '') {
      substituted.add(key);
      return exact;
    }
    const ci = ciLookup.get(key.toLowerCase());
    if (ci !== undefined && ci !== '') {
      substituted.add(key);
      return ci;
    }
    return full;
  });
}

function replaceInOptional(
  text: string | undefined,
  lookup: Map<string, string>,
  ciLookup: Map<string, string>,
  substituted: Set<string>
): string | undefined {
  if (text === undefined) return undefined;
  return replaceInString(text, lookup, ciLookup, substituted);
}

function replaceInAnnotation(
  ann: StepAnnotation,
  lookup: Map<string, string>,
  ciLookup: Map<string, string>,
  substituted: Set<string>
): StepAnnotation {
  if (ann.type === 'hotspot' && ann.label) {
    return { ...ann, label: replaceInString(ann.label, lookup, ciLookup, substituted) };
  }
  if (ann.type === 'callout') {
    return { ...ann, text: replaceInString(ann.text, lookup, ciLookup, substituted) };
  }
  return ann;
}

function replaceInWidget(
  widget: StepWidget,
  lookup: Map<string, string>,
  ciLookup: Map<string, string>,
  substituted: Set<string>
): StepWidget {
  switch (widget.type) {
    case 'attachment':
      return widget.description
        ? { ...widget, description: replaceInString(widget.description, lookup, ciLookup, substituted) }
        : widget;
    case 'checklist':
      return {
        ...widget,
        heading: replaceInOptional(widget.heading, lookup, ciLookup, substituted),
        items: widget.items.map(it => ({
          ...it,
          text: replaceInString(it.text, lookup, ciLookup, substituted),
        })),
      };
    case 'templateText': {
      const nextBody = replaceInString(widget.body, lookup, ciLookup, substituted);
      const remaining = new Set<string>();
      const remList: string[] = [];
      collectFromString(nextBody, remaining, remList);
      return {
        ...widget,
        title: replaceInString(widget.title, lookup, ciLookup, substituted),
        body: nextBody,
        placeholders: remList.length > 0 ? remList : undefined,
      };
    }
    case 'quiz':
      return {
        ...widget,
        question: replaceInString(widget.question, lookup, ciLookup, substituted),
        explanation: replaceInOptional(widget.explanation, lookup, ciLookup, substituted),
        options: widget.options.map(opt => ({
          ...opt,
          label: replaceInString(opt.label, lookup, ciLookup, substituted),
        })),
      };
    case 'accordion':
      return {
        ...widget,
        items: widget.items.map(it => ({
          ...it,
          title: replaceInString(it.title, lookup, ciLookup, substituted),
          bodyMarkdown: replaceInString(it.bodyMarkdown, lookup, ciLookup, substituted),
        })),
      };
    case 'links':
      return {
        ...widget,
        heading: replaceInOptional(widget.heading, lookup, ciLookup, substituted),
        items: widget.items.map(it => ({
          ...it,
          label: replaceInString(it.label, lookup, ciLookup, substituted),
        })),
      };
  }
}

/**
 * Substitutes {{VARIABLE}} tokens across a guide without mutating the source template.
 * Unmatched or empty variables remain untouched as {{VARIABLE}}.
 */
export function applyRunbookVariables(
  guide: StepGuideV1,
  values: Readonly<Record<string, string>>
): { guide: StepGuideV1; substitutedNames: string[] } {
  const lookup = new Map<string, string>();
  const ciLookup = new Map<string, string>();
  for (const [k, v] of Object.entries(values)) {
    const cleanKey = k.trim();
    if (!cleanKey || typeof v !== 'string') continue;
    lookup.set(cleanKey, v);
    ciLookup.set(cleanKey.toLowerCase(), v);
  }

  if (lookup.size === 0) {
    return { guide, substitutedNames: [] };
  }

  const substituted = new Set<string>();

  const nextBrand = guide.brand
    ? {
        ...guide.brand,
        footerText: replaceInOptional(guide.brand.footerText, lookup, ciLookup, substituted),
        ctaLabel: replaceInOptional(guide.brand.ctaLabel, lookup, ciLookup, substituted),
      }
    : undefined;

  const nextSteps: StepItem[] = guide.steps.map(step => ({
    ...step,
    title: replaceInString(step.title, lookup, ciLookup, substituted),
    bodyMarkdown: replaceInOptional(step.bodyMarkdown, lookup, ciLookup, substituted),
    callout: step.callout
      ? { ...step.callout, text: replaceInString(step.callout.text, lookup, ciLookup, substituted) }
      : undefined,
    codeBlock: step.codeBlock
      ? {
          ...step.codeBlock,
          caption: replaceInOptional(step.codeBlock.caption, lookup, ciLookup, substituted),
          code: replaceInString(step.codeBlock.code, lookup, ciLookup, substituted),
        }
      : undefined,
    annotations: step.annotations.map(ann => replaceInAnnotation(ann, lookup, ciLookup, substituted)),
    choices: step.choices?.map(ch => ({
      ...ch,
      label: replaceInString(ch.label, lookup, ciLookup, substituted),
    })),
    widgets: step.widgets?.map(w => replaceInWidget(w, lookup, ciLookup, substituted)),
  }));

  const updated = canonicalizeStepGuide({
    ...guide,
    title: replaceInString(guide.title, lookup, ciLookup, substituted),
    subtitle: replaceInOptional(guide.subtitle, lookup, ciLookup, substituted),
    brand: nextBrand,
    steps: nextSteps,
  });

  return {
    guide: updated,
    substitutedNames: [...substituted].sort(),
  };
}

/**
 * Sanitizes a Brand Kit variables map (up to 50 key/value pairs).
 */
export function sanitizeRunbookVariablesMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 50) break;
    const key = k.trim();
    if (!VALID_VAR_KEY_RE.test(key)) continue;
    if (typeof v !== 'string') continue;
    const val = v.trim().slice(0, 500);
    if (!val) continue;
    clean[key] = val;
    count += 1;
  }
  return clean;
}

/**
 * Parses CLI `--var KEY=VALUE` flags or multiline `KEY=VALUE` text input into a variable map.
 */
export function parseKeyValueVariables(entries: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of entries) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (!VALID_VAR_KEY_RE.test(key) || !val) continue;
    out[key] = val.slice(0, 500);
  }
  return out;
}

export function formatVariablesToLines(vars: Readonly<Record<string, string>> | undefined): string {
  if (!vars) return '';
  return Object.entries(vars)
    .filter(([k, v]) => k.trim() && v.trim())
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}
