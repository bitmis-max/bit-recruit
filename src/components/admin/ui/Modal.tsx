"use client";

import { useId, useRef, type ReactNode } from "react";
import { useDialog } from "../useDialog";
import { Button } from "./Button";
import { useExitAnimation } from "./useExitAnimation";

/**
 * Hộp thoại giữa màn hình (điện thoại: trượt lên từ đáy). Chỉ render khi cần mở: `{confirming && <Modal …/>}`.
 * `size="sm"` cho câu hỏi xác nhận (nút Hủy đặt `data-autofocus`); `size="lg"` cho nội dung dài, có nút đóng ở góc.
 * `busy` = đang chạy, không cho đóng.
 */
export function Modal({ title, note, size = "sm", busy, closeOnBackdrop = size === "sm", onClose, footer, children }: { title: ReactNode; note?: ReactNode; size?: "sm" | "lg"; busy?: boolean; closeOnBackdrop?: boolean; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  const titleId = useId();
  const overlay = useRef<HTMLDivElement>(null);
  const close = () => { if (!busy) onClose(); };
  useExitAnimation(overlay);
  const box = useDialog<HTMLDivElement>(close, true);
  return <div ref={overlay} role="presentation" className="ui-overlay fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center sm:p-4" onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) close(); }}>
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`ui-modal flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl bg-white outline-none sm:rounded-b-xl ${size === "sm" ? "max-w-md" : "max-w-3xl"}`}>
      <header className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="break-words text-xl font-bold leading-snug text-ink">{title}</h2>
          {note && <p className="mt-0.5 break-words text-sm text-muted">{note}</p>}
        </div>
        {size === "lg" && <Button variant="ghost" size="sm" icon="close" aria-label="Đóng cửa sổ" disabled={busy} onClick={close} />}
      </header>
      <div data-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3 text-sm text-ink sm:px-6">{children}</div>
      {footer ? <footer className="flex flex-wrap justify-end gap-2 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 sm:px-6">{footer}</footer> : <div className="h-3 shrink-0" />}
    </div>
  </div>;
}
