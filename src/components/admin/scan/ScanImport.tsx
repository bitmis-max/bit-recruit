"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { facebookProfileKey } from "../../../lib/facebook/profile-key";
import { FRAME_MATCH_THRESHOLD, ringCoverage, ringSignature, signatureDistance } from "../../../lib/facebook/frame-signature";
import { parseScanPayload, type ScanItem, type ScanPayload } from "../../../lib/facebook/bookmarklet";
import { postIdentity, samePost } from "../../../lib/facebook/post-match";
import { maybeSamePost, mergeScans, sameScanPost, suggestMembers } from "../../../lib/facebook/scan-match";
import { dateTime } from "../../../lib/tasks/board";
import { normalizeSearchText } from "../../../lib/recruitment/search";
import { frameImageUrl } from "../../frames/frameUrl";
import { useCurrentAdminClub } from "../AdminClubContext";
import { ActionBar } from "../ui/ActionBar";
import { Badge } from "../ui/Badge";
import { Button, ButtonLink } from "../ui/Button";
import { checkClass, Field, inputClass } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { PageHeader } from "../ui/PageHeader";
import { Panel } from "../ui/Panel";
import { Toast, ToastButton } from "../ui/Toast";
import { TASKS_CHANGED, useReloadOnAdminChange } from "../adminClient";
import { BookmarkletGuide } from "./BookmarkletGuide";

/** Kết quả đã gộp của một bài; `parts` là số lần quét; `manual` là đã gộp tay hai lần quét không rõ cùng bài. */
type StoredScan = { scan: ScanPayload; parts: number; manual?: boolean };
type Member = { id: string; full_name: string; facebook_url: string | null; is_active: boolean; team_id: string | null; club_member_teams: { team_id: string }[] | null };
type Alias = { fb_key: string; member_id: string };
type AssigneeStatus = "pending" | "done" | "missed";
type ScanTask = { id: string; title: string; kind: "engagement" | "avatar"; post_url: string | null; frame_id: string | null; due_at: string; task_assignees: { member_id: string; status: AssigneeStatus }[] };
type ClubData = { key: string; members: Member[]; aliases: Alias[]; tasks: ScanTask[]; teams: { id: string; name: string }[]; error: string };
type FrameSig = { frameId: string; status: "ok" | "thin" | "failed"; sig: number[]; coverage: number[] };
type Verdict = "changed" | "not_changed" | "unreadable" | "na";

const kindLabel = { engagement: "Tương tác bài viết", avatar: "Thay avatar" } as const;
const verdictLabel: Record<Verdict, string> = { changed: "Có vẻ đã thay khung", not_changed: "Chưa thấy khung", unreadable: "Không đọc được ảnh", na: "" };
const verdictTone = { changed: "success", not_changed: "warning", unreadable: "neutral", na: "neutral" } as const;
// Tài khoản lạ thường rất nhiều (người ngoài CLB): mở đầu hiện ít, bấm "Hiện thêm" thì hiện nhiều.
const FIRST_PAGE = 10;
const PAGE = 30;
const STORAGE_KEY = "bit-scan";
// Máy này từng nhận kết quả quét, tức là đã cài dấu trang: lần sau không mở sẵn phần hướng dẫn cài.
const INSTALLED_KEY = "bit-scan-installed";
const KEEP_MS = 12 * 60 * 60 * 1000;
const FRAME_MEASURE_SIZE = 192;
const MIN_USABLE_CELLS = 4;
const MIN_COVERAGE = 0.6;
const noopSubscribe = () => () => {};

// Mỗi lần bấm dấu trang mở một tab mới, nên phải để ở localStorage mới gộp được cảm xúc với bình luận.
// Chỉ nằm trên máy này, tự hết hạn sau 12 giờ.
function readStored(): StoredScan | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as { savedAt?: unknown; parts?: unknown; manual?: unknown; scan?: unknown } | null;
    if (!raw) return null;
    const scan = typeof raw.savedAt === "number" && Date.now() - raw.savedAt < KEEP_MS ? parseScanPayload(JSON.stringify(raw.scan)) : null;
    if (!scan) { window.localStorage.removeItem(STORAGE_KEY); return null; }
    return { scan, parts: typeof raw.parts === "number" ? raw.parts : 1, manual: raw.manual === true };
  } catch { return null; }
}
function writeStored(value: StoredScan | null) {
  try {
    if (value) window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), parts: value.parts, manual: value.manual, scan: { v: 1, ...value.scan } }));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch { /* đầy bộ nhớ thì chỉ mất phần gộp giữa các tab */ }
}

function readInstalled() {
  try { return window.localStorage.getItem(INSTALLED_KEY) === "1"; } catch { return false; }
}

