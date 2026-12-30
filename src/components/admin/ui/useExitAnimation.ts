import { useLayoutEffect, type RefObject } from "react";

/**
 * Hiệu ứng lúc đóng cho ngăn kéo, hộp thoại, thông báo. React gỡ phần tử ngay khi đóng, nên ta để lại một bản sao
 * không bấm được (`data-closing`, CSS chạy ngược chuyển động mở) rồi tự xóa.
 */
export function useExitAnimation(ref: RefObject<HTMLElement | null>, duration = 200) {
  useLayoutEffect(() => {
    const node = ref.current;
    const openedAt = performance.now();
    return () => {
      // Ở chế độ dev, React gọi dọn dẹp ngay sau khi mở; lúc đó chưa phải là đóng.
      if (!node?.isConnected || performance.now() - openedAt < 50 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const ghost = node.cloneNode(true) as HTMLElement;
      ghost.dataset.closing = "";
      ghost.inert = true;
      document.body.append(ghost);
      const [from, to] = [node, ghost].map((root) => root.querySelector("[data-scroll]"));
      if (from && to) to.scrollTop = from.scrollTop;
      window.setTimeout(() => ghost.remove(), duration);
    };
  }, [ref, duration]);
}
