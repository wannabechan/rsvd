/**
 * Redis store for reservation requests (guest thread → owner inbox).
 */

import { formatPhoneDisplay, normalizeEmail } from "@/domain/auth";
import {
  listUnreadPeerMessagesFromThread,
  selectHeaderChatNotice,
  type HeaderChatNotice,
  type UnreadPeerMessageItem,
  type UnreadReservationRequestItem,
} from "@/domain/header-chat-notices";
import {
  buildCompletedReservationRequestMessages,
  isReservationMessagingOpen,
  listUnreadReservationMessagingEvents,
  modernizeReservationChatMessageText,
  reservationRequestSentText,
  reservationStartText,
  resolveReservationSessionEndedAt,
  SYSTEM_SPEAKER,
} from "@/domain/reservation-chat";
import {
  isReservationChatThreadExpired,
  reviveReservationChatThread,
  serializeReservationChatThread,
  trimReservationChatMessagesToCap,
  type PersistedChatMessage,
  type PersistedReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import {
  isReservationRequestAwaitingOwnerDecision,
  listUnreadOwnerNotices,
  reservationRequestId,
  type OwnerReservationRequestNotice,
  type ReservationOwnerDecision,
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
const GUEST_INBOX_PREFIX = "rsvd:rr:guest-inbox:";
/** One-shot seed for the live rsvd.now → 미팅룸 request that predated Redis inbox. */
const BACKFILL_KEY = "rsvd:rr:backfill:meetingroom-rsvdnow:v1";
/** Bump to re-mirror owner-inbox ids into guest inboxes on prod. */
const GUEST_INBOX_REPAIR_KEY = "rsvd:rr:guest-inbox-repair:v2";
/** Rewrite legacy system copy on the live 미팅룸 thread. */
const SENT_COPY_REPAIR_KEY = "rsvd:rr:repair:meetingroom-chat-copy:v3";
/** Drop reservation chats where guestEmail is the space admin (self-chat). */
const OWNER_SELF_CHAT_REPAIR_KEY = "rsvd:rr:repair:owner-self-chats:v1";

function threadKey(spaceId: string, guestEmail: string): string {
  return `${THREAD_PREFIX}${reservationRequestId(spaceId, guestEmail)}`;
}

function inboxKey(adminEmail: string): string {
  return `${INBOX_PREFIX}${normalizeEmail(adminEmail)}`;
}

function guestInboxKey(guestEmail: string): string {
  return `${GUEST_INBOX_PREFIX}${normalizeEmail(guestEmail)}`;
}

export function isReservationRequestStoreConfigured(): boolean {
  return isRedisConfigured();
}

/** Guest submit may include guest/system rows only — never forge restaurant voice. */
function sanitizeGuestSubmittedMessages(
  messages: PersistedChatMessage[] | undefined,
): PersistedChatMessage[] {
  if (!Array.isArray(messages) || messages.length === 0) {
    return [];
  }
  const cleaned: PersistedChatMessage[] = [];
  for (const row of messages) {
    if (!row || (row.role !== "guest" && row.role !== "system")) {
      continue;
    }
    const id = typeof row.id === "string" ? row.id.trim().slice(0, 80) : "";
    const text = typeof row.text === "string" ? row.text.trim() : "";
    const createdAt =
      typeof row.createdAt === "string" ? row.createdAt.trim() : "";
    if (!id || !text || text.length > 4000 || !Number.isFinite(Date.parse(createdAt))) {
      continue;
    }
    cleaned.push({
      ...row,
      id,
      role: row.role,
      text,
      createdAt,
    });
  }
  return trimReservationChatMessagesToCap(cleaned);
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
  if (!space) {
    return null;
  }

  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail) {
    return null;
  }
  // Store admin cannot open/submit a guest reservation chat on their own space.
  if (adminEmail === guestEmail) {
    return null;
  }

  const id = reservationRequestId(space.id, guestEmail);
  const existing = await readThreadRecord(space.id, guestEmail);
  // Inactive: only metadata-touch already-linked rows (never create/submit).
  if (!space.active && (!existing || input.markOwnerUnread !== false)) {
    return null;
  }

  const nickname = input.guestNickname.trim() || existing?.guestNickname || guestEmail;
  const spaceName = space.name.trim() || input.thread.spaceName || existing?.spaceName || "";

  // Approved threads are append/decision-only — guest re-POST must not reset.
  if (existing?.ownerDecision === "approved") {
    if (input.markOwnerUnread !== false) {
      return existing;
    }
    const touched: ReservationRequestRecord = {
      ...existing,
      guestNickname: nickname,
      spaceName: spaceName || existing.spaceName,
      thread: {
        ...existing.thread,
        spaceId: space.id,
        spaceName: spaceName || existing.thread.spaceName,
        applicantNickname:
          input.thread.applicantNickname?.trim().slice(0, 40) ||
          existing.thread.applicantNickname,
      },
    };
    const redis = getRedis();
    await redis.set(threadKey(space.id, guestEmail), touched);
    await addInboxId(adminEmail, id);
    await addInboxIdToKey(guestInboxKey(guestEmail), id);
    return touched;
  }

  // Local re-sync: never overwrite server messages / read watermarks / decision.
  if (existing && input.markOwnerUnread === false) {
    const touched: ReservationRequestRecord = {
      ...existing,
      guestNickname: nickname,
      spaceName: spaceName || existing.spaceName,
      thread: {
        ...existing.thread,
        spaceId: space.id,
        spaceName: spaceName || existing.thread.spaceName,
        applicantNickname:
          input.thread.applicantNickname?.trim().slice(0, 40) ||
          existing.thread.applicantNickname,
      },
    };
    const redis = getRedis();
    await redis.set(threadKey(space.id, guestEmail), touched);
    await addInboxId(adminEmail, id);
    await addInboxIdToKey(guestInboxKey(guestEmail), id);
    return touched;
  }

  // First insert (even if client asked markOwnerUnread:false) must alert owner.
  const markUnread = true;
  const nowIso = new Date().toISOString();
  const threadActivityAt =
    typeof input.thread.lastActivityAt === "string" &&
    input.thread.lastActivityAt
      ? input.thread.lastActivityAt
      : nowIso;
  const safeMessages = sanitizeGuestSubmittedMessages(input.thread.messages);
  const record: ReservationRequestRecord = {
    id,
    spaceId: space.id,
    spaceName: spaceName || input.thread.spaceName,
    guestEmail,
    guestNickname: nickname,
    requestedAt: existing?.requestedAt ?? threadActivityAt,
    ownerSeenAt: markUnread ? null : (existing?.ownerSeenAt ?? null),
    ownerLastReadAt: markUnread ? null : (existing?.ownerLastReadAt ?? null),
    // Guest just submitted — treat as read up to this activity for guest side.
    guestLastReadAt: threadActivityAt,
    // Fresh submit clears prior reject (approved already returned above).
    ownerDecision: null,
    thread: {
      ...input.thread,
      spaceId: space.id,
      spaceName: spaceName || input.thread.spaceName,
      requestSubmitted: true,
      isReservationActive: false,
      ownerDecision: null,
      lastActivityAt: threadActivityAt,
      messages: safeMessages,
      sessionEndedAt: null,
    },
  };

  const redis = getRedis();
  await redis.set(threadKey(space.id, guestEmail), record);
  await addInboxId(adminEmail, id);
  await addInboxIdToKey(guestInboxKey(guestEmail), id);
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

/** All request threads where this user is the reservation applicant. */
export async function listGuestReservationRequests(
  guestEmail: string,
): Promise<ReservationRequestRecord[]> {
  await ensureReservationRequestBackfills();
  const records = await listGuestInboxRecords(guestEmail);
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
  const withoutSelf = records.filter(
    (record) => normalizeEmail(record.guestEmail) !== normalized,
  );
  if (ownedIds.size === 0) {
    // Still surface inbox rows — ownership was validated at upsert time.
    return withoutSelf;
  }
  return withoutSelf.filter((record) => ownedIds.has(record.spaceId));
}

/** Seed historical shared requests that only lived in guest localStorage. */
export async function ensureReservationRequestBackfills(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(BACKFILL_KEY);
  if (!done) {
    await backfillMeetingroomRsvdNowRequest();
    await redis.set(BACKFILL_KEY, new Date().toISOString());
  }
  await Promise.all([
    ensureGuestInboxRepaired(),
    ensureMeetingroomSentCopyRepaired(),
    ensureOwnerSelfReservationChatsCleared(),
  ]);
}

/**
 * One-shot: delete threads where the guest is the matched store admin
 * (e.g. rsvmbs002@gmail.com self-chat on 미팅룸).
 */
async function ensureOwnerSelfReservationChatsCleared(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(OWNER_SELF_CHAT_REPAIR_KEY);
  if (done) {
    return;
  }

  const spaces = await listCatalogSpaces();
  for (const space of spaces) {
    const adminEmail = normalizeEmail(space.adminEmail);
    if (!adminEmail) {
      continue;
    }
    const record = await readThreadRecord(space.id, adminEmail);
    if (!record) {
      // Still drop a dangling inbox id if present.
      const selfId = reservationRequestId(space.id, adminEmail);
      await removeInboxIdFromKey(inboxKey(adminEmail), selfId);
      await removeInboxIdFromKey(guestInboxKey(adminEmail), selfId);
      continue;
    }
    await deleteReservationRequestRecord(record, adminEmail);
  }

  await redis.set(OWNER_SELF_CHAT_REPAIR_KEY, new Date().toISOString());
}

async function deleteReservationRequestRecord(
  record: ReservationRequestRecord,
  adminEmail: string,
): Promise<void> {
  const redis = getRedis();
  const guestEmail = normalizeEmail(record.guestEmail);
  await redis.del(threadKey(record.spaceId, guestEmail));
  await removeInboxIdFromKey(inboxKey(adminEmail), record.id);
  await removeInboxIdFromKey(guestInboxKey(guestEmail), record.id);
}

async function removeInboxIdFromKey(key: string, id: string): Promise<void> {
  const redis = getRedis();
  const current = (await redis.get<string[] | null>(key)) ?? [];
  if (!Array.isArray(current) || current.length === 0) {
    return;
  }
  const next = current.filter(
    (item) => typeof item === "string" && item !== id,
  );
  if (next.length === current.length) {
    return;
  }
  await redis.set(key, next);
}

/** Persist current start/sent wording onto the live rsvd.now → 미팅룸 thread. */
async function ensureMeetingroomSentCopyRepaired(): Promise<void> {
  const redis = getRedis();
  const done = await redis.get<string>(SENT_COPY_REPAIR_KEY);
  if (done) {
    return;
  }

  const guestEmail = normalizeEmail("rsvd.now@gmail.com");
  const ownerEmail = normalizeEmail("rsvmbs002@gmail.com");
  const spaces = await listCatalogSpaces();
  const space =
    spaces.find((row) => row.id === "jpuc18bekb5y") ??
    spaces.find(
      (row) =>
        row.name.trim() === "미팅룸" &&
        normalizeEmail(row.adminEmail) === ownerEmail,
    );
  if (!space) {
    await redis.set(SENT_COPY_REPAIR_KEY, new Date().toISOString());
    return;
  }

  const record = await readThreadRecord(space.id, guestEmail);
  if (!record) {
    await redis.set(SENT_COPY_REPAIR_KEY, new Date().toISOString());
    return;
  }

  const spaceName = record.spaceName.trim() || space.name.trim() || "미팅룸";
  const nickname =
    record.thread.applicantNickname?.trim() ||
    record.guestNickname.trim() ||
    "rsvd.now";
  const nextStart = reservationStartText(nickname, spaceName);
  const nextSent = reservationRequestSentText(spaceName, nickname);
  let changed = false;
  const messages = record.thread.messages.map((message) => {
    const modern = modernizeReservationChatMessageText(message.text, {
      applicantNickname: nickname,
      spaceName,
    });
    if (modern !== message.text) {
      changed = true;
      return { ...message, text: modern };
    }
    if (
      message.role === "system" &&
      message.text.includes("예약을 진행합니다. 먼저 예약 희망일을 선택하세요") &&
      message.text !== nextStart
    ) {
      changed = true;
      return { ...message, text: nextStart };
    }
    if (
      message.role === "system" &&
      message.text.includes("사장님께 예약 정보") &&
      message.text !== nextSent
    ) {
      changed = true;
      return { ...message, text: nextSent };
    }
    return message;
  });

  if (changed || !record.thread.applicantNickname?.trim()) {
    const updated = {
      ...record,
      guestNickname: record.guestNickname.trim() || nickname,
      thread: {
        ...record.thread,
        messages,
        applicantNickname: nickname,
      },
    };
    await redis.set(threadKey(space.id, guestEmail), updated);
  }

  await redis.set(SENT_COPY_REPAIR_KEY, new Date().toISOString());
}

/** Mirror owner-inbox thread ids into guest inboxes (needed for guest notices). */
async function ensureGuestInboxRepaired(): Promise<void> {
  const redis = getRedis();
  const done = await redis.get<string>(GUEST_INBOX_REPAIR_KEY);
  if (done) {
    return;
  }
  const spaces = await listCatalogSpaces();
  const adminEmails = [
    ...new Set(
      spaces
        .map((space) => normalizeEmail(space.adminEmail))
        .filter(Boolean),
    ),
  ];
  for (const adminEmail of adminEmails) {
    const records = await listInboxRecords(adminEmail);
    for (const record of records) {
      await addInboxIdToKey(guestInboxKey(record.guestEmail), record.id);
    }
  }
  await redis.set(GUEST_INBOX_REPAIR_KEY, new Date().toISOString());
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
    const admin = ownerEmail || normalizeEmail(space.adminEmail);
    await addInboxId(admin, existing.id);
    await addInboxIdToKey(guestInboxKey(guestEmail), existing.id);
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
      applicantNickname: nickname,
    }),
  });
}

