/**
 * Bounded SCAN wrapper for Upstash Redis (prefer over KEYS on large sets).
 */

import { escapeGlobPattern } from "@/domain/glob-escape";
import { getRedis } from "@/lib/redis";

/** Escape Redis glob metacharacters so user input cannot widen a MATCH. */
export function escapeRedisGlob(value: string): string {
  return escapeGlobPattern(value);
}

/**
 * SCAN keys that start with `prefix` and end with `suffix`.
 * MATCH uses escaped literals; results are filtered again so glob leftovers
 * cannot leak another user's keys.
 */
export async function scanRedisKeysWithAffixes(
  prefix: string,
  suffix = "",
): Promise<string[]> {
  const match = `${escapeRedisGlob(prefix)}*${escapeRedisGlob(suffix)}`;
  const keys = await scanRedisKeys(match);
  return keys.filter(
    (key) => key.startsWith(prefix) && (suffix === "" || key.endsWith(suffix)),
  );
}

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
