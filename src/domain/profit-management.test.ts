import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildProfitPlAllStoresSummary,
  buildProfitPlCostBreakdown,
  countProfitCostsPaidAndTotalForStorePeriod,
  entryMatchesProfitCostListPeriodFilter,
  formatProfitCostAmountDisplay,
  formatProfitCostAppliedYyMm,
  formatProfitCostListPurchaseOptionSuffix,
  formatProfitCostEntryListAmountDisplay,
  formatProfitCostListAmountSummary,
  formatProfitCostStoreChipLabel,
  formatProfitPlAllStoresSummaryTitle,
  formatProfitPlStoreDetailLabel,
  isKnownProfitCostAccount,
  isProfitCostEntryOwnedByEmail,
  shouldLockOthersUnpaidProfitCostPurchaseInfo,
  shouldOwnerMarkUnpaidProfitCostPaidOnSave,
  shouldLockPaidProfitCostName,
  shouldLockPaidProfitCostPurchaseOption,
  isProfitCostOwnerPaidEditableField,
  isProfitCostExcludedFromSimplePlTotal,
  isValidOptionalPurchaseLink,
  listProfitCostPeriodOptions,
  nextProfitSelectedSpaceId,
  monthYmFromProfitCostListPeriodFilter,
  profitCostListPeriodFilterFromSharedYm,
  resolveProfitDeskPeriodYm,
  normalizeProfitCostNameForStorage,
  profitCostNameMatchesSearchQuery,
  normalizeProfitCostEntry,
  sortProfitCostEntriesForList,
  migrateLegacyPurchaseMemo,
  normalizePurchaseLink,
  normalizePurchaseOption,
  PROFIT_COST_ACCOUNT_LABOR,
  PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER,
  PROFIT_COST_AMOUNT_MASKED_DISPLAY,
  purchaseInfoHttpHref,
  redactProfitCostEntryForViewer,
  resolveProfitSelectedSpaceId,
  shouldHideProfitCostLaborAmount,
  shouldMaskProfitPlLaborRelatedAmounts,
  type ProfitCostEntry,
} from "./profit-management.ts";

