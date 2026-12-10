import { NextResponse } from "next/server";
import { STORE_STAFF_ROLES, type StoreStaffRole } from "@/domain/store-staff";
import { updateStoreStaffRole } from "@/lib/store-staff";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** POST { membershipId, role } — owner promotes staff to supervisor or demotes back to staff. */
export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }
    const body = (await request.json()) as {
      membershipId?: string;
      role?: string;
    };
    const membershipId =
      typeof body.membershipId === "string" ? body.membershipId.trim() : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";
    if (
      !membershipId ||
      !(STORE_STAFF_ROLES as readonly string[]).includes(role)
    ) {
      return NextResponse.json(
        { ok: false, error: "스태프 정보와 역할이 필요합니다." },
        { status: 400 },
      );
    }
    const result = await updateStoreStaffRole({
      membershipId,
      ownerEmail: auth.email,
      role: role as StoreStaffRole,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, membership: result.membership });
  } catch (error) {
    console.error("owner staff role update failed", error);
    return NextResponse.json(
      { ok: false, error: "스태프 역할 변경에 실패했습니다." },
      { status: 500 },
    );
  }
}
