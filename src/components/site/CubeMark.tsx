// Thứ tự tô: mặt trái, mặt trên, mặt phải.
const FACES = ["M0 58 82.5 106v94L0 150z", "M86.5 0 173 50 86.5 100 0 50z", "M90.5 106 173 58v92l-82.5 50z"];

/** Khối BIT nhỏ: tô `filled` mặt (đơn ứng tuyển xong bước nào tô mặt đó). Mặc định ba màu logo; đổi bằng biến CSS --mark (chưa tô) và --mark-on (đã tô). */
export function CubeMark({ filled = 0, className = "" }: { filled?: number; className?: string }) {
  return <svg viewBox="0 0 173 200" aria-hidden="true" className={`site-mark ${className}`}>
    {FACES.map((d, index) => <path key={d} d={d} data-on={index < filled || undefined} />)}
  </svg>;
}
