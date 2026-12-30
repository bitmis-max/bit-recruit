"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { getSupabaseClient } from "../../lib/supabase/client";
import { friendlyError } from "../../lib/ui/friendly-error";
import { notifyMembersChanged } from "./adminClient";
import { Button } from "./ui/Button";
import { Notice } from "./ui/Notice";
import { inputClass } from "./ui/Field";
import { Modal } from "./ui/Modal";
import { readApplicantFile, type ImportData } from "./recruitment/applicantImport";
import { buildMemberPayload, guessMemberMapping, mapMemberRows, memberImportMessage, memberMappingOptions, type MemberImportResult, type MemberPayloadRow } from "./memberImport";

type Props = {
  clubId: string;
  /** Tắt nút khi trang đang bận (đang tải, đang lưu...). */
  disabled?: boolean;
  onError: (message: string) => void;
  /** Gọi sau khi import xong; trang tải lại danh sách và hiện thông báo. */
  onImported: (message: string) => void | Promise<void>;
};

export function MemberImportDialog({ clubId, disabled = false, onError, onImported }: Props) {
  const supabase = getSupabaseClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const openWrap = useRef<HTMLSpanElement>(null);
  const [reading, setReading] = useState(false);
  const [running, setRunning] = useState(false);
  const [data, setData] = useState<ImportData | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importError, setImportError] = useState("");

  const payload = useMemo((): { value?: MemberPayloadRow[]; error: string } => {
    if (!data) return { error: "" };
    try { return { value: buildMemberPayload(data, mapping), error: "" }; }
    catch (e) { return { error: e instanceof Error ? e.message : "Cách ghép cột chưa hợp lệ." }; }
  }, [data, mapping]);

  const previewFields = memberMappingOptions.filter((option) => data?.headers.some((header) => mapping[header] === option.value));
  const previewRows = useMemo(() => (data ? mapMemberRows(data, mapping).slice(0, 5) : []), [data, mapping]);

  // Nút mở bị tắt trong lúc đọc file nên hộp thoại không tự nhớ được chỗ cũ: trả focus về nút bằng tay.
  function close() {
    setData(null); setImportError("");
    openWrap.current?.querySelector("button")?.focus();
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setReading(true);
    try {
      const parsed = await readApplicantFile(file);
      setMapping(guessMemberMapping(parsed.headers));
      setImportError("");
      setData(parsed);
    } catch (e) {
      onError(friendlyError(e, "Không đọc được file."));
    } finally {
      setReading(false);
      input.value = "";
    }
  }

  async function runImport() {
    if (!supabase || !payload.value) return;
    setRunning(true); setImportError("");
    const { data: result, error } = await supabase.rpc("import_members", { p_club_id: clubId, p_rows: payload.value });
    setRunning(false);
    if (error) { setImportError(friendlyError(error, "Không import được. Vui lòng kiểm tra file rồi thử lại.")); return; }
    setData(null);
    openWrap.current?.querySelector("button")?.focus();
    notifyMembersChanged();
    await onImported(memberImportMessage((result ?? {}) as MemberImportResult));
  }

  return <>
    <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" aria-label="Chọn file Excel hoặc CSV để import thành viên" tabIndex={-1} className="hidden" onChange={(event) => void chooseFile(event)} />
    <span ref={openWrap} className="contents"><Button icon="upload" loading={reading} disabled={disabled || !supabase || !clubId} onClick={() => fileInput.current?.click()}>{reading ? "Đang đọc file…" : "Import Excel"}</Button></span>
    {data && <Modal size="lg" title="Import thành viên từ file" note={`${data.rows.length} dòng, ${data.headers.length} cột`} busy={running} onClose={close} footer={<>
      <Button onClick={close} disabled={running}>Hủy</Button>
      <Button variant="primary" loading={running} disabled={!payload.value} onClick={() => void runImport()}>{running ? "Đang import…" : "Xác nhận import"}</Button>
    </>}>
      <div className="space-y-5">
        {data.sheetCount > 1 && <Notice tone="warning">Chỉ đọc sheet &ldquo;{data.sheetName}&rdquo;. {data.sheetCount - 1} sheet còn lại bị bỏ qua.</Notice>}
        <details className="text-sm text-muted">
          <summary className="cursor-pointer py-1 font-medium text-ink max-lg:py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Lưu ý trước khi import</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Vai trò và quyền không lấy từ file; cấp ở mục Nhiệm kỳ. Người thuộc Ban chủ nhiệm/Ban chủ chốt chỉ được cập nhật khi Chủ nhiệm import.</li>
            <li>Trùng Mã sinh viên (hoặc email nếu không có Mã sinh viên) với người đã có trong CLB thì cập nhật người đó. Ô trống trong file không xóa dữ liệu cũ.</li>
            <li>Tên ban phải đúng như trên web, ban chưa có thì tạo trước ở mục Ban.</li>
            <li>Số dòng được tính không kể dòng tiêu đề, tối đa 1000 dòng. Lỗi ở một dòng thì cả file không được ghi.</li>
          </ul>
        </details>
        <div>
          <p className="font-semibold">Ánh xạ cột dữ liệu</p>
          <div className="mt-1 grid grid-cols-2 gap-3 text-[13px] font-medium text-muted"><span>Cột trong file</span><span>Ghép với</span></div>
          {data.headers.map((header) => <div key={header} className="mt-2 grid grid-cols-2 items-center gap-3 border-t border-line pt-2">
            <span className="min-w-0 break-words" title={header}>{header}</span>
            <select aria-label={`Ghép cột ${header}`} disabled={running} value={mapping[header] ?? ""} onChange={(event) => setMapping({ ...mapping, [header]: event.target.value })} className={inputClass}>
              <option value="">Bỏ qua</option>
              {memberMappingOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>)}
        </div>
        {previewFields.length > 0 && <div>
          <p className="font-semibold">Xem trước {previewRows.length} dòng đầu</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <caption className="sr-only">Xem trước dữ liệu sẽ import</caption>
              <thead className="border-b border-line text-muted"><tr>{previewFields.map((field) => <th key={field.value} scope="col" className="whitespace-nowrap py-2 pr-4 text-[13px] font-medium">{field.label}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{previewRows.map((row, index) => <tr key={index}>{previewFields.map((field) => <td key={field.value} className="max-w-48 truncate py-2 pr-4" title={row[field.value] ?? undefined}>{row[field.value] ?? <span className="text-muted">—</span>}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </div>}
        {payload.error && <Notice tone="warning">{payload.error}</Notice>}
        {importError && <Notice tone="error" className="mb-0! whitespace-pre-line">{importError}</Notice>}
      </div>
    </Modal>}
  </>;
}