async function readFrameSignature(imagePath: string): Promise<Omit<FrameSig, "frameId">> {
  const failed = { status: "failed" as const, sig: [], coverage: [] };
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("load"));
      image.src = frameImageUrl(imagePath);
    });
    const canvas = document.createElement("canvas");
    canvas.width = FRAME_MEASURE_SIZE; canvas.height = FRAME_MEASURE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return failed;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, FRAME_MEASURE_SIZE, FRAME_MEASURE_SIZE);
    const data = ctx.getImageData(0, 0, FRAME_MEASURE_SIZE, FRAME_MEASURE_SIZE).data;
    const coverage = ringCoverage(data, FRAME_MEASURE_SIZE);
    const usable = coverage.filter((value) => value >= MIN_COVERAGE).length;
    return { status: usable < MIN_USABLE_CELLS ? "thin" : "ok", sig: ringSignature(data, FRAME_MEASURE_SIZE), coverage };
  } catch {
    return failed;
  }
}

const summaryClass = "inline-flex cursor-pointer items-center rounded font-semibold text-primary hover:text-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-lg:min-h-11";

/** Bước quét: dán link hoặc chọn việc, mở bài, cuộn hết danh sách, bấm dấu trang. */
function StartPanel({ tasks }: { tasks: ScanTask[] }) {
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState("");
  const withPost = tasks.filter((task) => task.kind === "engagement" && task.post_url?.startsWith("https://"));

  function openPost(event: FormEvent) {
    event.preventDefault();
    const url = /^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`;
    if (!postIdentity(url)) { setLinkError("Đây không phải link Facebook. Link có dạng https://www.facebook.com/…"); return; }
    setLinkError("");
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const steps = [
    "Trên Facebook, bấm vào số lượt cảm xúc rồi cuộn tới hết danh sách. Chỉ người đã hiện ra mới được đọc.",
    <>Bấm dấu trang <strong className="font-semibold text-ink">Quét Facebook BIT</strong>. Trang này mở lại và cho biết ai chưa tương tác. Muốn tính cả bình luận thì quét thêm phần bình luận, kết quả tự gộp.</>,
  ];
  return <>
    <div>
      {/* Lỗi nằm dưới ô nhập, nên nút căn theo ô (bù chiều cao nhãn) thay vì căn đáy. */}
      <form aria-label="Quét một bài viết" noValidate onSubmit={openPost} className="flex flex-col items-start gap-2 sm:flex-row">
        <Field label="Dán link bài viết" error={linkError || undefined} className="w-full min-w-0 sm:flex-1"><input type="url" inputMode="url" value={link} onChange={(event) => { setLink(event.target.value); setLinkError(""); }} className={inputClass} placeholder="https://www.facebook.com/…" /></Field>
        <Button type="submit" variant="primary" icon="external" disabled={!link.trim()} className="sm:mt-[26px] sm:h-10! max-lg:h-[46px]!">Mở bài</Button>
      </form>
      <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-[14px] text-muted marker:font-semibold marker:text-ink">{steps.map((step, index) => <li key={index} className="pl-1">{step}</li>)}</ol>
    </div>
    {withPost.length > 0 && <Panel title="Hoặc mở bài của việc đang giao" padded={false}>
      <ul className="divide-y divide-line">{withPost.map((task) => <li key={task.id} className="flex items-center justify-between gap-4 py-3">
        <span className="min-w-0"><span className="block font-semibold [overflow-wrap:anywhere]">{task.title}</span><span className="block text-[14px] text-muted">Hạn {dateTime(task.due_at)}, còn {task.task_assignees.filter((row) => row.status === "pending").length} người</span></span>
        <ButtonLink href={task.post_url!} target="_blank" rel="noopener noreferrer" size="sm" icon="external" aria-label={`Mở bài: ${task.title}`}>Mở bài</ButtonLink>
      </li>)}</ul>
    </Panel>}
  </>;
}

export function ScanImport() {
  const supabase = getSupabaseClient();
  const { id: clubId, role } = useCurrentAdminClub();
  const canWrite = role === "owner" || role === "admin";
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const liveHash = useSyncExternalStore(noopSubscribe, () => window.location.hash, () => "");
  // Đọc phần # và bản đã lưu đúng một lần ở lần render đầu trên trình duyệt; sau đó # bị xóa khỏi địa chỉ.
  const [capture, setCapture] = useState<{ fresh: boolean; invalid: boolean; current: StoredScan | null; other: StoredScan | null } | null>(null);
  if (capture === null && hydrated) {
    const stored = readStored();
    const fresh = liveHash.length > 1;
    const parsed = fresh ? parseScanPayload(liveHash) : null;
    if (!parsed) setCapture({ fresh, invalid: fresh, current: fresh ? null : stored, other: null });
    else if (stored && sameScanPost(stored.scan.source, parsed.source)) setCapture({ fresh, invalid: false, current: { ...stored, scan: mergeScans(stored.scan, parsed), parts: stored.parts + 1 }, other: null });
    else setCapture({ fresh, invalid: false, current: { scan: parsed, parts: 1 }, other: stored && maybeSamePost(stored.scan.source, parsed.source) ? stored : null });
  }
  const scan = capture?.current?.scan ?? null;

  const [reloadKey, setReloadKey] = useState(0);
  const [club, setClub] = useState<ClubData | null>(null);
  // null = chưa chọn tay: tự lấy việc có đúng link bài vừa quét.
  const [pickedTaskId, setPickedTaskId] = useState<string | null>(null);
  const [frameSig, setFrameSig] = useState<FrameSig | null>(null);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [pickedTeamId, setTeamId] = useState("");
  const [attachKey, setAttachKey] = useState("");
  const [attachMember, setAttachMember] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(FIRST_PAGE);
  const [busy, setBusy] = useState("");
  // Đã bấm xác nhận "quét nhầm bài" cho việc nào (tự hết hiệu lực khi đổi việc).
  const [ackMismatchTaskId, setAckMismatchTaskId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const strangersRef = useRef<HTMLDivElement>(null);
  const installed = useSyncExternalStore(noopSubscribe, readInstalled, () => true);

  useEffect(() => {
    if (!capture?.fresh) return;
    if (capture.current) {
      writeStored(capture.current);
      try { window.localStorage.setItem(INSTALLED_KEY, "1"); } catch { /* không lưu được thì chỉ là lần sau vẫn mở sẵn hướng dẫn */ }
    }
    // Xóa phần # khỏi địa chỉ (tránh lưu dữ liệu trong lịch sử hoặc chia sẻ nhầm).
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [capture]);

  // Thành viên đổi ở tab khác: tải lại để đối chiếu không dùng danh sách cũ.
  useReloadOnAdminChange(() => setReloadKey((key) => key + 1));
  useEffect(() => {
    const reload = () => setReloadKey((key) => key + 1);
    window.addEventListener(TASKS_CHANGED, reload);
    return () => window.removeEventListener(TASKS_CHANGED, reload);
  }, []);

  useEffect(() => {
    if (!supabase || !clubId || !canWrite) return;
    let active = true;
    const key = `${clubId}|${reloadKey}`;
    (async () => {
      const [memberResult, aliasResult, taskResult, teamResult] = await Promise.all([
        supabase.from("club_members").select("id,full_name,facebook_url,is_active,team_id,club_member_teams(team_id)").eq("club_id", clubId).order("full_name"),
        supabase.from("member_facebook_aliases").select("fb_key,member_id").eq("club_id", clubId).order("created_at", { ascending: false }),
        supabase.from("tasks").select("id,title,kind,post_url,frame_id,due_at,task_assignees(member_id,status)").eq("club_id", clubId).eq("status", "open").in("kind", ["engagement", "avatar"]).order("due_at", { ascending: true }),
        supabase.from("teams").select("id,name").eq("club_id", clubId).order("name"),
      ]);
      if (!active) return;
      const failure = memberResult.error ?? aliasResult.error ?? taskResult.error ?? teamResult.error;
      setClub({ key, members: (memberResult.data ?? []) as unknown as Member[], aliases: (aliasResult.data ?? []) as Alias[], tasks: (taskResult.data ?? []) as unknown as ScanTask[], teams: teamResult.data ?? [], error: failure ? "Không tải được thành viên hoặc việc. Vui lòng thử lại." : "" });
    })();
    return () => { active = false; };
  }, [supabase, clubId, canWrite, reloadKey]);

  // Tải lại ngầm thì vẫn giữ dữ liệu cũ trên màn hình; chỉ đổi CLB mới hiện khung chờ.
  const loaded = club && club.key.startsWith(`${clubId}|`) ? club : null;
  const allMembers = useMemo(() => loaded?.members ?? [], [loaded]);
  const members = useMemo(() => allMembers.filter((member) => member.is_active), [allMembers]);
  const aliases = useMemo(() => loaded?.aliases ?? [], [loaded]);
  const teams = loaded?.teams ?? [];
  // Ban của CLB khác (vừa đổi CLB) hoặc đã xóa thì bỏ lọc.
  const teamId = teams.some((team) => team.id === pickedTeamId) ? pickedTeamId : "";
  const tasks = loaded?.tasks ?? [];
  const autoTask = scan ? tasks.find((row) => row.kind === "engagement" && row.post_url && sameScanPost(row.post_url, scan.source)) : undefined;
  const task = pickedTaskId === null ? autoTask ?? null : tasks.find((row) => row.id === pickedTaskId) ?? null;
  const taskFrameId = task?.kind === "avatar" ? task.frame_id : null;

  useEffect(() => {
    if (!supabase || !taskFrameId) return;
    let active = true;
    (async () => {
      const { data } = await supabase.from("avatar_frames").select("image_path").eq("id", taskFrameId).maybeSingle();
      const result = data?.image_path ? await readFrameSignature(data.image_path as string) : { status: "failed" as const, sig: [], coverage: [] };
      if (active) setFrameSig({ frameId: taskFrameId, ...result });
    })();
    return () => { active = false; };
  }, [supabase, taskFrameId]);

  const currentFrameSig = taskFrameId && frameSig?.frameId === taskFrameId ? frameSig : null;
  const frameLoading = !!taskFrameId && !currentFrameSig;
  const frameUsable = currentFrameSig?.status === "ok" ? currentFrameSig : null;

  const { seenItem, strangers, suggestions } = useMemo(() => {
    const keyToMember = new Map<string, Member>();
    const byId = new Map(members.map((member) => [member.id, member]));
    for (const member of members) {
      const key = member.facebook_url ? facebookProfileKey(member.facebook_url) : null;
      if (key) keyToMember.set(key, member);
    }
    for (const alias of aliases) {
      const member = byId.get(alias.member_id);
      if (member) keyToMember.set(alias.fb_key, member);
    }
    const seen = new Map<string, ScanItem>();
    const unknown: ScanItem[] = [];
    for (const item of scan?.items ?? []) {
      const member = keyToMember.get(item.key);
      if (!member) unknown.push(item);
      else if (!seen.has(member.id)) seen.set(member.id, item);
    }
    // Người đã có tài khoản Facebook riêng thì không đoán nữa: người lạ trùng tên là người khác.
    const known = new Set([...keyToMember.values()].map((member) => member.id));
    const suggested = suggestMembers(unknown, members.filter((member) => !known.has(member.id)));
    // Người có gợi ý đứng đầu để gắn cho nhanh.
    return { seenItem: seen, strangers: [...unknown.filter((item) => suggested.has(item.key)), ...unknown.filter((item) => !suggested.has(item.key))], suggestions: suggested };
  }, [members, aliases, scan]);

  function verdictFor(item: ScanItem): Verdict {
    if (task?.kind !== "avatar" || !frameUsable) return "na";
    if (!item.sig) return "unreadable";
    return signatureDistance(item.sig, frameUsable.sig, frameUsable.coverage) <= FRAME_MATCH_THRESHOLD ? "changed" : "not_changed";
  }

  // Việc tương tác gắn với một bài cụ thể: nếu trang vừa quét không phải bài đó thì kết quả có thể là của bài khác.
  const postMismatch = !!scan && task?.kind === "engagement" && !!task.post_url && !samePost(task.post_url, scan.source);
  const mismatchAcked = !!task && ackMismatchTaskId === task.id;
  const inTeam = (member: Member) => !teamId || member.team_id === teamId || (member.club_member_teams ?? []).some((row) => row.team_id === teamId);
  const teamNames = (member: Member) => teams.filter((team) => team.id === member.team_id || (member.club_member_teams ?? []).some((row) => row.team_id === team.id)).map((team) => team.name).join(", ");
  const people = members.filter(inTeam).map((member) => {
    const status = task?.task_assignees.find((row) => row.member_id === member.id)?.status ?? null;
    const item = seenItem.get(member.id) ?? null;
    const verdict = item ? verdictFor(item) : "na" as Verdict;
    const eligible = !!item && status === "pending";
    // Đúng bài của việc thì chọn sẵn người đã tương tác. Avatar chỉ là phỏng đoán, gộp tay thì không chắc cùng bài: không chọn sẵn.
    const checked = eligible && (overrides[`${task?.id}:${member.id}`] ?? (task?.kind === "engagement" && !postMismatch && !capture?.current?.manual));
    return { member, status, item, verdict, eligible, checked };
  });
  // Có việc thì chỉ tính người được giao; người đã xong từ trước không nằm trong nhóm "chưa".
  const missing = people.filter((row) => !row.item && row.status !== "done" && (!task || row.status));
  const seen = people.filter((row) => row.item || (task && row.status === "done"));
  const selectedIds = seen.filter((row) => row.checked).map((row) => row.member.id);
  const hasEligible = seen.some((row) => row.eligible);
  // Chưa có link Facebook và chưa gắn tay thì không thể đối chiếu: tách khỏi danh sách "chưa tương tác".
  const hasAccount = (member: Member) => !!member.facebook_url || aliases.some((alias) => alias.member_id === member.id);
  const notSeen = missing.filter((row) => hasAccount(row.member));
  const noLink = missing.filter((row) => !hasAccount(row.member));
  const search = normalizeSearchText(query);
  const shownStrangers = search ? strangers.filter((item) => normalizeSearchText(item.name).includes(search) || item.key.includes(search)) : strangers;
  const memberName = (memberId: string) => allMembers.find((member) => member.id === memberId)?.full_name ?? "Thành viên đã xóa";
  const missingLabel = task?.kind === "avatar" ? "Chưa thấy" : "Chưa tương tác";
  const seenLabel = task?.kind === "avatar" ? "Có trong danh sách" : "Đã tương tác";

  function selectRows(pick: (row: (typeof seen)[number]) => boolean) {
    setOverrides((current) => ({ ...current, ...Object.fromEntries(seen.filter((row) => row.eligible).map((row) => [`${task?.id}:${row.member.id}`, pick(row)])) }));
  }

  function resetView() {
    setPickedTaskId(null); setOverrides({}); setAttachKey(""); setQuery(""); setError(""); setNotice(null);
  }

  function clearScan() {
    writeStored(null);
    setCapture({ fresh: false, invalid: false, current: null, other: null });
    resetView();
  }

  // Lần quét trước không chắc cùng bài (vd. link không có id): để người dùng tự quyết gộp.
  function mergeOther() {
    if (!capture?.current || !capture.other) return;
    const current = { scan: mergeScans(capture.other.scan, capture.current.scan), parts: capture.other.parts + capture.current.parts, manual: true };
    writeStored(current);
    setCapture({ fresh: false, invalid: false, current, other: null });
    resetView();
  }

  async function copyNames(label: string, rows: typeof missing) {
    const lines = rows.map((row) => `- ${row.member.full_name}${teamNames(row.member) ? ` (${teamNames(row.member)})` : ""}`);
    try {
      await navigator.clipboard.writeText([`${label} (${rows.length} người):`, ...lines].join("\n"));
      setError(""); setNotice({ text: `Đã chép tên ${rows.length} người. Dán vào nhóm chat để nhắc.` });
    } catch { setError("Trình duyệt không cho chép tự động. Hãy bôi đen danh sách và chép tay."); }
  }

  async function attach(item: Pick<ScanItem, "key" | "name">, memberId: string) {
    if (!supabase || !memberId) return;
    setBusy(`attach:${item.key}`); setError(""); setNotice(null);
    const { data, error: insertError } = await supabase.from("member_facebook_aliases").insert({ club_id: clubId, fb_key: item.key, member_id: memberId }).select("fb_key");
    setBusy("");
    if (insertError) {
      if (insertError.code === "23505") {
        const existing = aliases.find((alias) => alias.fb_key === item.key);
        setError(`Tài khoản này đã được gắn với ${existing ? memberName(existing.member_id) : "một thành viên khác"}. Gỡ trước rồi gắn lại.`);
        setReloadKey((key) => key + 1);
      } else setError("Không gắn được tài khoản Facebook. Vui lòng thử lại.");
      return;
    }
    if (!data?.length) { setError("Không gắn được: bạn không có quyền hoặc dữ liệu không hợp lệ."); return; }
    setClub((current) => current ? { ...current, aliases: [{ fb_key: item.key, member_id: memberId }, ...current.aliases] } : current);
    setAttachKey(""); setAttachMember("");
    setNotice({ text: `Đã nhớ “${item.name || item.key}” là ${memberName(memberId)}. Lần sau sẽ tự nhận ra.`, undo: () => void detach({ fb_key: item.key, member_id: memberId }) });
  }

  async function detach(alias: Alias) {
    if (!supabase) return;
    setBusy(`detach:${alias.fb_key}`); setError(""); setNotice(null);
    const { data, error: deleteError } = await supabase.from("member_facebook_aliases").delete().eq("club_id", clubId).eq("fb_key", alias.fb_key).select("fb_key");
    setBusy("");
    if (deleteError) { setError("Không gỡ được tài khoản Facebook. Vui lòng thử lại."); return; }
    if (!data?.length) { setError("Không gỡ được: bạn không có quyền hoặc tài khoản này đã được gỡ rồi."); setReloadKey((key) => key + 1); return; }
    setClub((current) => current ? { ...current, aliases: current.aliases.filter((row) => row.fb_key !== alias.fb_key) } : current);
    setNotice({ text: `Đã gỡ tài khoản Facebook khỏi ${memberName(alias.member_id)}.`, undo: () => void attach({ key: alias.fb_key, name: "" }, alias.member_id) });
  }

  async function apply() {
    if (!supabase || !task || !selectedIds.length || (postMismatch && !mismatchAcked)) return;
    setBusy("apply"); setError(""); setNotice(null);
    const { data, error: rpcError } = await supabase.rpc("apply_task_scan", { p_task_id: task.id, p_member_ids: selectedIds });
    setBusy("");
    if (rpcError) { setError(friendlyError(rpcError, "Không đánh dấu được. Vui lòng thử lại.")); return; }
    const changed = typeof data === "number" ? data : selectedIds.length;
    setNotice({ text: `Đã đánh dấu xong cho ${changed} người${changed < selectedIds.length ? ` (${selectedIds.length - changed} người đã được cập nhật từ trước)` : ""}.` });
    setReloadKey((key) => key + 1);
  }

  function showStrangers() {
    setQuery(""); setLimit(FIRST_PAGE);
    strangersRef.current?.focus({ preventScroll: true });
    strangersRef.current?.scrollIntoView({ block: "start" });
  }

  const emptyNote = "py-4 text-[14px] text-muted";
  const setup = <details open={capture !== null && !installed}><summary className={summaryClass}>Cài dấu trang (chỉ làm một lần, trên máy tính)</summary><div className="mt-3 max-w-[70ch]"><BookmarkletGuide /></div></details>;
  const aliasSection = !!aliases.length && <details>
    <summary className={summaryClass}>Tài khoản Facebook đã nhớ ({aliases.length})</summary>
    <ul className="mt-2 max-w-[760px] divide-y divide-line border-y border-line">{aliases.map((alias) => <li key={alias.fb_key} className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0"><p className="font-semibold [overflow-wrap:anywhere]">{memberName(alias.member_id)}{allMembers.find((member) => member.id === alias.member_id)?.is_active === false && <span className="ml-2 text-xs font-normal text-muted">Tạm khóa</span>}</p><p className="break-all text-xs text-muted">{alias.fb_key}</p></div>
      <Button variant="danger" size="sm" loading={busy === `detach:${alias.fb_key}`} onClick={() => void detach(alias)}>{busy === `detach:${alias.fb_key}` ? "Đang gỡ…" : "Gỡ"}</Button>
    </li>)}</ul>
  </details>;
  const skeleton = (label: string) => <div role="status" aria-label={label} className="max-w-[760px] space-y-3">{[0, 1, 2, 3].map((index) => <div key={index} className="h-12 animate-pulse rounded-lg bg-wash" />)}</div>;
  const nameRows = (rows: typeof missing) => <ul className="divide-y divide-line">{rows.map((row) => <li key={row.member.id} className="py-2.5">
    <span className="block font-semibold [overflow-wrap:anywhere]">{row.member.full_name}</span><span className="block text-[14px] text-muted">{teamNames(row.member) || "Chưa có ban"}</span>
  </li>)}</ul>;

  return <section className="max-lg:[&_button]:min-h-11">
    <PageHeader title="Đối chiếu Facebook" description="Xem thành viên nào chưa tương tác với một bài viết của CLB." actions={scan && <Button icon="refresh" onClick={clearScan}>Quét bài khác</Button>} />
    {error && <Toast tone="error" onClose={() => setError("")}>{error}</Toast>}
    {notice && !error && <Toast onClose={() => setNotice(null)} action={notice.undo && <ToastButton disabled={!!busy} onClick={notice.undo}>Hoàn tác</ToastButton>}>{notice.text}</Toast>}
    {!supabase && <Notice tone="warning">Thiếu cấu hình Supabase.</Notice>}
    {!canWrite && <Notice tone="warning">Chỉ Ban chủ nhiệm và Ban chủ chốt được đối chiếu và đánh dấu việc.</Notice>}
    {loaded?.error && <Notice tone="error" action={<Button size="sm" onClick={() => setReloadKey((key) => key + 1)}>Thử lại</Button>}>{loaded.error}</Notice>}
    {capture?.invalid && <Notice tone="error">Dữ liệu quét bị hỏng hoặc bị cắt bớt. Hãy bấm lại dấu trang trên bài viết.</Notice>}

    {!capture && skeleton("Đang đọc dữ liệu quét")}
    {capture && !scan && <div className="max-w-[760px] space-y-8"><StartPanel tasks={tasks} />{setup}{aliasSection}</div>}

    {scan && <div className="space-y-8">
      {capture?.other && <Notice tone="info" className="mb-6!" action={<Button size="sm" onClick={mergeOther}>Gộp hai lần quét</Button>}>Lần quét trước có {capture.other.scan.items.length} người nhưng không rõ có cùng bài này không. Nếu cùng bài, hãy gộp.</Notice>}
      {!loaded && canWrite && !!supabase && skeleton("Đang tải thành viên và việc")}
      {loaded && <div>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:max-w-[760px]">
            <Field label="Việc"><select value={task?.id ?? ""} onChange={(event) => { setPickedTaskId(event.target.value); setNotice(null); setError(""); }} className={inputClass}><option value="">Không gắn việc, xem cả CLB</option>{tasks.map((row) => <option key={row.id} value={row.id}>{kindLabel[row.kind]}: {row.title}</option>)}</select></Field>
            <Field label="Ban"><select value={teamId} onChange={(event) => setTeamId(event.target.value)} className={inputClass}><option value="">Tất cả các ban</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></Field>
          </div>
          <p className="max-w-[90ch] text-[14px] text-muted">Đọc được {scan.items.length} tài khoản{capture!.current!.parts > 1 ? ` sau ${capture!.current!.parts} lần quét` : ""}{Number.isNaN(Date.parse(scan.scannedAt)) ? "" : `, lúc ${dateTime(scan.scannedAt)}`}. <span className="[overflow-wrap:anywhere]">Nguồn: {scan.source}</span>. Nếu không phải bạn vừa quét, hãy bấm “Quét bài khác”.</p>
          {!tasks.length && <p className="text-[14px] text-muted">Muốn lưu lại ai đã làm, hãy <Link href="/manage-clubs/tasks" className="font-semibold text-primary underline">giao việc</Link> loại “Tương tác bài viết” kèm link bài.</p>}
          {task?.kind === "avatar" && !task.frame_id && <Notice tone="warning" className="mb-0!">Việc này chưa gắn khung nên không nhận diện được avatar. Hãy tự xem và chọn người.</Notice>}
          {task?.kind === "avatar" && frameLoading && <p role="status" className="text-[14px] text-muted">Đang đọc ảnh khung…</p>}
          {task?.kind === "avatar" && (currentFrameSig?.status === "failed" || currentFrameSig?.status === "thin") && <Notice tone="warning" className="mb-0!">{currentFrameSig.status === "failed" ? "Không đọc được ảnh khung" : "Khung không có viền đủ dày để nhận diện"}. Hãy tự xem avatar và chọn người.</Notice>}
          {task && postMismatch && <Notice tone="warning" className="mb-0!">
            <p className="font-semibold">Trang vừa quét có vẻ không phải bài viết của việc này.</p>
            <p className="mt-1 break-all text-xs">Bài của việc: {task.post_url}</p>
            <label className="mt-1 flex min-h-9 cursor-pointer items-center gap-2.5 max-lg:min-h-11"><input type="checkbox" checked={mismatchAcked} onChange={(event) => setAckMismatchTaskId(event.target.checked ? task.id : "")} className={checkClass} /><span>Tôi đã kiểm tra, đúng là bài này.</span></label>
          </Notice>}
        </div>

        <div className="mt-8 grid items-start gap-x-9 gap-y-8 lg:grid-cols-2">
          <div className="min-w-0 space-y-8">
            <Panel padded={false} title={`${missingLabel} (${notSeen.length})`} actions={notSeen.length > 0 && <Button variant="primary" size="sm" onClick={() => void copyNames(missingLabel, notSeen)}>Chép danh sách</Button>}>
              {suggestions.size > 0 && <Notice tone="warning" className="mt-3 mb-1!" action={<Button size="sm" onClick={showStrangers}>Xem và xác nhận</Button>}>{suggestions.size} tài khoản lạ trùng tên với người chưa thấy.</Notice>}
              {notSeen.length ? <><p className="pt-3 pb-1 text-[14px] text-muted">Danh sách đúng khi bạn đã cuộn hết danh sách trên Facebook.</p>{nameRows(notSeen)}</>
                : <p className={emptyNote}>{!people.length ? "Không có thành viên nào trong ban này." : noLink.length ? "Không còn ai." : "Không còn ai. Mọi người đều đã có trong kết quả quét."}</p>}
            </Panel>
            {noLink.length > 0 && <Panel padded={false} title={`Chưa có link Facebook (${noLink.length})`} actions={<Button size="sm" aria-label="Chép danh sách: Chưa có link Facebook" onClick={() => void copyNames("Chưa có link Facebook", noLink)}>Chép danh sách</Button>}>
              <p className="pt-3 pb-1 text-[14px] text-muted">{noLink.length} người chưa có link Facebook nên chưa chắc là họ chưa tương tác.</p>
              {nameRows(noLink)}
            </Panel>}
          </div>

          <div className="min-w-0 space-y-8">
            <Panel padded={false} title={`${seenLabel} (${seen.length})`} actions={task && hasEligible && <>
              <Button variant="ghost" size="sm" onClick={() => selectRows(() => true)}>Chọn hết</Button>
              {frameUsable && <Button variant="ghost" size="sm" onClick={() => selectRows((row) => row.verdict === "changed")}>Chọn người có vẻ đã thay khung</Button>}
            </>}>
              {task && hasEligible && <p className="pt-3 pb-1 text-[14px] text-muted">{task.kind === "avatar" ? "Nhận diện khung chỉ là phỏng đoán, hãy xem lại bằng mắt." : "Nếu quét phần bình luận, người chỉ được nhắc tên (@) cũng bị tính."}</p>}
              {seen.length ? <ul className="divide-y divide-line">{seen.map((row) => { const body = <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{row.member.full_name}</span>{row.verdict !== "na" && <Badge tone={verdictTone[row.verdict]}>{verdictLabel[row.verdict]}</Badge>}{row.status === "done" && <Badge tone="success">Đã xong</Badge>}{row.status === "missed" && <Badge>Đã ghi là chưa hoàn thành</Badge>}</span><span className="block text-[14px] text-muted [overflow-wrap:anywhere]">{row.item ? `Trên Facebook: ${row.item.name || row.item.key}` : "Không có trong lần quét này"}{task && !row.status ? ". Không được giao việc này" : ""}</span></span>;
                return <li key={row.member.id}>{row.eligible ? <label className="-mx-3 flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-canvas"><input type="checkbox" checked={row.checked} onChange={(event) => setOverrides((current) => ({ ...current, [`${task?.id}:${row.member.id}`]: event.target.checked }))} className={`mt-[3px] ${checkClass}`} />{body}</label> : <div className="flex py-2.5">{body}</div>}</li>; })}</ul> : <p className={emptyNote}>Chưa nhận ra thành viên nào. Hãy xem “Tài khoản lạ” để gắn tài khoản với thành viên.</p>}
            </Panel>

            <div ref={strangersRef} tabIndex={-1} role="group" aria-label="Tài khoản lạ" className="scroll-mt-4 outline-none max-lg:scroll-mt-20">
              <Panel padded={false} title={`Tài khoản lạ (${strangers.length})`}>
                <div className="space-y-3 pt-3 pb-1">
                  <p className="text-[14px] text-muted">Người ngoài CLB, hoặc thành viên chưa có link Facebook. Gắn một lần, lần sau tự nhận ra.</p>
                  {strangers.length > 0 && <input type="search" aria-label="Tìm trong tài khoản lạ" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(FIRST_PAGE); }} className={inputClass} placeholder="Tìm theo tên" />}
                </div>
                {shownStrangers.length ? <ul className="divide-y divide-line">{shownStrangers.slice(0, limit).map((item) => { const suggested = suggestions.get(item.key); const attaching = busy === `attach:${item.key}`; return <li key={item.key} className="py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2"><div className="min-w-0"><p className="font-semibold [overflow-wrap:anywhere]">{item.name || "(Không có tên)"}</p><a href={item.key.startsWith("id:") ? `https://www.facebook.com/profile.php?id=${item.key.slice(3)}` : `https://www.facebook.com/${item.key.slice(2)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded text-[14px] text-muted underline underline-offset-2 hover:text-ink max-lg:min-h-11">Xem trang cá nhân</a></div>
                    {attachKey !== item.key && <span className="flex min-w-0 flex-wrap gap-1.5">{suggested && <Button size="sm" icon="check" loading={attaching} onClick={() => void attach(item, suggested)} className="h-auto! min-h-8 max-w-full whitespace-normal! py-1 text-left max-lg:min-h-10">Đúng là {memberName(suggested)}</Button>}<Button variant="ghost" size="sm" disabled={attaching} onClick={() => { setAttachKey(item.key); setAttachMember(""); }}>{suggested ? "Người khác" : "Gắn với thành viên"}</Button></span>}</div>
                  {attachKey === item.key && <div className="mt-2 flex flex-wrap items-end gap-2"><Field label="Thành viên" className="min-w-52 flex-1"><select value={attachMember} onChange={(event) => setAttachMember(event.target.value)} className={inputClass} autoFocus><option value="">Chọn thành viên</option>{members.filter((member) => !seenItem.has(member.id)).map((member) => <option key={member.id} value={member.id}>{member.full_name}</option>)}</select></Field>
                    <Button loading={attaching} disabled={!attachMember} onClick={() => void attach(item, attachMember)}>{attaching ? "Đang gắn…" : "Gắn"}</Button>
                    <Button variant="ghost" disabled={attaching} onClick={() => setAttachKey("")}>Hủy</Button></div>}
                </li>; })}</ul> : <p className={emptyNote}>{strangers.length ? "Không có ai khớp từ khóa." : "Mọi tài khoản trong kết quả quét đều là thành viên."}</p>}
                {shownStrangers.length > limit && <div className="border-t border-line pt-3"><Button size="sm" onClick={() => setLimit((value) => value + PAGE)}>Hiện thêm ({shownStrangers.length - limit} người)</Button></div>}
              </Panel>
            </div>
          </div>
        </div>
        {selectedIds.length > 0 && <ActionBar label={postMismatch && !mismatchAcked ? "Cần xác nhận đúng bài ở phía trên." : <span className="line-clamp-1 max-sm:hidden">{task?.title}</span>}>
          <Button loading={busy === "apply"} disabled={postMismatch && !mismatchAcked} onClick={() => void apply()}>{busy === "apply" ? "Đang lưu…" : `Đánh dấu xong ${selectedIds.length} người`}</Button>
          <Button variant="inverse" onClick={() => selectRows(() => false)}>Bỏ chọn</Button>
        </ActionBar>}
      </div>}
      {setup}
      {aliasSection}
    </div>}
  </section>;
}
