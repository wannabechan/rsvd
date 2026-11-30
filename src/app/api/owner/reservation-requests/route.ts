import { NextResponse } from "next/server";
import {
  isReservationRequestStoreConfigured,
  listOwnerReservationRequests,
  listOwnerUnreadReservationNotices,
} from "@/lib/reservation-request-store";
import { requireOwnerSession } from "@/lib/session";

export async function GET(request: Request) {
  try {
    if (!isReservationRequestStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }

    const { searchParams } = new URL(request.url);
    if (searchParams.get("scope") === "all") {
      const requests = await listOwnerReservationRequests(auth.email);
      return NextResponse.json({ ok: true, requests });
    }

    const requests = await listOwnerUnreadReservationNotices(auth.email);
    return NextResponse.json({ ok: true, requests });
  } catch (error) {
    console.error("owner reservation-requests GET failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 요청을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
