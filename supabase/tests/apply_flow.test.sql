-- pgTAP: Đợt 9, luồng ứng tuyển. Theo docs/CONTRACT.md mục "DB".
-- Chạy: npx supabase migration up --local rồi npx supabase test db --local
begin;
select plan(86);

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
grant execute on function public.u(text) to authenticated, anon;

-- Câu trả lời cho vị trí N: họ tên 'N1', email 'N2', ca 'N3' (p_session null = không chọn ca).
create function public.ans(p_pos text, p_email text, p_session text default null) returns jsonb
language sql immutable as $$
  select jsonb_build_array(
    jsonb_build_object('question_id', public.u(p_pos || '1'), 'text', 'Ứng viên'),
    jsonb_build_object('question_id', public.u(p_pos || '2'), 'text', p_email))
  || case when p_session is null then '[]'::jsonb
     else jsonb_build_array(jsonb_build_object('question_id', public.u(p_pos || '3'),
       'text', 'Ca đã chọn', 'json', jsonb_build_array(public.u(p_session)))) end
$$;
grant execute on function public.ans(text, text, text) to authenticated, anon;

create function public.napply(p_pos text) returns int language sql as $$
  select count(*)::int from public.applications where position_id = public.u('b' || p_pos)
$$;

-- ---------------------------------------------------------------------------
-- Dữ liệu nền
-- ---------------------------------------------------------------------------
-- CLB c1: a1 Chủ nhiệm (e1), a2 owner thường (e2), a3 admin đủ quyền (e3), a4 member (e4).
-- e5, e6 thành viên không tài khoản; e7 đang khóa. CLB c2: e9.
insert into auth.users (id, email, aud, role)
select public.u(x), x || '@apply.test', 'authenticated', 'authenticated'
from unnest(array['a1','a2','a3','a4','a9']) x;

insert into public.clubs (id, name) values (public.u('c1'), 'CLB A9'), (public.u('c2'), 'CLB B9');
insert into public.teams (id, club_id, name) values
  (public.u('d1'), public.u('c1'), 'Ban A'), (public.u('d9'), public.u('c2'), 'Ban CLB khác');

insert into public.club_members
  (id, club_id, user_id, role, full_name, is_active, student_code, email, permissions, is_head) values
  (public.u('e1'), public.u('c1'), public.u('a1'), 'owner',  'Chủ nhiệm', true,  'AF1', 'af1@t.test', '{}', true),
  (public.u('e2'), public.u('c1'), public.u('a2'), 'owner',  'Owner thường', true, 'AF2', 'af2@t.test', '{}', false),
  (public.u('e3'), public.u('c1'), public.u('a3'), 'admin',  'Admin', true, 'AF3', 'af3@t.test',
     array['events','recruitment','members','mail','facebook'], false),
  (public.u('e4'), public.u('c1'), public.u('a4'), 'member', 'Member', true, 'AF4', 'af4@t.test', '{}', false),
  (public.u('e5'), public.u('c1'), null,           'member', 'Năm', true, 'AF5', 'af5@t.test', '{}', false),
  (public.u('e6'), public.u('c1'), null,           'member', 'Sáu', true, 'AF6', 'af6@t.test', '{}', false),
  (public.u('e7'), public.u('c1'), null,           'member', 'Đang khóa', false, 'AF7', 'af7@t.test', '{}', false),
  (public.u('e9'), public.u('c2'), public.u('a9'), 'owner',  'Chủ CLB khác', true, 'AF9', 'af9@t.test', '{}', true);

insert into public.recruitment_campaigns (id, club_id, name, status) values
  (public.u('ca'), public.u('c1'), 'Đợt mở', 'open'),
  (public.u('cb'), public.u('c1'), 'Đợt đóng', 'closed');

