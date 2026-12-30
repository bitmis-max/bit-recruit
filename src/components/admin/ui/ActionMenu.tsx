"use client";

import { useEffect, useId, useRef } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "./Button";
import type { IconName } from "./Icon";

export type ActionItem = { key: string; label: string; hint?: string; danger?: boolean; disabled?: boolean };

/**
 * Nút mở danh sách hành động phụ. Dùng popover có sẵn của trình duyệt: nằm trên mọi khung cuộn,
 * tự đóng khi bấm ra ngoài hoặc nhấn Esc. Hết chỗ phía dưới thì mở lên trên.
 */
export function ActionMenu({ label, items, onSelect, icon = "chevron-down", variant, size, disabled, className, "aria-label": ariaLabel }: { label?: string; items: ActionItem[]; onSelect: (key: string) => void; icon?: IconName; variant?: ButtonVariant; size?: ButtonSize; disabled?: boolean; className?: string; "aria-label"?: string }) {
  const id = useId();
  const trigger = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  function place() {
    const button = trigger.current?.getBoundingClientRect();
    const box = menu.current;
    if (!button || !box?.matches(":popover-open")) return;
    const up = button.bottom + 4 + box.offsetHeight > window.innerHeight && button.top > window.innerHeight - button.bottom;
    box.style.left = `${Math.max(8, Math.min(button.left, window.innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${up ? Math.max(8, button.top - 4 - box.offsetHeight) : button.bottom + 4}px`;
  }

  // Trang cuộn thì menu đi theo nút. Không đóng: điện thoại thường còn trượt lúc vừa chạm.
  useEffect(() => {
    const follow = (event: Event) => { if (event.target !== menu.current) place(); };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => { window.removeEventListener("scroll", follow, true); window.removeEventListener("resize", follow); };
  }, []);

  return <>
    <span ref={trigger} className="inline-flex shrink-0"><Button variant={variant} size={size} icon={icon} disabled={disabled} className={className} aria-label={ariaLabel} popoverTarget={id}>{label}</Button></span>
    <div ref={menu} id={id} popover="auto" onBeforeToggle={(event) => { if (event.newState === "open") requestAnimationFrame(place); }} className="ui-menu fixed m-0 max-h-[60vh] min-w-44 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-line bg-white p-1 text-ink shadow-[0_18px_44px_rgb(15_26_48/.16)]">
      {items.map((item) => <button key={item.key} type="button" disabled={item.disabled} onClick={() => { menu.current?.hidePopover?.(); onSelect(item.key); }} className={`block min-h-9 w-full rounded-lg px-3 py-1.5 text-left text-sm transition-colors duration-100 max-lg:min-h-11 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${item.danger ? "text-danger enabled:hover:bg-danger-soft" : "enabled:hover:bg-canvas"}`}>
        <span className="block">{item.label}</span>
        {item.hint && <span className="block text-[13px] text-muted">{item.hint}</span>}
      </button>)}
    </div>
  </>;
}
