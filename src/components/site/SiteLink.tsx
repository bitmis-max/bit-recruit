import Link from "next/link";
import type { ComponentProps } from "react";

export const NAV_TRANSITION = ["nav"];

/** Link giữa các trang công khai, có hiệu ứng chuyển trang (xem PageTransition). Link ra ngoài hoặc vào khu quản trị thì dùng <a>/<Link> thường. */
export function SiteLink(props: ComponentProps<typeof Link>) {
  return <Link transitionTypes={NAV_TRANSITION} {...props} />;
}
