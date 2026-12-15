import { after, NextResponse } from "next/server";
import {
  notifyReservationApproveFailure,
  notifyReservationDecision,
} from "@/lib/reservation-chat-push";
import { normalizeEmail } from "@/domain/auth";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import type { ReservationOwnerDecision } from "@/domain/reservation-request";
import {
  RSV_CLUB_RESERVATION_SYNC_ERROR,
} from "@/domain/rsvclub-integration";
import {
  isReservationRequestStoreConfigured,
  presentReservationRequestForViewer,
  ReservationApproveProcessError,
  setReservationOwnerDecision,
} from "@/lib/reservation-request-store";
import { RsvClubSyncError } from "@/lib/rsvclub-reservation-sync";
import { requireStoreOperatorSession } from "@/lib/session";

export async function POST(request: Request) {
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

    const body = (await request.json()) as {
      spaceId?: unknown;
      guestEmail?: unknown;
      decision?: unknown;
      thread?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const decision =
      body.decision === "approved" || body.decision === "rejected"
        ? (body.decision as ReservationOwnerDecision)
        : null;
    const revived = reviveReservationChatThread(body.thread);
    if (!spaceId || !guestEmail || !decision || !revived) {
      return NextResponse.json(
        { ok: false, error: "예약 결정 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }

    const record = await setReservationOwnerDecision({
      adminEmail: auth.email,
      spaceId,
      guestEmail,
      decision,
      thread: serializeReservationChatThread({
        ...revived,
        requestSubmitted: true,
        isReservationActive: false,
        ownerDecision: decision,
      }),
    });
    if (!record) {
      return NextResponse.json(
        { ok: false, error: "예약 요청을 처리할 수 없습니다." },
        { status: 404 },
      );
    }

    after(async () => {
      await notifyReservationDecision({
        spaceId: record.spaceId,
        spaceName: record.spaceName,
        guestEmail: record.guestEmail,
        decision,
      });
    });

    return NextResponse.json({
      ok: true,
      request: presentReservationRequestForViewer(record, "owner"),
    });
  } catch (error) {
    if (error instanceof ReservationApproveProcessError) {
      after(async () => {
        await notifyReservationApproveFailure({
          spaceId: error.resetRecord.spaceId,
          spaceName: error.resetRecord.spaceName,
          guestEmail: error.resetRecord.guestEmail,
        });
      });
      return NextResponse.json(
        {
          ok: false,
          error: error.message || RSV_CLUB_RESERVATION_SYNC_ERROR,
          code: error.code,
          approveFailedReset: true,
          request: presentReservationRequestForViewer(
            error.resetRecord,
            "owner",
          ),
        },
        { status: 502 },
      );
    }
    if (error instanceof RsvClubSyncError) {
      return NextResponse.json(
        { ok: false, error: error.message || RSV_CLUB_RESERVATION_SYNC_ERROR },
        { status: 502 },
      );
    }
    console.error("reservation-requests decision POST failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 결정 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
