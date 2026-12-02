/**
 * Signed cookie OTP for phone verification (mirrors email login OTP).
 */

import { normalizeEmail, normalizePhone } from "@/domain/auth";
import {
  MAX_OTP_ATTEMPTS,
  OTP_TTL_MS,
  buildOtpCookieOptions,
  clearServerOtpAttempts,
  encodeSignedOtpPayload,
  generateSixDigitCode,
  hmacHex,
  incrementServerOtpAttempts,
  parseSignedOtpCookie,
  readServerOtpAttempts,
  timingSafeStringEqual,
  type OtpVerifyResult,
} from "@/lib/otp-core";

export const PHONE_OTP_COOKIE = "rsvd_phone_otp";
export type PhoneOtpVerifyResult = OtpVerifyResult;

type PhoneOtpPayload = {
  email: string;
  phone: string;
  hash: string;
  exp: number;
  attempts: number;
};

export function generatePhoneCode(): string {
  return generateSixDigitCode();
}

export function hashPhoneCode(
  email: string,
  phone: string,
  code: string,
): string {
  return hmacHex(
    `${normalizeEmail(email)}:${normalizePhone(phone)}:${code.trim()}`,
  );
}

export function createPhoneOtpCookieValue(
  email: string,
  phone: string,
  code: string,
): string {
  return encodeSignedOtpPayload<PhoneOtpPayload>({
    email: normalizeEmail(email),
    phone: normalizePhone(phone),
    hash: hashPhoneCode(email, phone, code),
    exp: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });
}

export async function verifyPhoneOtpCookieValue(
  cookieValue: string | undefined,
  email: string,
  phone: string,
  code: string,
): Promise<PhoneOtpVerifyResult> {
  if (!cookieValue) {
    return {
      ok: false,
      error: "인증 코드가 만료되었거나 없습니다. 다시 요청해 주세요.",
    };
  }

  const parsed = parseSignedOtpCookie<PhoneOtpPayload>(cookieValue, {
    invalid: "인증 코드가 올바르지 않습니다.",
    expired: "인증 코드가 만료되었습니다. 다시 요청해 주세요.",
  });
  if (!parsed.ok) {
    return parsed;
  }

  const { payload } = parsed;
  const cookieAttempts = Number.isFinite(payload.attempts)
    ? payload.attempts
    : 0;
  const serverAttempts = await readServerOtpAttempts(payload.hash);
  const attempts = Math.max(cookieAttempts, serverAttempts);
  if (attempts >= MAX_OTP_ATTEMPTS) {
    return {
      ok: false,
      error: "시도 횟수를 초과했습니다. 코드를 다시 요청해 주세요.",
      clearCookie: true,
    };
  }

  if (payload.email !== normalizeEmail(email)) {
    return { ok: false, error: "계정과 인증 코드가 일치하지 않습니다." };
  }

  if (payload.phone !== normalizePhone(phone)) {
    return { ok: false, error: "연락처와 인증 코드가 일치하지 않습니다." };
  }

  const submittedHash = hashPhoneCode(email, phone, code);
  if (!timingSafeStringEqual(payload.hash, submittedHash)) {
    const serverNext = await incrementServerOtpAttempts(payload.hash);
    const nextAttempts = Math.max(attempts + 1, serverNext);
    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      return {
        ok: false,
        error: "시도 횟수를 초과했습니다. 코드를 다시 요청해 주세요.",
        clearCookie: true,
      };
    }
    return {
      ok: false,
      error: "인증 코드가 올바르지 않습니다.",
      nextCookie: encodeSignedOtpPayload({
        ...payload,
        attempts: nextAttempts,
      }),
    };
  }

  await clearServerOtpAttempts(payload.hash);
  return { ok: true };
}

export function phoneOtpCookieOptions(
  maxAgeSeconds = Math.floor(OTP_TTL_MS / 1000),
) {
  return buildOtpCookieOptions(maxAgeSeconds);
}
