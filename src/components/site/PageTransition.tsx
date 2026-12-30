import { ViewTransition, type ReactNode } from "react";

/**
 * Bọc nội dung từng trang công khai (trong page.tsx và loading.tsx, không bọc ở layout).
 * Bấm link <SiteLink> thì trang mới quét lên theo cạnh khối logo; tải xong dữ liệu hoặc bấm nút Back thì không chạy.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return <ViewTransition enter={{ nav: "page-sweep", default: "none" }} exit={{ nav: "page-hold", default: "none" }} default="none">{children}</ViewTransition>;
}
