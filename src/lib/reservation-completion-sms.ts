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
import { listActiveSupervisorEmailsForSpace } from "@/lib/store-staff";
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

type ReservationNoticeInput = {
  spaceId?: string;
  guestEmail: string;
  ownerEmail: string;
  /** Number saved on the reservation itself, used when the profile has none. */
  guestContactPhone?: string | null;
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
};

type ReservationSmsFacts = {
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
};

async function sendReservationDualNotices(
  input: ReservationNoticeInput,
  config: {
    title: string;
    guestBody: (facts: ReservationSmsFacts) => string;
    ownerBody: (facts: ReservationSmsFacts) => string;
  },
): Promise<void> {
  const facts: ReservationSmsFacts = {
    spaceName: input.spaceName,
    guestNickname: input.guestNickname,
    dateKey: input.dateKey,
    time: input.time,
    partySize: input.partySize,
  };
  const supervisorEmails = input.spaceId
    ? await listActiveSupervisorEmailsForSpace(input.spaceId)
    : [];
  const [guestProfilePhone, ownerPhone, supervisorPhones] = await Promise.all([
    savedProfilePhone(input.guestEmail),
    savedProfilePhone(input.ownerEmail),
    Promise.all(supervisorEmails.map((email) => savedProfilePhone(email))),
  ]);
  const guestPhone =
    guestProfilePhone ?? reservationSmsPhoneOrNull(input.guestContactPhone);

  const storePhones = new Set<string>();
  if (ownerPhone) {
    storePhones.add(ownerPhone);
  }
  for (const phone of supervisorPhones) {
    if (phone) {
      storePhones.add(phone);
    }
  }

  const ownerBody = config.ownerBody(facts);
  const storeDeliveries =
    storePhones.size > 0
      ? [...storePhones].map((phone) =>
          deliverReservationSms({
            phone,
            body: ownerBody,
            title: config.title,
            who: "owner",
          }),
        )
      : [
          deliverReservationSms({
            phone: null,
            body: ownerBody,
            title: config.title,
            who: "owner",
          }),
        ];

  await Promise.all([
    deliverReservationSms({
      phone: guestPhone,
      body: config.guestBody(facts),
      title: config.title,
      who: "guest",
    }),
    ...storeDeliveries,
  ]);
}

export async function sendReservationCompletedNotices(
  input: ReservationNoticeInput,
): Promise<void> {
  await sendReservationDualNotices(input, {
    title: LMS_TITLE_COMPLETED,
    guestBody: guestReservationCompletedSms,
    ownerBody: ownerReservationCompletedSms,
  });
}

/** Reservation cancel confirmed — text the guest and the store owner. */
export async function sendReservationCancelledNotices(
  input: ReservationNoticeInput,
): Promise<void> {
  await sendReservationDualNotices(input, {
    title: LMS_TITLE_CANCELLED,
    guestBody: guestReservationCancelledSms,
    ownerBody: ownerReservationCancelledSms,
  });
}
