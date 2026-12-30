"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { StoredImage } from "../../site/StoredImage";
import { frameImageUrl, type AvatarFrame } from "../../frames/frameUrl";
import { useCurrentAdminClub } from "../AdminClubContext";
import { TASKS_CHANGED } from "../adminClient";
import { kindLabel } from "../tasks/types";
import { ActionMenu } from "../ui/ActionMenu";
import { Button } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { Notice } from "../ui/Notice";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Toast } from "../ui/Toast";

type Frame = AvatarFrame & { created_at: string; tasks: { id: string; title: string; status: string }[] };

const checkerClass = "bg-[repeating-conic-gradient(var(--color-wash)_0_25%,#fff_0_50%)] bg-[length:20px_20px]";
const gridClass = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-5 gap-y-7";
const maxBytes = 2 * 1024 * 1024;

export function FramesManager() {
  const supabase = getSupabaseClient();
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [loaded, setLoaded] = useState<{ key: string; rows: Frame[]; error: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmFrame, setConfirmFrame] = useState<Frame | null>(null);
  const [copiedId, setCopiedId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  useEffect(() => {
    if (!supabase || !clubId) return;
    let active = true;
    (async () => {
      const { data, error: loadError } = await supabase.from("avatar_frames").select("id,name,image_path,created_at,tasks(id,title,status)").eq("club_id", clubId).order("created_at", { ascending: false });
      if (active) setLoaded({ key: `${clubId}|${reloadKey}`, rows: (data ?? []) as unknown as Frame[], error: loadError ? friendlyError(loadError, "Không tải được danh sách khung. Vui lòng thử lại.") : "" });
    })();
    return () => { active = false; };
  }, [supabase, clubId, reloadKey]);

  const current = loaded && loaded.key === `${clubId}|${reloadKey}` ? loaded : null;
  const frames = loaded?.rows ?? [];
  const loading = !!supabase && !current;
  const load = () => setReloadKey((key) => key + 1);
  // Giao, đổi hoặc xóa việc ở màn Giao việc: cập nhật khung nào đang được dùng.
  useEffect(() => {
    const refresh = () => setReloadKey((key) => key + 1);
    window.addEventListener(TASKS_CHANGED, refresh);
    return () => window.removeEventListener(TASKS_CHANGED, refresh);
  }, []);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite) return;
    setFormError(""); setError(""); setNotice("");
    const file = image?.file;
    if (!file) { setFormError("Hãy chọn ảnh khung PNG."); return; }
    if (file.type !== "image/png") { setFormError("Khung phải là ảnh PNG (nền trong suốt)."); return; }
    if (file.size > maxBytes) { setFormError("Ảnh khung tối đa 2 MB."); return; }
    setBusy("upload");
    try {
      const form = new FormData();
      form.append("clubId", clubId);
      form.append("name", name.trim());
      form.append("file", file);
      const response = await fetch(`/api/admin/frames?clubId=${encodeURIComponent(clubId)}`, { method: "POST", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.error) { setFormError(result.error ?? "Không tải được khung lên."); return; }
      closeForm();
      setNotice("Đã thêm khung. Gửi link công khai bên dưới cho thành viên.");
      load();
    } catch {
      setFormError("Không kết nối được máy chủ.");
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!confirmFrame) return;
    const target = confirmFrame;
    setBusy("delete"); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/frames?clubId=${encodeURIComponent(clubId)}&id=${encodeURIComponent(target.id)}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.error) { setError(result.error ?? "Không xóa được khung."); return; }
      setNotice("Đã xóa khung.");
      load();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusy(""); setConfirmFrame(null);
    }
  }

  async function copyLink(frame: Frame) {
    setError("");
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/frames/${frame.id}`);
      setCopiedId(frame.id);
      window.setTimeout(() => setCopiedId((current) => current === frame.id ? "" : current), 2000);
    } catch {
      setError("Không sao chép được tự động. Hãy mở link rồi sao chép từ thanh địa chỉ.");
    }
  }

  function openForm() { setFormError(""); setError(""); setNotice(""); setCreating(true); }
  function closeForm() { setCreating(false); setName(""); setImage(null); setFormError(""); }

  const uploadForm = <form onSubmit={(event) => void upload(event)} className="space-y-4">
    <p className="text-[14px] text-muted">PNG vuông, từ 400 đến 2048 px mỗi cạnh, tối đa 2 MB. Phần giữa khung nên trong suốt để thấy ảnh của thành viên.</p>
    <Field label="Tên khung"><input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} disabled={busy === "upload"} className={inputClass} placeholder="Ví dụ: Khung Gen 17" /></Field>
    <Field label="Ảnh khung (PNG)" hint={image ? <span className="break-all">{`Đã chọn: ${image.file.name} (${(image.file.size / 1024).toFixed(0)} KB)`}</span> : undefined}><input required type="file" accept="image/png" disabled={busy === "upload"} onChange={(event) => { const file = event.target.files?.[0]; setFormError(""); setImage(file ? { file, url: URL.createObjectURL(file) } : null); }} className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-wash file:px-3 file:py-1 file:text-sm file:font-medium file:text-ink`} /></Field>
    {/* Ảnh vừa chọn từ máy, chưa có trên máy chủ. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {image && <img src={image.url} alt={`Khung ${name}`} className={`aspect-square w-full max-w-72 object-contain ${checkerClass}`} />}
    <div className={drawerActions}>
      {formError && <Notice tone="error" className="mb-0! w-full">{formError}</Notice>}
      <Button type="submit" variant="primary" icon="upload" loading={busy === "upload"} disabled={!supabase}>{busy === "upload" ? "Đang tải lên…" : "Tải khung lên"}</Button>
      <Button onClick={closeForm} disabled={busy === "upload"}>Hủy</Button>
    </div>
  </form>;

  return <section>
    <PageHeader title="Khung avatar" description="Tải lên khung PNG nền trong suốt cho sự kiện. Thành viên mở link công khai, chọn ảnh của mình và tải avatar có khung về. Ảnh của họ được ghép ngay trên máy, không tải lên đâu." actions={canWrite && <Button variant="primary" icon="plus" onClick={openForm} aria-expanded={creating}>Thêm khung</Button>} />
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {!supabase && <Notice tone="warning">Thiếu cấu hình Supabase.</Notice>}
    {current?.error && <Notice tone="error">{current.error}</Notice>}
    {!canWrite && <Notice tone="warning">Chỉ Ban chủ nhiệm và Ban chủ chốt được quản lý khung avatar.</Notice>}

    {canWrite && <Drawer open={creating} title="Thêm khung mới" onClose={() => { if (busy !== "upload") closeForm(); }}>{uploadForm}</Drawer>}

    <Panel title={`Các khung (${frames.length})`} padded={!!frames.length || loading} actions={<Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại danh sách khung" title="Tải lại" disabled={loading} onClick={load} />}>
      {loading ? <div role="status" aria-label="Đang tải khung" className={gridClass}>{[0, 1, 2].map((key) => <div key={key} className="aspect-square animate-pulse bg-wash" />)}</div>
        : frames.length ? <ul className={gridClass}>{frames.map((frame) => <li key={frame.id} className="min-w-0">
          <div className={`relative aspect-square overflow-hidden ${checkerClass}`}><StoredImage src={frameImageUrl(frame.image_path)} alt={`Khung ${frame.name}`} fill sizes="(max-width: 500px) 100vw, (max-width: 740px) 50vw, 300px" className="object-contain" /></div>
          <p className="mt-2.5 break-words text-base font-semibold">{frame.name}</p>
          {frame.tasks.filter((task) => task.status === "open").map((task) => <p key={task.id} className="break-words text-[14px] text-muted">{kindLabel.avatar}: <Link href={`/manage-clubs/tasks?mo=${task.id}`} className="text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-lg:inline-flex max-lg:min-h-11 max-lg:items-center">{task.title}</Link></p>)}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <Button size="sm" icon={copiedId === frame.id ? "check" : undefined} onClick={() => void copyLink(frame)}>{copiedId === frame.id ? "Đã sao chép" : "Sao chép link"}</Button>
            <ActionMenu variant="ghost" size="sm" label="Khác" aria-label={`Thao tác khác với khung ${frame.name}`} disabled={busy === "delete"} items={[{ key: "open", label: "Mở thử" }, ...(canWrite ? [{ key: "delete", label: "Xóa khung", danger: true }] : [])]} onSelect={(key) => { if (key === "delete") setConfirmFrame(frame); else window.open(`/frames/${frame.id}`, "_blank", "noopener,noreferrer"); }} />
          </div>
        </li>)}</ul>
        : !current?.error && <EmptyState title="CLB chưa có khung avatar nào" description="Tải khung đầu tiên lên để lấy link công khai cho thành viên." action={canWrite && <Button icon="plus" onClick={openForm}>Thêm khung</Button>} />}
    </Panel>

    {confirmFrame && <Modal title={`Xóa khung “${confirmFrame.name}”?`} busy={busy === "delete"} onClose={() => setConfirmFrame(null)} footer={<><Button data-autofocus="" disabled={busy === "delete"} onClick={() => setConfirmFrame(null)}>Hủy</Button><Button variant="danger-solid" icon="trash" loading={busy === "delete"} onClick={() => void remove()}>{busy === "delete" ? "Đang xóa…" : "Xóa khung"}</Button></>}>
      <p>Link công khai của khung sẽ không dùng được nữa. Các việc “Thay avatar” đang dùng khung này vẫn còn nhưng không còn gắn khung.</p>
    </Modal>}
  </section>;
}
