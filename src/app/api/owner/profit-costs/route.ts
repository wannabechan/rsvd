import { NextResponse } from "next/server";
import {
  isKnownProfitCostAccount,
  isKnownProfitCostTaxType,
  isValidOptionalPurchaseLink,
  normalizeProfitCostNameForStorage,
  normalizePurchaseLink,
  parseProfitCostAmount,
  type ProfitCostEntry,
} from "@/domain/profit-management";
import { getOwnedCatalogSpaceById } from "@/lib/admin-catalog";
import {
  createProfitCostEntry,
  deleteProfitCostEntry,
  ensureProfitCostAuthorEmailsForSpace,
  updateProfitCostEntry,
} from "@/lib/profit-cost-store";
import { requireOwnerSession } from "@/lib/session";
import { getUserProfile, isUserStoreConfigured } from "@/lib/user-store";

async function requireProfitSpace(ownerEmail: string, spaceId: string) {
  const space = await getOwnedCatalogSpaceById(ownerEmail, spaceId);
  if (!space) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: "매장을 찾을 수 없습니다." },
        { status: 404 },
      ),
    };
  }
  if (!space.profitManagementEnabled) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: "손익관리가 켜진 매장이 아닙니다." },
        { status: 403 },
      ),
    };
  }
  return { ok: true as const, space };
}

/** GET ?spaceId= — saved costs for one owned profit-enabled store. */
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
    const spaceId =
      new URL(request.url).searchParams.get("spaceId")?.trim() ?? "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장이 필요합니다." },
        { status: 400 },
      );
    }
    const owned = await requireProfitSpace(auth.email, spaceId);
    if (!owned.ok) {
      return owned.response;
    }
    const entries = await ensureProfitCostAuthorEmailsForSpace(
      owned.space.id,
      owned.space.adminEmail,
    );
    return NextResponse.json({ ok: true, entries });
  } catch (error) {
    console.error("owner profit-costs GET failed", error);
    return NextResponse.json(
      { ok: false, error: "비용 목록을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

/** POST — create a cost entry. */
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
    const body = (await request.json()) as Partial<ProfitCostEntry>;
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장이 필요합니다." },
        { status: 400 },
      );
    }
    const owned = await requireProfitSpace(auth.email, spaceId);
    if (!owned.ok) {
      return owned.response;
    }
    const name =
      typeof body.name === "string"
        ? normalizeProfitCostNameForStorage(body.name)
        : "";
    const account = typeof body.account === "string" ? body.account.trim() : "";
    const appliedPeriod =
      typeof body.appliedPeriod === "string" ? body.appliedPeriod.trim() : "";
    const stampedAt =
      typeof body.stampedAt === "string" ? body.stampedAt.trim() : "";
    const taxTypeRaw =
      typeof body.taxType === "string" ? body.taxType.trim() : "";
    const amount = parseProfitCostAmount(
      body.amount as string | number | null | undefined,
    );
    const purchaseLinkRaw =
      typeof body.purchaseLink === "string" ? body.purchaseLink : "";
    if (
      !name ||
      !account ||
      !appliedPeriod ||
      !stampedAt ||
      amount == null ||
      !isKnownProfitCostTaxType(taxTypeRaw)
    ) {
      return NextResponse.json(
        { ok: false, error: "필수 항목을 입력해 주세요." },
        { status: 400 },
      );
    }
    if (!isKnownProfitCostAccount(account)) {
      return NextResponse.json(
        { ok: false, error: "비용의 종류가 올바르지 않습니다." },
        { status: 400 },
      );
    }
    if (!isValidOptionalPurchaseLink(purchaseLinkRaw)) {
      return NextResponse.json(
        { ok: false, error: "올바른 링크가 아닙니다." },
        { status: 400 },
      );
    }
    const profile = await getUserProfile(auth.email);
    const entry = await createProfitCostEntry({
      spaceId: owned.space.id,
      storeName: owned.space.name.trim() || "매장",
      stampedAt,
      authorNickname: profile.nickname,
      authorEmail: auth.email,
      name,
      amount,
      taxType: taxTypeRaw,
      account,
      appliedPeriod,
      purchaseLink: normalizePurchaseLink(purchaseLinkRaw) ?? "",
      paymentCompleted: Boolean(body.paymentCompleted),
    });
    if (!entry) {
      return NextResponse.json(
        { ok: false, error: "비용 등록에 실패했습니다." },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true, entry });
  } catch (error) {
    console.error("owner profit-costs POST failed", error);
    return NextResponse.json(
      { ok: false, error: "비용 등록에 실패했습니다." },
      { status: 500 },
    );
  }
}

