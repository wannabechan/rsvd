import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  parseWeeklyHourSlots,
  WEEKDAY_KEYS,
  type WeekdayKey,
} from "@/domain/admin-space";
import { updateCatalogSpaceDayHours } from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function isWeekdayKey(value: unknown): value is WeekdayKey {
  return typeof value === "string" && (WEEKDAY_KEYS as readonly string[]).includes(value);
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireAdminSession();
    if (!auth.ok) {
      return auth.response;
    }

    const { id } = await context.params;
    if (!id?.trim()) {
      return NextResponse.json(
        { ok: false, error: "공간 ID가 필요합니다." },
        { status: 400 },
      );
    }

    const body = (await request.json()) as {
      day?: unknown;
      slots?: unknown;
    };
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

    const space = await updateCatalogSpaceDayHours(id, body.day, { slots });
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "공간을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.adminSpaceHours(id));
    revalidatePath(routes.owner);
    revalidatePath(routes.ownerHours);
    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(id));

    return NextResponse.json({ ok: true, space });
  } catch (error) {
    console.error("admin space hours PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "영업시간 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
