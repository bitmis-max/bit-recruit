"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { Icon } from "../admin/ui/Icon";
import { Toast, ToastButton } from "../admin/ui/Toast";
import { CubeMark } from "../site/CubeMark";
import { SiteLink } from "../site/SiteLink";

type TaskInfo = { id: string; title: string; description: string | null; due_at: string; status: "open" | "closed"; kind: "general" | "engagement" | "avatar"; post_url: string | null; frame_id: string | null };
type Assignment = { task_id: string; status: "pending" | "done" | "missed"; completed_at: string | null; note: string | null; tasks: TaskInfo | TaskInfo[] | null };
type Item = Omit<Assignment, "tasks"> & { task: TaskInfo };
type Loaded = { memberId: string; items: Item[]; loadedAt: number; error: string };
type Group = "pending" | "missed" | "done" | "closed";

const HOUR = 3_600_000;
const COLLAPSE_MS = 380; // khớp .me-task trong me.css
const formatDateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
const groupLabels: [Group, string][] = [["pending", "Đang chờ"], ["missed", "Chưa hoàn thành"], ["done", "Đã xong"], ["closed", "Việc đã đóng, chưa đánh dấu"]];

function dueLabel(dueAt: string, now: number) {
  const diff = Date.parse(dueAt) - now;
  if (diff < 0) return { text: "Quá hạn", tone: "late" };
  if (diff < 24 * HOUR) return { text: `Còn ${Math.max(1, Math.ceil(diff / HOUR))} giờ`, tone: "soon" };
  return { text: `Còn ${Math.floor(diff / (24 * HOUR))} ngày`, tone: undefined };
}

/** Dấu tích lục giác: viền khi chưa làm, tô xanh lá khi đã xong. */
function HexCheck() {
  return <svg viewBox="0 0 28 28" width={28} height={28} aria-hidden="true"><path d="M14 1.5 25 7.8v12.4L14 26.5 3 20.2V7.8z" /><path d="m8.5 14.2 3.8 3.8 7.2-7.6" /></svg>;
}

