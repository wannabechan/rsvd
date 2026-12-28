/**
 * Redis store for owner 손익관리 cost entries (per space).
 */

import { normalizeEmail } from "@/domain/auth";
import {
  createProfitCostId,
  isKnownProfitCostPaymentMethod,
  isProfitCostEntryOwnedByEmail,
  normalizeProfitCostEntry,
  normalizeProfitCostNameForStorage,
  sortProfitCostEntriesForList,
  type ProfitCostEntry,
} from "@/domain/profit-management";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const KEY_PREFIX = "rsvd:profit:costs:v1:";

function keyForSpace(spaceId: string): string {
  return `${KEY_PREFIX}${spaceId.trim()}`;
}

async function readSpace(spaceId: string): Promise<ProfitCostEntry[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const id = spaceId.trim();
  if (!id) {
    return [];
  }
  const rows =
    (await getRedis().get<Array<Partial<ProfitCostEntry>>>(keyForSpace(id))) ??
    [];
  let needsBackfill = false;
  const normalized: ProfitCostEntry[] = [];
  for (const row of rows) {
    const rawMethod =
      typeof row?.paymentMethod === "string" ? row.paymentMethod.trim() : "";
    if (!isKnownProfitCostPaymentMethod(rawMethod)) {
      needsBackfill = true;
    }
    const rawLink =
      typeof row?.purchaseLink === "string" ? row.purchaseLink.trim() : "";
    const rawOption =
      typeof row?.purchaseOption === "string" ? row.purchaseOption.trim() : "";
    const entry = normalizeProfitCostEntry(row);
    if (entry) {
      if (entry.purchaseLink !== rawLink || entry.purchaseOption !== rawOption) {
        needsBackfill = true;
      }
      normalized.push(entry);
    }
  }
  if (needsBackfill && normalized.length > 0) {
    await writeSpace(id, normalized);
  }
  return normalized;
}

async function writeSpace(
  spaceId: string,
  rows: readonly ProfitCostEntry[],
): Promise<void> {
  await getRedis().set(keyForSpace(spaceId), [...rows]);
}

export async function listProfitCostsForSpace(
  spaceId: string,
): Promise<ProfitCostEntry[]> {
  return sortProfitCostEntriesForList(await readSpace(spaceId));
}

/**
 * Persist missing `authorEmail` on legacy rows.
 * Cost desk create was owner-only, so the space admin email is the registrant.
 */
export async function ensureProfitCostAuthorEmailsForSpace(
  spaceId: string,
  storeAdminEmail: string,
): Promise<ProfitCostEntry[]> {
  const sid = spaceId.trim();
  const email = normalizeEmail(storeAdminEmail);
  if (!sid || !email.includes("@") || !isRedisConfigured()) {
    return listProfitCostsForSpace(sid);
  }
  const rows = await readSpace(sid);
  let changed = false;
  const next = rows.map((row) => {
    if (row.authorEmail) {
      return row;
    }
    const filled = normalizeProfitCostEntry({
      ...row,
      authorEmail: email,
    });
    if (!filled) {
      return row;
    }
    changed = true;
    return filled;
  });
  if (changed) {
    await writeSpace(sid, next);
  }
  return sortProfitCostEntriesForList(next);
}

export async function createProfitCostEntry(
  input: Omit<ProfitCostEntry, "id"> & { id?: string },
): Promise<ProfitCostEntry | null> {
  const spaceId = input.spaceId.trim();
  if (!spaceId) {
    return null;
  }
  const entry = normalizeProfitCostEntry({
    ...input,
    id: input.id?.trim() || createProfitCostId(),
    spaceId,
  });
  if (!entry) {
    return null;
  }
  const rows = await readSpace(spaceId);
  rows.push(entry);
  await writeSpace(spaceId, rows);
  return entry;
}

/**
 * Atomic bulk insert for one space.
 * If any row fails normalization, nothing is written and null is returned.
 */
export async function createProfitCostEntriesBulk(
  spaceId: string,
  inputs: ReadonlyArray<Omit<ProfitCostEntry, "id"> & { id?: string }>,
): Promise<ProfitCostEntry[] | null> {
  const sid = spaceId.trim();
  if (!sid || !isRedisConfigured() || inputs.length === 0) {
    return null;
  }
  const normalized: ProfitCostEntry[] = [];
  for (const input of inputs) {
    const entry = normalizeProfitCostEntry({
      ...input,
      id: input.id?.trim() || createProfitCostId(),
      spaceId: sid,
    });
    if (!entry) {
      return null;
    }
    normalized.push(entry);
  }
  const existing = await readSpace(sid);
  await writeSpace(sid, [...existing, ...normalized]);
  return normalized;
}

export async function updateProfitCostEntry(
  spaceId: string,
  entryId: string,
  patch: Partial<
    Pick<
      ProfitCostEntry,
      | "name"
      | "amount"
      | "taxType"
      | "paymentMethod"
      | "account"
      | "appliedPeriod"
      | "businessRegistrationNumber"
      | "purchaseLink"
      | "purchaseOption"
      | "paymentCompleted"
      | "storeName"
      | "stampedAt"
      | "authorNickname"
      | "authorEmail"
    >
  >,
): Promise<ProfitCostEntry | null> {
  const id = entryId.trim();
  const sid = spaceId.trim();
  if (!id || !sid) {
    return null;
  }
  const rows = await readSpace(sid);
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) {
    return null;
  }
  const next = normalizeProfitCostEntry({
    ...rows[index],
    ...patch,
    id,
    spaceId: sid,
  });
  if (!next) {
    return null;
  }
  rows[index] = next;
  await writeSpace(sid, rows);
  return next;
}

