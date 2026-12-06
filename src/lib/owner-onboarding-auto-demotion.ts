/**
 * Daily cron: demote owners who unlocked via invite but never completed
 * ≥1 store (`isOwnerSpaceInfoComplete`) before the channel deadline.
 */

import { isAdminEmailAddress, normalizeEmail } from "@/domain/auth";
import { isOwnerSpaceInfoComplete } from "@/domain/admin-space";
import {
  guestGradeForOwnerAutoDemotion,
  isOwnerOnboardingDeadlineExpired,
  normalizeOwnerUnlockSources,
} from "@/domain/owner-onboarding-deadline";
import {
  listCatalogSpaces,
  listCatalogSpacesByAdminEmail,
  listCatalogUsers,
} from "@/lib/admin-catalog";
import { applyOwnerDemotion } from "@/lib/owner-demotion";
import { getRedis, isRedisConfigured } from "@/lib/redis";
import {
  getUserProfile,
  markOwnerSpaceCompletedOnce,
} from "@/lib/user-store";

/** One-shot: seed completed-once from any catalog row that was ever complete. */
const OWNER_SPACE_COMPLETED_ONCE_BACKFILL_KEY =
  "rsvd:owner:space-completed-once-backfill:v1";

export type OwnerSpaceCompletedOnceBackfillResult = {
  ran: boolean;
  marked: number;
};

/**
 * One-shot for accounts still in an unlock tenure (owner + ownerVerified).
 * Includes demotion-deactivated catalog rows so “history exists, current list
 * empty” owners are exempt this cycle — never stamps demoted / unverified
 * accounts (that would skip the re-invite timer).
 */
export async function backfillOwnerSpaceCompletedOnceFromCatalog(): Promise<OwnerSpaceCompletedOnceBackfillResult> {
  if (!isRedisConfigured()) {
    return { ran: false, marked: 0 };
  }
  const redis = getRedis();
  const done = await redis.get<string>(OWNER_SPACE_COMPLETED_ONCE_BACKFILL_KEY);
  if (done) {
    return { ran: false, marked: 0 };
  }

  const [spaces, users] = await Promise.all([
    listCatalogSpaces(),
    listCatalogUsers(),
  ]);

  const ownerVerifiedEmails = new Set<string>();
  for (const user of users) {
    if (user.grade !== "owner") {
      continue;
    }
    const email = normalizeEmail(user.email);
    if (!email) {
      continue;
    }
    try {
      const profile = await getUserProfile(email);
      if (profile.ownerVerified) {
        ownerVerifiedEmails.add(email);
      }
    } catch (error) {
      console.error(
        "ownerSpaceCompletedOnce backfill profile read failed",
        email,
        error,
      );
    }
  }

  const emailsToMark = new Set<string>();
  for (const space of spaces) {
    if (!isOwnerSpaceInfoComplete(space)) {
      continue;
    }
    const email = normalizeEmail(space.adminEmail);
    if (email && ownerVerifiedEmails.has(email)) {
      emailsToMark.add(email);
    }
  }

  let marked = 0;
  for (const email of emailsToMark) {
    try {
      const profile = await markOwnerSpaceCompletedOnce(email);
      if (profile?.ownerSpaceCompletedOnce) {
        marked += 1;
      }
    } catch (error) {
      console.error("ownerSpaceCompletedOnce backfill failed", email, error);
    }
  }

  await redis.set(
    OWNER_SPACE_COMPLETED_ONCE_BACKFILL_KEY,
    new Date().toISOString(),
  );
  return { ran: true, marked };
}

export type OwnerOnboardingAutoDemotionSummary = {
  checked: number;
  demoted: string[];
  skippedBlocked: string[];
  skippedExempt: number;
  skippedNotDue: number;
  skippedNoVerify: number;
  errors: Array<{ email: string; error: string }>;
  backfill: OwnerSpaceCompletedOnceBackfillResult;
};

export async function runOwnerOnboardingDeadlineDemotions(input?: {
  nowMs?: number;
  adminEmail?: string | null;
}): Promise<OwnerOnboardingAutoDemotionSummary> {
  const nowMs = input?.nowMs ?? Date.now();
  const adminEmail =
    input?.adminEmail !== undefined
      ? input.adminEmail
      : process.env.ADMIN_EMAIL;

  const backfill = await backfillOwnerSpaceCompletedOnceFromCatalog();

  const summary: OwnerOnboardingAutoDemotionSummary = {
    checked: 0,
    demoted: [],
    skippedBlocked: [],
    skippedExempt: 0,
    skippedNotDue: 0,
    skippedNoVerify: 0,
    errors: [],
    backfill,
  };

  const users = await listCatalogUsers();
  for (const user of users) {
    if (user.grade !== "owner") {
      continue;
    }
    const email = normalizeEmail(user.email);
    if (!email) {
      continue;
    }
    summary.checked += 1;

    if (isAdminEmailAddress(email, adminEmail)) {
      summary.skippedExempt += 1;
      continue;
    }

    let profile;
    try {
      profile = await getUserProfile(email);
    } catch (error) {
      summary.errors.push({
        email,
        error: error instanceof Error ? error.message : "profile-read-failed",
      });
      continue;
    }

    // E2-C: invite / ownerVerified path only (grade-only owner ignored).
    if (!profile.ownerVerified) {
      summary.skippedNoVerify += 1;
      continue;
    }

    if (profile.ownerSpaceCompletedOnce) {
      summary.skippedExempt += 1;
      continue;
    }

    let spaces;
    try {
      spaces = await listCatalogSpacesByAdminEmail(email);
    } catch (error) {
      summary.errors.push({
        email,
        error: error instanceof Error ? error.message : "spaces-read-failed",
      });
      continue;
    }

    if (spaces.some(isOwnerSpaceInfoComplete)) {
      try {
        await markOwnerSpaceCompletedOnce(email);
      } catch (error) {
        console.error("markOwnerSpaceCompletedOnce failed", email, error);
      }
      summary.skippedExempt += 1;
      continue;
    }

    const unlockSources = normalizeOwnerUnlockSources(
      profile.ownerUnlockSources,
    );
    const expired = isOwnerOnboardingDeadlineExpired({
      ownerVerifiedAt: profile.ownerVerifiedAt,
      unlockSources,
      nowMs,
    });
    if (!expired) {
      summary.skippedNotDue += 1;
      continue;
    }

    const grade = guestGradeForOwnerAutoDemotion();
    try {
      const result = await applyOwnerDemotion({ email, grade });
      if (result.ok) {
        summary.demoted.push(email);
      } else if (result.reason === "blocked") {
        summary.skippedBlocked.push(email);
      } else {
        summary.errors.push({ email, error: result.error });
      }
    } catch (error) {
      summary.errors.push({
        email,
        error: error instanceof Error ? error.message : "demote-failed",
      });
    }
  }

  return summary;
}
