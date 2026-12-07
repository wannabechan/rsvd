import { NextResponse } from "next/server";
import {
  isReservationRequestStoreConfigured,
  listStaffManagedReservationRequests,
} from "@/lib/reservation-request-store";
import { requireSessionUser } from "@/lib/session";

/** GET — approved/open store threads for spaces where the user is active staff. */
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

    const requests = await listStaffManagedReservationRequests(auth.email);
    return NextResponse.json({ ok: true, requests });
  } catch (error) {
    console.error("staff reservation-requests GET failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 요청을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
