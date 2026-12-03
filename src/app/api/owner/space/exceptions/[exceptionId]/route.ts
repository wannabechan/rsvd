import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  exceptionDateRangeError,
  isExceptionKind,
  normalizeExceptionDateRange,
} from "@/domain/admin-space";
import {
  deleteCatalogSpaceException,
  getCatalogSpaceByAdminEmail,
  getOwnedCatalogSpaceById,
  upsertCatalogSpaceException,
} from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

type RouteContext = {
  params: Promise<{ exceptionId: string }>;
};

export async function PUT(request: Request, context: RouteContext) {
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

    const { exceptionId } = await context.params;
    if (!exceptionId?.trim()) {
      return NextResponse.json(
        { ok: false, error: "예외 ID가 필요합니다." },
        { status: 400 },
      );
    }

    const requestedId =
      new URL(request.url).searchParams.get("spaceId")?.trim() ?? "";
    const owned = requestedId
      ? await getOwnedCatalogSpaceById(auth.email, requestedId)
      : await getCatalogSpaceByAdminEmail(auth.email);
    if (!owned) {
      return NextResponse.json(
        { ok: false, error: "연결된 매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    if (!owned.exceptions.some((item) => item.id === exceptionId)) {
      return NextResponse.json(
        { ok: false, error: "예외 날짜를 찾을 수 없습니다." },
        { status: 404 },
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
      id: exceptionId,
      startDate,
      endDate,
      kind,
    });
    const space = await upsertCatalogSpaceException(owned.id, exception);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.owner);
    revalidatePath(routes.ownerExceptions);
    revalidatePath(routes.ownerExceptionEdit(exceptionId));
    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.adminSpaceExceptions(owned.id));
    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(owned.id));

    return NextResponse.json({ ok: true, space, exception });
  } catch (error) {
    console.error("owner space exception PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "예외 날짜 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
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

    const { exceptionId } = await context.params;
    if (!exceptionId?.trim()) {
      return NextResponse.json(
        { ok: false, error: "예외 ID가 필요합니다." },
        { status: 400 },
      );
    }

    const requestedId =
      new URL(request.url).searchParams.get("spaceId")?.trim() ?? "";
    const owned = requestedId
      ? await getOwnedCatalogSpaceById(auth.email, requestedId)
      : await getCatalogSpaceByAdminEmail(auth.email);
    if (!owned) {
      return NextResponse.json(
        { ok: false, error: "연결된 매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    const space = await deleteCatalogSpaceException(owned.id, exceptionId);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "예외 날짜를 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.owner);
    revalidatePath(routes.ownerExceptions);
    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.adminSpaceExceptions(owned.id));
    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(owned.id));

    return NextResponse.json({ ok: true, space });
  } catch (error) {
    console.error("owner space exception DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "예외 날짜 삭제에 실패했습니다." },
      { status: 500 },
    );
  }
}
