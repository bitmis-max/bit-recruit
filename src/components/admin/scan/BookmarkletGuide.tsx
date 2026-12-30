"use client";

import { useEffect, useRef, useState } from "react";
import { buildBookmarklet } from "../../../lib/facebook/bookmarklet";
import { Button } from "../ui/Button";
import { inputClass } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Notice } from "../ui/Notice";

/** Cài dấu trang "Quét Facebook BIT": làm một lần trên mỗi trình duyệt. */
export function BookmarkletGuide() {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  useEffect(() => {
    // React chặn href "javascript:" trong JSX nên đặt bằng DOM sau khi mount.
    const bookmarklet = buildBookmarklet(window.location.origin);
    linkRef.current?.setAttribute("href", bookmarklet);
    if (codeRef.current) codeRef.current.value = bookmarklet;
  }, []);

  async function copy() {
    setCopyError("");
    try {
      await navigator.clipboard.writeText(buildBookmarklet(window.location.origin));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError("Không sao chép được tự động. Hãy mở ô “Xem mã” bên dưới, chọn hết và sao chép.");
    }
  }

  return <div className="text-sm text-ink">
    <p>Nhấn Ctrl + Shift + B để hiện thanh dấu trang (Chrome, Edge), rồi kéo nút này lên thanh đó.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <a ref={linkRef} draggable onClick={(event) => event.preventDefault()} aria-label="Quét Facebook BIT: kéo nút này lên thanh dấu trang, không bấm tại đây" title="Kéo nút này lên thanh dấu trang" className="inline-flex h-[38px] cursor-grab items-center gap-1.5 whitespace-nowrap rounded-lg border border-dashed border-primary bg-white px-3.5 text-sm font-semibold text-primary transition-colors hover:bg-primary-soft active:cursor-grabbing max-lg:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><Icon name="grip" />Quét Facebook BIT</a>
      <Button variant="ghost" icon={copied ? "check" : undefined} onClick={() => void copy()}>{copied ? "Đã sao chép" : "Không kéo được? Sao chép mã"}</Button>
    </div>
    {copyError && <Notice tone="error" className="mt-3 mb-0!">{copyError}</Notice>}
    <details className="mt-3"><summary className="inline-flex cursor-pointer items-center rounded text-[14px] font-semibold text-primary hover:text-primary-dark max-lg:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">Xem mã</summary><p className="mt-1 text-[14px] text-muted">Tạo một dấu trang mới rồi dán mã này vào ô địa chỉ (URL).</p><textarea ref={codeRef} readOnly rows={4} aria-label="Mã bookmarklet" onFocus={(event) => event.currentTarget.select()} className={`${inputClass} mt-2 break-all bg-canvas font-mono text-xs`} /></details>
  </div>;
}
