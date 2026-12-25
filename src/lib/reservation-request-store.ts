/**
 * Redis store for reservation requests (guest thread → owner inbox).
 */

import {
  emailFromUserId,
  formatPhoneDisplay,
  normalizeEmail,
  userIdFromEmail,
} from "@/domain/auth";
import {
  listUnreadPeerMessagesFromThread,
  selectHeaderChatNotice,
  type HeaderChatNotice,
  type UnreadPeerMessageItem,
  type UnreadReservationRequestItem,
} from "@/domain/header-chat-notices";
import { listUpcomingApprovedGuestReservations } from "@/domain/profile-calendar";
import {
  archivePastReservationCardWidgets,
  buildCompletedReservationRequestMessages,
  compareChatMessageRowsByTime,
  createApproveFailureSystemMessages,
  createCancelSyncFailureMessage,
  createGuestReservationCancelFlowMessage,
  createOwnerReservationRejectFlowMessage,
  createReservationConfirmedSummaryMessage,
  createReservationDayMorningMessage,
  createReservationFreeChatOpenMessage,
  filterReservationChatMessagesForViewer,
  isApproveFailureSystemMessageId,
  isReservationCancelOrRejectDoneMessageId,
  isReservationDayMorningDue,
  isReservationMessagingOpen,
  isReservationCancelCutoffReached,
  listUnreadReservationMessagingEvents,
  modernizeReservationChatMessageText,
  reservationDayMorningMessageId,
  reservationRequestSentText,
  reservationStartText,
  reservationSummaryFieldsFromBooking,
  RESERVATION_APPROVE_FAILURE_NOTICE_LABEL,
  RESERVATION_APPROVE_FAILURE_SOLD_OUT_TEXT,
  RESERVATION_APPROVE_FAILURE_STORE_TEXT,
  RESERVATION_CANCEL_SYNC_FAILURE_TEXT,
  resolveReservationSessionEndedAt,
  stampReservationSummaryOnMessages,
  SYSTEM_SPEAKER,
  type GuestReservationCancelFlowKind,
  type OwnerReservationRejectFlowKind,
  type OwnerReservationRejectReason,
  type ReservationApproveFailureReason,
} from "@/domain/reservation-chat";
import {
  findVisitReviewChoice,
  isVisitGuestNoticeMessageId,
  isVisitReviewDue,
  isVisitReviewMessageId,
  listMissingVisitGuestNotices,
  visitGuestNoticeMessageId,
  visitGuestNoticeText,
  visitReviewDueAtMs,
  visitReviewMessageId,
  visitReviewOutcomeForChoice,
  visitReviewPromptText,
  visitReviewReplyMessageId,
  visitReviewReplyText,
  visitReviewSlotKey,
  type VisitReviewChoice,
} from "@/domain/visit-review";
import {
  CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT,
  CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
  createCatchtableCancelDisclaimerMessageId,
  createCatchtableRegisterDisclaimerMessageId,
  isCatchtableAdminNickname,
  isCatchtableRegisteredReservation,
} from "@/domain/catchtable-message";
import {
  bookingWindowRange,
  buildClubSlotClosures,
  omitLeadDayClosures,
  buildReservationOccupancyMap,
  isBookableStartTimeSoldOut,
  isBookableStartTimeTooSoon,
  parseDateKey,
  toDateKey,
  toSeoulDateKey,
  type ReservationOccupancyMap,
  type ReservationSlotClosureMap,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import { fetchRsvClubSpaceAvailability } from "@/lib/rsvclub-client";
import { isRsvClubIntegrationEnabled } from "@/lib/rsvclub-integration-store";
import {
  cancelSyncedRsvClubReservation,
  createSyncedRsvClubReservation,
  isRsvClubLinkedSpace,
  requireRsvClubSyncIfLinked,
  RsvClubSyncError,
} from "@/lib/rsvclub-reservation-sync";
import { clampPartySizeWithRsvClubMax } from "@/domain/rsvclub-integration";
import {
  isReservationChatThreadExpired,
  reviveReservationChatThread,
  serializeReservationChatThread,
  trimReservationChatMessagesToCap,
  type PersistedChatMessage,
  type PersistedReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import {
  getOperatorLastReadAt,
  getOperatorSeenAt,
  hasInProgressReservation,
  isReservationRequestAwaitingOwnerDecision,
  listUnreadOwnerNotices,
  reservationRequestId,
  toOwnerReservationRequestNotice,
  type OwnerReservationRequestNotice,
  type ReservationOwnerDecision,
  type ReservationRequestRecord,
} from "@/domain/reservation-request";
import {
  GUEST_RESERVATION_CHAT_LIST_LIMIT,
  guestInboxIdsFromLiveRecords,
  guestThreadActivityScore,
  takeGuestReservationChatListRecords,
} from "@/domain/guest-reservation-list";
import {
  computeLoyaltyIndexRaw,
  computeLoyaltyRankFromRawScores,
  listLoyaltyIndexEventsFromRecord,
  LOYALTY_INDEX_BASE,
} from "@/domain/loyalty-index";
import {
  isOwnerDemotionDeactivated,
  type AdminSpace,
} from "@/domain/admin-space";
import type { SpaceRegularMember } from "@/domain/space";
import {
  getCatalogSpaceById,
  listCatalogSpaces,
  listCatalogUsers,
  listCatalogUsersSnapshot,
  touchCatalogSpaceMemberLastReservedAt,
} from "@/lib/admin-catalog";
import {
  removeReservationFromCalendar,
  runAfterResponse,
  syncApprovedReservationToCalendar,
} from "@/lib/google-calendar";
import {
  sendReservationCancelledNotices,
  sendReservationCompletedNotices,
} from "@/lib/reservation-completion-sms";
import { getRedis, isRedisConfigured } from "@/lib/redis";
import { scanRedisKeys, scanRedisKeysWithAffixes } from "@/lib/redis-scan";

const THREAD_PREFIX = "rsvd:rr:thread:";
const INBOX_PREFIX = "rsvd:rr:inbox:";
const GUEST_INBOX_PREFIX = "rsvd:rr:guest-inbox:";
/** Complete guest thread ids (uncapped). Chat list takes the newest 100 live rows. */
const GUEST_THREADS_PREFIX = "rsvd:rr:guest-threads:";
const GUEST_THREADS_Z_PREFIX = "rsvd:rr:guest-threads-z:";
const GUEST_THREADS_READY_PREFIX = "rsvd:rr:guest-threads-ready:";
const GUEST_THREADS_Z_READY_PREFIX = "rsvd:rr:guest-threads-z-ready:";
const GUEST_THREADS_LOCK_PREFIX = "rsvd:rr:guest-threads-lock:";
const GUEST_LIST_REV_PREFIX = "rsvd:rr:guest-list-rev:";
const OWNER_LIST_REV_PREFIX = "rsvd:rr:owner-list-rev:";
const GUEST_THREADS_LOCK_TTL_SECONDS = 15;
/** One-shot seed for the live rsvd.now → 미팅룸 request that predated Redis inbox. */
const BACKFILL_KEY = "rsvd:rr:backfill:meetingroom-rsvdnow:v1";
/** Bump to re-mirror owner-inbox ids into guest inboxes on prod. */
const GUEST_INBOX_REPAIR_KEY = "rsvd:rr:guest-inbox-repair:v2";
/** Rewrite legacy system copy on the live 미팅룸 thread. */
const SENT_COPY_REPAIR_KEY = "rsvd:rr:repair:meetingroom-chat-copy:v3";
/** Drop reservation chats where guestEmail is the space admin (self-chat). */
const OWNER_SELF_CHAT_REPAIR_KEY = "rsvd:rr:repair:owner-self-chats:v1";
/** Backfill guest visit-outcome notices for already-reviewed historical threads. */
const VISIT_GUEST_NOTICE_BACKFILL_KEY =
  "rsvd:rr:repair:visit-guest-notices:v1";
/** Persist owner-reject done copy: "{이름} 님께서" → "{이름} 님,". */
const OWNER_REJECT_DONE_COPY_BACKFILL_KEY =
  "rsvd:rr:repair:owner-reject-done-copy:v1";
/** One-shot wipe of all reservation-chat Redis data for a clean test reset. */
const RESERVATION_CHAT_WIPE_KEY = "rsvd:rr:wipe-chats:v2026-12-01b";

function threadKey(spaceId: string, guestEmail: string): string {
  return `${THREAD_PREFIX}${reservationRequestId(spaceId, guestEmail)}`;
}

function inboxKey(adminEmail: string): string {
  return `${INBOX_PREFIX}${normalizeEmail(adminEmail)}`;
}

function guestInboxKey(guestEmail: string): string {
  return `${GUEST_INBOX_PREFIX}${normalizeEmail(guestEmail)}`;
}

function guestThreadsKey(guestEmail: string): string {
  return `${GUEST_THREADS_PREFIX}${normalizeEmail(guestEmail)}`;
}

function guestThreadsZKey(guestEmail: string): string {
  return `${GUEST_THREADS_Z_PREFIX}${normalizeEmail(guestEmail)}`;
}

function guestThreadsReadyKey(guestEmail: string): string {
  return `${GUEST_THREADS_READY_PREFIX}${normalizeEmail(guestEmail)}`;
}

function guestThreadsZReadyKey(guestEmail: string): string {
  return `${GUEST_THREADS_Z_READY_PREFIX}${normalizeEmail(guestEmail)}`;
}

function guestThreadKeySuffix(guestEmail: string): string {
  return `:${normalizeEmail(guestEmail)}`;
}

async function scanGuestThreadKeys(guestEmail: string): Promise<string[]> {
  const suffix = guestThreadKeySuffix(guestEmail);
  if (suffix === ":") {
    return [];
  }
  return scanRedisKeysWithAffixes(THREAD_PREFIX, suffix);
}

async function scanSpaceThreadKeys(spaceId: string): Promise<string[]> {
  const id = spaceId.trim();
  if (!id) {
    return [];
  }
  return scanRedisKeysWithAffixes(`${THREAD_PREFIX}${id}:`);
}

function guestThreadsLockKey(guestEmail: string): string {
  return `${GUEST_THREADS_LOCK_PREFIX}${normalizeEmail(guestEmail)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function guestListRevKey(guestEmail: string): string {
  return `${GUEST_LIST_REV_PREFIX}${normalizeEmail(guestEmail)}`;
}

function ownerListRevKey(adminEmail: string): string {
  return `${OWNER_LIST_REV_PREFIX}${normalizeEmail(adminEmail)}`;
}

/**
 * Drop admin-register markers so the next cycle is a normal guest reservation chat.
 * Call when the admin-registered session ends (cancel or slot messaging window).
 */
function withoutAdminRegisteredFlags(
  record: ReservationRequestRecord,
): ReservationRequestRecord {
  const {
    adminRegistered: _flag,
    adminRegisteredByEmail: _by,
    catchtableRegistered: _ct,
    rsvClubReservationId: _clubId,
    ...rest
  } = record;
  const {
    adminRegistered: _threadFlag,
    catchtableRegistered: _threadCt,
    ...threadRest
  } = record.thread;
  return {
    ...rest,
    thread: threadRest,
  };
}

export function isReservationRequestStoreConfigured(): boolean {
  return isRedisConfigured();
}

export type StoreOperatorAuth = {
  space: AdminSpace;
  adminEmail: string;
  actorEmail: string;
  senderRole: "owner" | "manager";
};

/**
 * Authorize a store-side reservation-chat operator for `spaceId`:
 * either the store owner (`adminEmail`) or an active supervisor (책임자) on that space.
 */
export async function resolveStoreOperatorAuth(
  spaceId: string,
  actorEmail: string,
): Promise<StoreOperatorAuth | null> {
  const actor = normalizeEmail(actorEmail);
  const sid = spaceId.trim();
  if (!actor || !sid) {
    return null;
  }
  const space = await getCatalogSpaceById(sid);
  if (!space) {
    return null;
  }
  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail) {
    return null;
  }
  if (actor === adminEmail) {
    return { space, adminEmail, actorEmail: actor, senderRole: "owner" };
  }
  if (isOwnerDemotionDeactivated(space)) {
    return null;
  }
  const { isActiveSupervisorForSpace } = await import("@/lib/store-staff");
  if (await isActiveSupervisorForSpace(space.id, actor)) {
    return { space, adminEmail, actorEmail: actor, senderRole: "manager" };
  }
  return null;
}

function operatorReadPatch(
  record: ReservationRequestRecord,
  actorEmail: string,
  senderRole: "owner" | "manager",
  atIso: string,
): Pick<
  ReservationRequestRecord,
  | "ownerSeenAt"
  | "ownerLastReadAt"
  | "operatorSeenAtByEmail"
  | "operatorLastReadAtByEmail"
> {
  return {
    ownerSeenAt:
      senderRole === "owner"
        ? (record.ownerSeenAt ?? atIso)
        : record.ownerSeenAt,
    ownerLastReadAt: senderRole === "owner" ? atIso : record.ownerLastReadAt,
    operatorSeenAtByEmail: {
      ...(record.operatorSeenAtByEmail ?? {}),
      [actorEmail]: record.operatorSeenAtByEmail?.[actorEmail] ?? atIso,
    },
    operatorLastReadAtByEmail: {
      ...(record.operatorLastReadAtByEmail ?? {}),
      [actorEmail]: atIso,
    },
  };
}

/** Run the versioned one-shot chat wipe if it has not completed yet. */
export async function ensureReservationChatWipeOnce(): Promise<{
  wiped: boolean;
  deletedThreads: number;
  deletedOwnerInboxes: number;
  deletedGuestInboxes: number;
}> {
  const redis = getRedis();
  const wipeDone = await redis.get<string>(RESERVATION_CHAT_WIPE_KEY);
  if (wipeDone) {
    return {
      wiped: false,
      deletedThreads: 0,
      deletedOwnerInboxes: 0,
      deletedGuestInboxes: 0,
    };
  }
  const result = await clearAllReservationRequestData();
  await redis.set(RESERVATION_CHAT_WIPE_KEY, new Date().toISOString());
  return { wiped: true, ...result };
}

/**
 * Delete every reservation-request thread + owner/guest inbox list.
 * Keeps one-shot backfill/repair markers set so historical seeds do not return.
 */
export async function clearAllReservationRequestData(): Promise<{
  deletedThreads: number;
  deletedOwnerInboxes: number;
  deletedGuestInboxes: number;
}> {
  const redis = getRedis();
  const patterns = [
    `${THREAD_PREFIX}*`,
    `${INBOX_PREFIX}*`,
    `${GUEST_INBOX_PREFIX}*`,
    `${GUEST_THREADS_PREFIX}*`,
    `${GUEST_THREADS_Z_PREFIX}*`,
    `${GUEST_THREADS_READY_PREFIX}*`,
    `${GUEST_THREADS_Z_READY_PREFIX}*`,
    `${GUEST_THREADS_LOCK_PREFIX}*`,
    `${GUEST_LIST_REV_PREFIX}*`,
    `${OWNER_LIST_REV_PREFIX}*`,
  ] as const;
  const counts = patterns.map(() => 0);
  for (let index = 0; index < patterns.length; index += 1) {
    const keys = await scanRedisKeys(patterns[index]!);
    counts[index] = keys.length;
    if (keys.length === 0) {
      continue;
    }
    const chunkSize = 100;
    for (let offset = 0; offset < keys.length; offset += chunkSize) {
      const chunk = keys.slice(offset, offset + chunkSize);
      await redis.del(...chunk);
    }
  }
  const now = new Date().toISOString();
  await redis.set(BACKFILL_KEY, now);
  await redis.set(GUEST_INBOX_REPAIR_KEY, now);
  await redis.set(SENT_COPY_REPAIR_KEY, now);
  await redis.set(OWNER_SELF_CHAT_REPAIR_KEY, now);
  await redis.set(VISIT_GUEST_NOTICE_BACKFILL_KEY, now);
  // Process-local repairs should not re-run against an empty store this boot.
  reservationRepairsSettled = true;
  return {
    deletedThreads: counts[0],
    deletedOwnerInboxes: counts[1],
    deletedGuestInboxes: counts[2],
  };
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
    const text = typeof row.text === "string" ? row.text : "";
    const createdAt =
      typeof row.createdAt === "string" ? row.createdAt.trim() : "";
    if (!id || text.length > 4000 || !Number.isFinite(Date.parse(createdAt))) {
      continue;
    }
    const isStructural =
      Boolean(row.showReservationSummary) ||
      Boolean(row.showContactForm) ||
      Boolean(row.showDatePicker) ||
      Boolean(row.showReservationConfirmedSummary);
    // Summary/contact/date cards are empty-text structural rows — keep them.
    if (!isStructural && !text.trim()) {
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
   * Pass false only for non-alerting metadata repairs (never for local re-seed).
   */
  markOwnerUnread?: boolean;
  /** When false, skip sold-out enforcement (historical one-shot seeds only). */
  enforceCapacity?: boolean;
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
  // Store admin or active supervisor cannot open/submit a guest reservation chat on that space.
  if (adminEmail === guestEmail) {
    return null;
  }
  const { isActiveStaffForSpace } = await import("@/lib/store-staff");
  if (await isActiveStaffForSpace(space.id, guestEmail)) {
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

  // Approved + still in messaging window: append/decision-only — do not reset.
  // After the reserved slot ends, fall through so the guest can submit again.
  if (existing?.ownerDecision === "approved") {
    const messagingOpen = isReservationMessagingOpen({
      ownerDecision: "approved",
      selectedDate: existing.thread.selectedDate,
      selectedTime: existing.thread.selectedTime,
      sessionEndedAt: existing.thread.sessionEndedAt,
    });
    if (messagingOpen || input.markOwnerUnread === false) {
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
      await persistReservationThread(touched);
      await addInboxId(adminEmail, id);
      await rememberGuestThread(guestEmail, id);
      return touched;
    }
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
    await persistReservationThread(touched);
    await addInboxId(adminEmail, id);
    await rememberGuestThread(guestEmail, id);
    return touched;
  }

  // Capacity: pending + approved holds (exclude this guest's prior hold).
  if (input.enforceCapacity !== false) {
    const dateKey =
      typeof input.thread.selectedDate === "string"
        ? input.thread.selectedDate.trim()
        : "";
    const time =
      typeof input.thread.selectedTime === "string"
        ? input.thread.selectedTime.trim()
        : "";
    if (!dateKey || !time) {
      return null;
    }
    const { occupancy, closures } = await getSpaceOccupancyWithClosures(
      space.id,
      { excludeGuestEmail: guestEmail },
    );
    if (
      isBookableStartTimeSoldOut(
        spaceBookingRulesFromAdminSpace(space),
        dateKey,
        time,
        occupancy,
        closures,
      ) ||
      isBookableStartTimeTooSoon(dateKey, time)
    ) {
      throw new ReservationSlotSoldOutError();
    }
  }

  // First insert (even if client asked markOwnerUnread:false) must alert owner.
  const markUnread = true;
  const nowIso = new Date().toISOString();
  const threadActivityAt =
    typeof input.thread.lastActivityAt === "string" &&
    input.thread.lastActivityAt
      ? input.thread.lastActivityAt
      : nowIso;
  // Guest payload cannot forge restaurant voice — reattach prior restaurant /
  // confirmed rows from Redis so resubmit does not erase store chat history.
  const guestSafeMessages = sanitizeGuestSubmittedMessages(
    input.thread.messages,
  );
  const guestIds = new Set(guestSafeMessages.map((row) => row.id));
  // Keep restaurant/confirmed rows and cancel/reject-done boundaries that the
  // guest payload omitted — otherwise past-cycle archive loses its anchor.
  const preservedHistoryMessages = (existing?.thread.messages ?? []).filter(
    (row) =>
      !guestIds.has(row.id) &&
      (row.role === "restaurant" ||
        Boolean(row.showReservationConfirmedSummary) ||
        isVisitReviewMessageId(row.id) ||
        isVisitGuestNoticeMessageId(row.id) ||
        isReservationCancelOrRejectDoneMessageId(row.id)),
  );
  const mergedHistory = trimReservationChatMessagesToCap(
    [...preservedHistoryMessages, ...guestSafeMessages].sort(
      compareChatMessageRowsByTime,
    ),
  );
  const safeMessages = archivePastReservationCardWidgets(mergedHistory);
  const submitSummaryFields = reservationSummaryFieldsFromBooking({
    spaceName: spaceName || input.thread.spaceName,
    dateKey: input.thread.selectedDate,
    time: input.thread.selectedTime,
    partySize: input.thread.selectedPartySize,
    nickname,
    contactPhone: input.thread.contactPhone || "",
  });
  const stampedSubmitMessages = submitSummaryFields
    ? stampReservationSummaryOnMessages(safeMessages, submitSummaryFields)
    : safeMessages;
  const record: ReservationRequestRecord = {
    id,
    spaceId: space.id,
    spaceName: spaceName || input.thread.spaceName,
    guestEmail,
    guestNickname: nickname,
    // New submit (incl. rebook after cancel/session-end) bumps the request clock.
    requestedAt: threadActivityAt,
    ownerSeenAt: markUnread ? null : (existing?.ownerSeenAt ?? null),
    ownerLastReadAt: markUnread ? null : (existing?.ownerLastReadAt ?? null),
    ...(markUnread
      ? {}
      : {
          operatorSeenAtByEmail: existing?.operatorSeenAtByEmail,
          operatorLastReadAtByEmail: existing?.operatorLastReadAtByEmail,
        }),
    // Guest just submitted — treat as read up to this activity for guest side.
    guestLastReadAt: threadActivityAt,
    // Fresh submit clears prior decision so the owner sees a new pending request.
    ownerDecision: null,
    thread: {
      ...input.thread,
      spaceId: space.id,
      spaceName: spaceName || input.thread.spaceName,
      requestSubmitted: true,
      isReservationActive: false,
      ownerDecision: null,
      lastActivityAt: threadActivityAt,
      messages: stampedSubmitMessages,
      sessionEndedAt: null,
      // Server-owned: never trust client payload; keep past 방문 평가 results.
      visitOutcomes: existing?.thread.visitOutcomes,
    },
  };

  await persistReservationThread(record);
  await addInboxId(adminEmail, id);
  await rememberGuestThread(guestEmail, id);
  return record;
}

/**
 * Persist unsubmitted guest reservation-chat history (system start/stop, picker
 * progress) so the guest list treats it as an existing chat. Does not add the
 * thread to the owner inbox or raise owner unread notices.
 */
export async function upsertGuestReservationChatDraft(input: {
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
  if (!space) {
    return null;
  }

  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail || adminEmail === guestEmail) {
    return null;
  }
  const { isActiveStaffForSpace } = await import("@/lib/store-staff");
  if (await isActiveStaffForSpace(space.id, guestEmail)) {
    return null;
  }

  const incomingMessages = input.thread.messages ?? [];
  if (incomingMessages.length === 0) {
    return null;
  }

  const existing = await readThreadRecord(space.id, guestEmail);
  if (!space.active && !existing) {
    return null;
  }

  // Never demote a live submitted or approved open-messaging thread.
  if (existing && isReservationRequestAwaitingOwnerDecision(existing)) {
    return existing;
  }
  if (existing?.ownerDecision === "approved") {
    const messagingOpen = isReservationMessagingOpen({
      ownerDecision: "approved",
      selectedDate: existing.thread.selectedDate,
      selectedTime: existing.thread.selectedTime,
      sessionEndedAt: existing.thread.sessionEndedAt,
    });
    if (messagingOpen) {
      return existing;
    }
  }

  const id = reservationRequestId(space.id, guestEmail);
  const nickname =
    input.guestNickname.trim() || existing?.guestNickname || guestEmail;
  const spaceName =
    space.name.trim() || input.thread.spaceName || existing?.spaceName || "";
  const lastActivityAt =
    input.thread.lastActivityAt || new Date().toISOString();
  const messages = trimReservationChatMessagesToCap(incomingMessages);

  const record: ReservationRequestRecord = {
    id,
    spaceId: space.id,
    spaceName,
    guestEmail,
    guestNickname: nickname,
    requestedAt: existing?.requestedAt ?? lastActivityAt,
    // Drafts stay owner-seen so a stray inbox link cannot raise a new-request notice.
    ownerSeenAt: existing?.ownerSeenAt ?? lastActivityAt,
    ownerLastReadAt: existing?.ownerLastReadAt ?? null,
    guestLastReadAt: lastActivityAt,
    ownerDecision: null,
    thread: {
      ...input.thread,
      spaceId: space.id,
      spaceName,
      requestSubmitted: false,
      ownerDecision: null,
      lastActivityAt,
      messages,
      applicantNickname:
        input.thread.applicantNickname?.trim().slice(0, 40) ||
        existing?.thread.applicantNickname ||
        nickname,
      visitOutcomes: existing?.thread.visitOutcomes,
    },
  };

  await persistReservationThread(record);
  // Guest list only — owner learns of this chat on real submit.
  await rememberGuestThread(guestEmail, id);
  return record;
}

/** True when the guest has a future owner-approved visit at the space. */
export async function hasGuestInProgressReservation(
  spaceId: string,
  guestEmail: string,
): Promise<boolean> {
  if (!isReservationRequestStoreConfigured()) {
    return false;
  }
  const record = await readThreadRecord(spaceId, guestEmail);
  return hasInProgressReservation(record);
}

function regularMembersForRanking(
  space: AdminSpace,
): SpaceRegularMember[] {
  if (space.regularMembers?.length) {
    return space.regularMembers;
  }
  const likedAt = space.lastLikedAt || new Date(0).toISOString();
  return (space.regularUserIds ?? []).map((userId, index) => ({
    userId,
    likedAt,
    lastReservedAt: index === 0 ? space.lastReservedAt || "" : "",
    imageUrl: "",
  }));
}

/**
 * Viewer's 단골지수 rank (1-based) among the space's 단골들.
 * Population = current regularMembers (liked users; sample ids score base).
 * Equal scores share the same rank.
 */
export async function getGuestBookmarkLoyaltyRanks(
  guestEmail: string,
  now: Date = new Date(),
): Promise<Record<string, number>> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized || !isReservationRequestStoreConfigured()) {
    return {};
  }
  const viewerId = userIdFromEmail(normalized);
  const spaces = await listCatalogSpaces();
  const ranks: Record<string, number> = {};
  const viewerSpaces = spaces.filter((space) => {
    if (!space.active) {
      return false;
    }
    return regularMembersForRanking(space).some(
      (member) => member.userId === viewerId,
    );
  });
  await Promise.all(
    viewerSpaces.map(async (space) => {
      const members = regularMembersForRanking(space);
      const candidates = members.some(
        (member) => member.userId === viewerId,
      )
        ? [...members]
        : [
            ...members,
            {
              userId: viewerId,
              likedAt: now.toISOString(),
              lastReservedAt: "",
              imageUrl: "",
            },
          ];
      const memberEmails = candidates.map((member) =>
        emailFromUserId(member.userId),
      );
      const raws = await mgetThreadRecords(
        memberEmails.map((email) =>
          email ? threadKey(space.id, email) : "",
        ).filter(Boolean),
      );
      const rawByEmail = new Map<string, ReservationRequestRecord | null>();
      let rawIndex = 0;
      for (const email of memberEmails) {
        if (!email) {
          continue;
        }
        rawByEmail.set(email, raws[rawIndex] ?? null);
        rawIndex += 1;
      }
      const rawScores = await Promise.all(
        memberEmails.map(async (email) => {
          if (!email) {
            return LOYALTY_INDEX_BASE;
          }
          const record = await snapshotThreadRecord(
            rawByEmail.get(email) ?? null,
            email,
          );
          if (!record) {
            return LOYALTY_INDEX_BASE;
          }
          return computeLoyaltyIndexRaw(
            listLoyaltyIndexEventsFromRecord(record, now),
            now,
          );
        }),
      );
      const viewerIndex = candidates.findIndex(
        (member) => member.userId === viewerId,
      );
      if (viewerIndex === -1) {
        return;
      }
      const viewerRaw = rawScores[viewerIndex] ?? LOYALTY_INDEX_BASE;
      ranks[space.id] = computeLoyaltyRankFromRawScores(rawScores, viewerRaw);
    }),
  );
  return ranks;
}

export async function getReservationRequest(
  spaceId: string,
  guestEmail: string,
): Promise<ReservationRequestRecord | null> {
  return readThreadRecord(spaceId, guestEmail);
}

/** Slot capacity exhausted for the requested start time. */
export class ReservationSlotSoldOutError extends Error {
  readonly code = "slot_sold_out" as const;
  constructor(message = "선택하신 시간은 예약이 마감되었습니다.") {
    super(message);
    this.name = "ReservationSlotSoldOutError";
  }
}

/**
 * Owner approve failed after the thread was reset to pre-「예약하기」
 * with dual viewer-private system notices. Carry the persisted record
 * so the API can return it to the client.
 */
export class ReservationApproveProcessError extends Error {
  readonly resetRecord: ReservationRequestRecord;
  readonly code: ReservationApproveFailureReason;
  constructor(
    message: string,
    resetRecord: ReservationRequestRecord,
    code: ReservationApproveFailureReason,
  ) {
    super(message);
    this.name = "ReservationApproveProcessError";
    this.resetRecord = resetRecord;
    this.code = code;
  }
}

/**
 * Club cancel sync failed; RSVD booking stays approved and a shared
 * chat notice was persisted. Carry the record for the API response.
 */
export class ReservationCancelSyncFailedError extends Error {
  readonly record: ReservationRequestRecord;
  constructor(message: string, record: ReservationRequestRecord) {
    super(message);
    this.name = "ReservationCancelSyncFailedError";
    this.record = record;
  }
}

/**
 * Occupancy for one space from owner-inbox holds (pending + approved).
 * Optionally exclude a guest (their own hold) when validating a resubmit.
 */
export async function getSpaceReservationOccupancy(
  spaceId: string,
  options?: { excludeGuestEmail?: string },
): Promise<ReservationOccupancyMap> {
  await ensureReservationRequestBackfills();
  const space = await getCatalogSpaceById(spaceId.trim());
  if (!space) {
    return {};
  }
  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail) {
    return {};
  }
  const exclude = normalizeEmail(options?.excludeGuestEmail ?? "");
  const records = await listInboxRecordsForOwner(adminEmail, undefined, space.id);
  const holds = records
    .filter((record) => record.spaceId === space.id)
    .filter((record) => !exclude || normalizeEmail(record.guestEmail) !== exclude)
    .map((record) => ({
      selectedDate: record.thread.selectedDate,
      selectedTime: record.thread.selectedTime,
      requestSubmitted: record.thread.requestSubmitted,
      ownerDecision: record.ownerDecision ?? record.thread.ownerDecision,
    }));
  return buildReservationOccupancyMap(holds);
}

/**
 * RSV Club linked-store closures for RSVD date/time close policy.
 * Default fail-open (empty) when Club API unavailable — calendar UX.
 * Pass `requireClub: true` for Catchtable (fail closed).
 */
export async function getSpaceExternalSlotClosures(
  spaceId: string,
  options?: { requireClub?: boolean },
): Promise<
  | { ok: true; closures: ReservationSlotClosureMap }
  | { ok: false; error: string }
> {
  const space = await getCatalogSpaceById(spaceId.trim());
  if (!space) {
    return { ok: true, closures: {} };
  }
  if (
    !space.rsvClubIntegrationEnabled ||
    !String(space.rsvClubSpaceId ?? "").trim()
  ) {
    return { ok: true, closures: {} };
  }
  if (!(await isRsvClubIntegrationEnabled())) {
    return { ok: true, closures: {} };
  }

  const rules = spaceBookingRulesFromAdminSpace(space);
  const { start, end } = bookingWindowRange(rules);
  if (end < start) {
    return { ok: true, closures: {} };
  }
  const fromDateKey = toDateKey(start);
  const untilDateKey = toDateKey(end);
  const club = await fetchRsvClubSpaceAvailability(
    String(space.rsvClubSpaceId).trim(),
    fromDateKey,
    untilDateKey,
  );
  if (!club.ok) {
    console.error(
      "getSpaceExternalSlotClosures club fetch failed",
      space.id,
      club.error,
    );
    if (options?.requireClub) {
      return { ok: false, error: club.error };
    }
    return { ok: true, closures: {} };
  }
  return {
    ok: true,
    closures: buildClubSlotClosures(
      rules,
      club.availableByDate,
      fromDateKey,
      untilDateKey,
      club.blockedByDate,
    ),
  };
}

/** Calendar / booking UI: Club fetch failures fail-open to empty closures. */
export async function getSpaceOccupancyWithClosures(
  spaceId: string,
  options?: { excludeGuestEmail?: string },
): Promise<{
  occupancy: ReservationOccupancyMap;
  closures: ReservationSlotClosureMap;
}> {
  const [occupancy, closuresResult] = await Promise.all([
    getSpaceReservationOccupancy(spaceId, options),
    getSpaceExternalSlotClosures(spaceId),
  ]);
  return {
    occupancy,
    closures: closuresResult.ok ? closuresResult.closures : {},
  };
}

/** Catchtable analyze: linked Club availability is required (Q5). */
export async function getSpaceOccupancyWithClosuresForCatchtable(
  spaceId: string,
  options?: { excludeGuestEmail?: string },
): Promise<
  | {
      ok: true;
      occupancy: ReservationOccupancyMap;
      closures: ReservationSlotClosureMap;
    }
  | { ok: false; error: string }
> {
  const [occupancy, closuresResult] = await Promise.all([
    getSpaceReservationOccupancy(spaceId, options),
    getSpaceExternalSlotClosures(spaceId, { requireClub: true }),
  ]);
  if (!closuresResult.ok) {
    return closuresResult;
  }
  return {
    ok: true,
    occupancy,
    closures: closuresResult.closures,
  };
}

function spaceBookingRulesFromAdminSpace(space: {
  bookingBufferDays?: number;
  maxBookingDays?: number;
  minPartySize?: number;
  maxPartySize?: number;
  rsvClubIntegrationEnabled?: boolean;
  rsvClubMaxCapacity?: number;
  weeklyHours: SpaceBookingRules["weeklyHours"];
  exceptions?: SpaceBookingRules["exceptions"];
}): SpaceBookingRules {
  const minPartySize = Math.max(1, Number(space.minPartySize) || 1);
  const maxPartySize = Math.max(minPartySize, Number(space.maxPartySize) || 6);
  const party = space.rsvClubIntegrationEnabled
    ? clampPartySizeWithRsvClubMax(
        minPartySize,
        maxPartySize,
        space.rsvClubMaxCapacity,
      )
    : { minPartySize, maxPartySize };
  return {
    bookingBufferDays: Number(space.bookingBufferDays) || 0,
    maxBookingDays: Number(space.maxBookingDays) || 0,
    minPartySize: party.minPartySize,
    maxPartySize: party.maxPartySize,
    weeklyHours: space.weeklyHours,
    exceptions: space.exceptions ?? [],
  };
}

export async function listOwnerUnreadReservationNotices(
  adminEmail: string,
): Promise<OwnerReservationRequestNotice[]> {
  await ensureReservationRequestBackfills();
  const records = await listInboxRecordsForOwner(adminEmail);
  return listUnreadOwnerNotices(records);
}

/** All request threads for spaces owned by this admin (dashboard / demotion / calendar sync). */
export async function listOwnerReservationRequests(
  adminEmail: string,
): Promise<ReservationRequestRecord[]> {
  await ensureReservationRequestBackfills();
  const records = await listInboxRecordsForOwner(adminEmail);
  return records
    .map((record) => presentReservationRequestForViewer(record, "owner"))
    .sort((a, b) => {
      const aMs = Date.parse(a.thread.lastActivityAt || a.requestedAt) || 0;
      const bMs = Date.parse(b.thread.lastActivityAt || b.requestedAt) || 0;
      return bMs - aMs;
    });
}

async function listInboxRecordsForStoreOperator(
  actorEmail: string,
  repair = false,
): Promise<{
  records: ReservationRequestRecord[];
  ownerEmailBySpaceId: Map<string, string>;
  supervisorSinceBySpaceId: Map<string, string>;
  staffedSpaceIds: Set<string>;
}> {
  const actor = normalizeEmail(actorEmail);
  const { getViewerStaffSpaceSets } = await import("@/lib/store-staff");
  const [staffSets, spaces] = await Promise.all([
    getViewerStaffSpaceSets(actor),
    listCatalogSpaces(),
  ]);
  const { supervisorSinceBySpaceId, staffedSpaceIds } = staffSets;
  const ownedRecords = await listInboxRecordsForOwner(
    actor,
    spaces,
    undefined,
    repair,
  );
  const ownerEmailBySpaceId = new Map<string, string>();
  for (const space of spaces) {
    ownerEmailBySpaceId.set(space.id, normalizeEmail(space.adminEmail));
  }
  const byId = new Map<string, ReservationRequestRecord>();
  for (const record of ownedRecords) {
    byId.set(record.id, record);
  }
  if (supervisorSinceBySpaceId.size > 0) {
    const ownerEmails = new Set<string>();
    const liveSupervisedIds = new Set<string>();
    for (const space of spaces) {
      if (
        !supervisorSinceBySpaceId.has(space.id) ||
        isOwnerDemotionDeactivated(space)
      ) {
        continue;
      }
      liveSupervisedIds.add(space.id);
      const owner = normalizeEmail(space.adminEmail);
      if (owner && owner !== actor) {
        ownerEmails.add(owner);
      }
    }
    if (ownerEmails.size > 0) {
      const inboxes = await Promise.all(
        [...ownerEmails].map((owner) => listInboxRecords(owner, undefined, repair)),
      );
      for (const records of inboxes) {
        for (const record of records) {
          if (!liveSupervisedIds.has(record.spaceId)) {
            continue;
          }
          if (normalizeEmail(record.guestEmail) === actor) {
            continue;
          }
          if (!byId.has(record.id)) {
            byId.set(record.id, record);
          }
        }
      }
    }
  }
  return {
    records: [...byId.values()],
    ownerEmailBySpaceId,
    supervisorSinceBySpaceId,
    staffedSpaceIds,
  };
}

export async function listStoreOperatorUnreadReservationNotices(
  actorEmail: string,
): Promise<OwnerReservationRequestNotice[]> {
  await ensureReservationRequestBackfills();
  const actor = normalizeEmail(actorEmail);
  const { records, ownerEmailBySpaceId } =
    await listInboxRecordsForStoreOperator(actor);
  return records
    .filter((record) => {
      if (!isReservationRequestAwaitingOwnerDecision(record)) {
        return false;
      }
      const ownerEmail = ownerEmailBySpaceId.get(record.spaceId) ?? "";
      return !getOperatorSeenAt(record, actor, ownerEmail);
    })
    .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
    .map(toOwnerReservationRequestNotice);
}

/** All request threads for spaces owned OR supervised by this actor. */
export async function listStoreOperatorReservationRequests(
  actorEmail: string,
): Promise<ReservationRequestRecord[]> {
  await ensureReservationRequestBackfills();
  const actor = normalizeEmail(actorEmail);
  const { records, ownerEmailBySpaceId, supervisorSinceBySpaceId } =
    await listInboxRecordsForStoreOperator(actor);
  return records
    .map((record) => {
      const presented = presentReservationRequestForViewer(record, "owner");
      const ownerEmail = ownerEmailBySpaceId.get(record.spaceId) ?? "";
      const supervisorSince = supervisorSinceBySpaceId.get(record.spaceId);
      // For newly promoted supervisors without a per-operator read watermark yet,
      // anchor read baseline at supervisor promotion time so old historical chats
      // do not flood unread badges (pending requests still show via operatorSeenAt).
      if (
        ownerEmail !== actor &&
        supervisorSince &&
        !presented.operatorLastReadAtByEmail?.[actor] &&
        !presented.operatorSeenAtByEmail?.[actor]
      ) {
        return {
          ...presented,
          operatorLastReadAtByEmail: {
            ...(presented.operatorLastReadAtByEmail ?? {}),
            [actor]: supervisorSince,
          },
        };
      }
      return presented;
    })
    .sort((a, b) => {
      const aMs = Date.parse(a.thread.lastActivityAt || a.requestedAt) || 0;
      const bMs = Date.parse(b.thread.lastActivityAt || b.requestedAt) || 0;
      return bMs - aMs;
    });
}

/**
 * Active comanager: calendar-safe holds for accepted staff spaces only.
 * Omits chat messages and guest phone; skips demotion-deactivated stores.
 */
export async function listStaffManagedReservationRequests(
  staffEmail: string,
): Promise<ReservationRequestRecord[]> {
  const { listActiveStoreStaffSpaceIds } = await import("@/lib/store-staff");
  const spaceIds = new Set(await listActiveStoreStaffSpaceIds(staffEmail));
  if (spaceIds.size === 0) {
    return [];
  }
  await ensureReservationRequestBackfills();
  const spaces = await listCatalogSpaces();
  const ownerEmails = new Set<string>();
  const liveManagedIds = new Set<string>();
  for (const space of spaces) {
    if (!spaceIds.has(space.id) || isOwnerDemotionDeactivated(space)) {
      continue;
    }
    liveManagedIds.add(space.id);
    const owner = normalizeEmail(space.adminEmail);
    if (owner) {
      ownerEmails.add(owner);
    }
  }
  if (liveManagedIds.size === 0) {
    return [];
  }
  const byId = new Map<string, ReservationRequestRecord>();
  // Read every owner inbox in parallel; merge in the original owner order.
  const inboxes = await Promise.all(
    [...ownerEmails].map((owner) => listInboxRecords(owner, undefined, false)),
  );
  for (const [index, owner] of [...ownerEmails].entries()) {
    const records = inboxes[index];
    for (const record of records) {
      if (!liveManagedIds.has(record.spaceId)) {
        continue;
      }
      if (normalizeEmail(record.guestEmail) === owner) {
        continue;
      }
      byId.set(record.id, presentReservationRequestForStaffCalendar(record));
    }
  }
  return [...byId.values()].sort((a, b) => {
    const aMs = Date.parse(a.thread.lastActivityAt || a.requestedAt) || 0;
    const bMs = Date.parse(b.thread.lastActivityAt || b.requestedAt) || 0;
    return bMs - aMs;
  });
}

/** One guest thread for space detail / hours, without scanning every guest thread. */
export async function listGuestReservationRequestsForSpace(
  guestEmail: string,
  spaceId: string,
): Promise<ReservationRequestRecord[]> {
  await ensureReservationRequestBackfills();
  const record = await readThreadRecordSnapshot(spaceId, guestEmail);
  if (!record) {
    return [];
  }
  return [presentReservationRequestForViewer(record, "guest")];
}

/** All request threads where this user is the reservation applicant. */
export async function listGuestReservationRequests(
  guestEmail: string,
): Promise<ReservationRequestRecord[]> {
  await ensureReservationRequestBackfills();
  const records = await listGuestThreadRecords(guestEmail);
  return records
    .map((record) => presentReservationRequestForViewer(record, "guest"))
    .sort((a, b) => {
      const aMs = Date.parse(a.thread.lastActivityAt || a.requestedAt) || 0;
      const bMs = Date.parse(b.thread.lastActivityAt || b.requestedAt) || 0;
      return bMs - aMs;
    });
}

/** Reservation-chat dashboard guest rows: newest live threads, max 100. */
export async function listGuestReservationChatRequests(
  guestEmail: string,
): Promise<ReservationRequestRecord[]> {
  await ensureReservationRequestBackfills();
  const records = await listGuestRecentLiveThreadRecords(guestEmail);
  return takeGuestReservationChatListRecords(
    records
      .map((record) => presentReservationRequestForViewer(record, "guest"))
      .filter((record) => (record.thread.messages?.length ?? 0) > 0),
  );
}

export async function getGuestReservationListRevision(
  guestEmail: string,
): Promise<string> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return "0";
  }
  const rev = await getRedis().get<string | number | null>(
    guestListRevKey(normalized),
  );
  return rev == null ? "0" : String(rev);
}

export async function getStoreOperatorReservationListRevision(
  actorEmail: string,
): Promise<string> {
  const actor = normalizeEmail(actorEmail);
  if (!actor) {
    return "0";
  }
  const ownerEmails = await listStoreOperatorOwnerEmails(actor);
  if (ownerEmails.length === 0) {
    return "0";
  }
  const redis = getRedis();
  const raws = (await redis.mget(
    ...ownerEmails.map((email) => ownerListRevKey(email)),
  )) as Array<string | number | null>;
  return ownerEmails
    .map((email, index) => {
      const rev = raws[index];
      return `${email}:${rev == null ? "0" : String(rev)}`;
    })
    .sort()
    .join("|");
}

/** Owner-approved reservation on one calendar date (read-only snapshot). */
export type ApprovedReservationOnDate = {
  id: string;
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  guestNickname: string;
  guestContactPhone: string;
  dateKey: string;
  time: string;
  partySize: number;
  /** Catchtable analyze→register; reminder SMS skips these rows. */
  catchtableRegistered?: boolean;
};

/**
 * Every approved reservation whose visit date is `dateKey` (`yyyy-mm-dd`).
 * Reads thread keys directly and never mutates (no lazy repair / expiry).
 */
export async function listApprovedReservationsOnDate(
  dateKey: string,
): Promise<ApprovedReservationOnDate[]> {
  const key = dateKey.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    return [];
  }
  const threadKeys = await scanRedisKeys(`${THREAD_PREFIX}*`);
  const found: ApprovedReservationOnDate[] = [];
  const chunkSize = 50;
  for (let offset = 0; offset < threadKeys.length; offset += chunkSize) {
    const chunk = threadKeys.slice(offset, offset + chunkSize);
    const raws = await mgetThreadRecords(chunk);
    for (const raw of raws) {
      const record = normalizeRecord(raw);
      if (!record) {
        continue;
      }
      const decision = record.ownerDecision ?? record.thread.ownerDecision;
      if (decision !== "approved" || !record.thread.requestSubmitted) {
        continue;
      }
      if ((record.thread.selectedDate ?? "").trim() !== key) {
        continue;
      }
      found.push({
        id: record.id,
        spaceId: record.spaceId,
        spaceName: record.spaceName || record.thread.spaceName,
        guestEmail: record.guestEmail,
        guestNickname:
          record.thread.applicantNickname || record.guestNickname || "회원",
        guestContactPhone: record.thread.contactPhone,
        dateKey: key,
        time: record.thread.selectedTime ?? "",
        partySize: record.thread.selectedPartySize ?? 0,
        ...(isCatchtableRegisteredReservation(record)
          ? { catchtableRegistered: true }
          : {}),
      });
    }
  }
  if (found.length === 0) {
    return found;
  }
  await currentSpaceNameById(found[0]!.spaceId);
  for (const row of found) {
    row.spaceName =
      (await currentSpaceNameById(row.spaceId)) || row.spaceName;
  }
  return found;
}

async function readGuestThreadIndexIds(guestEmail: string): Promise<string[]> {
  const ids = await getRedis().smembers(guestThreadsKey(guestEmail));
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string" && id.includes(":"))
    : [];
}

async function indexGuestThreadRecord(
  record: ReservationRequestRecord,
): Promise<void> {
  const guestEmail = normalizeEmail(record.guestEmail);
  if (!guestEmail || !record.id.trim()) {
    return;
  }
  const redis = getRedis();
  await Promise.all([
    redis.sadd(guestThreadsKey(guestEmail), record.id),
    redis.zadd(guestThreadsZKey(guestEmail), {
      score: guestThreadActivityScore(record),
      member: record.id,
    }),
  ]);
}

async function rebuildGuestThreadActivityIndex(
  guestEmail: string,
  records: readonly ReservationRequestRecord[],
): Promise<void> {
  const live = records.filter(
    (record) => (record.thread.messages?.length ?? 0) > 0,
  );
  const redis = getRedis();
  const zKey = guestThreadsZKey(guestEmail);
  const existing = await redis.zrange(zKey, 0, -1);
  const existingIds = Array.isArray(existing)
    ? existing.filter((id): id is string => typeof id === "string" && id.includes(":"))
    : [];
  const liveIds = new Set(live.map((record) => record.id));
  if (live.length > 0) {
    await redis.zadd(
      zKey,
      {
        score: guestThreadActivityScore(live[0]!),
        member: live[0]!.id,
      },
      ...live.slice(1).map((record) => ({
        score: guestThreadActivityScore(record),
        member: record.id,
      })),
    );
  }
  const stale = existingIds.filter((id) => !liveIds.has(id));
  if (stale.length > 0) {
    await redis.zrem(zKey, stale[0]!, ...stale.slice(1));
  }
}

async function ensureGuestThreadActivityIndex(guestEmail: string): Promise<void> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return;
  }
  const redis = getRedis();
  if (await redis.get<string>(guestThreadsZReadyKey(normalized))) {
    return;
  }
  const live = await snapshotGuestThreadsByIds(
    normalized,
    await readGuestThreadIndexIds(normalized),
  );
  await rebuildGuestThreadActivityIndex(normalized, live);
  await redis.set(guestThreadsZReadyKey(normalized), new Date().toISOString());
}

async function readGuestRecentThreadIds(
  guestEmail: string,
  offset: number,
  limit: number,
): Promise<string[]> {
  const start = Math.max(0, offset);
  const stop = start + Math.max(0, limit) - 1;
  if (stop < start) {
    return [];
  }
  const ids = await getRedis().zrange(guestThreadsZKey(guestEmail), start, stop, {
    rev: true,
  });
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string" && id.includes(":"))
    : [];
}

/** Newest live chats, walking past expired zset rows until the cap is filled. */
async function listGuestRecentLiveThreadRecords(
  guestEmail: string,
  limit: number = GUEST_RESERVATION_CHAT_LIST_LIMIT,
): Promise<ReservationRequestRecord[]> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return [];
  }
  await ensureGuestThreadIndexes(normalized);
  const live: ReservationRequestRecord[] = [];
  const pageSize = Math.max(limit, 1);
  let offset = 0;
  while (live.length < limit) {
    const page = await readGuestRecentThreadIds(normalized, offset, pageSize);
    if (page.length === 0) {
      break;
    }
    const snapshots = await snapshotGuestThreadsByIds(normalized, page);
    for (const record of snapshots) {
      if ((record.thread.messages?.length ?? 0) > 0) {
        live.push(record);
        if (live.length >= limit) {
          break;
        }
      }
    }
    offset += page.length;
    if (page.length < pageSize) {
      break;
    }
  }
  return live;
}

function guestDayMorningStillDue(record: ReservationRequestRecord): boolean {
  if (record.adminRegistered || record.thread.adminRegistered) {
    return false;
  }
  if (record.ownerDecision !== "approved") {
    return false;
  }
  const dateKey = record.thread.selectedDate;
  if (!dateKey || !isReservationDayMorningDue(dateKey)) {
    return false;
  }
  const messageId = reservationDayMorningMessageId(dateKey);
  return !(record.thread.messages ?? []).some((row) => row.id === messageId);
}

async function hydrateGuestRecentAndDueMorningThreads(
  guestEmail: string,
  history: readonly ReservationRequestRecord[],
): Promise<ReservationRequestRecord[]> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return [];
  }
  const recent = takeGuestReservationChatListRecords(
    history.filter((record) => (record.thread.messages?.length ?? 0) > 0),
  );
  const hydratedRecent = (
    await Promise.all(
      recent.map((record) => readThreadRecord(record.spaceId, normalized)),
    )
  ).filter((record): record is ReservationRequestRecord => Boolean(record));
  const recentIds = new Set(hydratedRecent.map((record) => record.id));
  const dueOutside = history.filter(
    (record) => !recentIds.has(record.id) && guestDayMorningStillDue(record),
  );
  const hydratedDue = (
    await Promise.all(
      dueOutside.map((record) =>
        readThreadRecord(record.spaceId, normalized),
      ),
    )
  ).filter((record): record is ReservationRequestRecord => Boolean(record));
  return [...hydratedRecent, ...hydratedDue];
}

async function snapshotGuestThreadsByIds(
  guestEmail: string,
  ids: readonly string[],
): Promise<ReservationRequestRecord[]> {
  if (ids.length === 0) {
    return [];
  }
  const pairs = ids.map((id) => {
    const separator = id.indexOf(":");
    return {
      spaceId: id.slice(0, separator),
      guestEmail: id.slice(separator + 1),
    };
  });
  const raws = await mgetThreadRecords(
    pairs.map(({ spaceId, guestEmail: email }) => threadKey(spaceId, email)),
  );
  return raws
    .map((raw, index) =>
      snapshotThreadRecord(raw, pairs[index]?.guestEmail ?? guestEmail),
    )
    .filter((record): record is ReservationRequestRecord => Boolean(record));
}

/** Keep the notice inbox on the newest live chats without dropping concurrent ids. */
async function syncGuestInboxFromLiveThreads(guestEmail: string): Promise<void> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return;
  }
  const redis = getRedis();
  const indexedIds = await readGuestThreadIndexIds(normalized);
  const currentInbox =
    ((await redis.get<string[] | null>(guestInboxKey(normalized))) ?? []).filter(
      (id): id is string => typeof id === "string" && id.includes(":"),
    );
  const loadIds = [...new Set([...indexedIds, ...currentInbox])];
  const live = (await snapshotGuestThreadsByIds(normalized, loadIds)).filter(
    (record) => (record.thread.messages?.length ?? 0) > 0,
  );
  await redis.set(
    guestInboxKey(normalized),
    guestInboxIdsFromLiveRecords(live),
  );
}

/**
 * One-time SCAN backfill of the complete guest thread set.
 * Later reads use the set; space detail still reads the thread key.
 */
async function ensureGuestThreadIndexes(guestEmail: string): Promise<void> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return;
  }
  const redis = getRedis();
  const ready = await redis.get<string>(guestThreadsReadyKey(normalized));
  if (ready) {
    await ensureGuestThreadActivityIndex(normalized);
    return;
  }

  const lockKey = guestThreadsLockKey(normalized);
  const claimed = await redis.set(lockKey, new Date().toISOString(), {
    nx: true,
    ex: GUEST_THREADS_LOCK_TTL_SECONDS,
  });
  if (!claimed) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await sleep(50);
      if (await redis.get<string>(guestThreadsReadyKey(normalized))) {
        await ensureGuestThreadActivityIndex(normalized);
        return;
      }
    }
  }

  try {
    if (await redis.get<string>(guestThreadsReadyKey(normalized))) {
      await ensureGuestThreadActivityIndex(normalized);
      return;
    }

    const keys = await scanGuestThreadKeys(normalized);
    const raws = keys.length > 0 ? await mgetThreadRecords(keys) : [];
    const live = raws
      .map((raw) => snapshotThreadRecord(raw, normalized))
      .filter((record): record is ReservationRequestRecord => Boolean(record))
      .filter((record) => (record.thread.messages?.length ?? 0) > 0);
    const scannedIds = live.map((record) => record.id);
    if (scannedIds.length > 0) {
      await redis.sadd(
        guestThreadsKey(normalized),
        scannedIds[0]!,
        ...scannedIds.slice(1),
      );
    }
    const indexed = await snapshotGuestThreadsByIds(
      normalized,
      await readGuestThreadIndexIds(normalized),
    );
    await rebuildGuestThreadActivityIndex(normalized, indexed);
    await redis.set(guestThreadsZReadyKey(normalized), new Date().toISOString());
    // Re-read the set so a thread remembered during SCAN stays in the inbox.
    await syncGuestInboxFromLiveThreads(normalized);
    await redis.set(guestThreadsReadyKey(normalized), new Date().toISOString());
  } finally {
    if (claimed) {
      await redis.del(lockKey);
    }
  }
}

async function ensureGuestThreadIndex(guestEmail: string): Promise<string[]> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return [];
  }
  await ensureGuestThreadIndexes(normalized);
  return readGuestThreadIndexIds(normalized);
}

async function listGuestThreadRecords(
  guestEmail: string,
): Promise<ReservationRequestRecord[]> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized) {
    return [];
  }
  const ids = await ensureGuestThreadIndex(normalized);
  return snapshotGuestThreadsByIds(normalized, ids);
}

async function listStoreOperatorOwnerEmails(
  actorEmail: string,
): Promise<string[]> {
  const actor = normalizeEmail(actorEmail);
  if (!actor) {
    return [];
  }
  const { getViewerStaffSpaceSets } = await import("@/lib/store-staff");
  const [staffSets, spaces] = await Promise.all([
    getViewerStaffSpaceSets(actor),
    listCatalogSpaces(),
  ]);
  const emails = new Set<string>();
  if (spaces.some((space) => normalizeEmail(space.adminEmail) === actor)) {
    emails.add(actor);
  }
  for (const space of spaces) {
    if (
      !staffSets.supervisorSinceBySpaceId.has(space.id) ||
      isOwnerDemotionDeactivated(space)
    ) {
      continue;
    }
    const owner = normalizeEmail(space.adminEmail);
    if (owner) {
      emails.add(owner);
    }
  }
  return [...emails];
}

/** Hide counterpart-private cancel/reject mid-wizard rows in API payloads. */
export function presentReservationRequestForViewer(
  record: ReservationRequestRecord,
  viewer: "guest" | "owner",
): ReservationRequestRecord {
  const messages = record.thread.messages ?? [];
  const adminRegistered = Boolean(
    record.adminRegistered || record.thread.adminRegistered,
  );
  const filtered = filterReservationChatMessagesForViewer(messages, viewer, {
    adminRegistered,
  });
  if (filtered.length === messages.length) {
    return record;
  }
  return {
    ...record,
    thread: {
      ...record.thread,
      messages: filtered,
    },
  };
}

/** Staff calendar payload: slot fields only — no chat history or phone. */
export function presentReservationRequestForStaffCalendar(
  record: ReservationRequestRecord,
): ReservationRequestRecord {
  return {
    ...record,
    thread: {
      ...record.thread,
      messages: [],
      contactPhone: "",
      contactConfirmed: false,
    },
  };
}

/**
 * Inbox is keyed by admin email; keep rows for every space that admin owns
 * (do not collapse to a single getCatalogSpaceByAdminEmail match).
 */
async function listInboxRecordsForOwner(
  adminEmail: string,
  preloadedSpaces?: readonly AdminSpace[],
  spaceId?: string,
  repair = false,
): Promise<ReservationRequestRecord[]> {
  const normalized = normalizeEmail(adminEmail);
  if (!normalized) {
    return [];
  }
  const records = await listInboxRecords(normalized, spaceId, repair);
  if (records.length === 0) {
    return [];
  }
  const spaces = preloadedSpaces ?? (await listCatalogSpaces());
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

/** Process-local: one-shot repairs need not re-hit Redis every notice poll. */
let reservationRepairsSettled = false;
let reservationRepairsInFlight: Promise<void> | null = null;

/** Seed historical shared requests that only lived in guest localStorage. */
export async function ensureReservationRequestBackfills(): Promise<void> {
  if (!isRedisConfigured() || reservationRepairsSettled) {
    return;
  }
  if (reservationRepairsInFlight) {
    return reservationRepairsInFlight;
  }
  const run = (async () => {
    const redis = getRedis();
    // Fast path: check all one-shot markers in a single MGET.
    const markers = (await redis.mget(
      RESERVATION_CHAT_WIPE_KEY,
      BACKFILL_KEY,
      GUEST_INBOX_REPAIR_KEY,
      SENT_COPY_REPAIR_KEY,
      OWNER_SELF_CHAT_REPAIR_KEY,
      VISIT_GUEST_NOTICE_BACKFILL_KEY,
      OWNER_REJECT_DONE_COPY_BACKFILL_KEY,
      "rsvd:guest-memo:repair:catchtable-cancel-mark:v1",
      "rsvd:guest-memo:repair:catchtable-store-date-line:v1",
      "rsvd:guest-memo:repair:catchtable-store-date-line:v2",
    )) as Array<string | null>;
    if (markers.every(Boolean)) {
      reservationRepairsSettled = true;
      return;
    }

    if (!markers[0]) {
      await ensureReservationChatWipeOnce();
    }
    if (!markers[1]) {
      await backfillMeetingroomRsvdNowRequest();
      await redis.set(BACKFILL_KEY, new Date().toISOString());
    }
    await Promise.all([
      markers[2] ? Promise.resolve() : ensureGuestInboxRepaired(),
      markers[3] ? Promise.resolve() : ensureMeetingroomSentCopyRepaired(),
      markers[4] ? Promise.resolve() : ensureOwnerSelfReservationChatsCleared(),
      markers[5] ? Promise.resolve() : ensureVisitGuestNoticesBackfilled(),
      markers[6]
        ? Promise.resolve()
        : ensureOwnerRejectDoneCopyBackfilled(),
      markers[7]
        ? Promise.resolve()
        : import("@/lib/guest-memo-store").then((mod) =>
            mod.ensureCatchtableCancelMemoBackfilled(),
          ),
      markers[8]
        ? Promise.resolve()
        : import("@/lib/guest-memo-store").then((mod) =>
            mod.ensureCatchtableStoreDateMemoBackfilled(),
          ),
      markers[9]
        ? Promise.resolve()
        : import("@/lib/guest-memo-store").then((mod) =>
            mod.ensureCatchtableStoreDateMemoBackfilled(),
          ),
    ]);
    reservationRepairsSettled = true;
  })();

  reservationRepairsInFlight = run;
  try {
    await run;
  } finally {
    if (reservationRepairsInFlight === run) {
      reservationRepairsInFlight = null;
    }
  }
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

/**
 * One-shot: for threads that already have a visit outcome / owner review reply,
 * append the guest-only completion or no-show notice when missing.
 */
async function ensureVisitGuestNoticesBackfilled(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(VISIT_GUEST_NOTICE_BACKFILL_KEY);
  if (done) {
    return;
  }

  const threadKeys = await scanRedisKeys(`${THREAD_PREFIX}*`);
  const chunkSize = 50;
  for (let offset = 0; offset < threadKeys.length; offset += chunkSize) {
    const chunk = threadKeys.slice(offset, offset + chunkSize);
    const raws = (await redis.mget(
      ...chunk,
    )) as Array<ReservationRequestRecord | null>;
    for (let index = 0; index < chunk.length; index += 1) {
      const record = normalizeRecord(raws[index]);
      if (!record) {
        continue;
      }
      const existing = record.thread.messages ?? [];
      const missing = listMissingVisitGuestNotices(
        existing,
        record.thread.visitOutcomes,
      );
      if (missing.length === 0) {
        continue;
      }
      const notices: PersistedChatMessage[] = missing.map((row) => ({
        id: visitGuestNoticeMessageId(row.slotKey, row.outcome),
        role: "system",
        text: visitGuestNoticeText(row.outcome),
        createdAt: row.createdAt,
      }));
      const merged = trimReservationChatMessagesToCap(
        [...existing, ...notices].sort(compareChatMessageRowsByTime),
      );
      const latestNoticeMs = Math.max(
        ...notices.map((row) => Date.parse(row.createdAt) || 0),
        Date.parse(record.thread.lastActivityAt) || 0,
      );
      const updated: ReservationRequestRecord = {
        ...record,
        thread: {
          ...record.thread,
          messages: merged,
          // Keep historical activity; do not bump to "now" (avoids mass alarms).
          lastActivityAt:
            latestNoticeMs > 0
              ? new Date(latestNoticeMs).toISOString()
              : record.thread.lastActivityAt,
        },
      };
      await redis.set(
        threadKey(record.spaceId, record.guestEmail),
        updated,
      );
    }
  }

  await redis.set(VISIT_GUEST_NOTICE_BACKFILL_KEY, new Date().toISOString());
}

/**
 * One-shot: rewrite stored owner-reject done lines from "님께서" to "님,".
 * Display already modernizes on read; this persists the copy for raw Redis rows.
 */
async function ensureOwnerRejectDoneCopyBackfilled(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(OWNER_REJECT_DONE_COPY_BACKFILL_KEY);
  if (done) {
    return;
  }

  const threadKeys = await scanRedisKeys(`${THREAD_PREFIX}*`);
  const chunkSize = 50;
  for (let offset = 0; offset < threadKeys.length; offset += chunkSize) {
    const chunk = threadKeys.slice(offset, offset + chunkSize);
    const raws = (await redis.mget(
      ...chunk,
    )) as Array<ReservationRequestRecord | null>;
    for (let index = 0; index < chunk.length; index += 1) {
      const raw = raws[index];
      const record = normalizeRecord(raw);
      if (!record) {
        continue;
      }
      const rawMessages = Array.isArray(raw?.thread?.messages)
        ? raw.thread.messages
        : [];
      const rawTextById = new Map(
        rawMessages
          .filter((row) => row && typeof row.id === "string")
          .map((row) => [row.id, typeof row.text === "string" ? row.text : ""]),
      );
      let changed = false;
      const messages = (record.thread.messages ?? []).map((message) => {
        const previous = rawTextById.get(message.id) ?? message.text;
        if (
          typeof previous !== "string" ||
          !/ 님께서 .+ \d{1,2}월 \d{1,2}일 예약이 취소되었습니다\.$/.test(
            previous.trim(),
          )
        ) {
          return message;
        }
        const modern = modernizeReservationChatMessageText(previous, {
          applicantNickname: record.thread.applicantNickname,
          spaceName: record.spaceName || record.thread.spaceName,
        });
        if (modern === previous) {
          return message;
        }
        changed = true;
        return { ...message, text: modern };
      });
      if (!changed) {
        continue;
      }
      await persistReservationThread({
        ...record,
        thread: {
          ...record.thread,
          messages,
        },
      });
    }
  }

  await redis.set(
    OWNER_REJECT_DONE_COPY_BACKFILL_KEY,
    new Date().toISOString(),
  );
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
  await forgetGuestThread(guestEmail, record.id);
  await syncGuestInboxFromLiveThreads(guestEmail);
  await bumpReservationListRevisions(guestEmail, adminEmail);
}

/**
 * Owner demotion: drop every request thread for this store admin
 * (guest inbox ids included). Pending rows are wiped rather than
 * walked through the interactive reject UI.
 */
export async function purgeReservationChatsForOwner(
  adminEmail: string,
): Promise<number> {
  if (!isRedisConfigured()) {
    return 0;
  }
  await ensureReservationRequestBackfills();
  const owner = normalizeEmail(adminEmail);
  const records = await listInboxRecordsForOwner(owner);
  for (const record of records) {
    await deleteReservationRequestRecord(record, owner);
  }
  return records.length;
}

/** Hard-delete every reservation thread keyed under a space id. */
export async function purgeReservationChatsForSpace(
  spaceId: string,
): Promise<number> {
  if (!isRedisConfigured() || !spaceId.trim()) {
    return 0;
  }
  const redis = getRedis();
  const id = spaceId.trim();
  const threadKeys = await scanSpaceThreadKeys(id);
  let deleted = 0;
  for (const key of threadKeys) {
    const raw = await redis.get<ReservationRequestRecord | null>(key);
    const record = normalizeRecord(raw);
    if (record) {
      const adminEmail = normalizeEmail(
        (await getCatalogSpaceById(id))?.adminEmail ?? "",
      );
      if (adminEmail) {
        await deleteReservationRequestRecord(record, adminEmail);
      } else {
        const guestEmail = normalizeEmail(record.guestEmail);
        await redis.del(threadKey(id, guestEmail));
        await removeInboxIdFromKey(guestInboxKey(guestEmail), record.id);
        await forgetGuestThread(guestEmail, record.id);
        await syncGuestInboxFromLiveThreads(guestEmail);
        await bumpReservationListRevisions(guestEmail, "");
      }
      deleted += 1;
      continue;
    }
    await redis.del(key);
    deleted += 1;
  }
  return deleted;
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
    await persistReservationThread(updated);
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
      await rememberGuestThread(record.guestEmail, record.id);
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
    await rememberGuestThread(guestEmail, existing.id);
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
    enforceCapacity: false,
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
  const actorEmail = normalizeEmail(input.adminEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const auth = await resolveStoreOperatorAuth(input.spaceId, actorEmail);
  if (!auth) {
    return null;
  }

  // Read immediately before write so concurrent decision/append is less likely
  // to be clobbered by a stale watermark patch.
  const fresh = await readThreadRecord(auth.space.id, guestEmail);
  if (!fresh) {
    return null;
  }
  // Ignore guest-private cancel mid-wizard when advancing the operator watermark
  // (admin-registered cancel mid-wizard is store-visible).
  const visibleMessages = filterReservationChatMessagesForViewer(
    fresh.thread.messages ?? [],
    "owner",
    {
      adminRegistered: Boolean(
        fresh.adminRegistered || fresh.thread.adminRegistered,
      ),
    },
  );
  const latestMs = latestThreadMessageMs(visibleMessages);
  const watermarkMs = latestMs > 0 ? latestMs : Date.now();
  const prevSeen = getOperatorSeenAt(fresh, actorEmail, auth.adminEmail);
  const prevRead = getOperatorLastReadAt(fresh, actorEmail, auth.adminEmail);
  const prevReadMs = prevRead ? Date.parse(prevRead) : 0;
  if (prevSeen && Number.isFinite(prevReadMs) && prevReadMs === watermarkMs) {
    return fresh;
  }
  const watermarkIso = new Date(watermarkMs).toISOString();
  const nextSeenMap = {
    ...(fresh.operatorSeenAtByEmail ?? {}),
    [actorEmail]: prevSeen ?? watermarkIso,
  };
  const nextReadMap = {
    ...(fresh.operatorLastReadAtByEmail ?? {}),
    [actorEmail]: watermarkIso,
  };
  const updated: ReservationRequestRecord = {
    ...fresh,
    ...(auth.senderRole === "owner"
      ? {
          ownerSeenAt: fresh.ownerSeenAt ?? watermarkIso,
          ownerLastReadAt: watermarkIso,
        }
      : {}),
    operatorSeenAtByEmail: nextSeenMap,
    operatorLastReadAtByEmail: nextReadMap,
  };
  await persistReservationThread(updated);
  return updated;
}

export async function markReservationRequestReadByGuest(input: {
  guestEmail: string;
  spaceId: string;
}): Promise<ReservationRequestRecord | null> {
  const guestEmail = normalizeEmail(input.guestEmail);
  const spaceId = input.spaceId.trim();
  const fresh = await readThreadRecord(spaceId, guestEmail);
  if (!fresh || fresh.guestEmail !== guestEmail) {
    return null;
  }
  // Ignore owner-private reject mid-wizard (and store-only admin cancel mid steps).
  const visibleMessages = filterReservationChatMessagesForViewer(
    fresh.thread.messages ?? [],
    "guest",
    {
      adminRegistered: Boolean(
        fresh.adminRegistered || fresh.thread.adminRegistered,
      ),
    },
  );
  const latestMs = latestThreadMessageMs(visibleMessages);
  const watermarkMs = latestMs > 0 ? latestMs : Date.now();
  const prevReadMs = fresh.guestLastReadAt
    ? Date.parse(fresh.guestLastReadAt)
    : 0;
  if (Number.isFinite(prevReadMs) && prevReadMs === watermarkMs) {
    return fresh;
  }
  const watermarkIso = new Date(watermarkMs).toISOString();
  const updated: ReservationRequestRecord = {
    ...fresh,
    guestLastReadAt: watermarkIso,
  };
  await persistReservationThread(updated);
  await rememberGuestThread(guestEmail, fresh.id);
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
  actorEmail: string;
  senderRole: "owner" | "manager";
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
  let senderRole: "owner" | "manager" = "owner";
  if (input.asOwner) {
    const auth = await resolveStoreOperatorAuth(space.id, actorEmail);
    if (!auth || actorEmail === guestEmail) {
      return null;
    }
    senderRole = auth.senderRole;
  } else {
    if (actorEmail !== guestEmail) {
      return null;
    }
    const { isActiveStaffForSpace } = await import("@/lib/store-staff");
    if (await isActiveStaffForSpace(space.id, actorEmail)) {
      return null;
    }
  }

  const record = await readThreadRecord(space.id, guestEmail);
  if (!record || record.ownerDecision !== "approved") {
    return null;
  }
  return {
    spaceId: space.id,
    guestEmail,
    adminEmail,
    actorEmail,
    senderRole,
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
  // Admin-registered chats have no guest speaker — store side only.
  if (
    !input.asOwner &&
    (authz.record.adminRegistered || authz.record.thread.adminRegistered)
  ) {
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
  const latestMs = latestThreadMessageMs(existing);
  // Server clock only — client createdAt must not land behind a peer's
  // read watermark (which previously used wall-clock now).
  const safeCreatedMs = Math.max(nowMs, latestMs + 1);
  const createdIso = new Date(safeCreatedMs).toISOString();
  const thread: PersistedReservationChatThread = {
    ...authz.record.thread,
    spaceId: authz.spaceId,
    spaceName: authz.spaceName,
    lastActivityAt: createdIso,
    requestSubmitted: true,
    isReservationActive: false,
    ownerDecision: "approved",
    messages: trimReservationChatMessagesToCap([
      ...existing,
      {
        id: input.message.id.trim().slice(0, 80),
        role: expectedRole,
        text,
        createdAt: createdIso,
        ...(input.asOwner ? { restaurantSender: authz.senderRole } : {}),
      },
    ]),
  };

  const updated: ReservationRequestRecord = {
    ...authz.record,
    spaceName: authz.spaceName,
    ownerDecision: "approved",
    ...(input.asOwner
      ? operatorReadPatch(
          authz.record,
          authz.actorEmail,
          authz.senderRole,
          createdIso,
        )
      : {}),
    guestLastReadAt: input.asOwner
      ? authz.record.guestLastReadAt
      : createdIso,
    thread,
  };
  await persistReservationThread(updated);
  await addInboxId(authz.adminEmail, updated.id);
  await rememberGuestThread(authz.guestEmail, updated.id);
  return updated;
}

/**
 * Guest cancel wizard (+ final reset), or store-operator cancel on
 * admin-registered threads (same UI steps/copy; session closes on done).
 */
export async function applyGuestReservationCancelFlowStep(input: {
  actorEmail: string;
  spaceId: string;
  guestEmail: string;
  kind: GuestReservationCancelFlowKind;
  /** Store operator canceling an admin-registered booking (chip X). */
  asStoreOperator?: boolean;
}): Promise<ReservationRequestRecord | null> {
  if (input.kind === "request_cancel") {
    if (input.asStoreOperator) {
      return null;
    }
    return applyGuestPendingRequestCancel(input);
  }

  const asStoreOperator = Boolean(input.asStoreOperator);
  const authz = await assertApprovedThreadActor({
    actorEmail: input.actorEmail,
    asOwner: asStoreOperator,
    spaceId: input.spaceId,
    guestEmail: input.guestEmail,
  });
  if (!authz) {
    return null;
  }
  const isAdminRegistered = Boolean(
    authz.record.adminRegistered || authz.record.thread.adminRegistered,
  );
  if (asStoreOperator) {
    if (!isAdminRegistered) {
      return null;
    }
  } else if (isAdminRegistered) {
    // Admin-registered threads have no guest speaker / cancel flow.
    return null;
  }

  const dateKey = authz.record.thread.selectedDate;
  const time = authz.record.thread.selectedTime;
  if (!dateKey || !time) {
    return null;
  }

  // Cancel cutoff: guest day-of 00:05; admin-registered slot−3h.
  // Past cutoff → keep reservation + notice (any cancel action).
  const kind: GuestReservationCancelFlowKind =
    input.kind !== "day_blocked" &&
    isReservationCancelCutoffReached({
      selectedDate: dateKey,
      selectedTime: time,
      adminRegistered: isAdminRegistered,
    })
      ? "day_blocked"
      : input.kind;

  if (
    kind !== "done" &&
    kind !== "day_blocked" &&
    !isReservationMessagingOpen({
      ownerDecision: "approved",
      selectedDate: dateKey,
      selectedTime: time,
      sessionEndedAt: authz.record.thread.sessionEndedAt,
    })
  ) {
    return null;
  }

  const nickname =
    authz.record.thread.applicantNickname || authz.record.guestNickname;
  const spaceName = authz.spaceName || authz.record.spaceName;
  const systemMessage = createGuestReservationCancelFlowMessage(kind, {
    nickname,
    spaceName,
    dateKey,
    time,
    adminRegistered: isAdminRegistered,
  });
  const existing = authz.record.thread.messages ?? [];
  const createdMs = Math.max(
    Date.now(),
    latestThreadMessageMs(existing) + 1,
  );
  const createdIso = new Date(createdMs).toISOString();
  const persisted: PersistedChatMessage = {
    id: systemMessage.id,
    role: "system",
    text: systemMessage.text,
    createdAt: createdIso,
  };
  const isCatchtableRegistered = isCatchtableRegisteredReservation(authz.record);
  const catchtableCancelDisclaimer: PersistedChatMessage[] =
    kind === "done" && isCatchtableRegistered
      ? [
          {
            id: createCatchtableCancelDisclaimerMessageId(),
            role: "system",
            text: CATCHTABLE_CANCEL_PLATFORM_DISCLAIMER_TEXT,
            createdAt: new Date(createdMs + 1).toISOString(),
          },
        ]
      : [];
  const messages = trimReservationChatMessagesToCap([
    ...existing,
    persisted,
    ...catchtableCancelDisclaimer,
  ]);

  if (kind === "done") {
    // Club cancel first (fail-closed) whenever a Club id was stored on approve.
    // On sync failure: keep the booking, append a shared chat notice, do not
    // persist the cancel-done row that was prepared above.
    const clubReservationId = String(
      authz.record.rsvClubReservationId ?? "",
    ).trim();
    if (clubReservationId) {
      try {
        await cancelSyncedRsvClubReservation(clubReservationId);
      } catch (error) {
        if (!(error instanceof RsvClubSyncError)) {
          throw error;
        }
        const noticeIso = new Date(createdMs).toISOString();
        const notice = createCancelSyncFailureMessage();
        const noticePersisted: PersistedChatMessage = {
          id: notice.id,
          role: "system",
          text: notice.text,
          createdAt: noticeIso,
        };
        const noticeMessages = trimReservationChatMessagesToCap([
          ...existing,
          noticePersisted,
        ]);
        const noticeRecord: ReservationRequestRecord = {
          ...authz.record,
          spaceName: authz.spaceName,
          ownerDecision: "approved",
          ...(asStoreOperator
            ? {
                ...operatorReadPatch(
                  authz.record,
                  authz.actorEmail,
                  authz.senderRole,
                  noticeIso,
                ),
                guestLastReadAt: authz.record.guestLastReadAt,
              }
            : { guestLastReadAt: noticeIso }),
          thread: {
            ...authz.record.thread,
            spaceId: authz.spaceId,
            spaceName: authz.spaceName,
            lastActivityAt: noticeIso,
            requestSubmitted: true,
            isReservationActive: false,
            ownerDecision: "approved",
            messages: noticeMessages,
            ...(isAdminRegistered ? { adminRegistered: true } : {}),
            ...(isCatchtableRegistered ? { catchtableRegistered: true } : {}),
          },
        };
        await persistReservationThread(noticeRecord);
        if (asStoreOperator) {
          await rememberGuestThread(authz.guestEmail, noticeRecord.id);
        } else {
          await bumpGuestAndOwnerInboxes(
            authz.adminEmail,
            authz.guestEmail,
            noticeRecord.id,
          );
        }
        throw new ReservationCancelSyncFailedError(
          RESERVATION_CANCEL_SYNC_FAILURE_TEXT,
          noticeRecord,
        );
      }
    }

    // Freeze booking onto summary/confirmed cards before clearing live fields
    // so open/re-entered chats still show the cancelled reservation details.
    const summaryFields = reservationSummaryFieldsFromBooking({
      spaceName,
      dateKey,
      time,
      partySize: authz.record.thread.selectedPartySize,
      nickname,
      contactPhone: authz.record.thread.contactPhone || "",
    });
    const stampedMessages = summaryFields
      ? stampReservationSummaryOnMessages(messages, summaryFields)
      : messages;
    // Drop interactive wizards; keep summary/confirmed as cancelled-booking log.
    const archivedMessages = clearInteractiveBookingWidgets(stampedMessages);
    const {
      adminRegistered: _threadAdmin,
      catchtableRegistered: _threadCt,
      ...threadBase
    } = authz.record.thread;
    const {
      rsvClubReservationId: _clearedClubId,
      adminRegistered: _recordAdmin,
      adminRegisteredByEmail: _recordAdminBy,
      catchtableRegistered: _recordCt,
      ...recordWithoutAdminMarks
    } = authz.record;
    // Strip admin/catchtable marks in the cancel-done payload itself (not only
    // via withoutAdminRegisteredFlags) so the chip cannot linger on the response.
    let updated: ReservationRequestRecord = {
      ...recordWithoutAdminMarks,
      spaceName: authz.spaceName,
      ownerDecision: null,
      ...(asStoreOperator
        ? {
            ...operatorReadPatch(
              authz.record,
              authz.actorEmail,
              authz.senderRole,
              createdIso,
            ),
            // Guest sees shared cancel-done; keep prior guest read watermark.
            guestLastReadAt: authz.record.guestLastReadAt,
          }
        : { guestLastReadAt: createdIso }),
      thread: {
        ...threadBase,
        spaceId: authz.spaceId,
        spaceName: authz.spaceName,
        lastActivityAt: createdIso,
        // Admin-registered cancel: close this session (no in-chat rebook).
        // Guest cancel: leave open so the guest can start a new booking.
        sessionEndedAt: asStoreOperator ? createdIso : null,
        messages: archivedMessages,
        selectedDate: null,
        selectedTime: null,
        selectedPartySize: null,
        timeConfirmed: false,
        partyConfirmed: false,
        contactPhone: "",
        contactConfirmed: false,
        requestSubmitted: false,
        isReservationActive: false,
        ownerDecision: null,
        applicantNickname: authz.record.thread.applicantNickname,
      },
    };
    // After admin-registered cancel, return the thread to normal guest chat.
    if (isAdminRegistered && asStoreOperator) {
      updated = withoutAdminRegisteredFlags(updated);
    }
    await persistReservationThread(updated);
    if (asStoreOperator) {
      // Store already knows; notify guest inbox only.
      await rememberGuestThread(authz.guestEmail, updated.id);
    } else {
      await bumpGuestAndOwnerInboxes(
        authz.adminEmail,
        authz.guestEmail,
        updated.id,
      );
    }
    // Catchtable already notified guest/store — do not duplicate RSVD SMS.
    if (!isCatchtableRegistered) {
      await sendReservationCancelledNotices({
        spaceId: authz.spaceId,
        guestEmail: authz.guestEmail,
        ownerEmail: authz.adminEmail,
        guestContactPhone: authz.record.thread.contactPhone,
        spaceName,
        guestNickname: nickname,
        dateKey,
        time,
        partySize: authz.record.thread.selectedPartySize,
      });
    }
    // 구글캘린더 연동: the cancelled visit leaves the owner's calendar.
    const cancelledRecordId = updated.id;
    const cancelledAdminEmail = authz.adminEmail;
    runAfterResponse(() =>
      removeReservationFromCalendar({
        adminEmail: cancelledAdminEmail,
        recordId: cancelledRecordId,
        dateKey,
        time,
      }),
    );
    if (isCatchtableRegistered) {
      try {
        const { markCatchtableGuestMemoCancelled } = await import(
          "@/lib/guest-memo-store"
        );
        await markCatchtableGuestMemoCancelled({
          spaceId: authz.spaceId,
          guestEmail: authz.guestEmail,
          dateKey,
          time,
          cancelledOn: toSeoulDateKey(),
        });
      } catch (error) {
        console.error("catchtable cancel memo mark failed", error);
      }
    }
    return updated;
  }

  // Mid-wizard / keep-reservation rows.
  // Guest path: guest-private (no owner inbox bump).
  // Store-operator admin path: operator-visible; mark operator read.
  const updated: ReservationRequestRecord = {
    ...authz.record,
    spaceName: authz.spaceName,
    ownerDecision: "approved",
    ...(asStoreOperator
      ? operatorReadPatch(
          authz.record,
          authz.actorEmail,
          authz.senderRole,
          createdIso,
        )
      : { guestLastReadAt: createdIso }),
    thread: {
      ...authz.record.thread,
      spaceId: authz.spaceId,
      spaceName: authz.spaceName,
      requestSubmitted: true,
      isReservationActive: false,
      ownerDecision: "approved",
      messages,
      ...(isAdminRegistered ? { adminRegistered: true } : {}),
      ...(isCatchtableRegistered ? { catchtableRegistered: true } : {}),
    },
  };
  await persistReservationThread(updated);
  if (!asStoreOperator) {
    await rememberGuestThread(authz.guestEmail, updated.id);
  }
  return updated;
}

/**
 * Guest withdraws a submitted request before owner approve/reject.
 * Shared system row + pre-request reset (both sides).
 */
async function applyGuestPendingRequestCancel(input: {
  actorEmail: string;
  spaceId: string;
  guestEmail: string;
}): Promise<ReservationRequestRecord | null> {
  const actorEmail = normalizeEmail(input.actorEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  if (!actorEmail || actorEmail !== guestEmail) {
    return null;
  }
  const space = await getCatalogSpaceById(input.spaceId.trim());
  if (!space) {
    return null;
  }
  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail || adminEmail === guestEmail) {
    return null;
  }

  const record = await readThreadRecord(space.id, guestEmail);
  if (!record || !isReservationRequestAwaitingOwnerDecision(record)) {
    return null;
  }

  const dateKey = record.thread.selectedDate;
  const time = record.thread.selectedTime;
  if (!dateKey || !time) {
    return null;
  }

  const spaceName = space.name.trim() || record.spaceName;
  const nickname =
    record.thread.applicantNickname || record.guestNickname;
  const systemMessage = createGuestReservationCancelFlowMessage(
    "request_cancel",
    {
      nickname,
      spaceName,
      dateKey,
      time,
    },
  );
  const existing = record.thread.messages ?? [];
  const createdMs = Math.max(Date.now(), latestThreadMessageMs(existing) + 1);
  const createdIso = new Date(createdMs).toISOString();
  const persisted: PersistedChatMessage = {
    id: systemMessage.id,
    role: "system",
    text: systemMessage.text,
    createdAt: createdIso,
  };
  const messages = trimReservationChatMessagesToCap([...existing, persisted]);
  const summaryFields = reservationSummaryFieldsFromBooking({
    spaceName,
    dateKey,
    time,
    partySize: record.thread.selectedPartySize,
    nickname,
    contactPhone: record.thread.contactPhone || "",
  });
  const stampedMessages = summaryFields
    ? stampReservationSummaryOnMessages(messages, summaryFields)
    : messages;
  const archivedMessages = clearInteractiveBookingWidgets(stampedMessages);
  const updated: ReservationRequestRecord = {
    ...record,
    spaceName,
    ownerDecision: null,
    guestLastReadAt: createdIso,
    // Leave ownerLastReadAt so the cancel system row stays unread for owner.
    thread: {
      ...record.thread,
      spaceId: space.id,
      spaceName,
      lastActivityAt: createdIso,
      sessionEndedAt: null,
      messages: archivedMessages,
      selectedDate: null,
      selectedTime: null,
      selectedPartySize: null,
      timeConfirmed: false,
      partyConfirmed: false,
      contactPhone: "",
      contactConfirmed: false,
      requestSubmitted: false,
      isReservationActive: false,
      ownerDecision: null,
      applicantNickname: record.thread.applicantNickname,
    },
  };
  await persistReservationThread(updated);
  await bumpGuestAndOwnerInboxes(adminEmail, guestEmail, updated.id);
  return updated;
}

/**
 * Owner-only reject wizard while a submitted request awaits decision.
 * `done` resets the thread like guest cancel-done (pre-request mode).
 */
export async function applyOwnerReservationRejectFlowStep(input: {
  actorEmail: string;
  spaceId: string;
  guestEmail: string;
  kind: OwnerReservationRejectFlowKind;
  reason?: OwnerReservationRejectReason | null;
}): Promise<ReservationRequestRecord | null> {
  const actorEmail = normalizeEmail(input.actorEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const auth = await resolveStoreOperatorAuth(input.spaceId, actorEmail);
  if (!auth) {
    return null;
  }
  const { space, adminEmail } = auth;
  if (adminEmail === guestEmail || actorEmail === guestEmail) {
    return null;
  }

  const record = await readThreadRecord(space.id, guestEmail);
  if (!record || !isReservationRequestAwaitingOwnerDecision(record)) {
    return null;
  }

  const dateKey = record.thread.selectedDate;
  const time = record.thread.selectedTime;
  if (!dateKey || !time) {
    return null;
  }

  const kind = input.kind;
  if (
    (kind === "final_ask" || kind === "done") &&
    !input.reason
  ) {
    return null;
  }

  const nickname =
    record.thread.applicantNickname || record.guestNickname || "회원";
  const spaceName = space.name.trim() || record.spaceName;
  const systemMessage = createOwnerReservationRejectFlowMessage(kind, {
    nickname,
    spaceName,
    dateKey,
    time,
    reason: input.reason,
  });
  const existing = record.thread.messages ?? [];
  const createdMs = Math.max(
    Date.now(),
    latestThreadMessageMs(existing) + 1,
  );
  const createdIso = new Date(createdMs).toISOString();
  const persisted: PersistedChatMessage = {
    id: systemMessage.id,
    role: "system",
    text: systemMessage.text,
    createdAt: createdIso,
  };
  const messages = trimReservationChatMessagesToCap([...existing, persisted]);

  if (kind === "done") {
    const summaryFields = reservationSummaryFieldsFromBooking({
      spaceName,
      dateKey,
      time,
      partySize: record.thread.selectedPartySize,
      nickname,
      contactPhone: record.thread.contactPhone || "",
    });
    const stampedMessages = summaryFields
      ? stampReservationSummaryOnMessages(messages, summaryFields)
      : messages;
    // Keep request summary as cancelled log until the next cycle archives it.
    const archivedMessages = clearInteractiveBookingWidgets(stampedMessages);
    const updated: ReservationRequestRecord = {
      ...record,
      spaceName,
      ownerDecision: null,
      ...operatorReadPatch(record, actorEmail, auth.senderRole, createdIso),
      thread: {
        ...record.thread,
        spaceId: space.id,
        spaceName,
        lastActivityAt: createdIso,
        sessionEndedAt: null,
        messages: archivedMessages,
        selectedDate: null,
        selectedTime: null,
        selectedPartySize: null,
        timeConfirmed: false,
        partyConfirmed: false,
        contactPhone: "",
        contactConfirmed: false,
        requestSubmitted: false,
        isReservationActive: false,
        ownerDecision: null,
        applicantNickname: record.thread.applicantNickname,
      },
    };
    await persistReservationThread(updated);
    await bumpGuestAndOwnerInboxes(adminEmail, guestEmail, updated.id);
    return updated;
  }

  // Mid-wizard / keep-request rows stay actor-private — no guest inbox bump.
  const updated: ReservationRequestRecord = {
    ...record,
    spaceName,
    ownerDecision: null,
    ...operatorReadPatch(record, actorEmail, auth.senderRole, createdIso),
    thread: {
      ...record.thread,
      spaceId: space.id,
      spaceName,
      requestSubmitted: true,
      isReservationActive: false,
      ownerDecision: null,
      messages,
    },
  };
  await persistReservationThread(updated);
  await addInboxId(adminEmail, updated.id);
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

  const tipMs = latestThreadMessageMs(thread.messages);
  const tipIso = new Date(tipMs > 0 ? tipMs : Date.now()).toISOString();
  let updated: ReservationRequestRecord = {
    ...authz.record,
    spaceName: authz.spaceName,
    ownerDecision: "approved",
    ...(input.asOwner
      ? operatorReadPatch(authz.record, authz.actorEmail, authz.senderRole, tipIso)
      : {}),
    guestLastReadAt: input.asOwner ? authz.record.guestLastReadAt : tipIso,
    thread,
  };
  // Messaging window closed → admin-register session is over; restore normal chat.
  if (
    thread.sessionEndedAt &&
    (authz.record.adminRegistered || authz.record.thread.adminRegistered)
  ) {
    updated = withoutAdminRegisteredFlags(updated);
  }
  await persistReservationThread(updated);
  await addInboxId(authz.adminEmail, updated.id);
  await rememberGuestThread(authz.guestEmail, updated.id);
  return updated;
}

/**
 * Owner/supervisor emergency register: create an already-approved thread
 * (confirmed card only — no free-chat intro, no guest speaker).
 */
export async function createAdminRegisteredReservation(input: {
  actorEmail: string;
  spaceId: string;
  guestEmail: string;
  guestNickname: string;
  contactPhone: string;
  dateKey: string;
  time: string;
  partySize: number;
  /**
   * Catchtable lead-day exception: skip RSVD bookingBuffer window and Club
   * lead-day closures; still enforce capacity + 1h too-soon.
   */
  ignoreLeadDays?: boolean;
  /**
   * Catchtable register: linked Club availability required (same as analyze).
   */
  requireClubClosures?: boolean;
  /**
   * Catchtable: guest/store already notified inside Catchtable — skip RSVD SMS.
   */
  skipExternalNotices?: boolean;
  /** Catchtable message-analyze register — sets catchtableRegistered flag. */
  catchtableRegistered?: boolean;
}): Promise<
  | { ok: true; record: ReservationRequestRecord }
  | {
      ok: false;
      error:
        | "unauthorized"
        | "invalid"
        | "conflict"
        | "sold_out"
        | "inactive"
        | "rsvclub"
        | "club_unavailable";
      message?: string;
    }
> {
  const actorEmail = normalizeEmail(input.actorEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const auth = await resolveStoreOperatorAuth(input.spaceId, actorEmail);
  if (!auth) {
    return { ok: false, error: "unauthorized" };
  }
  const { space, adminEmail, senderRole } = auth;
  if (!space.active || isOwnerDemotionDeactivated(space)) {
    return { ok: false, error: "inactive" };
  }
  if (!guestEmail || guestEmail === adminEmail) {
    return { ok: false, error: "invalid" };
  }
  const { isActiveStaffForSpace } = await import("@/lib/store-staff");
  if (await isActiveStaffForSpace(space.id, guestEmail)) {
    return { ok: false, error: "invalid" };
  }

  const dateKey = input.dateKey.trim();
  const time = input.time.trim();
  const partySize = Math.floor(Number(input.partySize));
  const nickname = input.guestNickname.trim().slice(0, 40);
  const contactPhone = formatPhoneDisplay(input.contactPhone);
  if (
    !dateKey ||
    !time ||
    !Number.isFinite(partySize) ||
    partySize < 1 ||
    !nickname ||
    !contactPhone
  ) {
    return { ok: false, error: "invalid" };
  }

  const existing = await readThreadRecord(space.id, guestEmail);
  if (existing) {
    if (isReservationRequestAwaitingOwnerDecision(existing)) {
      return { ok: false, error: "conflict" };
    }
    if (existing.ownerDecision === "approved") {
      const messagingOpen = isReservationMessagingOpen({
        ownerDecision: "approved",
        selectedDate: existing.thread.selectedDate,
        selectedTime: existing.thread.selectedTime,
        sessionEndedAt: existing.thread.sessionEndedAt,
      });
      if (messagingOpen) {
        return { ok: false, error: "conflict" };
      }
    }
  }

  let occupancy: ReservationOccupancyMap;
  let closures: ReservationSlotClosureMap;
  if (input.requireClubClosures) {
    const loaded = await getSpaceOccupancyWithClosuresForCatchtable(space.id, {
      excludeGuestEmail: guestEmail,
    });
    if (!loaded.ok) {
      return { ok: false, error: "club_unavailable" };
    }
    occupancy = loaded.occupancy;
    closures = loaded.closures;
  } else {
    const loaded = await getSpaceOccupancyWithClosures(space.id, {
      excludeGuestEmail: guestEmail,
    });
    occupancy = loaded.occupancy;
    closures = loaded.closures;
  }
  const ignoreLeadDays = Boolean(input.ignoreLeadDays);
  const rules = spaceBookingRulesFromAdminSpace(space);
  if (isBookableStartTimeTooSoon(dateKey, time)) {
    return { ok: false, error: "sold_out" };
  }
  // Capacity / schedule / Club sold_out always enforced. Lead-day Club
  // closures skipped only when ignoreLeadDays (Catchtable 예외 등록).
  const effectiveClosures = ignoreLeadDays
    ? omitLeadDayClosures(closures)
    : closures;
  if (
    isBookableStartTimeSoldOut(
      rules,
      dateKey,
      time,
      occupancy,
      effectiveClosures,
    )
  ) {
    return { ok: false, error: "sold_out" };
  }
  {
    const { start, end } = bookingWindowRange(rules);
    const day = parseDateKey(dateKey);
    // Max bookable window always enforced. Buffer (lead) only when not excepted.
    if (day > end || (!ignoreLeadDays && day < start)) {
      return { ok: false, error: "sold_out" };
    }
  }

  const spaceName = space.name.trim() || existing?.spaceName || "매장";
  const now = new Date();
  const nowIso = now.toISOString();
  const id = reservationRequestId(space.id, guestEmail);

  let rsvClubReservationId = "";
  try {
    if (await requireRsvClubSyncIfLinked(space)) {
      const clubSpaceId = String(space.rsvClubSpaceId ?? "").trim();
      rsvClubReservationId = await createSyncedRsvClubReservation({
        clubSpaceId,
        dateKey,
        time,
        partySize,
        guestNickname: nickname,
        contactPhone,
        partnerKey: id,
        ...(ignoreLeadDays ? { ignoreLeadDays: true } : {}),
      });
    }
  } catch (error) {
    console.error("admin-register Club sync failed", error);
    const message =
      error instanceof Error && error.message.trim()
        ? error.message.trim()
        : undefined;
    return { ok: false, error: "rsvclub", ...(message ? { message } : {}) };
  }

  const confirmedFields = reservationSummaryFieldsFromBooking({
    spaceName,
    dateKey,
    time,
    partySize,
    nickname,
    contactPhone,
  });
  const confirmed = createReservationConfirmedSummaryMessage(confirmedFields);
  const endedAt = resolveReservationSessionEndedAt({
    ownerDecision: "approved",
    selectedDate: dateKey,
    selectedTime: time,
    sessionEndedAt: null,
  });
  const priorMessages = existing?.thread.messages ?? [];
  const confirmedCreatedMs = confirmed.createdAt.getTime();
  const isCatchtableRegistered = input.catchtableRegistered === true;
  const catchtableRegisterDisclaimer: PersistedChatMessage[] =
    isCatchtableRegistered
      ? [
          {
            id: createCatchtableRegisterDisclaimerMessageId(),
            role: "system",
            text: CATCHTABLE_REGISTER_PLATFORM_DISCLAIMER_TEXT,
            createdAt: new Date(confirmedCreatedMs + 1).toISOString(),
          },
        ]
      : [];
  const messages = archivePastReservationCardWidgets(
    trimReservationChatMessagesToCap([
      ...priorMessages,
      {
        id: confirmed.id,
        role: "restaurant" as const,
        restaurantSender: senderRole,
        text: confirmed.text,
        createdAt: confirmed.createdAt.toISOString(),
        showReservationConfirmedSummary: true,
        ...(confirmed.reservationSummary
          ? { reservationSummary: confirmed.reservationSummary }
          : {}),
      },
      ...catchtableRegisterDisclaimer,
    ]),
  );
  const thread: PersistedReservationChatThread = {
    spaceId: space.id,
    spaceName,
    lastActivityAt: nowIso,
    sessionEndedAt: endedAt ? endedAt.toISOString() : null,
    messages: confirmedFields
      ? stampReservationSummaryOnMessages(messages, confirmedFields)
      : messages,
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
    ownerDecision: "approved",
    adminRegistered: true,
    ...(isCatchtableRegistered ? { catchtableRegistered: true } : {}),
    ...(existing?.thread.visitOutcomes
      ? { visitOutcomes: existing.thread.visitOutcomes }
      : {}),
  };

  const readPatch = operatorReadPatch(
    existing ?? {
      id,
      spaceId: space.id,
      spaceName,
      guestEmail,
      guestNickname: nickname,
      requestedAt: nowIso,
      ownerSeenAt: null,
      ownerLastReadAt: null,
      guestLastReadAt: null,
      ownerDecision: null,
      thread,
    },
    actorEmail,
    senderRole,
    nowIso,
  );
  const record: ReservationRequestRecord = {
    id,
    spaceId: space.id,
    spaceName,
    guestEmail,
    guestNickname: nickname,
    requestedAt: nowIso,
    guestLastReadAt: null,
    ownerDecision: "approved",
    adminRegistered: true,
    adminRegisteredByEmail: actorEmail,
    ...(isCatchtableRegistered ? { catchtableRegistered: true } : {}),
    ...(rsvClubReservationId ? { rsvClubReservationId } : {}),
    ...readPatch,
    // Registering operator has already "seen" the confirmed thread.
    ownerSeenAt: readPatch.ownerSeenAt ?? nowIso,
    ownerLastReadAt:
      senderRole === "owner" ? nowIso : (readPatch.ownerLastReadAt ?? null),
    thread,
  };

  try {
    await persistReservationThread(record);
    await bumpGuestAndOwnerInboxes(adminEmail, guestEmail, record.id);
  } catch (error) {
    // Club create already succeeded — compensate so retries stay consistent.
    if (rsvClubReservationId) {
      try {
        await cancelSyncedRsvClubReservation(rsvClubReservationId);
      } catch (cancelError) {
        console.error(
          "admin-register Club compensate cancel failed",
          rsvClubReservationId,
          cancelError,
        );
      }
    }
    throw error;
  }

  if (!input.skipExternalNotices && !isCatchtableRegistered) {
    await sendReservationCompletedNotices({
      spaceId: space.id,
      guestEmail,
      ownerEmail: adminEmail,
      guestContactPhone: contactPhone,
      spaceName,
      guestNickname: nickname,
      dateKey,
      time,
      partySize,
    });
  }
  runAfterResponse(() =>
    syncApprovedReservationToCalendar({
      adminEmail,
      recordId: record.id,
      spaceName,
      guestNickname: nickname,
      dateKey,
      time,
      partySize,
    }),
  );
  // Avatar sort: bump lastReservedAt only if already a 단골 (no auto-like).
  runAfterResponse(() =>
    touchCatalogSpaceMemberLastReservedAt({
      spaceId: space.id,
      guestEmail,
      atIso: nowIso,
    }),
  );

  return { ok: true, record };
}

/**
 * Persist approve-failure reset: clear live booking fields back to
 * pre-「예약하기」, archive interactive widgets, append dual system notices.
 */
async function persistApproveFailureReset(input: {
  record: ReservationRequestRecord;
  spaceId: string;
  spaceName: string;
  guestEmail: string;
  adminEmail: string;
  actorEmail: string;
  senderRole: "owner" | "manager";
  reason: ReservationApproveFailureReason;
}): Promise<ReservationRequestRecord> {
  const existing = input.record.thread.messages ?? [];
  const dual = createApproveFailureSystemMessages(input.reason);
  const baseMs = Math.max(Date.now(), latestThreadMessageMs(existing) + 1);
  const guestIso = new Date(baseMs).toISOString();
  const storeIso = new Date(baseMs + 1).toISOString();
  const appended: PersistedChatMessage[] = [
    {
      id: dual.guest.id,
      role: "system",
      text: dual.guest.text,
      createdAt: guestIso,
    },
    {
      id: dual.store.id,
      role: "system",
      text: dual.store.text,
      createdAt: storeIso,
    },
  ];
  const dateKey = input.record.thread.selectedDate;
  const time = input.record.thread.selectedTime;
  const nickname =
    input.record.thread.applicantNickname ||
    input.record.guestNickname ||
    "회원";
  const summaryFields =
    dateKey && time
      ? reservationSummaryFieldsFromBooking({
          spaceName: input.spaceName,
          dateKey,
          time,
          partySize: input.record.thread.selectedPartySize,
          nickname,
          contactPhone: input.record.thread.contactPhone || "",
        })
      : null;
  const withNotices = trimReservationChatMessagesToCap([
    ...existing,
    ...appended,
  ]);
  const stamped = summaryFields
    ? stampReservationSummaryOnMessages(withNotices, summaryFields)
    : withNotices;
  const archivedMessages = clearInteractiveBookingWidgets(stamped);
  const updated: ReservationRequestRecord = {
    ...input.record,
    spaceName: input.spaceName,
    ownerDecision: null,
    ...operatorReadPatch(
      input.record,
      input.actorEmail,
      input.senderRole,
      storeIso,
    ),
    // Guest must see their private notice as unread.
    guestLastReadAt: input.record.guestLastReadAt,
    thread: {
      ...input.record.thread,
      spaceId: input.spaceId,
      spaceName: input.spaceName,
      lastActivityAt: storeIso,
      sessionEndedAt: null,
      messages: archivedMessages,
      selectedDate: null,
      selectedTime: null,
      selectedPartySize: null,
      timeConfirmed: false,
      partyConfirmed: false,
      contactPhone: "",
      contactConfirmed: false,
      requestSubmitted: false,
      isReservationActive: false,
      ownerDecision: null,
      applicantNickname: input.record.thread.applicantNickname,
    },
  };
  await persistReservationThread(updated);
  await bumpGuestAndOwnerInboxes(
    input.adminEmail,
    input.guestEmail,
    updated.id,
  );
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
  const actorEmail = normalizeEmail(input.adminEmail);
  const guestEmail = normalizeEmail(input.guestEmail);
  const auth = await resolveStoreOperatorAuth(input.spaceId, actorEmail);
  if (!auth) {
    return null;
  }
  const { space, adminEmail } = auth;
  if (adminEmail === guestEmail || actorEmail === guestEmail) {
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
  const appendedDecisionMessages: PersistedChatMessage[] = incoming.flatMap(
    (row) => {
      if (existingIds.has(row.id)) {
        return [];
      }
      if (typeof row.text !== "string" || row.text.length > 4000) {
        return [];
      }
      // Confirmed card is from the store; request summary stays system.
      if (row.showReservationConfirmedSummary) {
        if (row.role !== "restaurant" && row.role !== "system") {
          return [];
        }
        return [
          {
            ...row,
            role: "restaurant" as const,
            restaurantSender: auth.senderRole,
          },
        ];
      }
      if (row.showReservationSummary) {
        return row.role === "system" ? [row] : [];
      }
      return row.role === "system" && row.text.trim().length > 0 ? [row] : [];
    },
  );

  if (input.decision === "approved") {
    const mergedIds = new Set([
      ...existingIds,
      ...appendedDecisionMessages.map((row) => row.id),
    ]);
    const hasConfirmed = [
      ...existingMessages,
      ...appendedDecisionMessages,
    ].some((row) => row.showReservationConfirmedSummary);
    if (!hasConfirmed) {
      const confirmedFields = reservationSummaryFieldsFromBooking({
        spaceName: space.name.trim() || record.spaceName,
        dateKey: record.thread.selectedDate,
        time: record.thread.selectedTime,
        partySize: record.thread.selectedPartySize,
        nickname:
          record.thread.applicantNickname || record.guestNickname || "회원",
        contactPhone: record.thread.contactPhone || "",
      });
      const confirmed = createReservationConfirmedSummaryMessage(confirmedFields);
      if (!mergedIds.has(confirmed.id)) {
        appendedDecisionMessages.push({
          id: confirmed.id,
          role: "restaurant",
          restaurantSender: auth.senderRole,
          text: confirmed.text,
          createdAt: confirmed.createdAt.toISOString(),
          showReservationConfirmedSummary: true,
          ...(confirmed.reservationSummary
            ? { reservationSummary: confirmed.reservationSummary }
            : {}),
        });
        mergedIds.add(confirmed.id);
      }
    }
    const hasFreeChat = [
      ...existingMessages,
      ...appendedDecisionMessages,
    ].some((row) => row.id.startsWith("reservation-free-chat-"));
    if (!hasFreeChat) {
      const nickname =
        record.thread.applicantNickname || record.guestNickname || "회원";
      const freeChat = createReservationFreeChatOpenMessage(
        nickname,
        space.name.trim() || record.spaceName,
      );
      if (!mergedIds.has(freeChat.id)) {
        appendedDecisionMessages.push({
          id: freeChat.id,
          role: "system",
          text: freeChat.text,
          createdAt: freeChat.createdAt.toISOString(),
        });
      }
    }
  }

  const endedAt = resolveReservationSessionEndedAt({
    ownerDecision: input.decision,
    selectedDate: record.thread.selectedDate ?? revived.selectedDate,
    selectedTime: record.thread.selectedTime ?? revived.selectedTime,
    sessionEndedAt: revived.sessionEndedAt,
  });
  const decisionSummaryFields = reservationSummaryFieldsFromBooking({
    spaceName: space.name.trim() || record.spaceName,
    dateKey: record.thread.selectedDate ?? revived.selectedDate,
    time: record.thread.selectedTime ?? revived.selectedTime,
    partySize: record.thread.selectedPartySize ?? revived.selectedPartySize,
    nickname:
      record.thread.applicantNickname || record.guestNickname || "회원",
    contactPhone: record.thread.contactPhone || revived.contactPhone || "",
  });
  const decisionMessages = archivePastReservationCardWidgets(
    trimReservationChatMessagesToCap([
      ...existingMessages,
      ...appendedDecisionMessages,
    ]),
  );
  const thread: PersistedReservationChatThread = {
    ...record.thread,
    spaceId: space.id,
    spaceName: space.name.trim() || record.spaceName,
    lastActivityAt: nowIso,
    requestSubmitted: true,
    isReservationActive: false,
    ownerDecision: input.decision,
    selectedDate: record.thread.selectedDate ?? revived.selectedDate,
    selectedTime: record.thread.selectedTime ?? revived.selectedTime,
    selectedPartySize:
      record.thread.selectedPartySize ?? revived.selectedPartySize,
    sessionEndedAt: endedAt ? endedAt.toISOString() : null,
    messages: decisionSummaryFields
      ? stampReservationSummaryOnMessages(
          decisionMessages,
          decisionSummaryFields,
        )
      : decisionMessages,
  };

  let rsvClubReservationId = String(record.rsvClubReservationId ?? "").trim();
  if (input.decision === "approved") {
    try {
      const dateKey = String(thread.selectedDate ?? "").trim();
      const time = String(thread.selectedTime ?? "").trim();
      if (dateKey && time) {
        // Non-linked stores: occupancy only (skip Club availability round-trip).
        const occupancyOpts = { excludeGuestEmail: guestEmail };
        const { occupancy, closures } = isRsvClubLinkedSpace(space)
          ? await getSpaceOccupancyWithClosures(space.id, occupancyOpts)
          : {
              occupancy: await getSpaceReservationOccupancy(
                space.id,
                occupancyOpts,
              ),
              closures: {} as ReservationSlotClosureMap,
            };
        if (
          isBookableStartTimeSoldOut(
            spaceBookingRulesFromAdminSpace(space),
            dateKey,
            time,
            occupancy,
            closures,
          ) ||
          isBookableStartTimeTooSoon(dateKey, time)
        ) {
          throw new ReservationSlotSoldOutError();
        }
      }
      if (await requireRsvClubSyncIfLinked(space)) {
        const partySize = Math.floor(Number(thread.selectedPartySize) || 0);
        const contactPhone = String(thread.contactPhone ?? "").trim();
        const guestNickname =
          thread.applicantNickname || record.guestNickname || "회원";
        if (!dateKey || !time || partySize < 1 || !contactPhone) {
          throw new RsvClubSyncError(
            "RSV Club 연동에 필요한 예약 일시·인원·연락처가 없습니다.",
          );
        }
        rsvClubReservationId = await createSyncedRsvClubReservation({
          clubSpaceId: String(space.rsvClubSpaceId ?? "").trim(),
          dateKey,
          time,
          partySize,
          guestNickname,
          contactPhone,
          partnerKey: record.id,
        });
      }
    } catch (error) {
      // Only product/slot/Club failures reset the thread. Infra/unexpected
      // errors must not wipe a still-valid pending request.
      if (
        !(error instanceof ReservationSlotSoldOutError) &&
        !(error instanceof RsvClubSyncError)
      ) {
        throw error;
      }
      const reason: ReservationApproveFailureReason =
        error instanceof ReservationSlotSoldOutError
          ? "slot_sold_out"
          : "club_sync";
      const message =
        reason === "slot_sold_out"
          ? RESERVATION_APPROVE_FAILURE_SOLD_OUT_TEXT
          : error instanceof Error && error.message.trim()
            ? error.message.trim()
            : RESERVATION_APPROVE_FAILURE_STORE_TEXT;
      const resetRecord = await persistApproveFailureReset({
        record,
        spaceId: space.id,
        spaceName: space.name.trim() || record.spaceName,
        guestEmail,
        adminEmail,
        actorEmail,
        senderRole: auth.senderRole,
        reason,
      });
      throw new ReservationApproveProcessError(message, resetRecord, reason);
    }
  }

  const updated: ReservationRequestRecord = {
    ...record,
    spaceName: space.name.trim() || record.spaceName,
    ownerDecision: input.decision,
    ...(rsvClubReservationId ? { rsvClubReservationId } : {}),
    ...operatorReadPatch(record, actorEmail, auth.senderRole, nowIso),
    thread,
  };
  try {
    await persistReservationThread(updated);
    await bumpGuestAndOwnerInboxes(adminEmail, guestEmail, updated.id);
  } catch (error) {
    if (input.decision === "approved" && rsvClubReservationId) {
      try {
        await cancelSyncedRsvClubReservation(rsvClubReservationId);
      } catch (cancelError) {
        console.error(
          "approve Club compensate cancel failed",
          rsvClubReservationId,
          cancelError,
        );
      }
    }
    throw error;
  }
  if (input.decision === "approved") {
    await sendReservationCompletedNotices({
      spaceId: space.id,
      guestEmail,
      ownerEmail: adminEmail,
      guestContactPhone: thread.contactPhone,
      spaceName: updated.spaceName,
      guestNickname:
        thread.applicantNickname || record.guestNickname || "회원",
      dateKey: thread.selectedDate,
      time: thread.selectedTime,
      partySize: thread.selectedPartySize,
    });
    // 구글캘린더 연동: put the approved visit on the owner's calendar.
    if (thread.selectedDate && thread.selectedTime) {
      const calendarInput = {
        adminEmail,
        recordId: updated.id,
        spaceName: updated.spaceName,
        guestNickname:
          thread.applicantNickname || record.guestNickname || "회원",
        dateKey: thread.selectedDate,
        time: thread.selectedTime,
        partySize: thread.selectedPartySize,
      };
      runAfterResponse(() => syncApprovedReservationToCalendar(calendarInput));
    }
    // Avatar sort: recent reservation → recent like (existing 단골 only).
    runAfterResponse(() =>
      touchCatalogSpaceMemberLastReservedAt({
        spaceId: space.id,
        guestEmail,
        atIso: nowIso,
      }),
    );
  }
  return updated;
}

/** Home-header notice for the signed-in user (owner/supervisor requests + peer messages). */
export async function getHeaderChatNoticeSummaryForUser(input: {
  email: string;
  ownerVerified: boolean;
  hasActiveSupervisorDesk?: boolean;
}): Promise<{ notice: HeaderChatNotice | null; unreadChatCount: number }> {
  await ensureReservationRequestBackfills();
  const email = normalizeEmail(input.email);
  if (!email) {
    return { notice: null, unreadChatCount: 0 };
  }

  const unreadReservationRequests: UnreadReservationRequestItem[] = [];
  const unreadPeerMessages: UnreadPeerMessageItem[] = [];
  let pendingOwnerReservationCount = 0;

  const isStoreOperator = Boolean(
    input.ownerVerified || input.hasActiveSupervisorDesk,
  );
  const [operatorInbox, guestNoticeLoad, nonOperatorStaffedIds] =
    await Promise.all([
      isStoreOperator
        ? listInboxRecordsForStoreOperator(email, true)
        : Promise.resolve({
            records: [] as ReservationRequestRecord[],
            ownerEmailBySpaceId: new Map<string, string>(),
            supervisorSinceBySpaceId: new Map<string, string>(),
            staffedSpaceIds: new Set<string>(),
          }),
      listGuestThreadRecords(email).then(async (history) => ({
        history,
        hydrated: await hydrateGuestRecentAndDueMorningThreads(email, history),
      })),
      isStoreOperator
        ? Promise.resolve<string[] | null>(null)
        : import("@/lib/store-staff").then((m) =>
            m.listActiveStoreStaffSpaceIds(email),
          ),
    ]);
  const guestRecords = guestNoticeLoad.hydrated;
  const guestHistory = guestNoticeLoad.history;
  const staffedSpaceIdSet =
    nonOperatorStaffedIds !== null
      ? new Set(nonOperatorStaffedIds)
      : operatorInbox.staffedSpaceIds;

  if (isStoreOperator) {
    for (const record of operatorInbox.records) {
      const awaiting = isReservationRequestAwaitingOwnerDecision(record);
      if (awaiting) {
        pendingOwnerReservationCount += 1;
      }
      const ownerEmail = operatorInbox.ownerEmailBySpaceId.get(record.spaceId) ?? "";
      const seenAt = getOperatorSeenAt(record, email, ownerEmail);
      if (!seenAt && awaiting) {
        unreadReservationRequests.push({
          spaceId: record.spaceId,
          spaceName: record.spaceName,
          guestEmail: record.guestEmail,
          guestNickname: record.guestNickname,
          requestedAt: record.requestedAt,
        });
        continue;
      }
      const supervisorSince =
        ownerEmail !== email
          ? (operatorInbox.supervisorSinceBySpaceId.get(record.spaceId) ?? null)
          : null;
      const operatorLastRead =
        getOperatorLastReadAt(record, email, ownerEmail) ??
        seenAt ??
        supervisorSince;
      const threadMessages = record.thread.messages ?? [];
      unreadPeerMessages.push(
        ...listUnreadPeerMessagesFromThread({
          messages: threadMessages,
          peerRole: "guest",
          lastReadAt: operatorLastRead,
          spaceId: record.spaceId,
          spaceName: record.spaceName,
          asOwner: true,
          guestEmail: record.guestEmail,
          senderNickname: record.guestNickname,
        }),
      );
      // Persisted rows already match unread-event shape — no remap.
      const systemUnreadEvents = listUnreadReservationMessagingEvents({
        messages: threadMessages,
        peerRole: "guest",
        lastReadAt: operatorLastRead,
        ownerDecision: record.ownerDecision,
      }).filter(
        (event) =>
          event.kind === "day_morning" ||
          event.kind === "cancel_flow" ||
          event.kind === "visit_review",
      );
      for (const event of systemUnreadEvents) {
        unreadPeerMessages.push({
          spaceId: record.spaceId,
          spaceName: record.spaceName,
          asOwner: true,
          guestEmail: record.guestEmail,
          senderNickname: SYSTEM_SPEAKER,
          createdAt: event.createdAt,
        });
      }
    }
  }

  const [spaces, users] =
    guestRecords.length > 0
      ? await Promise.all([listCatalogSpaces(), listCatalogUsersSnapshot()])
      : [[], []];
  const spaceById = new Map(spaces.map((row) => [row.id, row]));
  const userByEmail = new Map(
    users.map((row) => [normalizeEmail(row.email), row]),
  );
  for (const record of guestRecords) {
    if (staffedSpaceIdSet.has(record.spaceId)) {
      continue;
    }
    const space = spaceById.get(record.spaceId);
    const adminEmail = normalizeEmail(space?.adminEmail ?? "");
    const ownerUser = userByEmail.get(adminEmail);
    const ownerNickname =
      (typeof ownerUser?.nickname === "string" && ownerUser.nickname.trim()) ||
      record.spaceName;
    const threadMessages = record.thread.messages ?? [];
    if (record.ownerDecision === "approved") {
      // Guest: confirmed system card + restaurant free-text (incl. post-session).
      const events = listUnreadReservationMessagingEvents({
        messages: threadMessages,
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
            event.kind === "confirmed" ||
            event.kind === "day_morning" ||
            event.kind === "cancel_flow"
              ? SYSTEM_SPEAKER
              : ownerNickname,
          createdAt: event.createdAt,
        });
      }
      continue;
    }
    const cancelUnreadEvents = listUnreadReservationMessagingEvents({
      messages: threadMessages,
      peerRole: "restaurant",
      lastReadAt: record.guestLastReadAt,
      ownerDecision: record.ownerDecision,
    }).filter((event) => event.kind === "cancel_flow");
    for (const event of cancelUnreadEvents) {
      const fromApproveFail = (threadMessages ?? []).some(
        (message) =>
          message.createdAt === event.createdAt &&
          isApproveFailureSystemMessageId(message.id),
      );
      unreadPeerMessages.push({
        spaceId: record.spaceId,
        spaceName: record.spaceName,
        asOwner: false,
        guestEmail: record.guestEmail,
        senderNickname: fromApproveFail
          ? RESERVATION_APPROVE_FAILURE_NOTICE_LABEL
          : SYSTEM_SPEAKER,
        createdAt: event.createdAt,
      });
    }
    unreadPeerMessages.push(
      ...listUnreadPeerMessagesFromThread({
        messages: threadMessages,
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

  const upcomingFavorites = listUpcomingApprovedGuestReservations(guestHistory);
  const upcomingFavoriteSpaceIds = [
    ...new Set(upcomingFavorites.map((row) => row.spaceId)),
  ];
  const upcomingFavoriteReservationCount = upcomingFavoriteSpaceIds.length;
  const upcomingFavoriteSpaceName =
    upcomingFavoriteReservationCount === 1
      ? (upcomingFavorites.find(
          (row) => row.spaceId === upcomingFavoriteSpaceIds[0],
        )?.spaceName ?? null)
      : null;

  const notice = selectHeaderChatNotice({
    unreadReservationRequests,
    unreadPeerMessages,
    pendingOwnerReservationCount,
    upcomingFavoriteReservationCount,
    upcomingFavoriteSpaceName,
  });
  const unreadChatCount =
    unreadReservationRequests.length + unreadPeerMessages.length;
  return { notice, unreadChatCount };
}

/**
 * Lazy-send reservation-day 09:30 system copy when a thread is read
 * (no separate cron). Idempotent by message id.
 */
async function ensureReservationDayMorningMessage(
  record: ReservationRequestRecord,
): Promise<ReservationRequestRecord> {
  // Admin-registered threads skip the day-of impending system message.
  if (record.adminRegistered || record.thread.adminRegistered) {
    return record;
  }
  if (record.ownerDecision !== "approved") {
    return record;
  }
  const dateKey = record.thread.selectedDate;
  if (!dateKey || !isReservationDayMorningDue(dateKey)) {
    return record;
  }
  const messageId = reservationDayMorningMessageId(dateKey);
  const existing = record.thread.messages ?? [];
  if (existing.some((row) => row.id === messageId)) {
    return record;
  }

  const morning = createReservationDayMorningMessage(
    record.thread.applicantNickname || record.guestNickname,
    record.spaceName || record.thread.spaceName,
    dateKey,
  );
  const persistedMorning: PersistedChatMessage = {
    id: morning.id,
    role: morning.role,
    text: morning.text,
    createdAt: morning.createdAt.toISOString(),
  };
  const merged = trimReservationChatMessagesToCap(
    [...existing, persistedMorning].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    ),
  );
  const activityMs = Math.max(
    Date.parse(record.thread.lastActivityAt) || 0,
    morning.createdAt.getTime(),
    Date.now(),
  );
  const updated: ReservationRequestRecord = {
    ...record,
    thread: {
      ...record.thread,
      messages: merged,
      lastActivityAt: new Date(activityMs).toISOString(),
    },
  };
  await persistReservationThread(updated);
  return updated;
}

/**
 * Send the owner-only 방문 평가 prompt 1h after the reserved slot start.
 * Runs on every thread read; the owner's header notice polls every ~5s, so it
 * is delivered right at the due time as a new owner-side message (idempotent
 * by message id).
 */
async function ensureVisitReviewPromptMessage(
  record: ReservationRequestRecord,
): Promise<ReservationRequestRecord> {
  if (record.ownerDecision !== "approved") {
    return record;
  }
  const dateKey = record.thread.selectedDate;
  const time = record.thread.selectedTime;
  if (!dateKey || !time || !isVisitReviewDue(dateKey, time)) {
    return record;
  }
  const dueMs = visitReviewDueAtMs(dateKey, time);
  if (dueMs == null) {
    return record;
  }
  const existing = record.thread.messages ?? [];
  const messageId = visitReviewMessageId(visitReviewSlotKey(dateKey, time));
  if (existing.some((row) => row.id === messageId)) {
    return record;
  }

  const nickname = record.thread.applicantNickname || record.guestNickname;
  // Delivery instant = when the server first sees it due (≥ due time), so it
  // lands after the owner's read watermark and counts as a NEW message
  // (header/list alarm). A back-dated stamp would look already-read.
  const sentMs = Math.max(
    dueMs,
    Date.now(),
    latestThreadMessageMs(existing) + 1,
  );
  const prompt: PersistedChatMessage = {
    id: messageId,
    role: "system",
    text: visitReviewPromptText(nickname),
    createdAt: new Date(sentMs).toISOString(),
  };
  const merged = trimReservationChatMessagesToCap(
    [...existing, prompt].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    ),
  );
  const activityMs = Math.max(
    Date.parse(record.thread.lastActivityAt) || 0,
    sentMs,
  );
  const updated: ReservationRequestRecord = {
    ...record,
    thread: {
      ...record.thread,
      messages: merged,
      lastActivityAt: new Date(activityMs).toISOString(),
    },
  };
  await persistReservationThread(updated);
  return updated;
}

/**
 * Owner picks a 방문 평가 button: append the reply system row (its id carries
 * the saved choice) once per slot. Loyalty index reads the choice back.
 */
export async function applyOwnerVisitReviewChoice(input: {
  actorEmail: string;
  spaceId: string;
  guestEmail: string;
  choice: VisitReviewChoice;
}): Promise<ReservationRequestRecord | null> {
  const authz = await assertApprovedThreadActor({
    actorEmail: input.actorEmail,
    asOwner: true,
    spaceId: input.spaceId,
    guestEmail: input.guestEmail,
  });
  if (!authz) {
    return null;
  }
  const dateKey = authz.record.thread.selectedDate;
  const time = authz.record.thread.selectedTime;
  if (!dateKey || !time) {
    return null;
  }
  const slotKey = visitReviewSlotKey(dateKey, time);
  const existing = authz.record.thread.messages ?? [];
  if (!existing.some((row) => row.id === visitReviewMessageId(slotKey))) {
    return null;
  }
  // One answer per review — later taps keep the first choice.
  if (findVisitReviewChoice(existing, slotKey)) {
    return authz.record;
  }

  const nickname =
    authz.record.thread.applicantNickname || authz.record.guestNickname;
  const latestMs = latestThreadMessageMs(existing);
  const createdIso = new Date(Math.max(Date.now(), latestMs + 1)).toISOString();
  const outcome = visitReviewOutcomeForChoice(input.choice);
  const reply: PersistedChatMessage = {
    id: visitReviewReplyMessageId(slotKey, input.choice),
    role: "system",
    text: visitReviewReplyText(input.choice, nickname),
    createdAt: createdIso,
  };
  // Guest-only notice at the same moment (filtered out of the owner view).
  const guestNoticeId = visitGuestNoticeMessageId(slotKey, outcome);
  const guestNotice: PersistedChatMessage = {
    id: guestNoticeId,
    role: "system",
    text: visitGuestNoticeText(outcome),
    // +1ms so sort order stays after the owner reply in the shared store.
    createdAt: new Date(
      Math.max(Date.parse(createdIso) + 1, latestMs + 2),
    ).toISOString(),
  };
  const nextMessages = existing.some((row) => row.id === guestNoticeId)
    ? [...existing, reply]
    : [...existing, reply, guestNotice];
  const activityIso = guestNotice.createdAt;
  const updated: ReservationRequestRecord = {
    ...authz.record,
    ...operatorReadPatch(
      authz.record,
      authz.actorEmail,
      authz.senderRole,
      createdIso,
    ),
    thread: {
      ...authz.record.thread,
      lastActivityAt: activityIso,
      messages: trimReservationChatMessagesToCap(nextMessages),
      visitOutcomes: {
        ...(authz.record.thread.visitOutcomes ?? {}),
        [slotKey]: outcome,
      },
    },
  };
  await persistReservationThread(updated);
  return updated;
}

async function mgetThreadRecords(
  keys: readonly string[],
): Promise<Array<ReservationRequestRecord | null>> {
  if (keys.length === 0) {
    return [];
  }
  const redis = getRedis();
  const results: Array<ReservationRequestRecord | null> = [];
  const chunkSize = 100;
  for (let offset = 0; offset < keys.length; offset += chunkSize) {
    const chunk = keys.slice(offset, offset + chunkSize);
    const rows = (await redis.mget(
      ...chunk,
    )) as Array<ReservationRequestRecord | null>;
    results.push(...rows);
  }
  return results;
}

async function persistReservationThread(
  record: ReservationRequestRecord,
): Promise<void> {
  await getRedis().set(
    threadKey(record.spaceId, record.guestEmail),
    record,
  );
  await indexGuestThreadRecord(record);
  const space = await getCatalogSpaceById(record.spaceId);
  await bumpReservationListRevisions(
    record.guestEmail,
    normalizeEmail(space?.adminEmail ?? ""),
  );
}

async function readThreadRecordSnapshot(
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
  return snapshotThreadRecord(raw, normalizedGuest);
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
  return hydrateThreadRecord(raw, normalizedGuest);
}

/** Read-only thread snapshot for list screens. Expired rows are hidden, not deleted. */
function snapshotThreadRecord(
  raw: ReservationRequestRecord | null | undefined,
  normalizedGuest: string,
): ReservationRequestRecord | null {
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
    return null;
  }
  void normalizedGuest;
  return record;
}

async function hydrateThreadRecord(
  raw: ReservationRequestRecord | null | undefined,
  normalizedGuest: string,
): Promise<ReservationRequestRecord | null> {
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
      await forgetGuestThread(normalizedGuest, record.id);
      await syncGuestInboxFromLiveThreads(normalizedGuest);
      await bumpReservationListRevisions(normalizedGuest, "");
    }
    return null;
  }

  const reconciled = await reconcileRecordSpaceName(record);
  const withMorning = await ensureReservationDayMorningMessage(reconciled);
  const hydrated = await ensureVisitReviewPromptMessage(withMorning);
  const redis = getRedis();
  const [indexed, score] = await Promise.all([
    redis.sismember(guestThreadsKey(normalizedGuest), hydrated.id),
    redis.zscore(guestThreadsZKey(normalizedGuest), hydrated.id),
  ]);
  const nextScore = guestThreadActivityScore(hydrated);
  const currentScore = score == null ? null : Number(score);
  if (!indexed) {
    await indexGuestThreadRecord(hydrated);
    await bumpReservationListRevisions(normalizedGuest, "");
  } else if (currentScore == null || currentScore !== nextScore) {
    await redis.zadd(guestThreadsZKey(normalizedGuest), {
      score: nextScore,
      member: hydrated.id,
    });
  }
  return hydrated;
}

/** Process-local catalog name lookup (short TTL) for stale-name repair on read. */
const SPACE_NAME_CACHE_TTL_MS = 10_000;
let spaceNameCache: { at: number; byId: Map<string, string> } | null = null;

function invalidateSpaceNameCache(): void {
  spaceNameCache = null;
}

async function currentSpaceNameById(spaceId: string): Promise<string> {
  const now = Date.now();
  if (!spaceNameCache || now - spaceNameCache.at > SPACE_NAME_CACHE_TTL_MS) {
    const spaces = await listCatalogSpaces();
    spaceNameCache = {
      at: now,
      byId: new Map(spaces.map((space) => [space.id, space.name.trim()])),
    };
  }
  return spaceNameCache.byId.get(spaceId) ?? "";
}

function replaceSpaceNameInText(text: string, from: string, to: string): string {
  return from && from !== to ? text.split(from).join(to) : text;
}

/**
 * Apply the store's current name to a stored thread: record + thread names,
 * system-message copy, and frozen reservation summaries. Null when already current.
 */
function renameRecordSpace(
  record: ReservationRequestRecord,
  newName: string,
): ReservationRequestRecord | null {
  const target = newName.trim();
  if (!target) {
    return null;
  }
  const recordName = record.spaceName.trim();
  const threadName = record.thread.spaceName.trim();
  const staleNames = [
    ...new Set([recordName, threadName].filter((name) => name && name !== target)),
  ];
  const summaryStale = (record.thread.messages ?? []).some(
    (message) =>
      message.reservationSummary &&
      message.reservationSummary.spaceName !== target,
  );
  if (
    recordName === target &&
    threadName === target &&
    !summaryStale &&
    staleNames.length === 0
  ) {
    return null;
  }
  const messages = (record.thread.messages ?? []).map((message) => {
    let text = message.text;
    if (message.role === "system") {
      for (const from of staleNames) {
        text = replaceSpaceNameInText(text, from, target);
      }
    }
    const summary = message.reservationSummary;
    const nextSummary =
      summary && summary.spaceName !== target
        ? { ...summary, spaceName: target }
        : summary;
    if (text === message.text && nextSummary === summary) {
      return message;
    }
    return {
      ...message,
      text,
      ...(nextSummary ? { reservationSummary: nextSummary } : {}),
    };
  });
  return {
    ...record,
    spaceName: target,
    thread: { ...record.thread, spaceName: target, messages },
  };
}

/** Re-read, rename, and persist one thread so concurrent edits are not clobbered. */
async function persistRenamedThread(
  key: string,
  newName: string,
): Promise<ReservationRequestRecord | null> {
  const redis = getRedis();
  const record = normalizeRecord(
    await redis.get<ReservationRequestRecord | null>(key),
  );
  if (!record) {
    return null;
  }
  const next = renameRecordSpace(record, newName);
  if (!next) {
    return record;
  }
  await persistReservationThread(next);
  return next;
}

/** Lazy repair: stored names that predate a store rename follow the catalog. */
async function reconcileRecordSpaceName(
  record: ReservationRequestRecord,
): Promise<ReservationRequestRecord> {
  try {
    const currentName = await currentSpaceNameById(record.spaceId);
    if (!currentName) {
      return record;
    }
    const next = renameRecordSpace(record, currentName);
    if (!next) {
      return record;
    }
    const persisted = await persistRenamedThread(
      threadKey(record.spaceId, record.guestEmail),
      currentName,
    );
    return persisted ?? next;
  } catch (error) {
    console.error("reservation space-name reconcile failed", error);
    return record;
  }
}

/**
 * Propagate a profile nickname change to every reservation thread where this
 * email is the guest (calendar titles, chat room title, applicantNickname).
 * Also updates reservationSummary.nickname and "… 님" phrases in system copy.
 */
export async function syncGuestNicknameAcrossReservations(
  guestEmail: string,
  nickname: string,
): Promise<number> {
  if (!isReservationRequestStoreConfigured()) {
    return 0;
  }
  const normalized = normalizeEmail(guestEmail);
  const nextName = nickname.trim();
  if (!normalized.includes("@") || !nextName) {
    return 0;
  }
  const keys = await scanGuestThreadKeys(normalized);
  if (keys.length === 0) {
    return 0;
  }
  const redis = getRedis();
  let updatedCount = 0;
  for (let offset = 0; offset < keys.length; offset += 25) {
    const batch = keys.slice(offset, offset + 25);
    await Promise.all(
      batch.map(async (key) => {
        const record = normalizeRecord(
          await redis.get<ReservationRequestRecord | null>(key),
        );
        if (!record || normalizeEmail(record.guestEmail) !== normalized) {
          return;
        }
        const previous =
          record.thread.applicantNickname.trim() ||
          record.guestNickname.trim() ||
          "";
        const nameStale =
          record.guestNickname !== nextName ||
          record.thread.applicantNickname !== nextName;
        const sourceMessages = record.thread.messages ?? [];
        const messages = sourceMessages.map((message) => {
          let text = message.text;
          if (
            message.role === "system" &&
            previous &&
            previous !== nextName
          ) {
            text = text.split(`${previous} 님`).join(`${nextName} 님`);
          }
          const summary = message.reservationSummary;
          const nextSummary =
            summary && summary.nickname !== nextName
              ? { ...summary, nickname: nextName }
              : summary;
          if (text === message.text && nextSummary === summary) {
            return message;
          }
          return {
            ...message,
            text,
            ...(nextSummary ? { reservationSummary: nextSummary } : {}),
          };
        });
        const messagesChanged = messages.some(
          (message, index) => message !== sourceMessages[index],
        );
        if (!nameStale && !messagesChanged) {
          return;
        }
        const next: ReservationRequestRecord = {
          ...record,
          guestNickname: nextName,
          thread: {
            ...record.thread,
            applicantNickname: nextName,
            messages,
          },
        };
        // `normalizeRecord` already returns a persisted thread shape.
        await persistReservationThread(next);
        updatedCount += 1;
      }),
    );
  }
  return updatedCount;
}

/**
 * Call after a store's info changes: renames every reservation thread of the
 * space and moves owner-inbox rows when the matched owner account changed.
 */
export async function syncReservationRequestsForSpaceChange(input: {
  spaceId: string;
  spaceName: string;
  adminEmail: string;
  previousAdminEmail?: string;
}): Promise<void> {
  if (!isReservationRequestStoreConfigured()) {
    return;
  }
  invalidateSpaceNameCache();
  const redis = getRedis();
  const spaceId = input.spaceId.trim();
  const spaceName = input.spaceName.trim();
  if (!spaceId) {
    return;
  }

  if (spaceName) {
    const keys = await scanSpaceThreadKeys(spaceId);
    for (let offset = 0; offset < keys.length; offset += 25) {
      await Promise.all(
        keys
          .slice(offset, offset + 25)
          .map((key) => persistRenamedThread(key, spaceName)),
      );
    }
  }

  const previous = normalizeEmail(input.previousAdminEmail ?? "");
  const next = normalizeEmail(input.adminEmail);
  if (previous && next && previous !== next) {
    const prefix = `${spaceId}:`;
    const oldIds =
      (await redis.get<string[] | null>(inboxKey(previous))) ?? [];
    const moving = oldIds.filter(
      (id) => typeof id === "string" && id.startsWith(prefix),
    );
    if (moving.length > 0) {
      await redis.set(
        inboxKey(previous),
        oldIds.filter((id) => !moving.includes(id)),
      );
      const nextIds =
        (await redis.get<string[] | null>(inboxKey(next))) ?? [];
      await redis.set(
        inboxKey(next),
        [
          ...moving,
          ...nextIds.filter(
            (id) => typeof id === "string" && !moving.includes(id),
          ),
        ].slice(0, 100),
      );
    }
  }
}

async function listInboxRecords(
  adminEmail: string,
  spaceId?: string,
  repair = false,
): Promise<ReservationRequestRecord[]> {
  return listRecordsByInboxKey(inboxKey(adminEmail), spaceId, repair);
}

async function listRecordsByInboxKey(
  key: string,
  spaceId?: string,
  repair = false,
): Promise<ReservationRequestRecord[]> {
  const ids = await getRedis().get<string[] | null>(key);
  if (!Array.isArray(ids) || ids.length === 0) {
    return [];
  }
  const spaceFilter = spaceId?.trim() ?? "";
  const pairs: Array<{ spaceId: string; guestEmail: string }> = [];
  for (const id of ids) {
    if (typeof id !== "string" || !id.includes(":")) {
      continue;
    }
    const separator = id.indexOf(":");
    const rowSpaceId = id.slice(0, separator);
    if (spaceFilter && rowSpaceId !== spaceFilter) {
      continue;
    }
    pairs.push({
      spaceId: rowSpaceId,
      guestEmail: id.slice(separator + 1),
    });
  }
  if (pairs.length === 0) {
    return [];
  }
  // Batch-read all thread keys in one MGET, then hydrate non-null rows in parallel.
  const keys = pairs.map(({ spaceId, guestEmail }) =>
    threadKey(spaceId, guestEmail),
  );
  const raws = await mgetThreadRecords(keys);
  const hydrated = await Promise.all(
    pairs.map(({ guestEmail }, index) => {
      const raw = raws[index];
      const normalizedGuest = normalizeEmail(guestEmail);
      if (!raw || !normalizedGuest) {
        return null;
      }
      return repair
        ? hydrateThreadRecord(raw, normalizedGuest)
        : snapshotThreadRecord(raw, normalizedGuest);
    }),
  );
  return hydrated.filter((record): record is ReservationRequestRecord =>
    Boolean(record),
  );
}

/** Drop in-progress date/contact widgets; keep summary/history rows. */
function clearInteractiveBookingWidgets(
  messages: PersistedChatMessage[],
): PersistedChatMessage[] {
  return messages.map((row) =>
    row.showContactForm || row.showDatePicker
      ? {
          ...row,
          showContactForm: undefined,
          showDatePicker: undefined,
        }
      : row,
  );
}

async function addInboxId(adminEmail: string, id: string): Promise<void> {
  await addInboxIdToKey(inboxKey(adminEmail), id);
}

/** Owner + guest inbox tip bumps in parallel (mark-read / new activity). */
async function bumpGuestAndOwnerInboxes(
  adminEmail: string,
  guestEmail: string,
  id: string,
): Promise<void> {
  await Promise.all([
    addInboxId(adminEmail, id),
    rememberGuestThread(guestEmail, id),
  ]);
}

async function rememberGuestThread(
  guestEmail: string,
  id: string,
): Promise<void> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized || !id.trim()) {
    return;
  }
  await addInboxIdToKey(guestInboxKey(normalized), id);
  const raw = await getRedis().get<ReservationRequestRecord | null>(
    threadKey(id.slice(0, id.indexOf(":")), normalized),
  );
  const record = snapshotThreadRecord(raw, normalized) ?? normalizeRecord(raw);
  if (record) {
    await indexGuestThreadRecord(record);
    return;
  }
  await getRedis().sadd(guestThreadsKey(normalized), id);
}

async function forgetGuestThread(
  guestEmail: string,
  id: string,
): Promise<void> {
  const normalized = normalizeEmail(guestEmail);
  if (!normalized || !id.trim()) {
    return;
  }
  await Promise.all([
    getRedis().srem(guestThreadsKey(normalized), id),
    getRedis().zrem(guestThreadsZKey(normalized), id),
  ]);
}

async function bumpReservationListRevisions(
  guestEmail: string,
  adminEmail: string,
): Promise<void> {
  const redis = getRedis();
  const guest = normalizeEmail(guestEmail);
  const owner = normalizeEmail(adminEmail);
  await Promise.all([
    guest ? redis.incr(guestListRevKey(guest)) : Promise.resolve(),
    owner ? redis.incr(ownerListRevKey(owner)) : Promise.resolve(),
  ]);
}

async function addInboxIdToKey(key: string, id: string): Promise<void> {
  const redis = getRedis();
  const current = (await redis.get<string[] | null>(key)) ?? [];
  // Already newest — skip rewrite on mark-read / append churn.
  if (current[0] === id) {
    return;
  }
  const next = [
    id,
    ...current.filter((item) => typeof item === "string" && item !== id),
  ].slice(0, 100);
  await redis.set(key, next);
}

function sanitizeEmailTimestampMap(
  raw: unknown,
): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const email = normalizeEmail(k);
    if (email && typeof v === "string" && v.trim()) {
      out[email] = v.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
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
  const operatorSeenAtByEmail = sanitizeEmailTimestampMap(
    raw.operatorSeenAtByEmail,
  );
  const operatorLastReadAtByEmail = sanitizeEmailTimestampMap(
    raw.operatorLastReadAtByEmail,
  );
  const normalized: ReservationRequestRecord = {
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
    ...(operatorSeenAtByEmail ? { operatorSeenAtByEmail } : {}),
    ...(operatorLastReadAtByEmail ? { operatorLastReadAtByEmail } : {}),
    guestLastReadAt:
      typeof raw.guestLastReadAt === "string" && raw.guestLastReadAt
        ? raw.guestLastReadAt
        : null,
    ownerDecision: parseOwnerDecision(raw.ownerDecision),
    ...(raw.adminRegistered === true ? { adminRegistered: true } : {}),
    ...(typeof raw.adminRegisteredByEmail === "string" &&
    raw.adminRegisteredByEmail.trim()
      ? {
          adminRegisteredByEmail: normalizeEmail(raw.adminRegisteredByEmail),
        }
      : {}),
    ...(typeof raw.rsvClubReservationId === "string" &&
    raw.rsvClubReservationId.trim()
      ? { rsvClubReservationId: raw.rsvClubReservationId.trim() }
      : {}),
    thread: serializeReservationChatThread({
      ...thread,
      ...(raw.adminRegistered === true || thread.adminRegistered
        ? { adminRegistered: true }
        : {}),
    }),
  };
  const adminRegistered = Boolean(
    normalized.adminRegistered || normalized.thread.adminRegistered,
  );
  const nickname =
    normalized.thread.applicantNickname || normalized.guestNickname || "";
  // Prefer explicit flag; legacy CT rows only had the nickname suffix while
  // still admin-registered — stamp flag in-memory so matchers stay correct.
  const catchtableRegistered =
    raw.catchtableRegistered === true ||
    thread.catchtableRegistered === true ||
    (adminRegistered && isCatchtableAdminNickname(nickname));
  if (!catchtableRegistered) {
    return normalized;
  }
  return {
    ...normalized,
    catchtableRegistered: true,
    thread: {
      ...normalized.thread,
      catchtableRegistered: true,
    },
  };
}

function parseOwnerDecision(value: unknown): ReservationOwnerDecision | null {
  if (value === "approved" || value === "rejected") {
    return value;
  }
  return null;
}
