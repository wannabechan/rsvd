/**
 * Admin catalog in Redis: spaces + platform users.
 * Seeds 7 stores and 15 sample-grade users with random 단골 links once.
 */

import { buildSeedAdminSpaces } from "@/data/admin-spaces";
import { buildSeedSampleUsers } from "@/data/admin-users";
import { SAMPLE_SPACES, sampleAvatarForUserId } from "@/data/spaces";
import {
  adminSpaceRequiredFieldsError,
  adminSpaceRequiredFieldValuesFromEditable,
  adminSpaceReservationCount,
  createEmptyWeekSchedule,
  formatSpaceAddress,
  formatWeeklyHoursLines,
  inviteHandleFromSpaceName,
  isOwnerDemotionDeactivated,
  isSpacePurgeDue,
  normalizeAddressDetail,
  normalizeNoticesText,
  normalizeSpaceCreatedAt,
  SPACE_INVITE_CHANNEL_DEFAULT,
  SPACE_MENU_IMAGES_MAX,
  normalizeSpaceNameForCompare,
  SPACE_OTHER_IMAGES_MAX,
  syncAdminSpaceStats,
  withCandidateApplicantAsLiker,
  withInviteFields,
  withOwnerDemotionDeactivation,
  type AdminSpace,
  type ExceptionDateRange,
  type WeekdayKey,
  type WeekdaySchedule,
} from "@/domain/admin-space";
import type { OwnerPlaylistLink } from "@/domain/owner-playlist";
import {
  DEFAULT_PLATFORM_USER_GRADE,
  normalizeAdminUser,
  normalizePlatformUserGrade,
  platformUserGradeRank,
  preferHigherPrivilegeGrade,
  type AdminUser,
  type PlatformUserGrade,
} from "@/domain/admin-user";
import {
  avatarPublicPath,
  defaultNickname,
  emailFromUserId,
  normalizeEmail,
  userIdFromEmail,
} from "@/domain/auth";
import { clampPartySizeWithRsvClubMax } from "@/domain/rsvclub-integration";
import { candidateHandlesMatch } from "@/domain/admin-space-candidate";
import type { BusinessRegistration } from "@/domain/business-registration";
import {
  computeViewerSpaceAffinityScores,
  createSpaceId,
  isSpacePublicId,
  spaceRegularsToAvatarStack,
  type SpaceItem,
  type SpaceRegularMember,
} from "@/domain/space";
import { applyOwnerSpaceOrder } from "@/domain/owner-space-order";
import { resolveUserRole } from "@/lib/admin";
import { getOwnerSpaceOrderIds } from "@/lib/owner-space-order-store";
import { processSpaceImageToWebp } from "@/lib/process-space-image";
import { cache } from "react";
import { getRedis, isRedisConfigured } from "@/lib/redis";
import { fetchRemoteImageBytes } from "@/lib/safe-remote-image-fetch";
import {
  isStoredSpaceImageUrl,
  saveSpaceImageWebp,
} from "@/lib/space-image-store";

const SPACES_KEY = "rsvd:catalog:spaces";
const USERS_KEY = "rsvd:catalog:users";
/** Bump when seed shape / avatar-stack logic changes so Redis re-seeds. */
const SEEDED_KEY = "rsvd:catalog:seeded:v6";
/** One-time clear of seeded weekly hours across existing catalog spaces. */
const HOURS_CLEARED_KEY = "rsvd:catalog:hours-cleared:v1";
/** One-time migrate remote gallery URLs into stored WebP assets. */
const IMAGES_STORED_KEY = "rsvd:catalog:images-stored:v1";
/** One-time backfill invite channel/handle on existing catalog spaces. */
const INVITE_FIELDS_KEY = "rsvd:catalog:space-invite-fields:v1";
/** One-time remap slug / legacy ids → 12-char opaque public ids. */
const PUBLIC_IDS_KEY = "rsvd:catalog:space-public-ids:v1";
/** Clear store-owner self-likes on any space they admin. */
const OWNER_SELF_LIKE_REPAIR_KEY = "rsvd:catalog:owner-self-like-repair:v2";
/** One-time removal of the deleted sample store + its reservation chats. */
const SAMPLE_SPACE_REMOVED_KEY =
  "rsvd:catalog:repair:remove-sample-atelier-nori:v1";
const REMOVED_SAMPLE_SPACE_ID = "n8f4h6j2c5vd";
const PROFILE_KEY_PREFIX = "rsvd:user:profile:";
const PASSWORD_KEY_PREFIX = "rsvd:user:password:";
/** Same key as admin-space-candidates — read-only founding-liker repair. */
const CANDIDATES_KEY = "rsvd:catalog:space-candidates:v1";

function mulberry32(seed: number) {
  return function next() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function maxIsoTimestamp(values: string[]): string {
  let best = "";
  let bestMs = 0;
  for (const value of values) {
    const ms = Date.parse(value) || 0;
    if (ms > bestMs) {
      bestMs = ms;
      best = value;
    }
  }
  return best;
}

function attachRandomRegulars(
  spaces: AdminSpace[],
  users: AdminUser[],
): AdminSpace[] {
  const sampleUsers = users.filter((user) => user.grade === "sample");
  const rand = mulberry32(20261127);
  const now = Date.parse("2025-11-27T18:00:00.000Z");

  return spaces.map((space, spaceIndex) => {
    const count = 1 + Math.floor(rand() * Math.min(8, sampleUsers.length));
    const shuffled = [...sampleUsers].sort(() => rand() - 0.5);
    const picked = shuffled.slice(0, count);

    const regularMembers: SpaceRegularMember[] = picked.map((user, memberIndex) => {
      const likedAt = new Date(
        now -
          spaceIndex * 3_600_000 -
          memberIndex * 900_000 -
          Math.floor(rand() * 600_000),
      ).toISOString();
      return {
        userId: user.id,
        likedAt,
        // No real reservation history yet — keep empty until bookings exist.
        lastReservedAt: "",
        imageUrl: sampleAvatarForUserId(user.id),
      };
    });

    const regularUserIds = regularMembers.map((member) => member.userId);
    const lastLikedAt = maxIsoTimestamp(
      regularMembers.map((member) => member.likedAt),
    );

    return {
      ...space,
      regularUserIds,
      regularMembers,
      lastReservedAt: "",
      lastLikedAt,
      currentReservationCount: 0,
      totalReservationCount: Number(space.totalReservationCount) || 0,
    };
  });
}

function normalizeRegularMembers(space: AdminSpace): SpaceRegularMember[] {
  if (space.regularMembers?.length) {
    return space.regularMembers;
  }
  // Legacy seed rows: ids only — synthesize members so avatar count still matches likes.
  return (space.regularUserIds ?? []).map((userId, index) => ({
    userId,
    likedAt: space.lastLikedAt || new Date(0).toISOString(),
    lastReservedAt: index === 0 ? space.lastReservedAt || "" : "",
    imageUrl: sampleAvatarForUserId(userId),
  }));
}

/** Process-local: one-shot catalog seed/migrations need not re-hit Redis every request. */
let adminCatalogSeededSettled = false;
let adminCatalogSeedInFlight: Promise<void> | null = null;

export async function ensureAdminCatalogSeeded(): Promise<void> {
  if (!isRedisConfigured() || adminCatalogSeededSettled) {
    return;
  }
  if (adminCatalogSeedInFlight) {
    return adminCatalogSeedInFlight;
  }

  const run = (async () => {
    const redis = getRedis();
    // Fast path: check all one-shot seed/repair markers in a single MGET.
    const markers = (await redis.mget(
      SEEDED_KEY,
      HOURS_CLEARED_KEY,
      IMAGES_STORED_KEY,
      INVITE_FIELDS_KEY,
      PUBLIC_IDS_KEY,
      OWNER_SELF_LIKE_REPAIR_KEY,
      SAMPLE_SPACE_REMOVED_KEY,
    )) as Array<string | null>;
    if (markers.every(Boolean)) {
      adminCatalogSeededSettled = true;
      return;
    }

    const seeded = markers[0];
    if (seeded) {
      await Promise.all([
        markers[1] ? Promise.resolve() : ensureWeeklyHoursCleared(),
        markers[2] ? Promise.resolve() : ensureSpaceImagesStored(),
        markers[3] ? Promise.resolve() : ensureSpaceInviteFields(),
        markers[4] ? Promise.resolve() : ensureSpacePublicIds(),
        markers[5] ? Promise.resolve() : ensureOwnerSelfLikesCleared(),
      ]);
      // Sequential: rewrites SPACES_KEY, so it must not race the repairs above.
      if (!markers[6]) {
        await ensureRemovedSampleSpaceDeleted();
      }
      adminCatalogSeededSettled = true;
      return;
    }

    const users = buildSeedSampleUsers(15);
    const spaces = attachRandomRegulars(buildSeedAdminSpaces(), users);

    await redis.set(USERS_KEY, users);
    await redis.set(SPACES_KEY, spaces);
    await redis.set(SEEDED_KEY, new Date().toISOString());
    await redis.set(HOURS_CLEARED_KEY, new Date().toISOString());
    await redis.set(INVITE_FIELDS_KEY, new Date().toISOString());
    await redis.set(PUBLIC_IDS_KEY, new Date().toISOString());
    await ensureSpaceImagesStored();
    adminCatalogSeededSettled = true;
  })();

  adminCatalogSeedInFlight = run;
  try {
    await run;
  } finally {
    if (adminCatalogSeedInFlight === run) {
      adminCatalogSeedInFlight = null;
    }
  }
}

async function ensureSpaceInviteFields(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(INVITE_FIELDS_KEY);
  if (done) {
    return;
  }
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const next = spaces.map((space) =>
    syncAdminSpaceStats(
      withInviteFields({
        ...space,
        inviteChannel:
          typeof space.inviteChannel === "string" && space.inviteChannel.trim()
            ? space.inviteChannel
            : SPACE_INVITE_CHANNEL_DEFAULT,
        inviteHandle:
          typeof space.inviteHandle === "string" && space.inviteHandle.trim()
            ? space.inviteHandle
            : inviteHandleFromSpaceName(space.name),
      }),
    ),
  );
  await redis.set(SPACES_KEY, next);
  await redis.set(INVITE_FIELDS_KEY, new Date().toISOString());
}

/**
 * Remap legacy name-like / `space-…` ids to opaque 12-char public ids.
 * Updates candidate `spaceId` references in the same pass.
 */
async function ensureSpacePublicIds(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(PUBLIC_IDS_KEY);
  if (done) {
    return;
  }

  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const used = new Set<string>();
  const idMap = new Map<string, string>();

  function nextUniqueId(preferred?: string): string {
    let candidate =
      preferred && isSpacePublicId(preferred) && !used.has(preferred)
        ? preferred
        : createSpaceId();
    while (used.has(candidate)) {
      candidate = createSpaceId();
    }
    used.add(candidate);
    return candidate;
  }

  const nextSpaces = spaces.map((space) => {
    if (isSpacePublicId(space.id) && !used.has(space.id)) {
      used.add(space.id);
      return space;
    }
    const sampleMatch = SAMPLE_SPACES.find((row) => row.name === space.name);
    const nextId = nextUniqueId(sampleMatch?.id);
    idMap.set(space.id, nextId);
    return { ...space, id: nextId };
  });

  if (idMap.size > 0) {
    await redis.set(SPACES_KEY, nextSpaces);
    const candidates =
      (await redis.get<Array<{ spaceId?: string }>>(CANDIDATES_KEY)) ?? [];
    let candidatesChanged = false;
    const nextCandidates = candidates.map((row) => {
      const oldId = typeof row.spaceId === "string" ? row.spaceId : "";
      const mapped = oldId ? idMap.get(oldId) : undefined;
      if (!mapped) {
        return row;
      }
      candidatesChanged = true;
      return { ...row, spaceId: mapped };
    });
    if (candidatesChanged) {
      await redis.set(CANDIDATES_KEY, nextCandidates);
    }
  }

  await redis.set(PUBLIC_IDS_KEY, new Date().toISOString());
}

async function ensureWeeklyHoursCleared(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const cleared = await redis.get<string>(HOURS_CLEARED_KEY);
  if (cleared) {
    return;
  }
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const next = spaces.map((space) => ({
    ...space,
    weeklyHours: createEmptyWeekSchedule(),
  }));
  await redis.set(SPACES_KEY, next);
  await redis.set(HOURS_CLEARED_KEY, new Date().toISOString());
}

async function ingestRemoteImageUrl(url: string): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed) {
    return "";
  }
  if (isStoredSpaceImageUrl(trimmed)) {
    return trimmed;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  const bytes = await fetchRemoteImageBytes(trimmed);
  const webp = await processSpaceImageToWebp(bytes);
  const saved = await saveSpaceImageWebp(webp);
  return saved.url;
}

