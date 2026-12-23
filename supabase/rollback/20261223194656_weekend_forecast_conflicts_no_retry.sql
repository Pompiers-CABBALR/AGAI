-- Conflits métier du prévisionnel : aucune reprise de transaction automatique.
-- Aucune écriture de planning, aucune modification de droits ou des gardes de date.
-- Repli sûr HTTP 400 : P0001 évite également les reprises de PostgREST 14.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $weekend_conflict$
declare
  spec record;
  original record;
  updated record;
  replacement text;
begin
  for spec in select * from (values
    ('agai_private.weekend_save(date,text,text,integer)','5763c64f60b2a49159e45e4117148582'),
    ('public.agai_weekend_save_station(text,date,text,text,integer)','60cf1bde48fe75c3862a08b1fc4c8482'),
    ('agai_private.weekend_decide(uuid,boolean)','b666cd8d4b22b2c922f7087b18a740cf'),
    ('public.agai_weekend_decide(uuid,boolean)','0f2cf52e522bde57dc384ecab19b055e')
  ) as expected(signature,source_md5)
  loop
    select p.oid,p.prosrc,p.proacl,p.proowner,p.prosecdef,p.proconfig,
      pg_catalog.pg_get_functiondef(p.oid) as definition
      into original from pg_catalog.pg_proc p
      where p.oid=pg_catalog.to_regprocedure(spec.signature);
    if not found or not original.prosecdef
      or original.proconfig is distinct from array['search_path=""']::text[]
      or pg_catalog.md5(pg_catalog.replace(pg_catalog.replace(
        pg_catalog.replace(original.prosrc,pg_catalog.chr(13),''),
        '''PT409''','''40001'''),'''P0001''','''40001'''))<>spec.source_md5
    then
      raise exception 'AGAI_WEEKEND_CONFLICT_BASELINE_CHANGED: %',spec.signature;
    end if;
    replacement:=pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
      original.definition,'''40001''','''P0001'''),'''PT409''','''P0001'''),'''P0001''','''P0001''');
    execute replacement;
    select p.prosrc,p.proacl,p.proowner,p.prosecdef,p.proconfig into updated
      from pg_catalog.pg_proc p where p.oid=original.oid;
    if updated.prosrc is distinct from pg_catalog.replace(pg_catalog.replace(
        pg_catalog.replace(original.prosrc,'''40001''','''P0001'''),'''PT409''','''P0001'''),'''P0001''','''P0001''')
      or updated.proacl is distinct from original.proacl
      or updated.proowner is distinct from original.proowner
      or updated.prosecdef is distinct from original.prosecdef
      or updated.proconfig is distinct from original.proconfig
    then
      raise exception 'AGAI_WEEKEND_CONFLICT_POSTCHECK_FAILED: %',spec.signature;
    end if;
  end loop;
end;
$weekend_conflict$;
notify pgrst,'reload schema';
commit;