-- Vị trí 1..7, id b1..b7; form f1..f7.
insert into public.recruitment_positions (id, campaign_id, team_id, name)
select public.u('b' || n), public.u('ca'), null, 'Vị trí ' || n from generate_series(1, 7) n;
insert into public.application_forms (id, position_id, name)
select public.u('f' || n), public.u('b' || n), 'Form ' || n from generate_series(1, 7) n;
insert into public.form_questions (id, form_id, question_text, question_type, field_key, is_required, order_index)
select public.u(n || '1'), public.u('f' || n), 'Họ tên', 'text'::public.question_type, 'full_name', true, 0 from generate_series(1, 7) n
union all
select public.u(n || '2'), public.u('f' || n), 'Email', 'text'::public.question_type, 'email', true, 1 from generate_series(1, 7) n
union all
select public.u(n || '3'), public.u('f' || n), 'Thời gian có thể tham gia phỏng vấn', 'long_text'::public.question_type, null, true, 2
from unnest(array[1,2,3,4,6,7]) n;

insert into public.interview_sessions (id, campaign_id, position_id, round, start_time, end_time, capacity)
select public.u(s), public.u('ca'), public.u(p), r, now() + d, now() + d + interval '1 hour', cap
from (values
  ('501', 'b1', 1, interval '2 days', null::int),  -- không giới hạn
  ('502', 'b1', 1, interval '2 days', 2),
  ('503', 'b1', 2, interval '2 days', null),       -- vòng 2
  ('504', 'b1', 1, interval '-2 days', null),      -- đã qua
  ('505', 'b2', 1, interval '2 days', null),       -- vị trí khác
  ('506', 'b3', 1, interval '2 days', 1),          -- ca duy nhất, sẽ đầy
  ('507', 'b4', 2, interval '2 days', null),       -- chỉ có vòng 2
  ('508', 'b6', 1, interval '2 days', 1),          -- chỉ có người vắng / dời lịch
  ('509', 'b7', 1, interval '2 days', 1)           -- người attended
) v(s, p, r, d, cap);

-- Đơn có sẵn để chiếm chỗ.
insert into public.applications (id, campaign_id, position_id, full_name, email) values
  (public.u('aa31'), public.u('ca'), public.u('b3'), 'Giữ chỗ 3', 'giu3@t.test'),
  (public.u('aa61'), public.u('ca'), public.u('b6'), 'Vắng', 'vang@t.test'),
  (public.u('aa62'), public.u('ca'), public.u('b6'), 'Dời', 'doi@t.test'),
  (public.u('aa71'), public.u('ca'), public.u('b7'), 'Đã dự', 'du@t.test');
insert into public.interview_assignments (application_id, session_id, status) values
  (public.u('aa31'), public.u('506'), 'scheduled'),
  (public.u('aa61'), public.u('508'), 'absent'),
  (public.u('aa62'), public.u('508'), 'rescheduled'),
  (public.u('aa71'), public.u('509'), 'attended');

-- ===========================================================================
-- 1. submit_application: chọn ca
-- ===========================================================================
set local role anon;
select lives_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'ok1@t.test', '501'))$$,
  'đơn thường vào ca vòng 1 thành công');
reset role;
select is((select array_agg(ia.session_id) from public.interview_assignments ia
           join public.applications a on a.id = ia.application_id where a.email = 'ok1@t.test'),
  array[public.u('501')], 'đơn có assignment đúng ca');

set local role anon;
select throws_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'r2@t.test', '503'))$$,
  'P0001', 'Ca phỏng vấn đã chọn không hợp lệ', 'ca vòng 2 bị từ chối');
select throws_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'kp@t.test', '505'))$$,
  'P0001', 'Ca phỏng vấn đã chọn không hợp lệ', 'ca của vị trí khác bị từ chối');
select throws_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'qua@t.test', '504'))$$,
  'P0001', 'Ca phỏng vấn đã chọn không hợp lệ', 'ca đã qua bị từ chối');
select throws_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'ma@t.test', 'dead'))$$,
  'P0001', 'Ca phỏng vấn đã chọn không hợp lệ', 'uuid ca không tồn tại bị từ chối');
