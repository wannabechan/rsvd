/**
 * Browser adapter for reservation-chat thread persistence (localStorage).
 * Submitted chats are owned by Redis — local cache must never re-upload.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  isReservationChatThreadExpired,
  reviveReservationChatThread,
  serializeReservationChatThread,
  type ReservationChatThreadState,
} from "@/domain/reservation-chat-persistence";

const STORAGE_PREFIX = "rsvd:reservation-chat:";
/** Keep in lockstep with `RESERVATION_CHAT_WIPE_KEY` version suffix in the store. */
const CLIENT_WIPE_VERSION = "v2026-12-01b";
const CLIENT_WIPE_FLAG_PREFIX = "rsvd:reservation-chat-client-wipe:";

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

function listStorageKeys(prefix: string): string[] {
  if (typeof window === "undefined") {
    return [];
  }
  const keys: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key?.startsWith(prefix)) {
      keys.push(key);
    }
  }
  return keys;
}

function isIdleEmptyThread(thread: ReservationChatThreadState): boolean {
  return (
    thread.messages.length === 0 &&
    !thread.isReservationActive &&
    !thread.requestSubmitted
  );
}

/**
 * One-shot: drop every cached reservation-chat thread after a server wipe
 * version bump so desktop remnants cannot reappear or re-seed Redis.
 */
export function ensureReservationChatClientWipeOnce() {
  if (typeof window === "undefined") {
    return;
  }
  const flagKey = `${CLIENT_WIPE_FLAG_PREFIX}${CLIENT_WIPE_VERSION}`;
  if (window.localStorage.getItem(flagKey)) {
    return;
  }
  clearAllReservationChatThreads();
  for (const key of listStorageKeys(CLIENT_WIPE_FLAG_PREFIX)) {
    window.localStorage.removeItem(key);
  }
  window.localStorage.setItem(flagKey, new Date().toISOString());
}

export function readReservationChatThread(
  email: string,
  spaceId: string,
  now: Date = new Date(),
): ReservationChatThreadState | null {
  ensureReservationChatClientWipeOnce();
  const key = storageKey(email, spaceId);
  const thread = reviveReservationChatThread(readJson<unknown>(key, null));
  if (!thread) {
    return null;
  }
  if (isReservationChatThreadExpired(thread, now) || isIdleEmptyThread(thread)) {
    window.localStorage.removeItem(key);
    return null;
  }
  // Submitted / decided threads belong on Redis — never revive orphans locally.
  if (thread.requestSubmitted || thread.ownerDecision) {
    window.localStorage.removeItem(key);
    return null;
  }
  return thread;
}

export function writeReservationChatThread(
  email: string,
  thread: ReservationChatThreadState,
) {
  ensureReservationChatClientWipeOnce();
  const key = storageKey(email, thread.spaceId);
  if (typeof window === "undefined") {
    return;
  }
  // Redis owns submitted / decided chats — never leave them in localStorage
  // where a future sync could re-seed the server after a wipe.
  if (
    isIdleEmptyThread(thread) ||
    thread.requestSubmitted ||
    thread.ownerDecision
  ) {
    window.localStorage.removeItem(key);
    return;
  }
  writeJson(
    key,
    serializeReservationChatThread({
      ...thread,
      lastActivityAt: new Date(),
    }),
  );
}

/** Drop all cached reservation-chat threads (e.g. on logout). */
export function clearAllReservationChatThreads() {
  for (const key of listStorageKeys(STORAGE_PREFIX)) {
    window.localStorage.removeItem(key);
  }
}

/** Drop threads for one user (logout / account switch). */
export function clearReservationChatThreadsForEmail(email: string) {
  const prefix = `${STORAGE_PREFIX}${normalizeEmail(email)}:`;
  for (const key of listStorageKeys(prefix)) {
    window.localStorage.removeItem(key);
  }
}

/** Drop one guest thread (e.g. store admin self-chat on matched space). */
export function clearReservationChatThread(email: string, spaceId: string) {
  if (typeof window === "undefined" || !spaceId.trim()) {
    return;
  }
  window.localStorage.removeItem(storageKey(email, spaceId));
}