/** Newest message timestamp in a thread (0 when empty / unparsable). */
function latestThreadMessageMs(
  messages: PersistedChatMessage[] | undefined,
): number {
  let latest = 0;
  if (!Array.isArray(messages)) {
    return latest;
  }
  for (const row of messages) {
    const createdMs = Date.parse(row.createdAt);
    if (Number.isFinite(createdMs) && createdMs > latest) {
      latest = createdMs;
    }
  }
  return latest;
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

  const nowMs = Date.now();
  const latestMs = latestThreadMessageMs(record.thread.messages);
  const prevReadMs = record.ownerLastReadAt
    ? Date.parse(record.ownerLastReadAt)
    : 0;
  // Skip only when already caught up past every row (open-chat poll churn).
  // Never skip just because we wrote recently — a peer can land inside that window.
  if (
    record.ownerSeenAt &&
    Number.isFinite(prevReadMs) &&
    prevReadMs >= latestMs
  ) {
    return record;
  }
  // Cover slightly future-skewed createdAt from client clocks / clamp.
  const watermarkIso = new Date(Math.max(nowMs, latestMs)).toISOString();
  const updated: ReservationRequestRecord = {
    ...record,
    ownerSeenAt: record.ownerSeenAt ?? watermarkIso,
    ownerLastReadAt: watermarkIso,
  };
  await getRedis().set(threadKey(space.id, guestEmail), updated);
  return updated;
}

