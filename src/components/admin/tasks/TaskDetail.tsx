"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { dateTime, fromDueInput, toDueInput } from "../../../lib/tasks/board";
import { facebookUrlPattern } from "../roles";
import { ActionMenu } from "../ui/ActionMenu";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { Field, inputClass } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { DiscardModal } from "./DiscardModal";
import type { Assignee, AssigneeStatus, Member, Task } from "./types";

const statusLabel: Record<AssigneeStatus, string> = { pending: "Chờ", done: "Xong", missed: "Chưa hoàn thành" };
const statusTone = { pending: "warning", done: "success", missed: "danger" } as const;
const statusAction: Record<AssigneeStatus, string> = { done: "Đánh dấu xong", missed: "Đánh dấu chưa hoàn thành", pending: "Chuyển về Chờ" };
// Người còn phải làm đứng trước.
const statusOrder: AssigneeStatus[] = ["pending", "missed", "done"];

export type TaskChanges = { title: string; description: string | null; due_at: string; post_url?: string };
export type AssigneeChanges = { status?: AssigneeStatus; note?: string | null };
export const memberName = (memberById: Map<string, Member>, row: Assignee) => memberById.get(row.member_id)?.full_name ?? "Thành viên đã xóa";

/** Ngăn kéo có form: hỏi lại khi đóng mà còn thay đổi chưa lưu; đang lưu thì không cho đóng. */
function FormDrawer({ title, dirty, busy, onClose, children }: { title: string; dirty: boolean; busy: boolean; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const [leaving, setLeaving] = useState(false);
  const close = () => { if (busy) return; if (dirty) setLeaving(true); else onClose(); };
  return <>
    <Drawer open title={title} onClose={close}>{children(close)}</Drawer>
    {leaving && <DiscardModal onStay={() => setLeaving(false)} onDiscard={onClose} />}
  </>;
}

/** `onSave` trả câu lỗi, hoặc chuỗi rỗng khi đã lưu (màn gọi tự đóng ngăn kéo). */
export function EditTaskDrawer({ task, busy, onSave, onClose, onDelete }: { task: Task; busy: boolean; onSave: (changes: TaskChanges) => Promise<string>; onClose: () => void; onDelete: () => void }) {
  const [initialDue] = useState(() => toDueInput(task.due_at));
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [due, setDue] = useState(initialDue);
  const [postUrl, setPostUrl] = useState(task.post_url ?? "");
  const [problem, setProblem] = useState("");
  const dirty = title !== task.title || description !== (task.description ?? "") || due !== initialDue || postUrl !== (task.post_url ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Không đụng vào hạn thì giữ nguyên giá trị cũ (ô nhập bỏ mất giây), tránh trigger đặt lại mốc nhắc.
    const dueAt = due === initialDue ? task.due_at : fromDueInput(due);
    const url = postUrl.trim();
    if (!title.trim() || !dueAt) { setProblem("Hãy nhập tiêu đề và hạn chót hợp lệ."); return; }
    if (task.kind === "engagement" && !facebookUrlPattern.test(url)) { setProblem("Link bài viết phải bắt đầu bằng https://facebook.com/ hoặc https://fb.com/."); return; }
    setProblem("");
    const linkChanged = task.kind === "engagement" && url !== (task.post_url ?? "");
    setProblem(await onSave({ title: title.trim(), description: description.trim() || null, due_at: dueAt, ...(linkChanged && { post_url: url }) }));
  }

  return <FormDrawer title="Sửa việc" dirty={dirty} busy={busy} onClose={onClose}>{(close) => <form onSubmit={(event) => void submit(event)} className="space-y-4">
    <Field label="Tiêu đề"><input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} /></Field>
    <Field label="Mô tả"><textarea rows={5} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} /></Field>
    <Field label="Hạn chót (giờ Việt Nam)" hint="Đổi hạn thì hệ thống nhắc lại theo hạn mới."><input required type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} className={inputClass} /></Field>
    {task.kind === "engagement" && <Field label="Link bài viết Facebook"><input required type="url" value={postUrl} onChange={(event) => setPostUrl(event.target.value)} className={inputClass} /></Field>}
    <div className={drawerActions}>
      {problem && <Notice tone="error" className="mb-0! w-full">{problem}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : "Lưu thay đổi"}</Button>
      <Button onClick={close} disabled={busy}>Hủy</Button>
      <Button variant="danger" icon="trash" className="ml-auto" onClick={onDelete} disabled={busy}>Xóa việc</Button>
    </div>
  </form>}</FormDrawer>;
}

