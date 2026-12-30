import type { ReactNode } from "react";
import { formatAnswer, isAvailabilityQuestion, resultLabel, statusLabel } from "../../../lib/recruitment/pipeline";
import { Badge } from "../ui/Badge";
import { Icon } from "../ui/Icon";

export type Application = { id: string; campaign_id: string; position_id: string; full_name: string | null; email: string | null; phone: string | null; student_code: string | null; class_name: string | null; facebook_url: string | null; admitted_member_id: string | null; status: string; submitted_at: string };
export type InterviewResult = { result: string; score: number | null; status: string; interview_sessions: { round: number; start_time: string } | null };
export type ApplicationExtra = { error: string } | { answers: { question_id: string; question_text: string; answer_text: string | null; answer_json: unknown }[]; interviews: InterviewResult[] };

const linkClass = "rounded text-emerald-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";

function Item({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt className="text-xs text-zinc-500">{label}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-900">{children}</dd></div>;
}

const IDENTITY_QUESTION = /họ.*tên|e-?mail|điện thoại|sđt|mã sinh viên|mssv|lớp|facebook/i;

/** Chi tiết một đơn: liên hệ ở đầu, câu trả lời cuộn bên trong, nút hành động luôn thấy ở cuối. */
export function ApplicationDetail({ application, positionName, teamName, extra, actions }: { application: Application; positionName: string; teamName: string; extra: ApplicationExtra | undefined; actions?: ReactNode }) {
  const { email, phone, student_code, class_name, full_name, facebook_url } = application;
  const facebookHref = facebook_url && /^https:\/\//i.test(facebook_url) ? facebook_url : null;
  // Câu hỏi thông tin cá nhân chỉ lặp lại phần đầu khung thì không hiện lần hai. Câu khác trùng nội dung (vd. số Zalo) vẫn hiện.
  const known = new Set([full_name, email, phone, student_code, class_name, facebook_url].filter(Boolean).map((value) => value!.trim().toLowerCase()));
  const loaded = extra && "answers" in extra ? extra : null;
  const availability = loaded?.answers.find((answer) => isAvailabilityQuestion(answer.question_text));
  const others = loaded?.answers.filter((answer) => answer !== availability && !(IDENTITY_QUESTION.test(answer.question_text) && known.has((answer.answer_text ?? "").trim().toLowerCase()))) ?? [];
  const answers = others.filter((answer) => formatAnswer(answer) !== "—");
  const skipped = others.length - answers.length;

  return <article aria-label={`Đơn của ${full_name || "ứng viên"}`} className="flex flex-col overflow-clip rounded-xl border border-zinc-200 bg-white lg:max-h-[calc(100dvh-2rem)]">
    <header className="border-b border-zinc-100 px-4 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 break-words text-lg font-semibold leading-6 text-zinc-900">{full_name || "Chưa cung cấp họ tên"}</h2><Badge tone={application.status === "submitted" ? "warning" : application.status === "passed" ? "success" : "neutral"}>{application.admitted_member_id ? "Đã kết nạp" : statusLabel[application.status] ?? application.status}</Badge></div>
      <div className="mt-1 space-y-0.5 text-[13px] text-zinc-600">
        <p className="break-all">{email ? <a href={`mailto:${email}`} className={linkClass}>{email}</a> : "Chưa cung cấp email"}</p>
        <p>{phone ? <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={linkClass}>{phone}</a> : "Chưa có số điện thoại"}{class_name && ` · Lớp ${class_name}`}{student_code && ` · ${student_code}`}</p>
        {facebookHref && <p><a href={facebookHref} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${linkClass}`}>Facebook<Icon name="external" size={14} /></a></p>}
      </div>
    </header>
    <div tabIndex={0} role="group" aria-label="Nội dung đơn" className="min-h-0 flex-1 overflow-y-auto px-4 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 sm:px-5">
      <dl className="space-y-3.5">
        <Item label="Vị trí">{positionName}{teamName !== positionName && ` · ${teamName}`}</Item>
        {loaded ? <>
          {loaded.interviews.length > 0 && <Item label="Kết quả phỏng vấn">{[...loaded.interviews].sort((a, b) => (a.interview_sessions?.round ?? 0) - (b.interview_sessions?.round ?? 0)).map((row) => `Vòng ${row.interview_sessions?.round ?? "?"}: ${row.status === "absent" ? "Vắng" : resultLabel[row.result] ?? row.result}${row.score == null ? "" : `, ${String(row.score).replace(".", ",")} điểm`}`).join("\n")}</Item>}
          {availability && <Item label="Ca phỏng vấn đã chọn">{formatAnswer(availability)}</Item>}
          {answers.map((answer) => <Item key={answer.question_id} label={answer.question_text || "Câu hỏi"}>{formatAnswer(answer)}</Item>)}
        </> : null}
      </dl>
      {!extra && <div role="status" aria-label="Đang tải câu trả lời" className="mt-4 space-y-3"><div className="h-9 animate-pulse rounded-lg bg-zinc-100" /><div className="h-16 animate-pulse rounded-lg bg-zinc-100" /></div>}
      {extra && "error" in extra && <p role="alert" className="mt-4 text-sm text-rose-700">{extra.error}</p>}
      {loaded && (answers.length === 0 || skipped > 0) && <p className="mt-4 text-sm text-zinc-600">{answers.length ? `Còn ${skipped} câu bỏ trống.` : "Đơn này không có câu trả lời nào khác."}</p>}
    </div>
    {actions && <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-zinc-50 px-4 py-3 sm:px-5">{actions}</footer>}
    {application.admitted_member_id && <p className="border-t border-zinc-100 bg-zinc-50 px-4 py-3 text-sm text-zinc-600 sm:px-5">Đơn đã kết nạp thành thành viên nên không đổi trạng thái được nữa.</p>}
  </article>;
}
