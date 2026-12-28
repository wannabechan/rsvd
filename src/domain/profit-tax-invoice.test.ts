import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProfitCostEntry } from "./profit-management.ts";
import {
  analyzeProfitCostEvidencePass1,
  assignHometaxEvidenceBatchSlots,
  detectHometaxEvidenceSlot,
  filterHometaxRecordsForAiAssist,
  formatHometaxEvidenceUnmatchedPrimaryLine,
  formatProfitEvidenceAnalysisSummary,
  formatProfitEvidenceStatusLabel,
  HOMETAX_EVIDENCE_MAX_BATCH_BYTES,
  HOMETAX_EVIDENCE_MAX_BATCH_FILES,
  isHometaxEvidenceBatchOverLimit,
  listProfitEvidenceBizRegFills,
  mergeProfitCostEvidenceAiMatches,
  parseHometaxEvidenceRows,
  sortProfitCostEntriesForEvidenceAnalysis,
  validateHometaxEvidenceRows,
  type HometaxEvidenceRecord,
} from "./profit-tax-invoice.ts";

function makeEntry(overrides: Partial<ProfitCostEntry> = {}): ProfitCostEntry {
  return {
    id: "cost-1",
    spaceId: "space-1",
    storeName: "테스트매장",
    stampedAt: "260315 10:00",
    authorNickname: "사장님",
    authorEmail: "owner@example.com",
    name: "식자재",
    amount: 110_000,
    taxType: "과세",
    paymentMethod: "현금결제",
    account: "식자재비",
    appliedPeriod: "2026-03",
    businessRegistrationNumber: "1234567890",
    purchaseLink: "",
    purchaseOption: "",
    paymentCompleted: true,
    ...overrides,
  };
}

describe("validateHometaxEvidenceRows", () => {
  const taxInvoiceRows = [
    ["전자세금계산서 매입 목록"],
    ["작성일자", "공급자사업자등록번호", "상호", "합계금액", "세액", "전자세금계산서분류"],
    ["2026-03-10", "123-45-67890", "테스트상사", "110,000", "10,000", "일반"],
  ];
  const invoiceRows = [
    ["전자계산서 매입 목록"],
    ["작성일자", "공급자사업자등록번호", "상호", "합계금액", "전자세금계산서분류"],
    ["2026-03-11", "222-33-44444", "면세농산", "50,000", "계산서"],
  ];
  const cashReceiptRows = [
    ["매입일시", "가맹점사업자번호", "가맹점명", "매입금액", "거래구분"],
    ["2026-03-12 14:20:00", "333-44-55555", "동네마트", "30,000", "승인거래"],
  ];

  it("accepts matching slot formats and rejects mismatched slots", () => {
    assert.equal(validateHometaxEvidenceRows(taxInvoiceRows, "taxInvoice"), true);
    assert.equal(validateHometaxEvidenceRows(taxInvoiceRows, "invoice"), false);
    assert.equal(validateHometaxEvidenceRows(taxInvoiceRows, "cashReceipt"), false);

    assert.equal(validateHometaxEvidenceRows(invoiceRows, "invoice"), true);
    assert.equal(validateHometaxEvidenceRows(invoiceRows, "taxInvoice"), false);
    assert.equal(validateHometaxEvidenceRows(invoiceRows, "cashReceipt"), false);

    assert.equal(validateHometaxEvidenceRows(cashReceiptRows, "cashReceipt"), true);
    assert.equal(validateHometaxEvidenceRows(cashReceiptRows, "taxInvoice"), false);
    assert.equal(validateHometaxEvidenceRows(cashReceiptRows, "invoice"), false);
  });

  it("detects a unique evidence slot from sheet headers", () => {
    assert.equal(detectHometaxEvidenceSlot(taxInvoiceRows), "taxInvoice");
    assert.equal(detectHometaxEvidenceSlot(invoiceRows), "invoice");
    assert.equal(detectHometaxEvidenceSlot(cashReceiptRows), "cashReceipt");
    assert.equal(detectHometaxEvidenceSlot([[" unrelated "]]), null);
  });
});

