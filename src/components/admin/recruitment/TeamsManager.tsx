"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { Button } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { FilterTabs } from "../ui/FilterTabs";
import { Modal } from "../ui/Modal";
import { Notice } from "../ui/Notice";
import { PageHeader } from "../ui/PageHeader";
import { Toast } from "../ui/Toast";

type Team = { id: string; club_id: string; name: string; description: string | null; image_url: string | null; created_at: string; duties: string[] | null; fit_for: string | null };
/** Nội dung đang gõ của một ban. `previewUrl` là địa chỉ tạm của ảnh vừa chọn. */
type Draft = { name: string; description: string; duties: string; fitFor: string; imageFile: File | null; previewUrl: string | null };
const NEW = "new";
const teamImageBucket = "team-images";
const teamColumns = "id,club_id,name,description,image_url,created_at,duties,fit_for";
const maxDuties = 6;
const maxDutyLength = 200;
// Cùng thứ tự với trang Giới thiệu (clubs.css): các ban xếp theo tên, lần lượt xanh, vàng, đỏ, mực.
const tones = ["bg-bit-blue [--dot:var(--color-ink)]", "bg-bit-yellow [--dot:var(--color-ink)]", "bg-bit-red [--dot:var(--color-ink)]", "bg-ink text-white"];
const draftOf = (team: Team | null): Draft => ({ name: team?.name ?? "", description: team?.description ?? "", duties: (team?.duties ?? []).join("\n"), fitFor: team?.fit_for ?? "", imageFile: null, previewUrl: null });
const dutyLines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

function teamImageStoragePath(imageUrl: string | null, clubId: string, teamId: string) {
  const marker = `/storage/v1/object/public/${teamImageBucket}/`;
  const markerIndex = imageUrl?.indexOf(marker) ?? -1;
  if (!imageUrl || markerIndex < 0) return null;
  try {
    const path = decodeURIComponent(imageUrl.slice(markerIndex + marker.length).split("?")[0]);
    return path.startsWith(`${clubId}/${teamId}/`) ? path : null;
  } catch {
    return null;
  }
}

