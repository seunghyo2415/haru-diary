-- =====================================================================
--  하루한장 일기 · Supabase 설정 (1/2)
--  Supabase 대시보드 → SQL Editor → New query 에 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전합니다.
-- =====================================================================


-- ---------- 프로필 ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  friend_code text not null unique,
  created_at timestamptz not null default now()
);

create or replace function public.gen_friend_code() returns text
language plpgsql as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where friend_code = c);
  end loop;
  return c;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nickname, friend_code)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''), split_part(new.email, '@', 1), '친구'), 20),
    public.gen_friend_code()
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 친구 ----------
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index if not exists friendships_pair on public.friendships
  (least(requester, addressee), greatest(requester, addressee));

-- 친구 글 알림을 받을지 (받는 사람이 친구별로 정함)
create table if not exists public.friend_prefs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  notify_posts boolean not null default true,
  primary key (user_id, friend_id)
);

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

-- ---------- 공유된 일기 ----------
create table if not exists public.shared_entries (
  id uuid primary key,
  author uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  title text not null default '' check (char_length(title) <= 100),
  body text not null default '' check (char_length(body) <= 20000),
  mood text,
  weather text,
  visibility text not null check (visibility in ('friends', 'selected')),
  photos text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (author, date)
);
create index if not exists shared_entries_author_date on public.shared_entries (author, date desc);

-- '친구 골라서' 공개일 때 볼 수 있는 친구
create table if not exists public.entry_audience (
  entry_id uuid not null references public.shared_entries (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (entry_id, user_id)
);

create or replace function public.can_view_entry(e uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.shared_entries s
    where s.id = e
      and (
        s.author = uid
        or (public.are_friends(s.author, uid)
            and (s.visibility = 'friends'
                 or exists (select 1 from public.entry_audience a where a.entry_id = s.id and a.user_id = uid)))
      )
  );
$$;

-- ---------- 댓글 / 본 기록 ----------
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.shared_entries (id) on delete cascade,
  author uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists comments_entry on public.comments (entry_id, created_at);

create table if not exists public.entry_views (
  entry_id uuid not null references public.shared_entries (id) on delete cascade,
  viewer uuid not null references public.profiles (id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at timestamptz not null default now(),
  view_count int not null default 1,
  primary key (entry_id, viewer)
);

-- ---------- 알림 ----------
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,               -- entry | comment | friend_request | friend_accept
  actor uuid references public.profiles (id) on delete cascade,
  entry_id uuid references public.shared_entries (id) on delete cascade,
  body text not null default '',
  read boolean not null default false,
  pushed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user on public.notifications (user_id, created_at desc);
create index if not exists notifications_unpushed on public.notifications (created_at) where not pushed;

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- 알람(일기 쓰기 알림)
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  at_time time not null,
  label text not null default '' check (char_length(label) <= 60),
  repeat text not null default 'daily' check (repeat in ('once', 'daily', 'weekly', 'biweekly')),
  days int[] not null default '{0,1,2,3,4,5,6}',   -- 0=일 … 6=토
  start_date date not null default (now() at time zone 'Asia/Seoul')::date,
  tz text not null default 'Asia/Seoul',
  enabled boolean not null default true,
  last_sent_on date,
  created_at timestamptz not null default now()
);
create index if not exists reminders_user on public.reminders (user_id);

-- 서버 전용 설정값 (푸시 키 등). RLS 켜고 정책 없음 → 앱에서는 못 읽음
create table if not exists public.app_config (
  key text primary key,
  value text not null
);

-- =====================================================================
--  접근 권한 (RLS)
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.friend_prefs enable row level security;
alter table public.shared_entries enable row level security;
alter table public.entry_audience enable row level security;
alter table public.comments enable row level security;
alter table public.entry_views enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reminders enable row level security;
alter table public.app_config enable row level security;

-- 정책은 다시 실행해도 되도록 지우고 만든다
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in
             ('profiles','friendships','friend_prefs','shared_entries','entry_audience','comments',
              'entry_views','notifications','push_subscriptions','reminders','app_config')
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- 프로필: 나, 그리고 친구(신청 중 포함) 사이만 서로 보임
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.friendships f
    where (f.requester = auth.uid() and f.addressee = profiles.id)
       or (f.addressee = auth.uid() and f.requester = profiles.id)));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- 친구 관계: 당사자만 보고, 지울 수 있음 (신청/수락은 함수로)
