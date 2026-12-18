/**
 * Redis cache for Club-native holds so past days stay on the owner calendar
 * after Club `/holds` stops returning them.
 */

import {
  filterRsvClubHoldsByDateRange,
  mergeCachedRsvClubHolds,
  type RsvClubNativeHold,
} from "@/domain/rsvclub-holds";
import { toSeoulDateKey } from "@/domain/reservation-availability";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const KEY_PREFIX = "rsvd:rsvclub:holds-cache:v1:";

function cacheKey(spaceId: string): string {
  return `${KEY_PREFIX}${spaceId.trim()}`;
}

function isHoldRow(row: unknown): row is RsvClubNativeHold {
  if (!row || typeof row !== "object") {
    return false;
  }
  const hold = row as Record<string, unknown>;
  return (
    typeof hold.id === "string" &&
    typeof hold.spaceId === "string" &&
    typeof hold.spaceName === "string" &&
    typeof hold.dateKey === "string" &&
    typeof hold.time === "string" &&
    typeof hold.guestCount === "number" &&
    typeof hold.guestName === "string" &&
    typeof hold.guestPhone === "string"
  );
}

export async function readCachedRsvClubHolds(
  spaceId: string,
): Promise<RsvClubNativeHold[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const sid = spaceId.trim();
  if (!sid) {
    return [];
  }
  const raw = (await getRedis().get<unknown>(cacheKey(sid))) ?? [];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(isHoldRow).filter((row) => row.spaceId === sid);
}

export async function writeCachedRsvClubHolds(
  spaceId: string,
  holds: readonly RsvClubNativeHold[],
): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const sid = spaceId.trim();
  if (!sid) {
    return;
  }
  await getRedis().set(
    cacheKey(sid),
    holds.filter((row) => row.spaceId === sid),
  );
}

/**
 * Upsert Club poll into Redis cache and return holds in `[from, to]`.
 * On Club fetch failure, return prior cache filtered to the range (no write).
 */
export async function mergeAndPersistRsvClubHolds(input: {
  spaceId: string;
  spaceName: string;
  fromDateKey: string;
  toDateKey: string;
  fetched: readonly RsvClubNativeHold[] | null;
  now?: Date;
}): Promise<RsvClubNativeHold[]> {
  const spaceId = input.spaceId.trim();
  const fromDateKey = input.fromDateKey.trim();
  const toDateKey = input.toDateKey.trim();
  if (!spaceId || !fromDateKey || !toDateKey) {
    return [];
  }

  const cached = await readCachedRsvClubHolds(spaceId);
  if (input.fetched == null) {
    return filterRsvClubHoldsByDateRange(cached, fromDateKey, toDateKey);
  }

  const merged = mergeCachedRsvClubHolds({
    cached,
    fetched: input.fetched,
    fromDateKey,
    toDateKey,
    // Club + calendar use Asia/Seoul; UTC server midnight must not drop “yesterday”.
    todayKey: toSeoulDateKey(input.now ?? new Date()),
    spaceId,
    spaceName: input.spaceName,
  });
  await writeCachedRsvClubHolds(spaceId, merged);
  return filterRsvClubHoldsByDateRange(merged, fromDateKey, toDateKey);
}
