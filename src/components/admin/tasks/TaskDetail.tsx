"use client";

import { useState, type FormEvent } from "react";
import { dateTime, fromDueInput, toDueInput } from "../../../lib/tasks/board";
import { facebookUrlPattern } from "../roles";
import { ActionMenu } from "../ui/ActionMenu";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Field, inputClass } from "../ui/Field";
import type { Assignee, AssigneeStatus, Member, Task } from "./types";

const statusLabel: Record<AssigneeStatus, string> = { pending: "Chờ", done: "Xong", missed: "Chưa hoàn thành" };
const statusTone = { pending: "warning", done: "success", missed: "danger" } as const;
const statusAction: Record<AssigneeStatus, string> = { done: "Đánh dấu xong", missed: "Đánh dấu chưa hoàn thành", pending: "Chuyển về Chờ" };

export type TaskChanges = { title: string; description: string | null; due_at: string; post_url?: string };

function EditForm({ task, busy, onSave, onCancel }: { task: Task; busy: boolean; onSave: (changes: TaskChanges) => Promise<boolean>; onCancel: () => void }) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [due, setDue] = useState(() => toDueInput(task.due_at));
  const [postUrl, setPostUrl] = useState(task.post_url ?? "");
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Không đụng vào hạn thì giữ nguyên giá trị cũ (ô nhập bỏ mất giây), tránh trigger đặt lại mốc nhắc.
    const dueAt = due === toDueInput(task.due_at) ? task.due_at : fromDueInput(due);
    const url = postUrl.trim();
    if (!title.trim() || !dueAt) { setProblem("Hãy nhập tiêu đề và hạn chót hợp lệ."); return; }
    if (task.kind === "engagement" && !facebookUrlPattern.test(url)) { setProblem("Link bài viết phải bắt đầu bằng https://facebook.com/ hoặc https://fb.com/."); return; }
    setProblem("");
    const linkChanged = task.kind === "engagement" && url !== (task.post_url ?? "");
    if (await onSave({ title: title.trim(), description: description.trim() || null, due_at: dueAt, ...(linkChanged && { post_url: url }) })) onCancel();
  }

  return <form onSubmit={(event) => void submit(event)} onKeyDown={(event) => { if (event.key === "Escape") onCancel(); }} className="max-w-xl space-y-4">
    <Field label="Tiêu đề"><input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} autoFocus /></Field>
    <Field label="Mô tả"><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} /></Field>
    <Field label="Hạn chót (giờ Việt Nam)" hint="Đổi hạn thì hệ thống nhắc lại theo hạn mới." className="sm:max-w-64"><input required type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} className={inputClass} /></Field>
    {task.kind === "engagement" && <Field label="Link bài viết Facebook"><input required type="url" value={postUrl} onChange={(event) => setPostUrl(event.target.value)} className={inputClass} /></Field>}
    {problem && <p role="alert" className="text-xs text-rose-700">{problem}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : "Lưu thay đổi"}</Button>
      <Button onClick={onCancel} disabled={busy}>Hủy</Button>
    </div>
  </form>;
}

