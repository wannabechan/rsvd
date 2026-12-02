/**
 * Guest↔space 단골지수 (loyalty index) v2.0.
 * Source: docs/LOYALTY_INDEX.md (단골지수 공식 정의서 v2.0, 2026-12-02).
 * Keep free of React/Next/DOM.
 *
 * score = 10.0 + Σ(V(d) × W(a)) − P
 * - V(d): visit occurrence bonus from booking lead time
 * - W(a): time decay of that visit (half-life 180 days)
 * - P: remaining cancel/no-show penalty (no time decay; recovered ≤0.1 per visit)
 */

import {
  hasGuestCancelDoneAfterMessage,
  isReservationCancelOrRejectDoneMessageId,
  isReservationCycleStartMessage,
  reservationSlotStartsAt,
} from "@/domain/reservation-chat";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import {
  findVisitReviewChoice,
  visitReviewOutcomeForChoice,
  visitReviewSlotKey,
} from "@/domain/visit-review";

/** Starting score before any visit / cancel / no-show events. */
export const LOYALTY_INDEX_BASE = 10;

/** Visit completed: V(d) = 1.0 + 0.5 × (1 − 2^(−d/7)). */
export const LOYALTY_VISIT_BASE = 1;
export const LOYALTY_VISIT_EARLY_MAX = 0.5;
export const LOYALTY_VISIT_EARLY_HALF_LIFE_DAYS = 7;

/** Visit contribution decay: W(a) = 2^(−a/180). */
export const LOYALTY_VISIT_DECAY_HALF_LIFE_DAYS = 180;

/** Guest cancel: C(h) = 0.5 × 2^(−h/24); max deduction 0.5. */
export const LOYALTY_CANCEL_MAX = 0.5;
export const LOYALTY_CANCEL_HALF_LIFE_HOURS = 24;

/** No-show addition to remaining penalty P. */
export const LOYALTY_NOSHOW_PENALTY = 1;

/** Max remaining-penalty recovery per completed visit. */
export const LOYALTY_PENALTY_RECOVERY_PER_VISIT = 0.1;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;

export type LoyaltyVisitCompletedEvent = {
  kind: "visit_completed";
  /** Days from reservation-created → scheduled visit (fractional). */
  leadDays: number;
  /** Actual visit instant (ms) used for age `a` and event ordering. */
  atMs: number;
};

export type LoyaltyGuestCancelEvent = {
  kind: "guest_cancel";
  /** Hours from cancel → scheduled visit (fractional; negative clamped to 0). */
  hoursBeforeVisit: number;
  /** Cancel instant (ms) for chronological P updates. */
  atMs: number;
};

export type LoyaltyNoShowEvent = {
  kind: "no_show";
  atMs: number;
};

/** Store-side cancel/reject — tracked but does not change the score. */
export type LoyaltyStoreCancelEvent = {
  kind: "store_cancel";
  atMs: number;
};

export type LoyaltyIndexEvent =
  | LoyaltyVisitCompletedEvent
  | LoyaltyGuestCancelEvent
  | LoyaltyNoShowEvent
  | LoyaltyStoreCancelEvent;

export type LoyaltyIndexBreakdown = {
  /** Σ V(d)×W(a) at evaluation time. */
  visitContributionSum: number;
  /** Remaining cancel/no-show penalty P (after chronological recovery). */
  remainingPenalty: number;
  /** 10 + visitContributionSum − remainingPenalty (unrounded). */
  rawScore: number;
};

/** Visit occurrence bonus V(d). Negative d holds the auto bonus (null). */
export function loyaltyVisitBonus(leadDays: number): number | null {
  if (!Number.isFinite(leadDays) || leadDays < 0) {
    return null;
  }
  return (
    LOYALTY_VISIT_BASE +
    LOYALTY_VISIT_EARLY_MAX *
      (1 - 2 ** (-leadDays / LOYALTY_VISIT_EARLY_HALF_LIFE_DAYS))
  );
}

/** Time weight W(a) on a visit’s occurrence bonus. Negative a → null (hold). */
export function loyaltyVisitTimeWeight(ageDays: number): number | null {
  if (!Number.isFinite(ageDays) || ageDays < 0) {
    return null;
  }
  return 2 ** (-ageDays / LOYALTY_VISIT_DECAY_HALF_LIFE_DAYS);
}

/** Guest-cancel penalty magnitude C(h) added to P (positive). */
export function loyaltyCancelPenalty(hoursBeforeVisit: number): number {
  const h = Number.isFinite(hoursBeforeVisit)
    ? Math.max(0, hoursBeforeVisit)
    : 0;
  return LOYALTY_CANCEL_MAX * 2 ** (-h / LOYALTY_CANCEL_HALF_LIFE_HOURS);
}

