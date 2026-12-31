export type ClubContact = { phone: string | null; name: string | null; address: string | null; email: string | null };

/** Nhãn bộ nhớ đệm: API lưu xong thì xóa nhãn này để chân trang lấy bản mới. */
export const CLUB_CONTACT_TAG = "club-contact";

/** Kiểm tra thông tin gửi lên. Ô để trống thành null (chân trang ẩn dòng đó). Giới hạn khớp với ràng buộc trong DB (20261231100000_club_contact.sql). */
export function parseClubContact(body: Record<string, unknown>): { data: ClubContact } | { error: string } {
  const text = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "") || null;
  const data = { phone: text(body.phone), name: text(body.name), address: text(body.address), email: text(body.email) };
  if (data.phone && (!/^[0-9+(). -]{8,20}$/.test(data.phone) || data.phone.replace(/\D/g, "").length < 8)) return { error: "Hotline chỉ gồm số, dài 8 đến 20 ký tự. Ví dụ: 0325302188." };
  if (data.name && data.name.length > 60) return { error: "Tên người phụ trách tối đa 60 ký tự." };
  if (data.address && data.address.length > 200) return { error: "Địa chỉ tối đa 200 ký tự." };
  if (data.email && (data.email.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email))) return { error: "Email chưa đúng dạng. Ví dụ: bit.mis@bav.edu.vn." };
  return { data };
}

/**
 * Thông tin liên hệ của CLB tạo đầu tiên (CLB các trang công khai hiển thị), dùng ở layout gốc.
 * Không đọc cookie để trang tĩnh vẫn tĩnh. Kết quả được nhớ một giờ; lỗi thì trả null, chân trang ẩn phần liên hệ thay vì hiện số cũ.
 */
export async function getClubContact(): Promise<ClubContact | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const response = await fetch(`${url}/rest/v1/clubs?select=phone:contact_phone,name:contact_name,address:contact_address,email:contact_email&order=created_at.asc&limit=1`, {
      headers: { apikey: key }, signal: AbortSignal.timeout(4000), next: { revalidate: 3600, tags: [CLUB_CONTACT_TAG] },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return ((await response.json()) as ClubContact[])[0] ?? null;
  } catch (error) {
    console.error("Could not load club contact", error instanceof Error ? error.message : "");
    return null;
  }
}
