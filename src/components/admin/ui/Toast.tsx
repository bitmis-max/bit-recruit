"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./Button";
import { Notice, type NoticeTone } from "./Notice";

/**
 * Thông báo nổi, dùng cho màn thao tác liên tục: hiện ở đâu cũng thấy và không đẩy nội dung
 * (nút vừa bấm vẫn nằm nguyên dưới con trỏ). Desktop nằm góc dưới bên trái, điện thoại nằm trên.
 * Lỗi ở lại tới khi đóng. Thông báo khác tự ẩn; đang rê chuột hoặc focus vào thì chưa ẩn.
 */
export function Toast({ tone = "success", action, onClose, children }: { tone?: NoticeTone; action?: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  const delay = tone === "error" ? 0 : action ? 12000 : 6000;
  useEffect(() => {
    if (!delay) return;
    let timer = 0;
    const wait = () => { timer = window.setTimeout(() => { if (box.current?.matches(":hover, :focus-within")) wait(); else close.current(); }, delay); };
    wait();
    return () => window.clearTimeout(timer);
  }, [delay, children]);
  return <div ref={box} className="fixed inset-x-3 top-16 z-20 md:inset-x-auto md:bottom-5 md:left-64 md:top-auto md:w-96">
    <Notice tone={tone} className="mb-0! shadow-lg" action={<span className="flex items-center gap-1">{action}<Button variant="ghost" size="sm" icon="close" aria-label="Đóng thông báo" onClick={onClose} /></span>}>{children}</Notice>
  </div>;
}
