"use client";

import type { RecipientRow } from "../../hooks/useTemplates";
import type { EmailImageAsset } from "../../lib/email/template";
import { Panel } from "../admin/ui/Panel";

export type PreviewPanelProps = {
  html: string;
  subject: string;
  recipient?: RecipientRow | null;
  importedImage?: EmailImageAsset | null;
};

function buildPreviewDocument(html: string) {
  const body = html.trim() ? html : "<p>Chưa có nội dung.</p>";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src * data:; style-src 'unsafe-inline'"><style>body{margin:0;padding:14px 18px;font:15px/1.6 system-ui,sans-serif;color:#0f1a30;background:#fff;overflow-wrap:anywhere}body>:first-child{margin-top:0}img{max-width:100%;height:auto}</style></head><body>${body}</body></html>`;
}

/** Bước 3: xem trước thư đã điền biến cho người nhận đang chọn. Trên màn rộng, khung thư co giãn theo chiều cao cột. */
export function PreviewPanel({ html, subject, recipient, importedImage }: PreviewPanelProps) {
  return (
    <Panel title="3. Xem trước" className="lg:flex lg:min-h-[260px] lg:flex-col lg:[&>div:last-child]:flex lg:[&>div:last-child]:min-h-0 lg:[&>div:last-child]:flex-col">
      <div className="flex flex-col overflow-hidden rounded-lg border border-line lg:h-[460px] lg:min-h-0">
        <div className="border-b border-line px-[18px] py-3.5 [overflow-wrap:anywhere]">
          <p className="text-[14px] text-muted">{recipient?.email ? `Người nhận: ${recipient.email}` : "Chọn dòng dữ liệu để preview."}</p>
          <p className="mt-0.5 max-h-24 overflow-y-auto text-[17px] font-bold leading-snug"><span className="sr-only">Tiêu đề: </span>{subject || "(Chưa có tiêu đề)"}</p>
          {importedImage ? (
            <p className="mt-1.5 text-xs text-muted">
              Ảnh sẽ được đính kèm trong email: <span className="font-semibold text-ink">{importedImage.name}</span>
              {importedImage.isSvg ? " (SVG)" : null}
            </p>
          ) : null}
        </div>
        {/* sandbox="" = không chạy script, không gửi form; CSP chặn mọi thứ ngoài ảnh và style. */}
        <iframe title="Xem trước nội dung thư" sandbox="" srcDoc={buildPreviewDocument(html)} className="h-80 w-full bg-white lg:h-auto lg:min-h-0 lg:flex-1" />
      </div>
    </Panel>
  );
}
