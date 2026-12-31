"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import type { ClubContact } from "../../lib/club-contact";
import { SiteLink } from "../site/SiteLink";

// Ba mặt của khối BIT, mỗi mặt một kênh (vị trí và màu mặt: .site-cube-* trong globals.css).
const socialLinks = [
  { name: "Facebook", url: "https://www.facebook.com/BIT.BAV", side: "top", icon: <path d="M14.2 8.2h2.6V4.1h-3.2c-3 0-4.9 1.9-4.9 5v2.3H6v4.1h2.7V24h4.4v-8.5h3.1l.7-4.1h-3.8V9.5c0-.8.4-1.3 1.1-1.3z" /> },
  { name: "Instagram", url: "https://www.instagram.com/bit.bav.official", side: "left", icon: <><rect x="2.2" y="2.2" width="19.6" height="19.6" rx="5.6" fill="none" stroke="currentColor" strokeWidth="2.4" /><circle cx="12" cy="12" r="4.6" fill="none" stroke="currentColor" strokeWidth="2.4" /><circle cx="17.5" cy="6.5" r="1.5" /></> },
  { name: "TikTok", url: "https://www.tiktok.com/@humansofbitbav", side: "right", icon: <path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" /> },
];

const pages = [
  { href: "/clubs", label: "Giới thiệu", chapter: "blue" },
  { href: "/events", label: "Sự kiện", chapter: "yellow" },
  { href: "/positions", label: "Tuyển thành viên", chapter: "red" },
];

// Các trang để làm một việc (đăng nhập, điền đơn, ghép ảnh, việc của tôi) không có chân trang.
const isTaskPage = (path: string) => ["/manage-clubs", "/login", "/me", "/frames"].some((base) => path.startsWith(base)) || path.endsWith("/apply");

/** `contact` sửa ở mục "Thông tin liên hệ" trong quản trị; dòng nào trống thì ẩn. */
export function PublicFooter({ contact }: { contact: ClubContact | null }) {
  const pathname = usePathname();
  if (isTaskPage(pathname)) return null;
  const { phone, name, address, email } = contact ?? {};

  return (
    <footer className="site-footer">
      <div className="site-footer-top">
        <div className="site-footer-club">
          <span className="site-brand-logo"><Image src="/logo.png" alt="" width={260} height={260} /></span>
          <p><b>CLB Tin học Ngân hàng BIT&nbsp;-&nbsp;BAV</b>Học viện Ngân hàng</p>
        </div>
        {(phone || address) && <section className="site-footer-contact" aria-labelledby="footer-contact-title">
          <h2 id="footer-contact-title">Contact:</h2>
          {phone && <a className="site-footer-phone" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>Hotline: <b>{phone}</b>{name && <> ({name})</>}</a>}
          {address && <p>Địa chỉ: {address}</p>}
        </section>}
        <ul className="site-footer-pages">
          {pages.map(({ href, label, chapter }) => <li key={href} data-chapter={chapter}><SiteLink href={href}>{label}</SiteLink></li>)}
        </ul>
        <section className="site-footer-social" aria-labelledby="footer-social-title">
          <h2 id="footer-social-title">Follow us:</h2>
          <ul className="site-cube">
            {socialLinks.map(({ name: social, url, side, icon }) => <li key={social}>
              <a href={url} target="_blank" rel="noreferrer" title={social} aria-label={`${social} (mở tab mới)`} className={`site-cube-face site-cube-${side}`}><span><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{icon}</svg></span></a>
            </li>)}
          </ul>
        </section>
      </div>
      {email && <a className="site-footer-mail" href={`mailto:${email}`}>Gmail: <b style={{ "--n": email.length > 18 ? email.length * 1.1 : 18 } as CSSProperties}>{email}</b></a>}
    </footer>
  );
}
