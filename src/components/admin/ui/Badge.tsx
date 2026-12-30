import type { ReactNode } from "react";

const tones = { neutral: "bg-wash text-ink", info: "bg-[#d6edfe] text-primary-dark", warning: "bg-warning text-ink", danger: "bg-danger-soft text-danger-dark", success: "bg-success-soft text-success-dark" };

/** Nhãn nhỏ cho số đếm hoặc tình trạng. Trạng thái đơn ứng tuyển thì dùng StatusDot. */
export function Badge({ tone = "neutral", className, children }: { tone?: keyof typeof tones; className?: string; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-2 py-px text-xs font-semibold tabular-nums ${tones[tone]} ${className ?? ""}`}>{children}</span>;
}
