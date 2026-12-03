/**
 * Short-lived invite tokens behind the 단골집 등록 요청 QR.
 * One live token per requesting member; a new one replaces the old.
 */

import { randomBytes } from "node:crypto";
import { normalizeEmail } from "@/domain/auth";
import { CANDIDATE_INVITE_QR_TTL_SECONDS } from "@/domain/candidate-invite-qr";
import { getRedis } from "@/lib/redis";

const TOKEN_KEY_PREFIX = "rsvd:candidate-invite:token:";
const USER_KEY_PREFIX = "rsvd:candidate-invite:user:";
const TOKEN_RE = /^[A-Za-z0-9_-]{12,32}$/;

export type CandidateInviteTokenRecord = {
  requesterEmail: string;
  issuedAt: string;
};

export async function issueCandidateInviteToken(
  requesterEmail: string,
): Promise<{ token: string; ttlSeconds: number }> {
  const email = normalizeEmail(requesterEmail);
  const redis = getRedis();
  const userKey = `${USER_KEY_PREFIX}${email}`;

  // Replace the member's previous QR so only the latest one resolves.
  const previous = await redis.get<string | null>(userKey);
  if (previous) {
    await redis.del(`${TOKEN_KEY_PREFIX}${previous}`);
  }

  // 12 bytes = 16 base64url chars (96-bit). Enough for a 5-minute token and
  // keeps the QR at version 3 instead of 4.
  const token = randomBytes(12).toString("base64url");
  const record: CandidateInviteTokenRecord = {
    requesterEmail: email,
    issuedAt: new Date().toISOString(),
  };
  await Promise.all([
    redis.set(`${TOKEN_KEY_PREFIX}${token}`, record, {
      ex: CANDIDATE_INVITE_QR_TTL_SECONDS,
    }),
    redis.set(userKey, token, { ex: CANDIDATE_INVITE_QR_TTL_SECONDS }),
  ]);
  return { token, ttlSeconds: CANDIDATE_INVITE_QR_TTL_SECONDS };
}

/** Resolve a scanned token; null when unknown or expired. */
export async function readCandidateInviteToken(
  token: string,
): Promise<CandidateInviteTokenRecord | null> {
  const trimmed = token.trim();
  if (!TOKEN_RE.test(trimmed)) {
    return null;
  }
  const record = await getRedis().get<CandidateInviteTokenRecord | null>(
    `${TOKEN_KEY_PREFIX}${trimmed}`,
  );
  return record && typeof record.requesterEmail === "string" ? record : null;
}
