-- Keep existing exceptional closures and all scoring / immutability checks.
insert into balta_internal.market_holidays(trade_date,reason) values
  ('2027-01-01','신정'),
  ('2027-02-06','설 연휴'),
  ('2027-02-07','설날'),
  ('2027-02-08','설 연휴'),
  ('2027-02-09','설날 대체공휴일'),
  ('2027-03-01','삼일절'),
  ('2027-05-01','노동절'),
  ('2027-05-03','노동절 대체공휴일'),
  ('2027-05-05','어린이날'),
  ('2027-05-13','부처님오신날'),
  ('2027-06-06','현충일'),
  ('2027-07-17','제헌절'),
  ('2027-07-19','제헌절 대체공휴일'),
  ('2027-08-15','광복절'),
  ('2027-08-16','광복절 대체공휴일'),
  ('2027-09-14','추석 연휴'),
  ('2027-09-15','추석'),
  ('2027-09-16','추석 연휴'),
  ('2027-10-03','개천절'),
  ('2027-10-04','개천절 대체공휴일'),
  ('2027-10-09','한글날'),
  ('2027-10-11','한글날 대체공휴일'),
  ('2027-12-25','성탄절'),
  ('2027-12-27','성탄절 대체공휴일'),
  ('2027-12-31','연말 증시 휴장')
on conflict (trade_date) do nothing;
do $calendar$
declare fn regprocedure; original text; revised text;
begin
 foreach fn in array array['balta_internal.run_morning_core()'::regprocedure,
 'balta_internal.audit_morning_core()'::regprocedure,'balta_internal.audit_close_worker()'::regprocedure] loop
   original := pg_get_functiondef(fn);
   revised := regexp_replace(original,'(extract[(]year from (v_day|day_kst)[)])[ ]*<>[ ]*2026',E'\\1 not in (2026,2027)');
   if revised=original and position('not in (2026,2027)' in original)=0 then raise exception 'Unexpected calendar guard in %',fn; end if;
   if revised<>original then execute revised; end if;
 end loop;
 if balta_internal.previous_verified_session('2027-02-10') <> '2027-02-05' then raise exception 'Calendar check failed'; end if;
end $calendar$;
