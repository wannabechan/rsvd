/**
 * Reservation-completed SMS to the guest and the store owner.
 * A missing or non-Korean mobile is skipped; a send failure never
 * rolls back the reservation.
 */

import {
  guestReservationCancelledSms,
  guestReservationCompletedSms,
  ownerReservationCancelledSms,
  ownerReservationCompletedSms,
  reservationSmsPhoneOrNull,
} from "@/domain/reservation-sms";
import { isNhnSmsConfigured, sendNhnSmsText } from "@/lib/nhn-sms";
import { getUserProfile, isUserStoreConfigured } from "@/lib/user-store";

const LMS_TITLE_COMPLETED = "rsvd. 예약 완료 안내";
const LMS_TITLE_CANCELLED = "rsvd. 예약 취소 안내";

export async function savedProfilePhone(email: string): Promise<string | null> {
  if (!email || !isUserStoreConfigured()) {
    return null;
  }
  try {
    const profile = await getUserProfile(email);
    return reservationSmsPhoneOrNull(profile.phone);
  } catch (error) {
    console.error("reservation SMS profile phone lookup failed", error);
    return null;
  }
}

async function deliverReservationSms(input: {
  phone: string | null;
  body: string;
  title: string;
  who: "guest" | "owner";
}): Promise<void> {
  if (!input.phone) {
    console.info(`[rsvd] reservation SMS skipped (${input.who}): no Korean mobile`);
    return;
  }
  if (!isNhnSmsConfigured()) {
    console.info(
      `[rsvd] reservation SMS not configured (${input.who}, ${input.phone})`,
    );
    return;
  }
  try {
    await sendNhnSmsText({
      phone: input.phone,
      body: input.body,
      title: input.title,
    });
  } catch (error) {
    console.error(`reservation SMS failed (${input.who})`, error);
  }
}

export async function sendReservationCompletedNotices(input: {
  guestEmail: string;
  ownerEmail: string;
  /** Number saved on the reservation itself, used when the profile has none. */
  guestContactPhone?: string | null;
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): Promise<void> {
  const facts = {
    spaceName: input.spaceName,
    guestNickname: input.guestNickname,
    dateKey: input.dateKey,
    time: input.time,
    partySize: input.partySize,
  };
  const [guestProfilePhone, ownerPhone] = await Promise.all([
    savedProfilePhone(input.guestEmail),
    savedProfilePhone(input.ownerEmail),
  ]);
  const guestPhone =
    guestProfilePhone ?? reservationSmsPhoneOrNull(input.guestContactPhone);

  await Promise.all([
    deliverReservationSms({
      phone: guestPhone,
      body: guestReservationCompletedSms(facts),
      title: LMS_TITLE_COMPLETED,
      who: "guest",
    }),
    deliverReservationSms({
      phone: ownerPhone,
      body: ownerReservationCompletedSms(facts),
      title: LMS_TITLE_COMPLETED,
      who: "owner",
    }),
  ]);
}

/** Reservation cancel confirmed — text the guest and the store owner. */
export async function sendReservationCancelledNotices(input: {
  guestEmail: string;
  ownerEmail: string;
  /** Number saved on the reservation itself, used when the profile has none. */
  guestContactPhone?: string | null;
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): Promise<void> {
  const facts = {
    spaceName: input.spaceName,
    guestNickname: input.guestNickname,
    dateKey: input.dateKey,
    time: input.time,
    partySize: input.partySize,
  };
  const [guestProfilePhone, ownerPhone] = await Promise.all([
    savedProfilePhone(input.guestEmail),
    savedProfilePhone(input.ownerEmail),
  ]);
  const guestPhone =
    guestProfilePhone ?? reservationSmsPhoneOrNull(input.guestContactPhone);

  await Promise.all([
    deliverReservationSms({
      phone: guestPhone,
      body: guestReservationCancelledSms(facts),
      title: LMS_TITLE_CANCELLED,
      who: "guest",
    }),
    deliverReservationSms({
      phone: ownerPhone,
      body: ownerReservationCancelledSms(facts),
      title: LMS_TITLE_CANCELLED,
      who: "owner",
    }),
  ]);
}