create policy friendships_select on public.friendships for select to authenticated
  using (requester = auth.uid() or addressee = auth.uid());
create policy friendships_delete on public.friendships for delete to authenticated
  using (requester = auth.uid() or addressee = auth.uid());

create policy friend_prefs_all on public.friend_prefs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 일기: 볼 수 있는 사람만 보이고, 쓰기·지우기는 작성자만
create policy shared_select on public.shared_entries for select to authenticated
  using (public.can_view_entry(id, auth.uid()));
create policy shared_delete on public.shared_entries for delete to authenticated
  using (author = auth.uid());

create policy audience_select on public.entry_audience for select to authenticated using (
  user_id = auth.uid()
  or exists (select 1 from public.shared_entries s where s.id = entry_id and s.author = auth.uid()));

create policy comments_select on public.comments for select to authenticated
  using (public.can_view_entry(entry_id, auth.uid()));
create policy comments_insert on public.comments for insert to authenticated
  with check (author = auth.uid() and public.can_view_entry(entry_id, auth.uid()));
create policy comments_delete on public.comments for delete to authenticated using (
  author = auth.uid()
  or exists (select 1 from public.shared_entries s where s.id = entry_id and s.author = auth.uid()));

-- 본 기록: 일기 주인과 본 사람 자신만 보임 (기록은 함수로)
create policy views_select on public.entry_views for select to authenticated using (
  viewer = auth.uid()
  or exists (select 1 from public.shared_entries s where s.id = entry_id and s.author = auth.uid()));

create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy push_all on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy reminders_all on public.reminders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 알림 행은 읽음 표시만 바꿀 수 있게
revoke update on public.notifications from authenticated;
grant update (read) on public.notifications to authenticated;
revoke update on public.profiles from authenticated;
grant update (nickname) on public.profiles to authenticated;

-- =====================================================================
--  앱에서 부르는 함수
-- =====================================================================

