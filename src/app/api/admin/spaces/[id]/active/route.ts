import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { updateCatalogSpaceActive } from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import {
  isUserStoreConfigured,
  markOwnerSpaceCompletedOnce,
} from "@/lib/user-store";

type RouteContext = {
  params: Promise<{ id: string }>;
};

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

    const body = (await request.json()) as { active?: unknown };
    if (typeof body.active !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "활성 상태가 필요합니다." },
        { status: 400 },
      );
    }

    const result = await updateCatalogSpaceActive(id, body.active);
    if (!result.ok) {
      if (result.reason === "has-reservations") {
        return NextResponse.json(
          {
            ok: false,
            reason: "has-reservations",
            error: "잔여 예약이 남아있습니다.",
          },
          { status: 409 },
        );
      }
      if (result.reason === "incomplete") {
        return NextResponse.json(
          {
            ok: false,
            reason: "incomplete",
            error: result.error ?? "필수 항목을 입력해 주세요.",
          },
          { status: 400 },
        );
      }
      if (result.reason === "scheduled-purge") {
        return NextResponse.json(
          {
            ok: false,
            reason: "scheduled-purge",
            error:
              result.error ??
              "강등으로 비활성화된 매장은 다시 활성화할 수 없습니다.",
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { ok: false, error: "공간을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    if (body.active) {
      try {
        await markOwnerSpaceCompletedOnce(result.space.adminEmail);
      } catch (markError) {
        console.error("admin space active completed-once mark failed", markError);
      }
    }

    revalidatePath(routes.adminSpaces);
    revalidatePath(routes.spaceList);
    revalidatePath(routes.spaceDetail(id));

    return NextResponse.json({ ok: true, space: result.space });
  } catch (error) {
    console.error("admin space active PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "활성 상태 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