async function migrateSpaceImageFields(space: AdminSpace): Promise<AdminSpace> {
  const heroImage = space.heroImage
    ? await ingestRemoteImageUrl(space.heroImage)
    : "";
  const menuImages: string[] = [];
  for (const url of space.menuImages.slice(0, SPACE_MENU_IMAGES_MAX)) {
    const next = await ingestRemoteImageUrl(url);
    if (next) {
      menuImages.push(next);
    }
  }
  const otherImages: string[] = [];
  for (const url of space.otherImages.slice(0, SPACE_OTHER_IMAGES_MAX)) {
    const next = await ingestRemoteImageUrl(url);
    if (next) {
      otherImages.push(next);
    }
  }
  return {
    ...space,
    heroImage,
    menuImages,
    otherImages,
  };
}

function spaceNeedsImageMigration(space: AdminSpace): boolean {
  const urls = [
    space.heroImage,
    ...space.menuImages,
    ...space.otherImages,
  ].filter(Boolean);
  return urls.some(
    (url) => /^https?:\/\//i.test(url) && !isStoredSpaceImageUrl(url),
  );
}

async function ensureSpaceImagesStored(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(IMAGES_STORED_KEY);
  if (done) {
    return;
  }

  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  let pendingRemote = false;
  const next = [...spaces];

  for (let index = 0; index < next.length; index += 1) {
    const space = next[index];
    if (!spaceNeedsImageMigration(space)) {
      continue;
    }
    try {
      const migrated = await migrateSpaceImageFields(space);
      next[index] = migrated;
      if (spaceNeedsImageMigration(migrated)) {
        pendingRemote = true;
      }
      // Persist per space so a serverless timeout can resume later.
      await redis.set(SPACES_KEY, next);
    } catch (error) {
      console.error("space image migrate failed", space.id, error);
      pendingRemote = true;
    }
  }

  if (!pendingRemote) {
    await redis.set(IMAGES_STORED_KEY, new Date().toISOString());
  }
}

export async function listCatalogSpaces(): Promise<AdminSpace[]> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    return attachRandomRegulars(
      buildSeedAdminSpaces(),
      buildSeedSampleUsers(15),
    ).map(syncAdminSpaceStats);
  }
  // One-shot repairs already run inside ensureAdminCatalogSeeded (seeded path).
  const spaces = await getRedis().get<AdminSpace[]>(SPACES_KEY);
  return (spaces ?? []).map(syncAdminSpaceStats);
}

/** Request-scoped catalog snapshot for public list/detail reads. */
export const listCatalogSpacesCached = cache(listCatalogSpaces);

/**
 * One-shot: delete the removed sample store (Atelier Nori) from the catalog
 * plus every reservation thread / inbox reference / candidate row for it.
 */
async function ensureRemovedSampleSpaceDeleted(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(SAMPLE_SPACE_REMOVED_KEY);
  if (done) {
    return;
  }
  const spaceId = REMOVED_SAMPLE_SPACE_ID;
  const prefix = `${spaceId}:`;

  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const next = spaces.filter((space) => space.id !== spaceId);
  if (next.length !== spaces.length) {
    await redis.set(SPACES_KEY, next);
  }

  // Reservation threads: rsvd:rr:thread:{spaceId}:{guestEmail}
  const threadKeys = await redis.keys(`rsvd:rr:thread:${prefix}*`);
  for (let offset = 0; offset < threadKeys.length; offset += 100) {
    await redis.del(...threadKeys.slice(offset, offset + 100));
  }

  // Owner/guest inbox id lists hold "{spaceId}:{guestEmail}" entries.
  for (const inboxPrefix of ["rsvd:rr:inbox:", "rsvd:rr:guest-inbox:"]) {
    const inboxKeys = await redis.keys(`${inboxPrefix}*`);
    for (const key of inboxKeys) {
      const ids = (await redis.get<string[]>(key)) ?? [];
      if (!ids.some((id) => typeof id === "string" && id.startsWith(prefix))) {
        continue;
      }
      const kept = ids.filter(
        (id) => !(typeof id === "string" && id.startsWith(prefix)),
      );
      if (kept.length === 0) {
        await redis.del(key);
      } else {
        await redis.set(key, kept);
      }
    }
  }

  // Founding candidates that pointed at the removed store.
  const candidates = await redis.get<
    Array<{ spaceId?: string; requesterEmail?: string }> | null
  >(CANDIDATES_KEY);
  if (Array.isArray(candidates)) {
    const kept = candidates.filter((row) => row?.spaceId !== spaceId);
    if (kept.length !== candidates.length) {
      await redis.set(CANDIDATES_KEY, kept);
    }
  }

  await redis.set(SAMPLE_SPACE_REMOVED_KEY, new Date().toISOString());
}

/**
 * One-shot: remove each space's adminEmail from that space's regularMembers.
 * Store owners cannot be 단골 on their own matched store.
 */
async function ensureOwnerSelfLikesCleared(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const done = await redis.get<string>(OWNER_SELF_LIKE_REPAIR_KEY);
  if (done) {
    return;
  }

  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  let changed = false;
  const next = spaces.map((space) => {
    const adminEmail = normalizeEmail(space.adminEmail);
    if (!adminEmail) {
      return space;
    }
    const ownerUserId = userIdFromEmail(adminEmail);
    const members = normalizeRegularMembers(space);
    const filtered = members.filter((member) => member.userId !== ownerUserId);
    if (filtered.length === members.length) {
      return space;
    }
    changed = true;
    return syncAdminSpaceStats({
      ...space,
      regularMembers: filtered,
      lastLikedAt:
        filtered.length > 0
          ? maxIsoTimestamp(filtered.map((member) => member.likedAt))
          : "",
    });
  });

  if (changed) {
    await redis.set(SPACES_KEY, next);
  }
  await redis.set(OWNER_SELF_LIKE_REPAIR_KEY, new Date().toISOString());
}

export async function getCatalogSpaceById(
  id: string,
): Promise<AdminSpace | null> {
  const spaces = await listCatalogSpaces();
  return spaces.find((space) => space.id === id) ?? null;
}

/**
 * Catalog space whose invite channel + handle match the 단골 등록 요청 input.
 * Handle match ignores `@` and case (same rules as candidate handles).
 */
export async function findCatalogSpaceByInvite(
  channel: string,
  handle: string,
): Promise<AdminSpace | null> {
  const trimmedChannel = channel.trim();
  const trimmedHandle = handle.trim();
  if (!trimmedChannel || !trimmedHandle) {
    return null;
  }
  const spaces = await listCatalogSpaces();
  return (
    spaces.find((space) => {
      const synced = withInviteFields(syncAdminSpaceStats(space));
      return (
        synced.inviteChannel.trim() === trimmedChannel &&
        candidateHandlesMatch(synced.inviteHandle, trimmedHandle)
      );
    }) ?? null
  );
}

