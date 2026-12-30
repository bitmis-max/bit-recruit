import type { Metadata } from "next";
import { FrameMaker } from "../../../components/frames/FrameMaker";
import { PageTransition } from "../../../components/site/PageTransition";

export const metadata: Metadata = {
  title: "Tạo avatar có khung | BIT",
  description: "Ghép ảnh của bạn với khung avatar của CLB BIT ngay trên trình duyệt. Ảnh không được tải lên đâu.",
};

export default async function FramePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PageTransition><main data-chapter="yellow" className="frame"><FrameMaker frameId={id} /></main></PageTransition>;
}
