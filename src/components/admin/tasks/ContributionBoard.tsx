"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { useCurrentAdminClub } from "../AdminClubContext";
import { roleLabel } from "../roles";
import { useReloadOnAdminChange } from "../adminClient";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { Field, inputClass } from "../ui/Field";
import { FilterTabs } from "../ui/FilterTabs";
import { Notice } from "../ui/Notice";
import { PageHeader } from "../ui/PageHeader";
import { Progress } from "../ui/Progress";

type Range = { from: string; to: string };
type RawRow = { member_id: string; full_name: string; team_id: string | null; team_ids: string[] | null; role: string; is_active: boolean; assigned: number; done_on_time: number; done_late: number; missed: number; pending: number };
type Loaded = { key: string; rows: RawRow[]; teams: Map<string, string>; error: string };
type Row = RawRow & { due: number; rate: number | null; flagged: boolean };
type SortMode = "rate-asc" | "rate-desc" | "name";

const pad = (value: number) => String(value).padStart(2, "0");
const toInputDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function defaultRange(): Range {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 90);
  return { from: toInputDate(from), to: toInputDate(to) };
}

// Khoảng [từ 00:00 ngày bắt đầu, 00:00 ngày sau ngày kết thúc) theo giờ máy người dùng.
function toIsoRange(range: Range) {
  const from = new Date(`${range.from}T00:00:00`);
  const to = new Date(`${range.to}T00:00:00`);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

function toRow(raw: RawRow): Row {
  const assigned = Number(raw.assigned), pending = Number(raw.pending), onTime = Number(raw.done_on_time), late = Number(raw.done_late);
  const due = assigned - pending;
  const rate = due > 0 ? (onTime + late) / due : null;
  return { ...raw, assigned, pending, done_on_time: onTime, done_late: late, missed: Number(raw.missed), due, rate, flagged: due >= 3 && rate !== null && rate < 0.5 };
}

function compareRows(mode: SortMode) {
  return (a: Row, b: Row) => {
    if (mode === "name") return a.full_name.localeCompare(b.full_name, "vi");
    if (a.rate === null || b.rate === null) return a.rate === b.rate ? a.full_name.localeCompare(b.full_name, "vi") : a.rate === null ? 1 : -1;
    return (mode === "rate-asc" ? a.rate - b.rate : b.rate - a.rate) || a.full_name.localeCompare(b.full_name, "vi");
  };
}

// Màn rộng: đầu bảng dính trên cùng khi cuộn. Dùng bóng thay viền vì viền của ô dính bị trôi theo bảng.
const headCell = "bg-white pb-2 pt-2.5 text-[13px] font-medium text-muted shadow-[inset_0_-1px_0_var(--color-line)] lg:sticky lg:top-0 lg:z-[1]";
const numberCell = "py-3 pr-1 text-right tabular-nums max-lg:hidden xl:pr-5";
const numbers: { label: string; key: "assigned" | "done_on_time" | "done_late" | "missed" | "pending"; tone: string }[] = [
  { label: "Được giao", key: "assigned", tone: "" },
  { label: "Đúng hạn", key: "done_on_time", tone: "text-success" },
  { label: "Trễ", key: "done_late", tone: "text-warning-ink" },
  { label: "Bỏ lỡ", key: "missed", tone: "font-semibold text-danger" },
  { label: "Đang chờ", key: "pending", tone: "text-muted" },
];

export function ContributionBoard() {
  const supabase = getSupabaseClient();
  const { id: clubId, role, teamId } = useCurrentAdminClub();
  const isOwner = role === "owner";
  const canWrite = isOwner || role === "admin";
  const [inputs, setInputs] = useState<Range>(defaultRange);
  const [applied, setApplied] = useState<Range>(inputs);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [sort, setSort] = useState<SortMode>("rate-asc");
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [error, setError] = useState("");

  const key = `${clubId}|${applied.from}|${applied.to}|${reloadKey}`;

  useEffect(() => {
    if (!supabase || !clubId || !canWrite) return;
    let active = true;
    const iso = toIsoRange(applied);
    (async () => {
      const [rpcResult, teamResult] = await Promise.all([
        supabase.rpc("club_contribution", { p_club_id: clubId, p_from: iso.from, p_to: iso.to }),
        supabase.from("teams").select("id,name").eq("club_id", clubId),
      ]);
      if (!active) return;
      setResult({
        key: `${clubId}|${applied.from}|${applied.to}|${reloadKey}`,
        rows: (rpcResult.data ?? []) as RawRow[],
        teams: new Map((teamResult.data ?? []).map((team) => [team.id as string, team.name as string])),
        error: rpcResult.error ? friendlyError(rpcResult.error, "Không tải được bảng đóng góp. Vui lòng thử lại.") : "",
      });
    })();
    return () => { active = false; };
  }, [supabase, clubId, canWrite, applied, reloadKey]);

  // Thành viên hoặc ban đổi ở tab khác: tính lại bảng.
  useReloadOnAdminChange(() => setReloadKey((value) => value + 1));

  const loaded = result?.key === key ? result : null;
  // Ban chủ chốt chỉ xem thành viên trong ban của mình (máy chủ cũng lọc như vậy).
  const rows = useMemo(() => (loaded?.rows ?? []).filter((raw) => isOwner || (!!teamId && (raw.team_ids ?? []).includes(teamId))).map(toRow), [loaded, isOwner, teamId]);
  const flaggedCount = rows.filter((row) => row.flagged).length;
  const shown = useMemo(() => rows.filter((row) => !onlyFlagged || row.flagged).sort(compareRows(sort)), [rows, onlyFlagged, sort]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inputs.from || !inputs.to) { setError("Hãy chọn đủ ngày bắt đầu và ngày kết thúc."); return; }
    if (inputs.to < inputs.from) { setError("Ngày kết thúc phải sau hoặc cùng ngày bắt đầu."); return; }
    setError("");
    setApplied(inputs);
  }

  return <section>
    <PageHeader title="Đóng góp" description="Xem ai hoàn thành việc được giao, ai không. Bảng chỉ để tham khảo, hệ thống không tự động xử lý ai." />
    {error && <Notice tone="error">{error}</Notice>}
    {loaded?.error && <Notice tone="error">{loaded.error}</Notice>}
    {!supabase && <Notice tone="warning">Thiếu cấu hình Supabase.</Notice>}
    {canWrite && !isOwner && <Notice>{teamId ? "Bảng chỉ hiện thành viên trong ban của bạn." : "Bạn chưa thuộc ban nào nên chưa có thành viên để xem. Hãy nhờ Chủ nhiệm xếp bạn vào một ban."}</Notice>}
    {!canWrite && <Notice tone="warning">Chỉ Ban chủ nhiệm và Ban chủ chốt được xem bảng đóng góp.</Notice>}

    {canWrite && <>
      <form onSubmit={apply} className="mb-5">
        <div className="grid items-end gap-3 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap">
          <Field label="Từ ngày" className="min-w-0 sm:min-w-40"><input type="date" required suppressHydrationWarning value={inputs.from} max={inputs.to || undefined} onChange={(event) => setInputs({ ...inputs, from: event.target.value })} className={inputClass} /></Field>
          <Field label="Đến ngày" className="min-w-0 sm:min-w-40"><input type="date" required suppressHydrationWarning value={inputs.to} min={inputs.from || undefined} onChange={(event) => setInputs({ ...inputs, to: event.target.value })} className={inputClass} /></Field>
          <Button type="submit" variant="primary" className="lg:h-10!" disabled={!loaded}>{loaded ? "Xem" : "Đang tải…"}</Button>
          <Button variant="ghost" className="lg:h-10!" onClick={() => { const next = defaultRange(); setInputs(next); setApplied(next); setError(""); }}>90 ngày gần nhất</Button>
        </div>
        <p className="mt-2 text-xs text-muted">Chỉ tính các việc có hạn chót trong khoảng ngày này.</p>
      </form>

      <div className="flex flex-wrap items-end gap-x-3 border-b border-line">
        <div className="-mb-px min-w-0 flex-auto"><FilterTabs label="Lọc thành viên" value={onlyFlagged ? "flagged" : "all"} onChange={(value) => setOnlyFlagged(value === "flagged")} options={[{ value: "all", label: "Tất cả", count: loaded ? rows.length : undefined }, { value: "flagged", label: "Cần nhắc nhở", count: loaded ? flaggedCount : undefined }]} /></div>
        <div className="flex items-center gap-2 py-1.5 max-sm:w-full">
          <select aria-label="Sắp xếp" value={sort} onChange={(event) => setSort(event.target.value as SortMode)} className={`${inputClass} sm:w-auto!`}><option value="rate-asc">Tỉ lệ thấp nhất trước</option><option value="rate-desc">Tỉ lệ cao nhất trước</option><option value="name">Theo tên</option></select>
          <Button variant="ghost" size="sm" icon="refresh" aria-label="Tải lại bảng đóng góp" title="Tải lại" onClick={() => setReloadKey((value) => value + 1)} />
        </div>
      </div>
      {onlyFlagged && flaggedCount > 0 && <p className="border-b border-line py-3 text-[14px] text-muted">Sau khi trao đổi, Ban chủ chốt có thể đặt ngừng hoạt động ở mục <Link href="/manage-clubs/members" className="font-medium text-primary underline underline-offset-2">Quản lý thành viên</Link>.</p>}
      {!loaded ? <div role="status" aria-label="Đang tải bảng đóng góp" className="space-y-4 py-5">{[0, 1, 2, 3].map((item) => <div key={item} className="h-10 animate-pulse rounded-lg bg-wash" />)}</div>
        : loaded.error ? null
        : !rows.length ? <EmptyState title="Chưa có dữ liệu" description="CLB chưa có thành viên hoặc chưa có việc nào trong khoảng này." />
        : !shown.length ? <EmptyState title="Không có ai cần nhắc nhở trong khoảng này" />
        : <table aria-label="Bảng đóng góp" className="w-full table-fixed text-left">
          {/* Màn hẹp: mỗi người một dòng tên + tỉ lệ, các số nằm ngang bên dưới. */}
          <thead className="max-lg:sr-only"><tr>
            <th scope="col" className={`${headCell} pr-4`}>Thành viên</th>
            <th scope="col" className={`${headCell} pr-6 lg:w-[22%] xl:w-[27%]`}>Tỉ lệ hoàn thành</th>
            {numbers.map((column) => <th key={column.key} scope="col" className={`${headCell} whitespace-nowrap pr-1 text-right max-lg:hidden lg:w-[10.5%] xl:w-[9.5%] xl:pr-5`}>{column.label}</th>)}
          </tr></thead>
          <tbody>{shown.map((row) => <tr key={row.member_id} className="border-b border-line py-3 transition-colors duration-100 hover:bg-canvas max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_116px] max-lg:gap-x-4">
            <th scope="row" className="min-w-0 font-normal lg:py-3 lg:pr-4">
              <p className="flex flex-wrap items-center gap-x-2 font-semibold"><span className="min-w-0 break-words">{row.full_name}</span>{!row.is_active && <span className="text-xs font-normal text-muted">Ngừng hoạt động</span>}{row.flagged && <Badge tone="danger">Cần nhắc nhở</Badge>}</p>
              <p className="break-words text-[14px] text-muted">{[(row.team_ids ?? []).map((id) => loaded.teams.get(id)).filter(Boolean).join(", "), roleLabel(row.role)].filter(Boolean).join(" · ")}</p>
            </th>
            <td className="lg:py-3 lg:pr-6">{row.rate === null ? <span className="block text-[14px] text-muted max-lg:text-right">Chưa có việc tới hạn</span> : <div className="flex items-center gap-2.5 max-lg:min-h-6"><Progress value={row.rate} tone={row.flagged ? "red" : "blue"} className="flex-1" /><b className="w-11 text-right font-semibold tabular-nums">{Math.round(row.rate * 100)}%</b></div>}</td>
            <td className="col-span-full lg:hidden"><p className="mt-1 flex flex-wrap gap-x-3 text-[14px] text-muted">{numbers.map((column) => <span key={column.key} className="whitespace-nowrap">{column.label} <b className={`font-semibold tabular-nums ${row[column.key] && column.tone ? column.tone : "text-ink"}`}>{row[column.key]}</b></span>)}</p></td>
            {numbers.map((column) => <td key={column.key} className={`${numberCell} ${row[column.key] ? column.tone : "text-muted"}`}>{row[column.key]}</td>)}
          </tr>)}</tbody>
        </table>}
      <p className="mt-4 max-w-[80ch] text-xs text-muted">Tỉ lệ hoàn thành = (đúng hạn + trễ) / (được giao − đang chờ). “Bỏ lỡ” gồm việc bị đánh dấu chưa hoàn thành và việc quá hạn mà chưa xong. Nhãn “Cần nhắc nhở” hiện khi có từ 3 việc đã tới hạn trở lên và tỉ lệ dưới 50%.</p>
    </>}
  </section>;
}