select throws_ok($$select public.submit_application(public.u('b1'), jsonb_set(
    public.ans('1', 'rac@t.test', '501'), '{2,json}', '["khong-phai-uuid"]'))$$,
  null, null, 'uuid ca rác bị lỗi');
select throws_ok($$select public.submit_application(public.u('b1'),
    public.ans('1', 'q@t.test', '501') || '[{"question_id":"khong-phai-uuid","text":"x"}]'::jsonb)$$,
  null, null, 'question id rác bị lỗi');
select throws_ok($$select public.submit_application(public.u('b1'),
    public.ans('1', 'q2@t.test', '501') || jsonb_build_array(jsonb_build_object('question_id', public.u('21'), 'text', 'x')))$$,
  'P0001', 'Câu trả lời không thuộc biểu mẫu của vị trí này', 'question id của biểu mẫu khác bị lỗi');
select throws_like($$select public.submit_application(public.u('b1'), public.ans('1', 'kc@t.test'))$$,
  'Vui lòng trả lời câu hỏi bắt buộc%', 'còn ca chọn được: câu hỏi ca bắt buộc');

select lives_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'c1@t.test', '502'))$$,
  'ca capacity 2: người thứ nhất vào được');
select lives_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'c2@t.test', '502'))$$,
  'ca capacity 2: người thứ hai vào được');
select throws_ok($$select public.submit_application(public.u('b1'), public.ans('1', 'c3@t.test', '502'))$$,
  'P0001', 'Ca phỏng vấn này vừa đủ người. Hãy chọn ca khác.', 'ca đầy báo đúng câu');

select throws_ok($$select public.submit_application(public.u('b3'), public.ans('3', 'd1@t.test', '506'))$$,
  'P0001', 'Ca phỏng vấn này vừa đủ người. Hãy chọn ca khác.',
  'ca đầy là ca duy nhất: vẫn báo lỗi');
reset role;
select is((select count(*)::int from public.applications where email in ('c3@t.test', 'd1@t.test')), 0,
  'đơn chọn ca đầy không được lưu');
set local role anon;
select lives_ok($$select public.submit_application(public.u('b3'), public.ans('3', 'd2@t.test'))$$,
  'mọi ca đã đầy: không chọn ca vẫn nộp được');

select lives_ok($$select public.submit_application(public.u('b4'), public.ans('4', 'v2@t.test'))$$,
  'chỉ có ca vòng 2: câu hỏi ca không bắt buộc');
select throws_ok($$select public.submit_application(public.u('b4'), public.ans('4', 'v2b@t.test', '507'))$$,
  'P0001', 'Ca phỏng vấn đã chọn không hợp lệ', 'chỉ có ca vòng 2: gửi ca đó vẫn bị từ chối');

select lives_ok($$select public.submit_application(public.u('b6'), public.ans('6', 'vang2@t.test', '508'))$$,
  'absent/rescheduled không tính chỗ');
select throws_ok($$select public.submit_application(public.u('b7'), public.ans('7', 'du2@t.test', '509'))$$,
  'P0001', 'Ca phỏng vấn này vừa đủ người. Hãy chọn ca khác.', 'attended vẫn tính chỗ');

select lives_ok($$
  do $x$ begin
    for i in 1..5 loop
      perform public.submit_application(public.u('b1'), public.ans('1', 'vh' || i || '@t.test', '501'));
    end loop;
  end $x$ $$, 'capacity null: không giới hạn');
reset role;
select is((select count(*)::int from public.interview_assignments where session_id = public.u('501')), 6,
  'ca không giới hạn nhận đủ 6 người');

-- ===========================================================================
-- 2. Giới hạn theo địa chỉ mạng
-- ===========================================================================
select has_table('public', 'application_submit_log', 'có bảng application_submit_log');
select columns_are('public', 'application_submit_log', array['id', 'ip_hash', 'created_at'],
  'bảng log chỉ có id, ip_hash, created_at');
select ok((select relrowsecurity from pg_class where oid = to_regclass('public.application_submit_log')),
  'bảng log bật RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'application_submit_log'), 0,
  'bảng log không có policy');

