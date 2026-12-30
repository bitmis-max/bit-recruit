"use client";

import { useSyncExternalStore } from "react";
import "./countdown.css";

const subscribe = (tick: () => void) => {
  const timer = setInterval(tick, 500);
  return () => clearInterval(timer);
};
const clientSecond = () => Math.floor(Date.now() / 1000);

/** Số giây còn lại đến `deadline`. Lúc hydrate dùng giờ máy chủ (`serverNow`, mili giây) nên HTML hai bên khớp nhau. NaN nếu deadline sai dạng. */
export function useSecondsLeft(deadline: string | null, serverNow: number) {
  const now = useSyncExternalStore(subscribe, clientSecond, () => Math.floor(serverNow / 1000));
  return deadline ? Math.ceil(Date.parse(deadline) / 1000) - now : Number.NaN;
}

/** Bốn số Ngày, Giờ, Phút, Giây. role="timer" nên trình đọc màn hình không đọc lại mỗi giây. */
export function CountdownClock({ seconds }: { seconds: number }) {
  const parts = [
    ["Ngày", Math.floor(seconds / 86400)],
    ["Giờ", Math.floor(seconds / 3600) % 24],
    ["Phút", Math.floor(seconds / 60) % 60],
    ["Giây", seconds % 60],
  ] as const;
  return (
    <div className="home-clock" role="timer" aria-label="Đếm ngược đến khi kết thúc đợt tuyển">
      {parts.map(([label, value]) => <div key={label}><b>{String(value).padStart(2, "0")}</b> <span>{label}</span></div>)}
    </div>
  );
}

/** Đồng hồ ở đầu trang tuyển thành viên. */
export function DeadlineClock({ deadline, serverNow }: { deadline: string; serverNow: number }) {
  const seconds = useSecondsLeft(deadline, serverNow);
  return seconds > 0 ? <CountdownClock seconds={seconds} /> : <p className="font-semibold">Đợt tuyển này đã kết thúc.</p>;
}