/** Space owned by this admin email (owner-verified owner-grade match). */
async function resolveApplicantLikerImageUrl(
  email: string,
  _userId: string,
): Promise<string> {
  const map = await loadProfileAvatarUrlMap([email]);
  return map.get(normalizeEmail(email)) || "";
}

/**
 * Batch-read profile avatar URLs (one MGET). Empty string = no photo.
 * Dedupes emails; safe to call with large member lists across spaces.
 */
async function loadProfileAvatarUrlMap(
  emails: readonly string[],
): Promise<Map<string, string>> {
  const unique = [
    ...new Set(
      emails
        .map((email) => normalizeEmail(email))
        .filter((email) => email.includes("@")),
    ),
  ];
  const map = new Map<string, string>();
  if (unique.length === 0 || !isRedisConfigured()) {
    return map;
  }
  try {
    const keys = unique.map((email) => `${PROFILE_KEY_PREFIX}${email}`);
    const rows = (await getRedis().mget(...keys)) as Array<{
      hasAvatar?: boolean;
      avatarVersion?: number;
    } | null>;
    for (let index = 0; index < unique.length; index += 1) {
      const email = unique[index]!;
      const stored = rows[index];
      map.set(
        email,
        stored?.hasAvatar
          ? avatarPublicPath(email, Number(stored.avatarVersion) || 0)
          : "",
      );
    }
  } catch {
    // Leave map empty — callers keep stored member imageUrl / initials.
  }
  return map;
}

/** Refresh real-user avatar URLs from profiles; keep sample ids unchanged. */
async function enrichRegularMembersForPublic(
  members: SpaceRegularMember[],
  avatarByEmail?: Map<string, string>,
): Promise<SpaceRegularMember[]> {
  const map =
    avatarByEmail ??
    (await loadProfileAvatarUrlMap(
      members
        .map((member) => emailFromUserId(member.userId))
        .filter((email): email is string => Boolean(email)),
    ));
  return members.map((member) => {
    const email = emailFromUserId(member.userId);
    if (!email) {
      return member;
    }
    if (!map.has(normalizeEmail(email))) {
      return member;
    }
    const imageUrl = map.get(normalizeEmail(email)) || "";
    if (imageUrl === member.imageUrl) {
      return member;
    }
    return { ...member, imageUrl };
  });
}

/** Same liker avatar enrichment used for public stacks (owner home parity). */
async function enrichAdminSpaceLikerImages(
  space: AdminSpace,
  avatarByEmail?: Map<string, string>,
): Promise<AdminSpace> {
  const members = await enrichRegularMembersForPublic(
    normalizeRegularMembers(space),
    avatarByEmail,
  );
  return syncAdminSpaceStats({
    ...space,
    regularMembers: members,
    regularUserIds: members.map((member) => member.userId),
  });
}

async function lookupRequesterEmailForSpace(
  spaceId: string,
): Promise<string> {
  if (!isRedisConfigured() || !spaceId.trim()) {
    return "";
  }
  try {
    const rows =
      (await getRedis().get<Array<{ spaceId?: string; requesterEmail?: string }>>(
        CANDIDATES_KEY,
      )) ?? [];
    const match = rows.find((row) => row.spaceId === spaceId);
    return normalizeEmail(match?.requesterEmail ?? "");
  } catch {
    return "";
  }
}

/**
 * Persist 단골 등록 요청자 as liker on candidate-created spaces.
 * Never treat adminEmail (매장 계정) as the founding liker.
 */
async function ensureApplicantLikerPersisted(
  space: AdminSpace,
): Promise<AdminSpace> {
  if (!space.createdFromCandidate) {
    return syncAdminSpaceStats(space);
  }

  let foundingEmail = normalizeEmail(space.foundingApplicantEmail || "");
  if (!foundingEmail) {
    foundingEmail = await lookupRequesterEmailForSpace(space.id);
  }
  if (!foundingEmail) {
    // No requester on record — drop mistaken store-owner-only auto liker.
    return persistSpaceIfChanged(
      space,
      stripOwnerOnlyAutoLiker(syncAdminSpaceStats(space)),
    );
  }

  const foundingUserId = userIdFromEmail(foundingEmail);
  // Founder unliked on purpose — do not auto-add them back.
  if (
    (space.formerRegularMembers ?? []).some(
      (member) => member.userId === foundingUserId,
    )
  ) {
    return syncAdminSpaceStats(space);
  }
  const imageUrl = await resolveApplicantLikerImageUrl(
    foundingEmail,
    foundingUserId,
  );
  const withFounding: AdminSpace = {
    ...stripMistakenOwnerAutoLiker(space),
    foundingApplicantEmail: foundingEmail,
  };
  const next = withCandidateApplicantAsLiker(withFounding, {
    userId: foundingUserId,
    imageUrl,
  });
  return persistSpaceIfChanged(space, next);
}

/** Remove auto-seeded 매장 계정 liker when founding requester is someone else. */
function stripMistakenOwnerAutoLiker(space: AdminSpace): AdminSpace {
  const adminEmail = normalizeEmail(space.adminEmail);
  const foundingEmail = normalizeEmail(space.foundingApplicantEmail || "");
  if (!adminEmail || !foundingEmail || adminEmail === foundingEmail) {
    return space;
  }
  const adminUserId = userIdFromEmail(adminEmail);
  const members = (space.regularMembers ?? []).filter((member) => {
    if (member.userId !== adminUserId) {
      return true;
    }
    // Keep owner only if they have a real reservation on record.
    return Boolean(member.lastReservedAt?.trim());
  });
  if (members.length === (space.regularMembers ?? []).length) {
    return space;
  }
  return syncAdminSpaceStats({
    ...space,
    regularMembers: members,
    lastLikedAt:
      members.length > 0
        ? space.lastLikedAt
        : "",
  });
}

/** When requester is unknown, clear sole auto-liker that is the store admin. */
function stripOwnerOnlyAutoLiker(space: AdminSpace): AdminSpace {
  const adminEmail = normalizeEmail(space.adminEmail);
  if (!adminEmail) {
    return space;
  }
  const adminUserId = userIdFromEmail(adminEmail);
  const members = space.regularMembers ?? [];
  if (
    members.length === 1 &&
    members[0].userId === adminUserId &&
    !members[0].lastReservedAt?.trim()
  ) {
    return syncAdminSpaceStats({
      ...space,
      regularMembers: [],
      lastLikedAt: "",
    });
  }
  return space;
}

async function persistSpaceIfChanged(
  before: AdminSpace,
  next: AdminSpace,
): Promise<AdminSpace> {
  const beforeKey = JSON.stringify({
    members: before.regularMembers ?? [],
    ids: before.regularUserIds ?? [],
    lastLikedAt: before.lastLikedAt ?? "",
    lastReservedAt: before.lastReservedAt ?? "",
    foundingApplicantEmail: before.foundingApplicantEmail ?? "",
    former: before.formerRegularMembers ?? [],
  });
  const afterKey = JSON.stringify({
    members: next.regularMembers ?? [],
    ids: next.regularUserIds ?? [],
    lastLikedAt: next.lastLikedAt ?? "",
    lastReservedAt: next.lastReservedAt ?? "",
    foundingApplicantEmail: next.foundingApplicantEmail ?? "",
    former: next.formerRegularMembers ?? [],
  });
  if (beforeKey === afterKey) {
    return next;
  }
  if (!isRedisConfigured()) {
    return next;
  }
  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((row) => row.id === next.id);
  if (index < 0) {
    return next;
  }
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return next;
}

export async function getCatalogSpaceByAdminEmail(
  email: string,
): Promise<AdminSpace | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }
  const matches = (await listCatalogSpaces()).filter(
    (space) => normalizeEmail(space.adminEmail) === normalized,
  );
  if (matches.length === 0) {
    return null;
  }
  if (matches.length === 1) {
    return enrichAdminSpaceLikerImages(
      await ensureApplicantLikerPersisted(matches[0]),
    );
  }
  matches.sort((a, b) => {
    if (a.active !== b.active) {
      return a.active ? -1 : 1;
    }
    const aMs = Date.parse(normalizeSpaceCreatedAt(a)) || 0;
    const bMs = Date.parse(normalizeSpaceCreatedAt(b)) || 0;
    return bMs - aMs;
  });
  return enrichAdminSpaceLikerImages(
    await ensureApplicantLikerPersisted(matches[0]),
  );
}

/** All spaces matched to an owner account, most-recently-created first. */
export async function listCatalogSpacesByAdminEmail(
  email: string,
): Promise<AdminSpace[]> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return [];
  }
  const matches = (await listCatalogSpaces()).filter((space) => {
    if (normalizeEmail(space.adminEmail) !== normalized) {
      return false;
    }
    // Demotion-scheduled rows are not re-usable drafts for re-onboarding.
    return !isOwnerDemotionDeactivated(space);
  });
  matches.sort((a, b) => {
    const aMs = Date.parse(normalizeSpaceCreatedAt(a)) || 0;
    const bMs = Date.parse(normalizeSpaceCreatedAt(b)) || 0;
    return bMs - aMs;
  });
  // Owner-chosen thumbnail order (when set) overrides newest-first default.
  const orderedMatches = applyOwnerSpaceOrder(
    matches,
    await getOwnerSpaceOrderIds(normalized),
  );
  const persistedSpaces = await Promise.all(
    orderedMatches.map((space) => ensureApplicantLikerPersisted(space)),
  );
  const allMemberEmails = persistedSpaces.flatMap((space) =>
    normalizeRegularMembers(space)
      .map((member) => emailFromUserId(member.userId))
      .filter((memberEmail): memberEmail is string => Boolean(memberEmail)),
  );
  const avatarByEmail = await loadProfileAvatarUrlMap(allMemberEmails);
  return Promise.all(
    persistedSpaces.map((space) =>
      enrichAdminSpaceLikerImages(space, avatarByEmail),
    ),
  );
}

