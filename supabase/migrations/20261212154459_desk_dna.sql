-- Authenticated server readers only. No snapshots of user lists or order data.
create table public.balta_capacity(
 day date primary key, db_bytes bigint not null, logs_bytes bigint not null,
 sampled_at timestamptz not null default now()
);
create table public.balta_signal_audit(
 member_id uuid not null references public.balta_members(id) on delete cascade,
 trade_date date not null, code text not null check(code ~ '^[0-9]{6}$'),
 minute int not null check(minute between 540 and 929),
 price numeric not null check(price>0),
 p5 numeric, p15 numeric, p30 numeric, p60 numeric,
 primary key(member_id,trade_date,code,minute)
);
create index balta_signal_due on public.balta_signal_audit(trade_date,minute);
alter table public.balta_capacity enable row level security;
alter table public.balta_signal_audit enable row level security;
revoke all on public.balta_capacity,public.balta_signal_audit from public,anon,authenticated;
grant select on public.balta_capacity to service_role;
grant select,insert on public.balta_signal_audit to service_role;
grant update(p5,p15,p30,p60) on public.balta_signal_audit to service_role;

insert into public.balta_capacity(day,db_bytes,logs_bytes)
 values ((now() at time zone 'Asia/Seoul')::date,pg_database_size(current_database()),pg_total_relation_size('public.logs'));
select cron.schedule('balta-storage-trend','7 14 * * *',$job$
 insert into public.balta_capacity(day,db_bytes,logs_bytes)
 values ((now() at time zone 'Asia/Seoul')::date,pg_database_size(current_database()),pg_total_relation_size('public.logs'))
 on conflict(day) do update set db_bytes=excluded.db_bytes,logs_bytes=excluded.logs_bytes,sampled_at=now();
 delete from public.balta_limits where window_start<now()-interval '30 days';
$job$);

create function public.balta_dna_history()
returns jsonb language sql stable security invoker set search_path='' as $$
 with latest as materialized (
  select createdat as d,kospi as k,kosdaq as q,up,down,flat,foreignflow as f,instflow as i,
    marketstate as state, (market_data->'kospi'->>'changePct')::numeric as pct,
    (market_data->'kospi'->>'turnover')::numeric+(market_data->'kosdaq'->>'turnover')::numeric as money
  from public.logs where "time"='15:30' and kospi>0 and kosdaq>0 order by createdat desc limit 100
 ), industry as (
  select m.trade_date as d, s->>'name' as label, (s->>'turnoverRaw')::numeric as money,
   row_number() over (partition by m.trade_date order by (s->>'turnoverRaw')::numeric desc, s->>'code') as rn
  from public.market_sector_daily m join latest l on l.d=m.trade_date
  cross join lateral jsonb_array_elements(m.sectors) s
  where m.market='kospi' and m."time"='15:30' and s->>'code' between '0005' and '0030' and s->>'code'<>'0027'
  and (s->>'turnoverRaw')::numeric>0
 ), top3 as (
  select d,jsonb_agg(label order by rn) filter(where rn<=3) as leaders,
   round(100*sum(money) filter(where rn<=3)/nullif(sum(money),0),2) as concentration
   from industry group by d having count(*)>=8
 )
 select coalesce(jsonb_agg(to_jsonb(l)||jsonb_build_object('leaders',t.leaders,'concentration',t.concentration) order by l.d),'[]'::jsonb)
 from latest l left join top3 t using(d)
$$;

-- Only project fund flows for symbols with archived, matched closing prices.
create function public.balta_dna_prices()
returns jsonb language sql stable security invoker set search_path='' as $$
 with days as materialized (
  select distinct trade_date as d from public.balta_ai_portfolio_bars order by 1 desc limit 34
 ), flow as materialized (
  select h.date as d, j.key as code, j.value->>'name' as label, j.value->>'market' as market,
   (j.value->'net'->>1)::numeric as f,(j.value->'net'->>2)::numeric as i
  from public.investor_flow_history h join days on days.d=h.date
  cross join lateral jsonb_each(h.snapshot->'stocks') j
 )
 select coalesce(jsonb_agg(jsonb_build_array(b.trade_date,b.stock_code,f.label,f.market,b.close,f.f,f.i)
 order by b.trade_date,b.stock_code),'[]'::jsonb)
 from public.balta_ai_portfolio_bars b join days d on b.trade_date=d.d
 left join flow f on f.d=b.trade_date and f.code=b.stock_code
 where b.close>0
$$;
revoke all on function public.balta_dna_history(),public.balta_dna_prices() from public,anon,authenticated;
grant execute on function public.balta_dna_history(),public.balta_dna_prices() to service_role;
