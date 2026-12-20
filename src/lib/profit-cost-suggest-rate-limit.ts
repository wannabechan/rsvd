/**
 * Per-owner rate limit for hybrid cost suggest endpoints (account / tax / name-match).
 * Fail-open when Redis is unavailable so UX still works.
 *
 * Evidence Pass-2 AI uses a separate, fail-closed budget so OpenAI spend cannot
 * run unbounded when Redis is down.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  PROFIT_COST_SUGGEST_RATE_LIMIT_MAX,
  PROFIT_COST_SUGGEST_RATE_LIMIT_WINDOW_SEC,
  PROFIT_EVIDENCE_AI_RATE_LIMIT_MAX,
  PROFIT_EVIDENCE_AI_RATE_LIMIT_WINDOW_SEC,
} from "@/domain/profit-management";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const SUGGEST_KEY_PREFIX = "rsvd:profit:suggest-rl:v1:";
const EVIDENCE_AI_KEY_PREFIX = "rsvd:profit:evidence-ai-rl:v1:";

async function consumeQuota(input: {
  ownerEmail: string;
  keyPrefix: string;
  max: number;
  windowSec: number;
  failOpen: boolean;
}): Promise<boolean> {
  const email = normalizeEmail(input.ownerEmail);
  if (!email) {
    return false;
  }
  if (!isRedisConfigured()) {
    return input.failOpen;
  }
  try {
    const redis = getRedis();
    const key = `${input.keyPrefix}${email}`;
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, input.windowSec);
    }
    return count <= input.max;
  } catch {
    return input.failOpen;
  }
}

export async function consumeProfitCostSuggestQuota(
  ownerEmail: string,
): Promise<boolean> {
  return consumeQuota({
    ownerEmail,
    keyPrefix: SUGGEST_KEY_PREFIX,
    max: PROFIT_COST_SUGGEST_RATE_LIMIT_MAX,
    windowSec: PROFIT_COST_SUGGEST_RATE_LIMIT_WINDOW_SEC,
    failOpen: true,
  });
}

/** Pass-2 evidence AI — fail-closed when Redis is unavailable. */
export async function consumeProfitEvidenceAiQuota(
  ownerEmail: string,
): Promise<boolean> {
  return consumeQuota({
    ownerEmail,
    keyPrefix: EVIDENCE_AI_KEY_PREFIX,
    max: PROFIT_EVIDENCE_AI_RATE_LIMIT_MAX,
    windowSec: PROFIT_EVIDENCE_AI_RATE_LIMIT_WINDOW_SEC,
    failOpen: false,
  });
}
