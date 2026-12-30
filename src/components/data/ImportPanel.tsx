"use client";

import { useCallback, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { parseFile, type ParsedData } from "../../lib/files/parse";
import type { EmailImageAsset } from "../../lib/email/template";
import { checkImageSize } from "../../hooks/useSender";
import { friendlyError } from "../../lib/ui/friendly-error";
import { Button } from "../admin/ui/Button";
import { Drawer } from "../admin/ui/Drawer";
import { Notice } from "../admin/ui/Notice";
import { ApplicationImport } from "./ApplicationImport";

export type ImportPanelProps = {
  onDataParsed: (data: ParsedData) => void;
  /** CLB đang chọn (để import đơn ứng tuyển). */
  clubId: string;
  externalError?: string | null;
  /** Đã có người nhận: thu gọn ô thả file. */
  compact: boolean;
};

async function readImageFile(file: File): Promise<EmailImageAsset> {
  const isSvg =
    file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");

  if (isSvg) {
    const svgText = await file.text();
    return {
      name: file.name,
      mimeType: file.type || "image/svg+xml",
      source: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`,
      svgText,
      isSvg: true,
    };
  }

  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không thể đọc file ảnh."));
    reader.readAsDataURL(file);
  });

  return {
    name: file.name,
    mimeType: file.type,
    source,
    isSvg: false,
  };
}

/** Nội dung bước 1 (nhập người nhận). Panel và bảng người nhận do MailMergeApp bọc. */
export function ImportPanel({ onDataParsed, clubId, externalError, compact }: ImportPanelProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [showApplications, setShowApplications] = useState(false);
  const dataInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const file = files[0];
      setError(null);
      setWarning(null);
      setFileName(file.name);
      try {
        const parsed = await parseFile(file);
        setWarning(parsed.warnings?.join(" ") ?? null);
        onDataParsed(parsed);
      } catch (err) {
        setError(friendlyError(err, "Không đọc được file. Hãy kiểm tra định dạng CSV hoặc Excel."));
      }
    },
    [onDataParsed]
  );

  const handleDownloadTemplate = () => {
    const headers = [
      "email",
      "attachment_url",
      "drive_id",
      "attachment_name",
      "name",
      "company",
    ];

    const explanations = [
      "Địa chỉ email nhận (Bắt buộc - Hệ thống xử lý tự động)",
      "URL file đính kèm công khai (Tùy chọn - Hệ thống xử lý tự động)",
      "ID file Google Drive để đính kèm (Tùy chọn - Hệ thống xử lý tự động)",
      "Tên hiển thị file đính kèm, vd: HopDong.pdf (Tùy chọn - Hệ thống xử lý tự động)",
      "Cột tự thêm tùy chỉnh - Dùng làm biến {{name}} trong thư",
      "Cột tự thêm tùy chỉnh - Dùng làm biến {{company}} trong thư",
    ];

    const data = [headers, explanations];

    const ws = XLSX.utils.aoa_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Huong dan");
    XLSX.writeFile(wb, "bit_mail_template.xlsx");
  };

  const shownError = error ?? externalError;

  return (
    <div className={compact ? "py-3" : "py-5"}>
      {shownError ? <Notice tone="error">{shownError}</Notice> : warning ? <Notice tone="warning">{warning}</Notice> : null}
      <div
        className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg border border-dashed transition-colors ${compact ? "px-3.5 py-3" : "px-4 py-5"} ${
          isDragging ? "border-primary bg-primary-soft" : "border-line-strong"
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          void handleFiles(event.dataTransfer.files);
        }}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">
            {fileName ? `Đã chọn: ${fileName}` : "Kéo thả file CSV hoặc XLSX vào đây"}
          </p>
          <p className="mt-0.5 text-xs text-muted">Tự động đọc tiêu đề cột. Cần có cột email.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            accept=".csv,.xlsx,.xls"
            ref={dataInputRef}
            onChange={(event) => { void handleFiles(event.target.files); event.target.value = ""; }}
          />
          <Button size="sm" icon="upload" onClick={() => dataInputRef.current?.click()}>Chọn file</Button>
          <Button size="sm" icon="users" aria-haspopup="dialog" onClick={() => setShowApplications(true)}>
            Import đơn ứng tuyển
          </Button>
          <Button variant="ghost" size="sm" icon="arrow-down" onClick={handleDownloadTemplate}>Mẫu Excel</Button>
        </div>
      </div>
      <Drawer open={showApplications} title="Import đơn ứng tuyển" onClose={() => setShowApplications(false)}>
        <ApplicationImport
          clubId={clubId}
          onImport={(data) => { setError(null); setWarning(null); setFileName(null); onDataParsed(data); }}
          onClose={() => setShowApplications(false)}
        />
      </Drawer>
    </div>
  );
}

/** Ảnh đính kèm (không bắt buộc) cho bước soạn thư. */
export function ImageImport({ image, onChange }: { image: EmailImageAsset | null; onChange: (image: EmailImageAsset | null) => void }) {
  const [imageError, setImageError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  async function handleImageFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setImageError(null);
    try {
      const next = await readImageFile(file);
      const tooLarge = checkImageSize(next);
      if (tooLarge) setImageError(tooLarge);
      else onChange(next);
    } catch (err) {
      setImageError(friendlyError(err, "Không đọc được file ảnh."));
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          ref={imageInputRef}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          accept="image/*,.svg"
          onChange={(event) => { void handleImageFiles(event.target.files); event.target.value = ""; }}
        />
        <Button size="sm" icon="image" onClick={() => imageInputRef.current?.click()}>Chọn ảnh đính kèm</Button>
        {image && <Button variant="ghost" size="sm" onClick={() => onChange(null)}>Bỏ chọn</Button>}
        <span className="min-w-0 basis-60 grow text-xs text-muted [overflow-wrap:anywhere]">
          {image ? `Đã chọn: ${image.name}` : "Chưa có ảnh nào được chọn."} Hỗ trợ PNG, JPG, WebP, SVG. SVG có thể dùng biến {"{"}var{"}"}.
        </span>
      </div>
      {imageError ? <Notice tone="error" className="mt-3 mb-0!">{imageError}</Notice> : null}
    </div>
  );
}
