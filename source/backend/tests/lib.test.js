import assert from "node:assert/strict";
import test from "node:test";
import { equal } from "../src/lib.js";

test("constant-time comparison handles UTF-8 byte lengths and non-string values", () => {
  assert.equal(equal("é", "é"), true);
  assert.equal(equal("é", "ê"), false);
  assert.equal(equal("é", "a"), false);
  assert.equal(equal("token", "longer"), false);
  assert.equal(equal(undefined, "token"), false);
});
