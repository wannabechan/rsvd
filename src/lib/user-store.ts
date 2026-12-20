/**
 * Server-only user credential + profile store (Upstash Redis on Vercel).
 */

import {
  authUserFromProfile,
  avatarPublicPath,
  defaultNickname,
  normalizeEmail,
  normalizeNickname,
  normalizePhone,
  type AuthUser,
  type UserProfile,
} from "@/domain/auth";
import { normalizeInterestRegions } from "@/domain/interest-region";
import {
  mergeOwnerUnlockSources,
  normalizeOwnerUnlockSources,
  type OwnerUnlockSource,
} from "@/domain/owner-onboarding-deadline";
import {
  listCatalogSpaces,
  listCatalogUsers,
  syncOnboardedCatalogUser,
} from "@/lib/admin-catalog";
import { isEmailMatchedSpaceCandidate } from "@/lib/admin-space-candidates";
import { resolveUserRole } from "@/lib/admin";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const PASSWORD_KEY_PREFIX = "rsvd:user:password:";
const PROFILE_KEY_PREFIX = "rsvd:user:profile:";
const AVATAR_KEY_PREFIX = "rsvd:user:avatar:";

type StoredProfile = {
  nickname: string;
  phone: string | null;
  interestRegions?: string[];
  ownerVerified?: boolean;
  ownerVerifiedAt?: string | null;
  ownerUnlockSources?: string[];
  ownerSpaceCompletedOnce?: boolean;
  /** Omitted = on (default). */
  autoLikeNewStores?: boolean;
  hasAvatar: boolean;
  avatarVersion: number;
};

export function isUserStoreConfigured(): boolean {
  return isRedisConfigured();
}

function passwordKey(email: string): string {
  return `${PASSWORD_KEY_PREFIX}${normalizeEmail(email)}`;
}

function profileKey(email: string): string {
  return `${PROFILE_KEY_PREFIX}${normalizeEmail(email)}`;
}

function avatarKey(email: string): string {
  return `${AVATAR_KEY_PREFIX}${normalizeEmail(email)}`;
}

export async function getPasswordHash(email: string): Promise<string | null> {
  const value = await getRedis().get<string>(passwordKey(email));
  return value ?? null;
}

export async function hasPasswordForEmail(email: string): Promise<boolean> {
  const hash = await getPasswordHash(email);
  return Boolean(hash);
}

export async function setPasswordHash(
  email: string,
  passwordHash: string,
): Promise<void> {
  await getRedis().set(passwordKey(email), passwordHash);
}

function toUserProfile(email: string, stored: StoredProfile | null): UserProfile {
  if (!stored) {
    return {
      nickname: defaultNickname(email),
      phone: null,
      interestRegions: [],
      ownerVerified: false,
      ownerVerifiedAt: null,
      ownerUnlockSources: [],
      ownerSpaceCompletedOnce: false,
      autoLikeNewStores: true,
      hasAvatar: false,
      avatarVersion: 0,
    };
  }
  const phone =
    typeof stored.phone === "string" && stored.phone
      ? normalizePhone(stored.phone)
      : null;
  const ownerVerifiedAt =
    typeof stored.ownerVerifiedAt === "string" && stored.ownerVerifiedAt.trim()
      ? stored.ownerVerifiedAt.trim()
      : null;
  return {
    nickname: stored.nickname || defaultNickname(email),
    phone: phone || null,
    interestRegions: normalizeInterestRegions(stored.interestRegions),
    ownerVerified: Boolean(stored.ownerVerified),
    ownerVerifiedAt,
    ownerUnlockSources: normalizeOwnerUnlockSources(stored.ownerUnlockSources),
    ownerSpaceCompletedOnce: Boolean(stored.ownerSpaceCompletedOnce),
    autoLikeNewStores: stored.autoLikeNewStores !== false,
    hasAvatar: Boolean(stored.hasAvatar),
    avatarVersion: Number(stored.avatarVersion) || 0,
  };
}

