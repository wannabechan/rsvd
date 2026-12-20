import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildProfitCostRegisteredBulkPushPayload,
  buildProfitPaymentCompletedBulkPushPayload,
  buildProfitPaymentCompletedPushPayload,
  buildProfitPaymentRequestBulkPushPayload,
  buildProfitPaymentRequestPushPayload,
} from "./web-push.ts";

describe("buildProfitPaymentRequestPushPayload", () => {
  it("uses store-name title and staff detail body", () => {
    const payload = buildProfitPaymentRequestPushPayload({
      spaceName: "테스트매장",
      authorNickname: "김스태프",
      account: "식자재",
      amountLabel: "12,000",
      url: "/profile/profit",
      tag: "rsvd-profit-pay-s1",
      badgeCount: 3,
    });
    assert.equal(payload.title, "테스트매장 결제 요청");
    assert.equal(payload.body, "김스태프님이 식자재 12,000원 결제요청");
    assert.equal(payload.url, "/profile/profit");
    assert.equal(payload.badgeCount, 3);
  });
});

describe("buildProfitPaymentRequestBulkPushPayload", () => {
  it("summarizes unpaid bulk count and total", () => {
    const payload = buildProfitPaymentRequestBulkPushPayload({
      spaceName: "테스트매장",
      authorNickname: "김책임",
      unpaidCount: 3,
      totalAmountLabel: "45,000",
      url: "/profile/profit",
      tag: "rsvd-profit-pay-bulk-s1",
      badgeCount: 2,
    });
    assert.equal(payload.title, "테스트매장 결제 요청");
    assert.equal(
      payload.body,
      "김책임님이 결제요청 3건 (합계 45,000원) 등록",
    );
  });
});

describe("buildProfitPaymentCompletedPushPayload", () => {
  it("uses store-name title and supervisor paid detail body", () => {
    const payload = buildProfitPaymentCompletedPushPayload({
      spaceName: "테스트매장",
      authorNickname: "김책임",
      account: "식자재",
      amountLabel: "12,000",
      url: "/profile/profit",
      tag: "rsvd-profit-paid-s1",
      badgeCount: 3,
    });
    assert.equal(payload.title, "테스트매장 결제 완료");
    assert.equal(payload.body, "김책임님이 식자재 12,000원 결제완료");
    assert.equal(payload.url, "/profile/profit");
    assert.equal(payload.badgeCount, 3);
  });
});

describe("buildProfitPaymentCompletedBulkPushPayload", () => {
  it("summarizes paid bulk count and total", () => {
    const payload = buildProfitPaymentCompletedBulkPushPayload({
      spaceName: "테스트매장",
      authorNickname: "김책임",
      paidCount: 2,
      totalAmountLabel: "30,000",
      url: "/profile/profit",
      tag: "rsvd-profit-paid-bulk-s1",
      badgeCount: 2,
    });
    assert.equal(payload.title, "테스트매장 결제 완료");
    assert.equal(
      payload.body,
      "김책임님이 결제완료 2건 (합계 30,000원) 등록",
    );
  });
});

describe("buildProfitCostRegisteredBulkPushPayload", () => {
  it("summarizes mixed unpaid and paid bulk rows", () => {
    const payload = buildProfitCostRegisteredBulkPushPayload({
      spaceName: "테스트매장",
      authorNickname: "김책임",
      unpaidCount: 2,
      paidCount: 1,
      totalAmountLabel: "50,000",
      url: "/profile/profit",
      tag: "rsvd-profit-cost-bulk-s1",
      badgeCount: 4,
    });
    assert.equal(payload.title, "테스트매장 비용 등록");
    assert.equal(
      payload.body,
      "김책임님이 비용 3건 등록 (결제요청 2건, 결제완료 1건, 합계 50,000원)",
    );
  });
});
