"use client";

import { useId } from "react";

export type SegmentOption<T extends string> = { value: T; label: string; tone?: "good" | "bad" };
const checked = { ink: "peer-checked:bg-ink", good: "peer-checked:bg-success", bad: "peer-checked:bg-danger" };

/** Chọn một trong vài lựa chọn ngắn mà không phải mở danh sách. Bên trong là nhóm radio nên dùng được bằng phím mũi tên. */
export function Segmented<T extends string>({ label, value, options, onChange, disabled, className }: { label: string; value: T; options: SegmentOption<T>[]; onChange: (value: T) => void; disabled?: boolean; className?: string }) {
  const name = useId();
  return <span role="radiogroup" aria-label={label} className={`inline-flex max-w-full overflow-x-auto rounded-lg border border-line-strong bg-white ${disabled ? "opacity-50" : ""} ${className ?? ""}`}>
    {options.map((option) => <label key={option.value} className="relative shrink-0 border-line not-first:border-l">
      <input type="radio" name={name} className="peer absolute inset-0 opacity-0" checked={option.value === value} disabled={disabled} onChange={() => onChange(option.value)} />
      <span className={`block px-3 py-[5px] text-[14px] font-semibold transition-colors peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:-outline-offset-3 peer-focus-visible:outline-primary peer-enabled:hover:not-peer-checked:bg-canvas max-lg:py-2.5 ${checked[option.tone ?? "ink"]}`}>{option.label}</span>
    </label>)}
  </span>;
}
