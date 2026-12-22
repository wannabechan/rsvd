/**
 * Reservation-day reminder SMS (guest only), sent by the daily cron.
 * A missing or non-Korean mobile is skipped; each reservation is texted at
 * most once per date even if the cron fires twice.
 * Catchtable-analyze bookings skip this notice (same as register/cancel SMS).
 */

import {
  guestReservationReminderSms,
  reservationSmsPhoneOrNull,
  RESERVATION_REMINDER_SMS_TITLE,
  seoulDateKey,
  shouldSendReservationDayReminderSms,
} from "@/domain/reservation-sms";
import { isNhnSmsConfigured, sendNhnSmsText } from "@/lib/nhn-sms";
import { savedProfilePhone } from "@/lib/reservation-completion-sms";
import { listApprovedReservationsOnDate } from "@/lib/reservation-request-store";
import { getRedis } from "@/lib/redis";

const LMS_TITLE_REMINDER = "rsvd. 예약 알람";
const SENT_MARK_PREFIX = "rsvd:rr:day-sms:";
const SENT_MARK_TTL_SECONDS = 3 * 24 * 60 * 60;

export type ReservationReminderRunResult = {
  dateKey: string;
  total: number;
  sent: number;
  skippedNoPhone: number;
  skippedAlreadySent: number;
  skippedCatchtable: number;
  failed: number;
};

export async function sendTodayReservationReminders(
  now: Date = new Date(),
): Promise<ReservationReminderRunResult> {
  const dateKey = seoulDateKey(now);
  const result: ReservationReminderRunResult = {
    dateKey,
    total: 0,
    sent: 0,
    skippedNoPhone: 0,
    skippedAlreadySent: 0,
    skippedCatchtable: 0,
    failed: 0,
  };
  if (!isNhnSmsConfigured()) {
    console.info("[rsvd] reservation reminder SMS not configured");
    return result;
  }

  const reservations = await listApprovedReservationsOnDate(dateKey);
  result.total = reservations.length;
  const redis = getRedis();

  for (const reservation of reservations) {
    if (
      !shouldSendReservationDayReminderSms({
        catchtableRegistered: reservation.catchtableRegistered,
      })
    ) {
      result.skippedCatchtable += 1;
      continue;
    }
    const phone =
      (await savedProfilePhone(reservation.guestEmail)) ??
      reservationSmsPhoneOrNull(reservation.guestContactPhone);
    if (!phone) {
      result.skippedNoPhone += 1;
      continue;
    }

    const markKey = `${SENT_MARK_PREFIX}${dateKey}:${reservation.id}:${reservation.time}`;
    const claimed = await redis.set(markKey, new Date().toISOString(), {
      nx: true,
      ex: SENT_MARK_TTL_SECONDS,
    });
    if (!claimed) {
      result.skippedAlreadySent += 1;
      continue;
    }

    try {
      await sendNhnSmsText({
        phone,
        body: guestReservationReminderSms({
          spaceName: reservation.spaceName,
          guestNickname: reservation.guestNickname,
          dateKey: reservation.dateKey,
          time: reservation.time,
          partySize: reservation.partySize,
        }),
        title: LMS_TITLE_REMINDER,
      });
      result.sent += 1;
    } catch (error) {
      // Release the claim so a retry run can try this reservation again.
      await redis.del(markKey).catch(() => undefined);
      result.failed += 1;
      console.error("reservation reminder SMS failed", error);
    }
  }

  console.info(
    `[rsvd] ${RESERVATION_REMINDER_SMS_TITLE} ${dateKey}`,
    JSON.stringify(result),
  );
  return result;
}
