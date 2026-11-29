-- Un avis ancien peut avoir un rapport déjà validé. INSERT ... ON CONFLICT
-- exécute le déclencheur BEFORE INSERT avant BEFORE UPDATE et le traite à tort
-- comme une nouvelle validation tardive. Ce RPC n'effectue qu'un UPDATE de
-- la fiche concernée et ne touche ni au rapport ni aux autres interventions.
begin;

create or replace function public.agai_classify_completed_notice(
  p_record_id text, p_expected_record_revision bigint, p_action_id text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  actor record;
  notice public.records%rowtype;
  current_revision bigint;
  next_data jsonb;
  saved_data jsonb;
  stamp text := to_char(now() at time zone 'Europe/Paris','YYYYMMDD_HH24MI');
  note text;
begin
  if (select auth.role()) is distinct from 'authenticated'
     or (select auth.uid()) is null then
    raise exception 'AGAI_NOTICE_AUTH_REQUIRED';
  end if;
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_operate,false)
     or actor.app_role not in ('administrateur_caserne','superadmin') then
    raise exception 'AGAI_NOTICE_ADMIN_REQUIRED';
  end if;
  if p_record_id is null or length(p_record_id)>200
     or p_expected_record_revision is null or p_expected_record_revision<0
     or p_action_id is null or length(btrim(p_action_id))<8
     or length(p_action_id)>150 then
    raise exception 'AGAI_NOTICE_INVALID_REQUEST';
  end if;

  perform pg_advisory_xact_lock(hashtext('agai-record:'||p_record_id));
  select * into notice from public.records
    where id=p_record_id and type in ('iv','pilp') and not deleted for update;
  if not found then raise exception 'AGAI_NOTICE_NOT_FOUND'; end if;
  if actor.app_role<>'superadmin' and actor.caserne_id<>notice.caserne then
    raise exception 'AGAI_NOTICE_STATION_FORBIDDEN';
  end if;
  if p_record_id is distinct from notice.caserne||'__'||notice.type||'__'||(notice.data->>'id') then
    raise exception 'AGAI_NOTICE_RECORD_INVALID';
  end if;
  if notice.data->>'_avisPassageClasse'='true'
     and notice.data->>'_avisEnAttente'='false' then
    return jsonb_build_object('ok',true,'data',notice.data,'alreadyClassified',true);
  end if;
  if notice.data->>'s' is distinct from 'terminee'
     or notice.data->>'_avisPassage' is distinct from 'true'
     or notice.data->>'_avisEnAttente' is distinct from 'true' then
    raise exception 'AGAI_NOTICE_NOT_PENDING';
  end if;
  current_revision:=coalesce(nullif(notice.data->>'_serverRevision','')::bigint,0);
  if current_revision<>p_expected_record_revision then
    raise exception 'AGAI_NOTICE_REVISION_CONFLICT';
  end if;
  if notice.data ? 'tl' and jsonb_typeof(notice.data->'tl')<>'array' then
    raise exception 'AGAI_NOTICE_HISTORY_INVALID';
  end if;
  note:='Avis de passage classé';
  if nullif(btrim(coalesce(notice.data->>'_avisPassageHeure','')),'') is not null then
    note:=note||' (déposé à '||left(notice.data->>'_avisPassageHeure',5)||')';
  end if;
  next_data:=notice.data||jsonb_build_object(
    '_avisEnAttente',false,
    '_avisPassageClasse',true,
    '_avisPassageClasseAt',stamp,
    '_avisPassageClassePar',actor.login,
    '_serverRevision',current_revision+1,
    'tl',coalesce(notice.data->'tl','[]'::jsonb)||jsonb_build_array(
      jsonb_build_object('s','avis-classe','h',stamp,'who',actor.login,'note',note))
  );
  update public.records set data=next_data,updated_by=actor.login,updated_at=now()
    where id=notice.id returning data into saved_data;
  insert into public.agai_operation_log(
    record_id,caserne,record_type,action_type,previous_status,new_status,
    previous_revision,new_revision,updated_by,app_version,action_id
  ) values (
    notice.id,notice.caserne,notice.type,'avis-classified',
    notice.data->>'s',notice.data->>'s',
    coalesce(nullif(notice.data->>'_statusRevision','')::bigint,0),
    coalesce(nullif(notice.data->>'_statusRevision','')::bigint,0),
    actor.login,'V202611_0049',p_action_id
  );
  return jsonb_build_object('ok',true,'data',saved_data,'recordRevision',current_revision+1);
end;
$function$;

revoke all on function public.agai_classify_completed_notice(text,bigint,text)
  from public,anon,authenticated;
grant execute on function public.agai_classify_completed_notice(text,bigint,text)
  to authenticated;

notify pgrst, 'reload schema';
commit;
