const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {PGlite}=require('@electric-sql/pglite');

const migration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations',
  '20261130213141_intervention_conflict_review.sql'),'utf8');
const clientModule=fs.readFileSync(path.join(__dirname,'../../modules/29-sync-conflict-js.js'),'utf8');
const recordId='CIS05__iv__APL_2026_000777';
const draftKey='00000000-0000-4000-8000-000000000101';
const resolveKey='00000000-0000-4000-8000-000000000102';

async function setup(){
  const db=new PGlite();
  await db.exec(`create role anon; create role authenticated;
    create schema auth; create schema agai_private;
    create function auth.uid() returns uuid language sql stable as $$
      select '00000000-0000-4000-8000-000000000001'::uuid $$;
    create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,
        can_login boolean,can_operate boolean)
      language sql stable as $$
      select current_setting('agai.test_login',true),
        coalesce(nullif(current_setting('agai.test_station',true),''),'CIS05')::text,
        current_setting('agai.test_role',true),
        current_setting('agai.test_can_login',true) is distinct from 'false',true $$;
    create table public.records(id text primary key,caserne text not null,
      type text not null,data jsonb not null,deleted boolean not null default false,
      updated_by text,updated_at timestamptz);
    create function public.agai_atomic_upsert_record_auth(
      p_id text,p_caserne text,p_type text,p_data jsonb,p_deleted boolean,
      p_updated_by text,p_expected_revision bigint,
      p_expected_record_revision bigint,p_device_id text,p_app_version text,
      p_action_id text) returns jsonb language plpgsql as $$
    declare current_data jsonb;
    begin
      select data into current_data from public.records where id=p_id for update;
      if (current_data->>'_serverRevision')::bigint<>p_expected_record_revision
         or (current_data->>'_statusRevision')::bigint<>p_expected_revision then
        raise exception 'AGAI_RECORD_REVISION_CONFLICT';
      end if;
      update public.records set
        data=pg_catalog.jsonb_set(p_data,'{_serverRevision}',
          to_jsonb(p_expected_record_revision+1),true),
        updated_by=p_updated_by where id=p_id;
      return pg_catalog.jsonb_build_object('ok',true);
    end $$;`);
  await db.exec(migration);
  await db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
    [recordId,'CIS05','iv',JSON.stringify({id:'APL_2026_000777',s:'en-attente',
      _serverRevision:2,_statusRevision:0,det:'Détail corrigé',obs:'Note initiale'})]);
  await db.exec("select set_config('agai.test_login','agent',false);");
  await db.exec("select set_config('agai.test_role','pompier',false);");
  return db;
}

async function submit(db){
  const local={id:'APL_2026_000777',s:'en-attente',_serverRevision:1,
    _statusRevision:0,det:'Ancien détail',obs:'Note ajoutée',
    h:'2026-11-30 12:00',addr:'Adresse corrigée sans coordonnées'};
  const result=await db.query('select public.agai_submit_intervention_conflict('
    +'$1::uuid,$2,$3::jsonb,$4) as value',
    [draftKey,recordId,JSON.stringify(local),'appareil-a']);
  return result.rows[0].value;
}

