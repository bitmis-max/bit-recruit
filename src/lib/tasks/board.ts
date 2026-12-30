// Quy tắc hiển thị bảng Giao việc: gom nhóm theo hạn, chữ hạn chót. Không import gì để `node --test` chạy được.
// Mọi ngày giờ theo Asia/Ho_Chi_Minh (UTC+7, không đổi giờ mùa) nên cộng thẳng 7 tiếng rồi đọc theo UTC.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const pad = (value: number) => String(value).padStart(2, "0");

function vn(ms: number) {
  const date = new Date(ms + 7 * HOUR);
  return { year: date.getUTCFullYear(), time: `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`, date: `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}`, weekday: date.getUTCDay(), dayNumber: Math.floor((ms + 7 * HOUR) / DAY) };
}

export type DueGroup = "overdue" | "soon" | "later";
export const dueGroupLabel: Record<DueGroup, string> = { overdue: "Quá hạn", soon: "Đến hạn trong 72 giờ", later: "Còn thời gian" };

/** Ba nhóm theo hạn, trong nhóm việc gấp đứng trước; nhóm rỗng bị bỏ. */
export function groupByDue<T extends { due_at: string }>(tasks: T[], now: number): { key: DueGroup; tasks: T[] }[] {
  const groups: Record<DueGroup, T[]> = { overdue: [], soon: [], later: [] };
  for (const task of [...tasks].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))) {
    const left = Date.parse(task.due_at) - now;
    groups[left < 0 ? "overdue" : left <= 72 * HOUR ? "soon" : "later"].push(task);
  }
  return (Object.keys(groups) as DueGroup[]).filter((key) => groups[key].length).map((key) => ({ key, tasks: groups[key] }));
}

/** "05/01", thêm năm khi cách hiện tại hơn nửa năm. */
export function shortDue(iso: string, now: number): string {
  const due = vn(Date.parse(iso));
  return Math.abs(Date.parse(iso) - now) > 183 * DAY ? `${due.date}/${due.year}` : due.date;
}

/** Hạn của việc đang mở: "Trễ 2 ngày", "17:00 hôm nay", "10:00 Th 6, 01/01", "12/01". */
export function dueLabel(iso: string, now: number): string {
  const at = Date.parse(iso);
  const late = now - at;
  if (late > 0) return late >= DAY ? `Trễ ${Math.floor(late / DAY)} ngày` : late >= HOUR ? `Trễ ${Math.floor(late / HOUR)} giờ` : `Trễ ${Math.max(1, Math.floor(late / 60_000))} phút`;
  const due = vn(at);
  const days = due.dayNumber - vn(now).dayNumber;
  if (days === 0) return `${due.time} hôm nay`;
  if (days === 1) return `${due.time} ngày mai`;
  if (days < 7) return `${due.time} ${due.weekday ? `Th ${due.weekday + 1}` : "CN"}, ${due.date}`;
  return shortDue(iso, now);
}

export function dateTime(iso: string): string {
  const value = vn(Date.parse(iso));
  return `${value.time} ${value.date}/${value.year}`;
}

/** Giá trị cho `<input type="datetime-local">` theo giờ Việt Nam. */
export const toDueInput = (iso: string) => new Date(Date.parse(iso) + 7 * HOUR).toISOString().slice(0, 16);
/** Đọc ngược lại; chuỗi không hợp lệ trả null. */
export function fromDueInput(value: string): string | null {
  const at = Date.parse(`${value}:00+07:00`);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}
