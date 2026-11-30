/**
 * Browser adapter for reservation-chat thread persistence (localStorage).
 * Swappable later for a server/Redis-backed API without changing domain rules.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  isReservationChatThreadExpired,
  reviveReservationChatThread,
  serializeReservationChatThread,
  type ReservationChatThreadState,
} from "@/domain/reservation-chat-persistence";

const STORAGE_PREFIX = "rsvd:reservation-chat:";

function storageKey(email: string, spaceId: string): string {
  return `${STORAGE_PREFIX}${normalizeEmail(email)}:${spaceId}`;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function readReservationChatThread(
  email: string,
  spaceId: string,
  now: Date = new Date(),
): ReservationChatThreadState | null {
  const key = storageKey(email, spaceId);
  const thread = reviveReservationChatThread(readJson<unknown>(key, null));
  if (!thread) {
    return null;
  }
  if (isReservationChatThreadExpired(thread, now)) {
    window.localStorage.removeItem(key);
    return null;
  }
  return thread;
}

export function writeReservationChatThread(
  email: string,
  thread: ReservationChatThreadState,
) {
  writeJson(
    storageKey(email, thread.spaceId),
    serializeReservationChatThread({
      ...thread,
      lastActivityAt: new Date(),
    }),
  );
}

/** Drop all cached reservation-chat threads (e.g. on logout). */
export function clearAllReservationChatThreads() {
  if (typeof window === "undefined") {
    return;
  }
  const keys: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key?.startsWith(STORAGE_PREFIX)) {
      keys.push(key);
    }
  }
  for (const key of keys) {
    window.localStorage.removeItem(key);
  }
}

/** Drop threads for one user (logout of a specific account). */
export function clearReservationChatThreadsForEmail(email: string) {
  if (typeof window === "undefined") {
    return;
  }
  const prefix = `${STORAGE_PREFIX}${normalizeEmail(email)}:`;
  const keys: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key?.startsWith(prefix)) {
      keys.push(key);
    }
  }
  for (const key of keys) {
    window.localStorage.removeItem(key);
  }
}
