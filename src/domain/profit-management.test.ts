import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  entryMatchesProfitCostListPeriodFilter,
  formatProfitCostAmountDisplay,
  formatProfitCostAppliedYyMm,
  isProfitCostEntryOwnedByEmail,
  isValidOptionalPurchaseLink,
  nextProfitSelectedSpaceId,
  normalizeProfitCostNameForStorage,
  resolveProfitSelectedSpaceId,
} from "./profit-management.ts";

describe("profit-management pure helpers", () => {
  it("formats KRW amounts and applied periods consistently", () => {
    assert.equal(formatProfitCostAmountDisplay(0), "0");
    assert.equal(formatProfitCostAmountDisplay(1234567), "1,234,567");
    assert.equal(formatProfitCostAppliedYyMm("2026-03"), "26/03");
    assert.equal(formatProfitCostAppliedYyMm("2026-12"), "26/12");
  });

  it("normalizes cost names for storage", () => {
    assert.equal(normalizeProfitCostNameForStorage("  식자재   구매  "), "식자재구매");
  });

  it("validates optional purchase links safely", () => {
    assert.equal(isValidOptionalPurchaseLink(""), true);
    assert.equal(isValidOptionalPurchaseLink("https://example.com/item"), true);
    assert.equal(isValidOptionalPurchaseLink("http://example.com"), true);
    assert.equal(isValidOptionalPurchaseLink("javascript:alert(1)"), false);
    assert.equal(isValidOptionalPurchaseLink("not a url"), false);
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
});
