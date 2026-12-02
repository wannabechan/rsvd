/**
 * Reservation-request records shared between guest submit and owner inbox.
 * Keep free of React/Next/DOM.
 */

import type { PersistedReservationChatThread } from "@/domain/reservation-chat-persistence";

/** Owner decision on a submitted reservation request. */
export type ReservationOwnerDecision = "approved" | "rejected";

export type ReservationRequestRecord = {
  id: string;
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  guestNickname: string;
  requestedAt: string;
  /** Null until the owner opens the request chat (clears owner reservation notice). */
  ownerSeenAt: string | null;
  /** Owner last-read watermark for peer (guest) messages. */
  ownerLastReadAt: string | null;
  /** Guest last-read watermark for peer (restaurant) messages. */
  guestLastReadAt: string | null;
  /** Null while approve/reject is still pending. */
  ownerDecision: ReservationOwnerDecision | null;
  thread: PersistedReservationChatThread;
};

/** Submitted request still waiting for owner approve/reject. */
export function isReservationRequestAwaitingOwnerDecision(
  record: Pick<ReservationRequestRecord, "ownerDecision" | "thread">,
): boolean {
  if (record.ownerDecision === "approved" || record.ownerDecision === "rejected") {
    return false;
  }
  return Boolean(record.thread.requestSubmitted);
}

/**
 * 최초 예약 완료 1회 이상: the owner has approved a booking for this guest↔space
 * at least once (confirmed card exists, even if cancelled later).
 * Gates 단골 해제 (unlike).
 */
export function hasCompletedReservation(
  record: Pick<ReservationRequestRecord, "thread"> | null | undefined,
): boolean {
  return (record?.thread.messages ?? []).some((message) =>
    Boolean(message.showReservationConfirmedSummary),
  );
}

/** Product copy: why unlike is unavailable. */
export const UNLIKE_LOCKED_HINT =
  "첫 예약이 완료된 후에 단골집을 해제할 수 있습니다.";

export type OwnerReservationRequestNotice = {
  id: string;
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  guestNickname: string;
  requestedAt: string;
};

export function reservationRequestId(
  spaceId: string,
  guestEmail: string,
): string {
  return `${spaceId}:${guestEmail.trim().toLowerCase()}`;
}

export function toOwnerReservationRequestNotice(
  record: ReservationRequestRecord,
): OwnerReservationRequestNotice {
  return {
    id: record.id,
    spaceId: record.spaceId,
    spaceName: record.spaceName,
    guestEmail: record.guestEmail,
    guestNickname: record.guestNickname,
    requestedAt: record.requestedAt,
  };
}

export function listUnreadOwnerNotices(
  records: ReservationRequestRecord[],
): OwnerReservationRequestNotice[] {
  return records
    .filter((record) => !record.ownerSeenAt)
    .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
    .map(toOwnerReservationRequestNotice);
}
