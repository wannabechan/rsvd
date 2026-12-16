/**
 * Admin/supervisor “긴급 예약 등록” (owner-home info button).
 * Keep free of React/Next/DOM.
 */

import {
  formatPhoneDisplay,
  isValidEmail,
  isValidPhone,
  normalizeEmail,
  normalizePhone,
} from "./auth.ts";
import type { AdminUser } from "./admin-user.ts";

/** Confirm step before the register wizard. */
export const ADMIN_RESERVATION_CONFIRM_PROMPT =
  "관리자 예약 등록을 진행하시겠습니까?";
export const ADMIN_RESERVATION_CONFIRM_BUTTON = "예약진행";

/** Guest identity step (before contact). */
export const ADMIN_RESERVATION_NAME_PROMPT = "예약자 성함을 입력하세요.";
export const ADMIN_RESERVATION_NAME_SEARCH_LABEL = "사용자 검색";
export const ADMIN_RESERVATION_PHONE_PROMPT = "연락처를 입력하세요.";
export const ADMIN_RESERVATION_PHONE_PLACEHOLDER = "연락처 입력 (숫자만)";
/** Final submit after date/time/party are confirmed. */
export const ADMIN_RESERVATION_SUBMIT_BUTTON = "최종 예약 확정";
export const ADMIN_RESERVATION_SUBMITTING_LABEL = "등록 중…";

/** Chat room chip / staff-desk CTA before the usual title. */
export const ADMIN_RESERVATION_CHIP_LABEL = "관리자예약";
/** Staff desk button next to the 책임자 badge. */
export const ADMIN_RESERVATION_BUTTON_LABEL = "관리자예약";

export const ADMIN_RESERVATION_CREATE_ERROR =
  "관리자 예약을 등록하지 못했습니다.";
export const ADMIN_RESERVATION_SLOT_UNAVAILABLE =
  "선택하신 일시는 예약할 수 없습니다.";
export const ADMIN_RESERVATION_GUEST_CONFLICT =
  "해당 손님의 진행 중 예약챗이 있어 새로 등록할 수 없습니다.";

/** Synthetic guestEmail prefix for non-onboarded (user4) guests. */
export const ADMIN_GUEST_EMAIL_PREFIX = "admin-guest:";

export type AdminReservationRegisterStep =
  | "confirm"
  | "catchtable-paste"
  | "catchtable-lead-exception"
  | "catchtable-confirm-create"
  | "catchtable-pick-cancel"
  | "catchtable-confirm-cancel"
  | "catchtable-cancel-done"
  | "name"
  | "phone"
  | "slot"
  | "submitting";

export type AdminReservationGuestSource = "member" | "admin-guest";

export type AdminReservationGuestIdentity = {
  source: AdminReservationGuestSource;
  /** Real account email, or synthetic admin-guest key. */
  guestEmail: string;
  /** Display / chat nickname (member nickname or entered 성함). */
  guestNickname: string;
  /** Digits-only phone used for SMS + contact card. */
  contactPhone: string;
  /** When source=member, locked to profile nickname. */
  nameLocked: boolean;
};

/** Collapse whitespace + lowercase for stable admin-guest keys. */
export function normalizeAdminGuestName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Digits-only phone for admin-guest keys. */
export function normalizeAdminGuestPhone(phone: string): string {
  return normalizePhone(phone);
}

/**
 * Internal guestEmail for email-less user4 guests.
 * Shape: `admin-guest:{정규화성함}:{정규화연락처}`
 */
export function buildAdminGuestEmail(name: string, phone: string): string {
  const n = normalizeAdminGuestName(name);
  const p = normalizeAdminGuestPhone(phone);
  return `${ADMIN_GUEST_EMAIL_PREFIX}${n}:${p}`;
}

export function isAdminGuestEmail(email: string | null | undefined): boolean {
  const value = normalizeEmail(email);
  return value.startsWith(ADMIN_GUEST_EMAIL_PREFIX);
}

/** Platform search: nickname / 성함(=nickname) / phone / email substring. */
/** Minimum text length for nickname/email substring search. */
export const ADMIN_RESERVATION_USER_SEARCH_MIN_CHARS = 2;
/** Minimum digit length for phone substring search. */
export const ADMIN_RESERVATION_USER_SEARCH_MIN_PHONE_DIGITS = 3;

export function filterAdminReservationUsers(
  users: readonly AdminUser[],
  query: string,
): AdminUser[] {
  const needle = query.trim().toLowerCase();
  const phoneNeedle = normalizePhone(query);
  const textOk = needle.length >= ADMIN_RESERVATION_USER_SEARCH_MIN_CHARS;
  const phoneOk =
    phoneNeedle.length >= ADMIN_RESERVATION_USER_SEARCH_MIN_PHONE_DIGITS;
  if (!textOk && !phoneOk) {
    return [];
  }
  return users.filter((user) => {
    const email = normalizeEmail(user.email);
    const nickname = (user.nickname || "").trim().toLowerCase();
    const phone = normalizePhone(user.phone || "");
    if (textOk && (email.includes(needle) || nickname.includes(needle))) {
      return true;
    }
    if (phoneOk && phone.includes(phoneNeedle)) {
      return true;
    }
    return false;
  });
}

/** Build identity from a selected catalog member (real account). */
export function identityFromCatalogMember(user: AdminUser): AdminReservationGuestIdentity {
  const guestEmail = normalizeEmail(user.email);
  const guestNickname = (user.nickname || "").trim() || guestEmail;
  const digits = normalizePhone(user.phone || "");
  return {
    source: "member",
    guestEmail,
    guestNickname,
    contactPhone: digits && isValidPhone(digits) ? digits : "",
    nameLocked: true,
  };
}

/**
 * Build identity from free-form 성함 + 연락처 (user4).
 * Returns null when name/phone are incomplete.
 */
export function identityFromAdminGuestInput(input: {
  name: string;
  phone: string;
}): AdminReservationGuestIdentity | null {
  const name = input.name.trim().replace(/\s+/g, " ");
  const digits = normalizeAdminGuestPhone(input.phone);
  if (!name || !isValidPhone(digits)) {
    return null;
  }
  return {
    source: "admin-guest",
    guestEmail: buildAdminGuestEmail(name, digits),
    guestNickname: name.slice(0, 40),
    contactPhone: digits,
    nameLocked: false,
  };
}

export function formatAdminReservationContactDisplay(phone: string): string {
  return formatPhoneDisplay(phone);
}

/** True when guestEmail is a normal onboarded account (not synthetic). */
export function isPlatformMemberGuestEmail(
  email: string | null | undefined,
): boolean {
  const value = normalizeEmail(email);
  return Boolean(value) && isValidEmail(value) && !isAdminGuestEmail(value);
}
