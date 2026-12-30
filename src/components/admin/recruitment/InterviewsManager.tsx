"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { getNearestCampaignId } from "../../../lib/recruitment/campaign-selection";
import { draftValues, mergeDraft, type Draft, type Saved } from "../../../lib/recruitment/interview-drafts";
import { groupSessionsByDay, usedSeats } from "../../../lib/recruitment/pipeline";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { requestJson, useLinkParams } from "../adminClient";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Drawer, drawerActions } from "../ui/Drawer";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { FilterTabs } from "../ui/FilterTabs";
import { Icon } from "../ui/Icon";
import { PageHeader } from "../ui/PageHeader";
import { Toast, ToastButton } from "../ui/Toast";
import { ApplicantImportDialog } from "./ApplicantImportDialog";
import { chunk, fetchAllPages, loadApplicationAnswers, type AnswerWithQuestion } from "./loadAnswers";
import { SessionDetail, sessionTitle, type Applicant, type Assignment, type Member, type Position, type Support } from "./SessionDetail";
import { readSessionForm, SessionFields, type Session } from "./SessionForm";

type Campaign = { id: string; name: string; status: string; start_date: string | null; end_date: string | null; created_at: string };
type Creating = { campaignId: string; positionId: string; round: number };
const ALL_POSITIONS = "__all_positions__";

const dayTitle = (value: string) => new Date(value).toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" });
const clock = (value: string) => new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const without = <T,>(record: Record<string, T>, id: string) => { const rest = { ...record }; delete rest[id]; return rest; };

/** Danh sách xếp ca cùng nháp đánh giá và phần tự lưu. Nằm ở đây (không ở chi tiết ca) nên chuyển ca hay đổi mục vẫn lưu tiếp. */
function useAssignments() {
  const supabase = getSupabaseClient();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [failed, setFailed] = useState<Record<string, true>>({});
  const [saveError, setSaveError] = useState("");
  // Bản mới nhất cho hẹn giờ và lượt lưu đang chạy, không phải chờ React vẽ lại.
  const latest = useRef<{ rows: Assignment[]; drafts: Record<string, Draft>; failed: Record<string, true> }>({ rows: [], drafts: {}, failed: {} });
  const timers = useRef(new Map<string, number>());
  const running = useRef(new Map<string, Promise<boolean>>());
  // Dòng lưu xong trong lúc đang tải lại: bản tải về có thể cũ hơn nên phải chồng lên.
  const savedWhileLoading = useRef(new Map<string, Saved>());

  const put = useCallback((change: Partial<typeof latest.current>) => {
    latest.current = { ...latest.current, ...change };
    setAssignments(latest.current.rows); setDrafts(latest.current.drafts); setFailed(latest.current.failed);
    if (!Object.keys(latest.current.failed).length) setSaveError("");
  }, []);
  const putDraft = useCallback((id: string, draft: Draft | null) => put({ drafts: draft ? { ...latest.current.drafts, [id]: draft } : without(latest.current.drafts, id) }), [put]);

  const beginLoad = useCallback(() => savedWhileLoading.current.clear(), []);
  const replaceRows = useCallback((fresh: Assignment[]) => {
    const rows = fresh.map((row) => ({ ...row, ...savedWhileLoading.current.get(row.id) }));
    const kept: Record<string, Draft> = {}, keptFailed: Record<string, true> = {};
    for (const row of rows) {
      const old = latest.current.drafts[row.id];
      // Đang lưu dở thì chưa so với bản mới, để lượt lưu đó tự kết thúc.
      const draft = old && (running.current.has(row.id) ? old : mergeDraft(row, old, {}));
      if (!draft) continue;
      kept[row.id] = draft;
      if (latest.current.failed[row.id]) keptFailed[row.id] = true;
    }
    put({ rows, drafts: kept, failed: keptFailed });
  }, [put]);

  /** Lưu nháp của một người, gửi lần lượt tới khi hết phần gõ thêm. Trả false nếu còn phần chưa lưu được. */
  const send = useCallback(async (id: string): Promise<boolean> => {
    for (;;) {
      const draft = latest.current.drafts[id];
      if (!supabase || !draft) return true;
      const values = draftValues(draft);
      if (!values) return false;
      const { data, error } = await supabase.from("interview_assignments").update(values).eq("id", id).select("status,result,score,comment");
      const problem = error ?? (data?.length ? null : { message: "Ứng viên có thể đã bị gỡ khỏi ca." });
      const row = latest.current.rows.find((item) => item.id === id);
      if (!row) return true;
      if (problem) {
        putDraft(id, mergeDraft(row, latest.current.drafts[id], {}));
        if (!latest.current.drafts[id]) return true;
        put({ failed: { ...latest.current.failed, [id]: true } });
        setSaveError(`Chưa lưu được ${Object.keys(latest.current.failed).length}/${Object.keys(latest.current.drafts).length} người. ${friendlyError(problem, "Hãy thử lại.")} Phần chưa lưu vẫn còn trên màn hình.`);
        return false;
      }
      const saved = data![0] as Saved;
      savedWhileLoading.current.set(id, saved);
      // So với giá trị vừa gửi chứ không phải bản DB trả về: DB làm tròn điểm, so theo bản đó sẽ lưu lại mãi.
      const rest = mergeDraft({ ...row, ...values }, latest.current.drafts[id], {});
      put({ rows: latest.current.rows.map((item) => item.id === id ? { ...item, ...saved } : item), failed: without(latest.current.failed, id) });
      putDraft(id, rest);
      // Còn hẹn giờ tức là đang gõ dở: để hẹn giờ đó gửi.
      if (!rest || timers.current.has(id)) return true;
    }
  }, [supabase, put, putDraft]);

  /** Lưu ngay, không chờ hẹn giờ. Đang lưu dở thì nối vào lượt đó, không gửi chồng. */
  const flush = useCallback((id: string): Promise<boolean> => {
    window.clearTimeout(timers.current.get(id)); timers.current.delete(id);
    const job = running.current.get(id) ?? send(id).finally(() => running.current.delete(id));
    running.current.set(id, job);
    return job;
  }, [send]);
  const flushAll = useCallback(() => { for (const id of Object.keys(latest.current.drafts)) void flush(id); }, [flush]);

  const edit = useCallback((id: string, change: Draft, delay: number) => {
    const row = latest.current.rows.find((item) => item.id === id);
    if (!row) return;
    const old = latest.current.drafts[id];
    const merged = mergeDraft(row, old, change);
    // Đang gửi bản trước mà đổi ngược về giá trị cũ: phải giữ lại trong nháp, nếu không bản đang gửi sẽ thắng.
    putDraft(id, running.current.has(id) ? { ...old, ...merged, ...change } : merged);
    put({ failed: without(latest.current.failed, id) });
    window.clearTimeout(timers.current.get(id)); timers.current.delete(id);
    if (latest.current.drafts[id]) timers.current.set(id, window.setTimeout(() => void flush(id), delay));
  }, [put, putDraft, flush]);

  return { assignments, drafts, failed, saveError, setSaveError, beginLoad, replaceRows, edit, flush, flushAll };
}

