"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useCurrentAdminClub } from "./AdminClubContext";
import { roleLabel } from "./roles";
import { normalizeSearchText } from "../../lib/recruitment/search";
import { notifyMembersChanged, requestJson, useReloadOnAdminChange } from "./adminClient";
import { ActionMenu } from "./ui/ActionMenu";
import { Button } from "./ui/Button";
import { Drawer, drawerActions } from "./ui/Drawer";
import { EmptyState } from "./ui/EmptyState";
import { Field, inputClass } from "./ui/Field";
import { FilterTabs } from "./ui/FilterTabs";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";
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
  const [unlinking, setUnlinking] = useState(false);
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
    if (!row.account) return;
    setBusy(true); setFormError(""); setNotice("");
    const result = await requestJson<object>(`/api/admin/accounts?clubId=${encodeURIComponent(clubId)}&accountId=${encodeURIComponent(row.account.id)}`, { method: "DELETE" }, "Không gỡ được tài khoản.");
    setBusy(false); setUnlinking(false);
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

  const createForm = <form onSubmit={(event) => { event.preventDefault(); void assign("create"); }} className="space-y-4">
    <Field label="Thành viên chưa có tài khoản" hint={unassigned.length ? undefined : "Mọi thành viên đã có tài khoản."}><select required value={memberId} onChange={(event) => setMemberId(event.target.value)} className={inputClass} data-autofocus={creating === "panel" || undefined}><option value="">Chọn thành viên</option>{unassigned.map((row) => <option key={row.memberId} value={row.memberId}>{row.memberName} · {roleLabel(row.role)}</option>)}</select></Field>
    <Field label="Email tài khoản" hint="Không gửi email. Thành viên đăng nhập bằng Google với đúng email này."><input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} data-autofocus={creating === "row" || undefined} placeholder="ten@vi-du.vn" /></Field>
    <div className={drawerActions}>
      {formErrorNotice}
      <Button type="submit" variant="primary" disabled={!canWrite || !unassigned.length} loading={busy}>{busy ? "Đang xử lý…" : "Tạo tài khoản"}</Button>
      <ActionMenu label="Cách khác" disabled={!canWrite || busy} items={[
        { key: "link", label: "Gán tài khoản hiện có", hint: memberId && email ? "Dùng khi email đã có tài khoản" : "Chọn thành viên và nhập email trước", disabled: !memberId || !email },
        { key: "invite", label: "Gửi lời mời và gán", hint: memberId && email ? "Gửi email mời thật" : "Chọn thành viên và nhập email trước", disabled: !memberId || !email },
      ]} onSelect={(key) => void assign(key as "link" | "invite")} />
    </div>
  </form>;

  return <section>
    <PageHeader title="Tài khoản" description="Tài khoản đăng nhập của từng thành viên." actions={canWrite && <Button variant="primary" icon="plus" onClick={() => openCreate("panel")} aria-expanded={creating === "panel"}>Tạo tài khoản</Button>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {!canWrite && <Notice tone="warning">Vai trò hiện tại chỉ có quyền xem.</Notice>}
    <Drawer open={!!creating} title="Tạo tài khoản cho thành viên" onClose={() => setCreating(null)}>{createForm}</Drawer>
    <Drawer open={!!editing} title={editing ? `Tài khoản của ${editing.memberName}` : ""} onClose={() => setEditing(null)}>
      <form onSubmit={(event) => void saveEdit(event)} className="space-y-4">
        <Field label="Họ và tên" hint="Tên và email là thông tin của tài khoản dùng chung."><input required value={editName} onChange={(event) => setEditName(event.target.value)} className={inputClass} /></Field>
        <Field label="Email"><input required type="email" value={editEmail} onChange={(event) => setEditEmail(event.target.value)} className={inputClass} /></Field>
        <div className={drawerActions}>
          {formErrorNotice}
          <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : "Lưu tài khoản"}</Button>
          <Button onClick={() => setEditing(null)}>Hủy</Button>
          {canWrite && editing && <Button variant="danger" className="sm:ml-auto" disabled={busy} onClick={() => setUnlinking(true)}>Gỡ khỏi CLB</Button>}
        </div>
      </form>
    </Drawer>
    {loading ? <div role="status" aria-label="Đang tải tài khoản" className="space-y-4">{[0, 1, 2].map((index) => <div key={index} className="h-12 animate-pulse rounded-lg bg-wash" />)}</div>
      : !loaded ? <EmptyState title="Chưa tải được danh sách" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => void load()}>Tải lại</Button>} />
      : <>
        <div className="relative mb-3 max-w-[420px] max-md:max-w-none">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Tìm tài khoản" className={`${inputClass} pl-9!`} placeholder="Tìm theo tên hoặc email" />
        </div>
        <div className="flex items-center gap-1 border-b border-line">
          <div className="-mb-px min-w-0 flex-1"><FilterTabs label="Lọc theo tài khoản" value={tab} onChange={setTab} options={[{ value: "linked", label: "Đã có tài khoản", count: shownLinked.length }, { value: "unassigned", label: "Chưa có tài khoản", count: shownUnassigned.length }]} /></div>
          <Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại danh sách" title="Tải lại" onClick={() => void load()} />
        </div>
        {shown.length ? <table className="w-full table-fixed text-left">
          <thead className="border-b border-line text-[13px] text-muted max-lg:hidden"><tr>
            <th scope="col" className="py-2.5 pr-3 font-medium">Thành viên</th>
            <th scope="col" className="hidden py-2.5 pr-3 font-medium lg:table-cell">Email</th>
            <th scope="col" className="hidden w-40 py-2.5 pr-3 font-medium lg:table-cell">Vai trò</th>
            <th scope="col" className="w-20 py-2.5"><span className="sr-only">Sửa</span></th>
          </tr></thead>
          <tbody>{shown.map((row) => <tr key={row.memberId} className="border-b border-line transition-colors duration-100 hover:bg-canvas">
            <td className="py-2.5 pr-3">
              <span className="block break-words font-semibold">{row.memberName}</span>
              {row.account?.fullName && row.account.fullName !== row.memberName && <span className="block break-words text-[14px] text-muted">Tên tài khoản: {row.account.fullName}</span>}
              {row.account && <span className="block truncate text-[14px] text-muted lg:hidden" title={row.account.email}>{row.account.email}</span>}
              <span className="block text-[14px] text-muted lg:hidden">{roleLabel(row.role)}</span>
            </td>
            <td className="hidden truncate py-2.5 pr-3 lg:table-cell" title={row.account?.email}>{row.account?.email ?? <span className="font-semibold text-danger">Chưa có tài khoản</span>}</td>
            <td className="hidden py-2.5 pr-3 lg:table-cell">{roleLabel(row.role)}</td>
            <td className="w-20 py-2.5 text-right">{canWrite && (row.account
              ? <Button size="sm" aria-label={`Sửa tài khoản của ${row.memberName}`} onClick={() => openEdit(row)}>Sửa</Button>
              : <Button size="sm" aria-label={`Tạo tài khoản cho ${row.memberName}`} onClick={() => openCreate("row", row.memberId)}>Tạo</Button>)}</td>
          </tr>)}</tbody>
        </table>
        : <EmptyState title={needle ? "Không tìm thấy ai khớp ở mục này" : tab === "linked" ? "Chưa có tài khoản nào được gán" : "Mọi thành viên đã có tài khoản"}
            action={needle ? <>{otherCount > 0 && <Button onClick={() => setTab(otherTab)}>Xem {otherCount} kết quả ở mục kia</Button>}<Button variant="ghost" onClick={() => setQuery("")}>Xóa từ khóa</Button></> : undefined} />}
      </>}
    {unlinking && editing?.account && <Modal title={`Gỡ tài khoản ${editing.account.email} khỏi CLB này?`} busy={busy} onClose={() => setUnlinking(false)} footer={<><Button data-autofocus="" disabled={busy} onClick={() => setUnlinking(false)}>Hủy</Button><Button variant="danger-solid" loading={busy} onClick={() => void unlink(editing)}>Gỡ khỏi CLB</Button></>}>
      <p>Tài khoản đăng nhập vẫn được giữ nguyên.</p>
    </Modal>}
  </section>;
}
