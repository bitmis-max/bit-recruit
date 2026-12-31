"use client";

import type { MouseEvent, ReactNode } from "react";

/** Bấm tên ban thì khối của ban đó trượt từ dưới lên, giống lúc cuộn trang (xem [data-jump] trong clubs.css). Máy tắt hiệu ứng hoặc trình duyệt cũ thì link chạy như thường. */
export function TeamJump({ children }: { children: ReactNode }) {
  const jump = (event: MouseEvent) => {
    const link = (event.target as Element).closest("a");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    event.preventDefault();
    const root = document.documentElement;
    root.dataset.jump = "";
    document.startViewTransition(() => location.assign(link.hash)).finished.finally(() => delete root.dataset.jump);
  };
  return <nav className="clubs-jump" aria-labelledby="clubs-teams-title" onClick={jump}>{children}</nav>;
}
