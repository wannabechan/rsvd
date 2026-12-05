/**
 * Bounded SCAN wrapper for Upstash Redis (prefer over KEYS on large sets).
 */

import { getRedis } from "@/lib/redis";

/** Collect keys matching `match` via SCAN (falls back to KEYS if SCAN fails). */
export async function scanRedisKeys(
  match: string,
  count = 100,
): Promise<string[]> {
  const redis = getRedis();
  const found: string[] = [];
  try {
    let cursor: string | number = 0;
    do {
      const result = (await redis.scan(cursor, {
        match,
        count,
      })) as [string | number, string[]];
      const nextCursor = result[0];
      const keys = Array.isArray(result[1]) ? result[1] : [];
      for (const key of keys) {
        if (typeof key === "string" && key) {
          found.push(key);
        }
      }
      cursor =
        typeof nextCursor === "string" || typeof nextCursor === "number"
          ? nextCursor
          : 0;
    } while (String(cursor) !== "0");
    return found;
  } catch (error) {
    console.warn("redis SCAN failed; falling back to KEYS", match, error);
    const keys = (await redis.keys(match)) as string[];
    return Array.isArray(keys) ? keys.filter((key) => typeof key === "string") : [];
  }
}
