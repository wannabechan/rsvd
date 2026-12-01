/**
 * Browser adapter for reservation-chat thread persistence (localStorage).
 * Swappable later for a server/Redis-backed API without changing domain rules.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  hasUnreadReservationMessaging,
  reservationChatPreviewFromMessage,
  type ReservationChatDashboardItem,
} from "@/domain/reservation-chat";
import {
  isReservationChatThreadExpired,
  reviveReservationChatThread,
  serializeReservationChatThread,
  type PersistedReservationChatThread,
  type ReservationChatThreadState,
} from "@/domain/reservation-chat-persistence";
import { submitReservationRequest } from "@/data/reservation-request-client";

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
  if (isReservationChatThreadExpired(thread, now) || isIdleEmptyThread(thread)) {
    window.localStorage.removeItem(key);
    return null;
  }
  return thread;
}

export function writeReservationChatThread(
  email: string,
  thread: ReservationChatThreadState,
) {
  const key = storageKey(email, thread.spaceId);
  if (typeof window === "undefined") {
    return;
  }
  // Avoid leaving empty PII-bearing shells around after opening chat once.
  if (isIdleEmptyThread(thread)) {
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

/** Submitted guest threads still held in localStorage (for Redis sync). */
export function listSubmittedGuestReservationThreads(
  email: string,
  now: Date = new Date(),
): PersistedReservationChatThread[] {
  const prefix = `${STORAGE_PREFIX}${normalizeEmail(email)}:`;
  const threads: PersistedReservationChatThread[] = [];
  for (const key of listStorageKeys(prefix)) {
    const thread = reviveReservationChatThread(readJson<unknown>(key, null));
    if (!thread) {
      continue;
    }
    if (
      isReservationChatThreadExpired(thread, now) ||
      isIdleEmptyThread(thread)
    ) {
      window.localStorage.removeItem(key);
      continue;
    }
    if (!thread.requestSubmitted || thread.messages.length === 0) {
      continue;
    }
    threads.push(serializeReservationChatThread(thread));
  }
  return threads;
}

/** Push local submitted threads to the owner inbox (idempotent). */
export async function syncSubmittedGuestReservationRequests(input: {
  email: string;
  nickname: string;
}): Promise<void> {
  const threads = listSubmittedGuestReservationThreads(input.email);
  for (const thread of threads) {
    await submitReservationRequest({
      spaceId: thread.spaceId,
      guestNickname: input.nickname,
      thread,
      markOwnerUnread: false,
    });
  }
}

/** Guest-side chat rows for the profile reservation-chat dashboard. */
export function listGuestReservationChatDashboardItems(
  email: string,
  now: Date = new Date(),
): ReservationChatDashboardItem[] {
  const prefix = `${STORAGE_PREFIX}${normalizeEmail(email)}:`;
  const items: ReservationChatDashboardItem[] = [];
  for (const key of listStorageKeys(prefix)) {
    const thread = reviveReservationChatThread(readJson<unknown>(key, null));
    if (!thread) {
      continue;
    }
    if (
      isReservationChatThreadExpired(thread, now) ||
      isIdleEmptyThread(thread)
    ) {
      window.localStorage.removeItem(key);
      continue;
    }
    if (thread.messages.length === 0) {
      continue;
    }
    const lastMessage = thread.messages[thread.messages.length - 1];
    const lastMessageAt =
      lastMessage?.createdAt.toISOString() ??
      thread.lastActivityAt.toISOString();
    const lastRole = lastMessage?.role;
    // Local cache has no last-read watermark — approximate until server enrich.
    const hasUnreadMessaging = hasUnreadReservationMessaging({
      messages: thread.messages.map((message) => ({
        id: message.id,
        role: message.role,
        createdAt: message.createdAt.toISOString(),
        text: message.text,
        showReservationConfirmedSummary:
          message.showReservationConfirmedSummary,
      })),
      peerRole: "restaurant",
      // Treat as unread until the guest opens the thread (server watermark).
      lastReadAt: null,
      ownerDecision: thread.ownerDecision,
    });
    items.push({
      id: `guest:${thread.spaceId}`,
      spaceId: thread.spaceId,
      spaceName: thread.spaceName,
      lastMessageAt,
      lastMessagePreview: reservationChatPreviewFromMessage({
        text: lastMessage?.text ?? "",
        showReservationSummary: lastMessage?.showReservationSummary,
        showReservationConfirmedSummary:
          lastMessage?.showReservationConfirmedSummary,
      }),
      asOwner: false,
      guestNickname: thread.applicantNickname.trim() || undefined,
      hasUnread:
        !hasUnreadMessaging &&
        thread.ownerDecision !== "approved" &&
        Boolean(thread.requestSubmitted) &&
        lastRole === "restaurant",
      hasUnreadMessaging,
      isPendingDecision:
        Boolean(thread.requestSubmitted) && !thread.ownerDecision,
    });
  }
  return items;
}
