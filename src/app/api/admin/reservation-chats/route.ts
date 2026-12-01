import { NextResponse } from "next/server";
import {
  clearAllReservationRequestData,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireAdminSession } from "@/lib/session";

/** Wipe all reservation-request threads + owner/guest inboxes (admin test reset). */
export async function DELETE() {
  try {
    if (!isReservationRequestStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireAdminSession();
    if (!auth.ok) {
      return auth.response;
    }

    const result = await clearAllReservationRequestData();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("admin reservation-chats DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "예약챗 데이터를 삭제하지 못했습니다." },
      { status: 500 },
    );
  }
}
