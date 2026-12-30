-- Đợt 9: hoàn thiện form ứng tuyển và trang quản trị (docs/CONTRACT.md, mục "DB").
--   1. submit_application: chỉ ca vòng 1 còn chỗ, báo ca đầy, giới hạn đơn theo IP.
--   2. admit_applications: trả thêm số hồ sơ đang khóa (locked).
--   3. create_application_form_from_template: luôn có câu "Họ và tên" và "Email".
--   4. save_term_roles: lưu danh sách nhiệm kỳ nháp trong một transaction.
--   5. tasks.post_url: cho sửa link bài của việc đã giao.

begin;

-- ---------------------------------------------------------------------------
-- 1. submit_application (kèm bảng nhật ký chống spam)
-- ---------------------------------------------------------------------------
-- Chỉ submit_application (security definer) đọc/ghi. RLS bật, không policy.
create table public.application_submit_log (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index application_submit_log_ip_idx on public.application_submit_log (ip_hash, created_at);
alter table public.application_submit_log enable row level security;
revoke all on public.application_submit_log from public, anon, authenticated;
revoke all on sequence public.application_submit_log_id_seq from public, anon, authenticated;
grant all on public.application_submit_log to service_role;

create or replace function public.submit_application(p_position_id uuid, p_answers jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign_id uuid;
  v_position_id uuid;
  v_form_id uuid;
  v_app_id uuid;
  v_token text;
  v_full_name text;
  v_email text;
  v_phone text;
  v_student_code text;
  v_class_name text;
  v_facebook_url text;
  v_q record;
  v_answer jsonb;
  v_text text;
  v_json jsonb;
  v_availability_question_id uuid;
  v_session_id uuid;
  v_has_sessions boolean;
  v_choice jsonb;
  v_capacity int;
  v_headers json;
  v_ip_hash text;
begin
  -- Chống bơm dữ liệu: tối đa 200 câu trả lời, tổng 100 KB cho một đơn.
  if p_answers is not null and (octet_length(p_answers::text) > 100000
    or (jsonb_typeof(p_answers) = 'array' and jsonb_array_length(p_answers) > 200)) then
    raise exception 'Đơn ứng tuyển quá dài. Hãy rút gọn câu trả lời rồi gửi lại.';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    raise exception 'Câu trả lời phải được gửi dưới dạng danh sách';
  end if;

  select p.campaign_id, p.id into v_campaign_id, v_position_id
  from public.recruitment_positions p
  join public.recruitment_campaigns c on c.id = p.campaign_id
  where p.id = p_position_id
    and c.status = 'open'
    and (c.start_date is null or c.start_date <= now())
    and (c.end_date is null or c.end_date >= now());
  if v_campaign_id is null then
    raise exception 'Đợt tuyển không mở hoặc vị trí không tồn tại';
  end if;

  select f.id into v_form_id from public.application_forms f where f.position_id = v_position_id;
  if v_form_id is null then raise exception 'Vị trí chưa có biểu mẫu ứng tuyển'; end if;

  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    group by a->>'question_id' having count(*) > 1
  ) then raise exception 'Một câu hỏi không thể được gửi nhiều lần'; end if;

  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where not exists (
      select 1 from public.form_questions q
      where q.form_id = v_form_id and q.id = (a->>'question_id')::uuid
    )
  ) then raise exception 'Câu trả lời không thuộc biểu mẫu của vị trí này'; end if;

  -- Ca chọn được: đúng vị trí, vòng 1, chưa qua và còn chỗ.
  select exists (
    select 1 from public.interview_sessions s
    where s.position_id = v_position_id and s.round = 1 and s.end_time >= now()
      and (s.capacity is null or s.capacity > (
        select count(*) from public.interview_assignments ia
        where ia.session_id = s.id and ia.status in ('scheduled', 'attended')))
  ) into v_has_sessions;

  for v_q in
    select q.id, q.question_text, q.question_type, q.field_key, q.options, q.is_required
    from public.form_questions q where q.form_id = v_form_id
  loop
    select a into v_answer from jsonb_array_elements(p_answers) a
    where (a->>'question_id')::uuid = v_q.id limit 1;
    v_text := nullif(btrim(v_answer->>'text'), '');
    v_json := v_answer->'json';

    if v_q.is_required
      and not (lower(btrim(v_q.question_text)) = lower('Thời gian có thể tham gia phỏng vấn') and not v_has_sessions) then
      if v_answer is null
        or (v_q.question_type = 'multi_choice' and (coalesce(jsonb_typeof(v_json), 'null') <> 'array' or (jsonb_typeof(v_json) = 'array' and jsonb_array_length(v_json) = 0)))
        or (v_q.question_type <> 'multi_choice' and v_text is null) then
        raise exception 'Vui lòng trả lời câu hỏi bắt buộc: %', v_q.question_text;
      end if;
    end if;

    if v_answer is not null and v_q.field_key is null
      and lower(btrim(v_q.question_text)) <> lower('Thời gian có thể tham gia phỏng vấn') then
      if v_q.question_type <> 'multi_choice' and v_json is not null and jsonb_typeof(v_json) <> 'null' then
        raise exception 'Câu hỏi chỉ nhận câu trả lời văn bản: %', v_q.question_text;
      end if;
      if v_q.question_type = 'multi_choice' and v_text is not null then
        raise exception 'Câu hỏi nhiều lựa chọn không nhận văn bản riêng: %', v_q.question_text;
      end if;
      if v_q.question_type = 'single_choice' and v_text is not null and not exists (
        select 1 from jsonb_array_elements_text(coalesce(v_q.options, '[]'::jsonb)) option where option = v_text
      ) and not exists (
        select 1 from jsonb_array_elements_text(coalesce(v_q.options, '[]'::jsonb)) option where option = '__other__'
      ) then raise exception 'Lựa chọn không hợp lệ cho câu hỏi: %', v_q.question_text; end if;

      if v_q.question_type = 'multi_choice' then
        if v_json is not null and jsonb_typeof(v_json) <> 'null' and jsonb_typeof(v_json) <> 'array' then
          raise exception 'Câu trả lời nhiều lựa chọn không hợp lệ: %', v_q.question_text;
        end if;
        if jsonb_typeof(v_json) = 'array' and exists (
          select 1 from jsonb_array_elements_text(v_json) answer_option
          where not exists (
            select 1 from jsonb_array_elements_text(coalesce(v_q.options, '[]'::jsonb)) option where option = answer_option
          )
        ) and not exists (
          select 1 from jsonb_array_elements_text(coalesce(v_q.options, '[]'::jsonb)) option where option = '__other__'
        ) then raise exception 'Có lựa chọn không hợp lệ cho câu hỏi: %', v_q.question_text; end if;
      elsif v_q.question_type = 'number' and v_text is not null then
        if v_text !~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then
          raise exception 'Giá trị phải là số cho câu hỏi: %', v_q.question_text;
        end if;
        begin perform v_text::numeric;
        exception when others then raise exception 'Giá trị số vượt giới hạn cho câu hỏi: %', v_q.question_text;
        end;
      elsif v_q.question_type = 'date' and v_text is not null then
        begin
          if to_char(v_text::date, 'YYYY-MM-DD') <> v_text then raise exception 'invalid date'; end if;
        exception when others then raise exception 'Ngày không hợp lệ cho câu hỏi: %', v_q.question_text;
        end;
      end if;
    end if;

    if v_q.field_key is not null and v_answer is not null then
      if v_json is not null and jsonb_typeof(v_json) <> 'null' then
        raise exception 'Trường thông tin ứng viên phải có câu trả lời dạng văn bản';
      end if;
      case v_q.field_key
        when 'full_name' then v_full_name := v_text;
        when 'email' then v_email := lower(v_text);
        when 'phone' then v_phone := v_text;
        when 'student_code' then v_student_code := v_text;
        when 'class_name' then v_class_name := v_text;
        when 'facebook_url' then v_facebook_url := v_text;
      end case;
    end if;
  end loop;

  if v_email is not null and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Email không hợp lệ';
  end if;

  if v_facebook_url is not null and v_facebook_url !~ '^https://(www\.|m\.|web\.)?(facebook|fb)\.com/.+' then
    raise exception 'Link Facebook không hợp lệ. Link phải bắt đầu bằng https://facebook.com/ hoặc https://fb.com/';
  end if;

  -- Chống spam: tối đa 100 đơn / 10 phút cho một địa chỉ mạng (chỉ lưu md5). Đơn lỗi được
  -- rollback nên không bị tính. Không có header (gọi trực tiếp trong DB) thì bỏ qua.
  v_headers := nullif(current_setting('request.headers', true), '')::json;
  v_ip_hash := md5(coalesce(
    nullif(btrim(v_headers->>'cf-connecting-ip'), ''),
    nullif(btrim(split_part(v_headers->>'x-forwarded-for', ',', 1)), '')
  ));
  if v_ip_hash is not null then
    -- Tuần tự hóa theo IP để các yêu cầu đồng thời không cùng lọt qua giới hạn.
    perform pg_advisory_xact_lock(hashtextextended('submit_application:' || v_ip_hash, 0));
    delete from public.application_submit_log l where l.created_at < now() - interval '1 day';
    if (select count(*) from public.application_submit_log l
        where l.ip_hash = v_ip_hash and l.created_at > now() - interval '10 minutes') >= 100 then
      raise exception 'Có quá nhiều đơn gửi từ mạng này. Vui lòng thử lại sau ít phút.';
    end if;
    insert into public.application_submit_log (ip_hash) values (v_ip_hash);
  end if;

  begin
    insert into public.applications (campaign_id, position_id, full_name, email, phone, student_code, class_name, facebook_url)
    values (v_campaign_id, v_position_id, v_full_name, v_email, v_phone, v_student_code, v_class_name, v_facebook_url)
    returning id, tracking_token into v_app_id, v_token;
  exception when unique_violation then
    raise exception 'Email này đã nộp đơn cho vị trí này.';
  end;

  insert into public.application_answers (application_id, question_id, answer_text, answer_json)
  select v_app_id, q.id, a->>'text', a->'json'
  from jsonb_array_elements(p_answers) a
  join public.form_questions q on q.id = (a->>'question_id')::uuid
  where q.form_id = v_form_id and q.field_key is null;

  select q.id into v_availability_question_id
  from public.form_questions q
  where q.form_id = v_form_id
    and q.field_key is null
    and lower(btrim(q.question_text)) = lower('Thời gian có thể tham gia phỏng vấn')
  order by q.order_index, q.id limit 1;

  if v_availability_question_id is not null then
    select a->'json' into v_choice
    from jsonb_array_elements(p_answers) a
    where (a->>'question_id')::uuid = v_availability_question_id;

    -- Đã chọn ca thì luôn kiểm tra, kể cả khi không còn ca nào trống (không âm thầm bỏ ca).
    -- Không chọn mà vẫn còn ca trống thì báo lỗi như cũ.
    if v_has_sessions
       or (jsonb_typeof(v_choice) = 'array' and v_choice <> '[]'::jsonb) then
      if jsonb_typeof(v_choice) = 'array' and jsonb_array_length(v_choice) = 1 then
        begin
          v_session_id := (v_choice->>0)::uuid;
        exception when invalid_text_representation then
          raise exception 'Ca phỏng vấn đã chọn không hợp lệ';
        end;
      end if;

      -- Khóa dòng ca trước khi đếm: hai người nộp cùng lúc thì người sau thấy ca đã đầy.
      select s.capacity into v_capacity
      from public.interview_sessions s
      where s.id = v_session_id and s.campaign_id = v_campaign_id
        and s.position_id = v_position_id and s.round = 1 and s.end_time >= now()
      for update;
      if not found then
        raise exception 'Ca phỏng vấn đã chọn không hợp lệ';
      end if;
      if v_capacity is not null and v_capacity <= (
        select count(*) from public.interview_assignments ia
        where ia.session_id = v_session_id and ia.status in ('scheduled', 'attended')
      ) then
        raise exception 'Ca phỏng vấn này vừa đủ người. Hãy chọn ca khác.';
      end if;

      insert into public.interview_assignments (application_id, session_id)
      values (v_app_id, v_session_id) on conflict (application_id, session_id) do nothing;
    end if;
  end if;

  return v_token;
