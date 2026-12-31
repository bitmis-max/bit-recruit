"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabaseClient } from "../../lib/supabase/client";
import { AdminClubProvider, type AdminClub } from "./AdminClubContext";
import { APPLICATIONS_CHANGED, TASKS_CHANGED, setAdminClubCookie } from "./adminClient";
import { EventsManager } from "./EventsManager";
import { ClubAccountsManager } from "./ClubAccountsManager";
import { ClubMembersManager } from "./ClubMembersManager";
import { ContactManager } from "./ContactManager";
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
import { QuickSearch } from "./QuickSearch";
import { Button, ButtonLink } from "./ui/Button";
import { inputClass } from "./ui/Field";
import { Icon, type IconName } from "./ui/Icon";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";
import { useDialog } from "./useDialog";

export type { AdminClub } from "./AdminClubContext";

function NoPermission({ permission }: { permission: ClubPermission }) {
  return <section><PageHeader title={`Bạn chưa được cấp quyền “${permissionLabel(permission)}”`} /><Notice tone="warning" action={<ButtonLink href="/manage-clubs" variant="secondary" size="sm">Về trang Tổng quan</ButtonLink>}>Tài khoản của bạn chưa có quyền dùng mục này trong CLB hiện tại. Hãy nhờ Chủ nhiệm cấp quyền ở mục Thành viên.</Notice></section>;
}

