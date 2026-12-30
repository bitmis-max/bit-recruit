"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useCurrentAdminClub } from "./AdminClubContext";
import { roleLabel } from "./roles";
import { EditDrawer } from "./EditDrawer";
import { normalizeSearchText } from "../../lib/recruitment/search";
import { notifyMembersChanged, requestJson, useReloadOnAdminChange } from "./adminClient";
import { ActionMenu } from "./ui/ActionMenu";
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

type AccountRow = { memberId: string; memberName: string; role: string; account: { id: string; email: string; fullName: string } | null };

export function ClubAccountsManager() {
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [data, setData] = useState<{ clubId: string; rows: AccountRow[] } | null>(null);
  // Chỉ hiện khung chờ ở lần tải đầu của mỗi CLB; sau đó tải ngầm.
  const [failedClub, setFailedClub] = useState("");
  const loaded = data?.clubId === clubId ? data : null;
  const rows = loaded?.rows ?? [];
  const loading = !loaded && failedClub !== clubId;
  const [tab, setTab] = useState<"linked" | "unassigned">("linked");
  const [query, setQuery] = useState("");
  // "panel": mở từ nút đầu trang; "row": mở từ một dòng trong danh sách.
  const [creating, setCreating] = useState<"panel" | "row" | null>(null);
  const [memberId, setMemberId] = useState("");
  const [email, setEmail] = useState("");
  const [editing, setEditing] = useState<AccountRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setFailedClub("");
    const result = await requestJson<{ accounts: AccountRow[] }>(`/api/admin/accounts?clubId=${encodeURIComponent(clubId)}`, undefined, "Không tải được tài khoản.");
    if (!result.ok) { setError(result.error); setFailedClub(clubId); }
    else { setData({ clubId, rows: result.data.accounts ?? [] }); setError(""); }
  }, [clubId]);

  useEffect(() => { void load(); }, [load]);
  // Thành viên đổi ở màn khác (thêm, xóa, khóa, import, nhiệm kỳ): tải lại danh sách.
  useReloadOnAdminChange(() => void load());

  async function assign(mode: "invite" | "link" | "create") {
    setBusy(true); setFormError(""); setNotice("");
    const result = await requestJson<object>("/api/admin/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId, memberId, email, mode }) }, "Không gán được tài khoản.");
    setBusy(false);
    if (!result.ok) { setFormError(result.error); return; }
    setMemberId(""); setEmail(""); setCreating(null); setNotice(mode === "invite" ? "Đã gửi email mời tạo tài khoản và gán vào thành viên." : mode === "create" ? "Đã tạo tài khoản và gán vào thành viên. Thành viên đăng nhập bằng Google với email này." : "Đã gán tài khoản hiện có vào thành viên."); notifyMembersChanged();
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editing?.account) return;
    setBusy(true); setFormError(""); setNotice("");
    const result = await requestJson<object>("/api/admin/accounts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId, accountId: editing.account.id, email: editEmail, fullName: editName }) }, "Không cập nhật được tài khoản.");
    setBusy(false);
    if (!result.ok) { setFormError(result.error); return; }
    setEditing(null); setNotice("Đã cập nhật tài khoản."); notifyMembersChanged();
  }

  async function unlink(row: AccountRow) {
    if (!row.account || !confirm(`Gỡ tài khoản ${row.account.email} khỏi CLB này? Tài khoản đăng nhập vẫn được giữ nguyên.`)) return;
    const result = await requestJson<object>(`/api/admin/accounts?clubId=${encodeURIComponent(clubId)}&accountId=${encodeURIComponent(row.account.id)}`, { method: "DELETE" }, "Không gỡ được tài khoản.");
    if (!result.ok) setFormError(result.error);
    else { setEditing(null); setNotice("Đã gỡ liên kết tài khoản khỏi CLB."); notifyMembersChanged(); }
  }

  function openCreate(from: "panel" | "row", id = "") { setEditing(null); setCreating(from); setMemberId(id); setEmail(""); setFormError(""); setNotice(""); }
  function openEdit(row: AccountRow) { setCreating(null); setEditing(row); setFormError(""); setEditName(row.account?.fullName ?? row.memberName); setEditEmail(row.account?.email ?? ""); }

  const unassigned = rows.filter((row) => !row.account);
  const linked = rows.filter((row) => row.account);

  const needle = normalizeSearchText(query);
  const found = (row: AccountRow) => !needle || [row.memberName, row.account?.fullName, row.account?.email].some((value) => normalizeSearchText(value).includes(needle));
  const shownLinked = linked.filter(found);
  const shownUnassigned = unassigned.filter(found);
  const shown = tab === "linked" ? shownLinked : shownUnassigned;
  const otherCount = tab === "linked" ? shownUnassigned.length : shownLinked.length;
  const otherTab = tab === "linked" ? "unassigned" : "linked";
  const formErrorNotice = formError && <Notice tone="error" className="mb-0! w-full">{formError}</Notice>;
  const actionRow = "sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-zinc-100 bg-white py-4";

  const createForm = <form onSubmit={(event) => { event.preventDefault(); void assign("create"); }} className="space-y-4">
    <Field label="Thành viên chưa có tài khoản" hint={unassigned.length ? undefined : "Mọi thành viên đã có tài khoản."}><select required value={memberId} onChange={(event) => setMemberId(event.target.value)} className={inputClass} data-autofocus={creating === "panel" || undefined}><option value="">Chọn thành viên</option>{unassigned.map((row) => <option key={row.memberId} value={row.memberId}>{row.memberName} · {roleLabel(row.role)}</option>)}</select></Field>
    <Field label="Email tài khoản" hint="Không gửi email. Thành viên đăng nhập bằng Google với đúng email này."><input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} placeholder="ten@vi-du.vn" /></Field>
    <div className={actionRow}>
      {formErrorNotice}
      <Button type="submit" variant="primary" disabled={!canWrite || !unassigned.length} loading={busy}>{busy ? "Đang xử lý…" : "Tạo tài khoản"}</Button>
      <ActionMenu label="Cách khác" disabled={!canWrite || busy} items={[
        { key: "link", label: "Gán tài khoản hiện có", hint: memberId && email ? "Dùng khi email đã có tài khoản" : "Chọn thành viên và nhập email trước", disabled: !memberId || !email },
        { key: "invite", label: "Gửi lời mời và gán", hint: memberId && email ? "Gửi email mời thật" : "Chọn thành viên và nhập email trước", disabled: !memberId || !email },
      ]} onSelect={(key) => void assign(key as "link" | "invite")} />
    </div>
  </form>;

  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <PageHeader title="Tài khoản" description="Tài khoản đăng nhập của từng thành viên." actions={canWrite && <Button variant="primary" icon="plus" onClick={() => { if (creating !== "panel") openCreate("panel"); }} aria-expanded={creating === "panel"}>Tạo tài khoản</Button>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {!canWrite && <Notice tone="warning">Vai trò hiện tại chỉ có quyền xem.</Notice>}
    <CreatePanel open={creating === "panel"} title="Tạo tài khoản cho thành viên" onClose={() => setCreating(null)}>{createForm}</CreatePanel>
    <EditDrawer open={creating === "row"} title="Tạo tài khoản cho thành viên" onClose={() => setCreating(null)}>{createForm}</EditDrawer>
    <EditDrawer open={!!editing} title={editing ? `Tài khoản của ${editing.memberName}` : ""} onClose={() => setEditing(null)}>
      <form onSubmit={(event) => void saveEdit(event)} className="space-y-4">
        <Field label="Họ và tên" hint="Tên và email là thông tin của tài khoản dùng chung."><input required value={editName} onChange={(event) => setEditName(event.target.value)} className={inputClass} /></Field>
        <Field label="Email"><input required type="email" value={editEmail} onChange={(event) => setEditEmail(event.target.value)} className={inputClass} /></Field>
        <div className={actionRow}>
          {formErrorNotice}
          <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : "Lưu tài khoản"}</Button>
          <Button onClick={() => setEditing(null)}>Hủy</Button>
          {canWrite && editing && <Button variant="danger" className="sm:ml-auto" disabled={busy} onClick={() => void unlink(editing)}>Gỡ khỏi CLB</Button>}
        </div>
      </form>
    </EditDrawer>
    <Panel padded={false} className="overflow-hidden">
      {loading ? <div role="status" aria-label="Đang tải tài khoản" className="space-y-3 p-4 sm:p-5">{[0, 1, 2].map((index) => <div key={index} className="h-12 animate-pulse rounded-lg bg-zinc-100" />)}</div>
        : !loaded ? <EmptyState title="Chưa tải được danh sách" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => void load()}>Tải lại</Button>} />
        : <>
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pr-2">
            <div className="min-w-0"><FilterTabs label="Lọc theo tài khoản" value={tab} onChange={setTab} options={[{ value: "linked", label: "Đã có tài khoản", count: shownLinked.length }, { value: "unassigned", label: "Chưa có tài khoản", count: shownUnassigned.length }]} /></div>
            <Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại danh sách" title="Tải lại" onClick={() => void load()} />
          </div>
          <div className="border-b border-zinc-100 px-4 py-3 sm:px-5">
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Tìm tài khoản" className={`${inputClass} min-h-11 pl-9! md:min-h-0`} placeholder="Tìm theo tên hoặc email" />
            </div>
          </div>
          {shown.length ? <ul className="divide-y divide-zinc-100">{shown.map((row) => <li key={row.memberId} className="flex items-center gap-3 py-3 pl-4 pr-2 hover:bg-zinc-50 sm:pl-5">
            <div className="grid min-w-0 flex-1 gap-x-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem] md:items-center">
              <div className="min-w-0"><p className="break-words text-sm font-semibold text-zinc-900">{row.memberName}</p>{row.account?.fullName && row.account.fullName !== row.memberName && <p className="break-words text-xs text-zinc-500">Tên tài khoản: {row.account.fullName}</p>}</div>
              <p className={`truncate text-sm ${row.account ? "text-zinc-700" : "font-medium text-amber-800"}`} title={row.account?.email}>{row.account?.email ?? "Chưa có tài khoản"}</p>
              <p className="text-xs text-zinc-500 md:text-sm">{roleLabel(row.role)}</p>
            </div>
            {canWrite && (row.account
              ? <Button variant="ghost" icon="edit" aria-label={`Sửa tài khoản của ${row.memberName}`} title="Sửa" onClick={() => openEdit(row)} />
              : <Button size="sm" aria-label={`Tạo tài khoản cho ${row.memberName}`} onClick={() => openCreate("row", row.memberId)}>Tạo</Button>)}
          </li>)}</ul>
          : <EmptyState title={needle ? "Không tìm thấy ai khớp ở mục này" : tab === "linked" ? "Chưa có tài khoản nào được gán" : "Mọi thành viên đã có tài khoản"}
              action={needle ? <span className="flex flex-wrap justify-center gap-2">{otherCount > 0 && <Button onClick={() => setTab(otherTab)}>Xem {otherCount} kết quả ở mục kia</Button>}<Button variant="ghost" onClick={() => setQuery("")}>Xóa từ khóa</Button></span> : undefined} />}
        </>}
    </Panel>
  </section>;
}
