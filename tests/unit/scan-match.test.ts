import { test } from "node:test";
import assert from "node:assert/strict";
import { maybeSamePost, mergeScans, sameScanPost, suggestMembers } from "../../src/lib/facebook/scan-match.ts";

const scan = (source: string, items: [string, string, number[] | null][]) => ({ source, scannedAt: "2026-12-30T00:00:00Z", items: items.map(([key, name, sig]) => ({ key, name, sig })) });

test("sameScanPost: chỉ nhận khi cả hai có cùng id bài", () => {
  assert.equal(sameScanPost("https://facebook.com/bitclb/posts/1234567890", "https://www.facebook.com/permalink.php?story_fbid=1234567890&id=5"), true);
  assert.equal(sameScanPost("https://facebook.com/", "https://facebook.com/"), false);
  assert.equal(sameScanPost("https://facebook.com/bitclb", "https://facebook.com/bitclb"), false);
});

test("maybeSamePost: hai id khác nhau thì không cho gộp", () => {
  const [a, b] = ["https://facebook.com/bitclb/posts/1234567890", "https://facebook.com/bitclb/posts/9876543210"];
  assert.equal(maybeSamePost(a, b), false);
  assert.equal(maybeSamePost(a, "https://facebook.com/"), true);
  assert.equal(maybeSamePost("https://facebook.com/", "https://facebook.com/"), true);
});

test("mergeScans: mỗi người một dòng, không mất tên hoặc ảnh đã đọc được", () => {
  const merged = mergeScans(scan("a", [["u:lan.anh", "Lan Anh", [1]], ["u:minh.tu", "", null]]), scan("b", [["u:lan.anh", "", null], ["u:minh.tu", "Minh Tú", [2]], ["u:hoang.ha", "Hà", null]]));
  assert.equal(merged.source, "b");
  const post = "https://facebook.com/bitclb/posts/1234567890";
  assert.equal(mergeScans(scan(post, []), scan("https://facebook.com/", [])).source, post);
  assert.deepEqual(merged.items, [{ key: "u:lan.anh", name: "Lan Anh", sig: [1] }, { key: "u:minh.tu", name: "Minh Tú", sig: [2] }, { key: "u:hoang.ha", name: "Hà", sig: null }]);
});

test("suggestMembers: khớp không dấu, đảo thứ tự; trùng tên thì không đoán", () => {
  const result = suggestMembers(
    [{ key: "u:a", name: "Minh Anh Nguyen" }, { key: "u:b", name: "Đỗ Văn Đức" }, { key: "u:c", name: "Trần Hà" }, { key: "u:d", name: "Tran Ha" }, { key: "u:e", name: "Linh" }, { key: "u:f", name: "" }],
    [{ id: "1", full_name: "Nguyễn Minh Anh" }, { id: "2", full_name: "Do Van Duc" }, { id: "3", full_name: "Trần Hà" }, { id: "4", full_name: "Linh" }, { id: "5", full_name: "" }],
  );
  assert.deepEqual([...result], [["u:a", "1"], ["u:b", "2"]]);
  assert.equal(suggestMembers([{ key: "u:a", name: "Lê An" }], [{ id: "1", full_name: "Lê An" }, { id: "2", full_name: "Lê Ân" }]).size, 0);
});