function AssigneeRow({ row, name, inactive, late, busy, onSave }: { row: Assignee; name: string; inactive: boolean; late: boolean; busy: boolean; onSave: (changes: { status?: AssigneeStatus; note?: string | null }) => Promise<boolean> }) {
  const [note, setNote] = useState<string | null>(null);
  const items = [
    ...(Object.keys(statusAction) as AssigneeStatus[]).filter((status) => status !== row.status).map((status) => ({ key: status, label: statusAction[status] })),
    { key: "note", label: row.note ? "Sửa ghi chú" : "Thêm ghi chú" },
  ];
  return <li className="py-2.5">
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium text-zinc-900">{name}{inactive && <span className="ml-2 text-xs font-normal text-zinc-500">Ngừng hoạt động</span>}</p>
        {row.completed_at && <p className="text-xs text-zinc-500">Xong lúc {dateTime(row.completed_at)}{late ? " (trễ hạn)" : ""}</p>}
        {row.note && note === null && <p className="break-words text-xs text-zinc-600">Ghi chú: {row.note}</p>}
      </div>
      <Badge tone={statusTone[row.status]}>{statusLabel[row.status]}</Badge>
      <ActionMenu size="sm" variant="ghost" aria-label={`Cập nhật cho ${name}`} disabled={busy} items={items} onSelect={(key) => { if (key === "note") setNote(row.note ?? ""); else void onSave({ status: key as AssigneeStatus }); }} />
    </div>
    {note !== null && <form className="mt-2 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void onSave({ note: note.trim() || null }).then((saved) => { if (saved) setNote(null); }); }}>
      <input aria-label={`Ghi chú cho ${name}`} value={note} onChange={(event) => setNote(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setNote(null); }} className={`${inputClass} min-w-0 flex-1 basis-48`} autoFocus />
      <Button type="submit" size="sm" loading={busy}>Lưu</Button>
      <Button size="sm" variant="ghost" onClick={() => setNote(null)}>Hủy</Button>
    </form>}
  </li>;
}

type DetailProps = {
  task: Task;
  frameName: string | null;
  memberById: Map<string, Member>;
  busy: string;
  extraActions?: React.ReactNode;
  onEdit: (changes: TaskChanges) => Promise<boolean>;
  onStatus: () => void;
  onDelete: () => void;
  onAssignee: (row: Assignee, changes: { status?: AssigneeStatus; note?: string | null }) => Promise<boolean>;
};

export function TaskDetail({ task, frameName, memberById, busy, extraActions, onEdit, onStatus, onDelete, onAssignee }: DetailProps) {
  const [editing, setEditing] = useState(false);
  const nameOf = (row: Assignee) => memberById.get(row.member_id)?.full_name ?? "Thành viên đã xóa";
  const rows = [...task.task_assignees].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "vi"));

  if (editing) return <EditForm task={task} busy={busy === "edit"} onSave={onEdit} onCancel={() => setEditing(false)} />;
  return <>
    <p className="text-xs text-zinc-500">Hạn chót {dateTime(task.due_at)}</p>
    {task.description && <p className="mt-2 max-w-2xl whitespace-pre-wrap break-words text-sm text-zinc-700">{task.description}</p>}
    {task.kind === "engagement" && task.post_url && <p className="mt-2 break-all text-sm">{task.post_url.startsWith("https://") ? <a href={task.post_url} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-800 underline">{task.post_url}</a> : task.post_url}</p>}
    {task.kind === "avatar" && <p className="mt-2 break-words text-sm text-zinc-700">{task.frame_id ? `Khung: ${frameName ?? "Không đọc được tên khung"}` : "Chưa gắn khung."}</p>}
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button size="sm" icon="edit" onClick={() => setEditing(true)}>Sửa việc</Button>
      <Button size="sm" disabled={busy === "status"} onClick={onStatus}>{task.status === "open" ? "Đóng việc" : "Mở lại việc"}</Button>
      {extraActions}
    </div>

    <h3 className="mt-5 text-sm font-semibold text-zinc-900">Người nhận ({rows.length})</h3>
    {rows.length ? <ul className="mt-1 max-h-[26rem] max-w-2xl divide-y divide-zinc-200/70 overflow-y-auto pr-1">{rows.map((row) => {
      const member = memberById.get(row.member_id);
      return <AssigneeRow key={row.member_id} row={row} name={nameOf(row)} inactive={!!member && !member.is_active} late={!!row.completed_at && Date.parse(row.completed_at) > Date.parse(task.due_at)} busy={busy === `assignee:${row.member_id}`} onSave={(changes) => onAssignee(row, changes)} />;
    })}</ul> : <p className="mt-2 text-sm text-zinc-500">Việc này chưa có người nhận.</p>}

    <div className="mt-4 flex justify-end border-t border-zinc-200/70 pt-3"><Button variant="danger" size="sm" icon="trash" onClick={onDelete}>Xóa việc</Button></div>
  </>;
}
