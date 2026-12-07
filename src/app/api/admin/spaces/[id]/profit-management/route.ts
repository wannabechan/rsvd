import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { updateCatalogSpaceProfitManagement } from "@/lib/admin-catalog";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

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

    const body = (await request.json()) as {
      profitManagementEnabled?: unknown;
    };
    if (typeof body.profitManagementEnabled !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "손익관리 상태가 필요합니다." },
        { status: 400 },
      );
    }

    const result = await updateCatalogSpaceProfitManagement(
      id,
      body.profitManagementEnabled,
    );
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: "공간을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.adminSpaces);

    return NextResponse.json({ ok: true, space: result.space });
  } catch (error) {
    console.error("admin space profit-management PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "손익관리 상태 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
