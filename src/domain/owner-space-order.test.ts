import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyOwnerSpaceOrder,
  moveOwnerSpaceOrderItem,
  normalizeOwnerSpaceOrderPayload,
} from "./owner-space-order.ts";

describe("owner-space-order helpers", () => {
  it("applies known ids first and appends leftovers in original order", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    assert.deepEqual(
      applyOwnerSpaceOrder(items, ["c", "a"]).map((row) => row.id),
      ["c", "a", "b"],
    );
  });

  it("moves items up and down without mutating source", () => {
    const items = ["a", "b", "c"];
    assert.deepEqual(moveOwnerSpaceOrderItem(items, 2, 0), ["c", "a", "b"]);
    assert.deepEqual(moveOwnerSpaceOrderItem(items, 0, 1), ["b", "a", "c"]);
    assert.deepEqual(items, ["a", "b", "c"]);
  });

  it("accepts only full permutations of owned space ids", () => {
    const owned = ["s1", "s2", "s3"];
    assert.deepEqual(normalizeOwnerSpaceOrderPayload(["s3", "s1", "s2"], owned), [
      "s3",
      "s1",
      "s2",
    ]);
    assert.equal(normalizeOwnerSpaceOrderPayload(["s1", "s2"], owned), null);
    assert.equal(
      normalizeOwnerSpaceOrderPayload(["s1", "s2", "s2"], owned),
      null,
    );
    assert.equal(
      normalizeOwnerSpaceOrderPayload(["s1", "s2", "x"], owned),
      null,
    );
  });
});