function toStoredProfile(profile: UserProfile): StoredProfile {
  return {
    nickname: profile.nickname,
    phone: profile.phone,
    interestRegions: normalizeInterestRegions(profile.interestRegions),
    ownerVerified: Boolean(profile.ownerVerified),
    ownerVerifiedAt: profile.ownerVerifiedAt,
    ownerUnlockSources: normalizeOwnerUnlockSources(profile.ownerUnlockSources),
    ownerSpaceCompletedOnce: Boolean(profile.ownerSpaceCompletedOnce),
    autoLikeNewStores: profile.autoLikeNewStores !== false,
    hasAvatar: profile.hasAvatar,
    avatarVersion: profile.avatarVersion,
  };
}

export async function getUserProfile(email: string): Promise<UserProfile> {
  const stored = await getRedis().get<StoredProfile>(profileKey(email));
  return toUserProfile(email, stored);
}

/** Raw profile row when the account has signed up; null if no Redis profile yet. */
export async function findStoredUserProfile(
  email: string,
): Promise<UserProfile | null> {
  const stored = await getRedis().get<StoredProfile>(profileKey(email));
  if (!stored) {
    return null;
  }
  return toUserProfile(email, stored);
}

/** Batch current avatar URLs keyed by normalized email (one MGET). */
export async function getProfileAvatarPublicUrls(
  emails: readonly string[],
): Promise<Record<string, string>> {
  const unique = [
    ...new Set(
      emails
        .map((email) => normalizeEmail(email))
        .filter((email) => email.includes("@")),
    ),
  ];
  const out: Record<string, string> = {};
  if (unique.length === 0) {
    return out;
  }
  try {
    const keys = unique.map((email) => profileKey(email));
    const rows = (await getRedis().mget(...keys)) as Array<StoredProfile | null>;
    for (let index = 0; index < unique.length; index += 1) {
      const email = unique[index]!;
      const stored = rows[index];
      out[email] =
        stored?.hasAvatar
          ? avatarPublicPath(email, Number(stored.avatarVersion) || 0)
          : "";
    }
  } catch {
    for (const email of unique) {
      out[email] = "";
    }
  }
  return out;
}

const SYNCED_CATALOG_KEYS_MAX = 500;
const syncedCatalogProfileKeys = new Set<string>();

function catalogSyncSignature(email: string, profile: UserProfile): string {
  return `${normalizeEmail(email)}|${profile.nickname}|${profile.phone ?? ""}|${
    profile.ownerVerified ? "1" : "0"
  }`;
}

async function syncCatalogListing(
  email: string,
  profile: UserProfile,
  options?: { force?: boolean },
): Promise<void> {
  const sig = catalogSyncSignature(email, profile);
  if (!options?.force && syncedCatalogProfileKeys.has(sig)) {
    return;
  }
  try {
    await syncOnboardedCatalogUser({
      email,
      nickname: profile.nickname,
      phone: profile.phone,
      ownerVerified: Boolean(profile.ownerVerified),
    });
    if (syncedCatalogProfileKeys.size >= SYNCED_CATALOG_KEYS_MAX) {
      syncedCatalogProfileKeys.clear();
    }
    syncedCatalogProfileKeys.add(sig);
  } catch (error) {
    console.error("catalog user sync failed", email, error);
  }
}

export async function ensureUserProfile(email: string): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const existing = await getRedis().get<StoredProfile>(profileKey(normalized));
  if (existing) {
    const profile = toUserProfile(normalized, existing);
    await syncCatalogListing(normalized, profile);
    return profile;
  }

  const profile: StoredProfile = {
    nickname: defaultNickname(normalized),
    phone: null,
    interestRegions: [],
    ownerVerified: false,
    ownerVerifiedAt: null,
    ownerUnlockSources: [],
    ownerSpaceCompletedOnce: false,
    autoLikeNewStores: true,
    hasAvatar: false,
    avatarVersion: 0,
  };
  await getRedis().set(profileKey(normalized), profile);
  const next = toUserProfile(normalized, profile);
  await syncCatalogListing(normalized, next, { force: true });
  return next;
}

