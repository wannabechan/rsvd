/**
 * Profile calendar: upcoming approved guest reservations + month range.
 * Keep free of React/Next/DOM.
 */

import {
  addDays,
  parseDateKey,
  toDateKey,
} from "@/domain/reservation-availability";
import { reservationHoldsBookableSlot } from "@/domain/reservation-availability";
import { reservationSlotStartsAt } from "@/domain/reservation-chat";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import type { SpaceItem } from "@/domain/space";

export const UPCOMING_RESERVATIONS_SECTION_TITLE = "다가오는 예약";

export const UPCOMING_RESERVATIONS_EMPTY_MESSAGE =
  "방문 예정 예약이 없습니다.";

/** Owner-calendar mode empty copy for today's store reservations list. */
export const OWNER_TODAY_RESERVATIONS_EMPTY_MESSAGE =
  "오늘 예약이 없습니다.";

/** Profile calendar: owner-verified accounts switch owner vs guest overlays. */
export const OWNER_CALENDAR_TOGGLE_ON_LABEL = "사장님 달력";
export const OWNER_CALENDAR_TOGGLE_OFF_LABEL = "손님 달력";
export const OWNER_CALENDAR_TOGGLE_ARIA_LABEL = "달력 표시 모드";
/** 사장님 날짜 모달(예약 N팀): 둘째줄 매장명칭 앞 라벨. */
export const OWNER_DAY_MODAL_SPACE_NAME_PREFIX = "예약매장: ";
/** Club-native hold: nickname suffix in the day modal. */
export const OWNER_DAY_MODAL_CLUB_NAME_SUFFIX = " | RSV Club";
/** Club-native hold: tel: button aria (phone digits filled by UI). */
export const OWNER_DAY_MODAL_CALL_ARIA_LABEL = "전화 걸기";

export type UpcomingGuestReservation = {
  spaceId: string;
  spaceName: string;
  dateKey: string;
  time: string;
  partySize: number | null;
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
    const partyRaw = record.thread.selectedPartySize;
    const partySize =
      typeof partyRaw === "number" && Number.isFinite(partyRaw) && partyRaw > 0
        ? Math.floor(partyRaw)
        : null;
    rows.push({
      spaceId: record.spaceId,
      spaceName:
        record.spaceName.trim() ||
        record.thread.spaceName.trim() ||
        "매장",
      dateKey,
      time,
      partySize,
      startsAtMs: startsAt.getTime(),
    });
  }
  return rows.sort((a, b) => a.startsAtMs - b.startsAtMs);
}

export type UpcomingReservationSpaceCard = {
  space: SpaceItem;
  dateKey: string;
  time: string;
  startsAtMs: number;
  slotLabel: string;
  slotLabelBlink: boolean;
};

/**
 * 「다가오는 단골집 예약」 cards: one per space (soonest visit),
 * sorted by reservation start soonest-first.
 */
export function cardsForUpcomingReservations(
  upcoming: readonly UpcomingGuestReservation[],
  spacesById: ReadonlyMap<string, SpaceItem>,
  now: Date = new Date(),
): UpcomingReservationSpaceCard[] {
  const seen = new Set<string>();
  const result: UpcomingReservationSpaceCard[] = [];
  // `upcoming` is already soonest-first — keep the first hit per space.
  for (const row of upcoming) {
    if (seen.has(row.spaceId)) {
      continue;
    }
    const space = spacesById.get(row.spaceId);
    if (!space) {
      continue;
    }
    seen.add(row.spaceId);
    result.push({
      space,
      dateKey: row.dateKey,
      time: row.time,
      startsAtMs: row.startsAtMs,
      slotLabel: formatUpcomingReservationSlotLabel(
        row.dateKey,
        row.time,
        row.partySize,
      ),
      slotLabelBlink: shouldBlinkUpcomingReservationSlot(row.dateKey, now),
    });
  }
  return result.sort((a, b) => a.startsAtMs - b.startsAtMs);
}

/** `M월 D일 HH:mm (n명)` — no ellipsis; used on upcoming reservation cards. */
export function formatUpcomingReservationSlotLabel(
  dateKey: string,
  time: string,
  partySize?: number | null,
): string {
  const key = dateKey.trim();
  const slot = time.trim();
  const month = Number(key.slice(5, 7));
  const day = Number(key.slice(8, 10));
  const party =
    typeof partySize === "number" && Number.isFinite(partySize) && partySize > 0
      ? Math.floor(partySize)
      : null;
  const partySuffix = party != null ? ` (${party}명)` : "";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
    !/^\d{2}:\d{2}$/.test(slot) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return `${key} ${slot}${partySuffix}`.trim();
  }
  return `${month}월 ${day}일 ${slot}${partySuffix}`;
}

