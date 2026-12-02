\set ON_ERROR_STOP 1
insert into auth.users(id,email,raw_user_meta_data) values
 ('aaaaaaaa-0000-0000-0000-000000000001','a@x.com','{"nickname":"승효"}'),
 ('bbbbbbbb-0000-0000-0000-000000000002','b@x.com','{"nickname":"민지"}'),
 ('cccccccc-0000-0000-0000-000000000003','c@x.com','{}'),
 ('dddddddd-0000-0000-0000-000000000004','d@x.com','{"nickname":"모르는사람"}');
select nickname, length(friend_code) from profiles order by nickname;
create temp table codes as select id, friend_code from profiles;
grant select on codes to authenticated;
-- 함수로 "로그인한 사람" 바꾸기
create or replace function as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false); $$;
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select 'A->B', request_friend((select friend_code from codes where id='bbbbbbbb-0000-0000-0000-000000000002'));
select 'A->C', request_friend((select friend_code from codes where id='cccccccc-0000-0000-0000-000000000003'));
select 'A->bad', request_friend('ZZZZZZ');
select 'A sees profiles', count(*) from profiles;  -- 3 (A,B,C), not D
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select 'B friends before', status, incoming from my_friends();
select accept_friend('aaaaaaaa-0000-0000-0000-000000000001');
select as_user('cccccccc-0000-0000-0000-000000000003');
select 'C->A (auto-accept)', request_friend((select friend_code from codes where id='aaaaaaaa-0000-0000-0000-000000000001'));
-- C 는 A 글 알림 끄기
insert into friend_prefs values ('cccccccc-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001',false);
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select 'A friends', nickname, status, notify_posts from my_friends();
-- 1) 친구 모두 공개
select save_shared_entry('11111111-1111-1111-1111-111111111111','2026-12-01','첫 일기','배드민턴 쳤다','happy','sun','friends',null,'{aaaaaaaa-0000-0000-0000-000000000001/11111111-1111-1111-1111-111111111111/p1.jpg}');
-- 2) B 만 골라서
select save_shared_entry('22222222-2222-2222-2222-222222222222','2026-12-02','','비밀 이야기','sad',null,'selected','{bbbbbbbb-0000-0000-0000-000000000002,dddddddd-0000-0000-0000-000000000004}','{}');
select 'audience (D filtered out)', count(*) from entry_audience;
reset role;
select 'notifications', u.nickname, n.kind, n.body from notifications n join profiles u on u.id=n.user_id order by n.id;
set role authenticated;
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select 'B sees', date, title from shared_entries order by date;
select record_view('11111111-1111-1111-1111-111111111111'); select record_view('11111111-1111-1111-1111-111111111111');
insert into comments(entry_id, author, body) values ('11111111-1111-1111-1111-111111111111','bbbbbbbb-0000-0000-0000-000000000002','잘했다!');
select 'B storage photo visible', count(*) from storage.objects;
select as_user('cccccccc-0000-0000-0000-000000000003');
select 'C sees', date from shared_entries order by date;
select record_view('22222222-2222-2222-2222-222222222222');
insert into comments(entry_id, author, body) values ('11111111-1111-1111-1111-111111111111','cccccccc-0000-0000-0000-000000000003','나도!');
select as_user('dddddddd-0000-0000-0000-000000000004');
select 'D sees', count(*) from shared_entries;
select 'D comments', count(*) from comments;
select record_view('11111111-1111-1111-1111-111111111111');
do $$ begin insert into comments(entry_id, author, body) values ('11111111-1111-1111-1111-111111111111','dddddddd-0000-0000-0000-000000000004','몰래'); raise notice 'BAD: D could comment'; exception when others then raise notice 'OK: D blocked from commenting'; end $$;
do $$ begin update shared_entries set body='해킹' ; raise notice 'D update rows ok (should affect 0)'; end $$;
do $$ begin perform save_shared_entry('11111111-1111-1111-1111-111111111111','2026-12-01','x','x',null,null,'friends',null,'{}'); raise notice 'BAD'; exception when others then raise notice 'OK: D cannot overwrite: %', sqlerrm; end $$;
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select 'A views', p.nickname, v.view_count from entry_views v join profiles p on p.id=v.viewer;
select 'A comments', count(*) from comments;
select 'A unread', kind, count(*) from notifications where not read group by kind order by kind;
do $$ begin update notifications set pushed = true; raise notice 'BAD: could change pushed'; exception when others then raise notice 'OK: pushed column protected'; end $$;
update notifications set read = true;
select 'A vapid', vapid_public_key();
-- A 가 고치면서 C 를 대상에 추가 → C 에게만 새 알림
select save_shared_entry('22222222-2222-2222-2222-222222222222','2026-12-02','','비밀 이야기 수정','sad',null,'selected','{bbbbbbbb-0000-0000-0000-000000000002,cccccccc-0000-0000-0000-000000000003}','{}');
reset role;
select 'entry notifs for 2222', u.nickname, count(*) from notifications n join profiles u on u.id=n.user_id where entry_id='22222222-2222-2222-2222-222222222222' and kind='entry' group by 1,2 order by 2;
-- 친구 삭제하면 바로 못 봄
set role authenticated;
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
delete from friendships where requester='aaaaaaaa-0000-0000-0000-000000000001' and addressee='bbbbbbbb-0000-0000-0000-000000000002';
select 'B after unfriend sees', count(*) from shared_entries;
