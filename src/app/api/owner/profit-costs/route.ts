import { after, NextResponse } from "next/server";
import {
  isKnownProfitCostAccount,
  isKnownProfitCostPaymentMethod,
  isKnownProfitCostTaxType,
  isProfitCostEntryOwnedByEmail,
  isProfitCostOwnerPaidEditableField,
  isProfitCostPaymentRequestMethod,
  normalizeProfitCostBusinessRegistrationNumber,
  shouldOwnerMarkUnpaidProfitCostPaidOnSave,
  normalizeProfitCostNameForStorage,
  normalizePurchaseLink,
  normalizePurchaseOption,
  parseProfitCostAmount,
  PROFIT_COST_OTHERS_UNPAID_PURCHASE_LOCKED_MESSAGE,
  redactProfitCostEntriesForViewer,
  shouldLockOthersUnpaidProfitCostPurchaseInfo,
  type ProfitCostEntry,
  type ProfitCostPaymentMethod,
} from "@/domain/profit-management";
import {
  profitCostRoleCanConfirmPayment,
  resolveProfitCostSpaceAccess,
} from "@/lib/profit-cost-access";
import { rememberProfitCostBizRegNo } from "@/lib/profit-cost-bizreg-suggest";
import { notifyProfitCostRegistered } from "@/lib/profit-cost-push";
import {
  createProfitCostEntry,
  deleteProfitCostEntry,
  ensureProfitCostAuthorEmailsForSpace,
  listProfitCostsForSpace,
  updateProfitCostEntry,
} from "@/lib/profit-cost-store";
import { requireSessionUser } from "@/lib/session";
import { getUserProfile, isUserStoreConfigured } from "@/lib/user-store";

async function requireProfitAccess(email: string, spaceId: string) {
  const access = await resolveProfitCostSpaceAccess(email, spaceId);
  if (!access.ok) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: access.error },
        { status: access.status },
      ),
    };
  }
  return { ok: true as const, space: access.space, role: access.role };
}

