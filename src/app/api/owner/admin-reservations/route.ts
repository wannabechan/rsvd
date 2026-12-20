import { NextResponse } from "next/server";
import {
  ADMIN_RESERVATION_CREATE_ERROR,
  ADMIN_RESERVATION_GUEST_CONFLICT,
  ADMIN_RESERVATION_SLOT_UNAVAILABLE,
  identityFromAdminGuestInput,
  identityFromCatalogMember,
  isAdminGuestEmail,
  isPlatformMemberGuestEmail,
} from "@/domain/admin-reservation-register";
import { formatRsvClubReservationSyncError } from "@/domain/rsvclub-integration";
import { formatPhoneDisplay, isValidPhone, normalizeEmail } from "@/domain/auth";
import { isOwnerSpaceInfoComplete } from "@/domain/admin-space";
import { getCatalogSpaceById, listCatalogUsers } from "@/lib/admin-catalog";
import {
  createAdminRegisteredReservation,
  isReservationRequestStoreConfigured,
  presentReservationRequestForViewer,
} from "@/lib/reservation-request-store";
import { requireStoreOperatorSession } from "@/lib/session";
import { isActiveSupervisorForSpace } from "@/lib/store-staff";

/**
 * POST — owner/supervisor creates an already-approved “관리자 예약 등록” thread.
 * Body: { spaceId, guestEmail?, guestNickname?, contactPhone, dateKey, time, partySize }
 * When guestEmail is a platform member, nickname is taken from catalog (locked).
 * When omitted / admin-guest, guestNickname + contactPhone form the user4 key.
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
      guestNickname?: unknown;
      contactPhone?: unknown;
      dateKey?: unknown;
      time?: unknown;
      partySize?: unknown;
    };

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

    const rawGuestEmail = normalizeEmail(
      typeof body.guestEmail === "string" ? body.guestEmail : "",
    );
    const rawNickname =
      typeof body.guestNickname === "string" ? body.guestNickname.trim() : "";
    const rawPhone =
      typeof body.contactPhone === "string" ? body.contactPhone : "";
    const dateKey = typeof body.dateKey === "string" ? body.dateKey.trim() : "";
    const time = typeof body.time === "string" ? body.time.trim() : "";
    const partySize = Math.floor(Number(body.partySize));

    let guestEmail = "";
    let guestNickname = "";
    let contactPhone = "";

    if (rawGuestEmail && isPlatformMemberGuestEmail(rawGuestEmail)) {
      const users = await listCatalogUsers();
      const member = users.find(
        (row) => normalizeEmail(row.email) === rawGuestEmail,
      );
      if (!member) {
        return NextResponse.json(
          { ok: false, error: "선택한 회원을 찾을 수 없습니다." },
          { status: 400 },
        );
      }
      const identity = identityFromCatalogMember(member);
      guestEmail = identity.guestEmail;
      guestNickname = identity.guestNickname;
      const phoneFromBody = isValidPhone(rawPhone)
        ? formatPhoneDisplay(rawPhone)
        : "";
      contactPhone =
        phoneFromBody ||
        (identity.contactPhone
          ? formatPhoneDisplay(identity.contactPhone)
          : "");
    } else {
      const identity = identityFromAdminGuestInput({
        name: rawNickname || (isAdminGuestEmail(rawGuestEmail) ? "" : rawNickname),
        phone: rawPhone,
      });
      // Prefer explicit nickname+phone; fall back to parsing synthetic email only
      // when the client already resolved the admin-guest key.
      if (identity) {
        guestEmail = identity.guestEmail;
        guestNickname = identity.guestNickname;
        contactPhone = formatPhoneDisplay(identity.contactPhone);
      } else if (
        isAdminGuestEmail(rawGuestEmail) &&
        rawNickname &&
        isValidPhone(rawPhone)
      ) {
        guestEmail = rawGuestEmail;
        guestNickname = rawNickname.slice(0, 40);
        contactPhone = formatPhoneDisplay(rawPhone);
      }
    }

    if (!guestEmail || !guestNickname || !contactPhone) {
      return NextResponse.json(
        { ok: false, error: "예약자 성함과 연락처를 확인해 주세요." },
        { status: 400 },
      );
    }

    const result = await createAdminRegisteredReservation({
      actorEmail: actor,
      spaceId: space.id,
      guestEmail,
      guestNickname,
      contactPhone,
      dateKey,
      time,
      partySize,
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

    return NextResponse.json({
      ok: true,
      request: presentReservationRequestForViewer(result.record, "owner"),
    });
  } catch (error) {
    console.error("owner admin-reservations POST failed", error);
    return NextResponse.json(
      { ok: false, error: ADMIN_RESERVATION_CREATE_ERROR },
      { status: 500 },
    );
  }
}
