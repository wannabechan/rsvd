import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { normalizeEmail } from "@/domain/auth";
import { getAuthSecret } from "@/lib/auth-secret";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
export const OTP_COOKIE = "rsvd_otp";

type OtpPayload = {
  email: string;
  hash: string;
  exp: number;
  attempts: number;
};

export type OtpVerifyResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      /** Re-signed cookie with incremented attempts (omit when clearing). */
      nextCookie?: string;
      clearCookie?: boolean;
    };

function signBody(body: string): string {
  return createHmac("sha256", getAuthSecret()).update(body).digest("base64url");
}

function encodePayload(payload: OtpPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signBody(body)}`;
}

export function generateLoginCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashLoginCode(email: string, code: string): string {
  return createHmac("sha256", getAuthSecret())
    .update(`${normalizeEmail(email)}:${code.trim()}`)
    .digest("hex");
}

export function createOtpCookieValue(email: string, code: string): string {
  return encodePayload({
    email: normalizeEmail(email),
    hash: hashLoginCode(email, code),
    exp: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });
}

function parseOtpCookie(
  cookieValue: string,
): { ok: true; payload: OtpPayload } | { ok: false; error: string } {
  const [body, sig] = cookieValue.split(".");
  if (!body || !sig) {
    return { ok: false, error: "로그인 코드가 올바르지 않습니다." };
  }

  const expectedSig = signBody(body);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { ok: false, error: "로그인 코드가 올바르지 않습니다." };
  }

  let payload: OtpPayload;
  try {
    payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as OtpPayload;
  } catch {
    return { ok: false, error: "로그인 코드가 올바르지 않습니다." };
  }

  if (payload.exp < Date.now()) {
    return {
      ok: false,
      error: "로그인 코드가 만료되었습니다. 다시 요청해 주세요.",
    };
  }

  return { ok: true, payload };
}

export function verifyOtpCookieValue(
  cookieValue: string | undefined,
  email: string,
  code: string,
): OtpVerifyResult {
  if (!cookieValue) {
    return {
      ok: false,
      error: "로그인 코드가 만료되었거나 없습니다. 다시 요청해 주세요.",
    };
  }

  const parsed = parseOtpCookie(cookieValue);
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
    return { ok: false, error: "이메일과 로그인 코드가 일치하지 않습니다." };
  }

  const submittedHash = hashLoginCode(email, code);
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
      error: "로그인 코드가 올바르지 않습니다.",
      nextCookie: encodePayload({ ...payload, attempts: nextAttempts }),
    };
  }

  return { ok: true };
}

export function otpCookieOptions(maxAgeSeconds = Math.floor(OTP_TTL_MS / 1000)) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
