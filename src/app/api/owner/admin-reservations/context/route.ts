import { NextResponse } from "next/server";
import { isOwnerSpaceInfoComplete } from "@/domain/admin-space";
import { getCatalogSpaceById } from "@/lib/admin-catalog";
import {
  actorCanAdminReserveSpace,
  adminReservationSpaceForbiddenResponse,
  bookingFromAdminSpace,
} from "@/lib/admin-reservation-space-access";
import {
  getSpaceOccupancyWithClosures,
  isReservationRequestStoreConfigured,
} from "@/lib/reservation-request-store";
import { requireStoreOperatorSession } from "@/lib/session";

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

    if (
      !(await actorCanAdminReserveSpace({
        space,
        email: auth.email,
        user: auth.user,
      }))
    ) {
      return adminReservationSpaceForbiddenResponse();
    }

    const { occupancy, closures } = await getSpaceOccupancyWithClosures(
      space.id,
    );
    return NextResponse.json({
      ok: true,
      spaceId: space.id,
      spaceName: space.name.trim() || "매장",
      booking: bookingFromAdminSpace(space),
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
