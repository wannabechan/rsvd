/**
 * Browser flags for the home phone-verify prompt.
 * sessionStorage: this tab just logged in (shown even inside the cooldown).
 * localStorage: last time the prompt was shown, per account.
 */

import { normalizeEmail } from "@/domain/auth";

const FRESH_LOGIN_KEY = "rsvd:phone-verify-prompt:fresh";
const SHOWN_KEY_PREFIX = "rsvd:phone-verify-prompt:shown:";

function shownKey(email: string): string {
  return `${SHOWN_KEY_PREFIX}${normalizeEmail(email)}`;
}

/** Call when a login just succeeded, before navigating home. */
export function markFreshPhoneVerifyPrompt(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.sessionStorage.setItem(FRESH_LOGIN_KEY, "1");
}

/** True when this tab logged in and the flag has not been consumed yet. */
export function peekFreshPhoneVerifyPrompt(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return window.sessionStorage.getItem(FRESH_LOGIN_KEY) === "1";
}

export function consumeFreshPhoneVerifyPrompt(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.sessionStorage.removeItem(FRESH_LOGIN_KEY);
}

export function readPhoneVerifyPromptShownAt(email: string): number | null {
  if (typeof window === "undefined" || !normalizeEmail(email)) {
    return null;
  }
  const raw = window.localStorage.getItem(shownKey(email));
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function markPhoneVerifyPromptShown(email: string, nowMs = Date.now()): void {
  if (typeof window === "undefined" || !normalizeEmail(email)) {
    return;
  }
  window.localStorage.setItem(shownKey(email), String(nowMs));
}
