// Đơn đang điền dở, lưu trên máy của ứng viên (localStorage). Chỉ có hàm thuần để test được.

export type ApplyDraft = { savedAt: number; values: Record<string, unknown> };

const MAX_AGE = 7 * 24 * 3_600_000;

export function draftKey(positionId: string): string {
  return `bit:don:${positionId}`;
}

/** Bản nháp còn dùng được; null khi hỏng, sai dạng hoặc quá 7 ngày. */
export function readDraft(raw: string | null, now: number): ApplyDraft | null {
  if (!raw) return null;
  let draft: Partial<ApplyDraft> | null;
  try { draft = JSON.parse(raw); } catch { return null; }
  if (typeof draft?.savedAt !== "number" || !draft.values || typeof draft.values !== "object" || Array.isArray(draft.values)) return null;
  return now - draft.savedAt > MAX_AGE ? null : { savedAt: draft.savedAt, values: draft.values };
}

/** Bỏ câu trả lời của câu hỏi không còn trong biểu mẫu. */
export function keepKnown(values: Record<string, unknown>, questionIds: string[]): Record<string, unknown> {
  const known = new Set(questionIds);
  return Object.fromEntries(Object.entries(values).filter(([id]) => known.has(id)));
}
