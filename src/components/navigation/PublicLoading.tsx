// Hiện ngay khi bấm chuyển trang công khai, trong lúc chờ máy chủ trả nội dung.
export function PublicLoading() {
  return <main>
    <div className="recruitment-hero" aria-hidden="true" />
    <div role="status" aria-label="Đang tải trang" className="recruitment-content motion-safe:animate-pulse">
      <div className="h-8 w-56 max-w-full rounded-lg bg-slate-200" />
      <div className="mt-6 h-64 rounded-2xl bg-slate-100" />
    </div>
  </main>;
}
