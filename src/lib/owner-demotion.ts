/**
 * Admin owner→user demotion: clear owner access, deactivate stores,
 * wipe reservation chats / matched candidates, set absolute grade.
 * Also used by onboarding-deadline auto-demotion (same side effects).
 */

import { normalizeEmail } from "@/domain/auth";
import {
  OWNER_DEMOTION_EMAIL_MISMATCH_MESSAGE,
  isOwnerDemotionTargetGrade,
  type OwnerDemotionTargetGrade,
} from "@/domain/admin-user";
import { ownerHasDemotionBlockingReservations } from "@/domain/reservation-request";
import {
  deactivateSpacesForOwnerDemotion,
  listCatalogUsers,
  setCatalogUserGradeAbsolute,
} from "@/lib/admin-catalog";
import { deleteSpaceCandidatesByMatchedEmail } from "@/lib/admin-space-candidates";
import {
  listOwnerReservationRequests,
  purgeReservationChatsForOwner,
  purgeReservationChatsForSpace,
} from "@/lib/reservation-request-store";
import { clearOwnerVerified } from "@/lib/user-store";

export type OwnerDemotionStatus = {
  email: string;
  grade: string;
  blocked: boolean;
};

export async function getOwnerDemotionStatus(
  email: string,
): Promise<OwnerDemotionStatus | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return null;
  }
  const users = await listCatalogUsers();
  const user = users.find((row) => normalizeEmail(row.email) === normalized);
  if (!user || user.grade !== "owner") {
    return null;
  }
  const records = await listOwnerReservationRequests(normalized);
  return {
    email: normalized,
    grade: user.grade,
    blocked: ownerHasDemotionBlockingReservations(records),
  };
}

export type ApplyOwnerDemotionResult =
  | { ok: true; userEmail: string; grade: OwnerDemotionTargetGrade }
  | {
      ok: false;
      reason:
        | "not-owner"
        | "invalid-grade"
        | "email-mismatch"
        | "blocked"
        | "store-unavailable";
      error: string;
    };

/**
 * Shared demotion side effects (admin pencil + onboarding auto-demotion).
 * Skips email confirm; still refuses when blocking reservations exist.
 */
export async function applyOwnerDemotion(input: {
  email: string;
  grade: OwnerDemotionTargetGrade;
}): Promise<ApplyOwnerDemotionResult> {
  const email = normalizeEmail(input.email);
  if (!email) {
    return {
      ok: false,
      reason: "not-owner",
      error: "사용자를 찾을 수 없습니다.",
    };
  }
  if (!isOwnerDemotionTargetGrade(input.grade)) {
    return {
      ok: false,
      reason: "invalid-grade",
      error: "선택할 수 없는 등급입니다.",
    };
  }

  const status = await getOwnerDemotionStatus(email);
  if (!status) {
    return {
      ok: false,
      reason: "not-owner",
      error: "owner 등급 사용자만 수정할 수 있습니다.",
    };
  }
  if (status.blocked) {
    return {
      ok: false,
      reason: "blocked",
      error: "진행 중인 예약이 있어 등급을 수정할 수 없습니다.",
    };
  }

  // Pending holds do not block; wipe all owner-store chats (guest side too).
  await purgeReservationChatsForOwner(email);

  const deactivated = await deactivateSpacesForOwnerDemotion(email);
  for (const space of deactivated) {
    // Belt-and-suspenders if inbox list missed a thread key.
    await purgeReservationChatsForSpace(space.id);
  }
  try {
    const { deleteStoreStaffForSpaceIds } = await import("@/lib/store-staff");
    await deleteStoreStaffForSpaceIds(deactivated.map((space) => space.id));
  } catch (error) {
    console.error("owner demotion staff cleanup failed", error);
  }

  await deleteSpaceCandidatesByMatchedEmail(email);
  await clearOwnerVerified(email);
  const updated = await setCatalogUserGradeAbsolute(email, input.grade);
  if (!updated) {
    return {
      ok: false,
      reason: "store-unavailable",
      error: "저장소가 연결되지 않았습니다.",
    };
  }

  return { ok: true, userEmail: email, grade: input.grade };
}

export type DemoteOwnerResult = ApplyOwnerDemotionResult;

export async function demoteOwnerUser(input: {
  email: string;
  grade: string;
  confirmEmail: string;
}): Promise<DemoteOwnerResult> {
  const email = normalizeEmail(input.email);
  const confirmEmail = normalizeEmail(input.confirmEmail);
  if (!email) {
    return {
      ok: false,
      reason: "not-owner",
      error: "사용자를 찾을 수 없습니다.",
    };
  }
  if (email !== confirmEmail) {
    return {
      ok: false,
      reason: "email-mismatch",
      error: OWNER_DEMOTION_EMAIL_MISMATCH_MESSAGE,
    };
  }
  if (!isOwnerDemotionTargetGrade(input.grade)) {
    return {
      ok: false,
      reason: "invalid-grade",
      error: "선택할 수 없는 등급입니다.",
    };
  }

  return applyOwnerDemotion({ email, grade: input.grade });
}
