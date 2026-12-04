/**
 * Post-login navigation intent (web + future native webview).
 * Stored in sessionStorage so login can avoid blocking searchParams prerender.
 */

const STORAGE_KEY = "rsvd:auth-intent";

export type AuthIntent =
  | { type: "path"; path: string }
  | { type: "open-chat"; spaceId: string; spaceName: string };

export function saveAuthIntent(intent: AuthIntent): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(intent));
  } catch {
    // Storage can be blocked in webviews; losing the intent must not
    // break the caller (e.g. leave the QR landing on a loading screen).
  }
}

export function consumeAuthIntent(): AuthIntent | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    window.sessionStorage.removeItem(STORAGE_KEY);

    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as AuthIntent;
  } catch {
    return null;
  }
}