set local role anon;
select throws_ok($$select * from public.application_submit_log$$, '42501', null, 'anon không đọc được log');
select throws_ok($$insert into public.application_submit_log (ip_hash) values ('x')$$, '42501', null, 'anon không ghi được log');
select throws_ok($$delete from public.application_submit_log$$, '42501', null, 'anon không xóa được log');
select public.tap_as(public.u('a1'));
select throws_ok($$select * from public.application_submit_log$$, '42501', null, 'authenticated không đọc được log');
select throws_ok($$insert into public.application_submit_log (ip_hash) values ('x')$$, '42501', null, 'authenticated không ghi được log');
select throws_ok($$delete from public.application_submit_log$$, '42501', null, 'authenticated không xóa được log');
reset role;

delete from public.application_submit_log;
insert into public.application_submit_log (ip_hash, created_at) values ('cu-hon-1-ngay', now() - interval '25 hours');

set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"1.2.3.4"}', true);
select lives_ok($$
  do $x$ begin
    for i in 1..100 loop
      perform public.submit_application(public.u('b5'), public.ans('5', 'ip' || i || '@t.test'));
    end loop;
  end $x$ $$, '100 đơn cùng IP đều được');
select throws_ok($$select public.submit_application(public.u('b5'), public.ans('5', 'ip101@t.test'))$$,
  'P0001', 'Có quá nhiều đơn gửi từ mạng này. Vui lòng thử lại sau ít phút.', 'đơn thứ 101 bị chặn');
reset role;
select is(public.napply('5'), 100, 'đơn bị chặn không được lưu');
select is((select count(*)::int from public.application_submit_log where ip_hash = md5('1.2.3.4')), 100,
  'log lưu md5(ip)');
select is((select count(*)::int from public.application_submit_log l where l::text like '%1.2.3.4%'), 0,
  'không lưu IP gốc');
select is((select count(*)::int from public.application_submit_log where ip_hash = 'cu-hon-1-ngay'), 0,
  'dòng log quá 1 ngày bị xóa');

set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"9.9.9.9","x-forwarded-for":"1.2.3.4"}', true);
select lives_ok($$select public.submit_application(public.u('b5'), public.ans('5', 'khac@t.test'))$$,
  'IP khác vẫn được (cf-connecting-ip được ưu tiên hơn x-forwarded-for)');
select set_config('request.headers', '{"x-forwarded-for":"1.2.3.4, 10.0.0.1"}', true);
select throws_ok($$select public.submit_application(public.u('b5'), public.ans('5', 'xff@t.test'))$$,
  'P0001', 'Có quá nhiều đơn gửi từ mạng này. Vui lòng thử lại sau ít phút.',
  'thiếu cf-connecting-ip: dùng phần tử đầu của x-forwarded-for');
select set_config('request.headers', '{}', true);
select lives_ok($$select public.submit_application(public.u('b5'), public.ans('5', 'noh@t.test'))$$,
  'không có header IP thì không chặn');
select set_config('request.headers', '', true);
select lives_ok($$select public.submit_application(public.u('b5'), public.ans('5', 'rong@t.test'))$$,
  'request.headers rỗng không lỗi');
reset role;
select is((select count(*)::int from public.application_submit_log), 101,
  'không có IP thì không ghi log (100 + 1 IP khác)');

-- Cửa sổ 10 phút.
update public.application_submit_log set created_at = now() - interval '11 minutes';
set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"1.2.3.4"}', true);
select lives_ok($$select public.submit_application(public.u('b5'), public.ans('5', 'sau10@t.test'))$$,
  'sau hơn 10 phút thì gửi lại được');
select set_config('request.headers', '', true);
reset role;

