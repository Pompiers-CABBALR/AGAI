const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

test('le classement ancien utilise UPDATE, garde le rapport et refuse les non-admins',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema agai_private;
      create function auth.role() returns text language sql stable
        as $$ select 'authenticated'::text $$;
      create function auth.uid() returns uuid language sql stable
        as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
      create function agai_private.current_access()
        returns table(login text,caserne_id text,app_role text,
          can_login boolean,can_operate boolean)
        language sql stable as $$
          select current_setting('agai.test_login',true),
            current_setting('agai.test_station',true),
            current_setting('agai.test_role',true),true,true $$;
      create table public.records(
        id text primary key,caserne text not null,type text not null,
        data jsonb not null,deleted boolean not null default false,
        updated_by text,updated_at timestamptz default now());
      create table public.agai_operation_log(
        id bigint generated always as identity primary key,
        record_id text,caserne text,record_type text,action_type text,
        previous_status text,new_status text,previous_revision bigint,
        new_revision bigint,updated_by text,app_version text,action_id text);
    `);
    const original={id:'notice',s:'terminee',_avisPassage:true,
      _avisEnAttente:true,_crValide:true,_crTexte:'Rapport d’origine',
      _hDebut:'08:00',_hFin:'09:00',_serverRevision:8,_statusRevision:3,
      _avisPassageHeure:'09:00',tl:[]};
    const recordId='CIS05__iv__notice';
    await db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
      [recordId,'CIS05','iv',JSON.stringify(original)]);
    await db.exec(`
      create function agai_private.mock_report_guard() returns trigger
      language plpgsql as $$ begin
        if tg_op='INSERT' and new.data->>'_crValide'='true' then
          raise exception 'AGAI_REPORT_OVERRIDE_REASON_REQUIRED';
        end if;
        return new;
      end $$;
      create trigger mock_report_guard before insert or update of data
        on public.records for each row execute function agai_private.mock_report_guard();
    `);
    const migration=fs.readFileSync(path.join(__dirname,
      '../../supabase/migrations/20261129165000_classify_completed_notices.sql'),'utf8');
    await db.exec(migration);
    const actor=async(login,role,station='CIS05')=>{
      await db.query("select set_config('agai.test_login',$1,false),"
        +"set_config('agai.test_role',$2,false),set_config('agai.test_station',$3,false)",
      [login,role,station]);
    };
    const classify=(revision,action='test-action-0001')=>db.query(
      'select public.agai_classify_completed_notice($1,$2,$3) as result',
      [recordId,revision,action]);
    const read=async()=>{
      const result=await db.query('select data from public.records where id=$1',[recordId]);
      return result.rows[0].data;
    };
    await actor('agent.test','agent');
    await assert.rejects(classify(8),/AGAI_NOTICE_ADMIN_REQUIRED/);
    await actor('admin.test','administrateur_caserne','CIS06');
    await assert.rejects(classify(8),/AGAI_NOTICE_STATION_FORBIDDEN/);
    await actor('admin.test','administrateur_caserne');
    await assert.rejects(classify(7),/AGAI_NOTICE_REVISION_CONFLICT/);
    await assert.rejects(db.query(`insert into public.records(id,caserne,type,data)
      values($1,'CIS05','iv',$2::jsonb)
      on conflict(id) do update set data=excluded.data`,
      [recordId,JSON.stringify({...original,_avisEnAttente:false,_avisPassageClasse:true})]),
    /AGAI_REPORT_OVERRIDE_REASON_REQUIRED/);
    const result=(await classify(8)).rows[0].result;
    assert.equal(result.ok,true);
    assert.equal(result.data._avisEnAttente,false);
    assert.equal(result.data._avisPassageClasse,true);
    assert.equal(result.data._avisPassageClassePar,'admin.test');
    assert.equal(result.data._serverRevision,9);
    assert.equal(result.data._crTexte,original._crTexte);
    assert.equal(result.data._hDebut,original._hDebut);
    assert.equal(result.data._hFin,original._hFin);
    assert.equal(result.data.tl.at(-1).s,'avis-classe');
    const second=(await classify(8)).rows[0].result;
    assert.equal(second.alreadyClassified,true);
    assert.deepEqual((await read()).tl,result.data.tl);
    const audit=await db.query("select count(*)::integer as n from public.agai_operation_log where action_type='avis-classified'");
    assert.equal(audit.rows[0].n,1);
  }finally{await db.close();}
});