function eventAtMs(event: LoyaltyIndexEvent): number {
  return event.atMs;
}

/**
 * Chronological P updates + time-weighted visit sum at `now`.
 * Does not round; display rounding is separate.
 */
export function computeLoyaltyIndexBreakdown(
  events: readonly LoyaltyIndexEvent[],
  now: Date = new Date(),
  base: number = LOYALTY_INDEX_BASE,
): LoyaltyIndexBreakdown {
  const nowMs = now.getTime();
  const ordered = [...events].sort((a, b) => eventAtMs(a) - eventAtMs(b));

  let remainingPenalty = 0;
  const visits: Array<{ bonus: number; atMs: number }> = [];

  for (const event of ordered) {
    if (event.kind === "guest_cancel") {
      remainingPenalty += loyaltyCancelPenalty(event.hoursBeforeVisit);
      continue;
    }
    if (event.kind === "no_show") {
      remainingPenalty += LOYALTY_NOSHOW_PENALTY;
      continue;
    }
    if (event.kind === "store_cancel") {
      continue;
    }
    // visit_completed: recover from P first, then record occurrence bonus.
    const bonus = loyaltyVisitBonus(event.leadDays);
    remainingPenalty = Math.max(
      0,
      remainingPenalty - LOYALTY_PENALTY_RECOVERY_PER_VISIT,
    );
    if (bonus != null) {
      visits.push({ bonus, atMs: event.atMs });
    }
  }

  let visitContributionSum = 0;
  for (const visit of visits) {
    const ageDays = (nowMs - visit.atMs) / MS_PER_DAY;
    const weight = loyaltyVisitTimeWeight(ageDays);
    if (weight == null) {
      continue;
    }
    visitContributionSum += visit.bonus * weight;
  }

  return {
    visitContributionSum,
    remainingPenalty,
    rawScore: base + visitContributionSum - remainingPenalty,
  };
}

/** Raw score from events (no display rounding). */
export function computeLoyaltyIndexRaw(
  events: readonly LoyaltyIndexEvent[],
  now: Date = new Date(),
  base: number = LOYALTY_INDEX_BASE,
): number {
  return computeLoyaltyIndexBreakdown(events, now, base).rawScore;
}

/** Half-up to one decimal place for UI (e.g. 11.25 → "11.3"). */
export function formatLoyaltyIndexDisplay(value: number): string {
  if (!Number.isFinite(value)) {
    return LOYALTY_INDEX_BASE.toFixed(1);
  }
  const rounded = Math.round(value * 10) / 10;
  return rounded.toFixed(1);
}

export function computeLoyaltyIndexDisplay(
  events: readonly LoyaltyIndexEvent[],
  now: Date = new Date(),
  base: number = LOYALTY_INDEX_BASE,
): string {
  return formatLoyaltyIndexDisplay(computeLoyaltyIndexRaw(events, now, base));
}

type ThreadMessage = {
  id: string;
  createdAt: string;
  showReservationSummary?: boolean;
  showReservationConfirmedSummary?: boolean;
  reservationSummary?: {
    dateKey: string;
    time: string;
  };
};

