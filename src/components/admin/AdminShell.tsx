"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabaseClient } from "../../lib/supabase/client";
import { AdminClubProvider, type AdminClub } from "./AdminClubContext";
import { APPLICATIONS_CHANGED, TASKS_CHANGED, setAdminClubCookie } from "./adminClient";
import { EventsManager } from "./EventsManager";
import { ClubAccountsManager } from "./ClubAccountsManager";
import { ClubMembersManager } from "./ClubMembersManager";
import { FormTemplatesManager } from "./FormTemplatesManager";
import { TermsManager } from "./TermsManager";
import { TasksManager } from "./tasks/TasksManager";
import { ContributionBoard } from "./tasks/ContributionBoard";
import { ScanImport } from "./scan/ScanImport";
import { FramesManager } from "./frames/FramesManager";
import { roleLabel } from "./roles";
import { hasPermission, permissionLabel, type ClubPermission } from "../../lib/admin/permissions";
import { TeamsManager } from "./recruitment/TeamsManager";
import { RecruitmentManager } from "./recruitment/RecruitmentManager";
import { ApplicationsManager } from "./recruitment/ApplicationsManager";
import { InterviewsManager } from "./recruitment/InterviewsManager";
import { MailMergeApp } from "../MailMergeApp";
import { AdminOverview } from "./AdminOverview";
import { Badge } from "./ui/Badge";
import { Button, ButtonLink } from "./ui/Button";
import { inputClass } from "./ui/Field";
import { Icon, type IconName } from "./ui/Icon";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";

export type { AdminClub } from "./AdminClubContext";

function NoPermission({ permission }: { permission: ClubPermission }) {
  return <section className="mx-auto max-w-6xl p-5 sm:p-8"><PageHeader title={`Bạn chưa được cấp quyền “${permissionLabel(permission)}”`} /><Notice tone="warning" action={<ButtonLink href="/manage-clubs" variant="secondary" size="sm">Về trang Tổng quan</ButtonLink>}>Tài khoản của bạn chưa có quyền dùng mục này trong CLB hiện tại. Hãy nhờ Chủ nhiệm cấp quyền ở mục Thành viên.</Notice></section>;
}

