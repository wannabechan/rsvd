/**
 * Reservation-chat thread persistence rules (no React/Next/DOM).
 *
 * Retention = max(60 days from last activity, sessionEndedAt).
 * Redis applies the same rule on thread read (expired rows are deleted).
 * After owner approve, free-text messaging stays open until the reserved
 * slot start; then `sessionEndedAt` is set to that instant.
 * Message cap keeps the newest `RESERVATION_CHAT_MAX_MESSAGES` rows.
 */

import { isValidPhone, normalizePhone } from "@/domain/auth";
import {
  modernizeReservationChatMessageText,
  type ChatMessage,
  type ChatRole,
  type ReservationSummaryFields,
} from "@/domain/reservation-chat";
import type { VisitReviewOutcome } from "@/domain/visit-review";

/** Minimum retention window after last activity. */
export const RESERVATION_CHAT_RETENTION_DAYS = 60;

/** Soft cap — keep the newest N messages when over the limit. */
export const RESERVATION_CHAT_MAX_MESSAGES = 400;

/** Drop oldest rows so at most `RESERVATION_CHAT_MAX_MESSAGES` remain. */
export function trimReservationChatMessagesToCap<T>(messages: T[]): T[] {
  if (messages.length <= RESERVATION_CHAT_MAX_MESSAGES) {
    return messages;
  }
  return messages.slice(-RESERVATION_CHAT_MAX_MESSAGES);
}

const RETENTION_MS =
  RESERVATION_CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export type PersistedChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  /** ISO timestamp */
  createdAt: string;
  /** Store-side speaker role for restaurant bubbles ("owner" | "manager"). */
  restaurantSender?: "owner" | "manager";
  showDatePicker?: boolean;
  showContactForm?: boolean;
  showReservationSummary?: boolean;
  showReservationConfirmedSummary?: boolean;
  /** Frozen booking rows — kept after cancel-done clears live picker fields. */
  reservationSummary?: ReservationSummaryFields;
};

export type PersistedReservationChatThread = {
  spaceId: string;
  spaceName: string;
  /** ISO — sliding activity watermark used for the 60-day floor. */
  lastActivityAt: string;
  /**
   * ISO when the latest reservation-chat session ends.
   * Null until session-end logic lands (treat as still open).
   */
  sessionEndedAt: string | null;
  messages: PersistedChatMessage[];
  selectedDate: string | null;
  selectedTime: string | null;
  selectedPartySize: number | null;
  timeConfirmed: boolean;
  partyConfirmed: boolean;
  contactPhone: string;
  contactConfirmed: boolean;
  requestSubmitted: boolean;
  isReservationActive: boolean;
  /** Reservation applicant nickname (not the store owner). */
  applicantNickname: string;
  /** Mirrored from the request record for guest local cache / dashboard. */
  ownerDecision?: "approved" | "rejected" | null;
  /** Mirrored: admin/supervisor emergency register (chip + guest mute). */
  adminRegistered?: boolean;
  /** Mirrored: Catchtable message-analyze admin-register. */
  catchtableRegistered?: boolean;
  /**
   * Owner 방문 평가 results keyed by slot (`YYYY-MM-DDTHH:mm`). Server-owned:
   * survives rebook and stays visible to the guest's loyalty index even though
   * the review chat rows are owner-only.
   */
  visitOutcomes?: Record<string, VisitReviewOutcome>;
};

export type ReservationChatThreadState = {
  spaceId: string;
  spaceName: string;
  lastActivityAt: Date;
  sessionEndedAt: Date | null;
  messages: ChatMessage[];
  selectedDate: string | null;
  selectedTime: string | null;
  selectedPartySize: number | null;
  timeConfirmed: boolean;
  partyConfirmed: boolean;
  contactPhone: string;
  contactConfirmed: boolean;
  requestSubmitted: boolean;
  isReservationActive: boolean;
  /** Reservation applicant nickname (not the store owner). */
  applicantNickname: string;
  /** Mirrored from the request record for guest local cache / dashboard. */
  ownerDecision?: "approved" | "rejected" | null;
  /** Mirrored: admin/supervisor emergency register (chip + guest mute). */
  adminRegistered?: boolean;
  /** Mirrored: Catchtable message-analyze admin-register. */
  catchtableRegistered?: boolean;
  /**
   * Owner 방문 평가 results keyed by slot (`YYYY-MM-DDTHH:mm`). Server-owned:
   * survives rebook and stays visible to the guest's loyalty index even though
   * the review chat rows are owner-only.
   */
  visitOutcomes?: Record<string, VisitReviewOutcome>;
};