describe("assignHometaxEvidenceBatchSlots", () => {
  it("assigns unique kinds and rejects duplicate kinds", () => {
    assert.deepEqual(
      assignHometaxEvidenceBatchSlots([
        "taxInvoice",
        "invoice",
        "cashReceipt",
      ]),
      {
        assignments: {
          taxInvoice: 0,
          invoice: 1,
          cashReceipt: 2,
        },
        duplicateSlots: [],
        unmatchedIndices: [],
      },
    );

    assert.deepEqual(
      assignHometaxEvidenceBatchSlots([
        "taxInvoice",
        "taxInvoice",
        "invoice",
        null,
      ]),
      {
        assignments: { invoice: 2 },
        duplicateSlots: ["taxInvoice"],
        unmatchedIndices: [3],
      },
    );
  });

  it("flags over-limit multi-select batches", () => {
    assert.equal(
      isHometaxEvidenceBatchOverLimit({
        fileCount: HOMETAX_EVIDENCE_MAX_BATCH_FILES,
        totalBytes: HOMETAX_EVIDENCE_MAX_BATCH_BYTES,
      }),
      false,
    );
    assert.equal(
      isHometaxEvidenceBatchOverLimit({
        fileCount: HOMETAX_EVIDENCE_MAX_BATCH_FILES + 1,
        totalBytes: 1,
      }),
      true,
    );
    assert.equal(
      isHometaxEvidenceBatchOverLimit({
        fileCount: 1,
        totalBytes: HOMETAX_EVIDENCE_MAX_BATCH_BYTES + 1,
      }),
      true,
    );
  });
});

describe("parseHometaxEvidenceRows", () => {
  it("parses normalized YYYY-MM, digits-only bizreg, integer amount, and vendorName", () => {
    const rows = [
      ["제목"],
      ["작성일자", "공급자사업자등록번호", "상호", "합계금액", "세액"],
      ["2026-03-15", "123-45-67890", "테스트상사", "110,000", "10,000"],
      ["합계", "", "", "110,000", "10,000"],
    ];
    const parsed = parseHometaxEvidenceRows(rows, "taxInvoice");
    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0], {
      id: "taxInvoice:2",
      kind: "taxInvoice",
      appliedPeriod: "2026-03",
      businessRegistrationNumber: "1234567890",
      amount: 110_000,
      vendorName: "테스트상사",
    });
  });
});

