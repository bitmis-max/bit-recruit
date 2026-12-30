"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { friendlyError } from "../../../lib/ui/friendly-error";
import { Button } from "../ui/Button";
import { Field, inputClass } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { Notice } from "../ui/Notice";
import { getSupabaseClient } from "../../../lib/supabase/client";
import { buildImportPayload, importResultMessage, mappingOptions, readApplicantFile, type ImportData, type ImportPayload, type ImportResult } from "./applicantImport";

type Props = {
  campaignId: string;
  campaignName: string;
  /** Tắt nút khi trang đang bận (đang tải, đang lưu...). */
  disabled?: boolean;
  onError: (message: string) => void;
  /** Gọi sau khi import xong; trang tải lại danh sách và hiện thông báo. */
  onImported: (message: string) => void | Promise<void>;
};

export function ApplicantImportDialog({ campaignId, campaignName, disabled = false, onError, onImported }: Props) {
  const supabase = getSupabaseClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [running, setRunning] = useState(false);
  const [data, setData] = useState<ImportData | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [formMeta, setFormMeta] = useState({ name: "", description: "" });
  const [importError, setImportError] = useState("");

  const payload = useMemo((): { value?: ImportPayload; error: string } => {
    if (!data) return { error: "" };
    try { return { value: buildImportPayload(data, mapping), error: "" }; }
    catch (e) { return { error: e instanceof Error ? e.message : "Cách ghép cột chưa hợp lệ." }; }
  }, [data, mapping]);

  function close() { setData(null); setImportError(""); }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setReading(true);
    try {
      const parsed = await readApplicantFile(file);
      setMapping(Object.fromEntries(parsed.headers.map((header) => [header, ""])));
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
    const { data: result, error } = await supabase.rpc("import_applications", {
      p_campaign_id: campaignId,
      p_form_name: formMeta.name.trim(),
      p_form_description: formMeta.description.trim(),
      p_questions: payload.value.questions,
      p_rows: payload.value.rows,
    });
    setRunning(false);
    if (error) { setImportError(friendlyError(error, "Không import được. Hãy kiểm tra file rồi thử lại.")); return; }
    setData(null); setFormMeta({ name: "", description: "" });
    await onImported(importResultMessage((result ?? {}) as ImportResult));
  }

  const mapped = data ? data.headers.filter((header) => mapping[header]) : [];
  const customCount = mapped.filter((header) => mapping[header] === "custom").length;
  const previewRows = data?.rows.slice(0, 5) ?? [];
  const summaryClass = "cursor-pointer py-1 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-lg:py-3";

  return <>
    <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" aria-label="Chọn file Excel hoặc CSV để import" tabIndex={-1} className="hidden" onChange={(event) => void chooseFile(event)} />
    <Button icon="upload" disabled={disabled || reading || !supabase || !campaignId} title={campaignId ? undefined : "Chọn đợt tuyển trước khi import"} onClick={() => fileInput.current?.click()}>{reading ? "Đang đọc file…" : "Import Excel"}</Button>
    {data && <Modal size="lg" title="Ghép cột dữ liệu từ file" note={`${data.rows.length} dòng, ${data.headers.length} cột · Đợt tuyển: ${campaignName}`} busy={running} onClose={close} footer={<>
      {/* Lỗi nằm cạnh nút, không cuộn mất. */}
      {(importError || payload.error) && <Notice tone={importError ? "error" : "warning"} className="mb-1! max-h-32 w-full overflow-y-auto">{importError || payload.error}</Notice>}
      <Button onClick={close} disabled={running}>Hủy</Button>
      <Button variant="primary" disabled={!payload.value} loading={running} onClick={() => void runImport()}>{running ? "Đang import…" : "Xác nhận import"}</Button>
    </>}>
      <div className="space-y-6">
        {data.sheetCount > 1 && <Notice tone="warning">Chỉ đọc sheet &ldquo;{data.sheetName}&rdquo;. {data.sheetCount - 1} sheet còn lại bị bỏ qua.</Notice>}
        <div>
          <h3 className="font-semibold">Chọn cột cần lấy</h3>
          <p className="mt-0.5 text-[14px] text-muted">Đã ghép {mapped.length}/{data.headers.length} cột{customCount > 0 && `, trong đó ${customCount} cột thành câu hỏi riêng`}. Cột để “Bỏ qua” sẽ không được nhập.</p>
          <ul className="mt-3 divide-y divide-line border-y border-line">{data.headers.map((header) => <li key={header} className="grid items-center gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-2">
            <span className="min-w-0 break-words line-clamp-3" title={header}>{header}</span>
            <select aria-label={`Ghép cột ${header}`} disabled={running} value={mapping[header] ?? ""} onChange={(event) => setMapping({ ...mapping, [header]: event.target.value })} className={`${inputClass} min-w-0`}>
              <option value="">Bỏ qua</option>
              {mappingOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </li>)}</ul>
        </div>
        {mapped.length > 0 && <div>
          <h3 className="font-semibold">Xem trước {previewRows.length} dòng đầu</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <caption className="sr-only">Xem trước dữ liệu sẽ import</caption>
              <thead className="border-b border-line text-muted"><tr>{mapped.map((header) => {
                const label = mapping[header] === "custom" ? header : mappingOptions.find((option) => option.value === mapping[header])?.label;
                return <th key={header} scope="col" title={label} className="max-w-48 truncate py-2 pr-4 text-[13px] font-medium">{label}</th>;
              })}</tr></thead>
              <tbody className="divide-y divide-line">{previewRows.map((row, index) => <tr key={index}>{mapped.map((header) => {
                const value = String(row[header] ?? "").trim();
                return <td key={header} title={value || undefined} className="max-w-48 truncate py-2 pr-4">{value || <span className="text-muted">—</span>}</td>;
              })}</tr>)}</tbody>
            </table>
          </div>
        </div>}
        <details>
          <summary className={summaryClass}>Đặt tên biểu mẫu (không bắt buộc)</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Field label="Tên biểu mẫu"><input type="text" className={inputClass} value={formMeta.name} onChange={(event) => setFormMeta({ ...formMeta, name: event.target.value })} placeholder="Ví dụ: Đơn nhập từ Excel Gen 17" /></Field>
            <Field label="Mô tả biểu mẫu"><input type="text" className={inputClass} value={formMeta.description} onChange={(event) => setFormMeta({ ...formMeta, description: event.target.value })} placeholder="Mô tả ngắn gọn" /></Field>
          </div>
        </details>
        <details>
          <summary className={summaryClass}>Lưu ý khi import</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            <li>Biểu mẫu chỉ được tạo cho vị trí chưa có biểu mẫu. Vị trí, ca phỏng vấn chưa tồn tại sẽ được tạo mới.</li>
            <li>Ca phỏng vấn tạo mới có giờ tạm thời; hãy sửa giờ ở màn hình Phỏng vấn.</li>
            <li>Đơn trùng email trong cùng vị trí sẽ bị bỏ qua. Dòng không có email thì không được lọc trùng.</li>
            <li>Khi đợt tuyển đang mở, không thể thêm câu hỏi mới vào biểu mẫu đã có của vị trí. Hãy đóng đợt tuyển hoặc bỏ các cột câu hỏi riêng chưa có trong biểu mẫu.</li>
            <li>Số dòng được tính không kể dòng tiêu đề.</li>
          </ul>
        </details>
      </div>
    </Modal>}
  </>;
}
