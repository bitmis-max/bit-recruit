import type { ReactNode } from "react";
import { formatAnswer, isAvailabilityQuestion, resultLabel } from "../../../lib/recruitment/pipeline";
import { Badge } from "../ui/Badge";
import { StatusDot } from "../ui/StatusDot";

export type Application = { id: string; campaign_id: string; position_id: string; full_name: string | null; email: string | null; phone: string | null; student_code: string | null; class_name: string | null; facebook_url: string | null; admitted_member_id: string | null; status: string; submitted_at: string };
export type InterviewResult = { result: string; score: number | null; status: string; interview_sessions: { round: number; start_time: string } | null };
export type ApplicationExtra = { error: string } | { answers: { question_id: string; question_text: string; answer_text: string | null; answer_json: unknown }[]; interviews: InterviewResult[] };

const linkClass = "rounded text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <><dt className="text-muted">{label}</dt><dd className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</dd></>;
}

const IDENTITY_QUESTION = /họ.*tên|e-?mail|điện thoại|sđt|mã sinh viên|mssv|lớp|facebook/i;

// Dài hơn chừng này thì tiêu đề có thể bị cắt.
const LONG_NAME = 24;

/** Chi tiết một đơn: tên và nút hành động luôn thấy ở đầu, thông tin và câu trả lời cuộn bên dưới. */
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

  return <article aria-label={`Đơn của ${full_name || "ứng viên"}`} className="flex flex-col lg:max-h-[calc(100dvh-1.25rem)]">
    {/* Tên chỉ một dòng để nút bên dưới đứng yên khi sang đơn khác (duyệt liền không phải đưa chuột). Tên dài hiện đủ ở dòng "Họ và tên". */}
    <header>
      <h2 className="truncate text-[21px] font-bold leading-[1.3]" title={full_name ?? undefined}>{full_name || "Chưa cung cấp họ tên"}</h2>
      <div className="mt-0.5 flex h-6 items-center">{application.admitted_member_id ? <Badge tone="success">Đã kết nạp</Badge> : <StatusDot status={application.status} />}</div>
    </header>
    {/* Điện thoại: dính dưới thanh trên cùng chứ không ở đáy, để thông báo "Hoàn tác" không che nút khi duyệt liên tục. */}
    {actions && <div className="flex flex-wrap items-center gap-2 bg-white pb-1 pt-3 max-lg:sticky max-lg:top-14 max-lg:z-10 max-lg:pb-3">{actions}</div>}
    {application.admitted_member_id && <p className="mt-2 text-[14px] text-muted">Đơn đã kết nạp thành thành viên nên không đổi trạng thái được nữa.</p>}
    {/* key: sang đơn khác thì cuộn lại từ đầu. */}
    <div key={application.id} tabIndex={0} role="group" aria-label="Nội dung đơn" className="mt-3 min-h-0 flex-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary lg:overflow-y-auto lg:pb-6 lg:[scrollbar-width:thin]">
      <dl className="grid grid-cols-[108px_minmax(0,1fr)] gap-x-3 gap-y-[7px]">
        {(full_name?.length ?? 0) > LONG_NAME && <Row label="Họ và tên">{full_name}</Row>}
        <Row label="Vị trí">{positionName}{teamName !== positionName && ` · ${teamName}`}</Row>
        {class_name && <Row label="Lớp">{class_name}</Row>}
        {student_code && <Row label="Mã sinh viên">{student_code}</Row>}
        <Row label="Email">{email ? <a href={`mailto:${email}`} className={linkClass}>{email}</a> : "Chưa cung cấp email"}</Row>
        <Row label="Điện thoại">{phone ? <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={linkClass}>{phone}</a> : "Chưa có số điện thoại"}</Row>
        {facebookHref && <Row label="Facebook"><a href={facebookHref} target="_blank" rel="noopener noreferrer" className={linkClass}>{facebookHref.replace(/^https:\/\/(www\.)?/i, "")}</a></Row>}
        {loaded && loaded.interviews.length > 0 && <Row label="Kết quả phỏng vấn">{[...loaded.interviews].sort((a, b) => (a.interview_sessions?.round ?? 0) - (b.interview_sessions?.round ?? 0)).map((row) => `Vòng ${row.interview_sessions?.round ?? "?"}: ${row.status === "absent" ? "Vắng" : resultLabel[row.result] ?? row.result}${row.score == null ? "" : `, ${String(row.score).replace(".", ",")} điểm`}`).join("\n")}</Row>}
        {availability && <Row label="Ca phỏng vấn đã chọn">{formatAnswer(availability)}</Row>}
      </dl>
      <div className="mt-4 border-t border-line pt-3.5">
        {!extra && <div role="status" aria-label="Đang tải câu trả lời" className="space-y-3"><div className="h-10 animate-pulse rounded-lg bg-wash" /><div className="h-16 animate-pulse rounded-lg bg-wash" /></div>}
        {extra && "error" in extra && <p role="alert" className="text-danger">{extra.error}</p>}
        {answers.length > 0 && <dl className="space-y-3.5">{answers.map((answer) => <div key={answer.question_id}><dt className="break-words font-semibold">{answer.question_text || "Câu hỏi"}</dt><dd className="mt-0.5 whitespace-pre-wrap [overflow-wrap:anywhere]">{formatAnswer(answer)}</dd></div>)}</dl>}
        {loaded && (answers.length === 0 || skipped > 0) && <p className={`text-[14px] text-muted ${answers.length ? "mt-4" : ""}`}>{answers.length ? `Còn ${skipped} câu bỏ trống.` : "Đơn này không có câu trả lời nào khác."}</p>}
      </div>
    </div>
  </article>;
}