test('brouillon distinct, arbitrage admin révisé et historique conservé',async()=>{
  const db=await setup();
  try{
    const first=await submit(db);
    assert.equal(first.status,'pending');
    assert.equal((await submit(db)).id,first.id,'un renvoi ne crée pas un second brouillon');
    const before=(await db.query('select data from public.records where id=$1',[recordId])).rows[0].data;
    assert.equal(before._serverRevision,2);
    assert.equal(before.obs,'Note initiale','le dépôt ne modifie pas la fiche officielle');
    const authorState=(await db.query('select public.agai_intervention_conflict_status('
      +'$1::uuid) as value',[first.id])).rows[0].value;
    assert.equal(authorState.status,'pending');
    assert.equal(authorState.recordData,null,'la fiche officielle n’est pas donnée avant décision');
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['obs'],'Décision non autorisée',resolveKey]),/AGAI_CONFLICT_REVIEW_FORBIDDEN/);
    await assert.rejects(db.query('select public.agai_list_intervention_conflicts($1)',
      ['CIS05']),/AGAI_CONFLICT_REVIEW_FORBIDDEN/);
    await db.exec("select set_config('agai.test_login','admin',false);");
    await db.exec("select set_config('agai.test_role','administrateur_caserne',false);");
    const listed=(await db.query('select public.agai_list_intervention_conflicts($1) as value',
      ['CIS05'])).rows[0].value;
    assert.equal(listed.length,1);
    assert.equal(listed[0].localData.obs,'Note ajoutée');
    assert.equal(listed[0].serverData.det,'Détail corrigé');
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,1,$2::text[],$3,$4::uuid)',
      [first.id,['obs'],'Note retenue',resolveKey]),/AGAI_CONFLICT_STALE_REVIEW/);
    const afterStale=(await db.query('select data from public.records where id=$1',[recordId])).rows[0].data;
    assert.equal(afterStale._serverRevision,2);
    const decision=(await db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid) as value',
      [first.id,['obs'],'Note retenue',resolveKey])).rows[0].value;
    assert.equal(decision.status,'resolved');
    const after=(await db.query('select data from public.records where id=$1',[recordId])).rows[0].data;
    assert.equal(after._serverRevision,3);
    assert.equal(after.det,'Détail corrigé');
    assert.equal(after.obs,'Note ajoutée');
    const repeat=(await db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid) as value',
      [first.id,['obs'],'Note retenue',resolveKey])).rows[0].value;
    assert.equal(repeat.recordRevision,3,'une réponse perdue ne rejoue pas la décision');
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['det'],'Note retenue',resolveKey]),/AGAI_CONFLICT_ALREADY_RESOLVED/,
    'une même clé ne peut pas représenter deux arbitrages distincts');
    await db.exec("select set_config('agai.test_login','autre-admin',false);");
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['obs'],'Note retenue',resolveKey]),/AGAI_CONFLICT_ALREADY_RESOLVED/,
    'un second admin ne peut pas se faire attribuer le reçu du premier');
    await db.exec("select set_config('agai.test_login','admin',false);");
    const accepted=(await db.query('select public.agai_intervention_conflict_status('
      +'$1::uuid) as value',[first.id])).rows[0].value;
    assert.equal(accepted.recordData.obs,'Note ajoutée');
    await db.exec("select set_config('agai.test_station','CIS06',false);");
    await assert.rejects(db.query('select public.agai_intervention_conflict_status('
      +'$1::uuid)',[first.id]),/AGAI_CONFLICT_STATUS_FORBIDDEN/,
    'un ancien auteur transféré ne lit pas la fiche de son ancienne caserne');
    await db.exec("select set_config('agai.test_station','CIS05',false);");
    await db.exec("select set_config('agai.test_can_login','false',false);");
    await assert.rejects(db.query('select public.agai_intervention_conflict_status('
      +'$1::uuid)',[first.id]),/AGAI_CONFLICT_STATUS_FORBIDDEN/,
    'un compte désactivé ne relit pas la fiche officielle');
    await db.exec("select set_config('agai.test_can_login','true',false);");
    const audit=(await db.query('select status,resolved_by,selected_local_keys,local_data '
      +'from agai_private.intervention_conflict_drafts where id=$1',[first.id])).rows[0];
    assert.equal(audit.status,'resolved');
    assert.equal(audit.resolved_by,'admin');
    assert.deepEqual(audit.selected_local_keys,['obs']);
    assert.equal(audit.local_data.det,'Ancien détail','la copie initiale reste dans la trace');
  }finally{await db.close();}
});

test('les champs serveur et les décisions concurrentes sont refusés',async()=>{
  const db=await setup();
  try{
    const first=await submit(db);
    await db.exec("select set_config('agai.test_login','admin',false);");
    await db.exec("select set_config('agai.test_role','administrateur_caserne',false);");
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['_serverRevision'],'Refus métadonnée',resolveKey]),
      /AGAI_CONFLICT_INVALID_FIELDS/);
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['tl'],'Refus chronologie',resolveKey]),
      /AGAI_CONFLICT_INVALID_FIELDS/);
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['h'],'Refus horaire',resolveKey]),
      /AGAI_CONFLICT_INVALID_FIELDS/);
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['addr'],'Refus adresse isolée',resolveKey]),
      /AGAI_CONFLICT_INVALID_FIELDS/);
    await db.exec("update public.records set data=jsonb_set(data,'{obs}','\"Autre changement\"') where id='"
      +recordId+"';");
    await db.exec("update public.records set data=jsonb_set(data,'{_serverRevision}','3') where id='"
      +recordId+"';");
    await assert.rejects(db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid)',
      [first.id,['obs'],'Décision périmée',resolveKey]),/AGAI_CONFLICT_STALE_REVIEW/);
  }finally{await db.close();}
});

