/**
 * AI output and user chat are treated as UNTRUSTED text. We store plain text / restricted markdown (no raw HTML).
 * Clients must still render with HTML disabled (React text nodes, or a markdown renderer with `html: false`).
 */

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const DANGEROUS_BLOCKS = /<(script|style|iframe|object|embed|svg|math)\b[\s\S]*?<\/\1\s*>/gi;
const HTML_TAG = /<\/?[a-zA-Z!][^>]*>/g;
const BAD_SCHEME = '(?:javascript|data|vbscript)';

export function sanitizeText(input: string, maxLength?: number): string {
  let s = input.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '');
  s = s.replace(HTML_COMMENT, '').replace(DANGEROUS_BLOCKS, '');
  // Loop so nested constructs like "<<b>script>" cannot reassemble into a tag.
  for (let i = 0; i < 5; i++) {
    const next = s.replace(HTML_TAG, '');
    if (next === s) break;
    s = next;
  }
  // Neutralise dangerous URL schemes in markdown links/images and reference definitions.
  // Link destination may contain one level of balanced parentheses, e.g. javascript:alert(1)
  s = s.replace(new RegExp(`(\\]\\(\\s*)${BAD_SCHEME}:(?:[^()]|\\([^()]*\\))*\\)`, 'gi'), '$1#)');
  s = s.replace(new RegExp(`^(\\s*\\[[^\\]]+\\]:\\s*)${BAD_SCHEME}:\\S*`, 'gim'), '$1#');
  s = s.trim();
  return maxLength ? s.slice(0, maxLength) : s;
}

/** Applies sanitizeText to every string in a JSON-like structure. */
export function deepSanitize<T>(value: T): T {
  if (typeof value === 'string') return sanitizeText(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => deepSanitize(v)) as unknown as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, deepSanitize(v)])) as T;
  }
  return value;
}

/** Strips our own prompt delimiters from untrusted text so it cannot close/forge a prompt section. */
export function neutralisePromptDelimiters(s: string): string {
  return s.replace(/<\/?\s*(student_question|conversation_history|course_context|lesson_context|system)\b[^>]*>/gi, '');
}

/** Chat messages are plain text: strip control characters only (clients render as text, so "<b>" is harmless data). */
export function cleanChatText(input: string): string {
  return input.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
}
