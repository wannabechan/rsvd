/**
 * Redis store for owner 손익관리 monthly VAT-excluded sales (per space).
 */

import { getRedis, isRedisConfigured } from "@/lib/redis";

const KEY_PREFIX = "rsvd:profit:sales:v1:";
const PERIOD_YM_RE = /^\d{4}-\d{2}$/;

function keyForSpace(spaceId: string): string {
  return `${KEY_PREFIX}${spaceId.trim()}`;
}

export async function listProfitSalesForSpace(
  spaceId: string,
): Promise<Record<string, number>> {
  if (!isRedisConfigured()) {
    return {};
  }
  const id = spaceId.trim();
  if (!id) {
    return {};
  }
  const raw =
    (await getRedis().get<Record<string, unknown>>(keyForSpace(id))) ?? {};
  const out: Record<string, number> = {};
  for (const [ym, val] of Object.entries(raw)) {
    if (
      PERIOD_YM_RE.test(ym) &&
      typeof val === "number" &&
      Number.isFinite(val) &&
      Number.isInteger(val) &&
      val >= 0
    ) {
      out[ym] = val;
    }
  }
  return out;
}

export async function setProfitSalesForSpacePeriod(
  spaceId: string,
  periodYm: string,
  amount: number | null,
): Promise<Record<string, number>> {
  const id = spaceId.trim();
  const ym = periodYm.trim();
  if (!isRedisConfigured() || !id || !PERIOD_YM_RE.test(ym)) {
    return {};
  }
  const current = await listProfitSalesForSpace(id);
  const next = { ...current };
  if (amount === null) {
    delete next[ym];
  } else if (Number.isFinite(amount) && Number.isInteger(amount) && amount >= 0) {
    next[ym] = amount;
  }
  await getRedis().set(keyForSpace(id), next);
  return next;
}

export async function deleteProfitSalesForSpaceIds(
  spaceIds: readonly string[],
): Promise<void> {
  if (!isRedisConfigured() || spaceIds.length === 0) {
    return;
  }
  const redis = getRedis();
  await Promise.all(
    spaceIds.map((spaceId) => {
      const id = spaceId.trim();
      if (!id) {
        return Promise.resolve();
      }
      return redis.del(keyForSpace(id));
    }),
  );
}
