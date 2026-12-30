"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { dueGroupLabel, dueLabel, fromDueInput, groupByDue, shortDue, type DueGroup } from "../../../lib/tasks/board";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { facebookUrlPattern } from "../roles";
import { TASKS_CHANGED, useLinkParams, useReloadOnAdminChange } from "../adminClient";
import { Badge } from "../ui/Badge";
import { Button, ButtonLink } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { EmptyState } from "../ui/EmptyState";
import { checkClass, Field, inputClass } from "../ui/Field";
import { FilterTabs } from "../ui/FilterTabs";
import { Icon } from "../ui/Icon";
import { Modal } from "../ui/Modal";
import { Notice } from "../ui/Notice";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Progress } from "../ui/Progress";
import { Toast, ToastButton } from "../ui/Toast";
import { EditTaskDrawer, memberName, NoteDrawer, TaskDetail, type AssigneeChanges, type TaskChanges } from "./TaskDetail";
import { kindLabel, type Assignee, type AssigneeStatus, type Member, type Task, type TaskKind } from "./types";

type Team = { id: string; name: string };
type Frame = { id: string; name: string };
type LoadedData = { clubId: string; tasks: Task[]; members: Member[]; memberTeams: Map<string, Set<string>>; teams: Team[]; frames: Frame[]; loadedAt: number; error: string };
type Sender = { clubId: string; configured: boolean; isMe: boolean; senderName: string | null; error: string };
type Message = { text: string; undo?: () => void };

const groupTone: Record<DueGroup, "danger" | "warning" | "neutral"> = { overdue: "danger", soon: "warning", later: "neutral" };
const inlineAction = "font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center";
const emptyForm = { title: "", description: "", due: "", teamId: "", kind: "general" as TaskKind, postUrl: "", frameId: "", allMembers: false };

async function callApi<T>(url: string, init?: RequestInit): Promise<{ data?: T; error?: string }> {
  try {
    const response = await fetch(url, init);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.error) return { error: result.error ?? "Yêu cầu không thành công." };
    return { data: result.data as T };
  } catch {
    return { error: "Không kết nối được máy chủ." };
  }
}

