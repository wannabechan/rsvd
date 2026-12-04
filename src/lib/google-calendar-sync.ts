/**
 * Bulk 구글캘린더 sync for an owner account: add every already-approved
 * future reservation when a calendar is linked, remove them when it is
 * unlinked or replaced. Per-reservation sync lives in `google-calendar.ts`.
 */

import { reservationSlotStartsAt } from "@/domain/reservation-chat";
import {
  deleteReservationEvent,
  isGoogleCalendarConfigured,
  upsertReservationEvent,
  type ReservationCalendarEventInput,
} from "@/lib/google-calendar";
import { listOwnerReservationRequests } from "@/lib/reservation-request-store";

/** Safety cap so one link/unlink cannot run away on a huge backlog. */
const MAX_BULK_EVENTS = 300;
/** Modest concurrency keeps bulk sync fast without tripping Calendar API burst limits. */
const BULK_CONCURRENCY = 5;

async function runInBatches<T>(
  items: readonly T[],
  batchSize: number,
  worker: (item: T) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    await Promise.all(items.slice(i, i + batchSize).map((item) => worker(item)));
  }
}

async function listUpcomingApprovedReservations(
  adminEmail: string,
): Promise<ReservationCalendarEventInput[]> {
  const records = await listOwnerReservationRequests(adminEmail);
  const nowMs = Date.now();
  const upcoming: ReservationCalendarEventInput[] = [];
  for (const record of records) {
    const decision = record.ownerDecision ?? record.thread.ownerDecision;
    if (decision !== "approved") {
      continue;
    }
    const dateKey = (record.thread.selectedDate ?? "").trim();
    const time = (record.thread.selectedTime ?? "").trim();
    const startsAt = reservationSlotStartsAt(dateKey, time);
    if (!startsAt || startsAt.getTime() <= nowMs) {
      continue;
    }
    upcoming.push({
      recordId: record.id,
      spaceName: record.spaceName,
      guestNickname: record.thread.applicantNickname || record.guestNickname,
      dateKey,
      time,
      partySize: record.thread.selectedPartySize,
    });
    if (upcoming.length >= MAX_BULK_EVENTS) {
      break;
    }
  }
  return upcoming;
}

/** Linked → put all upcoming approved reservations on the calendar. */
export async function backfillUpcomingReservationsToCalendar(
  adminEmail: string,
  calendarId: string,
): Promise<void> {
  if (!isGoogleCalendarConfigured()) {
    return;
  }
  const upcoming = await listUpcomingApprovedReservations(adminEmail);
  await runInBatches(upcoming, BULK_CONCURRENCY, (reservation) =>
    upsertReservationEvent(calendarId, reservation),
  );
}

/** Unlinked/replaced → take rsvd's upcoming events off that calendar. */
export async function removeUpcomingReservationsFromCalendar(
  adminEmail: string,
  calendarId: string,
): Promise<void> {
  if (!isGoogleCalendarConfigured()) {
    return;
  }
  const upcoming = await listUpcomingApprovedReservations(adminEmail);
  await runInBatches(upcoming, BULK_CONCURRENCY, (reservation) =>
    deleteReservationEvent(calendarId, reservation),
  );
}
