/**
 * Store comanager (스태프) invites — per space, pending → active.
 * Keep free of React/Next/DOM.
 */

import {
  normalizePlatformUserGrade,
  platformUserGradeRank,
  type PlatformUserGrade,
} from "@/domain/admin-user";
import { normalizeEmail } from "@/domain/auth";

export const STORE_STAFF_STATUSES = ["pending", "active"] as const;
export type StoreStaffStatus = (typeof STORE_STAFF_STATUSES)[number];

export const STORE_STAFF_ROLES = ["staff", "supervisor"] as const;
export type StoreStaffRole = (typeof STORE_STAFF_ROLES)[number];

export type StoreStaffMembership = {
  id: string;
  spaceId: string;
  /** Denormalized for staff desk list. */
  spaceName: string;
  ownerEmail: string;
  staffEmail: string;
  status: StoreStaffStatus;
  /** Per-space role once active; omitted/undefined defaults to "staff". */
  role?: StoreStaffRole;
  createdAt: string;
  acceptedAt?: string;
  /** ISO timestamp when this membership was promoted to supervisor (책임자). */
  promotedToSupervisorAt?: string;
  /**
   * Catalog grade before promote-to-staff on accept.
   * Used later when the owner releases the staff seat (B2: restore UI later).
   */
  previousGrade?: PlatformUserGrade;
};

export const STORE_STAFF_OWNER_PAGE_TITLE = "관리 스태프 지정";
export const STORE_STAFF_OWNER_SECTION_TITLE = "관리 스태프";
export const STORE_STAFF_DESK_TITLE = "관리 스태프 매장";
export const STORE_STAFF_DESK_INVITER_LABEL = "초대계정";
export const STORE_STAFF_SEARCH_PLACEHOLDER = "이메일로 검색";

export function storeStaffDeskSpaceLine(spaceName: string): string {
  return spaceName.trim() || "매장";
}

export function storeStaffDeskInviterLine(ownerEmail: string): string {
  return `${STORE_STAFF_DESK_INVITER_LABEL}: ${ownerEmail.trim()}`;
}
export const STORE_STAFF_CONFIRM_INVITE_LABEL = "초대";
export const STORE_STAFF_STATUS_PENDING_LABEL = "승인대기";
export const STORE_STAFF_STATUS_ACTIVE_LABEL = "스태프";
export const STORE_STAFF_ROLE_SUPERVISOR_LABEL = "책임자";
export const STORE_STAFF_SELECT_UNAVAILABLE_LABEL = "선택 불가";
/** Search hit has a live approved reservation — invite button disabled. */
export const STORE_STAFF_INVITE_RESERVATION_BUSY_LABEL = "예약중";
export const STORE_STAFF_NOT_FOUND_MESSAGE = "사용자를 찾을 수 없습니다.";
export const STORE_STAFF_INVITE_SELF_MESSAGE =
  "본인 계정은 스태프로 지정할 수 없습니다.";
export const STORE_STAFF_INVITE_OWNER_MESSAGE =
  "사장님 계정은 스태프로 지정할 수 없습니다.";
export const STORE_STAFF_INVITE_ADMIN_MESSAGE =
  "관리자 계정은 스태프로 지정할 수 없습니다.";
export const STORE_STAFF_INVITE_SAMPLE_MESSAGE =
  "샘플 계정은 스태프로 지정할 수 없습니다.";
export const STORE_STAFF_INVITE_STORE_OWNER_MESSAGE =
  "다른 매장의 사장님 계정은 스태프로 지정할 수 없습니다.";
export const STORE_STAFF_INVITE_RESERVATION_BUSY_MESSAGE =
  "진행 중 예약이 있는 계정은 스태프로 지정할 수 없습니다.";

export function storeStaffAcceptConfirmMessage(spaceName: string): string {
  const name = spaceName.trim() || "매장";
  return `${name} 스태프로 등록하시겠습니까?`;
}

export function storeStaffRoleModalTitle(nicknameOrEmail: string): string {
  const name = nicknameOrEmail.trim() || "해당 사용자";
  return `${name} 직원 등급 변경`;
}
export const STORE_STAFF_ROLE_MODAL_STAFF_BODY =
  "스태프를 책임자로 지정할 경우, 책임자로 지정된 직원은 손님들과의 예약챗에 참여하며 예약을 직접 관리할 수 있게 됩니다.";
export const STORE_STAFF_ROLE_MODAL_SUPERVISOR_BODY =
  "책임자가 스태프로 변경될 경우, 스태프로 지정된 직원은 손님들과의 예약챗에 직접 참여할 수 없습니다. 예약 상황 조회 및 비용 요청 등의 일반 직원 역할을 수행하게 됩니다.";
