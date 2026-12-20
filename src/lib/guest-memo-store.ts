/**
 * Redis persistence for per-space guest memos.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  createGuestMemoId,
  findCatchtableRegisterMemoForCancel,
  guestMemoAuthorDisplayName,
  isGuestMemoSystemAuthor,
  insertCatchtableMemoStoreDateLine,
  listCatchtableMemoCycles,
  normalizeGuestMemoCatchtableDateKey,
  normalizeGuestMemoCatchtableTime,
  normalizeGuestMemoText,
  planCatchtableMemoBackfill,
  resolveCatchtableMemoDateKeys,
  type CatchtableMemoBackfillMessage,
  type GuestMemoEntry,
} from "@/domain/guest-memo";
import { listCatalogSpaces } from "@/lib/admin-catalog";
import { getRedis, isRedisConfigured } from "@/lib/redis";
import { scanRedisKeys } from "@/lib/redis-scan";

const KEY_PREFIX = "rsvd:guest-memo:v1:";
const THREAD_PREFIX = "rsvd:rr:thread:";
/** One-shot: stamp cancelled Catchtable auto-memos from remaining chat history. */
const CATCHTABLE_CANCEL_MEMO_BACKFILL_KEY =
  "rsvd:guest-memo:repair:catchtable-cancel-mark:v1";
/** One-shot: insert/rewrite store + reservation-date bullet on Catchtable auto-memos. */
const CATCHTABLE_STORE_DATE_MEMO_BACKFILL_KEY =
  "rsvd:guest-memo:repair:catchtable-store-date-line:v2";

let catchtableCancelMemoBackfillSettled = false;
let catchtableCancelMemoBackfillInFlight: Promise<void> | null = null;
let catchtableStoreDateMemoBackfillSettled = false;
let catchtableStoreDateMemoBackfillInFlight: Promise<void> | null = null;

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
  catchtableDateKey?: string;
  catchtableTime?: string;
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
  const catchtableDateKey = normalizeGuestMemoCatchtableDateKey(
    input.catchtableDateKey,
  );
  const catchtableTime = normalizeGuestMemoCatchtableTime(input.catchtableTime);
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
    ...(catchtableDateKey ? { catchtableDateKey } : {}),
    ...(catchtableTime ? { catchtableTime } : {}),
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

/**
 * Stamp the Catchtable auto-memo that belongs to the cancelled booking.
 * Best-effort: missing/already-marked memos are left unchanged.
 */
export async function markCatchtableGuestMemoCancelled(input: {
  spaceId: string;
  guestEmail: string;
  dateKey: string;
  time: string;
  cancelledOn: string;
}): Promise<GuestMemoEntry | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const sid = input.spaceId.trim();
  const guest = normalizeEmail(input.guestEmail);
  const cancelledOn = normalizeGuestMemoCatchtableDateKey(input.cancelledOn);
  if (!sid || !guest || !cancelledOn) {
    return null;
  }
  const rows = await listGuestMemos(sid, guest);
  const target = findCatchtableRegisterMemoForCancel(rows, {
    spaceId: sid,
    dateKey: input.dateKey,
    time: input.time,
  });
  if (!target) {
    return null;
  }
  const index = rows.findIndex((row) => row.id === target.id);
  if (index < 0) {
    return null;
  }
  const updated: GuestMemoEntry = {
    ...rows[index],
    catchtableCancelledOn: cancelledOn,
  };
  const next = [...rows];
  next[index] = updated;
  await writeGuestMemos(sid, guest, next);
  return updated;
}

function threadKey(spaceId: string, guestEmail: string): string {
  return `${THREAD_PREFIX}${spaceId.trim()}:${normalizeEmail(guestEmail)}`;
}

function readThreadBackfillMessages(
  raw: unknown,
): CatchtableMemoBackfillMessage[] {
  if (!raw || typeof raw !== "object") {
    return [];
  }
  const thread = (raw as { thread?: { messages?: unknown } }).thread;
  const messages = Array.isArray(thread?.messages) ? thread.messages : [];
  return messages.filter(
    (row): row is CatchtableMemoBackfillMessage =>
      Boolean(row) && typeof row === "object",
  );
}

/**
 * One-shot backfill: mark Catchtable auto-memos whose reservation chat still
 * shows a Catchtable cancel. Missing chat history is left unchanged.
 */