/**
 * Lightweight owned profit-enabled space ids (no liker/image enrichment).
 * Prefer this for cost-name match / rename hot paths.
 */
export async function listOwnedProfitEnabledSpaceIds(
  email: string,
): Promise<string[]> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return [];
  }
  const spaces = await listCatalogSpaces();
  const out: string[] = [];
  for (const space of spaces) {
    if (normalizeEmail(space.adminEmail) !== normalized) {
      continue;
    }
    if (isOwnerDemotionDeactivated(space)) {
      continue;
    }
    if (!space.profitManagementEnabled) {
      continue;
    }
    const id = space.id.trim();
    if (id) {
      out.push(id);
    }
  }
  return out;
}

/**
 * True when the user owns or actively staffs any live store with
 * admin 손익관리 enabled (profile header profit symbol).
 * Demotion-deactivated stores do not count.
 */
export async function userHasProfitManagementAccess(
  email: string,
  options?: {
    activeStaffSpaceIds?: readonly string[];
    spaces?: readonly AdminSpace[];
  },
): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return false;
  }
  const spaces = options?.spaces ?? (await listCatalogSpaces());
  const profitSpaces = spaces.filter(
    (space) =>
      Boolean(space.profitManagementEnabled) &&
      !isOwnerDemotionDeactivated(space),
  );
  if (profitSpaces.length === 0) {
    return false;
  }
  if (
    profitSpaces.some(
      (space) => normalizeEmail(space.adminEmail) === normalized,
    )
  ) {
    return true;
  }
  let staffSpaceIds: Set<string>;
  if (options?.activeStaffSpaceIds) {
    staffSpaceIds = new Set(options.activeStaffSpaceIds);
  } else {
    const { listActiveStoreStaffSpaceIds } = await import("@/lib/store-staff");
    staffSpaceIds = new Set(await listActiveStoreStaffSpaceIds(normalized));
  }
  if (staffSpaceIds.size === 0) {
    return false;
  }
  return profitSpaces.some((space) => staffSpaceIds.has(space.id));
}

/**
 * Emails of users currently 단골 on any store of this owner account
 * (the candidates for auto-registering the owner's next new store).
 */
export async function listOwnerRegularEmails(
  adminEmail: string,
): Promise<string[]> {
  const owner = normalizeEmail(adminEmail);
  if (!owner) {
    return [];
  }
  const spaces = (await listCatalogSpaces()).filter(
    (space) => normalizeEmail(space.adminEmail) === owner,
  );
  const emails = new Set<string>();
  for (const space of spaces) {
    for (const member of normalizeRegularMembers(space)) {
      const email = emailFromUserId(member.userId);
      if (email && normalizeEmail(email) !== owner) {
        emails.add(normalizeEmail(email));
      }
    }
  }
  return [...emails];
}

/**
 * True when a *different* owner account already uses this business
 * registration number. The same account may reuse its own number across
 * stores. exceptSpaceId skips the store being edited (so reassigning it, or
 * re-saving it, never trips on itself). Legacy spaces without a stored
 * business registration never block anyone.
 */
export async function isBusinessRegistrationHeldByOtherAccount(
  registrationNumber: string,
  adminEmail: string,
  exceptSpaceId?: string,
): Promise<boolean> {
  const number = (registrationNumber || "").replace(/\D/g, "");
  const owner = normalizeEmail(adminEmail);
  if (!number) {
    return false;
  }
  const spaces = (await getRedis().get<AdminSpace[]>(SPACES_KEY)) ?? [];
  return spaces.some((space) => {
    if (space.id === exceptSpaceId) {
      return false;
    }
    const stored = space.businessRegistration;
    if (!stored) {
      return false;
    }
    const holder = normalizeEmail(space.adminEmail);
    return (
      Boolean(holder) &&
      holder !== owner &&
      (stored.registrationNumber || "").replace(/\D/g, "") === number
    );
  });
}

/**
 * True when this owner account already has a store with the same name
 * (comparison key from normalizeSpaceNameForCompare). exceptSpaceId skips
 * the store being edited so keeping its own name always passes.
 */
export async function hasDuplicateSpaceName(
  adminEmail: string,
  name: string,
  exceptSpaceId?: string,
): Promise<boolean> {
  const owner = normalizeEmail(adminEmail);
  const key = normalizeSpaceNameForCompare(name);
  if (!owner || !key) {
    return false;
  }
  const spaces = (await getRedis().get<AdminSpace[]>(SPACES_KEY)) ?? [];
  return spaces.some(
    (space) =>
      space.id !== exceptSpaceId &&
      normalizeEmail(space.adminEmail) === owner &&
      normalizeSpaceNameForCompare(space.name || "") === key,
  );
}

/** Owned space by explicit id, or the owner's matched store when id is omitted. */
export async function resolveOwnedCatalogSpace(
  email: string,
  spaceId?: string,
): Promise<AdminSpace | null> {
  const requestedId = spaceId?.trim() ?? "";
  return requestedId
    ? getOwnedCatalogSpaceById(email, requestedId)
    : getCatalogSpaceByAdminEmail(email);
}

/** One owned space by id, or null when it is missing / not the owner's. */
export async function getOwnedCatalogSpaceById(
  email: string,
  spaceId: string,
): Promise<AdminSpace | null> {
  const normalized = normalizeEmail(email);
  const id = spaceId.trim();
  if (!normalized || !id) {
    return null;
  }
  const space = await getCatalogSpaceById(id);
  if (!space || normalizeEmail(space.adminEmail) !== normalized) {
    return null;
  }
  return enrichAdminSpaceLikerImages(
    await ensureApplicantLikerPersisted(space),
  );
}

export type AdminSpaceEditableFields = Pick<
  AdminSpace,
  | "name"
  | "adminEmail"
  | "notices"
  | "address"
  | "addressDetail"
  | "contact"
  | "heroImage"
  | "menuImages"
  | "otherImages"
  | "bookingBufferDays"
  | "maxBookingDays"
  | "minPartySize"
  | "maxPartySize"
  | "active"
> & {
  /** Optional: omit to keep the stored 매장 프로필 이미지. */
  profileImage?: string;
  /** Already-verified 사업자등록증 (resolveBusinessRegistrationForSave). */
  businessRegistration?: BusinessRegistration;
};

function normalizeImageFields(
  fields: AdminSpaceEditableFields,
): AdminSpaceEditableFields {
  const heroImage = fields.heroImage.trim();
  return {
    ...fields,
    notices: normalizeNoticesText(fields.notices),
    address: fields.address.trim(),
    addressDetail: normalizeAddressDetail(fields.addressDetail),
    heroImage,
    // Omitted → keep the stored value (spread over current in updateCatalogSpace).
    ...(typeof fields.profileImage === "string"
      ? { profileImage: fields.profileImage.trim() }
      : {}),
    menuImages: fields.menuImages
      .map((url) => url.trim())
      .filter(Boolean)
      .slice(0, SPACE_MENU_IMAGES_MAX),
    otherImages: fields.otherImages
      .map((url) => url.trim())
      .filter(Boolean)
      .slice(0, SPACE_OTHER_IMAGES_MAX),
  };
}

export type UpdateSpaceActiveResult =
  | { ok: true; space: AdminSpace }
  | {
      ok: false;
      reason:
        | "not-found"
        | "has-reservations"
        | "incomplete"
        | "scheduled-purge";
      error?: string;
    };

export async function updateCatalogSpace(
  id: string,
  fields: AdminSpaceEditableFields,
): Promise<AdminSpace | null> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === id);
  if (index < 0) {
    return null;
  }

  const current = syncAdminSpaceStats(spaces[index]);
  if (isOwnerDemotionDeactivated(current)) {
    throw new Error("scheduled-purge");
  }
  if (
    current.active &&
    fields.active === false &&
    adminSpaceReservationCount(current) > 0
  ) {
    throw new Error("has-reservations");
  }

  const normalized = normalizeImageFields(fields);
  const adminEmail = current.createdFromCandidate
    ? current.adminEmail
    : normalized.adminEmail;
  const requiredError = adminSpaceRequiredFieldsError(
    adminSpaceRequiredFieldValuesFromEditable({
      ...normalized,
      adminEmail,
      inviteChannel: current.inviteChannel,
      inviteHandle: current.inviteHandle,
    }),
  );
  if (requiredError) {
    throw new Error(`incomplete:${requiredError}`);
  }

  const next = syncAdminSpaceStats({
    ...current,
    ...normalized,
    id: current.id,
    // Invite + candidate provenance stay immutable after create.
    adminEmail,
    inviteChannel: current.inviteChannel,
    inviteHandle: current.inviteHandle,
    createdFromCandidate: current.createdFromCandidate,
    createdAt: current.createdAt || normalizeSpaceCreatedAt(current),
  });
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return next;
}

