"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { notifyMembersChanged, useReloadOnAdminChange } from "./adminClient";
import { useCurrentAdminClub } from "./AdminClubContext";
import { roleLabel } from "./roles";
import { CLUB_PERMISSIONS, isClubPermission } from "../../lib/admin/permissions";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Drawer, drawerActions } from "./ui/Drawer";
import { EmptyState } from "./ui/EmptyState";
import { checkClass, Field, inputClass } from "./ui/Field";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";
import { Panel } from "./ui/Panel";
import { Toast } from "./ui/Toast";

type Term = { id: string; name: string; start_date: string | null; end_date: string | null; status: "draft" | "active" | "ended"; activated_at: string | null; created_at: string };
type TermRole = { member_id: string; role: "owner" | "admin"; title: string; team_id: string; permissions: string[]; is_head: boolean };
type Member = { id: string; full_name: string; role: string; user_id: string | null; team_id: string | null; title: string | null; is_active: boolean; permissions: string[] | null; is_head: boolean | null };
type Team = { id: string; name: string };
const statusLabel: Record<Term["status"], string> = { draft: "Nháp", active: "Đang áp dụng", ended: "Đã kết thúc" };
const statusTone = { draft: "warning", active: "success", ended: "neutral" } as const;
const emptyForm = { name: "", start_date: "", end_date: "" };

function formatDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString("vi-VN") : "—";
}
const datesOf = (term: Term) => `${formatDate(term.start_date)} – ${formatDate(term.end_date)}`;
const headOrRole = (row: { role: string; is_head: boolean | null } | undefined) => row?.role === "owner" && row.is_head ? "Chủ nhiệm" : roleLabel(row?.role ?? "member");

function serialize(rows: TermRole[]) {
  return JSON.stringify([...rows].map((row) => ({ ...row, permissions: [...row.permissions].sort() })).sort((a, b) => a.member_id.localeCompare(b.member_id)));
}

