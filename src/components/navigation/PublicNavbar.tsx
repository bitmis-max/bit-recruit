"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseClient } from "../../lib/supabase/client";
import { setAdminClubCookie } from "../admin/adminClient";
import { Icon } from "../admin/ui/Icon";
import { NAV_TRANSITION, SiteLink } from "../site/SiteLink";

type Membership = { role: string; club_id: string };
type ClubOption = { id: string; name: string };

const isRecruitPath = (path: string) => path.startsWith("/positions") || path.startsWith("/clubs/");

// Các link này dùng `prefetch`: tải sẵn cả nội dung trang nên bấm là thấy ngay, không phải qua màn chờ (loading.tsx).
const NAV_LINKS = [
  { href: "/", label: "Trang chủ", isActive: (path: string) => path === "/" },
  { href: "/clubs", label: "Giới thiệu", chapter: "blue", isActive: (path: string) => path === "/clubs" },
  { href: "/events", label: "Sự kiện", chapter: "yellow", isActive: (path: string) => path.startsWith("/events") },
  { href: "/positions", label: "Tuyển thành viên", chapter: "red", isActive: isRecruitPath },
];

/** Màu thanh trên theo khu vực đang mở. */
function chapterOf(path: string) {
  if (isRecruitPath(path)) return "red";
  if (path.startsWith("/events") || path.startsWith("/frames")) return "yellow";
  return path.startsWith("/me") ? "white" : "blue";
}

function Brand() {
  return <><span className="site-brand-logo"><Image src="/logo.png" alt="Logo BIT" width={40} height={40} loading="eager" /></span><span>BIT.</span></>;
}

export function PublicNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [user, setUser] = useState<User | null>(null);
  const [checked, setChecked] = useState(!supabase);
  const [managedClubs, setManagedClubs] = useState<ClubOption[]>([]);
  const [hasMembership, setHasMembership] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  const accountMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const syncUser = async (nextUser: User | null) => {
      if (!active) return;
      setUser(nextUser);
      setChecked(true);
      if (!nextUser) {
        setManagedClubs([]);
        setHasMembership(false);
        return;
      }
      const { data } = await supabase.from("club_members").select("role,club_id")
        .eq("user_id", nextUser.id).eq("is_active", true);
      const memberships = (data ?? []) as Membership[];
      if (active) setHasMembership(memberships.length > 0);
      const clubs = memberships.filter(({ role }) => ["owner", "admin"].includes(role));
      if (!active || !clubs.length) { if (active) setManagedClubs([]); return; }
      const { data: clubRows } = await supabase.from("clubs").select("id,name").in("id", clubs.map(({ club_id }) => club_id));
      if (active) setManagedClubs((clubRows ?? []) as ClubOption[]);
    };
    supabase.auth.getUser().then(({ data }) => syncUser(data.user));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncUser(session?.user ?? null);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, [supabase]);

  function closeMenus() {
    menu.current?.close();
    accountMenu.current?.hidePopover?.(); // Safari 16 chưa có popover, xem .site-account-menu ở globals.css
  }
  // Bấm Back/Forward lúc menu đang mở thì cũng đóng.
  useEffect(() => { menu.current?.close(); accountMenu.current?.hidePopover?.(); }, [pathname]);

  if (pathname.startsWith("/manage-clubs")) return null;

  const name = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Tài khoản";
  const avatar = user?.user_metadata?.avatar_url as string | undefined;

  async function signOut() {
    closeMenus();
    await supabase?.auth.signOut();
    setUser(null);
    router.refresh();
  }

  function visitClub(clubId: string) {
    closeMenus();
    setAdminClubCookie(clubId);
    router.push("/manage-clubs");
  }

  return (
    <header className="site-nav" data-chapter={chapterOf(pathname)}>
      <SiteLink href="/" className="site-brand" aria-label="BIT — Trang chủ"><Brand /></SiteLink>
      <nav className="site-nav-links" aria-label="Điều hướng chính">
        {NAV_LINKS.map(({ href, label, isActive }) => <SiteLink key={href} href={href} prefetch aria-current={isActive(pathname) ? "page" : undefined}>{label}</SiteLink>)}
      </nav>
      {user ? <>
        <button type="button" className="site-account" popoverTarget="account-menu">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh đại diện nhỏ từ Google */}
          {avatar ? <img src={avatar} alt="" className="site-avatar" /> : <span className="site-avatar">{name.slice(0, 1).toUpperCase()}</span>}
          <span>{name}</span><Icon name="chevron-down" size={18} className="shrink-0" />
        </button>
        <div ref={accountMenu} id="account-menu" popover="auto" className="site-account-menu">
          {managedClubs.length > 0 && <><p>Quản trị</p>{managedClubs.map((club) => <button type="button" key={club.id} onClick={() => visitClub(club.id)}>{club.name}<Icon name="arrow-up-right" size={18} className="shrink-0" /></button>)}</>}
          {hasMembership && <SiteLink href="/me" onClick={closeMenus}>Trang thành viên</SiteLink>}
          <button type="button" onClick={() => void signOut()}>Đăng xuất</button>
        </div>
      </> : pathname !== "/login" && <Link href="/login" transitionTypes={NAV_TRANSITION} className={`site-btn site-login ${checked ? "" : "invisible"}`}>Đăng nhập</Link>}
      <button type="button" className="site-btn site-menu-button" aria-haspopup="dialog" aria-label="Mở menu" onClick={() => menu.current?.showModal()}>Menu</button>
      <dialog ref={menu} data-lock="" className="site-menu" aria-label="Menu">
        <div className="site-menu-top">
          <SiteLink href="/" className="site-brand" aria-label="BIT — Trang chủ" onClick={closeMenus}><Brand /></SiteLink>
          <button type="button" className="site-square bg-ink! text-white!" aria-label="Đóng menu" onClick={closeMenus}><Icon name="close" size={24} strokeWidth={2.6} /></button>
        </div>
        {NAV_LINKS.filter((link) => link.chapter).map(({ href, label, chapter }, index) => <SiteLink key={href} href={href} prefetch data-chapter={chapter} className="site-menu-block" style={{ "--i": index + 1 } as CSSProperties} onClick={closeMenus}>{label}</SiteLink>)}
        <div className="site-menu-bottom" style={{ "--i": 4 } as CSSProperties}>
          {user
            ? <>
              {hasMembership && <SiteLink href="/me" className="site-btn" onClick={closeMenus}>Trang thành viên</SiteLink>}
              {managedClubs.map((club) => <button type="button" key={club.id} className="site-btn site-btn-outline" onClick={() => visitClub(club.id)}>Quản trị {club.name}</button>)}
              <button type="button" className="site-btn site-btn-outline" onClick={() => void signOut()}>Đăng xuất</button>
            </>
            : <><SiteLink href="/login" className="site-btn" onClick={closeMenus}>Đăng nhập</SiteLink><SiteLink href="/" className="site-btn site-btn-outline" onClick={closeMenus}>Trang chủ</SiteLink></>}
        </div>
      </dialog>
    </header>
  );
}
