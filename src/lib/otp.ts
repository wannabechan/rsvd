import { normalizeEmail } from "@/domain/auth";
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

export const OTP_COOKIE = "rsvd_otp";
export type { OtpVerifyResult };

type OtpPayload = {
  email: string;
  hash: string;
  exp: number;
  attempts: number;
};

export function generateLoginCode(): string {
  return generateSixDigitCode();
}

export function hashLoginCode(email: string, code: string): string {
  return hmacHex(`${normalizeEmail(email)}:${code.trim()}`);
}

export function createOtpCookieValue(email: string, code: string): string {
  return encodeSignedOtpPayload<OtpPayload>({
    email: normalizeEmail(email),
    hash: hashLoginCode(email, code),
    exp: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });
}

export async function verifyOtpCookieValue(
  cookieValue: string | undefined,
  email: string,
  code: string,
): Promise<OtpVerifyResult> {
  if (!cookieValue) {
    return {
      ok: false,
      error: "로그인 코드가 만료되었거나 없습니다. 다시 요청해 주세요.",
    };
  }

  const parsed = parseSignedOtpCookie<OtpPayload>(cookieValue, {
    invalid: "로그인 코드가 올바르지 않습니다.",
    expired: "로그인 코드가 만료되었습니다. 다시 요청해 주세요.",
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
    return { ok: false, error: "이메일과 로그인 코드가 일치하지 않습니다." };
  }

  const submittedHash = hashLoginCode(email, code);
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
      error: "로그인 코드가 올바르지 않습니다.",
      nextCookie: encodeSignedOtpPayload({
        ...payload,
        attempts: nextAttempts,
      }),
    };
  }

  await clearServerOtpAttempts(payload.hash);
  return { ok: true };
}

export function otpCookieOptions(
  maxAgeSeconds = Math.floor(OTP_TTL_MS / 1000),
) {
  return buildOtpCookieOptions(maxAgeSeconds);
}
