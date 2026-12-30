import { test } from "node:test";
import assert from "node:assert/strict";
import { draftValues, mergeDraft, type Draft, type Saved } from "../../src/lib/recruitment/interview-drafts.ts";

// Đóng băng mọi đầu vào: hàm nào sửa tại chỗ sẽ ném lỗi ngay.
const saved = (change: Partial<Saved> = {}): Saved => Object.freeze({ status: "scheduled", result: "pending", score: null, comment: null, ...change });
const draft = (value: Draft): Draft => Object.freeze({ ...value });

test("mergeDraft: gộp ô mới vào nháp đang có, ô sau thắng ô trước", () => {
  assert.deepEqual(mergeDraft(saved(), undefined, draft({ score: "7" })), { score: "7" });
  assert.deepEqual(mergeDraft(saved(), draft({ score: "7" }), draft({ comment: "Nói tốt" })), { score: "7", comment: "Nói tốt" });
  assert.deepEqual(mergeDraft(saved(), draft({ score: "7", comment: "a" }), draft({ score: "7.5" })), { score: "7.5", comment: "a" });
});

test("mergeDraft: chấm kết quả thì tự đặt đã đến", () => {
  for (const result of ["pass", "fail", "consider"]) assert.deepEqual(mergeDraft(saved(), undefined, draft({ result })), { result, status: "attended" });
  assert.deepEqual(mergeDraft(saved(), draft({ comment: "a" }), draft({ result: "pass" })), { comment: "a", result: "pass", status: "attended" });
});

test("mergeDraft: không tự đặt đã đến khi không đúng điều kiện", () => {
  // Nháp đã đổi tham dự, kể cả đổi cùng lúc với kết quả.
  assert.deepEqual(mergeDraft(saved(), draft({ status: "absent" }), draft({ result: "fail" })), { status: "absent", result: "fail" });
  assert.deepEqual(mergeDraft(saved(), undefined, draft({ status: "absent", result: "fail" })), { status: "absent", result: "fail" });
  // Dòng không còn "Đã xếp".
  for (const status of ["attended", "absent", "rescheduled"]) assert.deepEqual(mergeDraft(saved({ status }), undefined, draft({ result: "pass" })), { result: "pass" });
  // Trả kết quả về "Chờ", hoặc chỉ sửa điểm và ghi chú.
  assert.deepEqual(mergeDraft(saved({ result: "pass" }), undefined, draft({ result: "pending" })), { result: "pending" });
  assert.deepEqual(mergeDraft(saved(), undefined, draft({ score: "9", comment: "a" })), { score: "9", comment: "a" });
});

test("mergeDraft: người chấm đặt lại Đã xếp thì tính lại nháp không ghi đè", () => {
  const graded = mergeDraft(saved(), undefined, draft({ result: "pass" }))!;
  const reset = mergeDraft(saved(), graded, draft({ status: "scheduled" }))!;
  assert.deepEqual(reset, { result: "pass" });
  assert.deepEqual(mergeDraft(saved(), reset, {}), { result: "pass" });
});

test("mergeDraft: ô bằng bản đã lưu thì bỏ, còn lại giữ", () => {
  const row = saved({ status: "attended", result: "pass", score: 8, comment: "Nói tốt" });
  for (const same of [{ status: "attended" }, { result: "pass" }, { score: "8" }, { score: "8.0" }, { score: "8.00" }, { comment: "Nói tốt" }]) {
    assert.equal(mergeDraft(row, undefined, draft(same)), null, JSON.stringify(same));
    assert.deepEqual(mergeDraft(row, draft({ status: "absent" }), draft({ ...same, status: "absent" })), { status: "absent" });
  }
  assert.equal(mergeDraft(row, draft({ score: "9" }), draft({ score: "8.0" })), null);
  assert.equal(mergeDraft(saved(), draft({ score: "9", comment: "a" }), draft({ score: "", comment: "" })), null);
});

