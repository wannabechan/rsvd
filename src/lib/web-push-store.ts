/**
 * Redis persistence for user Web Push subscriptions.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  mergePushSubscriptions,
  normalizePushSubscriptionInput,
  type StoredPushSubscription,
} from "@/domain/web-push";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const KEY_PREFIX = "rsvd:web-push:subs:v1:";

function keyForEmail(email: string): string {
  return `${KEY_PREFIX}${normalizeEmail(email)}`;
}

export async function listPushSubscriptionsForUser(
  email: string,
): Promise<StoredPushSubscription[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return [];
  }
  const raw =
    (await getRedis().get<StoredPushSubscription[]>(keyForEmail(normalized))) ??
    [];
  if (!Array.isArray(raw)) {
    return [];
  }
  const valid: StoredPushSubscription[] = [];
  for (const row of raw) {
    const parsed = normalizePushSubscriptionInput(row, row?.updatedAt);
    if (parsed) {
      valid.push(parsed);
    }
  }
  return valid;
}

export async function upsertPushSubscriptionForUser(
  email: string,
  subscription: StoredPushSubscription,
): Promise<StoredPushSubscription[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return [];
  }
  const existing = await listPushSubscriptionsForUser(normalized);
  const next = mergePushSubscriptions(existing, subscription);
  await getRedis().set(keyForEmail(normalized), next);
  return next;
}

export async function removePushSubscriptionForUser(
  email: string,
  endpoint: string,
): Promise<StoredPushSubscription[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const normalized = normalizeEmail(email);
  const trimmedEndpoint = endpoint.trim();
  if (!normalized || !trimmedEndpoint) {
    return [];
  }
  const existing = await listPushSubscriptionsForUser(normalized);
  const next = existing.filter((item) => item.endpoint !== trimmedEndpoint);
  if (next.length === 0) {
    await getRedis().del(keyForEmail(normalized));
  } else if (next.length !== existing.length) {
    await getRedis().set(keyForEmail(normalized), next);
  }
  return next;
}
