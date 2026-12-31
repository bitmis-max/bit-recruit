import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getClubAdminContext } from "../../../../lib/admin/api";
import { CLUB_CONTACT_TAG, parseClubContact } from "../../../../lib/club-contact";

/** Lưu thông tin liên hệ ở chân trang. Cùng quyền với mục Ban (nội dung giới thiệu CLB). */
export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Dữ liệu gửi lên không hợp lệ." }, { status: 400 });
  const clubId = typeof body.clubId === "string" ? body.clubId : "";
  const context = await getClubAdminContext(clubId, { permission: "members" });
  if (context.error) return context.error;
  const parsed = parseClubContact(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { phone, name, address, email } = parsed.data;
  const { error } = await context.admin.from("clubs")
    .update({ contact_phone: phone, contact_name: name, contact_address: address, contact_email: email }).eq("id", clubId);
  if (error) {
    console.error(`[api/admin/contact] PUT: ${error.code ?? ""} ${error.message}`);
    return NextResponse.json({ error: "Không lưu được thông tin liên hệ. Vui lòng thử lại." }, { status: 500 });
  }
  revalidateTag(CLUB_CONTACT_TAG, { expire: 0 });
  return NextResponse.json({ ok: true, data: parsed.data });
}
