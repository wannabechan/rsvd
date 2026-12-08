import { NextResponse } from "next/server";
import { normalizeProfitCostNameForStorage } from "@/domain/profit-management";
import { listCatalogSpacesByAdminEmail } from "@/lib/admin-catalog";
import { rememberProfitCostNameMatch } from "@/lib/profit-cost-name-match-suggest";
import { renameProfitCostNameAcrossSpaces } from "@/lib/profit-cost-store";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * POST — rename all owner cost rows whose stripped name equals fromName.
 * Body: { fromName, toName }
 */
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

    const body = (await request.json()) as {
      fromName?: string;
      toName?: string;
    };
    const fromName =
      typeof body.fromName === "string"
        ? normalizeProfitCostNameForStorage(body.fromName)
        : "";
    const toName =
      typeof body.toName === "string"
        ? normalizeProfitCostNameForStorage(body.toName)
        : "";
    if (!fromName || !toName) {
      return NextResponse.json(
        { ok: false, error: "비용 명칭이 필요합니다." },
        { status: 400 },
      );
    }
    if (fromName === toName) {
      return NextResponse.json({ ok: true, entries: [] });
    }

    const spaces = await listCatalogSpacesByAdminEmail(auth.email);
    const spaceIds = spaces
      .filter((space) => Boolean(space.profitManagementEnabled))
      .map((space) => space.id);
    const entries = await renameProfitCostNameAcrossSpaces({
      spaceIds,
      fromName,
      toName,
    });
    await rememberProfitCostNameMatch(auth.email, fromName, toName);

    return NextResponse.json({ ok: true, entries });
  } catch (error) {
    console.error("owner profit-costs rename-name failed", error);
    return NextResponse.json(
      { ok: false, error: "비용 명칭 통일에 실패했습니다." },
      { status: 500 },
    );
  }
}
