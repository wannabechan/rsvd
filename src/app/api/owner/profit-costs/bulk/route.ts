import { after, NextResponse } from "next/server";
import {
  isKnownBulkPaymentMethod,
  PROFIT_COST_BULK_MAX_ROWS,
  type ProfitCostBulkParsedRow,
} from "@/domain/profit-cost-bulk";
import {
  isKnownProfitCostAccount,
  isKnownProfitCostTaxType,
  isProfitCostPaymentRequestMethod,
  normalizeProfitCostNameForStorage,
  normalizeProfitCostPaymentMethod,
  parseProfitCostAmount,
  paymentCompletedFromPaymentMethod,
} from "@/domain/profit-management";
import {
  profitCostRoleCanBulkRegister,
  resolveProfitCostSpaceAccess,
} from "@/lib/profit-cost-access";
import { notifyProfitCostRegisteredBulk } from "@/lib/profit-cost-push";
import { createProfitCostEntriesBulk } from "@/lib/profit-cost-store";
import { requireSessionUser } from "@/lib/session";
import { getUserProfile, isUserStoreConfigured } from "@/lib/user-store";

/** POST — atomic bulk create for owner or store supervisor. */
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
      spaceId?: string;
      rows?: ProfitCostBulkParsedRow[];
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const rawRows = Array.isArray(body.rows) ? body.rows : [];
    if (!spaceId || rawRows.length === 0) {
      return NextResponse.json(
        { ok: false, error: "등록할 항목이 없습니다." },
        { status: 400 },
      );
    }
    if (rawRows.length > PROFIT_COST_BULK_MAX_ROWS) {
      return NextResponse.json(
        { ok: false, error: "파일 한도를 초과합니다." },
        { status: 400 },
      );
    }

    const access = await resolveProfitCostSpaceAccess(auth.email, spaceId);
    if (!access.ok || !profitCostRoleCanBulkRegister(access.role)) {
      return NextResponse.json(
        { ok: false, error: access.ok ? "권한이 없습니다." : access.error },
        { status: access.ok ? 403 : access.status },
      );
    }

    const profile = await getUserProfile(auth.email);
    const storeName = access.space.name.trim() || "매장";
    const prepared = [];

    for (const row of rawRows) {
      const name =
        typeof row?.name === "string"
          ? normalizeProfitCostNameForStorage(row.name)
          : "";
      const amount = parseProfitCostAmount(
        row?.amount as string | number | null | undefined,
      );
      const taxType =
        typeof row?.taxType === "string" ? row.taxType.trim() : "";
      const account =
        typeof row?.account === "string" ? row.account.trim() : "";
      const appliedPeriod =
        typeof row?.appliedPeriod === "string" ? row.appliedPeriod.trim() : "";
      const stampedAt =
        typeof row?.stampedAt === "string" ? row.stampedAt.trim() : "";
      const paymentMethod =
        typeof row?.paymentMethod === "string" ? row.paymentMethod.trim() : "";

      if (
        !name ||
        amount == null ||
        !isKnownProfitCostTaxType(taxType) ||
        !isKnownProfitCostAccount(account) ||
        !/^(\d{4})-(\d{2})$/.test(appliedPeriod) ||
        !stampedAt ||
        !isKnownBulkPaymentMethod(paymentMethod)
      ) {
        return NextResponse.json(
          { ok: false, error: "등록 과정에 오류 발생" },
          { status: 400 },
        );
      }

      const normalizedMethod = normalizeProfitCostPaymentMethod(paymentMethod);
      const unpaid = isProfitCostPaymentRequestMethod(paymentMethod);
      const paymentCompleted = unpaid
        ? false
        : typeof row?.paymentCompleted === "boolean"
          ? row.paymentCompleted
          : paymentCompletedFromPaymentMethod(paymentMethod);

      prepared.push({
        spaceId: access.space.id,
        storeName,
        stampedAt,
        authorNickname: profile.nickname,
        authorEmail: auth.email,
        name,
        amount,
        taxType,
        paymentMethod: normalizedMethod,
        account,
        appliedPeriod,
        businessRegistrationNumber: "",
        purchaseLink: "",
        purchaseOption: "",
        paymentCompleted,
      });
    }

    const entries = await createProfitCostEntriesBulk(
      access.space.id,
      prepared,
    );
    if (!entries) {
      return NextResponse.json(
        { ok: false, error: "등록 과정에 오류 발생" },
        { status: 500 },
      );
    }

    // Supervisor bulk: one summary push for 결제요청 and/or 결제완료 rows.
    if (access.role === "supervisor" && entries.length > 0) {
      const unpaidRows = entries.filter((row) => !row.paymentCompleted);
      const paidRows = entries.filter((row) => row.paymentCompleted);
      const unpaidTotalAmount = unpaidRows.reduce(
        (sum, row) => sum + row.amount,
        0,
      );
      const paidTotalAmount = paidRows.reduce((sum, row) => sum + row.amount, 0);
      after(async () => {
        await notifyProfitCostRegisteredBulk({
          spaceId: access.space.id,
          spaceName: storeName,
          ownerEmail: access.space.adminEmail,
          authorEmail: auth.email,
          authorNickname: profile.nickname,
          unpaidCount: unpaidRows.length,
          unpaidTotalAmount,
          paidCount: paidRows.length,
          paidTotalAmount,
        });
      });
    }

    return NextResponse.json({ ok: true, entries });
  } catch (error) {
    console.error("owner profit-costs bulk POST failed", error);
    return NextResponse.json(
      { ok: false, error: "등록 과정에 오류 발생" },
      { status: 500 },
    );
  }
}
