import { NextResponse } from "next/server";
import {
  clearAllReservationRequestData,
  ensureReservationChatWipeOnce,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireAdminSession } from "@/lib/session";

/** Idempotent one-shot wipe trigger (safe after the versioned marker is set). */
export async function GET() {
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

    const result = await ensureReservationChatWipeOnce();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("admin reservation-chats GET wipe failed", error);
    return NextResponse.json(
      { ok: false, error: "예약챗 데이터를 삭제하지 못했습니다." },
      { status: 500 },
    );
  }
}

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
    return NextResponse.json({ ok: true, wiped: true, ...result });
  } catch (error) {
    console.error("admin reservation-chats DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "예약챗 데이터를 삭제하지 못했습니다." },
      { status: 500 },
    );
  }
}
