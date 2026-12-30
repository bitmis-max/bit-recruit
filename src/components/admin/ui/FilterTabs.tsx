/** Hàng lọc kèm số lượng, gạch chân mục đang chọn. Màn hẹp thì cuộn ngang trong hàng, không làm tràn trang. */
export function FilterTabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; count?: number }[]; onChange: (value: T) => void }) {
  return <div role="group" aria-label={label} className="flex gap-0.5 overflow-x-auto border-b border-line [scrollbar-width:none]">
    {options.map((option) => {
      const active = option.value === value;
      return <button key={option.value} type="button" aria-pressed={active} onClick={() => onChange(option.value)} className={`inline-flex min-h-[42px] shrink-0 items-center gap-1 whitespace-nowrap px-[13px] text-sm transition-[color,box-shadow] duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary max-lg:min-h-11 ${active ? "font-bold text-ink shadow-[inset_0_-3px_0_var(--color-ink)]" : "font-medium text-muted hover:text-ink"}`}>
        {option.label}{option.count !== undefined && <span className="tabular-nums">{option.count}</span>}
      </button>;
    })}
  </div>;
}
