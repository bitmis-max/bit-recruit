"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Ghi chiều cao từng khối ban vào `--h` để CSS biết khi nào dính: khối cao hơn màn hình thì cuộn tới đáy rồi mới dính, không che mất chữ. */
export function TeamStack({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver((entries) => entries.forEach(({ target }) => (target as HTMLElement).style.setProperty("--h", `${(target as HTMLElement).offsetHeight}px`)));
    box.current?.querySelectorAll(".clubs-team").forEach((team) => observer.observe(team));
    return () => observer.disconnect();
  }, [children]);
  return <div ref={box} className="clubs-teams">{children}</div>;
}
