import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import {
  isReservationRequestStoreConfigured,
  presentReservationRequestForViewer,
  upsertGuestReservationChatDraft,
} from "@/lib/reservation-request-store";
import { requireSessionUser } from "@/lib/session";

/** Guest-only draft sync — system/start history without owner inbox notify. */
export async function POST(request: Request) {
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

    const body = (await request.json()) as {
      spaceId?: unknown;
      guestNickname?: unknown;
      thread?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestNickname =
      typeof body.guestNickname === "string" ? body.guestNickname : "";
    const revived = reviveReservationChatThread(body.thread);
    if (!spaceId || !revived) {
      return NextResponse.json(
        { ok: false, error: "예약챗 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }
    if ((revived.messages?.length ?? 0) === 0) {
      return NextResponse.json(
        { ok: false, error: "저장할 대화가 없습니다." },
        { status: 400 },
      );
    }

    // Force draft semantics even if the client sent a submitted flag.
    revived.requestSubmitted = false;

    const record = await upsertGuestReservationChatDraft({
      spaceId,
      guestEmail: normalizeEmail(auth.email),
      guestNickname: guestNickname.trim() || auth.user.nickname,
      thread: serializeReservationChatThread(revived),
    });
    if (!record) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ok: true,
      request: presentReservationRequestForViewer(record, "guest"),
    });
  } catch (error) {
    console.error("reservation-requests draft POST failed", error);
    return NextResponse.json(
      { ok: false, error: "예약챗 임시 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