export async function deleteProfitCostEntry(
  spaceId: string,
  entryId: string,
): Promise<"deleted" | "missing" | "paid"> {
  const id = entryId.trim();
  const sid = spaceId.trim();
  if (!id || !sid || !isRedisConfigured()) {
    return "missing";
  }
  const rows = await readSpace(sid);
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) {
    return "missing";
  }
  if (rows[index]?.paymentCompleted) {
    return "paid";
  }
  const next = rows.filter((row) => row.id !== id);
  await writeSpace(sid, next);
  return "deleted";
}

export async function deleteProfitCostsForSpaceIds(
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

/**
 * Most recent non-empty 사업자등록번호 for the same stripped cost name
 * across the given spaces (registration stamp desc).
 */
export async function findProfitCostBizRegNoForName(
  spaceIds: readonly string[],
  costName: string,
): Promise<string | null> {
  const key = normalizeProfitCostNameForStorage(costName);
  if (!key) {
    return null;
  }
  const ids = spaceIds.map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) {
    return null;
  }
  const perSpace = await Promise.all(ids.map((id) => readSpace(id)));
  let best: ProfitCostEntry | null = null;
  for (const rows of perSpace) {
    for (const row of rows) {
      if (normalizeProfitCostNameForStorage(row.name) !== key) {
        continue;
      }
      if (!row.businessRegistrationNumber) {
        continue;
      }
      if (
        !best ||
        row.stampedAt.localeCompare(best.stampedAt) > 0 ||
        (row.stampedAt === best.stampedAt && row.id.localeCompare(best.id) > 0)
      ) {
        best = row;
      }
    }
  }
  return best?.businessRegistrationNumber ?? null;
}

/** Unique stored cost names across spaces (first spelling wins per strip-key). */
export async function listDistinctProfitCostNamesForSpaceIds(
  spaceIds: readonly string[],
): Promise<string[]> {
  const ids = spaceIds.map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) {
    return [];
  }
  const perSpace = await Promise.all(ids.map((id) => readSpace(id)));
  const byKey = new Map<string, string>();
  for (const rows of perSpace) {
    for (const row of rows) {
      const key = normalizeProfitCostNameForStorage(row.name);
      if (!key || byKey.has(key)) {
        continue;
      }
      byKey.set(key, row.name);
    }
  }
  return [...byKey.values()];
}

/**
 * Propagate a profile nickname change onto cost rows authored by this email.
 */
export async function syncProfitCostAuthorNickname(
  authorEmail: string,
  nickname: string,
): Promise<number> {
  if (!isRedisConfigured()) {
    return 0;
  }
  const email = normalizeEmail(authorEmail);
  const nextName = nickname.trim() || "회원";
  if (!email.includes("@")) {
    return 0;
  }
  const { scanRedisKeys } = await import("@/lib/redis-scan");
  const keys = await scanRedisKeys(`${KEY_PREFIX}*`);
  let updatedCount = 0;
  for (const key of keys) {
    const spaceId = key.slice(KEY_PREFIX.length).trim();
    if (!spaceId) {
      continue;
    }
    const rows = await readSpace(spaceId);
    let changed = false;
    const next = rows.map((row) => {
      if (normalizeEmail(row.authorEmail) !== email) {
        return row;
      }
      if (row.authorNickname === nextName) {
        return row;
      }
      const renamed = normalizeProfitCostEntry({
        ...row,
        authorNickname: nextName,
      });
      if (!renamed) {
        return row;
      }
      changed = true;
      return renamed;
    });
    if (changed) {
      await writeSpace(spaceId, next);
      updatedCount += 1;
    }
  }
  return updatedCount;
}

/**
 * Rename every cost whose stripped name equals `fromName` across spaces.
 * Returns updated rows (all spaces touched).
 */
export async function renameProfitCostNameAcrossSpaces(input: {
  spaceIds: readonly string[];
  fromName: string;
  toName: string;
  /**
   * Staff actors: only rename own unpaid rows (matches PATCH/DELETE locks).
   * Owners omit this and may rename any matching accessible rows.
   */
  staffActorEmail?: string;
}): Promise<ProfitCostEntry[]> {
  const fromKey = normalizeProfitCostNameForStorage(input.fromName);
  const toName = normalizeProfitCostNameForStorage(input.toName);
  if (!fromKey || !toName || fromKey === toName) {
    return [];
  }
  const staffActor = normalizeEmail(input.staffActorEmail ?? "");
  const ids = input.spaceIds.map((id) => id.trim()).filter(Boolean);
  const results = await Promise.all(
    ids.map(async (sid) => {
      const rows = await readSpace(sid);
      let changed = false;
      const updated: ProfitCostEntry[] = [];
      const next = rows.map((row) => {
        if (normalizeProfitCostNameForStorage(row.name) !== fromKey) {
          return row;
        }
        if (staffActor) {
          if (!isProfitCostEntryOwnedByEmail(row, staffActor)) {
            return row;
          }
          if (row.paymentCompleted) {
            return row;
          }
        }
        const renamed = normalizeProfitCostEntry({
          ...row,
          name: toName,
        });
        if (!renamed) {
          return row;
        }
        changed = true;
        updated.push(renamed);
        return renamed;
      });
      if (changed) {
        await writeSpace(sid, next);
      }
      return updated;
    }),
  );
  return results.flat();
}
