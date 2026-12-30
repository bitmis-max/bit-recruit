"use client";

import type { RecipientRow } from "../../hooks/useTemplates";

const statusStyle = {
  sent: { label: "Đã gửi", tone: "text-success" },
  failed: { label: "Lỗi", tone: "text-danger" },
  pending: { label: "Chưa gửi", tone: "text-muted" },
} as const;

/** Bảng người nhận, tự cuộn trong khung riêng. Bấm một dòng để xem trước thư của người đó. Điện thoại: mỗi người một khối chữ. */
export function RecipientsTable({ rows, selectedId, onSelect }: { rows: RecipientRow[]; selectedId?: string | null; onSelect: (id: string) => void }) {
  const columns = Object.keys(rows[0] ?? {}).filter((key) => !key.startsWith("__"));
  return (
    <div className="max-h-[300px] min-w-0 overflow-auto overscroll-contain border-b border-line lg:max-h-[340px]">
      <table className="w-full text-left text-[14px] max-lg:block">
        <thead className="sticky top-0 z-[1] bg-white text-[13px] text-muted max-lg:hidden">
          <tr>
            {["Trạng thái", ...columns].map((column) => <th key={column} title={column} className="max-w-[200px] truncate whitespace-nowrap py-2 pr-4 font-medium shadow-[inset_0_-1px_0_var(--color-line)]">{column}</th>)}
          </tr>
        </thead>
        <tbody className="max-lg:block">
          {rows.map((row) => {
            const { label, tone } = statusStyle[row.__status];
            const selected = row.__id === selectedId;
            const select = () => onSelect(row.__id);
            return (
              <tr
                key={row.__id}
                tabIndex={0}
                aria-current={selected ? "true" : undefined}
                onClick={select}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); } }}
                className={`cursor-pointer border-line transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary not-first:border-t max-lg:block max-lg:py-2.5 ${selected ? "bg-primary-soft" : "hover:bg-canvas"}`}
              >
                <td className={`whitespace-nowrap py-2 pr-4 font-semibold max-lg:float-right max-lg:pl-3 max-lg:pr-2 max-lg:py-0 ${tone}`}>{label}</td>
                {columns.map((column) => <td key={column} title={row[column]} className={`max-w-[200px] truncate py-2 pr-4 max-lg:max-w-full max-lg:p-0 ${column === "email" ? "font-medium max-lg:block" : "max-lg:mr-3 max-lg:inline-block max-lg:align-top max-lg:text-muted max-lg:empty:hidden"}`}>{row[column]}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