export function TermsManager() {
  const supabase = getSupabaseClient();
  const router = useRouter();
  const { id: clubId, role, isHead } = useCurrentAdminClub();
  const [data, setData] = useState<{ clubId: string; terms: Term[]; members: Member[]; teams: Team[] } | null>(null);
  // Chỉ hiện khung chờ ở lần tải đầu của mỗi CLB; sau đó tải ngầm.
  const [failedClub, setFailedClub] = useState("");
  // Danh sách đã lưu của từng nhiệm kỳ, và bản đang sửa dở (đóng ngăn kéo vẫn còn, tới khi lưu hoặc bấm Hủy).
  const [saved, setSaved] = useState<Partial<Record<string, TermRole[] | "failed">>>({});
  const [edits, setEdits] = useState<Partial<Record<string, TermRole[]>>>({});
  // Bỏ kết quả của lần tải cũ về muộn: danh sách cũ không được đè lên bản vừa lưu.
  const requests = useRef<Record<string, number>>({});
  // Nút vừa bấm có thể biến mất (gỡ người, lấy danh sách) hoặc bị tắt (thêm người): đưa focus về ô chọn người để không rơi ra ngoài ngăn kéo.
  const picker = useRef<HTMLSelectElement>(null);
  const focusPicker = () => picker.current?.focus({ preventScroll: true });
  const [editingId, setEditingId] = useState("");
  const [viewingId, setViewingId] = useState("");
  const [confirmingId, setConfirmingId] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [pickMember, setPickMember] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRoles = useCallback(async (termId: string) => {
    if (!supabase) return;
    const request = requests.current[termId] = (requests.current[termId] ?? 0) + 1;
    const { data: found, error: rolesError } = await supabase.from("club_term_roles").select("member_id,role,title,team_id,permissions,is_head").eq("term_id", termId);
    if (request !== requests.current[termId]) return;
    if (rolesError) { setError(friendlyError(rolesError, "Không tải được danh sách của nhiệm kỳ.")); setSaved((rows) => ({ ...rows, [termId]: "failed" })); return; }
    const list = ((found ?? []) as { member_id: string; role: "owner" | "admin"; title: string | null; team_id: string | null; permissions: string[] | null; is_head: boolean | null }[]).map((row) => ({ member_id: row.member_id, role: row.role, title: row.title ?? "", team_id: row.team_id ?? "", permissions: row.permissions ?? [], is_head: row.is_head === true && row.role === "owner" }));
    setSaved((rows) => ({ ...rows, [termId]: list }));
  }, [supabase]);

  const load = useCallback(async () => {
    if (!supabase || !clubId) { setFailedClub(clubId); return; }
    setFailedClub("");
    const [termResult, memberResult, teamResult] = await Promise.all([
      supabase.from("club_terms").select("id,name,start_date,end_date,status,activated_at,created_at").eq("club_id", clubId).order("created_at", { ascending: false }),
      supabase.from("club_members").select("id,full_name,role,user_id,team_id,title,is_active,permissions,is_head").eq("club_id", clubId).order("full_name"),
      supabase.from("teams").select("id,name").eq("club_id", clubId).order("name"),
    ]);
    const failure = termResult.error ?? memberResult.error ?? teamResult.error;
    if (failure) { setError(friendlyError(failure, "Không tải được nhiệm kỳ. Vui lòng thử lại.")); setFailedClub(clubId); return; }
    const terms = (termResult.data ?? []) as Term[];
    setData({ clubId, terms, members: (memberResult.data ?? []) as Member[], teams: (teamResult.data ?? []) as Team[] });
    setError("");
    // Nhiệm kỳ đã kết thúc thì mở ra xem mới tải.
    await Promise.all(terms.filter((term) => term.status !== "ended").map((term) => loadRoles(term.id)));
  }, [supabase, clubId, loadRoles]);

  useEffect(() => { void load(); }, [load]);
  // Thành viên hoặc ban đổi ở màn khác: tải lại danh sách để chọn người không bị cũ.
  useReloadOnAdminChange(() => void load());

  const loaded = data?.clubId === clubId ? data : null;
  const loading = !loaded && failedClub !== clubId;
  const terms = loaded?.terms ?? [];
  const members = useMemo(() => loaded?.members ?? [], [loaded]);
  const teams = loaded?.teams ?? [];
  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const current = [...terms.filter((term) => term.status === "active"), ...terms.filter((term) => term.status === "draft")];
  const ended = terms.filter((term) => term.status === "ended");

  // Xếp theo vai trò (Chủ nhiệm, Ban chủ nhiệm, Ban chủ chốt) rồi theo tên.
  const nameOf = (row: TermRole) => memberById.get(row.member_id)?.full_name ?? "Thành viên đã xóa";
  const rank = (row: TermRole) => row.role === "admin" ? 2 : row.is_head ? 0 : 1;
  const sorted = (rows: TermRole[]) => [...rows].sort((a, b) => rank(a) - rank(b) || nameOf(a).localeCompare(nameOf(b), "vi"));
  const rolesOf = (term: Term) => edits[term.id] ?? saved[term.id];

  /** Tình trạng của một bản nháp. Kích hoạt chỉ được khi có đúng một Chủ nhiệm đang hoạt động và đã có tài khoản. */
  function check(term: Term) {
    const base = saved[term.id];
    const list = rolesOf(term);
    const roles = Array.isArray(list) ? list : [];
    const heads = roles.filter((row) => row.role === "owner" && row.is_head);
    const head = heads.length === 1 ? memberById.get(heads[0].member_id) : undefined;
    return { roles, heads, head, headReady: !!head?.is_active && !!head.user_id, dirty: !!edits[term.id] && Array.isArray(base) && serialize(roles) !== serialize(base), ready: Array.isArray(base) };
  }

  async function createTerm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !isHead) return;
    if (form.start_date && form.end_date && form.end_date < form.start_date) { setFormError("Ngày kết thúc phải sau hoặc cùng ngày bắt đầu."); return; }
    setBusy(true); setFormError(""); setNotice("");
    const { error: insertError } = await supabase.from("club_terms").insert({ club_id: clubId, name: form.name.trim(), start_date: form.start_date || null, end_date: form.end_date || null });
    setBusy(false);
    if (insertError) { setFormError(friendlyError(insertError, "Không tạo được nhiệm kỳ.")); return; }
    setForm(emptyForm); setCreating(false); setNotice("Đã tạo nhiệm kỳ nháp. Hãy chọn Ban chủ nhiệm (đúng một Chủ nhiệm) và Ban chủ chốt kèm quyền rồi lưu danh sách.");
    await load();
  }

  const setRoles = (change: (rows: TermRole[]) => TermRole[]) => setEdits((all) => ({ ...all, [editingId]: change(all[editingId] ?? []) }));

  function openEditor(term: Term, rows?: TermRole[]) {
    const base = rows ?? rolesOf(term);
    if (!Array.isArray(base)) return;
    setEdits((all) => ({ ...all, [term.id]: rows ?? all[term.id] ?? sorted(base) }));
    setEditingId(term.id); setPickMember(""); setFormError(""); setNotice("");
  }

  function dropEdits(termId: string) {
    setEdits((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== termId)));
    setEditingId("");
  }

  // Đóng ngăn kéo: có sửa thì giữ lại; chưa sửa gì thì bỏ, kẻo lần sau hiện bản cũ thay vì bản vừa tải.
  function closeEditor(term: Term) {
    const { ready, dirty } = check(term);
    if (ready && !dirty) dropEdits(term.id); else setEditingId("");
  }

  function addRole() {
    if (!pickMember) return;
    setRoles((rows) => [...rows, { member_id: pickMember, role: "admin", title: "", team_id: "", permissions: [], is_head: false }]);
    setPickMember(""); focusPicker();
  }

  function updateRole(memberId: string, patch: Partial<TermRole>) {
    setRoles((rows) => rows.map((row) => row.member_id === memberId ? { ...row, ...patch } : row));
  }

  // Chọn đúng một Chủ nhiệm: bỏ cờ ở mọi người khác.
  function setHead(memberId: string) {
    setRoles((rows) => rows.map((row) => ({ ...row, is_head: row.member_id === memberId && row.role === "owner" })));
  }

  function changeRole(memberId: string, next: "owner" | "admin") {
    // Ban chủ nhiệm đã có mọi quyền nên xóa quyền lẻ; Ban chủ chốt không thể là Chủ nhiệm.
    updateRole(memberId, next === "owner" ? { role: next, permissions: [] } : { role: next, is_head: false });
  }

  function togglePermission(memberId: string, code: string, checked: boolean) {
    setRoles((rows) => rows.map((row) => row.member_id !== memberId ? row : { ...row, permissions: checked ? [...new Set([...row.permissions, code])] : row.permissions.filter((item) => item !== code) }));
  }

  const currentStaff = () => sorted(members.filter((member) => member.is_active && (member.role === "owner" || member.role === "admin")).map((member) => ({
    member_id: member.id, role: member.role as "owner" | "admin", title: member.title ?? "", team_id: member.team_id ?? "",
    permissions: member.role === "admin" ? (member.permissions ?? []).filter(isClubPermission) : [], is_head: member.role === "owner" && member.is_head === true,
  })));

  async function saveRoles(term: Term) {
    const { roles, heads, ready } = check(term);
    if (!supabase || !isHead || !ready) return;
    if (heads.length > 1) { setFormError("Chỉ được chọn một Chủ nhiệm."); return; }
    setBusy(true); setFormError(""); setNotice("");
    // Gửi toàn bộ danh sách; RPC ghi trong một transaction nên không còn tình trạng lưu dở.
    const { error: saveError } = await supabase.rpc("save_term_roles", { p_term_id: term.id, p_roles: roles.map((row) => ({ member_id: row.member_id, role: row.role, title: row.title.trim() || null, team_id: row.team_id || null, permissions: row.role === "admin" ? row.permissions : [], is_head: row.role === "owner" && row.is_head })) });
    if (saveError) { setBusy(false); setFormError(friendlyError(saveError, "Không lưu được danh sách.")); return; }
    await loadRoles(term.id);
    setBusy(false);
    dropEdits(term.id);
    setNotice("Đã lưu danh sách Ban chủ nhiệm và Ban chủ chốt.");
  }

  async function activate(term: Term) {
    if (!supabase || !isHead) return;
    setBusy(true); setError(""); setNotice("");
    const { error: rpcError } = await supabase.rpc("activate_term", { p_term_id: term.id });
    setBusy(false); setConfirmingId("");
    if (rpcError) { setError(friendlyError(rpcError, "Không kích hoạt được nhiệm kỳ.")); return; }
    setNotice(`Đã kích hoạt nhiệm kỳ "${term.name}".`);
    // Vai trò cả CLB vừa đổi: báo mọi màn (gồm cả màn này) tải lại và làm mới vai trò/menu của chính người dùng.
    notifyMembersChanged();
    router.refresh();
  }

  function openCreate() { setCreating(true); setFormError(""); setNotice(""); }
  const formErrorNotice = formError && <Notice tone="error" className="mb-0! w-full">{formError}</Notice>;
  const skeleton = <div role="status" aria-label="Đang tải danh sách" className="mt-4 space-y-4">{[0, 1, 2].map((index) => <div key={index} className="h-12 animate-pulse rounded-lg bg-wash" />)}</div>;
  const noAccount = (row: TermRole) => memberById.get(row.member_id)?.user_id === null && <span className="ml-2 text-xs font-semibold text-danger">Chưa có tài khoản</span>;

  const roleList = (term: Term, whenEmpty?: ReactNode) => {
    const rows = rolesOf(term);
    if (!rows) return skeleton;
    if (rows === "failed") return <EmptyState title="Chưa tải được danh sách" action={<Button icon="refresh" onClick={() => void loadRoles(term.id)}>Tải lại</Button>} />;
    if (!rows.length) return <EmptyState title="Chưa có ai trong danh sách của nhiệm kỳ này." action={whenEmpty} />;
    return <ul aria-label={`Ban chủ nhiệm và Ban chủ chốt (${rows.length})`} className="mt-3 divide-y divide-line border-y border-line">{sorted(rows).map((row) => {
      const sub = [row.title, teams.find((team) => team.id === row.team_id)?.name].filter(Boolean).join(" · ");
      return <li key={row.member_id} className="flex items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <p className="break-words font-semibold">{nameOf(row)}{noAccount(row)}</p>
          {sub && <p className="break-words text-[14px] text-muted">{sub}</p>}
          {row.role === "admin" && <p className="text-xs text-muted">{CLUB_PERMISSIONS.filter((permission) => row.permissions.includes(permission.code)).map((permission) => permission.label).join(", ") || "Chưa có quyền chức năng"}</p>}
        </div>
        {row.is_head ? <Badge tone="warning">Chủ nhiệm</Badge> : <span className="shrink-0 text-muted">{roleLabel(row.role)}</span>}
      </li>;
    })}</ul>;
  };

  const firstDraft = terms.find((term) => term.status === "draft");
  const createButton = (primary: boolean) => <Button variant={primary ? "primary" : "secondary"} icon="plus" onClick={openCreate} aria-expanded={creating}>Tạo nhiệm kỳ nháp</Button>;
  const editing = terms.find((term) => term.id === editingId && term.status === "draft");
  const viewing = terms.find((term) => term.id === viewingId);
  const confirming = terms.find((term) => term.id === confirmingId && term.status === "draft");

  return <section>
    <PageHeader title="Nhiệm kỳ" description="Mỗi nhiệm kỳ có danh sách Ban chủ nhiệm và Ban chủ chốt riêng. Kích hoạt nhiệm kỳ mới để đổi vai trò cả CLB cùng lúc." actions={<>
      {loaded && <Button variant="ghost" icon="refresh" aria-label="Làm mới" title="Làm mới" onClick={() => void load()} />}
      {isHead && createButton(!firstDraft && terms.length > 0)}
    </>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {!supabase && <Notice tone="error">Thiếu cấu hình Supabase.</Notice>}
    {!isHead && <Notice tone="warning">Chỉ Chủ nhiệm được tạo, sửa và kích hoạt nhiệm kỳ.{role === "owner" ? " Phó chủ nhiệm chỉ có quyền xem." : " Ban chủ chốt chỉ có quyền xem."}</Notice>}
    {loading ? <div role="status" aria-label="Đang tải nhiệm kỳ" className="grid gap-x-10 gap-y-9 lg:grid-cols-2">{[0, 1].map((column) => <div key={column} className="space-y-4">{[0, 1, 2, 3].map((index) => <div key={index} className="h-12 animate-pulse rounded-lg bg-wash" />)}</div>)}</div>
      : !loaded ? <EmptyState title="Chưa tải được danh sách" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => void load()}>Tải lại</Button>} />
      : !terms.length ? <EmptyState title="CLB chưa có nhiệm kỳ nào." description="Chọn hoặc tạo một nhiệm kỳ để xem danh sách Ban chủ nhiệm và Ban chủ chốt." action={isHead && createButton(true)} />
      : <div className="space-y-10">
        {current.length > 0 && <div className="grid items-start gap-x-10 gap-y-9 lg:grid-cols-2">{current.map((term) => {
          const state = check(term);
          const canEdit = isHead && term.status === "draft" && state.ready;
          const editButton = <Button variant={state.dirty ? "primary" : "secondary"} icon="edit" aria-label={`Sửa ${term.name}`} onClick={() => openEditor(term)}>Sửa</Button>;
          return <section key={term.id} className="min-w-0">
            <header className="flex items-start justify-between gap-3">
              <h2 className="min-w-0 break-words text-xl font-bold leading-snug">{term.name}</h2>
              <Badge tone={statusTone[term.status]} className="mt-1">{statusLabel[term.status]}</Badge>
            </header>
            <p className="mt-1 text-[14px] text-muted">{datesOf(term)}{term.activated_at ? ` · Kích hoạt ${new Date(term.activated_at).toLocaleDateString("vi-VN")}` : ""}</p>
            {roleList(term, canEdit && <><Button variant={term === firstDraft ? "primary" : "secondary"} onClick={() => openEditor(term, currentStaff())}>Lấy từ danh sách hiện tại</Button>{editButton}</>)}
            {canEdit && state.roles.length > 0 && <>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant={term === firstDraft && !state.dirty ? "primary" : "secondary"} disabled={busy || state.dirty || !state.headReady} onClick={() => { setConfirmingId(term.id); setNotice(""); void load(); }}>Kích hoạt nhiệm kỳ</Button>
                {editButton}
              </div>
              <p className="mt-2 text-xs text-muted">{state.dirty ? "Hãy lưu danh sách trước khi kích hoạt." : !state.headReady ? "Cần chọn đúng một Chủ nhiệm thuộc Ban chủ nhiệm, đang hoạt động và đã có tài khoản." : "Kích hoạt sẽ áp dụng danh sách này cho cả CLB."}</p>
            </>}
            {canEdit && state.dirty && !state.roles.length && <p className="text-xs text-muted">Hãy lưu danh sách trước khi kích hoạt.</p>}
          </section>;
        })}</div>}
        {ended.length > 0 && <Panel title="Đã kết thúc" padded={false}>
          <ul className="divide-y divide-line border-b border-line">{ended.map((term) => <li key={term.id}><button type="button" onClick={() => { setViewingId(term.id); void loadRoles(term.id); }} className="-mx-3 flex min-h-11 w-[calc(100%+1.5rem)] items-center gap-3 rounded-lg px-3 py-3 text-left transition-colors duration-100 hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
            <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:justify-between sm:gap-4"><span className="block min-w-0 break-words font-semibold">{term.name}</span><span className="block shrink-0 text-[14px] text-muted">{datesOf(term)}</span></span>
            <Icon name="chevron-right" className="shrink-0 text-muted" />
          </button></li>)}</ul>
        </Panel>}
      </div>}

    <Drawer open={creating && isHead} title="Tạo nhiệm kỳ nháp" onClose={() => setCreating(false)}>
      <form onSubmit={(event) => void createTerm(event)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên nhiệm kỳ" className="sm:col-span-2"><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={inputClass} placeholder="Ví dụ: Nhiệm kỳ 2026–2027" /></Field>
          <Field label="Ngày bắt đầu"><input type="date" value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} className={inputClass} /></Field>
          <Field label="Ngày kết thúc"><input type="date" value={form.end_date} min={form.start_date || undefined} onChange={(event) => setForm({ ...form, end_date: event.target.value })} className={inputClass} /></Field>
        </div>
        <p className="text-[14px] text-muted">Nhiệm kỳ nháp chưa ảnh hưởng đến vai trò của ai.</p>
        <div className={drawerActions}>
          {formErrorNotice}
          <Button type="submit" variant="primary" disabled={!supabase} loading={busy}>{busy ? "Đang tạo…" : "Tạo nhiệm kỳ nháp"}</Button>
          <Button onClick={() => setCreating(false)}>Hủy</Button>
        </div>
      </form>
    </Drawer>

    <Drawer open={!!viewing} title={viewing?.name ?? ""} onClose={() => setViewingId("")}>
      {viewing && <div className="pb-6">
        <p className="text-[14px] text-muted">{datesOf(viewing)}{viewing.activated_at ? ` · Kích hoạt ${new Date(viewing.activated_at).toLocaleDateString("vi-VN")}` : ""}</p>
        {roleList(viewing)}
      </div>}
    </Drawer>

    <Drawer wide open={!!editing} title={editing?.name ?? ""} onClose={() => { if (editing) closeEditor(editing); }}>
      {editing && renderEditor(editing)}
    </Drawer>

    {confirming && renderConfirm(confirming)}
  </section>;

  function renderEditor(term: Term) {
    const roles = edits[term.id] ?? [];
    const { dirty } = check(term);
    const pickable = members.filter((member) => member.is_active && !roles.some((row) => row.member_id === member.id));
    return <form onSubmit={(event) => { event.preventDefault(); void saveRoles(term); }}>
      <h3 className="font-bold">Ban chủ nhiệm và Ban chủ chốt ({roles.length})</h3>
      {roles.length ? <ul className="mt-2 divide-y divide-line border-y border-line">{roles.map((row) => {
        const name = nameOf(row);
        return <li key={row.member_id} className="py-4">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 self-center break-words text-base font-semibold">{name}{noAccount(row)}</p>
            <Button variant="ghost" size="sm" icon="close" aria-label={`Gỡ ${name} khỏi danh sách`} title="Gỡ khỏi danh sách" onClick={() => { setRoles((rows) => rows.filter((item) => item.member_id !== row.member_id)); focusPicker(); }} />
          </div>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <Field label="Vai trò"><select value={row.role} onChange={(event) => changeRole(row.member_id, event.target.value as "owner" | "admin")} className={inputClass}><option value="owner">{roleLabel("owner")}</option><option value="admin">{roleLabel("admin")}</option></select></Field>
            <Field label="Chức danh"><input value={row.title} onChange={(event) => updateRole(row.member_id, { title: event.target.value })} className={inputClass} placeholder="Ví dụ: Phó chủ nhiệm" /></Field>
            <Field label="Ban"><select value={row.team_id} onChange={(event) => updateRole(row.member_id, { team_id: event.target.value })} className={inputClass}><option value="">Không đổi ban</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></Field>
          </div>
          {row.role === "owner" ? <label className="mt-3 flex w-fit cursor-pointer flex-wrap items-center gap-x-2 max-lg:min-h-11"><input type="radio" name="term-head" checked={row.is_head} onChange={() => setHead(row.member_id)} className={checkClass} /> <span className="font-semibold">Chủ nhiệm</span><span className="text-[14px] text-muted">(đúng một người; Phó chủ nhiệm không chọn)</span></label>
            : <fieldset className="mt-3"><legend className="sr-only">Quyền chức năng của {memberById.get(row.member_id)?.full_name ?? "thành viên"}</legend><div className="flex flex-wrap gap-x-5 gap-y-1.5">{CLUB_PERMISSIONS.map((permission) => <label key={permission.code} className="flex cursor-pointer items-center gap-2 max-lg:min-h-11"><input type="checkbox" checked={row.permissions.includes(permission.code)} onChange={(event) => togglePermission(row.member_id, permission.code, event.target.checked)} className={checkClass} /> {permission.label}</label>)}</div></fieldset>}
        </li>;
      })}</ul> : <EmptyState title="Chưa có ai trong danh sách của nhiệm kỳ này." action={<Button onClick={() => { setRoles(currentStaff); focusPicker(); }}>Lấy từ danh sách hiện tại</Button>} />}
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Field label="Thêm thành viên" className="min-w-52 flex-1"><select ref={picker} value={pickMember} onChange={(event) => setPickMember(event.target.value)} className={inputClass}><option value="">Chọn thành viên</option>{pickable.map((member) => <option key={member.id} value={member.id}>{member.full_name}{member.role !== "member" ? ` · ${roleLabel(member.role)}` : ""}</option>)}</select></Field>
        <Button disabled={!pickMember} onClick={addRole} className="lg:h-10!">Thêm vào danh sách</Button>
      </div>
      <div className={drawerActions}>
        {formErrorNotice}
        <Button type="submit" variant="primary" disabled={!dirty} loading={busy}>{busy ? "Đang lưu…" : "Lưu danh sách"}</Button>
        <Button disabled={busy} onClick={() => dropEdits(term.id)}>Hủy</Button>
      </div>
    </form>;
  }

  /** Bước cuối trước khi đổi vai trò cả CLB: liệt kê ai đang là gì, sẽ thành gì. */
  function renderConfirm(term: Term) {
    const { roles, head, headReady, dirty } = check(term);
    const next = new Map(roles.map((row) => [row.member_id, row]));
    const dropped = members.filter((member) => member.is_active && !next.has(member.id));
    const demoted = dropped.filter((member) => member.role !== "member");
    const changes = [...sorted(roles).flatMap((row) => memberById.get(row.member_id) ?? []), ...members.filter((member) => !next.has(member.id))]
      .map((member) => ({ id: member.id, name: member.full_name, from: headOrRole(member), to: headOrRole(next.get(member.id)) })).filter((row) => row.from !== row.to);
    return <Modal title={`Kích hoạt “${term.name}”?`} busy={busy} onClose={() => setConfirmingId("")} footer={<><Button data-autofocus="" disabled={busy} onClick={() => setConfirmingId("")}>Hủy</Button><Button variant="danger-solid" disabled={dirty || !headReady} loading={busy} onClick={() => void activate(term)}>{busy ? "Đang kích hoạt…" : "Kích hoạt nhiệm kỳ"}</Button></>}>
      <div className="space-y-4 break-words">
        <p><strong>{head?.full_name ?? "Người được chọn"}</strong> sẽ trở thành Chủ nhiệm của CLB. Chỉ Chủ nhiệm mới được kích hoạt nhiệm kỳ và cấp quyền.</p>
        {changes.length > 0 && <ul className="divide-y divide-line border-y border-line">{changes.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
          <span className="min-w-0 break-words font-semibold">{row.name}</span>
          <span className="flex items-center gap-1.5 text-[14px] text-muted">{row.from}<Icon name="arrow-right" size={14} /><b className="font-semibold text-ink">{row.to}</b></span>
        </li>)}</ul>}
        <p>Danh sách này sẽ trở thành Ban chủ nhiệm và Ban chủ chốt của CLB ({roles.length} người) với đúng quyền chức năng đã tick. Nhiệm kỳ đang áp dụng (nếu có) sẽ chuyển sang “Đã kết thúc”.</p>
        <Notice tone="warning"><strong>Mọi người không có trong danh sách sẽ trở thành Thành viên</strong> và mất chức danh hiện tại ({dropped.length} người{demoted.length ? `, trong đó ${demoted.length} người đang giữ vai trò quản trị` : ""}).</Notice>
        <p className="text-xs text-muted">Thao tác này không hoàn tác tự động; muốn đổi lại phải kích hoạt một nhiệm kỳ khác.</p>
      </div>
    </Modal>;
  }
}
