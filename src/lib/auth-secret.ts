/**
 * Shared HMAC secret for session + OTP cookies.
 * Prefer dedicated AUTH_SECRET; OAuth client secret is a legacy fallback only.
 */

let warnedFallback = false;

export function getAuthSecret(): string {
  const dedicated = process.env.AUTH_SECRET?.trim();
  if (dedicated) {
    return dedicated;
  }

  const fallback = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (fallback) {
    if (!warnedFallback) {
      warnedFallback = true;
      console.warn(
        "[rsvd] AUTH_SECRET is unset; falling back to GOOGLE_CLIENT_SECRET for cookie signing. Set a dedicated AUTH_SECRET.",
      );
    }
    return fallback;
  }

  throw new Error(
    "Missing AUTH_SECRET (or GOOGLE_CLIENT_SECRET) for cookie signing",
  );
}