export function AdminShell({ clubs, selectedClubId, email, children }: { clubs: AdminClub[]; selectedClubId: string; email: string; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [visitedTabs, setVisitedTabs] = useState<string[]>([pathname]);
  useEffect(() => {
    setVisitedTabs((visited) => visited.includes(pathname) ? visited : [...visited, pathname]);
  }, [pathname]);
  const current = clubs.find((club) => club.id === selectedClubId) ?? null;
  const isStaff = current?.role === "owner" || current?.role === "admin";
  const can = (permission?: ClubPermission) => !permission || hasPermission(current?.role, current?.permissions, permission);
  useEffect(() => {
    if (selectedClubId) setAdminClubCookie(selectedClubId);
  }, [selectedClubId]);
  // Số việc đang chờ cạnh mục menu. Tải lại mỗi lần đổi mục; lỗi thì chỉ không hiện số.
  const [counts, setCounts] = useState<{ applications: number; tasks: number }>({ applications: 0, tasks: 0 });
  const canRecruit = can("recruitment");
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !selectedClubId || !isStaff) return;
    let active = true;
    const head = { count: "exact", head: true } as const;
    const refresh = () => {
      if (canRecruit) void supabase.from("applications").select("id, recruitment_campaigns!inner(club_id)", head).eq("status", "submitted").eq("recruitment_campaigns.club_id", selectedClubId)
        .then(({ count }) => { if (active) setCounts((prev) => ({ ...prev, applications: count ?? 0 })); }, () => undefined);
      void supabase.from("tasks").select("id", head).eq("club_id", selectedClubId).eq("status", "open").lt("due_at", new Date().toISOString())
        .then(({ count }) => { if (active) setCounts((prev) => ({ ...prev, tasks: count ?? 0 })); }, () => undefined);
    };
    refresh();
    const events = [APPLICATIONS_CHANGED, TASKS_CHANGED];
    events.forEach((name) => window.addEventListener(name, refresh));
    return () => { active = false; events.forEach((name) => window.removeEventListener(name, refresh)); };
  }, [selectedClubId, isStaff, canRecruit, pathname]);
  // Menu trên điện thoại phủ cả màn hình: Esc để đóng.
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);
  async function selectClub(id: string) {
    setAdminClubCookie(id);
    router.refresh();
  }
  async function signOut() {
    await getSupabaseClient()?.auth.signOut();
    router.replace("/login");
  }
  if (!clubs.length) return <main className="mx-auto max-w-xl p-10"><h1 className="text-xl font-bold">Chưa có CLB được gán</h1><p className="mt-2 text-sm text-zinc-600">Tài khoản cần có thành viên đang hoạt động trong bảng club_members.</p><Button variant="secondary" onClick={signOut} className="mt-5">Đăng xuất</Button></main>;
  const navGroups: { title?: string; links: { href: string; label: string; icon: IconName; allowed: boolean; badge?: { count: number; tone: "warning" | "danger"; hint: string } }[] }[] = [
    { links: [{ href: "/manage-clubs", label: "Tổng quan", icon: "home", allowed: true }] },
    { title: "Tuyển thành viên", links: [
      { href: "/manage-clubs/recruitment", label: "Đợt tuyển", icon: "flag", allowed: can("recruitment") },
      { href: "/manage-clubs/recruitment/applications", label: "Đơn ứng tuyển", icon: "file", allowed: can("recruitment"), badge: { count: counts.applications, tone: "warning", hint: "đơn mới" } },
      { href: "/manage-clubs/recruitment/interviews", label: "Phỏng vấn", icon: "chat", allowed: can("recruitment") },
      { href: "/manage-clubs/form-templates", label: "Biểu mẫu", icon: "clipboard", allowed: can("recruitment") },
    ] },
    { title: "Hoạt động", links: [
      { href: "/manage-clubs/tasks", label: "Giao việc", icon: "check-square", allowed: isStaff, badge: { count: counts.tasks, tone: "danger", hint: "việc quá hạn" } },
      { href: "/manage-clubs/contribution", label: "Đóng góp", icon: "chart", allowed: isStaff },
      { href: "/manage-clubs/events", label: "Sự kiện", icon: "calendar", allowed: can("events") },
    ] },
    { title: "CLB", links: [
      { href: "/manage-clubs/members", label: "Thành viên", icon: "users", allowed: can("members") },
      { href: "/manage-clubs/accounts", label: "Tài khoản", icon: "key", allowed: can("members") },
      { href: "/manage-clubs/teams", label: "Ban", icon: "layers", allowed: can("members") },
      { href: "/manage-clubs/terms", label: "Nhiệm kỳ", icon: "history", allowed: isStaff },
    ] },
    { title: "Truyền thông", links: [
      { href: "/manage-clubs/mail", label: "Gửi mail", icon: "mail", allowed: can("mail") },
      { href: "/manage-clubs/scan", label: "Đối chiếu Facebook", icon: "link", allowed: can("facebook") },
      { href: "/manage-clubs/frames", label: "Khung avatar", icon: "image", allowed: can("facebook") },
    ] },
  ];
  const groups = navGroups.map((group) => ({ ...group, links: group.links.filter((link) => link.allowed) })).filter((group) => group.links.length);
  const currentLabel = groups.flatMap((group) => group.links).find((link) => link.href === pathname)?.label ?? "Tổng quan";
  // `permission`: quyền chức năng cần có; thiếu thì hiện thông báo thay vì nội dung (kể cả khi vào thẳng URL).
  const tabViews: { href: string; permission?: ClubPermission; content: React.ReactNode }[] = [
    { href: "/manage-clubs", content: <AdminOverview /> },
    { href: "/manage-clubs/accounts", permission: "members", content: <ClubAccountsManager /> },
    { href: "/manage-clubs/members", permission: "members", content: <ClubMembersManager /> },
    { href: "/manage-clubs/teams", permission: "members", content: <TeamsManager /> },
    { href: "/manage-clubs/terms", content: <TermsManager /> },
    { href: "/manage-clubs/tasks", content: <TasksManager /> },
    { href: "/manage-clubs/contribution", content: <ContributionBoard /> },
    { href: "/manage-clubs/scan", permission: "facebook", content: <ScanImport /> },
    { href: "/manage-clubs/frames", permission: "facebook", content: <FramesManager /> },
    { href: "/manage-clubs/events", permission: "events", content: <EventsManager /> },
    { href: "/manage-clubs/recruitment", permission: "recruitment", content: <RecruitmentManager /> },
    { href: "/manage-clubs/recruitment/applications", permission: "recruitment", content: <ApplicationsManager /> },
    { href: "/manage-clubs/recruitment/interviews", permission: "recruitment", content: <InterviewsManager /> },
    { href: "/manage-clubs/form-templates", permission: "recruitment", content: <FormTemplatesManager /> },
    { href: "/manage-clubs/mail", permission: "mail", content: <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8"><MailMergeApp /></div> },
  ];
  const activeTab = tabViews.find((tab) => tab.href === pathname);
  // Keep visited tab trees mounted so their loaded data and form state survive navigation.
  const visibleTabs = tabViews.filter((tab) => visitedTabs.includes(tab.href) || tab.href === activeTab?.href);
  return <AdminClubProvider value={{ id: selectedClubId, role: current?.role ?? "member", permissions: current?.permissions ?? [], isHead: current?.isHead ?? false, teamId: current?.teamId ?? null, title: current?.title ?? null, fullName: current?.fullName ?? null }}><div className="min-h-screen bg-zinc-50 text-zinc-900 md:flex">
    {/* Điện thoại: thanh trên gọn, luôn dính; menu mở ra phủ phần còn lại của màn hình. */}
    <div className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-zinc-200 bg-white px-2 md:hidden">
      <button type="button" aria-expanded={menuOpen} aria-controls="admin-sidebar" aria-label={menuOpen ? "Đóng menu" : "Mở menu"} onClick={() => setMenuOpen((open) => !open)} className="flex size-11 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600"><Icon name={menuOpen ? "close" : "menu"} size={20} /></button>
      <p className="min-w-0 truncate text-sm font-semibold">{menuOpen ? "Menu" : currentLabel}</p>
    </div>
    {/* Desktop: thanh bên đứng yên bằng chiều cao màn hình; phần menu tự cuộn, tên và nút Đăng xuất luôn ở đáy. */}
    <aside id="admin-sidebar" className={`${menuOpen ? "flex" : "hidden"} fixed inset-x-0 bottom-0 top-14 z-30 flex-col border-zinc-200 bg-white md:sticky md:top-0 md:z-auto md:flex md:h-screen md:w-59 md:shrink-0 md:border-r`}>
      <div className="px-5 pb-3 pt-4">
        <Link href="/" className="inline-flex min-h-6 items-center rounded text-xs font-bold uppercase tracking-widest text-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">BIT · Quản trị</Link>
        {clubs.length > 1
          ? <select aria-label="Chọn CLB" value={selectedClubId} onChange={(e) => void selectClub(e.target.value)} className={`${inputClass} mt-1`}>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select>
          : <p className="break-words text-[13px] text-zinc-600">{current?.name}</p>}
      </div>
      <nav aria-label="Điều hướng quản trị" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{groups.map((group, index) => <div key={group.title ?? index} className={group.title ? "mt-4" : ""}>
        {group.title && <p className="px-3 pb-1 text-xs font-medium text-zinc-500">{group.title}</p>}
        <ul>{group.links.map((link) => {
          const active = pathname === link.href;
          return <li key={link.href}><Link href={link.href} aria-current={active ? "page" : undefined} onClick={() => setMenuOpen(false)} className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-1 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 md:min-h-8 ${active ? "bg-emerald-50 font-semibold text-emerald-800" : "font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900"}`}>
            <Icon name={link.icon} className={active ? "text-emerald-700" : "text-zinc-500"} /><span className="min-w-0 flex-1">{link.label}</span>
            {!!link.badge?.count && <Badge tone={link.badge.tone}>{link.badge.count > 99 ? "99+" : link.badge.count}<span className="sr-only"> {link.badge.hint}</span></Badge>}
          </Link></li>;
        })}</ul>
      </div>)}</nav>
      <div className="flex items-center gap-2 border-t border-zinc-200 py-3 pl-5 pr-3">
        <div className="min-w-0 flex-1"><p title={email} className="truncate text-[13px] font-semibold text-zinc-900">{current?.fullName || email}</p><p className="truncate text-xs text-zinc-500">{current?.title || (current?.isHead ? "Chủ nhiệm" : roleLabel(current?.role ?? "member"))}</p></div>
        <Button variant="ghost" size="sm" onClick={signOut} className="px-2! hover:text-rose-700">Đăng xuất</Button>
      </div>
    </aside>
    <main className="min-w-0 flex-1">{visibleTabs.map((tab) => <div key={tab.href} hidden={tab.href !== activeTab?.href}>{can(tab.permission) ? tab.content : <NoPermission permission={tab.permission!} />}</div>)}{!activeTab && children}</main>
  </div></AdminClubProvider>;
}