export function NoteDrawer({ row, name, busy, onSave, onClose }: { row: Assignee; name: string; busy: boolean; onSave: (note: string | null) => Promise<string>; onClose: () => void }) {
  const [note, setNote] = useState(row.note ?? "");
  const [problem, setProblem] = useState("");
  return <FormDrawer title={row.note ? "Sửa ghi chú" : "Thêm ghi chú"} dirty={note !== (row.note ?? "")} busy={busy} onClose={onClose}>{(close) => <form onSubmit={(event) => { event.preventDefault(); setProblem(""); void onSave(note.trim() || null).then(setProblem); }} className="space-y-4">
    <Field label={`Ghi chú cho ${name}`}><input value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} /></Field>
    <div className={drawerActions}>
      {problem && <Notice tone="error" className="mb-0! w-full">{problem}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>Lưu</Button>
      <Button onClick={close} disabled={busy}>Hủy</Button>
    </div>
  </form>}</FormDrawer>;
}

function AssigneeRow({ row, name, inactive, late, busy, onStatus, onNote }: { row: Assignee; name: string; inactive: boolean; late: boolean; busy: boolean; onStatus: (status: AssigneeStatus) => void; onNote: () => void }) {
  // Việc hay làm nhất với người còn chờ là đánh dấu xong nên để thành nút riêng, phần còn lại nằm trong menu.
  const quick = row.status === "pending";
  const items = [
    ...(Object.keys(statusAction) as AssigneeStatus[]).filter((status) => status !== row.status && !(quick && status === "done")).map((status) => ({ key: status as string, label: statusAction[status] })),
    { key: "note", label: row.note ? "Sửa ghi chú" : "Thêm ghi chú" },
  ];
  return <li className="flex items-center gap-2 border-b border-line py-2">
    <div className="min-w-0 flex-1">
      <p className="break-words font-medium">{name}{inactive && <span className="ml-2 text-xs font-normal text-muted">Ngừng hoạt động</span>}</p>
      {row.completed_at && <p className="text-xs text-muted">Xong lúc {dateTime(row.completed_at)}{late ? " (trễ hạn)" : ""}</p>}
      {row.note && <p className="break-words text-xs text-muted">Ghi chú: {row.note}</p>}
    </div>
    {quick && <Button size="sm" aria-label={`${statusAction.done}: ${name}`} disabled={busy} onClick={() => onStatus("done")}>{statusAction.done}</Button>}
    <ActionMenu size="sm" variant="ghost" aria-label={`Cập nhật cho ${name}`} disabled={busy} items={items} onSelect={(key) => { if (key === "note") onNote(); else onStatus(key as AssigneeStatus); }} />
  </li>;
}

type DetailProps = {
  task: Task;
  frameName: string | null;
  memberById: Map<string, Member>;
  busy: string;
  onEdit: () => void;
  onStatus: () => void;
  onAssigneeStatus: (row: Assignee, status: AssigneeStatus) => void;
  onAssigneeNote: (row: Assignee) => void;
};

export function TaskDetail({ task, frameName, memberById, busy, onEdit, onStatus, onAssigneeStatus, onAssigneeNote }: DetailProps) {
  const rows = [...task.task_assignees].sort((a, b) => memberName(memberById, a).localeCompare(memberName(memberById, b), "vi"));
  const groups = statusOrder.map((status) => ({ status, rows: rows.filter((row) => row.status === status) })).filter((group) => group.rows.length);

  return <>
    <p className="text-[14px] text-muted">Hạn chót {dateTime(task.due_at)}</p>
    {task.description && <p className="mt-2 max-w-[70ch] whitespace-pre-wrap break-words">{task.description}</p>}
    {task.kind === "engagement" && task.post_url && <p className="mt-2 break-all">{task.post_url.startsWith("https://") ? <a href={task.post_url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center">{task.post_url}</a> : task.post_url}</p>}
    {task.kind === "avatar" && <p className="mt-2 break-words">{task.frame_id ? `Khung: ${frameName ?? "Không đọc được tên khung"}` : "Chưa gắn khung."}</p>}
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button size="sm" icon="edit" onClick={onEdit}>Sửa việc</Button>
      <Button size="sm" disabled={busy === "status"} onClick={onStatus}>{task.status === "open" ? "Đóng việc" : "Mở lại việc"}</Button>
    </div>

    <h3 className="mt-6 font-semibold">Người nhận ({rows.length})</h3>
    {groups.length ? groups.map((group) => <section key={group.status} className="mt-3">
      <h4 className="flex items-center gap-2 text-[14px] text-muted"><Badge tone={statusTone[group.status]}>{statusLabel[group.status]}</Badge><span className="tabular-nums">{group.rows.length}</span></h4>
      <ul className="mt-1 xl:grid xl:grid-cols-2 xl:gap-x-10">{group.rows.map((row) => {
        const member = memberById.get(row.member_id);
        return <AssigneeRow key={row.member_id} row={row} name={memberName(memberById, row)} inactive={!!member && !member.is_active} late={!!row.completed_at && Date.parse(row.completed_at) > Date.parse(task.due_at)} busy={busy === `assignee:${row.member_id}`} onStatus={(status) => onAssigneeStatus(row, status)} onNote={() => onAssigneeNote(row)} />;
      })}</ul>
    </section>) : <p className="mt-2 text-muted">Việc này chưa có người nhận.</p>}
  </>;
}
