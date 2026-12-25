import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { escapeGlobPattern } from "./glob-escape.ts";

describe("escapeGlobPattern", () => {
  it("escapes glob metacharacters in emails and ids", () => {
    assert.equal(escapeGlobPattern("user@example.com"), "user@example.com");
    assert.equal(escapeGlobPattern("*@evil.com"), "\\*@evil.com");
    assert.equal(escapeGlobPattern("a?b[c]\\d"), "a\\?b\\[c\\]\\\\d");
  });
});