/** Việc được giao của một hồ sơ. `clubName` chỉ truyền khi người dùng ở nhiều CLB; `first` = khối đầu, mang tiêu đề trang. */
export function MyTasks({ memberId, clubName, first }: { memberId: string; clubName?: string; first: boolean }) {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const section = useRef<HTMLElement>(null);
  const [result, setResult] = useState<Loaded | null>(null);
  const [tab, setTab] = useState<Group>("pending");
  const [busyId, setBusyId] = useState("");
  const [leavingId, setLeavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ text: string; undo: () => void } | null>(null);

  const load = useCallback(async (): Promise<Loaded | null> => {
    if (!supabase) return null;
    const { data, error: loadError } = await supabase.from("task_assignees")
      .select("task_id,status,completed_at,note,tasks(id,title,description,due_at,status,kind,post_url,frame_id)").eq("member_id", memberId);
    const items = ((data ?? []) as unknown as Assignment[]).flatMap((row) => {
      const task = Array.isArray(row.tasks) ? row.tasks[0] : row.tasks;
      return task ? [{ task_id: row.task_id, status: row.status, completed_at: row.completed_at, note: row.note, task }] : [];
    });
    return { memberId, items, loadedAt: Date.now(), error: loadError ? "Không tải được việc của bạn. Vui lòng thử lại." : "" };
  }, [supabase, memberId]);

  useEffect(() => {
    let active = true;
    void load().then((next) => { if (active && next) setResult(next); });
    return () => { active = false; };
  }, [load]);

  const loaded = result?.memberId === memberId ? result : null;
  const groups = useMemo(() => {
    const items = loaded?.items ?? [];
    const byDue = (a: Item, b: Item) => a.task.due_at.localeCompare(b.task.due_at);
    return {
      pending: items.filter((item) => item.status === "pending" && item.task.status === "open").sort(byDue),
      missed: items.filter((item) => item.status === "missed").sort(byDue),
      done: items.filter((item) => item.status === "done").sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? "")),
      closed: items.filter((item) => item.status === "pending" && item.task.status === "closed").sort(byDue),
    };
  }, [loaded]);
  const current = groups[tab].length ? tab : "pending";

  async function setDone(item: Item, done: boolean) {
    if (!supabase || busyId) return;
    const hadFocus = section.current?.contains(document.activeElement);
    setBusyId(item.task_id); setError(""); setNotice(null);
    const { error: rpcError } = await supabase.rpc("set_my_task_done", { p_task_id: item.task_id, p_done: done });
    if (rpcError) { setBusyId(""); setError(friendlyError(rpcError, "Không cập nhật được việc. Vui lòng thử lại.")); return; }
    setNotice({ text: done ? "Đã đánh dấu xong." : "Đã bỏ đánh dấu.", undo: () => void setDone(item, !done) });
    // Dòng vừa bấm thu lại, trong lúc đó tải danh sách mới.
    setLeavingId(item.task_id);
    const [next] = await Promise.all([load(), new Promise((resolve) => window.setTimeout(resolve, COLLAPSE_MS))]);
    if (next) setResult(next);
    setLeavingId(""); setBusyId("");
    // Nút vừa bấm đã biến mất cùng dòng: giữ con trỏ bàn phím ở lại khối việc.
    if (hadFocus) section.current?.focus({ preventScroll: true });
  }

  function renderItem(item: Item) {
    const { task } = item;
    const due = dueLabel(task.due_at, loaded?.loadedAt ?? 0);
    const pending = item.status === "pending";
    const busy = busyId === item.task_id;
    const canToggle = task.status === "open" && item.status !== "missed";
    const action = busy ? "Đang lưu…" : pending ? "Đánh dấu đã xong" : "Bỏ đánh dấu";
    // Vừa bấm thì đổi dấu tích ngay, không chờ máy chủ.
    const checked = pending === busy;
    return <li key={item.task_id} className="me-task" data-leaving={leavingId === item.task_id || undefined}><div><article>
      {canToggle ? <button type="button" className="me-check" data-checked={checked || undefined} aria-label={`${action}: ${task.title}`} title={action} disabled={busy} onClick={() => void setDone(item, pending)}><HexCheck /></button>
        : item.status === "done" && <span className="me-check" data-checked=""><HexCheck /></span>}
      <div className="me-task-body">
        <p className="me-task-title">{task.title}</p>
        {task.description && <p className="whitespace-pre-wrap">{task.description}</p>}
        {task.kind === "engagement" && task.post_url?.startsWith("https://") && <a href={task.post_url} target="_blank" rel="noopener noreferrer" className="site-link gap-2">Mở bài viết<Icon name="external" size={18} strokeWidth={2.2} /></a>}
        {task.kind === "avatar" && task.frame_id && <SiteLink href={`/frames/${encodeURIComponent(task.frame_id)}`} className="site-link">Tạo avatar khung</SiteLink>}
        <p className="me-task-meta">Hạn {formatDateTime(task.due_at)}{item.status === "done" && item.completed_at ? ` · Xong lúc ${formatDateTime(item.completed_at)}` : ""}</p>
        {item.note && <p className="me-task-note">Ghi chú của Ban chủ chốt: {item.note}</p>}
        {item.status === "missed" && <p className="text-danger!">Việc này bị đánh dấu chưa hoàn thành. Hãy liên hệ Ban chủ chốt nếu có nhầm lẫn.</p>}
      </div>
      {pending && task.status === "open" && <span className="me-due" data-tone={due.tone}>{due.text}</span>}
    </article></div></li>;
  }

  const titleId = `my-tasks-${memberId}`;
  return <section ref={section} tabIndex={-1} aria-labelledby={titleId} className="me-tasks">
    {first && <header><h1 id={clubName ? undefined : titleId} className="site-h1">Việc của tôi</h1><p>BIT · Trang thành viên</p></header>}
    {clubName && <h2 id={titleId} className="site-h3">{clubName}</h2>}
    {!supabase ? <p role="alert" className="site-notice site-notice-warm">Hệ thống chưa được cấu hình Supabase.</p>
      : !loaded ? <div role="status" className="me-empty me-wait"><CubeMark /><p>Đang tải việc…</p></div>
      : loaded.error ? <p role="alert" className="site-notice">{loaded.error}</p>
      : !loaded.items.length ? <div className="me-empty"><Image src="/logo.png" alt="" width={260} height={260} className="site-logo" /><p>Chưa có việc nào.</p></div>
      : <>
        <div className="site-tabs" role="group" aria-labelledby={titleId}>{groupLabels.filter(([key]) => key === "pending" || groups[key].length).map(([key, label]) => <button key={key} type="button" aria-pressed={key === current} onClick={() => setTab(key)}>{label} ({groups[key].length})</button>)}</div>
        {groups[current].length ? <ul>{groups[current].map(renderItem)}</ul> : <div className="me-empty"><Image src="/logo.png" alt="" width={260} height={260} className="site-logo" /><p>Bạn không còn việc nào đang chờ.</p></div>}
      </>}
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast>
      : notice && <Toast onClose={() => setNotice(null)} action={<ToastButton disabled={!!busyId} onClick={notice.undo}>Hoàn tác</ToastButton>}>{notice.text}</Toast>}
  </section>;
}
