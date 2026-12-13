-- Keep the existing job, destination, signature and alert window. A screen-only
-- signal is independently eligible for settlement, even with zero subscribers.
do $migration$
declare
  task bigint;
  previous text;
  gate text := 'and (now() at time zone ''Asia/Seoul'')::time < ''15:32''::time';
  replacement text := $predicate$
    and (
      ((now() at time zone 'Asia/Seoul')::time < '15:32'::time
       and exists (select 1 from public.balta_desk where slot='alerts' and payload->>'enabled'='true'))
      or exists (
        select 1
        from public.balta_signal_audit a
        cross join lateral (values (5,a.p5),(15,a.p15),(30,a.p30),(60,a.p60)) pending(h,price)
        where a.trade_date=(now() at time zone 'Asia/Seoul')::date
          and pending.price is null and a.minute+pending.h<=930
          and floor(extract(epoch from (now() at time zone 'Asia/Seoul')::time)/60)
              between a.minute+pending.h+1 and a.minute+pending.h+29
      )
    )
  $predicate$;
begin
  select jobid,command into strict task,previous from cron.job where jobname='balta-personal-alerts';
  if position('balta_signal_audit' in previous)>0 then return; end if;
  if position(gate in previous)=0 or btrim(split_part(previous,gate,2), E' \t\n\r') <>
    'and exists (select 1 from public.balta_desk where slot=''alerts'' and payload->>''enabled''=''true'')' then
    raise exception 'Review changed alert schedule before applying';
  end if;
  perform cron.alter_job(task,command:=split_part(previous,gate,1)||replacement);
end $migration$;
