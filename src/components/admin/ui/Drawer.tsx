"use client";

import { useId, useRef, type ReactNode } from "react";
import { useDialog } from "../useDialog";
import { Button } from "./Button";
import { useExitAnimation } from "./useExitAnimation";

/** Hàng nút ở cuối form trong ngăn kéo: luôn dính đáy. Đặt làm phần tử cuối cùng của form. */
export const drawerActions = "sticky bottom-0 -mx-4 mt-6 flex flex-wrap items-center gap-2 border-t border-line bg-white px-4 py-3.5 sm:-mx-6 sm:px-6";

/**
 * Ngăn kéo trượt từ bên phải, dùng cho mọi form thêm/sửa: đóng xong danh sách vẫn nguyên vị trí cuộn.
 * Mở ra thì focus vào `[data-autofocus]`, không có thì ô nhập đầu tiên. Esc, nút X hoặc bấm ra ngoài thì gọi `onClose`
 * (đã gõ gì thì bấm ra ngoài không đóng). Màn gọi tự hỏi lại nếu còn thay đổi chưa lưu.
 */
export function Drawer({ open, title, wide, onClose, children }: { open: boolean; title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  return open ? <DrawerBox title={title} wide={wide} onClose={onClose}>{children}</DrawerBox> : null;
}

function DrawerBox({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const overlay = useRef<HTMLDivElement>(null);
  const typed = useRef(false);
  useExitAnimation(overlay);
  // Đang mở menu phụ thì Esc chỉ đóng menu, không đóng cả ngăn kéo.
  const box = useDialog<HTMLDivElement>(() => { if (!document.querySelector(":popover-open")) onClose(); }, true, "input:not([type=hidden]):not([type=file]),textarea,select");
  return <div ref={overlay} role="presentation" className="ui-overlay fixed inset-0 z-50 flex justify-end bg-ink/40" onInput={() => { typed.current = true; }} onMouseDown={(event) => { if (event.target === event.currentTarget && !typed.current) onClose(); }}>
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`ui-drawer flex h-full w-full flex-col bg-white text-sm outline-none ${wide ? "max-w-3xl" : "max-w-xl"}`}>
      <div className="flex items-start justify-between gap-3 pb-3 pl-4 pr-3 pt-4 sm:pl-6">
        <h2 id={titleId} className="min-w-0 self-center break-words font-display text-[26px] font-extrabold leading-[1.1] text-ink">{title}</h2>
        <Button variant="ghost" icon="close" aria-label="Đóng" onClick={onClose} />
      </div>
      <div data-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1.5 sm:px-6">{children}</div>
    </div>
  </div>;
}