-- ===========================================================================
-- 3. admit_applications: locked
-- ===========================================================================
insert into public.recruitment_positions (id, campaign_id, name) values (public.u('b8'), public.u('cb'), 'Vị trí kết nạp');
insert into public.applications (id, campaign_id, position_id, full_name, email, student_code, status) values
  (public.u('ad1'), public.u('cb'), public.u('b8'), 'Người mới', 'moi9@t.test', 'N9', 'passed'),
  (public.u('ad2'), public.u('cb'), public.u('b8'), 'Đang hoạt động', 'af5@t.test', 'AF5', 'passed'),
  (public.u('ad3'), public.u('cb'), public.u('b8'), 'Đang khóa', 'af7@t.test', 'AF7', 'passed'),
  (public.u('ad4'), public.u('cb'), public.u('b8'), 'Chưa đậu', 'cd9@t.test', 'CD9', 'submitted');

select public.tap_as(public.u('a3'));
select is(public.admit_applications(array[public.u('ad1'), public.u('ad2'), public.u('ad3'), public.u('ad4')]),
  '{"admitted":3,"skipped":1,"locked":1}'::jsonb, 'kết nạp: admitted 3, skipped 1, locked 1');
select is(public.admit_applications(array[public.u('ad1'), public.u('ad2'), public.u('ad3'), public.u('ad4')]),
  '{"admitted":0,"skipped":4,"locked":0}'::jsonb, 'chạy lại: không đếm locked cho người không vừa kết nạp');
reset role;
select is((select is_active from public.club_members where id = public.u('e7')), false, 'hồ sơ khóa vẫn khóa');
select is((select admitted_member_id from public.applications where id = public.u('ad3')), public.u('e7'),
  'đơn gắn vào hồ sơ đang khóa');

-- ===========================================================================
-- 4. create_application_form_from_template
-- ===========================================================================
insert into public.form_templates (id, name)
select public.u('70' || n), 'Mẫu ' || n from generate_series(1, 4) n;
insert into public.form_template_questions (template_id, question_text, question_type, field_key, is_required, order_index)
values
  (public.u('701'), 'Câu A', 'text'::public.question_type, null, false, 3),
  (public.u('701'), 'Câu B', 'text'::public.question_type, null, false, 9),
  (public.u('702'), 'Tên bạn', 'text'::public.question_type, 'full_name', true, 2),
  (public.u('702'), 'Câu A', 'text'::public.question_type, null, false, 5),
  (public.u('703'), 'Thư của bạn', 'text'::public.question_type, 'email', true, 2),
  (public.u('703'), 'Câu A', 'text'::public.question_type, null, false, 5),
  (public.u('704'), 'Câu A', 'text'::public.question_type, null, false, 0),
  (public.u('704'), 'Thư của bạn', 'text'::public.question_type, 'email', true, 4),
  (public.u('704'), 'Tên bạn', 'text'::public.question_type, 'full_name', true, 8),
  (public.u('704'), 'Thời gian có thể tham gia phỏng vấn', 'long_text'::public.question_type, null, true, 9);
insert into public.recruitment_positions (id, campaign_id, name)
select public.u('b7' || n), public.u('cb'), 'Vị trí mẫu ' || n from generate_series(1, 4) n;

select public.tap_as(public.u('a3'));
select lives_ok($$
  select public.create_application_form_from_template(public.u('b7' || n), public.u('70' || n), 'Form mẫu ' || n)
  from generate_series(1, 4) n $$, 'tạo biểu mẫu từ 4 mẫu');
reset role;

create function public.qs(p_pos text) returns text[] language sql as $$
  select array_agg(q.question_text order by q.order_index)
  from public.form_questions q join public.application_forms f on f.id = q.form_id
  where f.position_id = public.u(p_pos)
$$;
select is(public.qs('b71'),
  array['Họ và tên', 'Email', 'Câu A', 'Câu B', 'Thời gian có thể tham gia phỏng vấn'],
  'thiếu cả hai: thêm Họ và tên, Email ở đầu');
select is(public.qs('b72'),
  array['Email', 'Tên bạn', 'Câu A', 'Thời gian có thể tham gia phỏng vấn'],
  'thiếu email: chỉ thêm Email, đứng đầu');