export async function buildAuthUser(email: string): Promise<AuthUser> {
  const { listStoreStaffForStaffEmail } = await import("@/lib/store-staff");
  const { userHasProfitManagementAccess } = await import("@/lib/admin-catalog");
  const [profile, canOwnerVerify, staffRows, spaces] = await Promise.all([
    ensureUserProfile(email),
    isEmailMatchedSpaceCandidate(email),
    listStoreStaffForStaffEmail(email),
    listCatalogSpaces(),
  ]);
  const hasStaffDesk = staffRows.length > 0;
  const activeStaffRows = staffRows.filter((row) => row.status === "active");
  const activeStaffSpaceIds = activeStaffRows.map((row) => row.spaceId);
  const hasActiveStaffDesk = activeStaffSpaceIds.length > 0;
  const hasActiveSupervisorDesk = activeStaffRows.some(
    (row) => row.role === "supervisor",
  );
  const hasProfitManagement = await userHasProfitManagementAccess(email, {
    activeStaffSpaceIds,
    spaces,
  });
  return authUserFromProfile(email, profile, resolveUserRole(email), {
    canOwnerVerify,
    hasStaffDesk,
    hasActiveStaffDesk,
    hasActiveSupervisorDesk,
    hasProfitManagement,
  });
}

export async function markOwnerVerified(
  email: string,
  options: { source: OwnerUnlockSource },
): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const alreadyVerified = Boolean(current.ownerVerified);
  const next = toStoredProfile({
    ...current,
    ownerVerified: true,
    // Keep the first unlock instant in this cycle; append channels for max window.
    ownerVerifiedAt: alreadyVerified
      ? current.ownerVerifiedAt || new Date().toISOString()
      : new Date().toISOString(),
    ownerUnlockSources: mergeOwnerUnlockSources(
      normalizeOwnerUnlockSources(current.ownerUnlockSources),
      options.source,
    ),
    // New unlock cycle must complete a store again (re-invite after demotion).
    ownerSpaceCompletedOnce: alreadyVerified
      ? current.ownerSpaceCompletedOnce
      : false,
  });
  await getRedis().set(profileKey(normalized), next);
  const profile = toUserProfile(normalized, next);
  await syncCatalogListing(normalized, profile);
  return profile;
}

/**
 * Clear 사장님 인증 (owner demotion / revoke).
 * Also clears completed-once so a later re-invite starts a fresh onboarding timer.
 */
export async function clearOwnerVerified(email: string): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const next = toStoredProfile({
    ...current,
    ownerVerified: false,
    ownerVerifiedAt: null,
    ownerUnlockSources: [],
    ownerSpaceCompletedOnce: false,
  });
  await getRedis().set(profileKey(normalized), next);
  const profile = toUserProfile(normalized, next);
  await syncCatalogListing(normalized, profile, { force: true });
  return profile;
}

/**
 * Onboarding auto-demotion exemption for the current unlock cycle
 * (cleared on demotion / clearOwnerVerified).
 */
export async function markOwnerSpaceCompletedOnce(
  email: string,
): Promise<UserProfile | null> {
  const normalized = normalizeEmail(email);
  if (!normalized.includes("@")) {
    return null;
  }
  const current = await ensureUserProfile(normalized);
  if (current.ownerSpaceCompletedOnce) {
    return current;
  }
  const next = toStoredProfile({
    ...current,
    ownerSpaceCompletedOnce: true,
  });
  await getRedis().set(profileKey(normalized), next);
  return toUserProfile(normalized, next);
}

export async function updateNickname(
  email: string,
  nickname: string,
): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const next = toStoredProfile({
    ...current,
    nickname: normalizeNickname(nickname, normalized),
  });
  await getRedis().set(profileKey(normalized), next);
  const profile = toUserProfile(normalized, next);
  await syncCatalogListing(normalized, profile);
  // Fan out denormalized display names so calendars / chats / costs / memos match.
  try {
    const { syncGuestNicknameAcrossReservations } = await import(
      "@/lib/reservation-request-store"
    );
    const { syncProfitCostAuthorNickname } = await import(
      "@/lib/profit-cost-store"
    );
    const { syncGuestMemoAuthorNickname } = await import(
      "@/lib/guest-memo-store"
    );
    await Promise.all([
      syncGuestNicknameAcrossReservations(normalized, profile.nickname),
      syncProfitCostAuthorNickname(normalized, profile.nickname),
      syncGuestMemoAuthorNickname(normalized, profile.nickname),
    ]);
  } catch (error) {
    console.error("nickname fan-out failed", normalized, error);
  }
  return profile;
}

