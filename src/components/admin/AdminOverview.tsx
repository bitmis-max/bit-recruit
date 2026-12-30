"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { countByStatus, STATUS_ORDER, statusLabel, usedSeats } from "../../lib/recruitment/pipeline";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "./AdminClubContext";
import { fetchAllPages } from "./recruitment/loadAnswers";
import { Badge } from "./ui/Badge";
import { ButtonLink } from "./ui/Button";
import { EmptyState } from "./ui/EmptyState";
import { Icon, type IconName } from "./ui/Icon";
import { PageHeader } from "./ui/PageHeader";
import { Panel } from "./ui/Panel";

type Session = { id: string; round: number; start_time: string; location: string | null; capacity: number | null; recruitment_positions: { name: string } | null; interview_assignments: { status: string }[] };
type Task = { id: string; title: string; due_at: string; task_assignees: { status: string }[] };
type Data = {
  pending: { count: number; oldest: string | null };
  campaign: { name: string; end_date: string | null; others: number; counts: Record<string, number>; total: number } | null;
  sessions: Session[];
  overdue: Task[];
  soon: Task[];
  active: number;
  noAccount: number;
};
type Key = keyof Data;
type Loaded = { clubId: string; at: number; data: Partial<Data>; errors: Partial<Record<Key, string>> };

const DAY = 24 * 60 * 60 * 1000;
const ROOT = "/manage-clubs";
const LIST_LIMIT = 4;
const barColor: Record<string, string> = { submitted: "bg-amber-500", screening: "bg-emerald-200", interview: "bg-emerald-400", passed: "bg-emerald-700", failed: "bg-zinc-400", withdrawn: "bg-zinc-300" };
const linkClass = "rounded text-[13px] font-semibold text-emerald-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";

