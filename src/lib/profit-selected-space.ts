"use client";

const STORAGE_KEY = "rsvd:profit:selected-space-id";

let memorySpaceId: string | null | undefined = undefined;

export function getProfitSelectedSpaceId(): string | null {
  if (memorySpaceId !== undefined) {
    return memorySpaceId;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)?.trim() ?? "";
    memorySpaceId = raw || null;
    return memorySpaceId;
  } catch {
    return null;
  }
}

export function setProfitSelectedSpaceId(spaceId: string | null): void {
  const normalized = typeof spaceId === "string" ? spaceId.trim() || null : null;
  memorySpaceId = normalized;
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (normalized) {
      window.sessionStorage.setItem(STORAGE_KEY, normalized);
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota/privacy errors.
  }
}

export function clearProfitSelectedSpaceId(): void {
  setProfitSelectedSpaceId(null);
}
