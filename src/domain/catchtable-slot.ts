/**
 * Catchtable create-slot gate (capacity → non-lead Club close → lead soft exception).
 * Keep free of React/Next/DOM.
 */

import {
  catchtableLeadDaysEarlyBy,
  catchtableSlotBlockReasonLabel,
  formatCatchtableLeadDayExceptionPrompt,
  isCatchtableDraftComplete,
  type CatchtableReservationDraft,
  type CatchtableSlotBlockReason,
} from "./catchtable-message.ts";
import {
  bookingWindowRange,
  isBookableStartTimeTooSoon,
  listBookableTimeGroups,
  occupancyKey,
  parseDateKey,
  toSeoulDateKey,
  type ReservationOccupancyMap,
  type ReservationSlotClosureMap,
  type SpaceBookingRules,
} from "./reservation-availability.ts";

export type CatchtableLeadDayException = {
  prompt: string;
  earlyByDays: number;
  policyDays: number;
  /** Which policy drove the stricter lead day. */
  source: "rsvd" | "club";
};

export type CatchtableCreateGateResult = {
  ok: boolean;
  reason: CatchtableSlotBlockReason | null;
  reasonLabel: string | null;
  /** Soft block: show exception confirm instead of hard fail. */
  leadDayException: CatchtableLeadDayException | null;
};

/**
 * Ordered gate for Catchtable create (locked spec):
 * 1 parse/party/schedule · 2 RSVD capacity · 3 Club sold_out closure
 * · 4 lead days (RSVD buffer / Club typed lead) soft exception
 * · too_soon hard-fails early · “today” is always KST.
 */
export function evaluateCatchtableCreateGate(input: {
  draft: CatchtableReservationDraft;
  booking: SpaceBookingRules;
  occupancy: ReservationOccupancyMap;
  closures: ReservationSlotClosureMap;
  spaceName: string;
  /** Club space-level reservationLeadDays when known (fallback for n). */
  clubLeadDays?: number | null;
  now?: Date;
  /** When true, skip RSVD/Club lead-day soft blocks (after owner exception). */
  ignoreLeadDays?: boolean;
}): CatchtableCreateGateResult {
  const now = input.now ?? new Date();
  const todayKey = toSeoulDateKey(now);
  const todayForWindow = parseDateKey(todayKey);

  if (!isCatchtableDraftComplete(input.draft)) {
    return {
      ok: false,
      reason: "unavailable",
      reasonLabel: catchtableSlotBlockReasonLabel("unavailable"),
      leadDayException: null,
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
      leadDayException: null,
    };
  }

  const dateKey = input.draft.dateKey.trim();
  const time = input.draft.time.trim();

  if (isBookableStartTimeTooSoon(dateKey, time, now)) {
    return {
      ok: false,
      reason: "too_soon",
      reasonLabel: catchtableSlotBlockReasonLabel("too_soon"),
      leadDayException: null,
    };
  }

  const optionBare = listBookableTimeGroups(
    input.booking,
    dateKey,
    input.occupancy,
    {},
  )
    .flatMap((group) => group.times)
    .find((row) => row.time === time);
  if (!optionBare) {
    return {
      ok: false,
      reason: "unavailable",
      reasonLabel: catchtableSlotBlockReasonLabel("unavailable"),
      leadDayException: null,
    };
  }
  if (optionBare.soldOut) {
    return {
      ok: false,
      reason: "sold_out",
      reasonLabel: catchtableSlotBlockReasonLabel("sold_out"),
      leadDayException: null,
    };
  }

  const closure = input.closures[occupancyKey(dateKey, time)];
  if (closure?.reason === "sold_out") {
    return {
      ok: false,
      reason: "sold_out",
      reasonLabel: catchtableSlotBlockReasonLabel("sold_out"),
      leadDayException: null,
    };
  }

  if (!input.ignoreLeadDays) {
    const rsvdLead = Math.max(
      0,
      Math.floor(Number(input.booking.bookingBufferDays) || 0),
    );
    const rsvdEarly = catchtableLeadDaysEarlyBy(rsvdLead, dateKey, todayKey);

    // Club lead soft-exception only from typed lead_days closures (Q2 A).
    const clubLeadClosure = closure?.reason === "lead_days";
    const clubPolicyDays = clubLeadClosure
      ? Math.max(
          0,
          Math.floor(
            Number(closure.policyDays) || Number(input.clubLeadDays) || 0,
          ),
        )
      : 0;
    const clubEarly = clubLeadClosure
      ? catchtableLeadDaysEarlyBy(
          clubPolicyDays > 0 ? clubPolicyDays : 1,
          dateKey,
          todayKey,
        )
      : null;

    const day = parseDateKey(dateKey);
    const { start, end } = bookingWindowRange(input.booking, todayForWindow);
    if (day > end) {
      return {
        ok: false,
        reason: "unavailable",
        reasonLabel: catchtableSlotBlockReasonLabel("unavailable"),
        leadDayException: null,
      };
    }

    if (rsvdEarly != null || clubLeadClosure) {
      const effectiveClubPolicy =
        clubPolicyDays > 0
          ? clubPolicyDays
          : Math.max(0, Math.floor(Number(input.clubLeadDays) || 0));
      const useClub =
        clubLeadClosure &&
        (rsvdEarly == null || effectiveClubPolicy >= rsvdLead);
      const policyDays = useClub
        ? Math.max(1, effectiveClubPolicy)
        : rsvdLead;
      const earlyByDays =
        catchtableLeadDaysEarlyBy(policyDays, dateKey, todayKey) ??
        Math.max(rsvdEarly ?? 0, clubEarly ?? 0, 1);
      return {
        ok: false,
        reason: "lead_days",
        reasonLabel: catchtableSlotBlockReasonLabel("lead_days"),
        leadDayException: {
          prompt: formatCatchtableLeadDayExceptionPrompt({
            spaceName: input.spaceName,
            earlyByDays,
          }),
          earlyByDays,
          policyDays,
          source: useClub ? "club" : "rsvd",
        },
      };
    }

    if (day < start) {
      const policyDays = rsvdLead;
      const earlyByDays =
        catchtableLeadDaysEarlyBy(policyDays, dateKey, todayKey) ?? 1;
      return {
        ok: false,
        reason: "lead_days",
        reasonLabel: catchtableSlotBlockReasonLabel("lead_days"),
        leadDayException: {
          prompt: formatCatchtableLeadDayExceptionPrompt({
            spaceName: input.spaceName,
            earlyByDays,
          }),
          earlyByDays,
          policyDays,
          source: "rsvd",
        },
      };
    }
  }

  return {
    ok: true,
    reason: null,
    reasonLabel: null,
    leadDayException: null,
  };
}
