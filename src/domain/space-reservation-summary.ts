/**
 * Space-detail hours-area copy when the guest has an upcoming visit booking.
 * Keep free of React/Next/DOM.
 */

import { loyaltyIndexDisplayForRecord } from "@/domain/loyalty-index";
import {
  hasGuestCancelDoneAfterMessage,
  reservationSlotStartsAt,
} from "@/domain/reservation-chat";
import {
  parseDateKey,
  toDateKey,
} from "@/domain/reservation-availability";
import { listUpcomingApprovedGuestReservations } from "@/domain/profile-calendar";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import { visitReviewSlotKey } from "@/domain/visit-review";

export type SpaceGuestReservationHoursSummary = {
  upcomingLine: string;
  lastVisitLine: string;
  reservationCountLine: string;
  loyaltyIndexLine: string;
  /** Thumbnail badge, e.g. `reserved (D-3)` or `reserved (D-Day)`. */
  reservedLabel: string;
};

type StandingConfirmedVisit = {
  /** Owner 방문 평가 "노쇼" — not a real visit. */
  noShow: boolean;
  dateKey: string;
  time: string;
  partySize: number;
  startsAtMs: number;
};

function formatMonthDay(dateKey: string): string | null {
  const key = dateKey.trim();
  const month = Number(key.slice(5, 7));
  const day = Number(key.slice(8, 10));
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return null;
  }
  return `${month}월 ${day}일`;
}

function formatUpcomingReservationPresenceLine(
  dateKey: string,
  time: string,
  partySize: number,
): string | null {
  const dayPart = formatMonthDay(dateKey);
  const slot = time.trim();
  const party =
    Number.isFinite(partySize) && partySize > 0 ? Math.floor(partySize) : 0;
  if (!dayPart || !/^\d{2}:\d{2}$/.test(slot) || party < 1) {
    return null;
  }
  return `${dayPart} ${slot} ${party}명 예약 완료.`;
}

function formatLastVisitLine(dateKey: string | null): string {
  if (!dateKey) {
    return "rsvd.를 통한 최근 방문일은 없습니다.";
  }
  const dayPart = formatMonthDay(dateKey);
  if (!dayPart) {
    return "rsvd.를 통한 최근 방문일은 없습니다.";
  }
  return `rsvd.를 통한 최근 방문일은 ${dayPart} 입니다.`;
}

function formatReservationCountLine(count: number): string {
  const safe = Math.max(0, Math.floor(count));
  return `rsvd.를 통해 ${safe}번 예약하였습니다.`;
}

function formatLoyaltyIndexLine(
  spaceName: string,
  indexDisplay: string,
): string {
  const name = spaceName.trim() || "매장";
  const display = indexDisplay.trim() || "10.0";
  return `나의 ${name} 단골지수 = ${display}`;
}

/**
 * Loyalty line for the hours area regardless of upcoming bookings.
 * No record yet → base index (10.0).
 */
export function buildSpaceLoyaltyIndexLine(
  records: readonly ReservationRequestRecord[],
  spaceId: string,
  spaceName: string,
  now: Date = new Date(),
): string {
  const record = records.find((row) => row.spaceId === spaceId) ?? null;
  const displayName = spaceName.trim()
    ? spaceName
    : (record?.spaceName ?? "매장");
  return formatLoyaltyIndexLine(
    displayName,
    loyaltyIndexDisplayForRecord(record, now),
  );
}

/** Calendar-day countdown for thumbnail: `reserved (D-n)` / `reserved (D-Day)`. */
export function formatReservedCountdownLabel(
  dateKey: string,
  now: Date = new Date(),
): string | null {
  const key = dateKey.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return null;
  }
  const today = parseDateKey(toDateKey(now));
  const visit = parseDateKey(key);
  const days = Math.round(
    (visit.getTime() - today.getTime()) / (24 * 60 * 60 * 1000),
  );
  if (!Number.isFinite(days) || days < 0) {
    return null;
  }
  if (days === 0) {
    return "reserved (D-Day)";
  }
  return `reserved (D-${days})`;
}

