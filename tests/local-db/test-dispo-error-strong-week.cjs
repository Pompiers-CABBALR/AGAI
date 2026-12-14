const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const migration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261214191542_dispo_error_strong_week_guard.sql'),'utf8');

test('une ancienne copie ne peut pas créer ou accepter une erreur pour un agent de l’astreinte forte',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key,caserne text not null,type text not null,
        data jsonb not null,deleted boolean not null default false);
      create function agai_private.team_roster_at(p_data jsonb,p_week text)
        returns jsonb language sql immutable as $$ select p_data $$;`);
    const week='20990105';
    const insert=(id,type,data)=>db.query(
      'insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
      [id,'CIS05',type,JSON.stringify(data)]);
    await insert('CIS05__config__main','config',{planningRotations:{[week]:['eq_forte','eq_faible']}});
    await insert('CIS05__equipe__eq_forte','equipe',{membres:['fort'],resp:'chef-fort'});
    await insert('CIS05__equipe__eq_faible','equipe',{membres:['faible'],resp:'chef-faible'});
    await db.exec(migration);
    const request=(id,login)=>({id,wk:week,kind:'erreur',login,statut:'en-attente',slots:[{key:'0_0',newVal:'false'}]});
    await assert.rejects(insert('CIS05__dispoRequest__fort','dispoRequest',request('fort','fort')),
      /AGAI_DISPO_ERROR_STRONG_REQUIRES_REPLACEMENT/);
    await insert('CIS05__dispoRequest__faible','dispoRequest',request('faible','faible'));
    await insert('CIS05__dispoRequest__autre','dispoRequest',request('autre','autre'));
    await db.query(`update public.records set data=jsonb_set(data,'{statut}', '"accepte"'::jsonb)
      where id='CIS05__dispoRequest__faible'`);
    await db.query(`update public.records set data=jsonb_set(data,'{planningRotations,${week}}',
      '["eq_faible","eq_forte"]'::jsonb) where id='CIS05__config__main'`);
    await assert.rejects(db.query(`update public.records set data=jsonb_set(data,'{statut}',
      '"accepte"'::jsonb) where id='CIS05__dispoRequest__faible'`),
    /AGAI_DISPO_ERROR_STRONG_REQUIRES_REPLACEMENT/);
    await db.query(`update public.records set data=jsonb_set(data,'{statut}',
      '"refuse"'::jsonb) where id='CIS05__dispoRequest__faible'`);
  }finally{await db.close();}
});
