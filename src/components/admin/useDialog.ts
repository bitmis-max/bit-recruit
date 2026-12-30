import { useEffect, useRef } from "react";

// `:disabled` tính cả ô nằm trong <fieldset disabled>.
const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';
// Các hộp đang mở, mở sau đứng cuối. Màn bị ẩn (AdminShell giữ tab cũ) có thể còn hộp mở nên chỉ tính hộp đang hiện.
const opened: HTMLElement[] = [];

/**
 * Hộp thoại dạng modal: khi mở thì đưa focus vào hộp (ưu tiên phần tử có `data-autofocus`, rồi tới `firstField`
 * nếu dùng chuột: trên điện thoại focus vào ô nhập sẽ bật bàn phím che mất form),
 * giữ Tab quay vòng trong hộp, Esc gọi `onClose`, đóng xong trả focus về chỗ cũ.
 * Gắn `ref` và `tabIndex={-1}` vào phần tử có `role="dialog"`.
 */
export function useDialog<T extends HTMLElement>(onClose: () => void, open: boolean, firstField?: string) {
  const ref = useRef<T>(null);
  const latestClose = useRef(onClose);
  useEffect(() => { latestClose.current = onClose; });

  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const field = firstField && window.matchMedia("(pointer: fine)").matches ? [...node.querySelectorAll<HTMLElement>(firstField)].find((item) => !item.matches(":disabled")) : null;
    (node.querySelector<HTMLElement>("[data-autofocus]") ?? field ?? node).focus({ preventScroll: true });
    opened.push(node);
    function onKeyDown(event: KeyboardEvent) {
      const active = document.activeElement;
      // Nút vừa bấm bị khóa lúc đang lưu thì focus rơi về body: hộp trên cùng vẫn phải nhận Esc và Tab.
      if (!node || opened.findLast((item) => item.getClientRects().length) !== node || (active !== document.body && !node.contains(active))) return;
      if (event.key === "Escape") { latestClose.current(); return; }
      if (event.key !== "Tab") return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) { event.preventDefault(); node.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (active === first || active === node || active === document.body)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || active === document.body)) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      opened.splice(opened.indexOf(node), 1);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, firstField]);

  return ref;
}
