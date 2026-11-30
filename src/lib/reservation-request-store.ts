/**
 * Redis store for reservation requests (guest thread → owner inbox).
 */

import { formatPhoneDisplay, normalizeEmail } from "@/domain/auth";
import { buildCompletedReservationRequestMessages } from "@/domain/reservation-chat";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
  type PersistedReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import {
  listUnreadOwnerNotices,
  reservationRequestId,
  type OwnerReservationRequestNotice,
  type ReservationRequestRecord,
} from "@/domain/reservation-request";
import {
  getCatalogSpaceById,
  listCatalogSpaces,
  listCatalogUsers,
} from "@/lib/admin-catalog";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const THREAD_PREFIX = "rsvd:rr:thread:";
const INBOX_PREFIX = "rsvd:rr:inbox:";
/** One-shot seed for the live rsvd.now → 미팅룸 request that predated Redis inbox. */
const BACKFILL_KEY = "rsvd:rr:backfill:meetingroom-rsvdnow:v1";

function threadKey(spaceId: string, guestEmail: string): string {
  return `${THREAD_PREFIX}${reservationRequestId(spaceId, guestEmail)}`;
}

function inboxKey(adminEmail: string): string {
  return `${INBOX_PREFIX}${normalizeEmail(adminEmail)}`;
}

export function isReservationRequestStoreConfigured(): boolean {
  return isRedisConfigured();
}

export async function upsertReservationRequest(input: {
  spaceId: string;
  guestEmail: string;
  guestNickname: string;
  thread: PersistedReservationChatThread;
  /**
   * When true (default), owner notice becomes unread again.
   * Guest localStorage re-sync should pass false to avoid re-alerting.
   */
  markOwnerUnread?: boolean;
}): Promise<ReservationRequestRecord | null> {
  const guestEmail = normalizeEmail(input.guestEmail);
  if (!guestEmail || !input.spaceId.trim()) {
    return null;
  }

  const space = await getCatalogSpaceById(input.spaceId.trim());
  // Allow inactive drafts only when already linked; public submit still needs active.
  if (!space) {
    return null;
  }
  if (!space.active && input.markOwnerUnread !== false) {
    return null;
  }

  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail) {
    return null;
  }

  const id = reservationRequestId(space.id, guestEmail);
  const existing = await readThreadRecord(space.id, guestEmail);
  const nowIso = new Date().toISOString();
  const markUnread = input.markOwnerUnread !== false;
  const threadActivityAt =
    typeof input.thread.lastActivityAt === "string" &&
    input.thread.lastActivityAt
      ? input.thread.lastActivityAt
      : nowIso;
  const record: ReservationRequestRecord = {
    id,
    spaceId: space.id,
    spaceName: space.name.trim() || input.thread.spaceName,
    guestEmail,
    guestNickname: input.guestNickname.trim() || guestEmail,
    requestedAt: existing?.requestedAt ?? threadActivityAt,
    ownerSeenAt: markUnread ? null : (existing?.ownerSeenAt ?? null),
    thread: {
      ...input.thread,
      spaceId: space.id,
      spaceName: space.name.trim() || input.thread.spaceName,
      requestSubmitted: true,
      isReservationActive: false,
      lastActivityAt: threadActivityAt,
    },
  };

  const redis = getRedis();
  await redis.set(threadKey(space.id, guestEmail), record);
  await addInboxId(adminEmail, id);
  return record;
}

export async function getReservationRequest(
  spaceId: string,
  guestEmail: string,
): Promise<ReservationRequestRecord | null> {
  return readThreadRecord(spaceId, guestEmail);
}

export async function listOwnerUnreadReservationNotices(
  adminEmail: string,
): Promise<OwnerReservationRequestNotice[]> {
  await ensureReservationRequestBackfills();
  const records = await listInboxRecordsForOwner(adminEmail);
  return listUnreadOwnerNotices(records);
}

/** All request threads for spaces owned by this admin (dashboard). */
export async function listOwnerReservationRequests(
  adminEmail: string,
): Promise<ReservationRequestRecord[]> {
  await ensureReservationRequestBackfills();
  const records = await listInboxRecordsForOwner(adminEmail);
  return records.sort((a, b) => {
    const aMs = Date.parse(a.thread.lastActivityAt || a.requestedAt) || 0;
    const bMs = Date.parse(b.thread.lastActivityAt || b.requestedAt) || 0;
    return bMs - aMs;
  });
}

/**
 * Inbox is keyed by admin email; keep rows for every space that admin owns
 * (do not collapse to a single getCatalogSpaceByAdminEmail match).
 */
async function listInboxRecordsForOwner(
  adminEmail: string,
): Promise<ReservationRequestRecord[]> {
  const normalized = normalizeEmail(adminEmail);
  if (!normalized) {
    return [];
  }
  const records = await listInboxRecords(normalized);
  if (records.length === 0) {
    return [];
  }
  const spaces = await listCatalogSpaces();
  const ownedIds = new Set(
    spaces
      .filter((space) => normalizeEmail(space.adminEmail) === normalized)
      .map((space) => space.id),
  );
  if (ownedIds.size === 0) {
    // Still surface inbox rows — ownership was validated at upsert time.
    return records;
  }
  return records.filter((record) => ownedIds.has(record.spaceId));
}

/** Seed historical shared requests that only lived in guest localStorage. */
export async function ensureReservationRequestBackfills(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(BACKFILL_KEY);
  if (done) {
    return;
  }

  await backfillMeetingroomRsvdNowRequest();
  await redis.set(BACKFILL_KEY, new Date().toISOString());
}