export async function ensureCatchtableCancelMemoBackfilled(): Promise<void> {
  if (!isRedisConfigured() || catchtableCancelMemoBackfillSettled) {
    return;
  }
  if (catchtableCancelMemoBackfillInFlight) {
    return catchtableCancelMemoBackfillInFlight;
  }

  const run = (async () => {
    const redis = getRedis();
    const done = await redis.get<string>(CATCHTABLE_CANCEL_MEMO_BACKFILL_KEY);
    if (done) {
      catchtableCancelMemoBackfillSettled = true;
      return;
    }

    const memoKeys = await scanRedisKeys(`${KEY_PREFIX}*`);
    for (const key of memoKeys) {
      const rows = (await redis.get<GuestMemoEntry[]>(key)) ?? [];
      if (!Array.isArray(rows) || rows.length === 0) {
        continue;
      }
      const anchor = rows.find(
        (row) =>
          row &&
          typeof row.spaceId === "string" &&
          typeof row.guestEmail === "string",
      );
      if (!anchor) {
        continue;
      }
      const spaceId = anchor.spaceId.trim();
      const guestEmail = normalizeEmail(anchor.guestEmail);
      if (!spaceId || !guestEmail) {
        continue;
      }
      const threadRaw = await redis.get(threadKey(spaceId, guestEmail));
      if (!threadRaw) {
        continue;
      }
      const cycles = listCatchtableMemoCycles(
        readThreadBackfillMessages(threadRaw),
      );
      if (cycles.length === 0) {
        continue;
      }
      const patches = planCatchtableMemoBackfill(rows, cycles);
      if (patches.length === 0) {
        continue;
      }
      const patchById = new Map(patches.map((patch) => [patch.memoId, patch]));
      const next = rows.map((row) => {
        const patch = patchById.get(row.id);
        if (!patch) {
          return row;
        }
        return {
          ...row,
          ...(patch.catchtableDateKey
            ? { catchtableDateKey: patch.catchtableDateKey }
            : {}),
          ...(patch.catchtableTime ? { catchtableTime: patch.catchtableTime } : {}),
          ...(patch.catchtableCancelledOn
            ? { catchtableCancelledOn: patch.catchtableCancelledOn }
            : {}),
        };
      });
      await redis.set(key, next);
    }

    await redis.set(
      CATCHTABLE_CANCEL_MEMO_BACKFILL_KEY,
      new Date().toISOString(),
    );
    catchtableCancelMemoBackfillSettled = true;
  })();

  catchtableCancelMemoBackfillInFlight = run;
  try {
    await run;
  } finally {
    if (catchtableCancelMemoBackfillInFlight === run) {
      catchtableCancelMemoBackfillInFlight = null;
    }
  }
}

/**
 * One-shot backfill: add or rewrite `{매장} mm/dd 건` on Catchtable auto-memos.
 * Missing reservation date or store name is left unchanged.
 */
export async function ensureCatchtableStoreDateMemoBackfilled(): Promise<void> {
  if (!isRedisConfigured() || catchtableStoreDateMemoBackfillSettled) {
    return;
  }
  if (catchtableStoreDateMemoBackfillInFlight) {
    return catchtableStoreDateMemoBackfillInFlight;
  }

  const run = (async () => {
    await ensureCatchtableCancelMemoBackfilled();
    const redis = getRedis();
    const done = await redis.get<string>(CATCHTABLE_STORE_DATE_MEMO_BACKFILL_KEY);
    if (done) {
      catchtableStoreDateMemoBackfillSettled = true;
      return;
    }

    const spaceNameById = new Map(
      (await listCatalogSpaces()).map((space) => [
        space.id,
        space.name.trim() || "매장",
      ]),
    );
    const memoKeys = await scanRedisKeys(`${KEY_PREFIX}*`);
    for (const key of memoKeys) {
      const rows = (await redis.get<GuestMemoEntry[]>(key)) ?? [];
      if (!Array.isArray(rows) || rows.length === 0) {
        continue;
      }
      const anchor = rows.find(
        (row) =>
          row &&
          typeof row.spaceId === "string" &&
          typeof row.guestEmail === "string",
      );
      if (!anchor) {
        continue;
      }
      const spaceId = anchor.spaceId.trim();
      const guestEmail = normalizeEmail(anchor.guestEmail);
      const spaceName = spaceNameById.get(spaceId) ?? "";
      if (!spaceId || !guestEmail || !spaceName) {
        continue;
      }
      const threadRaw = await redis.get(threadKey(spaceId, guestEmail));
      const cycles = threadRaw
        ? listCatchtableMemoCycles(readThreadBackfillMessages(threadRaw))
        : [];
      const dates = resolveCatchtableMemoDateKeys(rows, cycles);
      let changed = false;
      const next = rows.map((row) => {
        if (!row || row.deletedAt || !isGuestMemoSystemAuthor(row)) {
          return row;
        }
        const dateKey = dates.get(row.id) ?? "";
        const text = insertCatchtableMemoStoreDateLine(
          typeof row.text === "string" ? row.text : "",
          spaceName,
          dateKey,
        );
        if (!text) {
          return row;
        }
        changed = true;
        return {
          ...row,
          text,
          ...(!row.catchtableDateKey && dateKey
            ? { catchtableDateKey: dateKey }
            : {}),
        };
      });
      if (changed) {
        await redis.set(key, next);
      }
    }

    await redis.set(
      CATCHTABLE_STORE_DATE_MEMO_BACKFILL_KEY,
      new Date().toISOString(),
    );
    catchtableStoreDateMemoBackfillSettled = true;
  })();

  catchtableStoreDateMemoBackfillInFlight = run;
  try {
    await run;
  } finally {
    if (catchtableStoreDateMemoBackfillInFlight === run) {
      catchtableStoreDateMemoBackfillInFlight = null;
    }
  }
}
