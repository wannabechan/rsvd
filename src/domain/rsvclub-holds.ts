/**
 * Club-native reservation holds for RSVD owner calendar merge.
 * Keep free of React/Next/DOM.
 */

import type { OwnerStoreDayReservation } from "./profile-calendar.ts";
import {
  addDays,
  toDateKey as formatDateKey,
} from "./reservation-availability.ts";

/** Poll while owner/staff calendar page is open. */
export const RSV_CLUB_HOLDS_POLL_MS = 15_000;
/** Reject / clamp partner holds queries wider than this (DoS / scan guard). */
export const RSV_CLUB_HOLDS_MAX_RANGE_DAYS = 186;
const MAX_HOLD_NAME_LEN = 100;
const MAX_HOLD_PHONE_LEN = 32;

/** Calendar default window: month start → today+120d (within max range). */
export function defaultRsvClubHoldsDateRange(
  now: Date = new Date(),
): { fromDateKey: string; toDateKey: string } {
  const today = formatDateKey(now);
  const fromDateKey = `${today.slice(0, 8)}01`;
  const untilDateKey = formatDateKey(addDays(now, 120));
  return clampRsvClubHoldsDateRange(fromDateKey, untilDateKey) ?? {
    fromDateKey,
    toDateKey: fromDateKey,
  };
}

/**
 * Validate YYYY-MM-DD pair and clamp span to {@link RSV_CLUB_HOLDS_MAX_RANGE_DAYS}.
 * Returns null when either side is malformed or from > to.
 */
export function clampRsvClubHoldsDateRange(
  fromDateKey: string,
  toDateKey: string,
): { fromDateKey: string; toDateKey: string } | null {
  const from = fromDateKey.trim();
  const to = toDateKey.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return null;
  }
  if (from > to) {
    return null;
  }
  const fromDate = new Date(`${from}T12:00:00+09:00`);
  if (Number.isNaN(fromDate.getTime())) {
    return null;
  }
  const maxTo = formatDateKey(addDays(fromDate, RSV_CLUB_HOLDS_MAX_RANGE_DAYS));
  return { fromDateKey: from, toDateKey: to > maxTo ? maxTo : to };
}

export type RsvClubNativeHold = {
  id: string;
  /** RSVD catalog space id (mapped from Club link). */
  spaceId: string;
  spaceName: string;
  dateKey: string;
  time: string;
  guestCount: number;
  guestName: string;
  guestPhone: string;
};

export function parseRsvClubNativeHolds(
  raw: unknown,
  meta: { spaceId: string; spaceName: string },
): RsvClubNativeHold[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const spaceId = meta.spaceId.trim();
  const spaceName = meta.spaceName.trim() || "매장";
  if (!spaceId) {
    return [];
  }
  const out: RsvClubNativeHold[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const item = row as Record<string, unknown>;
    // Partner API already excludes source=rsvd; ignore if a row is tagged.
    if (item.source === "rsvd") {
      continue;
    }
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const dateKey = typeof item.date === "string" ? item.date.trim() : "";
    const time =
      typeof item.startTime === "string" ? item.startTime.trim() : "";
    const guestCount = Math.floor(Number(item.guestCount) || 0);
    const guestName = (
      typeof item.guestName === "string" ? item.guestName.trim() : ""
    ).slice(0, MAX_HOLD_NAME_LEN);
    const guestPhone = (
      typeof item.guestPhone === "string" ? item.guestPhone.trim() : ""
    ).slice(0, MAX_HOLD_PHONE_LEN);
    if (
      !id ||
      id.length > 64 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
      !/^\d{2}:\d{2}/.test(time) ||
      guestCount < 1 ||
      guestCount > 100
    ) {
      continue;
    }
    out.push({
      id,
      spaceId,
      spaceName,
      dateKey,
      time: time.slice(0, 5),
      guestCount,
      guestName: guestName || "예약",
      guestPhone,
    });
  }
  return out;
}

/** Synthetic guest key so day-modal rows stay unique without an RSVD thread. */
export function clubHoldGuestEmail(holdId: string): string {
  return `club-hold:${holdId.trim()}`;
}

export function isClubHoldGuestEmail(email: string): boolean {
  return email.trim().toLowerCase().startsWith("club-hold:");
}

export function clubHoldsToOwnerDayReservations(
  holds: readonly RsvClubNativeHold[],
): OwnerStoreDayReservation[] {
  return holds.map((hold) => ({
    spaceId: hold.spaceId,
    spaceName: hold.spaceName,
    guestEmail: clubHoldGuestEmail(hold.id),
    guestNickname: hold.guestName,
    dateKey: hold.dateKey,
    time: hold.time,
    partySize: hold.guestCount,
  }));
}

/** True when a Club-native hold is the same booking as an RSVD approved row. */
export function clubHoldMatchesRsvdReservation(
  hold: RsvClubNativeHold,
  row: Pick<
    OwnerStoreDayReservation,
    | "spaceId"
    | "dateKey"
    | "time"
    | "partySize"
    | "guestNickname"
    | "rsvClubReservationId"
  >,
): boolean {
  if (hold.spaceId !== row.spaceId) {
    return false;
  }
  const clubId = String(row.rsvClubReservationId ?? "").trim();
  if (clubId && clubId === hold.id) {
    return true;
  }
  // Fallback when Club omitted source=rsvd but still shows the synced name.
  if (hold.dateKey !== row.dateKey || hold.time !== row.time) {
    return false;
  }
  if (
    row.partySize != null &&
    hold.guestCount > 0 &&
    hold.guestCount !== row.partySize
  ) {
    return false;
  }
  return /\|\s*rsvd\.\s*$/i.test(hold.guestName);
}

export function mergeOwnerTeamCountsWithClubHolds(
  rsvdCounts: Readonly<Record<string, number>>,
  holds: readonly RsvClubNativeHold[],
  rsvdRows?: readonly OwnerStoreDayReservation[],
): Record<string, number> {
  const counts: Record<string, number> = { ...rsvdCounts };
  const rows = rsvdRows ?? [];
  for (const hold of holds) {
    if (rows.some((row) => clubHoldMatchesRsvdReservation(hold, row))) {
      continue;
    }
    counts[hold.dateKey] = (counts[hold.dateKey] ?? 0) + 1;
  }
  return counts;
}

export function mergeOwnerDayReservationsWithClubHolds(
  rsvdRows: readonly OwnerStoreDayReservation[],
  holds: readonly RsvClubNativeHold[],
  dateKey: string,
): OwnerStoreDayReservation[] {
  const key = dateKey.trim();
  const dayRsvd = rsvdRows.filter((row) => row.dateKey === key);
  const clubRows = clubHoldsToOwnerDayReservations(
    holds.filter(
      (hold) =>
        hold.dateKey === key &&
        !dayRsvd.some((row) => clubHoldMatchesRsvdReservation(hold, row)),
    ),
  );
  return [...dayRsvd, ...clubRows].sort(
    (a, b) =>
      a.time.localeCompare(b.time) ||
      a.guestNickname.localeCompare(b.guestNickname, "ko"),
  );
}