test("điểm gõ dấu phẩy kiểu Việt Nam vẫn đúng", () => {
  assert.deepEqual(draftValues(draft({ score: "8,5" })), { score: 8.5 });
  assert.equal(draftValues(draft({ score: "99,991" })), null);
  assert.equal(mergeDraft(saved({ score: 8 }), undefined, draft({ score: "8,0" })), null);
  assert.deepEqual(mergeDraft(saved({ score: 8 }), undefined, draft({ score: "8,5" })), { score: "8,5" });
  assert.equal(mergeDraft(saved({ score: 8.5 }), draft({ score: "8,5" }), {}), null);
});

test("mergeDraft: 0 điểm khác với chưa chấm", () => {
  assert.deepEqual(mergeDraft(saved(), undefined, draft({ score: "0" })), { score: "0" });
  assert.deepEqual(mergeDraft(saved({ score: 0 }), undefined, draft({ score: "" })), { score: "" });
  assert.equal(mergeDraft(saved({ score: 0 }), undefined, draft({ score: "0.0" })), null);
  assert.deepEqual(mergeDraft(saved({ comment: "a" }), undefined, draft({ comment: "" })), { comment: "" });
});

test("mergeDraft: điểm gõ sai vẫn nằm trong nháp để người chấm sửa", () => {
  assert.deepEqual(mergeDraft(saved(), undefined, draft({ score: "abc" })), { score: "abc" });
  assert.deepEqual(mergeDraft(saved({ score: 8 }), undefined, draft({ score: "100" })), { score: "100" });
});

test("mergeDraft: nháp rỗng thành null, tính lại không đổi gì vẫn ra cùng nháp", () => {
  assert.equal(mergeDraft(saved(), undefined, {}), null);
  assert.equal(mergeDraft(saved(), {}, {}), null);
  assert.equal(mergeDraft(saved(), draft({ status: "absent" }), draft({ status: "scheduled" })), null);
  assert.deepEqual(mergeDraft(saved(), draft({ score: "7" }), {}), { score: "7" });
});

test("lưu xong rồi tính lại thì hết nháp, phần gõ thêm lúc chờ thì còn", () => {
  const save = (row: Saved, value: Draft) => saved({ ...row, ...draftValues(value) });
  // Khoảng trắng thừa bị cắt khi lưu; nếu còn sót trong nháp thì màn hình báo "chưa lưu" mãi.
  for (const value of [{ result: "pass", status: "attended" }, { score: "8.50" }, { score: " " }, { comment: "Nói tốt " }, { comment: "\n" }, { status: "absent", score: "0", comment: "a\nb" }]) {
    const sent = draft(value);
    assert.equal(mergeDraft(save(saved(), sent), sent, {}), null, JSON.stringify(value));
  }
  assert.deepEqual(mergeDraft(save(saved(), { score: "8" }), draft({ score: "8", comment: "mới gõ" }), {}), { comment: "mới gõ" });
});

test("draftValues: chỉ gửi ô có trong nháp, đúng kiểu", () => {
  assert.deepEqual(draftValues(draft({ status: "attended", result: "pass" })), { status: "attended", result: "pass" });
  assert.deepEqual(draftValues(draft({ score: "8.5", comment: "  Nói tốt\nhơi run  " })), { score: 8.5, comment: "Nói tốt\nhơi run" });
  assert.deepEqual(draftValues(draft({ score: "", comment: "" })), { score: null, comment: null });
  assert.deepEqual(draftValues(draft({ score: "   ", comment: " \n " })), { score: null, comment: null });
});

test("draftValues: điểm sai thì không lưu gì", () => {
  for (const score of ["0", "0.01", "99.99", " 8 "]) assert.deepEqual(draftValues(draft({ score })), { score: Number(score) }, score);
  for (const score of ["abc", "-1", "-0.01", "100", "99.991", "8 5", "NaN", "Infinity"]) {
    assert.equal(draftValues(draft({ score })), null, score);
    assert.equal(draftValues(draft({ result: "pass", score })), null, `${score} kèm kết quả`);
  }
});
