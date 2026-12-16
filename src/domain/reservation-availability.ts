/**
 * Reservation calendar availability — bookable dates/times from owner rules.
 * Keep free of React/Next/DOM.
 */

import {
  createEmptyWeekSchedule,
  minutesToTimeString,
  timeStringToMinutes,
  type ExceptionDateRange,
  type ExceptionKind,
  type TimeSlot,
  type WeekdayKey,
  type WeekdaySchedule,
} from "./admin-space.ts";

/** Public booking rules carried on SpaceItem for reservation chat. */
export type SpaceBookingRules = {
  bookingBufferDays: number;
  maxBookingDays: number;
  /** Inclusive guest-count bounds for a single reservation. */
  minPartySize: number;
  maxPartySize: number;
  weeklyHours: Record<WeekdayKey, WeekdaySchedule>;
  exceptions: ExceptionDateRange[];
};

/**
 * Occupancy for a start time on a date.
 * Key: `${YYYY-MM-DD}T${HH:mm}` → reserved count.
 */
export type ReservationOccupancyMap = Readonly<Record<string, number>>;

/**
 * External close overlay (e.g. linked RSV Club).
 * Key: `${YYYY-MM-DD}T${HH:mm}` → why that start must not be bookable.
 * - sold_out: capacity / closed / unknown non-lead block
 * - lead_days: Club reservation lead (incl. slot extras); Catchtable may soft-exception
 */
export type ExternalSlotClosureReason = "sold_out" | "lead_days";

export type ExternalSlotClosure = {
  reason: ExternalSlotClosureReason;
  /** Effective Club lead days when reason is lead_days. */
  policyDays?: number;
};

export type ReservationSlotClosureMap = Readonly<
  Record<string, ExternalSlotClosure>
>;

export function isExternallyClosed(
  closures: ReservationSlotClosureMap,
  dateKey: string,
  time: string,
): boolean {
  return closures[occupancyKey(dateKey, time)] != null;
}

export type DayAvailability = "unavailable" | "soldOut" | "available";

export type BookableTimeOption = {
  time: string; // HH:mm
  slotId: string;
  maxReservations: number;
  reservedCount: number;
  soldOut: boolean;
};

export type BookableTimeGroup = {
  slotId: string;
  start: string;
  end: string;
  times: BookableTimeOption[];
};

const JS_DAY_TO_WEEKDAY: WeekdayKey[] = [
  "sun",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
];

export function createEmptySpaceBooking(): SpaceBookingRules {
  return {
    bookingBufferDays: 0,
    maxBookingDays: 30,
    minPartySize: 1,
    maxPartySize: 6,
    weeklyHours: createEmptyWeekSchedule(),
    exceptions: [],
  };
}

/** Inclusive party-size options from booking min/max (clamped ≥ 1). */
export function listAllowedPartySizes(rules: SpaceBookingRules): number[] {
  const min = Math.max(1, Math.floor(Number(rules.minPartySize) || 1));
  const max = Math.max(min, Math.floor(Number(rules.maxPartySize) || min));
  const sizes: number[] = [];
  for (let size = min; size <= max; size += 1) {
    sizes.push(size);
  }
  return sizes;
}

