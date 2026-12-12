/**
 * Persist per-owner store thumbnail display order in Redis.
 */

import { normalizeEmail } from "@/domain/auth";
import { getRedis, isRedisConfigured } from "@/lib/redis";

function orderKey(email: string): string {
  return `rsvd:owner:space-order:${normalizeEmail(email)}`;
}

export async function getOwnerSpaceOrderIds(
  email: string,
): Promise<string[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return [];
  }
  const raw = await getRedis().get<string[] | null>(orderKey(normalized));
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((id): id is string => typeof id === "string")
    .map((id) => id.trim())
    .filter(Boolean);
}

export async function setOwnerSpaceOrderIds(
  email: string,
  spaceIds: readonly string[],
): Promise<void> {
  if (!isRedisConfigured()) {
    throw new Error("Redis is not configured");
  }
  const normalized = normalizeEmail(email);
  if (!normalized) {
    throw new Error("Invalid owner email");
  }
  await getRedis().set(orderKey(normalized), [...spaceIds]);
}
