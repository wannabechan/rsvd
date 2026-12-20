/**
 * Shared request body normalizers for admin/owner space create & update routes.
 */

import { isStoredSpaceImageUrl } from "@/lib/space-image-store";

/** Persist only our stored gallery URLs; keep a previously saved legacy URL. */
export function asStoredSpaceImageUrl(
  value: unknown,
  previous = "",
): string {
  const url = typeof value === "string" ? value.trim() : "";
  if (!url) {
    return "";
  }
  if (isStoredSpaceImageUrl(url)) {
    return url;
  }
  return url === previous.trim() ? url : "";
}

export function asStoredSpaceImageUrlArray(
  value: unknown,
  previous: readonly string[] = [],
): string[] {
  const previousSet = new Set(previous.map((item) => item.trim()).filter(Boolean));
  return asTrimmedStringArray(value).filter(
    (url) => isStoredSpaceImageUrl(url) || previousSet.has(url),
  );
}

export function asTrimmedStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Preserve newlines and blank lines as one text blob. */
export function asNoticeText(value: unknown): string {
  if (typeof value === "string") {
    return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  }
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string")
      .join("\n")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");
  }
  return "";
}

export function asNonNegInt(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) {
    return fallback;
  }
  return Math.floor(n);
}

export function incompleteSpaceErrorMessage(error: unknown): string | null {
  if (!(error instanceof Error)) {
    return null;
  }
  if (!error.message.startsWith("incomplete:")) {
    return null;
  }
  return (
    error.message.slice("incomplete:".length) || "필수 항목을 입력해 주세요."
  );
}
