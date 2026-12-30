"use client";

import Image from "next/image";
import { useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Icon } from "../admin/ui/Icon";

export type WallPhoto = { src: string; alt: string; position?: string };

/** Ảnh phóng ra từ đúng ô vừa bấm và thu về ô đó khi đóng (xem [data-zoom] trong home.css). */
function zoom(from: HTMLElement | null, change: () => HTMLElement | null) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) { change(); return; }
  const root = document.documentElement;
  let to: HTMLElement | null = null;
  if (from) from.style.viewTransitionName = "home-photo";
  root.dataset.zoom = "";
  document.startViewTransition(() => {
    if (from) from.style.viewTransitionName = "";
    to = change();
    if (to) to.style.viewTransitionName = "home-photo";
  }).finished.finally(() => {
    if (to) to.style.viewTransitionName = "";
    delete root.dataset.zoom;
  });
}

export function PhotoWall({ photos }: { photos: WallPhoto[] }) {
  const wall = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  // Ảnh nhỏ đã tải sẵn trên tường, làm nền trong lúc chờ ảnh lớn.
  const [preview, setPreview] = useState("");

  const thumb = (at: number) => wall.current?.querySelectorAll("img")[at] ?? null;
  const large = () => dialog.current?.querySelector("img") ?? null;
  const show = (at: number) => {
    const next = (at + photos.length) % photos.length;
    setPreview(thumb(next)?.currentSrc ?? "");
    setIndex(next);
  };

  function open(at: number) {
    zoom(thumb(at), () => {
      flushSync(() => { show(at); setIsOpen(true); });
      dialog.current?.showModal();
      return large();
    });
  }
  function close() {
    zoom(large(), () => {
      dialog.current?.close();
      setIsOpen(false);
      wall.current?.querySelectorAll("button")[index]?.focus();
      return thumb(index);
    });
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowRight") show(index + 1);
    if (event.key === "ArrowLeft") show(index - 1);
  }

  const photo = photos[index];
  return (
    <>
      <div className="home-wall" ref={wall}>
        {photos.map(({ src, alt, position }, at) => (
          <figure key={src} className="site-reveal">
            <button type="button" aria-haspopup="dialog" onClick={() => open(at)}>
              <Image src={src} alt={alt} fill sizes="(max-width: 900px) 100vw, 58vw" style={{ objectPosition: position }} />
            </button>
            <figcaption aria-hidden="true">{alt}</figcaption>
          </figure>
        ))}
      </div>
      <dialog ref={dialog} data-lock="" className="home-viewer site-dark" aria-label="Ảnh hoạt động của CLB" onKeyDown={onKeyDown} onCancel={(event) => { event.preventDefault(); close(); }}>
        <div className="home-viewer-photo">
          {isOpen && <Image key={photo.src} src={photo.src} alt={photo.alt} fill sizes="100vw" style={{ backgroundImage: preview ? `url("${preview}")` : undefined }} />}
        </div>
        <div className="home-viewer-bar">
          <p aria-live="polite">{photo.alt}</p>
          <button type="button" className="site-square" aria-label="Ảnh trước" onClick={() => show(index - 1)}><Icon name="arrow-left" size={24} strokeWidth={2.4} /></button>
          <button type="button" className="site-square" aria-label="Ảnh tiếp theo" onClick={() => show(index + 1)}><Icon name="arrow-right" size={24} strokeWidth={2.4} /></button>
          <button type="button" className="site-square" aria-label="Đóng" onClick={close}><Icon name="close" size={24} strokeWidth={2.4} /></button>
        </div>
      </dialog>
    </>
  );
}