/** PATCH — update fields or paymentCompleted toggle. */
export async function PATCH(request: Request) {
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
    const body = (await request.json()) as Partial<ProfitCostEntry> & {
      id?: string;
    };
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!spaceId || !id) {
      return NextResponse.json(
        { ok: false, error: "매장과 항목이 필요합니다." },
        { status: 400 },
      );
    }
    const owned = await requireProfitSpace(auth.email, spaceId);
    if (!owned.ok) {
      return owned.response;
    }

    const patch: Parameters<typeof updateProfitCostEntry>[2] = {};
    if (typeof body.name === "string") {
      const name = normalizeProfitCostNameForStorage(body.name);
      if (!name) {
        return NextResponse.json(
          { ok: false, error: "비용 명칭이 필요합니다." },
          { status: 400 },
        );
      }
      patch.name = name;
    }
    if (body.amount !== undefined) {
      const amount = parseProfitCostAmount(
        body.amount as string | number | undefined,
      );
      if (amount == null) {
        return NextResponse.json(
          { ok: false, error: "총 결제금이 올바르지 않습니다." },
          { status: 400 },
        );
      }
      patch.amount = amount;
    }
    if (typeof body.taxType === "string") {
      const taxType = body.taxType.trim();
      if (!isKnownProfitCostTaxType(taxType)) {
        return NextResponse.json(
          { ok: false, error: "과세 여부가 올바르지 않습니다." },
          { status: 400 },
        );
      }
      patch.taxType = taxType;
    }
    if (typeof body.account === "string") {
      const account = body.account.trim();
      if (!isKnownProfitCostAccount(account)) {
        return NextResponse.json(
          { ok: false, error: "비용의 종류가 올바르지 않습니다." },
          { status: 400 },
        );
      }
      patch.account = account;
    }
    if (typeof body.appliedPeriod === "string") {
      patch.appliedPeriod = body.appliedPeriod.trim();
    }
    if (typeof body.purchaseLink === "string") {
      if (!isValidOptionalPurchaseLink(body.purchaseLink)) {
        return NextResponse.json(
          { ok: false, error: "올바른 링크가 아닙니다." },
          { status: 400 },
        );
      }
      patch.purchaseLink = normalizePurchaseLink(body.purchaseLink) ?? "";
    }
    if (typeof body.paymentCompleted === "boolean") {
      patch.paymentCompleted = body.paymentCompleted;
    }
    if (typeof body.storeName === "string") {
      patch.storeName = body.storeName.trim() || "매장";
    }
    if (typeof body.stampedAt === "string") {
      patch.stampedAt = body.stampedAt.trim();
    }

    const entry = await updateProfitCostEntry(owned.space.id, id, patch);
    if (!entry) {
      return NextResponse.json(
        { ok: false, error: "비용 항목을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, entry });
  } catch (error) {
    console.error("owner profit-costs PATCH failed", error);
    return NextResponse.json(
      { ok: false, error: "비용 수정에 실패했습니다." },
      { status: 500 },
    );
  }
}

/** DELETE — remove one cost entry (?spaceId=&id=). */
export async function DELETE(request: Request) {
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
    const params = new URL(request.url).searchParams;
    const spaceId = params.get("spaceId")?.trim() ?? "";
    const id = params.get("id")?.trim() ?? "";
    if (!spaceId || !id) {
      return NextResponse.json(
        { ok: false, error: "매장과 항목이 필요합니다." },
        { status: 400 },
      );
    }
    const owned = await requireProfitSpace(auth.email, spaceId);
    if (!owned.ok) {
      return owned.response;
    }
    const result = await deleteProfitCostEntry(owned.space.id, id);
    if (result === "missing") {
      return NextResponse.json(
        { ok: false, error: "비용 항목을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    if (result === "paid") {
      return NextResponse.json(
        { ok: false, error: "결제완료된 비용은 삭제할 수 없습니다." },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("owner profit-costs DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "비용 삭제에 실패했습니다." },
      { status: 500 },
    );
  }
}
