import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import {
  createEmptySpaceBooking,
  type SpaceBookingRules,
} from "@/domain/reservation-availability";
import { isOwnerSpaceInfoComplete } from "@/domain/admin-space";
import { clampPartySizeWithRsvClubMax } from "@/domain/rsvclub-integration";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import {
  getSpaceOccupancyWithClosures,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireStoreOperatorSession } from "@/lib/session";
import { isActiveSupervisorForSpace } from "@/lib/store-staff";

function bookingFromSpace(space: {
  bookingBufferDays?: number;
  maxBookingDays?: number;
  minPartySize?: number;
  maxPartySize?: number;
  rsvClubIntegrationEnabled?: boolean;
  rsvClubMaxCapacity?: number;
  weeklyHours: SpaceBookingRules["weeklyHours"];
  exceptions?: SpaceBookingRules["exceptions"];
}): SpaceBookingRules {
  const base = createEmptySpaceBooking();
  const minPartySize = Math.max(1, Number(space.minPartySize) || base.minPartySize);
  const maxPartySize = Math.max(
    minPartySize,
    Number(space.maxPartySize) || base.maxPartySize,
  );
  const party = space.rsvClubIntegrationEnabled
    ? clampPartySizeWithRsvClubMax(
        minPartySize,
        maxPartySize,
        space.rsvClubMaxCapacity,
      )
    : { minPartySize, maxPartySize };
  return {
    bookingBufferDays: Number(space.bookingBufferDays) || base.bookingBufferDays,
    maxBookingDays: Number(space.maxBookingDays) || base.maxBookingDays,
    minPartySize: party.minPartySize,
    maxPartySize: party.maxPartySize,
    weeklyHours: space.weeklyHours ?? base.weeklyHours,
    exceptions: space.exceptions ?? [],
  };
}

/**
 * GET ?spaceId= — booking rules + occupancy for the admin-register slot picker.
 * Owner of the space or active supervisor on that space only.
 */
export async function GET(request: Request) {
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

    const spaceId =
      new URL(request.url).searchParams.get("spaceId")?.trim() ?? "";
    const space = spaceId ? await getCatalogSpaceById(spaceId) : null;
    if (!space || !isOwnerSpaceInfoComplete(space)) {
      return NextResponse.json(
        { ok: false, error: "완성된 매장을 찾을 수 없습니다." },
        { status: 404 },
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

    const { occupancy, closures } = await getSpaceOccupancyWithClosures(
      space.id,
    );
    return NextResponse.json({
      ok: true,
      spaceId: space.id,
      spaceName: space.name.trim() || "매장",
      booking: bookingFromSpace(space),
      occupancy,
      closures,
    });
  } catch (error) {
    console.error("owner admin-reservations context GET failed", error);
    return NextResponse.json(
      { ok: false, error: "예약 일시를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
