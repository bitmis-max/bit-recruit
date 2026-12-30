import Image from "next/image";
import type { ReactNode } from "react";
import { Icon } from "../admin/ui/Icon";
import { SiteLink } from "../site/SiteLink";
import "./recruit.css";

/** Đầu trang tuyển thành viên. `children` là chỗ cho đồng hồ đếm ngược. */
export function RecruitmentHero({ children }: { children: ReactNode }) {
  return (
    <header className="recruit-hero">
      <div className="recruit-hero-copy">
        <div>
          <h1 className="site-h1 site-rise"><span><span>Cơ hội tham gia BIT</span></span></h1>
          <p className="site-lead site-after">Tìm ban phù hợp và cùng chúng mình tạo nên những trải nghiệm đáng nhớ.</p>
        </div>
        <div className="recruit-hero-foot site-after">
          {children}
          <SiteLink href="/clubs" className="site-link"><Icon name="arrow-left" size={22} strokeWidth={2.6} /> Giới thiệu CLB BIT</SiteLink>
        </div>
      </div>
      <figure><Image src="/hero/5.jpg" alt="Thành viên BIT cùng trao đổi trong buổi tuyển thành viên" fill preload sizes="(max-width: 900px) 100vw, 50vw" /></figure>
    </header>
  );
}
