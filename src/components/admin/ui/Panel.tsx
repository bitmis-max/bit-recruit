import type { ReactNode } from "react";

/**
 * Một mục của trang: tiêu đề + đường kẻ mảnh, không viền, không nền (trang đã là khung trắng).
 * `padded={false}` khi bên trong là danh sách/bảng tự có đường kẻ. Hàng bên trong thẳng lề với tiêu đề, không đệm ngang.
 */
export function Panel({ title, actions, padded = true, className, children }: { title?: ReactNode; actions?: ReactNode; padded?: boolean; className?: string; children: ReactNode }) {
  return <section className={`min-w-0 ${className ?? ""}`}>
    {(title || actions) && <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line pb-2">
      <h2 className="min-w-0 break-words text-[17px] font-bold leading-snug text-ink">{title}</h2>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>}
    <div className={padded ? "py-5" : ""}>{children}</div>
  </section>;
}