export function InterviewsManager() {
  const supabase = getSupabaseClient();
  const visible = usePathname() === "/manage-clubs/recruitment/interviews";
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [applications, setApplications] = useState<Applicant[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const { assignments, drafts, failed, saveError, setSaveError, beginLoad, replaceRows, edit, flush, flushAll } = useAssignments();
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
    beginLoad();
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
      let positionRows: Position[] = [], applicationRows: Applicant[] = [], sessionRows: Session[] = [];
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
      const batches = chunk(sessionRows.map((session) => session.id));
      const [assignmentResults, supportResults] = await Promise.all([
        Promise.all(batches.map((ids) => fetchAllPages<Assignment>((from, to) => supabase.from("interview_assignments").select("id,session_id,application_id,status,comment,result,score").in("session_id", ids).order("id").range(from, to)))),
        Promise.all(batches.map((ids) => fetchAllPages<Support>((from, to) => supabase.from("interview_session_members").select("session_id,member_id,duty").in("session_id", ids).order("session_id").order("member_id").range(from, to)))),
      ]);
      const failure = [...assignmentResults, ...supportResults].find((result) => result.error)?.error;
      if (failure) return fail(failure, "Không tải được dữ liệu ca phỏng vấn.");
      if (current !== loadId.current) return;
      setLoaded(true); setCampaigns(campaignRows); setPositions(positionRows); setApplications(applicationRows); setSessions(sessionRows);
      replaceRows(assignmentResults.flatMap((result) => result.data)); setSupport(supportResults.flatMap((result) => result.data)); setNow(Date.now());
      if (memberResult.ok) setMembers(memberResult.data.members ?? []);
      setCampaignFilter((value) => campaignIds.includes(value) ? value : getNearestCampaignId(campaignRows));
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, [supabase, clubId, beginLoad, replaceRows]);

  // Tab được giữ mounted: mỗi lần quay lại thì tải lại ngầm (đơn có thể vừa đổi trạng thái ở màn khác).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (visible) void load(); }, [visible, load]);

  // `?mo=<ca>` từ trang Tổng quan.
  useLinkParams("/manage-clubs/recruitment/interviews", loaded && sessions, (params) => {
    const target = sessions.find((session) => session.id === params.get("mo"));
    if (!target) return false;
    setCampaignFilter(target.campaign_id); setPositionFilter("all"); setRoundTab("all"); setOpenId(target.id);
    return true;
  });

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

  // Chuyển ca, đổi mục, đổi CLB hoặc rời khu quản trị: lưu nốt phần đang gõ, không chờ hẹn giờ.
  const currentId = current?.id;
  useEffect(() => () => flushAll(), [currentId, visible, clubId, flushAll]);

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

  const startCreate = (positionId = positionFilter === "all" ? "" : positionFilter, nextRound = 1) => { report({}); setCreating({ campaignId: campaignFilter, positionId, round: nextRound }); };

  return <section>
    <div className={opened ? "max-lg:hidden" : ""}>
      <PageHeader title="Phỏng vấn" description="Chọn một ca để điểm danh, chấm điểm và ghi kết quả." actions={<>
        <Button variant="ghost" icon="refresh" loading={refreshing} aria-label="Tải lại lịch phỏng vấn" title="Tải lại" onClick={() => { report({}); void load(); }} />
        {canWrite && <ApplicantImportDialog campaignId={campaignFilter} campaignName={campaigns.find((campaign) => campaign.id === campaignFilter)?.name ?? ""} disabled={busy || loading} onError={(message) => report({ error: message })} onImported={async (message) => { await load(); report({ notice: message }); }} />}
        {canWrite && <Button variant="primary" icon="plus" disabled={!campaigns.length} onClick={() => startCreate()}>Thêm ca</Button>}
      </>} />
    </div>
    {error ? <Toast tone="error" onClose={() => setError("")}>{error}</Toast>
      : saveError ? <Toast tone="error" onClose={() => setSaveError("")} action={<ToastButton onClick={flushAll}>Thử lại</ToastButton>}>{saveError}</Toast>
      : notice && <Toast onClose={() => setNotice("")}>{notice}</Toast>}
    <Drawer open={!!creating} title={creating && creating.round > 1 ? `Thêm ca vòng ${creating.round}` : "Thêm ca phỏng vấn"} onClose={() => { if (!busy) setCreating(null); }}>
      {creating && <form onSubmit={(event) => void createSession(event)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Đợt tuyển"><select required className={inputClass} value={creating.campaignId} onChange={(event) => setCreating({ ...creating, campaignId: event.target.value, positionId: "" })}>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select></Field>
          <Field label="Vị trí tuyển"><select required className={inputClass} value={creating.positionId} onChange={(event) => setCreating({ ...creating, positionId: event.target.value })} data-autofocus=""><option value="" disabled>Chọn vị trí</option><option value={ALL_POSITIONS}>Tất cả vị trí (mỗi vị trí một ca)</option>{positions.filter((position) => position.campaign_id === creating.campaignId).map((position) => <option key={position.id} value={position.id}>{position.name}</option>)}</select></Field>
          <SessionFields round={creating.round} />
        </div>
        <div className={drawerActions}><Button type="submit" variant="primary" loading={busy}>{busy ? "Đang tạo…" : "Tạo ca"}</Button><Button onClick={() => setCreating(null)} disabled={busy}>Hủy</Button></div>
      </form>}
    </Drawer>
    {loading ? <div role="status" aria-label="Đang tải ca phỏng vấn" className="space-y-3"><div className="h-10 max-w-md animate-pulse rounded-lg bg-wash" />{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-14 animate-pulse rounded-lg bg-wash" />)}</div>
      : !campaigns.length ? loaded ? <EmptyState title="Chưa có đợt tuyển nào" description="Tạo đợt tuyển ở mục Đợt tuyển trước, rồi thêm ca phỏng vấn ở đây." /> : <EmptyState title="Chưa tải được dữ liệu" description="Kiểm tra mạng rồi thử lại." action={<Button icon="refresh" loading={refreshing} onClick={() => void load()}>Tải lại</Button>} />
      : <>
        <div className={`mb-4 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,230px)_minmax(0,230px)] ${opened ? "max-lg:hidden" : ""}`}>
          <select aria-label="Lọc đợt tuyển" value={campaignFilter} onChange={(event) => { setCampaignFilter(event.target.value); setPositionFilter("all"); setOpenId(null); }} className={inputClass}>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select>
          <select aria-label="Lọc vị trí" value={positionFilter} onChange={(event) => { setPositionFilter(event.target.value); setOpenId(null); }} className={inputClass}><option value="all">Tất cả vị trí</option>{positions.filter((position) => position.campaign_id === campaignFilter).map((position) => <option key={position.id} value={position.id}>{position.name}</option>)}</select>
        </div>
        {!current ? <EmptyState title={positionFilter === "all" ? "Đợt này chưa có ca phỏng vấn" : "Vị trí này chưa có ca phỏng vấn"} description={canWrite ? "Thêm một ca để bắt đầu xếp lịch. Ứng viên cũng sẽ chọn được ca khi nộp đơn." : undefined} action={canWrite && <Button icon="plus" onClick={() => startCreate()}>Thêm ca</Button>} />
          : <div className="border-line lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:border-y xl:grid-cols-[320px_minmax(0,1fr)]">
            <div className={`min-w-0 max-lg:border-t max-lg:border-line ${opened ? "max-lg:hidden" : ""}`}>
              {rounds.length > 1 && <FilterTabs label="Lọc theo vòng" value={round} onChange={(value) => { setRoundTab(value); setOpenId(null); }} options={[...rounds.map((value) => ({ value: String(value), label: `Vòng ${value}`, count: inScope.filter((session) => session.round === value).length })), { value: "all", label: "Tất cả", count: inScope.length }]} />}
              {groups.map((group) => <div key={group.key}>
                <h2 className="px-3 pb-1.5 pt-3.5 text-[14px] font-semibold text-muted first-letter:uppercase">{dayTitle(group.sessions[0].start_time)}{group.past && <span className="font-normal"> · đã qua</span>}</h2>
                <ul>{group.sessions.map((session) => {
                  const rows = assignments.filter((row) => row.session_id === session.id);
                  const used = usedSeats(rows);
                  const full = session.capacity !== null && used >= session.capacity;
                  // Chỉ báo phần tự lưu không xử lý được; nháp đang chờ lưu trong một giây thì không cần nhấp nháy.
                  const unsaved = rows.some((row) => failed[row.id] || (drafts[row.id] && !draftValues(drafts[row.id])));
                  const active = session.id === current.id;
                  const title = sessionTitle(session);
                  return <li key={session.id} className="border-b border-line"><button type="button" id={`session-${session.id}`} aria-current={active || undefined} onClick={() => setOpenId(session.id)} className={`flex min-h-[60px] w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${active ? "lg:bg-primary-soft max-lg:hover:bg-canvas" : "hover:bg-canvas"}`}>
                    <span className="w-[52px] shrink-0 font-semibold tabular-nums">{clock(session.start_time)}</span>
                    <span className="min-w-0 flex-1"><span className="line-clamp-2 font-semibold xl:line-clamp-1" title={title}>{title}</span><span className="block truncate text-[14px] text-muted">{unsaved && <span className="font-semibold text-warning-ink">chưa lưu · </span>}{positionById.get(session.position_id ?? "")?.name ?? "Chưa gắn vị trí"}</span></span>
                    <Badge tone={full && !group.past ? "warning" : "neutral"}>{full && !group.past ? "Đã đầy" : session.capacity ? `${used}/${session.capacity}` : used}<span className="sr-only"> người</span></Badge>
                    <Icon name="chevron-right" className="shrink-0 text-muted lg:hidden" />
                  </button></li>;
                })}</ul>
              </div>)}
            </div>
            <div ref={detailRef} tabIndex={-1} className={`min-w-0 outline-none lg:border-l lg:border-line lg:pl-5 lg:pt-5 xl:pl-7 ${opened ? "" : "max-lg:hidden"}`}>
              <Button variant="ghost" size="sm" icon="arrow-left" className="-ml-2.5 mb-3 lg:hidden" onClick={() => setOpenId(null)}>Danh sách ca</Button>
              <SessionDetail key={current.id} session={current} now={now} canWrite={canWrite} positionById={positionById} applications={applications} sessions={sessions} assignments={assignments} support={support} members={members} answers={answers} drafts={drafts} failed={failed}
                edit={edit} flush={flush} ensureAnswers={ensureAnswers} report={report} reload={load}
                onDeleted={() => setOpenId(null)} onCreateRound={(positionId, nextRound) => startCreate(positionId, nextRound)} />
            </div>
          </div>}
      </>}
  </section>;
}
