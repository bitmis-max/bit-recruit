"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { StoredImage } from "../site/StoredImage";

export type ClubEvent = {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
};

function EventPhoto({ event, alt, sizes, ...rest }: { event: ClubEvent; alt: string; sizes: string; loading?: "eager" | "lazy"; "data-on"?: boolean }) {
  return event.image_url
    ? <StoredImage src={event.image_url} alt={alt} fill sizes={sizes} {...rest} />
    : <Image src="/hero/4.png" alt={alt} fill sizes={sizes} {...rest} />;
}

/** Cuộn tới sự kiện nào thì mô tả và ảnh của sự kiện đó hiện ra. Điện thoại: ảnh nằm ngay dưới tên, mọi sự kiện đều mở sẵn. */
export function EventsList({ events }: { events: ClubEvent[] }) {
  const [active, setActive] = useState(0);
  const [wide, setWide] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const items = [...(list.current?.children ?? [])];
    // Vùng xét là một đường ngang giữa màn hình (thấp hơn một chút vì có thanh trên): mục nào chạm đường này là mục đang xem.
    const observer = new IntersectionObserver((entries) => {
      const current = entries.find((entry) => entry.isIntersecting);
      if (current) setActive(items.indexOf(current.target));
      setWide(window.innerWidth > 900);
    }, { rootMargin: "-55% 0px -45% 0px" });
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [events]);

  return (
    <section className="events-list" aria-label="Danh sách sự kiện">
      <ul ref={list}>
        {events.map((event, index) => (
          <li key={event.id} data-on={index === active || undefined}>
            <h2>{event.title}</h2>
            <div className="events-photo-inline site-reveal"><EventPhoto event={event} alt="" sizes="100vw" /></div>
            <p>{event.description || "Thông tin về sự kiện sẽ được cập nhật."}</p>
          </li>
        ))}
      </ul>
      {/* Ảnh xếp chồng: ảnh sau cuộn lên phủ ảnh trước, kéo ngược lại thì rút xuống. Ảnh đang bị cắt thì trình duyệt không tự tải, nên tải trước hai ảnh kế (điện thoại không dùng cột này). */}
      <div className="events-photo">
        <div>{events.map((event, index) => <EventPhoto key={event.id} event={event} alt={index === active ? event.title : ""} sizes="50vw" loading={wide && index <= active + 2 ? "eager" : "lazy"} data-on={index <= active || undefined} />)}</div>
      </div>
    </section>
  );
}