export async function updateCatalogSpaceActive(
  id: string,
  active: boolean,
): Promise<UpdateSpaceActiveResult> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === id);
  if (index < 0) {
    return { ok: false, reason: "not-found" };
  }

  const current = syncAdminSpaceStats(spaces[index]);
  if (active && isOwnerDemotionDeactivated(current)) {
    return {
      ok: false,
      reason: "scheduled-purge",
      error: "강등으로 비활성화된 매장은 다시 활성화할 수 없습니다.",
    };
  }
  if (
    current.active &&
    !active &&
    adminSpaceReservationCount(current) > 0
  ) {
    return { ok: false, reason: "has-reservations" };
  }

  if (active) {
    const requiredError = adminSpaceRequiredFieldsError(
      adminSpaceRequiredFieldValuesFromEditable({
        name: current.name,
        address: current.address,
        contact: current.contact,
        adminEmail: current.adminEmail,
        inviteChannel: current.inviteChannel,
        inviteHandle: current.inviteHandle,
        notices: current.notices,
        heroImage: current.heroImage,
        bookingBufferDays: current.bookingBufferDays,
        maxBookingDays: current.maxBookingDays,
        minPartySize: current.minPartySize,
        maxPartySize: current.maxPartySize,
      }),
    );
    if (requiredError) {
      return { ok: false, reason: "incomplete", error: requiredError };
    }
  }

  const next = syncAdminSpaceStats({
    ...current,
    active,
    // Manual toggle must not clear demotion purge schedule (reactivation blocked above).
    deactivatedAt: current.deactivatedAt,
  });
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return { ok: true, space: next };
}

export async function updateCatalogSpaceProfitManagement(
  id: string,
  profitManagementEnabled: boolean,
): Promise<{ ok: true; space: AdminSpace } | { ok: false }> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === id);
  if (index < 0) {
    return { ok: false };
  }

  const current = syncAdminSpaceStats(spaces[index]);
  const nextEnabled = Boolean(profitManagementEnabled);
  if (Boolean(current.profitManagementEnabled) === nextEnabled) {
    return { ok: true, space: current };
  }
  const next = {
    ...current,
    profitManagementEnabled: nextEnabled,
  };
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return { ok: true, space: next };
}

export async function updateCatalogSpaceMusicPlaylist(
  id: string,
  musicPlaylist: OwnerPlaylistLink | null,
): Promise<{ ok: true; space: AdminSpace } | { ok: false }> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === id);
  if (index < 0) {
    return { ok: false };
  }

  const current = syncAdminSpaceStats(spaces[index]);
  const nextPlaylist = musicPlaylist
    ? {
        provider: musicPlaylist.provider,
        url: musicPlaylist.url.trim(),
      }
    : null;
  const currentPlaylist = current.musicPlaylist ?? null;
  if (
    (currentPlaylist?.provider ?? "") === (nextPlaylist?.provider ?? "") &&
    (currentPlaylist?.url ?? "") === (nextPlaylist?.url ?? "")
  ) {
    return { ok: true, space: current };
  }
  const next = syncAdminSpaceStats({
    ...current,
    musicPlaylist: nextPlaylist,
  });
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return { ok: true, space: next };
}

export async function updateCatalogSpaceRsvClubIntegration(
  id: string,
  input: {
    rsvClubIntegrationEnabled: boolean;
    rsvClubSpaceId?: string;
    rsvClubSpaceName?: string;
    rsvClubMaxCapacity?: number;
  },
): Promise<
  | { ok: true; space: AdminSpace }
  | { ok: false; reason?: "not-found" | "already-linked" }
> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === id);
  if (index < 0) {
    return { ok: false, reason: "not-found" };
  }

  const current = syncAdminSpaceStats(spaces[index]);
  const nextEnabled = Boolean(input.rsvClubIntegrationEnabled);
  const nextSpaceId = nextEnabled
    ? String(input.rsvClubSpaceId ?? "").trim()
    : "";
  const nextSpaceName = nextEnabled
    ? String(input.rsvClubSpaceName ?? "").trim()
    : "";
  const nextMaxCapacity = nextEnabled
    ? Math.max(0, Math.floor(Number(input.rsvClubMaxCapacity) || 0))
    : 0;
  if (
    Boolean(current.rsvClubIntegrationEnabled) === nextEnabled &&
    current.rsvClubSpaceId === nextSpaceId &&
    current.rsvClubSpaceName === nextSpaceName &&
    current.rsvClubMaxCapacity === nextMaxCapacity
  ) {
    return { ok: true, space: current };
  }
  if (nextEnabled && nextSpaceId) {
    const taken = spaces.some((row, rowIndex) => {
      if (rowIndex === index) {
        return false;
      }
      const other = syncAdminSpaceStats(row);
      return (
        other.rsvClubIntegrationEnabled &&
        other.rsvClubSpaceId === nextSpaceId
      );
    });
    if (taken) {
      return { ok: false, reason: "already-linked" };
    }
  }
  const next = syncAdminSpaceStats({
    ...current,
    rsvClubIntegrationEnabled: nextEnabled,
    rsvClubSpaceId: nextSpaceId,
    rsvClubSpaceName: nextSpaceName,
    rsvClubMaxCapacity: nextMaxCapacity,
  });
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return { ok: true, space: next };
}

/** Platform RSV Club off → force every store flag off and clear links. */
export async function disableAllCatalogSpaceRsvClubIntegration(): Promise<number> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    return 0;
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  let changed = 0;
  const updated = spaces.map((row) => {
    const current = syncAdminSpaceStats(row);
    if (
      !current.rsvClubIntegrationEnabled &&
      !current.rsvClubSpaceId &&
      !current.rsvClubSpaceName &&
      !current.rsvClubMaxCapacity
    ) {
      return current;
    }
    changed += 1;
    return syncAdminSpaceStats({
      ...current,
      rsvClubIntegrationEnabled: false,
      rsvClubSpaceId: "",
      rsvClubSpaceName: "",
      rsvClubMaxCapacity: 0,
    });
  });
  if (changed > 0) {
    await redis.set(SPACES_KEY, updated);
  }
  return changed;
}

export async function createCatalogSpace(
  fields: AdminSpaceEditableFields,
  options?: {
    inviteChannel?: string;
    inviteHandle?: string;
    createdFromCandidate?: boolean;
    /** 단골집 등록 요청자 — founding liker (not adminEmail). */
    foundingApplicantEmail?: string;
    /** Initial weekly hours (e.g. copied from a previous store). */
    weeklyHours?: Record<WeekdayKey, WeekdaySchedule>;
    /**
     * Members registered as 단골 (likers) from the start — e.g. likers of the
     * owner's earlier stores who opted into auto-register.
     */
    initialLikerEmails?: readonly string[];
  },
): Promise<AdminSpace> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const usedIds = new Set(spaces.map((space) => space.id));
  let id = createSpaceId();
  while (usedIds.has(id)) {
    id = createSpaceId();
  }
  const normalized = normalizeImageFields(fields);
  const inviteChannel =
    options?.inviteChannel?.trim() || SPACE_INVITE_CHANNEL_DEFAULT;
  const inviteHandle =
    options?.inviteHandle?.trim() ||
    inviteHandleFromSpaceName(normalized.name);
  const createdFromCandidate = Boolean(options?.createdFromCandidate);
  const foundingApplicantEmail = normalizeEmail(
    options?.foundingApplicantEmail ?? "",
  );
  const createdAt = new Date().toISOString();
  let regularMembers: SpaceRegularMember[] = [];
  let regularUserIds: string[] = [];
  let lastLikedAt = "";
  if (createdFromCandidate && foundingApplicantEmail) {
    const applicantId = userIdFromEmail(foundingApplicantEmail);
    const imageUrl = await resolveApplicantLikerImageUrl(
      foundingApplicantEmail,
      applicantId,
    );
    regularMembers = [
      {
        userId: applicantId,
        likedAt: createdAt,
        lastReservedAt: "",
        imageUrl,
      },
    ];
    regularUserIds = [applicantId];
    lastLikedAt = createdAt;
  }
  // Auto-registered likers (never the store's own owner account).
  const ownerEmail = normalizeEmail(normalized.adminEmail);
  const initialLikerEmails = [
    ...new Set(
      (options?.initialLikerEmails ?? [])
        .map((email) => normalizeEmail(email))
        .filter((email) => email.includes("@") && email !== ownerEmail),
    ),
  ].filter(
    (email) => !regularMembers.some((m) => m.userId === userIdFromEmail(email)),
  );
  if (initialLikerEmails.length > 0) {
    const avatarByEmail = await loadProfileAvatarUrlMap(initialLikerEmails);
    regularMembers = [
      ...regularMembers,
      ...initialLikerEmails.map((email) => ({
        userId: userIdFromEmail(email),
        likedAt: createdAt,
        lastReservedAt: "",
        imageUrl: avatarByEmail.get(email) || "",
      })),
    ];
    regularUserIds = regularMembers.map((member) => member.userId);
    lastLikedAt = createdAt;
  }
  const created = syncAdminSpaceStats({
    id,
    ...normalized,
    inviteChannel,
    inviteHandle,
    createdFromCandidate,
    foundingApplicantEmail,
    createdAt,
    deactivatedAt: "",
    profitManagementEnabled: false,
    rsvClubIntegrationEnabled: false,
    rsvClubSpaceId: "",
    rsvClubSpaceName: "",
    rsvClubMaxCapacity: 0,
    currentReservationCount: 0,
    totalReservationCount: 0,
    weeklyHours: options?.weeklyHours ?? createEmptyWeekSchedule(),
    exceptions: [],
    regularUserIds,
    regularMembers,
    lastReservedAt: "",
    lastLikedAt,
  });
  await redis.set(SPACES_KEY, [...spaces, created]);
  return created;
}

