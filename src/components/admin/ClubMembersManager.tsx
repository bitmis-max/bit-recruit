"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useCurrentAdminClub } from "./AdminClubContext";
import { MemberImportDialog } from "./MemberImportDialog";
import { roleLabel, roleLabels } from "./roles";
import { EditDrawer } from "./EditDrawer";
import { CLUB_PERMISSIONS, isClubPermission } from "../../lib/admin/permissions";
import { normalizeSearchText } from "../../lib/recruitment/search";
import { notifyMembersChanged, requestJson, useReloadOnAdminChange } from "./adminClient";
import { useDialog } from "./useDialog";
import { Button } from "./ui/Button";
import { CreatePanel } from "./ui/CreatePanel";
import { EmptyState } from "./ui/EmptyState";
import { Field, inputClass } from "./ui/Field";
import { FilterTabs } from "./ui/FilterTabs";
import { Icon } from "./ui/Icon";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";
import { Panel } from "./ui/Panel";
import { Toast } from "./ui/Toast";

type Member = { id: string; full_name: string; student_code: string | null; class_name: string | null; team_id: string | null; team_ids?: string[] | null; role: string; is_active: boolean; user_id: string | null; email: string | null; phone: string | null; facebook_url: string | null; title: string | null; permissions: string[] | null; is_head: boolean | null };
type Team = { id: string; name: string };
type Draft = { id?: string; full_name: string; student_code: string; class_name: string; team_ids: string[]; role: string; is_active: boolean; email: string; phone: string; facebook_url: string; title: string; permissions: string[]; initial_team_ids?: string[] };
type BulkResult = { memberId: string; status: "created" | "linked" | "skipped" | "error"; message?: string };
const emptyDraft: Draft = { full_name: "", student_code: "", class_name: "", team_ids: [], role: "member", is_active: true, email: "", phone: "", facebook_url: "", title: "", permissions: [] };
// Tập ban của thành viên, ban chính đứng đầu (API trả team_ids; dự phòng bằng team_id).
const teamIdsOf = (member: Member) => member.team_ids ?? (member.team_id ? [member.team_id] : []);
const bulkStatusLabel: Record<BulkResult["status"], string> = { created: "Đã tạo tài khoản", linked: "Đã gắn tài khoản có sẵn", skipped: "Bỏ qua", error: "Lỗi" };
type Tab = "active" | "noaccount" | "locked";
const tabs: { value: Tab; label: string; match: (member: Member) => boolean; empty: string }[] = [
  { value: "active", label: "Đang hoạt động", match: (member) => member.is_active, empty: "Không có ai đang hoạt động" },
  { value: "noaccount", label: "Chưa có tài khoản", match: (member) => member.is_active && !member.user_id, empty: "Mọi người đang hoạt động đều đã có tài khoản" },
  { value: "locked", label: "Tạm khóa", match: (member) => !member.is_active, empty: "Không có ai đang tạm khóa" },
];
const permissionText = (member: Member) => CLUB_PERMISSIONS.filter((permission) => member.permissions?.includes(permission.code)).map((permission) => permission.label).join(", ");