end;
$$;

revoke all on function public.submit_application(uuid, jsonb) from public;
grant execute on function public.submit_application(uuid, jsonb) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. admit_applications
-- ---------------------------------------------------------------------------
create or replace function public.admit_applications(p_application_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_app record;
  v_student_code text;
  v_email text;
  v_member_id uuid;
  v_member_role public.club_role;
  v_admitted int := 0;
  v_active boolean;
  v_locked int := 0;
begin
  if auth.uid() is null then
    raise exception 'Bạn cần đăng nhập để kết nạp ứng viên';
  end if;

  if p_application_ids is null then
    raise exception 'Danh sách đơn ứng tuyển không hợp lệ';
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_ids
  from unnest(p_application_ids) x
  where x is not null;

  if exists (
    select 1
    from public.applications a
    join public.recruitment_campaigns c on c.id = a.campaign_id
    where a.id = any (v_ids)
      and not public.has_club_permission(c.club_id, 'recruitment')
  ) then
    raise exception 'Bạn không có quyền kết nạp ứng viên của CLB này';
  end if;

  for v_app in
    select a.id, a.full_name, a.email, a.phone, a.student_code, a.class_name, a.facebook_url,
           c.club_id, p.team_id
    from public.applications a
    join public.recruitment_campaigns c on c.id = a.campaign_id
    join public.recruitment_positions p on p.id = a.position_id
    where a.id = any (v_ids)
      and a.status = 'passed'
      and a.admitted_member_id is null
    order by a.submitted_at, a.id
    for update of a
  loop
    v_student_code := nullif(btrim(v_app.student_code), '');
    v_email := lower(nullif(btrim(v_app.email), ''));
    v_member_id := null;

    -- Trùng mã sinh viên hoặc email trong CLB thì gắn vào thành viên sẵn có.
    select m.id into v_member_id
    from public.club_members m
    where m.club_id = v_app.club_id
      and ((v_student_code is not null and m.student_code = v_student_code)
        or (v_email is not null and lower(m.email) = v_email))
    order by (m.student_code = v_student_code) desc nulls last, m.created_at
    limit 1;

    if v_member_id is null then
      begin
        insert into public.club_members (
          club_id, team_id, role, student_code, full_name, class_name, email, phone, facebook_url
        )
        values (
          v_app.club_id,
          v_app.team_id,
          'member',
          v_student_code,
          coalesce(nullif(btrim(v_app.full_name), ''), 'Chưa rõ họ tên'),
          nullif(btrim(v_app.class_name), ''),
          v_email,
          nullif(btrim(v_app.phone), ''),
          case when v_app.facebook_url ~ '^https://(www\.|m\.|web\.)?(facebook|fb)\.com/.+'
            then v_app.facebook_url end
        )
        returning id into v_member_id;
      exception when unique_violation then
        -- Có phiên khác vừa tạo cùng thành viên: dùng lại.
        select m.id into v_member_id
        from public.club_members m
        where m.club_id = v_app.club_id
          and ((v_student_code is not null and m.student_code = v_student_code)
            or (v_email is not null and lower(m.email) = v_email))
        order by (m.student_code = v_student_code) desc nulls last, m.created_at
        limit 1;
      end;
    end if;

    if v_member_id is null then
      raise exception 'Không thể kết nạp ứng viên: dữ liệu thành viên bị trùng';
    end if;

    -- Đợt 6: ứng viên vào vị trí của một ban thì ban đó được THÊM vào tập ban của thành viên
    -- (kể cả thành viên sẵn có). Ban chính chỉ đặt khi đang null.
    -- Đợt 7: thành viên là owner/admin mà người gọi không phải Chủ nhiệm thì không đụng tới ban.
    select m.role, m.is_active into v_member_role, v_active from public.club_members m where m.id = v_member_id;
    if v_app.team_id is not null
       and (v_member_role = 'member' or public.is_club_head(v_app.club_id)) then
      insert into public.club_member_teams (member_id, team_id)
      values (v_member_id, v_app.team_id)
      on conflict do nothing;
      update public.club_members m
      set team_id = v_app.team_id
      where m.id = v_member_id and m.team_id is null;
    end if;

    update public.applications a
    set admitted_member_id = v_member_id
    where a.id = v_app.id;

    v_admitted := v_admitted + 1;
    -- Gắn vào hồ sơ đang khóa: chỉ đếm để báo, không tự mở khóa.
    if not v_active then
      v_locked := v_locked + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'admitted', v_admitted,
    'skipped', cardinality(v_ids) - v_admitted,
    'locked', v_locked
  );