export function occupancyKey(dateKey: string, time: string): string {
  return `${dateKey}T${time}`;
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Calendar `YYYY-MM-DD` in Asia/Seoul (Catchtable / lead-day “today”). */
export function toSeoulDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function parseDateKey(dateKey: string): Date {
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return new Date(year, month - 1, day);
}

export function addDays(date: Date, days: number): Date {
  const next = startOfLocalDay(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function weekdayKeyFromDate(date: Date): WeekdayKey {
  return JS_DAY_TO_WEEKDAY[date.getDay()] ?? "mon";
}

/** Closed wins when ranges overlap. */
export function exceptionKindOnDate(
  exceptions: readonly ExceptionDateRange[],
  dateKey: string,
): ExceptionKind | null {
  let kind: ExceptionKind | null = null;
  for (const exception of exceptions) {
    if (dateKey < exception.startDate || dateKey > exception.endDate) {
      continue;
    }
    if (exception.kind === "closed") {
      return "closed";
    }
    kind = exception.kind;
  }
  return kind;
}

/**
 * Bookable window: today + bookingBufferDays … today + maxBookingDays (inclusive).
 * “Today” is always the Asia/Seoul calendar date of `today` (Vercel UTC-safe).
 */
export function bookingWindowRange(
  rules: SpaceBookingRules,
  today: Date = new Date(),
): { start: Date; end: Date } {
  const base = parseDateKey(toSeoulDateKey(today));
  const buffer = Math.max(0, Math.floor(rules.bookingBufferDays));
  const maxDays = Math.max(0, Math.floor(rules.maxBookingDays));
  return {
    start: addDays(base, buffer),
    end: addDays(base, maxDays),
  };
}

export function slotsForDate(
  rules: SpaceBookingRules,
  dateKey: string,
): TimeSlot[] {
  const exceptionKind = exceptionKindOnDate(rules.exceptions, dateKey);
  if (exceptionKind === "closed") {
    return [];
  }
  const weekday = weekdayKeyFromDate(parseDateKey(dateKey));
  return rules.weeklyHours[weekday]?.slots ?? [];
}

/** Interval starts in [start, end). */
export function generateIntervalTimes(
  start: string,
  end: string,
  intervalMinutes: number,
): string[] {
  const startMinutes = timeStringToMinutes(start);
  const endMinutes = timeStringToMinutes(end);
  const step = Math.max(1, Math.floor(intervalMinutes));
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) {
    return [];
  }
  if (endMinutes <= startMinutes) {
    return [];
  }
  const times: string[] = [];
  for (let minutes = startMinutes; minutes < endMinutes; minutes += step) {
    times.push(minutesToTimeString(minutes));
  }
  return times;
}

export function listBookableTimeGroups(
  rules: SpaceBookingRules,
  dateKey: string,
  occupancy: ReservationOccupancyMap = {},
  closures: ReservationSlotClosureMap = {},
): BookableTimeGroup[] {
  const slots = slotsForDate(rules, dateKey);
  const groups: BookableTimeGroup[] = [];

  for (const slot of slots) {
    const startTimes = generateIntervalTimes(
      slot.start,
      slot.end,
      slot.intervalMinutes,
    );
    // maxReservations caps the whole period (sum of all start times), not each button.
    let groupReserved = 0;
    for (const time of startTimes) {
      groupReserved += occupancy[occupancyKey(dateKey, time)] ?? 0;
    }
    const groupSoldOut = groupReserved >= slot.maxReservations;
    const times: BookableTimeOption[] = startTimes.map((time) => {
      const closedExternally = isExternallyClosed(closures, dateKey, time);
      return {
        time,
        slotId: slot.id,
        maxReservations: slot.maxReservations,
        reservedCount: groupReserved,
        soldOut: groupSoldOut || closedExternally,
      };
    });
    if (times.length > 0) {
      groups.push({
        slotId: slot.id,
        start: slot.start,
        end: slot.end,
        times,
      });
    }
  }

  return groups;
}

export function dayAvailability(
  rules: SpaceBookingRules,
  dateKey: string,
  today: Date = new Date(),
  occupancy: ReservationOccupancyMap = {},
  closures: ReservationSlotClosureMap = {},
): DayAvailability {
  const { start, end } = bookingWindowRange(rules, today);
  const day = parseDateKey(dateKey);
  if (day < start || day > end) {
    return "unavailable";
  }

  const slots = slotsForDate(rules, dateKey);
  if (slots.length === 0) {
    return "unavailable";
  }

  // Any remaining bookable start time → available; else sold out (X).
  const groups = listBookableTimeGroups(rules, dateKey, occupancy, closures);
  const hasOpen = groups.some((group) =>
    group.times.some((option) => !option.soldOut),
  );
  if (!hasOpen) {
    return "soldOut";
  }
  return "available";
}

/** Live hold that consumes one bookable start-time unit. */
export type ReservationSlotHold = {
  selectedDate: string | null | undefined;
  selectedTime: string | null | undefined;
  requestSubmitted?: boolean | null;
  ownerDecision?: string | null;
};

/**
 * Approved bookings and pending submitted requests hold the slot.
 * Cancelled / rejected / withdrawn rows clear date/time and do not count.
 */
export function reservationHoldsBookableSlot(
  hold: ReservationSlotHold,
): boolean {
  const dateKey =
    typeof hold.selectedDate === "string" ? hold.selectedDate.trim() : "";
  const time =
    typeof hold.selectedTime === "string" ? hold.selectedTime.trim() : "";
  if (!dateKey || !time) {
    return false;
  }
  if (hold.ownerDecision === "approved") {
    return true;
  }
  return Boolean(hold.requestSubmitted) && !hold.ownerDecision;
}

export function buildReservationOccupancyMap(
  holds: readonly ReservationSlotHold[],
): ReservationOccupancyMap {
  const counts: Record<string, number> = {};
  for (const hold of holds) {
    if (!reservationHoldsBookableSlot(hold)) {
      continue;
    }
    const dateKey = hold.selectedDate!.trim();
    const time = hold.selectedTime!.trim();
    const key = occupancyKey(dateKey, time);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Minimum lead time before a start time: within the next hour it cannot be picked. */
export const MIN_BOOKING_LEAD_MINUTES = 60;

/**
 * True when the slot starts less than 1 hour from `now`
 * (Asia/Seoul wall clock, matching the KST date keys used across the app).
 * Slots at or after now + 1 hour stay bookable.
 */
export function isBookableStartTimeTooSoon(
  dateKey: string,
  time: string,
  now: Date = new Date(),
): boolean {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  const timeMatch = /^(\d{2}):(\d{2})/.exec(time.trim());
  if (!dateMatch || !timeMatch) {
    return false;
  }
  const start = new Date(
    `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${timeMatch[1]}:${timeMatch[2]}:00+09:00`,
  );
  if (Number.isNaN(start.getTime())) {
    return false;
  }
  return start.getTime() < now.getTime() + MIN_BOOKING_LEAD_MINUTES * 60_000;
}

/** True when the start time is missing from rules or already at capacity. */
export function isBookableStartTimeSoldOut(
  rules: SpaceBookingRules,
  dateKey: string,
  time: string,
  occupancy: ReservationOccupancyMap = {},
  closures: ReservationSlotClosureMap = {},
): boolean {
  const normalizedTime = time.trim();
  if (!dateKey.trim() || !normalizedTime) {
    return true;
  }
  const option = listBookableTimeGroups(rules, dateKey, occupancy, closures)
    .flatMap((group) => group.times)
    .find((row) => row.time === normalizedTime);
  return !option || option.soldOut;
}

/**
 * Why a start cannot be booked — splits RSVD buffer / Club external close
 * from true capacity sold-out, for Catchtable assist copy.
 */
export type BookableStartBlockKind =
  | "outside_window"
  | "not_scheduled"
  | "capacity"
  | "external_closure"
  | "too_soon";

export function classifyBookableStartBlock(
  rules: SpaceBookingRules,
  dateKey: string,
  time: string,
  occupancy: ReservationOccupancyMap = {},
  closures: ReservationSlotClosureMap = {},
  now: Date = new Date(),
): BookableStartBlockKind | null {
  const key = dateKey.trim();
  const normalizedTime = time.trim();
  if (!key || !normalizedTime) {
    return "not_scheduled";
  }

  const day = parseDateKey(key);
  const { start, end } = bookingWindowRange(rules, now);
  if (day < start || day > end) {
    return "outside_window";
  }

  if (isBookableStartTimeTooSoon(key, normalizedTime, now)) {
    return "too_soon";
  }

  const optionWithoutClosures = listBookableTimeGroups(
    rules,
    key,
    occupancy,
    {},
  )
    .flatMap((group) => group.times)
    .find((row) => row.time === normalizedTime);
  if (!optionWithoutClosures) {
    return "not_scheduled";
  }
  if (optionWithoutClosures.soldOut) {
    return "capacity";
  }
  if (isExternallyClosed(closures, key, normalizedTime)) {
    return "external_closure";
  }
  return null;
}

export type ClubBlockedByDate = Readonly<
  Record<
    string,
    Readonly<
      Record<
        string,
        {
          reason?: unknown;
          policyDays?: unknown;
        }
      >
    >
  >
>;

/**
 * Build closures for RSVD starts that Club does not list as available.
 * Prefer typed `blockedByDate` (lead_days vs sold_out); legacy available-only
 * gaps become sold_out.
 */
export function buildClubSlotClosures(
  rules: SpaceBookingRules,
  availableByDate: Readonly<Record<string, readonly string[]>>,
  fromDateKey: string,
  untilDateKey: string,
  blockedByDate: ClubBlockedByDate = {},
): ReservationSlotClosureMap {
  const closures: Record<string, ExternalSlotClosure> = {};
  let cursor = parseDateKey(fromDateKey);
  const end = parseDateKey(untilDateKey);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) {
    return closures;
  }
  while (cursor <= end) {
    const dateKey = toDateKey(cursor);
    const available = new Set(
      (availableByDate[dateKey] ?? []).map((time) => time.trim()).filter(Boolean),
    );
    const dayBlocked = blockedByDate[dateKey] ?? {};
    for (const slot of slotsForDate(rules, dateKey)) {
      for (const time of generateIntervalTimes(
        slot.start,
        slot.end,
        slot.intervalMinutes,
      )) {
        if (available.has(time)) {
          continue;
        }
        const typed = dayBlocked[time];
        const reasonRaw =
          typed && typeof typed.reason === "string" ? typed.reason : "";
        if (reasonRaw === "lead_days") {
          const policyDays = Math.max(
            0,
            Math.floor(Number(typed?.policyDays) || 0),
          );
          closures[occupancyKey(dateKey, time)] = {
            reason: "lead_days",
            ...(policyDays > 0 ? { policyDays } : {}),
          };
        } else {
          closures[occupancyKey(dateKey, time)] = { reason: "sold_out" };
        }
      }
    }
    cursor = addDays(cursor, 1);
  }
  return closures;
}

/** Drop lead_days closures only (Catchtable 예외 등록). */
export function omitLeadDayClosures(
  closures: ReservationSlotClosureMap,
): ReservationSlotClosureMap {
  const next: Record<string, ExternalSlotClosure> = {};
  for (const [key, value] of Object.entries(closures)) {
    if (value.reason === "lead_days") {
      continue;
    }
    next[key] = value;
  }
  return next;
}

export function parseClubAvailableByDate(
  raw: unknown,
): Record<string, string[]> {
  if (!raw || typeof raw !== "object") {
    return {};
  }
  const out: Record<string, string[]> = {};
  for (const [dateKey, times] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      continue;
    }
    if (!Array.isArray(times)) {
      out[dateKey] = [];
      continue;
    }
    out[dateKey] = times
      .map((time) => (typeof time === "string" ? time.trim() : ""))
      .filter((time) => /^\d{2}:\d{2}$/.test(time));
  }
  return out;
}

/** Parse Club blockedByDate → { date: { time: { reason, policyDays? } } }. */
export function parseClubBlockedByDate(raw: unknown): ClubBlockedByDate {
  if (!raw || typeof raw !== "object") {
    return {};
  }
  const out: Record<
    string,
    Record<string, { reason?: string; policyDays?: number }>
  > = {};
  for (const [dateKey, times] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !times || typeof times !== "object") {
      continue;
    }
    const day: Record<string, { reason?: string; policyDays?: number }> = {};
    for (const [time, block] of Object.entries(
      times as Record<string, unknown>,
    )) {
      if (!/^\d{2}:\d{2}$/.test(time.trim()) || !block || typeof block !== "object") {
        continue;
      }
      const row = block as Record<string, unknown>;
      const reason =
        row.reason === "lead_days" || row.reason === "sold_out"
          ? row.reason
          : "sold_out";
      const policyDays = Math.floor(Number(row.policyDays) || 0);
      day[time.trim()] = {
        reason,
        ...(reason === "lead_days" && policyDays > 0 ? { policyDays } : {}),
      };
    }
    if (Object.keys(day).length > 0) {
      out[dateKey] = day;
    }
  }
  return out;
}
