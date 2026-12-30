"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { getCampaignLabel, getNearestCampaignId } from "../../../lib/recruitment/campaign-selection";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CreatePanel } from "../ui/CreatePanel";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Toast } from "../ui/Toast";
import { FormBuilder, interviewAvailabilityQuestion, type Question } from "./FormBuilder";
import { useListDetailFocus } from "./useListDetailFocus";

type Campaign = { id: string; club_id: string; name: string; description: string | null; status: "draft" | "open" | "closed" | "done"; start_date: string | null; end_date: string | null; created_at: string };
type Position = { id: string; campaign_id: string; team_id: string | null; name: string; description: string | null };
type Team = { id: string; name: string };
type ApplicationForm = { id: string; name: string; description: string | null; source_template_id: string | null };
type Supabase = NonNullable<ReturnType<typeof getSupabaseClient>>;

const statusLabels = { draft: "Nháp", open: "Đang mở", closed: "Đã đóng", done: "Hoàn tất" };
const toLocalDateTime = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";
const toIsoDateTime = (value: FormDataEntryValue | null) => { const text = String(value ?? ""); return text ? new Date(text).toISOString() : null; };
const countEditable = (rows: { question_text: string }[]) => rows.filter((row) => row.question_text.trim() !== interviewAvailabilityQuestion).length;

/** Số câu hỏi của biểu mẫu từng vị trí; vị trí chưa có biểu mẫu thì không có khóa. */
async function fetchFormCounts(supabase: Supabase, ids: string[]) {
  const counts: Record<string, number> = {};
  if (!ids.length) return counts;
  const { data, error } = await supabase.from("application_forms").select("position_id,form_questions(question_text)").in("position_id", ids);
  if (error) return null; // không biết số câu: đừng báo nhầm "Chưa có biểu mẫu"
  for (const row of (data ?? []) as unknown as { position_id: string; form_questions: { question_text: string }[] | null }[]) counts[row.position_id] = countEditable(row.form_questions ?? []);
  return counts;
}

