"use client";

import { memo, useCallback, useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { useCurrentAdminClub } from "./AdminClubContext";
import { MemberImportDialog } from "./MemberImportDialog";
import { roleLabel, roleLabels } from "./roles";
import { CLUB_PERMISSIONS, isClubPermission } from "../../lib/admin/permissions";
import { normalizeSearchText } from "../../lib/recruitment/search";
import { notifyMembersChanged, requestJson, useLinkParams, useReloadOnAdminChange } from "./adminClient";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Drawer, drawerActions } from "./ui/Drawer";
import { EmptyState } from "./ui/EmptyState";
import { checkClass, Field, inputClass } from "./ui/Field";
import { FilterTabs } from "./ui/FilterTabs";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";
import { Panel } from "./ui/Panel";
import { Toast } from "./ui/Toast";

type Member = { id: string; full_name: string; student_code: string | null; class_name: string | null; team_id: string | null; team_ids?: string[] | null; role: string; is_active: boolean; user_id: string | null; email: string | null; phone: string | null; facebook_url: string | null; title: string | null; permissions: string[] | null; is_head: boolean | null };
type Team = { id: string; name: string };
type Draft = { full_name: string; student_code: string; class_name: string; team_ids: string[]; role: string; is_active: boolean; email: string; phone: string; facebook_url: string; title: string; permissions: string[] };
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
const draftOf = (member: Member): Draft => ({ full_name: member.full_name, student_code: member.student_code ?? "", class_name: member.class_name ?? "", team_ids: teamIdsOf(member), role: member.role, is_active: member.is_active, email: member.email ?? "", phone: member.phone ?? "", facebook_url: member.facebook_url ?? "", title: member.title ?? "", permissions: (member.permissions ?? []).filter(isClubPermission) });
const permissionText = (member: Member) => CLUB_PERMISSIONS.filter((permission) => member.permissions?.includes(permission.code)).map((permission) => permission.label).join(", ");

/** Có hay chưa có (tài khoản, Facebook). */
function Has({ value, missing }: { value: unknown; missing: string }) {
  return value ? <span className="inline-flex items-center gap-1 whitespace-nowrap text-success"><Icon name="check" size={14} />Đã có</span> : <span className={`whitespace-nowrap ${missing}`}>Chưa có</span>;
}

// Bề rộng cột của th (màn rộng) và td (màn hẹp ẩn đầu bảng nên cột lấy theo hàng dữ liệu đầu tiên).
const columns = { code: "hidden w-28 xl:table-cell", team: "hidden w-40 lg:table-cell xl:w-48", role: "w-32 lg:w-48", account: "hidden w-24 lg:table-cell", facebook: "hidden w-24 xl:table-cell" };
const headCell = "py-2.5 pr-3 font-medium";
const cell = "py-3 pr-3";

/** Một người trong danh sách. `memo`: gõ ô tìm chỉ vẽ lại những dòng thật sự đổi. */
const MemberRow = memo(function MemberRow({ member, teamNames, canWrite, onOpen }: { member: Member; teamNames: string; canWrite: boolean; onOpen: (member: Member) => void }) {
  // Bấm vào cả dòng là mở form. Đang bôi chọn chữ (chép email) thì không mở.
  function onClick(event: MouseEvent<HTMLElement>) {
    if (canWrite && !(event.target as HTMLElement).closest("button") && !window.getSelection()?.toString()) onOpen(member);
  }
  return <tr onClick={onClick} className={`border-b border-line transition-colors duration-100 ${canWrite ? "cursor-pointer hover:bg-canvas" : ""}`}>
    <td className={`${cell} max-lg:align-top`}>
      {canWrite ? <button type="button" title="Sửa" aria-label={`Sửa ${member.full_name}`} onClick={() => onOpen(member)} className="block max-w-full select-text break-words rounded text-left font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{member.full_name}</button>
        : <span className="block break-words font-semibold">{member.full_name}</span>}
      <span className="block truncate text-[14px] text-muted" title={member.email ?? undefined}>{member.email || "Chưa có email"}</span>
      <span className="block break-words text-[14px] text-muted xl:hidden">{member.student_code}{teamNames && <span className="lg:hidden">{member.student_code && " · "}{teamNames}</span>}</span>
      {!member.user_id && <span className="block text-[14px] font-semibold text-danger lg:hidden">Chưa có tài khoản</span>}
    </td>
    <td className={`${cell} ${columns.code} break-words tabular-nums`}>{member.student_code || "—"}</td>
    <td className={`${cell} ${columns.team} break-words`}>{teamNames || "—"}</td>
    <td className={`${columns.role} py-3 max-lg:text-right max-lg:align-top lg:pr-3`}>
      {member.role === "owner" && member.is_head ? <Badge tone="warning">Chủ nhiệm</Badge>
        : member.role === "member" ? <span className="text-muted">{roleLabel(member.role)}</span>
        : <Badge tone="info">{roleLabel(member.role)}</Badge>}
      {member.role === "admin" && <span className="mt-0.5 block text-xs text-muted max-lg:hidden">{permissionText(member) || "Chưa có quyền"}</span>}
      {member.title && <span className="mt-0.5 block break-words text-xs text-muted max-lg:hidden">{member.title}</span>}
    </td>
    <td className={`${cell} ${columns.account}`}><Has value={member.user_id} missing="font-semibold text-danger" /></td>
    <td className={`${cell} ${columns.facebook}`}><Has value={member.facebook_url} missing="text-muted" /></td>
  </tr>;
});

