/** Thanh tiến độ mảnh; `value` từ 0 đến 1. Chỉ để nhìn, nhớ ghi số bằng chữ bên cạnh. */
export function Progress({ value, tone = "blue", className }: { value: number; tone?: "blue" | "red"; className?: string }) {
  return <span aria-hidden="true" className={`block h-[7px] overflow-hidden bg-line ${className ?? ""}`}>
    <span className={`block h-full origin-left transition-transform duration-500 ${tone === "red" ? "bg-bit-red" : "bg-bit-blue"}`} style={{ transform: `scaleX(${Math.max(0, Math.min(1, value || 0))})` }} />
  </span>;
}
