-- Thông tin liên hệ ở chân trang công khai, sửa trong quản trị (mục "Thông tin liên hệ").
-- Cột nào để trống thì chân trang không hiện dòng đó.
-- Quyền: ai cũng đọc được (trang công khai). Không cấp quyền ghi cho anon/authenticated:
-- chỉ API /api/admin/contact ghi bằng service_role sau khi kiểm tra quyền "members".

begin;

alter table public.clubs
  add column contact_phone text,
  add column contact_name text,
  add column contact_address text,
  add column contact_email text;

alter table public.clubs
  add constraint clubs_contact_phone_format check (contact_phone ~ '^[0-9+(). -]{8,20}$'),
  add constraint clubs_contact_name_length check (char_length(contact_name) <= 60),
  add constraint clubs_contact_address_length check (char_length(contact_address) <= 200),
  add constraint clubs_contact_email_format check (char_length(contact_email) <= 120 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

grant select (contact_phone, contact_name, contact_address, contact_email) on public.clubs to anon, authenticated;

-- Giữ nguyên thông tin đang hiện trên web cho CLB tạo đầu tiên (CLB các trang công khai hiển thị).
update public.clubs
set contact_phone = '0325302188',
    contact_name = 'Miss.Nhu',
    contact_address = 'Số 12 Phố Chùa Bộc, Quang Trung, Đống Đa, Hà Nội',
    contact_email = 'bit.mis@bav.edu.vn'
where id = (select id from public.clubs order by created_at limit 1);

commit;