export async function markReservationRequestReadByGuest(input: {
  guestEmail: string;
  spaceId: string;
}): Promise<ReservationRequestRecord | null> {
  const guestEmail = normalizeEmail(input.guestEmail);
  const record = await readThreadRecord(input.spaceId.trim(), guestEmail);
  if (!record || record.guestEmail !== guestEmail) {
    return null;
  }
  const nowMs = Date.now();
  const latestMs = latestThreadMessageMs(record.thread.messages);
  const prevReadMs = record.guestLastReadAt
    ? Date.parse(record.guestLastReadAt)
    : 0;
  if (Number.isFinite(prevReadMs) && prevReadMs >= latestMs) {
    return record;
  }
  const watermarkIso = new Date(Math.max(nowMs, latestMs)).toISOString();
  const updated: ReservationRequestRecord = {
    ...record,
    guestLastReadAt: watermarkIso,
  };
  await getRedis().set(threadKey(record.spaceId, guestEmail), updated);
  await addInboxIdToKey(guestInboxKey(guestEmail), record.id);
  return updated;
}

async function assertApprovedThreadActor(input: {
  actorEmail: string;
  asOwner: boolean;
  spaceId: string;
  guestEmail: string;
}): Promise<{
  spaceId: string;
  guestEmail: string;
  adminEmail: string;
  record: ReservationRequestRecord;
  spaceName: string;
} | null> {
  const actorEmail = normalizeEmail(input.actorEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const space = await getCatalogSpaceById(input.spaceId.trim());
  if (!space) {
    return null;
  }
  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail || adminEmail === guestEmail) {
    return null;
  }
  if (input.asOwner) {
    if (actorEmail !== adminEmail) {
      return null;
    }
  } else if (actorEmail !== guestEmail) {
    return null;
  }

  const record = await readThreadRecord(space.id, guestEmail);
  if (!record || record.ownerDecision !== "approved") {
    return null;
  }
  return {
    spaceId: space.id,
    guestEmail,
    adminEmail,
    record,
    spaceName: space.name.trim() || record.spaceName,
  };
}

