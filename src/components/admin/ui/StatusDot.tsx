import { statusLabel } from "../../../lib/recruitment/pipeline";

/** Màu của từng trạng thái đơn, dùng cho chấm và thanh tiến trình. */
export const statusColor: Record<string, string> = {
  submitted: "var(--color-bit-blue)", screening: "var(--color-bit-yellow)", interview: "var(--color-bit-red)",
  passed: "var(--color-success)", failed: "#9aa8bd", withdrawn: "#c3cedd",
};

/** Trạng thái đơn: chấm lục giác + chữ. */
export function StatusDot({ status, className }: { status: string; className?: string }) {
  return <span className={`inline-flex items-center gap-[7px] whitespace-nowrap ${className ?? ""}`}>
    <span aria-hidden="true" className="h-3 w-[11px] shrink-0 [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]" style={{ background: statusColor[status] ?? "var(--color-line-strong)" }} />
    {statusLabel[status] ?? status}
  </span>;
}
