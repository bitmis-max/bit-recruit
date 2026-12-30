import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSearchText } from "../../src/lib/recruitment/search.ts";

test("normalizeSearchText: gõ không dấu vẫn khớp, kể cả chữ đ", () => {
  assert.equal(normalizeSearchText(" Đỗ Văn Đức "), "do van duc");
  assert.equal(normalizeSearchText(null), "");
});