/**
 * Append one free-text message after approval (idempotent by message id).
 * Avoids full-thread replace races that drop or duplicate peer sends.
 */
export async function appendApprovedReservationChatMessage(input: {
  actorEmail: string;
  asOwner: boolean;
  spaceId: string;
  guestEmail: string;
  message: {
    id: string;
    role: "guest" | "restaurant" | "system";
    text: string;
    createdAt: string;
  };
}): Promise<ReservationRequestRecord | null> {
  const authz = await assertApprovedThreadActor(input);
  if (!authz) {
    return null;
  }
  const expectedRole = input.asOwner ? "restaurant" : "guest";
  if (input.message.role !== expectedRole) {
    return null;
  }
  const text =
    typeof input.message.text === "string" ? input.message.text.trim() : "";
  if (!input.message.id.trim() || !text || text.length > 4000) {
    return null;
  }
  const createdMs = Date.parse(input.message.createdAt);
  if (!Number.isFinite(createdMs)) {
    return null;
  }
  // Free-text only while the reservation messaging window is open.
  if (
    !isReservationMessagingOpen({
      ownerDecision: "approved",
      selectedDate: authz.record.thread.selectedDate,
      selectedTime: authz.record.thread.selectedTime,
      sessionEndedAt: authz.record.thread.sessionEndedAt,
    })
  ) {
    return null;
  }

  const existing = authz.record.thread.messages ?? [];
  if (existing.some((row) => row.id === input.message.id)) {
    return authz.record;
  }

  const nowMs = Date.now();
  // Clamp client clocks so forged timestamps cannot reshuffle history wildly.
  const safeCreatedMs = Math.min(
    Math.max(createdMs, nowMs - 60_000),
    nowMs + 5_000,
  );
  const nowIso = new Date(nowMs).toISOString();
  const thread: PersistedReservationChatThread = {
    ...authz.record.thread,
    spaceId: authz.spaceId,
    spaceName: authz.spaceName,
    lastActivityAt: nowIso,
    requestSubmitted: true,
    isReservationActive: false,
    ownerDecision: "approved",
    messages: trimReservationChatMessagesToCap([
      ...existing,
      {
        id: input.message.id.trim().slice(0, 80),
        role: expectedRole,
        text,
        createdAt: new Date(safeCreatedMs).toISOString(),
      },
    ]),
  };

  const updated: ReservationRequestRecord = {
    ...authz.record,
    spaceName: authz.spaceName,
    ownerDecision: "approved",
    ownerSeenAt: authz.record.ownerSeenAt ?? nowIso,
    ownerLastReadAt: input.asOwner ? nowIso : authz.record.ownerLastReadAt,
    guestLastReadAt: input.asOwner ? authz.record.guestLastReadAt : nowIso,
    thread,
  };
  await getRedis().set(threadKey(authz.spaceId, authz.guestEmail), updated);
  await addInboxId(authz.adminEmail, updated.id);
  await addInboxIdToKey(guestInboxKey(authz.guestEmail), updated.id);
  return updated;
}

