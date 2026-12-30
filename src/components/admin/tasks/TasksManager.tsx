"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { dueGroupLabel, dueLabel, fromDueInput, groupByDue, shortDue, type DueGroup } from "../../../lib/tasks/board";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { facebookUrlPattern } from "../roles";
import { TASKS_CHANGED, useReloadOnAdminChange } from "../adminClient";
import { useDialog } from "../useDialog";
import { Badge } from "../ui/Badge";
import { Button, ButtonLink } from "../ui/Button";
import { CreatePanel } from "../ui/CreatePanel";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { FilterTabs } from "../ui/FilterTabs";
import { Icon } from "../ui/Icon";
import { Notice } from "../ui/Notice";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Toast } from "../ui/Toast";
import { TaskDetail, type TaskChanges } from "./TaskDetail";
import { kindLabel, type Assignee, type AssigneeStatus, type Member, type Task, type TaskKind } from "./types";

type Team = { id: string; name: string };
type Frame = { id: string; name: string };
type LoadedData = { clubId: string; tasks: Task[]; members: Member[]; memberTeams: Map<string, Set<string>>; teams: Team[]; frames: Frame[]; loadedAt: number; error: string };
type Sender = { clubId: string; configured: boolean; isMe: boolean; senderName: string | null; error: string };

