import { CubeMark } from "../components/site/CubeMark";
import { PageTransition } from "../components/site/PageTransition";
import { SiteLink } from "../components/site/SiteLink";

/** Link sai, hoặc link nộp đơn của đợt tuyển đã đóng (positions/[id]/apply gọi notFound). */
export default function NotFound() {
  return <PageTransition><main data-chapter="blue" className="site-section grid min-h-[calc(100svh-var(--nav-h))] content-center justify-items-start gap-6 bg-(--chapter)">
    <CubeMark className="w-28 [--mark:#fff]" />
    <h1 className="site-h1">Không tìm thấy trang</h1>
    <div className="flex flex-wrap gap-3"><SiteLink href="/positions" className="site-btn">Quay lại các ban đang tuyển</SiteLink><SiteLink href="/" className="site-btn site-btn-outline">Về trang chủ</SiteLink></div>
  </main></PageTransition>;
}
