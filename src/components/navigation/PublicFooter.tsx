"use client";

import { usePathname } from "next/navigation";
import { SiteLink } from "../site/SiteLink";

const socialLinks = [
  { name: "Facebook", url: "https://www.facebook.com/BIT.BAV" },
  { name: "Instagram", url: "https://www.instagram.com/bit.bav.official" },
  { name: "TikTok", url: "https://www.tiktok.com/@humansofbitbav" },
];

// Các trang để làm một việc (đăng nhập, điền đơn, ghép ảnh, việc của tôi) không có chân trang.
const isTaskPage = (path: string) => ["/manage-clubs", "/login", "/me", "/frames"].some((base) => path.startsWith(base)) || path.endsWith("/apply");

export function PublicFooter() {
  const pathname = usePathname();
  if (isTaskPage(pathname)) return null;

  return (
    <footer className="site-footer">
      <div className="site-footer-top">
        <p><b>CLB Tin học Ngân hàng BIT - BAV</b><br />Học viện Ngân hàng</p>
        <section aria-labelledby="footer-contact-title">
          <h2 id="footer-contact-title">Contact:</h2>
          <ul>
            <li>Địa chỉ: Số 12 Phố Chùa Bộc, Quang Trung, Đống Đa, Hà Nội</li>
            <li><a href="tel:0325302188">Hotline: 0325302188 (Miss.Nhu)</a></li>
          </ul>
        </section>
        <section aria-labelledby="footer-social-title">
          <h2 id="footer-social-title">Follow us:</h2>
          <ul>{socialLinks.map((social) => <li key={social.name}><a href={social.url} target="_blank" rel="noreferrer">{social.name}</a></li>)}</ul>
        </section>
        <ul>
          <li><SiteLink href="/clubs">Giới thiệu</SiteLink></li>
          <li><SiteLink href="/events">Sự kiện</SiteLink></li>
          <li><SiteLink href="/positions">Tuyển thành viên</SiteLink></li>
        </ul>
      </div>
      <a className="site-footer-mail" href="mailto:bit.mis@bav.edu.vn">Gmail: <b>bit.mis@bav.edu.vn</b></a>
    </footer>
  );
}