async function backfillMeetingroomRsvdNowRequest(): Promise<void> {
  const guestEmail = normalizeEmail("rsvd.now@gmail.com");
  const ownerEmail = normalizeEmail("rsvmbs002@gmail.com");
  const spaces = await listCatalogSpaces();
  const space =
    spaces.find((row) => row.id === "jpuc18bekb5y") ??
    spaces.find(
      (row) =>
        row.name.trim() === "미팅룸" &&
        normalizeEmail(row.adminEmail) === ownerEmail,
    ) ??
    spaces.find((row) => normalizeEmail(row.adminEmail) === ownerEmail);

  if (!space) {
    console.warn("reservation backfill skipped: 미팅룸 space not found");
    return;
  }

  const existing = await readThreadRecord(space.id, guestEmail);
  if (existing) {
    await addInboxId(ownerEmail || normalizeEmail(space.adminEmail), existing.id);
    return;
  }

  const users = await listCatalogUsers();
  const guestUser = users.find(
    (user) => normalizeEmail(user.email) === guestEmail,
  );
  const nickname =
    (typeof guestUser?.nickname === "string" && guestUser.nickname.trim()) ||
    "rsvd.now";
  const phoneRaw =
    (typeof guestUser?.phone === "string" && guestUser.phone.trim()) ||
    "01020043822";
  const contactPhone = formatPhoneDisplay(phoneRaw) || "010-2004-3822";

  // Latest submitted guest flow captured in product screenshots.
  const dateKey = "2026-12-31";
  const time = "11:00";
  const partySize = 6;
  const requestedAt = new Date("2026-11-30T15:10:00.000Z");
  const messages = buildCompletedReservationRequestMessages({
    spaceName: space.name.trim() || "미팅룸",
    nickname,
    dateKey,
    time,
    partySize,
    requestedAt,
  });

  await upsertReservationRequest({
    spaceId: space.id,
    guestEmail,
    guestNickname: nickname,
    markOwnerUnread: true,
    thread: serializeReservationChatThread({
      spaceId: space.id,
      spaceName: space.name.trim() || "미팅룸",
      lastActivityAt: requestedAt,
      sessionEndedAt: null,
      messages,
      selectedDate: dateKey,
      selectedTime: time,
      selectedPartySize: partySize,
      timeConfirmed: true,
      partyConfirmed: true,
      contactPhone,
      contactConfirmed: true,
      requestSubmitted: true,
      isReservationActive: false,
    }),
  });
}

export async function markReservationRequestSeen(input: {
  adminEmail: string;
  spaceId: string;
  guestEmail: string;
}): Promise<ReservationRequestRecord | null> {
  const adminEmail = normalizeEmail(input.adminEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const space = await getCatalogSpaceById(input.spaceId.trim());
  if (!space || normalizeEmail(space.adminEmail) !== adminEmail) {
    return null;
  }

  const record = await readThreadRecord(space.id, guestEmail);
  if (!record) {
    return null;
  }

  const updated: ReservationRequestRecord = {
    ...record,
    ownerSeenAt: record.ownerSeenAt ?? new Date().toISOString(),
  };
  await getRedis().set(threadKey(space.id, guestEmail), updated);
  return updated;
}

async function readThreadRecord(
  spaceId: string,
  guestEmail: string,
): Promise<ReservationRequestRecord | null> {
  const normalizedGuest = normalizeEmail(guestEmail);
  if (!normalizedGuest || !spaceId.trim()) {
    return null;
  }
  const raw = await getRedis().get<ReservationRequestRecord | null>(
    threadKey(spaceId, normalizedGuest),
  );
  return normalizeRecord(raw);
}

async function listInboxRecords(
  adminEmail: string,
): Promise<ReservationRequestRecord[]> {
  const ids = await getRedis().get<string[] | null>(inboxKey(adminEmail));
  if (!Array.isArray(ids) || ids.length === 0) {
    return [];
  }
  const records: ReservationRequestRecord[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || !id.includes(":")) {
      continue;
    }
    const separator = id.indexOf(":");
    const spaceId = id.slice(0, separator);
    const guestEmail = id.slice(separator + 1);
    const record = await readThreadRecord(spaceId, guestEmail);
    if (record) {
      records.push(record);
    }
  }
  return records;
}

async function addInboxId(adminEmail: string, id: string): Promise<void> {
  const key = inboxKey(adminEmail);
  const redis = getRedis();
  const current = (await redis.get<string[] | null>(key)) ?? [];
  const next = [
    id,
    ...current.filter((item) => typeof item === "string" && item !== id),
  ].slice(0, 100);
  await redis.set(key, next);
}

function normalizeRecord(
  raw: ReservationRequestRecord | null | undefined,
): ReservationRequestRecord | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const thread = reviveReservationChatThread(raw.thread);
  if (!thread) {
    return null;
  }
  const guestEmail = normalizeEmail(raw.guestEmail);
  if (!guestEmail || typeof raw.spaceId !== "string" || !raw.spaceId) {
    return null;
  }
  return {
    id:
      typeof raw.id === "string" && raw.id
        ? raw.id
        : reservationRequestId(raw.spaceId, guestEmail),
    spaceId: raw.spaceId,
    spaceName:
      typeof raw.spaceName === "string" && raw.spaceName.trim()
        ? raw.spaceName.trim()
        : thread.spaceName,
    guestEmail,
    guestNickname:
      typeof raw.guestNickname === "string" && raw.guestNickname.trim()
        ? raw.guestNickname.trim()
        : guestEmail,
    requestedAt:
      typeof raw.requestedAt === "string" && raw.requestedAt
        ? raw.requestedAt
        : new Date().toISOString(),
    ownerSeenAt:
      typeof raw.ownerSeenAt === "string" && raw.ownerSeenAt
        ? raw.ownerSeenAt
        : null,
    thread: serializeReservationChatThread(thread),
  };
}
