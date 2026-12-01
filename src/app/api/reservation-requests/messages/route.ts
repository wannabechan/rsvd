import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import {
  isReservationRequestStoreConfigured,
  syncApprovedReservationChatThread,
} from "@/lib/reservation-request-store";
import { requireOwnerSession, requireSessionUser } from "@/lib/session";

export async function POST(request: Request) {
  try {
    if (!isReservationRequestStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const body = (await request.json()) as {
      spaceId?: unknown;
      guestEmail?: unknown;
      asOwner?: unknown;
      thread?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const asOwner = body.asOwner === true;
    const revived = reviveReservationChatThread(body.thread);
    if (!spaceId || !guestEmail || !revived) {
      return NextResponse.json(
        { ok: false, error: "예약 메시지 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }

    let actorEmail = "";
    if (asOwner) {
      const auth = await requireOwnerSession();
      if (!auth.ok) {
        return auth.response;
      }
      actorEmail = auth.email;
    } else {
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
      actorEmail = auth.email;
    }

    const record = await syncApprovedReservationChatThread({
      actorEmail,
      asOwner,
      spaceId,
      guestEmail,
      thread: serializeReservationChatThread({
        ...revived,
        requestSubmitted: true,
        isReservationActive: false,
        ownerDecision: "approved",
      }),
    });
    if (!record) {
      return NextResponse.json(
        { ok: false, error: "예약 메시지를 저장할 수 없습니다." },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true, request: record });
  } catch (error) {
    console.error("reservation-requests messages POST failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 메시지 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
