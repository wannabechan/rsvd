"use client";

import { fetchReservationChatHeaderNotice } from "@/data/reservation-request-client";
import type { HeaderChatNotice } from "@/domain/header-chat-notices";

export type ChatNoticeSnapshot = {
  notice: HeaderChatNotice | null;
  unreadChatCount: number;
};

type Subscriber = {
  fast: boolean;
  listener: (snapshot: ChatNoticeSnapshot) => void;
};

const FAST_POLL_MS = 5_000;
const SLOW_POLL_MS = 20_000;

const subscribers = new Set<Subscriber>();
let timerId: number | null = null;
let currentIntervalMs: number | null = null;
let inFlight: Promise<void> | null = null;
let listenersAttached = false;

async function pollOnce(): Promise<void> {
  if (subscribers.size === 0) {
    return;
  }
  if (inFlight) {
    return inFlight;
  }
  inFlight = (async () => {
    try {
      const result = await fetchReservationChatHeaderNotice();
      if (!result.ok || subscribers.size === 0) {
        return;
      }
      const snapshot: ChatNoticeSnapshot = {
        notice: result.notice ?? null,
        unreadChatCount:
          typeof result.unreadChatCount === "number"
            ? result.unreadChatCount
            : 0,
      };
      for (const sub of subscribers) {
        sub.listener(snapshot);
      }
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

function handleFocus() {
  void pollOnce();
}

function handleVisibilityChange() {
  if (!document.hidden) {
    void pollOnce();
  }
}

function syncSchedule() {
  if (typeof window === "undefined") {
    return;
  }

  if (subscribers.size === 0) {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
      currentIntervalMs = null;
    }
    if (listenersAttached) {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      listenersAttached = false;
    }
    return;
  }

  if (!listenersAttached) {
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    listenersAttached = true;
  }

  const desiredMs = [...subscribers].some((sub) => sub.fast)
    ? FAST_POLL_MS
    : SLOW_POLL_MS;
  if (currentIntervalMs !== desiredMs) {
    if (timerId !== null) {
      window.clearInterval(timerId);
    }
    currentIntervalMs = desiredMs;
    timerId = window.setInterval(() => {
      if (document.hidden) {
        return;
      }
      void pollOnce();
    }, desiredMs);
  }
}

/**
 * Shared poller for `/api/reservation-chat/notices` used by both SiteHeader
 * (5s when active) and PwaRegister (20s background badge sync).
 */
export function subscribeChatNoticePoller(
  options: { fast: boolean },
  listener: (snapshot: ChatNoticeSnapshot) => void,
): () => void {
  const wasEmpty = subscribers.size === 0;
  const hadFast = [...subscribers].some((sub) => sub.fast);
  const sub: Subscriber = { fast: options.fast, listener };
  subscribers.add(sub);
  syncSchedule();

  if (wasEmpty || (!hadFast && options.fast)) {
    void pollOnce();
  }

  return () => {
    subscribers.delete(sub);
    syncSchedule();
  };
}
