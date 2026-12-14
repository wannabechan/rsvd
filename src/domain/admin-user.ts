/**
 * Admin-managed platform users.
 *
 * Grade ladder (high → low privilege):
 * - admin: platform operator
 * - owner: 사장님 — owns/operates store(s) as adminEmail
 * - supervisor: 책임자 — co-manages with reservation-chat / 관리자예약 rights
 * - staff: 매장 스태프 — co-manages (calendar lookup; not store-side chat party)
 * - user1 / user2 / user3: guest tiers
 * - sample: seed / demo accounts
 */

export const PLATFORM_USER_GRADES = [
  "admin",
  "owner",
  "supervisor",
  "staff",
  "user1",
  "user2",
  "user3",
  "sample",
] as const;

export type PlatformUserGrade = (typeof PLATFORM_USER_GRADES)[number];

/** Grades an admin may demote an `owner` account to (users tab). */
export const OWNER_DEMOTION_TARGET_GRADES = [
  "user1",
  "user2",
  "user3",
] as const;

export type OwnerDemotionTargetGrade =
  (typeof OWNER_DEMOTION_TARGET_GRADES)[number];

export function isOwnerDemotionTargetGrade(
  grade: string | null | undefined,
): grade is OwnerDemotionTargetGrade {
  return (
    typeof grade === "string" &&
    (OWNER_DEMOTION_TARGET_GRADES as readonly string[]).includes(grade)
  );
}

/** Confirm copy before the email re-entry step. */
export function ownerDemotionConfirmMessage(input: {
  email: string;
  fromGrade: string;
  toGrade: string;
}): string {
  return `${input.email.trim()} 사용자의 등급을 ${input.fromGrade}에서 ${input.toGrade}으로 수정하시겠습니까?`;
}

export const OWNER_DEMOTION_EMAIL_MISMATCH_MESSAGE =
  "이메일이 일치하지 않습니다";

/** Default grade for newly onboarded accounts. */
export const DEFAULT_PLATFORM_USER_GRADE: PlatformUserGrade = "user3";

/** Pre-rename Redis value for the 사장님(매장 운영) grade. */
const LEGACY_OWNER_GRADE = "manager";

export type AdminUser = {
  id: string;
  email: string;
  /** ISO date (YYYY-MM-DD or full ISO). */
  joinedAt: string;
  nickname: string;
  phone: string;
  grade: PlatformUserGrade;
};

/** Map legacy `manager` → `owner`; unknown → default. */
export function normalizePlatformUserGrade(
  grade: string | null | undefined,
): PlatformUserGrade {
  if (grade === LEGACY_OWNER_GRADE) {
    return "owner";
  }
  if (
    typeof grade === "string" &&
    (PLATFORM_USER_GRADES as readonly string[]).includes(grade)
  ) {
    return grade as PlatformUserGrade;
  }
  return DEFAULT_PLATFORM_USER_GRADE;
}

export function normalizeAdminUser(user: AdminUser): AdminUser {
  const grade = normalizePlatformUserGrade(user.grade);
  return grade === user.grade ? user : { ...user, grade };
}

/** 사장님 소유의 매장을 같이 운영하는 스태프 등급. */
export function isStoreStaffGrade(
  grade: string | null | undefined,
): boolean {
  return normalizePlatformUserGrade(grade) === "staff";
}

/**
 * Store-side operator grades: owner (매장 계정), supervisor (책임자), or staff (공동 관리).
 * Distinct from platform `admin`.
 */
export function isStoreOperatorGrade(
  grade: string | null | undefined,
): boolean {
  const normalized = normalizePlatformUserGrade(grade);
  return (
    normalized === "owner" ||
    normalized === "supervisor" ||
    normalized === "staff"
  );
}

export function formatJoinedAt(joinedAt: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(joinedAt)) {
    return joinedAt.slice(0, 10);
  }
  const parsed = Date.parse(joinedAt);
  if (!Number.isFinite(parsed)) {
    return joinedAt;
  }
  return new Date(parsed).toISOString().slice(0, 10);
}

export const ADMIN_USER_SORT_KEYS = [
  "email",
  "joinedAt",
  "nickname",
  "phone",
  "grade",
] as const;

export type AdminUserSortKey = (typeof ADMIN_USER_SORT_KEYS)[number];
export type AdminUserSortDir = "asc" | "desc";

/** Rank for grade sort: admin → owner → staff → user1 → user2 → user3 → sample. */
export function platformUserGradeRank(grade: string): number {
  const index = (PLATFORM_USER_GRADES as readonly string[]).indexOf(
    normalizePlatformUserGrade(grade),
  );
  return index >= 0 ? index : PLATFORM_USER_GRADES.length;
}

/** Keep the more privileged grade (lower rank wins). */
export function preferHigherPrivilegeGrade(
  a: PlatformUserGrade,
  b: PlatformUserGrade,
): PlatformUserGrade {
  return platformUserGradeRank(a) <= platformUserGradeRank(b) ? a : b;
}

export function filterAdminUsers(
  users: readonly AdminUser[],
  query: string,
): AdminUser[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [...users];
  }
  return users.filter((user) => {
    const haystack = [
      user.email,
      formatJoinedAt(user.joinedAt),
      user.nickname,
      user.phone,
      user.grade,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function compareAdminUsers(
  a: AdminUser,
  b: AdminUser,
  key: AdminUserSortKey,
  dir: AdminUserSortDir,
): number {
  const sign = dir === "asc" ? 1 : -1;
  if (key === "joinedAt") {
    const aMs = Date.parse(a.joinedAt) || 0;
    const bMs = Date.parse(b.joinedAt) || 0;
    if (aMs !== bMs) {
      return (aMs - bMs) * sign;
    }
  } else if (key === "grade") {
    // Lower rank index = higher privilege (admin → sample).
    // Desc shows higher privilege first.
    const compared =
      platformUserGradeRank(b.grade) - platformUserGradeRank(a.grade);
    if (compared !== 0) {
      return compared * sign;
    }
  } else {
    const left = String(a[key] ?? "").toLowerCase();
    const right = String(b[key] ?? "").toLowerCase();
    const compared = left.localeCompare(right, "ko");
    if (compared !== 0) {
      return compared * sign;
    }
  }
  return a.email.localeCompare(b.email, "ko");
}

export function sortAdminUsers(
  users: readonly AdminUser[],
  key: AdminUserSortKey,
  dir: AdminUserSortDir,
): AdminUser[] {
  return [...users].sort((a, b) => compareAdminUsers(a, b, key, dir));
}
