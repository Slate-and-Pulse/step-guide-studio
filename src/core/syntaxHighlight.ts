/**
 * Compact, zero-dependency, CSP-safe syntax tokenizer for Step Guide Studio.
 * Produces typed plain-text tokens rendered via Preact spans (never innerHTML).
 */

export type SyntaxTokenKind =
  | 'plain'
  | 'comment'
  | 'string'
  | 'keyword'
  | 'number'
  | 'var'
  | 'flag'
  | 'key'
  | 'diff-add'
  | 'diff-del'
  | 'diff-hunk'
  | 'diff-meta';

export interface SyntaxToken {
  kind: SyntaxTokenKind;
  text: string;
}

const BASH_KEYWORDS = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'while', 'case', 'esac',
  'function', 'return', 'export', 'local', 'readonly', 'set', 'unset', 'exit', 'true', 'false',
  'echo', 'printf', 'sudo', 'cd', 'pwd', 'ls', 'mkdir', 'rm', 'cp', 'mv', 'cat', 'grep', 'sed',
  'awk', 'chmod', 'chown', 'curl', 'wget', 'git', 'npm', 'npx', 'pnpm', 'node', 'python3',
  'python', 'pip', 'docker', 'kubectl', 'mise', 'ssh', 'code', 'stepguide',
]);

const CODE_KEYWORDS = new Set([
  'import', 'export', 'from', 'default', 'as', 'const', 'let', 'var', 'function', 'return',
  'async', 'await', 'if', 'else', 'for', 'of', 'in', 'while', 'switch', 'case', 'break',
  'continue', 'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements',
  'interface', 'type', 'enum', 'public', 'private', 'readonly', 'true', 'false', 'null',
  'undefined', 'void', 'typeof', 'instanceof', 'def', 'elif', 'pass', 'lambda', 'with',
  'yield', 'None', 'True', 'False', 'and', 'or', 'not', 'func', 'package', 'struct', 'go',
  'defer', 'fn', 'pub', 'mut', 'match', 'impl', 'use', 'mod', 'SELECT', 'FROM', 'WHERE',
  'INSERT', 'INTO', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'JOIN', 'LEFT', 'RIGHT',
  'INNER', 'ON', 'ORDER', 'BY', 'GROUP', 'LIMIT', 'AND', 'OR', 'NOT', 'AS', 'VALUES',
]);

function normalizeLang(language?: string): string {
  const raw = (language ?? '').trim().toLowerCase();
  if (raw === 'sh' || raw === 'shell' || raw === 'zsh' || raw === 'console' || raw === 'terminal') {
    return 'bash';
  }
  if (raw === 'patch') return 'diff';
  if (raw === 'yml') return 'yaml';
  if (raw === 'py') return 'python';
  if (raw === 'js' || raw === 'jsx' || raw === 'mjs' || raw === 'cjs') return 'javascript';
  if (raw === 'ts' || raw === 'tsx') return 'typescript';
  if (raw === 'xml' || raw === 'svg') return 'html';
  return raw;
}

function tokenizeDiff(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const suffix = i < lines.length - 1 ? '\n' : '';
    let kind: SyntaxTokenKind = 'plain';
    if (
      line.startsWith('+++') ||
      line.startsWith('---') ||
      line.startsWith('diff ') ||
      line.startsWith('index ')
    ) {
      kind = 'diff-meta';
    } else if (line.startsWith('@@')) {
      kind = 'diff-hunk';
    } else if (line.startsWith('+')) {
      kind = 'diff-add';
    } else if (line.startsWith('-')) {
      kind = 'diff-del';
    }
    tokens.push({ kind, text: `${line}${suffix}` });
  }
  return tokens;
}