export const STORE_STAFF_ROLE_MODAL_CANCEL_LABEL = "취소";
export const STORE_STAFF_ROLE_MODAL_RELEASE_LABEL = "직원 해제";
export const STORE_STAFF_ROLE_MODAL_PROMOTE_LABEL = "책임자 지정";
export const STORE_STAFF_ROLE_MODAL_DEMOTE_LABEL = "스태프로 변경";
export const STORE_STAFF_EDIT_LABEL = "수정";

export function normalizeStoreStaffRole(
  value: string | null | undefined,
): StoreStaffRole {
  return value === "supervisor" ? "supervisor" : "staff";
}

function ownerStaffSortRank(row: {
  status: StoreStaffStatus;
  role?: StoreStaffRole;
}): number {
  if (row.status === "pending") {
    return 2;
  }
  return normalizeStoreStaffRole(row.role) === "supervisor" ? 0 : 1;
}

/**
 * Owner staff list order:
 * 1) higher role first: supervisor (책임자) → staff (스태프) → pending (승인대기)
 * 2) Korean alphabetical order by display name (가나다순)
 */
export function sortOwnerStoreStaffList<
  T extends {
    status: StoreStaffStatus;
    role?: StoreStaffRole;
    nickname?: string;
    staffEmail: string;
  },
>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const rankDiff = ownerStaffSortRank(a) - ownerStaffSortRank(b);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    const aName = (a.nickname || a.staffEmail).trim();
    const bName = (b.nickname || b.staffEmail).trim();
    return aName.localeCompare(bName, "ko");
  });
}

export function storeStaffCancelConfirmMessage(nicknameOrEmail: string): string {
  const who = nicknameOrEmail.trim() || "이 사용자";
  return `${who} 초대를 취소하시겠습니까?`;
}

export function isStoreStaffStatus(
  value: string | null | undefined,
): value is StoreStaffStatus {
  return (
    typeof value === "string" &&
    (STORE_STAFF_STATUSES as readonly string[]).includes(value)
  );
}

/** Grades that may be invited (not excluded by role alone). */
export function isStoreStaffInviteExcludedGrade(
  grade: string | null | undefined,
): boolean {
  const normalized = normalizePlatformUserGrade(grade);
  return (
    normalized === "admin" ||
    normalized === "owner" ||
    normalized === "sample"
  );
}

/** User-facing reason when a grade alone blocks invite. */
export function storeStaffInviteExcludedGradeMessage(
  grade: string | null | undefined,
): string {
  const normalized = normalizePlatformUserGrade(grade);
  if (normalized === "admin") {
    return STORE_STAFF_INVITE_ADMIN_MESSAGE;
  }
  if (normalized === "sample") {
    return STORE_STAFF_INVITE_SAMPLE_MESSAGE;
  }
  return STORE_STAFF_INVITE_OWNER_MESSAGE;
}

/**
 * On accept: promote to staff when below staff; keep owner/admin/staff.
 * Returns the grade to write and optional previousGrade to persist.
 */
export function gradeChangeOnStaffAccept(current: PlatformUserGrade): {
  nextGrade: PlatformUserGrade;
  previousGrade?: PlatformUserGrade;
} {
  if (platformUserGradeRank(current) > platformUserGradeRank("staff")) {
    return { nextGrade: "staff", previousGrade: current };
  }
  return { nextGrade: current };
}

export function normalizeStoreStaffMembership(
  raw: Partial<StoreStaffMembership> | null | undefined,
): StoreStaffMembership | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const spaceId = typeof raw.spaceId === "string" ? raw.spaceId.trim() : "";
  const staffEmail = normalizeEmail(raw.staffEmail);
  const ownerEmail = normalizeEmail(raw.ownerEmail);
  if (!id || !spaceId || !staffEmail || !ownerEmail) {
    return null;
  }
  if (!isStoreStaffStatus(raw.status)) {
    return null;
  }
  const previousGrade =
    typeof raw.previousGrade === "string"
      ? normalizePlatformUserGrade(raw.previousGrade)
      : undefined;
  return {
    id,
    spaceId,
    spaceName: typeof raw.spaceName === "string" ? raw.spaceName.trim() : "",
    ownerEmail,
    staffEmail,
    status: raw.status,
    ...(raw.role === "supervisor" ? { role: "supervisor" as const } : {}),
    createdAt:
      typeof raw.createdAt === "string" && raw.createdAt.trim()
        ? raw.createdAt.trim()
        : new Date().toISOString(),
    acceptedAt:
      typeof raw.acceptedAt === "string" && raw.acceptedAt.trim()
        ? raw.acceptedAt.trim()
        : undefined,
    ...(typeof raw.promotedToSupervisorAt === "string" &&
    raw.promotedToSupervisorAt.trim()
      ? { promotedToSupervisorAt: raw.promotedToSupervisorAt.trim() }
      : {}),
    previousGrade,
  };
}
