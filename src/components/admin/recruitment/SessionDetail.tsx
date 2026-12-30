"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { draftValues, type Draft, type Saved } from "../../../lib/recruitment/interview-drafts";
import { attendanceLabel, preferredSessionId, rankCandidates, readyForNextRound, resultLabel, shortDate, usedSeats } from "../../../lib/recruitment/pipeline";
import { normalizeSearchText } from "../../../lib/recruitment/search";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { roleLabel } from "../roles";
import { ActionMenu } from "../ui/ActionMenu";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { EmptyState } from "../ui/EmptyState";
import { checkClass, inputClass } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Modal } from "../ui/Modal";
import { Segmented, type SegmentOption } from "../ui/Segmented";
import { ApplicantAnswersModal } from "./ApplicantAnswersModal";
import type { AnswerWithQuestion } from "./loadAnswers";
import { MEETING_LINK_PATTERN, readSessionForm, SessionFields, type Session } from "./SessionForm";

export type Position = { id: string; campaign_id: string; name: string; team_id: string | null };
export type Applicant = { id: string; campaign_id: string; position_id: string; full_name: string | null; email: string | null; phone: string | null; student_code: string | null; class_name: string | null; status: string; admitted_member_id: string | null };
export type Assignment = Saved & { id: string; session_id: string; application_id: string };
export type Support = { session_id: string; member_id: string; duty: string | null };
export type Member = { id: string; full_name: string; student_code: string | null; role: string; is_active: boolean; team_id: string | null; team_ids?: string[] };

type Props = {
  session: Session; now: number; canWrite: boolean;
  positionById: Map<string, Position>; applications: Applicant[]; sessions: Session[]; assignments: Assignment[]; support: Support[]; members: Member[];
  answers: Record<string, AnswerWithQuestion[]>; drafts: Record<string, Draft>; failed: Record<string, true>;
  /** Ghi vào nháp rồi tự lưu sau `delay` ms. */
  edit: (assignmentId: string, change: Draft, delay: number) => void;
  /** Lưu ngay nháp của một người; false = còn phần chưa lưu được. */
  flush: (assignmentId: string) => Promise<boolean>;
  ensureAnswers: (applicationIds: string[]) => Promise<boolean>;
  report: (message: { error?: string; notice?: string }) => void;
  reload: () => Promise<void>;
  onDeleted: () => void;
  onCreateRound: (positionId: string, round: number) => void;
};

const CREATE = "__create__";
const REMOVE = "__remove__";
const PICK_DELAY = 600, TYPE_DELAY = 800;
const tones: Record<string, SegmentOption<string>["tone"]> = { attended: "good", absent: "bad", pass: "good", fail: "bad" };
const segments = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label, tone: tones[value] }));
// Thành viên thuộc ban X khi X nằm trong tập ban (ban chính chỉ là một phần tử).
const inTeam = (member: Member, teamId: string) => (member.team_ids ?? (member.team_id ? [member.team_id] : [])).includes(teamId);
const clock = (value: string) => new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const day = (value: string) => new Date(value).toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" });
const matches = (text: string, values: (string | null)[]) => { const search = normalizeSearchText(text); return !search || values.some((value) => normalizeSearchText(value).includes(search)); };

export const sessionTitle = (session: Pick<Session, "round" | "location" | "meeting_link">) => `Vòng ${session.round} · ${session.location || (session.meeting_link ? "Họp online" : "Chưa có địa điểm")}`;

function rangeText(session: Session) {
  const sameDay = new Date(session.start_time).toDateString() === new Date(session.end_time).toDateString();
  return sameDay ? `${clock(session.start_time)} đến ${clock(session.end_time)}, ${day(session.start_time)}` : `${clock(session.start_time)}, ${day(session.start_time)} đến ${clock(session.end_time)}, ${day(session.end_time)}`;
}

/**
 * Ô gõ tự lưu. Trong lúc gõ luôn hiện đúng chữ vừa gõ, kể cả khi lưu xong giữa chừng ("8." không bị đổi thành "8",
 * dấu cách cuối không mất, bộ gõ tiếng Việt không bị ngắt); rời ô mới hiện lại giá trị đã lưu.
 */
