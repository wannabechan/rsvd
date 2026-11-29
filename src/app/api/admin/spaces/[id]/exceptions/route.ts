import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  exceptionDateRangeError,
  isExceptionKind,
  normalizeExceptionDateRange,
} from "@/domain/admin-space";
import { upsertCatalogSpaceException } from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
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
      startDate?: unknown;
      endDate?: unknown;
      kind?: unknown;
    };
    const startDate = typeof body.startDate === "string" ? body.startDate.trim() : "";
    const endDate = typeof body.endDate === "string" ? body.endDate.trim() : "";
    const kind = isExceptionKind(body.kind) ? body.kind : null;
    const error = exceptionDateRangeError({ startDate, endDate, kind });
    if (error || !kind) {
      return NextResponse.json(
        { ok: false, error: error ?? "예외 유형을 선택해 주세요." },
        { status: 400 },
      );
    }

    const exception = normalizeExceptionDateRange({
      startDate,
      endDate,
      kind,
    });
    const space = await upsertCatalogSpaceException(id, exception);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "공간을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.adminSpaceExceptions(id));
    revalidatePath(routes.owner);
    revalidatePath(routes.ownerExceptions);
    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(id));

    return NextResponse.json({ ok: true, space, exception });
  } catch (error) {
    console.error("admin space exception POST failed", error);
    return NextResponse.json(
      { ok: false, error: "예외 날짜 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
