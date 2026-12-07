/**
 * Short-lived invite tokens behind the 단골집 등록 요청 QR.
 * One live token per requesting member; a new one replaces the old.
 *
 * Lifecycle: issued (QR shown, 2 min) → scanned (pinned for 15 min so the
 * owner can log in / sign up) → claimed by exactly one owner account.
 */

import { randomBytes } from "node:crypto";
import { normalizeEmail } from "@/domain/auth";
import {
  CANDIDATE_INVITE_QR_TTL_SECONDS,
  CANDIDATE_INVITE_SCAN_TTL_SECONDS,
} from "@/domain/candidate-invite-qr";
import { getRedis } from "@/lib/redis";

const TOKEN_KEY_PREFIX = "rsvd:candidate-invite:token:";
const SCAN_KEY_PREFIX = "rsvd:candidate-invite:scan:";
const CLAIM_KEY_PREFIX = "rsvd:candidate-invite:claim:";
const USER_KEY_PREFIX = "rsvd:candidate-invite:user:";
/** Accept current 8-char tokens and any still-live longer legacy tokens. */
const TOKEN_RE = /^[A-Za-z0-9_-]{8,32}$/;

export type CandidateInviteTokenRecord = {
  requesterEmail: string;
  issuedAt: string;
};

function parseToken(token: string): string | null {
  const trimmed = token.trim();
  return TOKEN_RE.test(trimmed) ? trimmed : null;
}

function validRecord(
  record: CandidateInviteTokenRecord | null,
): CandidateInviteTokenRecord | null {
  return record && typeof record.requesterEmail === "string" ? record : null;
}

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

  // 6 bytes = 8 base64url chars (48-bit). Enough for a 2-minute token with
  // per-user issue rate limits, and keeps prod QR URLs at version 2 (L).
  const token = randomBytes(6).toString("base64url");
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

/** Resolve a displayed (not yet scanned) token; null when unknown or expired. */
export async function readCandidateInviteToken(
  token: string,
): Promise<CandidateInviteTokenRecord | null> {
  const parsed = parseToken(token);
  if (!parsed) {
    return null;
  }
  return validRecord(
    await getRedis().get<CandidateInviteTokenRecord | null>(
      `${TOKEN_KEY_PREFIX}${parsed}`,
    ),
  );
}

/** Resolve a token that was already scanned (pinned). */
export async function readCandidateInviteScan(
  token: string,
): Promise<CandidateInviteTokenRecord | null> {
  const parsed = parseToken(token);
  if (!parsed) {
    return null;
  }
  return validRecord(
    await getRedis().get<CandidateInviteTokenRecord | null>(
      `${SCAN_KEY_PREFIX}${parsed}`,
    ),
  );
}

/**
 * Scan: accept a still-displayed token and pin it for the login/sign-up time.
 * Re-scanning an already pinned token keeps it valid without extending it.
 */
export async function pinCandidateInviteScan(
  token: string,
): Promise<CandidateInviteTokenRecord | null> {
  const parsed = parseToken(token);
  if (!parsed) {
    return null;
  }
  const pinned = await readCandidateInviteScan(parsed);
  if (pinned) {
    return pinned;
  }
  const record = await readCandidateInviteToken(parsed);
  if (!record) {
    return null;
  }
  await getRedis().set(`${SCAN_KEY_PREFIX}${parsed}`, record, {
    ex: CANDIDATE_INVITE_SCAN_TTL_SECONDS,
  });
  return record;
}

/**
 * One owner account per scanned token. Returns true for the first claimer,
 * or for the same account claiming again (idempotent).
 */
export async function lockCandidateInviteClaim(
  token: string,
  ownerEmail: string,
): Promise<{ ok: true; first: boolean } | { ok: false }> {
  const parsed = parseToken(token);
  if (!parsed) {
    return { ok: false };
  }
  const owner = normalizeEmail(ownerEmail);
  const redis = getRedis();
  const key = `${CLAIM_KEY_PREFIX}${parsed}`;
  const locked = await redis.set(key, owner, {
    nx: true,
    ex: CANDIDATE_INVITE_SCAN_TTL_SECONDS,
  });
  if (locked) {
    return { ok: true, first: true };
  }
  const holder = await redis.get<string | null>(key);
  return normalizeEmail(holder) === owner
    ? { ok: true, first: false }
    : { ok: false };
}