export function ClubMembersManager() {
  const { id: clubId, can } = useCurrentAdminClub();
  const canWrite = can("members");
  const [data, setData] = useState<{ clubId: string; members: Member[]; teams: Team[] } | null>(null);
  // Chỉ hiện khung chờ ở lần tải đầu của mỗi CLB; sau đó tải ngầm để danh sách không nhảy.
  const [failedClub, setFailedClub] = useState("");
  const loaded = data?.clubId === clubId ? data : null;
  const members = loaded?.members ?? [];
  const teams = loaded?.teams ?? [];
  const loading = !loaded && failedClub !== clubId;
  const [form, setForm] = useState<Member | "new" | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResults, setBulkResults] = useState<BulkResult[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [importNotice, setImportNotice] = useState("");
  const [tab, setTab] = useState<Tab>("active");
  const [pickedTeam, setTeamFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState<"remove" | "accounts" | null>(null);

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

  const openForm = useCallback((target: Member | "new") => { setForm(target); setRemoveError(""); setNotice(""); }, []);
  const closeForm = () => setForm(null);
  useLinkParams("/manage-clubs/members", loaded, (params) => {
    const member = members.find((row) => row.id === params.get("mo"));
    if (member) openForm(member);
    return !!member;
  });

  async function remove(member: Member) {
    setRemoving(true); setRemoveError(""); setNotice("");
    const result = await requestJson<object>(`/api/admin/club-members?clubId=${encodeURIComponent(clubId)}&id=${encodeURIComponent(member.id)}`, { method: "DELETE" }, "Không xóa được thành viên.");
    setRemoving(false); setConfirming(null);
    // 409: thành viên đã có lịch sử việc, máy chủ không cho xóa. Gợi ý tạm khóa để giữ lịch sử.
    if (result.status === 409) setRemoveError(result.error || "Thành viên đã có lịch sử việc. Hãy tạm khóa (bỏ tick Đang hoạt động) thay vì xóa để giữ lịch sử.");
    else if (!result.ok) setRemoveError(result.error);
    else { setNotice("Đã xóa thành viên khỏi CLB."); closeForm(); notifyMembersChanged(); }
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
  const editing = form && form !== "new" ? members.find((member) => member.id === form.id) ?? form : null;

  return <section>
    <PageHeader title="Thành viên" description="Danh sách, ban, vai trò và tài khoản của từng người." actions={canWrite && <>
      <MemberImportDialog clubId={clubId} disabled={loading || bulkBusy} onError={(message) => { setNotice(""); setError(message); }} onImported={(message) => { setError(""); setImportNotice(message); }} />
      <Button variant="primary" icon="plus" onClick={() => openForm("new")} aria-expanded={form === "new"}>Thêm thành viên</Button>
    </>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {importNotice && <Notice tone="success" action={<Button variant="ghost" size="sm" icon="close" aria-label="Đóng kết quả import" onClick={() => setImportNotice("")} />}>{importNotice}</Notice>}
    {canWrite && needAccount.length > 0 && <Notice tone="warning" action={<Button loading={bulkBusy} onClick={() => setConfirming("accounts")}>{bulkBusy ? "Đang tạo tài khoản…" : `Tạo ${needAccount.length} tài khoản`}</Button>}>{needAccount.length} thành viên có email nhưng chưa có tài khoản. Tạo xong, họ đăng nhập bằng Google.</Notice>}
    {bulkResults.length > 0 && <Panel title="Kết quả tạo tài khoản" className="mb-6" padded={false} actions={<Button variant="ghost" size="sm" icon="close" aria-label="Đóng kết quả" onClick={() => setBulkResults([])} />}><ul aria-label="Kết quả tạo tài khoản" tabIndex={0} className="max-h-72 divide-y divide-line overflow-y-auto border-b border-line">{bulkResults.map((row) => <li key={row.memberId} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5"><span className="min-w-0 break-words font-semibold">{memberName(row.memberId)}</span><span className={row.status === "error" ? "text-danger" : row.status === "skipped" ? "text-muted" : "text-success"}>{bulkStatusLabel[row.status] ?? row.status}{row.message ? ` · ${row.message}` : ""}</span></li>)}</ul></Panel>}
    <Drawer open={!!form} title={editing?.full_name ?? "Thêm thành viên"} onClose={closeForm}>
      <MemberForm key={editing?.id ?? "new"} member={editing} teams={teams} removeError={removeError} removing={removing} onClose={closeForm} onRemove={() => setConfirming("remove")} onSaved={(message) => { closeForm(); setNotice(message); notifyMembersChanged(); }} />
    </Drawer>
    {loading ? <div role="status" aria-label="Đang tải thành viên" className="space-y-4">{[0, 1, 2, 3].map((index) => <div key={index} className="h-12 animate-pulse rounded-lg bg-wash" />)}</div>
      : !loaded ? <EmptyState title="Chưa tải được danh sách" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => void load()}>Tải lại</Button>} />
      : !members.length ? <EmptyState title="CLB chưa có thành viên" description="Thêm từng người hoặc import từ file Excel." action={canWrite ? <Button icon="plus" onClick={() => openForm("new")}>Thêm thành viên</Button> : undefined} />
      : <>
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,420px)_minmax(0,12rem)_minmax(0,11rem)]">
          <div className="relative max-md:col-span-2">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Tìm thành viên" className={`${inputClass} pl-9!`} placeholder="Tìm theo tên, MSSV hoặc email" />
          </div>
          <select aria-label="Lọc theo ban" value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)} className={inputClass}><option value="all">Mọi ban</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
          <select aria-label="Lọc theo vai trò" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className={inputClass}><option value="all">Mọi vai trò</option>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </div>
        <div className="flex items-center gap-1 border-b border-line">
          <div className="-mb-px min-w-0 flex-1"><FilterTabs label="Lọc theo tình trạng" value={tab} onChange={setTab} options={tabs.map((item) => ({ value: item.value, label: item.label, count: matching.filter(item.match).length }))} /></div>
          <Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại danh sách" title="Tải lại" onClick={() => void load()} />
        </div>
        {shownMembers.length ? <table className="w-full table-fixed text-left">
          <thead className="border-b border-line text-[13px] text-muted max-lg:hidden">
            <tr>
              <th scope="col" className={headCell}>Thành viên</th>
              <th scope="col" className={`${headCell} ${columns.code}`}>MSSV</th>
              <th scope="col" className={`${headCell} ${columns.team}`}>Ban</th>
              <th scope="col" className={`${headCell} ${columns.role}`}>Vai trò và quyền</th>
              <th scope="col" className={`${headCell} ${columns.account}`}>Tài khoản</th>
              <th scope="col" className={`${headCell} ${columns.facebook}`}>Facebook</th>
            </tr>
          </thead>
          <tbody>{shownMembers.map((member) => <MemberRow key={member.id} member={member} teamNames={teamNames(member)} canWrite={canWrite} onOpen={openForm} />)}</tbody>
        </table>
        : filtersOn ? <EmptyState title={otherTab ? `Không có ai khớp ở mục “${currentTab.label}”` : "Không tìm thấy thành viên nào"} description={otherTab ? undefined : "Thử từ khóa khác hoặc bỏ lọc."} action={<>{otherTab && <Button onClick={() => setTab(otherTab.value)}>Xem mục “{otherTab.label}”</Button>}<Button variant="ghost" onClick={clearFilters}>Bỏ bộ lọc</Button></>} />
        : <EmptyState title={currentTab.empty} />}
      </>}
    {confirming === "remove" && editing && <Modal title={`Xóa ${editing.full_name} khỏi CLB?`} busy={removing} onClose={() => setConfirming(null)} footer={<><Button data-autofocus="" disabled={removing} onClick={() => setConfirming(null)}>Hủy</Button><Button variant="danger-solid" loading={removing} onClick={() => void remove(editing)}>Xóa thành viên</Button></>}>
      <p>Nếu còn được gán hỗ trợ phỏng vấn hoặc đã có lịch sử việc, hãy tạm ngừng hoạt động thay vì xóa. Tài khoản đăng nhập (nếu có) sẽ được giữ lại.</p>
    </Modal>}
    {confirming === "accounts" && <Modal title={`Tạo tài khoản cho ${needAccount.length} thành viên?`} onClose={() => setConfirming(null)} footer={<><Button data-autofocus="" onClick={() => setConfirming(null)}>Hủy</Button><Button variant="primary" onClick={() => void createAccounts()}>Tạo tài khoản</Button></>}>
      <p>Chỉ áp dụng cho thành viên có email nhưng chưa có tài khoản. Hệ thống không gửi email; thành viên đăng nhập bằng Google với đúng email này.</p>
    </Modal>}
  </section>;
}

