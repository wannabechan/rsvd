/**
 * Per-owner rate limit for hybrid cost suggest endpoints (account / tax / name-match).
 * Fail-open when Redis is unavailable so UX still works.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  PROFIT_COST_SUGGEST_RATE_LIMIT_MAX,
  PROFIT_COST_SUGGEST_RATE_LIMIT_WINDOW_SEC,
} from "@/domain/profit-management";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const KEY_PREFIX = "rsvd:profit:suggest-rl:v1:";

export async function consumeProfitCostSuggestQuota(
  ownerEmail: string,
): Promise<boolean> {
  const email = normalizeEmail(ownerEmail);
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
      await redis.expire(key, PROFIT_COST_SUGGEST_RATE_LIMIT_WINDOW_SEC);
    }
    return count <= PROFIT_COST_SUGGEST_RATE_LIMIT_MAX;
  } catch {
    return true;
  }
}
