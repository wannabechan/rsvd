/**
 * Redis store for reservation requests (guest thread → owner inbox).
 */

import { normalizeEmail } from "@/domain/auth";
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
  getCatalogSpaceByAdminEmail,
  getCatalogSpaceById,
} from "@/lib/admin-catalog";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const THREAD_PREFIX = "rsvd:rr:thread:";
const INBOX_PREFIX = "rsvd:rr:inbox:";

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
}): Promise<ReservationRequestRecord | null> {
  const guestEmail = normalizeEmail(input.guestEmail);
  if (!guestEmail || !input.spaceId.trim()) {
    return null;
  }

  const space = await getCatalogSpaceById(input.spaceId.trim());
  if (!space || !space.active) {
    return null;
  }

  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail) {
    return null;
  }

  const id = reservationRequestId(space.id, guestEmail);
  const existing = await readThreadRecord(space.id, guestEmail);
  const nowIso = new Date().toISOString();
  const record: ReservationRequestRecord = {
    id,
    spaceId: space.id,
    spaceName: space.name.trim() || input.thread.spaceName,
    guestEmail,
    guestNickname: input.guestNickname.trim() || guestEmail,
    requestedAt: existing?.requestedAt ?? nowIso,
    // Fresh submit (or re-submit) is unread for the owner again.
    ownerSeenAt: null,
    thread: {
      ...input.thread,
      spaceId: space.id,
      spaceName: space.name.trim() || input.thread.spaceName,
      requestSubmitted: true,
      isReservationActive: false,
      lastActivityAt: nowIso,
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
  const space = await getCatalogSpaceByAdminEmail(adminEmail);
  if (!space) {
    return [];
  }
  const records = await listInboxRecords(normalizeEmail(adminEmail));
  const forSpace = records.filter((record) => record.spaceId === space.id);
  return listUnreadOwnerNotices(forSpace);
}

/** All request threads for the owner's linked space (dashboard). */
export async function listOwnerReservationRequests(
  adminEmail: string,
): Promise<ReservationRequestRecord[]> {
  const space = await getCatalogSpaceByAdminEmail(adminEmail);
  if (!space) {
    return [];
  }
  const records = await listInboxRecords(normalizeEmail(adminEmail));
  return records
    .filter((record) => record.spaceId === space.id)
    .sort((a, b) => {
      const aMs = Date.parse(a.thread.lastActivityAt || a.requestedAt) || 0;
      const bMs = Date.parse(b.thread.lastActivityAt || b.requestedAt) || 0;
      return bMs - aMs;
    });
}

export async function markReservationRequestSeen(input: {
  adminEmail: string;
  spaceId: string;
  guestEmail: string;
}): Promise<ReservationRequestRecord | null> {
  const adminEmail = normalizeEmail(input.adminEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const space = await getCatalogSpaceByAdminEmail(adminEmail);
  if (!space || space.id !== input.spaceId.trim()) {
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
