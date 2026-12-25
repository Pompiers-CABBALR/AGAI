-- Only an unused installation can be completely removed. Never restore an old password.
begin;
set local lock_timeout='2s';
set local statement_timeout='30s';
do $rollback$
declare definition text; previous_hook text; item record;
begin
  if exists(select 1 from agai_private.password_recoveries)
    or exists(select 1 from agai_private.password_recovery_audit)
    or exists(select 1 from auth.users u where u.raw_app_meta_data->>'agai_password_recovery_created'='true') then
    raise exception 'AGAI_RECOVERY_ROLLBACK_REFUSED_RECOVERIES_EXIST';
  end if;
  select original_current_access,original_pre_request into definition,previous_hook
    from agai_private.password_recovery_policy where singleton;
  if definition is null then raise exception 'AGAI_RECOVERY_ROLLBACK_BACKUP_MISSING'; end if;
  execute definition;
  for item in select n.nspname,c.relname from pg_policy p join pg_class c on c.oid=p.polrelid
    join pg_namespace n on n.oid=c.relnamespace where p.polname='agai_password_recovery_guard' and n.nspname='public'
  loop execute format('drop policy agai_password_recovery_guard on %I.%I',item.nspname,item.relname); end loop;
  if previous_hook is null then execute 'alter role authenticator reset pgrst.db_pre_request';
  else execute format('alter role authenticator set pgrst.db_pre_request=%L',previous_hook); end if;
end;
$rollback$;
drop function public.agai_password_recovery_service(text,jsonb);
drop function agai_private.password_recovery_service(text,jsonb);
drop function public.agai_password_pre_request();
drop function agai_private.password_session_allowed(uuid,text);
drop table agai_private.password_recoveries;
drop table agai_private.password_recovery_audit;
drop table agai_private.password_recovery_policy;
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