/** Find an existing auto-created space for a completed candidate, or create one. */
export async function ensureCatalogSpaceForCandidate(input: {
  email: string;
  channel: string;
  handle: string;
  spaceId?: string;
  foundingApplicantEmail?: string;
}): Promise<AdminSpace> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const email = input.email.trim().toLowerCase();
  const channel = input.channel.trim();
  const handle = input.handle.trim();
  const foundingApplicantEmail = normalizeEmail(
    input.foundingApplicantEmail ?? "",
  );

  if (input.spaceId) {
    const byId = spaces.find((space) => space.id === input.spaceId);
    if (byId) {
      const withFounding =
        foundingApplicantEmail && !byId.foundingApplicantEmail
          ? { ...byId, foundingApplicantEmail }
          : byId;
      return ensureApplicantLikerPersisted(withFounding);
    }
  }

  const existing = spaces.find((space) => {
    const synced = syncAdminSpaceStats(space);
    return (
      synced.adminEmail.trim().toLowerCase() === email &&
      synced.inviteChannel === channel &&
      synced.inviteHandle.replace(/\s+/g, "").toLowerCase() ===
        handle.replace(/\s+/g, "").toLowerCase()
    );
  });
  if (existing) {
    const withFounding =
      foundingApplicantEmail && !existing.foundingApplicantEmail
        ? { ...existing, foundingApplicantEmail }
        : existing;
    return ensureApplicantLikerPersisted(withFounding);
  }

  return createCatalogSpace(
    {
      name: "",
      address: "",
      addressDetail: "",
      contact: "",
      adminEmail: input.email.trim(),
      notices: "",
      heroImage: "",
      menuImages: [],
      otherImages: [],
      bookingBufferDays: 0,
      maxBookingDays: 30,
      minPartySize: 1,
      maxPartySize: 6,
      active: false,
    },
    {
      inviteChannel: channel,
      inviteHandle: handle,
      createdFromCandidate: true,
      foundingApplicantEmail,
    },
  );
}

export async function updateCatalogSpaceDayHours(
  id: string,
  day: WeekdayKey,
  schedule: WeekdaySchedule,
): Promise<AdminSpace | null> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === id);
  if (index < 0) {
    return null;
  }

  const current = syncAdminSpaceStats(spaces[index]);
  if (isOwnerDemotionDeactivated(current)) {
    throw new Error("scheduled-purge");
  }
  const weeklyHours = {
    ...current.weeklyHours,
    [day]: {
      slots: schedule.slots.map((slot) => ({
        ...slot,
        extraBufferDays: 0,
      })),
    },
  };
  const next = syncAdminSpaceStats({
    ...current,
    weeklyHours,
  });
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return next;
}

export async function upsertCatalogSpaceException(
  spaceId: string,
  exception: ExceptionDateRange,
): Promise<AdminSpace | null> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === spaceId);
  if (index < 0) {
    return null;
  }

  const current = syncAdminSpaceStats(spaces[index]);
  if (isOwnerDemotionDeactivated(current)) {
    throw new Error("scheduled-purge");
  }
  const existing = Array.isArray(current.exceptions) ? current.exceptions : [];
  const nextExceptions = existing.some((item) => item.id === exception.id)
    ? existing.map((item) => (item.id === exception.id ? exception : item))
    : [...existing, exception];
  const next = syncAdminSpaceStats({
    ...current,
    exceptions: nextExceptions,
  });
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return next;
}

export async function deleteCatalogSpaceException(
  spaceId: string,
  exceptionId: string,
): Promise<AdminSpace | null> {
  await ensureAdminCatalogSeeded();
  if (!isRedisConfigured()) {
    throw new Error("Catalog store is not configured.");
  }

  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const index = spaces.findIndex((space) => space.id === spaceId);
  if (index < 0) {
    return null;
  }

  const current = syncAdminSpaceStats(spaces[index]);
  if (isOwnerDemotionDeactivated(current)) {
    throw new Error("scheduled-purge");
  }
  const existing = Array.isArray(current.exceptions) ? current.exceptions : [];
  if (!existing.some((item) => item.id === exceptionId)) {
    return null;
  }
  const next = syncAdminSpaceStats({
    ...current,
    exceptions: existing.filter((item) => item.id !== exceptionId),
  });
  const updated = [...spaces];
  updated[index] = next;
  await redis.set(SPACES_KEY, updated);
  return next;
}

export async function listCatalogUsers(): Promise<AdminUser[]> {
  if (!isRedisConfigured()) {
    return buildSeedSampleUsers(15);
  }
  // Avoid ensureAdminCatalogSeeded here — image migration can block/fail user listing.
  await ensureUsersCatalogReady();
  await backfillCatalogUsersFromAuthStore();
  const users = await getRedis().get<AdminUser[]>(USERS_KEY);
  return sortCatalogUsers((users ?? []).map(normalizeAdminUser));
}

function onboardGradeForEmail(email: string): PlatformUserGrade {
  return resolveUserRole(email) === "admin"
    ? "admin"
    : DEFAULT_PLATFORM_USER_GRADE;
}

function sortCatalogUsers(users: AdminUser[]): AdminUser[] {
  return [...users].sort((a, b) => {
    const gradeCompared =
      platformUserGradeRank(a.grade) - platformUserGradeRank(b.grade);
    if (gradeCompared !== 0) {
      return gradeCompared;
    }
    const aJoined = Date.parse(a.joinedAt) || 0;
    const bJoined = Date.parse(b.joinedAt) || 0;
    if (aJoined !== bJoined) {
      return bJoined - aJoined;
    }
    return a.email.localeCompare(b.email);
  });
}

/** Fast read-only snapshot of catalog users (no keyspace scan backfill). */
export async function listCatalogUsersSnapshot(): Promise<AdminUser[]> {
  if (!isRedisConfigured()) {
    return buildSeedSampleUsers(15);
  }
  await ensureUsersCatalogReady();
  const users = await getRedis().get<AdminUser[]>(USERS_KEY);
  return (users ?? []).map(normalizeAdminUser);
}

let usersCatalogReadySettled = false;

/** Ensure users list exists without running space image migrations. */
async function ensureUsersCatalogReady(): Promise<void> {
  if (!isRedisConfigured() || usersCatalogReadySettled) {
    return;
  }
  const redis = getRedis();
  const existing = await redis.get<AdminUser[]>(USERS_KEY);
  if (existing) {
    usersCatalogReadySettled = true;
    return;
  }
  const seeded = await redis.get<string>(SEEDED_KEY);
  if (!seeded) {
    await ensureAdminCatalogSeeded();
    usersCatalogReadySettled = true;
    return;
  }
  await redis.set(USERS_KEY, buildSeedSampleUsers(15));
  usersCatalogReadySettled = true;
}

type StoredAuthProfile = {
  nickname?: string;
  phone?: string | null;
  ownerVerified?: boolean;
};

/**
 * Merge Redis auth profiles/passwords into the admin user list in a single
 * batched read + single conditional write.
 */
async function backfillCatalogUsersFromAuthStore(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();
  const [profileKeysRaw, passwordKeysRaw] = await Promise.all([
    redis.keys(`${PROFILE_KEY_PREFIX}*`),
    redis.keys(`${PASSWORD_KEY_PREFIX}*`),
  ]);
  const profileKeys = (profileKeysRaw as string[] | null) ?? [];
  const passwordKeys = (passwordKeysRaw as string[] | null) ?? [];

  const emails = new Set<string>();
  for (const key of profileKeys) {
    const email = normalizeEmail(key.slice(PROFILE_KEY_PREFIX.length));
    if (email) {
      emails.add(email);
    }
  }
  for (const key of passwordKeys) {
    const email = normalizeEmail(key.slice(PASSWORD_KEY_PREFIX.length));
    if (email) {
      emails.add(email);
    }
  }
  if (emails.size === 0) {
    return;
  }

  const emailList = [...emails];
  const [usersRaw, profileRows] = await Promise.all([
    redis.get<AdminUser[]>(USERS_KEY),
    redis.mget(...emailList.map((email) => `${PROFILE_KEY_PREFIX}${email}`)),
  ]);
  const users = [...(usersRaw ?? [])];
  const indexByEmail = new Map<string, number>();
  users.forEach((user, idx) => {
    indexByEmail.set(normalizeEmail(user.email), idx);
  });

  let changed = false;
  for (let i = 0; i < emailList.length; i += 1) {
    const email = emailList[i]!;
    const stored = (profileRows as Array<StoredAuthProfile | null>)[i];
    const nickname =
      (typeof stored?.nickname === "string" && stored.nickname.trim()
        ? stored.nickname.trim()
        : defaultNickname(email)) || email;
    const phone =
      typeof stored?.phone === "string" && stored.phone.trim()
        ? stored.phone.trim()
        : "";
    const ownerVerified = Boolean(stored?.ownerVerified);

    const desiredGrade = onboardGradeForEmail(email);
    const existingIndex = indexByEmail.get(email);
    let grade: PlatformUserGrade = desiredGrade;
    if (existingIndex !== undefined) {
      grade = normalizePlatformUserGrade(users[existingIndex]!.grade);
      if (desiredGrade === "admin") {
        grade = "admin";
      } else if (grade === "sample") {
        grade = desiredGrade;
      }
    }
    if (desiredGrade === "admin") {
      grade = "admin";
    } else if (ownerVerified) {
      grade = preferHigherPrivilegeGrade(grade, "owner");
    }

    if (existingIndex !== undefined) {
      const current = users[existingIndex]!;
      if (
        current.email !== email ||
        current.nickname !== nickname ||
        current.phone !== phone ||
        current.grade !== grade
      ) {
        users[existingIndex] = { ...current, email, nickname, phone, grade };
        changed = true;
      }
    } else {
      indexByEmail.set(email, users.length);
      users.push({
        id: userIdFromEmail(email),
        email,
        joinedAt: new Date().toISOString(),
        nickname,
        phone,
        grade,
      });
      changed = true;
    }
  }

  if (changed) {
    await redis.set(USERS_KEY, users);
  }
}

/**
 * Ensure an onboarded auth account appears in the admin user list.
 * New accounts default to user3; ADMIN_EMAIL → admin; ownerVerified → ≥ owner
 * (staff stays below owner; owner-verify promotes to owner, not staff).
 */
