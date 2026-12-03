import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  parseWeeklyHourSlots,
  WEEKDAY_KEYS,
  type WeekdayKey,
} from "@/domain/admin-space";
import {
  getCatalogSpaceByAdminEmail,
  getOwnedCatalogSpaceById,
  updateCatalogSpaceDayHours,
} from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

function isWeekdayKey(value: unknown): value is WeekdayKey {
  return typeof value === "string" && (WEEKDAY_KEYS as readonly string[]).includes(value);
}

export async function PUT(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as {
      day?: unknown;
      slots?: unknown;
      spaceId?: unknown;
    };
    const requestedId =
      typeof body.spaceId === "string"
        ? body.spaceId.trim()
        : (new URL(request.url).searchParams.get("spaceId")?.trim() ?? "");
    const owned = requestedId
      ? await getOwnedCatalogSpaceById(auth.email, requestedId)
      : await getCatalogSpaceByAdminEmail(auth.email);
    if (!owned) {
      return NextResponse.json(
        { ok: false, error: "연결된 매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    if (!isWeekdayKey(body.day)) {
      return NextResponse.json(
        { ok: false, error: "요일이 올바르지 않습니다." },
        { status: 400 },
      );
    }
    const slots = parseWeeklyHourSlots(body.slots);
    if (!slots) {
      return NextResponse.json(
        { ok: false, error: "시간대 값이 올바르지 않습니다." },
        { status: 400 },
      );
    }

    const space = await updateCatalogSpaceDayHours(owned.id, body.day, { slots });
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.owner);
    revalidatePath(routes.ownerHours);
    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.adminSpaceHours(owned.id));
    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(owned.id));

    return NextResponse.json({ ok: true, space });
  } catch (error) {
    console.error("owner space hours PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "영업시간 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
