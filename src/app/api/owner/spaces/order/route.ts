import { NextResponse } from "next/server";
import { isOwnerDemotionDeactivated } from "@/domain/admin-space";
import { normalizeEmail } from "@/domain/auth";
import { normalizeOwnerSpaceOrderPayload } from "@/domain/owner-space-order";
import { listCatalogSpaces } from "@/lib/admin-catalog";
import { setOwnerSpaceOrderIds } from "@/lib/owner-space-order-store";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * PUT — save owner store thumbnail display order.
 * Body: { spaceIds: string[] } must be a full permutation of owned space ids.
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

    const body = (await request.json()) as { spaceIds?: unknown };
    const ownerEmail = normalizeEmail(auth.email);
    // Lightweight id set only — skip liker/image enrichment used by home GET.
    const ownedIds = (await listCatalogSpaces())
      .filter(
        (space) =>
          normalizeEmail(space.adminEmail) === ownerEmail &&
          !isOwnerDemotionDeactivated(space),
      )
      .map((space) => space.id);
    const nextOrder = normalizeOwnerSpaceOrderPayload(body.spaceIds, ownedIds);
    if (!nextOrder) {
      return NextResponse.json(
        { ok: false, error: "매장 순서 정보가 올바르지 않습니다." },
        { status: 400 },
      );
    }

    await setOwnerSpaceOrderIds(auth.email, nextOrder);
    return NextResponse.json({ ok: true, spaceIds: nextOrder });
  } catch (error) {
    console.error("owner spaces order PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "매장 순서를 저장하지 못했습니다." },
      { status: 500 },
    );
  }
}