const groupTone: Record<DueGroup, "danger" | "warning" | "neutral"> = { overdue: "danger", soon: "warning", later: "neutral" };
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
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dialogRef = useDialog<HTMLDivElement>(() => { if (busy !== "delete") setConfirmTask(null); }, !!confirmTask);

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
      setData({
        clubId, loadedAt: Date.now(), error: failure ? friendlyError(failure, "Không tải được danh sách việc. Vui lòng thử lại.") : "",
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
  const resetMessages = () => { setError(""); setNotice(""); };

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canWrite || !canAssign) return;
    const due = fromDueInput(form.due);
    if (!due) { setError("Hãy chọn hạn chót hợp lệ."); return; }
    const allMembers = form.allMembers && canAllMembers;
    if (!allMembers && !memberIds.length && !form.teamId) { setError("Hãy chọn ít nhất một người nhận hoặc một ban."); return; }
    const postUrl = form.postUrl.trim();
    if (form.kind === "engagement" && !facebookUrlPattern.test(postUrl)) { setError("Việc tương tác cần link bài viết Facebook, bắt đầu bằng https://facebook.com/ hoặc https://fb.com/."); return; }
    setBusy("create"); resetMessages();
    const { data: newId, error: rpcError } = await supabase.rpc("create_task", {
      p_club_id: clubId, p_title: form.title.trim(), p_description: form.description.trim() || null,
      p_due_at: due, p_member_ids: memberIds, p_team_id: form.teamId || null,
      p_kind: form.kind, p_post_url: form.kind === "engagement" ? postUrl : null, p_frame_id: form.kind === "avatar" ? form.frameId || null : null, p_all_members: allMembers,
    });
    setBusy("");
    if (rpcError) { setError(friendlyError(rpcError, "Không giao được việc. Vui lòng thử lại.")); return; }
    setForm(emptyForm); setMemberIds([]); setMemberQuery(""); setFilter("open"); setCreating(false);
    if (typeof newId === "string") setSelectedId(newId);
    setNotice("Đã giao việc. Người nhận sẽ thấy việc này ở trang cá nhân của họ.");
    reload();
  }

  function toggleMember(id: string) {
    setMemberIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function saveAssignee(task: Task, row: Assignee, changes: { status?: AssigneeStatus; note?: string | null }) {
    if (!supabase) return false;
    setBusy(`assignee:${row.member_id}`); resetMessages();
    const { data: updated, error: updateError } = await supabase.from("task_assignees").update(changes).eq("task_id", task.id).eq("member_id", row.member_id).select("member_id");
    setBusy("");
    if (updateError) { setError(friendlyError(updateError, "Không cập nhật được trạng thái người nhận.")); return false; }
    if (!updated?.length) { setError("Không cập nhật được: bạn không có quyền hoặc người nhận không còn trong việc này."); return false; }
    setNotice("Đã cập nhật người nhận.");
    reload();
    return true;
  }

  async function editTask(task: Task, changes: TaskChanges) {
    if (!supabase) return false;
    setBusy("edit"); resetMessages();
    const { data: updated, error: updateError } = await supabase.from("tasks").update(changes).eq("id", task.id).select("id");
    setBusy("");
    if (updateError) { setError(friendlyError(updateError, "Không lưu được việc. Vui lòng thử lại.")); return false; }
    if (!updated?.length) { setError("Không lưu được: bạn không có quyền hoặc việc không còn tồn tại."); return false; }
    setNotice("Đã lưu thay đổi.");
    reload();
    return true;
  }

  async function setTaskStatus(task: Task, status: "open" | "closed") {
    if (!supabase) return;
    setBusy("status"); resetMessages();
    const { data: updated, error: updateError } = await supabase.from("tasks").update({ status }).eq("id", task.id).select("id");
    setBusy("");
    if (updateError) { setError(friendlyError(updateError, "Không cập nhật được việc.")); return; }
    if (!updated?.length) { setError("Không cập nhật được: bạn không có quyền hoặc việc không còn tồn tại."); return; }
    setNotice(status === "closed" ? "Đã đóng việc." : "Đã mở lại việc.");
    reload();
  }

  async function deleteTask() {
    if (!supabase || !confirmTask) return;
    setBusy("delete"); resetMessages();
    const { data: deleted, error: deleteError } = await supabase.from("tasks").delete().eq("id", confirmTask.id).select("id");
    setBusy(""); setConfirmTask(null);
    if (deleteError) { setError(friendlyError(deleteError, "Không xóa được việc.")); return; }
    if (!deleted?.length) { setError("Không xóa được: bạn không có quyền hoặc việc không còn tồn tại."); return; }
    setSelectedId(""); setNotice("Đã xóa việc.");
    reload();
  }

  // Người máy chủ sẽ nhắc: còn chờ và đang hoạt động.
  const waiting = (task: Task) => task.task_assignees.filter((row) => row.status === "pending" && memberById.get(row.member_id)?.is_active).length;

  async function remindNow(task: Task) {
    if (!window.confirm(`Gửi mail nhắc việc “${task.title}” cho ${waiting(task)} người chưa xong?`)) return;
    setBusy(`remind:${task.id}`); resetMessages();
    const result = await callApi<{ sent: number; failed: number; noEmail: number }>("/api/admin/tasks/remind", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId, taskId: task.id }) });
    setBusy("");
    if (result.error || !result.data) { setError(result.error ?? "Không gửi được mail nhắc."); return; }
    const { sent, failed, noEmail } = result.data;
    setNotice(`Đã gửi nhắc ${sent} người${failed ? `, ${failed} người gửi lỗi` : ""}${noEmail ? `, ${noEmail} người chưa có email` : ""}.`);
    reload();
  }

  async function connectMyGmail() {
    setBusy("sender"); resetMessages();
    const result = await callApi<unknown>("/api/admin/mail-sender", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId }) });
    setBusy("");
    if (result.error) { setError(result.error); return; }
    setNotice("Đã dùng Gmail của bạn để gửi nhắc việc.");
    setSenderKey((key) => key + 1);
  }

  const loading = !loaded;
  // Không có quyền Gửi mail thì không biết trạng thái Gmail; để máy chủ quyết định khi gửi.
  const canRemind = !canMail || senderState?.configured !== false;
  const showCreate = canWrite && canAssign;

  const createForm = <form onSubmit={(event) => void createTask(event)} className="space-y-5">
    <p className="text-xs text-zinc-500">Chọn người nhận và/hoặc cả ban (chỉ tính thành viên đang hoạt động).{!isOwner && " Bạn chỉ giao được cho thành viên trong ban của mình."}</p>
    <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Field label="Tiêu đề"><input required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClass} placeholder="Ví dụ: Nộp bản thiết kế poster" data-autofocus /></Field>
        <Field label="Mô tả"><textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className={inputClass} placeholder="Yêu cầu chi tiết (không bắt buộc)" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Loại việc"><select value={form.kind} onChange={(event) => { const kind = event.target.value as TaskKind; setForm({ ...form, kind, allMembers: form.allMembers && (isOwner || (can("facebook") && kind !== "general")) }); }} className={inputClass}>{(Object.keys(kindLabel) as TaskKind[]).map((value) => <option key={value} value={value}>{kindLabel[value]}</option>)}</select></Field>
          <Field label="Hạn chót (giờ Việt Nam)"><input required type="datetime-local" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} className={inputClass} /></Field>
        </div>
        {form.kind === "engagement" && <Field label="Link bài viết Facebook" hint="Thành viên react hoặc bình luận bài này. Sau đó dùng bookmarklet để đối chiếu."><input required type="url" value={form.postUrl} onChange={(event) => setForm({ ...form, postUrl: event.target.value })} className={inputClass} placeholder="https://facebook.com/..." /></Field>}
        {form.kind === "avatar" && <Field label="Khung avatar" hint={frames.length ? "Khung được chọn sẽ hiện nút “Tạo avatar khung” ở trang cá nhân của người nhận." : <>CLB chưa có khung nào. <Link href="/manage-clubs/frames" className="font-medium text-emerald-800 underline">Tải khung lên ở mục Khung avatar</Link>.</>}><select value={form.frameId} onChange={(event) => setForm({ ...form, frameId: event.target.value })} className={inputClass}><option value="">Chưa chọn khung</option>{frames.map((frame) => <option key={frame.id} value={frame.id}>{frame.name}</option>)}</select></Field>}
        <Field label="Giao cho cả ban"><select value={form.teamId} onChange={(event) => setForm({ ...form, teamId: event.target.value })} className={inputClass}><option value="">Không giao theo ban</option>{assignableTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></Field>
        {canAllMembers && <label className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" checked={form.allMembers} onChange={(event) => setForm({ ...form, allMembers: event.target.checked })} className="mt-0.5 shrink-0" /><span>Giao cho tất cả thành viên đang hoạt động<span className="block text-xs text-zinc-500">Gộp thêm với người và ban đã chọn.</span></span></label>}
      </div>
      <fieldset className="min-w-0 text-sm"><legend className="font-medium text-zinc-800">Giao cho từng người ({memberIds.length} đã chọn)</legend>
        <input type="search" aria-label="Tìm thành viên" value={memberQuery} onChange={(event) => setMemberQuery(event.target.value)} className={`${inputClass} mt-1`} placeholder="Gõ tên để lọc" />
        <div className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-zinc-300">{shownMembers.length ? <ul className="divide-y divide-zinc-100">{shownMembers.map((member) => <li key={member.id}><label className="flex cursor-pointer items-start gap-2 px-3 py-2 hover:bg-zinc-50"><input type="checkbox" checked={memberIds.includes(member.id)} onChange={() => toggleMember(member.id)} className="mt-0.5 shrink-0" /><span className="min-w-0 break-words">{member.full_name}</span></label></li>)}</ul> : <p className="p-3 text-xs text-zinc-500">{loading ? "Đang tải thành viên…" : isOwner || teamId ? "Không có thành viên phù hợp." : "Chưa có thành viên."}</p>}</div>
      </fieldset>
    </div>
    <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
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
    return <Button size="sm" icon="mail" loading={busy === `remind:${task.id}`} disabled={!canRemind || busy.startsWith("remind:")} title={canRemind ? undefined : "Chưa chọn Gmail gửi nhắc"} aria-label={`Nhắc ${count} người: ${task.title}`} onClick={() => void remindNow(task)}>{busy === `remind:${task.id}` ? "Đang gửi…" : `Nhắc ${count} người`}</Button>;
  };

  // Đang mở ô sửa việc hoặc ghi chú: hỏi trước khi thu gọn, vì nội dung đang gõ sẽ mất.
  const canLeaveDetail = () => !document.getElementById(`task-detail-${selectedId}`)?.querySelector("form") || window.confirm("Bạn đang sửa dở và chưa lưu. Bỏ nội dung đang nhập?");

  function taskRow(task: Task, group: DueGroup | "closed") {
    const total = task.task_assignees.length;
    const done = task.task_assignees.filter((row) => row.status === "done").length;
    const expanded = task.id === selectedId;
    const detailId = `task-detail-${task.id}`;
    const scope = task.team_id ? teams.find((team) => team.id === task.team_id)?.name ?? "Ban đã xóa" : "Cấp CLB";
    const overdue = group === "overdue";
    const action = task.kind !== "general" ? <ButtonLink href="/manage-clubs/scan" size="sm" icon="external" aria-label={`Đối chiếu: ${task.title}`}>Đối chiếu</ButtonLink> : task.status === "open" ? remindButton(task) : null;
    return <li key={task.id} className={expanded ? "bg-zinc-50/70" : ""}>
      {/* Cả dòng bấm được: nút mũi tên phủ lớp bấm lên dòng, nút hành động nằm trên lớp đó. */}
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-zinc-50 sm:px-5 lg:grid-cols-[minmax(0,1fr)_8.5rem_8rem_9rem_2rem]">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-zinc-900">{task.title}</p>
          <p className="break-words text-xs text-zinc-500">{scope}{task.kind !== "general" && ` · ${kindLabel[task.kind]}`}</p>
        </div>
        <button type="button" aria-expanded={expanded} aria-controls={expanded ? detailId : undefined} aria-label={`Chi tiết việc ${task.title}`} onClick={() => { if (canLeaveDetail()) setSelectedId(expanded ? "" : task.id); }} className="flex size-10 items-center justify-center justify-self-end rounded-lg text-zinc-500 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-emerald-600 lg:order-last lg:size-8">
          <Icon name="chevron-down" className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
        <p className={`text-[13px] tabular-nums ${overdue ? "font-semibold text-rose-700" : "text-zinc-600"}`}>{group === "closed" ? `Hạn ${shortDue(task.due_at, loadedAt)}` : dueLabel(task.due_at, loadedAt)}</p>
        <div className="w-28 justify-self-end lg:w-auto lg:justify-self-stretch">
          <p className="text-xs tabular-nums text-zinc-600">{done}/{total} người xong</p>
          <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-200"><div className="h-full bg-emerald-700" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        </div>
        <div className={`relative col-span-2 justify-end lg:col-span-1 ${action ? "flex" : "hidden lg:flex"}`}>{action}</div>
      </div>
      {expanded && <div id={detailId} className="border-t border-zinc-100 px-4 py-4 sm:px-5">
        <TaskDetail task={task} frameName={frames.find((frame) => frame.id === task.frame_id)?.name ?? null} memberById={memberById} busy={busy}
          extraActions={task.kind !== "general" && task.status === "open" && remindButton(task)}
          onEdit={(changes) => editTask(task, changes)} onStatus={() => void setTaskStatus(task, task.status === "open" ? "closed" : "open")}
          onDelete={() => setConfirmTask(task)} onAssignee={(row, changes) => saveAssignee(task, row, changes)} />
      </div>}
    </li>;
  }

  const senderText = !senderState ? "Đang kiểm tra Gmail gửi nhắc…" : senderState.error ? `Không đọc được Gmail gửi nhắc: ${senderState.error}` : senderState.configured ? null : "Chưa chọn Gmail gửi nhắc nên chưa gửi được mail nhắc.";

  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <PageHeader title="Giao việc" description="Việc gấp nằm trên cùng. Mở một việc để xem từng người, sửa hạn hoặc đóng việc." actions={showCreate && <Button variant="primary" icon="plus" onClick={() => { if (creating) return; setCreating(true); resetMessages(); }} aria-expanded={creating}>Giao việc</Button>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {!supabase && <Notice tone="warning">Thiếu cấu hình Supabase.</Notice>}
    {!canWrite && <Notice tone="warning">Chỉ Ban chủ nhiệm và Ban chủ chốt được giao việc.</Notice>}
    {loaded?.error && <Notice tone="error">{loaded.error}</Notice>}
    {canWrite && !canAssign && <Notice tone="warning">Bạn chưa thuộc ban nào nên chưa giao việc được. Hãy nhờ Chủ nhiệm xếp bạn vào một ban.</Notice>}

    {canWrite && <div className="mb-4 flex items-start gap-2 text-[13px] text-zinc-600">
      <Icon name="mail" className={`mt-0.5 shrink-0 ${canMail && senderState && !senderState.configured ? "text-amber-700" : "text-emerald-700"}`} />
      {canMail ? <p role="status" className="min-w-0 break-words">
        {senderText ? <span className={senderState ? "text-amber-800" : ""}>{senderText}</span> : <>Mail nhắc gửi từ Gmail của <span className="font-semibold text-zinc-900">{senderState?.isMe ? "bạn" : senderState?.senderName ?? "một thành viên quản trị"}</span>, 8 giờ sáng mỗi ngày.</>}
        {senderState && !senderState.isMe && <> <button type="button" disabled={busy === "sender"} onClick={() => void connectMyGmail()} className="font-semibold text-emerald-800 underline-offset-2 hover:underline disabled:opacity-50">{busy === "sender" ? "Đang lưu…" : "Dùng Gmail của tôi"}</button></>}
        {senderState && <> · <Link href="/manage-clubs/mail" className="font-semibold text-emerald-800 underline-offset-2 hover:underline">Kết nối Gmail</Link></>}
      </p> : <p className="min-w-0">Bạn chưa có quyền Gửi mail nên không chọn được Gmail gửi nhắc. Nếu CLB đã chọn, bạn vẫn nhắc được việc của mình.</p>}
    </div>}

    {showCreate && <CreatePanel open={creating} title="Giao việc mới" onClose={() => setCreating(false)}>{createForm}</CreatePanel>}

    {canWrite && supabase && <Panel padded={false} className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 pr-2">
        <FilterTabs label="Lọc việc" value={filter} onChange={(value) => { if (canLeaveDetail()) setFilter(value); }} options={[{ value: "open", label: "Đang mở", count: loaded ? openTasks.length : undefined }, { value: "closed", label: "Đã đóng", count: loaded ? closedTasks.length : undefined }]} />
        <Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại danh sách việc" title="Tải lại" onClick={reload} />
      </div>
      {loading ? <div role="status" aria-label="Đang tải việc" className="space-y-2 border-t border-zinc-100 p-4">{[0, 1, 2].map((item) => <div key={item} className="h-12 animate-pulse rounded-lg bg-zinc-100" />)}</div>
        : groups.length ? groups.map((group) => <div key={group.key}>
          {group.key !== "closed" && <h2 className="flex items-center gap-2 border-t border-zinc-100 bg-zinc-50 px-4 py-2 text-[13px] font-semibold text-zinc-700 sm:px-5">{dueGroupLabel[group.key]}<Badge tone={groupTone[group.key]}>{group.tasks.length}</Badge></h2>}
          <ul className="divide-y divide-zinc-100 border-t border-zinc-100">{group.tasks.map((task) => taskRow(task, group.key))}</ul>
        </div>)
        : <div className="border-t border-zinc-100"><EmptyState title={tasks.length ? (filter === "open" ? "Chưa có việc nào đang mở" : "Chưa có việc nào đã đóng") : "Chưa có việc nào"} description={tasks.length ? undefined : "Giao việc đầu tiên cho thành viên hoặc cả ban."} action={!tasks.length && showCreate && <Button icon="plus" onClick={() => setCreating(true)} disabled={creating}>Giao việc</Button>} /></div>}
    </Panel>}

    {confirmTask && <div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4">
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="delete-task-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl outline-none">
        <h2 id="delete-task-title" className="break-words text-lg font-semibold">Xóa việc “{confirmTask.title}”?</h2>
        <p className="mt-3 text-sm text-zinc-700">Việc và trạng thái của {confirmTask.task_assignees.length} người nhận sẽ bị xóa, bảng đóng góp cũng không còn tính việc này. Nếu chỉ muốn ngừng nhắc, hãy chọn “Đóng việc” thay vì xóa.</p>
        <div className="mt-5 flex justify-end gap-2"><Button data-autofocus disabled={busy === "delete"} onClick={() => setConfirmTask(null)}>Hủy</Button><Button variant="danger" className="bg-rose-700! text-white! hover:bg-rose-800!" loading={busy === "delete"} onClick={() => void deleteTask()}>{busy === "delete" ? "Đang xóa…" : "Xóa việc"}</Button></div>
      </div>
    </div>}
  </section>;
}
