import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/session";
import {
  buildAuthUser,
  isUserStoreConfigured,
  updateAutoLikeNewStores,
} from "@/lib/user-store";

export async function POST(request: Request) {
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

    const body = (await request.json()) as { enabled?: unknown };
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "설정 값이 올바르지 않습니다." },
        { status: 400 },
      );
    }
    await updateAutoLikeNewStores(auth.email, body.enabled);
    const user = await buildAuthUser(auth.email);
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    console.error("auto-like-new-stores POST failed", error);
    return NextResponse.json(
      { ok: false, error: "설정 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
