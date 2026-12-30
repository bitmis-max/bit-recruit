/** Hàng nút lọc kèm số lượng. Màn hẹp thì cuộn ngang trong hàng, không làm tràn trang. */
export function FilterTabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; count?: number }[]; onChange: (value: T) => void }) {
  return <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto p-2">
    {options.map((option) => {
      const active = option.value === value;
      return <button key={option.value} type="button" aria-pressed={active} onClick={() => onChange(option.value)} className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 md:h-8 ${active ? "bg-emerald-50 text-emerald-800" : "text-zinc-700 hover:bg-zinc-100"}`}>
        {option.label}{option.count !== undefined && <span className={`font-medium tabular-nums ${active ? "text-emerald-800" : "text-zinc-500"}`}>{option.count}</span>}
      </button>;
    })}
  </div>;
}
