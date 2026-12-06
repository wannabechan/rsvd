/**
 * Owner onboarding deadline: after 사장님 unlock, complete ≥1 store
 * (`isOwnerSpaceInfoComplete`) within the invite-channel window or auto-demote.
 *
 * Pure helpers only — no React/Next/DOM.
 */

import type { OwnerDemotionTargetGrade } from "@/domain/admin-user";

/** How the account unlocked 사장님 (ownerVerified). */
export const OWNER_UNLOCK_SOURCES = ["id-invite", "qr-invite"] as const;

export type OwnerUnlockSource = (typeof OWNER_UNLOCK_SOURCES)[number];

/** 아이디(채널+인증코드) 초대. */
export const OWNER_ONBOARDING_DEADLINE_DAYS_ID_INVITE = 30;

/** 단골집 등록 QR 클레임. */
export const OWNER_ONBOARDING_DEADLINE_DAYS_QR_INVITE = 14;

/**
 * Accounts already ownerVerified before this feature, with no unlock metadata:
 * clock starts here (Asia/Seoul midnight on ship day), window = 30 days.
 */
export const OWNER_AUTO_DEMOTION_FEATURE_START_AT =
  "2026-12-06T00:00:00.000+09:00";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isOwnerUnlockSource(
  value: string | null | undefined,
): value is OwnerUnlockSource {
  return (
    typeof value === "string" &&
    (OWNER_UNLOCK_SOURCES as readonly string[]).includes(value)
  );
}

export function normalizeOwnerUnlockSources(
  values: readonly unknown[] | null | undefined,
): OwnerUnlockSource[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const out: OwnerUnlockSource[] = [];
  for (const value of values) {
    if (isOwnerUnlockSource(value) && !out.includes(value)) {
      out.push(value);
    }
  }
  return out;
}

/** Deadline days for one unlock channel. */
export function ownerOnboardingDeadlineDaysForSource(
  source: OwnerUnlockSource,
): number {
  return source === "qr-invite"
    ? OWNER_ONBOARDING_DEADLINE_DAYS_QR_INVITE
    : OWNER_ONBOARDING_DEADLINE_DAYS_ID_INVITE;
}

/**
 * Both channels → longer window (30d). Unknown / empty → legacy 30d.
 */
export function ownerOnboardingDeadlineDays(
  sources: readonly OwnerUnlockSource[],
): number {
  if (sources.length === 0) {
    return OWNER_ONBOARDING_DEADLINE_DAYS_ID_INVITE;
  }
  let max = 0;
  for (const source of sources) {
    max = Math.max(max, ownerOnboardingDeadlineDaysForSource(source));
  }
  return max;
}

export function mergeOwnerUnlockSources(
  current: readonly OwnerUnlockSource[],
  next: OwnerUnlockSource,
): OwnerUnlockSource[] {
  return normalizeOwnerUnlockSources([...current, next]);
}

/**
 * Timer start: unlock instant when known; otherwise feature ship date (legacy).
 */
export function ownerOnboardingTimerStartMs(input: {
  ownerVerifiedAt: string | null | undefined;
  unlockSources: readonly OwnerUnlockSource[];
  featureStartAt?: string;
}): number {
  const featureStart = Date.parse(
    input.featureStartAt ?? OWNER_AUTO_DEMOTION_FEATURE_START_AT,
  );
  const featureStartMs = Number.isFinite(featureStart)
    ? featureStart
    : Date.parse(OWNER_AUTO_DEMOTION_FEATURE_START_AT);

  const hasMeta =
    Boolean(input.ownerVerifiedAt?.trim()) && input.unlockSources.length > 0;
  if (!hasMeta) {
    return featureStartMs;
  }
  const verified = Date.parse(input.ownerVerifiedAt!);
  if (!Number.isFinite(verified)) {
    return featureStartMs;
  }
  return verified;
}

export function ownerOnboardingDeadlineMs(input: {
  ownerVerifiedAt: string | null | undefined;
  unlockSources: readonly OwnerUnlockSource[];
  featureStartAt?: string;
}): number {
  const startMs = ownerOnboardingTimerStartMs(input);
  const days = ownerOnboardingDeadlineDays(input.unlockSources);
  return startMs + days * MS_PER_DAY;
}

export function isOwnerOnboardingDeadlineExpired(input: {
  ownerVerifiedAt: string | null | undefined;
  unlockSources: readonly OwnerUnlockSource[];
  nowMs: number;
  featureStartAt?: string;
}): boolean {
  return input.nowMs >= ownerOnboardingDeadlineMs(input);
}

/**
 * Guest tier after auto-demotion. Reservation-guest score ladder is not
 * shipped yet — everyone maps to user3.
 */
export function guestGradeForOwnerAutoDemotion(): OwnerDemotionTargetGrade {
  return "user3";
}
