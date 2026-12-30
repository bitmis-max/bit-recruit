"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { friendlyError } from "../../lib/ui/friendly-error";
import { StoredImage } from "../site/StoredImage";
import { useCurrentAdminClub } from "./AdminClubContext";
import { requestJson } from "./adminClient";
import { DiscardModal } from "./tasks/DiscardModal";
import { ActionBar } from "./ui/ActionBar";
import { Button } from "./ui/Button";
import { Drawer, drawerActions } from "./ui/Drawer";
import { EmptyState } from "./ui/EmptyState";
import { Field, inputClass } from "./ui/Field";
import { Icon } from "./ui/Icon";
import { Modal } from "./ui/Modal";
import { Notice } from "./ui/Notice";
import { PageHeader } from "./ui/PageHeader";
import { Toast } from "./ui/Toast";

type ClubEvent = {
  id: string;
  club_id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  created_at: string;
};

type Loaded = { clubId: string; events: ClubEvent[]; savedOrderIds: string[]; error: string };
const idsOf = (events: ClubEvent[]) => events.map((event) => event.id);
const maxImageBytes = 4 * 1024 * 1024;
const gridClass = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-5 gap-y-6";

async function deleteEventImage(clubId: string, imageUrl: string) {
  const result = await requestJson<object>("/api/admin/events/image", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clubId, imageUrl }),
  }, "Không xóa được ảnh cũ.");
  if (!result.ok) throw new Error(result.error);
}

