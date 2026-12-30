import { useEffect, useRef } from "react";

/**
 * Màn hẹp (< 1024px): chi tiết thay chỗ danh sách, nên đưa focus theo để người dùng không bị lạc.
 * Trả về ref cho khung chi tiết; dòng trong danh sách có id `${rowPrefix}-${id}`.
 */
export function useListDetailFocus(openedId: string | null, rowPrefix: string) {
  const detail = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const previous = last.current;
    last.current = openedId;
    if (window.matchMedia("(min-width: 64rem)").matches || previous === openedId) return;
    if (openedId) { window.scrollTo({ top: 0 }); detail.current?.focus({ preventScroll: true }); }
    else if (previous) document.getElementById(`${rowPrefix}-${previous}`)?.focus();
  }, [openedId, rowPrefix]);
  return detail;
}
