// Gộp các lần quét cùng một bài và gợi ý thành viên trùng tên. Chỉ có hàm thuần để test được.
import { postIdentity } from "./post-match.ts";
import type { ScanItem, ScanPayload } from "./bookmarklet.ts";

/** Cùng một bài theo id bài. Không thấy id (vd. đang ở trang chủ Facebook) thì không đoán. */
export function sameScanPost(a: string, b: string): boolean {
  const left = postIdentity(a)?.id;
  return !!left && left === postIdentity(b)?.id;
}

/** Có thể cùng bài: ít nhất một bên không rõ id. Hai id khác nhau chắc chắn là hai bài, không được gộp. */
export function maybeSamePost(a: string, b: string): boolean {
  return !postIdentity(a)?.id || !postIdentity(b)?.id;
}

/** Hợp hai lần quét (vd. cảm xúc rồi bình luận): mỗi người một dòng, giữ tên và ảnh đọc được. */
export function mergeScans(previous: ScanPayload, next: ScanPayload): ScanPayload {
  const byKey = new Map<string, ScanItem>(previous.items.map((item) => [item.key, item]));
  for (const item of next.items) {
    const old = byKey.get(item.key);
    byKey.set(item.key, old ? { key: item.key, name: item.name || old.name, sig: item.sig ?? old.sig } : item);
  }
  // Lần sau không rõ bài (vd. quét từ trang chủ) thì giữ địa chỉ có id bài của lần trước.
  const source = !postIdentity(next.source)?.id && postIdentity(previous.source)?.id ? previous.source : next.source;
  return { source, scannedAt: next.scannedAt, items: [...byKey.values()] };
}

/** Bỏ dấu, hoa thường và thứ tự từ: "Minh Anh Nguyen" khớp "Nguyễn Minh Anh". */
function nameKey(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/đ/g, "d").split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(" ");
}

/**
 * Tài khoản lạ trùng tên với đúng một thành viên chưa thấy (fb_key → id thành viên).
 * Trùng nhiều hơn một ở bất kỳ phía nào, hoặc tên chỉ có một từ, thì không gợi ý.
 */
export function suggestMembers(strangers: { key: string; name: string }[], missing: { id: string; full_name: string }[]): Map<string, string> {
  const group = <T,>(rows: T[], name: (row: T) => string) => {
    const map = new Map<string, T[]>();
    for (const row of rows) { const key = nameKey(name(row)); map.set(key, [...(map.get(key) ?? []), row]); }
    return map;
  };
  const accounts = group(strangers, (row) => row.name);
  const result = new Map<string, string>();
  for (const [key, members] of group(missing, (row) => row.full_name)) {
    const found = accounts.get(key);
    if (key.includes(" ") && members.length === 1 && found?.length === 1) result.set(found[0].key, members[0].id);
  }
  return result;
}
