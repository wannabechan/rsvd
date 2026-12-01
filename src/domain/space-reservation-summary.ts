/**
 * Space-detail hours-area copy when the guest has an upcoming visit booking.
 * Keep free of React/Next/DOM.
 */

import {
  hasGuestCancelDoneAfterMessage,
  reservationSlotStartsAt,
} from "@/domain/reservation-chat";
import { listUpcomingApprovedGuestReservations } from "@/domain/profile-calendar";
import type { ReservationRequestRecord } from "@/domain/reservation-request";

/** Placeholder until loyalty scoring ships. */
export const DEFAULT_RSVD_LOYALTY_INDEX = 10;

export type SpaceGuestReservationHoursSummary = {
  upcomingLine: string;
  lastVisitLine: string;
  reservationCountLine: string;
  loyaltyIndexLine: string;
};

type StandingConfirmedVisit = {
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
  return `${dayPart} ${slot} ${party}명 예약되어 있습니다.`;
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
  index: number = DEFAULT_RSVD_LOYALTY_INDEX,
): string {
  const value = Number.isFinite(index) ? index : DEFAULT_RSVD_LOYALTY_INDEX;
  return `rsvd.단골지수 ${value.toFixed(1)}`;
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
    .filter((visit) => visit.startsAtMs <= nowMs)
    .sort((a, b) => b.startsAtMs - a.startsAtMs);
  const lastVisitDateKey = pastVisits[0]?.dateKey ?? null;

  // Prefer confirmed-card count; fall back to the live upcoming booking.
  const reservationCount = Math.max(1, visits.length);

  return {
    upcomingLine,
    lastVisitLine: formatLastVisitLine(lastVisitDateKey),
    reservationCountLine: formatReservationCountLine(reservationCount),
    loyaltyIndexLine: formatLoyaltyIndexLine(),
  };
}
