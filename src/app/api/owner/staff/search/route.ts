import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { STORE_STAFF_NOT_FOUND_MESSAGE } from "@/domain/store-staff";
import { getOwnedCatalogSpaceById } from "@/lib/admin-catalog";
import { searchStoreStaffCandidate } from "@/lib/store-staff";
import { consumeRedisWindowQuota } from "@/lib/request-rate-limit";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/** POST { spaceId, email } — exact email lookup for invite. */
export async function POST(request: Request) {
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
    const allowed = await consumeRedisWindowQuota({
      key: `rsvd:staff-search:${auth.email}`,
      max: 40,
      windowSec: 60,
      failOpen: process.env.NODE_ENV !== "production",
    });
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
        { status: 429 },
      );
    }
    const body = (await request.json()) as {
      spaceId?: string;
      email?: string;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const email = normalizeEmail(body.email);
    if (!spaceId || !email) {
      return NextResponse.json(
        { ok: false, error: STORE_STAFF_NOT_FOUND_MESSAGE },
        { status: 400 },
      );
    }
    const space = await getOwnedCatalogSpaceById(auth.email, spaceId);
    if (!space) {
      return NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    const result = await searchStoreStaffCandidate({
      spaceId: space.id,
      queryEmail: email,
      ownerEmail: auth.email,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, user: result.user });
  } catch (error) {
    console.error("owner staff search failed", error);
    return NextResponse.json(
      { ok: false, error: "검색에 실패했습니다." },
      { status: 500 },
    );
  }
}