export function TeamsManager() {
  const supabase = getSupabaseClient();
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedId, setSelectedId] = useState("");
  // Phần đang gõ dở của từng ban (khóa là id ban, hoặc NEW), nên xem ban khác rồi quay lại không bị mất.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [isCreating, setIsCreating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTeams = useCallback(async () => {
    if (!supabase) { setError("Chưa cấu hình kết nối Supabase."); setLoading(false); return; }
    if (!clubId) { setError("Tài khoản chưa được gán vào CLB nào."); setLoading(false); return; }
    setLoading(true); setFailed(false);
    const { data, error: queryError } = await supabase.from("teams")
      .select(teamColumns).eq("club_id", clubId).order("name");
    if (queryError) {
      setError(friendlyError(queryError, "Không tải được danh sách ban. Vui lòng thử lại."));
      setFailed(true);
    } else {
      const rows = (data ?? []) as Team[];
      setTeams(rows);
      setSelectedId((current) => rows.some((team) => team.id === current) ? current : rows[0]?.id ?? "");
      setError(null);
    }
    setLoading(false);
  }, [supabase, clubId]);

  useEffect(() => { void loadTeams(); }, [loadTeams]);

  const selected = teams.find((team) => team.id === selectedId) ?? null;
  const editing = isCreating ? null : selected;
  const key = editing?.id ?? NEW;
  const draft = drafts[key] ?? draftOf(editing);
  const change = (patch: Partial<Draft>) => setDrafts((rows) => ({ ...rows, [key]: { ...(rows[key] ?? draftOf(editing)), ...patch } }));
  function dropDraft() {
    if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
    setDrafts((rows) => Object.fromEntries(Object.entries(rows).filter(([id]) => id !== key)));
  }
  function chooseImage(file: File | undefined) {
    if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
    change({ imageFile: file ?? null, previewUrl: file ? URL.createObjectURL(file) : null });
  }

  function startCreate() { setIsCreating(true); setError(null); setNotice(null); }
  function cancelCreate() { dropDraft(); setIsCreating(false); }

  async function saveTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !clubId || !canWrite) return;
    const { description, fitFor, imageFile } = draft;
    const cleanName = draft.name.trim();
    if (!cleanName) return;
    const cleanDuties = dutyLines(draft.duties);
    if (cleanDuties.length > maxDuties) { setError(`Mục "Việc chính" tối đa ${maxDuties} dòng. Hãy gộp bớt các việc.`); return; }
    if (cleanDuties.some((line) => line.length > maxDutyLength)) { setError(`Mỗi việc chính tối đa ${maxDutyLength} ký tự. Hãy rút gọn dòng quá dài.`); return; }
    const profile = { duties: cleanDuties, fit_for: fitFor.trim() || null };
    if (imageFile && (!imageFile.type.match(/^image\/(jpeg|png|webp)$/) || imageFile.size > 5 * 1024 * 1024)) {
      setError("Ảnh phải có định dạng JPG, PNG hoặc WebP và dung lượng tối đa 5 MB.");
      return;
    }
    setBusy(true); setError(null); setNotice(null);
    const teamId = editing ? editing.id : crypto.randomUUID();
    const oldImageUrl = editing ? editing.image_url : null;
    let imageUrl = oldImageUrl;
    let uploadedPath: string | null = null;
    if (imageFile) {
      const extension = imageFile.type === "image/jpeg" ? "jpg" : imageFile.type === "image/png" ? "png" : "webp";
      uploadedPath = `${clubId}/${teamId}/${crypto.randomUUID()}.${extension}`;
      // Each upload gets a unique path, so long-lived browser/CDN caching is safe.
      const { error: uploadError } = await supabase.storage.from(teamImageBucket).upload(uploadedPath, imageFile, { contentType: imageFile.type, cacheControl: "31536000", upsert: false });
      if (uploadError) { setError(friendlyError(uploadError, "Không tải được ảnh lên. Vui lòng thử lại.")); setBusy(false); return; }
      imageUrl = supabase.storage.from(teamImageBucket).getPublicUrl(uploadedPath).data.publicUrl;
    }
    const result = editing
      ? await supabase.from("teams").update({ name: cleanName, description: description.trim() || null, ...profile, image_url: imageUrl }).eq("id", teamId).eq("club_id", clubId).select(teamColumns).single()
      : await supabase.from("teams").insert({ id: teamId, club_id: clubId, name: cleanName, description: description.trim() || null, ...profile, image_url: imageUrl }).select(teamColumns).single();
    setBusy(false);
    if (result.error) {
      if (uploadedPath) await supabase.storage.from(teamImageBucket).remove([uploadedPath]);
      setError(friendlyError(result.error, "Không lưu được ban. Vui lòng thử lại.")); return;
    }
    const saved = result.data as Team;
    const oldImagePath = teamImageStoragePath(oldImageUrl, clubId, teamId);
    if (oldImagePath && oldImageUrl !== imageUrl) await supabase.storage.from(teamImageBucket).remove([oldImagePath]);
    setTeams((rows) => [...rows.filter((team) => team.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, "vi")));
    dropDraft();
    setSelectedId(saved.id);
    setIsCreating(false);
    setNotice(isCreating ? "Đã tạo ban." : "Đã lưu thay đổi.");
    window.dispatchEvent(new Event("bit:teams-changed"));
  }

  async function deleteTeam() {
    if (!supabase || !clubId || !selected || !canWrite) return;
    setBusy(true); setError(null); setNotice(null);
    // Đếm theo tập ban (gồm cả người có ban này là ban phụ), không chỉ ban chính.
    // Việc chưa đóng (tasks.team_id) cũng chặn xóa: ban bị xóa thì việc mất ban sở hữu.
    const [members, positions, openTasks] = await Promise.all([
      supabase.from("club_member_teams").select("member_id", { count: "exact", head: true }).eq("team_id", selected.id),
      supabase.from("recruitment_positions").select("id", { count: "exact", head: true }).eq("team_id", selected.id),
      supabase.from("tasks").select("id", { count: "exact", head: true }).eq("team_id", selected.id).eq("status", "open"),
    ]);
    if (members.error || positions.error || openTasks.error) {
      setError(friendlyError(members.error ?? positions.error ?? openTasks.error, "Không kiểm tra được dữ liệu liên quan."));
      setBusy(false); setConfirming(false);
      return;
    }
    if ((openTasks.count ?? 0) > 0) {
      setError(`Ban còn ${openTasks.count} việc chưa đóng. Hãy đóng hoặc xóa các việc đó ở mục Giao việc trước khi xóa ban.`);
      setBusy(false); setConfirming(false);
      return;
    }
    if ((members.count ?? 0) > 0 || (positions.count ?? 0) > 0) {
      setError("Ban đang được gán cho thành viên hoặc vị trí tuyển. Hãy chuyển các dữ liệu đó sang ban khác trước khi xóa.");
      setBusy(false); setConfirming(false);
      return;
    }
    const { error: deleteError } = await supabase.from("teams").delete().eq("id", selected.id).eq("club_id", clubId);
    setBusy(false); setConfirming(false);
    if (deleteError) { setError(friendlyError(deleteError, "Không xóa được ban. Vui lòng thử lại.")); return; }
    const imagePath = teamImageStoragePath(selected.image_url, clubId, selected.id);
    if (imagePath) await supabase.storage.from(teamImageBucket).remove([imagePath]);
    dropDraft();
    const rows = teams.filter((team) => team.id !== selected.id);
    setTeams(rows);
    setSelectedId(rows[0]?.id ?? "");
    setNotice("Đã xóa ban.");
    window.dispatchEvent(new Event("bit:teams-changed"));
  }

  const locked = !canWrite || busy;
  // `team` null là form tạo mới trong ngăn kéo; form sửa phía sau vẫn vẽ nguyên để trang không mất chỗ cuộn.
  const renderForm = (team: Team | null) => {
    const draft = drafts[team?.id ?? NEW] ?? draftOf(team);
    const image = draft.previewUrl ?? team?.image_url;
    return <form onSubmit={saveTeam} className="min-w-0 space-y-4">
      <Field label="Tên ban"><input required maxLength={120} value={draft.name} onChange={(event) => change({ name: event.target.value })} disabled={locked} className={inputClass} /></Field>
      <Field label="Việc chính" hint={`Hiện thành danh sách ngắn trên thẻ ban. Mỗi dòng tối đa ${maxDutyLength} ký tự.`}><textarea rows={5} value={draft.duties} onChange={(event) => change({ duties: event.target.value })} disabled={locked} className={inputClass} placeholder="Mỗi dòng một việc, tối đa 6" /></Field>
      <Field label="Hợp với bạn nếu…" hint={`Một câu ngắn, tối đa 300 ký tự (${draft.fitFor.length}/300).`}><textarea rows={3} maxLength={300} value={draft.fitFor} onChange={(event) => change({ fitFor: event.target.value })} disabled={locked} className={inputClass} placeholder="Ví dụ: Bạn thích kể chuyện bằng chữ, hình ảnh hoặc video." /></Field>
      <Field label="Mô tả"><textarea rows={5} value={draft.description} onChange={(event) => change({ description: event.target.value })} disabled={locked} className={inputClass} placeholder="Giới thiệu nhiệm vụ và hoạt động của ban…" /></Field>
      <div>
        <p className="text-[14px] font-semibold">Ảnh ban</p>
        <div className="mt-[5px] flex flex-wrap items-center gap-x-4 gap-y-3">
          {image ? <img src={image} alt={`Ảnh ban ${draft.name || team?.name || ""}`} className="aspect-video w-40 rounded-lg object-cover" /> : <div className="grid aspect-video w-40 place-items-center rounded-lg border border-dashed border-line-strong bg-canvas px-2 text-center text-[14px] text-muted">Ban chưa có ảnh</div>}
          <div className="min-w-0 flex-1 basis-40">
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={locked} onChange={(event) => { chooseImage(event.target.files?.[0]); event.currentTarget.value = ""; }} className="sr-only" tabIndex={-1} aria-hidden="true" />
            {canWrite && <Button size="sm" icon="upload" onClick={(event) => (event.currentTarget.previousElementSibling as HTMLInputElement).click()} disabled={busy}>{image ? "Thay ảnh" : "Tải ảnh lên"}</Button>}
            <p className="mt-1.5 break-words text-xs text-muted">JPG, PNG hoặc WebP, tối đa 5 MB.{draft.imageFile ? ` Ảnh mới: ${draft.imageFile.name}` : ""}</p>
          </div>
        </div>
      </div>
      {canWrite && <div className={!team ? drawerActions : "sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-2 border-t border-line bg-white py-3.5"}>
        {error && isCreating === !team && <Notice tone="error" className="mb-0! w-full">{error}</Notice>}
        <Button type="submit" variant="primary" disabled={!!team && !drafts[team.id]} loading={busy && !confirming}>{busy && !confirming ? "Đang lưu…" : !team ? "Tạo ban" : "Lưu thay đổi"}</Button>
        {!team && <Button onClick={cancelCreate} disabled={busy}>Hủy</Button>}
        {team && <Button variant="danger" icon="trash" className="ml-auto" onClick={() => setConfirming(true)} disabled={busy}>Xóa ban</Button>}
      </div>}
    </form>;
  };

  return <section>
    <PageHeader title="Ban" description="Tạo và cập nhật thông tin các ban. Nội dung hiển thị ở trang Giới thiệu." actions={canWrite && <Button icon="plus" onClick={startCreate} aria-expanded={isCreating}>Thêm ban</Button>} />
    {/* Lỗi của form nằm ngay trên hàng nút: thông báo nổi ở đáy sẽ che mất nút Lưu. */}
    {error ? !selected && !isCreating && <Toast tone="error" onClose={() => setError(null)}>{error}</Toast> : notice && <Toast onClose={() => setNotice(null)}>{notice}</Toast>}
    <Drawer open={isCreating} title="Tạo ban mới" onClose={cancelCreate}>{renderForm(null)}</Drawer>
    {loading ? <div role="status" aria-label="Đang tải danh sách ban"><div className="h-10 animate-pulse rounded-lg bg-wash" /><div className="mt-6 grid gap-8 lg:grid-cols-2"><div className="h-72 animate-pulse rounded-lg bg-wash" /><div className="h-72 animate-pulse rounded-lg bg-wash" /></div></div>
      : failed ? <EmptyState title="Chưa tải được danh sách" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => void loadTeams()}>Tải lại</Button>} />
      : !selected ? <EmptyState title="Chưa có ban nào" description="Tạo ban đầu tiên để giới thiệu trên trang CLB." action={canWrite && <Button variant="primary" icon="plus" onClick={startCreate}>Thêm ban</Button>} />
      : <>
        <FilterTabs label="Danh sách ban" value={selected.id} onChange={(id) => { setSelectedId(id); setError(null); setNotice(null); }} options={teams.map((team) => ({ value: team.id, label: team.name }))} />
        <div className="mt-[22px] grid gap-8 lg:grid-cols-2">
          {renderForm(selected)}
          <TeamPreview draft={drafts[selected.id] ?? draftOf(selected)} imageUrl={selected.image_url} tone={tones[teams.indexOf(selected) % tones.length]} />
        </div>
      </>}
    {confirming && selected && <Modal title={`Xóa ban “${selected.name}”?`} busy={busy} onClose={() => setConfirming(false)} footer={<><Button data-autofocus="" disabled={busy} onClick={() => setConfirming(false)}>Hủy</Button><Button variant="danger-solid" loading={busy} onClick={() => void deleteTeam()}>Xóa ban</Button></>}>{null}</Modal>}
  </section>;
}

