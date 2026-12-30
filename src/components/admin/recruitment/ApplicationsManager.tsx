"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { getNearestCampaignId } from "../../../lib/recruitment/campaign-selection";
import { countByStatus, nextStatus, shortDate, STATUS_ORDER, statusLabel } from "../../../lib/recruitment/pipeline";
import { normalizeSearchText } from "../../../lib/recruitment/search";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { APPLICATION_COLUMNS, buildApplicantRows } from "../../data/applicationRows";
import { useCurrentAdminClub } from "../AdminClubContext";
import { APPLICATIONS_CHANGED, notifyMembersChanged, sendToMail } from "../adminClient";
import { ActionMenu } from "../ui/ActionMenu";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { inputClass } from "../ui/Field";
import { FilterTabs } from "../ui/FilterTabs";
import { Icon } from "../ui/Icon";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Toast } from "../ui/Toast";
import { ApplicantImportDialog } from "./ApplicantImportDialog";
import { ApplicationDetail, type Application, type ApplicationExtra, type InterviewResult } from "./ApplicationDetail";
import { chunk, fetchAllPages, loadApplicationAnswers } from "./loadAnswers";

type Campaign = { id: string; name: string; status: string; start_date: string | null; end_date: string | null; created_at: string };
type Team = { id: string; name: string };
type Position = { id: string; name: string; team_id: string | null };
type Feedback = { text: string; undo?: Map<string, string> };

const checkboxClass = "size-4 accent-emerald-700";
const clock = (value: string) => new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

