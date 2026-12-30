// Quy tắc hiển thị của quy trình tuyển (đơn → phỏng vấn). Chỉ có hàm thuần để test được.

export const statusLabel: Record<string, string> = { submitted: "Mới nộp", screening: "Đang xét", interview: "Phỏng vấn", passed: "Đạt", failed: "Không đạt", withdrawn: "Đã rút" };
export const resultLabel: Record<string, string> = { pending: "Chờ", pass: "Đạt", fail: "Không đạt", consider: "Cân nhắc" };
export const attendanceLabel: Record<string, string> = { scheduled: "Đã xếp", attended: "Đã đến", absent: "Vắng", rescheduled: "Đổi ca" };
export const STATUS_ORDER = Object.keys(statusLabel);

/** Bước tiếp theo bình thường của một đơn; null khi đơn đã ở bước cuối. */
export function nextStatus(status: string): string | null {
  return ({ submitted: "screening", screening: "interview", interview: "passed" } as Record<string, string>)[status] ?? null;
}

export function countByStatus(rows: { status: string }[]): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(STATUS_ORDER.map((status) => [status, 0]));
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
  return counts;
}

/** "05/01". Tự ghép vì `vi-VN` không kèm thứ thì ra "05-01". */
export function shortDate(value: string): string {
  const date = new Date(value);
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Câu trả lời dạng JSON (nhiều lựa chọn) hiện thành chữ thường, không hiện ngoặc vuông. */
export function formatAnswer(answer: { answer_text: string | null; answer_json: unknown }): string {
  if (answer.answer_text) return answer.answer_text;
  const value = answer.answer_json;
  if (value == null) return "—";
  if (typeof value === "string") return value || "—";
  if (Array.isArray(value)) return value.map((item) => typeof item === "string" ? item : JSON.stringify(item)).join(", ") || "—";
  return JSON.stringify(value);
}

// ---------------------------------------------------------------------------
// Phỏng vấn
// ---------------------------------------------------------------------------
type SessionTime = { id: string; start_time: string; end_time: string };
type Seat = { session_id: string; application_id: string; status: string; result: string };

const AVAILABILITY_QUESTION = "thời gian có thể tham gia phỏng vấn";
export const isAvailabilityQuestion = (text: string) => text.trim().toLocaleLowerCase("vi") === AVAILABILITY_QUESTION;

/** Ca mà ứng viên đã chọn khi nộp đơn (id ca nằm trong answer_json). */
export function preferredSessionId(rows: { question_text: string; answer_json: unknown }[] | undefined): string | null {
  let value = rows?.find((row) => isAvailabilityQuestion(row.question_text))?.answer_json;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return Array.isArray(value) && typeof value[0] === "string" ? value[0] : null;
}

/** Số chỗ đã dùng, đếm giống trigger sức chứa trong DB: vắng và đổi ca không chiếm chỗ. */
export function usedSeats(rows: { status: string }[]): number {
  return rows.filter((row) => row.status === "scheduled" || row.status === "attended").length;
}

export type PublicSession = { id: string; start_time: string; end_time: string; location: string | null };

/** Ca còn chỗ để ứng viên chọn khi nộp đơn. Bỏ sức chứa và danh sách xếp ca trước khi ra trang công khai. */
export function choosableSessions(rows: (PublicSession & { capacity: number | null; interview_assignments: { status: string }[] })[]): PublicSession[] {
  return rows
    .filter((row) => row.capacity === null || usedSeats(row.interview_assignments) < row.capacity)
    .map(({ id, start_time, end_time, location }) => ({ id, start_time, end_time, location }));
}

/** Nhóm theo ngày: ca sắp tới trước (gần nhất lên đầu), ca đã qua xuống dưới (mới nhất trước). */
export function groupSessionsByDay<T extends SessionTime>(sessions: T[], now: number): { key: string; past: boolean; sessions: T[] }[] {
  const time = (value: string) => Date.parse(value);
  const isPast = (session: T) => time(session.end_time) < now;
  const upcoming = sessions.filter((session) => !isPast(session)).sort((a, b) => time(a.start_time) - time(b.start_time));
  const past = sessions.filter(isPast).sort((a, b) => time(b.start_time) - time(a.start_time));
  const groups: { key: string; past: boolean; sessions: T[] }[] = [];
  for (const session of [...upcoming, ...past]) {
    const done = isPast(session);
    const key = `${new Date(session.start_time).toDateString()}${done ? "-past" : ""}`;
    const group = groups.find((item) => item.key === key);
    if (group) group.sessions.push(session);
    else groups.push({ key, past: done, sessions: [session] });
  }
  return groups;
}

/**
 * Ứng viên có thể thêm vào một ca, người hợp nhất đứng trước:
 * 0 đã đạt vòng trước hoặc đã chọn ca này, 1 chưa có ca ở vòng này, 2 đang ở ca khác cùng vòng.
 * Bỏ người đã ở trong ca, đơn khác vị trí, đơn không đạt / đã rút / đã kết nạp.
 */
export function rankCandidates<A extends { id: string; position_id: string; status: string; admitted_member_id: string | null }>(
  applications: A[],
  session: { id: string; position_id: string | null; round: number },
  assignments: Seat[],
  sessionById: Map<string, { round: number }>,
  preferred: (applicationId: string) => string | null,
): { application: A; rank: 0 | 1 | 2; reason: "passed" | "preferred" | "elsewhere" | null; otherSessionId: string | null }[] {
  const byApplication = new Map<string, Seat[]>();
  for (const seat of assignments) byApplication.set(seat.application_id, [...(byApplication.get(seat.application_id) ?? []), seat]);
  return applications
    .filter((application) => application.position_id === session.position_id
      && !application.admitted_member_id && application.status !== "failed" && application.status !== "withdrawn"
      && !(byApplication.get(application.id) ?? []).some((seat) => seat.session_id === session.id))
    .map((application) => {
      const seats = byApplication.get(application.id) ?? [];
      const elsewhere = seats.find((seat) => sessionById.get(seat.session_id)?.round === session.round);
      if (elsewhere) return { application, rank: 2 as const, reason: "elsewhere" as const, otherSessionId: elsewhere.session_id };
      if (seats.some((seat) => sessionById.get(seat.session_id)?.round === session.round - 1 && seat.result === "pass")) return { application, rank: 0 as const, reason: "passed" as const, otherSessionId: null };
      if (preferred(application.id) === session.id) return { application, rank: 0 as const, reason: "preferred" as const, otherSessionId: null };
      return { application, rank: 1 as const, reason: null, otherSessionId: null };
    })
    .sort((a, b) => a.rank - b.rank);
}

/** Người đã Đạt ở ca này nhưng chưa có ca nào ở vòng sau. */
export function readyForNextRound(session: { id: string; round: number }, assignments: Seat[], sessionById: Map<string, { round: number }>): string[] {
  const placed = new Set(assignments.filter((seat) => sessionById.get(seat.session_id)?.round === session.round + 1).map((seat) => seat.application_id));
  return assignments.filter((seat) => seat.session_id === session.id && seat.result === "pass" && !placed.has(seat.application_id)).map((seat) => seat.application_id);
}