describe("analyzeProfitCostEvidencePass1", () => {
  it("handles card, 1:1 match, tax mismatch, monthly sum, and no-bizreg high-confidence match", () => {
    const entries: ProfitCostEntry[] = [
      makeEntry({ id: "card-1", paymentMethod: "카드결제", amount: 20_000 }),
      makeEntry({
        id: "tax-1",
        amount: 110_000,
        taxType: "과세",
        businessRegistrationNumber: "1111111111",
      }),
      makeEntry({
        id: "mismatch-1",
        amount: 50_000,
        taxType: "과세",
        businessRegistrationNumber: "2222222222",
      }),
      makeEntry({
        id: "sum-1",
        amount: 30_000,
        taxType: "과세",
        businessRegistrationNumber: "3333333333",
      }),
      makeEntry({
        id: "sum-2",
        amount: 70_000,
        taxType: "과세",
        businessRegistrationNumber: "3333333333",
      }),
      makeEntry({
        id: "nobiz-1",
        name: "동네마트 장보기",
        amount: 45_000,
        taxType: "과세",
        businessRegistrationNumber: "",
      }),
      makeEntry({
        id: "missing-1",
        amount: 99_000,
        businessRegistrationNumber: "9999999999",
      }),
    ];

    const records: HometaxEvidenceRecord[] = [
      {
        id: "taxInvoice:1",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "1111111111",
        amount: 110_000,
        vendorName: "거래처A",
      },
      {
        id: "invoice:1",
        kind: "invoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "2222222222",
        amount: 50_000,
        vendorName: "거래처B",
      },
      {
        id: "taxInvoice:2",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "3333333333",
        amount: 100_000,
        vendorName: "거래처C",
      },
      {
        id: "cashReceipt:1",
        kind: "cashReceipt",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "4444444444",
        amount: 45_000,
        vendorName: "동네마트",
      },
    ];

    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    assert.equal(pass1.result.byEntryId["card-1"]?.label, "카드결제 건");
    assert.equal(pass1.result.byEntryId["tax-1"]?.label, "세금계산서 발행");
    assert.equal(
      pass1.result.byEntryId["mismatch-1"]?.label,
      "계산서 확인 (과세/비과세 불일치)",
    );
    assert.equal(pass1.result.byEntryId["sum-1"]?.label, "세금계산서 발행");
    assert.equal(pass1.result.byEntryId["sum-2"]?.label, "세금계산서 발행");
    assert.equal(pass1.result.byEntryId["sum-1"]?.splitMatched, true);
    assert.equal(pass1.result.byEntryId["sum-2"]?.splitMatched, true);
    assert.equal(
      formatProfitEvidenceStatusLabel(pass1.result.byEntryId["sum-1"]!),
      "세금계산서 발행 · 분할매칭",
    );
    assert.equal(pass1.result.byEntryId["tax-1"]?.splitMatched, false);
    assert.equal(pass1.result.byEntryId["nobiz-1"]?.label, "매입지출증빙 발행");
    assert.equal(pass1.result.byEntryId["missing-1"]?.label, "증빙 누락");
    assert.equal(
      formatProfitEvidenceAnalysisSummary(pass1.result),
      "비용 7건 분석 : 분석 6건, 실패 1건",
    );
    assert.equal(pass1.unmatchedEntries.length, 1);
    assert.equal(pass1.unusedRecords.length, 0);
    assert.equal(pass1.result.unusedRecords.length, 0);

    const sortedIds = sortProfitCostEntriesForEvidenceAnalysis(
      entries,
      pass1.result.byEntryId,
    ).map((entry) => entry.id);
    assert.deepEqual(sortedIds, [
      "missing-1",
      "tax-1",
      "sum-1",
      "sum-2",
      "mismatch-1",
      "nobiz-1",
      "card-1",
    ]);
  });

  it("allows Pass 1 amount matches within ±100 KRW", () => {
    const record: HometaxEvidenceRecord = {
      id: "taxInvoice:narae",
      kind: "taxInvoice",
      appliedPeriod: "2026-03",
      businessRegistrationNumber: "1410315197",
      amount: 1_075_189,
      vendorName: "나래유통",
    };

    const withBiz = analyzeProfitCostEvidencePass1(
      [
        makeEntry({
          id: "tol-biz",
          amount: 1_075_239,
          taxType: "과세",
          businessRegistrationNumber: "1410315197",
        }),
      ],
      [record],
    );
    assert.equal(withBiz.result.byEntryId["tol-biz"]?.label, "세금계산서 발행");

    const withoutBiz = analyzeProfitCostEvidencePass1(
      [
        makeEntry({
          id: "tol-nobiz",
          name: "나래유통",
          amount: 1_075_239,
          taxType: "과세",
          businessRegistrationNumber: "",
        }),
      ],
      [record],
    );
    assert.equal(
      withoutBiz.result.byEntryId["tol-nobiz"]?.label,
      "세금계산서 발행",
    );

    const overTolerance = analyzeProfitCostEvidencePass1(
      [
        makeEntry({
          id: "tol-over",
          amount: 1_075_500,
          taxType: "과세",
          businessRegistrationNumber: "1410315197",
        }),
      ],
      [record],
    );
    assert.equal(
      overTolerance.result.byEntryId["tol-over"]?.label,
      "증빙 누락",
    );
  });

  it("matches one cost to multiple evidence records (reverse split)", () => {
    const entries: ProfitCostEntry[] = [
      makeEntry({
        id: "rev-1",
        amount: 100_000,
        taxType: "과세",
        businessRegistrationNumber: "1410315197",
        name: "나래유통",
      }),
    ];
    const records: HometaxEvidenceRecord[] = [
      {
        id: "taxInvoice:a",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "1410315197",
        amount: 40_000,
        vendorName: "나래유통",
      },
      {
        id: "taxInvoice:b",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "1410315197",
        amount: 60_050,
        vendorName: "나래유통",
      },
    ];
    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    assert.equal(pass1.result.byEntryId["rev-1"]?.label, "세금계산서 발행");
    assert.equal(pass1.result.byEntryId["rev-1"]?.splitMatched, true);
    assert.equal(
      formatProfitEvidenceStatusLabel(pass1.result.byEntryId["rev-1"]!),
      "세금계산서 발행 · 분할매칭",
    );
    assert.equal(pass1.unusedRecords.length, 0);
  });

  it("matches no-bizreg reverse split by vendor name + unique subset sum", () => {
    const entries: ProfitCostEntry[] = [
      makeEntry({
        id: "earth-1",
        name: "얼스와인",
        amount: 1_438_250,
        taxType: "과세",
        businessRegistrationNumber: "",
        paymentMethod: "결제요청",
        paymentCompleted: false,
      }),
    ];
    const records: HometaxEvidenceRecord[] = [
      {
        id: "taxInvoice:e1",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "7518702581",
        amount: 442_035,
        vendorName: "주식회사 얼스와인",
      },
      {
        id: "taxInvoice:e2",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "7518702581",
        amount: 996_215,
        vendorName: "주식회사 얼스와인",
      },
    ];
    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    assert.equal(pass1.result.byEntryId["earth-1"]?.splitMatched, true);
    assert.equal(
      pass1.result.byEntryId["earth-1"]?.suggestedBusinessRegistrationNumber,
      "7518702581",
    );
    assert.deepEqual(
      listProfitEvidenceBizRegFills(entries, pass1.result).map((row) => ({
        id: row.entryId,
        biz: row.businessRegistrationNumber,
      })),
      [{ id: "earth-1", biz: "7518702581" }],
    );
  });

  it("excludes 해당없음 from evidence matching as passed notApplicable", () => {
    const entries: ProfitCostEntry[] = [
      makeEntry({
        id: "na-1",
        taxType: "해당없음",
        amount: 80_000,
        businessRegistrationNumber: "1111111111",
      }),
      makeEntry({
        id: "missing-1",
        amount: 99_000,
        businessRegistrationNumber: "9999999999",
      }),
    ];
    const records: HometaxEvidenceRecord[] = [
      {
        id: "taxInvoice:1",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "1111111111",
        amount: 80_000,
        vendorName: "거래처A",
      },
    ];
    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    assert.equal(pass1.result.byEntryId["na-1"]?.status, "notApplicable");
    assert.equal(pass1.result.byEntryId["na-1"]?.passed, true);
    assert.equal(pass1.result.byEntryId["missing-1"]?.status, "missing");
    assert.equal(pass1.unusedRecords.length, 1);
    assert.deepEqual(
      pass1.unmatchedEntries.map((e) => e.id),
      ["missing-1"],
    );
  });
});