/** Form thêm hoặc sửa một người. Giữ nháp ở đây để gõ chữ không vẽ lại cả danh sách phía sau. */
function MemberForm({ member, teams, removeError, removing, onClose, onRemove, onSaved }: { member: Member | null; teams: Team[]; removeError: string; removing: boolean; onClose: () => void; onRemove: () => void; onSaved: (message: string) => void }) {
  const { id: clubId, isHead, can } = useCurrentAdminClub();
  const canWrite = can("members");
  const [initial] = useState(() => member ? draftOf(member) : emptyDraft);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Máy chủ chỉ cho Chủ nhiệm sửa bất kỳ trường nào của dòng Ban chủ nhiệm/Ban chủ chốt (gồm cả chính mình).
  const staffLocked = !isHead && (draft.role === "owner" || draft.role === "admin");
  // Chủ nhiệm không xóa được; dòng Ban chủ nhiệm/chủ chốt chỉ Chủ nhiệm xóa (server cũng chặn).
  const canRemove = canWrite && !!member && !member.is_head && (isHead || member.role === "member");
  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const formError = error || removeError;
  const tick = "flex cursor-pointer items-center gap-2 max-lg:min-h-11";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true); setError("");
    // Chỉ Chủ nhiệm được gửi quyền chức năng; Ban chủ chốt không có quyền này nên bỏ trường đó.
    const { permissions, team_ids: teamIds, ...rest } = draft;
    // Chỉ gửi tập ban khi thật sự đổi, để không ghi đè ban vừa được thêm ở nơi khác (import, người khác) sau khi mở form.
    const teamsDirty = !member || teamIds.join() !== initial.team_ids.join();
    const result = await requestJson<object>("/api/admin/club-members", {
      method: member ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clubId, id: member?.id, ...rest, ...(staffLocked || !teamsDirty ? {} : { team_ids: teamIds }), ...(isHead ? { permissions: draft.role === "admin" ? permissions : [] } : {}) }),
    }, "Không lưu được thành viên.");
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    onSaved(member ? "Đã cập nhật thành viên." : "Đã thêm thành viên vào CLB.");
  }

  return <form onSubmit={save} className="space-y-4">
    {staffLocked && <Notice tone="warning">Chỉ Chủ nhiệm được sửa thông tin của thành viên Ban chủ nhiệm/Ban chủ chốt. Bạn chỉ xem được hồ sơ này.</Notice>}
    <fieldset disabled={staffLocked} className="grid min-w-0 gap-4 sm:grid-cols-2">
      <Field label="Họ và tên"><input required maxLength={200} value={draft.full_name} onChange={(event) => change({ full_name: event.target.value })} className={inputClass} /></Field>
      <Field label="Mã sinh viên"><input maxLength={100} value={draft.student_code} onChange={(event) => change({ student_code: event.target.value })} className={inputClass} /></Field>
      <Field label="Lớp"><input maxLength={100} value={draft.class_name} onChange={(event) => change({ class_name: event.target.value })} className={inputClass} /></Field>
      <Field label="Chức danh"><input value={draft.title} onChange={(event) => change({ title: event.target.value })} className={inputClass} placeholder="Ví dụ: Trưởng ban Truyền thông" /></Field>
      <Field label="Email"><input type="email" autoComplete="off" value={draft.email} onChange={(event) => change({ email: event.target.value })} className={inputClass} placeholder="ten@vi-du.vn" /></Field>
      <Field label="Số điện thoại"><input type="tel" autoComplete="off" value={draft.phone} onChange={(event) => change({ phone: event.target.value })} className={inputClass} /></Field>
      <Field label="Link Facebook" className="sm:col-span-2" hint={/^https:\/\//i.test(draft.facebook_url) ? <a href={draft.facebook_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center font-medium text-primary underline underline-offset-2 max-lg:min-h-11">Mở trang Facebook</a> : undefined}><input type="url" autoComplete="off" value={draft.facebook_url} onChange={(event) => change({ facebook_url: event.target.value })} className={inputClass} placeholder="https://facebook.com/…" /></Field>
      <fieldset className="min-w-0 sm:col-span-2"><legend className="text-[14px] font-semibold">Ban ({draft.team_ids.length} đã chọn)</legend>
        <p id="member-teams-hint" className="mt-1 text-xs text-muted">Chọn một hoặc nhiều ban. Ban chính (mặc định là ban chọn đầu tiên) là ban dùng để phân quyền quản lý.</p>
        {teams.length ? <ul aria-describedby="member-teams-hint" className={`mt-2 max-h-60 divide-y divide-line overflow-y-auto border-y border-line ${staffLocked ? "text-muted" : ""}`}>{teams.map((team) => {
          const checked = draft.team_ids.includes(team.id);
          return <li key={team.id} className="flex items-center justify-between gap-2 px-1">
            <label className={`${tick} min-w-0 flex-1 py-2`}><input type="checkbox" checked={checked} onChange={(event) => change({ team_ids: event.target.checked ? [...draft.team_ids, team.id] : draft.team_ids.filter((id) => id !== team.id) })} className={checkClass} /><span className="min-w-0 break-words">{team.name}</span></label>
            {checked && <label className={`${tick} shrink-0 text-[14px] text-muted`}><input type="radio" name="primary-team" aria-label={`Đặt ${team.name} làm ban chính`} checked={draft.team_ids[0] === team.id} onChange={() => change({ team_ids: [team.id, ...draft.team_ids.filter((id) => id !== team.id)] })} className={checkClass} />Ban chính</label>}
          </li>;
        })}</ul> : <p className="mt-2 text-xs text-muted">CLB chưa có ban nào. Hãy tạo ban ở mục Ban trước.</p>}
      </fieldset>
      <Field label="Vai trò trong CLB" hint="Vai trò Ban chủ nhiệm/Ban chủ chốt nên đổi qua mục Nhiệm kỳ khi sang nhiệm kỳ mới. Chỉ Chủ nhiệm được đổi vai trò và cấp quyền chức năng." className="sm:col-span-2"><select disabled={!isHead} value={draft.role} onChange={(event) => change({ role: event.target.value, permissions: event.target.value === "admin" ? draft.permissions : [] })} className={inputClass}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      {draft.role === "admin" && <fieldset className="min-w-0 sm:col-span-2"><legend className="text-[14px] font-semibold">Quyền chức năng</legend><div className="mt-1.5 grid gap-x-5 gap-y-1.5 sm:grid-cols-2">{CLUB_PERMISSIONS.map((permission) => <label key={permission.code} className={tick}><input type="checkbox" disabled={!isHead} checked={draft.permissions.includes(permission.code)} onChange={(event) => change({ permissions: event.target.checked ? [...new Set([...draft.permissions, permission.code])] : draft.permissions.filter((item) => item !== permission.code) })} className={checkClass} /> {permission.label}</label>)}</div>{!isHead && <p className="mt-1 text-xs text-muted">Chỉ Chủ nhiệm được cấp hoặc gỡ quyền.</p>}</fieldset>}
      <label className={`${tick} sm:col-span-2`}><input type="checkbox" checked={draft.is_active} onChange={(event) => change({ is_active: event.target.checked })} className={checkClass} /> Thành viên đang hoạt động</label>
    </fieldset>
    {!canWrite && <p className="text-xs text-warning-ink">Bạn chưa được cấp quyền Quản lý thành viên nên chỉ xem được danh sách.</p>}
    <div className={drawerActions}>
      {formError && <Notice tone="error" className="mb-0! w-full">{formError}</Notice>}
      <Button type="submit" variant="primary" disabled={!canWrite || staffLocked} loading={busy}>{busy ? "Đang lưu…" : member ? "Lưu thay đổi" : "Thêm thành viên"}</Button>
      {/* Hồ sơ chỉ xem: mọi ô bị khóa nên focus vào Hủy, nếu không Esc và Tab không vào ngăn kéo. */}
      <Button data-autofocus={staffLocked ? "" : undefined} onClick={onClose}>Hủy</Button>
      {canRemove && <Button variant="danger" icon="trash" className="sm:ml-auto" disabled={busy || removing} onClick={onRemove}>Xóa thành viên</Button>}
    </div>
  </form>;
}
