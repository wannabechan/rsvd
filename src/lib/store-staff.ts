/**
 * Redis store for per-space comanager (스태프) memberships.
 */

import { normalizePlatformUserGrade } from "@/domain/admin-user";
import { normalizeEmail } from "@/domain/auth";
import {
  gradeChangeOnStaffAccept,
  isStoreStaffInviteExcludedGrade,
  normalizeStoreStaffMembership,
  type StoreStaffMembership,
  type StoreStaffStatus,
} from "@/domain/store-staff";
import {
  listCatalogSpaces,
  listCatalogUsers,
  setCatalogUserGradeAbsolute,
} from "@/lib/admin-catalog";
import { getRedis, isRedisConfigured } from "@/lib/redis";
import { getProfileAvatarPublicUrl, getUserProfile } from "@/lib/user-store";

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

export async function hasAnyStoreStaffDesk(
  staffEmail: string,
): Promise<boolean> {
  const rows = await listStoreStaffForStaffEmail(staffEmail);
  return rows.length > 0;
}

export async function findStoreStaffMembership(
  membershipId: string,
): Promise<StoreStaffMembership | null> {
  const id = membershipId.trim();
  if (!id) {
    return null;
  }
  const all = await readAll();
  return all.find((row) => row.id === id) ?? null;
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

export type StoreStaffSearchHit = {
  email: string;
  nickname: string;
  avatarUrl: string;
  /** Already pending/active on this space — show 선택 불가. */
  unavailable: boolean;
};

/**
 * Exact email match. Excludes self / admin / sample / owners (grade or
 * adminEmail). Existing staff for the space are returned as unavailable.
 */
export async function searchStoreStaffCandidate(input: {
  spaceId: string;
  queryEmail: string;
  ownerEmail: string;
}): Promise<StoreStaffSearchHit | null> {
  const email = normalizeEmail(input.queryEmail);
  const owner = normalizeEmail(input.ownerEmail);
  if (!email || email === owner) {
    return null;
  }

  const users = await listCatalogUsers();
  const user = users.find((row) => normalizeEmail(row.email) === email);
  if (!user) {
    return null;
  }
  if (isStoreStaffInviteExcludedGrade(user.grade)) {
    return null;
  }

  const spaces = await listCatalogSpaces();
  const ownsAnotherStore = spaces.some(
    (space) => normalizeEmail(space.adminEmail) === email,
  );
  if (ownsAnotherStore) {
    return null;
  }

  const existing = membershipForSpaceAndStaff(
    await listStoreStaffForSpace(input.spaceId),
    input.spaceId,
    email,
  );
  const profile = await getUserProfile(email);
  const avatarUrl = await getProfileAvatarPublicUrl(email);
  return {
    email,
    nickname: profile.nickname || user.nickname || email,
    avatarUrl,
    unavailable: Boolean(existing),
  };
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
  if (!hit) {
    return { ok: false, error: "초대할 수 없는 계정입니다." };
  }
  if (hit.unavailable) {
    return { ok: false, error: "이미 초대되었거나 스태프인 계정입니다." };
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

  const next: StoreStaffMembership = {
    ...row,
    status: "active" satisfies StoreStaffStatus,
    acceptedAt: new Date().toISOString(),
    previousGrade: previousGrade ?? row.previousGrade,
  };
  all[index] = next;
  await writeAll(all);
  return { ok: true, membership: next };
}

export type StoreStaffListItem = StoreStaffMembership & {
  nickname: string;
  avatarUrl: string;
  ownerNickname?: string;
};

export async function enrichOwnerStaffList(
  rows: StoreStaffMembership[],
): Promise<StoreStaffListItem[]> {
  const out: StoreStaffListItem[] = [];
  for (const row of rows) {
    const profile = await getUserProfile(row.staffEmail);
    const avatarUrl = await getProfileAvatarPublicUrl(row.staffEmail);
    out.push({
      ...row,
      nickname: profile.nickname || row.staffEmail,
      avatarUrl,
    });
  }
  return out;
}

export async function enrichStaffDeskList(
  rows: StoreStaffMembership[],
): Promise<StoreStaffListItem[]> {
  const out: StoreStaffListItem[] = [];
  for (const row of rows) {
    const ownerProfile = await getUserProfile(row.ownerEmail);
    out.push({
      ...row,
      nickname: "",
      avatarUrl: "",
      ownerNickname: ownerProfile.nickname || row.ownerEmail,
    });
  }
  return out;
}
