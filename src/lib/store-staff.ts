/**
 * Redis store for per-space comanager (스태프) memberships.
 */

import {
  normalizePlatformUserGrade,
  type PlatformUserGrade,
} from "@/domain/admin-user";
import {
  isOwnerDemotionDeactivated,
  isOwnerSpaceInfoComplete,
} from "@/domain/admin-space";
import { avatarPublicPath, normalizeEmail } from "@/domain/auth";
import {
  gradeChangeOnStaffAccept,
  isStoreStaffInviteExcludedGrade,
  normalizeStoreStaffMembership,
  normalizeStoreStaffRole,
  storeStaffInviteExcludedGradeMessage,
  STORE_STAFF_INVITE_OWNER_MESSAGE,
  STORE_STAFF_INVITE_RESERVATION_BUSY_MESSAGE,
  STORE_STAFF_INVITE_SELF_MESSAGE,
  STORE_STAFF_INVITE_STORE_OWNER_MESSAGE,
  STORE_STAFF_NOT_FOUND_MESSAGE,
  type StoreStaffMembership,
  type StoreStaffRole,
  type StoreStaffStatus,
} from "@/domain/store-staff";
import {
  listCatalogSpaces,
  listCatalogUsers,
  setCatalogUserGradeAbsolute,
} from "@/lib/admin-catalog";
import { getRedis, isRedisConfigured } from "@/lib/redis";
import {
  findStoredUserProfile,
  getUserProfile,
} from "@/lib/user-store";

const MEMBERSHIPS_KEY = "rsvd:store-staff:memberships";

async function readAll(): Promise<StoreStaffMembership[]> {
  if (!isRedisConfigured()) {
    return [];
  }
  const rows =
    (await getRedis().get<Array<Partial<StoreStaffMembership>>>(
      MEMBERSHIPS_KEY,
    )) ?? [];
  return rows
    .map((row) => normalizeStoreStaffMembership(row))
    .filter((row): row is StoreStaffMembership => Boolean(row));
}

async function writeAll(rows: StoreStaffMembership[]): Promise<void> {
  await getRedis().set(MEMBERSHIPS_KEY, rows);
}

