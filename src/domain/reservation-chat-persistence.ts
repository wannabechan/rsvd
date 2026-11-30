/**
 * Reservation-chat thread persistence rules (no React/Next/DOM).
 *
 * Retention = max(60 days from last activity, open session duration).
 * Session-end detection is deferred — until then, `sessionEndedAt` stays null
 * and threads expire only after the 60-day floor.
 */

import type { ChatMessage, ChatRole } from "@/domain/reservation-chat";

/** Minimum retention window after last activity. */
export const RESERVATION_CHAT_RETENTION_DAYS = 60;

const RETENTION_MS =
  RESERVATION_CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export type PersistedChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  /** ISO timestamp */
  createdAt: string;
  showDatePicker?: boolean;
  showContactForm?: boolean;
  showReservationSummary?: boolean;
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
    messages: thread.messages.map(serializeChatMessage),
    selectedDate: thread.selectedDate,
    selectedTime: thread.selectedTime,
    selectedPartySize: thread.selectedPartySize,
    timeConfirmed: thread.timeConfirmed,
    partyConfirmed: thread.partyConfirmed,
    contactPhone: thread.contactPhone,
    contactConfirmed: thread.contactConfirmed,
    requestSubmitted: thread.requestSubmitted,
    isReservationActive: thread.isReservationActive,
  };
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
  for (const item of value.messages) {
    const message = reviveChatMessage(item);
    if (!message) {
      return null;
    }
    messages.push(message);
  }

  return {
    spaceId: value.spaceId,
    spaceName: value.spaceName,
    lastActivityAt,
    sessionEndedAt,
    messages,
    selectedDate:
      typeof value.selectedDate === "string" ? value.selectedDate : null,
    selectedTime:
      typeof value.selectedTime === "string" ? value.selectedTime : null,
    selectedPartySize:
      typeof value.selectedPartySize === "number"
        ? value.selectedPartySize
        : null,
    timeConfirmed: Boolean(value.timeConfirmed),
    partyConfirmed: Boolean(value.partyConfirmed),
    contactPhone:
      typeof value.contactPhone === "string" ? value.contactPhone : "",
    contactConfirmed: Boolean(value.contactConfirmed),
    requestSubmitted: Boolean(value.requestSubmitted),
    isReservationActive: Boolean(value.isReservationActive),
  };
}

/**
 * Keep while now < max(lastActivity + 60d, sessionEndedAt).
 *
 * Session-end is deferred: while `sessionEndedAt` is null, apply the 60-day
 * floor only. When session-end lands, set `sessionEndedAt` so retention
 * becomes the longer of the two windows.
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
  return {
    id: message.id,
    role: message.role,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
    showDatePicker: message.showDatePicker,
    showContactForm: message.showContactForm,
    showReservationSummary: message.showReservationSummary,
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
  const createdAt = parseIsoDate(value.createdAt);
  if (!createdAt) {
    return null;
  }
  return {
    id: value.id,
    role: value.role,
    text: value.text,
    createdAt,
    showDatePicker: value.showDatePicker ? true : undefined,
    showContactForm: value.showContactForm ? true : undefined,
    showReservationSummary: value.showReservationSummary ? true : undefined,
  };
}

function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
