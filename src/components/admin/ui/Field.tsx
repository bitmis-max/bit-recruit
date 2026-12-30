import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";

/** Class chung cho input/select/textarea (input một dòng cao 40px, điện thoại 46px và chữ 16px để iPhone không tự phóng to). */
export const inputClass = "w-full min-h-10 rounded-lg border border-line-strong bg-white px-[11px] py-2 text-sm text-ink outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted focus:border-primary focus:ring-3 focus:ring-bit-blue/20 disabled:bg-canvas disabled:text-muted aria-[invalid=true]:border-danger max-lg:min-h-[46px] max-lg:text-base";

/** Ô tick và nút tròn. */
export const checkClass = "size-[17px] shrink-0 accent-primary";

/** Nhãn + một ô nhập + gợi ý/lỗi. Control con tự được gắn aria-describedby và aria-invalid. */
export function Field({ label, hint, error, className, children }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; className?: string; children: ReactElement }) {
  const id = useId();
  const note = error ?? hint;
  const control = isValidElement<Record<string, unknown>>(children)
    ? cloneElement(children, { "aria-describedby": note ? id : undefined, "aria-invalid": error ? true : undefined })
    : children;
  return <div className={className}>
    <label className="block text-[14px] font-semibold text-ink"><span className="block">{label}</span><span className="mt-[5px] block font-normal">{control}</span></label>
    {note && <p id={id} role={error ? "alert" : undefined} className={`mt-1 text-xs ${error ? "font-medium text-danger" : "text-muted"}`}>{note}</p>}
  </div>;
}
