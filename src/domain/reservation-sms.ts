/**
 * Reservation notice SMS copy.
 * Keep free of React/Next/DOM.
 */

import { isValidPhone, normalizePhone } from "./auth.ts";
import { toSeoulDateKey } from "./reservation-availability.ts";

export const RESERVATION_COMPLETED_SMS_TITLE = "[rsvd. 예약 완료 안내]";

export const RESERVATION_CANCELLED_SMS_TITLE = "[rsvd. 예약 취소 안내]";

export const RESERVATION_REMINDER_SMS_TITLE = "[rsvd. 예약 알람]";

/**
 * Day-of RSVD reminder SMS. Catchtable-analyze bookings skip this notice
 * the same way they skip register/cancel SMS.
 */
export function shouldSendReservationDayReminderSms(input: {
  catchtableRegistered?: boolean;
}): boolean {
  return input.catchtableRegistered !== true;
}

/** `yyyy-mm-dd` calendar date in Asia/Seoul for the given instant. */
export function seoulDateKey(now: Date = new Date()): string {
  return toSeoulDateKey(now);
}

const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** Digits of a saved Korean mobile, or null when it should not be texted. */
export function reservationSmsPhoneOrNull(
  phone: string | null | undefined,
): string | null {
  if (!phone || !isValidPhone(phone)) {
    return null;
  }
  return normalizePhone(phone);
}

/** `mm/dd (요일), hh:mm` from a calendar date key and a slot time. */
export function formatReservationSmsSchedule(
  dateKey: string | null | undefined,
  time: string | null | undefined,
): string {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey ?? "").trim());
  const hhmm = /^(\d{2}:\d{2})/.exec((time ?? "").trim())?.[1] ?? "";
  if (!dateMatch) {
    return hhmm || "미정";
  }
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const weekday = WEEKDAY_LABELS[new Date(year, month - 1, day).getDay()] ?? "";
  const dateLabel = `${dateMatch[2]}/${dateMatch[3]} (${weekday})`;
  return hhmm ? `${dateLabel}, ${hhmm}` : dateLabel;
}

function reservationSmsFooter(): string {
  return "내가 애정하는 단골 예약 rsvd.at";
}

function reservationSmsFacts(input: {
  /** First line label, e.g. 예약완료 / 취소예약. */
  headline: string;
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): string {
  const spaceName = input.spaceName.trim() || "매장";
  const nickname = input.guestNickname.trim() || "회원";
  const party = Math.max(0, Math.floor(Number(input.partySize) || 0));
  return [
    `- ${input.headline}: ${spaceName}`,
    `- 예약자: ${nickname}`,
    `- 날짜: ${formatReservationSmsSchedule(input.dateKey, input.time)}`,
    `- 인원: ${party} 명`,
  ].join("\n");
}

/** SMS to the guest when the owner confirms the reservation. */
export function guestReservationCompletedSms(input: {
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): string {
  const spaceName = input.spaceName.trim() || "매장";
  return [
    `${RESERVATION_COMPLETED_SMS_TITLE} 안녕하세요. 애정하는 단골집 ${spaceName} 예약이 완료되었습니다. 즐거운 시간 보내세요. 고맙습니다!`,
    "",
    reservationSmsFacts({ ...input, headline: "예약완료", spaceName }),
    "",
    reservationSmsFooter(),
  ].join("\n");
}

/** SMS to the store owner when a reservation is confirmed. */
export function ownerReservationCompletedSms(input: {
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): string {
  const spaceName = input.spaceName.trim() || "매장";
  const nickname = input.guestNickname.trim() || "회원";
  return [
    `${RESERVATION_COMPLETED_SMS_TITLE} 안녕하세요. 단골손님 ${nickname} 님의 ${spaceName} 새 예약이 추가되었습니다. 친절한 환대 부탁드립니다!`,
    "",
    reservationSmsFacts({
      ...input,
      headline: "예약완료",
      spaceName,
      guestNickname: nickname,
    }),
    "",
    reservationSmsFooter(),
  ].join("\n");
}

/** Reservation-day morning reminder, guest only. */
export function guestReservationReminderSms(input: {
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): string {
  const spaceName = input.spaceName.trim() || "매장";
  return [
    `${RESERVATION_REMINDER_SMS_TITLE} 안녕하세요. 오늘은 ${spaceName} 예약이 있는 날입니다. 조심히 오십시오. 감사합니다!`,
    "",
    reservationSmsFacts({ ...input, headline: "예약완료", spaceName }),
    "",
    reservationSmsFooter(),
  ].join("\n");
}

/** SMS to the guest when a reservation cancel is confirmed. */
export function guestReservationCancelledSms(input: {
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): string {
  const spaceName = input.spaceName.trim() || "매장";
  return [
    `${RESERVATION_CANCELLED_SMS_TITLE} 안녕하세요. ${spaceName} 예약이 취소되었습니다. 취소 내용 확인하시어 이용에 착오 없으시길 바랍니다.`,
    "",
    reservationSmsFacts({ ...input, headline: "취소예약", spaceName }),
    "",
    reservationSmsFooter(),
  ].join("\n");
}

/** SMS to the store owner when a reservation cancel is confirmed. */
export function ownerReservationCancelledSms(input: {
  spaceName: string;
  guestNickname: string;
  dateKey: string | null | undefined;
  time: string | null | undefined;
  partySize: number | null | undefined;
}): string {
  const spaceName = input.spaceName.trim() || "매장";
  const nickname = input.guestNickname.trim() || "회원";
  return [
    `${RESERVATION_CANCELLED_SMS_TITLE} 안녕하세요. ${nickname} 님의 ${spaceName} 예약이 취소되었습니다. 취소 내용 확인하시어 영업 준비에 착오 없으시길 바랍니다.`,
    "",
    reservationSmsFacts({
      ...input,
      headline: "취소예약",
      spaceName,
      guestNickname: nickname,
    }),
    "",
    reservationSmsFooter(),
  ].join("\n");
}