export function ClubMembersManager() {
  const { id: clubId, isHead, can } = useCurrentAdminClub();
  const canWrite = can("members");
  const [data, setData] = useState<{ clubId: string; members: Member[]; teams: Team[] } | null>(null);
  // Chỉ hiện khung chờ ở lần tải đầu của mỗi CLB; sau đó tải ngầm để danh sách không nhảy.
  const [failedClub, setFailedClub] = useState("");
  const loaded = data?.clubId === clubId ? data : null;
  const members = useMemo(() => loaded?.members ?? [], [loaded]);
  const teams = loaded?.teams ?? [];
  const loading = !loaded && failedClub !== clubId;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [formOpen, setFormOpen] = useState(false);
  // Máy chủ chỉ cho Chủ nhiệm sửa bất kỳ trường nào của dòng Ban chủ nhiệm/Ban chủ chốt (gồm cả chính mình).
  const staffLocked = !isHead && (draft.role === "owner" || draft.role === "admin");
  const [busy, setBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResults, setBulkResults] = useState<BulkResult[]>([]);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [importNotice, setImportNotice] = useState("");
  const [tab, setTab] = useState<Tab>("active");
  const [pickedTeam, setTeamFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState<{ kind: "remove"; member: Member } | { kind: "accounts" } | null>(null);
  const dialogRef = useDialog<HTMLDivElement>(() => setConfirming(null), !!confirming);

  const load = useCallback(async () => {
    setFailedClub("");
    const result = await requestJson<{ members: Member[]; teams: Team[] }>(`/api/admin/club-members?clubId=${encodeURIComponent(clubId)}`, undefined, "Không tải được thành viên.");
    if (!result.ok) { setError(result.error); setFailedClub(clubId); }
    else { setData({ clubId, members: result.data.members ?? [], teams: result.data.teams ?? [] }); setError(""); }
  }, [clubId]);

  useEffect(() => { void load(); }, [load]);
  // Ban đổi ở "Quản lí ban", thành viên đổi ở Tài khoản/Nhiệm kỳ/Import: tải lại danh sách.
  useReloadOnAdminChange(() => void load());

  // Ban của CLB khác (vừa đổi CLB) hoặc đã xóa thì bỏ lọc.
  const teamFilter = teams.some((team) => team.id === pickedTeam) ? pickedTeam : "all";
  const needle = normalizeSearchText(query);
  const matching = members.filter((member) => (!needle || [member.full_name, member.student_code, member.email].some((value) => normalizeSearchText(value).includes(needle)))
    && (teamFilter === "all" || teamIdsOf(member).includes(teamFilter))
    && (roleFilter === "all" || member.role === roleFilter));
  const currentTab = tabs.find((item) => item.value === tab)!;
  const shownMembers = matching.filter(currentTab.match);
  const filtersOn = !!needle || teamFilter !== "all" || roleFilter !== "all";
  // Bộ lọc không ra ai ở tab này nhưng có ở tab khác thì chỉ đường sang đó.
  const otherTab = tabs.find((item) => matching.some(item.match));
  const clearFilters = () => { setQuery(""); setTeamFilter("all"); setRoleFilter("all"); };
  const teamNames = (member: Member) => teamIdsOf(member).map((id) => teams.find((team) => team.id === id)?.name).filter(Boolean).join(", ");

  function openCreate() { setDraft(emptyDraft); setFormOpen(true); setFormError(""); setNotice(""); }
  function openEdit(member: Member) {
    setDraft({ id: member.id, full_name: member.full_name, student_code: member.student_code ?? "", class_name: member.class_name ?? "", team_ids: teamIdsOf(member), initial_team_ids: teamIdsOf(member), role: member.role, is_active: member.is_active, email: member.email ?? "", phone: member.phone ?? "", facebook_url: member.facebook_url ?? "", title: member.title ?? "", permissions: (member.permissions ?? []).filter(isClubPermission) });
    setFormOpen(true); setFormError("");
  }
  function closeForm() { setFormOpen(false); setDraft(emptyDraft); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true); setFormError(""); setNotice("");
    // Chỉ Chủ nhiệm được gửi quyền chức năng; Ban chủ chốt không có quyền này nên bỏ trường đó.
    const { permissions, team_ids: teamIds, initial_team_ids: initialTeamIds, ...rest } = draft;
    // Chỉ gửi tập ban khi thật sự đổi, để không ghi đè ban vừa được thêm ở nơi khác (import, người khác) sau khi mở form.
    const teamsDirty = !draft.id || teamIds.join() !== (initialTeamIds ?? []).join();
    const result = await requestJson<object>("/api/admin/club-members", {
      method: draft.id ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clubId, ...rest, ...(staffLocked || !teamsDirty ? {} : { team_ids: teamIds }), ...(isHead ? { permissions: draft.role === "admin" ? permissions : [] } : {}) }),
    }, "Không lưu được thành viên.");
    setBusy(false);
    if (!result.ok) { setFormError(result.error); return; }
    closeForm();
    setNotice(draft.id ? "Đã cập nhật thành viên." : "Đã thêm thành viên vào CLB.");
    notifyMembersChanged();
  }

  async function remove(member: Member) {
    setBusy(true); setFormError(""); setNotice(""); setConfirming(null);
    const result = await requestJson<object>(`/api/admin/club-members?clubId=${encodeURIComponent(clubId)}&id=${encodeURIComponent(member.id)}`, { method: "DELETE" }, "Không xóa được thành viên.");
    setBusy(false);
    // 409: thành viên đã có lịch sử việc, máy chủ không cho xóa. Gợi ý tạm khóa để giữ lịch sử.
    if (result.status === 409) setFormError(result.error || "Thành viên đã có lịch sử việc. Hãy tạm khóa (bỏ tick Đang hoạt động) thay vì xóa để giữ lịch sử.");
    else if (!result.ok) setFormError(result.error);
    else { setNotice("Đã xóa thành viên khỏi CLB."); if (draft.id === member.id) closeForm(); notifyMembersChanged(); }
  }

  const needAccount = members.filter((member) => member.is_active && member.email && !member.user_id);

  async function createAccounts() {
    if (!needAccount.length) return;
    setConfirming(null);
    setBulkBusy(true); setError(""); setNotice(""); setBulkResults([]);
    const result = await requestJson<{ data: { results: BulkResult[] } }>("/api/admin/accounts/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId, memberIds: needAccount.map((member) => member.id) }) }, "Không tạo được tài khoản hàng loạt.");
    setBulkBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setBulkResults(result.data.data?.results ?? []);
    notifyMembersChanged();
  }

  const memberName = (id: string) => members.find((member) => member.id === id)?.full_name ?? "Thành viên";
  const editing = draft.id ? members.find((member) => member.id === draft.id) : undefined;
  // Chủ nhiệm không xóa được; dòng Ban chủ nhiệm/chủ chốt chỉ Chủ nhiệm xóa (server cũng chặn).
  const canRemoveEditing = canWrite && !!editing && !editing.is_head && (isHead || editing.role === "member");

  const memberForm = <form onSubmit={save} className="space-y-4">
    {staffLocked && <Notice tone="warning" className="mb-0!">Chỉ Chủ nhiệm được sửa thông tin của thành viên Ban chủ nhiệm/Ban chủ chốt. Bạn chỉ xem được hồ sơ này.</Notice>}
    <fieldset disabled={staffLocked} className="grid min-w-0 gap-4 sm:grid-cols-2">
      <Field label="Họ và tên"><input required maxLength={200} value={draft.full_name} onChange={(event) => setDraft({ ...draft, full_name: event.target.value })} className={inputClass} data-autofocus /></Field>
      <Field label="Mã sinh viên"><input maxLength={100} value={draft.student_code} onChange={(event) => setDraft({ ...draft, student_code: event.target.value })} className={inputClass} /></Field>
      <Field label="Lớp"><input maxLength={100} value={draft.class_name} onChange={(event) => setDraft({ ...draft, class_name: event.target.value })} className={inputClass} /></Field>
      <Field label="Chức danh"><input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} className={inputClass} placeholder="Ví dụ: Trưởng ban Truyền thông" /></Field>
      <Field label="Email"><input type="email" autoComplete="off" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} className={inputClass} placeholder="ten@vi-du.vn" /></Field>
      <Field label="Số điện thoại"><input type="tel" autoComplete="off" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} className={inputClass} /></Field>
      <Field label="Link Facebook" className="sm:col-span-2" hint={/^https:\/\//i.test(draft.facebook_url) ? <a href={draft.facebook_url} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-800 underline">Mở trang Facebook</a> : undefined}><input type="url" autoComplete="off" value={draft.facebook_url} onChange={(event) => setDraft({ ...draft, facebook_url: event.target.value })} className={inputClass} placeholder="https://facebook.com/…" /></Field>
      <fieldset className="min-w-0 text-sm sm:col-span-2"><legend className="font-medium text-zinc-800">Ban ({draft.team_ids.length} đã chọn)</legend>
        <p id="member-teams-hint" className="mt-1 text-xs text-zinc-500">Chọn một hoặc nhiều ban. Ban chính (mặc định là ban chọn đầu tiên) là ban dùng để phân quyền quản lý.</p>
        {teams.length ? <ul aria-describedby="member-teams-hint" className={`mt-2 max-h-52 divide-y divide-zinc-100 overflow-y-auto border-y border-zinc-100 ${staffLocked ? "text-zinc-500" : ""}`}>{teams.map((team) => {
          const checked = draft.team_ids.includes(team.id);
          return <li key={team.id} className="flex items-center justify-between gap-2 py-2">
            <label className="flex min-w-0 cursor-pointer items-center gap-2"><input type="checkbox" checked={checked} onChange={(event) => setDraft({ ...draft, team_ids: event.target.checked ? [...draft.team_ids, team.id] : draft.team_ids.filter((id) => id !== team.id) })} className="shrink-0 accent-emerald-700" /><span className="min-w-0 break-words">{team.name}</span></label>
            {checked && <label className="flex shrink-0 cursor-pointer items-center gap-1 text-xs text-zinc-600"><input type="radio" name="primary-team" aria-label={`Đặt ${team.name} làm ban chính`} checked={draft.team_ids[0] === team.id} onChange={() => setDraft({ ...draft, team_ids: [team.id, ...draft.team_ids.filter((id) => id !== team.id)] })} className="accent-emerald-700" />Ban chính</label>}
          </li>;
        })}</ul> : <p className="mt-2 text-xs text-zinc-500">CLB chưa có ban nào. Hãy tạo ban ở mục Ban trước.</p>}
      </fieldset>
      <Field label="Vai trò trong CLB" hint="Vai trò Ban chủ nhiệm/Ban chủ chốt nên đổi qua mục Nhiệm kỳ khi sang nhiệm kỳ mới. Chỉ Chủ nhiệm được đổi vai trò và cấp quyền chức năng." className="sm:col-span-2"><select disabled={!isHead} value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value, permissions: event.target.value === "admin" ? draft.permissions : [] })} className={inputClass}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      {draft.role === "admin" && <fieldset className="min-w-0 text-sm sm:col-span-2"><legend className="font-medium text-zinc-800">Quyền chức năng</legend><div className="mt-1 flex flex-wrap gap-x-5 gap-y-1">{CLUB_PERMISSIONS.map((permission) => <label key={permission.code} className="flex cursor-pointer items-center gap-2"><input type="checkbox" disabled={!isHead} checked={draft.permissions.includes(permission.code)} onChange={(event) => setDraft({ ...draft, permissions: event.target.checked ? [...new Set([...draft.permissions, permission.code])] : draft.permissions.filter((item) => item !== permission.code) })} className="accent-emerald-700" /> {permission.label}</label>)}</div>{!isHead && <p className="mt-1 text-xs text-zinc-500">Chỉ Chủ nhiệm được cấp hoặc gỡ quyền.</p>}</fieldset>}
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={draft.is_active} onChange={(event) => setDraft({ ...draft, is_active: event.target.checked })} className="accent-emerald-700" /> Thành viên đang hoạt động</label>
    </fieldset>
    {!canWrite && <p className="text-xs text-amber-800">Bạn chưa được cấp quyền Quản lý thành viên nên chỉ xem được danh sách.</p>}
    <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-white py-4">
      {formError && <Notice tone="error" className="mb-0! w-full">{formError}</Notice>}
      <Button type="submit" variant="primary" disabled={!canWrite || staffLocked} loading={busy}>{busy ? "Đang lưu…" : draft.id ? "Lưu thay đổi" : "Thêm thành viên"}</Button>
      <Button onClick={closeForm}>Hủy</Button>
      {canRemoveEditing && editing && <Button variant="danger" icon="trash" className="sm:ml-auto" disabled={busy} onClick={() => setConfirming({ kind: "remove", member: editing })}>Xóa thành viên</Button>}
    </div>
  </form>;

  const roleCell = (member: Member) => <>
    {member.role === "owner" && member.is_head ? <span className="inline-block rounded-full bg-emerald-700 px-2 py-0.5 text-xs font-semibold text-white">Chủ nhiệm</span>
      : <span className={member.role === "member" ? "text-zinc-600" : "font-semibold"}>{roleLabel(member.role)}</span>}
    {member.role === "admin" && <span className="block text-xs text-zinc-500">{permissionText(member) || "Chưa có quyền"}</span>}
    {member.title && <span className="block break-words text-xs text-zinc-500">{member.title}</span>}
  </>;
  const cell = "px-3 py-3 align-middle";

  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <PageHeader title="Thành viên" description="Danh sách, ban, vai trò và tài khoản của từng người." actions={canWrite && <>
      <MemberImportDialog clubId={clubId} disabled={loading || busy || bulkBusy} onError={(message) => { setNotice(""); setError(message); }} onImported={(message) => { setError(""); setImportNotice(message); }} />
      <Button variant="primary" icon="plus" onClick={() => { if (!(formOpen && !draft.id)) openCreate(); }} aria-expanded={formOpen && !draft.id}>Thêm thành viên</Button>
    </>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {importNotice && <Notice tone="success" action={<Button variant="ghost" size="sm" icon="close" aria-label="Đóng kết quả import" onClick={() => setImportNotice("")} />}>{importNotice}</Notice>}
    {canWrite && needAccount.length > 0 && <Notice tone="warning" action={<Button size="sm" loading={bulkBusy} onClick={() => setConfirming({ kind: "accounts" })}>{bulkBusy ? "Đang tạo tài khoản…" : `Tạo ${needAccount.length} tài khoản`}</Button>}>{needAccount.length} thành viên có email nhưng chưa có tài khoản. Tạo xong, họ đăng nhập bằng Google.</Notice>}
    {bulkResults.length > 0 && <Panel title="Kết quả tạo tài khoản" className="mb-4" padded={false} actions={<Button variant="ghost" size="sm" icon="close" aria-label="Đóng kết quả" onClick={() => setBulkResults([])} />}><ul aria-label="Kết quả tạo tài khoản" className="max-h-72 divide-y divide-zinc-100 overflow-y-auto text-sm">{bulkResults.map((row) => <li key={row.memberId} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 sm:px-5"><span className="min-w-0 break-words font-medium">{memberName(row.memberId)}</span><span className={row.status === "error" ? "text-rose-700" : row.status === "skipped" ? "text-zinc-500" : "text-emerald-700"}>{bulkStatusLabel[row.status] ?? row.status}{row.message ? ` · ${row.message}` : ""}</span></li>)}</ul></Panel>}
    <CreatePanel open={formOpen && !draft.id} title="Thêm thành viên" onClose={closeForm}>{memberForm}</CreatePanel>
    <EditDrawer open={formOpen && !!draft.id} title={editing?.full_name ?? "Cập nhật thành viên"} onClose={closeForm}>{memberForm}</EditDrawer>
    <Panel padded={false} className="overflow-hidden">
      {loading ? <div role="status" aria-label="Đang tải thành viên" className="space-y-3 p-4 sm:p-5">{[0, 1, 2, 3].map((index) => <div key={index} className="h-12 animate-pulse rounded-lg bg-zinc-100" />)}</div>
        : !loaded ? <EmptyState title="Chưa tải được danh sách" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => void load()}>Tải lại</Button>} />
        : !members.length ? <EmptyState title="CLB chưa có thành viên" description="Thêm từng người hoặc import từ file Excel." action={canWrite ? <Button icon="plus" onClick={openCreate}>Thêm thành viên</Button> : undefined} />
        : <>
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pr-2">
            <div className="min-w-0"><FilterTabs label="Lọc theo tình trạng" value={tab} onChange={setTab} options={tabs.map((item) => ({ value: item.value, label: item.label, count: matching.filter(item.match).length }))} /></div>
            <Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại danh sách" title="Tải lại" onClick={() => void load()} />
          </div>
          <div className="grid grid-cols-2 gap-2 border-b border-zinc-100 px-4 py-3 sm:px-5 lg:grid-cols-[minmax(0,1fr)_11rem_10rem]">
            <div className="relative col-span-2 lg:col-span-1">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Tìm thành viên" className={`${inputClass} min-h-11 pl-9! md:min-h-0`} placeholder="Tìm theo tên, MSSV hoặc email" />
            </div>
            <select aria-label="Lọc theo ban" value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)} className={`${inputClass} min-h-11 md:min-h-0`}><option value="all">Mọi ban</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
            <select aria-label="Lọc theo vai trò" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className={`${inputClass} min-h-11 md:min-h-0`}><option value="all">Mọi vai trò</option>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </div>
          {shownMembers.length ? <table className="w-full table-fixed text-left text-sm">
            <thead className="border-b border-zinc-100 bg-zinc-50 text-xs text-zinc-600 max-md:sr-only">
              <tr>
                <th scope="col" className="py-2 pl-5 pr-3 font-semibold">Thành viên</th>
                <th scope="col" className="hidden w-28 px-3 font-semibold lg:table-cell">MSSV</th>
                <th scope="col" className="hidden w-32 px-3 font-semibold lg:table-cell xl:w-48">Ban</th>
                <th scope="col" className="hidden w-36 px-3 font-semibold md:table-cell xl:w-48">Vai trò và quyền</th>
                <th scope="col" className="hidden w-24 px-3 font-semibold md:table-cell">Tài khoản</th>
                <th scope="col" className="w-16"><span className="sr-only">Sửa</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">{shownMembers.map((member) => <tr key={member.id} className="hover:bg-zinc-50">
              <td className="py-3 pl-4 pr-3 align-middle sm:pl-5">
                <span className="block break-words font-semibold text-zinc-900">{member.full_name}</span>
                <span className="block truncate text-xs text-zinc-500" title={member.email ?? undefined}>{member.email || "Chưa có email"}</span>
                <span className="block break-words text-xs text-zinc-600 lg:hidden">{[member.student_code, teamNames(member)].filter(Boolean).join(" · ")}</span>
                <span className="block break-words text-xs text-zinc-600 md:hidden">{member.role === "owner" && member.is_head ? "Chủ nhiệm" : roleLabel(member.role)}{!member.user_id && <span className="font-medium text-amber-800"> · Chưa có tài khoản</span>}</span>
              </td>
              <td className={`${cell} hidden break-words tabular-nums text-zinc-700 lg:table-cell`}>{member.student_code || "—"}</td>
              <td className={`${cell} hidden break-words text-zinc-700 lg:table-cell`}>{teamNames(member) || "—"}</td>
              <td className={`${cell} hidden md:table-cell`}>{roleCell(member)}</td>
              <td className={`${cell} hidden md:table-cell`}>{member.user_id ? <span className="inline-flex items-center gap-1 whitespace-nowrap text-emerald-800"><Icon name="check" size={14} />Đã có</span> : <span className="whitespace-nowrap font-medium text-amber-800">Chưa có</span>}</td>
              <td className="w-16 pr-2 text-right align-middle">{canWrite && <Button variant="ghost" icon="edit" aria-label={`Sửa ${member.full_name}`} title="Sửa" onClick={() => openEdit(member)} />}</td>
            </tr>)}</tbody>
          </table>
          : filtersOn ? <EmptyState title={otherTab ? `Không có ai khớp ở mục “${currentTab.label}”` : "Không tìm thấy thành viên nào"} description={otherTab ? undefined : "Thử từ khóa khác hoặc bỏ lọc."} action={<span className="flex flex-wrap justify-center gap-2">{otherTab && <Button onClick={() => setTab(otherTab.value)}>Xem mục “{otherTab.label}”</Button>}<Button variant="ghost" onClick={clearFilters}>Bỏ bộ lọc</Button></span>} />
          : <EmptyState title={currentTab.empty} />}
        </>}
    </Panel>
    {confirming && <div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4">
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="members-confirm-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl outline-none">
        {confirming.kind === "remove" ? <>
          <h2 id="members-confirm-title" className="break-words text-lg font-semibold">Xóa {confirming.member.full_name} khỏi CLB?</h2>
          <p className="mt-3 text-sm text-zinc-700">Nếu còn được gán hỗ trợ phỏng vấn hoặc đã có lịch sử việc, hãy tạm ngừng hoạt động thay vì xóa. Tài khoản đăng nhập (nếu có) sẽ được giữ lại.</p>
        </> : <>
          <h2 id="members-confirm-title" className="text-lg font-semibold">Tạo tài khoản cho {needAccount.length} thành viên?</h2>
          <p className="mt-3 text-sm text-zinc-700">Chỉ áp dụng cho thành viên có email nhưng chưa có tài khoản. Hệ thống không gửi email; thành viên đăng nhập bằng Google với đúng email này.</p>
        </>}
        <div className="mt-5 flex justify-end gap-2"><Button data-autofocus onClick={() => setConfirming(null)}>Hủy</Button>{confirming.kind === "remove"
          ? <Button variant="danger" className="border border-rose-300" onClick={() => void remove(confirming.member)}>Xóa thành viên</Button>
          : <Button variant="primary" onClick={() => void createAccounts()}>Tạo tài khoản</Button>}</div>
      </div>
    </div>}
  </section>;
}
