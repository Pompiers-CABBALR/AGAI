const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'../..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const migration=read('supabase/migrations/20261225175838_password_recovery_24h.sql');
const rollback=read('supabase/rollback/20261225175838_password_recovery_24h.sql');
const ids={admin:'00000000-0000-4000-8000-000000000001',agent:'00000000-0000-4000-8000-000000000002',other:'00000000-0000-4000-8000-000000000003'};
const sid={admin:'10000000-0000-4000-8000-000000000001',agent:'10000000-0000-4000-8000-000000000002'};
const hash='a'.repeat(32)+':'+ 'b'.repeat(64),nextHash='c'.repeat(32)+':'+ 'd'.repeat(64);
const challenge='e'.repeat(64);
function definition(file,name){const all=[...read(file).matchAll(/create(?: or replace)? function\s+([\w.]+)\([\s\S]*?\bas\s+(\$[a-z_]*\$)[\s\S]*?\2\s*;/gim)];return all.find(x=>x[1]===name)[0];}
async function setup(applyMigration=true){
 const db=new PGlite();await db.waitReady;
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create role authenticator;
  create schema auth;create schema agai_private;create schema extensions;`);
 // Match the native Auth claim functions; no user or password is authenticated by this SQL fixture.
 await db.exec(`create or replace function auth.uid() returns uuid language sql stable as $$select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  create function extensions.gen_random_uuid() returns uuid language sql as $$select pg_catalog.gen_random_uuid()$$;
  create table auth.users(id uuid primary key,raw_app_meta_data jsonb default '{}');create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
  create table public.records(id text primary key,data jsonb);alter table public.records enable row level security;
  grant usage on schema public,auth,agai_private to authenticated,service_role;
  grant select on public.records to authenticated;create policy original on public.records to authenticated using(true);
  insert into public.records values('report','{"validated":true,"text":"Fictitious unchanged report"}');`);
 await db.exec(read('supabase-account-link-v239.sql').split('-- Import initial')[0]);
 await db.exec(`create table public.agai_personnel_access(login text,status text,starts_on date,ends_on date);
  create table public.agai_admin_station_grants(login text,caserne_id text,active boolean);
  create table agai_private.profile_pin_grants(login text,auth_user_id uuid,session_id uuid,scope text,expires_at timestamptz);
  create table agai_private.profile_pins(login text);
  create function public.agai_personnel_can_login(p_login text) returns boolean language sql as $$select active from public.agai_identity_credentials where login=p_login$$;`);
 await db.exec(definition('supabase/migrations/20261221173655_profile_pin_elevation.sql','public.agai_profile_pin_state'));
 await db.exec(definition('supabase/migrations/20261221175500_profile_pin_enforcement.sql','agai_private.current_access'));
 for(const [name,id] of Object.entries(ids)){
  await db.query('insert into auth.users values($1)',[id]);
  await db.query("insert into public.agai_identity_credentials(login,caserne_id,app_role,password_hash) values($1,$2,$3,$4)",[name,name==='other'?'CIS06':'CIS05',name==='admin'?'administrateur_caserne':'agent',hash]);
  await db.query('insert into public.agai_auth_links(login,auth_user_id,caserne_id,app_role) select login,$2,caserne_id,app_role from public.agai_identity_credentials where login=$1',[name,id]);
 }
 await db.query('insert into auth.sessions(id,user_id) values($1,$2),($3,$4)',[sid.admin,ids.admin,sid.agent,ids.agent]);
 await db.query("insert into agai_private.profile_pin_grants values('admin',$1,$2,'admin',now()+interval '1 hour')",[ids.admin,sid.admin]);
 const before=JSON.stringify((await db.query('select * from public.records order by id')).rows);
 if(applyMigration)await db.exec(migration);
 const call=async(action,args)=>(await db.query('select agai_private.password_recovery_service($1,$2::jsonb) as value',[action,JSON.stringify(args)])).rows[0].value;
 const issue=(extra={})=>call('issue',{login:'agent',actorLogin:'admin',actorUser:ids.admin,actorSession:sid.admin,actorStation:'CIS05',temporaryHash:hash,...extra});
 const grant=async()=>{const r=await call('status',{login:'agent'});await call('challenge',{login:'agent',resetId:r.resetId,challengeHash:challenge});return call('claim',{login:'agent',challengeHash:challenge});};
 return {db,call,issue,grant,before};
}
test('new private state and service-only wrappers expose no reset secrets',async()=>{
 const h=await setup();try{
  const result=await h.db.query("select has_function_privilege('authenticated','public.agai_password_recovery_service(text,jsonb)','execute') as allowed,has_table_privilege('anon','agai_private.password_recoveries','select') as exposed");
  assert.equal(result.rows[0].allowed,false);assert.equal(result.rows[0].exposed,false);
  assert.equal(JSON.stringify((await h.db.query('select * from public.records order by id')).rows),h.before);
 }finally{await h.db.close();}
});
test('SQL rechecks PIN, live administrator session, station and target scope',async()=>{
 const h=await setup();try{
  for(const extra of [{actorSession:sid.agent},{login:'other'},{login:'admin'},{actorStation:'CIS06'}])await assert.rejects(h.issue(extra),/forbidden/);
  await h.db.exec('delete from agai_private.profile_pin_grants');await assert.rejects(h.issue(),/forbidden/);
  assert.equal((await h.db.query('select count(*) as n from agai_private.password_recoveries')).rows[0].n,0);
 }finally{await h.db.close();}
});
test('24-hour expiry and restrictive RLS remain closed for old sessions',async()=>{
 const h=await setup();try{
  await h.issue();assert.equal((await h.db.query("select expires_at-issued_at=interval '24 hours' as exact from agai_private.password_recoveries")).rows[0].exact,true);
  await h.db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:ids.agent,session_id:sid.agent})]);
  await h.db.exec('set role authenticated');assert.equal((await h.db.query('select count(*) as n from public.records')).rows[0].n,0);
  await assert.rejects(h.db.query('select public.agai_password_pre_request()'),/PASSWORD_CHANGE_REQUIRED/);await h.db.exec('reset role');
  const r=await h.call('status',{login:'agent'});
  await h.db.exec("update agai_private.password_recoveries set issued_at=statement_timestamp()-interval '24 hours',expires_at=statement_timestamp()");
  await assert.rejects(h.call('challenge',{login:'agent',resetId:r.resetId,challengeHash:challenge}),/expired/);
 }finally{await h.db.close();}
});
test('completion requires revoked sessions, consumes the grant and cannot be replayed',async()=>{
 const h=await setup();try{
  await h.issue();const c=await h.grant();
  await assert.rejects(h.call('finish',{login:'agent',claimId:c.claimId,passwordHash:nextHash}),/sessions_not_revoked/);
  await h.db.query('delete from auth.sessions where user_id=$1',[ids.agent]);
  await h.call('finish',{login:'agent',claimId:c.claimId,passwordHash:nextHash});
  await assert.rejects(h.call('claim',{login:'agent',challengeHash:challenge}),/invalid/);
  assert.equal((await h.db.query("select password_hash from public.agai_identity_credentials where login='agent'")).rows[0].password_hash,nextHash);
  assert.equal(JSON.stringify((await h.db.query('select * from public.records order by id')).rows),h.before);
 }finally{await h.db.close();}
});
test('reissue invalidates grants and active completion leases prevent a competing reset',async()=>{
 const h=await setup();try{
  await h.issue();const c=await h.grant();await assert.rejects(h.issue(),/busy/);
  await h.call('release',{login:'agent',claimId:c.claimId});await h.issue();
  await assert.rejects(h.call('claim',{login:'agent',challengeHash:challenge}),/invalid/);
 }finally{await h.db.close();}
});
test('rollback works before use and refuses to discard existing recoveries',async()=>{
 const h=await setup();try{
  await h.db.exec(rollback);await h.db.exec(migration);
  await h.db.query('update auth.users set raw_app_meta_data=$1::jsonb where id=$2',[JSON.stringify({agai_password_recovery_created:true}),ids.agent]);
  await assert.rejects(h.db.exec(rollback),/ROLLBACK_REFUSED/);await h.db.exec('rollback');
  await h.db.query("update auth.users set raw_app_meta_data='{}' where id=$1",[ids.agent]);
  await h.issue();
  await assert.rejects(h.db.exec(rollback),/ROLLBACK_REFUSED/);await h.db.exec('rollback');
  assert.equal(JSON.stringify((await h.db.query('select * from public.records order by id')).rows),h.before);
 }finally{await h.db.close();}
});
test('installation refuses to overwrite an existing request hook or an unexpected access function',async()=>{
 const h=await setup(false);try{
  const original=(await h.db.query("select pg_get_functiondef('agai_private.current_access()'::regprocedure) as value")).rows[0].value;
  await h.db.exec("alter role authenticator set pgrst.db_pre_request='public.existing_hook'");
  await assert.rejects(h.db.exec(migration),/EXISTING_PRE_REQUEST/);await h.db.exec('rollback');
  assert.equal((await h.db.query("select to_regclass('agai_private.password_recovery_policy') as value")).rows[0].value,null);
  assert.equal((await h.db.query("select pg_get_functiondef('agai_private.current_access()'::regprocedure) as value")).rows[0].value,original);
  await h.db.exec('alter role authenticator reset pgrst.db_pre_request');
  await h.db.exec("do $$begin execute format('alter role authenticator in database %I set pgrst.db_pre_request=%L',current_database(),'');end$$");
  await assert.rejects(h.db.exec(migration),/DATABASE_PRE_REQUEST/);await h.db.exec('rollback');
  await h.db.exec("do $$begin execute format('alter role authenticator in database %I reset pgrst.db_pre_request',current_database());end$$");
  await h.db.exec("create or replace function agai_private.current_access() returns table(login text,caserne_id text,app_role text,can_login boolean,can_operate boolean) language sql as $$select 'changed','CIS05','agent',true,true$$");
  await assert.rejects(h.db.exec(migration),/SOURCE_DRIFT/);await h.db.exec('rollback');
  assert.equal(JSON.stringify((await h.db.query('select * from public.records order by id')).rows),h.before);
 }finally{await h.db.close();}
});
