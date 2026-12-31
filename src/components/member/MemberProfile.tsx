"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { facebookUrlPattern, roleLabel } from "../admin/roles";
import { Icon } from "../admin/ui/Icon";
import { CubeMark } from "../site/CubeMark";
import { SiteLink } from "../site/SiteLink";
import { MyTasks } from "./MyTasks";
import "./me.css";

type Membership = { id: string; club_id: string; team_id: string | null; full_name: string; role: string; title: string | null; phone: string | null; facebook_url: string | null; email: string | null };
type Profile = Membership & { clubName: string; teamNames: string[] };

const facebookError = "Link Facebook phải bắt đầu bằng https://facebook.com/ hoặc https://fb.com/.";

function ProfileCard({ profile, onSaved }: { profile: Profile; onSaved: (clubId: string, phone: string | null, facebookUrl: string | null) => void }) {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [facebook, setFacebook] = useState(profile.facebook_url ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const facebookInput = useRef<HTMLInputElement>(null);
  const badFacebook = error === facebookError;
  const canManage = profile.role === "owner" || profile.role === "admin";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    const facebookUrl = facebook.trim();
    if (facebookUrl && !facebookUrlPattern.test(facebookUrl)) { setError(facebookError); facebookInput.current?.focus(); return; }
    if (!supabase) { setError("Hệ thống chưa được cấu hình Supabase."); return; }
    setBusy(true);
    const { error: rpcError } = await supabase.rpc("update_my_member_profile", { p_club_id: profile.club_id, p_phone: phone.trim(), p_facebook_url: facebookUrl });
    setBusy(false);
    if (rpcError) { setError(friendlyError(rpcError, "Không lưu được hồ sơ. Vui lòng thử lại.")); return; }
    onSaved(profile.club_id, phone.trim() || null, facebookUrl || null);
    setNotice("Đã lưu hồ sơ của bạn.");
  }

  const info = [
    { label: "Câu lạc bộ", value: profile.clubName },
    { label: "Ban", value: profile.teamNames.length ? profile.teamNames.join(", ") : "Chưa gán ban" },
    { label: "Chức danh", value: profile.title || "Chưa có chức danh" },
    { label: "Vai trò", value: roleLabel(profile.role) },
  ];

  const titleId = `profile-${profile.id}`;
  return <aside aria-labelledby={titleId} className="me-profile">
    <h2 id={titleId} className="site-h3">Hồ sơ của bạn</h2>
    <div><p className="me-name">{profile.full_name}</p>{profile.email && <p className="text-muted">{profile.email}</p>}</div>
    <dl>{info.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
    {canManage && <Link href="/manage-clubs" className="site-link gap-2">Vào trang quản trị CLB<Icon name="arrow-right" size={20} strokeWidth={2.2} /></Link>}
    <form onSubmit={save} noValidate>
      <div><h3>Thông tin liên hệ</h3><p className="site-hint">Bạn chỉ sửa được số điện thoại và link Facebook. Thông tin khác do Ban chủ chốt quản lý.</p></div>
      <div className="site-field"><label htmlFor={`${titleId}-phone`}>Số điện thoại</label><input id={`${titleId}-phone`} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="site-input" /></div>
      <div className="site-field" data-invalid={badFacebook || undefined}><label htmlFor={`${titleId}-facebook`}>Link Facebook</label>
        <input ref={facebookInput} id={`${titleId}-facebook`} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} value={facebook} onChange={(event) => { setFacebook(event.target.value); if (badFacebook) setError(""); }} placeholder="https://facebook.com/ten-cua-ban" aria-invalid={badFacebook} aria-describedby={badFacebook ? `${titleId}-error` : undefined} className="site-input" />
        <p id={`${titleId}-error`} className="site-error"><span>{badFacebook && error}</span></p></div>
      {error && !badFacebook && <p role="alert" className="site-notice">{error}</p>}
      {notice && <p role="status" className="me-saved"><Icon name="check" size={20} strokeWidth={2.6} />{notice}</p>}
      <button type="submit" disabled={busy} className="site-btn site-btn-primary">{busy ? "Đang lưu…" : "Lưu hồ sơ"}</button>
    </form>
  </aside>;
}