/** GET ?spaceId= — saved costs for one accessible profit-enabled store. */
export async function GET(request: Request) {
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
    const spaceId =
      new URL(request.url).searchParams.get("spaceId")?.trim() ?? "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장이 필요합니다." },
        { status: 400 },
      );
    }
    const access = await requireProfitAccess(auth.email, spaceId);
    if (!access.ok) {
      return access.response;
    }
    const entries = await ensureProfitCostAuthorEmailsForSpace(
      access.space.id,
      access.space.adminEmail,
    );
    const visible = redactProfitCostEntriesForViewer(entries, {
      email: auth.email,
      isStoreOwner: access.role === "owner",
    });
    return NextResponse.json({ ok: true, entries: visible });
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
    const body = (await request.json()) as Partial<ProfitCostEntry>;
    const spaceId = typeof body.spaceId === "string" ? body.spaceId.trim() : "";
    if (!spaceId) {
      return NextResponse.json(
        { ok: false, error: "매장이 필요합니다." },
        { status: 400 },
      );
    }
    const access = await requireProfitAccess(auth.email, spaceId);
    if (!access.ok) {
      return access.response;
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
    const paymentMethodRaw =
      typeof body.paymentMethod === "string" ? body.paymentMethod.trim() : "";
    const amount = parseProfitCostAmount(
      body.amount as string | number | null | undefined,
    );
    const purchaseLinkRaw =
      typeof body.purchaseLink === "string" ? body.purchaseLink : "";
    const purchaseOptionRaw =
      typeof body.purchaseOption === "string" ? body.purchaseOption : "";
    const businessRegistrationNumber =
      typeof body.businessRegistrationNumber === "string"
        ? normalizeProfitCostBusinessRegistrationNumber(
            body.businessRegistrationNumber,
          )
        : "";
    if (
      !name ||
      !account ||
      !appliedPeriod ||
      !stampedAt ||
      amount == null ||
      !isKnownProfitCostTaxType(taxTypeRaw) ||
      !isKnownProfitCostPaymentMethod(paymentMethodRaw)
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
    const profile = await getUserProfile(auth.email);
    // Staff: 결제요청 only. Owner/supervisor: honor body, but 결제요청 method → unpaid.
    let paymentMethod: ProfitCostPaymentMethod = paymentMethodRaw;
    let paymentCompleted = Boolean(body.paymentCompleted);
    if (!profitCostRoleCanConfirmPayment(access.role)) {
      paymentMethod = "결제요청";
      paymentCompleted = false;
    } else if (isProfitCostPaymentRequestMethod(paymentMethod)) {
      paymentCompleted = false;
    }
    const entry = await createProfitCostEntry({
      spaceId: access.space.id,
      storeName: access.space.name.trim() || "매장",
      stampedAt,
      authorNickname: profile.nickname,
      authorEmail: auth.email,
      name,
      amount,
      taxType: taxTypeRaw,
      paymentMethod,
      account,
      appliedPeriod,
      businessRegistrationNumber,
      purchaseLink: normalizePurchaseLink(purchaseLinkRaw) ?? "",
      purchaseOption: normalizePurchaseOption(purchaseOptionRaw) ?? "",
      paymentCompleted,
    });
    if (!entry) {
      return NextResponse.json(
        { ok: false, error: "비용 등록에 실패했습니다." },
        { status: 400 },
      );
    }
    if (businessRegistrationNumber) {
      await rememberProfitCostBizRegNo(
        auth.email,
        name,
        businessRegistrationNumber,
      );
    }
    // Staff/supervisor 결제요청·결제완료 → owner push (owner self-register never pushes).
    if (access.role !== "owner") {
      after(async () => {
        await notifyProfitCostRegistered({
          spaceId: entry.spaceId,
          spaceName: entry.storeName,
          ownerEmail: access.space.adminEmail,
          authorEmail: entry.authorEmail,
          authorNickname: entry.authorNickname,
          account: entry.account,
          amount: entry.amount,
          paymentCompleted: entry.paymentCompleted,
        });
      });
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
    const access = await requireProfitAccess(auth.email, spaceId);
    if (!access.ok) {
      return access.response;
    }

    const existing = (await listProfitCostsForSpace(access.space.id)).find(
      (row) => row.id === id,
    );
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "비용 항목을 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    // Staff desk (staff + supervisor): own rows only; no paymentCompleted toggle.
    if (access.role !== "owner") {
      if (!isProfitCostEntryOwnedByEmail(existing, auth.email)) {
        return NextResponse.json(
          { ok: false, error: "직접 등록 항목이 아닙니다." },
          { status: 403 },
        );
      }
      if (typeof body.paymentCompleted === "boolean") {
        return NextResponse.json(
          { ok: false, error: "권한이 없습니다." },
          { status: 403 },
        );
      }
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
    if (typeof body.paymentMethod === "string") {
      const paymentMethod = body.paymentMethod.trim();
      if (!isKnownProfitCostPaymentMethod(paymentMethod)) {
        return NextResponse.json(
          { ok: false, error: "결제 방법이 올바르지 않습니다." },
          { status: 400 },
        );
      }
      patch.paymentMethod = paymentMethod;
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
    if (typeof body.businessRegistrationNumber === "string") {
      patch.businessRegistrationNumber =
        normalizeProfitCostBusinessRegistrationNumber(
          body.businessRegistrationNumber,
        );
    }
    if (typeof body.purchaseLink === "string") {
      patch.purchaseLink = normalizePurchaseLink(body.purchaseLink) ?? "";
    }
    if (typeof body.purchaseOption === "string") {
      patch.purchaseOption = normalizePurchaseOption(body.purchaseOption) ?? "";
    }
    if (typeof body.paymentCompleted === "boolean") {
      patch.paymentCompleted = body.paymentCompleted;
    }
    // Owner 수정완료: unpaid 결제요청 saved as 카드/현금/기타 becomes 결제완료.
    // Others' unpaid purchase link/option stay locked by the checks below.
    if (
      shouldOwnerMarkUnpaidProfitCostPaidOnSave({
        viewerIsStoreOwner: access.role === "owner",
        paymentCompleted: existing.paymentCompleted,
        paymentMethod: patch.paymentMethod ?? existing.paymentMethod,
      })
    ) {
      patch.paymentCompleted = true;
    } else if (
      access.role === "owner" &&
      !existing.paymentCompleted &&
      isProfitCostPaymentRequestMethod(
        patch.paymentMethod ?? existing.paymentMethod,
      )
    ) {
      patch.paymentCompleted = false;
    }
    // Ignore client storeName / stampedAt on PATCH — catalog + create stamp own those.

    // Owner cannot change purchase info on someone else's unpaid 결제요청.
    if (
      shouldLockOthersUnpaidProfitCostPurchaseInfo({
        paymentCompleted: existing.paymentCompleted,
        authorEmail: existing.authorEmail,
        viewerEmail: auth.email,
        viewerIsStoreOwner: access.role === "owner",
      })
    ) {
      if (
        (typeof patch.purchaseLink === "string" &&
          patch.purchaseLink !== existing.purchaseLink) ||
        (typeof patch.purchaseOption === "string" &&
          patch.purchaseOption !== existing.purchaseOption)
      ) {
        return NextResponse.json(
          { ok: false, error: PROFIT_COST_OTHERS_UNPAID_PURCHASE_LOCKED_MESSAGE },
          { status: 409 },
        );
      }
      delete patch.purchaseLink;
      delete patch.purchaseOption;
    }

    // Paid rows: owner may patch name / amount / tax / paid payment method /
    // account / purchase option (and paymentCompleted toggle). Staff stay
    // view-only. 결제요청 is blocked. Purchase link stays locked.
    if (existing.paymentCompleted) {
      if (access.role !== "owner") {
        return NextResponse.json(
          { ok: false, error: "결제완료된 비용은 수정할 수 없습니다." },
          { status: 409 },
        );
      }
      const fieldKeys = Object.keys(patch);
      if (fieldKeys.some((key) => !isProfitCostOwnerPaidEditableField(key))) {
        return NextResponse.json(
          { ok: false, error: "결제완료된 비용은 수정할 수 없습니다." },
          { status: 409 },
        );
      }
      if (
        typeof patch.paymentMethod === "string" &&
        isProfitCostPaymentRequestMethod(patch.paymentMethod)
      ) {
        return NextResponse.json(
          { ok: false, error: "결제완료 건은 결제요청으로 바꿀 수 없습니다." },
          { status: 400 },
        );
      }
    }

    const entry = await updateProfitCostEntry(access.space.id, id, patch);
    if (!entry) {
      return NextResponse.json(
        { ok: false, error: "비용 항목을 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    if (
      typeof patch.businessRegistrationNumber === "string" &&
      patch.businessRegistrationNumber
    ) {
      await rememberProfitCostBizRegNo(
        auth.email,
        entry.name,
        patch.businessRegistrationNumber,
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
    const params = new URL(request.url).searchParams;
    const spaceId = params.get("spaceId")?.trim() ?? "";
    const id = params.get("id")?.trim() ?? "";
    if (!spaceId || !id) {
      return NextResponse.json(
        { ok: false, error: "매장과 항목이 필요합니다." },
        { status: 400 },
      );
    }
    const access = await requireProfitAccess(auth.email, spaceId);
    if (!access.ok) {
      return access.response;
    }
    if (access.role !== "owner") {
      const existing = (await listProfitCostsForSpace(access.space.id)).find(
        (row) => row.id === id,
      );
      if (!existing) {
        return NextResponse.json(
          { ok: false, error: "비용 항목을 찾을 수 없습니다." },
          { status: 404 },
        );
      }
      if (!isProfitCostEntryOwnedByEmail(existing, auth.email)) {
        return NextResponse.json(
          { ok: false, error: "직접 등록 항목이 아닙니다." },
          { status: 403 },
        );
      }
    }
    const result = await deleteProfitCostEntry(access.space.id, id);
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