describe("filterHometaxRecordsForAiAssist & mergeProfitCostEvidenceAiMatches", () => {
  it("filters records to targetPeriod +/- 1 month and merges validated AI matches", () => {
    const entries = [
      makeEntry({
        id: "e1",
        name: "쿠팡 로켓배송",
        amount: 33_000,
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "",
      }),
    ];
    const records: HometaxEvidenceRecord[] = [
      {
        id: "r-old",
        kind: "taxInvoice",
        appliedPeriod: "2026-01",
        businessRegistrationNumber: "5555555555",
        amount: 33_000,
        vendorName: "쿠팡(주)",
      },
      {
        id: "r-near",
        kind: "taxInvoice",
        appliedPeriod: "2026-04",
        businessRegistrationNumber: "5555555555",
        amount: 33_000,
        vendorName: "쿠팡풀필먼트서비스",
      },
    ];

    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    assert.equal(pass1.result.failedCount, 1);

    const candidates = filterHometaxRecordsForAiAssist(
      pass1.unusedRecords,
      pass1.unmatchedEntries,
      "2026-03",
    );
    assert.deepEqual(
      candidates.map((r) => r.id),
      ["r-near"],
    );

    const merged = mergeProfitCostEvidenceAiMatches(pass1, [
      { entryId: "e1", recordId: "r-near", confidence: 0.95 },
    ]);
    assert.equal(merged.passedCount, 1);
    assert.equal(merged.failedCount, 0);
    assert.equal(merged.byEntryId["e1"]?.label, "세금계산서 발행");
    assert.equal(merged.byEntryId["e1"]?.splitMatched, false);
    assert.deepEqual(
      merged.unusedRecords.map((rec) => rec.id),
      ["r-old"],
    );
  });

  it("accepts AI split matches within ±100 KRW on the same appliedPeriod", () => {
    const entries = [
      makeEntry({
        id: "s1",
        amount: 40_000,
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "",
        name: "거래처D-1",
      }),
      makeEntry({
        id: "s2",
        amount: 60_050,
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "",
        name: "거래처D-2",
      }),
    ];
    const records: HometaxEvidenceRecord[] = [
      {
        id: "r-split",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "6666666666",
        amount: 100_000,
        vendorName: "거래처D",
      },
    ];
    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    assert.equal(pass1.result.failedCount, 2);

    const merged = mergeProfitCostEvidenceAiMatches(pass1, [
      { entryId: "s1", recordId: "r-split", confidence: 0.9 },
      { entryId: "s2", recordId: "r-split", confidence: 0.9 },
    ]);
    assert.equal(merged.passedCount, 2);
    assert.equal(merged.byEntryId["s1"]?.splitMatched, true);
    assert.equal(merged.byEntryId["s2"]?.splitMatched, true);
    assert.equal(merged.unusedRecords.length, 0);
  });

  it("accepts AI reverse split (one cost ↔ multiple evidence) within ±100 KRW", () => {
    const entries = [
      makeEntry({
        id: "rev",
        amount: 100_000,
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "",
        // Name intentionally unrelated so Pass 1 no-bizreg reverse split skips.
        name: "기타매입",
      }),
    ];
    const records: HometaxEvidenceRecord[] = [
      {
        id: "r1",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "7777777777",
        amount: 40_000,
        vendorName: "거래처E",
      },
      {
        id: "r2",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "7777777777",
        amount: 60_050,
        vendorName: "거래처E",
      },
    ];
    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    assert.equal(pass1.result.failedCount, 1);

    const merged = mergeProfitCostEvidenceAiMatches(pass1, [
      { entryId: "rev", recordId: "r1", confidence: 0.9 },
      { entryId: "rev", recordId: "r2", confidence: 0.9 },
    ]);
    assert.equal(merged.passedCount, 1);
    assert.equal(merged.byEntryId["rev"]?.splitMatched, true);
    assert.equal(
      merged.byEntryId["rev"]?.suggestedBusinessRegistrationNumber,
      "7777777777",
    );
    assert.equal(merged.unusedRecords.length, 0);
  });

  it("rejects AI split matches when appliedPeriod differs", () => {
    const entries = [
      makeEntry({
        id: "s1",
        amount: 40_000,
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "",
      }),
      makeEntry({
        id: "s2",
        amount: 60_000,
        appliedPeriod: "2026-04",
        businessRegistrationNumber: "",
      }),
    ];
    const records: HometaxEvidenceRecord[] = [
      {
        id: "r-split",
        kind: "taxInvoice",
        appliedPeriod: "2026-03",
        businessRegistrationNumber: "6666666666",
        amount: 100_000,
        vendorName: "거래처D",
      },
    ];
    const pass1 = analyzeProfitCostEvidencePass1(entries, records);
    const merged = mergeProfitCostEvidenceAiMatches(pass1, [
      { entryId: "s1", recordId: "r-split", confidence: 0.9 },
      { entryId: "s2", recordId: "r-split", confidence: 0.9 },
    ]);
    assert.equal(merged.failedCount, 2);
    assert.equal(merged.unusedRecords.length, 1);
  });
});

describe("formatHometaxEvidenceUnmatchedPrimaryLine", () => {
  it("formats vendor, won amount, and kind label", () => {
    assert.equal(
      formatHometaxEvidenceUnmatchedPrimaryLine({
        vendorName: "테스트상사",
        amount: 110_000,
        kind: "taxInvoice",
      }),
      "테스트상사 ₩110,000 (세금계산서)",
    );
  });
});
