-- Private, additive market archives. Keep the original collectors independent.
create table public.balta_sector_frames(
 trade_date date not null, market text not null, "time" text not null,
 sectors jsonb not null, primary key(trade_date,market,"time")
);
create table public.balta_editions(
 trade_date date primary key, payload jsonb not null, updated_at timestamptz not null default now()
);
create table public.balta_metrics(
 day date not null, release text not null, kind text not null,
 hits bigint not null, updated_at timestamptz not null default now(),
 primary key(day,release,kind)
);
alter table public.balta_sector_frames enable row level security;
alter table public.balta_editions enable row level security;
alter table public.balta_metrics enable row level security;
revoke all on public.balta_sector_frames,public.balta_editions,public.balta_metrics from public,anon,authenticated;
grant select on public.balta_sector_frames,public.balta_editions to service_role;
grant select,insert,update on public.balta_metrics to service_role;
create function public.balta_count(build text, category text, amount int)
returns void language sql security invoker set search_path='' as $$
 insert into public.balta_metrics(day,release,kind,hits)
 select (now() at time zone 'Asia/Seoul')::date, left(build,12),category,amount
 where amount between 1 and 5000 and category in ('request','http','browser','server','radar','retry')
 on conflict(day,release,kind) do update set hits=public.balta_metrics.hits+excluded.hits,updated_at=now()
$$;
revoke all on function public.balta_count(text,text,int) from public,anon,authenticated;
grant execute on function public.balta_count(text,text,int) to service_role;

-- Sample the last known sector clock without writing to the source or repeating stale rows.
select cron.schedule('balta-sector-history','2-57/5 0-6 * * 1-5',$job$
 insert into public.balta_sector_frames(trade_date,market,"time",sectors)
 select trade_date,market,"time",sectors from public.market_sector_daily
 where trade_date=(now() at time zone 'Asia/Seoul')::date
 and "time" between '09:00' and '15:30' and jsonb_array_length(sectors)>0
 on conflict do nothing
$job$);

create function public.balta_make_edition(d date)
returns void language sql security invoker set search_path='' as $$
 with closing as (
  select * from public.logs where createdat=d and "time"='15:30' and kospi>0 and kosdaq>0
  order by id desc limit 1
 ), ranked as (
  select s->>'name' as label, m.market, (s->>'change')::numeric as rate
  from public.market_sector_daily m cross join lateral jsonb_array_elements(m.sectors) s
  where m.trade_date=d and m."time"='15:30' and s->>'change' is not null
  and s->>'name' !~ '(대형주|중형주|소형주|종합|코스피|코스닥|KOSPI|KOSDAQ)'
  order by rate desc,label limit 5
 ), events as (
  select "time",kospi, kospi-lag(kospi) over(order by "time") as delta,
   ("time"::time - lag("time"::time) over(order by "time")) as gap
  from public.logs where createdat=d and "time" between '09:00' and '15:30' and kospi>0
 ), swings as (
  select "time",delta from events where gap=interval '1 minute' order by abs(delta) desc,"time" limit 2
 )
 insert into public.balta_editions(trade_date,payload)
 select d,jsonb_build_object('date',d,'kospi',c.kospi,'kosdaq',c.kosdaq,'score',c.marketscore,
  'up',c.up,'down',c.down,'foreign',case when c.marketstate like '%FLOW_LIVE%' then c.foreignflow end,
  'institution',case when c.marketstate like '%FLOW_LIVE%' then c.instflow end,
  'sectors',coalesce((select jsonb_agg(r order by rate desc) from ranked r),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(e order by "time") from swings e),'[]'::jsonb),
  'ai',(select jsonb_build_object('count',count(*),'wins',count(*) filter(where return_pct>0),'mean',avg(return_pct))
   from public.balta_ai_outcomes where trade_date=d and horizon=0 and strategy='FLOW_V1' and return_pct is not null))
 from closing c
 on conflict(trade_date) do update set payload=excluded.payload,updated_at=now()
 where public.balta_editions.payload is distinct from excluded.payload
$$;
revoke all on function public.balta_make_edition(date) from public,anon,authenticated;
select cron.schedule('balta-daily-edition','38 6-13 * * 1-5',$job$
 select public.balta_make_edition((now() at time zone 'Asia/Seoul')::date)
$job$);
select public.balta_make_edition(d) from (
 select distinct createdat as d from public.logs where "time"='15:30' order by 1 desc limit 7
) recent;
