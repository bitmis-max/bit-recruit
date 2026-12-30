import { CubeMark } from "../site/CubeMark";
import { PageTransition } from "../site/PageTransition";

/** Hiện ngay khi bấm chuyển trang công khai, trong lúc chờ máy chủ trả nội dung. */
export function PublicLoading({ chapter }: { chapter: "blue" | "yellow" | "red" }) {
  return <PageTransition><main role="status" aria-label="Đang tải trang" data-chapter={chapter} className="site-loading"><CubeMark /></main></PageTransition>;
}
