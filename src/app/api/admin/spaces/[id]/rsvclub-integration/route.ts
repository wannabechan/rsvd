import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  normalizeRsvClubSpaceId,
  RSV_CLUB_SPACE_ALREADY_LINKED_ERROR,
  RSV_CLUB_SPACE_NOT_FOUND_ERROR,
  RSV_CLUB_SPACE_PLATFORM_OFF_ERROR,
  RSV_CLUB_SPACE_REQUIRED_ERROR,
  RSV_CLUB_SPACE_SAVE_ERROR,
} from "@/domain/rsvclub-integration";
import { updateCatalogSpaceRsvClubIntegration } from "@/lib/admin-catalog";
import { resolveRsvClubSpaceById } from "@/lib/rsvclub-client";
import { isRsvClubIntegrationEnabled } from "@/lib/rsvclub-integration-store";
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
      rsvClubIntegrationEnabled?: unknown;
      rsvClubSpaceId?: unknown;
    };
    if (typeof body.rsvClubIntegrationEnabled !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "RSV Club 연동 상태가 필요합니다." },
        { status: 400 },
      );
    }

    if (!(await isRsvClubIntegrationEnabled())) {
      return NextResponse.json(
        { ok: false, error: RSV_CLUB_SPACE_PLATFORM_OFF_ERROR },
        { status: 409 },
      );
    }

    let rsvClubSpaceId = "";
    let rsvClubSpaceName = "";
    let rsvClubMaxCapacity = 0;

    if (body.rsvClubIntegrationEnabled) {
      rsvClubSpaceId = normalizeRsvClubSpaceId(body.rsvClubSpaceId);
      if (!rsvClubSpaceId) {
        return NextResponse.json(
          { ok: false, error: RSV_CLUB_SPACE_REQUIRED_ERROR },
          { status: 400 },
        );
      }
      const resolved = await resolveRsvClubSpaceById(rsvClubSpaceId);
      if (!resolved.ok) {
        return NextResponse.json(
          {
            ok: false,
            error:
              resolved.status === 404
                ? RSV_CLUB_SPACE_NOT_FOUND_ERROR
                : resolved.error,
          },
          { status: resolved.status === 404 ? 404 : resolved.status ?? 502 },
        );
      }
      rsvClubSpaceId = resolved.space.id;
      rsvClubSpaceName = resolved.space.name;
      rsvClubMaxCapacity = Math.max(
        0,
        Math.floor(Number(resolved.space.maxCapacity) || 0),
      );
    }

    const result = await updateCatalogSpaceRsvClubIntegration(id, {
      rsvClubIntegrationEnabled: body.rsvClubIntegrationEnabled,
      rsvClubSpaceId,
      rsvClubSpaceName,
      rsvClubMaxCapacity,
    });
    if (!result.ok) {
      if (result.reason === "already-linked") {
        return NextResponse.json(
          { ok: false, error: RSV_CLUB_SPACE_ALREADY_LINKED_ERROR },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { ok: false, error: "공간을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    revalidatePath(routes.adminSpaces);

    return NextResponse.json({ ok: true, space: result.space });
  } catch (error) {
    console.error("admin space rsvclub-integration PUT failed", error);
    return NextResponse.json(
      { ok: false, error: RSV_CLUB_SPACE_SAVE_ERROR },
      { status: 500 },
    );
  }
}
