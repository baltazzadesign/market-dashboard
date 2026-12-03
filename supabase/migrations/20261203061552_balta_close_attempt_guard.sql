-- Keep the last successful daily record while journaling every later attempt.
create function balta_internal.check_close_status_update() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare
  storage_check jsonb;
begin
  if new.details->'context'->>'phase' is distinct from 'close' or new.details ? 'watchdog' then
    return new;
  end if;
  if new.result='complete' then
    storage_check:=balta_internal.close_storage_check(new.trade_date);
    new.details:=new.details||jsonb_build_object('closeStorageCheck',storage_check);
    if not (storage_check->>'outcomesVerified')::boolean then
      new.result:='incomplete';
      new.details:=new.details||jsonb_build_object('reason','CLOSE_OUTCOMES_MISSING_OR_INVALID');
    end if;
  elsif tg_op='UPDATE' and old.result='complete' then
    insert into balta_internal.close_audit_history(trade_date,result,details)
    values(new.trade_date,new.result,new.details);
    return null;
  end if;
  return new;
end $$;
revoke all on function balta_internal.check_close_status_update() from public,anon,authenticated;
create trigger check_close_status_update before insert or update on public.balta_ai_run_log
for each row when (new.phase='close') execute function balta_internal.check_close_status_update();