function tokenizeYaml(code: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const suffix = i < lines.length - 1 ? '\n' : '';
    if (/^\s*#/.test(line)) {
      tokens.push({ kind: 'comment', text: `${line}${suffix}` });
      continue;
    }
    const kv = /^(\s*-?\s*)([A-Za-z0-9_.-]+)(\s*:\s*)(.*)$/.exec(line);
    if (kv) {
      if (kv[1]) tokens.push({ kind: 'plain', text: kv[1] });
      tokens.push({ kind: 'key', text: kv[2]! });
      tokens.push({ kind: 'plain', text: kv[3]! });
      const rest = kv[4] ?? '';
      if (rest) {
        if (/^(true|false|null|~)$/i.test(rest.trim())) {
          tokens.push({ kind: 'keyword', text: `${rest}${suffix}` });
        } else if (/^-?\d+(\.\d+)?$/.test(rest.trim())) {
          tokens.push({ kind: 'number', text: `${rest}${suffix}` });
        } else if (/^['"]/.test(rest.trim())) {
          tokens.push({ kind: 'string', text: `${rest}${suffix}` });
        } else {
          tokens.push({ kind: 'plain', text: `${rest}${suffix}` });
        }
      } else if (suffix) {
        tokens.push({ kind: 'plain', text: suffix });
      }
      continue;
    }
    tokens.push({ kind: 'plain', text: `${line}${suffix}` });
  }
  return tokens;
}

function tokenizeRegex(
  code: string,
  pattern: RegExp,
  classify: (match: RegExpExecArray) => SyntaxTokenKind
): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  pattern.lastIndex = 0;

  while ((match = pattern.exec(code)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'plain', text: code.slice(lastIndex, match.index) });
    }
    tokens.push({ kind: classify(match), text: match[0] });
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < code.length) {
    tokens.push({ kind: 'plain', text: code.slice(lastIndex) });
  }
  return tokens;
}

export function tokenizeCode(code: string, language?: string): SyntaxToken[] {
  if (!code) return [];
  const lang = normalizeLang(language);

  if (lang === 'diff') {
    return tokenizeDiff(code);
  }

  if (lang === 'yaml') {
    return tokenizeYaml(code);
  }

  if (lang === 'json' || lang === 'jsonc') {
    const re =
      /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|\b(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/g;
    return tokenizeRegex(code, re, m => {
      if (m[1]) return 'comment';
      if (m[2]) return 'key';
      if (m[3]) return 'string';
      if (m[4]) return 'keyword';
      return 'number';
    });
  }

  if (lang === 'bash') {
    const re =
      /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|\$[0-9@*#?$])|((?:^|(?<=\s))--?[A-Za-z0-9][A-Za-z0-9_-]*)|\b([A-Za-z_][A-Za-z0-9_-]*)\b/gm;
    return tokenizeRegex(code, re, m => {
      if (m[1]) return 'comment';
      if (m[2]) return 'string';
      if (m[3]) return 'var';
      if (m[4]) return 'flag';
      if (m[5] && BASH_KEYWORDS.has(m[5])) return 'keyword';
      return 'plain';
    });
  }

  if (lang === 'html') {
    const re = /(<!--[\s\S]*?-->)|(<\/?[A-Za-z][A-Za-z0-9-]*|\/?>)|("(?:\\.|[^"\\])*"|'[^']*')|\b([A-Za-z-]+)(?==)/g;
    return tokenizeRegex(code, re, m => {
      if (m[1]) return 'comment';
      if (m[2]) return 'keyword';
      if (m[3]) return 'string';
      return 'key';
    });
  }

  if (lang === 'css') {
    const re = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'[^']*')|(--[A-Za-z0-9_-]+)|([A-Za-z-]+)(?=\s*:)|(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|ms|s|deg)?\b)/g;
    return tokenizeRegex(code, re, m => {
      if (m[1]) return 'comment';
      if (m[2]) return 'string';
      if (m[3]) return 'var';
      if (m[4]) return 'key';
      return 'number';
    });
  }

  if (lang === 'text' || lang === 'plain' || lang === 'txt') {
    return [{ kind: 'plain', text: code }];
  }

  // General programming languages (TS/JS/Python/Go/Rust/SQL)
  const re =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|--[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/g;
  return tokenizeRegex(code, re, m => {
    if (m[1]) return 'comment';
    if (m[2]) return 'string';
    if (m[3]) return 'number';
    if (m[4] && (CODE_KEYWORDS.has(m[4]) || CODE_KEYWORDS.has(m[4].toUpperCase()))) {
      return 'keyword';
    }
    return 'plain';
  });
}
