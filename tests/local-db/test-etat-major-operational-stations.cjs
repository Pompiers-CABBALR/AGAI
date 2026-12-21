const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

const migration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261221074215_etat_major_operational_stations.sql'),'utf8');

test('les casernes d’exercice sont explicites, révocables et ne déplacent pas le compte',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema agai_private;
      grant usage on schema agai_private to authenticated;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('agai.test_uid',true),'')::uuid $$;
      create table public.agai_identity_credentials (
        login text primary key, caserne_id text not null, app_role text not null, active boolean not null);
      create table public.agai_auth_links (
        login text primary key, caserne_id text not null, app_role text not null, auth_user_id uuid);
      create table public.agai_personnel_access (
        login text primary key, status text, starts_on date, ends_on date);
      create table public.agai_admin_station_grants (
        login text, caserne_id text, active boolean, primary key(login,caserne_id));
      create table public.caserne_data (caserne text primary key, data jsonb not null);
      create table public.records (id text primary key, caserne text not null, type text not null,
        data jsonb not null, deleted boolean not null default false);
      alter table public.records enable row level security;
      create policy agai_records_auth_select on public.records for select to authenticated
        using (true);
      grant select on public.records to authenticated;
      insert into public.caserne_data values
        ('_GLOBAL','{"CASERNES":[{"id":"CIS05"},{"id":"CIS02"}]}'::jsonb);
      insert into public.agai_identity_credentials values
        ('fabre.vincent','EMAJ','chef_corps',true),
        ('leriche.valery','CIS05','responsable_formation',true),
        ('agent.test','CIS05','agent',true),
        ('admin.root','CIS05','superadmin',true);
      insert into public.agai_auth_links values
        ('fabre.vincent','EMAJ','chef_corps','00000000-0000-0000-0000-000000000001'),
        ('leriche.valery','CIS05','responsable_formation','00000000-0000-0000-0000-000000000002'),
        ('agent.test','CIS05','agent','00000000-0000-0000-0000-000000000004'),
        ('admin.root','CIS05','superadmin','00000000-0000-0000-0000-000000000003');
    `);
    await db.exec(migration);
    await db.query("select set_config('agai.test_uid','00000000-0000-0000-0000-000000000001',false)");
    let rows=(await db.query('select * from agai_private.current_access()')).rows;
    assert.equal(rows[0].caserne_id,'EMAJ');
    await db.query(`select set_config('request.headers','{"x-agai-admin-caserne":"CIS05"}',false)`);
    assert.equal((await db.query('select * from agai_private.current_access()')).rows.length,0);
    await assert.rejects(db.query(`insert into public.agai_etat_major_station_grants
      (login,caserne_id,changed_by) values('agent.test','CIS02','admin.root')`),
    /AGAI_EM_SCOPE_TARGET_INVALID/);
    await assert.rejects(db.query(`insert into public.agai_etat_major_station_grants
      (login,caserne_id,changed_by) values('leriche.valery','CIS05','admin.root')`),
    /AGAI_EM_SCOPE_TARGET_INVALID/);
    await db.query(`insert into public.agai_etat_major_station_grants
      (login,caserne_id,changed_by) values('leriche.valery','CIS02','admin.root')`);
    await db.query(`insert into public.agai_etat_major_station_grants
      (login,caserne_id,changed_by) values('fabre.vincent','CIS05','admin.root')`);
    rows=(await db.query('select * from agai_private.current_access()')).rows;
    assert.equal(rows[0].caserne_id,'CIS05');
    assert.equal(rows[0].app_role,'chef_corps');
    assert.equal((await db.query("select agai_private.can_read_etat_major_record('CIS02','iv') as allowed")).rows[0].allowed,false);
    assert.equal((await db.query("select agai_private.can_read_etat_major_record('CIS05','iv') as allowed")).rows[0].allowed,true);
    assert.equal((await db.query("select agai_private.can_read_etat_major_record('CIS05','user') as allowed")).rows[0].allowed,false);
    await db.query("select set_config('agai.test_uid','00000000-0000-0000-0000-000000000003',false)");
    await db.query(`insert into public.records(id,caserne,type,data) values
      ('CIS05__iv__visible','CIS05','iv','{}'),
      ('CIS02__iv__private','CIS02','iv','{}'),
      ('CIS02__user__private','CIS02','user','{}'),
      ('CIS02__login__private','CIS02','login','{}')`);
    await db.query("select set_config('agai.test_uid','00000000-0000-0000-0000-000000000001',false)");
    await db.query('set role authenticated');
    const visible=(await db.query("select id from public.records where type='iv' order by id")).rows;
    assert.deepEqual(visible.map(row=>row.id),['CIS05__iv__visible']);
    await db.query('reset role');
    await assert.rejects(db.query(`insert into public.records(id,caserne,type,data)
      values('CIS05__login__forged','CIS05','login','{"login":"fabre.vincent"}')`),
    /AGAI_EM_LOGIN_HOME_ONLY/);
    await db.query(`update public.agai_etat_major_station_grants
      set active=false,changed_by='admin.root' where login='fabre.vincent' and caserne_id='CIS05'`);
    assert.equal((await db.query('select * from agai_private.current_access()')).rows.length,0);
    const audit=(await db.query(`select old_active,new_active from public.agai_etat_major_station_grant_audit
      where login='fabre.vincent' order by id`)).rows;
    assert.deepEqual(audit,[{old_active:null,new_active:true},{old_active:true,new_active:false}]);
    assert.equal((await db.query(`select caserne_id from public.agai_identity_credentials
      where login='fabre.vincent'`)).rows[0].caserne_id,'EMAJ');
    await db.query("select set_config('agai.test_uid','00000000-0000-0000-0000-000000000002',false)");
    await db.query("select set_config('request.headers','{}',false)");
    assert.equal((await db.query('select * from agai_private.current_access()')).rows[0].caserne_id,'CIS05');
    await db.query(`select set_config('request.headers','{"x-agai-admin-caserne":"CIS02"}',false)`);
    assert.equal((await db.query('select * from agai_private.current_access()')).rows[0].caserne_id,'CIS02');
    assert.equal((await db.query("select agai_private.can_read_etat_major_record('CIS02','iv') as allowed")).rows[0].allowed,true);
    assert.equal((await db.query("select agai_private.can_read_etat_major_record('CIS02','user') as allowed")).rows[0].allowed,false);
    await assert.rejects(db.query(`insert into public.records(id,caserne,type,data)
      values('CIS02__config__forged','CIS02','config','{}')`),/AGAI_EM_RECORD_SCOPE_FORBIDDEN/);
    await db.query("select set_config('request.headers','{}',false)");
    await db.query('set role authenticated');
    assert.deepEqual((await db.query("select id from public.records order by id")).rows.map(row=>row.id),
      ['CIS02__iv__private','CIS05__iv__visible']);
    await db.query('reset role');
    assert.equal((await db.query(`select caserne_id from public.agai_identity_credentials
      where login='leriche.valery'`)).rows[0].caserne_id,'CIS05');
  }finally{await db.close();}
});
