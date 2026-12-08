import { NextResponse } from "next/server";
import { listStaffProfitEnabledStoreOptions } from "@/lib/profit-cost-access";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** GET — active-staff stores with 손익관리 ON (cost desk chips). */
export async function GET() {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }
    // Verified owners use /api/owner/spaces; this list is for staff desk only.
    if (auth.user.ownerVerified) {
      return NextResponse.json({ ok: true, spaces: [] });
    }
    const spaces = await listStaffProfitEnabledStoreOptions(auth.email);
    return NextResponse.json({ ok: true, spaces });
  } catch (error) {
    console.error("staff profit-spaces GET failed", error);
    return NextResponse.json(
      { ok: false, error: "매장 정보를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
