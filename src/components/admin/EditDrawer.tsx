"use client";

import { useId, type ReactNode } from "react";
import { useDialog } from "./useDialog";
import { Button } from "./ui/Button";

/** Khung sửa trượt từ bên phải: hiện ngay tại chỗ đang đứng, đóng xong danh sách vẫn nguyên vị trí cuộn. */
export function EditDrawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  // Đang mở menu phụ thì Esc chỉ đóng menu, không đóng cả khung.
  const ref = useDialog<HTMLDivElement>(() => { if (!document.querySelector(":popover-open")) onClose(); }, open);
  if (!open) return null;
  return <div role="presentation" className="fixed inset-0 z-40 flex justify-end bg-zinc-900/40">
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex h-full w-full max-w-xl flex-col bg-white shadow-xl outline-none">
      <div className="flex items-start justify-between gap-3 border-b border-zinc-100 px-4 py-3 sm:px-5">
        <h2 id={titleId} className="min-w-0 self-center break-words text-base font-semibold text-zinc-900">{title}</h2>
        <Button variant="ghost" size="sm" icon="close" aria-label="Đóng" onClick={onClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-5">{children}</div>
    </div>
  </div>;
}
