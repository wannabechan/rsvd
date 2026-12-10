/**
 * Redis persistence for per-space guest memos.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  createGuestMemoId,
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
  return rows.filter(
    (row): row is GuestMemoEntry =>
      Boolean(row) &&
      typeof row.id === "string" &&
      typeof row.authorEmail === "string" &&
      typeof row.createdAt === "string",
  );
}

async function writeGuestMemos(
  spaceId: string,
  guestEmail: string,
  rows: readonly GuestMemoEntry[],
): Promise<void> {
  await getRedis().set(keyForGuest(spaceId, guestEmail), [...rows]);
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
