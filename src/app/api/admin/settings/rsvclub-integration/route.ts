import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  RSV_CLUB_INTEGRATION_LOAD_ERROR,
  RSV_CLUB_INTEGRATION_SAVE_ERROR,
} from "@/domain/rsvclub-integration";
import { disableAllCatalogSpaceRsvClubIntegration } from "@/lib/admin-catalog";
import {
  getRsvClubIntegrationSettings,
  isRsvClubIntegrationStoreConfigured,
  setRsvClubIntegrationEnabled,
} from "@/lib/rsvclub-integration-store";
import { routes } from "@/lib/routes";
import { requireAdminSession } from "@/lib/session";

/** GET — current RSV Club integration on/off (default off). */
export async function GET() {
  try {
    if (!isRsvClubIntegrationStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return auth.response;
    }
    const settings = await getRsvClubIntegrationSettings();
    return NextResponse.json(
      { ok: true, settings },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("admin rsvclub-integration GET failed", error);
    return NextResponse.json(
      { ok: false, error: RSV_CLUB_INTEGRATION_LOAD_ERROR },
      { status: 500 },
    );
  }
}

/** PUT — persist RSV Club integration on/off after admin confirm. */
export async function PUT(request: Request) {
  try {
    if (!isRsvClubIntegrationStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as { enabled?: unknown };
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "연동 상태가 필요합니다." },
        { status: 400 },
      );
    }

    const settings = await setRsvClubIntegrationEnabled(body.enabled);
    if (!settings.enabled) {
      await disableAllCatalogSpaceRsvClubIntegration();
      revalidatePath(routes.adminSpaces);
    }
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error("admin rsvclub-integration PUT failed", error);
    return NextResponse.json(
      { ok: false, error: RSV_CLUB_INTEGRATION_SAVE_ERROR },
      { status: 500 },
    );
  }
}
