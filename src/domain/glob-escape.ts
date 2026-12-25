/**
 * Escape glob metacharacters so user input cannot widen a MATCH pattern.
 * Keep free of React/Next/DOM.
 */

export function escapeGlobPattern(value: string): string {
  return value.replace(/[\\*?[\]]/g, "\\$&");
}
