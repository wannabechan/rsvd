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
