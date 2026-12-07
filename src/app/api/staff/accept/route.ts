import { NextResponse } from "next/server";
import { acceptStoreStaff } from "@/lib/store-staff";
import { requireSessionUser } from "@/lib/session";
import { buildAuthUser, isUserStoreConfigured } from "@/lib/user-store";

/** POST { membershipId } — staff accepts a pending invite. */
export async function POST(request: Request) {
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
    const body = (await request.json()) as { membershipId?: string };
    const membershipId =
      typeof body.membershipId === "string" ? body.membershipId.trim() : "";
    if (!membershipId) {
      return NextResponse.json(
        { ok: false, error: "초대가 필요합니다." },
        { status: 400 },
      );
    }
    const result = await acceptStoreStaff({
      membershipId,
      staffEmail: auth.email,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: 400 },
      );
    }
    const user = await buildAuthUser(auth.email);
    return NextResponse.json({ ok: true, membership: result.membership, user });
  } catch (error) {
    console.error("staff accept failed", error);
    return NextResponse.json(
      { ok: false, error: "승인에 실패했습니다." },
      { status: 500 },
    );
  }
}
