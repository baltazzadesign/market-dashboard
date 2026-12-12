create table public.balta_radar (
 trade_date date not null, minute int not null check(minute between 540 and 930),
 stocks jsonb not null check(jsonb_typeof(stocks)='array'),
 captured_at timestamptz not null default now(),
 primary key(trade_date,minute)
);
alter table public.balta_radar enable row level security;
revoke all on public.balta_radar from public, anon, authenticated;
grant select,insert on public.balta_radar to service_role;
-- Separate signing context from member alerts. The endpoint handles holidays.
select cron.schedule('balta-turnover-radar','*/5 0-6 * * 1-5',$job$
 with stamp as (select floor(extract(epoch from now()))::bigint::text as ts)
 select net.http_post(
  url := 'https://www.baltatool.com/api/desk/radar',
  headers := jsonb_build_object('Content-Type','application/json','x-balta-at',ts,
   'x-balta-proof',encode(extensions.hmac('radar:'||ts,config->>'secret','sha256'),'hex')),
  body := '{}'::jsonb,timeout_milliseconds := 48000
 ) from public.balta_dispatch,stamp where id='scheduler'
 and (now() at time zone 'Asia/Seoul')::time between '09:05'::time and '15:30:59'::time
$job$);
