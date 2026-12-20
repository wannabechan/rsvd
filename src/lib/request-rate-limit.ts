/**
 * Shared Redis INCR window quotas and client IP extraction.
 * Callers choose fail-open vs fail-closed when Redis is missing or errors.
 */

import { getRedis, isRedisConfigured } from "@/lib/redis";

export function requestClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first.slice(0, 128);
    }
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return (realIp || "unknown").slice(0, 128);
}

export async function consumeRedisWindowQuota(input: {
  key: string;
  max: number;
  windowSec: number;
  failOpen: boolean;
}): Promise<boolean> {
  if (!input.key) {
    return false;
  }
  if (!isRedisConfigured()) {
    return input.failOpen;
  }
  try {
    const redis = getRedis();
    const count = await redis.incr(input.key);
    if (count === 1) {
      await redis.expire(input.key, input.windowSec);
    }
    return count <= input.max;
  } catch {
    return input.failOpen;
  }
}
