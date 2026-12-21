const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const migrations=path.join(__dirname,'../../supabase/migrations');
const uid='11111111-1111-4111-8111-111111111111';
const sid='22222222-2222-4222-8222-222222222222';
const mac='a'.repeat(64);

test('le code A du chef de corps reste limité à l’État-Major et dure 30 minutes',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema agai_private;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('agai.test_uid',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
      create table auth.sessions(id uuid primary key,user_id uuid not null);
      create table public.agai_identity_credentials(login text primary key,caserne_id text not null,
        app_role text not null,active boolean not null,first_name text,last_name text);
      create table public.agai_auth_links(login text primary key,auth_user_id uuid not null,
        caserne_id text not null,app_role text not null);
      create table public.agai_personnel_access(login text primary key,status text not null,
        starts_on date,ends_on date);
      create table public.agai_admin_station_grants(login text,caserne_id text,active boolean);
      create table public.records(id text primary key,caserne text not null,type text not null,
        data jsonb not null,deleted boolean not null default false);
      alter table public.records enable row level security;
      insert into auth.sessions values ('${sid}','${uid}');
      insert into public.agai_identity_credentials values
        ('chef.test','EMAJ','chef_corps',true,'Chef','Test');
      insert into public.agai_auth_links values
        ('chef.test','${uid}','EMAJ','chef_corps');`);
    for(const name of ['20261221173655_profile_pin_elevation.sql',
      '20261221175500_profile_pin_enforcement.sql',
      '20261221225500_emaj_admin_pin_and_elevation.sql'])
      await db.exec(fs.readFileSync(path.join(migrations,name),'utf8'));
    await db.query('select set_config($1,$2,false)',['agai.test_uid',uid]);
    await db.query('select set_config($1,$2,false)',
      ['request.jwt.claims',JSON.stringify({session_id:sid})]);
    await db.query('select public.agai_profile_pin_set($1,$2,$3,$4)',
      ['chef.test',uid,sid,mac]);
    const verify=async(scope)=>(await db.query(
      'select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
      ['chef.test',uid,sid,mac,scope])).rows[0].status;
    assert.equal(await verify('superadmin'),'forbidden');
    assert.equal(await verify('admin'),'verified');
    const grant=(await db.query(`select scope,
      extract(epoch from (expires_at-now()))::integer as seconds
      from agai_private.profile_pin_grants where login='chef.test'`)).rows[0];
    assert.equal(grant.scope,'admin');
    assert.ok(grant.seconds>=1790&&grant.seconds<=1800,grant.seconds);
    assert.equal((await db.query('select agai_private.chef_corps_admin_pin_active() as active')).rows[0].active,true);
    const roster=(await db.query('select public.agai_emaj_role_roster() as roster')).rows[0].roster;
    assert.equal(roster[0].role,'chef_corps');
    assert.equal(roster[0].stationId,'EMAJ');
    assert.equal((await db.query(`select count(*)::integer as n from pg_policies where
      tablename='records' and policyname like 'agai_records_emaj_chef_user_%'`)).rows[0].n,2);
    await db.exec(`grant usage on schema agai_private to authenticated;
      grant select,insert,update on public.records to authenticated;
      create policy test_read on public.records for select to authenticated using (true);
      set role authenticated;`);
    await db.query(`insert into public.records(id,caserne,type,data)
      values('EMAJ__user__agent.test','EMAJ','user',
        '{"l":"agent.test","appRole":"agent","rights":[]}'::jsonb)`);
    await db.query(`update public.records set data=
      '{"l":"agent.test","appRole":"agent","rights":["Interventions"]}'::jsonb
      where id='EMAJ__user__agent.test'`);
    await assert.rejects(db.query(`update public.records set data=
      '{"l":"agent.test","appRole":"agent","rights":["Administration"]}'::jsonb
      where id='EMAJ__user__agent.test'`),/row-level security/i);
    await assert.rejects(db.query(`insert into public.records(id,caserne,type,data)
      values('CIS05__user__other.test','CIS05','user',
        '{"l":"other.test","appRole":"agent","rights":[]}'::jsonb)`),/row-level security/i);
  }finally{await db.close();}
});
