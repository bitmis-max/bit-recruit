"use client";

import { Icon } from "../admin/ui/Icon";
import { SiteLink } from "../site/SiteLink";
import { CountdownClock, useSecondsLeft } from "./Countdown";
import type { OpenCampaignState } from "./openCampaign";
import "./strip.css";

const HEADING = <h2>Bạn đã sẵn sàng? Hẹn gặp bạn tại BIT.</h2>;
const ARROW = <Icon name="arrow-up-right" size={56} strokeWidth={2.4} strokeLinecap="butt" strokeLinejoin="miter" className="home-strip-arrow" />;

/** Dải cuối trang chủ, Giới thiệu và Sự kiện. Đang mở: đếm ngược và link sang trang tuyển. Đã đóng hoặc hết giờ: link sang Facebook. */
export function RegisterStrip({ campaign, serverNow }: { campaign: OpenCampaignState; serverNow: number }) {
  const { deadline } = campaign;
  const seconds = useSecondsLeft(deadline, serverNow);
  // Đợt đang mở nhưng không đặt hạn: vẫn cho đăng ký, chỉ không có đồng hồ.
  const isOpen = campaign.open && (deadline === null || seconds > 0);

  if (!isOpen) {
    return (
      <section className="home-strip" data-closed="">
        <div className="home-strip-top">
          <div>{HEADING}<p>{Number.isFinite(seconds) ? "Đợt tuyển này đã kết thúc." : "Hiện chưa có đợt tuyển đang mở."} Theo dõi BIT để biết đợt tuyển tiếp theo.</p></div>
          {ARROW}
        </div>
        <a className="home-strip-link" href="https://www.facebook.com/BIT.BAV" target="_blank" rel="noopener noreferrer">Theo dõi BIT trên Facebook<span className="sr-only"> (mở tab mới)</span></a>
      </section>
    );
  }
  return (
    <section className="home-strip">
      <div className="home-strip-top">
        <div>{HEADING}{deadline ? <CountdownClock seconds={seconds} /> : <p>Đợt tuyển đang mở, chưa đặt hạn đóng đơn.</p>}</div>
        {ARROW}
      </div>
      <SiteLink className="home-strip-link" href="/positions">Đăng ký ngay</SiteLink>
    </section>
  );
}

/** Chỗ giữ sẵn cho dải cuối trang trong lúc chờ biết đợt tuyển còn mở hay không. */
export function RegisterStripFallback() {
  return <section className="home-strip"><div className="home-strip-top"><div>{HEADING}</div></div></section>;
}
