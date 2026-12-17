/**
 * Reservation-request records shared between guest submit and owner inbox.
 * Keep free of React/Next/DOM.
 */

import type { PersistedReservationChatThread } from "@/domain/reservation-chat-persistence";
import {
  isReservationCancelOrRejectDoneMessageId,
  isReservationCycleStartMessage,
  reservationSlotStartsAt,
} from "@/domain/reservation-chat";
import { listOwnerStoreReservationHolds } from "@/domain/profile-calendar";
import { parseVisitReviewReplyId } from "@/domain/visit-review";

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
  /** Per-operator (owner & supervisor) seen watermarks keyed by normalized email. */
  operatorSeenAtByEmail?: Record<string, string>;
  /** Per-operator (owner & supervisor) last-read watermarks keyed by normalized email. */
  operatorLastReadAtByEmail?: Record<string, string>;
  /** Guest last-read watermark for peer (restaurant) messages. */
  guestLastReadAt: string | null;
  /** Null while approve/reject is still pending. */
  ownerDecision: ReservationOwnerDecision | null;
  /**
   * Created via owner/supervisor “관리자 예약 등록”.
   * Starts approved; no guest speaker; skips day-morning system copy.
   */
  adminRegistered?: boolean;
  /** Normalized email of the operator who registered (audit). */
  adminRegisteredByEmail?: string;
  /**
   * Created via Catchtable message analyze → admin-register.
   * Strict marker for SMS skip / platform disclaimer / CT cancel match
   * (do not infer from nickname text alone).
   */
  catchtableRegistered?: boolean;
  /**
   * Club reservation Mongo _id after successful RSVD→Club sync on approve.
   * Used to cancel the matching Club row; cleared on cancel-done.
   */
  rsvClubReservationId?: string;
  thread: PersistedReservationChatThread;
};

/** Resolve per-user seen watermark for an owner or supervisor viewing store-side chats. */
export function getOperatorSeenAt(
  record: Pick<ReservationRequestRecord, "ownerSeenAt" | "operatorSeenAtByEmail">,
  operatorEmail: string,
  ownerAdminEmail?: string,
): string | null {
  const email = operatorEmail.trim().toLowerCase();
  if (email && record.operatorSeenAtByEmail?.[email]) {
    return record.operatorSeenAtByEmail[email];
  }
  const owner = ownerAdminEmail?.trim().toLowerCase() ?? "";
  if (owner && email === owner) {
    return record.ownerSeenAt;
  }
  return null;
}

/** Resolve per-user last-read watermark for an owner or supervisor viewing store-side chats. */
export function getOperatorLastReadAt(
  record: Pick<
    ReservationRequestRecord,
    "ownerSeenAt" | "ownerLastReadAt" | "operatorSeenAtByEmail" | "operatorLastReadAtByEmail"
  >,
  operatorEmail: string,
  ownerAdminEmail?: string,
): string | null {
  const email = operatorEmail.trim().toLowerCase();
  if (email) {
    const perUser =
      record.operatorLastReadAtByEmail?.[email] ??
      record.operatorSeenAtByEmail?.[email];
    if (perUser) {
      return perUser;
    }
  }
  const owner = ownerAdminEmail?.trim().toLowerCase() ?? "";
  if (owner && email === owner) {
    return record.ownerLastReadAt ?? record.ownerSeenAt;
  }
  return null;
}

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
  // Calendar holds are approved-only; pending approve/reject does not block.
  return listOwnerStoreReservationHolds(records, now).length > 0;
}

/**
 * 현재 예약 진행 중: the owner has approved a future visit that has not yet
 * started (slot start > now). Gates 단골 해제 (unlike).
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

/**
 * Strips free-text chat history from `thread.messages` for list/summary views
 * (home, space detail, calendar, bookmark, chat dashboard) while keeping:
 * - reservation lifecycle events (confirmed/submitted/cycle/cancel/visit-review)
 * - the last message overall (for preview & lastMessageAt)
 * - the latest guest & restaurant messages (for unread peer checks)
 */
export function summarizeReservationRequestRecord(
  record: ReservationRequestRecord,
): ReservationRequestRecord {
  const messages = record.thread.messages ?? [];
  if (messages.length <= 2) {
    return record;
  }

  let lastGuestIndex = -1;
  let lastRestaurantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const role = messages[i]?.role;
    if (lastGuestIndex < 0 && role === "guest") {
      lastGuestIndex = i;
    } else if (lastRestaurantIndex < 0 && role === "restaurant") {
      lastRestaurantIndex = i;
    }
    if (lastGuestIndex >= 0 && lastRestaurantIndex >= 0) {
      break;
    }
  }

  const lastIndex = messages.length - 1;
  const kept = messages.filter((message, index) => {
    if (
      index === lastIndex ||
      index === lastGuestIndex ||
      index === lastRestaurantIndex
    ) {
      return true;
    }
    if (
      message.showReservationSummary ||
      message.showReservationConfirmedSummary
    ) {
      return true;
    }
    if (
      typeof message.id === "string" &&
      message.id.startsWith("reservation-sent-")
    ) {
      return true;
    }
    if (isReservationCycleStartMessage(message)) {
      return true;
    }
    if (isReservationCancelOrRejectDoneMessageId(message.id)) {
      return true;
    }
    if (parseVisitReviewReplyId(message.id) !== null) {
      return true;
    }
    return false;
  });

  if (kept.length === messages.length) {
    return record;
  }

  return {
    ...record,
    thread: {
      ...record.thread,
      messages: kept,
    },
  };
}
