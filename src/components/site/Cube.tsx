import Image, { type StaticImageData } from "next/image";
import { SiteLink } from "./SiteLink";

export type CubeFace = { src: string | StaticImageData; alt?: string; position?: string; href?: string; label?: string };

/** Khối BIT ba mặt, mỗi mặt một ảnh thật. Mặt có `href` + `label` thì là link: rê chuột hoặc focus thì hiện tên. */
export function Cube({ top, left, right, sizes = "(max-width: 900px) 90vw, 40vw", className = "" }: { top: CubeFace; left: CubeFace; right: CubeFace; sizes?: string; className?: string }) {
  const face = (side: "top" | "left" | "right", { src, alt = "", position, href, label }: CubeFace) => {
    const inner = <span>
      <Image src={src} alt={alt} fill sizes={sizes} preload style={{ objectPosition: position }} />
      {label && <b><i>{label}</i></b>}
    </span>;
    const cls = `site-cube-face site-cube-${side}`;
    return href ? <SiteLink href={href} className={cls}>{inner}</SiteLink> : <div className={cls}>{inner}</div>;
  };
  return <div className={`site-cube ${className}`}>{face("top", top)}{face("left", left)}{face("right", right)}</div>;
}