export function EventsManager() {
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [data, setData] = useState<Loaded | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [form, setForm] = useState<ClubEvent | "new" | null>(null);
  const [confirming, setConfirming] = useState<ClubEvent | null>(null);
  const [busy, setBusy] = useState<"" | "order" | "delete">("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void requestJson<{ events: ClubEvent[] }>(`/api/admin/events?clubId=${encodeURIComponent(clubId)}`, undefined, "Không tải được danh sách sự kiện.").then((result) => {
      if (!active) return;
      const events = result.data.events ?? [];
      setData({ clubId, events, savedOrderIds: idsOf(events), error: result.ok ? "" : friendlyError({ message: result.error }, "Không tải được danh sách sự kiện.") });
    });
    return () => { active = false; };
  }, [clubId, reloadKey]);

  const loaded = data?.clubId === clubId ? data : null;
  const events = loaded?.events ?? [];
  const savedOrderIds = loaded?.savedOrderIds ?? [];
  const orderHasChanges = events.some((event, index) => event.id !== savedOrderIds[index]);
  const resetMessages = () => { setError(null); setNotice(null); };
  // Đổi danh sách tại chỗ, không tải lại, để thứ tự vừa kéo mà chưa lưu không bị mất.
  const change = (patch: (current: Loaded) => Partial<Loaded>) => setData((current) => current && { ...current, ...patch(current) });

  function openForm(target: ClubEvent | "new") { resetMessages(); setForm(target); }

  function reorderEvents(id: string, targetId: string) {
    if (!canWrite || busy || id === targetId) return;
    const fromIndex = events.findIndex((event) => event.id === id);
    const toIndex = events.findIndex((event) => event.id === targetId);
    if (fromIndex < 0 || toIndex < 0) return;
    const reordered = [...events];
    const [dragged] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, dragged);
    change(() => ({ events: reordered }));
    resetMessages();
  }

  // Đổi chỗ với mục liền kề: dùng được bằng bàn phím và điện thoại (kéo thả không có ở đó).
  function moveEvent(index: number, delta: -1 | 1) {
    const target = events[index + delta];
    if (target) reorderEvents(events[index].id, target.id);
  }

  async function saveOrder() {
    if (!canWrite || busy || !orderHasChanges) return;
    setBusy("order"); resetMessages();
    const result = await requestJson<{ events: ClubEvent[] }>("/api/admin/events", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clubId, orderedEventIds: idsOf(events) }),
    }, "Không sắp xếp được sự kiện.");
    setBusy("");
    if (!result.ok) { setError(friendlyError({ message: result.error }, "Không lưu được thứ tự sự kiện.")); return; }
    const saved = result.data.events ?? [];
    change(() => ({ events: saved, savedOrderIds: idsOf(saved) }));
    setNotice("Đã lưu thứ tự hiển thị.");
  }

  function onSaved(saved: ClubEvent, created: boolean) {
    // Máy chủ luôn xếp sự kiện mới ở cuối.
    change((current) => created
      ? { events: [...current.events, saved], savedOrderIds: [...current.savedOrderIds, saved.id] }
      : { events: current.events.map((row) => row.id === saved.id ? saved : row) });
    setForm(null);
    setNotice(created ? "Đã tạo sự kiện." : "Đã lưu thay đổi.");
  }

  async function deleteEvent(target: ClubEvent) {
    if (!canWrite) return;
    setBusy("delete"); resetMessages();
    const result = await requestJson<object>(`/api/admin/events?clubId=${encodeURIComponent(clubId)}&id=${encodeURIComponent(target.id)}`, { method: "DELETE" }, "Không xóa được sự kiện.");
    if (result.ok && target.image_url) await deleteEventImage(clubId, target.image_url).catch(() => undefined);
    setBusy(""); setConfirming(null);
    if (!result.ok) { setError(friendlyError({ message: result.error }, "Không xóa được sự kiện.")); return; }
    change((current) => ({ events: current.events.filter((item) => item.id !== target.id), savedOrderIds: current.savedOrderIds.filter((id) => id !== target.id) }));
    setForm(null);
    setNotice("Đã xóa sự kiện.");
  }

  const canSort = canWrite && events.length > 1;

  return <section>
    <PageHeader title="Sự kiện" description="Tạo và cập nhật nội dung các sự kiện đang hiển thị trên trang Sự kiện." actions={canWrite && <Button variant="primary" icon="plus" onClick={() => openForm("new")} aria-expanded={form === "new"}>Thêm sự kiện</Button>} />
    {error ? <Toast tone="error" onClose={() => setError(null)}>{error}</Toast> : notice && <Toast onClose={() => setNotice(null)}>{notice}</Toast>}

    {!loaded ? <div role="status" aria-label="Đang tải danh sách sự kiện" className={gridClass}>{[0, 1, 2, 3].map((item) => <div key={item} className="aspect-[16/10] animate-pulse bg-wash" />)}</div>
      : loaded.error ? <Notice tone="error" action={<Button size="sm" onClick={() => { setData(null); setReloadKey((key) => key + 1); }}>Tải lại</Button>}>{loaded.error}</Notice>
      : !events.length ? <EmptyState title="Chưa có sự kiện nào" description="Thêm sự kiện đầu tiên để hiện trên trang Sự kiện." action={canWrite && <Button icon="plus" onClick={() => openForm("new")}>Thêm sự kiện</Button>} />
      : <ol aria-label="Sự kiện của CLB" className={gridClass}>{events.map((item, index) => <li key={item.id}
        onDragOver={(event) => { if (draggedId && !busy) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; if (overId !== item.id) setOverId(item.id); } }}
        onDrop={(event) => { event.preventDefault(); if (draggedId) reorderEvents(draggedId, item.id); setDraggedId(null); setOverId(null); }}
        className={`min-w-0 transition-opacity duration-150 ${draggedId === item.id ? "opacity-40" : overId === item.id ? "outline-2 outline-offset-4 outline-primary" : ""}`}>
        <button type="button" aria-haspopup="dialog" onClick={() => openForm(item)} className="group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
          <span className="relative grid aspect-[16/10] place-items-center overflow-hidden bg-wash text-[14px] text-muted">{item.image_url ? <StoredImage src={item.image_url} alt="" fill sizes="(max-width: 500px) 100vw, (max-width: 740px) 50vw, 300px" onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]" /> : "Sự kiện chưa có ảnh"}</span>
          <span className="mt-2.5 block break-words text-base font-semibold">{item.title}</span>
          {item.description && <span className="line-clamp-2 break-words text-[14px] text-muted">{item.description}</span>}
        </button>
        {canSort && <div role="group" aria-label={`Sắp xếp ${item.title}`} className="mt-1 flex items-center gap-0.5 text-muted">
          <span draggable={!busy} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.id); const card = event.currentTarget.closest("li"); if (card) event.dataTransfer.setDragImage(card, 16, card.offsetHeight - 16); setDraggedId(item.id); }} onDragEnd={() => { setDraggedId(null); setOverId(null); }} title="Kéo để sắp xếp" aria-hidden="true" className={`-ml-2 grid size-8 cursor-grab select-none place-items-center rounded-lg hover:bg-wash active:cursor-grabbing pointer-coarse:hidden ${busy ? "pointer-events-none" : ""}`}><Icon name="grip" /></span>
          <span aria-hidden="true" className="mr-auto min-w-6 text-[14px] tabular-nums">{index + 1}</span>
          {/* aria-disabled thay vì disabled: tới đầu hoặc cuối hàng thì nút vẫn giữ focus. */}
          <Button variant="ghost" size="sm" icon="arrow-up" aria-label="Đưa lên" title="Đưa lên" aria-disabled={index === 0 || !!busy || undefined} onClick={() => moveEvent(index, -1)} />
          <Button variant="ghost" size="sm" icon="arrow-down" aria-label="Đưa xuống" title="Đưa xuống" aria-disabled={index === events.length - 1 || !!busy || undefined} onClick={() => moveEvent(index, 1)} />
        </div>}
      </li>)}</ol>}
    {canWrite && orderHasChanges && <ActionBar label="Thứ tự có thay đổi chưa lưu.">
      <Button onClick={() => void saveOrder()} loading={busy === "order"}>{busy === "order" ? "Đang lưu…" : "Lưu thứ tự"}</Button>
      <Button variant="inverse" disabled={!!busy} onClick={() => change((current) => ({ events: current.savedOrderIds.flatMap((id) => current.events.find((event) => event.id === id) ?? []) }))}>Hoàn tác</Button>
    </ActionBar>}

    {form && <EventDrawer key={form === "new" ? "new" : form.id} event={form === "new" ? null : form} clubId={clubId} canWrite={canWrite} onClose={() => setForm(null)} onSaved={onSaved} onDelete={setConfirming} />}
    {confirming && <Modal title={`Xóa sự kiện “${confirming.title}”?`} busy={busy === "delete"} onClose={() => setConfirming(null)} footer={<><Button data-autofocus="" disabled={busy === "delete"} onClick={() => setConfirming(null)}>Hủy</Button><Button variant="danger-solid" loading={busy === "delete"} onClick={() => void deleteEvent(confirming)}>Xóa sự kiện</Button></>}>{null}</Modal>}
  </section>;
}