function daysLeftText(endDate: string | null, now: number) {
  if (!endDate) return "chưa đặt hạn đóng";
  const left = Math.ceil((Date.parse(endDate) - now) / DAY);
  return left > 0 ? `còn ${left} ngày` : "đã quá hạn đóng";
}
function dayText(value: string, now: number) {
  const days = Math.round((new Date(value).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY);
  if (days === 0) return "Hôm nay";
  if (days === 1) return "Ngày mai";
  return new Date(value).toLocaleDateString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit" });
}
const timeText = (value: string) => new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const notDone = (task: Task) => task.task_assignees.filter((row) => row.status !== "done").length;

export function AdminOverview() {
  const { id: clubId, role, can } = useCurrentAdminClub();
  const pathname = usePathname();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const isStaff = role === "owner" || role === "admin";
  const canRecruit = can("recruitment");
  const canMembers = can("members");
  // Các tab được giữ mounted nên chỉ tải khi đang xem Tổng quan; mỗi lần quay lại thì số liệu được làm mới.
  const visible = pathname === ROOT;

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!visible || !supabase || !clubId) return;
    let active = true;
    const now = Date.now();
    const update = (data: Partial<Data>, errors: Loaded["errors"]) => {
      if (active) setLoaded((prev) => {
        const base = prev?.clubId === clubId ? prev : { data: {}, errors: {} };
        return { clubId, at: now, data: { ...base.data, ...data }, errors: { ...base.errors, ...errors } };
      });
    };
    // Mỗi phần tải độc lập: lỗi ở phần này không làm hỏng phần khác.
    const run = async (keys: Key[], job: () => Promise<Partial<Data>>) => {
      const mark = (message?: string) => Object.fromEntries(keys.map((key) => [key, message])) as Loaded["errors"];
      try { update(await job(), mark()); } catch (error) { update({}, mark(friendlyError(error, "Không tải được số liệu."))); }
    };

    if (canRecruit) {
      void run(["pending"], async () => {
        const { data, count, error } = await supabase.from("applications").select("submitted_at, recruitment_campaigns!inner(club_id)", { count: "exact" })
          .eq("status", "submitted").eq("recruitment_campaigns.club_id", clubId).order("submitted_at").limit(1);
        if (error) throw error;
        return { pending: { count: count ?? 0, oldest: (data?.[0]?.submitted_at as string | undefined) ?? null } };
      });
      void run(["campaign"], async () => {
        const { data, error } = await supabase.from("recruitment_campaigns").select("id,name,end_date").eq("club_id", clubId).eq("status", "open").order("end_date", { ascending: true, nullsFirst: false });
        if (error) throw error;
        if (!data?.length) return { campaign: null };
        // Không có job tự đóng đợt: đợt quá hạn vẫn 'open'. Đưa đợt còn hạn lên trước (sort ổn định, giữ thứ tự end_date).
        const expired = (row: { end_date: string | null }) => row.end_date !== null && Date.parse(row.end_date) < now;
        const [first] = [...data].sort((a, b) => Number(expired(a)) - Number(expired(b)));
        const rows = await fetchAllPages<{ status: string }>((from, to) => supabase.from("applications").select("status").eq("campaign_id", first.id).order("id").range(from, to));
        if (rows.error) throw rows.error;
        return { campaign: { name: first.name, end_date: first.end_date, others: data.length - 1, counts: countByStatus(rows.data), total: rows.data.length } };
      });
      void run(["sessions"], async () => {
        const { data, error } = await supabase.from("interview_sessions").select("id,round,start_time,location,capacity,recruitment_positions(name),interview_assignments(status),recruitment_campaigns!inner(club_id)")
          .eq("recruitment_campaigns.club_id", clubId).gte("end_time", new Date(now).toISOString()).order("start_time").order("id").limit(LIST_LIMIT);
        if (error) throw error;
        return { sessions: (data ?? []) as unknown as Session[] };
      });
    }
    if (isStaff) void run(["overdue", "soon"], async () => {
      const { data, error } = await supabase.from("tasks").select("id,title,due_at,task_assignees(status)").eq("club_id", clubId).eq("status", "open")
        .lte("due_at", new Date(now + 3 * DAY).toISOString()).order("due_at");
      if (error) throw error;
      const tasks = (data ?? []) as Task[];
      return { overdue: tasks.filter((task) => Date.parse(task.due_at) < now), soon: tasks.filter((task) => Date.parse(task.due_at) >= now) };
    });
    if (canMembers) {
      const members = () => supabase.from("club_members").select("id", { count: "exact", head: true }).eq("club_id", clubId).eq("is_active", true);
      void run(["active"], async () => { const { count, error } = await members(); if (error) throw error; return { active: count ?? 0 }; });
      void run(["noAccount"], async () => { const { count, error } = await members().not("email", "is", null).is("user_id", null); if (error) throw error; return { noAccount: count ?? 0 }; });
    }
    return () => { active = false; };
  }, [visible, clubId, canRecruit, canMembers, isStaff]);

  const { data, errors, at } = loaded?.clubId === clubId ? loaded : { data: {} as Partial<Data>, errors: {} as Loaded["errors"], at: 0 };
  const { pending, campaign, sessions, overdue, soon, noAccount } = data;

  const summary = [
    data.active !== undefined && `${data.active} thành viên đang hoạt động.`,
    campaign && `${campaign.name} ${daysLeftText(campaign.end_date, at)}${campaign.others ? `, và ${campaign.others} đợt khác đang mở` : ""}.`,
    campaign === null && "Chưa có đợt tuyển nào đang mở.",
  ].filter(Boolean).join(" ");

  const waitingKeys: Key[] = [...(canRecruit ? ["pending" as const] : []), ...(isStaff ? ["overdue" as const] : []), ...(canMembers ? ["noAccount" as const] : [])];
  const waitingLoading = waitingKeys.some((key) => data[key] === undefined && !errors[key]);
  const waitingErrors = [...new Set(waitingKeys.map((key) => errors[key]).filter(Boolean))];
  const oldestDays = pending?.oldest ? Math.floor((at - Date.parse(pending.oldest)) / DAY) : 0;
  const overduePeople = overdue?.reduce((sum, task) => sum + notDone(task), 0) ?? 0;
  const todo: { key: string; icon: IconName; tone: string; title: string; hint: string; href: string; action: string }[] = [];
  if (pending?.count) todo.push({ key: "pending", icon: "file", tone: "bg-amber-100 text-amber-800", title: `${pending.count} đơn mới chưa xem`, hint: oldestDays > 0 ? `Đơn cũ nhất nộp ${oldestDays} ngày trước` : "Mới nộp trong hôm nay", href: `${ROOT}/recruitment/applications`, action: "Xem đơn" });
  if (overdue?.length) todo.push({ key: "overdue", icon: "check-square", tone: "bg-rose-50 text-rose-700", title: `${overdue.length} việc quá hạn`, hint: overduePeople ? `${overduePeople} lượt chưa báo xong` : "Mọi người đã xong, chỉ cần đóng việc", href: `${ROOT}/tasks`, action: "Xem việc" });
  if (noAccount) todo.push({ key: "noAccount", icon: "key", tone: "bg-zinc-100 text-zinc-600", title: `${noAccount} thành viên chưa có tài khoản`, hint: "Đã có email, chỉ cần tạo tài khoản", href: `${ROOT}/accounts`, action: "Tạo tài khoản" });

  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <PageHeader title="Tổng quan" description={summary || undefined} />
    <div className="space-y-4">
      {waitingKeys.length > 0 && <Panel title="Cần xử lý" padded={false}>
        {waitingErrors.map((message) => <Problem key={message}>{message}</Problem>)}
        {todo.length > 0 && <ul className="divide-y divide-zinc-100">{todo.map((item) => <li key={item.key} className="flex items-center gap-3 px-4 py-3 sm:px-5">
          <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${item.tone}`}><Icon name={item.icon} /></span>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-zinc-900">{item.title}</p><p className="text-xs text-zinc-500">{item.hint}</p></div>
          <ButtonLink href={item.href} size="sm">{item.action}</ButtonLink>
        </li>)}</ul>}
        {waitingLoading ? <Skeleton rows={todo.length ? 1 : 3} /> : !todo.length && !waitingErrors.length && <p className="px-4 py-6 text-sm text-zinc-600 sm:px-5">Không có việc nào đang chờ bạn.</p>}
      </Panel>}

      {canRecruit && campaign !== null && <Panel title={campaign ? `${campaign.name}: ${campaign.total} đơn` : "Đợt tuyển đang mở"} actions={<Link href={`${ROOT}/recruitment/applications`} className={linkClass}>Xem tất cả đơn</Link>} padded={false}>
        {errors.campaign ? <Problem>{errors.campaign}</Problem> : !campaign ? <Skeleton rows={1} /> : <div className="p-4 sm:p-5">
          {campaign.total > 0 && <div aria-hidden="true" className="mb-4 flex h-2.5 gap-[3px]">{STATUS_ORDER.filter((status) => campaign.counts[status]).map((status) => <span key={status} className={`min-w-1.5 rounded-sm ${barColor[status]}`} style={{ flexGrow: campaign.counts[status], flexBasis: 0 }} />)}</div>}
          <dl className="grid grid-cols-3 gap-x-4 gap-y-3 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">{STATUS_ORDER.filter((status) => status !== "withdrawn" || campaign.counts[status]).map((status) => <div key={status}>
            <dt className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-zinc-600"><span aria-hidden="true" className={`size-2 shrink-0 rounded-[2px] ${barColor[status]}`} />{statusLabel[status]}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums text-zinc-900">{campaign.counts[status]}</dd>
          </div>)}</dl>
        </div>}
      </Panel>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {canRecruit && <Panel title="Phỏng vấn sắp tới" actions={<Link href={`${ROOT}/recruitment/interviews`} className={linkClass}>Xem lịch</Link>} padded={false}>
          {errors.sessions ? <Problem>{errors.sessions}</Problem> : !sessions ? <Skeleton rows={3} /> : sessions.length ? <ul className="divide-y divide-zinc-100">{sessions.map((session) => {
            const used = usedSeats(session.interview_assignments);
            const full = session.capacity !== null && used >= session.capacity;
            return <Row key={session.id} time={timeText(session.start_time)} day={dayText(session.start_time, at)} title={`Vòng ${session.round} · ${session.location || "Chưa có địa điểm"}`} hint={session.recruitment_positions?.name ?? "Chưa gắn vị trí"} badge={<Badge tone={full ? "warning" : "neutral"}>{full ? "Đã đầy" : session.capacity ? `${used}/${session.capacity} chỗ` : `${used} người`}</Badge>} />;
          })}</ul> : <p className="px-4 py-6 text-sm text-zinc-600 sm:px-5">Chưa có ca phỏng vấn nào sắp tới.</p>}
        </Panel>}
        {isStaff && <Panel title="Đến hạn trong 72 giờ" actions={<Link href={`${ROOT}/tasks`} className={linkClass}>Xem việc</Link>} padded={false}>
          {errors.soon ? <Problem>{errors.soon}</Problem> : !soon ? <Skeleton rows={3} /> : soon.length ? <ul className="divide-y divide-zinc-100">{soon.slice(0, LIST_LIMIT).map((task) => {
            const total = task.task_assignees.length;
            const left = notDone(task);
            return <Row key={task.id} time={timeText(task.due_at)} day={dayText(task.due_at, at)} title={task.title} hint={left ? `${left} người chưa xong` : "Mọi người đã xong"} badge={<Badge tone={left ? "neutral" : "success"}>{total - left}/{total} xong</Badge>} />;
          })}{soon.length > LIST_LIMIT && <li className="px-4 py-3 text-xs text-zinc-500 sm:px-5">Còn {soon.length - LIST_LIMIT} việc khác.</li>}</ul> : <p className="px-4 py-6 text-sm text-zinc-600 sm:px-5">Không có việc nào sắp đến hạn.</p>}
        </Panel>}
      </div>
      {!waitingKeys.length && <Panel padded={false}><EmptyState title="Chưa có số liệu để hiển thị" description="Chọn một mục ở menu để bắt đầu, hoặc nhờ Ban chủ nhiệm cấp thêm quyền." /></Panel>}
    </div>
  </section>;
}

function Row({ time, day, title, hint, badge }: { time: string; day: string; title: string; hint: string; badge: ReactNode }) {
  return <li className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
    <div className="w-19 shrink-0"><p className="text-sm font-semibold tabular-nums text-zinc-900">{time}</p><p className="whitespace-nowrap text-xs text-zinc-500">{day}</p></div>
    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-zinc-900" title={title}>{title}</p><p className="truncate text-xs text-zinc-500">{hint}</p></div>
    {badge}
  </li>;
}

function Problem({ children }: { children: ReactNode }) {
  return <p role="alert" className="px-4 py-3 text-sm text-rose-700 sm:px-5">{children}</p>;
}

function Skeleton({ rows }: { rows: number }) {
  return <div role="status" aria-label="Đang tải" className="space-y-4 p-4 sm:p-5">{Array.from({ length: rows }, (_, index) => <div key={index} className="h-9 animate-pulse rounded-lg bg-zinc-100" />)}</div>;
}
