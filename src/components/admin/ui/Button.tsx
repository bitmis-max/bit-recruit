import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";
import { Icon, type IconName } from "./Icon";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-solid" | "inverse";
export type ButtonSize = "sm" | "md";

const base = "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition duration-150 active:scale-[.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-busy:cursor-progress";
const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white hover:bg-primary-dark",
  secondary: "border border-line-strong bg-white text-ink hover:border-[#8fa2be] hover:bg-canvas",
  ghost: "text-ink hover:bg-wash",
  danger: "text-danger hover:bg-danger-soft",
  "danger-solid": "bg-danger text-white hover:bg-danger-dark",
  // Nút phụ trên nền mực (ActionBar).
  inverse: "text-white hover:bg-white/15 focus-visible:outline-bit-yellow",
};
// Không có chữ (chỉ icon) thì nút vuông; nhớ truyền aria-label. Điện thoại: nút cao hơn để dễ chạm.
const sizes = (iconOnly: boolean): Record<ButtonSize, string> => ({
  md: iconOnly ? "size-[38px] text-sm max-lg:size-11" : "h-[38px] px-3.5 text-sm max-lg:h-11",
  sm: iconOnly ? "size-8 text-[14px] max-lg:size-11" : "h-8 px-[11px] text-[14px] max-lg:h-11",
});

type Look = { variant?: ButtonVariant; size?: ButtonSize; icon?: IconName };
const look = ({ variant = "secondary", size = "md" }: Look, iconOnly: boolean, className?: string) => [base, variants[variant], sizes(iconOnly)[size], className].filter(Boolean).join(" ");
const iconSize = (size: ButtonSize = "md") => size === "sm" ? 16 : 18;

/** `type` mặc định là "button"; nút gửi form phải ghi `type="submit"`. `loading` = vô hiệu + aria-busy (đổi chữ nút tại chỗ gọi, vd. "Đang lưu…"). */
export function Button({ variant, size, icon, loading, className, children, type = "button", disabled, ...rest }: Look & { loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={look({ variant, size }, !children && !!icon, className)} {...rest}>
    {icon && <Icon name={icon} size={iconSize(size)} />}{children}
  </button>;
}

export function ButtonLink({ variant, size, icon, className, children, ...rest }: Look & ComponentProps<typeof Link>) {
  return <Link className={look({ variant, size }, !children && !!icon, className)} {...rest}>
    {icon && <Icon name={icon} size={iconSize(size)} />}{children}
  </Link>;
}
