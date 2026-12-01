/**
 * Profile calendar: upcoming approved guest reservations + month range.
 * Keep free of React/Next/DOM.
 */

import { reservationSlotStartsAt } from "@/domain/reservation-chat";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import type { SpaceItem } from "@/domain/space";

export const UPCOMING_RESERVATIONS_SECTION_TITLE = "다가오는 단골집 예약";

export const UPCOMING_RESERVATIONS_EMPTY_MESSAGE =
  "다가오는 예약이 없습니다.";

export type UpcomingGuestReservation = {
  spaceId: string;
  spaceName: string;
  dateKey: string;
  time: string;
  startsAtMs: number;
};

/** Approved bookings whose slot start is still in the future. */
export function listUpcomingApprovedGuestReservations(
  records: readonly ReservationRequestRecord[],
  now: Date = new Date(),
): UpcomingGuestReservation[] {
  const nowMs = now.getTime();
  const rows: UpcomingGuestReservation[] = [];
  for (const record of records) {
    const decision =
      record.ownerDecision ?? record.thread.ownerDecision ?? null;
    if (decision !== "approved") {
      continue;
    }
    const dateKey =
      typeof record.thread.selectedDate === "string"
        ? record.thread.selectedDate.trim()
        : "";
    const time =
      typeof record.thread.selectedTime === "string"
        ? record.thread.selectedTime.trim()
        : "";
    const startsAt = reservationSlotStartsAt(dateKey, time);
    if (!startsAt || startsAt.getTime() <= nowMs) {
      continue;
    }
    rows.push({
      spaceId: record.spaceId,
      spaceName:
        record.spaceName.trim() ||
        record.thread.spaceName.trim() ||
        "매장",
      dateKey,
      time,
      startsAtMs: startsAt.getTime(),
    });
  }
  return rows.sort((a, b) => a.startsAtMs - b.startsAtMs);
}

/** Unique spaces in next-reservation order (first upcoming per space). */
export function spacesForUpcomingReservations(
  upcoming: readonly UpcomingGuestReservation[],
  spacesById: ReadonlyMap<string, SpaceItem>,
): SpaceItem[] {
  const seen = new Set<string>();
  const result: SpaceItem[] = [];
  for (const row of upcoming) {
    if (seen.has(row.spaceId)) {
      continue;
    }
    const space = spacesById.get(row.spaceId);
    if (!space) {
      continue;
    }
    seen.add(row.spaceId);
    result.push(space);
  }
  return result;
}

/** Date keys that have at least one upcoming reservation. */
export function upcomingReservationDateKeySet(
  upcoming: readonly UpcomingGuestReservation[],
): Set<string> {
  return new Set(upcoming.map((row) => row.dateKey));
}

/**
 * Month keys `YYYY-MM` from the month containing `now` through at least
 * three months later, or through the month of the last upcoming reservation.
 */
export function listProfileCalendarMonthKeys(
  now: Date,
  lastReservationDateKey: string | null,
): string[] {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  let end = new Date(now.getFullYear(), now.getMonth() + 3, 1);
  const lastKey =
    typeof lastReservationDateKey === "string"
      ? lastReservationDateKey.trim()
      : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(lastKey)) {
    const year = Number(lastKey.slice(0, 4));
    const month = Number(lastKey.slice(5, 7)) - 1;
    if (Number.isFinite(year) && Number.isFinite(month)) {
      const lastMonth = new Date(year, month, 1);
      if (lastMonth.getTime() > end.getTime()) {
        end = lastMonth;
      }
    }
  }

  const keys: string[] = [];
  for (
    let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    cursor.getTime() <= end.getTime();
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
  ) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, "0");
    keys.push(`${year}-${month}`);
  }
  return keys;
}

export function monthStartFromKey(monthKey: string): Date | null {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return null;
  }
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7)) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return null;
  }
  return new Date(year, month, 1);
}

/** Sunday-first month grid cells (null = padding). */
export function buildMonthCalendarDays(
  monthStart: Date,
): Array<Date | null> {
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const firstWeekday = monthStart.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<Date | null> = [];

  for (let index = 0; index < firstWeekday; index += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(year, month, day));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

export function formatProfileCalendarMonthLabel(monthStart: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
  }).format(monthStart);
}
