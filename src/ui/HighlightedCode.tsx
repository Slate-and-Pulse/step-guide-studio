import type { JSX } from 'preact';
import { tokenizeCode } from '../core/syntaxHighlight.js';

export function HighlightedCode({
  code,
  language,
}: {
  code: string;
  language?: string;
}): JSX.Element {
  const tokens = tokenizeCode(code, language);
  return (
    <code class={language ? `sg-lang-${language.trim().toLowerCase()}` : undefined}>
      {tokens.map((tok, idx) =>
        tok.kind === 'plain' ? (
          tok.text
        ) : (
          <span key={idx} class={`sg-tok sg-tok-${tok.kind}`}>
            {tok.text}
          </span>
        )
      )}
    </code>
  );
}
