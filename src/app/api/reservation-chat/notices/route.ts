import { NextResponse } from "next/server";
import {
  getHeaderChatNoticeSummaryForUser,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireSessionUser } from "@/lib/session";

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

    const { notice, unreadChatCount } = await getHeaderChatNoticeSummaryForUser({
      email: auth.email,
      ownerVerified: Boolean(auth.user.ownerVerified),
      hasActiveSupervisorDesk: Boolean(auth.user.hasActiveSupervisorDesk),
    });

    return NextResponse.json({ ok: true, notice, unreadChatCount });
  } catch (error) {
    console.error("reservation-chat notices GET failed", error);
    return NextResponse.json(
      { ok: false, error: "알림을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
