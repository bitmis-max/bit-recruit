"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { getNearestCampaignId } from "../../../lib/recruitment/campaign-selection";
import { groupSessionsByDay, usedSeats } from "../../../lib/recruitment/pipeline";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { requestJson } from "../adminClient";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CreatePanel } from "../ui/CreatePanel";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { FilterTabs } from "../ui/FilterTabs";
import { Icon } from "../ui/Icon";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Toast } from "../ui/Toast";
import { ApplicantImportDialog } from "./ApplicantImportDialog";
import { fetchAllPages, loadApplicationAnswers, type AnswerWithQuestion } from "./loadAnswers";
import { SessionDetail, sessionTitle, type Applicant, type Assignment, type Draft, type Member, type Position, type Support } from "./SessionDetail";
import { readSessionForm, SessionFields, type Session } from "./SessionForm";

type Campaign = { id: string; name: string; status: string; start_date: string | null; end_date: string | null; created_at: string };
type Creating = { campaignId: string; positionId: string; round: number };
const ALL_POSITIONS = "__all_positions__";

const dayTitle = (value: string) => new Date(value).toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" });
const clock = (value: string) => new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

export function InterviewsManager() {
  const supabase = getSupabaseClient();
  const visible = usePathname() === "/manage-clubs/recruitment/interviews";
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [applications, setApplications] = useState<Applicant[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [support, setSupport] = useState<Support[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [now, setNow] = useState(0);
  const [campaignFilter, setCampaignFilter] = useState("");
  const [positionFilter, setPositionFilter] = useState("all");
  const [roundTab, setRoundTab] = useState("all");
  const [creating, setCreating] = useState<Creating | null>(null);
  // Ca đã bấm mở. Màn rộng luôn hiện chi tiết (mặc định ca đầu tiên); màn hẹp chỉ hiện khi đã bấm.
  const [openId, setOpenId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerWithQuestion[]>>({});
  // Đánh giá đang gõ, chưa lưu. Giữ nguyên khi chuyển ca, đổi mục hoặc tải lại dữ liệu.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const loadId = useRef(0);
  const report = useCallback((message: { error?: string; notice?: string }) => { setError(message.error ?? ""); setNotice(message.notice ?? ""); }, []);

  const load = useCallback(async () => {
    if (!supabase || !clubId) { setLoading(false); return; }
    const current = ++loadId.current;
    setRefreshing(true);
    const fail = (cause: unknown, fallback: string) => { if (current === loadId.current) setError(friendlyError(cause, fallback)); };
    try {
      const [campaignResult, memberResult] = await Promise.all([
        supabase.from("recruitment_campaigns").select("id,name,status,start_date,end_date,created_at").eq("club_id", clubId),
        requestJson<{ members: Member[] }>(`/api/admin/club-members?clubId=${encodeURIComponent(clubId)}`, undefined, "Không tải được danh sách thành viên."),
      ]);
      if (campaignResult.error) return fail(campaignResult.error, "Không tải được dữ liệu CLB.");
      if (!memberResult.ok) fail({ message: memberResult.error }, "Không tải được danh sách thành viên.");
      const campaignRows = (campaignResult.data ?? []) as Campaign[];
      const campaignIds = campaignRows.map((campaign) => campaign.id);
      let positionRows: Position[] = [], applicationRows: Applicant[] = [], sessionRows: Session[] = [], assignmentRows: Assignment[] = [], supportRows: Support[] = [];
      if (campaignIds.length) {
        const [positionResult, applicationResult, sessionResult] = await Promise.all([
          supabase.from("recruitment_positions").select("id,campaign_id,name,team_id").in("campaign_id", campaignIds).order("name"),
          fetchAllPages<Applicant>((from, to) => supabase.from("applications").select("id,campaign_id,position_id,full_name,email,phone,student_code,class_name,status,admitted_member_id").in("campaign_id", campaignIds).order("full_name").order("id").range(from, to)),
          supabase.from("interview_sessions").select("id,campaign_id,position_id,round,start_time,end_time,location,meeting_link,capacity,note").in("campaign_id", campaignIds).order("start_time").order("id"),
        ]);
        const failure = positionResult.error ?? applicationResult.error ?? sessionResult.error;
        if (failure) return fail(failure, "Không tải được lịch phỏng vấn.");
        positionRows = (positionResult.data ?? []) as Position[]; applicationRows = applicationResult.data; sessionRows = (sessionResult.data ?? []) as Session[];
      }
      if (sessionRows.length) {
        const sessionIds = sessionRows.map((session) => session.id);
        const [assignmentResult, supportResult] = await Promise.all([
          fetchAllPages<Assignment>((from, to) => supabase.from("interview_assignments").select("id,session_id,application_id,status,comment,result,score").in("session_id", sessionIds).order("id").range(from, to)),
          supabase.from("interview_session_members").select("session_id,member_id,duty").in("session_id", sessionIds),
        ]);
        const failure = assignmentResult.error ?? supportResult.error;
        if (failure) return fail(failure, "Không tải được dữ liệu ca phỏng vấn.");
        assignmentRows = assignmentResult.data; supportRows = (supportResult.data ?? []) as Support[];
      }
      if (current !== loadId.current) return;
      setLoaded(true); setCampaigns(campaignRows); setPositions(positionRows); setApplications(applicationRows); setSessions(sessionRows);
      setAssignments(assignmentRows); setSupport(supportRows); setNow(Date.now());
      if (memberResult.ok) setMembers(memberResult.data.members ?? []);
      setCampaignFilter((value) => campaignIds.includes(value) ? value : getNearestCampaignId(campaignRows));
      const ids = new Set(assignmentRows.map((row) => row.id));
      setDrafts((value) => Object.fromEntries(Object.entries(value).filter(([id]) => ids.has(id))));
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, [supabase, clubId]);

  // Tab được giữ mounted: mỗi lần quay lại thì tải lại ngầm (đơn có thể vừa đổi trạng thái ở màn khác).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (visible) void load(); }, [visible, load]);

  const hasDrafts = Object.keys(drafts).length > 0;
  useEffect(() => {
    if (!hasDrafts) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDrafts]);

  const requestedAnswers = useRef(new Set<string>());
  /** Tải câu trả lời của những đơn chưa có. Trả về false nếu tải lỗi. */
  const ensureAnswers = useCallback(async (ids: string[]) => {
    const missing = ids.filter((id) => !requestedAnswers.current.has(id));
    if (!supabase || !missing.length) return true;
    missing.forEach((id) => requestedAnswers.current.add(id));
    const { answers: rows, error: answerError } = await loadApplicationAnswers(supabase, missing);
    if (answerError) { missing.forEach((id) => requestedAnswers.current.delete(id)); setError(friendlyError(answerError, "Không tải được câu trả lời ứng viên.")); return false; }
    const grouped: Record<string, AnswerWithQuestion[]> = Object.fromEntries(missing.map((id) => [id, []]));
    for (const row of rows) grouped[row.application_id].push(row);
    setAnswers((value) => ({ ...value, ...grouped }));
    return true;
  }, [supabase]);

  const positionById = useMemo(() => new Map(positions.map((position) => [position.id, position])), [positions]);
  const inScope = sessions.filter((session) => session.campaign_id === campaignFilter && (positionFilter === "all" || session.position_id === positionFilter));
  const rounds = [...new Set(inScope.map((session) => session.round))].sort((a, b) => a - b);
  const round = rounds.some((value) => String(value) === roundTab) ? roundTab : "all";
  const groups = groupSessionsByDay(round === "all" ? inScope : inScope.filter((session) => String(session.round) === round), now);
  const shown = groups.flatMap((group) => group.sessions);
  const opened = shown.find((session) => session.id === openId) ?? null;
  const current = opened ?? shown[0] ?? null;

  const detailRef = useRef<HTMLDivElement>(null);
  const lastOpened = useRef<string | null>(null);
  const openedId = opened?.id ?? null;
  useEffect(() => {
    const previous = lastOpened.current;
    lastOpened.current = openedId;
    if (window.matchMedia("(min-width: 64rem)").matches || previous === openedId) return;
    if (openedId) { window.scrollTo({ top: 0 }); detailRef.current?.focus({ preventScroll: true }); }
    else if (previous) { const row = document.getElementById(`session-${previous}`); row?.scrollIntoView({ block: "center" }); row?.focus({ preventScroll: true }); }
  }, [openedId]);

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canWrite || !creating) return;
    const form = readSessionForm(event.currentTarget);
    if ("error" in form) { report({ error: form.error }); return; }
    const targets = positions.filter((position) => position.campaign_id === creating.campaignId && (creating.positionId === ALL_POSITIONS || position.id === creating.positionId));
    if (!targets.length) { report({ error: "Vui lòng chọn vị trí thuộc đợt tuyển đã chọn." }); return; }
    setBusy(true); report({});
    const { data, error: insertError } = await supabase.from("interview_sessions").insert(targets.map((position) => ({ campaign_id: position.campaign_id, position_id: position.id, ...form.values }))).select("id");
    setBusy(false);
    if (insertError) { report({ error: friendlyError(insertError, "Không tạo được ca phỏng vấn.") }); return; }
    const forNextRound = creating.round > 1;
    setCreating(null); setCampaignFilter(creating.campaignId);
    await load();
    // Tạo ca vòng sau từ một ca đang mở: ở nguyên ca đó để chuyển người Đạt sang ngay.
    if (!forNextRound && targets.length === 1) { setPositionFilter("all"); setRoundTab("all"); setOpenId((data?.[0]?.id as string | undefined) ?? null); }
    report({ notice: targets.length === 1 ? `Đã tạo ca ${sessionTitle(form.values)}.` : `Đã tạo ca cho ${targets.length} vị trí.` });
  }

  const startCreate = (positionId = positionFilter === "all" ? "" : positionFilter, nextRound = 1) => setCreating({ campaignId: campaignFilter, positionId, round: nextRound });

  return <section className="mx-auto max-w-6xl p-5 sm:p-8">
    <div className={opened ? "hidden lg:block" : ""}>
      <PageHeader title="Phỏng vấn" description="Chọn một ca để điểm danh, chấm điểm và ghi kết quả." actions={<>
        <Button variant="ghost" icon="refresh" loading={refreshing} aria-label="Tải lại lịch phỏng vấn" title="Tải lại" onClick={() => { report({}); void load(); }} />
        {canWrite && <ApplicantImportDialog campaignId={campaignFilter} campaignName={campaigns.find((campaign) => campaign.id === campaignFilter)?.name ?? ""} disabled={busy || loading} onError={(message) => report({ error: message })} onImported={async (message) => { await load(); report({ notice: message }); }} />}
        {canWrite && <Button variant="primary" icon="plus" disabled={!campaigns.length} aria-expanded={!!creating} onClick={() => { if (!creating) startCreate(); }}>Thêm ca</Button>}
      </>} />
    </div>
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast> : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    {canWrite && <CreatePanel open={!!creating} title={creating && creating.round > 1 ? `Thêm ca vòng ${creating.round}` : "Thêm ca phỏng vấn"} onClose={() => setCreating(null)}>
      {creating && <form onSubmit={(event) => void createSession(event)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Đợt tuyển" className="lg:col-span-2"><select required className={inputClass} value={creating.campaignId} onChange={(event) => setCreating({ ...creating, campaignId: event.target.value, positionId: "" })}>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select></Field>
          <Field label="Vị trí tuyển" className="lg:col-span-2"><select required className={inputClass} value={creating.positionId} onChange={(event) => setCreating({ ...creating, positionId: event.target.value })} data-autofocus><option value="" disabled>Chọn vị trí</option><option value={ALL_POSITIONS}>Tất cả vị trí (mỗi vị trí một ca)</option>{positions.filter((position) => position.campaign_id === creating.campaignId).map((position) => <option key={position.id} value={position.id}>{position.name}</option>)}</select></Field>
          <SessionFields round={creating.round} />
        </div>
        <div className="flex flex-wrap gap-2 border-t border-zinc-100 pt-4"><Button type="submit" variant="primary" loading={busy}>{busy ? "Đang tạo…" : "Tạo ca"}</Button><Button onClick={() => setCreating(null)} disabled={busy}>Hủy</Button></div>
      </form>}
    </CreatePanel>}
    {loading ? <div role="status" aria-label="Đang tải ca phỏng vấn" className="h-96 animate-pulse rounded-xl bg-zinc-100" />
      : !campaigns.length ? loaded ? <Panel padded={false}><EmptyState title="Chưa có đợt tuyển nào" description="Tạo đợt tuyển ở mục Đợt tuyển trước, rồi thêm ca phỏng vấn ở đây." /></Panel> : <Panel padded={false}><EmptyState title="Chưa tải được dữ liệu" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" loading={refreshing} onClick={() => void load()}>Tải lại</Button>} /></Panel>
      : <>
        <div className={`mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,14rem)] ${opened ? "hidden lg:grid" : ""}`}>
          <select aria-label="Lọc đợt tuyển" value={campaignFilter} onChange={(event) => { setCampaignFilter(event.target.value); setPositionFilter("all"); setOpenId(null); }} className={`${inputClass} min-h-11 md:min-h-0`}>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select>
          <select aria-label="Lọc vị trí" value={positionFilter} onChange={(event) => { setPositionFilter(event.target.value); setOpenId(null); }} className={`${inputClass} min-h-11 md:min-h-0`}><option value="all">Tất cả vị trí</option>{positions.filter((position) => position.campaign_id === campaignFilter).map((position) => <option key={position.id} value={position.id}>{position.name}</option>)}</select>
        </div>
        {!current ? <Panel padded={false}><EmptyState title={positionFilter === "all" ? "Đợt này chưa có ca phỏng vấn" : "Vị trí này chưa có ca phỏng vấn"} description={canWrite ? "Thêm một ca để bắt đầu xếp lịch. Ứng viên cũng sẽ chọn được ca khi nộp đơn." : undefined} action={canWrite && !creating && <Button icon="plus" onClick={() => startCreate()}>Thêm ca</Button>} /></Panel>
          : <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)]">
            <div className={`min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-white ${opened ? "hidden lg:block" : ""}`}>
              {rounds.length > 1 && <div className="border-b border-zinc-100"><FilterTabs label="Lọc theo vòng" value={round} onChange={(value) => { setRoundTab(value); setOpenId(null); }} options={[...rounds.map((value) => ({ value: String(value), label: `Vòng ${value}`, count: inScope.filter((session) => session.round === value).length })), { value: "all", label: "Tất cả", count: inScope.length }]} /></div>}
              {groups.map((group) => <div key={group.key}>
                <h2 className="border-y border-zinc-100 bg-zinc-50 px-4 py-1.5 text-xs font-semibold text-zinc-600 first-letter:uppercase">{dayTitle(group.sessions[0].start_time)}{group.past && <span className="font-normal"> · đã qua</span>}</h2>
                <ul className="divide-y divide-zinc-100">{group.sessions.map((session) => {
                  const rows = assignments.filter((row) => row.session_id === session.id);
                  const used = usedSeats(rows);
                  const full = session.capacity !== null && used >= session.capacity;
                  const unsaved = rows.some((row) => drafts[row.id]);
                  const active = session.id === current.id;
                  return <li key={session.id}><button type="button" id={`session-${session.id}`} aria-current={active || undefined} onClick={() => setOpenId(session.id)} className={`flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${active ? "lg:bg-emerald-50" : "hover:bg-zinc-50"}`}>
                    <span className="w-11 shrink-0 text-sm font-semibold tabular-nums">{clock(session.start_time)}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-zinc-900">{sessionTitle(session)}</span><span className="block truncate text-xs text-zinc-500">{positionById.get(session.position_id ?? "")?.name ?? "Chưa gắn vị trí"}{unsaved && <span className="font-medium text-amber-800"> · chưa lưu</span>}</span></span>
                    <Badge tone={full && !group.past ? "warning" : "neutral"}>{full && !group.past ? "Đã đầy" : session.capacity ? `${used}/${session.capacity}` : used}<span className="sr-only"> người</span></Badge>
                    <Icon name="chevron-right" className="shrink-0 text-zinc-400 lg:hidden" />
                  </button></li>;
                })}</ul>
              </div>)}
            </div>
            <div ref={detailRef} tabIndex={-1} className={`min-w-0 outline-none ${opened ? "" : "hidden lg:block"}`}>
              <Button variant="ghost" className="-ml-3 mb-2 min-h-11 lg:hidden" onClick={() => setOpenId(null)}><Icon name="chevron-right" className="rotate-180" />Danh sách ca</Button>
              <SessionDetail key={current.id} session={current} now={now} canWrite={canWrite} positionById={positionById} applications={applications} sessions={sessions} assignments={assignments} support={support} members={members} answers={answers} drafts={drafts}
                setDrafts={setDrafts} ensureAnswers={ensureAnswers} report={report} reload={load} onSaved={(rows) => { loadId.current += 1; setAssignments((value) => value.map((row) => rows.get(row.id) ?? row)); }}
                onDeleted={() => setOpenId(null)} onCreateRound={(positionId, nextRound) => startCreate(positionId, nextRound)} />
            </div>
          </div>}
      </>}
  </section>;
}
