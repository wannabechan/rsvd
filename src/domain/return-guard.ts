/**
 * Return guard — decided away from React/Next/storage so it stays portable
 * for the future native (Capacitor/WebView) shell.
 *
 * Rules (user-confirmed 2026-12-04):
 * - 1 hour+ away → back to the default home (`/space`), whatever page was open.
 * - Major info-edit page (store edit, profile info, hours/exception forms)
 *   + 5 minutes+ away → cancel that edit entry and land on the same
 *   destination the in-page 취소 button (or header leave) uses.
 * Navigation is silent (no toast/modal) — the user just lands elsewhere.
 */
export const RETURN_HOME_AFTER_MS = 60 * 60 * 1000;
export const EDIT_CANCEL_AFTER_MS = 5 * 60 * 1000;

/** localStorage key holding the last "user was looking at the app" instant. */
export const LAST_ACTIVE_STORAGE_KEY = "rsvd:last-active-at";

export type ReturnGuardDecision = "none" | "home" | "cancel-edit";

export function parseLastActiveAt(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function resolveReturnGuard(input: {
  now: number;
  lastActiveAt: number | null;
  /** Current page is already the default home (`/` or `/space`). */
  isHome: boolean;
  /** Current page is a major info-edit page (store edit forms). */
  isMajorEdit: boolean;
}): ReturnGuardDecision {
  const { now, lastActiveAt, isHome, isMajorEdit } = input;
  if (lastActiveAt == null || now < lastActiveAt) {
    return "none";
  }
  const awayMs = now - lastActiveAt;
  // Edit-cancel takes precedence: a long-away edit visit should land on its
  // cancel destination, not the home list.
  if (isMajorEdit && awayMs >= EDIT_CANCEL_AFTER_MS) {
    return "cancel-edit";
  }
  if (!isHome && awayMs >= RETURN_HOME_AFTER_MS) {
    return "home";
  }
  return "none";
}