export function TasksManager() {
  const supabase = getSupabaseClient();
  const { id: clubId, role, teamId, can } = useCurrentAdminClub();
  const isOwner = role === "owner";
  const canWrite = isOwner || role === "admin";
  const canMail = can("mail");
  const [data, setData] = useState<LoadedData | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [sender, setSender] = useState<Sender | null>(null);
  const [senderKey, setSenderKey] = useState(0);
  const [filter, setFilter] = useState<"open" | "closed">("open");
  const [selectedId, setSelectedId] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [memberQuery, setMemberQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmTask, setConfirmTask] = useState<Task | null>(null);
  const [remindTask, setRemindTask] = useState<Task | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [noting, setNoting] = useState<{ task: Task; row: Assignee } | null>(null);
  const [formError, setFormError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Message | null>(null);

  useEffect(() => {
    if (!supabase || !clubId || !canWrite) return;
    let active = true;
    (async () => {
      const [taskResult, memberResult, teamResult, frameResult] = await Promise.all([
        supabase.from("tasks").select("id,title,description,due_at,status,kind,team_id,post_url,frame_id,task_assignees(member_id,status,note,completed_at)").eq("club_id", clubId).order("due_at", { ascending: true }),
        // Nhúng club_member_teams để biết đủ các ban của từng người (không chỉ ban chính).
        supabase.from("club_members").select("id,full_name,team_id,is_active,club_member_teams(team_id)").eq("club_id", clubId).order("full_name"),
        supabase.from("teams").select("id,name").eq("club_id", clubId).order("name"),
        supabase.from("avatar_frames").select("id,name").eq("club_id", clubId).order("name"),
      ]);
      if (!active) return;
      const failure = taskResult.error ?? memberResult.error ?? teamResult.error ?? frameResult.error;
      const memberRows = (memberResult.data ?? []) as unknown as (Member & { club_member_teams: { team_id: string }[] | null })[];
      // Tập ban luôn gồm ban chính, kể cả khi bảng tập chưa trả dòng nào.
      const memberTeams = new Map(memberRows.map((row) => [row.id, new Set([...(row.team_id ? [row.team_id] : []), ...(row.club_member_teams ?? []).map((item) => item.team_id)])]));
      const error = failure ? friendlyError(failure, "Không tải được danh sách việc. Vui lòng thử lại.") : "";
      // Tải lại mà lỗi thì giữ danh sách đang xem.
      setData((prev) => failure && prev?.clubId === clubId ? { ...prev, error } : {
        clubId, loadedAt: Date.now(), error,
        tasks: (taskResult.data ?? []) as unknown as Task[], members: memberRows, memberTeams, teams: (teamResult.data ?? []) as Team[], frames: (frameResult.data ?? []) as Frame[],
      });
    })();
    return () => { active = false; };
  }, [supabase, clubId, canWrite, reloadKey]);

  useEffect(() => {
    if (!clubId || !canWrite || !canMail) return;
    let active = true;
    (async () => {
      const result = await callApi<{ configured: boolean; isMe: boolean; senderName: string | null }>(`/api/admin/mail-sender?clubId=${encodeURIComponent(clubId)}`);
      if (!active) return;
      setSender({ clubId, configured: result.data?.configured ?? false, isMe: result.data?.isMe ?? false, senderName: result.data?.senderName ?? null, error: result.error ?? "" });
    })();
    return () => { active = false; };
  }, [clubId, canWrite, canMail, senderKey]);

  // Ban hoặc thành viên đổi ở tab khác: tải lại để danh sách người nhận/ban không bị cũ.
  useReloadOnAdminChange(() => setReloadKey((key) => key + 1));

  const loaded = data && data.clubId === clubId ? data : null;
  const senderState = sender && sender.clubId === clubId ? sender : null;
  const tasks = useMemo(() => loaded?.tasks ?? [], [loaded]);
  const members = useMemo(() => loaded?.members ?? [], [loaded]);
  const teams = useMemo(() => loaded?.teams ?? [], [loaded]);
  const memberTeams = useMemo(() => loaded?.memberTeams ?? new Map<string, Set<string>>(), [loaded]);
  const frames = useMemo(() => loaded?.frames ?? [], [loaded]);
  const loadedAt = loaded?.loadedAt ?? 0;
  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  // Ban chủ chốt chỉ giao việc trong ban của mình; Ban chủ nhiệm giao cho mọi ban.
  const canAssign = isOwner || !!teamId;
  const assignableTeams = isOwner ? teams : teams.filter((team) => team.id === teamId);
  const canAllMembers = isOwner || (can("facebook") && form.kind !== "general");
  const activeMembers = members.filter((member) => member.is_active && (isOwner || (!!teamId && !!memberTeams.get(member.id)?.has(teamId))));
  const query = memberQuery.trim().toLowerCase();
  const shownMembers = query ? activeMembers.filter((member) => member.full_name.toLowerCase().includes(query)) : activeMembers;
  const reload = () => { setReloadKey((key) => key + 1); window.dispatchEvent(new Event(TASKS_CHANGED)); };
  const resetMessages = () => { setError(""); setNotice(null); };

  // Mở từ Tổng quan hoặc nơi khác (?mo=<id việc>), hoặc vừa giao xong: mở đúng việc rồi cuộn tới khi dòng đó đã vẽ xong.
  const scrollTo = useRef("");
  const lookedFor = useRef("");
  useLinkParams("/manage-clubs/tasks", loaded, (params) => {
    const id = params.get("mo") ?? "";
    const task = tasks.find((item) => item.id === id);
    if (!task) {
      // Danh sách đang giữ có thể cũ hơn việc vừa giao: tải lại một lần rồi tìm tiếp.
      if (id && lookedFor.current !== id) { lookedFor.current = id; setReloadKey((key) => key + 1); }
      return false;
    }
    scrollTo.current = task.id;
    setFilter(task.status); setSelectedId(task.id);
    return true;
  });
  useEffect(() => {
    const row = scrollTo.current && selectedId === scrollTo.current ? document.getElementById(`task-${selectedId}`) : null;
    if (!row) return;
    scrollTo.current = "";
    // Đợi phần chi tiết mở hết (250ms), nếu không việc ở cuối danh sách chưa đủ chỗ để cuộn lên.
    window.setTimeout(() => row.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 260);
  });

  function openCreate() {
    if (creating) return;
    setCreating(true); setFormError(""); resetMessages();
    setReloadKey((key) => key + 1); // khung hoặc thành viên vừa thêm ở mục khác
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canWrite || !canAssign) return;
    const due = fromDueInput(form.due);
    if (!due) { setFormError("Hãy chọn hạn chót hợp lệ."); return; }
    const allMembers = form.allMembers && canAllMembers;
    if (!allMembers && !memberIds.length && !form.teamId) { setFormError("Hãy chọn ít nhất một người nhận hoặc một ban."); return; }
    const postUrl = form.postUrl.trim();
    if (form.kind === "engagement" && !facebookUrlPattern.test(postUrl)) { setFormError("Việc tương tác cần link bài viết Facebook, bắt đầu bằng https://facebook.com/ hoặc https://fb.com/."); return; }
    setBusy("create"); setFormError(""); resetMessages();
    const { data: newId, error: rpcError } = await supabase.rpc("create_task", {
      p_club_id: clubId, p_title: form.title.trim(), p_description: form.description.trim() || null,
      p_due_at: due, p_member_ids: memberIds, p_team_id: form.teamId || null,
      p_kind: form.kind, p_post_url: form.kind === "engagement" ? postUrl : null, p_frame_id: form.kind === "avatar" ? form.frameId || null : null, p_all_members: allMembers,
    });
    setBusy("");
    if (rpcError) { setFormError(friendlyError(rpcError, "Không giao được việc. Vui lòng thử lại.")); return; }
    setForm(emptyForm); setMemberIds([]); setMemberQuery(""); setFilter("open"); setCreating(false);
    if (typeof newId === "string") { setSelectedId(newId); scrollTo.current = newId; }
    setNotice({ text: "Đã giao việc. Người nhận sẽ thấy việc này ở trang cá nhân của họ." });
    reload();
  }

  function toggleMember(id: string) {
    setMemberIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  /** Trả câu lỗi, hoặc chuỗi rỗng khi đã lưu. */
  async function saveAssignee(task: Task, row: Assignee, changes: AssigneeChanges) {
    if (!supabase) return "Không cập nhật được trạng thái người nhận.";
    setBusy(`assignee:${row.member_id}`); resetMessages();
    const { data: updated, error: updateError } = await supabase.from("task_assignees").update(changes).eq("task_id", task.id).eq("member_id", row.member_id).select("member_id");
    setBusy("");
    if (updateError) return friendlyError(updateError, "Không cập nhật được trạng thái người nhận.");
    if (!updated?.length) return "Không cập nhật được: bạn không có quyền hoặc người nhận không còn trong việc này.";
    setNotice({ text: "Đã cập nhật người nhận." });
    reload();
    return "";
  }

  async function changeStatus(task: Task, row: Assignee, status: AssigneeStatus) {
    const problem = await saveAssignee(task, row, { status });
    if (problem) { setError(problem); return; }
    // Đang "Xong" mà đổi rồi hoàn tác thì giờ xong bị ghi mới (có thể thành trễ hạn), nên không cho hoàn tác.
    if (row.status !== "done") setNotice({ text: "Đã cập nhật người nhận.", undo: () => void saveAssignee(task, row, { status: row.status }).then(setError) });
  }

  async function saveNote(note: string | null) {
    if (!noting) return "";
    const problem = await saveAssignee(noting.task, noting.row, { note });
    if (!problem) setNoting(null);
    return problem;
  }

  async function editTask(task: Task, changes: TaskChanges) {
    if (!supabase) return "Không lưu được việc. Vui lòng thử lại.";
    setBusy("edit"); resetMessages();
    const { data: updated, error: updateError } = await supabase.from("tasks").update(changes).eq("id", task.id).select("id");
    setBusy("");
    if (updateError) return friendlyError(updateError, "Không lưu được việc. Vui lòng thử lại.");
    if (!updated?.length) return "Không lưu được: bạn không có quyền hoặc việc không còn tồn tại.";
    setEditing(null); setNotice({ text: "Đã lưu thay đổi." });
    reload();
    return "";
  }

  async function setTaskStatus(task: Task, status: "open" | "closed") {
    if (!supabase) return;
    setBusy("status"); resetMessages();
    const { data: updated, error: updateError } = await supabase.from("tasks").update({ status }).eq("id", task.id).select("id");
    setBusy("");
    if (updateError) { setError(friendlyError(updateError, "Không cập nhật được việc.")); return; }
    if (!updated?.length) { setError("Không cập nhật được: bạn không có quyền hoặc việc không còn tồn tại."); return; }
    setNotice({ text: status === "closed" ? "Đã đóng việc." : "Đã mở lại việc.", undo: () => void setTaskStatus(task, status === "closed" ? "open" : "closed") });
    reload();
  }

  async function deleteTask() {
    if (!supabase || !confirmTask) return;
    setBusy("delete"); resetMessages();
    const { data: deleted, error: deleteError } = await supabase.from("tasks").delete().eq("id", confirmTask.id).select("id");
    setBusy(""); setConfirmTask(null);
    if (deleteError) { setError(friendlyError(deleteError, "Không xóa được việc.")); return; }
    if (!deleted?.length) { setError("Không xóa được: bạn không có quyền hoặc việc không còn tồn tại."); return; }
    setSelectedId(""); setEditing(null); setNotice({ text: "Đã xóa việc." });
    reload();
  }

  // Người máy chủ sẽ nhắc: còn chờ và đang hoạt động.
  const waiting = (task: Task) => task.task_assignees.filter((row) => row.status === "pending" && memberById.get(row.member_id)?.is_active).length;

  async function remindNow(task: Task) {
    setRemindTask(null);
    setBusy(`remind:${task.id}`); resetMessages();
    const result = await callApi<{ sent: number; failed: number; noEmail: number }>("/api/admin/tasks/remind", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId, taskId: task.id }) });
    setBusy("");
    if (result.error || !result.data) { setError(result.error ?? "Không gửi được mail nhắc."); return; }
    const { sent, failed, noEmail } = result.data;
    setNotice({ text: `Đã gửi nhắc ${sent} người${failed ? `, ${failed} người gửi lỗi` : ""}${noEmail ? `, ${noEmail} người chưa có email` : ""}.` });
    reload();
  }

  async function connectMyGmail() {
    setBusy("sender"); resetMessages();
    const result = await callApi<unknown>("/api/admin/mail-sender", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId }) });
    setBusy("");
    if (result.error) { setError(result.error); return; }
    setNotice({ text: "Đã dùng Gmail của bạn để gửi nhắc việc." });
    setSenderKey((key) => key + 1);
  }

  const loading = !loaded;
  // Không có quyền Gửi mail thì không biết trạng thái Gmail; để máy chủ quyết định khi gửi.
  const canRemind = !canMail || senderState?.configured !== false;
  const showCreate = canWrite && canAssign;

  const createForm = <form onSubmit={(event) => void createTask(event)} className="space-y-4">
    <p className="text-[14px] text-muted">Chọn người nhận và/hoặc cả ban (chỉ tính thành viên đang hoạt động).{!isOwner && " Bạn chỉ giao được cho thành viên trong ban của mình."}</p>
    <Field label="Tiêu đề"><input required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClass} placeholder="Ví dụ: Nộp bản thiết kế poster" /></Field>
    <Field label="Mô tả"><textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className={inputClass} placeholder="Yêu cầu chi tiết (không bắt buộc)" /></Field>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Loại việc"><select value={form.kind} onChange={(event) => { const kind = event.target.value as TaskKind; setForm({ ...form, kind, allMembers: form.allMembers && (isOwner || (can("facebook") && kind !== "general")) }); }} className={inputClass}>{(Object.keys(kindLabel) as TaskKind[]).map((value) => <option key={value} value={value}>{kindLabel[value]}</option>)}</select></Field>
      <Field label="Hạn chót (giờ Việt Nam)"><input required type="datetime-local" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} className={inputClass} /></Field>
    </div>
    {form.kind === "engagement" && <Field label="Link bài viết Facebook" hint="Thành viên react hoặc bình luận bài này. Sau đó dùng bookmarklet để đối chiếu."><input required type="url" value={form.postUrl} onChange={(event) => setForm({ ...form, postUrl: event.target.value })} className={inputClass} placeholder="https://facebook.com/..." /></Field>}
    {form.kind === "avatar" && <Field label="Khung avatar" hint={frames.length ? "Khung được chọn sẽ hiện nút “Tạo avatar khung” ở trang cá nhân của người nhận." : <>CLB chưa có khung nào. <Link href="/manage-clubs/frames" className="font-medium text-primary underline underline-offset-2">Tải khung lên ở mục Khung avatar</Link>.</>}><select value={form.frameId} onChange={(event) => setForm({ ...form, frameId: event.target.value })} className={inputClass}><option value="">Chưa chọn khung</option>{frames.map((frame) => <option key={frame.id} value={frame.id}>{frame.name}</option>)}</select></Field>}
    <Field label="Giao cho cả ban"><select value={form.teamId} onChange={(event) => setForm({ ...form, teamId: event.target.value })} className={inputClass}><option value="">Không giao theo ban</option>{assignableTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></Field>
    {canAllMembers && <label className="flex cursor-pointer items-start gap-2 max-lg:min-h-11"><input type="checkbox" checked={form.allMembers} onChange={(event) => setForm({ ...form, allMembers: event.target.checked })} className={`${checkClass} mt-0.5`} /><span>Giao cho tất cả thành viên đang hoạt động<span className="block text-xs text-muted">Gộp thêm với người và ban đã chọn.</span></span></label>}
    <fieldset className="min-w-0"><legend className="text-[14px] font-semibold">Giao cho từng người ({memberIds.length} đã chọn)</legend>
      <input type="search" aria-label="Tìm thành viên" value={memberQuery} onChange={(event) => setMemberQuery(event.target.value)} className={`${inputClass} mt-[5px]`} placeholder="Gõ tên để lọc" />
      {shownMembers.length ? <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto border-y border-line">{shownMembers.map((member) => <li key={member.id}><label className="flex cursor-pointer items-center gap-2.5 px-1 py-2 transition-colors duration-100 hover:bg-canvas max-lg:min-h-11"><input type="checkbox" checked={memberIds.includes(member.id)} onChange={() => toggleMember(member.id)} className={checkClass} /><span className="min-w-0 break-words">{member.full_name}</span></label></li>)}</ul> : <p className="mt-2 text-[14px] text-muted">{loading ? "Đang tải thành viên…" : isOwner || teamId ? "Không có thành viên phù hợp." : "Chưa có thành viên."}</p>}
    </fieldset>
    <div className={drawerActions}>
      {formError && <Notice tone="error" className="mb-0! w-full">{formError}</Notice>}
      <Button type="submit" variant="primary" loading={busy === "create"} disabled={!supabase}>{busy === "create" ? "Đang giao…" : "Giao việc"}</Button>
      <Button onClick={() => setCreating(false)} disabled={busy === "create"}>Hủy</Button>
    </div>
  </form>;

  const openTasks = tasks.filter((task) => task.status === "open");
  const closedTasks = tasks.filter((task) => task.status === "closed").sort((a, b) => b.due_at.localeCompare(a.due_at));
  const groups: { key: DueGroup | "closed"; tasks: Task[] }[] = filter === "open" ? groupByDue(openTasks, loadedAt) : closedTasks.length ? [{ key: "closed", tasks: closedTasks }] : [];

  const remindButton = (task: Task) => {
    const count = waiting(task);
    if (!count) return null;
    return <Button size="sm" icon="mail" loading={busy === `remind:${task.id}`} disabled={!canRemind || busy.startsWith("remind:")} title={canRemind ? undefined : "Chưa chọn Gmail gửi nhắc"} aria-label={`Nhắc ${count} người: ${task.title}`} onClick={() => setRemindTask(task)}>{busy === `remind:${task.id}` ? "Đang gửi…" : `Nhắc ${count} người`}</Button>;
  };

  function taskRow(task: Task, group: DueGroup | "closed") {
    const total = task.task_assignees.length;
    const done = task.task_assignees.filter((row) => row.status === "done").length;
    const expanded = task.id === selectedId;
    const detailId = `task-detail-${task.id}`;
    const scope = task.team_id ? teams.find((team) => team.id === task.team_id)?.name ?? "Ban đã xóa" : "Cấp CLB";
    const due = group === "closed" ? `Hạn ${shortDue(task.due_at, loadedAt)}` : dueLabel(task.due_at, loadedAt);
    return <li key={task.id} id={`task-${task.id}`} className="scroll-mt-20 border-b border-line lg:scroll-mt-4">
      {/* Cả dòng bấm được: nút mũi tên phủ lớp bấm lên dòng, nút hành động nằm trên lớp đó. */}
      <div className="relative -mx-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 rounded-lg px-3 py-3 transition-colors duration-100 hover:bg-canvas lg:grid-cols-[minmax(0,1fr)_110px_15.5rem_2rem]">
        <div className="min-w-0">
          <p className="break-words text-base font-semibold">{task.title}</p>
          <p className="mt-0.5 break-words text-[14px] text-muted">{scope}{task.kind !== "general" && ` · ${kindLabel[task.kind]}`} · {group === "soon" ? <Badge tone="warning">{due}</Badge> : <span className={group === "overdue" ? "font-semibold text-danger" : ""}>{due}</span>}</p>
        </div>
        <button type="button" aria-expanded={expanded} aria-controls={expanded ? detailId : undefined} aria-label={`Chi tiết việc ${task.title}`} onClick={() => setSelectedId(expanded ? "" : task.id)} className="flex size-11 items-center justify-center self-start text-muted after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary lg:order-last lg:size-8 lg:self-center">
          <Icon name="chevron-down" className={`transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
        </button>
        <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-2 lg:contents">
          <p className="w-[110px] whitespace-nowrap text-[14px] tabular-nums text-muted">{done}/{total} người xong<Progress value={total ? done / total : 0} tone={group === "overdue" && done < total ? "red" : "blue"} className="mt-1" /></p>
          <div className="relative flex flex-wrap gap-2 empty:hidden lg:justify-end lg:empty:flex">
            {task.kind !== "general" && <ButtonLink href="/manage-clubs/scan" size="sm" aria-label={`Đối chiếu: ${task.title}`}>Đối chiếu</ButtonLink>}
            {task.status === "open" && remindButton(task)}
          </div>
        </div>
      </div>
      {expanded && <div id={detailId} className="grid grid-rows-[1fr] transition-[grid-template-rows] duration-250 ease-out starting:grid-rows-[0fr]"><div className="min-h-0 overflow-y-clip">
        <div className="pb-6 pt-1">
          <TaskDetail task={task} frameName={frames.find((frame) => frame.id === task.frame_id)?.name ?? null} memberById={memberById} busy={busy}
            onEdit={() => { resetMessages(); setEditing(task); }} onStatus={() => void setTaskStatus(task, task.status === "open" ? "closed" : "open")}
            onAssigneeStatus={(row, status) => void changeStatus(task, row, status)} onAssigneeNote={(row) => { resetMessages(); setNoting({ task, row }); }} />
        </div>
      </div></div>}
    </li>;
  }

  const senderText = !senderState ? "Đang kiểm tra Gmail gửi nhắc…" : senderState.error ? `Không đọc được Gmail gửi nhắc: ${senderState.error}` : senderState.configured ? null : "Chưa chọn Gmail gửi nhắc nên chưa gửi được mail nhắc.";

  return <section>
    <PageHeader title="Giao việc" description="Việc gấp nằm trên cùng. Mở một việc để xem từng người, sửa hạn hoặc đóng việc." actions={showCreate && <Button variant="primary" icon="plus" onClick={openCreate} aria-expanded={creating}>Giao việc</Button>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice(null)} action={notice.undo && <ToastButton onClick={() => { setNotice(null); notice.undo?.(); }}>Hoàn tác</ToastButton>}>{notice.text}</Toast>}
    {!supabase && <Notice tone="warning">Thiếu cấu hình Supabase.</Notice>}
    {!canWrite && <Notice tone="warning">Chỉ Ban chủ nhiệm và Ban chủ chốt được giao việc.</Notice>}
    {loaded?.error && <Notice tone="error" action={<Button size="sm" onClick={reload}>Tải lại</Button>}>{loaded.error}</Notice>}
    {canWrite && !canAssign && <Notice tone="warning">Bạn chưa thuộc ban nào nên chưa giao việc được. Hãy nhờ Chủ nhiệm xếp bạn vào một ban.</Notice>}

    {canWrite && <div className="mb-3 flex items-start gap-2 text-[14px] text-muted">
      <Icon name="mail" className={`mt-[3px] shrink-0 max-lg:mt-3.5 ${canMail && senderState && !senderState.configured ? "text-warning-ink" : ""}`} />
      {canMail ? <p role="status" className="min-w-0 break-words max-lg:py-2.5">
        {senderText ? <span className={senderState ? "text-warning-ink" : ""}>{senderText}</span> : <>Mail nhắc gửi từ Gmail của <span className="font-semibold text-ink">{senderState?.isMe ? "bạn" : senderState?.senderName ?? "một thành viên quản trị"}</span>, 8 giờ sáng mỗi ngày.</>}
        {senderState && !senderState.isMe && <> <button type="button" disabled={busy === "sender"} onClick={() => void connectMyGmail()} className={inlineAction}>{busy === "sender" ? "Đang lưu…" : "Dùng Gmail của tôi"}</button></>}
        {senderState && <> · <Link href="/manage-clubs/mail" className={inlineAction}>Kết nối Gmail</Link></>}
      </p> : <p className="min-w-0 max-lg:py-2.5">Bạn chưa có quyền Gửi mail nên không chọn được Gmail gửi nhắc. Nếu CLB đã chọn, bạn vẫn nhắc được việc của mình.</p>}
    </div>}

    {canWrite && supabase && <>
      <div className="flex items-center gap-1 border-b border-line">
        <div className="-mb-px min-w-0 flex-1"><FilterTabs label="Lọc việc" value={filter} onChange={setFilter} options={[{ value: "open", label: "Đang mở", count: loaded ? openTasks.length : undefined }, { value: "closed", label: "Đã đóng", count: loaded ? closedTasks.length : undefined }]} /></div>
        <Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại danh sách việc" title="Tải lại" onClick={reload} />
      </div>
      {loading ? <div role="status" aria-label="Đang tải việc" className="space-y-4 py-5">{[0, 1, 2].map((item) => <div key={item} className="h-12 animate-pulse rounded-lg bg-wash" />)}</div>
        : groups.length ? groups.map((group) => {
          const list = <ul>{group.tasks.map((task) => taskRow(task, group.key))}</ul>;
          return group.key === "closed" ? <div key="closed">{list}</div>
            : <Panel key={group.key} className="mt-6 not-first:mt-9" padded={false} title={<span className="flex items-center gap-2">{dueGroupLabel[group.key]}<Badge tone={groupTone[group.key]}>{group.tasks.length}</Badge></span>}>{list}</Panel>;
        })
        : (tasks.length > 0 || !loaded.error) && <EmptyState title={tasks.length ? (filter === "open" ? "Chưa có việc nào đang mở" : "Chưa có việc nào đã đóng") : "Chưa có việc nào"} description={tasks.length ? undefined : "Giao việc đầu tiên cho thành viên hoặc cả ban."} action={!tasks.length && showCreate && <Button icon="plus" onClick={openCreate}>Giao việc</Button>} />}
    </>}

    {showCreate && <Drawer open={creating} title="Giao việc mới" onClose={() => { if (busy !== "create") setCreating(false); }}>{createForm}</Drawer>}
    {editing && <EditTaskDrawer key={editing.id} task={editing} busy={busy === "edit"} onSave={(changes) => editTask(editing, changes)} onClose={() => setEditing(null)} onDelete={() => setConfirmTask(editing)} />}
    {noting && <NoteDrawer row={noting.row} name={memberName(memberById, noting.row)} busy={busy === `assignee:${noting.row.member_id}`} onSave={saveNote} onClose={() => setNoting(null)} />}
    {remindTask && <Modal title={`Nhắc ${waiting(remindTask)} người`} onClose={() => setRemindTask(null)} footer={<><Button data-autofocus="" onClick={() => setRemindTask(null)}>Hủy</Button><Button variant="primary" icon="mail" onClick={() => void remindNow(remindTask)}>Nhắc {waiting(remindTask)} người</Button></>}>
      <p className="break-words">Gửi mail nhắc việc “{remindTask.title}” cho {waiting(remindTask)} người chưa xong?</p>
    </Modal>}
    {confirmTask && <Modal title={`Xóa việc “${confirmTask.title}”?`} busy={busy === "delete"} onClose={() => setConfirmTask(null)} footer={<><Button data-autofocus="" disabled={busy === "delete"} onClick={() => setConfirmTask(null)}>Hủy</Button><Button variant="danger-solid" loading={busy === "delete"} onClick={() => void deleteTask()}>{busy === "delete" ? "Đang xóa…" : "Xóa việc"}</Button></>}>
      <p>Việc và trạng thái của {confirmTask.task_assignees.length} người nhận sẽ bị xóa, bảng đóng góp cũng không còn tính việc này. Nếu chỉ muốn ngừng nhắc, hãy chọn “Đóng việc” thay vì xóa.</p>
    </Modal>}
  </section>;
}