function parseMessageTimeMs(createdAt: string): number | null {
  const ms = Date.parse(createdAt);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Reservation-created instant for lead-time `d`: prefer request-sent, then
 * guest summary card, else the confirmed card itself.
 */
function reservationCreatedAtMsForConfirmed(
  messages: readonly ThreadMessage[],
  confirmedIndex: number,
): number | null {
  for (let index = confirmedIndex - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (isReservationCancelOrRejectDoneMessageId(message.id)) {
      break;
    }
    if (
      typeof message.id === "string" &&
      message.id.startsWith("reservation-sent-")
    ) {
      return parseMessageTimeMs(message.createdAt);
    }
    if (message.showReservationSummary) {
      return parseMessageTimeMs(message.createdAt);
    }
    if (isReservationCycleStartMessage(message)) {
      continue;
    }
  }
  return parseMessageTimeMs(messages[confirmedIndex]!.createdAt);
}

function findOutcomeAfterConfirmed(
  messages: readonly ThreadMessage[],
  confirmedIndex: number,
):
  | { kind: "guest_cancel"; atMs: number }
  | { kind: "store_cancel"; atMs: number }
  | { kind: "none" } {
  let nextCycleStart = messages.length;
  for (let cursor = confirmedIndex + 1; cursor < messages.length; cursor += 1) {
    if (isReservationCycleStartMessage(messages[cursor]!)) {
      nextCycleStart = cursor;
      break;
    }
  }
  for (let cursor = confirmedIndex + 1; cursor < nextCycleStart; cursor += 1) {
    const id = messages[cursor]!.id;
    const atMs = parseMessageTimeMs(messages[cursor]!.createdAt);
    if (atMs == null) {
      continue;
    }
    if (id.startsWith("guest-cancel-done-")) {
      return { kind: "guest_cancel", atMs };
    }
    if (id.startsWith("owner-reject-done-")) {
      return { kind: "store_cancel", atMs };
    }
  }
  return { kind: "none" };
}

/**
 * Derive loyalty events for one guest↔space thread.
 *
 * Visit completion (current, intentional): confirmed card, not cancelled /
 * store-rejected, and scheduled slot start ≤ now. Richer visit-confirm
 * logic is deferred. Slot start is used as the actual-visit instant for `a`.
 *
 * No-show: only from the owner's explicit 방문 평가 choice ("노쇼 -_-");
 * 역시 단골 최고! / 그럭저럭... count as completed (same as the default).
 */
export function listLoyaltyIndexEventsFromRecord(
  record: Pick<ReservationRequestRecord, "thread" | "ownerDecision">,
  now: Date = new Date(),
): LoyaltyIndexEvent[] {
  const messages = (record.thread.messages ?? []) as ThreadMessage[];
  const nowMs = now.getTime();
  const events: LoyaltyIndexEvent[] = [];

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]!;
    if (!message.showReservationConfirmedSummary || !message.reservationSummary) {
      continue;
    }
    const summary = message.reservationSummary;
    const visitAt = reservationSlotStartsAt(summary.dateKey, summary.time);
    if (!visitAt) {
      continue;
    }
    const visitMs = visitAt.getTime();
    const createdMs = reservationCreatedAtMsForConfirmed(messages, index);
    const outcome = findOutcomeAfterConfirmed(messages, index);

    if (outcome.kind === "guest_cancel") {
      const hoursBeforeVisit = (visitMs - outcome.atMs) / MS_PER_HOUR;
      events.push({
        kind: "guest_cancel",
        hoursBeforeVisit,
        atMs: outcome.atMs,
      });
      continue;
    }
    if (outcome.kind === "store_cancel") {
      events.push({ kind: "store_cancel", atMs: outcome.atMs });
      continue;
    }
    if (hasGuestCancelDoneAfterMessage(message.id, messages)) {
      continue;
    }
    // Still upcoming — confirmation alone does not score or recover P.
    if (visitMs > nowMs) {
      continue;
    }
    // Owner 방문 평가: explicit no-show overrides the slot-passed default.
    // best / so_so → completed (same as the default below).
    // Saved outcome lives on the thread (guest never receives review rows).
    const slotKey = visitReviewSlotKey(summary.dateKey, summary.time);
    const reviewChoice = findVisitReviewChoice(messages, slotKey);
    const reviewOutcome =
      record.thread.visitOutcomes?.[slotKey] ??
      (reviewChoice ? visitReviewOutcomeForChoice(reviewChoice) : null);
    if (reviewOutcome === "no_show") {
      events.push({ kind: "no_show", atMs: visitMs });
      continue;
    }
    if (createdMs == null) {
      continue;
    }
    const leadDays = (visitMs - createdMs) / MS_PER_DAY;
    // Negative d: hold auto bonus (skip) until data is corrected.
    if (leadDays < 0) {
      continue;
    }
    events.push({
      kind: "visit_completed",
      leadDays,
      atMs: visitMs,
    });
  }

  return events;
}

/** Guest↔space loyalty index display string (one decimal). */
export function loyaltyIndexDisplayForRecord(
  record: Pick<ReservationRequestRecord, "thread" | "ownerDecision"> | null,
  now: Date = new Date(),
): string {
  if (!record) {
    return formatLoyaltyIndexDisplay(LOYALTY_INDEX_BASE);
  }
  return computeLoyaltyIndexDisplay(
    listLoyaltyIndexEventsFromRecord(record, now),
    now,
  );
}

/** Raw (unrounded) loyalty score for one guest↔space record. No record → base. */
export function loyaltyIndexRawForRecord(
  record: Pick<ReservationRequestRecord, "thread" | "ownerDecision"> | null | undefined,
  now: Date = new Date(),
): number {
  if (!record) {
    return LOYALTY_INDEX_BASE;
  }
  return computeLoyaltyIndexRaw(listLoyaltyIndexEventsFromRecord(record, now), now);
}

/**
 * Rank (1-based) among 단골들 by raw loyalty score:
 * 1 + count of strictly higher scores. Equal scores share the same rank.
 */
export function computeLoyaltyRankFromRawScores(
  rawScores: readonly number[],
  viewerRawScore: number,
): number {
  const viewer = Number.isFinite(viewerRawScore)
    ? viewerRawScore
    : LOYALTY_INDEX_BASE;
  let rank = 1;
  for (const score of rawScores) {
    if (Number.isFinite(score) && score > viewer) {
      rank += 1;
    }
  }
  return rank;
}