/** Home favorites address line: `M월 D일 HH:mm 예약완료`. */
export function formatHomeFavoriteReservationLabel(
  dateKey: string,
  time: string,
): string {
  const key = dateKey.trim();
  const slot = time.trim();
  const month = Number(key.slice(5, 7));
  const day = Number(key.slice(8, 10));
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
    !/^\d{2}:\d{2}$/.test(slot) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return `${key} ${slot} 예약완료`.trim();
  }
  return `${month}월 ${day}일 ${slot} 예약완료`;
}

/** First upcoming approved visit label per spaceId (home favorites). */
export function homeFavoriteReservationLabelsBySpaceId(
  upcoming: readonly UpcomingGuestReservation[],
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const row of upcoming) {
    if (labels[row.spaceId]) {
      continue;
    }
    labels[row.spaceId] = formatHomeFavoriteReservationLabel(
      row.dateKey,
      row.time,
    );
  }
  return labels;
}

/** Blink from calendar day (reservation − 2 days) through the reservation day. */
export function shouldBlinkUpcomingReservationSlot(
  dateKey: string,
  now: Date = new Date(),
): boolean {
  const key = dateKey.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return false;
  }
  const todayKey = toDateKey(now);
  const blinkStartKey = toDateKey(addDays(parseDateKey(key), -2));
  return todayKey >= blinkStartKey && todayKey <= key;
}

/** Date keys that have at least one upcoming reservation. */
export function upcomingReservationDateKeySet(
  upcoming: readonly UpcomingGuestReservation[],
): Set<string> {
  return new Set(upcoming.map((row) => row.dateKey));
}

/** One owner-approved store booking on a calendar day. */
export type OwnerStoreDayReservation = {
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  /** Applicant nickname shown in the day modal. */
  guestNickname: string;
  dateKey: string;
  /** `HH:mm`. */
  time: string;
  partySize: number | null;
  /** Club id when this RSVD row was synced — used to dedupe calendar holds. */
  rsvClubReservationId?: string;
};

/**
 * Owner-approved bookings for the profile store calendar.
 * Defaults to on/after today; pass `{ includePast: true }` to keep past dates.
 * Pending submitted requests are omitted until the owner completes approval.
 * Shared by the per-day team count, day reservation modal, and demotion check.
 */
export function listOwnerStoreReservationHolds(
  records: readonly ReservationRequestRecord[],
  now: Date = new Date(),
  options?: { includePast?: boolean },
): OwnerStoreDayReservation[] {
  const includePast = options?.includePast ?? false;
  const todayKey = toDateKey(now);
  const rows: OwnerStoreDayReservation[] = [];
  for (const record of records) {
    const decision =
      record.ownerDecision ?? record.thread.ownerDecision ?? null;
    if (decision !== "approved") {
      continue;
    }
    if (
      !reservationHoldsBookableSlot({
        selectedDate: record.thread.selectedDate,
        selectedTime: record.thread.selectedTime,
        requestSubmitted: record.thread.requestSubmitted,
        ownerDecision: decision,
      })
    ) {
      continue;
    }
    const dateKey =
      typeof record.thread.selectedDate === "string"
        ? record.thread.selectedDate.trim()
        : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || (!includePast && dateKey < todayKey)) {
      continue;
    }
    const time =
      typeof record.thread.selectedTime === "string"
        ? record.thread.selectedTime.trim()
        : "";
    const partyRaw = record.thread.selectedPartySize;
    const clubId =
      typeof record.rsvClubReservationId === "string"
        ? record.rsvClubReservationId.trim()
        : "";
    rows.push({
      spaceId: record.spaceId,
      spaceName:
        record.spaceName.trim() || record.thread.spaceName.trim() || "매장",
      guestEmail: record.guestEmail,
      guestNickname:
        record.thread.applicantNickname?.trim() ||
        record.guestNickname.trim() ||
        record.guestEmail,
      dateKey,
      time,
      partySize:
        typeof partyRaw === "number" && Number.isFinite(partyRaw) && partyRaw > 0
          ? Math.floor(partyRaw)
          : null,
      ...(clubId ? { rsvClubReservationId: clubId } : {}),
    });
  }
  return rows;
}

/**
 * Owner-approved bookings counted per calendar day as teams.
 * Only dates on/after today so past slots do not linger on the profile calendar.
 */
/** Guest reservations per visit date (reserved-heart number source). */
export function guestReservationCountsByDate(
  upcoming: readonly UpcomingGuestReservation[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of upcoming) {
    counts[row.dateKey] = (counts[row.dateKey] ?? 0) + 1;
  }
  return counts;
}

