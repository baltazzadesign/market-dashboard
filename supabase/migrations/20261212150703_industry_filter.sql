create or replace function public.balta_make_edition(d date)
returns void language sql security invoker set search_path='' as $$
 with closing as (
  select * from public.logs where createdat=d and "time"='15:30' and kospi>0 and kosdaq>0
  order by id desc limit 1
 ), ranked as (
  select s->>'name' as label, m.market, (s->>'change')::numeric as rate
  from public.market_sector_daily m cross join lateral jsonb_array_elements(m.sectors) s
  where m.trade_date=d and m."time"='15:30' and s->>'change' is not null
  and ((m.market='kospi' and s->>'code' between '0005' and '0030' and s->>'code'<>'0027')
    or (m.market='kosdaq' and s->>'code' between '1010' and '1041'))
  and regexp_replace(s->>'name','[[:space:]·ㆍ・&/-]','','g') in ('음식료담배','음식료품','음식료','섬유의류','섬유의복','종이목재','종이목재제품','화학','제약','의약품','비금속','비금속광물','금속','철강금속','기계장비','기계','전기전자','의료정밀기기','의료정밀','운송장비부품','운수장비','유통','유통업','전기가스','전기가스업','건설','건설업','운송창고','운수창고','통신','통신업','금융','금융업','증권','보험','일반서비스','서비스업','부동산','IT서비스','오락문화','출판매체복제','정보기기','통신장비','반도체','IT부품','소프트웨어','디지털컨텐츠','인터넷','방송서비스','통신서비스','컴퓨터서비스','기타제조')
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
select public.balta_make_edition(d) from (
 select distinct createdat as d from public.logs where "time"='15:30' order by 1 desc limit 7
) recent;
