/**
 * Redis persistence for per-space guest memos.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  createGuestMemoId,
  guestMemoAuthorDisplayName,
  isGuestMemoSystemAuthor,
  normalizeGuestMemoText,
  type GuestMemoEntry,
} from "@/domain/guest-memo";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const KEY_PREFIX = "rsvd:guest-memo:v1:";

function keyForGuest(spaceId: string, guestEmail: string): string {
  return `${KEY_PREFIX}${spaceId.trim()}:${normalizeEmail(guestEmail)}`;
}

export async function listGuestMemos(
  spaceId: string,
  guestEmail: string,
): Promise<GuestMemoEntry[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const sid = spaceId.trim();
  const guest = normalizeEmail(guestEmail);
  if (!sid || !guest) {
    return [];
  }
  const rows =
    (await getRedis().get<GuestMemoEntry[]>(keyForGuest(sid, guest))) ?? [];
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows
    .filter(
      (row): row is GuestMemoEntry =>
        Boolean(row) &&
        typeof row.id === "string" &&
        typeof row.authorEmail === "string" &&
        typeof row.createdAt === "string",
    )
    .map((row) => ({
      ...row,
      authorNickname: guestMemoAuthorDisplayName(row),
    }));
}

/**
 * Load & merge guest memos across multiple spaces (e.g. all stores of an owner,
 * or all authorized stores of a staff/supervisor for that owner), sorted oldest first.
 */
export async function listGuestMemosForSpaces(
  spaceIds: readonly string[],
  guestEmail: string,
  spaceNameById?: ReadonlyMap<string, string>,
): Promise<GuestMemoEntry[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const guest = normalizeEmail(guestEmail);
  const uniqueIds = [...new Set(spaceIds.map((id) => id.trim()).filter(Boolean))];
  if (!guest || uniqueIds.length === 0) {
    return [];
  }
  const lists = await Promise.all(
    uniqueIds.map((sid) => listGuestMemos(sid, guest)),
  );
  const merged: GuestMemoEntry[] = [];
  for (let i = 0; i < uniqueIds.length; i += 1) {
    const sid = uniqueIds[i]!;
    const resolvedName = spaceNameById?.get(sid);
    for (const row of lists[i] ?? []) {
      const entrySpaceId = row.spaceId?.trim() || sid;
      const spaceName =
        spaceNameById?.get(entrySpaceId) ?? resolvedName ?? row.spaceName;
      merged.push({
        ...row,
        spaceId: entrySpaceId,
        ...(spaceName ? { spaceName } : {}),
      });
    }
  }
  merged.sort((a, b) => {
    const diff = (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
  return merged;
}

async function writeGuestMemos(
  spaceId: string,
  guestEmail: string,
  rows: readonly GuestMemoEntry[],
): Promise<void> {
  await getRedis().set(keyForGuest(spaceId, guestEmail), [...rows]);
}

/**
 * Propagate a profile nickname change onto guest-memo author labels.
 */
export async function syncGuestMemoAuthorNickname(
  authorEmail: string,
  nickname: string,
): Promise<number> {
  if (!isRedisConfigured()) {
    return 0;
  }
  const author = normalizeEmail(authorEmail);
  const nextName = nickname.trim() || author.split("@")[0] || "운영자";
  if (!author.includes("@")) {
    return 0;
  }
  const { scanRedisKeys } = await import("@/lib/redis-scan");
  const keys = await scanRedisKeys(`${KEY_PREFIX}*`);
  const redis = getRedis();
  let updatedCount = 0;
  for (const key of keys) {
    const rows = (await redis.get<GuestMemoEntry[]>(key)) ?? [];
    if (!Array.isArray(rows) || rows.length === 0) {
      continue;
    }
    let changed = false;
    const next = rows.map((row) => {
      if (!row || normalizeEmail(row.authorEmail) !== author) {
        return row;
      }
      if (isGuestMemoSystemAuthor(row)) {
        return row;
      }
      if (row.authorNickname === nextName) {
        return row;
      }
      changed = true;
      return { ...row, authorNickname: nextName };
    });
    if (changed) {
      await redis.set(key, next);
      updatedCount += 1;
    }
  }
  return updatedCount;
}

export async function createGuestMemo(input: {
  spaceId: string;
  guestEmail: string;
  authorEmail: string;
  authorNickname: string;
  text: string;
}): Promise<{ memo: GuestMemoEntry; memos: GuestMemoEntry[] } | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const sid = input.spaceId.trim();
  const guest = normalizeEmail(input.guestEmail);
  const author = normalizeEmail(input.authorEmail);
  const text = normalizeGuestMemoText(input.text);
  if (!sid || !guest || !author || !text) {
    return null;
  }
  const rows = await listGuestMemos(sid, guest);
  const memo: GuestMemoEntry = {
    id: createGuestMemoId(),
    spaceId: sid,
    guestEmail: guest,
    authorEmail: author,
    authorNickname: input.authorNickname.trim() || author.split("@")[0] || "운영자",
    text,
    createdAt: new Date().toISOString(),
    editedAt: null,
    deletedAt: null,
  };
  const next = [...rows, memo];
  await writeGuestMemos(sid, guest, next);
  return { memo, memos: next };
}

export async function updateGuestMemo(input: {
  spaceId: string;
  guestEmail: string;
  memoId: string;
  authorEmail: string;
  text: string;
}): Promise<{ memo: GuestMemoEntry; memos: GuestMemoEntry[] } | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const sid = input.spaceId.trim();
  const guest = normalizeEmail(input.guestEmail);
  const author = normalizeEmail(input.authorEmail);
  const memoId = input.memoId.trim();
  const text = normalizeGuestMemoText(input.text);
  if (!sid || !guest || !author || !memoId || !text) {
    return null;
  }
  const rows = await listGuestMemos(sid, guest);
  const index = rows.findIndex((row) => row.id === memoId);
  if (index < 0) {
    return null;
  }
  const target = rows[index];
  if (normalizeEmail(target.authorEmail) !== author || target.deletedAt) {
    return null;
  }
  const updated: GuestMemoEntry = {
    ...target,
    text,
    editedAt: new Date().toISOString(),
  };
  const next = [...rows];
  next[index] = updated;
  await writeGuestMemos(sid, guest, next);
  return { memo: updated, memos: next };
}

export async function softDeleteGuestMemo(input: {
  spaceId: string;
  guestEmail: string;
  memoId: string;
  authorEmail: string;
}): Promise<{ memo: GuestMemoEntry; memos: GuestMemoEntry[] } | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const sid = input.spaceId.trim();
  const guest = normalizeEmail(input.guestEmail);
  const author = normalizeEmail(input.authorEmail);
  const memoId = input.memoId.trim();
  if (!sid || !guest || !author || !memoId) {
    return null;
  }
  const rows = await listGuestMemos(sid, guest);
  const index = rows.findIndex((row) => row.id === memoId);
  if (index < 0) {
    return null;
  }
  const target = rows[index];
  if (normalizeEmail(target.authorEmail) !== author || target.deletedAt) {
    return null;
  }
  const deleted: GuestMemoEntry = {
    ...target,
    text: "",
    deletedAt: new Date().toISOString(),
  };
  const next = [...rows];
  next[index] = deleted;
  await writeGuestMemos(sid, guest, next);
  return { memo: deleted, memos: next };
}