export function RecruitmentManager() {
  const supabase = getSupabaseClient();
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignId, setCampaignId] = useState("");
  // Màn hẹp: chi tiết chỉ thay danh sách sau khi người dùng bấm một đợt.
  const [opened, setOpened] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [positions, setPositions] = useState<Position[]>([]);
  const [positionsState, setPositionsState] = useState({ campaignId: "", failed: false });
  const [positionsReload, setPositionsReload] = useState(0);
  // positionId: vị trí đang mở biểu mẫu. positionDraft: vị trí đang mở biểu mẫu hoặc đang sửa trong danh sách.
  const [positionId, setPositionId] = useState("");
  const [positionDraft, setPositionDraft] = useState<Position | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [form, setForm] = useState<ApplicationForm | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formFailed, setFormFailed] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  // Câu hỏi đã sửa/đổi thứ tự nhưng chưa bấm "Lưu các câu hỏi" (thêm/xóa câu hỏi thì đã ghi DB ngay).
  const [formDirty, setFormDirty] = useState(false);
  const [formReload, setFormReload] = useState(0);
  const [formCounts, setFormCounts] = useState<Record<string, number>>({});
  const [countsFailed, setCountsFailed] = useState(false);
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reportError = useCallback((message: string) => { setError(message); setNotice(null); }, []);
  const reportSuccess = useCallback((message: string) => { setNotice(message); setError(null); }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (!supabase) { setLoading(false); return; }
      if (!clubId) { setError("Tài khoản chưa được gán vào CLB nào."); setLoading(false); return; }
      const [{ data: clubTeams }, { data: campaignRows, error: campaignError }] = await Promise.all([
        supabase.from("teams").select("id,name").eq("club_id", clubId).order("name"),
        supabase.from("recruitment_campaigns").select("id,club_id,name,description,status,start_date,end_date,created_at").eq("club_id", clubId).order("created_at", { ascending: false }),
      ]);
      if (cancelled) return;
      setLoadFailed(!!campaignError);
      if (campaignError) setError(friendlyError(campaignError, "Không tải được danh sách đợt tuyển."));
      setTeams((clubTeams ?? []) as Team[]);
      const rows = (campaignRows ?? []) as Campaign[];
      setCampaigns(rows);
      setCampaignId(getNearestCampaignId(rows));
      setLoading(false);
    }
    void init();
    return () => { cancelled = true; };
  }, [supabase, clubId, reload]);

  const refreshTeams = useCallback(async () => {
    if (!supabase || !clubId) return;
    const { data } = await supabase.from("teams").select("id,name").eq("club_id", clubId).order("name");
    if (data) setTeams(data as Team[]);
  }, [supabase, clubId]);

  useEffect(() => {
    const handleTeamsChanged = () => { void refreshTeams(); };
    window.addEventListener("bit:teams-changed", handleTeamsChanged);
    window.addEventListener("focus", handleTeamsChanged);
    return () => {
      window.removeEventListener("bit:teams-changed", handleTeamsChanged);
      window.removeEventListener("focus", handleTeamsChanged);
    };
  }, [refreshTeams]);

  useEffect(() => {
    let cancelled = false;
    async function loadPositions() {
      if (!supabase || !campaignId) return;
      const { data, error: queryError } = await supabase.from("recruitment_positions").select("id,campaign_id,team_id,name,description").eq("campaign_id", campaignId).order("created_at");
      if (cancelled) return;
      if (queryError) { reportError(friendlyError(queryError, "Không tải được danh sách vị trí tuyển.")); setPositions([]); setPositionsState({ campaignId, failed: true }); return; }
      const rows = (data ?? []) as Position[];
      const counts = await fetchFormCounts(supabase, rows.map((row) => row.id));
      if (cancelled) return;
      setPositions(rows); setCountsFailed(counts === null); setFormCounts(counts ?? {}); setPositionsState({ campaignId, failed: false });
    }
    void loadPositions();
    return () => { cancelled = true; };
  }, [supabase, campaignId, positionsReload, reportError]);

  useEffect(() => {
    let cancelled = false;
    async function loadForm() {
      setForm(null); setQuestions([]); setFormDirty(false); setFormFailed(false);
      if (!supabase || !positionId) { setFormLoading(false); return; }
      setFormLoading(true);
      const { data: formRow, error: formError } = await supabase.from("application_forms").select("id,name,description,source_template_id").eq("position_id", positionId).maybeSingle();
      if (cancelled) return;
      if (formError) { reportError(friendlyError(formError, "Không tải được biểu mẫu của vị trí này.")); setFormFailed(true); setFormLoading(false); return; }
      if (!formRow) { setFormLoading(false); return; }
      setForm(formRow as ApplicationForm);
      const { data, error: questionError } = await supabase.from("form_questions").select("id,question_text,question_type,field_key,options,is_required,order_index").eq("form_id", formRow.id).order("order_index");
      if (cancelled) return;
      if (questionError) { reportError(friendlyError(questionError, "Không tải được câu hỏi của biểu mẫu.")); setFormFailed(true); } else setQuestions((data ?? []) as Question[]);
      setFormLoading(false);
    }
    void loadForm();
    return () => { cancelled = true; };
  }, [supabase, positionId, reportError, formReload]);

  function resetPosition() { setPositionId(""); setPositionDraft(null); setForm(null); setQuestions([]); setFormDirty(false); }
  const discardUnsaved = () => !formDirty || confirm("Có câu hỏi đã sửa nhưng chưa lưu. Bỏ các thay đổi này?");

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !clubId || !canWrite || !discardUnsaved()) return;
    const values = new FormData(event.currentTarget); setBusy(true);
    const { data, error: insertError } = await supabase.from("recruitment_campaigns").insert({ club_id: clubId, name: String(values.get("name")).trim(), description: String(values.get("description") ?? "").trim() || null, status: "draft" }).select("id,club_id,name,description,status,start_date,end_date,created_at").single();
    setBusy(false);
    if (insertError) reportError(friendlyError(insertError, "Không tạo được đợt tuyển.")); else { setCampaigns((rows) => [data as Campaign, ...rows]); resetPosition(); setCampaignId(data.id); setOpened(true); setCreatingCampaign(false); setEditingId(data.id); reportSuccess("Đã tạo đợt tuyển. Đặt thời gian và chuyển sang Đang mở khi sẵn sàng."); }
  }

  async function saveCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !campaign || !canWrite) return;
    const values = new FormData(event.currentTarget);
    const startDate = toIsoDateTime(values.get("start_date"));
    const endDate = toIsoDateTime(values.get("end_date"));
    if (startDate && endDate && new Date(endDate) < new Date(startDate)) { reportError("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu."); return; }
    setBusy(true);
    const payload = { name: String(values.get("name")).trim(), description: String(values.get("description") ?? "").trim() || null, status: String(values.get("status")), start_date: startDate, end_date: endDate };
    const { error: updateError } = await supabase.from("recruitment_campaigns").update(payload).eq("id", campaign.id);
    setBusy(false);
    if (updateError) reportError(friendlyError(updateError, "Không lưu được đợt tuyển.")); else { setCampaigns((rows) => rows.map((row) => row.id === campaign.id ? { ...row, ...payload } as Campaign : row)); setEditingId(""); reportSuccess("Đã lưu đợt tuyển."); }
  }

  async function deleteCampaign() {
    if (!supabase || !campaign || !confirm("Xóa đợt tuyển này cùng các ban, biểu mẫu và câu hỏi liên quan?")) return;
    const { count, error: countError } = await supabase.from("applications").select("id", { count: "exact", head: true }).eq("campaign_id", campaign.id);
    if (countError) { reportError(friendlyError(countError, "Không kiểm tra được số đơn ứng tuyển.")); return; }
    if (count) { reportError("Đợt tuyển đã có đơn ứng tuyển nên không thể xóa để bảo toàn hồ sơ. Hãy chuyển trạng thái sang Hoàn tất hoặc Đã đóng."); return; }
    const { error: deleteError } = await supabase.from("recruitment_campaigns").delete().eq("id", campaign.id);
    if (deleteError) reportError(friendlyError(deleteError, "Không xóa được đợt tuyển.")); else { const rows = campaigns.filter((row) => row.id !== campaign.id); resetPosition(); setCampaigns(rows); setCampaignId(getNearestCampaignId(rows)); setOpened(false); setEditingId(""); reportSuccess("Đã xóa đợt tuyển."); }
  }

  async function savePosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !campaignId || !canWrite) return;
    const values = new FormData(event.currentTarget);
    const payload = { campaign_id: campaignId, name: String(values.get("name")).trim(), description: String(values.get("description") ?? "").trim() || null, team_id: String(values.get("team_id") ?? "") || null };
    setBusy(true);
    const result = positionDraft?.id
      ? await supabase.from("recruitment_positions").update(payload).eq("id", positionDraft.id).select("id,campaign_id,team_id,name,description").single()
      : await supabase.from("recruitment_positions").insert(payload).select("id,campaign_id,team_id,name,description").single();
    setBusy(false);
    if (result.error) reportError(friendlyError(result.error, "Không lưu được vị trí tuyển.")); else { const row = result.data as Position; setPositions((items) => positionDraft?.id ? items.map((item) => item.id === row.id ? row : item) : [...items, row]); resetPosition(); reportSuccess(positionDraft?.id ? "Đã lưu vị trí tuyển." : "Đã tạo vị trí tuyển."); }
  }

  function newPosition() { resetPosition(); setPositionDraft({ id: "", campaign_id: campaignId, team_id: null, name: "", description: null }); }

  async function deletePosition() {
    if (!supabase || !positionDraft?.id || !confirm("Xóa vị trí cùng biểu mẫu và câu hỏi của ban?")) return;
    const { count, error: countError } = await supabase.from("applications").select("id", { count: "exact", head: true }).eq("position_id", positionDraft.id);
    if (countError) { reportError(friendlyError(countError, "Không kiểm tra được số đơn ứng tuyển.")); return; }
    if (count) { reportError("Ban tuyển đã có đơn ứng tuyển nên không thể xóa để bảo toàn hồ sơ."); return; }
    const { error: deleteError } = await supabase.from("recruitment_positions").delete().eq("id", positionDraft.id);
    if (deleteError) reportError(friendlyError(deleteError, "Không xóa được vị trí tuyển.")); else { setPositions(positions.filter((row) => row.id !== positionDraft.id)); resetPosition(); reportSuccess("Đã xóa vị trí."); }
  }

  function backToCampaign() {
    if (!discardUnsaved()) return;
    // Số câu hỏi lấy theo biểu mẫu vừa mở, khỏi tải lại.
    if (!formLoading && !formFailed) setFormCounts((counts) => {
      const next = { ...counts };
      if (form) next[positionId] = countEditable(questions); else delete next[positionId];
      return next;
    });
    resetPosition();
  }

  function openForm(position: Position) { setPositionId(position.id); setPositionDraft(position); window.scrollTo({ top: 0 }); }

  function selectCampaign(id: string) {
    if (id !== campaignId) { if (!discardUnsaved()) return; resetPosition(); setEditingId(""); setCampaignId(id); }
    setOpened(true);
  }

  const campaign = campaigns.find((row) => row.id === campaignId) ?? null;
  const info = campaign && getCampaignLabel(campaign);
  const positionsLoading = positionsState.campaignId !== campaignId;
  const missingForms = positionsLoading || countsFailed ? 0 : positions.filter((position) => formCounts[position.id] === undefined).length;
  const teamName = (teamId: string | null) => teams.find((team) => team.id === teamId)?.name;
  const showForm = !!positionId && !!positionDraft;
  const detailRef = useListDetailFocus(opened ? campaignId : null, "campaign");

  const positionForm = positionDraft && <form key={positionDraft.id || "new-position"} onSubmit={savePosition} onKeyDown={(event) => { if (event.key === "Escape") resetPosition(); }} className="grid gap-4 sm:grid-cols-2">
    <Field label="Tên vị trí"><input name="name" required autoFocus defaultValue={positionDraft.name} disabled={!canWrite} className={inputClass} /></Field>
    <Field label="Ban chủ quản"><select name="team_id" defaultValue={positionDraft.team_id ?? ""} disabled={!canWrite} className={inputClass}><option value="" disabled>Chọn ban</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></Field>
    <Field label="Mô tả" className="sm:col-span-2"><textarea name="description" rows={2} defaultValue={positionDraft.description ?? ""} disabled={!canWrite} className={inputClass} /></Field>
    <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
      {canWrite && <Button type="submit" variant="primary" loading={busy}>{positionDraft.id ? "Lưu vị trí" : "Tạo vị trí"}</Button>}
      <Button onClick={resetPosition}>{canWrite ? "Hủy" : "Đóng"}</Button>
      {canWrite && positionDraft.id && <Button variant="danger" icon="trash" className="sm:ml-auto" onClick={() => void deletePosition()}>Xóa vị trí</Button>}
    </div>
  </form>;

  if (loading) return <section className="mx-auto max-w-6xl p-5 sm:p-8"><div role="status" aria-label="Đang tải dữ liệu tuyển gen" className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]"><div className="h-48 animate-pulse rounded-xl bg-zinc-100" /><div className="h-72 animate-pulse rounded-xl bg-zinc-100" /></div></section>;
  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <div className={opened ? "hidden lg:block" : ""}>
      <PageHeader title="Đợt tuyển" description="Đợt tuyển, vị trí tuyển và biểu mẫu ứng tuyển của CLB." actions={canWrite && <Button variant="primary" icon="plus" onClick={() => setCreatingCampaign(true)} aria-expanded={creatingCampaign}>Đợt tuyển mới</Button>} />
    </div>
    {error ? <Toast tone="error" onClose={() => setError(null)}>{error}</Toast>
      : notice && <Toast onClose={() => setNotice(null)}>{notice}</Toast>}
    <CreatePanel open={creatingCampaign} title="Tạo đợt tuyển" onClose={() => setCreatingCampaign(false)}>
      <form onSubmit={createCampaign} className="space-y-4">
        <Field label="Tên đợt tuyển"><input required name="name" className={inputClass} placeholder="Tuyển thành viên 2026" data-autofocus /></Field>
        <Field label="Mô tả"><textarea name="description" rows={2} className={inputClass} /></Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" loading={busy}>{busy ? "Đang tạo…" : "Tạo đợt tuyển"}</Button><Button onClick={() => setCreatingCampaign(false)}>Hủy</Button></div>
      </form>
    </CreatePanel>
    {!campaigns.length
      ? <Panel padded={false}>{loadFailed
        ? <EmptyState title="Chưa tải được dữ liệu" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => { setError(null); setLoading(true); setReload((n) => n + 1); }}>Tải lại</Button>} />
        : <EmptyState title="Chưa có đợt tuyển" description={canWrite ? "Tạo đợt tuyển đầu tiên để thêm vị trí và biểu mẫu ứng tuyển." : "CLB chưa có đợt tuyển nào."} action={canWrite && !creatingCampaign && <Button variant="primary" icon="plus" onClick={() => setCreatingCampaign(true)}>Đợt tuyển mới</Button>} />}</Panel>
      : <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Panel padded={false} className={`overflow-hidden ${opened ? "hidden lg:block" : ""}`}>
          <ul aria-label="Các đợt tuyển" className="divide-y divide-zinc-100">{campaigns.map((row) => {
            const state = getCampaignLabel(row);
            const active = row.id === campaignId;
            return <li key={row.id}><button type="button" id={`campaign-${row.id}`} aria-current={active || undefined} onClick={() => selectCampaign(row.id)} className={`flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${active ? "lg:bg-emerald-50" : "hover:bg-zinc-50"}`}>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold text-zinc-900 line-clamp-2">{row.name}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-600"><Badge tone={state.tone}>{state.label}</Badge>{state.timing}</span>
              </span>
              <Icon name="chevron-right" className="shrink-0 text-zinc-400 lg:hidden" />
            </button></li>;
          })}</ul>
        </Panel>
        {campaign && info && <div ref={detailRef} tabIndex={-1} className={`min-w-0 outline-none ${opened ? "" : "hidden lg:block"}`}>
          {showForm
            ? <>
              <Button variant="ghost" className="-ml-3 mb-1" onClick={backToCampaign}><Icon name="chevron-right" className="rotate-180" />Quay lại đợt tuyển</Button>
              <p className="mb-3 break-words text-sm text-zinc-600">{campaign.name} · <span className="font-medium text-zinc-900">{positionDraft.name}</span></p>
              {formLoading
                ? <div role="status" aria-label="Đang tải biểu mẫu" className="h-64 animate-pulse rounded-xl bg-zinc-100" />
                : formFailed
                  ? <Panel padded={false}><EmptyState title="Chưa tải được biểu mẫu" action={<Button icon="refresh" onClick={() => { setError(null); setFormReload((n) => n + 1); }}>Tải lại</Button>} /></Panel>
                  : <FormBuilder key={`form-builder-${positionId}`} positionId={positionId} form={form} questions={questions} canWrite={canWrite} dirty={formDirty} onFormChange={setForm} onQuestionsChange={setQuestions} onError={reportError} onSuccess={reportSuccess} onDirtyChange={setFormDirty} />}
            </>
            : <div className="space-y-4">
              <Button variant="ghost" className="-ml-3 -mb-2 lg:hidden" onClick={() => setOpened(false)}><Icon name="chevron-right" className="rotate-180" />Danh sách đợt tuyển</Button>
              <CreatePanel open={editingId === campaign.id} title="Sửa đợt tuyển" onClose={() => setEditingId("")}>
                <form key={campaign.id} onSubmit={saveCampaign} className="grid gap-4 sm:grid-cols-2">
                  <Field label="Tên"><input name="name" required defaultValue={campaign.name} className={inputClass} /></Field>
                  <Field label="Trạng thái"><select name="status" defaultValue={campaign.status} className={inputClass}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
                  <Field label="Bắt đầu"><input type="datetime-local" name="start_date" defaultValue={toLocalDateTime(campaign.start_date)} className={inputClass} /></Field>
                  <Field label="Kết thúc"><input type="datetime-local" name="end_date" defaultValue={toLocalDateTime(campaign.end_date)} className={inputClass} /></Field>
                  <Field label="Mô tả" className="sm:col-span-2"><textarea name="description" rows={3} defaultValue={campaign.description ?? ""} className={inputClass} /></Field>
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                    <Button type="submit" variant="primary" loading={busy}>Lưu đợt tuyển</Button>
                    <Button onClick={() => setEditingId("")}>Hủy</Button>
                    <Button variant="danger" icon="trash" className="sm:ml-auto" onClick={() => void deleteCampaign()}>Xóa đợt tuyển</Button>
                  </div>
                </form>
              </CreatePanel>
              <Panel>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <h2 className="break-words text-lg font-semibold text-zinc-900">{campaign.name}</h2>
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-zinc-700"><Badge tone={info.tone}>{info.label}</Badge>{info.timing}</p>
                    {info.tone === "warning" && canWrite && <p className="mt-1.5 text-xs text-amber-800">Gia hạn ngày kết thúc hoặc chuyển đợt sang “Đã đóng”.</p>}
                    {campaign.description && <p className="mt-2 whitespace-pre-line break-words text-sm text-zinc-600 line-clamp-3">{campaign.description}</p>}
                  </div>
                  {canWrite && <Button icon="edit" aria-expanded={editingId === campaign.id} onClick={() => setEditingId(campaign.id)}>Sửa đợt</Button>}
                </div>
              </Panel>
              <Panel padded={false} title={<span className="flex flex-wrap items-center gap-2">Vị trí tuyển{missingForms > 0 && <Badge tone="warning">{missingForms} chưa có biểu mẫu</Badge>}</span>} actions={canWrite && !positionsLoading && positions.length > 0 && <Button size="sm" icon="plus" onClick={newPosition}>Thêm vị trí</Button>}>
                {positionsLoading
                  ? <div role="status" aria-label="Đang tải vị trí tuyển" className="m-4 h-24 animate-pulse rounded-lg bg-zinc-100" />
                  : positionsState.failed
                    ? <EmptyState title="Chưa tải được vị trí tuyển" action={<Button icon="refresh" onClick={() => { setError(null); setPositionsState({ campaignId: "", failed: false }); setPositionsReload((n) => n + 1); }}>Tải lại</Button>} />
                    : !positions.length && !positionDraft
                      ? <EmptyState title="Chưa có vị trí tuyển" description="Thêm vị trí (ví dụ một ban) rồi tạo biểu mẫu ứng tuyển cho vị trí đó." action={canWrite && <Button variant="primary" icon="plus" onClick={newPosition}>Thêm vị trí</Button>} />
                      : <ul className="divide-y divide-zinc-100">
                        {positions.map((position) => {
                          const editing = positionDraft?.id === position.id;
                          const count = formCounts[position.id];
                          return <li key={position.id}>
                            {editing ? <div className="bg-zinc-50/70 px-4 py-4 sm:px-5">{positionForm}</div>
                              : <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
                                <div className="min-w-0 flex-1 basis-52">
                                  <p className="break-words text-sm font-medium text-zinc-900 line-clamp-2">{position.name}</p>
                                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500"><span className="min-w-0 break-words">{teamName(position.team_id) ?? "Chưa gán ban"}</span>{count !== undefined ? <span>{count} câu hỏi</span> : countsFailed ? <span>Chưa tải được số câu hỏi</span> : <Badge tone="warning">Chưa có biểu mẫu</Badge>}</p>
                                </div>
                                <div className="flex items-center gap-1">
                                  {(canWrite || count !== undefined || countsFailed) && <Button size="sm" icon={count === undefined && !countsFailed ? "plus" : undefined} onClick={() => openForm(position)}>{count === undefined && !countsFailed ? "Tạo biểu mẫu" : "Biểu mẫu"}</Button>}
                                  <Button variant="ghost" size="sm" icon="edit" aria-label={`${canWrite ? "Sửa" : "Xem"} vị trí ${position.name}`} title={canWrite ? "Sửa vị trí" : "Xem vị trí"} onClick={() => setPositionDraft(position)} />
                                </div>
                              </div>}
                          </li>;
                        })}
                        {positionDraft && !positionDraft.id && <li className="bg-zinc-50/70 px-4 py-4 sm:px-5"><p className="mb-3 text-sm font-semibold text-zinc-900">Vị trí mới</p>{positionForm}</li>}
                      </ul>}
              </Panel>
            </div>}
        </div>}
      </div>}
  </section>;
}
