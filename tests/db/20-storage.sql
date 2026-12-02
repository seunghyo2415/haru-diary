set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
insert into storage.objects(bucket_id,name) values ('diary-photos','aaaaaaaa-0000-0000-0000-000000000001/11111111-1111-1111-1111-111111111111/p1.jpg');
do $$ begin insert into storage.objects(bucket_id,name) values ('diary-photos','bbbbbbbb-0000-0000-0000-000000000002/x/p.jpg'); raise notice 'BAD'; exception when others then raise notice 'OK: cannot upload into another folder'; end $$;
select as_user('cccccccc-0000-0000-0000-000000000003');
select 'C sees photo', count(*) from storage.objects;
select as_user('dddddddd-0000-0000-0000-000000000004');
select 'D sees photo', count(*) from storage.objects;
