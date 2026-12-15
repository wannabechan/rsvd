import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { clampRsvClubHoldsDateRange } from "@/domain/rsvclub-holds";
import { listCatalogSpacesByAdminEmail } from "@/lib/admin-catalog";
import { listLinkedClubHoldsForOperator } from "@/lib/rsvclub-holds-store";
import { requireSessionUser } from "@/lib/session";
import { listActiveStoreStaffSpaceIds } from "@/lib/store-staff";

/**
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Club-native holds for owner/staff calendar merge (excludes RSVD→Club sync rows).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    const { searchParams } = new URL(request.url);
    const range = clampRsvClubHoldsDateRange(
      searchParams.get("from")?.trim() ?? "",
      searchParams.get("to")?.trim() ?? "",
    );
    if (!range) {
      return NextResponse.json(
        { ok: false, error: "날짜 범위가 올바르지 않습니다." },
        { status: 400 },
      );
    }

    const email = normalizeEmail(auth.email);
    const owned = auth.user.ownerVerified
      ? await listCatalogSpacesByAdminEmail(email)
      : [];
    const staffed =
      auth.user.hasActiveStaffDesk || auth.user.hasActiveSupervisorDesk
        ? await listActiveStoreStaffSpaceIds(email)
        : [];

    const spaceIds = new Set<string>([
      ...owned.map((space) => space.id),
      ...staffed,
    ]);
    if (spaceIds.size === 0) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }

    const holds = await listLinkedClubHoldsForOperator({
      actorEmail: email,
      spaceIds,
      fromDateKey: range.fromDateKey,
      toDateKey: range.toDateKey,
    });

    return NextResponse.json(
      { ok: true, holds },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("owner rsvclub-holds GET failed", error);
    return NextResponse.json(
      { ok: false, error: "Club 예약을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}