select is(public.qs('b73'),
  array['Họ và tên', 'Thư của bạn', 'Câu A', 'Thời gian có thể tham gia phỏng vấn'],
  'thiếu họ tên: chỉ thêm Họ và tên, đứng đầu');
select is(public.qs('b74'),
  array['Câu A', 'Thư của bạn', 'Tên bạn', 'Thời gian có thể tham gia phỏng vấn'],
  'đủ cả hai: giữ nguyên, câu hỏi ca vẫn đúng một');
select is(
  (select count(*)::int from (
     select f.id from public.application_forms f join public.form_questions q on q.form_id = f.id
     where f.position_id in (select public.u('b7' || n) from generate_series(1, 4) n)
     group by f.id
     having min(q.order_index) <> 0 or max(q.order_index) <> count(*) - 1
       or count(distinct q.order_index) <> count(*)) bad),
  0, 'order_index liên tục từ 0');
select is(
  (select count(*)::int from public.form_questions q join public.application_forms f on f.id = q.form_id
   where f.position_id in (public.u('b71'), public.u('b72'), public.u('b73'))
     and q.question_text in ('Họ và tên', 'Email')
     and q.question_type::text = 'text' and q.is_required
     and q.field_key = case q.question_text when 'Email' then 'email' else 'full_name' end),
  4, 'câu được thêm: text, bắt buộc, đúng field_key');

-- ===========================================================================
-- 5. save_term_roles
-- ===========================================================================
insert into public.club_terms (id, club_id, name, status) values
  (public.u('7e1'), public.u('c1'), 'Nháp', 'draft'),
  (public.u('7e2'), public.u('c1'), 'Đang chạy', 'active'),
  (public.u('7e3'), public.u('c2'), 'Nháp CLB khác', 'draft');
insert into public.club_term_roles (term_id, member_id, role, is_head) values
  (public.u('7e2'), public.u('e1'), 'owner', true),
  (public.u('7e3'), public.u('e9'), 'owner', true);

create function public.r(p_member text, p_role text default 'admin', p_head boolean default false,
  p_title text default null, p_team text default null, p_perms text[] default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('member_id', public.u(p_member), 'role', p_role, 'is_head', p_head,
    'title', p_title, 'team_id', case when p_team is null then null else public.u(p_team) end,
    'permissions', to_jsonb(p_perms))
$$;
grant execute on function public.r(text, text, boolean, text, text, text[]) to authenticated, anon;

create function public.roles_of(p_term text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(x) - 'term_id' order by x.member_id), '[]'::jsonb)
  from public.club_term_roles x where x.term_id = public.u(p_term)
$$;

select ok(not has_function_privilege('anon', 'public.save_term_roles(uuid, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.save_term_roles(uuid, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.save_term_roles(uuid, jsonb)', 'execute'),
  'save_term_roles: chỉ authenticated và service_role');
select is((select prosecdef from pg_proc where oid = 'public.save_term_roles(uuid, jsonb)'::regprocedure), false,
  'save_term_roles là security invoker');

select public.tap_as(public.u('a1'));
select lives_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e5', 'owner', true, 'Chủ nhiệm mới'),
    public.r('e6', 'admin', false, 'Trưởng ban', 'd1', array['events','mail']),
    public.r('e4')))$$, 'Chủ nhiệm lưu được');
reset role;
select is(
  (select to_jsonb(x) from (select role, title, team_id, permissions, is_head from public.club_term_roles
     where term_id = public.u('7e1') and member_id = public.u('e6')) x),
  jsonb_build_object('role','admin','title','Trưởng ban','team_id',public.u('d1'),
    'permissions', array['events','mail'], 'is_head', false),
  'lưu đủ các cột');

select public.tap_as(public.u('a1'));
select lives_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e5', 'owner', false),
    public.r('e6', 'owner', true)))$$, 'đổi Chủ nhiệm từ e5 sang e6');
