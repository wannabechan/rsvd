import { after, NextResponse } from "next/server";
import { notifyNewReservationRequest } from "@/lib/reservation-chat-push";
import { normalizeEmail } from "@/domain/auth";
import { guestBookmarkReservationSnapshots } from "@/domain/guest-reservation-list";
import { listUpcomingApprovedGuestReservations } from "@/domain/profile-calendar";
import { summarizeReservationRequestRecord } from "@/domain/reservation-request";
import {
  reviveReservationChatThread,
  serializeReservationChatThread,
} from "@/domain/reservation-chat-persistence";
import {
  getGuestReservationListRevision,
  isReservationRequestStoreConfigured,
  listGuestReservationChatRequests,
  listGuestReservationRequests,
  listGuestReservationRequestsForSpace,
  presentReservationRequestForViewer,
  ReservationSlotSoldOutError,
  upsertReservationRequest,
} from "@/lib/reservation-request-store";
import { requireSessionUser } from "@/lib/session";

/** Applicant inbox — all reservation-request threads for the signed-in guest. */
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
    const spaceId = searchParams.get("spaceId")?.trim() || "";
    const view = searchParams.get("view")?.trim() || "";

    if (view === "rev") {
      const rev = await getGuestReservationListRevision(auth.email);
      return NextResponse.json({ ok: true, rev });
    }

    if (!spaceId && view === "chat") {
      // Capture rev first so a write during the list read cannot latch a newer
      // revision onto an older snapshot.
      const rev = await getGuestReservationListRevision(auth.email);
      const requests = (await listGuestReservationChatRequests(auth.email)).map(
        summarizeReservationRequestRecord,
      );
      return NextResponse.json({ ok: true, requests, rev });
    }

    if (!spaceId && view === "upcoming") {
      const records = await listGuestReservationRequests(auth.email);
      return NextResponse.json({
        ok: true,
        upcoming: listUpcomingApprovedGuestReservations(records),
      });
    }

    if (!spaceId && view === "bookmark") {
      const records = await listGuestReservationRequests(auth.email);
      return NextResponse.json({
        ok: true,
        snapshots: guestBookmarkReservationSnapshots(records),
      });
    }

    let requests = spaceId
      ? await listGuestReservationRequestsForSpace(auth.email, spaceId)
      : await listGuestReservationRequests(auth.email);
    if (view === "summary") {
      requests = requests.map(summarizeReservationRequestRecord);
    }
    return NextResponse.json({ ok: true, requests });
  } catch (error) {
    console.error("reservation-requests GET failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 요청을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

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
      markOwnerUnread?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const guestNickname =
      typeof body.guestNickname === "string" ? body.guestNickname : "";
    const markOwnerUnread = body.markOwnerUnread !== false;
    const revived = reviveReservationChatThread(body.thread);
    if (!spaceId || !revived) {
      return NextResponse.json(
        { ok: false, error: "예약 요청 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }
    if (!revived.requestSubmitted) {
      revived.requestSubmitted = true;
      revived.isReservationActive = false;
    }

    let record;
    try {
      record = await upsertReservationRequest({
        spaceId,
        guestEmail: normalizeEmail(auth.email),
        guestNickname: guestNickname.trim() || auth.user.nickname,
        thread: serializeReservationChatThread(revived),
        markOwnerUnread,
      });
    } catch (error) {
      if (error instanceof ReservationSlotSoldOutError) {
        return NextResponse.json(
          { ok: false, error: error.message },
          { status: 409 },
        );
      }
      throw error;
    }
    if (!record) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    after(async () => {
      await notifyNewReservationRequest({
        spaceId: record.spaceId,
        spaceName: record.spaceName,
        guestNickname: record.guestNickname,
      });
    });

    return NextResponse.json({
      ok: true,
      request: presentReservationRequestForViewer(record, "guest"),
    });
  } catch (error) {
    console.error("reservation-requests POST failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 요청 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
