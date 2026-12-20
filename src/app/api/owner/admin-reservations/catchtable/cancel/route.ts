import { NextResponse } from "next/server";
import {
  CATCHTABLE_CANCEL_DONE_TEXT,
  CATCHTABLE_CANCEL_NONE_TEXT,
  CATCHTABLE_PARSE_FAIL_TEXT,
  isCatchtableCancelCompleted,
  isCatchtableRegisteredReservation,
} from "@/domain/catchtable-message";
import { normalizeEmail } from "@/domain/auth";
import { isOwnerSpaceInfoComplete } from "@/domain/admin-space";
import {
  isReservationCancelCutoffReached,
  reservationAdminCancelCutoffBlockedText,
  RESERVATION_CANCEL_SYNC_FAILURE_TEXT,
} from "@/domain/reservation-chat";
import { RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR } from "@/domain/rsvclub-integration";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { resolveCatchtableStoreGate } from "@/lib/catchtable-admin";
import {
  applyGuestReservationCancelFlowStep,
  getReservationRequest,
  isReservationRequestStoreConfigured,
  presentReservationRequestForViewer,
  ReservationCancelSyncFailedError,
} from "@/lib/reservation-request-store";
import {
  actorCanAdminReserveSpace,
  adminReservationSpaceForbiddenResponse,
} from "@/lib/admin-reservation-space-access";
import { requireStoreOperatorSession } from "@/lib/session";

/**
 * POST — cancel a Catchtable admin-registered reservation (same cancel-done path).
 * Body: { spaceId, guestEmail }
 */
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
      message?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const message = typeof body.message === "string" ? body.message : "";
    const space = spaceId ? await getCatalogSpaceById(spaceId) : null;
    if (!space || !isOwnerSpaceInfoComplete(space) || !guestEmail) {
      return NextResponse.json(
        { ok: false, error: "취소할 예약을 확인해 주세요." },
        { status: 400 },
      );
    }

    if (
      !(await actorCanAdminReserveSpace({
        space,
        email: auth.email,
        user: auth.user,
      }))
    ) {
      return adminReservationSpaceForbiddenResponse();
    }

    const actor = normalizeEmail(auth.email);
    const storeGate = await resolveCatchtableStoreGate({
      message,
      selectedStoreName: space.name.trim() || "매장",
    });
    if (!storeGate.ok) {
      if ("storeMismatch" in storeGate) {
        return NextResponse.json({
          ok: false,
          storeMismatch: true,
          selectedStoreName: storeGate.selectedStoreName,
          messageStoreName: storeGate.messageStoreName,
        });
      }
      return NextResponse.json({
        ok: false,
        error: CATCHTABLE_PARSE_FAIL_TEXT,
        parseFailed: true,
      });
    }

    const existing = await getReservationRequest(space.id, guestEmail);
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: CATCHTABLE_CANCEL_NONE_TEXT },
        { status: 404 },
      );
    }
    const adminRegistered = Boolean(
      existing.adminRegistered || existing.thread.adminRegistered,
    );
    if (!adminRegistered || !isCatchtableRegisteredReservation(existing)) {
      return NextResponse.json(
        { ok: false, error: CATCHTABLE_CANCEL_NONE_TEXT },
        { status: 404 },
      );
    }
    if (isCatchtableCancelCompleted(existing)) {
      return NextResponse.json(
        { ok: false, error: CATCHTABLE_CANCEL_NONE_TEXT },
        { status: 404 },
      );
    }

    const cutoffBlocked = isReservationCancelCutoffReached({
      selectedDate: existing.thread.selectedDate,
      selectedTime: existing.thread.selectedTime,
      adminRegistered: true,
    });
    if (cutoffBlocked) {
      return NextResponse.json(
        {
          ok: false,
          error: reservationAdminCancelCutoffBlockedText(space.name),
          cancelCutoffReached: true,
        },
        { status: 409 },
      );
    }

    try {
      const record = await applyGuestReservationCancelFlowStep({
        actorEmail: actor,
        spaceId: space.id,
        guestEmail,
        kind: "done",
        asStoreOperator: true,
      });
      if (!record) {
        return NextResponse.json(
          { ok: false, error: "예약 취소를 처리할 수 없습니다." },
          { status: 404 },
        );
      }
      // Cutoff can land between the pre-check and persist; never report done
      // while the approved admin-registered booking is still live.
      if (!isCatchtableCancelCompleted(record)) {
        return NextResponse.json(
          {
            ok: false,
            error: reservationAdminCancelCutoffBlockedText(space.name),
            cancelCutoffReached: true,
            request: presentReservationRequestForViewer(record, "owner"),
          },
          { status: 409 },
        );
      }
      return NextResponse.json({
        ok: true,
        doneText: CATCHTABLE_CANCEL_DONE_TEXT,
        request: presentReservationRequestForViewer(record, "owner"),
      });
    } catch (error) {
      if (error instanceof ReservationCancelSyncFailedError) {
        return NextResponse.json(
          {
            ok: false,
            error:
              error.message ||
              RESERVATION_CANCEL_SYNC_FAILURE_TEXT ||
              RSV_CLUB_RESERVATION_CANCEL_SYNC_ERROR,
            cancelSyncFailed: true,
            request: presentReservationRequestForViewer(error.record, "owner"),
          },
          { status: 502 },
        );
      }
      throw error;
    }
  } catch (error) {
    console.error("catchtable cancel POST failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 취소를 처리할 수 없습니다." },
      { status: 500 },
    );
  }
}
