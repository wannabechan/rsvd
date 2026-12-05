/**
 * Reservation-request records shared between guest submit and owner inbox.
 * Keep free of React/Next/DOM.
 */

import type { PersistedReservationChatThread } from "@/domain/reservation-chat-persistence";
import { reservationSlotStartsAt } from "@/domain/reservation-chat";
import { listOwnerStoreReservationHolds } from "@/domain/profile-calendar";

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
 * Blocks owner→user demotion pencil while any non-pending reservation still
 * appears on the owner's reservation list (approved holds / incomplete cancel).
 * Pending approve/reject does not block (auto-rejected on demotion save).
 */
export function ownerHasDemotionBlockingReservations(
  records: readonly ReservationRequestRecord[],
  now: Date = new Date(),
): boolean {
  const holds = listOwnerStoreReservationHolds(records, now);
  if (holds.length === 0) {
    return false;
  }
  for (const hold of holds) {
    const record = records.find(
      (row) =>
        row.spaceId === hold.spaceId &&
        row.guestEmail.trim().toLowerCase() ===
          hold.guestEmail.trim().toLowerCase(),
    );
    if (!record) {
      continue;
    }
    if (isReservationRequestAwaitingOwnerDecision(record)) {
      continue;
    }
    const decision =
      record.ownerDecision ?? record.thread.ownerDecision ?? null;
    if (decision === "approved") {
      return true;
    }
  }
  return false;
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

/**
 * 현재 예약 진행 중: the owner has approved a future visit that has not yet
 * started (slot start > now). Gates 단골 해제 (unlike) alongside the
 * first-completed-reservation rule.
 */
export function hasInProgressReservation(
  record:
    | Pick<ReservationRequestRecord, "ownerDecision" | "thread">
    | null
    | undefined,
  now: Date = new Date(),
): boolean {
  if (!record) {
    return false;
  }
  const decision =
    record.ownerDecision ?? record.thread?.ownerDecision ?? null;
  if (decision !== "approved") {
    return false;
  }
  const dateKey =
    typeof record.thread?.selectedDate === "string"
      ? record.thread.selectedDate.trim()
      : "";
  const time =
    typeof record.thread?.selectedTime === "string"
      ? record.thread.selectedTime.trim()
      : "";
  const startsAt = reservationSlotStartsAt(dateKey, time);
  return Boolean(startsAt) && startsAt!.getTime() > now.getTime();
}

/** Product copy: why unlike is unavailable. */
export const UNLIKE_LOCKED_HINT =
  "첫 예약이 완료된 후에 단골집을 해제할 수 있습니다.";

/** Product copy: why unlike is unavailable while a reservation is in progress. */
export const UNLIKE_IN_PROGRESS_HINT =
  "예약이 진행 중일 때는 단골집을 해제할 수 없습니다.";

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