/** Xem trước khối của ban ở trang Giới thiệu: cùng màu, cùng chữ, cùng cách rút gọn với ClubTeams.tsx. */
function TeamPreview({ draft, imageUrl, tone }: { draft: Draft; imageUrl: string | null; tone: string }) {
  const description = draft.description.trim();
  const paragraphs = description.split(/\n\s*\n/);
  const duties = dutyLines(draft.duties);
  const fitFor = draft.fitFor.trim();
  const image = draft.previewUrl ?? imageUrl;
  const hasMore = description !== "" && (duties.length > 0 || paragraphs.length > 1 || description.length > 240);
  return <section aria-label="Xem trước" className={`min-w-0 self-start overflow-hidden rounded-lg lg:sticky lg:top-5 ${tone}`}>
    {image && <img src={image} alt="" className="aspect-[2/1] w-full object-cover" />}
    <div className="space-y-4 break-words p-[22px]">
      <h2 className="font-display text-[38px] font-extrabold leading-[1.04] tracking-[-.01em]">{draft.name.trim()}</h2>
      {duties.length > 0 && <ul className="site-hex-list">{duties.map((duty, index) => <li key={index}>{duty}</li>)}</ul>}
      {!duties.length && description && <p>{paragraphs[0]}</p>}
      {!description && !duties.length && !fitFor && <p>Thông tin giới thiệu của ban sẽ được cập nhật tại đây.</p>}
      {fitFor && <p><b className="block">Hợp với bạn nếu…</b>{fitFor}</p>}
      {hasMore && <details className="group">
        <summary className="site-link"><span className="group-open:hidden">Xem giới thiệu đầy đủ</span><span className="hidden group-open:inline">Thu gọn</span></summary>
        <p className="whitespace-pre-line pt-2">{description}</p>
      </details>}
    </div>
  </section>;
}
