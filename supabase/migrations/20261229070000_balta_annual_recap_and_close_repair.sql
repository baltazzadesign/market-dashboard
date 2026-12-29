alter table public.balta_signal_audit add column if not exists conditions jsonb;
create or replace function public.balta_recap(y integer)
returns jsonb language sql stable security definer set search_path='' as $$
with span as (select make_date(y,1,1) a,least(make_date(y,12,31),(now() at time zone 'Asia/Seoul')::date) b),
valid as materialized (
 select distinct on (createdat) createdat d,kospi k,kosdaq q,
 case when marketstate like '%BREADTH_LIVE%' then round(100.0*up/nullif(up+down+flat,0),2) end breadth,
 case when marketstate like '%FLOW_LIVE%' then foreignflow end f,
 case when marketstate like '%FLOW_LIVE%' then instflow end i,
 (market_data->'kospi'->>'changePct')::numeric kp,
 (market_data->'kosdaq'->>'changePct')::numeric qp
 from public.logs,span where createdat between a-15 and b and time='15:30' and kospi>0 and kosdaq>0
 and coalesce(market_data->>'session','REGULAR')='REGULAR'
 and extract(isodow from createdat)<6
 and not exists(select 1 from balta_internal.market_holidays h where h.trade_date=createdat)
 and not exists(select 1 from public.futures_calendar c where c.date=createdat and not c.open)
 order by createdat,id desc
), ind as (
 select trade_date d, jsonb_object_agg(s->>'name',(s->>'turnoverRaw')::numeric) amounts
 from public.market_sector_daily m,span,jsonb_array_elements(m.sectors) s
 where trade_date between a and b and m.market='kospi' and m.time='15:30'
 and s->>'code' between '0005' and '0030' and s->>'code'<>'0027' and s->>'name' is not null
 and (s->>'turnoverRaw')::numeric>0 group by trade_date having count(*)>=8
), ranking as (
 select r.date d, s->>'code' code, s->>'name' label, (s->>'net')::numeric net
 from public.investor_rankings r,span,jsonb_array_elements(r.snapshot#>'{groups,foreign:all,buy}') s
 where r.date between a and b and (s->>'net')::numeric>0 and exists(select 1 from valid where d=r.date)
), leaders as (
 select code,max(label) label,count(distinct d) n,sum(net) net from ranking group by code order by n desc,net desc,code limit 5
), lab as (
 select strategy,horizon,count(*) n,avg(return_pct) avg,100.0*count(*) filter(where return_pct>0)/count(*) win
 from public.balta_ai_outcomes,span where trade_date between a and b and exit_date<=b and return_pct is not null
 group by strategy,horizon order by strategy,horizon
)
select jsonb_build_object('days',(select jsonb_agg(to_jsonb(v)||jsonb_build_object('sectors',ind.amounts) order by v.d) from valid v left join ind using(d)),
'leaders',(select jsonb_agg(to_jsonb(l) order by n desc,net desc) from leaders l),
'rankDays',(select count(distinct d) from ranking),'lab',(select jsonb_agg(to_jsonb(l) order by strategy,horizon) from lab l))
$$;
revoke all on function public.balta_recap(integer) from public,anon,authenticated;
grant execute on function public.balta_recap(integer) to service_role;

-- Repair absent daily snapshots only. Never overwrite existing snapshots or synthesize minute bars.
select cron.schedule('balta-repair-daily-close','47 6,11 * * 1-5',$job$
 insert into public.market_daily(trade_date,snapshot,updated_at)
 select distinct on (l.createdat) l.createdat,to_jsonb(l)-'signals',now()
 from public.logs l where l.createdat between (now() at time zone 'Asia/Seoul')::date-14 and (now() at time zone 'Asia/Seoul')::date
 and l.time='15:30' and l.kospi>0 and l.kosdaq>0 and l.market_data->>'session'='REGULAR'
 and extract(isodow from l.createdat)<6
 and not exists(select from balta_internal.market_holidays h where h.trade_date=l.createdat)
 and not exists(select from public.futures_calendar c where c.date=l.createdat and not c.open)
 and not exists(select from public.market_daily m where m.trade_date=l.createdat)
 order by l.createdat,l.id desc on conflict(trade_date) do nothing;
$job$);