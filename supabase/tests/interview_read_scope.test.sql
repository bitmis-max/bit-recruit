-- pgTAP: phạm vi đọc dữ liệu phỏng vấn (migration 20261231000000_interview_read_scope.sql).
-- Chạy: npx supabase migration up --local rồi npx supabase test db --local
begin;
select plan(68);

-- ---------------------------------------------------------------------------
-- Helper (mất khi rollback)
-- ---------------------------------------------------------------------------
create function public.tap_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create function public.u(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-' || lpad(p, 12, '0'))::uuid
$$;
grant execute on function public.u(text) to anon, authenticated, service_role;

create function public.tap_rows(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.tap_rows(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Dữ liệu nền
-- ---------------------------------------------------------------------------
-- CLB c1: a1 Chủ nhiệm, a2 owner thường, a3 admin có recruitment, a4 admin đủ quyền TRỪ recruitment,
-- a5 member, a6 admin recruitment đang khóa. CLB c2: a9 Chủ nhiệm. a7: tài khoản không thuộc CLB nào.
insert into auth.users (id, email, aud, role)
select public.u(x), x || '@scope.test', 'authenticated', 'authenticated'
from unnest(array['a1','a2','a3','a4','a5','a6','a7','a9']) x;

insert into public.clubs (id, name) values (public.u('c1'), 'CLB Scope A'), (public.u('c2'), 'CLB Scope B');
insert into public.club_members (id, club_id, user_id, role, full_name, is_active, student_code, permissions, is_head) values
  (public.u('e1'), public.u('c1'), public.u('a1'), 'owner',  'Chủ nhiệm', true, 'RS1', '{}', true),
  (public.u('e2'), public.u('c1'), public.u('a2'), 'owner',  'Owner thường', true, 'RS2', '{}', false),
  (public.u('e3'), public.u('c1'), public.u('a3'), 'admin',  'Admin tuyển', true, 'RS3', array['recruitment'], false),
  (public.u('e4'), public.u('c1'), public.u('a4'), 'admin',  'Admin khác', true, 'RS4', array['events','members','mail','facebook'], false),
  (public.u('e5'), public.u('c1'), public.u('a5'), 'member', 'Thành viên', true, 'RS5', '{}', false),
  (public.u('e6'), public.u('c1'), public.u('a6'), 'admin',  'Admin đang khóa', false, 'RS6', array['recruitment'], false),
  (public.u('e9'), public.u('c2'), public.u('a9'), 'owner',  'Chủ nhiệm CLB khác', true, 'RS9', '{}', true);

insert into public.recruitment_campaigns (id, club_id, name, status) values
  (public.u('ca'), public.u('c1'), 'Đợt mở', 'open'),
  (public.u('cb'), public.u('c1'), 'Đợt đóng', 'closed');
insert into public.recruitment_positions (id, campaign_id, name) values
  (public.u('b1'), public.u('ca'), 'Vị trí mở'),
  (public.u('b2'), public.u('cb'), 'Vị trí đóng');
insert into public.application_forms (id, position_id, name) values (public.u('f1'), public.u('b1'), 'Form');
insert into public.form_questions (id, form_id, question_text, question_type, field_key, is_required, order_index) values
  (public.u('11'), public.u('f1'), 'Họ tên', 'text', 'full_name', true, 0),
  (public.u('12'), public.u('f1'), 'Email', 'text', 'email', true, 1),
  (public.u('13'), public.u('f1'), 'Thời gian có thể tham gia phỏng vấn', 'long_text', null, true, 2);

-- 501 ở đợt mở, 502 ở đợt đóng. Member a5 (e5) là người hỗ trợ ca 501.
insert into public.interview_sessions
  (id, campaign_id, position_id, round, start_time, end_time, location, meeting_link, note, capacity) values
  (public.u('501'), public.u('ca'), public.u('b1'), 1, now() + interval '2 days', now() + interval '2 days 1 hour',
   'Phòng 1', 'https://meet.example/a', 'Ghi chú A', 10),
  (public.u('502'), public.u('cb'), public.u('b2'), 1, now() + interval '3 days', now() + interval '3 days 1 hour',
   'Phòng 2', 'https://meet.example/b', 'Ghi chú B', 10);
insert into public.interview_session_members (session_id, member_id) values
  (public.u('501'), public.u('e5')), (public.u('502'), public.u('e4'));
insert into public.applications (id, campaign_id, position_id, full_name, email) values
  (public.u('aa1'), public.u('ca'), public.u('b1'), 'Ứng viên 1', 'uv1@scope.test');
insert into public.application_answers (application_id, question_id, answer_text) values
  (public.u('aa1'), public.u('13'), 'Ca 1');
insert into public.interview_assignments (application_id, session_id) values (public.u('aa1'), public.u('501'));

-- Số dòng của CLB c1 mà vai trò hiện tại đọc được.
create function public.n_sessions() returns int language sql as $$
  select count(*)::int from public.interview_sessions where campaign_id in (public.u('ca'), public.u('cb')) $$;
create function public.n_secret() returns int language sql as $$
  select count(*)::int from (select meeting_link, note, location, capacity from public.interview_sessions
    where campaign_id in (public.u('ca'), public.u('cb'))) s where s.meeting_link is not null $$;
create function public.n_support() returns int language sql as $$
  select count(*)::int from public.interview_session_members where session_id in (public.u('501'), public.u('502')) $$;
create function public.n_assign() returns int language sql as $$
  select count(*)::int from public.interview_assignments where session_id = public.u('501') $$;
create function public.n_apps() returns int language sql as $$
  select count(*)::int from public.applications where id = public.u('aa1') $$;
create function public.n_answers() returns int language sql as $$
  select count(*)::int from public.application_answers where application_id = public.u('aa1') $$;
grant execute on function public.n_sessions(), public.n_secret(), public.n_support(),
  public.n_assign(), public.n_apps(), public.n_answers() to authenticated;

-- ===========================================================================
-- 1. Người có quyền recruitment đọc đủ (18)
-- ===========================================================================
select public.tap_as(public.u('a1'));
select is(public.n_sessions(), 2, 'Chủ nhiệm đọc ca của đợt mở và đợt đóng');
select is(public.n_secret(), 2, 'Chủ nhiệm đọc được cột nội bộ của ca');
select is(public.n_support(), 2, 'Chủ nhiệm đọc interview_session_members');
select is(public.n_assign(), 1, 'Chủ nhiệm đọc interview_assignments');
select is(public.n_apps(), 1, 'Chủ nhiệm đọc applications');
select is(public.n_answers(), 1, 'Chủ nhiệm đọc application_answers');
reset role;
select public.tap_as(public.u('a2'));
select is(public.n_sessions(), 2, 'owner đọc ca của đợt mở và đợt đóng');
select is(public.n_secret(), 2, 'owner đọc được cột nội bộ của ca');
select is(public.n_support(), 2, 'owner đọc interview_session_members');
select is(public.n_assign(), 1, 'owner đọc interview_assignments');
select is(public.n_apps(), 1, 'owner đọc applications');
select is(public.n_answers(), 1, 'owner đọc application_answers');
reset role;
select public.tap_as(public.u('a3'));
select is(public.n_sessions(), 2, 'admin recruitment đọc ca của đợt mở và đợt đóng');
select is(public.n_secret(), 2, 'admin recruitment đọc được cột nội bộ của ca');
select is(public.n_support(), 2, 'admin recruitment đọc interview_session_members');
select is(public.n_assign(), 1, 'admin recruitment đọc interview_assignments');
select is(public.n_apps(), 1, 'admin recruitment đọc applications');
select is(public.n_answers(), 1, 'admin recruitment đọc application_answers');
reset role;

-- ===========================================================================
-- 2. Tài khoản đăng nhập không có quyền recruitment: không dòng nào (30)
-- ===========================================================================
select public.tap_as(public.u('a4'));
select is(public.n_sessions(), 0, 'admin không recruitment không đọc ca');
select is(public.n_secret(), 0, 'admin không recruitment không đọc cột nội bộ của ca');
select is(public.n_support(), 0, 'admin không recruitment không đọc interview_session_members');
select is(public.n_assign(), 0, 'admin không recruitment không đọc interview_assignments');
select is(public.n_apps(), 0, 'admin không recruitment không đọc applications');
select is(public.n_answers(), 0, 'admin không recruitment không đọc application_answers');
reset role;
select public.tap_as(public.u('a5'));
select is(public.n_sessions(), 0, 'member không đọc ca, kể cả ca mình hỗ trợ');
select is(public.n_secret(), 0, 'member không đọc cột nội bộ của ca');
select is(public.n_support(), 0, 'member không đọc interview_session_members');
select is(public.n_assign(), 0, 'member không đọc interview_assignments');
select is(public.n_apps(), 0, 'member không đọc applications');
select is(public.n_answers(), 0, 'member không đọc application_answers');
reset role;
select public.tap_as(public.u('a6'));
select is(public.n_sessions(), 0, 'admin đang khóa không đọc ca');
select is(public.n_secret(), 0, 'admin đang khóa không đọc cột nội bộ của ca');
select is(public.n_support(), 0, 'admin đang khóa không đọc interview_session_members');
select is(public.n_assign(), 0, 'admin đang khóa không đọc interview_assignments');
select is(public.n_apps(), 0, 'admin đang khóa không đọc applications');
select is(public.n_answers(), 0, 'admin đang khóa không đọc application_answers');
reset role;
select public.tap_as(public.u('a7'));
select is(public.n_sessions(), 0, 'tài khoản ngoài CLB không đọc ca');
select is(public.n_secret(), 0, 'tài khoản ngoài CLB không đọc cột nội bộ của ca');
select is(public.n_support(), 0, 'tài khoản ngoài CLB không đọc interview_session_members');
select is(public.n_assign(), 0, 'tài khoản ngoài CLB không đọc interview_assignments');
select is(public.n_apps(), 0, 'tài khoản ngoài CLB không đọc applications');
select is(public.n_answers(), 0, 'tài khoản ngoài CLB không đọc application_answers');
reset role;
select public.tap_as(public.u('a9'));
select is(public.n_sessions(), 0, 'Chủ nhiệm CLB khác không đọc ca');
select is(public.n_secret(), 0, 'Chủ nhiệm CLB khác không đọc cột nội bộ của ca');
select is(public.n_support(), 0, 'Chủ nhiệm CLB khác không đọc interview_session_members');
select is(public.n_assign(), 0, 'Chủ nhiệm CLB khác không đọc interview_assignments');
select is(public.n_apps(), 0, 'Chủ nhiệm CLB khác không đọc applications');
select is(public.n_answers(), 0, 'Chủ nhiệm CLB khác không đọc application_answers');
reset role;

-- ===========================================================================
-- 3. Khách: giữ như cũ (6)
-- ===========================================================================
set local role anon;
select is((select array_agg(id) from public.interview_sessions where campaign_id in (public.u('ca'), public.u('cb'))),
  array[public.u('501')], 'anon chỉ thấy ca của đợt đang mở');
select throws_ok($$select meeting_link from public.interview_sessions$$, '42501', null, 'anon không đọc meeting_link');
select throws_ok($$select note from public.interview_sessions$$, '42501', null, 'anon không đọc note');
select throws_ok($$select 1 from public.interview_session_members$$, '42501', null, 'anon không đọc interview_session_members');
select throws_ok($$select 1 from public.interview_assignments$$, '42501', null, 'anon không đọc interview_assignments');
select throws_ok($$select 1 from public.applications$$, '42501', null, 'anon không đọc applications');
reset role;

-- ===========================================================================
-- 4. Trang nộp đơn (4)
-- ===========================================================================
-- Đúng các cột trang đọc bằng service_role.
set local role service_role;
select results_eq(
  $$select s.id, s.location, s.capacity, ia.status::text from public.interview_sessions s
    left join public.interview_assignments ia on ia.session_id = s.id
    where s.position_id = public.u('b1') and s.round = 1 and s.end_time >= now()$$,
  $$values (public.u('501'), 'Phòng 1'::text, 10, 'scheduled'::text)$$,
  'trang nộp đơn (service_role) vẫn lấy được ca, địa điểm, sức chứa');
reset role;

select public.tap_as(public.u('a5'));
select is((select count(*)::int from public.form_questions where form_id = public.u('f1')), 3,
  'member mở trang nộp đơn vẫn đọc được câu hỏi');
select lives_ok($$select public.submit_application(public.u('b1'), jsonb_build_array(
    jsonb_build_object('question_id', public.u('11'), 'text', 'Member nộp'),
    jsonb_build_object('question_id', public.u('12'), 'text', 'member@scope.test'),
    jsonb_build_object('question_id', public.u('13'), 'text', 'Ca', 'json', jsonb_build_array(public.u('501')))))$$,
  'member đang đăng nhập vẫn nộp đơn và chọn ca được');
reset role;
set local role anon;
select lives_ok($$select public.submit_application(public.u('b1'), jsonb_build_array(
    jsonb_build_object('question_id', public.u('11'), 'text', 'Khách nộp'),
    jsonb_build_object('question_id', public.u('12'), 'text', 'khach@scope.test'),
    jsonb_build_object('question_id', public.u('13'), 'text', 'Ca', 'json', jsonb_build_array(public.u('501')))))$$,
  'khách vẫn nộp đơn và chọn ca được');
reset role;

-- ===========================================================================
-- 5. Quản trị viên vẫn ghi được, kể cả insert ... returning (6)
-- ===========================================================================
select public.tap_as(public.u('a3'));
select is(public.tap_rows($$insert into public.interview_sessions (id, campaign_id, position_id, start_time, end_time)
  values (public.u('503'), public.u('ca'), public.u('b1'), now() + interval '4 days', now() + interval '4 days 1 hour') returning id$$),
  1, 'admin recruitment tạo ca và nhận lại id');
select is(public.tap_rows($$update public.interview_sessions set note = 'Mới' where id = public.u('503') returning id$$),
  1, 'admin recruitment sửa được ca');
select is(public.tap_rows($$insert into public.interview_session_members (session_id, member_id)
  values (public.u('503'), public.u('e5')) on conflict (session_id, member_id) do update set member_id = excluded.member_id$$),
  1, 'admin recruitment gán được người hỗ trợ (upsert)');
select is(public.tap_rows($$delete from public.interview_session_members where session_id = public.u('503')$$),
  1, 'admin recruitment gỡ được người hỗ trợ');
select is(public.tap_rows($$delete from public.interview_sessions where id = public.u('503') returning id$$),
  1, 'admin recruitment xóa được ca trống');
reset role;
select public.tap_as(public.u('a5'));
select is(public.tap_rows($$update public.interview_sessions set note = 'Sửa' where id = public.u('501')$$),
  0, 'member không sửa được ca');
reset role;

-- ===========================================================================
-- 6. get_application_by_token (4)
-- ===========================================================================
select ok(not has_function_privilege('anon', 'public.get_application_by_token(text)', 'execute'),
  'anon không gọi get_application_by_token');
select ok(not has_function_privilege('authenticated', 'public.get_application_by_token(text)', 'execute'),
  'authenticated không gọi get_application_by_token');
select ok(has_function_privilege('service_role', 'public.get_application_by_token(text)', 'execute'),
  'service_role vẫn gọi được get_application_by_token');
select ok(has_function_privilege('anon', 'public.submit_application(uuid, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.submit_application(uuid, jsonb)', 'execute'),
  'submit_application giữ nguyên quyền gọi');

select * from finish();
rollback;