/**
 * Sync shared thread after owner approval (session end / bulk state).
 * Guest or space admin may call while decision is approved.
 */
export async function syncApprovedReservationChatThread(input: {
  actorEmail: string;
  asOwner: boolean;
  spaceId: string;
  guestEmail: string;
  thread: PersistedReservationChatThread;
}): Promise<ReservationRequestRecord | null> {
  const authz = await assertApprovedThreadActor(input);
  if (!authz) {
    return null;
  }

  const revived = reviveReservationChatThread(input.thread);
  if (!revived || revived.spaceId !== authz.spaceId) {
    return null;
  }

  // Bulk sync is metadata-only: never accept client-forged message rows.
  // Free-text must go through appendApprovedReservationChatMessage.
  // sessionEndedAt is computed server-side from the reserved slot — not client input.
  const nowIso = new Date().toISOString();
  const computedEnded = resolveReservationSessionEndedAt({
    ownerDecision: "approved",
    selectedDate: authz.record.thread.selectedDate,
    selectedTime: authz.record.thread.selectedTime,
    sessionEndedAt: authz.record.thread.sessionEndedAt,
  });
  const thread: PersistedReservationChatThread = {
    ...authz.record.thread,
    spaceId: authz.spaceId,
    spaceName: authz.spaceName,
    requestSubmitted: true,
    isReservationActive: false,
    ownerDecision: "approved",
    sessionEndedAt:
      computedEnded?.toISOString() ?? authz.record.thread.sessionEndedAt ?? null,
    lastActivityAt: nowIso,
    messages: trimReservationChatMessagesToCap(
      authz.record.thread.messages ?? [],
    ),
  };

  const updated: ReservationRequestRecord = {
    ...authz.record,
    spaceName: authz.spaceName,
    ownerDecision: "approved",
    ownerSeenAt: authz.record.ownerSeenAt ?? nowIso,
    ownerLastReadAt: input.asOwner ? nowIso : authz.record.ownerLastReadAt,
    guestLastReadAt: input.asOwner ? authz.record.guestLastReadAt : nowIso,
    thread,
  };
  await getRedis().set(threadKey(authz.spaceId, authz.guestEmail), updated);
  await addInboxId(authz.adminEmail, updated.id);
  await addInboxIdToKey(guestInboxKey(authz.guestEmail), updated.id);
  return updated;
}