function LiveField({ multiline, value, onEdit, onLeave, ...rest }: { multiline?: boolean; value: string; onEdit: (text: string) => void; onLeave: () => void; id?: string; className: string; placeholder: string; inputMode?: "decimal"; "aria-label": string; "aria-invalid"?: boolean; "aria-describedby"?: string }) {
  const [typing, setTyping] = useState<string | null>(null);
  const props = { ...rest, autoComplete: "off", value: typing ?? value, onChange: (event: { target: { value: string } }) => { setTyping(event.target.value); onEdit(event.target.value); }, onBlur: () => { setTyping(null); onLeave(); } };
  return multiline ? <textarea rows={1} {...props} /> : <input type="text" {...props} />;
}

export function SessionDetail({ session, now, canWrite, positionById, applications, sessions, assignments, support, members, answers, drafts, failed, edit, flush, ensureAnswers, report, reload, onDeleted, onCreateRound }: Props) {
  const supabase = getSupabaseClient();
  // Ngăn kéo đang mở: thêm ứng viên hoặc sửa ca.
  const [mode, setMode] = useState<"add" | "edit" | null>(null);
  const [removing, setRemoving] = useState<Assignment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [supportSearch, setSupportSearch] = useState("");
  const [supportPicked, setSupportPicked] = useState<string[]>([]);

  const position = positionById.get(session.position_id ?? "");
  const teamId = position?.team_id ?? null;
  const applicationById = new Map(applications.map((application) => [application.id, application]));
  const sessionById = new Map(sessions.map((item) => [item.id, item]));
  const nameOf = (applicationId: string) => applicationById.get(applicationId)?.full_name || "Ứng viên";
  const rows = assignments.filter((row) => row.session_id === session.id).sort((a, b) => nameOf(a.application_id).localeCompare(nameOf(b.application_id), "vi"));
  const helpers = support.filter((row) => row.session_id === session.id);
  const seatsOf = (target: Session) => target.capacity === null ? Infinity : target.capacity - usedSeats(assignments.filter((row) => row.session_id === target.id));
  const free = seatsOf(session);
  const dirty = rows.filter((row) => drafts[row.id]);
  const badScore = (row: Assignment) => !!drafts[row.id] && !draftValues(drafts[row.id]);
  // Tự lưu không xử lý được (mất mạng, điểm sai): cần người dùng sửa hoặc bấm lưu lại.
  const stuck = dirty.filter((row) => failed[row.id] || badScore(row));
  const present = rows.filter((row) => row.status === "attended").length;
  const absent = rows.filter((row) => row.status === "absent").length;
  const ready = readyForNextRound(session, assignments, sessionById);
  const samePosition = sessions.filter((item) => item.position_id === session.position_id && item.id !== session.id && Date.parse(item.end_time) >= now);
  const nextSessions = samePosition.filter((item) => item.round === session.round + 1);
  const candidates = mode === "add" ? rankCandidates(applications, session, assignments, sessionById, (id) => preferredSessionId(answers[id])) : [];
  // Tải lỗi thì vẫn cho thêm người, chỉ mất nhãn "Đã chọn ca này".
  const [answersFailed, setAnswersFailed] = useState(false);
  const answersPending = !answersFailed && candidates.some((item) => !answers[item.application.id]);
  const candidateKey = candidates.map((item) => item.application.id).sort().join(",");
  useEffect(() => { if (candidateKey) void ensureAnswers(candidateKey.split(",")).then((ok) => setAnswersFailed(!ok)); }, [candidateKey, ensureAnswers]);
  const shownCandidates = candidates.filter(({ application }) => matches(search, [application.full_name, application.student_code, application.class_name]));

  const assignedKey = rows.map((row) => row.application_id).join(",");
  useEffect(() => { if (assignedKey) void ensureAnswers(assignedKey.split(",")); }, [assignedKey, ensureAnswers]);

  const targetItems = (targets: Session[], need: number) => targets.map((target) => {
    const seats = seatsOf(target);
    return { key: target.id, label: `${clock(target.start_time)}, ${day(target.start_time)}`, hint: `${sessionTitle(target)} · ${seats === Infinity ? "không giới hạn chỗ" : seats <= 0 ? "đã đầy" : `còn ${seats} chỗ`}`, disabled: seats < need };
  });

  async function saveAll() {
    const wrong = dirty.find(badScore);
    if (wrong) document.getElementById(`score-${wrong.id}`)?.focus();
    setBusy(true); report({});
    const results = await Promise.all(dirty.map((row) => flush(row.id)));
    setBusy(false);
    if (results.every(Boolean)) report({ notice: `Đã lưu đánh giá của ${results.length} người.` });
  }

  async function place(target: Session, applicationIds: string[], done: string) {
    if (!supabase || !canWrite || !applicationIds.length) return;
    setBusy(true); report({});
    const { error } = await supabase.from("interview_assignments").insert(applicationIds.map((application_id) => ({ session_id: target.id, application_id })));
    if (error) { setBusy(false); report({ error: friendlyError(error, "Không xếp được ứng viên vào ca.") }); return; }
    await reload();
    setBusy(false); setMode(null); setPicked([]); setSearch("");
    report({ notice: done });
  }

  async function move(row: Assignment, targetId: string) {
    const target = sessionById.get(targetId);
    if (!supabase || !canWrite || !target) return;
    setBusy(true); report({});
    await flush(row.id);
    const { data, error } = await supabase.from("interview_assignments").update({ session_id: target.id, status: "scheduled" }).eq("id", row.id).select("id");
    if (error || !data?.length) { setBusy(false); report({ error: friendlyError(error, "Không chuyển được ca. Ứng viên có thể đã bị gỡ khỏi ca này.") }); return; }
    await reload();
    setBusy(false);
    report({ notice: `Đã chuyển ${nameOf(row.application_id)} sang ca ${clock(target.start_time)}, ${day(target.start_time)}. Ứng viên chưa được báo, hãy gửi mail cho họ.` });
  }

  async function removeRow(row: Assignment) {
    if (!supabase || !canWrite) return;
    setBusy(true); report({});
    await flush(row.id);
    const { data, error } = await supabase.from("interview_assignments").delete().eq("id", row.id).select("id");
    setRemoving(null);
    if (error || !data?.length) { setBusy(false); report({ error: friendlyError(error, "Không gỡ được ứng viên khỏi ca.") }); return; }
    await reload();
    setBusy(false);
    report({ notice: `Đã gỡ ${nameOf(row.application_id)} khỏi ca. Đơn ứng tuyển vẫn còn.` });
  }

  async function saveSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canWrite) return;
    const form = readSessionForm(event.currentTarget);
    if ("error" in form) { report({ error: form.error }); return; }
    const current = helpers.map((row) => row.member_id);
    const add = supportPicked.filter((id) => !current.includes(id));
    const remove = current.filter((id) => !supportPicked.includes(id));
    setBusy(true); report({});
    const { data, error } = await supabase.from("interview_sessions").update(form.values).eq("id", session.id).select("id").maybeSingle();
    if (error || !data) { setBusy(false); report({ error: friendlyError(error, "Không cập nhật được ca này. Vui lòng kiểm tra quyền quản trị.") }); return; }
    const added = add.length ? await supabase.from("interview_session_members").upsert(add.map((member_id) => ({ session_id: session.id, member_id })), { onConflict: "session_id,member_id" }) : { error: null };
    const removed = remove.length ? await supabase.from("interview_session_members").delete().eq("session_id", session.id).in("member_id", remove) : { error: null };
    await reload();
    setBusy(false);
    const supportError = added.error ?? removed.error;
    if (supportError) { report({ error: `Đã lưu thông tin ca nhưng chưa lưu được người hỗ trợ. ${friendlyError(supportError, "Hãy thử lại.")}` }); return; }
    setMode(null);
    report({ notice: "Đã lưu thông tin ca." });
  }

  async function deleteSession() {
    if (!supabase || !canWrite) return;
    setBusy(true); report({});
    const { data, error } = await supabase.from("interview_sessions").delete().eq("id", session.id).select("id").maybeSingle();
    setDeleting(false);
    if (error || !data) { setBusy(false); report({ error: friendlyError(error, "Không xóa được ca này. Ca có thể đã có ứng viên hoặc người hỗ trợ.") }); return; }
    setMode(null);
    onDeleted();
    await reload();
    report({ notice: "Đã xóa ca phỏng vấn." });
  }

  const supportMembers = teamId ? members.filter((member) => inTeam(member, teamId) && (member.is_active || supportPicked.includes(member.id)) && matches(supportSearch, [member.full_name, member.student_code])) : [];
  const canDelete = !rows.length && !helpers.length;
  const helperNames = helpers.map((row) => members.find((member) => member.id === row.member_id)?.full_name ?? "Thành viên CLB");

  const attendance = (row: Assignment) => segments(attendanceLabel).filter((option) => option.value !== "rescheduled" || row.status === option.value);
  const moveTargets = (row: Assignment) => samePosition.filter((item) => item.round === session.round && !assignments.some((other) => other.session_id === item.id && other.application_id === row.application_id));
  const scored = (row: Assignment) => row.result !== "pending" || row.score !== null || row.comment || drafts[row.id];
  // Thông báo cũ nằm đè lên hàng nút của ngăn kéo nên cất đi trước.
  const open = (next: "add" | "edit") => { report({}); setMode(next); };
  const closeAdd = () => { if (busy) return; setMode(null); setPicked([]); setSearch(""); };

  return <article aria-label={`Ca ${sessionTitle(session)}`} className="@container">
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 pb-3.5">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="break-words text-[21px] font-bold leading-[1.3]">{sessionTitle(session)}</h2>
        <div className="mt-0.5 space-y-0.5 text-muted">
          <p>{rangeText(session)} · {position?.name ?? "Chưa gắn vị trí"}</p>
          <p className="break-words">Hỗ trợ: {helperNames.join(", ") || "chưa có ai"}</p>
          {session.note && <p className="break-words">Ghi chú: {session.note}</p>}
          {session.meeting_link && MEETING_LINK_PATTERN.test(session.meeting_link) && <p><a href={session.meeting_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Mở phòng họp<Icon name="external" size={14} /></a></p>}
        </div>
      </div>
      {canWrite && <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon="edit" onClick={() => { setSupportPicked(helpers.map((row) => row.member_id)); setSupportSearch(""); open("edit"); }}>Sửa ca</Button>
        {rows.length > 0 && (free > 0 ? <Button size="sm" icon="plus" onClick={() => open("add")}>Thêm ứng viên</Button> : <Badge tone="warning">Đã đầy</Badge>)}
      </div>}
    </header>

    {rows.length ? <>
      <p className="border-b border-line pb-2.5 text-[14px] text-muted"><strong className="font-semibold text-ink">{session.capacity ? `${usedSeats(rows)}/${session.capacity} chỗ` : `${rows.length} người`}</strong>{present > 0 && ` · ${present} đã đến`}{absent > 0 && ` · ${absent} vắng`}</p>
      <ul className="divide-y divide-line">{rows.map((row) => {
        const applicant = applicationById.get(row.application_id);
        const name = nameOf(row.application_id);
        const draft = drafts[row.id];
        const wrong = badScore(row);
        return <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3.5 gap-y-2.5 py-3.5">
          <div className="min-w-0"><p className="break-words font-semibold">{name}</p><p className="break-words text-[14px] text-muted">{[applicant?.student_code, applicant?.phone].filter(Boolean).join(" · ") || applicant?.email}{failed[row.id] && <span className="font-semibold text-warning-ink"> · chưa lưu</span>}</p></div>
          {canWrite ? <>
            <LiveField id={`score-${row.id}`} inputMode="decimal" placeholder="Điểm" aria-label={`Điểm của ${name}`} aria-invalid={wrong || undefined} aria-describedby={wrong ? `score-error-${row.id}` : undefined} value={draft?.score ?? (row.score === null ? "" : String(row.score))} onEdit={(score) => edit(row.id, { score }, TYPE_DELAY)} onLeave={() => void flush(row.id)} className={`${inputClass} w-[84px]! text-right tabular-nums`} />
            {wrong && <p id={`score-error-${row.id}`} role="alert" className="col-span-2 text-[14px] font-medium text-danger">Điểm của {name} phải từ 0 đến 99,99. Chưa lưu gì cả.</p>}
            <div className="col-span-2 flex flex-wrap gap-x-3.5 gap-y-2">
              <Segmented label={`Tham dự của ${name}`} value={draft?.status ?? row.status} options={attendance(row)} onChange={(status) => edit(row.id, { status }, PICK_DELAY)} />
              <Segmented label={`Kết quả của ${name}`} value={draft?.result ?? row.result} options={segments(resultLabel)} onChange={(result) => edit(row.id, { result }, PICK_DELAY)} />
            </div>
          </> : <p className="text-right text-[14px]"><span className="block font-semibold tabular-nums">{row.score ?? "—"}</span>{attendanceLabel[row.status] ?? row.status} · {resultLabel[row.result] ?? row.result}</p>}
          <div className="col-span-2 flex flex-wrap items-center gap-x-1 gap-y-1.5">
            {canWrite ? <LiveField multiline placeholder="Nhận xét sau phỏng vấn" aria-label={`Ghi chú của ${name}`} value={draft?.comment ?? row.comment ?? ""} onEdit={(comment) => edit(row.id, { comment }, TYPE_DELAY)} onLeave={() => void flush(row.id)} className={`${inputClass} block w-auto! min-w-0 flex-1 basis-60 resize-none field-sizing-content max-h-52 not-supports-[field-sizing:content]:resize-y`} />
              : <p className="min-w-0 flex-1 basis-60 whitespace-pre-wrap break-words">{row.comment || "Chưa có ghi chú."}</p>}
            {answers[row.application_id] ? <ApplicantAnswersModal applicantName={name} answers={answers[row.application_id]} /> : <span className="px-[11px] text-[14px] text-muted">Đang tải câu trả lời…</span>}
            {canWrite && <ActionMenu variant="ghost" size="sm" label="Khác" aria-label={`Thao tác khác với ${name}`} disabled={busy} items={[...targetItems(moveTargets(row), 1).map((item) => ({ ...item, label: `Chuyển ca ${item.label}` })), { key: REMOVE, label: "Gỡ khỏi ca", danger: true }]} onSelect={(key) => { if (key === REMOVE) setRemoving(row); else void move(row, key); }} />}
          </div>
        </li>;
      })}</ul>
      {canWrite && <footer className="sticky bottom-0 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-t border-line bg-white py-2.5">
        {stuck.length > 0 && <Button variant="primary" loading={busy} onClick={() => void saveAll()}>{busy ? "Đang lưu…" : "Lưu đánh giá"}</Button>}
        <p role="status" className={`text-[14px] ${stuck.length ? "font-semibold text-warning-ink" : "text-muted"}`}>{stuck.length ? `${stuck.length} người chưa lưu` : dirty.length ? "Đang lưu…" : "Đã lưu"}</p>
        {ready.length > 0 && !stuck.length && <span className="ml-auto"><ActionMenu label={`Chuyển ${ready.length} người Đạt sang vòng ${session.round + 1}`} disabled={busy || dirty.length > 0}
          items={[...targetItems(nextSessions, ready.length), { key: CREATE, label: `Tạo ca vòng ${session.round + 1}…` }]}
          onSelect={(id) => { const target = sessionById.get(id); if (id === CREATE) onCreateRound(session.position_id ?? "", session.round + 1); else if (target) void place(target, ready, `Đã chuyển ${ready.length} người Đạt sang vòng ${target.round}.`); }} /></span>}
      </footer>}
    </> : <div className="border-t border-line"><EmptyState title="Ca này chưa có ứng viên" description={canWrite ? "Người đã chọn ca này khi nộp đơn sẽ đứng đầu danh sách." : undefined} action={canWrite && <Button icon="plus" onClick={() => open("add")}>Thêm ứng viên</Button>} /></div>}

    <Drawer open={mode === "edit"} title="Sửa ca" onClose={() => { if (!busy) setMode(null); }}>
      <form onSubmit={(event) => void saveSession(event)}>
        <div className="grid gap-4 sm:grid-cols-2"><SessionFields session={session} /></div>
        <fieldset className="mt-5">
          <legend className="text-[14px] font-semibold">Người hỗ trợ phỏng vấn{supportPicked.length > 0 && ` (${supportPicked.length})`}</legend>
          {!teamId ? <p className="mt-1 text-muted">Vị trí này chưa gắn ban nên chưa chọn được người hỗ trợ. Gắn ban ở mục Đợt tuyển.</p> : <>
            <input type="search" aria-label="Tìm người hỗ trợ" value={supportSearch} onChange={(event) => setSupportSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} placeholder="Tìm theo tên hoặc MSSV" className={`${inputClass} mt-1.5`} />
            <ul className="mt-1 divide-y divide-line">{supportMembers.map((member) => <li key={member.id}><label className="-mx-3 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-3 hover:bg-canvas"><input type="checkbox" className={checkClass} checked={supportPicked.includes(member.id)} onChange={() => setSupportPicked((value) => value.includes(member.id) ? value.filter((id) => id !== member.id) : [...value, member.id])} /><span className="min-w-0 truncate" title={member.full_name}>{member.full_name}</span><span className="ml-auto shrink-0 text-[14px] text-muted">{roleLabel(member.role)}{member.is_active ? "" : " · đã ngừng"}</span></label></li>)}</ul>
            {!supportMembers.length && <p className="mt-2 text-muted">{supportSearch ? "Không tìm thấy ai phù hợp." : "Ban này chưa có thành viên đang hoạt động."}</p>}
          </>}
        </fieldset>
        <div className={drawerActions}>
          <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : "Lưu ca"}</Button>
          <Button disabled={busy} onClick={() => setMode(null)}>Hủy</Button>
          <Button variant="danger" icon="trash" className="ml-auto" disabled={!canDelete || busy} onClick={() => setDeleting(true)}>Xóa ca</Button>
          {!canDelete && <p className="w-full text-xs text-muted">Chỉ xóa được ca chưa có ứng viên và chưa có người hỗ trợ.</p>}
        </div>
      </form>
    </Drawer>

    <Drawer open={mode === "add"} title="Thêm ứng viên vào ca" onClose={closeAdd}>
      {free !== Infinity && <p className="mb-2 text-muted first-letter:uppercase">còn {free} chỗ</p>}
      <input type="search" aria-label="Tìm ứng viên để thêm" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên, MSSV hoặc lớp" className={inputClass} />
      {answersPending ? <div role="status" aria-label="Đang tải ứng viên" className="mt-3 space-y-3">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-11 animate-pulse rounded-lg bg-wash" />)}</div>
        : shownCandidates.length ? <ul className="mt-1 divide-y divide-line">{shownCandidates.map(({ application, reason, otherSessionId }) => {
          const other = otherSessionId ? sessionById.get(otherSessionId) : null;
          return <li key={application.id}><label className="-mx-3 flex min-h-[60px] cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-canvas">
            <input type="checkbox" className={checkClass} checked={picked.includes(application.id)} onChange={() => setPicked((value) => value.includes(application.id) ? value.filter((id) => id !== application.id) : [...value, application.id])} />
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold" title={application.full_name ?? undefined}>{application.full_name || "Chưa cung cấp họ tên"}</span><span className="block truncate text-[14px] text-muted">{[application.class_name, application.student_code].filter(Boolean).join(" · ") || application.email || "Chưa có MSSV"}</span></span>
            {reason === "passed" ? <Badge tone="success">Đạt vòng {session.round - 1}</Badge> : reason === "preferred" ? <Badge tone="success">Đã chọn ca này</Badge> : other ? <Badge>Đã có ca {clock(other.start_time)}, {shortDate(other.start_time)}</Badge> : null}
          </label></li>;
        })}</ul>
        : <p className="mt-3 text-muted">{search ? "Không tìm thấy ứng viên phù hợp." : "Mọi ứng viên của vị trí này đã ở trong ca, hoặc đơn đã kết thúc."}</p>}
      <div className={drawerActions}>
        <Button variant="primary" loading={busy} disabled={!picked.length || picked.length > free} onClick={() => void place(session, picked, `Đã thêm ${picked.length} người vào ca.`)}>{picked.length ? `Thêm ${picked.length} người` : "Thêm vào ca"}</Button>
        <Button disabled={busy} onClick={closeAdd}>Hủy</Button>
        {picked.length > free && <p role="alert" className="w-full text-[14px] text-danger">Ca chỉ còn {free} chỗ. Bỏ bớt {picked.length - free} người hoặc tăng sức chứa ở Sửa ca.</p>}
      </div>
    </Drawer>

    {removing && <Modal title="Gỡ khỏi ca" busy={busy} onClose={() => setRemoving(null)} footer={<><Button data-autofocus="" disabled={busy} onClick={() => setRemoving(null)}>Hủy</Button><Button variant="danger-solid" loading={busy} onClick={() => void removeRow(removing)}>Gỡ khỏi ca</Button></>}>Gỡ {nameOf(removing.application_id)} khỏi ca này?{scored(removing) && " Điểm và ghi chú của người này ở ca này cũng bị xóa."}</Modal>}
    {deleting && <Modal title="Xóa ca" busy={busy} onClose={() => setDeleting(false)} footer={<><Button data-autofocus="" disabled={busy} onClick={() => setDeleting(false)}>Hủy</Button><Button variant="danger-solid" loading={busy} onClick={() => void deleteSession()}>Xóa ca</Button></>}>Xóa ca phỏng vấn này? Thao tác không thể hoàn tác.</Modal>}
  </article>;
}
