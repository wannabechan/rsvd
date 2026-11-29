import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/session";
import {
  buildAuthUser,
  clearPhone,
  isUserStoreConfigured,
} from "@/lib/user-store";

export async function DELETE() {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "프로필 저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    await clearPhone(auth.email);
    const user = await buildAuthUser(auth.email);
    return NextResponse.json({
      ok: true,
      user,
    });
  } catch (error) {
    console.error("phone DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "연락처 삭제에 실패했습니다." },
      { status: 500 },
    );
  }
}