function EventDrawer({ event: current, clubId, canWrite, onClose, onSaved, onDelete }: { event: ClubEvent | null; clubId: string; canWrite: boolean; onClose: () => void; onSaved: (saved: ClubEvent, created: boolean) => void; onDelete: (target: ClubEvent) => void }) {
  const [title, setTitle] = useState(current?.title ?? "");
  const [description, setDescription] = useState(current?.description ?? "");
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  const dirty = canWrite && (title !== (current?.title ?? "") || description !== (current?.description ?? "") || !!image);
  const close = () => { if (busy) return; if (dirty) setLeaving(true); else onClose(); };

  function pickImage(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > maxImageBytes) { setError("Ảnh phải có định dạng JPG, PNG hoặc WebP và dung lượng tối đa 4 MB."); return; }
    setError("");
    setImage({ file, url: URL.createObjectURL(file) });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite) return;
    setBusy(true); setError("");
    let uploadedImageUrl: string | null = null;
    try {
      const eventId = current?.id ?? crypto.randomUUID();
      if (image) {
        const body = new FormData();
        body.append("clubId", clubId);
        body.append("eventId", eventId);
        body.append("file", image.file);
        const uploadResult = await requestJson<{ imageUrl: string }>("/api/admin/events/image", { method: "POST", body }, "Không tải được ảnh lên.");
        if (!uploadResult.ok || !uploadResult.data.imageUrl) throw new Error(uploadResult.error || "Không tải được ảnh lên.");
        uploadedImageUrl = uploadResult.data.imageUrl;
      }
      const oldImageUrl = current?.image_url ?? null;
      const imageUrl = uploadedImageUrl ?? oldImageUrl;
      const result = await requestJson<{ event: ClubEvent }>("/api/admin/events", {
        method: current ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId, id: eventId, title, description, image_url: imageUrl }),
      }, "Không lưu được sự kiện.");
      if (!result.ok || !result.data.event) throw new Error(result.error || "Không lưu được sự kiện.");
      uploadedImageUrl = null;
      if (oldImageUrl && oldImageUrl !== imageUrl) await deleteEventImage(clubId, oldImageUrl).catch(() => undefined);
      onSaved(result.data.event, !current);
    } catch (saveError) {
      if (uploadedImageUrl) await deleteEventImage(clubId, uploadedImageUrl).catch(() => undefined);
      setError(friendlyError(saveError, "Không lưu được sự kiện."));
      setBusy(false);
    }
  }

  return <>
    <Drawer open title={current ? "Thông tin sự kiện" : "Tạo sự kiện mới"} onClose={close}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Tên sự kiện"><input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} disabled={!canWrite || busy} className={inputClass} /></Field>
        <Field label="Mô tả"><textarea rows={6} value={description} onChange={(event) => setDescription(event.target.value)} disabled={!canWrite || busy} className={inputClass} /></Field>
        <div>
          <p className="text-[14px] font-semibold">Ảnh sự kiện</p>
          <div className="relative mt-[5px] grid aspect-video place-items-center overflow-hidden rounded-lg bg-wash text-muted">
            {/* Ảnh vừa chọn chưa có trên máy chủ nên không thu nhỏ bằng StoredImage được. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {image ? <img src={image.url} alt={`Ảnh sự kiện ${title}`} className="absolute inset-0 size-full object-cover" />
              : current?.image_url ? <StoredImage src={current.image_url} alt={`Ảnh sự kiện ${title}`} fill sizes="(max-width: 640px) 100vw, 528px" className="object-cover" />
              : "Sự kiện chưa có ảnh"}
          </div>
          <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" disabled={!canWrite || busy} onChange={(event) => { pickImage(event.target.files?.[0]); event.currentTarget.value = ""; }} className="sr-only" tabIndex={-1} aria-hidden="true" />
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            {canWrite && <Button size="sm" icon="upload" onClick={() => imageInput.current?.click()} disabled={busy}>{image || current?.image_url ? "Thay ảnh" : "Tải ảnh lên"}</Button>}
            <p className="min-w-0 flex-1 basis-48 break-words text-xs text-muted">JPG, PNG hoặc WebP, tối đa 4 MB.{image ? ` Ảnh mới: ${image.file.name}` : ""}</p>
          </div>
        </div>
        {canWrite && <div className={drawerActions}>
          {error && <Notice tone="error" className="mb-0! w-full">{error}</Notice>}
          <Button type="submit" variant="primary" loading={busy}>{busy ? "Đang lưu…" : current ? "Lưu thay đổi" : "Tạo sự kiện"}</Button>
          <Button onClick={close} disabled={busy}>Hủy</Button>
          {current && <Button variant="danger" icon="trash" className="ml-auto" onClick={() => onDelete(current)} disabled={busy}>Xóa sự kiện</Button>}
        </div>}
      </form>
    </Drawer>
    {leaving && <DiscardModal onStay={() => setLeaving(false)} onDiscard={onClose} />}
  </>;
}