export async function syncOnboardedCatalogUser(input: {
  email: string;
  nickname: string;
  phone: string | null;
  ownerVerified?: boolean;
}): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  await ensureUsersCatalogReady();

  const redis = getRedis();
  const email = normalizeEmail(input.email);
  const users = (await redis.get<AdminUser[]>(USERS_KEY)) ?? [];
  const index = users.findIndex(
    (user) => normalizeEmail(user.email) === email,
  );
  const desiredGrade = onboardGradeForEmail(email);
  const nickname = input.nickname.trim() || email;
  const phone = input.phone?.trim() || "";

  let grade: PlatformUserGrade = desiredGrade;
  if (index >= 0) {
    grade = normalizePlatformUserGrade(users[index].grade);
    if (desiredGrade === "admin") {
      grade = "admin";
    } else if (grade === "sample") {
      grade = desiredGrade;
    }
  }
  if (desiredGrade === "admin") {
    grade = "admin";
  } else if (input.ownerVerified) {
    grade = preferHigherPrivilegeGrade(grade, "owner");
  }

  if (index >= 0) {
    const current = users[index];
    if (
      current.email === email &&
      current.nickname === nickname &&
      current.phone === phone &&
      current.grade === grade
    ) {
      return;
    }
    users[index] = {
      ...current,
      email,
      nickname,
      phone,
      grade,
    };
  } else {
    users.push({
      id: userIdFromEmail(email),
      email,
      joinedAt: new Date().toISOString(),
      nickname,
      phone,
      grade,
    });
  }

  await redis.set(USERS_KEY, users);
}

/**
 * Set catalog grade exactly (allows demotion). Does not prefer-higher.
 * ADMIN_EMAIL accounts stay admin.
 */
export async function setCatalogUserGradeAbsolute(
  email: string,
  grade: PlatformUserGrade,
): Promise<AdminUser | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  await ensureUsersCatalogReady();

  const redis = getRedis();
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }
  const users = (await redis.get<AdminUser[]>(USERS_KEY)) ?? [];
  const index = users.findIndex(
    (user) => normalizeEmail(user.email) === normalized,
  );
  const nextGrade =
    onboardGradeForEmail(normalized) === "admin" ? "admin" : grade;

  if (index < 0) {
    const created: AdminUser = {
      id: userIdFromEmail(normalized),
      email: normalized,
      joinedAt: new Date().toISOString(),
      nickname: defaultNickname(normalized),
      phone: "",
      grade: nextGrade,
    };
    users.push(created);
    await redis.set(USERS_KEY, users);
    return created;
  }

  const current = normalizeAdminUser(users[index]);
  const next: AdminUser = {
    ...current,
    grade: nextGrade,
  };
  users[index] = next;
  await redis.set(USERS_KEY, users);
  return next;
}

/** Owner demotion: force-inactive + schedule hard delete (no reservation gate). */
export async function deactivateSpacesForOwnerDemotion(
  adminEmail: string,
  deactivatedAtIso = new Date().toISOString(),
): Promise<AdminSpace[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  await ensureAdminCatalogSeeded();
  const redis = getRedis();
  const owner = normalizeEmail(adminEmail);
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  let changed = false;
  const touched: AdminSpace[] = [];
  const next = spaces.map((space) => {
    const current = syncAdminSpaceStats(space);
    if (normalizeEmail(current.adminEmail) !== owner) {
      return current;
    }
    changed = true;
    const updated = syncAdminSpaceStats(
      withOwnerDemotionDeactivation(current, deactivatedAtIso),
    );
    touched.push(updated);
    return updated;
  });
  if (changed) {
    await redis.set(SPACES_KEY, next);
  }
  return touched;
}

/** Hard-delete demotion-deactivated spaces whose purge window elapsed. */
export async function purgeExpiredDeactivatedSpaces(
  nowMs = Date.now(),
): Promise<{ purgedIds: string[] }> {
  if (!isRedisConfigured()) {
    return { purgedIds: [] };
  }
  await ensureAdminCatalogSeeded();
  const redis = getRedis();
  const spaces = (await redis.get<AdminSpace[]>(SPACES_KEY)) ?? [];
  const keep: AdminSpace[] = [];
  const purgedIds: string[] = [];
  for (const space of spaces) {
    const current = syncAdminSpaceStats(space);
    if (isSpacePurgeDue(current, nowMs)) {
      purgedIds.push(current.id);
      continue;
    }
    keep.push(current);
  }
  if (purgedIds.length > 0) {
    await redis.set(SPACES_KEY, keep);
    try {
      const { deleteStoreStaffForSpaceIds } = await import("@/lib/store-staff");
      await deleteStoreStaffForSpaceIds(purgedIds);
    } catch (error) {
      console.error("purge deactivated spaces staff cleanup failed", error);
    }
    try {
      const { deleteProfitCostsForSpaceIds } = await import(
        "@/lib/profit-cost-store"
      );
      await deleteProfitCostsForSpaceIds(purgedIds);
    } catch (error) {
      console.error("purge deactivated spaces profit-cost cleanup failed", error);
    }
    try {
      const { deleteProfitSalesForSpaceIds } = await import(
        "@/lib/profit-sales-store"
      );
      await deleteProfitSalesForSpaceIds(purgedIds);
    } catch (error) {
      console.error("purge deactivated spaces profit-sales cleanup failed", error);
    }
  }
  return { purgedIds };
}

/** Promote (or upsert) an onboarded catalog user to the given grade. */
export async function setCatalogUserGrade(
  email: string,
  grade: PlatformUserGrade,
): Promise<AdminUser | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  await ensureUsersCatalogReady();

  const redis = getRedis();
  const normalized = normalizeEmail(email);
  const users = (await redis.get<AdminUser[]>(USERS_KEY)) ?? [];
  const index = users.findIndex(
    (user) => normalizeEmail(user.email) === normalized,
  );

  if (index < 0) {
    const created: AdminUser = {
      id: userIdFromEmail(normalized),
      email: normalized,
      joinedAt: new Date().toISOString(),
      nickname: defaultNickname(normalized),
      phone: "",
      grade: onboardGradeForEmail(normalized) === "admin" ? "admin" : grade,
    };
    users.push(created);
    await redis.set(USERS_KEY, users);
    return created;
  }

  const current = normalizeAdminUser(users[index]);
  const nextGrade = preferHigherPrivilegeGrade(
    current.grade === "admin" || grade === "admin" ? "admin" : grade,
    current.grade,
  );
  const next: AdminUser = {
    ...current,
    grade: nextGrade,
  };
  users[index] = next;
  await redis.set(USERS_KEY, users);
  return next;
}

export function adminSpaceToPublicItem(space: AdminSpace): SpaceItem {
  // List thumbnail = hero; detail carousel = hero → menu → other.
  const images = [
    space.heroImage,
    ...space.menuImages,
    ...space.otherImages,
  ]
    .map((url) => url.trim())
    .filter(Boolean);
  const regularMembers = normalizeRegularMembers(space);
  const recentReservers = spaceRegularsToAvatarStack(regularMembers);
  const weeklyHours = space.weeklyHours ?? createEmptyWeekSchedule();

  return {
    id: space.id,
    name: space.name,
    address: formatSpaceAddress(space.address, space.addressDetail),
    tagline: (normalizeNoticesText(space.notices).trim().slice(0, 48) || space.name),
    description: normalizeNoticesText(space.notices),
    images,
    contact: space.contact,
    onlineLink: "",
    musicPlaylist: space.musicPlaylist ?? null,
    totalLikeCount: regularMembers.length,
    totalReservationCount: Number(space.totalReservationCount) || 0,
    lastReservedAt: space.lastReservedAt || "",
    lastLikedAt: space.lastLikedAt || "",
    createdAt: normalizeSpaceCreatedAt(space),
    recentReservers,
    notice: normalizeNoticesText(space.notices),
    weeklyHoursLines: formatWeeklyHoursLines(weeklyHours),
    booking: (() => {
      const minPartySize = Math.max(1, Number(space.minPartySize) || 1);
      const maxPartySize = Math.max(
        minPartySize,
        Number(space.maxPartySize) || 6,
      );
      const party = space.rsvClubIntegrationEnabled
        ? clampPartySizeWithRsvClubMax(
            minPartySize,
            maxPartySize,
            space.rsvClubMaxCapacity,
          )
        : { minPartySize, maxPartySize };
      return {
        bookingBufferDays: Number(space.bookingBufferDays) || 0,
        maxBookingDays: Number(space.maxBookingDays) || 0,
        minPartySize: party.minPartySize,
        maxPartySize: party.maxPartySize,
        weeklyHours,
        exceptions: space.exceptions ?? [],
      };
    })(),
    likedByCurrentUser: false,
  };
}

async function publicItemForViewer(
  space: AdminSpace,
  viewerEmail?: string,
  avatarByEmail?: Map<string, string>,
  viewerAffinityScore?: number,
  viewerSupervisesSpace?: boolean,
  viewerStaffsSpace?: boolean,
): Promise<SpaceItem> {
  const members = await enrichRegularMembersForPublic(
    normalizeRegularMembers(space),
    avatarByEmail,
  );
  const item = adminSpaceToPublicItem({
    ...space,
    regularMembers: members,
  });
  const storeAdminEmail = normalizeEmail(space.adminEmail);
  // Avatar URL is resolved live in reservation-chat; email is enough for speakers.
  const withStoreAdmin: SpaceItem = {
    ...item,
    storeAdminEmail: storeAdminEmail || undefined,
    storeAdminAvatarUrl: storeAdminEmail
      ? avatarByEmail?.get(storeAdminEmail) || undefined
      : undefined,
    storeProfileImageUrl: space.profileImage?.trim() || undefined,
  };
  const viewerId = viewerEmail ? userIdFromEmail(viewerEmail) : "";
  if (!viewerId) {
    return withStoreAdmin;
  }
  const viewerOwnsSpace =
    storeAdminEmail === normalizeEmail(viewerEmail);
  return {
    ...withStoreAdmin,
    // Store admin heart stays outline; never treat as 단골 on own space.
    likedByCurrentUser: viewerOwnsSpace
      ? false
      : members.some((member) => member.userId === viewerId),
    viewerOwnsSpace,
    ...(viewerStaffsSpace && !viewerOwnsSpace
      ? { viewerStaffsSpace: true }
      : {}),
    ...(viewerSupervisesSpace && !viewerOwnsSpace
      ? { viewerSupervisesSpace: true }
      : {}),
    ...(!viewerOwnsSpace && viewerAffinityScore && viewerAffinityScore > 0
      ? { viewerAffinityScore }
      : {}),
  };
}

