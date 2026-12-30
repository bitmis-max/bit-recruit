import type { ReactNode } from "react";

/** Thanh nền mực dính đáy, hiện khi đã chọn nhiều dòng. `label` là số đã chọn; nút bên trong dùng `secondary` (nút chính) và `inverse` (nút phụ). */
export function ActionBar({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="ui-bar sticky bottom-3 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-ink py-2.5 pl-[18px] pr-3 text-white">
    <p role="status" className="mr-auto font-semibold tabular-nums">{label}</p>
    {children}
  </div>;
}
