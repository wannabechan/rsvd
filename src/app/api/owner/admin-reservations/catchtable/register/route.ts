import { NextResponse } from "next/server";
import {
  ADMIN_RESERVATION_CREATE_ERROR,
  ADMIN_RESERVATION_GUEST_CONFLICT,
  ADMIN_RESERVATION_SLOT_UNAVAILABLE,
  buildAdminGuestEmail,
} from "@/domain/admin-reservation-register";
import {
  CATCHTABLE_PARSE_FAIL_TEXT,
  CATCHTABLE_PROCESS_ERROR_TEXT,
  formatCatchtableGuestNickname,
  formatCatchtableMemoText,
  isCatchtableDraftComplete,
  type CatchtableReservationDraft,
} from "@/domain/catchtable-message";
import { formatPhoneDisplay, isValidPhone, normalizeEmail } from "@/domain/auth";
import { isOwnerSpaceInfoComplete } from "@/domain/admin-space";
import { GUEST_MEMO_SYSTEM_AUTHOR_NICKNAME } from "@/domain/guest-memo";
import { formatRsvClubReservationSyncError } from "@/domain/rsvclub-integration";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import { resolveCatchtableStoreGate } from "@/lib/catchtable-admin";
import { createGuestMemo } from "@/lib/guest-memo-store";
import {
  createAdminRegisteredReservation,
  isReservationRequestStoreConfigured,
  presentReservationRequestForViewer,
} from "@/lib/reservation-request-store";
import { requireStoreOperatorSession } from "@/lib/session";
import { isActiveSupervisorForSpace } from "@/lib/store-staff";

function parseDraft(body: Record<string, unknown>): CatchtableReservationDraft | null {
  const kind = body.kind === "create" ? "create" : null;
  if (!kind) {
    return null;
  }
  const draft: CatchtableReservationDraft = {
    kind,
    dateKey: typeof body.dateKey === "string" ? body.dateKey.trim() : "",
    time: typeof body.time === "string" ? body.time.trim() : "",
    partySize: Math.floor(Number(body.partySize) || 0),
    guestName: typeof body.guestName === "string" ? body.guestName.trim() : "",
    guestNameTags:
      typeof body.guestNameTags === "string" ? body.guestNameTags.trim() : "",
    contactPhone:
      typeof body.contactPhone === "string" ? body.contactPhone.trim() : "",
    tableType: typeof body.tableType === "string" ? body.tableType.trim() : "",
    deposit: typeof body.deposit === "string" ? body.deposit.trim() : "",
    requestNote:
      typeof body.requestNote === "string" ? body.requestNote.trim() : "",
  };
  if (!isCatchtableDraftComplete(draft) || !isValidPhone(draft.contactPhone)) {
    return null;
  }
  return draft;
}

/**
 * POST — confirm Catchtable create: admin-guest register + guest memo.
 * Body: { spaceId, ...CatchtableReservationDraft fields }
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

    const body = (await request.json()) as Record<string, unknown>;
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const space = spaceId ? await getCatalogSpaceById(spaceId) : null;
    if (!space || !isOwnerSpaceInfoComplete(space)) {
      return NextResponse.json(
        { ok: false, error: "완성된 매장에서만 등록할 수 있습니다." },
        { status: 400 },
      );
    }

    const adminEmail = normalizeEmail(space.adminEmail);
    const actor = normalizeEmail(auth.email);
    const isOwner = Boolean(auth.user.ownerVerified && adminEmail === actor);
    const isSupervisor =
      !isOwner && (await isActiveSupervisorForSpace(space.id, actor));
    if (!isOwner && !isSupervisor) {
      return NextResponse.json(
        { ok: false, error: "해당 매장에 대한 권한이 없습니다." },
        { status: 403 },
      );
    }

    const draft = parseDraft(body);
    if (!draft) {
      return NextResponse.json(
        { ok: false, error: "예약 정보를 확인해 주세요." },
        { status: 400 },
      );
    }

    const message = typeof body.message === "string" ? body.message : "";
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

    const guestNickname = formatCatchtableGuestNickname(draft.guestName);
    const guestEmail = buildAdminGuestEmail(draft.guestName, draft.contactPhone);
    const contactPhone = formatPhoneDisplay(draft.contactPhone);
    const ignoreLeadDays = body.ignoreLeadDays === true;

    const result = await createAdminRegisteredReservation({
      actorEmail: actor,
      spaceId: space.id,
      guestEmail,
      guestNickname,
      contactPhone,
      dateKey: draft.dateKey,
      time: draft.time,
      partySize: draft.partySize,
      requireClubClosures: true,
      catchtableRegistered: true,
      skipExternalNotices: true,
      ...(ignoreLeadDays ? { ignoreLeadDays: true } : {}),
    });

    if (!result.ok) {
      if (result.error === "unauthorized") {
        return NextResponse.json(
          { ok: false, error: "해당 매장에 대한 권한이 없습니다." },
          { status: 403 },
        );
      }
      if (result.error === "conflict") {
        return NextResponse.json(
          { ok: false, error: ADMIN_RESERVATION_GUEST_CONFLICT },
          { status: 409 },
        );
      }
      if (result.error === "sold_out") {
        return NextResponse.json(
          { ok: false, error: ADMIN_RESERVATION_SLOT_UNAVAILABLE },
          { status: 409 },
        );
      }
      if (result.error === "club_unavailable") {
        return NextResponse.json(
          { ok: false, error: CATCHTABLE_PROCESS_ERROR_TEXT, processError: true },
          { status: 503 },
        );
      }
      if (result.error === "rsvclub") {
        return NextResponse.json(
          {
            ok: false,
            error:
              result.message?.trim() || formatRsvClubReservationSyncError(),
          },
          { status: 502 },
        );
      }
      return NextResponse.json(
        { ok: false, error: ADMIN_RESERVATION_CREATE_ERROR },
        { status: 400 },
      );
    }

    // Best-effort memo; reservation already committed.
    try {
      await createGuestMemo({
        spaceId: space.id,
        guestEmail,
        authorEmail: actor,
        authorNickname: GUEST_MEMO_SYSTEM_AUTHOR_NICKNAME,
        text: formatCatchtableMemoText(draft, space.name.trim() || "매장"),
        catchtableDateKey: draft.dateKey,
        catchtableTime: draft.time,
      });
    } catch (error) {
      console.error("catchtable register memo failed", error);
    }

    return NextResponse.json({
      ok: true,
      request: presentReservationRequestForViewer(result.record, "owner"),
    });
  } catch (error) {
    console.error("catchtable register POST failed", error);
    return NextResponse.json(
      { ok: false, error: ADMIN_RESERVATION_CREATE_ERROR },
      { status: 500 },
    );
  }
}
