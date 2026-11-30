import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import {
  getReservationRequest,
  isReservationRequestStoreConfigured,
  markReservationRequestReadByGuest,
  markReservationRequestSeen,
} from "@/lib/reservation-request-store";
import { requireOwnerSession, requireSessionUser } from "@/lib/session";

export async function GET(request: Request) {
  try {
    if (!isReservationRequestStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const { searchParams } = new URL(request.url);
    const spaceId = (searchParams.get("spaceId") ?? "").trim();
    const guestEmail = normalizeEmail(searchParams.get("guestEmail") ?? "");
    const asOwner = searchParams.get("asOwner") === "1";
    if (!spaceId || !guestEmail) {
      return NextResponse.json(
        { ok: false, error: "예약 요청을 찾을 수 없습니다." },
        { status: 400 },
      );
    }

    if (asOwner) {
      const auth = await requireOwnerSession();
      if (!auth.ok) {
        return auth.response;
      }
      const record = await markReservationRequestSeen({
        adminEmail: auth.email,
        spaceId,
        guestEmail,
      });
      if (!record) {
        return NextResponse.json(
          { ok: false, error: "예약 요청을 찾을 수 없습니다." },
          { status: 404 },
        );
      }
      return NextResponse.json({ ok: true, request: record });
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (normalizeEmail(auth.email) !== guestEmail) {
      return NextResponse.json(
        { ok: false, error: "권한이 필요합니다." },
        { status: 403 },
      );
    }

    const marked = await markReservationRequestReadByGuest({
      guestEmail,
      spaceId,
    });
    const record =
      marked ?? (await getReservationRequest(spaceId, guestEmail));
    if (!record) {
      return NextResponse.json(
        { ok: false, error: "예약 요청을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, request: record });
  } catch (error) {
    console.error("reservation-requests thread GET failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 요청을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
