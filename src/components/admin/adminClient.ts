import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ParsedData } from "../../lib/files/parse";
import { friendlyError } from "../../lib/ui/friendly-error";

// Các tab quản trị được giữ mounted (AdminShell), nên dữ liệu ở tab khác dễ cũ.
// Màn nào đổi ban/thành viên thì phát sự kiện; màn nào hiển thị chúng thì nghe để tải lại.
export const TEAMS_CHANGED = "bit:teams-changed";
export const MEMBERS_CHANGED = "bit:members-changed";

/** Trạng thái đơn đổi: menu cập nhật số đơn mới, màn Phỏng vấn cập nhật danh sách ứng viên. */
export const APPLICATIONS_CHANGED = "bit:applications-changed";
/** Việc được giao, đổi hạn, đóng hoặc xóa: menu cập nhật số việc quá hạn. */
export const TASKS_CHANGED = "bit:tasks-changed";

// Danh sách người nhận chuyển từ màn khác sang Gửi mail. Chỉ nằm trong bộ nhớ, không ghi vào trình duyệt (dữ liệu cá nhân).
export const MAIL_RECIPIENTS_READY = "bit:mail-recipients";
let pendingRecipients: { clubId: string; data: ParsedData } | null = null;

export function sendToMail(clubId: string, data: ParsedData) {
  pendingRecipients = { clubId, data };
  window.dispatchEvent(new Event(MAIL_RECIPIENTS_READY));
}
/** Lấy danh sách đang chờ (một lần duy nhất). Khác CLB thì bỏ. */
export function takeMailRecipients(clubId: string): ParsedData | null {
  const pending = pendingRecipients;
  pendingRecipients = null;
  return pending?.clubId === clubId ? pending.data : null;
}

export function notifyMembersChanged() {
  window.dispatchEvent(new Event(MEMBERS_CHANGED));
}

/** Gọi `reload` mỗi khi ban hoặc thành viên đổi ở màn khác. Gỡ listener khi unmount. */
export function useReloadOnAdminChange(reload: () => void) {
  const latest = useRef(reload);
  useEffect(() => { latest.current = reload; });
  useEffect(() => {
    const handler = () => latest.current();
    window.addEventListener(TEAMS_CHANGED, handler);
    window.addEventListener(MEMBERS_CHANGED, handler);
    return () => {
      window.removeEventListener(TEAMS_CHANGED, handler);
      window.removeEventListener(MEMBERS_CHANGED, handler);
    };
  }, []);
}

/**
 * Đường dẫn kèm yêu cầu, vd. `/manage-clubs/members?mo=<id>` (ô Tìm nhanh, trang Tổng quan): khi màn `path` đang mở
 * và `data` đã tải thì gọi `apply(params)`. Trả `true` là đã làm xong, tham số được xóa khỏi địa chỉ;
 * trả `false` (vd. chưa thấy dòng cần mở) thì thử lại khi `data` đổi.
 */
export function useLinkParams(path: string, data: unknown, apply: (params: URLSearchParams) => boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const latest = useRef(apply);
  useEffect(() => { latest.current = apply; });
  useEffect(() => {
    if (query && data && pathname === path && latest.current(new URLSearchParams(query))) router.replace(path, { scroll: false });
  }, [query, data, pathname, path, router]);
}

/** Gọi API JSON mà không ném lỗi: phản hồi không phải JSON hoặc mất mạng vẫn trả `error` tiếng Việt. */
export async function requestJson<T extends object>(url: string, init: RequestInit | undefined, fallbackError: string): Promise<{ ok: boolean; status: number; error: string; data: Partial<T> }> {
  try {
    const response = await fetch(url, init);
    const body = (await response.json().catch(() => ({}))) as Partial<T> & { error?: unknown };
    const message = typeof body.error === "string" && body.error ? body.error : "";
    const ok = response.ok && !message;
    return { ok, status: response.status, error: ok ? "" : message || fallbackError, data: body };
  } catch (error) {
    return { ok: false, status: 0, error: friendlyError(error, fallbackError), data: {} };
  }
}

/** Ghi cookie CLB đang chọn cho khu quản trị; thêm `Secure` khi trang chạy https. */
export function setAdminClubCookie(clubId: string) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `admin_club=${encodeURIComponent(clubId)}; Path=/manage-clubs; SameSite=Lax; Max-Age=2592000${secure}`;
}
