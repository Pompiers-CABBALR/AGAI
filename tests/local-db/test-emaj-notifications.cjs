const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

test('les notifications État-Major restent désactivées tant que le SA ne choisit pas les rôles',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,can_login boolean,can_operate boolean)
      language sql stable as $$ select 'super.test'::text,'CIS05'::text,
        'superadmin'::text,true,true $$;
      create table public.agai_station_options(caserne_id text primary key
        constraint agai_station_options_caserne_id_check check(caserne_id ~ '^CIS[0-9]{2,}$'),
        notifications_enabled boolean not null default false,
        updated_by text not null,updated_at timestamptz not null default now());
      create table public.agai_notification_rules(caserne_id text not null
        constraint agai_notification_rules_caserne_id_check check(caserne_id ~ '^CIS[0-9]{2,}$'),
        event_type text not null,enabled boolean not null,role_codes text[] not null,
        recipient_ids uuid[] not null,mandatory boolean not null default false,
        updated_by text not null,updated_at timestamptz not null default now(),
        primary key(caserne_id,event_type));
      create table public.agai_notification_events(id bigint generated always as identity primary key,
        caserne_id text,event_type text,source_id text,source_status text);
      create table public.records(id text primary key,caserne text,type text,
        data jsonb,deleted boolean not null default false);
      create table agai_private.station_options_audit(caserne_id text,action text,
        actor_login text,before_value jsonb,after_value jsonb);`);
    await db.exec(fs.readFileSync(path.join(__dirname,
      '../../supabase/migrations/20261221225900_emaj_notification_scope.sql'),'utf8'));
    const rules=[{type:'intervention_started',enabled:true,roles:['chef_corps','responsable_formation']}];
    await db.query('select public.agai_emaj_notification_set($1,$2)',[false,JSON.stringify(rules)]);
    assert.equal((await db.query(`select notifications_enabled from public.agai_station_options
      where caserne_id='EMAJ'`)).rows[0].notifications_enabled,false);
    await db.query(`insert into public.records(id,caserne,type,data)
      values('EMAJ__iv__1','EMAJ','iv','{"s":"en-cours"}'::jsonb)`);
    assert.equal((await db.query('select count(*)::integer as n from public.agai_notification_events')).rows[0].n,0);
    await db.query('select public.agai_emaj_notification_set($1,$2)',[true,JSON.stringify(rules)]);
    await db.query(`insert into public.records(id,caserne,type,data)
      values('EMAJ__iv__2','EMAJ','iv','{"s":"en-cours"}'::jsonb)`);
    const event=(await db.query('select caserne_id,event_type from public.agai_notification_events')).rows[0];
    assert.deepEqual(event,{caserne_id:'EMAJ',event_type:'intervention_started'});
    await assert.rejects(db.query('select public.agai_emaj_notification_set($1,$2)',
      [true,JSON.stringify([{type:'intervention_started',enabled:true,roles:['personnel']}])]),
    /AGAI_EMAJ_NOTIFICATION_ROLE_INVALID/);
  }finally{await db.close();}
});