describe("profit-management pure helpers", () => {
  it("formats KRW amounts and applied periods consistently", () => {
    assert.equal(formatProfitCostAmountDisplay(0), "0");
    assert.equal(formatProfitCostAmountDisplay(1234567), "1,234,567");
    assert.equal(formatProfitCostAppliedYyMm("2026-03"), "26/03");
    assert.equal(formatProfitCostAppliedYyMm("2026-12"), "26/12");
  });

  it("formats a desktop cost-list purchase option suffix", () => {
    assert.equal(formatProfitCostListPurchaseOptionSuffix(""), null);
    assert.equal(formatProfitCostListPurchaseOptionSuffix("   "), null);
    assert.equal(
      formatProfitCostListPurchaseOptionSuffix("  빨강  L  "),
      ": 빨강 L",
    );
  });

  it("lists single-cost applied period options newest first", () => {
    const options = listProfitCostPeriodOptions("260315 12:00");
    assert.equal(options[0]?.value, "2027-03");
    assert.equal(options[3]?.value, "2026-12");
    assert.equal(options.at(-1)?.value, "2026-01");
    assert.equal(options.length, 15);
  });

  it("builds all-store P&L summary in chip order with ₩0 gaps", () => {
    assert.equal(
      formatProfitPlAllStoresSummaryTitle("사장님닉", "2026/03"),
      "사장님닉 - 2026/03 전체 손익",
    );
    assert.equal(formatProfitPlStoreDetailLabel("엘쁠라또"), "- 엘쁠라또");
    assert.equal(
      formatProfitPlStoreDetailLabel("엘쁠라또", "45.2%"),
      "- 엘쁠라또 45.2%",
    );

    const base = {
      storeName: "매장",
      stampedAt: "260314 12:00",
      authorNickname: "사장님",
      authorEmail: "owner@example.com",
      taxType: "비과세" as const,
      paymentMethod: "현금결제" as const,
      appliedPeriod: "2026-03",
      businessRegistrationNumber: "",
      purchaseLink: "",
      purchaseOption: "",
      paymentCompleted: true,
    };
    const summary = buildProfitPlAllStoresSummary({
      stores: [
        { id: "s1", name: "매장A" },
        { id: "s2", name: "매장B" },
      ],
      periodYm: "2026-03",
      entriesBySpaceId: {
        s1: [
          {
            ...base,
            id: "c1",
            spaceId: "s1",
            name: "재료",
            amount: 10000,
            account: "식자재",
          },
        ],
        s2: [
          {
            ...base,
            id: "c2",
            spaceId: "s2",
            name: "송금",
            amount: 99999,
            account: PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER,
          },
        ],
      },
      salesBySpaceId: {
        s1: { "2026-03": 50000 },
        // s2 missing → 0
      },
    });
    assert.deepEqual(
      summary.salesRows.map((row) => ({
        id: row.spaceId,
        amount: row.amount,
        share: row.sharePercentLabel,
      })),
      [
        { id: "s1", amount: 50000, share: "100.0%" },
        { id: "s2", amount: 0, share: "0.0%" },
      ],
    );
    assert.deepEqual(
      summary.costRows.map((row) => ({
        id: row.spaceId,
        amount: row.amount,
        share: row.sharePercentLabel,
      })),
      [
        { id: "s1", amount: 10000, share: "100.0%" },
        { id: "s2", amount: 0, share: "0.0%" },
      ],
    );
    assert.deepEqual(
      summary.profitRows.map((row) => ({
        id: row.spaceId,
        amount: row.amount,
        share: row.sharePercentLabel,
      })),
      [
        { id: "s1", amount: 40000, share: "" },
        { id: "s2", amount: 0, share: "" },
      ],
    );
    assert.equal(summary.totalSales, 50000);
    assert.equal(summary.totalCost, 10000);
    assert.equal(summary.simpleProfit, 40000);
  });

  it("matches cost vendor names by partial query, ignoring spaces and case", () => {
    assert.equal(profitCostNameMatchesSearchQuery("쿠팡 이츠", ""), true);
    assert.equal(profitCostNameMatchesSearchQuery("쿠팡 이츠", "   "), true);
    assert.equal(profitCostNameMatchesSearchQuery("쿠팡 이츠", "쿠팡이"), true);
    assert.equal(profitCostNameMatchesSearchQuery("Coupang Mart", "coupang"), true);
    assert.equal(profitCostNameMatchesSearchQuery("쿠팡 이츠", "배민"), false);
  });

  it("normalizes cost names for storage", () => {
    assert.equal(normalizeProfitCostNameForStorage("  식자재   구매  "), "식자재구매");
  });

  it("accepts free-form purchase info and only opens explicit https cart hrefs", () => {
    assert.equal(isValidOptionalPurchaseLink(""), true);
    assert.equal(isValidOptionalPurchaseLink("https://example.com/item"), true);
    assert.equal(isValidOptionalPurchaseLink("메모만 적음"), true);
    assert.equal(normalizePurchaseLink("  메모만 적음  "), "메모만 적음");
    assert.equal(
      purchaseInfoHttpHref("https://example.com/item"),
      "https://example.com/item",
    );
    assert.equal(purchaseInfoHttpHref("http://example.com/item"), null);
    assert.equal(purchaseInfoHttpHref("example.com/item"), null);
    assert.equal(purchaseInfoHttpHref("메모만 적음"), null);
    assert.equal(purchaseInfoHttpHref("javascript:alert(1)"), null);
    assert.equal(normalizePurchaseOption("  블랙  /  2개  "), "블랙 / 2개");
    assert.deepEqual(
      migrateLegacyPurchaseMemo({
        purchaseLink: "메모만 적음",
        purchaseOption: "",
      }),
      { purchaseLink: "", purchaseOption: "메모만 적음" },
    );
    assert.deepEqual(
      migrateLegacyPurchaseMemo({
        purchaseLink: "https://example.com/item",
        purchaseOption: "",
      }),
      { purchaseLink: "https://example.com/item", purchaseOption: "" },
    );
    assert.deepEqual(
      migrateLegacyPurchaseMemo({
        purchaseLink: "http://example.com/item",
        purchaseOption: "",
      }),
      { purchaseLink: "http://example.com/item", purchaseOption: "" },
    );
    const legacy = normalizeProfitCostEntry({
      id: "c-legacy",
      spaceId: "s1",
      storeName: "매장",
      stampedAt: "260314 12:00",
      authorNickname: "사장님",
      authorEmail: "owner@example.com",
      name: "재료",
      amount: 1000,
      taxType: "과세",
      paymentMethod: "현금결제",
      account: "식자재",
      appliedPeriod: "2026-03",
      businessRegistrationNumber: "",
      purchaseLink: "메모만 적음",
      paymentCompleted: false,
    });
    assert.equal(legacy?.purchaseLink, "");
    assert.equal(legacy?.purchaseOption, "메모만 적음");
    const keptMemo = normalizeProfitCostEntry({
      ...legacy!,
      purchaseLink: "메모만 적음",
      purchaseOption: "",
    });
    assert.equal(keptMemo?.purchaseLink, "메모만 적음");
    assert.equal(keptMemo?.purchaseOption, "");
  });

  it("matches month and range period filters accurately", () => {
    const now = new Date(2026, 2, 15); // 2026-03-15
    assert.equal(
      entryMatchesProfitCostListPeriodFilter("2026-03", "month:2026-03", now),
      true,
    );
    assert.equal(
      entryMatchesProfitCostListPeriodFilter("2026-02", "month:2026-03", now),
      false,
    );
    assert.equal(
      entryMatchesProfitCostListPeriodFilter("2026-01", "from-3m", now),
      true,
    );
    assert.equal(
      entryMatchesProfitCostListPeriodFilter("2025-11", "from-3m", now),
      false,
    );
  });

  it("checks cost entry ownership strictly", () => {
    assert.equal(
      isProfitCostEntryOwnedByEmail(
        { authorEmail: "Owner@Example.com" },
        "owner@example.com",
      ),
      true,
    );
    assert.equal(
      isProfitCostEntryOwnedByEmail({ authorEmail: "" }, "owner@example.com"),
      false,
    );
  });

  it("marks an unpaid cost paid when the owner saves a paid payment method", () => {
    assert.equal(
      shouldOwnerMarkUnpaidProfitCostPaidOnSave({
        viewerIsStoreOwner: true,
        paymentCompleted: false,
        paymentMethod: "현금결제",
      }),
      true,
    );
    assert.equal(
      shouldOwnerMarkUnpaidProfitCostPaidOnSave({
        viewerIsStoreOwner: true,
        paymentCompleted: false,
        paymentMethod: "카드결제",
      }),
      true,
    );
    assert.equal(
      shouldOwnerMarkUnpaidProfitCostPaidOnSave({
        viewerIsStoreOwner: true,
        paymentCompleted: false,
        paymentMethod: "기타결제",
      }),
      true,
    );
    assert.equal(
      shouldOwnerMarkUnpaidProfitCostPaidOnSave({
        viewerIsStoreOwner: true,
        paymentCompleted: false,
        paymentMethod: "결제요청",
      }),
      false,
    );
    assert.equal(
      shouldOwnerMarkUnpaidProfitCostPaidOnSave({
        viewerIsStoreOwner: false,
        paymentCompleted: false,
        paymentMethod: "현금결제",
      }),
      false,
    );
  });

  it("locks purchase info on others unpaid payment-request rows for the owner", () => {
    assert.equal(
      shouldLockOthersUnpaidProfitCostPurchaseInfo({
        paymentCompleted: false,
        authorEmail: "supervisor@example.com",
        viewerEmail: "owner@example.com",
        viewerIsStoreOwner: true,
      }),
      true,
    );
    assert.equal(
      shouldLockOthersUnpaidProfitCostPurchaseInfo({
        paymentCompleted: false,
        authorEmail: "staff@example.com",
        viewerEmail: "owner@example.com",
        viewerIsStoreOwner: true,
      }),
      true,
    );
    assert.equal(
      shouldLockOthersUnpaidProfitCostPurchaseInfo({
        paymentCompleted: false,
        authorEmail: "owner@example.com",
        viewerEmail: "owner@example.com",
        viewerIsStoreOwner: true,
      }),
      false,
    );
    assert.equal(
      shouldLockOthersUnpaidProfitCostPurchaseInfo({
        paymentCompleted: false,
        authorEmail: "",
        viewerEmail: "owner@example.com",
        viewerIsStoreOwner: true,
      }),
      false,
    );
    assert.equal(
      shouldLockOthersUnpaidProfitCostPurchaseInfo({
        paymentCompleted: true,
        authorEmail: "supervisor@example.com",
        viewerEmail: "owner@example.com",
        viewerIsStoreOwner: true,
      }),
      false,
    );
    assert.equal(
      shouldLockOthersUnpaidProfitCostPurchaseInfo({
        paymentCompleted: false,
        authorEmail: "supervisor@example.com",
        viewerEmail: "supervisor@example.com",
        viewerIsStoreOwner: false,
      }),
      false,
    );
  });

  it("lets the owner rewrite paid cost names and keeps other paid identity fields locked", () => {
    assert.equal(
      shouldLockPaidProfitCostName({
        editing: true,
        paymentCompleted: true,
        viewerIsStoreOwner: true,
      }),
      false,
    );
    assert.equal(
      shouldLockPaidProfitCostName({
        editing: true,
        paymentCompleted: true,
        viewerIsStoreOwner: false,
      }),
      true,
    );
    assert.equal(
      shouldLockPaidProfitCostName({
        editing: true,
        paymentCompleted: false,
        viewerIsStoreOwner: false,
      }),
      false,
    );
    assert.equal(isProfitCostOwnerPaidEditableField("name"), true);
    assert.equal(isProfitCostOwnerPaidEditableField("amount"), true);
    assert.equal(isProfitCostOwnerPaidEditableField("appliedPeriod"), false);
    assert.equal(
      isProfitCostOwnerPaidEditableField("businessRegistrationNumber"),
      false,
    );
    assert.equal(isProfitCostOwnerPaidEditableField("purchaseLink"), false);
  });

  it("lets the owner rewrite paid purchase options and keeps the purchase link locked", () => {
    assert.equal(
      shouldLockPaidProfitCostPurchaseOption({
        editing: true,
        paymentCompleted: true,
        viewerIsStoreOwner: true,
      }),
      false,
    );
    assert.equal(
      shouldLockPaidProfitCostPurchaseOption({
        editing: true,
        paymentCompleted: true,
        viewerIsStoreOwner: false,
      }),
      true,
    );
    assert.equal(
      shouldLockPaidProfitCostPurchaseOption({
        editing: true,
        paymentCompleted: false,
        viewerIsStoreOwner: false,
      }),
      false,
    );
    assert.equal(isProfitCostOwnerPaidEditableField("purchaseOption"), true);
    assert.equal(isProfitCostOwnerPaidEditableField("purchaseLink"), false);
  });

  it("locks selection to the only eligible store", () => {
    assert.equal(
      resolveProfitSelectedSpaceId({
        storeIds: ["only"],
        preferredId: null,
      }),
      "only",
    );
    assert.equal(
      resolveProfitSelectedSpaceId({
        storeIds: ["a", "b"],
        preferredId: "b",
      }),
      "b",
    );
    assert.equal(
      resolveProfitSelectedSpaceId({
        storeIds: ["a", "b"],
        preferredId: "missing",
      }),
      null,
    );
    assert.equal(
      nextProfitSelectedSpaceId({
        selectedId: "only",
        spaceId: "only",
        storeCount: 1,
        lockWhenSingle: true,
      }),
      "only",
    );
    assert.equal(
      nextProfitSelectedSpaceId({
        selectedId: "a",
        spaceId: "a",
        storeCount: 2,
        lockWhenSingle: true,
      }),
      null,
    );
  });

  it("keeps 비용외송금 as a known account but out of simple P&L totals", () => {
    assert.equal(isKnownProfitCostAccount(PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER), true);
    assert.equal(
      isProfitCostExcludedFromSimplePlTotal(PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER),
      true,
    );
    assert.equal(isProfitCostExcludedFromSimplePlTotal("식자재"), false);

    const base = {
      id: "c1",
      spaceId: "s1",
      storeName: "매장",
      stampedAt: "260314 12:00",
      authorNickname: "사장님",
      authorEmail: "owner@example.com",
      taxType: "비과세" as const,
      paymentMethod: "현금결제" as const,
      appliedPeriod: "2026-03",
      businessRegistrationNumber: "",
      purchaseLink: "",
      purchaseOption: "",
      paymentCompleted: false,
    };
    const entries: ProfitCostEntry[] = [
      { ...base, name: "식자재A", amount: 10000, account: "식자재" },
      {
        ...base,
        id: "c2",
        name: "송금",
        amount: 50000,
        account: PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER,
      },
    ];
    const { rows, totalExclVat } = buildProfitPlCostBreakdown(
      entries,
      "2026-03",
      null,
    );
    assert.equal(totalExclVat, 10000);
    assert.equal(
      rows.some((row) => row.account === PROFIT_COST_ACCOUNT_OUTSIDE_TRANSFER),
      false,
    );
    assert.equal(rows.find((row) => row.account === "식자재")?.amountExclVat, 10000);
  });

  it("masks others' 인건비 amounts for non-owners, keeps own and owner view", () => {
    const labor: ProfitCostEntry = {
      id: "c1",
      spaceId: "s1",
      storeName: "매장",
      stampedAt: "260314 12:00",
      authorNickname: "스태프",
      authorEmail: "staff@example.com",
      name: "알바",
      amount: 300000,
      taxType: "비과세",
      paymentMethod: "현금결제",
      account: PROFIT_COST_ACCOUNT_LABOR,
      appliedPeriod: "2026-03",
      businessRegistrationNumber: "",
      purchaseLink: "",
      purchaseOption: "",
      paymentCompleted: true,
    };
    assert.equal(
      shouldHideProfitCostLaborAmount({
        account: labor.account,
        authorEmail: labor.authorEmail,
        viewerEmail: "boss@example.com",
        viewerIsStoreOwner: true,
      }),
      false,
    );
    assert.equal(
      shouldHideProfitCostLaborAmount({
        account: labor.account,
        authorEmail: labor.authorEmail,
        viewerEmail: "staff@example.com",
        viewerIsStoreOwner: false,
      }),
      false,
    );
    assert.equal(
      shouldHideProfitCostLaborAmount({
        account: labor.account,
        authorEmail: labor.authorEmail,
        viewerEmail: "other@example.com",
        viewerIsStoreOwner: false,
      }),
      true,
    );
    const redacted = redactProfitCostEntryForViewer(labor, {
      email: "other@example.com",
      isStoreOwner: false,
    });
    assert.equal(redacted.amount, 0);
    assert.equal(redacted.amountHidden, true);
    assert.equal(
      formatProfitCostEntryListAmountDisplay(redacted),
      PROFIT_COST_AMOUNT_MASKED_DISPLAY,
    );
    assert.equal(
      shouldMaskProfitPlLaborRelatedAmounts({
        viewerIsStoreOwner: false,
        hasLaborCostsInPeriod: true,
      }),
      true,
    );
    assert.equal(
      shouldMaskProfitPlLaborRelatedAmounts({
        viewerIsStoreOwner: true,
        hasLaborCostsInPeriod: true,
      }),
      false,
    );
  });

  it("resolves shared desk period against available month options", () => {
    const options = [
      { value: "2026-12" },
      { value: "2026-11" },
      { value: "2026-10" },
    ];
    assert.equal(
      resolveProfitDeskPeriodYm({
        sharedPeriodYm: "2026-11",
        monthOptions: options,
      }),
      "2026-11",
    );
    assert.equal(
      resolveProfitDeskPeriodYm({
        sharedPeriodYm: "2024-01",
        monthOptions: options,
        fallbackPeriodYm: "2026-10",
      }),
      "2026-10",
    );
  });

  it("maps shared YM to cost list month filter and parses month filters", () => {
    const options = [{ value: "2026-12" }, { value: "2026-11" }];
    assert.equal(
      profitCostListPeriodFilterFromSharedYm("2026-11", options),
      "month:2026-11",
    );
    assert.equal(
      profitCostListPeriodFilterFromSharedYm(null, options),
      null,
    );
    assert.equal(
      profitCostListPeriodFilterFromSharedYm("2024-01", options),
      null,
    );
    assert.equal(
      monthYmFromProfitCostListPeriodFilter("month:2026-11"),
      "2026-11",
    );
    assert.equal(monthYmFromProfitCostListPeriodFilter("from-3m"), null);
    assert.equal(monthYmFromProfitCostListPeriodFilter("from-1y"), null);
  });

  it("formats owner list amount summary as multiline left-oriented copy", () => {
    assert.equal(
      formatProfitCostListAmountSummary([
        { amount: 1_000_000, paymentCompleted: true },
        { amount: 250_000, paymentCompleted: false },
      ]),
      ["총합 ₩1,250,000", "완료: ₩1,000,000", "미결제: ₩250,000"].join("\n"),
    );
  });

  it("counts paid/total costs for store chip labels under period filter", () => {
    const now = new Date(2026, 2, 15);
    const rows = [
      {
        spaceId: "s1",
        appliedPeriod: "2026-03",
        paymentCompleted: true,
      },
      {
        spaceId: "s1",
        appliedPeriod: "2026-03",
        paymentCompleted: false,
      },
      {
        spaceId: "s1",
        appliedPeriod: "2025-12",
        paymentCompleted: true,
      },
      {
        spaceId: "s2",
        appliedPeriod: "2026-03",
        paymentCompleted: true,
      },
    ];
    assert.deepEqual(
      countProfitCostsPaidAndTotalForStorePeriod(
        rows,
        "s1",
        "month:2026-03",
        now,
      ),
      { paid: 1, total: 2 },
    );
    assert.equal(
      formatProfitCostStoreChipLabel("테스트매장", { paid: 1, total: 2 }),
      "테스트매장 (1/2)",
    );
    assert.equal(formatProfitCostStoreChipLabel("테스트매장", null), "테스트매장");
  });

  it("sorts the cost list by applied period, unpaid, then registration datetime", () => {
    const base = {
      spaceId: "s1",
      storeName: "매장",
      authorNickname: "사장님",
      authorEmail: "owner@example.com",
      amount: 1000,
      taxType: "비과세" as const,
      paymentMethod: "현금결제" as const,
      account: "식자재",
      businessRegistrationNumber: "",
      purchaseLink: "",
      purchaseOption: "",
    };
    const entries: ProfitCostEntry[] = [
      {
        ...base,
        id: "older-same-month",
        name: "가나다",
        stampedAt: "260301 09:00",
        appliedPeriod: "2026-03",
        paymentCompleted: true,
      },
      {
        ...base,
        id: "newer-applied",
        name: "하늘",
        stampedAt: "260101 08:00",
        appliedPeriod: "2026-04",
        paymentCompleted: true,
      },
      {
        ...base,
        id: "unpaid-later-name",
        name: "하늘",
        stampedAt: "260310 10:00",
        appliedPeriod: "2026-03",
        paymentCompleted: false,
        paymentMethod: "결제요청",
      },
      {
        ...base,
        id: "same-minute-later-name",
        name: "하늘",
        stampedAt: "260328 18:30",
        appliedPeriod: "2026-03",
        paymentCompleted: true,
      },
      {
        ...base,
        id: "newer-stamp-earlier-name",
        name: "가나다",
        stampedAt: "260328 18:30",
        appliedPeriod: "2026-03",
        paymentCompleted: true,
      },
      {
        ...base,
        id: "later-hour",
        name: "하늘",
        stampedAt: "260328 19:00",
        appliedPeriod: "2026-03",
        paymentCompleted: true,
      },
    ];

    assert.deepEqual(
      sortProfitCostEntriesForList(entries).map((entry) => entry.id),
      [
        "newer-applied",
        "unpaid-later-name",
        "later-hour",
        "newer-stamp-earlier-name",
        "same-minute-later-name",
        "older-same-month",
      ],
    );
  });
});
