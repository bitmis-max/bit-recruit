"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { countByStatus, STATUS_ORDER, usedSeats } from "../../lib/recruitment/pipeline";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "./AdminClubContext";
import { fetchAllPages } from "./recruitment/loadAnswers";
import { Badge } from "./ui/Badge";
import { ButtonLink } from "./ui/Button";
import { EmptyState } from "./ui/EmptyState";
import { PageHeader } from "./ui/PageHeader";
import { Panel } from "./ui/Panel";
import { Progress } from "./ui/Progress";
import { StatusDot, statusColor } from "./ui/StatusDot";

type Session = { id: string; round: number; start_time: string; location: string | null; capacity: number | null; recruitment_positions: { name: string } | null; interview_assignments: { status: string }[] };
type Task = { id: string; title: string; due_at: string; task_assignees: { status: string }[] };
type Data = {
  pending: { count: number; oldest: string | null };
  campaign: { id: string; name: string; end_date: string | null; others: number; counts: Record<string, number>; total: number } | null;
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
const linkClass = "rounded font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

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
        return { campaign: { id: first.id, name: first.name, end_date: first.end_date, others: data.length - 1, counts: countByStatus(rows.data), total: rows.data.length } };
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
  const todo: { key: string; count: number; title: string; hint: string; href: string; action: string }[] = [];
  if (pending?.count) todo.push({ key: "pending", count: pending.count, title: "đơn mới chưa xem", hint: oldestDays > 0 ? `Đơn cũ nhất nộp ${oldestDays} ngày trước` : "Mới nộp trong hôm nay", href: `${ROOT}/recruitment/applications`, action: "Xem đơn" });
  if (overdue?.length) todo.push({ key: "overdue", count: overdue.length, title: "việc quá hạn", hint: overduePeople ? `${overduePeople} lượt chưa báo xong` : "Mọi người đã xong, chỉ cần đóng việc", href: `${ROOT}/tasks`, action: "Xem việc" });
  if (noAccount) todo.push({ key: "noAccount", count: noAccount, title: "thành viên chưa có tài khoản", hint: "Đã có email, chỉ cần tạo tài khoản", href: `${ROOT}/accounts`, action: "Tạo tài khoản" });
  const applicationsLink = (status: string) => campaign ? `${ROOT}/recruitment/applications?dot=${campaign.id}&tab=${status}` : `${ROOT}/recruitment/applications`;

  return <section>
    <PageHeader title="Tổng quan" description={summary || undefined} />
    <div className="space-y-9">
      {waitingKeys.length > 0 && <Panel title="Cần xử lý" padded={false}>
        {waitingErrors.map((message) => <Problem key={message}>{message}</Problem>)}
        {todo.length > 0 && <ul className="divide-y divide-line border-b border-line">{todo.map((item, index) => <li key={item.key} className="grid grid-cols-[minmax(44px,auto)_minmax(0,1fr)] items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(62px,auto)_minmax(0,1fr)_auto]">
          <span className="font-display text-[30px] font-extrabold leading-none tabular-nums sm:text-4xl">{item.count}</span>
          <div className="min-w-0"><p className="text-base font-semibold">{item.title}</p><p className="text-[14px] text-muted">{item.hint}</p></div>
          <ButtonLink href={item.href} variant={index ? "secondary" : "primary"} className="max-sm:col-start-2 max-sm:justify-self-start">{item.action}</ButtonLink>
        </li>)}</ul>}
        {waitingLoading ? <Skeleton rows={todo.length ? 1 : 3} /> : !todo.length && !waitingErrors.length && <Nothing>Không có việc nào đang chờ bạn.</Nothing>}
      </Panel>}

      {canRecruit && campaign !== null && <Panel title={campaign ? `${campaign.name}: ${campaign.total} đơn` : "Đợt tuyển đang mở"} actions={<Link href={applicationsLink("all")} className={linkClass}>Xem tất cả đơn</Link>}>
        {errors.campaign ? <Problem>{errors.campaign}</Problem> : !campaign ? <Skeleton rows={1} /> : <>
          {campaign.total > 0 && <div aria-hidden="true" className="mb-4 flex h-[34px] gap-[3px]">{STATUS_ORDER.filter((status) => campaign.counts[status]).map((status) => <span key={status} className="min-w-1.5 basis-0 transition-[flex-grow] duration-500" style={{ flexGrow: campaign.counts[status], background: statusColor[status] }} />)}</div>}
          <ul className="grid grid-cols-3 gap-x-3 gap-y-4 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">{STATUS_ORDER.filter((status) => status !== "withdrawn" || campaign.counts[status]).map((status) => <li key={status}>
            <Link href={applicationsLink(status)} className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
              <span className="block font-display text-[26px] font-extrabold leading-[1.1] tabular-nums sm:text-3xl">{campaign.counts[status]}</span>
              <StatusDot status={status} className="underline-offset-4 group-hover:underline max-sm:text-[14px]" />
            </Link>
          </li>)}</ul>
        </>}
      </Panel>}

      <div className="grid grid-cols-1 items-start gap-x-10 gap-y-9 lg:grid-cols-2">
        {canRecruit && <Panel title="Phỏng vấn sắp tới" actions={<Link href={`${ROOT}/recruitment/interviews`} className={linkClass}>Xem lịch</Link>} padded={false}>
          {errors.sessions ? <Problem>{errors.sessions}</Problem> : !sessions ? <Skeleton rows={3} /> : sessions.length ? <ul className="divide-y divide-line">{sessions.map((session) => {
            const used = usedSeats(session.interview_assignments);
            const full = session.capacity !== null && used >= session.capacity;
            return <Row key={session.id} href={`${ROOT}/recruitment/interviews?mo=${session.id}`} time={timeText(session.start_time)} day={dayText(session.start_time, at)} title={`Vòng ${session.round} · ${session.location || "Chưa có địa điểm"}`} hint={session.recruitment_positions?.name ?? "Chưa gắn vị trí"} end={<Badge tone={full ? "warning" : "neutral"}>{full ? "Đã đầy" : session.capacity ? `${used}/${session.capacity} chỗ` : `${used} người`}</Badge>} />;
          })}</ul> : <Nothing>Chưa có ca phỏng vấn nào sắp tới.</Nothing>}
        </Panel>}
        {isStaff && <Panel title="Đến hạn trong 72 giờ" actions={<Link href={`${ROOT}/tasks`} className={linkClass}>Xem việc</Link>} padded={false}>
          {errors.soon ? <Problem>{errors.soon}</Problem> : !soon ? <Skeleton rows={3} /> : soon.length ? <ul className="divide-y divide-line">{soon.slice(0, LIST_LIMIT).map((task) => {
            const total = task.task_assignees.length;
            const left = notDone(task);
            return <Row key={task.id} href={`${ROOT}/tasks?mo=${task.id}`} time={timeText(task.due_at)} day={dayText(task.due_at, at)} title={task.title} hint={left ? `${left} người chưa xong` : "Mọi người đã xong"} end={<span className="w-20 shrink-0 text-right text-[14px] tabular-nums text-muted sm:w-24">{total - left}/{total} xong<Progress value={total ? (total - left) / total : 0} className="mt-1" /></span>} />;
          })}{soon.length > LIST_LIMIT && <li className="py-3 text-[14px] text-muted">Còn {soon.length - LIST_LIMIT} việc khác.</li>}</ul> : <Nothing>Không có việc nào sắp đến hạn.</Nothing>}
        </Panel>}
      </div>
      {!waitingKeys.length && <EmptyState title="Chưa có số liệu để hiển thị" description="Chọn một mục ở menu để bắt đầu, hoặc nhờ Ban chủ nhiệm cấp thêm quyền." />}
    </div>
  </section>;
}

function Row({ href, time, day, title, hint, end }: { href: string; time: string; day: string; title: string; hint: string; end: ReactNode }) {
  return <li><Link href={href} className="-mx-3 flex items-center gap-4 rounded-lg px-3 py-3 transition-colors duration-100 hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
    <span className="w-24 shrink-0"><span className="block font-semibold tabular-nums">{time}</span><span className="block whitespace-nowrap text-[14px] text-muted">{day}</span></span>
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold" title={title}>{title}</span><span className="block truncate text-[14px] text-muted">{hint}</span></span>
    {end}
  </Link></li>;
}

function Problem({ children }: { children: ReactNode }) {
  return <p role="alert" className="py-3 text-danger">{children}</p>;
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="py-5 text-muted">{children}</p>;
}

function Skeleton({ rows }: { rows: number }) {
  return <div role="status" aria-label="Đang tải" className="space-y-4 py-4">{Array.from({ length: rows }, (_, index) => <div key={index} className="h-10 animate-pulse rounded-lg bg-wash" />)}</div>;
}
