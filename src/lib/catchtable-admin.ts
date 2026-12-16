/**
 * Catchtable admin-assist: slot checks + cancel-candidate lookup.
 */

import {
  catchtableSlotBlockReasonLabel,
  formatCatchtableGuestNickname,
  isCatchtableAdminNickname,
  isCatchtableDraftComplete,
  type CatchtableReservationDraft,
  type CatchtableSlotBlockReason,
} from "@/domain/catchtable-message";
import {
  buildAdminGuestEmail,
  identityFromAdminGuestInput,
} from "@/domain/admin-reservation-register";
import { formatPhoneDisplay, normalizeEmail, normalizePhone } from "@/domain/auth";
import {
  isBookableStartTimeSoldOut,
  isBookableStartTimeTooSoon,
  type ReservationOccupancyMap,
  type ReservationSlotClosureMap,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import {
  isReservationMessagingOpen,
  reservationSummaryFieldsFromBooking,
  type ReservationSummaryFields,
} from "@/domain/reservation-chat";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import { listOwnerReservationRequests } from "@/lib/reservation-request-store";

export function resolveCatchtableSlotBlock(input: {
  draft: CatchtableReservationDraft;
  booking: SpaceBookingRules;
  occupancy: ReservationOccupancyMap;
  closures: ReservationSlotClosureMap;
  spaceName: string;
}): {
  ok: boolean;
  reason: CatchtableSlotBlockReason | null;
  reasonLabel: string | null;
  summary: ReservationSummaryFields | null;
  guestNickname: string;
  guestEmail: string;
  contactPhone: string;
} {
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

  if (!isCatchtableDraftComplete(input.draft)) {
    return {
      ok: false,
      reason: "unavailable",
      reasonLabel: catchtableSlotBlockReasonLabel("unavailable"),
      summary,
      guestNickname: nickname,
      guestEmail,
      contactPhone,
    };
  }

  const party = Math.floor(input.draft.partySize);
  if (
    party < input.booking.minPartySize ||
    party > input.booking.maxPartySize
  ) {
    return {
      ok: false,
      reason: "party",
      reasonLabel: catchtableSlotBlockReasonLabel("party"),
      summary,
      guestNickname: nickname,
      guestEmail,
      contactPhone,
    };
  }

  if (isBookableStartTimeTooSoon(input.draft.dateKey, input.draft.time)) {
    return {
      ok: false,
      reason: "too_soon",
      reasonLabel: catchtableSlotBlockReasonLabel("too_soon"),
      summary,
      guestNickname: nickname,
      guestEmail,
      contactPhone,
    };
  }

  if (
    isBookableStartTimeSoldOut(
      input.booking,
      input.draft.dateKey,
      input.draft.time,
      input.occupancy,
      input.closures,
    )
  ) {
    return {
      ok: false,
      reason: "sold_out",
      reasonLabel: catchtableSlotBlockReasonLabel("sold_out"),
      summary,
      guestNickname: nickname,
      guestEmail,
      contactPhone,
    };
  }

  return {
    ok: true,
    reason: null,
    reasonLabel: null,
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
    const nickname =
      record.thread.applicantNickname || record.guestNickname || "";
    if (!isCatchtableAdminNickname(nickname)) {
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
