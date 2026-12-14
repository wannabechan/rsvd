/**
 * Per-actor rate limit for 관리자예약 user directory search.
 * Fail-open when Redis is unavailable.
 */

import { normalizeEmail } from "@/domain/auth";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const KEY_PREFIX = "rsvd:admin-res:user-search-rl:v1:";
const WINDOW_SEC = 60;
const MAX_PER_WINDOW = 40;

export async function consumeAdminReservationUserSearchQuota(
  actorEmail: string,
): Promise<boolean> {
  const email = normalizeEmail(actorEmail);
  if (!email) {
    return false;
  }
  if (!isRedisConfigured()) {
    return true;
  }
  try {
    const redis = getRedis();
    const key = `${KEY_PREFIX}${email}`;
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, WINDOW_SEC);
    }
    return count <= MAX_PER_WINDOW;
  } catch {
    return true;
  }
}