function listStandingConfirmedVisits(
  record: ReservationRequestRecord,
): StandingConfirmedVisit[] {
  const messages = record.thread.messages ?? [];
  const visits: StandingConfirmedVisit[] = [];
  for (const message of messages) {
    if (!message.showReservationConfirmedSummary) {
      continue;
    }
    const summary = message.reservationSummary;
    if (!summary) {
      continue;
    }
    if (hasGuestCancelDoneAfterMessage(message.id, messages)) {
      continue;
    }
    const startsAt = reservationSlotStartsAt(summary.dateKey, summary.time);
    if (!startsAt) {
      continue;
    }
    visits.push({
      noShow:
        record.thread.visitOutcomes?.[
          visitReviewSlotKey(summary.dateKey, summary.time)
        ] === "no_show",
      dateKey: summary.dateKey,
      time: summary.time,
      partySize: summary.partySize,
      startsAtMs: startsAt.getTime(),
    });
  }
  return visits;
}

/**
 * When the guest has an upcoming approved booking at `spaceId`, build the
 * hours-area replacement copy. Otherwise null (keep weekly hours).
 */
export function buildSpaceGuestReservationHoursSummary(
  records: readonly ReservationRequestRecord[],
  spaceId: string,
  now: Date = new Date(),
): SpaceGuestReservationHoursSummary | null {
  const upcoming = listUpcomingApprovedGuestReservations(records, now).find(
    (row) => row.spaceId === spaceId,
  );
  if (!upcoming) {
    return null;
  }

  const partySize =
    upcoming.partySize != null && upcoming.partySize > 0
      ? upcoming.partySize
      : null;
  const upcomingLine =
    partySize != null
      ? formatUpcomingReservationPresenceLine(
          upcoming.dateKey,
          upcoming.time,
          partySize,
        )
      : null;
  if (!upcomingLine) {
    return null;
  }

  const record = records.find((row) => row.spaceId === spaceId) ?? null;
  const visits = record ? listStandingConfirmedVisits(record) : [];
  const nowMs = now.getTime();
  const pastVisits = visits
    .filter((visit) => visit.startsAtMs <= nowMs && !visit.noShow)
    .sort((a, b) => b.startsAtMs - a.startsAtMs);
  const lastVisitDateKey = pastVisits[0]?.dateKey ?? null;

  // Prefer confirmed-card count; fall back to the live upcoming booking.
  const reservationCount = Math.max(1, visits.length);
  const loyaltyDisplay = loyaltyIndexDisplayForRecord(record, now);
  const reservedLabel = formatReservedCountdownLabel(upcoming.dateKey, now);
  if (!reservedLabel) {
    return null;
  }

  return {
    upcomingLine,
    lastVisitLine: formatLastVisitLine(lastVisitDateKey),
    reservationCountLine: formatReservationCountLine(reservationCount),
    loyaltyIndexLine: formatLoyaltyIndexLine(upcoming.spaceName, loyaltyDisplay),
    reservedLabel,
  };
}

/** Inline label after the store name on the 단골집 관리 cards. */
export function formatLoyaltyIndexInlineLabel(indexDisplay: string): string {
  const display = indexDisplay.trim() || "10.0";
  return `단골지수 ${display}`;
}

/**
 * Guest↔space loyalty index display (one decimal) for a space.
 * No record yet → base index (10.0).
 */
export function buildSpaceLoyaltyIndexDisplay(
  records: readonly ReservationRequestRecord[],
  spaceId: string,
  now: Date = new Date(),
): string {
  const record = records.find((row) => row.spaceId === spaceId) ?? null;
  return loyaltyIndexDisplayForRecord(record, now);
}

/** Empty-state copy for the 단골집 관리 page. */
export const BOOKMARK_EMPTY_MESSAGE = "아직 단골집이 없습니다.";
