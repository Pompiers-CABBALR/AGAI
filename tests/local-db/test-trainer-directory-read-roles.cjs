const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.join(__dirname,'../..'),name='20270102075756_trainer_directory_read_roles.sql';
const up=fs.readFileSync(path.join(root,'supabase/migrations',name),'utf8'),down=fs.readFileSync(path.join(root,'supabase/rollback',name),'utf8');
const old=fs.readFileSync(path.join(root,'supabase/migrations/20261220221832_etat_major_staffing_training_read_20261220.sql'),'utf8');
const wrapper=[...old.matchAll(/create(?: or replace)? function\s+([\w.]+)\([\s\S]*?\bas\s+(\$[a-z_]*\$)[\s\S]*?\2\s*;/gim)].find(x=>x[1].toLowerCase()==='public.agai_training_roster')[0];
test('répertoire serveur : trois rôles en lecture, contenu minimal et retour arrière sans modification des fiches',async t=>{
 const db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create schema agai_private;grant usage on schema agai_private to authenticated;");
  await db.exec("create table public.records(id text primary key,caserne text,type text,data jsonb,deleted boolean default false);create table public.agai_identity_credentials(login text primary key,caserne_id text,app_role text,active boolean,first_name text,last_name text);");
  await db.exec("create function agai_private.current_access() returns table(login text,caserne_id text,app_role text,can_login boolean,can_operate boolean) language sql stable as $$select 'viewer.test'::text,'EMAJ'::text,nullif(current_setting('agai.fixture_role',true),''),nullif(current_setting('agai.fixture_active',true),'')::boolean,true where current_setting('agai.fixture_exists',true)='true'$$;");
  await db.exec(down);await db.exec(wrapper);
  await db.exec("revoke all on function agai_private.training_roster() from public,anon;grant execute on function agai_private.training_roster() to authenticated;revoke all on function public.agai_training_roster() from public,anon;grant execute on function public.agai_training_roster() to authenticated;");
  const insert=(id,station,type,data)=>db.query('insert into public.records values($1,$2,$3,$4,false)',[id,station,type,JSON.stringify(data)]);
  await insert('CIS05__user__trainer.test','CIS05','user',{l:'trainer.test',nom:'Formateur',prenom:'Local',fonctionsFormateur:['FPS'],email:'never-return@example.test'});
  await insert('CIS05__user__lead.test','CIS05','user',{l:'lead.test',nom:'Responsable',prenom:'Formation',responsableFormation:true,fonctionsFormateur:['FPS']});
  await insert('_GLOBAL__global__main','_GLOBAL','global',{GLOBAL_ACCOUNTS:[{l:'chief.test',role:'chef_corps',nom:'Chef',prenom:'Corps',fonctionsFormateur:['FFPS'],privateFixture:'never-return'}]});
  await db.exec("insert into public.agai_identity_credentials values('chief.test','EMAJ','chef_corps',true,'Corps','Chef'),('lead.test','CIS05','responsable_formation',true,'Formation','Responsable');");
  async function actor(role,active='true',exists='true'){
   await db.exec('reset role');
   for(const [key,value] of Object.entries({role:role??'',active,exists}))await db.query('select set_config($1,$2,false)',['agai.fixture_'+key,value]);
   await db.exec('set role authenticated');
  }
  async function read(){return (await db.query('select public.agai_training_roster() as data')).rows[0].data;}
  async function snapshots(){await db.exec('reset role');return {records:(await db.query('select * from public.records order by id')).rows,credentials:(await db.query('select * from public.agai_identity_credentials order by login')).rows,acl:(await db.query("select proname,proacl::text from pg_proc where oid in ('public.agai_training_roster()'::regprocedure,'agai_private.training_roster()'::regprocedure) order by proname")).rows};}
  await actor('responsable_formation');const beforeData=await read();const before=await snapshots();
  await actor('chef_corps');await assert.rejects(read(),/AGAI_TRAINING_ROSTER_FORBIDDEN/);
  await db.exec('reset role');await db.exec(up);
  await t.test('migration sans modification de données ni de droits EXECUTE',async()=>assert.deepEqual(await snapshots(),before));
  for(const role of ['responsable_formation','chef_corps','superadmin'])await t.test(role+' autorisé en lecture',async()=>{
   await actor(role);assert.deepEqual(await read(),beforeData);
  });
  for(const role of ['agent','administrateur_caserne','responsable_equipe','formateur',''])await t.test((role||'rôle absent')+' refusé',async()=>{
   await actor(role);await assert.rejects(read(),/AGAI_TRAINING_ROSTER_FORBIDDEN/);
  });
  await t.test('compte non autorisé à se connecter ou identité absente refusés',async()=>{
   for(const [active,exists] of [['false','true'],['','true'],['true','false']]){
    await actor('chef_corps',active,exists);await assert.rejects(read(),/AGAI_TRAINING_ROSTER_FORBIDDEN/);
   }
  });
  await t.test('rôle anonyme sans droit d’exécuter le RPC',async()=>{
   await db.exec('reset role;set role anon');await assert.rejects(read(),error=>error.code==='42501');
  });
  await t.test('répertoire minimal, qualifications et rattachement opérationnel conservés',async()=>{
   await actor('chef_corps');const data=await read();assert.equal(data.length,3);
   assert.equal(data.find(x=>x.fonction==='Responsable formation').caserne_exercice,'CIS05');
   assert.deepEqual(data.find(x=>x.fonction==='Chef de corps').fonctions,['FFPS']);
   assert.doesNotMatch(JSON.stringify(data),/never-return|\"login\"|\"email\"/);
  });
  await t.test('retour arrière restauré, sans changement des fiches et droits',async()=>{
   await db.exec('reset role');await db.exec(down);
   await actor('chef_corps');await assert.rejects(read(),/AGAI_TRAINING_ROSTER_FORBIDDEN/);
   await actor('responsable_formation');assert.deepEqual(await read(),beforeData);
   assert.deepEqual(await snapshots(),before);
  });
 }finally{await db.close();}
});

