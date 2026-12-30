import { Field, inputClass } from "../ui/Field";

export type Session = { id: string; campaign_id: string; position_id: string | null; round: number; start_time: string; end_time: string; location: string | null; meeting_link: string | null; capacity: number | null; note: string | null };

export const MEETING_LINK_PATTERN = /^https?:\/\//i;

function toDateTimeLocalValue(value: string) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

/** Đọc các ô chung của form tạo và form sửa ca. */
export function readSessionForm(form: HTMLFormElement): { error: string } | { values: Omit<Session, "id" | "campaign_id" | "position_id"> } {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const start = new Date(text("start_time")), end = new Date(text("end_time"));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return { error: "Hãy nhập đủ thời gian bắt đầu và kết thúc." };
  if (end <= start) return { error: "Thời gian kết thúc phải sau thời gian bắt đầu." };
  const link = text("meeting_link");
  if (link && !MEETING_LINK_PATTERN.test(link)) return { error: "Đường dẫn họp phải bắt đầu bằng http:// hoặc https://." };
  return { values: {
    round: Number(text("round") || 1), start_time: start.toISOString(), end_time: end.toISOString(),
    location: text("location") || null, meeting_link: link || null, capacity: text("capacity") ? Number(text("capacity")) : null, note: text("note") || null,
  } };
}

export function SessionFields({ session, round = 1 }: { session?: Session; round?: number }) {
  return <>
    <Field label="Bắt đầu"><input required type="datetime-local" name="start_time" defaultValue={session ? toDateTimeLocalValue(session.start_time) : undefined} className={inputClass} /></Field>
    <Field label="Kết thúc"><input required type="datetime-local" name="end_time" defaultValue={session ? toDateTimeLocalValue(session.end_time) : undefined} className={inputClass} /></Field>
    <Field label="Vòng"><input required type="number" name="round" min="1" defaultValue={session?.round ?? round} className={inputClass} /></Field>
    <Field label="Sức chứa" hint="Bỏ trống nếu không giới hạn."><input type="number" name="capacity" min="1" defaultValue={session?.capacity ?? ""} className={inputClass} /></Field>
    <Field label="Địa điểm"><input name="location" defaultValue={session?.location ?? ""} className={inputClass} placeholder="Phòng / địa chỉ" /></Field>
    <Field label="Đường dẫn họp"><input type="url" name="meeting_link" defaultValue={session?.meeting_link ?? ""} className={inputClass} placeholder="https://…" /></Field>
    <Field label="Ghi chú ca" className="sm:col-span-2"><input name="note" defaultValue={session?.note ?? ""} className={inputClass} /></Field>
  </>;
}
