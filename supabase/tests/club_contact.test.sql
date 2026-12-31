begin;
select plan(11);

insert into public.clubs (id, name) values ('00000000-0000-0000-0000-00000000a901', 'CLB test liên hệ');

select is((select contact_phone from public.clubs where id = '00000000-0000-0000-0000-00000000a901'), null, 'CLB mới chưa có hotline');
select lives_ok(
  $$update public.clubs set contact_phone = '+84 (0)325.302-188', contact_name = 'Miss.Nhu', contact_address = 'Hà Nội', contact_email = 'bit.mis@bav.edu.vn' where id = '00000000-0000-0000-0000-00000000a901'$$,
  'nhận thông tin hợp lệ'
);
select lives_ok(
  $$update public.clubs set contact_phone = null, contact_name = null, contact_address = null, contact_email = null where id = '00000000-0000-0000-0000-00000000a901'$$,
  'cho phép để trống'
);
select throws_ok($$update public.clubs set contact_phone = 'gọi Nhu' where id = '00000000-0000-0000-0000-00000000a901'$$, '23514', null, 'hotline phải là số điện thoại');
select throws_ok($$update public.clubs set contact_name = repeat('a', 61) where id = '00000000-0000-0000-0000-00000000a901'$$, '23514', null, 'tên người phụ trách tối đa 60 ký tự');
select throws_ok($$update public.clubs set contact_address = repeat('a', 201) where id = '00000000-0000-0000-0000-00000000a901'$$, '23514', null, 'địa chỉ tối đa 200 ký tự');
select throws_ok($$update public.clubs set contact_email = 'khong-phai-email' where id = '00000000-0000-0000-0000-00000000a901'$$, '23514', null, 'email phải đúng dạng');

select ok(has_column_privilege('anon', 'public.clubs', 'contact_phone', 'select')
          and has_column_privilege('anon', 'public.clubs', 'contact_name', 'select')
          and has_column_privilege('anon', 'public.clubs', 'contact_address', 'select')
          and has_column_privilege('anon', 'public.clubs', 'contact_email', 'select'), 'khách đọc được thông tin liên hệ');
select ok(not has_column_privilege('anon', 'public.clubs', 'contact_phone', 'update'), 'khách không sửa được');
select ok(not has_column_privilege('authenticated', 'public.clubs', 'contact_phone', 'update'), 'tài khoản đăng nhập không ghi thẳng được, phải qua API');
select ok(not has_column_privilege('anon', 'public.clubs', 'mail_sender_user_id', 'select'), 'cột người gửi mail vẫn kín');

select * from finish();
rollback;
