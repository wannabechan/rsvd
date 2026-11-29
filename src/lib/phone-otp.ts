/**
 * Signed cookie OTP for phone verification (mirrors email login OTP).
 */

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { normalizeEmail, normalizePhone } from "@/domain/auth";
import { getAuthSecret } from "@/lib/auth-secret";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
export const PHONE_OTP_COOKIE = "rsvd_phone_otp";

type PhoneOtpPayload = {
  email: string;
  phone: string;
  hash: string;
  exp: number;
  attempts: number;
};

export type PhoneOtpVerifyResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      nextCookie?: string;
      clearCookie?: boolean;
    };

function signBody(body: string): string {
  return createHmac("sha256", getAuthSecret()).update(body).digest("base64url");
}

function encodePayload(payload: PhoneOtpPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signBody(body)}`;
}

export function generatePhoneCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashPhoneCode(
  email: string,
  phone: string,
  code: string,
): string {
  return createHmac("sha256", getAuthSecret())
    .update(
      `${normalizeEmail(email)}:${normalizePhone(phone)}:${code.trim()}`,
    )
    .digest("hex");
}

export function createPhoneOtpCookieValue(
  email: string,
  phone: string,
  code: string,
): string {
  return encodePayload({
    email: normalizeEmail(email),
    phone: normalizePhone(phone),
    hash: hashPhoneCode(email, phone, code),
    exp: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });
}

function parsePhoneOtpCookie(
  cookieValue: string,
): { ok: true; payload: PhoneOtpPayload } | { ok: false; error: string } {
  const [body, sig] = cookieValue.split(".");
  if (!body || !sig) {
    return { ok: false, error: "인증 코드가 올바르지 않습니다." };
  }

  const expectedSig = signBody(body);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { ok: false, error: "인증 코드가 올바르지 않습니다." };
  }

  let payload: PhoneOtpPayload;
  try {
    payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as PhoneOtpPayload;
  } catch {
    return { ok: false, error: "인증 코드가 올바르지 않습니다." };
  }

  if (payload.exp < Date.now()) {
    return {
      ok: false,
      error: "인증 코드가 만료되었습니다. 다시 요청해 주세요.",
    };
  }

  return { ok: true, payload };
}

export function verifyPhoneOtpCookieValue(
  cookieValue: string | undefined,
  email: string,
  phone: string,
  code: string,
): PhoneOtpVerifyResult {
  if (!cookieValue) {
    return {
      ok: false,
      error: "인증 코드가 만료되었거나 없습니다. 다시 요청해 주세요.",
    };
  }

  const parsed = parsePhoneOtpCookie(cookieValue);
  if (!parsed.ok) {
    return parsed;
  }

  const { payload } = parsed;
  const attempts = Number.isFinite(payload.attempts) ? payload.attempts : 0;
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
  const a = Buffer.from(payload.hash);
  const b = Buffer.from(submittedHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const nextAttempts = attempts + 1;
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
      nextCookie: encodePayload({ ...payload, attempts: nextAttempts }),
    };
  }

  return { ok: true };
}

export function phoneOtpCookieOptions(
  maxAgeSeconds = Math.floor(OTP_TTL_MS / 1000),
) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
