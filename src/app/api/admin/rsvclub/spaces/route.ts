import { NextResponse } from "next/server";
import {
  RSV_CLUB_SPACE_LIST_ERROR,
  RSV_CLUB_SPACE_PLATFORM_OFF_ERROR,
} from "@/domain/rsvclub-integration";
import { fetchRsvClubActiveSpaces } from "@/lib/rsvclub-client";
import { isRsvClubIntegrationEnabled } from "@/lib/rsvclub-integration-store";
import { requireAdminSession } from "@/lib/session";

/** GET — active RSV Club stores for admin link combo (가나다순). */
export async function GET() {
  try {
    const auth = await requireAdminSession();
    if (!auth.ok) {
      return auth.response;
    }
    if (!(await isRsvClubIntegrationEnabled())) {
      return NextResponse.json(
        { ok: false, error: RSV_CLUB_SPACE_PLATFORM_OFF_ERROR },
        { status: 409 },
      );
    }

    const result = await fetchRsvClubActiveSpaces();
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status ?? 502 },
      );
    }

    return NextResponse.json(
      { ok: true, spaces: result.spaces },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("admin rsvclub spaces GET failed", error);
    return NextResponse.json(
      { ok: false, error: RSV_CLUB_SPACE_LIST_ERROR },
      { status: 500 },
    );
  }
}
