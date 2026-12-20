/**
 * Shared HMAC-signed cookie OTP primitives + Redis-backed attempt enforcement.
 *
 * Storing attempts only in the client cookie allows cookie-replay brute force.
 * When Redis is configured, failed attempts are also counted server-side by
 * OTP hash for the same TTL window so replaying an older cookie still locks.
 */

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { getAuthSecret } from "@/lib/auth-secret";
import { getRedis, isRedisConfigured } from "@/lib/redis";

export const OTP_TTL_MS = 10 * 60 * 1000;
export const MAX_OTP_ATTEMPTS = 5;

const OTP_ATTEMPTS_KEY_PREFIX = "rsvd:otp-attempts:";
const OTP_ATTEMPTS_TTL_SECONDS = Math.ceil(OTP_TTL_MS / 1000);

export type BaseOtpPayload = {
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

export function generateSixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hmacHex(input: string): string {
  return createHmac("sha256", getAuthSecret()).update(input).digest("hex");
}

function signBody(body: string): string {
  return createHmac("sha256", getAuthSecret()).update(body).digest("base64url");
}

export function encodeSignedOtpPayload<T extends BaseOtpPayload>(
  payload: T,
): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${signBody(body)}`;
}

export function parseSignedOtpCookie<T extends BaseOtpPayload>(
  cookieValue: string,
  messages: { invalid: string; expired: string },
): { ok: true; payload: T } | { ok: false; error: string } {
  const parts = cookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: messages.invalid };
  }
  const [body, sig] = parts;

  const expectedSig = signBody(body);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return { ok: false, error: messages.invalid };
  }

  let payload: T;
  try {
    payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as T;
  } catch {
    return { ok: false, error: messages.invalid };
  }

  if (payload.exp < Date.now()) {
    return { ok: false, error: messages.expired };
  }

  return { ok: true, payload };
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return timingSafeEqual(aBuf, bBuf);
}

function attemptKey(hash: string): string {
  return `${OTP_ATTEMPTS_KEY_PREFIX}${hash}`;
}

function otpAttemptStoreRequired(): boolean {
  return process.env.NODE_ENV === "production";
}

export async function readServerOtpAttempts(hash: string): Promise<number> {
  if (!hash) {
    return 0;
  }
  if (!isRedisConfigured()) {
    return otpAttemptStoreRequired() ? MAX_OTP_ATTEMPTS : 0;
  }
  try {
    const raw = await getRedis().get<number | string>(attemptKey(hash));
    const n = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return otpAttemptStoreRequired() ? MAX_OTP_ATTEMPTS : 0;
  }
}

export async function incrementServerOtpAttempts(
  hash: string,
): Promise<number> {
  if (!hash) {
    return 0;
  }
  if (!isRedisConfigured()) {
    return otpAttemptStoreRequired() ? MAX_OTP_ATTEMPTS : 0;
  }
  try {
    const key = attemptKey(hash);
    const redis = getRedis();
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, OTP_ATTEMPTS_TTL_SECONDS);
    }
    return count;
  } catch {
    return otpAttemptStoreRequired() ? MAX_OTP_ATTEMPTS : 0;
  }
}

export async function clearServerOtpAttempts(hash: string): Promise<void> {
  if (!isRedisConfigured() || !hash) {
    return;
  }
  try {
    await getRedis().del(attemptKey(hash));
  } catch {
    // Non-fatal cleanup.
  }
}

export function buildOtpCookieOptions(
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