test('deux appareils simulés : l’arbitrage conserve les deux apports puis rejoint le premier appareil',async()=>{
  const db=await setup();
  try{
    // L'appareil B a déjà transmis le détail et obtenu la révision 2.
    const localRow={id:recordId,caserne:'CIS05',type:'iv',deleted:false,
      data:{id:'APL_2026_000777',s:'en-attente',_serverRevision:1,
        _statusRevision:0,det:'Ancien détail',obs:'Note ajoutée sur A'}};
    const signature=JSON.stringify(localRow.data);
    const pending=new Set([recordId]);
    const outbox=new Map([[recordId,structuredClone(localRow)]]);
    const deferred={[recordId]:{kind:'local-conflict',localSignature:signature,
      actionKey:draftKey,draftState:'local'}};
    const notices=[];
    const context={
      CU:{appRole:'pompier'},PERSONNEL_ONLINE_GATE:true,
      window:{setTimeout:()=>0,setInterval:()=>0},
      document:{getElementById:()=>null},
      _agaiAuthAccessToken:()=> 'jeton-test',
      _sbHeaders:{},SB_URL:'https://test.invalid',
      _rcDeferredDirty:deferred,_rcPendingDirty:pending,
      _rcPendingIdInScope:()=>true,
      _rcSplitAll:()=>[localRow],_buildDataObject:()=>({}),
      _rcTransportRow:row=>row,
      _rcSyncSignature:row=>JSON.stringify(row.data),
      _rcCanonicalSyncValue:value=>value,
      _rcPersistDeferredDirty:()=>{},_rcPersistPendingDirty:()=>{},
      _rcOutboxDelete:async ids=>{ids.forEach(id=>outbox.delete(id));return true;},
      _rcOutboxPutRows:async rows=>{rows.forEach(row=>outbox.set(row.id,structuredClone(row)));return true;},
      _rcReplaceLocalOperationalRecord:(_station,_type,data)=>{localRow.data=data;},
      _rcScheduleRetry:()=>{},_rcSaving:false,_rcPulling:false,_rcDirtyGeneration:0,
      _writeLocalCache:()=>{},_jbSetStatus:()=>{},
      _rcPendingCountInScope:()=>pending.size,
      agaiDeviceId:()=> 'appareil-a',
      showToast:message=>notices.push(message),
      crypto:{randomUUID:()=>draftKey},
      console,JSON,String,Number,Array,Object,Set,Map,Promise
    };
    context._agaiFetchWithTimeout=async(url,request)=>{
      const payload=JSON.parse(request.body);
      let value;
      if(url.endsWith('/agai_submit_intervention_conflict')){
        value=(await db.query('select public.agai_submit_intervention_conflict('
          +'$1::uuid,$2,$3::jsonb,$4) as value',
          [payload.p_action_key,payload.p_record_id,JSON.stringify(payload.p_local_data),
            payload.p_device_id])).rows[0].value;
      }else if(url.endsWith('/agai_intervention_conflict_status')){
        value=(await db.query('select public.agai_intervention_conflict_status('
          +'$1::uuid) as value',[payload.p_conflict_id])).rows[0].value;
      }else throw new Error('RPC inattendu : '+url);
      return {ok:true,json:async()=>value};
    };
    vm.createContext(context);
    vm.runInContext(clientModule,context);
    assert.equal(await context.agaiSubmitConflictDraft(localRow),true);
    assert.ok(deferred[recordId].draftId);
    assert.equal(outbox.has(recordId),true,'la copie A reste durable pendant l’arbitrage');
    assert.equal((await db.query('select data from public.records where id=$1',
      [recordId])).rows[0].data.obs,'Note initiale');

    await db.exec("select set_config('agai.test_login','admin',false);");
    await db.exec("select set_config('agai.test_role','administrateur_caserne',false);");
    const decision=(await db.query('select public.agai_resolve_intervention_conflict('
      +'$1::uuid,2,$2::text[],$3,$4::uuid) as value',
      [deferred[recordId].draftId,['obs'],'Retenir la note de A',resolveKey])).rows[0].value;
    assert.equal(decision.recordRevision,3);
    await db.exec("select set_config('agai.test_login','agent',false);");
    await db.exec("select set_config('agai.test_role','pompier',false);");
    await context.agaiRefreshLocalConflictDrafts();
    assert.equal(deferred[recordId].draftState,'resolved');
    assert.equal(outbox.has(recordId),true,'la décision ne force pas l’appareil A');
    await context.agaiApplyConflictDecision(recordId);
    assert.equal(localRow.data.det,'Détail corrigé', 'l’apport de B est conservé');
    assert.equal(localRow.data.obs,'Note ajoutée sur A','l’apport de A est conservé');
    assert.equal(pending.has(recordId),false);
    assert.equal(outbox.has(recordId),false);
    assert.equal(deferred[recordId],undefined);
    assert.ok(notices.some(message=>message.includes('Fiche arbitrée reçue')));
  }finally{await db.close();}
});
