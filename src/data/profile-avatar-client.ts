/**
 * Browser adapter for live profile avatar URL lookup.
 */

import { normalizeEmail } from "@/domain/auth";

/** Current avatar public paths keyed by normalized email (empty string = none). */
export async function fetchProfileAvatarUrls(
  emails: readonly string[],
  options?: { signal?: AbortSignal },
): Promise<Record<string, string>> {
  const unique = [
    ...new Set(
      emails
        .map((email) => normalizeEmail(email))
        .filter((email) => email.includes("@")),
    ),
  ];
  if (unique.length === 0) {
    return {};
  }

  try {
    const params = new URLSearchParams();
    for (const email of unique) {
      params.append("e", email);
    }
    const response = await fetch(`/api/profile/avatar-urls?${params}`, {
      credentials: "same-origin",
      cache: "no-store",
      signal: options?.signal,
    });
    const data = (await response.json()) as {
      ok?: boolean;
      urls?: Record<string, string>;
    };
    if (!response.ok || !data.ok || !data.urls || typeof data.urls !== "object") {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [email, url] of Object.entries(data.urls)) {
      out[normalizeEmail(email)] =
        typeof url === "string" && url.trim() ? url.trim() : "";
    }
    return out;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return {};
    }
    return {};
  }
}
