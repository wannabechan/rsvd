/**
 * Shared owner/staff authorization for 손익관리 cost APIs.
 */

import { normalizeEmail } from "@/domain/auth";
import {
  isOwnerDemotionDeactivated,
  type AdminSpace,
} from "@/domain/admin-space";
import type { ProfitCostStoreOption } from "@/domain/profit-management";
import {
  getCatalogSpaceById,
  getOwnedCatalogSpaceById,
  listOwnedProfitEnabledSpaceIds,
} from "@/lib/admin-catalog";
import {
  getViewerStaffSpaceSets,
  listActiveStoreStaffSpaceIds,
} from "@/lib/store-staff";

export type ProfitCostSpaceRole = "owner" | "supervisor" | "staff";

export type ProfitCostSpaceAccess =
  | { ok: true; space: AdminSpace; role: ProfitCostSpaceRole }
  | { ok: false; status: 403 | 404; error: string };

/** Owner + supervisor may register paid costs; staff is 결제요청-only. */
export function profitCostRoleCanConfirmPayment(
  role: ProfitCostSpaceRole,
): boolean {
  return role === "owner" || role === "supervisor";
}

/** Owner + supervisor may use bulk cost upload for an accessible store. */
export function profitCostRoleCanBulkRegister(
  role: ProfitCostSpaceRole,
): boolean {
  return role === "owner" || role === "supervisor";
}

/** Active-staff space ids that also have admin 손익관리 ON. */
export async function listStaffProfitEnabledSpaceIds(
  email: string,
): Promise<string[]> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return [];
  }
  const activeIds = await listActiveStoreStaffSpaceIds(normalized);
  if (activeIds.length === 0) {
    return [];
  }
  const out: string[] = [];
  for (const spaceId of activeIds) {
    const space = await getCatalogSpaceById(spaceId);
    if (!space || isOwnerDemotionDeactivated(space)) {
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

/** Store chips for staff cost desk (active + profit ON), with membership role. */
export async function listStaffProfitEnabledStoreOptions(
  email: string,
): Promise<ProfitCostStoreOption[]> {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return [];
  }
  const [{ supervisedSpaceIds }, ids] = await Promise.all([
    getViewerStaffSpaceSets(normalized),
    listStaffProfitEnabledSpaceIds(normalized),
  ]);
  const out: ProfitCostStoreOption[] = [];
  for (const id of ids) {
    const space = await getCatalogSpaceById(id);
    if (!space) {
      continue;
    }
    out.push({
      id: space.id,
      name: space.name.trim() || "매장",
      staffRole: supervisedSpaceIds.has(space.id) ? "supervisor" : "staff",
    });
  }
  return out;
}

/**
 * Space ids used for cost-name match / rename:
 * owner → owned profit stores; staff → staffed profit stores.
 */
export async function listProfitCostNameMatchSpaceIds(
  email: string,
  ownerVerified: boolean,
): Promise<string[]> {
  if (ownerVerified) {
    return listOwnedProfitEnabledSpaceIds(email);
  }
  return listStaffProfitEnabledSpaceIds(email);
}

/** Owner of the store, or active staff/supervisor on a profit-enabled store. */
export async function resolveProfitCostSpaceAccess(
  email: string,
  spaceId: string,
): Promise<ProfitCostSpaceAccess> {
  const normalized = normalizeEmail(email);
  const id = spaceId.trim();
  if (!normalized || !id) {
    return { ok: false, status: 404, error: "매장을 찾을 수 없습니다." };
  }

  const owned = await getOwnedCatalogSpaceById(normalized, id);
  if (owned) {
    if (!owned.profitManagementEnabled) {
      return {
        ok: false,
        status: 403,
        error: "손익관리가 켜진 매장이 아닙니다.",
      };
    }
    return { ok: true, space: owned, role: "owner" };
  }

  const space = await getCatalogSpaceById(id);
  if (!space || isOwnerDemotionDeactivated(space)) {
    return { ok: false, status: 404, error: "매장을 찾을 수 없습니다." };
  }
  if (!space.profitManagementEnabled) {
    return {
      ok: false,
      status: 403,
      error: "손익관리가 켜진 매장이 아닙니다.",
    };
  }
  const { staffedSpaceIds, supervisedSpaceIds } =
    await getViewerStaffSpaceSets(normalized);
  if (!staffedSpaceIds.has(space.id)) {
    return { ok: false, status: 403, error: "권한이 없습니다." };
  }
  return {
    ok: true,
    space,
    role: supervisedSpaceIds.has(space.id) ? "supervisor" : "staff",
  };
}
