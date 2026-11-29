import { NextResponse } from "next/server";
import { normalizeInterestRegions } from "@/domain/interest-region";
import { requireSessionUser } from "@/lib/session";
import {
  buildAuthUser,
  isUserStoreConfigured,
  updateInterestRegions,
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

    const body = (await request.json()) as {
      interestRegions?: unknown;
    };
    const interestRegions = normalizeInterestRegions(body.interestRegions);
    await updateInterestRegions(auth.email, interestRegions);
    const user = await buildAuthUser(auth.email);
    return NextResponse.json({
      ok: true,
      user,
    });
  } catch (error) {
    console.error("interest-regions POST failed", error);
    return NextResponse.json(
      { ok: false, error: "관심지역 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