end;
$$;

revoke all on function public.admit_applications(uuid[]) from public, anon;
grant execute on function public.admit_applications(uuid[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. create_application_form_from_template
-- ---------------------------------------------------------------------------
create or replace function public.create_application_form_from_template(
  p_position_id uuid,
  p_template_id uuid,
  p_name text,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club_id uuid;
  v_form_id uuid;
  v_form jsonb;
  v_questions jsonb;
  v_next_order int;
begin
  if auth.uid() is null then
    raise exception 'Bạn cần đăng nhập để tạo biểu mẫu';
  end if;

  if nullif(btrim(p_name), '') is null then
    raise exception 'Tên biểu mẫu không được để trống';
  end if;

  select c.club_id into v_club_id
  from public.recruitment_positions p
  join public.recruitment_campaigns c on c.id = p.campaign_id
  where p.id = p_position_id;

  if v_club_id is null or not public.has_club_permission(v_club_id, 'recruitment') then
    raise exception 'Bạn không có quyền tạo biểu mẫu cho vị trí này';
  end if;

  if not exists (select 1 from public.form_templates t where t.id = p_template_id) then
    raise exception 'Template không tồn tại hoặc bạn không có quyền truy cập';
  end if;

  insert into public.application_forms (position_id, source_template_id, name, description)
  values (p_position_id, p_template_id, btrim(p_name), nullif(btrim(p_description), ''))
  returning id into v_form_id;

  -- Mẫu thiếu họ tên / email thì thêm vào đầu biểu mẫu.
  insert into public.form_questions (
    form_id, question_text, question_type, field_key, is_required, order_index
  )
  select v_form_id, d.question_text, 'text', d.field_key, true,
         row_number() over (order by d.pos)::int - 1
  from (values (1, 'full_name', 'Họ và tên'), (2, 'email', 'Email')) as d(pos, field_key, question_text)
  where not exists (
    select 1 from public.form_template_questions q
    where q.template_id = p_template_id and q.field_key = d.field_key
  );

  select coalesce(max(q.order_index) + 1, 0) into v_next_order
  from public.form_questions q where q.form_id = v_form_id;

  insert into public.form_questions (
    form_id, question_text, question_type, field_key, options, is_required, order_index
  )
  select
    v_form_id, q.question_text, q.question_type, q.field_key, q.options, q.is_required,
    v_next_order + row_number() over (order by q.order_index, q.created_at, q.id)::int - 1
  from public.form_template_questions q
  where q.template_id = p_template_id
    and lower(btrim(q.question_text)) <> lower('Thời gian có thể tham gia phỏng vấn')
  order by q.order_index, q.created_at, q.id;

  select coalesce(max(q.order_index) + 1, 0) into v_next_order
  from public.form_questions q where q.form_id = v_form_id;

  insert into public.form_questions (
    form_id, question_text, question_type, field_key, is_required, order_index
  )
  values (
    v_form_id, 'Thời gian có thể tham gia phỏng vấn', 'long_text', null, true, v_next_order
  );

  select to_jsonb(f) into v_form
  from public.application_forms f where f.id = v_form_id;

  select coalesce(jsonb_agg(to_jsonb(q) order by q.order_index, q.id), '[]'::jsonb)
  into v_questions
  from public.form_questions q where q.form_id = v_form_id;

  return jsonb_build_object('form', v_form, 'questions', v_questions);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. save_term_roles
-- ---------------------------------------------------------------------------
-- security invoker: RLS và trigger sẵn có vẫn áp dụng. RLS lọc update/delete thì im lặng 0 dòng
-- nên phải tự kiểm tra quyền (is_club_head, đúng như policy ghi của club_term_roles).
create or replace function public.save_term_roles(p_term_id uuid, p_roles jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_club_id uuid;
  v_status text;
begin
  select t.club_id, t.status into v_club_id, v_status
  from public.club_terms t where t.id = p_term_id;

  if v_status is distinct from 'draft' then
    raise exception 'Chỉ sửa được danh sách của nhiệm kỳ nháp';
  end if;

  if not public.is_club_head(v_club_id) then
    raise exception 'Chỉ Chủ nhiệm được sửa danh sách nhiệm kỳ';
  end if;

  -- Khóa nhiệm kỳ; nếu vừa được kích hoạt ở phiên khác thì không còn dòng nào.
  perform 1 from public.club_terms t where t.id = p_term_id and t.status = 'draft' for update;
  if not found then
    raise exception 'Chỉ sửa được danh sách của nhiệm kỳ nháp';
  end if;

  if p_roles is null or jsonb_typeof(p_roles) <> 'array' then
    raise exception 'Danh sách nhiệm kỳ không hợp lệ';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_roles) e
    group by (e->>'member_id')::uuid having count(*) > 1
  ) then
    raise exception 'Một người không thể có hai dòng trong danh sách';
  end if;

  if (select count(*) from jsonb_array_elements(p_roles) e where (e->>'is_head')::boolean) > 1 then
    raise exception 'Mỗi nhiệm kỳ chỉ có một Chủ nhiệm';
  end if;

  -- Bỏ cờ trước để đổi Chủ nhiệm không đụng unique index.
  update public.club_term_roles r set is_head = false
  where r.term_id = p_term_id and r.is_head;

  delete from public.club_term_roles r
  where r.term_id = p_term_id
    and not exists (
      select 1 from jsonb_array_elements(p_roles) e
      where (e->>'member_id')::uuid = r.member_id
    );

  insert into public.club_term_roles (term_id, member_id, role, title, team_id, permissions, is_head)
  select p_term_id,
         (e->>'member_id')::uuid,
         (e->>'role')::public.club_role,
         nullif(btrim(e->>'title'), ''),
         nullif(e->>'team_id', '')::uuid,
         array(select jsonb_array_elements_text(
           case when jsonb_typeof(e->'permissions') = 'array' then e->'permissions' else '[]'::jsonb end)),
         coalesce((e->>'is_head')::boolean, false)
  from jsonb_array_elements(p_roles) e
  on conflict (term_id, member_id) do update
  set role = excluded.role,
      title = excluded.title,
      team_id = excluded.team_id,
      permissions = excluded.permissions,
      is_head = excluded.is_head;
end;
$$;

revoke all on function public.save_term_roles(uuid, jsonb) from public, anon;
grant execute on function public.save_term_roles(uuid, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Sửa link bài của việc đã giao (L10)
-- ---------------------------------------------------------------------------
-- Ai sửa được việc vẫn do policy quyết định; định dạng link vẫn do check tasks_post_url_format.
grant update (post_url) on public.tasks to authenticated;

commit;
