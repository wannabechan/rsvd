/**
 * Reservation-chat dashboard guest list cap.
 * Keep free of React/Next/DOM.
 */

/** Reservation-chat dashboard: guest rows kept after last-activity sort. */
export const GUEST_RESERVATION_CHAT_LIST_LIMIT = 100;

type ChatListActivityRecord = {
  requestedAt: string;
  thread: {
    lastActivityAt?: string | null;
  };
};

export function guestThreadActivityScore(record: ChatListActivityRecord): number {
  return Date.parse(record.thread.lastActivityAt || record.requestedAt) || 0;
}

function lastActivityMs(record: ChatListActivityRecord): number {
  return guestThreadActivityScore(record);
}

/** Newest-activity first, then the chat-list cap. */
export function takeGuestReservationChatListRecords<T extends ChatListActivityRecord>(
  records: readonly T[],
  limit: number = GUEST_RESERVATION_CHAT_LIST_LIMIT,
): T[] {
  const safeLimit = Math.max(0, Math.floor(limit));
  return [...records]
    .sort((a, b) => lastActivityMs(b) - lastActivityMs(a))
    .slice(0, safeLimit);
}

type ChatListIdRecord = ChatListActivityRecord & {
  id: string;
};

/** Inbox ids for the newest live chats. Hidden/expired rows are omitted first. */
export function guestInboxIdsFromLiveRecords(
  records: readonly ChatListIdRecord[],
  limit: number = GUEST_RESERVATION_CHAT_LIST_LIMIT,
): string[] {
  return takeGuestReservationChatListRecords(records, limit).map(
    (record) => record.id,
  );
}