/** One guest's upcoming approved reservations on a date: time then store name. */
export function listGuestDayReservations(
  upcoming: readonly UpcomingGuestReservation[],
  dateKey: string,
): UpcomingGuestReservation[] {
  return upcoming
    .filter((row) => row.dateKey === dateKey)
    .sort(
      (a, b) =>
        a.startsAtMs - b.startsAtMs ||
        a.spaceName.localeCompare(b.spaceName, "ko"),
    );
}

export function ownerStoreReservationTeamCountsByDate(
  records: readonly ReservationRequestRecord[],
  now: Date = new Date(),
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of listOwnerStoreReservationHolds(records, now, {
    includePast: true,
  })) {
    counts[row.dateKey] = (counts[row.dateKey] ?? 0) + 1;
  }
  return counts;
}

/** Day modal compare: time → store name → nickname (가나다). */
export function compareOwnerStoreDayReservations(
  a: Pick<OwnerStoreDayReservation, "time" | "spaceName" | "guestNickname">,
  b: Pick<OwnerStoreDayReservation, "time" | "spaceName" | "guestNickname">,
): number {
  return (
    a.time.localeCompare(b.time) ||
    a.spaceName.localeCompare(b.spaceName, "ko") ||
    a.guestNickname.localeCompare(b.guestNickname, "ko")
  );
}

/** Day modal rows: that date's holds (including past dates), time then store name. */
export function listOwnerStoreReservationsForDate(
  records: readonly ReservationRequestRecord[],
  dateKey: string,
  now: Date = new Date(),
): OwnerStoreDayReservation[] {
  return listOwnerStoreReservationHolds(records, now, { includePast: true })
    .filter((row) => row.dateKey === dateKey)
    .sort(compareOwnerStoreDayReservations);
}

const OWNER_DAY_MODAL_WEEKDAY_SHORT = [
  "일",
  "월",
  "화",
  "수",
  "목",
  "금",
  "토",
] as const;

/** `M월 D일` from YYYY-MM-DD; returns null when malformed. */
function formatProfileCalendarMonthDayLabel(dateKey: string): string | null {
  const key = dateKey.trim();
  const month = Number(key.slice(5, 7));
  const day = Number(key.slice(8, 10));
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  return `${month}월 ${day}일`;
}

/** Day modal title: `M월 D일 (X요일)`. */
export function formatOwnerDayReservationsTitle(dateKey: string): string {
  const key = dateKey.trim();
  const monthDay = formatProfileCalendarMonthDayLabel(key);
  if (!monthDay) {
    return key;
  }
  const weekday =
    OWNER_DAY_MODAL_WEEKDAY_SHORT[parseDateKey(key).getDay()] ?? "";
  return `${monthDay} (${weekday}요일)`;
}

/**
 * Upcoming section title by calendar mode:
 * - guest: `M월 D일 방문할 예약`
 * - owner: `M월 D일 예약 현황`
 */
export function formatUpcomingReservationsHeading(
  todayDateKey: string,
  options: { ownerStoreCalendar: boolean },
): string {
  const key = todayDateKey.trim();
  const monthDay = formatProfileCalendarMonthDayLabel(key) ?? key;
  return options.ownerStoreCalendar
    ? `${monthDay} 예약 현황`
    : `${monthDay} 방문할 예약`;
}

/** Latest YYYY-MM-DD among guest visits and owner-store team days. */
export function latestProfileCalendarAnchorDateKey(
  visitDateKeys: ReadonlySet<string> | readonly string[],
  ownerTeamCounts: Readonly<Record<string, number>>,
): string | null {
  let latest: string | null = null;
  const visitList = Array.isArray(visitDateKeys)
    ? visitDateKeys
    : [...visitDateKeys];
  for (const key of visitList) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && (!latest || key > latest)) {
      latest = key;
    }
  }
  for (const key of Object.keys(ownerTeamCounts)) {
    if (
      ownerTeamCounts[key]! > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(key) &&
      (!latest || key > latest)
    ) {
      latest = key;
    }
  }
  return latest;
}

/**
 * Month keys `YYYY-MM` covering:
 * - optional past months before the current month (`pastMonthCount`, default 0)
 * - current month through at least two more months, or through `lastReservationDateKey`
 * Profile calendar scrolls to the current month first; past months are above.
 */
export function listProfileCalendarMonthKeys(
  now: Date,
  lastReservationDateKey: string | null,
  options?: { pastMonthCount?: number },
): string[] {
  const pastMonthCount = Math.max(
    0,
    Math.floor(Number(options?.pastMonthCount) || 0),
  );
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const start = new Date(
    currentMonthStart.getFullYear(),
    currentMonthStart.getMonth() - pastMonthCount,
    1,
  );
  let end = new Date(now.getFullYear(), now.getMonth() + 2, 1);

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

/** `YYYY-MM` for the calendar month containing `now`. */
export function profileCalendarCurrentMonthKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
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
