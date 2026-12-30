"use client";

import { useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { attendanceLabel, preferredSessionId, rankCandidates, readyForNextRound, resultLabel, shortDate, usedSeats } from "../../../lib/recruitment/pipeline";
import { normalizeSearchText } from "../../../lib/recruitment/search";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { roleLabel } from "../roles";
import { ActionMenu } from "../ui/ActionMenu";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { ApplicantAnswersModal } from "./ApplicantAnswersModal";
import type { AnswerWithQuestion } from "./loadAnswers";
import { MEETING_LINK_PATTERN, readSessionForm, SessionFields, type Session } from "./SessionForm";

export type Position = { id: string; campaign_id: string; name: string; team_id: string | null };
export type Applicant = { id: string; campaign_id: string; position_id: string; full_name: string | null; email: string | null; phone: string | null; student_code: string | null; class_name: string | null; status: string; admitted_member_id: string | null };
export type Assignment = { id: string; session_id: string; application_id: string; status: string; comment: string | null; result: string; score: number | null };
export type Support = { session_id: string; member_id: string; duty: string | null };
export type Member = { id: string; full_name: string; student_code: string | null; role: string; is_active: boolean; team_id: string | null; team_ids?: string[] };
/** Chỉ chứa những ô đã sửa; lưu xong thì bỏ. */
export type Draft = { status?: string; result?: string; score?: string; comment?: string };

type Props = {
  session: Session; now: number; canWrite: boolean;
  positionById: Map<string, Position>; applications: Applicant[]; sessions: Session[]; assignments: Assignment[]; support: Support[]; members: Member[];
  answers: Record<string, AnswerWithQuestion[]>; drafts: Record<string, Draft>;
  setDrafts: Dispatch<SetStateAction<Record<string, Draft>>>;
  ensureAnswers: (applicationIds: string[]) => Promise<boolean>;
  report: (message: { error?: string; notice?: string }) => void;
  reload: () => Promise<void>;
  onSaved: (rows: Map<string, Assignment>) => void;
  onDeleted: () => void;
  onCreateRound: (positionId: string, round: number) => void;
};

const CREATE = "__create__";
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

export function SessionDetail({ session, now, canWrite, positionById, applications, sessions, assignments, support, members, answers, drafts, setDrafts, ensureAnswers, report, reload, onSaved, onDeleted, onCreateRound }: Props) {
  const supabase = getSupabaseClient();
  // Mỗi lúc một việc: chấm (rows), thêm ứng viên (add) hoặc sửa ca (edit). Đánh giá đang gõ không mất khi chuyển qua lại.
  const [mode, setMode] = useState<"rows" | "add" | "edit">("rows");
  const [expanded, setExpanded] = useState<string | null>(null);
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

  function edit(row: Assignment, change: Draft) {
    setDrafts((current) => {
      const next: Draft = { ...current[row.id], ...change };
      // Đã chấm Đạt/Không đạt/Cân nhắc tức là người đó có đến: đổi giúp nếu chưa điểm danh.
      if (change.result && change.result !== "pending" && row.status === "scheduled" && next.status === undefined) next.status = "attended";
      const saved: Required<Draft> = { status: row.status, result: row.result, score: row.score === null ? "" : String(row.score), comment: row.comment ?? "" };
      for (const key of Object.keys(next) as (keyof Draft)[]) if (next[key] === saved[key]) delete next[key];
      const rest = { ...current }; delete rest[row.id];
      return Object.keys(next).length ? { ...rest, [row.id]: next } : rest;
    });
  }

  async function saveAll() {
    if (!supabase || !canWrite || !dirty.length) return;
    const changes: { row: Assignment; values: Partial<Assignment>; draft: Draft }[] = [];
    for (const row of dirty) {
      const draft = drafts[row.id];
      const values: Partial<Assignment> = {};
      if (draft.status !== undefined) values.status = draft.status;
      if (draft.result !== undefined) values.result = draft.result;
      if (draft.comment !== undefined) values.comment = draft.comment.trim() || null;
      if (draft.score !== undefined) {
        const score = draft.score.trim() === "" ? null : Number(draft.score);
        if (score !== null && (!Number.isFinite(score) || score < 0 || score > 99.99)) { report({ error: `Điểm của ${nameOf(row.application_id)} phải từ 0 đến 99,99. Chưa lưu gì cả.` }); return; }
        values.score = score;
      }
      changes.push({ row, values, draft });
    }
    setBusy(true); report({});
    const results = await Promise.all(changes.map(async ({ row, values }) => {
      const { data, error } = await supabase.from("interview_assignments").update(values).eq("id", row.id).select("id");
      return error ?? (data?.length ? null : { message: "Ứng viên có thể đã bị gỡ khỏi ca." });
    }));
    setBusy(false);
    const saved = changes.filter((_, index) => !results[index]);
    onSaved(new Map(saved.map(({ row, values }) => [row.id, { ...row, ...values }])));
    // Chỉ bỏ nháp đúng bằng bản vừa lưu: người dùng gõ tiếp trong lúc chờ thì phần mới vẫn còn.
    setDrafts((current) => { const next = { ...current }; for (const { row, draft } of saved) if (next[row.id] === draft) delete next[row.id]; return next; });
    const failedAt = results.findIndex(Boolean);
    if (failedAt >= 0) report({ error: `Chưa lưu được ${changes.length - saved.length}/${changes.length} người. ${friendlyError(results[failedAt], "Hãy thử lại.")} Phần chưa lưu vẫn còn trên màn hình.` });
    else report({ notice: `Đã lưu đánh giá của ${saved.length} người.` });
  }

  async function place(target: Session, applicationIds: string[], done: string) {
    if (!supabase || !canWrite || !applicationIds.length) return;
    setBusy(true); report({});
    const { error } = await supabase.from("interview_assignments").insert(applicationIds.map((application_id) => ({ session_id: target.id, application_id })));
    if (error) { setBusy(false); report({ error: friendlyError(error, "Không xếp được ứng viên vào ca.") }); return; }
    await reload();
    setBusy(false); setMode("rows"); setPicked([]); setSearch("");
    report({ notice: done });
  }

  async function move(row: Assignment, targetId: string) {
    const target = sessionById.get(targetId);
    if (!supabase || !canWrite || !target) return;
    setBusy(true); report({});
    const { data, error } = await supabase.from("interview_assignments").update({ session_id: target.id, status: "scheduled" }).eq("id", row.id).select("id");
    if (error || !data?.length) { setBusy(false); report({ error: friendlyError(error, "Không chuyển được ca. Ứng viên có thể đã bị gỡ khỏi ca này.") }); return; }
    await reload();
    setBusy(false); setExpanded(null);
    report({ notice: `Đã chuyển ${nameOf(row.application_id)} sang ca ${clock(target.start_time)}, ${day(target.start_time)}. Ứng viên chưa được báo, hãy gửi mail cho họ.` });
  }

  async function removeRow(row: Assignment) {
    if (!supabase || !canWrite) return;
    const scored = row.result !== "pending" || row.score !== null || row.comment || drafts[row.id];
    if (!window.confirm(`Gỡ ${nameOf(row.application_id)} khỏi ca này?${scored ? " Điểm và ghi chú của người này ở ca này cũng bị xóa." : ""}`)) return;
    setBusy(true); report({});
    const { data, error } = await supabase.from("interview_assignments").delete().eq("id", row.id).select("id");
    if (error || !data?.length) { setBusy(false); report({ error: friendlyError(error, "Không gỡ được ứng viên khỏi ca.") }); return; }
    await reload();
    setBusy(false); setExpanded(null);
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
    setMode("rows");
    report({ notice: "Đã lưu thông tin ca." });
  }

  async function deleteSession() {
    if (!supabase || !canWrite || !window.confirm("Xóa ca phỏng vấn này? Thao tác không thể hoàn tác.")) return;
    setBusy(true); report({});
    const { data, error } = await supabase.from("interview_sessions").delete().eq("id", session.id).select("id").maybeSingle();
    if (error || !data) { setBusy(false); report({ error: friendlyError(error, "Không xóa được ca này. Ca có thể đã có ứng viên hoặc người hỗ trợ.") }); return; }
    onDeleted();
    await reload();
    report({ notice: "Đã xóa ca phỏng vấn." });
  }

  const supportMembers = teamId ? members.filter((member) => inTeam(member, teamId) && (member.is_active || supportPicked.includes(member.id)) && matches(supportSearch, [member.full_name, member.student_code])) : [];
  const canDelete = !rows.length && !helpers.length;
  const helperNames = helpers.map((row) => members.find((member) => member.id === row.member_id)?.full_name ?? "Thành viên CLB");

  return <article aria-label={`Ca ${sessionTitle(session)}`} className="@container overflow-clip rounded-xl border border-zinc-200 bg-white">
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 px-4 py-4 sm:px-5">
      <div className="min-w-0 flex-1 basis-44">
        <h2 className="break-words text-lg font-semibold leading-6 text-zinc-900">{sessionTitle(session)}</h2>
        <div className="mt-1 space-y-0.5 text-[13px] text-zinc-600">
          <p>{rangeText(session)} · {position?.name ?? "Chưa gắn vị trí"}</p>
          <p className="break-words">Hỗ trợ: {helperNames.join(", ") || "chưa có ai"}</p>
          {session.note && <p className="break-words">Ghi chú: {session.note}</p>}
          {session.meeting_link && MEETING_LINK_PATTERN.test(session.meeting_link) && <p><a href={session.meeting_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded font-medium text-emerald-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">Mở phòng họp<Icon name="external" size={14} /></a></p>}
        </div>
      </div>
      {canWrite && mode === "rows" && <Button size="sm" icon="edit" onClick={() => { setSupportPicked(helpers.map((row) => row.member_id)); setSupportSearch(""); setMode("edit"); }}>Sửa ca</Button>}
    </header>

    {mode === "edit" && <form onSubmit={(event) => void saveSession(event)}>
      <div className="space-y-5 p-4 sm:p-5">
        <div className="grid gap-4 @lg:grid-cols-2"><SessionFields session={session} /></div>
        <fieldset>
          <legend className="text-sm font-medium text-zinc-800">Người hỗ trợ phỏng vấn{supportPicked.length > 0 && ` (${supportPicked.length})`}</legend>
          {!teamId ? <p className="mt-1 text-sm text-zinc-600">Vị trí này chưa gắn ban nên chưa chọn được người hỗ trợ. Gắn ban ở mục Đợt tuyển.</p> : <>
            <input type="search" aria-label="Tìm người hỗ trợ" value={supportSearch} onChange={(event) => setSupportSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} placeholder="Tìm theo tên hoặc MSSV" className={`${inputClass} mt-2`} />
            <div className="mt-2 grid max-h-60 gap-x-4 overflow-y-auto @lg:grid-cols-2">{supportMembers.map((member) => <label key={member.id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-zinc-50"><input type="checkbox" className="size-4 shrink-0 accent-emerald-700" checked={supportPicked.includes(member.id)} onChange={() => setSupportPicked((value) => value.includes(member.id) ? value.filter((id) => id !== member.id) : [...value, member.id])} /><span className="min-w-0 truncate">{member.full_name}</span><span className="ml-auto shrink-0 text-xs text-zinc-500">{roleLabel(member.role)}{member.is_active ? "" : " · đã ngừng"}</span></label>)}</div>
            {!supportMembers.length && <p className="mt-2 text-sm text-zinc-500">{supportSearch ? "Không tìm thấy ai phù hợp." : "Ban này chưa có thành viên đang hoạt động."}</p>}
          </>}
        </fieldset>
      </div>
      <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-zinc-50 px-4 py-3 sm:px-5">
        <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : "Lưu ca"}</Button>
        <Button disabled={busy} onClick={() => setMode("rows")}>Hủy</Button>
        <Button variant="danger" icon="trash" className="ml-auto" disabled={!canDelete || busy} onClick={() => void deleteSession()}>Xóa ca</Button>
        {!canDelete && <p className="w-full text-xs text-zinc-600">Chỉ xóa được ca chưa có ứng viên và chưa có người hỗ trợ.</p>}
      </footer>
    </form>}

    {mode === "add" && <>
      <div className="p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-zinc-900">Thêm ứng viên vào ca{free !== Infinity && <span className="font-normal text-zinc-600"> · còn {free} chỗ</span>}</h3>
        <input type="search" autoFocus aria-label="Tìm ứng viên để thêm" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên, MSSV hoặc lớp" className={`${inputClass} mt-3 min-h-11 md:min-h-0`} />
        {answersPending ? <div role="status" aria-label="Đang tải ứng viên" className="mt-3 h-40 animate-pulse rounded-lg bg-zinc-100" />
          : shownCandidates.length ? <ul className="mt-2 max-h-96 divide-y divide-zinc-100 overflow-y-auto">{shownCandidates.map(({ application, reason, otherSessionId }) => {
            const other = otherSessionId ? sessionById.get(otherSessionId) : null;
            return <li key={application.id}><label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-zinc-50">
              <input type="checkbox" className="size-4 shrink-0 accent-emerald-700" checked={picked.includes(application.id)} onChange={() => setPicked((value) => value.includes(application.id) ? value.filter((id) => id !== application.id) : [...value, application.id])} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-zinc-900">{application.full_name || "Chưa cung cấp họ tên"}</span><span className="block truncate text-xs text-zinc-500">{[application.class_name, application.student_code].filter(Boolean).join(" · ") || application.email || "Chưa có MSSV"}</span></span>
              {reason === "passed" ? <Badge tone="success">Đạt vòng {session.round - 1}</Badge> : reason === "preferred" ? <Badge tone="success">Đã chọn ca này</Badge> : other ? <Badge>Đã có ca {clock(other.start_time)}, {shortDate(other.start_time)}</Badge> : null}
            </label></li>;
          })}</ul>
          : <p className="mt-3 text-sm text-zinc-600">{search ? "Không tìm thấy ứng viên phù hợp." : "Mọi ứng viên của vị trí này đã ở trong ca, hoặc đơn đã kết thúc."}</p>}
      </div>
      <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-zinc-50 px-4 py-3 sm:px-5">
        <Button variant="primary" loading={busy} disabled={!picked.length || picked.length > free} onClick={() => void place(session, picked, `Đã thêm ${picked.length} người vào ca.`)}>{picked.length ? `Thêm ${picked.length} người` : "Thêm vào ca"}</Button>
        <Button disabled={busy} onClick={() => { setMode("rows"); setPicked([]); setSearch(""); }}>Hủy</Button>
        {picked.length > free && <p role="alert" className="text-sm text-rose-700">Ca chỉ còn {free} chỗ. Bỏ bớt {picked.length - free} người hoặc tăng sức chứa ở Sửa ca.</p>}
      </footer>
    </>}

    {mode === "rows" && <>
      <div className="flex min-h-13 flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2 sm:px-5">
        <p className="text-sm text-zinc-600"><strong className="font-semibold text-zinc-900">{session.capacity ? `${usedSeats(rows)}/${session.capacity} chỗ` : `${rows.length} người`}</strong>{present > 0 && ` · ${present} đã đến`}{absent > 0 && ` · ${absent} vắng`}</p>
        {canWrite && rows.length > 0 && (free > 0 ? <Button size="sm" icon="plus" onClick={() => { setMode("add"); }}>Thêm ứng viên</Button> : <Badge tone="warning">Đã đầy</Badge>)}
      </div>
      {rows.length ? <>
        <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_6.75rem_7.25rem_4.5rem_2.25rem] gap-3 bg-zinc-50 px-5 py-2 text-xs font-medium text-zinc-500 @lg:grid"><span>Ứng viên</span><span>Tham dự</span><span>Kết quả</span><span>Điểm</span></div>
        <ul className="divide-y divide-zinc-100">{rows.map((row) => {
          const applicant = applicationById.get(row.application_id);
          const name = nameOf(row.application_id);
          const draft = drafts[row.id];
          const isOpen = expanded === row.id;
          const hasNote = !!(draft?.comment ?? row.comment);
          return <li key={row.id} className={`px-4 py-2.5 sm:px-5 ${draft ? "bg-amber-50/60" : ""}`}>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.25rem] items-center gap-2 @lg:grid-cols-[minmax(0,1fr)_6.75rem_7.25rem_4.5rem_2.25rem] @lg:gap-3">
              <div className="col-span-2 min-w-0 @lg:col-span-1"><p className="truncate text-sm font-semibold text-zinc-900" title={name}>{name}</p><p className="truncate text-xs text-zinc-500">{[applicant?.student_code, applicant?.phone].filter(Boolean).join(" · ") || applicant?.email}</p></div>
              <div className="flex justify-end @lg:order-last"><Button variant="ghost" className={`size-11! px-0! @lg:size-9! ${hasNote ? "text-emerald-800" : ""}`} aria-expanded={isOpen} aria-label={`${isOpen ? "Thu gọn" : "Mở"} ghi chú và câu trả lời của ${name}`} title={hasNote ? "Đã có ghi chú" : "Ghi chú, câu trả lời, chuyển ca"} onClick={() => setExpanded(isOpen ? null : row.id)}><Icon name={isOpen ? "chevron-down" : "edit"} className={isOpen ? "rotate-180" : ""} /></Button></div>
              {canWrite ? <>
                <select aria-label={`Tham dự của ${name}`} value={draft?.status ?? row.status} onChange={(event) => edit(row, { status: event.target.value })} className={`${inputClass} min-h-11 px-2! @lg:min-h-0`}>{Object.entries(attendanceLabel).filter(([value]) => value !== "rescheduled" || row.status === value).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                <select aria-label={`Kết quả của ${name}`} value={draft?.result ?? row.result} onChange={(event) => edit(row, { result: event.target.value })} className={`${inputClass} min-h-11 px-2! @lg:min-h-0`}>{Object.entries(resultLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                <input type="number" min="0" max="99.99" step="0.01" inputMode="decimal" placeholder="Điểm" aria-label={`Điểm của ${name}`} value={draft?.score ?? row.score ?? ""} onChange={(event) => edit(row, { score: event.target.value })} className={`${inputClass} min-h-11 px-2! @lg:min-h-0`} />
              </> : <><span className="text-sm">{attendanceLabel[row.status] ?? row.status}</span><span className="text-sm">{resultLabel[row.result] ?? row.result}</span><span className="text-sm tabular-nums">{row.score ?? "—"}</span></>}
            </div>
            {isOpen && <div className="mt-3 pb-1">
              {canWrite ? <Field label="Ghi chú"><textarea rows={3} value={draft?.comment ?? row.comment ?? ""} onChange={(event) => edit(row, { comment: event.target.value })} className={inputClass} placeholder="Nhận xét sau phỏng vấn" /></Field> : <p className="whitespace-pre-wrap break-words text-sm text-zinc-700">{row.comment || "Chưa có ghi chú."}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {answers[row.application_id] ? <ApplicantAnswersModal applicantName={name} answers={answers[row.application_id]} /> : <span className="text-xs text-zinc-500">Đang tải câu trả lời…</span>}
                {canWrite && <>
                  {samePosition.some((item) => item.round === session.round) && <ActionMenu size="sm" label="Chuyển ca" disabled={busy} items={targetItems(samePosition.filter((item) => item.round === session.round && !assignments.some((other) => other.session_id === item.id && other.application_id === row.application_id)), 1)} onSelect={(id) => void move(row, id)} />}
                  <Button variant="danger" size="sm" disabled={busy} onClick={() => void removeRow(row)}>Gỡ khỏi ca</Button>
                </>}
              </div>
            </div>}
          </li>;
        })}</ul>
        {canWrite && <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-zinc-50 px-4 py-3 sm:px-5">
          <Button variant="primary" className="min-h-11 lg:min-h-0" loading={busy} disabled={!dirty.length} onClick={() => void saveAll()}>{busy ? "Đang lưu…" : "Lưu đánh giá"}</Button>
          {dirty.length > 0 ? <p role="status" className="text-sm text-amber-900">{dirty.length} người chưa lưu</p>
            : ready.length > 0 && <ActionMenu className="min-h-11 lg:min-h-0" label={`Chuyển ${ready.length} người Đạt sang vòng ${session.round + 1}`} disabled={busy}
              items={[...targetItems(nextSessions, ready.length), { key: CREATE, label: `Tạo ca vòng ${session.round + 1}…` }]}
              onSelect={(id) => { const target = sessionById.get(id); if (id === CREATE) onCreateRound(session.position_id ?? "", session.round + 1); else if (target) void place(target, ready, `Đã chuyển ${ready.length} người Đạt sang vòng ${target.round}.`); }} />}
        </footer>}
      </> : <EmptyState title="Ca này chưa có ứng viên" description={canWrite ? "Người đã chọn ca này khi nộp đơn sẽ đứng đầu danh sách." : undefined} action={canWrite && <Button variant="primary" icon="plus" onClick={() => { setMode("add"); }}>Thêm ứng viên</Button>} />}
    </>}
  </article>;
}
