/**
 * Creates a sessionStorage-backed "selected store id" holder with an in-memory cache.
 * Each call returns an independent store bound to its own storage key.
 */

export type SessionSelectedSpaceStore = {
  get: () => string | null;
  set: (spaceId: string | null) => void;
  clear: () => void;
};

export function createSessionSelectedSpaceStore(
  storageKey: string,
): SessionSelectedSpaceStore {
  let memorySpaceId: string | null | undefined = undefined;

  function get(): string | null {
    if (memorySpaceId !== undefined) {
      return memorySpaceId;
    }
    if (typeof window === "undefined") {
      return null;
    }
    try {
      const raw = window.sessionStorage.getItem(storageKey)?.trim() ?? "";
      memorySpaceId = raw || null;
      return memorySpaceId;
    } catch {
      return null;
    }
  }

  function set(spaceId: string | null): void {
    const normalized = typeof spaceId === "string" ? spaceId.trim() || null : null;
    memorySpaceId = normalized;
    if (typeof window === "undefined") {
      return;
    }
    try {
      if (normalized) {
        window.sessionStorage.setItem(storageKey, normalized);
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore storage quota / privacy-mode errors.
    }
  }

  function clear(): void {
    set(null);
  }

  return { get, set, clear };
}
