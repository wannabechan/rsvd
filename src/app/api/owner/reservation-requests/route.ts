import { NextResponse } from "next/server";
import { summarizeReservationRequestRecord } from "@/domain/reservation-request";
import {
  getStoreOperatorReservationListRevision,
  isReservationRequestStoreConfigured,
  listStoreOperatorReservationRequests,
  listStoreOperatorUnreadReservationNotices,
} from "@/lib/reservation-request-store";
import { requireStoreOperatorSession } from "@/lib/session";

export async function GET(request: Request) {
  try {
    if (!isReservationRequestStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireStoreOperatorSession();
    if (!auth.ok) {
      return auth.response;
    }

    const { searchParams } = new URL(request.url);
    if (searchParams.get("view") === "rev") {
      const rev = await getStoreOperatorReservationListRevision(auth.email);
      return NextResponse.json({ ok: true, rev });
    }
    if (searchParams.get("scope") === "all") {
      // Capture rev first so a write during the list read cannot latch a newer
      // revision onto an older snapshot.
      const rev = await getStoreOperatorReservationListRevision(auth.email);
      const raw = await listStoreOperatorReservationRequests(auth.email);
      const requests =
        searchParams.get("view") === "summary"
          ? raw.map(summarizeReservationRequestRecord)
          : raw;
      return NextResponse.json({ ok: true, requests, rev });
    }

    const requests = await listStoreOperatorUnreadReservationNotices(auth.email);
    return NextResponse.json({ ok: true, requests });
  } catch (error) {
    console.error("owner reservation-requests GET failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 요청을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
