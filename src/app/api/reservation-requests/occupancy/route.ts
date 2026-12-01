import { NextResponse } from "next/server";
import {
  getSpaceReservationOccupancy,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireSessionUser } from "@/lib/session";

/** Public occupancy map for a space calendar (`${date}T${HH:mm}` → count). */
export async function GET(request: Request) {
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

    const { searchParams } = new URL(request.url);
    const spaceId = (searchParams.get("spaceId") ?? "").trim();
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }

    const occupancy = await getSpaceReservationOccupancy(spaceId);
    return NextResponse.json({ ok: true, occupancy });
  } catch (error) {
    console.error("reservation-requests occupancy GET failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 가능 여부를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
