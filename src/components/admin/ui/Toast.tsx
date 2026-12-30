"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";
import type { NoticeTone } from "./Notice";
import { useExitAnimation } from "./useExitAnimation";

/**
 * Thông báo nổi ở đáy màn hình: hiện ở đâu cũng thấy và không đẩy nội dung
 * (nút vừa bấm vẫn nằm nguyên dưới con trỏ). `action` thường là <ToastButton>Hoàn tác</ToastButton>.
 * Lỗi ở lại tới khi đóng. Thông báo khác tự ẩn; đang rê chuột hoặc focus vào thì chưa ẩn.
 */
export function Toast({ tone = "success", action, onClose, children }: { tone?: NoticeTone; action?: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useExitAnimation(box, 180);
  useEffect(() => { close.current = onClose; });
  const delay = tone === "error" ? 0 : action ? 12000 : 6000;
  useEffect(() => {
    if (!delay) return;
    let timer = 0;
    const wait = () => { timer = window.setTimeout(() => { if (box.current?.matches(":hover, :focus-within")) wait(); else close.current(); }, delay); };
    wait();
    return () => window.clearTimeout(timer);
  }, [delay, children]);
  return <div ref={box} role={tone === "error" ? "alert" : "status"} className={`ui-toast fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-[60] flex w-max max-w-[min(calc(100vw-2rem),42rem)] -translate-x-1/2 items-center gap-3 rounded-lg py-2.5 pl-4 pr-2 text-sm font-medium text-white ${tone === "error" ? "bg-danger-dark" : "bg-ink"}`}>
    <span className="min-w-0 break-words py-1">{children}</span>
    {action}
    <button type="button" aria-label="Đóng thông báo" onClick={onClose} className="grid size-9 max-lg:size-11 shrink-0 place-items-center rounded-lg text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-bit-yellow"><Icon name="close" size={18} /></button>
  </div>;
}

/** Nút vàng trong thông báo nổi, vd. "Hoàn tác". */
export function ToastButton({ disabled, onClick, children }: { disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" disabled={disabled} onClick={onClick} className="h-9 max-lg:h-11 shrink-0 whitespace-nowrap rounded-lg bg-bit-yellow px-3.5 font-bold text-ink transition active:scale-[.97] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{children}</button>;
}
