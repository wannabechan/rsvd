import { NextResponse } from "next/server";
import { parseProfitCostAmount } from "@/domain/profit-management";
import { resolveProfitCostSpaceAccess } from "@/lib/profit-cost-access";
import {
  listProfitSalesForSpace,
  setProfitSalesForSpacePeriod,
} from "@/lib/profit-sales-store";
import { requireOwnerSession } from "@/lib/session";
import { isUserStoreConfigured } from "@/lib/user-store";

const PERIOD_YM_RE = /^\d{4}-\d{2}$/;

/** GET — monthly VAT-excluded sales map for one owned store. */
export async function GET(request: Request) {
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
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const spaceId = (searchParams.get("spaceId") ?? "").trim();
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장을 선택해 주세요." },
        { status: 400 },
      );
    }

    const access = await resolveProfitCostSpaceAccess(auth.email, spaceId);
    if (!access.ok || access.role !== "owner") {
      return NextResponse.json(
        { ok: false, error: access.ok ? "권한이 없습니다." : access.error },
        { status: access.ok ? 403 : access.status },
      );
    }

    const salesByPeriod = await listProfitSalesForSpace(access.space.id);
    return NextResponse.json({ ok: true, salesByPeriod });
  } catch (error) {
    console.error("owner profit-sales GET failed", error);
    return NextResponse.json(
      { ok: false, error: "매출 정보를 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

/** PUT — set or clear (`amount: null`) monthly VAT-excluded sales for one owned store. */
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
    if (!auth.user.hasProfitManagement) {
      return NextResponse.json(
        { ok: false, error: "권한이 없습니다." },
        { status: 403 },
      );
    }

    const body = (await request.json()) as {
      spaceId?: string;
      periodYm?: string;
      amount?: number | string | null;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const periodYm =
      typeof body.periodYm === "string" ? body.periodYm.trim() : "";
    if (!spaceId || !PERIOD_YM_RE.test(periodYm)) {
      return NextResponse.json(
        { ok: false, error: "매장과 적용연월을 확인해 주세요." },
        { status: 400 },
      );
    }

    const access = await resolveProfitCostSpaceAccess(auth.email, spaceId);
    if (!access.ok || access.role !== "owner") {
      return NextResponse.json(
        { ok: false, error: access.ok ? "권한이 없습니다." : access.error },
        { status: access.ok ? 403 : access.status },
      );
    }

    let normalizedAmount: number | null = null;
    if (
      body.amount !== null &&
      body.amount !== undefined &&
      String(body.amount).trim() !== ""
    ) {
      const parsed = parseProfitCostAmount(body.amount);
      if (parsed === null) {
        return NextResponse.json(
          { ok: false, error: "올바른 금액을 입력해 주세요." },
          { status: 400 },
        );
      }
      normalizedAmount = parsed;
    }

    const salesByPeriod = await setProfitSalesForSpacePeriod(
      access.space.id,
      periodYm,
      normalizedAmount,
    );
    return NextResponse.json({ ok: true, salesByPeriod });
  } catch (error) {
    console.error("owner profit-sales PUT failed", error);
    return NextResponse.json(
      { ok: false, error: "매출 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