/**
 * True when another account already has this verified mobile number.
 * Same account re-verifying its own number is allowed.
 */
export async function isPhoneHeldByOtherAccount(
  phone: string,
  email: string,
): Promise<boolean> {
  const digits = normalizePhone(phone);
  const owner = normalizeEmail(email);
  if (!digits || !owner) {
    return false;
  }
  // listCatalogUsers backfills phones from auth profiles first.
  const users = await listCatalogUsers();
  return users.some((user) => {
    if (normalizeEmail(user.email) === owner) {
      return false;
    }
    return normalizePhone(user.phone || "") === digits;
  });
}

export async function updatePhone(
  email: string,
  phone: string,
): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const next = toStoredProfile({
    ...current,
    phone: normalizePhone(phone),
  });
  await getRedis().set(profileKey(normalized), next);
  const profile = toUserProfile(normalized, next);
  await syncCatalogListing(normalized, profile);
  return profile;
}

export async function clearPhone(email: string): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const next = toStoredProfile({
    ...current,
    phone: null,
  });
  await getRedis().set(profileKey(normalized), next);
  const profile = toUserProfile(normalized, next);
  await syncCatalogListing(normalized, profile);
  return profile;
}

export async function updateInterestRegions(
  email: string,
  interestRegions: string[],
): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const next = toStoredProfile({
    ...current,
    interestRegions: normalizeInterestRegions(interestRegions),
  });
  await getRedis().set(profileKey(normalized), next);
  const profile = toUserProfile(normalized, next);
  await syncCatalogListing(normalized, profile);
  return profile;
}

export async function updateAutoLikeNewStores(
  email: string,
  enabled: boolean,
): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const next = toStoredProfile({
    ...current,
    autoLikeNewStores: enabled,
  });
  await getRedis().set(profileKey(normalized), next);
  return toUserProfile(normalized, next);
}

/**
 * Emails (normalized) whose auto-like-new-stores setting is on.
 * Accounts without a stored profile count as on (default).
 */
export async function filterAutoLikeNewStoresEnabled(
  emails: readonly string[],
): Promise<string[]> {
  const unique = [
    ...new Set(
      emails
        .map((email) => normalizeEmail(email))
        .filter((email) => email.includes("@")),
    ),
  ];
  if (unique.length === 0) {
    return [];
  }
  const keys = unique.map((email) => profileKey(email));
  const rows = (await getRedis().mget(...keys)) as Array<StoredProfile | null>;
  return unique.filter((_, index) => rows[index]?.autoLikeNewStores !== false);
}

export async function saveAvatarWebp(
  email: string,
  webpBytes: Uint8Array,
): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  const next = toStoredProfile({
    ...current,
    hasAvatar: true,
    avatarVersion: current.avatarVersion + 1,
  });
  const base64 = Buffer.from(webpBytes).toString("base64");
  await getRedis().set(avatarKey(normalized), base64);
  await getRedis().set(profileKey(normalized), next);
  return toUserProfile(normalized, next);
}

export async function getAvatarWebpBytes(
  email: string,
): Promise<Uint8Array | null> {
  const base64 = await getRedis().get<string>(avatarKey(email));
  if (!base64) {
    return null;
  }
  return new Uint8Array(Buffer.from(base64, "base64"));
}

export async function clearAvatar(email: string): Promise<UserProfile> {
  const normalized = normalizeEmail(email);
  const current = await ensureUserProfile(normalized);
  await getRedis().del(avatarKey(normalized));
  const next = toStoredProfile({
    ...current,
    hasAvatar: false,
    avatarVersion: current.avatarVersion + 1,
  });
  await getRedis().set(profileKey(normalized), next);
  return toUserProfile(normalized, next);
}
