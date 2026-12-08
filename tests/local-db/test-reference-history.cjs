const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

const migration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261208230000_reference_effective_history.sql'),'utf8')
  .replace(/create extension if not exists pg_cron with schema pg_catalog;\s*select cron\.schedule\([\s\S]*?\);/,'');

test('référentiel daté : protection, application immédiate et programmation',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key,caserne text not null,type text not null,
        data jsonb not null,deleted boolean not null default false,
        updated_at timestamptz not null default now(),updated_by text);
      create function agai_private.current_access()
      returns table(login text,app_role text,can_login boolean,can_operate boolean)
      language sql as $$select 'superadmin.test'::text,'superadmin'::text,true,true$$;
      insert into public.records(id,caserne,type,data)
      values ('_GLOBAL__global__main','_GLOBAL','global',
        '{"COM":[{"nom":"Auchel","secteur":"UT Lapugnoy"}],"NAT":[],"ACT_TYPES":[],"REPORT_TYPES":[]}'::jsonb);`);
    await db.exec(migration);
    await assert.rejects(db.exec(`update public.records set data=jsonb_set(data,'{COM}','[]'::jsonb)
      where id='_GLOBAL__global__main'`),/AGAI_REFERENCE_CHANGE_REQUIRES_RPC/);
    const change=await db.query(`select public.agai_schedule_reference_change(
      'COM','{"nom":"Auchel","secteur":"UT Lapugnoy"}'::jsonb,
      '{"nom":"Auchel","secteur":"UT Divion"}'::jsonb,
      (clock_timestamp() at time zone 'Europe/Paris')::date) as result`);
    assert.equal(change.rows[0].result.status,'applied');
    const active=await db.query(`select data->'COM'->0->>'secteur' as secteur from public.records
      where id='_GLOBAL__global__main'`);
    assert.equal(active.rows[0].secteur,'UT Divion');
    const next=await db.query(`select public.agai_schedule_reference_change(
      'NAT',null,'{"l":"Test futur","i":"🔔","g":"Risques"}'::jsonb,
      (clock_timestamp() at time zone 'Europe/Paris')::date+1) as result`);
    assert.equal(next.rows[0].result.status,'planned');
    const future=await db.query(`select data->'NAT' as natures from public.records
      where id='_GLOBAL__global__main'`);
    assert.deepEqual(future.rows[0].natures,[]);
    const audit=await db.query('select kind,status,requested_by from public.agai_reference_changes order by id');
    assert.deepEqual(audit.rows.map(x=>x.status),['applied','planned']);
    assert.deepEqual(audit.rows.map(x=>x.requested_by),['superadmin.test','superadmin.test']);
    await db.query(`update public.agai_reference_changes
      set effective_date=(clock_timestamp() at time zone 'Europe/Paris')::date
      where id=$1`,[next.rows[0].result.id]);
    const due=await db.query('select agai_private.apply_due_reference_changes() as count');
    assert.equal(due.rows[0].count,1);
    const afterDue=await db.query(`select data->'NAT'->0->>'l' as nature from public.records
      where id='_GLOBAL__global__main'`);
    assert.equal(afterDue.rows[0].nature,'Test futur');
    const cancel=await db.query('select public.agai_cancel_reference_change($1) as cancelled',
      [next.rows[0].result.id]);
    assert.equal(cancel.rows[0].cancelled,false,'une modification appliquée ne peut plus être annulée');
  }finally{await db.close();}
});
