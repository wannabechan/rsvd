import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  addCatalogSpaceLike,
  removeCatalogSpaceLike,
} from "@/lib/admin-catalog";
import {
  UNLIKE_IN_PROGRESS_HINT,
  UNLIKE_LOCKED_HINT,
} from "@/domain/reservation-request";
import {
  hasGuestCompletedReservation,
  hasGuestInProgressReservation,
} from "@/lib/reservation-request-store";
import { routes } from "@/lib/routes";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as { spaceId?: unknown };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 400 },
      );
    }

    const space = await addCatalogSpaceLike(spaceId, auth.email);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(spaceId));
    return NextResponse.json({ ok: true, space });
  } catch (error) {
    console.error("space likes POST failed", error);
    return NextResponse.json(
      { ok: false, error: "단골집 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as { spaceId?: unknown };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 400 },
      );
    }

    // 최초 예약 완료 1회 전에는 unlike 불가.
    if (!(await hasGuestCompletedReservation(spaceId, auth.email))) {
      return NextResponse.json(
        { ok: false, error: UNLIKE_LOCKED_HINT },
        { status: 403 },
      );
    }

    // 현재 예약이 진행 중이면 unlike 불가.
    if (await hasGuestInProgressReservation(spaceId, auth.email)) {
      return NextResponse.json(
        { ok: false, error: UNLIKE_IN_PROGRESS_HINT },
        { status: 403 },
      );
    }

    const space = await removeCatalogSpaceLike(spaceId, auth.email);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(spaceId));
    return NextResponse.json({ ok: true, space });
  } catch (error) {
    console.error("space likes DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "단골집 해제에 실패했습니다." },
      { status: 500 },
    );
  }
}
