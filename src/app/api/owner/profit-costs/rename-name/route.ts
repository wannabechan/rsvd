import { NextResponse } from "next/server";
import { normalizeProfitCostNameForStorage } from "@/domain/profit-management";
import { listProfitCostNameMatchSpaceIds } from "@/lib/profit-cost-access";
import { rememberProfitCostNameMatch } from "@/lib/profit-cost-name-match-suggest";
import { renameProfitCostNameAcrossSpaces } from "@/lib/profit-cost-store";
import { requireSessionUser } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

/**
 * POST — rename accessible cost rows whose stripped name equals fromName.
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
    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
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

    const spaceIds = await listProfitCostNameMatchSpaceIds(
      auth.email,
      auth.user.ownerVerified,
    );
    // Staff: only own unpaid rows (same locks as PATCH/DELETE). Owners: all matches.
    const entries = await renameProfitCostNameAcrossSpaces({
      spaceIds,
      fromName,
      toName,
      ...(auth.user.ownerVerified
        ? {}
        : { staffActorEmail: auth.email }),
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
