import type { ReactNode } from "react";

const tones = { neutral: "bg-zinc-100 text-zinc-700", warning: "bg-amber-100 text-amber-900", danger: "bg-rose-100 text-rose-800", success: "bg-emerald-50 text-emerald-800" };

/** Nhãn nhỏ cho số đếm hoặc trạng thái. */
export function Badge({ tone = "neutral", className, children }: { tone?: keyof typeof tones; className?: string; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${tones[tone]} ${className ?? ""}`}>{children}</span>;
}
