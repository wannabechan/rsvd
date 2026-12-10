import { NextResponse } from "next/server";
import { releaseActiveStoreStaff } from "@/lib/store-staff";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** POST { membershipId } — owner releases an active store-staff membership. */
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
    const body = (await request.json()) as { membershipId?: string };
    const membershipId =
      typeof body.membershipId === "string" ? body.membershipId.trim() : "";
    if (!membershipId) {
      return NextResponse.json(
        { ok: false, error: "스태프 정보가 필요합니다." },
        { status: 400 },
      );
    }
    const result = await releaseActiveStoreStaff({
      membershipId,
      ownerEmail: auth.email,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("owner staff release failed", error);
    return NextResponse.json(
      { ok: false, error: "스태프 역할 해제에 실패했습니다." },
      { status: 500 },
    );
  }
}
