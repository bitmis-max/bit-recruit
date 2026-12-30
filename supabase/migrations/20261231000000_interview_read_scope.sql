-- Phạm vi đọc dữ liệu phỏng vấn (docs/database.md mục 6.11).
--   1. interview_sessions: tài khoản đăng nhập chỉ đọc được khi có quyền recruitment.
--   2. interview_session_members: chỉ người có quyền recruitment đọc được.
--   3. get_application_by_token: ứng dụng không dùng, chỉ còn service_role gọi được.
-- Khách (anon) giữ nguyên các cột đã cấp ở 20261119000000. Trang nộp đơn đọc ca bằng service_role.

begin;

-- 1. Chỉ quản trị viên có quyền recruitment (owner luôn có) đọc được ca phỏng vấn.
alter policy "public read open interview sessions" on public.interview_sessions to anon;

drop policy "staff read interview sessions" on public.interview_sessions;
create policy "admins read interview sessions" on public.interview_sessions
  for select to authenticated using (
    exists (
      select 1 from public.recruitment_campaigns c
      where c.id = interview_sessions.campaign_id
        and public.has_club_permission(c.club_id, 'recruitment')
    )
  );

-- 2. Policy "admin manage interview session members" (for all, quyền recruitment) đã gồm cả đọc.
drop policy "staff read interview session members" on public.interview_session_members;

-- 3. Hàm không còn nơi gọi.
revoke execute on function public.get_application_by_token(text) from public, anon, authenticated;

commit;