/** Owner approve/reject — updates decision + shared thread payload. */
export async function setReservationOwnerDecision(input: {
  adminEmail: string;
  spaceId: string;
  guestEmail: string;
  decision: ReservationOwnerDecision;
  thread: PersistedReservationChatThread;
}): Promise<ReservationRequestRecord | null> {
  const adminEmail = normalizeEmail(input.adminEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const space = await getCatalogSpaceById(input.spaceId.trim());
  if (!space || normalizeEmail(space.adminEmail) !== adminEmail) {
    return null;
  }
  if (adminEmail === guestEmail) {
    return null;
  }

  const record = await readThreadRecord(space.id, guestEmail);
  if (!record || !isReservationRequestAwaitingOwnerDecision(record)) {
    return null;
  }

  const revived = reviveReservationChatThread(input.thread);
  if (!revived || revived.spaceId !== space.id) {
    return null;
  }

  const nowIso = new Date().toISOString();
  // Keep guest history intact; only append new system rows from the decision payload.
  const existingMessages = record.thread.messages ?? [];
  const existingIds = new Set(existingMessages.map((row) => row.id));
  const incoming = serializeReservationChatThread(revived).messages;
  const appendedSystem = incoming.filter(
    (row) =>
      !existingIds.has(row.id) &&
      row.role === "system" &&
      typeof row.text === "string" &&
      row.text.trim().length > 0 &&
      row.text.trim().length <= 4000,
  );
  const thread: PersistedReservationChatThread = {
    ...record.thread,
    spaceId: space.id,
    spaceName: space.name.trim() || record.spaceName,
    lastActivityAt: nowIso,
    requestSubmitted: true,
    isReservationActive: false,
    ownerDecision: input.decision,
    sessionEndedAt: null,
    messages: trimReservationChatMessagesToCap([
      ...existingMessages,
      ...appendedSystem,
    ]),
  };

  const updated: ReservationRequestRecord = {
    ...record,
    spaceName: space.name.trim() || record.spaceName,
    ownerDecision: input.decision,
    ownerSeenAt: record.ownerSeenAt ?? nowIso,
    ownerLastReadAt: nowIso,
    thread,
  };
  await getRedis().set(threadKey(space.id, guestEmail), updated);
  await addInboxId(adminEmail, updated.id);
  await addInboxIdToKey(guestInboxKey(guestEmail), updated.id);
  return updated;
}

/** Home-header notice for the signed-in user (owner requests + peer messages). */
export async function getHeaderChatNoticeForUser(input: {
  email: string;
  ownerVerified: boolean;
}): Promise<HeaderChatNotice | null> {
  await ensureReservationRequestBackfills();
  const email = normalizeEmail(input.email);
  if (!email) {
    return null;
  }

  const unreadReservationRequests: UnreadReservationRequestItem[] = [];
  const unreadPeerMessages: UnreadPeerMessageItem[] = [];
  let pendingOwnerReservationCount = 0;

  if (input.ownerVerified) {
    const ownerRecords = await listInboxRecordsForOwner(email);
    for (const record of ownerRecords) {
      if (isReservationRequestAwaitingOwnerDecision(record)) {
        pendingOwnerReservationCount += 1;
      }
      if (!record.ownerSeenAt) {
        unreadReservationRequests.push({
          spaceId: record.spaceId,
          spaceName: record.spaceName,
          guestEmail: record.guestEmail,
          guestNickname: record.guestNickname,
          requestedAt: record.requestedAt,
        });
        continue;
      }
      unreadPeerMessages.push(
        ...listUnreadPeerMessagesFromThread({
          messages: record.thread.messages,
          peerRole: "guest",
          lastReadAt: record.ownerLastReadAt ?? record.ownerSeenAt,
          spaceId: record.spaceId,
          spaceName: record.spaceName,
          asOwner: true,
          guestEmail: record.guestEmail,
          senderNickname: record.guestNickname,
        }),
      );
    }
  }

  const guestRecords = await listGuestInboxRecords(email);
  const spaces = await listCatalogSpaces();
  const users = await listCatalogUsers();
  for (const record of guestRecords) {
    const space = spaces.find((row) => row.id === record.spaceId);
    const adminEmail = normalizeEmail(space?.adminEmail ?? "");
    const ownerUser = users.find(
      (user) => normalizeEmail(user.email) === adminEmail,
    );
    const ownerNickname =
      (typeof ownerUser?.nickname === "string" && ownerUser.nickname.trim()) ||
      record.spaceName;
    if (record.ownerDecision === "approved") {
      // Guest: confirmed system card + restaurant free-text (incl. post-session).
      // Owner does not get the confirmed card as unread (approve bumps last-read).
      const events = listUnreadReservationMessagingEvents({
        messages: (record.thread.messages ?? []).map((message) => ({
          role: typeof message.role === "string" ? message.role : "",
          createdAt:
            typeof message.createdAt === "string" ? message.createdAt : "",
          text: typeof message.text === "string" ? message.text : "",
          showReservationConfirmedSummary: Boolean(
            message.showReservationConfirmedSummary,
          ),
        })),
        peerRole: "restaurant",
        lastReadAt: record.guestLastReadAt,
        ownerDecision: record.ownerDecision,
      });
      for (const event of events) {
        unreadPeerMessages.push({
          spaceId: record.spaceId,
          spaceName: record.spaceName,
          asOwner: false,
          guestEmail: record.guestEmail,
          senderNickname:
            event.kind === "confirmed" ? SYSTEM_SPEAKER : ownerNickname,
          createdAt: event.createdAt,
        });
      }
      continue;
    }
    unreadPeerMessages.push(
      ...listUnreadPeerMessagesFromThread({
        messages: record.thread.messages,
        peerRole: "restaurant",
        lastReadAt: record.guestLastReadAt,
        spaceId: record.spaceId,
        spaceName: record.spaceName,
        asOwner: false,
        guestEmail: record.guestEmail,
        senderNickname: ownerNickname,
      }),
    );
  }

  return selectHeaderChatNotice({
    unreadReservationRequests,
    unreadPeerMessages,
    pendingOwnerReservationCount,
  });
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
  const record = normalizeRecord(raw);
  if (!record) {
    return null;
  }

  const lastActivityAt = new Date(record.thread.lastActivityAt);
  const sessionEndedAt = record.thread.sessionEndedAt
    ? new Date(record.thread.sessionEndedAt)
    : null;
  if (
    Number.isNaN(lastActivityAt.getTime()) ||
    isReservationChatThreadExpired({
      lastActivityAt,
      sessionEndedAt:
        sessionEndedAt && !Number.isNaN(sessionEndedAt.getTime())
          ? sessionEndedAt
          : null,
    })
  ) {
    const space = await getCatalogSpaceById(record.spaceId);
    const adminEmail = normalizeEmail(space?.adminEmail ?? "");
    if (adminEmail) {
      await deleteReservationRequestRecord(record, adminEmail);
    } else {
      const redis = getRedis();
      await redis.del(threadKey(record.spaceId, normalizedGuest));
      await removeInboxIdFromKey(guestInboxKey(normalizedGuest), record.id);
    }
    return null;
  }

  return record;
}

async function listInboxRecords(
  adminEmail: string,
): Promise<ReservationRequestRecord[]> {
  return listRecordsByInboxKey(inboxKey(adminEmail));
}

async function listGuestInboxRecords(
  guestEmail: string,
): Promise<ReservationRequestRecord[]> {
  return listRecordsByInboxKey(guestInboxKey(guestEmail));
}

async function listRecordsByInboxKey(
  key: string,
): Promise<ReservationRequestRecord[]> {
  const ids = await getRedis().get<string[] | null>(key);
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
  await addInboxIdToKey(inboxKey(adminEmail), id);
}

async function addInboxIdToKey(key: string, id: string): Promise<void> {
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
  const guestEmailEarly = normalizeEmail(raw.guestEmail);
  const guestNicknameEarly =
    typeof raw.guestNickname === "string" && raw.guestNickname.trim()
      ? raw.guestNickname.trim()
      : guestEmailEarly;
  const threadSource =
    raw.thread && typeof raw.thread === "object"
      ? {
          ...raw.thread,
          applicantNickname:
            (typeof raw.thread.applicantNickname === "string" &&
              raw.thread.applicantNickname.trim()) ||
            guestNicknameEarly,
        }
      : raw.thread;
  const thread = reviveReservationChatThread(threadSource);
  if (!thread) {
    return null;
  }
  const guestEmail = guestEmailEarly;
  if (!guestEmail || typeof raw.spaceId !== "string" || !raw.spaceId) {
    return null;
  }
  const ownerSeenAt =
    typeof raw.ownerSeenAt === "string" && raw.ownerSeenAt
      ? raw.ownerSeenAt
      : null;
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
    ownerSeenAt,
    ownerLastReadAt:
      typeof raw.ownerLastReadAt === "string" && raw.ownerLastReadAt
        ? raw.ownerLastReadAt
        : ownerSeenAt,
    guestLastReadAt:
      typeof raw.guestLastReadAt === "string" && raw.guestLastReadAt
        ? raw.guestLastReadAt
        : null,
    ownerDecision: parseOwnerDecision(raw.ownerDecision),
    thread: serializeReservationChatThread(thread),
  };
}

function parseOwnerDecision(value: unknown): ReservationOwnerDecision | null {
  if (value === "approved" || value === "rejected") {
    return value;
  }
  return null;
}
