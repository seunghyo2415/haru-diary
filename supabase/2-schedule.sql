-- =====================================================================
--  하루한장 일기 · Supabase 설정 (2/2)  —  알림 서버(tick)를 1분마다 실행
--  알림 서버 함수(tick)를 먼저 배포한 뒤, SQL Editor 에서 Run.
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 알림 서버만 아는 비밀값 (자동 생성)
insert into public.app_config (key, value)
values ('tick_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

select cron.unschedule(jobid) from cron.job where jobname = 'diary-tick';
select cron.schedule('diary-tick', '* * * * *', $job$
  select net.http_post(
    url := '__PROJECT_URL__/functions/v1/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-tick-secret', (select value from public.app_config where key = 'tick_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000);
$job$);

-- 오래된 알림 정리 (매일 새벽 4시, 90일 지난 것)
select cron.unschedule(jobid) from cron.job where jobname = 'diary-cleanup';
select cron.schedule('diary-cleanup', '0 19 * * *', $job$
  delete from public.notifications where created_at < now() - interval '90 days';
$job$);