-- 친구 코드로 친구 신청 (상대가 이미 나에게 신청했으면 바로 친구가 됨)
create or replace function public.request_friend(code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  target uuid;
  f public.friendships;
begin
  if me is null then raise exception 'not signed in'; end if;
  select id into target from public.profiles where friend_code = upper(trim(code));
  if target is null then return 'not_found'; end if;
  if target = me then return 'self'; end if;
  select * into f from public.friendships
   where least(requester, addressee) = least(me, target) and greatest(requester, addressee) = greatest(me, target);
  if found then
    if f.status = 'accepted' then return 'already'; end if;
    if f.addressee = me then
      update public.friendships set status = 'accepted' where id = f.id;
      insert into public.notifications (user_id, kind, actor, body)
        values (target, 'friend_accept', me, '');
      return 'accepted';
    end if;
    return 'pending';
  end if;
  insert into public.friendships (requester, addressee) values (me, target);
  insert into public.notifications (user_id, kind, actor, body) values (target, 'friend_request', me, '');
  return 'requested';
end $$;

create or replace function public.accept_friend(other uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.friendships set status = 'accepted'
   where requester = other and addressee = auth.uid() and status = 'pending';
  if found then
    insert into public.notifications (user_id, kind, actor, body) values (other, 'friend_accept', auth.uid(), '');
  end if;
end $$;

-- 내 친구 목록 (+신청 상태, 알림 받기 설정)
create or replace function public.my_friends()
returns table (id uuid, nickname text, status text, incoming boolean, notify_posts boolean, since timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.nickname, f.status, (f.addressee = auth.uid()) as incoming,
         coalesce(fp.notify_posts, true), f.created_at
  from public.friendships f
  join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  left join public.friend_prefs fp on fp.user_id = auth.uid() and fp.friend_id = p.id
  where f.requester = auth.uid() or f.addressee = auth.uid()
  order by f.status, p.nickname;
$$;

-- 공유 일기 저장(새로 쓰기 / 고치기). 새로 볼 수 있게 된 친구에게만 알림
create or replace function public.save_shared_entry(
  p_id uuid, p_date date, p_title text, p_body text, p_mood text, p_weather text,
  p_visibility text, p_audience uuid[], p_photos text[]
) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  owner uuid;
  nick text;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_visibility not in ('friends', 'selected') then raise exception 'bad visibility'; end if;
  select author into owner from public.shared_entries where id = p_id;
  if owner is not null and owner <> me then raise exception 'not yours'; end if;
  -- 같은 날짜에 다른 id 로 올라간 예전 글이 있으면 정리
  delete from public.shared_entries where author = me and date = p_date and id <> p_id;

  insert into public.shared_entries as s (id, author, date, title, body, mood, weather, visibility, photos)
  values (p_id, me, p_date, coalesce(p_title, ''), coalesce(p_body, ''), p_mood, p_weather, p_visibility, coalesce(p_photos, '{}'))
  on conflict (id) do update set
    title = excluded.title, body = excluded.body, mood = excluded.mood, weather = excluded.weather,
    visibility = excluded.visibility, photos = excluded.photos, updated_at = now();

  delete from public.entry_audience where entry_id = p_id;
  if p_visibility = 'selected' then
    insert into public.entry_audience (entry_id, user_id)
    select p_id, u from unnest(coalesce(p_audience, '{}')) u
    where public.are_friends(me, u)
    on conflict do nothing;
  end if;

  select nickname into nick from public.profiles where id = me;
  insert into public.notifications (user_id, kind, actor, entry_id, body)
  select fr.fid, 'entry', me, p_id, coalesce(nullif(p_title, ''), left(p_body, 40))
  from (
    select case when requester = me then addressee else requester end as fid
    from public.friendships where status = 'accepted' and (requester = me or addressee = me)
  ) fr
  where public.can_view_entry(p_id, fr.fid)
    and coalesce((select notify_posts from public.friend_prefs where user_id = fr.fid and friend_id = me), true)
    and not exists (select 1 from public.notifications n
                    where n.user_id = fr.fid and n.entry_id = p_id and n.kind = 'entry');
end $$;

-- 친구 일기를 열었을 때 "본 기록" 남기기
create or replace function public.record_view(p_entry uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_view_entry(p_entry, auth.uid()) then return; end if;
  if exists (select 1 from public.shared_entries where id = p_entry and author = auth.uid()) then return; end if;
  insert into public.entry_views (entry_id, viewer) values (p_entry, auth.uid())
  on conflict (entry_id, viewer) do update
    set last_viewed_at = now(), view_count = public.entry_views.view_count + 1;
end $$;

-- 댓글이 달리면 일기 주인과 그 일기에 댓글 단 사람들에게 알림
create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, kind, actor, entry_id, body)
  select distinct u, 'comment', new.author, new.entry_id, left(new.body, 60)
  from (
    select author as u from public.shared_entries where id = new.entry_id
    union select author from public.comments where entry_id = new.entry_id
  ) t
  where u <> new.author and public.can_view_entry(new.entry_id, u);
  return new;
end $$;
drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_comment();

-- 푸시 공개키 (서버 함수가 처음 실행될 때 자동으로 만들어짐)
create or replace function public.vapid_public_key() returns text
language sql stable security definer set search_path = public as $$
  select value from public.app_config where key = 'vapid_public';
$$;

-- 함수 실행 권한
revoke execute on function public.request_friend(text), public.accept_friend(uuid), public.my_friends(),
  public.save_shared_entry(uuid, date, text, text, text, text, text, uuid[], text[]), public.record_view(uuid),
  public.vapid_public_key(), public.are_friends(uuid, uuid), public.can_view_entry(uuid, uuid) from public, anon;
grant execute on function public.request_friend(text), public.accept_friend(uuid), public.my_friends(),
  public.save_shared_entry(uuid, date, text, text, text, text, text, uuid[], text[]), public.record_view(uuid),
  public.vapid_public_key(), public.are_friends(uuid, uuid), public.can_view_entry(uuid, uuid) to authenticated;

-- =====================================================================
--  사진 저장소 (diary-photos, 비공개)  경로: {작성자 id}/{일기 id}/{파일}
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diary-photos', 'diary-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists diary_photos_select on storage.objects;
drop policy if exists diary_photos_insert on storage.objects;
drop policy if exists diary_photos_delete on storage.objects;
create policy diary_photos_select on storage.objects for select to authenticated using (
  bucket_id = 'diary-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (case when (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then public.can_view_entry(((storage.foldername(name))[2])::uuid, auth.uid()) else false end)));
create policy diary_photos_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'diary-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy diary_photos_delete on storage.objects for delete to authenticated using (
  bucket_id = 'diary-photos' and (storage.foldername(name))[1] = auth.uid()::text);
