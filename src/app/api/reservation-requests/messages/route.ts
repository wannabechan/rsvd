import { after, NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { notifyReservationChatMessage } from "@/lib/reservation-chat-push";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import type {
  GuestReservationCancelFlowKind,
  OwnerReservationRejectFlowKind,
  OwnerReservationRejectReason,
} from "@/domain/reservation-chat";
import { parseOwnerRejectReason } from "@/domain/reservation-chat";
import type { ReservationRequestRecord } from "@/domain/reservation-request";
import { RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR } from "@/domain/rsvclub-integration";
import { parseVisitReviewChoice } from "@/domain/visit-review";
import {
  appendApprovedReservationChatMessage,
  applyOwnerVisitReviewChoice,
  applyGuestReservationCancelFlowStep,
  applyOwnerReservationRejectFlowStep,
  isReservationRequestStoreConfigured,
  presentReservationRequestForViewer,
  ReservationCancelSyncFailedError,
  syncApprovedReservationChatThread,
} from "@/lib/reservation-request-store";
import { RsvClubSyncError } from "@/lib/rsvclub-reservation-sync";
import { requireSessionUser, requireStoreOperatorSession } from "@/lib/session";

function presentForActor(
  record: ReservationRequestRecord,
  asOwner: boolean,
): ReservationRequestRecord {
  return presentReservationRequestForViewer(
    record,
    asOwner ? "owner" : "guest",
  );
}

function parseGuestCancelFlowKind(
  value: unknown,
): GuestReservationCancelFlowKind | null {
  return value === "ask" ||
    value === "continue" ||
    value === "final_ask" ||
    value === "done" ||
    value === "day_blocked" ||
    value === "request_cancel"
    ? value
    : null;
}

function parseOwnerRejectFlowKind(
  value: unknown,
): OwnerReservationRejectFlowKind | null {
  return value === "ask" ||
    value === "continue" ||
    value === "reason_ask" ||
    value === "final_ask" ||
    value === "done"
    ? value
    : null;
}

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
      appendMessage?: unknown;
      guestCancelFlowKind?: unknown;
      ownerRejectFlowKind?: unknown;
      ownerRejectReason?: unknown;
      visitReviewChoice?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const asOwner = body.asOwner === true;
    if (!spaceId || !guestEmail) {
      return NextResponse.json(
        { ok: false, error: "예약 메시지 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }

    let actorEmail = "";
    if (asOwner) {
      const auth = await requireStoreOperatorSession();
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

    const reviewChoice = parseVisitReviewChoice(body.visitReviewChoice);
    if (reviewChoice) {
      if (!asOwner) {
        return NextResponse.json(
          { ok: false, error: "권한이 필요합니다." },
          { status: 403 },
        );
      }
      const record = await applyOwnerVisitReviewChoice({
        actorEmail,
        spaceId,
        guestEmail,
        choice: reviewChoice,
      });
      if (!record) {
        return NextResponse.json(
          { ok: false, error: "방문 평가를 저장할 수 없습니다." },
          { status: 404 },
        );
      }
      return NextResponse.json({
        ok: true,
        request: presentForActor(record, asOwner),
      });
    }

    const cancelKind = parseGuestCancelFlowKind(body.guestCancelFlowKind);
    if (cancelKind) {
      // Guest cancel, or store-operator cancel on admin-registered threads only.
      try {
        const record = await applyGuestReservationCancelFlowStep({
          actorEmail,
          spaceId,
          guestEmail,
          kind: cancelKind,
          asStoreOperator: asOwner,
        });
        if (!record) {
          return NextResponse.json(
            { ok: false, error: "예약 취소를 처리할 수 없습니다." },
            { status: 404 },
          );
        }
        return NextResponse.json({
          ok: true,
          request: presentForActor(record, asOwner),
        });
      } catch (error) {
        if (error instanceof ReservationCancelSyncFailedError) {
          return NextResponse.json(
            {
              ok: false,
              error:
                error.message || RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR,
              cancelSyncFailed: true,
              request: presentForActor(error.record, asOwner),
            },
            { status: 502 },
          );
        }
        throw error;
      }
    }

    const rejectKind = parseOwnerRejectFlowKind(body.ownerRejectFlowKind);
    if (rejectKind) {
      if (!asOwner) {
        return NextResponse.json(
          { ok: false, error: "권한이 필요합니다." },
          { status: 403 },
        );
      }
      const reason: OwnerReservationRejectReason | null =
        typeof body.ownerRejectReason === "string"
          ? parseOwnerRejectReason(body.ownerRejectReason)
          : null;
      const record = await applyOwnerReservationRejectFlowStep({
        actorEmail,
        spaceId,
        guestEmail,
        kind: rejectKind,
        reason,
      });
      if (!record) {
        return NextResponse.json(
          { ok: false, error: "예약 거절을 처리할 수 없습니다." },
          { status: 404 },
        );
      }
      return NextResponse.json({
        ok: true,
        request: presentForActor(record, asOwner),
      });
    }

    const appendRaw =
      body.appendMessage && typeof body.appendMessage === "object"
        ? (body.appendMessage as Record<string, unknown>)
        : null;
    if (appendRaw) {
      const role =
        appendRaw.role === "guest" ||
        appendRaw.role === "restaurant" ||
        appendRaw.role === "system"
          ? appendRaw.role
          : null;
      const id = typeof appendRaw.id === "string" ? appendRaw.id : "";
      const text = typeof appendRaw.text === "string" ? appendRaw.text : "";
      const createdAt =
        typeof appendRaw.createdAt === "string" ? appendRaw.createdAt : "";
      if (!role || !id || !text || !createdAt) {
        return NextResponse.json(
          { ok: false, error: "예약 메시지 정보가 올바르지 않습니다." },
          { status: 400 },
        );
      }
      const record = await appendApprovedReservationChatMessage({
        actorEmail,
        asOwner,
        spaceId,
        guestEmail,
        message: { id, role, text, createdAt },
      });
      if (!record) {
        return NextResponse.json(
          { ok: false, error: "예약 메시지를 저장할 수 없습니다." },
          { status: 404 },
        );
      }
      if (role === "guest" || role === "restaurant") {
        after(async () => {
          await notifyReservationChatMessage({
            spaceId: record.spaceId,
            spaceName: record.spaceName,
            guestEmail: record.guestEmail,
            asOwner,
            senderNickname: asOwner ? record.spaceName : record.guestNickname,
            messagePreview: text,
          });
        });
      }
      return NextResponse.json({
        ok: true,
        request: presentForActor(record, asOwner),
      });
    }

    const revived = reviveReservationChatThread(body.thread);
    if (!revived) {
      return NextResponse.json(
        { ok: false, error: "예약 메시지 정보가 올바르지 않습니다." },
        { status: 400 },
      );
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

    return NextResponse.json({
      ok: true,
      request: presentForActor(record, asOwner),
    });
  } catch (error) {
    if (error instanceof RsvClubSyncError) {
      return NextResponse.json(
        {
          ok: false,
          error: error.message || RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR,
        },
        { status: 502 },
      );
    }
    console.error("reservation-requests messages POST failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 메시지 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
