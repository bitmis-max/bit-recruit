import type { ReactNode } from "react";

export type NoticeTone = "error" | "success" | "warning" | "info";
const tones: Record<NoticeTone, { box: string; role: "alert" | "status" }> = {
  error: { box: "bg-danger-soft text-danger-dark", role: "alert" },
  success: { box: "bg-success-soft text-success-dark", role: "status" },
  warning: { box: "bg-warning-soft text-ink", role: "status" },
  info: { box: "bg-canvas text-ink", role: "status" },
};

/** Thông báo ngắn nằm trong trang. `action` (tùy chọn) là nút nằm bên phải. Có sẵn margin dưới mb-5. */
export function Notice({ tone = "info", action, className, children }: { tone?: NoticeTone; action?: ReactNode; className?: string; children: ReactNode }) {
  const { box, role } = tones[tone];
  return <div role={role} className={`mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-lg px-4 py-3 text-sm ${box} ${className ?? ""}`}>
    {/* basis-56: chữ giữ tối thiểu ~14rem, màn hẹp thì nút action xuống dòng thay vì bóp chữ thành một cột. */}
    <div className="min-w-0 flex-1 basis-56">{children}</div>
    {action}
  </div>;
}
