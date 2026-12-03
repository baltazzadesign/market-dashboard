-- The cron and worker share one daily status row; preserve individual observations.
create table balta_internal.close_audit_history (
  id bigint generated always as identity primary key,
  trade_date date not null,
  observed_at timestamptz not null default clock_timestamp(),
  result text not null,
  details jsonb not null
);
revoke all on balta_internal.close_audit_history from public, anon, authenticated;

create function balta_internal.record_close_status() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  insert into balta_internal.close_audit_history(trade_date,result,details)
  values(new.trade_date,new.result,new.details);
  return new;
end $$;
revoke all on function balta_internal.record_close_status() from public, anon, authenticated;
create trigger record_close_status after insert or update on public.balta_ai_run_log
for each row when (new.phase='close') execute function balta_internal.record_close_status();

create function balta_internal.close_storage_check(p_day date) returns jsonb
language sql stable set search_path=pg_catalog as $$
with sessions as (
  select d::date dt, row_number() over(order by d desc)-1 horizon
  from generate_series(p_day-30,p_day,interval '1 day') d
  where extract(isodow from d)<=5 and not exists
    (select 1 from balta_internal.market_holidays h where h.trade_date=d::date)
), cohorts as (
  select dt,horizon,strategy from sessions cross join (values ('FLOW_V1'),('FLOW_ACCEL_V1')) v(strategy)
  where horizon in (0,1,3,5)
), frozen as (
  select c.*,s.picks from cohorts c left join public.balta_ai_signals s
    on s.trade_date=c.dt and s.strategy=c.strategy and s.source_date<s.trade_date
    and s.generated_at < (c.dt+time '09:00') at time zone 'Asia/Seoul'
), checks as (
  select f.*,p->>'code' code,
    o.source='KIS_DAILY_ADJUSTED' and o.entry_date=f.dt and o.exit_date=p_day
    and o.entry_open>0 and o.exit_close>0 and o.entry_open=b.open and o.exit_close=e.close
    and abs(o.return_pct-100*(o.exit_close/nullif(o.entry_open,0)-1))<=0.000001 as verified
  from frozen f cross join lateral jsonb_array_elements(f.picks) p
  left join public.balta_ai_outcomes o on o.trade_date=f.dt and o.strategy=f.strategy and o.horizon=f.horizon and o.stock_code=p->>'code'
  left join public.balta_ai_portfolio_bars b on b.trade_date=f.dt and b.stock_code=p->>'code'
  left join public.balta_ai_portfolio_bars e on e.trade_date=p_day and e.stock_code=p->>'code'
), summary as (
  select (select count(*) from frozen where coalesce(jsonb_array_length(picks),0)>0) cohorts,
    count(*) expected,count(*) filter(where verified) verified,
    count(distinct (dt,strategy,horizon,code)) distinct_keys from checks
)
select jsonb_build_object('expected',expected,'verified',verified,'missingOrInvalid',expected-verified,
  'frozenCohorts',cohorts,'outcomesVerified',cohorts=8 and expected>0 and expected=verified and expected=distinct_keys
    and exists(select 1 from public.balta_ai_market_sessions where trade_date=p_day))
from summary
$$;
revoke all on function balta_internal.close_storage_check(date) from public, anon, authenticated;

create or replace function balta_internal.audit_close_worker() returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  clock_kst timestamp := clock_timestamp() at time zone 'Asia/Seoul';
  day_kst date := clock_kst::date;
  worker public.balta_ai_run_log%rowtype;
  check_result jsonb;
  reason text;
  status text;
begin
  if extract(year from day_kst)<>2026 or extract(isodow from day_kst)>5
     or exists(select 1 from balta_internal.market_holidays where trade_date=day_kst)
     or clock_kst::time < time '20:15' then return jsonb_build_object('status','skipped'); end if;
  select * into worker from public.balta_ai_run_log where trade_date=day_kst and phase='close' for update;
  check_result:=balta_internal.close_storage_check(day_kst);
  status:='incomplete';
  if worker.details->'context'->>'phase' is distinct from 'close' then reason:='CLOSE_WORKER_HAS_NO_EXECUTION_RECORD';
  elsif not (check_result->>'outcomesVerified')::boolean then reason:='CLOSE_OUTCOMES_MISSING_OR_INVALID';
  elsif worker.result<>'complete' then reason:='CLOSE_WORKER_INCOMPLETE';
  else reason:='PERSISTED_CLOSE_VERIFIED'; status:='complete'; end if;
  check_result:=check_result||jsonb_build_object('origin','SUPABASE_PG_CRON_WATCHDOG','reason',reason,'status',status);
  if worker.phase is null then
    insert into public.balta_ai_run_log(trade_date,phase,result,executed_at,details)
    values(day_kst,'close',status,clock_timestamp(),check_result) on conflict do nothing;
  else
    update public.balta_ai_run_log set result=status,details=details||jsonb_build_object('watchdog',check_result)
      where trade_date=day_kst and phase='close';
  end if;
  return check_result;
end $$;
