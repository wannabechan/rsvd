/**
 * Club-native reservation holds for RSVD owner calendar merge.
 * Keep free of React/Next/DOM.
 */

import type { OwnerStoreDayReservation } from "./profile-calendar.ts";
import {
  addDays,
  parseDateKey,
  toSeoulDateKey,
} from "./reservation-availability.ts";

/** Poll while owner/staff calendar page is open. */
export const RSV_CLUB_HOLDS_POLL_MS = 15_000;
/** Keep Club-native past holds this many Seoul days (≈2 months). */
export const RSV_CLUB_HOLDS_PAST_RETENTION_DAYS = 60;
/** Forward poll window from Seoul today. */
export const RSV_CLUB_HOLDS_FUTURE_WINDOW_DAYS = 120;
/**
 * Reject / clamp partner holds queries wider than past+future windows
 * (DoS / scan guard).
 */
export const RSV_CLUB_HOLDS_MAX_RANGE_DAYS =
  RSV_CLUB_HOLDS_PAST_RETENTION_DAYS + RSV_CLUB_HOLDS_FUTURE_WINDOW_DAYS;
const MAX_HOLD_NAME_LEN = 100;
const MAX_HOLD_PHONE_LEN = 32;

/**
 * Default Club holds window (Asia/Seoul):
 * `today − {@link RSV_CLUB_HOLDS_PAST_RETENTION_DAYS}` →
 * `today + {@link RSV_CLUB_HOLDS_FUTURE_WINDOW_DAYS}`.
 * Cache prune uses the same `from` so older snapshots drop after ~2 months.
 */
export function defaultRsvClubHoldsDateRange(
  now: Date = new Date(),
): { fromDateKey: string; toDateKey: string } {
  const today = toSeoulDateKey(now);
  const todayDate = parseDateKey(today);
  const fromDateKey = toSeoulDateKey(
    addDays(todayDate, -RSV_CLUB_HOLDS_PAST_RETENTION_DAYS),
  );
  const untilDateKey = toSeoulDateKey(
    addDays(todayDate, RSV_CLUB_HOLDS_FUTURE_WINDOW_DAYS),
  );
  return clampRsvClubHoldsDateRange(fromDateKey, untilDateKey) ?? {
    fromDateKey: today,
    toDateKey: today,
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
  const maxTo = toSeoulDateKey(addDays(fromDate, RSV_CLUB_HOLDS_MAX_RANGE_DAYS));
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
  // Same order as listOwnerStoreReservationsForDate: time → store → nickname.
  return [...dayRsvd, ...clubRows].sort(
    (a, b) =>
      a.time.localeCompare(b.time) ||
      a.spaceName.localeCompare(b.spaceName, "ko") ||
      a.guestNickname.localeCompare(b.guestNickname, "ko"),
  );
}

/**
 * Merge Club `/holds` poll into a local cache for one space.
 *
 * - Fetched rows upsert by id (latest Club payload wins).
 * - Missing from fetch, `dateKey < today` (Asia/Seoul): **keep** (Club often drops past).
 * - Missing from fetch, `dateKey >= today` (Asia/Seoul): **drop** (cancel / move away).
 * - Outside `[fromDateKey, toDateKey]`: keep as-is until pruned by a later window.
 * - After merge, drop rows with `dateKey < fromDateKey`
 *   (past-retention window prune, typically today−60d Seoul).
 */
export function mergeCachedRsvClubHolds(input: {
  cached: readonly RsvClubNativeHold[];
  fetched: readonly RsvClubNativeHold[];
  fromDateKey: string;
  toDateKey: string;
  todayKey: string;
  spaceId: string;
  spaceName: string;
}): RsvClubNativeHold[] {
  const from = input.fromDateKey.trim();
  const to = input.toDateKey.trim();
  const today = input.todayKey.trim();
  const spaceId = input.spaceId.trim();
  const spaceName = input.spaceName.trim() || "매장";
  if (
    !spaceId ||
    !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(today) ||
    from > to
  ) {
    return [...input.cached];
  }

  const fetchedById = new Map<string, RsvClubNativeHold>();
  for (const hold of input.fetched) {
    if (hold.spaceId !== spaceId || !hold.id) {
      continue;
    }
    fetchedById.set(hold.id, {
      ...hold,
      spaceId,
      spaceName: hold.spaceName.trim() || spaceName,
    });
  }

  const nextById = new Map<string, RsvClubNativeHold>();

  for (const hold of input.cached) {
    if (hold.spaceId !== spaceId || !hold.id) {
      continue;
    }
    // Prune rows that fell before the active calendar window.
    if (hold.dateKey < from) {
      continue;
    }
    const fresh = fetchedById.get(hold.id);
    if (fresh) {
      nextById.set(hold.id, fresh);
      continue;
    }
    const inWindow = hold.dateKey >= from && hold.dateKey <= to;
    if (!inWindow) {
      // Outside this poll window — keep until a wider/later prune.
      nextById.set(hold.id, {
        ...hold,
        spaceId,
        spaceName: hold.spaceName.trim() || spaceName,
      });
      continue;
    }
    if (hold.dateKey < today) {
      // Past day disappeared from Club → retain last known snapshot.
      nextById.set(hold.id, {
        ...hold,
        spaceId,
        spaceName: hold.spaceName.trim() || spaceName,
      });
    }
    // Today/future missing → cancelled or moved; drop.
  }

  for (const [id, hold] of fetchedById) {
    nextById.set(id, hold);
  }

  return [...nextById.values()].sort(
    (a, b) =>
      a.dateKey.localeCompare(b.dateKey) ||
      a.time.localeCompare(b.time) ||
      a.id.localeCompare(b.id),
  );
}

/** Filter cached/merged holds to the requested calendar range. */
export function filterRsvClubHoldsByDateRange(
  holds: readonly RsvClubNativeHold[],
  fromDateKey: string,
  toDateKey: string,
): RsvClubNativeHold[] {
  const from = fromDateKey.trim();
  const to = toDateKey.trim();
  return holds.filter(
    (hold) => hold.dateKey >= from && hold.dateKey <= to,
  );
}
