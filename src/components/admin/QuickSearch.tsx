"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { normalizeSearchText } from "../../lib/recruitment/search";
import { getSupabaseClient } from "../../lib/supabase/client";
import { useCurrentAdminClub } from "./AdminClubContext";
import { fetchAllPages } from "./recruitment/loadAnswers";
import { Icon, type IconName } from "./ui/Icon";

export type QuickLink = { href: string; label: string; icon: IconName };
type Person = { id: string; full_name: string; student_code: string | null; email: string | null };
type People = { clubId: string; members: Person[]; applicants: Person[] };
const PER_GROUP = 6;

/** Ô tìm nhanh (Ctrl+K): nhảy tới một trang, một thành viên hoặc một đơn. Chỉ tìm trong phần người dùng có quyền. */
export function QuickSearch({ open, links, onClose }: { open: boolean; links: QuickLink[]; onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const { id: clubId, can } = useCurrentAdminClub();
  const canMembers = can("members"), canRecruit = can("recruitment");
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [people, setPeople] = useState<People | null>(null);

  useEffect(() => { if (open && !dialog.current?.open) dialog.current?.showModal(); }, [open]);

  // Mỗi lần mở thì tải lại; trong lúc chờ vẫn tìm được trên danh sách lần trước.
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!open || !supabase || !clubId) return;
    let active = true;
    const none = { data: [] as Person[] };
    void Promise.all([
      canMembers ? fetchAllPages<Person>((from, to) => supabase.from("club_members").select("id,full_name,student_code,email").eq("club_id", clubId).order("full_name").order("id").range(from, to)) : none,
      canRecruit ? fetchAllPages<Person>((from, to) => supabase.from("applications").select("id,full_name,student_code,email,recruitment_campaigns!inner(club_id)").eq("recruitment_campaigns.club_id", clubId).order("submitted_at", { ascending: false }).order("id").range(from, to)) : none,
    ]).then(([members, applicants]) => { if (active) setPeople({ clubId, members: members.data, applicants: applicants.data }); }, () => undefined);
    return () => { active = false; };
  }, [open, clubId, canMembers, canRecruit]);

  const loaded = people?.clubId === clubId ? people : null;
  const needle = normalizeSearchText(query);
  const find = (rows: Person[] | undefined, href: string, icon: IconName, kind: string) => (needle ? rows ?? [] : [])
    .filter((row) => [row.full_name, row.student_code, row.email].some((value) => normalizeSearchText(value).includes(needle))).slice(0, PER_GROUP)
    .map((row) => ({ href: `${href}?mo=${row.id}`, icon, label: row.full_name, note: [kind, row.student_code].filter(Boolean).join(" · ") }));
  const items = [
    ...links.filter((link) => normalizeSearchText(link.label).includes(needle)).map((link) => ({ ...link, note: "" })),
    ...find(loaded?.members, "/manage-clubs/members", "user", "Thành viên"),
    ...find(loaded?.applicants, "/manage-clubs/recruitment/applications", "file", "Đơn ứng tuyển"),
  ];
  const current = Math.min(index, items.length - 1);

  useEffect(() => { document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" }); }, [listId, current]);

  function go(href: string) { dialog.current?.close(); router.push(href); }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Đang gõ dấu tiếng Việt (IME) thì Enter và mũi tên thuộc về bộ gõ.
    if (event.nativeEvent.isComposing || !items.length) return;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step) { event.preventDefault(); setIndex((current + step + items.length) % items.length); }
    else if (event.key === "Enter") { event.preventDefault(); go(items[current].href); }
  }

  return <dialog ref={dialog} aria-label="Tìm nhanh" onClose={() => { setQuery(""); setIndex(0); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }} className="mx-auto mb-auto mt-[12vh] w-[min(600px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line-strong bg-white p-0 text-[15px] text-ink shadow-[0_24px_60px_rgb(15_26_48/.25)] backdrop:bg-ink/35 max-lg:mt-3">
    <div className="flex items-center gap-3 border-b border-line pl-4">
      <Icon name="search" size={18} className="shrink-0 text-muted" />
      <input type="text" role="combobox" aria-label="Tìm nhanh" aria-expanded="true" aria-controls={listId} aria-activedescendant={items.length ? `${listId}-${current}` : undefined} autoComplete="off" spellCheck={false} placeholder="Tìm theo tên, MSSV hoặc email" value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); }} onKeyDown={onKeyDown} className="min-h-14 min-w-0 flex-1 bg-transparent pr-4 text-[17px] outline-none placeholder:text-muted" />
    </div>
    <ul id={listId} role="listbox" aria-label="Tìm nhanh" className="max-h-[min(400px,60dvh)] overflow-y-auto overscroll-contain p-1.5">
      {items.map((item, position) => <li key={item.href} id={`${listId}-${position}`} role="option" aria-selected={position === current} onPointerMove={() => setIndex(position)} onClick={() => go(item.href)} className="flex min-h-[42px] cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 aria-selected:bg-active">
        <Icon name={item.icon} size={18} className="shrink-0 text-muted" /><span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>{item.note && <span className="shrink-0 text-[13px] text-muted">{item.note}</span>}
      </li>)}
    </ul>
    {!items.length && <p role="status" className="px-4 pb-5 pt-2 text-muted">{loaded ? "Không tìm thấy ai phù hợp." : "Đang tải…"}</p>}
  </dialog>;
}