export function MemberProfile() {
  const supabase = useMemo(() => getSupabaseClient(), []);
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  // Điện thoại chỉ hiện một phần: việc hoặc hồ sơ (thanh dưới đáy). Máy tính hiện cả hai.
  const [tab, setTab] = useState<"tasks" | "profile">("tasks");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { router.replace("/login"); return; }
      const { data, error: memberError } = await supabase.from("club_members")
        .select("id,club_id,team_id,full_name,role,title,phone,facebook_url,email").eq("user_id", user.id).eq("is_active", true);
      if (!active) return;
      if (memberError) { setError("Không tải được hồ sơ thành viên. Vui lòng thử lại."); setLoading(false); return; }
      const rows = (data ?? []) as Membership[];
      const clubIds = [...new Set(rows.map((row) => row.club_id))];
      // Tập ban của chính mình (RLS cho đọc dòng của mình); ban chính được xếp đầu.
      const memberTeamResult = rows.length ? await supabase.from("club_member_teams").select("member_id,team_id,created_at").in("member_id", rows.map((row) => row.id)).order("created_at") : { data: [] };
      if (!active) return;
      const teamIdsByMember = new Map<string, string[]>();
      for (const item of (memberTeamResult.data ?? []) as { member_id: string; team_id: string }[]) teamIdsByMember.set(item.member_id, [...(teamIdsByMember.get(item.member_id) ?? []), item.team_id]);
      const orderedTeamIds = (row: Membership) => [...new Set([...(row.team_id ? [row.team_id] : []), ...(teamIdsByMember.get(row.id) ?? [])])];
      const teamIds = [...new Set(rows.flatMap(orderedTeamIds))];
      const [clubResult, teamResult] = await Promise.all([
        clubIds.length ? supabase.from("clubs").select("id,name").in("id", clubIds) : { data: [] },
        teamIds.length ? supabase.from("teams").select("id,name").in("id", teamIds) : { data: [] },
      ]);
      if (!active) return;
      const clubNames = new Map((clubResult.data ?? []).map((club) => [club.id as string, club.name as string]));
      const teamNames = new Map((teamResult.data ?? []).map((team) => [team.id as string, team.name as string]));
      setProfiles(rows.map((row) => ({ ...row, clubName: clubNames.get(row.club_id) ?? "Câu lạc bộ", teamNames: orderedTeamIds(row).map((id) => teamNames.get(id)).filter((name): name is string => !!name) })));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [supabase, router]);

  function applySaved(clubId: string, phone: string | null, facebookUrl: string | null) {
    setProfiles((current) => current.map((profile) => profile.club_id === clubId ? { ...profile, phone, facebook_url: facebookUrl } : profile));
  }

  function openTab(next: "tasks" | "profile") {
    setTab(next);
    window.scrollTo(0, 0);
  }

  if (supabase && !loading && !error && profiles.length) return <main data-chapter="white" className="me" data-tab={tab}>
    {profiles.map((profile, index) => <div key={profile.id} className="me-club">
      <MyTasks memberId={profile.id} first={index === 0} clubName={profiles.length > 1 ? profile.clubName : undefined} />
      <ProfileCard profile={profile} onSaved={applySaved} />
    </div>)}
    <nav className="me-nav" aria-label="Trang thành viên">
      <button type="button" aria-current={tab === "tasks" || undefined} onClick={() => openTab("tasks")}>Việc của tôi</button>
      <button type="button" aria-current={tab === "profile" || undefined} onClick={() => openTab("profile")}>Hồ sơ của bạn</button>
      <SiteLink href="/">Trang chủ</SiteLink>
    </nav>
  </main>;

  return <main data-chapter="white" className="me"><div className="me-state">
    <header><h1 className="site-h1">Hồ sơ của bạn</h1><p>BIT · Trang thành viên</p></header>
    {!supabase ? <p role="alert" className="site-notice site-notice-warm">Hệ thống chưa được cấu hình Supabase.</p>
      : loading ? <div role="status" className="me-empty me-wait"><CubeMark /><p>Đang tải hồ sơ…</p></div>
      : error ? <p role="alert" className="site-notice">{error}</p>
      : <div className="me-empty"><Image src="/logo.png" alt="" width={260} height={260} className="site-logo" /><h2 className="site-h3">Tài khoản chưa gắn với thành viên nào</h2><p>Tài khoản của bạn đã đăng nhập nhưng chưa có hồ sơ thành viên đang hoạt động trong CLB. Vui lòng liên hệ Ban chủ chốt của CLB để được thêm vào danh sách thành viên.</p><SiteLink href="/" className="site-link gap-2"><Icon name="arrow-left" size={20} strokeWidth={2.2} />Về trang chủ</SiteLink></div>}
  </div></main>;
}