export function serializeReservationChatThread(
  thread: ReservationChatThreadState,
): PersistedReservationChatThread {
  return {
    spaceId: thread.spaceId,
    spaceName: thread.spaceName,
    lastActivityAt: thread.lastActivityAt.toISOString(),
    sessionEndedAt: thread.sessionEndedAt
      ? thread.sessionEndedAt.toISOString()
      : null,
    messages: trimReservationChatMessagesToCap(
      thread.messages.map(serializeChatMessage),
    ),
    selectedDate: thread.selectedDate,
    selectedTime: thread.selectedTime,
    selectedPartySize: thread.selectedPartySize,
    timeConfirmed: thread.timeConfirmed,
    partyConfirmed: thread.partyConfirmed,
    contactPhone: thread.contactPhone,
    contactConfirmed: thread.contactConfirmed,
    requestSubmitted: thread.requestSubmitted,
    isReservationActive: thread.isReservationActive,
    applicantNickname: thread.applicantNickname.trim().slice(0, 40),
    ownerDecision:
      thread.ownerDecision === "approved" || thread.ownerDecision === "rejected"
        ? thread.ownerDecision
        : null,
    ...(thread.adminRegistered ? { adminRegistered: true } : {}),
    ...(thread.catchtableRegistered ? { catchtableRegistered: true } : {}),
    ...(hasVisitOutcomes(thread.visitOutcomes)
      ? { visitOutcomes: thread.visitOutcomes }
      : {}),
  };
}

function hasVisitOutcomes(
  value: Record<string, VisitReviewOutcome> | undefined,
): value is Record<string, VisitReviewOutcome> {
  return Boolean(value) && Object.keys(value as object).length > 0;
}

const SLOT_KEY_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function sanitizeVisitOutcomes(
  raw: unknown,
): Record<string, VisitReviewOutcome> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const result: Record<string, VisitReviewOutcome> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      SLOT_KEY_RE.test(key) &&
      (value === "completed" || value === "no_show")
    ) {
      result[key] = value;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function reviveReservationChatThread(
  raw: unknown,
): ReservationChatThreadState | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const value = raw as Partial<PersistedReservationChatThread>;
  if (typeof value.spaceId !== "string" || !value.spaceId) {
    return null;
  }
  if (typeof value.spaceName !== "string") {
    return null;
  }
  const lastActivityAt = parseIsoDate(value.lastActivityAt);
  if (!lastActivityAt) {
    return null;
  }
  const sessionEndedAt =
    value.sessionEndedAt == null ? null : parseIsoDate(value.sessionEndedAt);
  if (value.sessionEndedAt != null && !sessionEndedAt) {
    return null;
  }
  if (!Array.isArray(value.messages)) {
    return null;
  }
  const messages: ChatMessage[] = [];
  const rawMessages = trimReservationChatMessagesToCap(value.messages);
  for (const item of rawMessages) {
    const message = reviveChatMessage(item);
    // Skip corrupt rows instead of dropping the whole thread.
    if (message) {
      messages.push(message);
    }
  }

  const selectedDate =
    typeof value.selectedDate === "string" && DATE_KEY_RE.test(value.selectedDate)
      ? value.selectedDate
      : null;
  const selectedTime =
    typeof value.selectedTime === "string" && TIME_RE.test(value.selectedTime)
      ? value.selectedTime
      : null;
  const selectedPartySize =
    typeof value.selectedPartySize === "number" &&
    Number.isFinite(value.selectedPartySize)
      ? Math.min(99, Math.max(1, Math.floor(value.selectedPartySize)))
      : null;
  const contactRaw =
    typeof value.contactPhone === "string" ? value.contactPhone : "";
  const contactPhone = isValidPhone(contactRaw)
    ? normalizePhone(contactRaw)
    : "";
  const spaceName = value.spaceName.trim().slice(0, 120);
  const applicantNickname =
    typeof value.applicantNickname === "string"
      ? value.applicantNickname.trim().slice(0, 40)
      : "";
  const visitOutcomes = sanitizeVisitOutcomes(value.visitOutcomes);
  const modernMessages = messages.map((message) => ({
    ...message,
    text: modernizeReservationChatMessageText(message.text, {
      applicantNickname,
      spaceName,
    }),
  }));

  return {
    spaceId: value.spaceId,
    spaceName,
    lastActivityAt,
    sessionEndedAt,
    messages: modernMessages,
    selectedDate,
    selectedTime,
    selectedPartySize,
    timeConfirmed: Boolean(value.timeConfirmed),
    partyConfirmed: Boolean(value.partyConfirmed),
    contactPhone,
    contactConfirmed: Boolean(value.contactConfirmed) && Boolean(contactPhone),
    requestSubmitted: Boolean(value.requestSubmitted),
    isReservationActive: Boolean(value.isReservationActive),
    applicantNickname,
    ownerDecision:
      value.ownerDecision === "approved" || value.ownerDecision === "rejected"
        ? value.ownerDecision
        : null,
    ...(value.adminRegistered === true ? { adminRegistered: true } : {}),
    ...(value.catchtableRegistered === true
      ? { catchtableRegistered: true }
      : {}),
    ...(visitOutcomes ? { visitOutcomes } : {}),
  };
}