reset role;
select is((select array_agg(member_id) from public.club_term_roles where term_id = public.u('7e1') and is_head),
  array[public.u('e6')], 'chỉ e6 là Chủ nhiệm');
select is((select array_agg(member_id order by member_id) from public.club_term_roles where term_id = public.u('7e1')),
  array[public.u('e5'), public.u('e6')], 'người không còn trong danh sách bị xóa (e4)');

select public.tap_as(public.u('a1'));
select lives_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e4', 'admin'),
    public.r('e5', 'owner', true),
    public.r('e6', 'owner', false)))$$, 'đổi ngược lại, Chủ nhiệm mới đứng sau dòng khác');
reset role;

create temp table snap as select public.roles_of('7e1') as s, public.roles_of('7e2') as s2, public.roles_of('7e3') as s3;
grant select on snap to authenticated, anon;

-- Người không đủ quyền: đổi danh sách, gửi rỗng, gửi y nguyên đều phải lỗi.
create function public.tap_denied(p_who text) returns setof text language plpgsql as $$
begin
  return next throws_ok($q$select public.save_term_roles(public.u('7e1'), jsonb_build_array(public.r('e4', 'owner', true)))$q$,
    null, null, p_who || ': đổi danh sách bị lỗi');
  return next throws_ok($q$select public.save_term_roles(public.u('7e1'), '[]'::jsonb)$q$,
    null, null, p_who || ': gửi danh sách rỗng bị lỗi (không im lặng)');
  return next throws_ok($q$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e4', 'admin'), public.r('e5', 'owner', true), public.r('e6', 'owner', false)))$q$,
    null, null, p_who || ': gửi y nguyên cũng bị lỗi');
end $$;

select public.tap_as(public.u('a2'));
select * from public.tap_denied('owner thường');
select public.tap_as(public.u('a3'));
select * from public.tap_denied('admin');
select public.tap_as(public.u('a4'));
select * from public.tap_denied('member');
select public.tap_as(public.u('a9'));
select * from public.tap_denied('Chủ nhiệm CLB khác');
reset role;
set local role anon;
select throws_ok($$select public.save_term_roles(public.u('7e1'), '[]'::jsonb)$$, '42501', null, 'anon bị chặn');
reset role;
select is(public.roles_of('7e1'), (select s from snap), 'người không đủ quyền không đổi được gì');

select public.tap_as(public.u('a1'));
select throws_ok($$select public.save_term_roles(public.u('7e2'), '[]'::jsonb)$$,
  'P0001', 'Chỉ sửa được danh sách của nhiệm kỳ nháp', 'nhiệm kỳ active bị từ chối');
select throws_ok($$select public.save_term_roles(public.u('dead'), '[]'::jsonb)$$,
  'P0001', 'Chỉ sửa được danh sách của nhiệm kỳ nháp', 'nhiệm kỳ không tồn tại');

-- Nguyên tử: một phần tử sai thì không gì thay đổi.
select throws_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e4', 'owner', true), public.r('e9')))$$, null, null, 'thành viên CLB khác: lỗi');
select throws_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e4', 'owner', true), public.r('e6', 'admin', false, null, 'd9')))$$, null, null, 'ban CLB khác: lỗi');
select throws_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e4', 'owner', true), public.r('e6', 'member')))$$, null, null, 'vai trò member: lỗi');
select throws_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e4', 'owner', true), public.r('e6', 'admin', false, null, null, array['root'])))$$, null, null, 'quyền lạ: lỗi');
select throws_ok($$select public.save_term_roles(public.u('7e1'), jsonb_build_array(
    public.r('e4', 'owner', true), public.r('e6', 'owner', true)))$$, null, null, 'hai Chủ nhiệm: lỗi');
reset role;
select is(public.roles_of('7e1'), (select s from snap), 'sau các lỗi, danh sách nháp không đổi');
select is(array[public.roles_of('7e2'), public.roles_of('7e3')], (select array[s2, s3] from snap),
  'nhiệm kỳ khác không bị ảnh hưởng');

select * from finish();
rollback;
