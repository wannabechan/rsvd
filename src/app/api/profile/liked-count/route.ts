import { NextResponse } from "next/server";
import { listPublicSpaces } from "@/lib/admin-catalog";
import { isUserStoreConfigured } from "@/lib/user-store";
import { requireSessionUser } from "@/lib/session";

/** Number of active stores the signed-in user has registered a like on. */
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

    const spaces = await listPublicSpaces(auth.email);
    const likedCount = spaces.filter(
      (space) => space.likedByCurrentUser,
    ).length;

    return NextResponse.json({ ok: true, likedCount });
  } catch (error) {
    console.error("profile liked-count GET failed", error);
    return NextResponse.json(
      { ok: false, error: "단골집 개수를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
