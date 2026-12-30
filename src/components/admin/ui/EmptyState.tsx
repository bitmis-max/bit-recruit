import type { ReactNode } from "react";

/** Trạng thái rỗng: nói rõ đang trống gì, kèm nút làm việc đầu tiên. */
export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return <div className="py-10">
    <p className="text-[17px] font-semibold text-ink">{title}</p>
    {description && <p className="mt-1 max-w-md text-sm text-muted">{description}</p>}
    {action && <div className="mt-4 flex flex-wrap gap-2">{action}</div>}
  </div>;
}