/**
 * Keep while now < max(lastActivity + 60d, sessionEndedAt).
 *
 * While `sessionEndedAt` is null, apply the 60-day floor only. Once the
 * reservation session ends (reserved slot start), retention becomes the
 * longer of the two windows.
 */
export function isReservationChatThreadExpired(
  thread: Pick<ReservationChatThreadState, "lastActivityAt" | "sessionEndedAt">,
  now: Date = new Date(),
): boolean {
  const retentionDeadline = thread.lastActivityAt.getTime() + RETENTION_MS;
  const sessionDeadline = thread.sessionEndedAt?.getTime() ?? retentionDeadline;
  const keepUntil = Math.max(retentionDeadline, sessionDeadline);
  return now.getTime() >= keepUntil;
}

function serializeChatMessage(message: ChatMessage): PersistedChatMessage {
  const reservationSummary = sanitizeReservationSummaryFields(
    message.reservationSummary,
  );
  return {
    id: message.id,
    role: message.role,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
    ...(message.restaurantSender
      ? { restaurantSender: message.restaurantSender }
      : {}),
    showDatePicker: message.showDatePicker,
    showContactForm: message.showContactForm,
    showReservationSummary: message.showReservationSummary,
    showReservationConfirmedSummary: message.showReservationConfirmedSummary,
    ...(reservationSummary ? { reservationSummary } : {}),
  };
}

function reviveChatMessage(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const value = raw as Partial<PersistedChatMessage>;
  if (typeof value.id !== "string" || !value.id) {
    return null;
  }
  if (value.role !== "system" && value.role !== "restaurant" && value.role !== "guest") {
    return null;
  }
  if (typeof value.text !== "string") {
    return null;
  }
  // Bound per-message payload from untrusted localStorage.
  if (value.id.length > 80 || value.text.length > 4000) {
    return null;
  }
  const createdAt = parseIsoDate(value.createdAt);
  if (!createdAt) {
    return null;
  }
  const showContactForm = value.showContactForm ? true : undefined;
  const showReservationConfirmedSummary = value.showReservationConfirmedSummary
    ? true
    : undefined;
  const reservationSummary = sanitizeReservationSummaryFields(
    value.reservationSummary,
  );
  return {
    id: value.id,
    // Contact step is always the reservation applicant (legacy rows were system).
    // Confirmed summary is spoken by the store (legacy rows were system).
    role: showContactForm
      ? "guest"
      : showReservationConfirmedSummary
        ? "restaurant"
        : value.role,
    text: value.text,
    createdAt,
    ...(value.restaurantSender === "owner" || value.restaurantSender === "manager"
      ? { restaurantSender: value.restaurantSender }
      : {}),
    showDatePicker: value.showDatePicker ? true : undefined,
    showContactForm,
    showReservationSummary: value.showReservationSummary ? true : undefined,
    showReservationConfirmedSummary,
    ...(reservationSummary ? { reservationSummary } : {}),
  };
}

function sanitizeReservationSummaryFields(
  raw: unknown,
): ReservationSummaryFields | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const value = raw as Partial<ReservationSummaryFields>;
  const spaceName =
    typeof value.spaceName === "string" ? value.spaceName.trim().slice(0, 80) : "";
  const dateKey =
    typeof value.dateKey === "string" ? value.dateKey.trim() : "";
  const time = typeof value.time === "string" ? value.time.trim() : "";
  const nickname =
    typeof value.nickname === "string" ? value.nickname.trim().slice(0, 40) : "";
  const contactPhone =
    typeof value.contactPhone === "string"
      ? value.contactPhone.trim().slice(0, 40)
      : "";
  const partySize =
    typeof value.partySize === "number" && Number.isFinite(value.partySize)
      ? Math.floor(value.partySize)
      : NaN;
  if (
    !spaceName ||
    !DATE_KEY_RE.test(dateKey) ||
    !TIME_RE.test(time) ||
    !Number.isFinite(partySize) ||
    partySize < 1 ||
    partySize > 99
  ) {
    return undefined;
  }
  return {
    spaceName,
    dateKey,
    time,
    partySize,
    nickname: nickname || "회원",
    contactPhone,
  };
}

function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