export async function addCatalogSpaceLike(
  spaceId: string,
  userEmail: string,
): Promise<SpaceItem | null> {
  const normalizedEmail = normalizeEmail(userEmail);
  if (!spaceId.trim() || !normalizedEmail) {
    return null;
  }
  const space = await getCatalogSpaceById(spaceId);
  if (!space || space.active !== true) {
    return null;
  }
  // Store owner account cannot register as 단골 on their own space.
  if (normalizeEmail(space.adminEmail) === normalizedEmail) {
    return publicItemForViewer(space, normalizedEmail);
  }

  const userId = userIdFromEmail(normalizedEmail);
  const members = normalizeRegularMembers(space);
  const imageUrl = await resolveApplicantLikerImageUrl(normalizedEmail, userId);
  const existing = members.find((member) => member.userId === userId);
  if (existing) {
    if (existing.imageUrl !== imageUrl) {
      const repaired = syncAdminSpaceStats({
        ...space,
        regularMembers: members.map((member) =>
          member.userId === userId ? { ...member, imageUrl } : member,
        ),
      });
      const saved = await persistSpaceIfChanged(space, repaired);
      return publicItemForViewer(saved, normalizedEmail);
    }
    return publicItemForViewer(space, normalizedEmail);
  }

  const likedAt = new Date().toISOString();
  const former = space.formerRegularMembers ?? [];
  const previous = former.find((member) => member.userId === userId);
  const next = syncAdminSpaceStats({
    ...space,
    regularMembers: [
      {
        userId,
        likedAt,
        // Restore the recent-reservation time kept from before the unlike.
        lastReservedAt: previous?.lastReservedAt ?? "",
        imageUrl,
      },
      ...members,
    ],
    formerRegularMembers: former.filter((member) => member.userId !== userId),
    lastLikedAt: likedAt,
  });
  const saved = await persistSpaceIfChanged(space, next);
  return publicItemForViewer(saved, normalizedEmail);
}

/**
 * Avatar sort key: bump `lastReservedAt` for an existing 단골 only.
 * Does not create likes (admin-register / approve must not auto-like).
 */
export async function touchCatalogSpaceMemberLastReservedAt(input: {
  spaceId: string;
  guestEmail: string;
  atIso?: string;
}): Promise<void> {
  const spaceId = input.spaceId.trim();
  const guestEmail = normalizeEmail(input.guestEmail);
  if (!spaceId || !guestEmail) {
    return;
  }
  const space = await getCatalogSpaceById(spaceId);
  if (!space || space.active !== true) {
    return;
  }
  const userId = userIdFromEmail(guestEmail);
  const members = normalizeRegularMembers(space);
  if (!members.some((member) => member.userId === userId)) {
    return;
  }
  const atIso = input.atIso?.trim() || new Date().toISOString();
  const atMs = Date.parse(atIso);
  if (!Number.isFinite(atMs)) {
    return;
  }
  const nextMembers = members.map((member) => {
    if (member.userId !== userId) {
      return member;
    }
    const prevMs = Date.parse(member.lastReservedAt) || 0;
    if (prevMs >= atMs) {
      return member;
    }
    return { ...member, lastReservedAt: atIso };
  });
  const spacePrevMs = Date.parse(space.lastReservedAt) || 0;
  const next = syncAdminSpaceStats({
    ...space,
    regularMembers: nextMembers,
    lastReservedAt: spacePrevMs >= atMs ? space.lastReservedAt : atIso,
  });
  await persistSpaceIfChanged(space, next);
}

/** Unlike: remove the viewer from a space's 단골 (idempotent). */
export async function removeCatalogSpaceLike(
  spaceId: string,
  userEmail: string,
): Promise<SpaceItem | null> {
  const normalizedEmail = normalizeEmail(userEmail);
  if (!spaceId.trim() || !normalizedEmail) {
    return null;
  }
  const space = await getCatalogSpaceById(spaceId);
  if (!space || space.active !== true) {
    return null;
  }
  const userId = userIdFromEmail(normalizedEmail);
  const members = normalizeRegularMembers(space);
  if (!members.some((member) => member.userId === userId)) {
    return publicItemForViewer(space, normalizedEmail);
  }

  const remaining = members.filter((member) => member.userId !== userId);
  const leaving = members.find((member) => member.userId === userId);
  const former = (space.formerRegularMembers ?? []).filter(
    (member) => member.userId !== userId,
  );
  const next = syncAdminSpaceStats({
    ...space,
    regularMembers: remaining,
    // Explicit: legacy id-only rows must not resurrect the removed liker.
    regularUserIds: remaining.map((member) => member.userId),
    // Keep the member (esp. lastReservedAt) for a later re-like.
    formerRegularMembers: leaving ? [leaving, ...former] : former,
    lastLikedAt: maxIsoTimestamp(remaining.map((member) => member.likedAt)),
  });
  const saved = await persistSpaceIfChanged(space, next);
  return publicItemForViewer(saved, normalizedEmail);
}

/**
 * Count active stores the viewer has registered as 단골 (excludes own stores).
 * Skips avatar MGET and SpaceItem serialization used by listPublicSpaces.
 */
export async function countLikedPublicSpaces(
  viewerEmail: string,
): Promise<number> {
  const normalized = normalizeEmail(viewerEmail);
  const viewerId = normalized ? userIdFromEmail(normalized) : "";
  if (!viewerId) {
    return 0;
  }
  const spaces = await listCatalogSpaces();
  let count = 0;
  for (const space of spaces) {
    if (space.active !== true) {
      continue;
    }
    if (normalizeEmail(space.adminEmail) === normalized) {
      continue;
    }
    if (normalizeRegularMembers(space).some((m) => m.userId === viewerId)) {
      count += 1;
    }
  }
  return count;
}

export async function listPublicSpaces(viewerEmail?: string): Promise<SpaceItem[]> {
  const spaces = await listCatalogSpacesCached();
  // Auth-agnostic: inactive stores stay hidden for guests and logged-in users.
  const active = spaces.filter((space) => space.active === true);
  const normalizedViewerEmail = normalizeEmail(viewerEmail ?? "");
  const viewerId = normalizedViewerEmail
    ? userIdFromEmail(normalizedViewerEmail)
    : "";
  const activeMembers = active.map((space) => ({
    space,
    regularMembers: normalizeRegularMembers(space),
  }));
  const { supervisedSpaceIds, staffedSpaceIds } = normalizedViewerEmail
    ? await (async () => {
        const { getViewerStaffSpaceSets } = await import("@/lib/store-staff");
        return getViewerStaffSpaceSets(normalizedViewerEmail);
      })()
    : {
        supervisedSpaceIds: new Set<string>(),
        staffedSpaceIds: new Set<string>(),
      };
  const affinityScores = viewerId
    ? computeViewerSpaceAffinityScores(
        activeMembers.map(({ space, regularMembers }) => ({
          id: space.id,
          regularMembers,
        })),
        viewerId,
      )
    : {};
  const avatarEmails: string[] = [];
  for (const { space, regularMembers } of activeMembers) {
    for (const member of regularMembers) {
      const email = emailFromUserId(member.userId);
      if (email) {
        avatarEmails.push(email);
      }
    }
    const adminEmail = normalizeEmail(space.adminEmail);
    if (adminEmail) {
      avatarEmails.push(adminEmail);
    }
  }
  const avatarByEmail = await loadProfileAvatarUrlMap(avatarEmails);
  return Promise.all(
    active.map((space) =>
      publicItemForViewer(
        space,
        viewerEmail,
        avatarByEmail,
        affinityScores[space.id],
        supervisedSpaceIds.has(space.id),
        staffedSpaceIds.has(space.id),
      ),
    ),
  );
}

export async function getPublicSpaceById(
  id: string,
  viewerEmail?: string,
): Promise<SpaceItem | null> {
  const space =
    (await listCatalogSpacesCached()).find((row) => row.id === id) ?? null;
  if (!space || space.active !== true) {
    return null;
  }
  const members = normalizeRegularMembers(space);
  const avatarEmails = members
    .map((member) => emailFromUserId(member.userId))
    .filter((email): email is string => Boolean(email));
  const adminEmail = normalizeEmail(space.adminEmail);
  if (adminEmail) {
    avatarEmails.push(adminEmail);
  }
  const normalizedViewer = normalizeEmail(viewerEmail ?? "");
  const [avatarByEmail, staffFlags] = await Promise.all([
    loadProfileAvatarUrlMap(avatarEmails),
    normalizedViewer
      ? (async () => {
          const { getViewerStaffSpaceSets } = await import("@/lib/store-staff");
          const { supervisedSpaceIds, staffedSpaceIds } =
            await getViewerStaffSpaceSets(normalizedViewer);
          return {
            supervises: supervisedSpaceIds.has(space.id),
            staffs: staffedSpaceIds.has(space.id),
          };
        })()
      : Promise.resolve({ supervises: false, staffs: false }),
  ]);
  return publicItemForViewer(
    space,
    viewerEmail,
    avatarByEmail,
    undefined,
    staffFlags.supervises,
    staffFlags.staffs,
  );
}
