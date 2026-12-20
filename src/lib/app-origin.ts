/**
 * Public origin of this deployment (QR codes, OAuth redirects).
 * Prefer NEXT_PUBLIC_APP_URL; otherwise derive it from the request headers.
 */
export function getAppOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    return "https://www.rsvd.at";
  }

  const host = request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? "http";
  if (!host) {
    throw new Error("Cannot resolve app origin. Set NEXT_PUBLIC_APP_URL.");
  }
  return `${proto}://${host}`;
}
