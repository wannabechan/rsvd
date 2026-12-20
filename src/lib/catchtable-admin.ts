/**
 * Catchtable admin-assist: slot checks + cancel-candidate lookup.
 */

import {
  catchtableStoreNamesMatch,
  extractCatchtableStoreName,
  formatCatchtableGuestNickname,
  isCatchtableRegisteredReservation,
  normalizeCatchtableStoreName,
} from "@/domain/catchtable-message";
import { enrichCatchtableNoticeWithAi } from "@/lib/catchtable-message-ai";
import {
  evaluateCatchtableCreateGate,
  type CatchtableLeadDayException,
} from "@/domain/catchtable-slot";
import {
  buildAdminGuestEmail,
  identityFromAdminGuestInput,
} from "@/domain/admin-reservation-register";
import { formatPhoneDisplay, normalizeEmail, normalizePhone } from "@/domain/auth";
import {
  type ReservationOccupancyMap,
  type ReservationSlotClosureMap,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import {
  isReservationMessagingOpen,
  reservationSummaryFieldsFromBooking,
  type ReservationSummaryFields,
} from "@/domain/reservation-chat";
import type { CatchtableReservationDraft } from "@/domain/catchtable-message";
import type { CatchtableSlotBlockReason } from "@/domain/catchtable-message";
import { listOwnerReservationRequests } from "@/lib/reservation-request-store";

export type { CatchtableLeadDayException };

export type CatchtableSlotResolveResult = {
  ok: boolean;
  reason: CatchtableSlotBlockReason | null;
  reasonLabel: string | null;
  leadDayException: CatchtableLeadDayException | null;
  summary: ReservationSummaryFields | null;
  guestNickname: string;
  guestEmail: string;
  contactPhone: string;
};

/**
 * Ordered gate for Catchtable create + guest/summary fields for the confirm card.
 */
export function resolveCatchtableSlotBlock(input: {
  draft: CatchtableReservationDraft;
  booking: SpaceBookingRules;
  occupancy: ReservationOccupancyMap;
  closures: ReservationSlotClosureMap;
  spaceName: string;
  clubLeadDays?: number | null;
  now?: Date;
  ignoreLeadDays?: boolean;
}): CatchtableSlotResolveResult {
  const nickname = formatCatchtableGuestNickname(input.draft.guestName);
  const identity = identityFromAdminGuestInput({
    name: input.draft.guestName,
    phone: input.draft.contactPhone,
  });
  const guestEmail =
    identity?.guestEmail ||
    buildAdminGuestEmail(input.draft.guestName, input.draft.contactPhone);
  const contactPhone = formatPhoneDisplay(input.draft.contactPhone);
  const summary = reservationSummaryFieldsFromBooking({
    spaceName: input.spaceName,
    dateKey: input.draft.dateKey,
    time: input.draft.time,
    partySize: input.draft.partySize,
    nickname,
    contactPhone,
  });
  const gate = evaluateCatchtableCreateGate(input);
  return {
    ...gate,
    summary,
    guestNickname: nickname,
    guestEmail,
    contactPhone,
  };
}

export type CatchtableCancelMatch = {
  guestEmail: string;
  guestNickname: string;
  contactPhone: string;
  dateKey: string;
  time: string;
  partySize: number;
  spaceName: string;
  summary: ReservationSummaryFields;
};

/** Live Catchtable admin-registered rows matching space + date + time + phone. */
export async function findCatchtableCancelMatches(input: {
  spaceId: string;
  adminEmail: string;
  dateKey: string;
  time: string;
  contactPhone: string;
}): Promise<CatchtableCancelMatch[]> {
  const spaceId = input.spaceId.trim();
  const dateKey = input.dateKey.trim();
  const time = input.time.trim();
  const phone = normalizePhone(input.contactPhone);
  if (!spaceId || !dateKey || !time || !phone) {
    return [];
  }
  const records = await listOwnerReservationRequests(input.adminEmail);
  const matches: CatchtableCancelMatch[] = [];
  for (const record of records) {
    if (record.spaceId !== spaceId) {
      continue;
    }
    const adminRegistered = Boolean(
      record.adminRegistered || record.thread.adminRegistered,
    );
    if (!adminRegistered || record.ownerDecision !== "approved") {
      continue;
    }
    if (!isCatchtableRegisteredReservation(record)) {
      continue;
    }
    if (
      (record.thread.selectedDate || "").trim() !== dateKey ||
      (record.thread.selectedTime || "").trim() !== time
    ) {
      continue;
    }
    if (normalizePhone(record.thread.contactPhone || "") !== phone) {
      continue;
    }
    if (
      !isReservationMessagingOpen({
        ownerDecision: "approved",
        selectedDate: record.thread.selectedDate,
        selectedTime: record.thread.selectedTime,
        sessionEndedAt: record.thread.sessionEndedAt,
      })
    ) {
      continue;
    }
    const nickname =
      record.thread.applicantNickname || record.guestNickname || "";
    const partySize = Number(record.thread.selectedPartySize) || 0;
    const contactPhone = formatPhoneDisplay(record.thread.contactPhone || phone);
    const spaceName = record.spaceName.trim() || "매장";
    const summary = reservationSummaryFieldsFromBooking({
      spaceName,
      dateKey,
      time,
      partySize,
      nickname,
      contactPhone,
    });
    if (!summary) {
      continue;
    }
    matches.push({
      guestEmail: normalizeEmail(record.guestEmail),
      guestNickname: nickname,
      contactPhone,
      dateKey,
      time,
      partySize,
      spaceName,
      summary,
    });
  }
  return matches;
}

export type CatchtableStoreGateResult =
  | { ok: true; messageStoreName: string }
  | { ok: false; parseFailed: true }
  | {
      ok: false;
      storeMismatch: true;
      selectedStoreName: string;
      messageStoreName: string;
    };

/**
 * Rule-first store name, then AI. Missing name is parse failure;
 * a readable mismatch is a hard store-check stop.
 */
export async function resolveCatchtableStoreGate(input: {
  message: string;
  selectedStoreName: string;
  aiStoreName?: string | null;
  aiAttempted?: boolean;
}): Promise<CatchtableStoreGateResult> {
  const selectedStoreName = input.selectedStoreName.trim() || "매장";
  let messageStoreName =
    extractCatchtableStoreName(input.message) ||
    normalizeCatchtableStoreName(input.aiStoreName);
  if (!messageStoreName && !input.aiAttempted) {
    const aiNotice = await enrichCatchtableNoticeWithAi({
      message: input.message,
    });
    messageStoreName = normalizeCatchtableStoreName(aiNotice?.storeName);
  }
  if (!messageStoreName) {
    return { ok: false, parseFailed: true };
  }
  if (!catchtableStoreNamesMatch(selectedStoreName, messageStoreName)) {
    return {
      ok: false,
      storeMismatch: true,
      selectedStoreName,
      messageStoreName,
    };
  }
  return { ok: true, messageStoreName };
}
