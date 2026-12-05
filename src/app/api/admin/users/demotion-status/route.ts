import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { getOwnerDemotionStatus } from "@/lib/owner-demotion";
import { requireAdminSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** GET ?email= — whether an owner row's demotion pencil should be disabled. */
export async function GET(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireAdminSession();
    if (!auth.ok) {
      return auth.response;
    }

    const email = normalizeEmail(
      new URL(request.url).searchParams.get("email") ?? "",
    );
    if (!email) {
      return NextResponse.json(
        { ok: false, error: "이메일이 필요합니다." },
        { status: 400 },
      );
    }

    const status = await getOwnerDemotionStatus(email);
    if (!status) {
      return NextResponse.json(
        { ok: false, error: "owner 등급 사용자가 아닙니다." },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true, status });
  } catch (error) {
    console.error("admin demotion-status GET failed", error);
    return NextResponse.json(
      { ok: false, error: "상태 조회에 실패했습니다." },
      { status: 500 },
    );
  }
}