export function ApplicationsManager() {
  const supabase = getSupabaseClient();
  const router = useRouter();
  const visible = usePathname() === "/manage-clubs/recruitment/applications";
  const { id: clubId, role, can } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [selected, setSelected] = useState<string[]>([]);
  // Đơn người dùng đã bấm mở. Màn rộng luôn hiện chi tiết (mặc định đơn đầu tiên); màn hẹp chỉ hiện khi đã bấm.
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [extras, setExtras] = useState<Record<string, ApplicationExtra>>({});
  const [campaignFilter, setCampaignFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [statusTab, setStatusTab] = useState<string | null>(null);
  const [applicantSearch, setApplicantSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  // Tăng số này khi tải mới hoặc khi sửa dữ liệu, để lần tải cũ về muộn không ghi đè thay đổi vừa làm.
  const loadId = useRef(0);
  const requestedExtras = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!supabase || !clubId) { setLoading(false); return; }
    const current = ++loadId.current;
    setRefreshing(true); setError("");
    const fail = (cause: unknown, fallback: string) => { if (current === loadId.current) setError(friendlyError(cause, fallback)); };
    try {
      const [campaignResult, teamResult] = await Promise.all([
        supabase.from("recruitment_campaigns").select("id,name,status,start_date,end_date,created_at").eq("club_id", clubId),
        supabase.from("teams").select("id,name").eq("club_id", clubId).order("name"),
      ]);
      if (campaignResult.error || teamResult.error) return fail(campaignResult.error ?? teamResult.error, "Không tải được dữ liệu CLB.");
      const campaignRows = (campaignResult.data ?? []) as Campaign[];
      const campaignIds = campaignRows.map((campaign) => campaign.id);
      const [positionResult, applicationResult] = campaignIds.length ? await Promise.all([
        supabase.from("recruitment_positions").select("id,name,team_id").in("campaign_id", campaignIds),
        fetchAllPages<Application>((from, to) => supabase.from("applications").select("id,campaign_id,position_id,full_name,email,phone,student_code,class_name,facebook_url,admitted_member_id,status,submitted_at").in("campaign_id", campaignIds).order("submitted_at", { ascending: false }).order("id").range(from, to)),
      ]) : [{ data: [], error: null }, { data: [] as Application[], error: null }];
      if (positionResult.error || applicationResult.error) return fail(positionResult.error ?? applicationResult.error, "Không tải được đơn ứng tuyển.");
      if (current !== loadId.current) return;
      setLoaded(true); setCampaigns(campaignRows); setTeams((teamResult.data ?? []) as Team[]);
      setPositions((positionResult.data ?? []) as Position[]); setApplications(applicationResult.data);
      setCampaignFilter((value) => campaignIds.includes(value) ? value : getNearestCampaignId(campaignRows));
      requestedExtras.current.clear(); setVersion((value) => value + 1);
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, [supabase, clubId]);

  // Tab được giữ mounted: mỗi lần quay lại thì tải lại ngầm, danh sách cũ vẫn hiện trong lúc chờ.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (visible) void load(); }, [visible, load]);

  const positionById = useMemo(() => new Map(positions.map((position) => [position.id, position])), [positions]);
  const teamById = useMemo(() => new Map(teams.map((team) => [team.id, team.name])), [teams]);
  const campaignName = campaigns.find((campaign) => campaign.id === campaignFilter)?.name ?? "";
  const search = normalizeSearchText(applicantSearch);
  const matching = applications.filter((application) => application.campaign_id === campaignFilter
    && (!search || [application.full_name, application.student_code, application.class_name].some((value) => normalizeSearchText(value).includes(search)))
    && (teamFilter === "all" || positionById.get(application.position_id)?.team_id === teamFilter));
  const counts = countByStatus(matching);
  // Chưa chọn tab: mở "Mới nộp" nếu đợt này còn đơn mới (không tính theo từ khóa), nếu không thì "Tất cả".
  const defaultTab = applications.some((row) => row.campaign_id === campaignFilter && row.status === "submitted") ? "submitted" : "all";
  const tab = statusTab ?? defaultTab;
  const filtered = tab === "all" ? matching : matching.filter((application) => application.status === tab);
  // Chỉ thao tác trên đơn đang thấy: đơn đã tick nhưng bị bộ lọc ẩn đi thì không tính.
  const selectedRows = filtered.filter((application) => selected.includes(application.id));
  const selectedChangeable = selectedRows.filter((application) => !application.admitted_member_id);
  const selectedAdmittable = selectedChangeable.filter((application) => application.status === "passed");
  const opened = filtered.find((application) => application.id === openId) ?? null;
  const current = opened ?? filtered[0] ?? null;
  const following = current ? filtered[filtered.indexOf(current) + 1] ?? null : null;
  const teamName = (application: Application) => {
    const position = positionById.get(application.position_id);
    return (position?.team_id ? teamById.get(position.team_id) : null) ?? position?.name ?? "Vị trí đã xóa";
  };

  // Chỉ tải câu trả lời của đơn đang xem và đơn kế tiếp, thay vì tải hết mọi đơn khi mở trang.
  const currentId = current?.id, followingId = following?.id;
  useEffect(() => {
    if (!supabase || !visible) return;
    const ids = [currentId, followingId].filter((id): id is string => !!id && !requestedExtras.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => requestedExtras.current.add(id));
    void (async () => {
      const [answerResult, interviewResult] = await Promise.all([
        loadApplicationAnswers(supabase, ids),
        supabase.from("interview_assignments").select("application_id,result,score,status,interview_sessions(round,start_time)").in("application_id", ids),
      ]);
      const failed = answerResult.error ?? interviewResult.error;
      if (failed) ids.forEach((id) => requestedExtras.current.delete(id));
      const interviews = (interviewResult.data ?? []) as unknown as (InterviewResult & { application_id: string })[];
      setExtras((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, failed
        ? { error: friendlyError(failed, "Không tải được câu trả lời. Hãy bấm Tải lại.") }
        : { answers: answerResult.answers.filter((row) => row.application_id === id), interviews: interviews.filter((row) => row.application_id === id) }])) }));
    })();
  }, [supabase, visible, currentId, followingId, version]);

  // Màn hẹp: chi tiết thay chỗ danh sách, nên đưa focus theo để người dùng không bị lạc.
  const detailRef = useRef<HTMLDivElement>(null);
  const lastOpened = useRef<string | null>(null);
  const openedId = opened?.id ?? null;
  useEffect(() => {
    const previous = lastOpened.current;
    lastOpened.current = openedId;
    if (window.matchMedia("(min-width: 64rem)").matches || previous === openedId) return;
    if (openedId) { window.scrollTo({ top: 0 }); detailRef.current?.focus({ preventScroll: true }); }
    else if (previous) { const row = document.getElementById(`application-${previous}`); row?.scrollIntoView({ block: "center" }); row?.focus({ preventScroll: true }); }
  }, [openedId]);

  /** Ghi trạng thái mới, trả về trạng thái cũ của những đơn đã đổi (để hoàn tác). null = lỗi. */
  async function writeStatuses(changes: Map<string, string>): Promise<Map<string, string> | null> {
    if (!supabase || !canWrite) return null;
    loadId.current += 1;
    setBusy(true); setError(""); setFeedback(null);
    const updated = new Map<string, string>();
    let failure: unknown = null;
    for (const status of new Set(changes.values())) {
      for (const ids of chunk([...changes].filter(([, value]) => value === status).map(([id]) => id))) {
        const { data, error: updateError } = await supabase.from("applications").update({ status }).in("id", ids).select("id");
        if (updateError) { failure = updateError; break; }
        for (const row of data ?? []) updated.set(row.id as string, status);
      }
      if (failure) break;
    }
    const previous = new Map(applications.filter((row) => updated.has(row.id)).map((row) => [row.id, row.status]));
    setApplications((rows) => rows.map((row) => updated.has(row.id) ? { ...row, status: updated.get(row.id)! } : row));
    setBusy(false);
    if (updated.size) window.dispatchEvent(new Event(APPLICATIONS_CHANGED));
    const missed = changes.size - updated.size;
    if (failure) setError(`${friendlyError(failure, "Không đổi được trạng thái đơn.")}${updated.size ? ` Đã đổi ${updated.size}/${changes.size} đơn.` : ""}`);
    else if (missed) setError(`Không đổi được trạng thái ${missed} đơn. Đơn có thể đã bị xóa hoặc bạn không có quyền.`);
    return updated.size ? previous : null;
  }

  async function changeStatus(rows: Application[], status: string) {
    const targets = rows.filter((row) => row.status !== status && !row.admitted_member_id);
    if (!targets.length) { setFeedback({ text: `Các đơn đã chọn đều đang ở "${statusLabel[status]}".` }); return; }
    const ids = targets.map((row) => row.id);
    // Đơn vừa đổi sẽ rời khỏi tab đang xem: giữ người dùng ở đơn kế tiếp (hết thì về đơn liền trước).
    const index = current ? filtered.indexOf(current) : -1;
    const stay = (row: Application) => !ids.includes(row.id);
    const neighbour = filtered.slice(index + 1).find(stay) ?? filtered.slice(0, Math.max(index, 0)).findLast(stay);
    const previous = await writeStatuses(new Map(ids.map((id) => [id, status])));
    if (!previous) return;
    if (tab !== "all" && opened && previous.has(opened.id)) setOpenId(neighbour?.id ?? null);
    if (statusTab === null) setStatusTab(tab);
    setSelected((value) => value.filter((id) => !previous.has(id)));
    setFeedback({ text: previous.size === 1 ? `Đã chuyển ${targets.find((row) => previous.has(row.id))?.full_name || "ứng viên"} sang "${statusLabel[status]}".` : `Đã chuyển ${previous.size} đơn sang "${statusLabel[status]}".`, undo: previous });
  }

  async function undo(previous: Map<string, string>) {
    const done = await writeStatuses(previous);
    if (!done) return;
    if (done.size === 1) setOpenId((value) => value === null ? null : [...done.keys()][0]);
    setFeedback({ text: `Đã hoàn tác ${done.size} đơn.` });
  }

  async function admit(rows: Application[]) {
    if (!supabase || !canWrite || !rows.length) return;
    if (!window.confirm(rows.length === 1 ? `Kết nạp ${rows[0].full_name || "ứng viên này"} làm thành viên CLB?` : `Kết nạp ${rows.length} ứng viên đã chọn làm thành viên CLB?`)) return;
    setBusy(true); setError(""); setFeedback(null);
    const { data, error: admitError } = await supabase.rpc("admit_applications", { p_application_ids: rows.map((application) => application.id) });
    setBusy(false);
    if (admitError) { setError(friendlyError(admitError, "Không kết nạp được. Hãy thử lại.")); return; }
    const result = (data ?? {}) as { admitted?: number; skipped?: number; locked?: number };
    setSelected([]);
    await load();
    setFeedback({ text: `Đã kết nạp ${result.admitted ?? 0} người${result.skipped ? `, bỏ qua ${result.skipped} đơn` : ""}.${result.locked ? ` ${result.locked} người có hồ sơ cũ đang tạm khóa: mở khóa ở mục Thành viên nếu muốn họ vào lại.` : ""}` });
    notifyMembersChanged();
  }

  function mailTo(rows: Application[]) {
    const result = buildApplicantRows(rows, campaignName, new Map(positions.map((position) => [position.id, position.name])));
    if (!result.rows.length) { setError("Các đơn đã chọn đều không có email."); return; }
    const dropped = [result.noEmail && `${result.noEmail} đơn không có email`, result.duplicates && `${result.duplicates} email trùng`].filter(Boolean).join(" và ");
    if (dropped && !window.confirm(`Bỏ qua ${dropped}. Tiếp tục với ${result.rows.length} người nhận?`)) return;
    sendToMail(clubId, { columns: APPLICATION_COLUMNS, rows: result.rows });
    router.push("/manage-clubs/mail");
  }

  const statusItems = (skip: (string | null)[]) => STATUS_ORDER.filter((status) => !skip.includes(status)).map((status) => ({ key: status, label: `Chuyển sang ${statusLabel[status]}` }));
  const filtersOn = !!search || teamFilter !== "all";

  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <div className={opened ? "hidden lg:block" : ""}>
      <PageHeader title="Đơn ứng tuyển" description="Bấm vào một đơn để đọc câu trả lời và đổi trạng thái." actions={<>
        <Button variant="ghost" icon="refresh" loading={refreshing} aria-label="Tải lại danh sách đơn" title="Tải lại" onClick={() => void load()} />
        {canWrite && <ApplicantImportDialog campaignId={campaignFilter} campaignName={campaignName} disabled={busy || loading} onError={setError} onImported={async (message) => { await load(); setFeedback({ text: message }); }} />}
      </>} />
    </div>
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast>
      : feedback && <Toast onClose={() => setFeedback(null)} action={feedback.undo && <Button size="sm" disabled={busy} onClick={() => void undo(feedback.undo!)}>Hoàn tác</Button>}>{feedback.text}</Toast>}
    {loading ? <div role="status" aria-label="Đang tải đơn ứng tuyển" className="h-96 animate-pulse rounded-xl bg-zinc-100" />
      : !campaigns.length ? loaded ? <Panel padded={false}><EmptyState title="Chưa có đợt tuyển nào" description="Tạo đợt tuyển ở mục Đợt tuyển, đơn ứng tuyển sẽ hiện ở đây." /></Panel> : <Panel padded={false}><EmptyState title="Chưa tải được dữ liệu" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" loading={refreshing} onClick={() => void load()}>Tải lại</Button>} /></Panel>
      : <>
        <div className={opened ? "hidden lg:block" : ""}>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,12rem)_minmax(0,1fr)]">
            <select aria-label="Đợt tuyển" value={campaignFilter} onChange={(event) => { setCampaignFilter(event.target.value); setStatusTab(null); setOpenId(null); }} className={`${inputClass} min-h-11 md:min-h-0`}>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select>
            <select aria-label="Ban tuyển" value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)} className={`${inputClass} min-h-11 md:min-h-0`}><option value="all">Tất cả các ban</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
            <div className="relative col-span-2 sm:col-span-1"><Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" /><input type="search" aria-label="Tìm ứng viên" value={applicantSearch} onChange={(event) => setApplicantSearch(event.target.value)} placeholder="Tìm theo tên, MSSV hoặc lớp" className={`${inputClass} min-h-11 pl-9! md:min-h-0`} /></div>
          </div>
          <Panel padded={false} className="mb-4 overflow-hidden"><FilterTabs label="Lọc theo trạng thái" value={tab} onChange={(value) => { setStatusTab(value); setOpenId(null); }} options={[...STATUS_ORDER.map((status) => ({ value: status, label: statusLabel[status], count: counts[status] })), { value: "all", label: "Tất cả", count: matching.length }]} /></Panel>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div className={`min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-white ${opened ? "hidden lg:block" : ""} ${filtered.length ? "" : "lg:col-span-2"}`}>
            {filtered.length ? <>
              <div className="flex min-h-13 flex-wrap items-center gap-2 border-b border-zinc-100 py-2 pl-4 pr-3">
                {canWrite && <label className="-ml-2 flex min-h-9 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm font-semibold text-zinc-900">
                  <input type="checkbox" className={checkboxClass} checked={selectedRows.length === filtered.length} ref={(node) => { if (node) node.indeterminate = selectedRows.length > 0 && selectedRows.length < filtered.length; }} onChange={(event) => setSelected(event.target.checked ? filtered.map((row) => row.id) : [])} />
                  <span>{selectedRows.length ? `Đã chọn ${selectedRows.length} đơn` : <><span className="sr-only">Chọn tất cả </span>{filtered.length} đơn</>}</span>
                </label>}
                {!canWrite && <p className="text-sm font-semibold text-zinc-900">{filtered.length} đơn</p>}
                {selectedRows.length > 0 && <div className="ml-auto flex flex-wrap items-center gap-2">
                  {can("mail") && <Button size="sm" icon="mail" disabled={busy} onClick={() => mailTo(selectedRows)}>Gửi mail</Button>}
                  {selectedChangeable.length > 0 && <ActionMenu size="sm" label="Đổi trạng thái" disabled={busy} items={statusItems([tab])} onSelect={(status) => void changeStatus(selectedChangeable, status)} />}
                  {selectedAdmittable.length > 0 && <Button size="sm" icon="check" loading={busy} onClick={() => void admit(selectedAdmittable)}>Kết nạp {selectedAdmittable.length} người</Button>}
                </div>}
              </div>
              <ul className="divide-y divide-zinc-100">{filtered.map((application) => {
                const active = application.id === current?.id;
                const note = application.admitted_member_id ? "Đã kết nạp" : tab === "all" ? statusLabel[application.status] ?? application.status : null;
                const team = teamName(application);
                return <li key={application.id} className={`flex items-stretch ${active ? "lg:bg-emerald-50" : ""}`}>
                  {canWrite && <label className="flex w-11 shrink-0 cursor-pointer items-center justify-center pl-1"><input type="checkbox" className={checkboxClass} aria-label={`Chọn đơn của ${application.full_name || "ứng viên"}`} checked={selected.includes(application.id)} onChange={(event) => setSelected((value) => event.target.checked ? [...value, application.id] : value.filter((id) => id !== application.id))} /></label>}
                  <button type="button" id={`application-${application.id}`} aria-current={active || undefined} onClick={() => setOpenId(application.id)} className={`flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pr-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${canWrite ? "pl-1" : "pl-4"} ${active ? "" : "hover:bg-zinc-50"}`}>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-zinc-900">{application.full_name || "Chưa cung cấp họ tên"}</span><span className="block truncate text-xs text-zinc-500"><span className="xl:hidden">{team} · </span>{[application.student_code, application.class_name].filter(Boolean).join(" · ") || application.email || "Chưa có MSSV"}</span></span>
                    <span className="hidden w-32 shrink-0 truncate text-[13px] text-zinc-700 xl:block">{team}</span>
                    <span className="shrink-0 text-right text-xs tabular-nums text-zinc-600"><span className="block">{shortDate(application.submitted_at)}<span className="hidden sm:inline"> {clock(application.submitted_at)}</span></span>{note && <span className={`block ${application.admitted_member_id ? "font-medium text-emerald-800" : "text-zinc-500"}`}>{note}</span>}</span>
                    <Icon name="chevron-right" className="shrink-0 text-zinc-400 lg:hidden" />
                  </button>
                </li>;
              })}</ul>
            </> : <EmptyState title={filtersOn ? "Không có đơn nào khớp bộ lọc" : tab === "all" ? "Đợt này chưa có đơn nào" : `Không còn đơn nào ở "${statusLabel[tab]}"`} description={filtersOn ? "Thử từ khóa khác hoặc bỏ lọc ban." : undefined} action={filtersOn ? <Button onClick={() => { setApplicantSearch(""); setTeamFilter("all"); }}>Bỏ bộ lọc</Button> : tab !== "all" && matching.length > 0 ? <Button onClick={() => setStatusTab("all")}>Xem tất cả {matching.length} đơn</Button> : undefined} />}
          </div>
          {current && <div ref={detailRef} tabIndex={-1} className={`min-w-0 outline-none lg:sticky lg:top-4 ${opened ? "" : "hidden lg:block"}`}>
            <Button variant="ghost" className="-ml-3 mb-2 min-h-11 lg:hidden" onClick={() => setOpenId(null)}><Icon name="chevron-right" className="rotate-180" />Danh sách đơn</Button>
            <ApplicationDetail key={current.id} application={current} positionName={positionById.get(current.position_id)?.name ?? "Vị trí đã xóa"} teamName={teamName(current)} extra={extras[current.id]}
              actions={canWrite && !current.admitted_member_id && <>
                {nextStatus(current.status) && <Button variant="primary" className="min-h-11 lg:min-h-0" loading={busy} onClick={() => void changeStatus([current], nextStatus(current.status)!)}>Chuyển sang {statusLabel[nextStatus(current.status)!]}</Button>}
                {current.status === "passed" && <Button variant="primary" icon="check" className="min-h-11 lg:min-h-0" loading={busy} onClick={() => void admit([current])}>Kết nạp</Button>}
                <ActionMenu className="min-h-11 lg:min-h-0" label={nextStatus(current.status) || current.status === "passed" ? "Khác" : "Đổi trạng thái"} disabled={busy} items={statusItems([current.status, nextStatus(current.status)])} onSelect={(status) => void changeStatus([current], status)} />
              </>} />
          </div>}
        </div>
      </>}
  </section>;
}
