import { NextResponse } from "next/server";
import {
  getGuestBookmarkLoyaltyRanks,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireSessionUser } from "@/lib/session";

/**
 * Viewer 단골지수 ranks by spaceId (단골들 사이 순위).
 * Used by 단골집 관리 page next to each score.
 */
export async function GET() {
  try {
    if (!isReservationRequestStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    const ranks = await getGuestBookmarkLoyaltyRanks(auth.email);
    return NextResponse.json({ ok: true, ranks });
  } catch (error) {
    console.error("bookmark-ranks GET failed", error);
    return NextResponse.json(
      { ok: false, error: "단골지수 순위를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
