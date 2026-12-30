import { test } from "node:test";
import assert from "node:assert/strict";
import { draftKey, keepKnown, readDraft } from "../../src/lib/recruitment/apply-draft.ts";

const now = Date.parse("2026-12-30T09:00:00+07:00");
const WEEK = 7 * 24 * 60 * 60 * 1000;
const raw = (savedAt: unknown, values: unknown = { q1: "Nguyễn Văn Á" }) => JSON.stringify({ savedAt, values });

test("draftKey: mỗi vị trí một khóa", () => {
  assert.equal(draftKey("p1"), "bit:don:p1");
  assert.notEqual(draftKey("p1"), draftKey("p2"));
});

test("readDraft: đọc lại đúng những gì đã lưu", () => {
  const values = { q1: "Nguyễn Văn Á", q2: ["A", "__other__"], q3: "", q4: [] };
  const read = readDraft(raw(now - 1000, values), now);
  assert.equal(read?.savedAt, now - 1000);
  assert.deepEqual(read?.values, values);
});

test("readDraft: chưa có, hỏng hoặc sai dạng thì null, không ném lỗi", () => {
  for (const value of [null, "", "{", "khong-phai-json", "null", "true", "123", '"chữ"', "[]", "{}"]) assert.equal(readDraft(value, now), null, String(value));
  for (const savedAt of [undefined, null, String(now), {}, true]) assert.equal(readDraft(raw(savedAt), now), null, `savedAt ${savedAt}`);
  for (const values of [null, "chữ", 5, ["a"]]) assert.equal(readDraft(raw(now, values), now), null, `values ${JSON.stringify(values)}`);
  assert.equal(readDraft(JSON.stringify({ savedAt: now }), now), null);
});

test("readDraft: đúng 7 ngày còn dùng, quá 7 ngày thì bỏ", () => {
  assert.ok(readDraft(raw(now), now));
  assert.ok(readDraft(raw(now - WEEK), now));
  assert.equal(readDraft(raw(now - WEEK - 1), now), null);
  assert.equal(readDraft(raw(0), now), null);
});

test("readDraft: đồng hồ máy bị chỉnh lùi (savedAt ở tương lai) không làm mất đơn đang điền", () => {
  assert.ok(readDraft(raw(now + 60_000), now));
});

test("keepKnown: bỏ câu không còn trong biểu mẫu, giữ nguyên kiểu dữ liệu", () => {
  const values = Object.freeze({ q1: "chữ", q2: Object.freeze(["A", "B"]), q3: 5, q4: "", q5: [], cu: "câu đã xóa" });
  assert.deepEqual(keepKnown(values, ["q1", "q2", "q3", "q4", "q5"]), { q1: "chữ", q2: ["A", "B"], q3: 5, q4: "", q5: [] });
  assert.deepEqual(Object.keys(values).length, 6);
});

test("keepKnown: không thêm câu chưa trả lời", () => {
  assert.deepEqual(keepKnown({ q1: "a" }, ["q1", "q2"]), { q1: "a" });
  assert.deepEqual(keepKnown({ q1: "a" }, []), {});
  assert.deepEqual(keepKnown({}, ["q1"]), {});
});
