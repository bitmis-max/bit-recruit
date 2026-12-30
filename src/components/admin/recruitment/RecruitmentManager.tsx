"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { getCampaignLabel, getNearestCampaignId } from "../../../lib/recruitment/campaign-selection";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Toast } from "../ui/Toast";
import { CreateFormFields, FormBuilder, interviewAvailabilityQuestion, type ApplicationForm, type Question } from "./FormBuilder";
import { ConfirmModal, type Confirmation } from "./QuestionFields";

type Campaign = { id: string; club_id: string; name: string; description: string | null; status: "draft" | "open" | "closed" | "done"; start_date: string | null; end_date: string | null; created_at: string };
type Position = { id: string; campaign_id: string; team_id: string | null; name: string; description: string | null };
type Team = { id: string; name: string };
type Supabase = NonNullable<ReturnType<typeof getSupabaseClient>>;

const statusLabels = { draft: "Nháp", open: "Đang mở", closed: "Đã đóng", done: "Hoàn tất" };
const toLocalDateTime = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";
const toIsoDateTime = (value: FormDataEntryValue | null) => { const text = String(value ?? ""); return text ? new Date(text).toISOString() : null; };
const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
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
  const [editing, setEditing] = useState(false);
  const [positions, setPositions] = useState<Position[]>([]);
  const [positionsState, setPositionsState] = useState({ campaignId: "", failed: false });
  const [positionsReload, setPositionsReload] = useState(0);
  // positionId: vị trí đang mở biểu mẫu. positionDraft: vị trí đang sửa trong ngăn kéo (id rỗng = thêm mới).
  const [positionId, setPositionId] = useState("");
  const [positionDraft, setPositionDraft] = useState<Position | null>(null);
  const [formTarget, setFormTarget] = useState<Position | null>(null);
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
  const [confirming, setConfirming] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const campaignRef = useRef<HTMLDivElement>(null);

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

  // Ngăn kéo hiện lỗi của chính nó, nên mở hay đóng đều xóa lỗi cũ.
  function openDrawer(open: () => void) { setError(null); open(); }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !clubId || !canWrite) return;
    const values = new FormData(event.currentTarget); setBusy(true);
    const { data, error: insertError } = await supabase.from("recruitment_campaigns").insert({ club_id: clubId, name: String(values.get("name")).trim(), description: String(values.get("description") ?? "").trim() || null, status: "draft" }).select("id,club_id,name,description,status,start_date,end_date,created_at").single();
    setBusy(false);
    if (insertError) reportError(friendlyError(insertError, "Không tạo được đợt tuyển.")); else { setCampaigns((rows) => [data as Campaign, ...rows]); setCampaignId(data.id); setCreatingCampaign(false); setEditing(true); reportSuccess("Đã tạo đợt tuyển. Đặt thời gian và chuyển sang Đang mở khi sẵn sàng."); }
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
    if (updateError) reportError(friendlyError(updateError, "Không lưu được đợt tuyển.")); else { setCampaigns((rows) => rows.map((row) => row.id === campaign.id ? { ...row, ...payload } as Campaign : row)); setEditing(false); reportSuccess("Đã lưu đợt tuyển."); }
  }

  async function deleteCampaign() {
    if (!supabase || !campaign) return;
    const { count, error: countError } = await supabase.from("applications").select("id", { count: "exact", head: true }).eq("campaign_id", campaign.id);
    if (countError) { reportError(friendlyError(countError, "Không kiểm tra được số đơn ứng tuyển.")); return; }
    if (count) { reportError("Đợt tuyển đã có đơn ứng tuyển nên không thể xóa để bảo toàn hồ sơ. Hãy chuyển trạng thái sang Hoàn tất hoặc Đã đóng."); return; }
    const { error: deleteError } = await supabase.from("recruitment_campaigns").delete().eq("id", campaign.id);
    if (deleteError) reportError(friendlyError(deleteError, "Không xóa được đợt tuyển.")); else { const rows = campaigns.filter((row) => row.id !== campaign.id); setCampaigns(rows); setCampaignId(getNearestCampaignId(rows)); setEditing(false); reportSuccess("Đã xóa đợt tuyển."); }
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
    if (result.error) reportError(friendlyError(result.error, "Không lưu được vị trí tuyển.")); else { const row = result.data as Position; setPositions((items) => positionDraft?.id ? items.map((item) => item.id === row.id ? row : item) : [...items, row]); setPositionDraft(null); reportSuccess(positionDraft?.id ? "Đã lưu vị trí tuyển." : "Đã tạo vị trí tuyển."); }
  }

  async function deletePosition() {
    if (!supabase || !positionDraft?.id) return;
    const { count, error: countError } = await supabase.from("applications").select("id", { count: "exact", head: true }).eq("position_id", positionDraft.id);
    if (countError) { reportError(friendlyError(countError, "Không kiểm tra được số đơn ứng tuyển.")); return; }
    if (count) { reportError("Ban tuyển đã có đơn ứng tuyển nên không thể xóa để bảo toàn hồ sơ."); return; }
    const { error: deleteError } = await supabase.from("recruitment_positions").delete().eq("id", positionDraft.id);
    if (deleteError) reportError(friendlyError(deleteError, "Không xóa được vị trí tuyển.")); else { setPositions(positions.filter((row) => row.id !== positionDraft.id)); setPositionDraft(null); reportSuccess("Đã xóa vị trí."); }
  }

  const discardFirst = (run: () => void) => { if (formDirty) setConfirming({ title: "Có câu hỏi đã sửa nhưng chưa lưu.", note: "Bỏ các thay đổi này?", action: "Bỏ các thay đổi", run }); else run(); };

  // Biểu mẫu sửa dở có thể thuộc CLB khác (đã đổi CLB khi chưa lưu) nên vẫn phải hỏi.
  function openForm(position: Position) { discardFirst(() => { openDrawer(() => { setPositionId(position.id); setFormLoading(true); }); window.scrollTo({ top: 0 }); }); }

  function formCreated(position: Position) {
    setFormTarget(null);
    setFormReload((n) => n + 1);
    openForm(position);
    reportSuccess("Đã tạo biểu mẫu.");
  }

  function backToCampaign() {
    // Số câu hỏi lấy theo biểu mẫu vừa mở, khỏi tải lại.
    if (!formLoading && !formFailed) setFormCounts((counts) => {
      const next = { ...counts };
      if (form) next[positionId] = countEditable(questions); else delete next[positionId];
      return next;
    });
    setPositionId(""); setFormDirty(false); setError(null); setNotice(null);
    requestAnimationFrame(() => document.getElementById(`position-${positionId}`)?.focus());
  }

  function selectCampaign(id: string) {
    setCampaignId(id);
    // Màn hẹp: danh sách nằm dưới cùng nên đưa người dùng lên đợt vừa chọn.
    if (window.matchMedia("(min-width: 80rem)").matches) return;
    window.scrollTo({ top: 0 });
    campaignRef.current?.focus({ preventScroll: true });
  }

  const campaign = campaigns.find((row) => row.id === campaignId) ?? null;
  const info = campaign && getCampaignLabel(campaign);
  const positionsReady = positionsState.campaignId === campaignId && !positionsState.failed;
  const missing = positionsReady && !countsFailed ? positions.filter((position) => formCounts[position.id] === undefined) : [];
  // Nút chính của màn là bước còn thiếu: thêm vị trí → tạo biểu mẫu → sửa đợt (đặt hạn, chuyển sang Đang mở).
  const campaignReady = positionsReady && positions.length > 0 && !missing.length;
  const teamName = (teamId: string | null) => teams.find((team) => team.id === teamId)?.name;
  const openPosition = positions.find((position) => position.id === positionId);
  const drawerOpen = creatingCampaign || editing || !!positionDraft || !!formTarget;
  const formError = error && <Notice tone="error" className="mb-0! w-full">{error}</Notice>;
  const newPosition = () => openDrawer(() => setPositionDraft({ id: "", campaign_id: campaignId, team_id: null, name: "", description: null }));

  if (loading) return <section><div role="status" aria-label="Đang tải dữ liệu tuyển gen"><div className="h-9 w-48 animate-pulse rounded-lg bg-wash" /><div className="mt-8 h-24 animate-pulse rounded-lg bg-wash" /><div className="mt-8 h-52 animate-pulse rounded-lg bg-wash" /></div></section>;
  return <section className="break-words">
    {campaign && openPosition ? <>
      <Button variant="ghost" icon="arrow-left" className="-ml-3.5 mb-2" autoFocus onClick={() => discardFirst(backToCampaign)}>Quay lại đợt tuyển</Button>
      {formLoading
        ? <div role="status" aria-label="Đang tải biểu mẫu" className="space-y-4"><div className="h-9 w-64 max-w-full animate-pulse rounded-lg bg-wash" /><div className="h-64 animate-pulse rounded-lg bg-wash" /></div>
        : form && !formFailed
          ? <FormBuilder key={form.id} context={`${campaign.name} · ${openPosition.name}`} form={form} questions={questions} canWrite={canWrite} dirty={formDirty} error={error} onFormChange={setForm} onQuestionsChange={setQuestions} onError={reportError} onSuccess={reportSuccess} onDirtyChange={setFormDirty} />
          : <>
            <PageHeader title={openPosition.name} description={campaign.name} />
            {formFailed
              ? <EmptyState title="Chưa tải được biểu mẫu" action={<Button icon="refresh" onClick={() => { setError(null); setFormReload((n) => n + 1); }}>Tải lại</Button>} />
              : <EmptyState title="Vị trí này chưa có biểu mẫu." action={canWrite && <Button variant="primary" icon="plus" onClick={() => openDrawer(() => setFormTarget(openPosition))}>Tạo biểu mẫu</Button>} />}
          </>}
    </> : <>
      <PageHeader title="Đợt tuyển" description="Đợt tuyển, vị trí tuyển và biểu mẫu ứng tuyển của CLB." actions={canWrite && campaign && <>
        <Button icon="plus" onClick={() => openDrawer(() => setCreatingCampaign(true))}>Đợt tuyển mới</Button>
        <Button variant={campaignReady ? "primary" : "secondary"} icon="edit" onClick={() => openDrawer(() => setEditing(true))}>Sửa đợt</Button>
      </>} />
      {!campaign || !info
        ? loadFailed
          ? <EmptyState title="Chưa tải được dữ liệu" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" onClick={() => { setError(null); setLoading(true); setReload((n) => n + 1); }}>Tải lại</Button>} />
          : <EmptyState title="Chưa có đợt tuyển" description={canWrite ? "Tạo đợt tuyển đầu tiên để thêm vị trí và biểu mẫu ứng tuyển." : "CLB chưa có đợt tuyển nào."} action={canWrite && <Button variant="primary" icon="plus" onClick={() => openDrawer(() => setCreatingCampaign(true))}>Đợt tuyển mới</Button>} />
        : <div className={`grid grid-cols-1 items-start gap-x-12 gap-y-10 ${campaigns.length > 1 ? "xl:grid-cols-[minmax(0,1fr)_272px]" : ""}`}>
          <div ref={campaignRef} tabIndex={-1} className="min-w-0 outline-none">
            <div className="flex flex-wrap justify-between gap-x-10 gap-y-4 border-b border-line pb-6">
              <div className="min-w-0 flex-1 basis-72">
                <h2 className="break-words text-[22px] font-bold leading-snug">{campaign.name}</h2>
                <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1"><Badge tone={info.tone}>{info.label}</Badge>{info.timing}</p>
                {info.tone === "warning" && canWrite && <p className="mt-2 text-[14px] text-warning-ink">Gia hạn ngày kết thúc hoặc chuyển đợt sang “Đã đóng”.</p>}
                {campaign.status === "draft" && canWrite && <p className="mt-2 text-[14px] text-muted">Đặt thời gian và chuyển sang Đang mở khi sẵn sàng.</p>}
                {campaign.description && <p className="mt-2 max-w-[70ch] whitespace-pre-line break-words text-muted line-clamp-3">{campaign.description}</p>}
              </div>
              {(campaign.start_date || campaign.end_date) && <dl className="grid grid-cols-[auto_auto] content-start gap-x-5 gap-y-1.5 tabular-nums">
                {campaign.start_date && <><dt className="text-muted">Bắt đầu</dt><dd>{dateTime(campaign.start_date)}</dd></>}
                {campaign.end_date && <><dt className="text-muted">Kết thúc</dt><dd>{dateTime(campaign.end_date)}</dd></>}
              </dl>}
            </div>
            <Panel className="mt-7" padded={false} title={<span className="flex flex-wrap items-center gap-2">Vị trí tuyển{missing.length > 0 && <Badge tone="warning">{missing.length} chưa có biểu mẫu</Badge>}</span>} actions={canWrite && positionsReady && positions.length > 0 && <Button size="sm" icon="plus" className="max-lg:min-h-11" onClick={newPosition}>Thêm vị trí</Button>}>
              {positionsState.campaignId !== campaignId
                ? <div role="status" aria-label="Đang tải vị trí tuyển" className="space-y-4 py-4">{[0, 1, 2].map((row) => <div key={row} className="h-10 animate-pulse rounded-lg bg-wash" />)}</div>
                : positionsState.failed
                  ? <EmptyState title="Chưa tải được vị trí tuyển" action={<Button icon="refresh" onClick={() => { setError(null); setPositionsState({ campaignId: "", failed: false }); setPositionsReload((n) => n + 1); }}>Tải lại</Button>} />
                  : !positions.length
                    ? <EmptyState title="Chưa có vị trí tuyển" description="Thêm vị trí (ví dụ một ban) rồi tạo biểu mẫu ứng tuyển cho vị trí đó." action={canWrite && <Button variant="primary" icon="plus" onClick={newPosition}>Thêm vị trí</Button>} />
                    : <ul className="divide-y divide-line border-b border-line">{positions.map((position) => {
                      const count = formCounts[position.id];
                      const create = count === undefined && !countsFailed;
                      return <li key={position.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,1fr)_132px_176px]">
                        <div className="min-w-0 max-sm:col-span-2">
                          <p className="break-words font-semibold line-clamp-2">{position.name}</p>
                          <p className="break-words text-[14px] text-muted line-clamp-2">{teamName(position.team_id) ?? "Chưa gán ban"}</p>
                        </div>
                        <p className="min-w-0 text-[14px]">{count !== undefined ? `${count} câu hỏi` : countsFailed ? "Chưa tải được số câu hỏi" : <Badge tone="warning">Chưa có biểu mẫu</Badge>}</p>
                        <div className="flex items-center justify-end gap-1">
                          {(canWrite || !create) && <Button size="sm" id={`position-${position.id}`} className="max-lg:min-h-11" variant={position === missing[0] ? "primary" : "secondary"} icon={create ? "plus" : undefined} onClick={() => { if (create) openDrawer(() => setFormTarget(position)); else openForm(position); }}>{create ? "Tạo biểu mẫu" : "Biểu mẫu"}</Button>}
                          <Button variant="ghost" size="sm" icon={canWrite ? "edit" : "chevron-right"} className="max-lg:min-h-11 max-lg:min-w-11" aria-label={`${canWrite ? "Sửa" : "Xem"} vị trí ${position.name}`} title={canWrite ? "Sửa vị trí" : "Xem vị trí"} onClick={() => openDrawer(() => setPositionDraft(position))} />
                        </div>
                      </li>;
                    })}</ul>}
            </Panel>
          </div>
          {campaigns.length > 1 && <Panel title="Các đợt tuyển" padded={false}>
            <ul className="divide-y divide-line">{campaigns.map((row) => {
              const state = getCampaignLabel(row);
              const active = row.id === campaignId;
              return <li key={row.id}><button type="button" aria-current={active || undefined} onClick={() => selectCampaign(row.id)} className={`-mx-3 block w-[calc(100%+1.5rem)] rounded-lg px-3 py-3 text-left transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${active ? "bg-primary-soft" : "hover:bg-canvas"}`}>
                <span className="break-words font-semibold line-clamp-2">{row.name}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-muted"><Badge tone={state.tone}>{state.label}</Badge>{state.timing}</span>
              </button></li>;
            })}</ul>
          </Panel>}
        </div>}
    </>}

    <Drawer open={creatingCampaign} title="Tạo đợt tuyển" onClose={() => openDrawer(() => setCreatingCampaign(false))}>
      <form onSubmit={createCampaign} className="space-y-4">
        <Field label="Tên đợt tuyển"><input required name="name" className={inputClass} placeholder="Tuyển thành viên 2026" /></Field>
        <Field label="Mô tả"><textarea name="description" rows={2} className={inputClass} /></Field>
        <div className={drawerActions}>{formError}<Button type="submit" variant="primary" loading={busy}>{busy ? "Đang tạo…" : "Tạo đợt tuyển"}</Button><Button onClick={() => openDrawer(() => setCreatingCampaign(false))}>Hủy</Button></div>
      </form>
    </Drawer>
    <Drawer open={editing && !!campaign} title="Sửa đợt tuyển" onClose={() => openDrawer(() => setEditing(false))}>
      {campaign && <form key={campaign.id} onSubmit={saveCampaign} className="grid gap-4 sm:grid-cols-2">
        <Field label="Tên"><input name="name" required defaultValue={campaign.name} className={inputClass} /></Field>
        <Field label="Trạng thái"><select name="status" defaultValue={campaign.status} className={inputClass}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Bắt đầu"><input type="datetime-local" name="start_date" defaultValue={toLocalDateTime(campaign.start_date)} className={inputClass} /></Field>
        <Field label="Kết thúc"><input type="datetime-local" name="end_date" defaultValue={toLocalDateTime(campaign.end_date)} className={inputClass} /></Field>
        <Field label="Mô tả" className="sm:col-span-2"><textarea name="description" rows={3} defaultValue={campaign.description ?? ""} className={inputClass} /></Field>
        <div className={`${drawerActions} sm:col-span-2`}>
          {formError}
          <Button type="submit" variant="primary" loading={busy}>Lưu đợt tuyển</Button>
          <Button onClick={() => openDrawer(() => setEditing(false))}>Hủy</Button>
          <Button variant="danger" icon="trash" className="ml-auto" onClick={() => setConfirming({ title: "Xóa đợt tuyển này cùng các ban, biểu mẫu và câu hỏi liên quan?", note: campaign.name, action: "Xóa đợt tuyển", run: deleteCampaign })}>Xóa đợt tuyển</Button>
        </div>
      </form>}
    </Drawer>
    <Drawer open={!!positionDraft} title={!positionDraft?.id ? "Vị trí mới" : canWrite ? "Sửa vị trí" : "Xem vị trí"} onClose={() => openDrawer(() => setPositionDraft(null))}>
      {positionDraft && <form onSubmit={savePosition} className="space-y-4">
        <Field label="Tên vị trí"><input name="name" required defaultValue={positionDraft.name} disabled={!canWrite} className={inputClass} /></Field>
        <Field label="Ban chủ quản"><select name="team_id" defaultValue={positionDraft.team_id ?? ""} disabled={!canWrite} className={inputClass}><option value="" disabled>Chọn ban</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></Field>
        <Field label="Mô tả"><textarea name="description" rows={3} defaultValue={positionDraft.description ?? ""} disabled={!canWrite} className={inputClass} /></Field>
        <div className={drawerActions}>
          {formError}
          {canWrite && <Button type="submit" variant="primary" loading={busy}>{positionDraft.id ? "Lưu vị trí" : "Tạo vị trí"}</Button>}
          <Button onClick={() => openDrawer(() => setPositionDraft(null))}>{canWrite ? "Hủy" : "Đóng"}</Button>
          {canWrite && positionDraft.id && <Button variant="danger" icon="trash" className="ml-auto" onClick={() => setConfirming({ title: "Xóa vị trí cùng biểu mẫu và câu hỏi của ban?", note: positionDraft.name, action: "Xóa vị trí", run: deletePosition })}>Xóa vị trí</Button>}
        </div>
      </form>}
    </Drawer>
    <Drawer open={!!formTarget} title="Tạo biểu mẫu" onClose={() => openDrawer(() => setFormTarget(null))}>
      {formTarget && <>
        <p className="mb-4 break-words text-muted">{campaign?.name} · <span className="font-semibold text-ink">{formTarget.name}</span></p>
        <CreateFormFields positionId={formTarget.id} error={error} onError={reportError} onCreated={() => formCreated(formTarget)} onClose={() => openDrawer(() => setFormTarget(null))} />
      </>}
    </Drawer>
    {confirming && <ConfirmModal {...confirming} onClose={() => setConfirming(null)} />}
    {/* Trong biểu mẫu thì FormBuilder tự hiện lỗi. */}
    {error ? !drawerOpen && !(openPosition && form && !formLoading && !formFailed) && <Toast tone="error" onClose={() => setError(null)}>{error}</Toast>
      : notice && <Toast onClose={() => setNotice(null)}>{notice}</Toast>}
  </section>;
}
