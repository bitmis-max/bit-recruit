import type { ReactNode } from "react";

/** Đầu trang: h1 + mô tả 1 câu + vùng hành động (xuống dòng dưới tiêu đề trên mobile). Không thêm nhãn nhỏ phía trên tiêu đề. */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return <header className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3">
    <div className="mr-auto min-w-0">
      <h1 className="break-words font-display text-[30px] font-extrabold leading-[1.1] tracking-[-.01em] text-ink lg:text-[34px]">{title}</h1>
      {description && <p className="mt-1 max-w-[70ch] break-words text-base leading-6 text-muted">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>;
}