export function AdminShell({ clubs, selectedClubId, email, children }: { clubs: AdminClub[]; selectedClubId: string; email: string; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  // Điện thoại: menu là ngăn trượt từ trái, mở thì giữ focus bên trong, Esc để đóng.
  const sidebar = useDialog<HTMLElement>(() => setMenuOpen(false), menuOpen);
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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      // Đang mở form hay hộp xác nhận thì không chen vào.
      if (![...document.querySelectorAll('[aria-modal="true"]')].some((node) => node.getClientRects().length)) setSearching(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  async function selectClub(id: string) {
    setAdminClubCookie(id);
    router.refresh();
  }
  async function signOut() {
    await getSupabaseClient()?.auth.signOut();
    router.replace("/login");
  }
  if (!clubs.length) return <main className="mx-auto max-w-xl p-10 text-[15px] leading-normal"><h1 className="font-display text-[34px] font-extrabold leading-[1.1]">Chưa có CLB được gán</h1><p className="mt-2 text-sm text-muted">Tài khoản cần có thành viên đang hoạt động trong bảng club_members.</p><Button variant="secondary" onClick={signOut} className="mt-5">Đăng xuất</Button></main>;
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
      { href: "/manage-clubs/contact", label: "Thông tin liên hệ", icon: "phone", allowed: can("members") },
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
    { href: "/manage-clubs/contact", permission: "members", content: <ContactManager /> },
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
    { href: "/manage-clubs/mail", permission: "mail", content: <MailMergeApp /> },
  ];
  const activeTab = tabViews.find((tab) => tab.href === pathname);
  // Keep visited tab trees mounted so their loaded data and form state survive navigation.
  const visibleTabs = tabViews.filter((tab) => visitedTabs.includes(tab.href) || tab.href === activeTab?.href);
  return <AdminClubProvider value={{ id: selectedClubId, role: current?.role ?? "member", permissions: current?.permissions ?? [], isHead: current?.isHead ?? false, teamId: current?.teamId ?? null, title: current?.title ?? null, fullName: current?.fullName ?? null }}><div className="min-h-dvh bg-white text-[15px] leading-normal text-ink lg:grid lg:grid-cols-[236px_minmax(0,1fr)] lg:bg-canvas">
    <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-white pl-3.5 pr-2 lg:hidden">
      <Image src="/logo.png" alt="" width={32} height={32} className="size-8 shrink-0 object-contain" />
      <p className="mr-auto min-w-0 truncate font-semibold">{currentLabel}</p>
      <Button variant="ghost" icon="search" aria-label="Tìm nhanh" onClick={() => setSearching(true)} />
      <Button aria-label="Mở menu" aria-expanded={menuOpen} aria-controls="admin-sidebar" onClick={() => setMenuOpen(true)}>Menu</Button>
    </div>
    <div aria-hidden="true" onClick={() => setMenuOpen(false)} className={`fixed inset-0 z-40 bg-ink/40 transition-opacity duration-300 lg:hidden ${menuOpen ? "" : "pointer-events-none opacity-0"}`} />
    {/* Phần menu tự cuộn; tên và nút Đăng xuất luôn ở đáy. */}
    <aside ref={sidebar} id="admin-sidebar" tabIndex={-1} className={`flex flex-col bg-canvas outline-none lg:sticky lg:top-0 lg:h-dvh max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-40 max-lg:w-[min(300px,86vw)] ${menuOpen ? "max-lg:[transition:translate_.3s_var(--ease-drawer)]" : "max-lg:invisible max-lg:-translate-x-full max-lg:[transition:translate_.3s_var(--ease-drawer),visibility_0s_.3s]"}`}>
      <div className="px-2.5 pt-3.5">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- tải lại hẳn: thanh menu ngoài đã tải sẵn nội dung (prefetch), đi bằng Link thì vừa sửa sự kiện hay ban xong vẫn thấy bản cũ */}
        <a href="/" className="flex items-center gap-2.5 rounded-lg px-2 pb-3.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
          <Image src="/logo.png" alt="" width={40} height={40} className="size-10 shrink-0 object-contain" />
          <span><b className="block font-display text-[21px] font-extrabold leading-[1.05]">BIT</b><span className="block text-[13px] text-muted">Quản trị</span></span>
        </a>
        {clubs.length > 1 && <select aria-label="Chọn CLB" value={selectedClubId} onChange={(e) => void selectClub(e.target.value)} className={`${inputClass} mb-1.5`}>{clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select>}
        <button type="button" onClick={() => { setMenuOpen(false); setSearching(true); }} className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg border border-line bg-white px-2.5 text-muted transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary max-lg:min-h-11"><Icon name="search" size={17} />Tìm nhanh<kbd aria-hidden="true" className="ml-auto font-sans text-xs max-lg:hidden">Ctrl K</kbd></button>
      </div>
      <nav aria-label="Điều hướng quản trị" className="mt-1.5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3 [scrollbar-width:thin]">{groups.map((group, index) => <div key={group.title ?? index}>
        {group.title && <p className="px-2.5 pb-1 pt-3.5 text-[13px] font-semibold text-muted">{group.title}</p>}
        <ul>{group.links.map((link) => {
          const active = pathname === link.href;
          return <li key={link.href}><Link href={link.href} aria-current={active ? "page" : undefined} onClick={() => setMenuOpen(false)} className={`flex min-h-[34px] items-center gap-2.5 rounded-lg px-2.5 py-1 transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-lg:min-h-11 max-lg:text-base ${active ? "bg-active font-semibold" : "font-medium hover:bg-wash"}`}>
            <Icon name={link.icon} size={18} className={`shrink-0 ${active ? "text-ink" : "text-muted"}`} /><span className="min-w-0 flex-1">{link.label}</span>
            {!!link.badge?.count && <span className={`min-w-[22px] rounded-md px-1.5 py-px text-center text-[13px] font-bold tabular-nums ${link.badge.tone === "danger" ? "bg-danger text-white" : "bg-bit-yellow text-ink"}`}>{link.badge.count > 99 ? "99+" : link.badge.count}<span className="sr-only"> {link.badge.hint}</span></span>}
          </Link></li>;
        })}</ul>
      </div>)}</nav>
      <div className="flex items-center gap-2 border-t border-line pb-3 pl-4 pr-2 pt-3">
        <div className="min-w-0 flex-1 leading-tight"><p title={email} className="truncate text-[14px] font-semibold">{current?.fullName || email}</p><p className="mt-0.5 truncate text-[13px] text-muted">{current?.title || (current?.isHead ? "Chủ nhiệm" : roleLabel(current?.role ?? "member"))}</p></div>
        <Button variant="ghost" size="sm" onClick={signOut} className="px-2!">Đăng xuất</Button>
      </div>
    </aside>
    {/* Khung trắng chứa mọi màn. Không đặt z-index/transform ở đây: ngăn kéo và hộp thoại nằm bên trong phải phủ được cả menu. */}
    <main className="min-w-0 bg-white lg:my-2 lg:mr-2 lg:rounded-xl lg:border lg:border-line">{visibleTabs.map((tab) => <div key={tab.href} hidden={tab.href !== activeTab?.href} className="ui-screen mx-auto max-w-[1240px] px-4 pb-16 pt-5 sm:px-6 lg:px-10 lg:pt-7">{can(tab.permission) ? tab.content : <NoPermission permission={tab.permission!} />}</div>)}{!activeTab && children}</main>
    <QuickSearch open={searching} links={groups.flatMap((group) => group.links)} onClose={() => setSearching(false)} />
  </div></AdminClubProvider>;
}
