const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const sql = ['20261221173655_profile_pin_elevation.sql',
  '20261221175500_profile_pin_enforcement.sql'].map(name=>fs.readFileSync(
  path.join(__dirname,'../../supabase/migrations',name),'utf8')).join('\n');
const coreSql=fs.readFileSync(path.join(__dirname,
  '../../supabase/migrations/20261221173655_profile_pin_elevation.sql'),'utf8');
const uid = '11111111-1111-4111-8111-111111111111';
const sid = '22222222-2222-4222-8222-222222222222';
const mac = 'a'.repeat(64);

test('code personnel : tentatives, droits de session et réinitialisation par caserne', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema agai_private;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('agai.test_uid',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
      create table auth.sessions(id uuid primary key,user_id uuid not null);
      create table public.agai_identity_credentials(
        login text primary key,caserne_id text not null,app_role text not null,active boolean not null);
      create table public.agai_auth_links(login text primary key,auth_user_id uuid not null,
        caserne_id text not null,app_role text not null);
      create table public.agai_personnel_access(login text primary key,status text not null,
        starts_on date,ends_on date);
      create table public.agai_admin_station_grants(login text,caserne_id text,active boolean);
      insert into auth.sessions values ('${sid}','${uid}');
      insert into public.agai_identity_credentials values
        ('admin.test','CIS05','administrateur_caserne',true),
        ('agent.test','CIS05','agent',true),
        ('other.test','CIS02','agent',true),
        ('super.test','_GLOBAL','superadmin',true);
      insert into public.agai_auth_links values
        ('admin.test','${uid}','CIS05','administrateur_caserne');
    `);
    await db.exec(coreSql);
    assert.equal((await db.query('select public.agai_profile_pin_enforced() as enabled')).rows[0].enabled,false);
    await db.exec(fs.readFileSync(path.join(__dirname,
      '../../supabase/migrations/20261221175500_profile_pin_enforcement.sql'),'utf8'));
    assert.equal((await db.query('select public.agai_profile_pin_enforced() as enabled')).rows[0].enabled,true);
    await db.query('select set_config($1,$2,false)', ['agai.test_uid', uid]);
    await db.query('select set_config($1,$2,false)', ['request.jwt.claims', JSON.stringify({session_id:sid})]);

    const role = async () => (await db.query('select app_role from agai_private.current_access()')).rows[0].app_role;
    assert.equal(await role(), 'agent');
    assert.equal((await db.query('select public.agai_profile_pin_set($1,$2,$3,$4) as status',
      ['admin.test',uid,sid,mac])).rows[0].status, 'set');
    assert.equal((await db.query('select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
      ['admin.test',uid,sid,'b'.repeat(64),'admin'])).rows[0].status, 'invalid');
    assert.equal(await role(), 'agent');
    assert.equal((await db.query('select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
      ['admin.test',uid,sid,mac,'superadmin'])).rows[0].status, 'forbidden');
    assert.equal((await db.query('select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
      ['admin.test',uid,sid,mac,'admin'])).rows[0].status, 'verified');
    assert.equal(await role(), 'administrateur_caserne');
    assert.equal((await db.query('select public.agai_profile_pin_set($1,$2,$3,$4) as status',
      ['admin.test',uid,sid,'c'.repeat(64)])).rows[0].status, 'verification_required');
    assert.equal((await db.query('select public.agai_profile_pin_reset($1,$2,$3,$4) as status',
      ['admin.test',uid,sid,'other.test'])).rows[0].status, 'forbidden');
    assert.equal((await db.query('select public.agai_profile_pin_reset($1,$2,$3,$4) as status',
      ['admin.test',uid,sid,'agent.test'])).rows[0].status, 'reset');
    await db.query('select public.agai_profile_pin_revoke($1,$2,$3,$4)',
      ['admin.test',uid,sid,'admin']);
    assert.equal(await role(), 'agent');
    assert.equal((await db.query(`select has_function_privilege('authenticated',
      'public.agai_profile_pin_verify(text,uuid,uuid,text,text)','EXECUTE') as allowed`)).rows[0].allowed, false);
    assert.equal((await db.query('select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
      ['admin.test',uid,sid,mac,'profile'])).rows[0].status, 'verified');
    assert.equal((await db.query('select public.agai_profile_pin_set($1,$2,$3,$4) as status',
      ['admin.test',uid,sid,'c'.repeat(64)])).rows[0].status, 'set');
    assert.equal((await db.query('select count(*)::integer as n from agai_private.profile_pin_grants')).rows[0].n,0);
  } finally { await db.close(); }
});

test('cinq erreurs bloquent même le bon code pendant le délai', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema agai_private;
      create table auth.sessions(id uuid primary key,user_id uuid);
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
      create table public.agai_identity_credentials(login text primary key,caserne_id text,
        app_role text,active boolean);
      create table public.agai_auth_links(login text,auth_user_id uuid,caserne_id text,app_role text);
      create table public.agai_personnel_access(login text,status text,starts_on date,ends_on date);
      create table public.agai_admin_station_grants(login text,caserne_id text,active boolean);
      insert into public.agai_identity_credentials values ('agent.test','CIS05','agent',true);
      insert into public.agai_auth_links values ('agent.test','${uid}','CIS05','agent');
      insert into auth.sessions values ('${sid}','${uid}');`);
    await db.exec(sql);
    await db.query('select public.agai_profile_pin_set($1,$2,$3,$4)', ['agent.test',uid,sid,mac]);
    for (let n=0;n<5;n++) {
      const result=await db.query('select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
        ['agent.test',uid,sid,'b'.repeat(64),'profile']);
      assert.equal(result.rows[0].status,'invalid');
    }
    const locked=await db.query('select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
      ['agent.test',uid,sid,mac,'profile']);
    assert.equal(locked.rows[0].status,'locked');
  } finally { await db.close(); }
});

test('le superadministrateur peut réinitialiser un autre administrateur, jamais son propre code', async () => {
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema agai_private;
      create table auth.sessions(id uuid primary key,user_id uuid);
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
      create table public.agai_identity_credentials(login text primary key,caserne_id text,
        app_role text,active boolean);
      create table public.agai_auth_links(login text,auth_user_id uuid,caserne_id text,app_role text);
      create table public.agai_personnel_access(login text,status text,starts_on date,ends_on date);
      create table public.agai_admin_station_grants(login text,caserne_id text,active boolean);
      insert into auth.sessions values ('${sid}','${uid}');
      insert into public.agai_identity_credentials values
        ('super.test','CIS05','superadmin',true),
        ('admin.test','CIS02','administrateur_caserne',true);
      insert into public.agai_auth_links values ('super.test','${uid}','CIS05','superadmin');`);
    await db.exec(sql);
    await db.query('select public.agai_profile_pin_set($1,$2,$3,$4)', ['super.test',uid,sid,mac]);
    assert.equal((await db.query('select public.agai_profile_pin_verify($1,$2,$3,$4,$5) as status',
      ['super.test',uid,sid,mac,'superadmin'])).rows[0].status,'verified');
    assert.equal((await db.query('select public.agai_profile_pin_reset($1,$2,$3,$4) as status',
      ['super.test',uid,sid,'admin.test'])).rows[0].status,'reset');
    assert.equal((await db.query('select public.agai_profile_pin_reset($1,$2,$3,$4) as status',
      ['super.test',uid,sid,'super.test'])).rows[0].status,'forbidden');
  }finally{await db.close();}
});
