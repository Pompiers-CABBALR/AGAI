const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const migration = fs.readFileSync(path.join(__dirname,
  '../../supabase/migrations/20261221155656_personnel_suspension_support.sql'), 'utf8');

test('la suspension est enregistrée, tracée et bloque les droits pendant sa période', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table public.agai_identity_credentials (
        login text primary key, caserne_id text not null, active boolean not null
      );
      create table public.agai_personnel_access (
        login text primary key, status text not null,
        starts_on date, ends_on date, updated_at timestamptz,
        updated_by text, revision bigint not null,
        constraint agai_personnel_access_status_check
          check (status in ('actif','arret','disponibilite','demission','licenciement','retraite'))
      );
      create table public.agai_personnel_access_history (
        login text not null, caserne_id text not null,
        old_status text, new_status text not null,
        starts_on date, ends_on date, recorded_by text,
        constraint agai_personnel_access_history_new_status_check
          check (new_status in ('actif','arret','disponibilite','demission','licenciement','retraite'))
      );
      insert into public.agai_identity_credentials values
        ('agent.test','CIS05',true),('admin.test','CIS05',true);
      insert into public.agai_personnel_access values
        ('agent.test','actif',date '2026-01-01',null,now(),'admin.test',1);
    `);
    await db.exec(migration);

    const revision = await db.query(`select public.agai_set_personnel_access(
      'agent.test','suspension',date '2027-01-10',date '2027-01-20','admin.test'
    ) as revision`);
    assert.equal(revision.rows[0].revision, 2);

    const decision = await db.query(`select status, starts_on::text, ends_on::text, revision
      from public.agai_personnel_access where login='agent.test'`);
    assert.deepEqual(decision.rows[0], {
      status: 'suspension', starts_on: '2027-01-10', ends_on: '2027-01-20', revision: 2
    });
    const history = await db.query(`select old_status,new_status,recorded_by
      from public.agai_personnel_access_history where login='agent.test'`);
    assert.deepEqual(history.rows[0], {
      old_status: 'actif', new_status: 'suspension', recorded_by: 'admin.test'
    });

    const access = await db.query(`select
      public.agai_personnel_can_login('agent.test',date '2027-01-09') as before_login,
      public.agai_personnel_can_operate('agent.test',date '2027-01-09') as before_operate,
      public.agai_personnel_can_login('agent.test',date '2027-01-10') as during_login,
      public.agai_personnel_can_operate('agent.test',date '2027-01-20') as during_operate,
      public.agai_personnel_can_login('agent.test',date '2027-01-21') as after_login,
      public.agai_personnel_can_operate('agent.test',date '2027-01-21') as after_operate`);
    assert.deepEqual(access.rows[0], {
      before_login: true, before_operate: true,
      during_login: false, during_operate: false,
      after_login: true, after_operate: true
    });

    const rights = await db.query(`select
      has_function_privilege('anon',
        'public.agai_set_personnel_access(text,text,date,date,text)','EXECUTE') as anon,
      has_function_privilege('authenticated',
        'public.agai_set_personnel_access(text,text,date,date,text)','EXECUTE') as authenticated,
      has_function_privilege('service_role',
        'public.agai_set_personnel_access(text,text,date,date,text)','EXECUTE') as service_role`);
    assert.deepEqual(rights.rows[0], {
      anon: false, authenticated: false, service_role: true
    });

    await assert.rejects(db.query(`select public.agai_set_personnel_access(
      'agent.test','invalide',date '2027-02-01',null,'admin.test')`),
      /AGAI_PERSONNEL_INVALID_STATUS/);
  } finally {
    await db.close();
  }
});
