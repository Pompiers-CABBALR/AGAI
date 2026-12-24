const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const migrations=path.join(__dirname,'../../supabase/migrations');
const release='20261224172451_emaj_qualification_rosters.sql';
function ddl(file,name){
  const source=fs.readFileSync(path.join(migrations,file),'utf8');
  return [...source.matchAll(/create(?: or replace)? function\s+([\w.]+)\([\s\S]*?\bas\s+(\$[a-z_]*\$)[\s\S]*?\2\s*;/gim)]
    .find(match=>match[1].toLowerCase()===name)[0];
}
test('les annuaires relisent les qualifications globales enregistrées et gardent les accès limités',async()=>{
  const db=new PGlite();
  try{
    await db.exec("create role anon;create role authenticated;create schema auth;create schema agai_private;");
    await db.exec("create function auth.uid() returns uuid language sql stable as $$select '11111111-1111-4111-8111-111111111111'::uuid$$;");
    await db.exec("create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;");
    await db.exec("create function agai_private.current_access() returns table(login text,caserne_id text,app_role text,can_login boolean,can_operate boolean) language sql stable as $$select 'super.test'::text,'CIS05'::text,current_setting('agai.test_role')::text,true,true$$;");
    await db.exec("create table agai_private.profile_pin_grants(login text,auth_user_id uuid,session_id uuid,scope text,expires_at timestamptz);create table public.agai_identity_credentials(login text primary key,caserne_id text,app_role text,active boolean,first_name text,last_name text);create table public.records(id text primary key,caserne text,type text,data jsonb,deleted boolean default false,updated_at timestamptz default now(),updated_by text);create table public.agai_personnel_audit(caserne_id text,target_login text,actor_login text,action text,changes jsonb);");
    await db.exec("select set_config('agai.test_role','superadmin',false);");
    await db.exec(fs.readFileSync(path.join(migrations,'20261221234500_emaj_special_profile_edit.sql'),'utf8'));
    await db.exec(ddl('20261221225500_emaj_admin_pin_and_elevation.sql','public.agai_emaj_role_roster'));
    await db.exec(fs.readFileSync(path.join(migrations,'20261221064252_emaj_trainer_roster.sql'),'utf8'));
    await db.exec("revoke all on function public.agai_emaj_role_roster() from public,anon;grant execute on function public.agai_emaj_role_roster() to authenticated;");
    await db.exec("insert into public.agai_identity_credentials values ('chef.test','EMAJ','chef_corps',true,'Chef','Test'),('lead.test','CIS05','responsable_formation',true,'Formation','Test'),('inactive.test','EMAJ','chef_corps',false,'Inactif','Test');");
    const insert=(id,station,type,data)=>db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4)',[id,station,type,JSON.stringify(data)]);
    await insert('_GLOBAL__global__main','_GLOBAL','global',{GLOBAL_ACCOUNTS:[{l:'chef.test',role:'chef_corps',prenom:'Chef',nom:'Test',grade:'Lieutenant-colonel',fonction2:"Chef d'agrès tout engin",fonctionsFormateur:['FOR ACC','FFPS'],privateFixture:'never-return-this'}],CASERNES:[]});
    await insert('CIS05__user__chef.test','CIS05','user',{l:'chef.test',grade:'Sergent',fonctionsFormateur:['EAP 1'],fonction2:'Équipier'});
    await insert('CIS05__user__lead.test','CIS05','user',{l:'lead.test',nom:'Formation',prenom:'Test',responsableFormation:true,fonction2:"Chef d'agrès 1 équipe",fonctionsFormateur:['FPS']});
    await insert('CIS03__user__trainer.test','CIS03','user',{l:'trainer.test',nom:'Autre',prenom:'Test',fonctionsFormateur:['EAP 2']});
    const roleRoster=async()=>(await db.query('select public.agai_emaj_role_roster() as data')).rows[0].data;
    const trainingRoster=async()=>(await db.query('select agai_private.training_roster() as data')).rows[0].data;
    assert.equal((await roleRoster()).find(x=>x.role==='chef_corps').fonction2,'');
    assert.deepEqual((await trainingRoster()).find(x=>x.fonction==='Chef de corps').fonctions,['EAP 1']);
    const rowsBefore=JSON.stringify((await db.query('select * from public.records order by id')).rows);
    await db.exec(fs.readFileSync(path.join(migrations,release),'utf8'));
    assert.equal(JSON.stringify((await db.query('select * from public.records order by id')).rows),rowsBefore);
    let chief=(await roleRoster()).find(x=>x.role==='chef_corps');
    assert.equal(chief.fonction2,"Chef d'agrès tout engin");
    assert.deepEqual(chief.fonctions,['FOR ACC','FFPS']);
    assert.equal(chief.grade,'Lieutenant-colonel');
    assert.equal(chief.stationId,'EMAJ');
    assert.equal((await roleRoster()).some(x=>x.login==='inactive.test'),false);
    assert.deepEqual((await trainingRoster()).find(x=>x.fonction==='Chef de corps').fonctions,['FOR ACC','FFPS']);
    assert.deepEqual((await trainingRoster()).find(x=>x.fonction==='Responsable formation').fonctions,['FPS']);
    assert.equal((await trainingRoster()).find(x=>x.nom==='Autre').caserne_id,'CIS03');
    assert.equal(JSON.stringify(await roleRoster()).includes('never-return-this'),false);
    assert.equal(JSON.stringify(await trainingRoster()).includes('never-return-this'),false);
    await insert('EMAJ__user__chef.test','EMAJ','user',{l:'chef.test',fonction2:'Équipier',fonctionsFormateur:['EAP 3']});
    assert.deepEqual((await roleRoster()).find(x=>x.role==='chef_corps').fonctions,['FOR ACC','FFPS']);
    const updated=(await db.query('select public.agai_emaj_profile_update($1,$2,$3,$4,$5) as data',
      ['chef.test',"Chef d'agrès 1 équipe",'["FFPS"]',"Chef d'agrès tout engin",'["FOR ACC","FFPS"]'])).rows[0].data;
    assert.deepEqual(updated.fonctionsFormateur,['FFPS']);
    assert.deepEqual((await trainingRoster()).find(x=>x.fonction==='Chef de corps').fonctions,['FFPS']);
    await assert.rejects(db.query('select public.agai_emaj_profile_update($1,$2,$3,$4,$5)',
      ['chef.test','Équipier','[]','', '[]']),error=>error.code==='PT409');
    assert.equal((await db.query("select has_function_privilege('anon','public.agai_emaj_role_roster()','execute') as allowed")).rows[0].allowed,false);
    assert.equal((await db.query("select has_function_privilege('anon','agai_private.training_roster()','execute') as allowed")).rows[0].allowed,false);
    await db.exec("select set_config('agai.test_role','agent',false)");
    await assert.rejects(roleRoster(),/AGAI_EMAJ_ROSTER_FORBIDDEN/);
    await assert.rejects(trainingRoster(),/AGAI_TRAINING_ROSTER_FORBIDDEN/);
    await db.exec("select set_config('agai.test_role','chef_corps',false)");
    assert.equal((await roleRoster()).length,2);
    await assert.rejects(trainingRoster(),/AGAI_TRAINING_ROSTER_FORBIDDEN/);
    await db.exec("select set_config('agai.test_role','responsable_formation',false)");
    assert.equal((await trainingRoster()).length,3);
    await db.exec(fs.readFileSync(path.join(__dirname,'../../supabase/rollback',release),'utf8'));
    assert.match((await db.query("select pg_get_functiondef('agai_private.emaj_profile_update(text,text,jsonb,text,jsonb)'::regprocedure) as data")).rows[0].data,/'PT409'/);
  }finally{await db.close();}
});
