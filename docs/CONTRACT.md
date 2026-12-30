# Hợp đồng Đợt 9: hoàn thiện form ứng tuyển và trang quản trị (2026-12-30)

Hợp đồng cũ vẫn có hiệu lực: `docs/CONTRACT-1.md` … `docs/CONTRACT-8.md`. Nhánh: `feat/admin-redesign`. Mã lỗi L.. xem `docs/ba/05-ket-qua-kiem-tra-luong.md`.
Mọi agent là agent **mới** (việc mới, không cần ngữ cảnh cũ), model Sonnet. Không ai commit, push, hay đụng DB thật (`.env.local` trỏ DB THẬT: không chạy script nào đọc file đó).

## DB — `supabase/migrations/20261230000000_apply_flow.sql` (db-agent)
Thân hàm chép từ bản mới nhất (`20261119000000_audit_fixes.sql`, `20261115000000_permissions.sql`), chỉ đổi phần nêu dưới. Giữ nguyên revoke/grant, `security definer`, `search_path`.
1. **`submit_application(uuid, jsonb)`** (L02, L03)
   - "Ca chọn được" = ca của vị trí, `round = 1`, `end_time >= now()`, và chưa đầy (`capacity is null` hoặc số assignment `scheduled|attended` < `capacity`).
   - `v_has_sessions` = có ít nhất một ca chọn được. Không có thì câu hỏi ca không bắt buộc (như cũ).
   - Người dùng gửi ca vòng khác/vị trí khác/đã qua → `Ca phỏng vấn đã chọn không hợp lệ` (như cũ). Ca đầy → `Ca phỏng vấn này vừa đủ người. Hãy chọn ca khác.`. Ca đầy phải báo câu này cả khi đó là ca duy nhất (không âm thầm nhận đơn rồi bỏ ca đã chọn).
   - **Chống spam:** sau khi đơn hợp lệ, tối đa 100 đơn / 10 phút cho một địa chỉ mạng. IP lấy từ `current_setting('request.headers', true)::json`: `cf-connecting-ip`, thiếu thì phần tử đầu của `x-forwarded-for`; không có header thì bỏ qua. Chỉ lưu `md5(ip)` vào bảng mới `application_submit_log(id bigint identity, ip_hash text not null, created_at timestamptz default now())`, RLS bật, không policy, thu hết quyền của anon/authenticated; dòng cũ hơn 1 ngày bị xóa ngay trong hàm. Vượt → `Có quá nhiều đơn gửi từ mạng này. Vui lòng thử lại sau ít phút.`
2. **`admit_applications(uuid[])`** (L07): kết nạp vẫn như cũ, KHÔNG tự mở khóa. Trả thêm `locked` (int): số người vừa kết nạp gắn vào hồ sơ đang khóa (`is_active = false`). Kết quả: `{admitted, skipped, locked}`.
3. **`create_application_form_from_template`** (L08): mẫu thiếu `field_key = 'full_name'` thì thêm "Họ và tên" (text, bắt buộc); thiếu `email` thì thêm "Email" (text, bắt buộc), đứng đầu biểu mẫu. `order_index` liên tục từ 0.
4. **`save_term_roles(p_term_id uuid, p_roles jsonb) returns void`** (L13), `security invoker` (RLS và trigger sẵn có tự chặn quyền). `p_roles` = mảng `{member_id, role, title, team_id, permissions, is_head}` là TOÀN BỘ danh sách. Trong một transaction: khóa nhiệm kỳ, chỉ nhận nhiệm kỳ `draft`, bỏ cờ `is_head`, xóa người không còn, upsert còn lại. Không thấy hoặc không phải nháp → `Chỉ sửa được danh sách của nhiệm kỳ nháp`. Người không có quyền không được đổi được gì và phải nhận lỗi (không im lặng). Revoke public/anon, grant authenticated + service_role.
- Sửa việc đã giao (L10) không cần RPC: client `update` bảng `tasks` (policy "admins update tasks" + trigger tự đặt lại mốc nhắc khi đổi `due_at`). Migration cấp thêm quyền sửa cột `post_url`.
- `docs/database.md` cập nhật.

## Test (tester)
`supabase/tests/apply_flow.test.sql` (pgTAP) theo mục DB ở trên. Không sửa file ngoài `supabase/tests/`, `tests/unit/`.

## FE — bộ dùng chung `src/components/admin/ui/`, `AdminShell.tsx`, `adminClient.ts`, `globals.css`: KHÔNG sửa; cần gì thì báo lead
Skill chính: `impeccable`. Theo `docs/ADMIN-UI.md`. Bản vẽ đã được duyệt: `m-ThanhVien-1280.png`, `m-GiaoViec-1280.png`.

| Agent | File được sửa |
|---|---|
| FE-A (con người) | `ClubMembersManager.tsx`, `ClubAccountsManager.tsx`, `MemberImportDialog.tsx`, `TermsManager.tsx`, `recruitment/TeamsManager.tsx` |
| FE-B (hoạt động) | `tasks/*`, `EventsManager.tsx`, `frames/*` |
| FE-C (tuyển) | `recruitment/RecruitmentManager.tsx`, `recruitment/FormBuilder.tsx`, `recruitment/QuestionFields.tsx`, `FormTemplatesManager.tsx`, `recruitment/ApplicantImportDialog.tsx` |
| Lead | `ApplyForm.tsx`, trang apply, `ApplicationsManager.tsx`, `scan/*`, `data/*`, `MailMergeApp.tsx`, thư viện `xlsx`, CI, tài liệu |

- FE-A: L13 (dùng `save_term_roles`). FE-B: L10. FE-C: L12.
- Không đổi hành vi, quyền, xác nhận xóa, hay tính năng sẵn có ngoài những gì nêu ở đây.