function newMembershipId(): string {
  return `staff-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export async function listStoreStaffForSpace(
  spaceId: string,
): Promise<StoreStaffMembership[]> {
  const id = spaceId.trim();
  const all = await readAll();
  return all
    .filter((row) => row.spaceId === id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listStoreStaffForStaffEmail(
  staffEmail: string,
): Promise<StoreStaffMembership[]> {
  const email = normalizeEmail(staffEmail);
  const all = await readAll();
  return all
    .filter((row) => row.staffEmail === email)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Space ids where this account is an accepted (active) comanager. */
export async function listActiveStoreStaffSpaceIds(
  staffEmail: string,
): Promise<string[]> {
  const rows = await listStoreStaffForStaffEmail(staffEmail);
  return rows
    .filter((row) => row.status === "active")
    .map((row) => row.spaceId);
}

/** Drop all memberships for spaces (owner demotion / purge) and resync affected staff grades. */
export async function deleteStoreStaffForSpaceIds(
  spaceIds: readonly string[],
): Promise<number> {
  const ids = new Set(
    spaceIds.map((id) => id.trim()).filter((id) => Boolean(id)),
  );
  if (ids.size === 0 || !isRedisConfigured()) {
    return 0;
  }
  const all = await readAll();
  const removedActiveByEmail = new Map<string, PlatformUserGrade | undefined>();
  const next: StoreStaffMembership[] = [];
  for (const row of all) {
    if (ids.has(row.spaceId)) {
      if (row.status === "active") {
        const email = normalizeEmail(row.staffEmail);
        if (email && !removedActiveByEmail.has(email)) {
          removedActiveByEmail.set(email, row.previousGrade);
        }
      }
      continue;
    }
    next.push(row);
  }
  const removed = all.length - next.length;
  if (removed > 0) {
    await writeAll(next);
    for (const [staffEmail, fallbackPreviousGrade] of removedActiveByEmail) {
      await syncStaffPlatformGrade(staffEmail, next, fallbackPreviousGrade);
    }
  }
  return removed;
}

export function membershipForSpaceAndStaff(
  rows: readonly StoreStaffMembership[],
  spaceId: string,
  staffEmail: string,
): StoreStaffMembership | undefined {
  const space = spaceId.trim();
  const email = normalizeEmail(staffEmail);
  return rows.find(
    (row) => row.spaceId === space && row.staffEmail === email,
  );
}

export type ViewerStaffSpaceSets = {
  staffedSpaceIds: Set<string>;
  supervisedSpaceIds: Set<string>;
  supervisorSinceBySpaceId: Map<string, string>;
};

/**
 * Single-read lookup of all active staff & supervisor spaces for `staffEmail`.
 * Avoids multiple Redis GETs of `rsvd:store-staff:memberships` per request.
 */
export async function getViewerStaffSpaceSets(
  staffEmail: string,
): Promise<ViewerStaffSpaceSets> {
  const email = normalizeEmail(staffEmail);
  const staffedSpaceIds = new Set<string>();
  const supervisedSpaceIds = new Set<string>();
  const supervisorSinceBySpaceId = new Map<string, string>();
  if (!email) {
    return { staffedSpaceIds, supervisedSpaceIds, supervisorSinceBySpaceId };
  }
  const all = await readAll();
  for (const row of all) {
    if (row.staffEmail !== email || row.status !== "active") {
      continue;
    }
    staffedSpaceIds.add(row.spaceId);
    if (normalizeStoreStaffRole(row.role) === "supervisor") {
      supervisedSpaceIds.add(row.spaceId);
      supervisorSinceBySpaceId.set(
        row.spaceId,
        row.promotedToSupervisorAt || row.acceptedAt || row.createdAt,
      );
    }
  }
  return { staffedSpaceIds, supervisedSpaceIds, supervisorSinceBySpaceId };
}

/** Space IDs where `staffEmail` is an active supervisor (책임자). */
export async function listActiveSupervisorSpaceIds(
  staffEmail: string,
): Promise<string[]> {
  const { supervisedSpaceIds } = await getViewerStaffSpaceSets(staffEmail);
  return [...supervisedSpaceIds];
}

/**
 * Map of spaceId → ISO timestamp when `staffEmail` became supervisor (책임자)
 * on that space (fallback: acceptedAt ?? createdAt).
 */
export async function listActiveSupervisorSinceBySpaceId(
  staffEmail: string,
): Promise<Map<string, string>> {
  const { supervisorSinceBySpaceId } = await getViewerStaffSpaceSets(staffEmail);
  return supervisorSinceBySpaceId;
}

/** Normalized emails of active supervisors (책임자) for `spaceId`. */
export async function listActiveSupervisorEmailsForSpace(
  spaceId: string,
): Promise<string[]> {
  const sid = spaceId.trim();
  if (!sid) {
    return [];
  }
  const all = await readAll();
  const seen = new Set<string>();
  for (const row of all) {
    if (
      row.spaceId === sid &&
      row.status === "active" &&
      normalizeStoreStaffRole(row.role) === "supervisor"
    ) {
      const email = normalizeEmail(row.staffEmail);
      if (email) {
        seen.add(email);
      }
    }
  }
  return [...seen];
}

export async function isActiveStaffForSpace(
  spaceId: string,
  staffEmail: string,
): Promise<boolean> {
  const sid = spaceId.trim();
  const email = normalizeEmail(staffEmail);
  if (!sid || !email) {
    return false;
  }
  const all = await readAll();
  return all.some(
    (row) =>
      row.spaceId === sid &&
      row.staffEmail === email &&
      row.status === "active",
  );
}

export async function isActiveSupervisorForSpace(
  spaceId: string,
  staffEmail: string,
): Promise<boolean> {
  const sid = spaceId.trim();
  const email = normalizeEmail(staffEmail);
  if (!sid || !email) {
    return false;
  }
  const all = await readAll();
  return all.some(
    (row) =>
      row.spaceId === sid &&
      row.staffEmail === email &&
      row.status === "active" &&
      normalizeStoreStaffRole(row.role) === "supervisor",
  );
}

export type StoreStaffSearchHit = {
  email: string;
  nickname: string;
  avatarUrl: string;
  /** Already pending/active on this space — show 선택 불가. */
  unavailable: boolean;
  /**
   * Guest has any live approved reservation (slot start still in the future).
   * Invite CTA becomes disabled 예약중.
   */
  reservationBusy: boolean;
};

/**
 * Exact email match. Excludes self / admin / sample / owners (grade or
 * live store adminEmail). Demotion-deactivated stores still carry adminEmail
 * until purge, but do not count as current ownership (same as re-onboarding).
 * Existing staff for the space are returned as unavailable.
 */
export async function searchStoreStaffCandidate(input: {
  spaceId: string;
  queryEmail: string;
  ownerEmail: string;
}): Promise<
  | { ok: true; user: StoreStaffSearchHit }
  | { ok: false; error: string }
> {
  const email = normalizeEmail(input.queryEmail);
  const owner = normalizeEmail(input.ownerEmail);
  if (!email) {
    return { ok: false, error: STORE_STAFF_NOT_FOUND_MESSAGE };
  }
  if (email === owner) {
    return { ok: false, error: STORE_STAFF_INVITE_SELF_MESSAGE };
  }

  const [users, storedProfile] = await Promise.all([
    listCatalogUsers(),
    findStoredUserProfile(email),
  ]);
  const catalogUser = users.find(
    (row) => normalizeEmail(row.email) === email,
  );

  if (!catalogUser && !storedProfile) {
    return { ok: false, error: STORE_STAFF_NOT_FOUND_MESSAGE };
  }

  if (catalogUser && isStoreStaffInviteExcludedGrade(catalogUser.grade)) {
    return {
      ok: false,
      error: storeStaffInviteExcludedGradeMessage(catalogUser.grade),
    };
  }
  // Catalog grade can lag; verified owners are never inviteable as staff.
  if (storedProfile?.ownerVerified) {
    return { ok: false, error: STORE_STAFF_INVITE_OWNER_MESSAGE };
  }

  const spaces = await listCatalogSpaces();
  const ownsLiveStore = spaces.some(
    (space) =>
      normalizeEmail(space.adminEmail) === email &&
      !isOwnerDemotionDeactivated(space),
  );
  if (ownsLiveStore) {
    return { ok: false, error: STORE_STAFF_INVITE_STORE_OWNER_MESSAGE };
  }

  const existing = membershipForSpaceAndStaff(
    await listStoreStaffForSpace(input.spaceId),
    input.spaceId,
    email,
  );
  const profile = storedProfile ?? (await getUserProfile(email));
  const avatarUrl = profile.hasAvatar
    ? avatarPublicPath(email, profile.avatarVersion)
    : "";
  const reservationBusy = await guestHasAnyInProgressReservation(email);
  return {
    ok: true,
    user: {
      email,
      nickname: profile.nickname || catalogUser?.nickname || email,
      avatarUrl,
      unavailable: Boolean(existing),
      reservationBusy,
    },
  };
}

/** True when the guest has any future owner-approved visit (any space). */
async function guestHasAnyInProgressReservation(
  guestEmail: string,
): Promise<boolean> {
  try {
    const { listGuestReservationRequests } = await import(
      "@/lib/reservation-request-store"
    );
    const { hasInProgressReservation } = await import(
      "@/domain/reservation-request"
    );
    const records = await listGuestReservationRequests(guestEmail);
    return records.some((record) => hasInProgressReservation(record));
  } catch (error) {
    console.error("guestHasAnyInProgressReservation failed", error);
    return false;
  }
}

export async function inviteStoreStaff(input: {
  spaceId: string;
  spaceName: string;
  ownerEmail: string;
  staffEmail: string;
}): Promise<
  | { ok: true; membership: StoreStaffMembership }
  | { ok: false; error: string }
> {
  const staffEmail = normalizeEmail(input.staffEmail);
  const ownerEmail = normalizeEmail(input.ownerEmail);
  const hit = await searchStoreStaffCandidate({
    spaceId: input.spaceId,
    queryEmail: staffEmail,
    ownerEmail,
  });
  if (!hit.ok) {
    return { ok: false, error: hit.error };
  }
  if (hit.user.unavailable) {
    return { ok: false, error: "이미 초대되었거나 스태프인 계정입니다." };
  }
  if (hit.user.reservationBusy) {
    return { ok: false, error: STORE_STAFF_INVITE_RESERVATION_BUSY_MESSAGE };
  }

  const membership: StoreStaffMembership = {
    id: newMembershipId(),
    spaceId: input.spaceId.trim(),
    spaceName: input.spaceName.trim(),
    ownerEmail,
    staffEmail,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  const all = await readAll();
  all.push(membership);
  await writeAll(all);
  return { ok: true, membership };
}

export async function cancelPendingStoreStaff(input: {
  membershipId: string;
  ownerEmail: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const owner = normalizeEmail(input.ownerEmail);
  const all = await readAll();
  const index = all.findIndex((row) => row.id === input.membershipId.trim());
  if (index < 0) {
    return { ok: false, error: "초대를 찾을 수 없습니다." };
  }
  const row = all[index]!;
  if (row.ownerEmail !== owner) {
    return { ok: false, error: "권한이 없습니다." };
  }
  if (row.status !== "pending") {
    return { ok: false, error: "승인대기 초대만 취소할 수 있습니다." };
  }
  all.splice(index, 1);
  await writeAll(all);
  return { ok: true };
}

async function syncStaffPlatformGrade(
  staffEmail: string,
  allMemberships: readonly StoreStaffMembership[],
  fallbackPreviousGrade?: PlatformUserGrade,
): Promise<void> {
  const normalized = normalizeEmail(staffEmail);
  const activeRows = allMemberships.filter(
    (item) =>
      normalizeEmail(item.staffEmail) === normalized &&
      item.status === "active",
  );
  const users = await listCatalogUsers();
  const catalogUser = users.find(
    (user) => normalizeEmail(user.email) === normalized,
  );
  const currentGrade = normalizePlatformUserGrade(catalogUser?.grade);
  if (currentGrade === "admin" || currentGrade === "owner") {
    return;
  }
  const hasSupervisor = activeRows.some(
    (item) => normalizeStoreStaffRole(item.role) === "supervisor",
  );
  if (hasSupervisor) {
    if (currentGrade !== "supervisor") {
      await setCatalogUserGradeAbsolute(normalized, "supervisor");
    }
    return;
  }
  if (activeRows.length > 0) {
    if (currentGrade !== "staff") {
      await setCatalogUserGradeAbsolute(normalized, "staff");
    }
    return;
  }
  if (currentGrade === "staff" || currentGrade === "supervisor") {
    const restoreGrade = fallbackPreviousGrade ?? "user3";
    await setCatalogUserGradeAbsolute(normalized, restoreGrade);
  }
}

/**
 * Owner promotes an active staff member to supervisor (책임자) on their space,
 * or demotes a supervisor back to staff on that space.
 */
export async function updateStoreStaffRole(input: {
  membershipId: string;
  ownerEmail: string;
  role: StoreStaffRole;
}): Promise<
  | { ok: true; membership: StoreStaffMembership }
  | { ok: false; error: string }
> {
  const owner = normalizeEmail(input.ownerEmail);
  const all = await readAll();
  const index = all.findIndex((row) => row.id === input.membershipId.trim());
  if (index < 0) {
    return { ok: false, error: "스태프 정보를 찾을 수 없습니다." };
  }
  const row = all[index]!;
  if (row.ownerEmail !== owner) {
    return { ok: false, error: "권한이 없습니다." };
  }
  if (row.status !== "active") {
    return {
      ok: false,
      error: "등록 완료된 스태프만 책임자로 지정할 수 있습니다.",
    };
  }
  const nextRole = normalizeStoreStaffRole(input.role);
  const wasSupervisor = normalizeStoreStaffRole(row.role) === "supervisor";
  const next: StoreStaffMembership = {
    ...row,
    ...(nextRole === "supervisor"
      ? {
          role: "supervisor",
          promotedToSupervisorAt: wasSupervisor
            ? (row.promotedToSupervisorAt ?? new Date().toISOString())
            : new Date().toISOString(),
        }
      : {}),
  };
  if (nextRole !== "supervisor") {
    delete next.role;
    delete next.promotedToSupervisorAt;
  }
  all[index] = next;
  await writeAll(all);
  await syncStaffPlatformGrade(row.staffEmail, all, row.previousGrade);
  return { ok: true, membership: next };
}

/**
 * Owner releases an active store-staff membership.
 * Restores the user's previousGrade (default user3) when no other active
 * store-staff memberships remain for that email.
 */
export async function releaseActiveStoreStaff(input: {
  membershipId: string;
  ownerEmail: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const owner = normalizeEmail(input.ownerEmail);
  const all = await readAll();
  const index = all.findIndex((row) => row.id === input.membershipId.trim());
  if (index < 0) {
    return { ok: false, error: "스태프 정보를 찾을 수 없습니다." };
  }
  const row = all[index]!;
  if (row.ownerEmail !== owner) {
    return { ok: false, error: "권한이 없습니다." };
  }
  if (row.status !== "active") {
    return { ok: false, error: "등록 완료된 스태프만 해제할 수 있습니다." };
  }
  all.splice(index, 1);
  await writeAll(all);

  await syncStaffPlatformGrade(row.staffEmail, all, row.previousGrade);
  return { ok: true };
}

export async function rejectPendingStoreStaff(input: {
  membershipId: string;
  staffEmail: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = normalizeEmail(input.staffEmail);
  const all = await readAll();
  const index = all.findIndex((row) => row.id === input.membershipId.trim());
  if (index < 0) {
    return { ok: false, error: "초대를 찾을 수 없습니다." };
  }
  const row = all[index]!;
  if (row.staffEmail !== staff) {
    return { ok: false, error: "권한이 없습니다." };
  }
  if (row.status !== "pending") {
    return { ok: false, error: "승인대기 초대만 거절할 수 있습니다." };
  }
  all.splice(index, 1);
  await writeAll(all);
  return { ok: true };
}

export async function acceptStoreStaff(input: {
  membershipId: string;
  staffEmail: string;
}): Promise<
  | { ok: true; membership: StoreStaffMembership }
  | { ok: false; error: string }
> {
  const staff = normalizeEmail(input.staffEmail);
  const all = await readAll();
  const index = all.findIndex((row) => row.id === input.membershipId.trim());
  if (index < 0) {
    return { ok: false, error: "초대를 찾을 수 없습니다." };
  }
  const row = all[index]!;
  if (row.staffEmail !== staff) {
    return { ok: false, error: "권한이 없습니다." };
  }
  if (row.status !== "pending") {
    return { ok: false, error: "이미 처리된 초대입니다." };
  }

  const users = await listCatalogUsers();
  const catalogUser = users.find(
    (user) => normalizeEmail(user.email) === staff,
  );
  const currentGrade = normalizePlatformUserGrade(catalogUser?.grade);
  const { nextGrade, previousGrade } = gradeChangeOnStaffAccept(currentGrade);
  if (nextGrade !== currentGrade) {
    await setCatalogUserGradeAbsolute(staff, nextGrade);
  }

  const existingPreviousGrade = all.find(
    (item) =>
      normalizeEmail(item.staffEmail) === staff &&
      item.status === "active" &&
      item.previousGrade,
  )?.previousGrade;

  const next: StoreStaffMembership = {
    ...row,
    status: "active" satisfies StoreStaffStatus,
    acceptedAt: new Date().toISOString(),
    previousGrade: previousGrade ?? row.previousGrade ?? existingPreviousGrade,
  };
  all[index] = next;
  await writeAll(all);
  return { ok: true, membership: next };
}

export type StoreStaffListItem = StoreStaffMembership & {
  nickname: string;
  avatarUrl: string;
  ownerNickname?: string;
  /** Catalog completeness — gates supervisor 관리자예약 CTA. */
  spaceComplete?: boolean;
};

export async function enrichOwnerStaffList(
  rows: StoreStaffMembership[],
): Promise<StoreStaffListItem[]> {
  return Promise.all(
    rows.map(async (row) => {
      const profile = await getUserProfile(row.staffEmail);
      return {
        ...row,
        nickname: profile.nickname || row.staffEmail,
        avatarUrl: profile.hasAvatar
          ? avatarPublicPath(row.staffEmail, profile.avatarVersion)
          : "",
      };
    }),
  );
}

export async function enrichStaffDeskList(
  rows: StoreStaffMembership[],
): Promise<StoreStaffListItem[]> {
  const spaces = await listCatalogSpaces();
  const spaceById = new Map(spaces.map((space) => [space.id, space]));
  return Promise.all(
    rows.map(async (row) => {
      const ownerProfile = await getUserProfile(row.ownerEmail);
      const space = spaceById.get(row.spaceId);
      return {
        ...row,
        nickname: "",
        avatarUrl: "",
        ownerNickname: ownerProfile.nickname || row.ownerEmail,
        spaceComplete: space ? isOwnerSpaceInfoComplete(space) : false,
      };
    }),
  );
}
