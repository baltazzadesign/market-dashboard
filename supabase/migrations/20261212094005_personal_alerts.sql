create extension if not exists pg_net with schema extensions;
-- KST regular session. Remain idle unless somebody opted in. No long-lived credential in job or queue.
select cron.schedule('balta-personal-alerts','* 0-6 * * 1-5',$job$
 with stamp as (select floor(extract(epoch from now()))::bigint::text as ts)
 select net.http_post(
  url := 'https://www.baltatool.com/api/desk/tick',
  headers := jsonb_build_object('Content-Type','application/json','x-balta-at',ts,
   'x-balta-proof',encode(extensions.hmac(ts,config->>'secret','sha256'),'hex')),
  body := '{}'::jsonb,timeout_milliseconds := 55000
 ) from public.balta_dispatch,stamp where id='scheduler' and (now() at time zone 'Asia/Seoul')::time < '15:32'::time
 and exists (select 1 from public.balta_desk where slot='alerts' and payload->>'enabled'='true')
$job$);
select cron.schedule('balta-clear-tick-locks','45 7 * * 1-5',$job$
 delete from public.balta_dispatch where id like 'tick-%' and substring(id from 6 for 10) <= to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD')
$job$);
