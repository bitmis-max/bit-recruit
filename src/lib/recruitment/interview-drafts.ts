// Nháp đánh giá ở màn Phỏng vấn (điểm danh, kết quả, điểm, ghi chú) trước khi tự lưu. Hàm thuần để test được.

export type Saved = { status: string; result: string; score: number | null; comment: string | null };
/** Chỉ chứa những ô khác bản đã lưu. */
export type Draft = { status?: string; result?: string; score?: string; comment?: string };

/** Rỗng → null; nhận cả dấu phẩy ("8,5"); không phải số → NaN. */
const scoreOf = (text: string) => text.trim() === "" ? null : Number(text.replace(",", "."));
const commentOf = (text: string | null) => text?.trim() || null;

/**
 * Gộp `change` vào nháp. Chấm kết quả khác "pending" tức là người đó có đến, nên tự đặt "attended" nếu chưa điểm danh.
 * Ô nào bằng bản đã lưu thì bỏ. Không còn gì → null.
 */
export function mergeDraft(saved: Saved, draft: Draft | undefined, change: Draft): Draft | null {
  const next: Draft = { ...draft, ...change };
  if (change.result && change.result !== "pending" && saved.status === "scheduled" && next.status === undefined) next.status = "attended";
  if (next.status === undefined || next.status === saved.status) delete next.status;
  if (next.result === undefined || next.result === saved.result) delete next.result;
  if (next.score === undefined || scoreOf(next.score) === saved.score) delete next.score;
  // So theo chữ sẽ được lưu: chỉ khác khoảng trắng thừa thì coi như đã lưu, nếu không sẽ lưu đi lưu lại mãi.
  if (next.comment === undefined || commentOf(next.comment) === commentOf(saved.comment)) delete next.comment;
  return Object.keys(next).length ? next : null;
}

/** Giá trị gửi DB. Điểm không phải số, < 0 hoặc > 99.99 (giới hạn của cột) → null: không lưu gì cả. */
export function draftValues(draft: Draft): Partial<Saved> | null {
  const values: Partial<Saved> = {};
  if (draft.status !== undefined) values.status = draft.status;
  if (draft.result !== undefined) values.result = draft.result;
  if (draft.comment !== undefined) values.comment = commentOf(draft.comment);
  if (draft.score !== undefined) {
    const score = scoreOf(draft.score);
    if (score !== null && !(score >= 0 && score <= 99.99)) return null;
    values.score = score;
  }
  return values;
}
