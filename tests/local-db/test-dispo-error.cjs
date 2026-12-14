const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const root=path.join(__dirname,'../..');
const fixture=name=>fs.readFileSync(path.join(__dirname,name),'utf8');

test('correction sans remplaçant : décision du responsable fort, retrait partiel et historique',async()=>{
  const db=new PGlite();
  try{
    await db.exec("create role anon; create role authenticated;"
      +"create schema auth; create schema agai_private;"
      +"create function auth.role() returns text language sql stable as $$ select 'authenticated'::text $$;"
      +"create function auth.uid() returns uuid language sql stable as $$"
      +" select case when current_setting('agai.test_login',true) is not null"
      +" then '00000000-0000-0000-0000-000000000001'::uuid else null end $$;"
      +"create function agai_private.current_access()"
      +" returns table(login text,caserne_id text,can_operate boolean,can_login boolean)"
      +" language sql stable as $$"
      +" select current_setting('agai.test_login',true), 'CIS05'::text, true, true $$;"
      +"create function agai_private.team_roster_at(p_data jsonb,p_week text)"
      +" returns jsonb language sql immutable as $$ select p_data $$;");
    for(const name of ['replacement_projection.sql','replacement_workflow.sql',
      'replacement_plan.sql','replacement_transaction.sql'])
      await db.exec(fixture(name));
    const piquet={jour:'Lundi',debut:'20:00',fin:'00:00',chefAgres:'chef',
      conducteur:'conducteur',membres:[
        {role:"Chef d'agrès",login:'chef',hDebut:'20:00',hFin:'00:00'},
        {role:'Conducteur',login:'conducteur',hDebut:'20:00',hFin:'00:00'}
      ]};
    const week='20990105';
    const request={id:'dr_error',caserneId:'CIS05',kind:'erreur',statut:'en-attente',
      wk:week,login:'chef',replacementLogin:'',slots:[{key:'0_14',newVal:'false'}],
      historique:[]};
    const rows=[
      ['CIS05__config__main','config',{planningRotations:{[week]:['eq_forte']},
        astrConfig:{granularity:60,weekStartHour:7},piquets:{[week]:[piquet]},
        piquetsValidated:{[week]:true}}],
      ['CIS05__equipe__eq_forte','equipe',{resp:'chef-fort'}],
      ['CIS05__dispoRequest__dr_error','dispoRequest',request],
      ['CIS05__dispoRequest__dr_refuse','dispoRequest',Object.assign({},request,
        {id:'dr_refuse',slots:[{key:'0_15',newVal:'false'}]})],
      ['CIS05__dispo__'+week+'__chef','dispo',{wk:week,login:'chef',slots:{'0_14':true}}]
    ];
    for(const [id,type,data] of rows)
      await db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
        [id,'CIS05',type,JSON.stringify(data)]);
    await db.exec(fixture('replacement_permit.sql'));
    await db.exec(`create or replace function agai_private.replacement_write_allowed(
      p_record_id text,p_old_data jsonb,p_next_data jsonb,p_actor text
    ) returns boolean language sql stable security definer set search_path = '' as $$
      select exists(select 1 from agai_private.replacement_write_permits permit
        where permit.transaction_id=pg_catalog.txid_current()
          and permit.record_id=p_record_id and permit.actor_login=p_actor
          and permit.old_data is not distinct from p_old_data
          and permit.next_data is not distinct from p_next_data) $$;`);
    await db.exec(fs.readFileSync(path.join(root,'supabase/migrations/20261213170000_dispo_error_without_replacement.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.join(root,'supabase/migrations/20261214191542_dispo_error_strong_week_guard.sql'),'utf8'));
    const actor=login=>db.query("select set_config('agai.test_login',$1,false)",[login]);
    const read=id=>db.query('select data from public.records where id=$1',[id])
      .then(result=>result.rows[0].data);
    const requestId='CIS05__dispoRequest__dr_error';
    await db.exec('alter table public.records disable trigger test_replacement_write_guard');
    try{
      await assert.rejects(db.query("update public.records set data=jsonb_set(data,'{statut}',"
        +"'\"accepte\"'::jsonb) where id=$1",[requestId]),/AGAI_DISPO_ERROR_REQUIRES_RPC/);
    }finally{await db.exec('alter table public.records enable trigger test_replacement_write_guard');}
    await actor('chef-autre');
    await assert.rejects(db.query('select public.agai_resolve_dispo_error($1,$2,$3::jsonb)',
      [requestId,'accepte',JSON.stringify([piquet])]),/AGAI_DISPO_ERROR_STRONG_LEAD_REQUIRED/);
    await actor('chef-fort');
    await assert.rejects(db.query('select public.agai_resolve_dispo_error($1,$2,$3::jsonb)',
      [requestId,'accepte',JSON.stringify([])]),/AGAI_DISPO_ERROR_PIQUET_REVISION_CONFLICT/);
    assert.equal((await read('CIS05__dispo__'+week+'__chef')).slots['0_14'],true);
    const result=(await db.query('select public.agai_resolve_dispo_error($1,$2,$3::jsonb) as result',
      [requestId,'accepte',JSON.stringify([piquet])])).rows[0].result;
    assert.equal(result.request.statut,'accepte');
    assert.equal(result.request.reponduPar,'chef-fort');
    assert.equal(result.request.historique[0].action,'correction-validee');
    assert.equal((await read('CIS05__dispo__'+week+'__chef')).slots['0_14'],false);
    const projected=result.piquets[0];
    assert.deepEqual(projected.membres.filter(member=>member.login==='chef')
      .map(member=>[member.hDebut,member.hFin]),[['20:00','21:00'],['22:00','00:00']]);
    assert.equal(projected.membres.some(member=>member.login==='__AGAI_DISPO_ERROR_UNASSIGNED__'),false);
    assert.equal(projected.membres.find(member=>member.role==='Conducteur').login,'conducteur');
    assert.equal(result.piquetRevision,1);
    assert.equal(result.piquetLog.at(-1).action,'correction de disponibilité saisie par erreur');
    assert.equal((await db.query('select count(*)::integer n from agai_private.replacement_write_permits')).rows[0].n,0);
    const fullRequest=Object.assign({},request,{slots:[13,14,15,16]
      .map(index=>({key:'0_'+index,newVal:'false'}))});
    const full=(await db.query('select agai_private.project_dispo_error_week($1::jsonb,$2::jsonb,7,60) as piquets',
      [JSON.stringify([piquet]),JSON.stringify(fullRequest)])).rows[0].piquets[0];
    assert.equal(full.membres.some(member=>member.login==='chef'),false);
    assert.equal(Object.hasOwn(full,'chefAgres'),false);
    assert.equal(full.membres.find(member=>member.role==='Conducteur').login,'conducteur');
    const refused=(await db.query('select public.agai_resolve_dispo_error($1,$2,$3::jsonb) as result',
      ['CIS05__dispoRequest__dr_refuse','refuse',JSON.stringify(result.piquets)])).rows[0].result;
    assert.equal(refused.request.statut,'refuse');
    assert.equal(refused.request.historique[0].action,'correction-refusee');
    assert.equal((await read('CIS05__dispo__'+week+'__chef')).slots['0_14'],false);
    await assert.rejects(db.query('select public.agai_resolve_dispo_error($1,$2,$3::jsonb)',
      [requestId,'accepte',JSON.stringify([piquet])]),/AGAI_DISPO_ERROR_INVALID_REQUEST/);
    const detachedId='CIS05__dispoRequest__dr_hors_piquet';
    await db.exec('alter table public.records disable trigger test_replacement_write_guard');
    try{
      await db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
        [detachedId,'CIS05','dispoRequest',JSON.stringify(Object.assign({},request,
          {id:'dr_hors_piquet',login:'autre'}))]);
      await db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
        ['CIS05__dispo__'+week+'__autre','CIS05','dispo',JSON.stringify({wk:week,login:'autre',slots:{'0_14':true}})]);
    }finally{await db.exec('alter table public.records enable trigger test_replacement_write_guard');}
    await actor('chef-autre');
    await assert.rejects(db.query('select public.agai_resolve_dispo_error($1,$2,$3::jsonb)',
      [detachedId,'accepte',JSON.stringify(result.piquets)]),/AGAI_DISPO_ERROR_STRONG_LEAD_REQUIRED/);
    await actor('chef-fort');
    const detached=(await db.query('select public.agai_resolve_dispo_error($1,$2,$3::jsonb) as result',
      [detachedId,'accepte',JSON.stringify(result.piquets)])).rows[0].result;
    assert.equal(detached.request.statut,'accepte');
    assert.equal((await read('CIS05__dispo__'+week+'__autre')).slots['0_14'],false);
    assert.deepEqual(detached.piquets,result.piquets);
  }finally{await db.close();}
});
