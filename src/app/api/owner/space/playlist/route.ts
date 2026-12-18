import { NextResponse } from "next/server";
import { normalizeEmail } from "@/domain/auth";
import { parseOwnerPlaylistUrl } from "@/domain/owner-playlist";
import {
  getOwnedCatalogSpaceById,
  updateCatalogSpaceMusicPlaylist,
} from "@/lib/admin-catalog";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * PUT — analyze + save owner music playlist URL for one owned space.
 * Invalid playlist URLs return `{ ok: true, valid: false }` (caller closes quietly).
 */
export async function PUT(request: Request) {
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

    const body = (await request.json()) as {
      spaceId?: unknown;
      url?: unknown;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const rawUrl = typeof body.url === "string" ? body.url : "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장을 선택해주세요." },
        { status: 400 },
      );
    }

    const owned = await getOwnedCatalogSpaceById(auth.email, spaceId);
    if (!owned || normalizeEmail(owned.adminEmail) !== auth.email) {
      return NextResponse.json(
        { ok: false, error: "이 매장을 수정할 권한이 없습니다." },
        { status: 403 },
      );
    }

    const parsed = parseOwnerPlaylistUrl(rawUrl);
    if (!parsed) {
      return NextResponse.json(
        { ok: true, valid: false },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await updateCatalogSpaceMusicPlaylist(spaceId, parsed);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: "플레이리스트를 저장하지 못했습니다." },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        valid: true,
        musicPlaylist: result.space.musicPlaylist ?? parsed,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("owner space playlist PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "플레이리스트를 저장하지 못했습니다." },
      { status: 500 },
    );
  }
}
