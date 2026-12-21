const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

const migration=fs.readFileSync(path.join(__dirname,
  '../../supabase/migrations/20261221211703_scheduled_notification_reminders.sql'),'utf8');
const commonSql=migration.slice(migration.indexOf('-- Un rendez-vous commun'),
  migration.indexOf('create table public.agai_notification_reminder_settings'));
const reminderSql=migration.slice(migration.indexOf('create table public.agai_notification_reminder_settings'),
  migration.indexOf('create or replace function agai_private.notification_rule_set'));
const baseFmpa=fs.readFileSync(path.join(__dirname,
  '../../supabase/migrations/20261220202951_fmpa_shared_calendar.sql'),'utf8');
const baseEvents=fs.readFileSync(path.join(__dirname,
  '../../supabase/migrations/20261221092533_shared_calendar_events.sql'),'utf8');

test('événement commun : titre et date seuls, puis heure et lieu, avec contrôle du rôle et historique',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key,caserne text,type text,
        data jsonb not null,deleted boolean not null default false);
      insert into public.records values('_GLOBAL__global__main','_GLOBAL','global',
        '{"CASERNES":[{"id":"CIS02"},{"id":"CIS05"}]}',false);
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,
        can_login boolean,can_operate boolean)
      language sql stable as $$ select 'viewer'::text,
        current_setting('agai.station',true)::text,
        current_setting('agai.role',true)::text,true,true $$;`);
    await db.exec(baseFmpa);
    await db.exec(baseEvents);
    await db.exec(commonSql);
    const as=async role=>{
      await db.query('select set_config($1,$2,false)', ['agai.role',role]);
      await db.query('select set_config($1,$2,false)', ['agai.station','EMAJ']);
    };
    await as('agent');
    await assert.rejects(db.query(`select public.agai_shared_custom_event_save(
      null,'2027-05-12','Réunion')`),/AGAI_SHARED_EVENT_FORBIDDEN/);
    await as('chef_corps');
    const created=(await db.query(`select public.agai_shared_custom_event_save(
      null,'2027-05-12','Réunion') as item`)).rows[0].item;
    assert.equal(created.title,'Réunion');
    assert.equal(created.event_time,null);
    assert.equal(created.lieu,'');
    const updated=(await db.query(`select public.agai_shared_custom_event_save(
      $1,'2027-05-12','Réunion','18:30','Caserne de Lapugnoy',$2) as item`,
      [created.id,created.updated_at])).rows[0].item;
    assert.equal(updated.event_time,'18:30:00');
    assert.equal(updated.lieu,'Caserne de Lapugnoy');
    await assert.rejects(db.query(`select public.agai_shared_custom_event_save(
      $1,'2027-05-12','Réunion','19:00','Autre lieu',$2)`,
      [created.id,created.updated_at]),/AGAI_SHARED_EVENT_CHANGED/);
    const audit=(await db.query(`select action,before_value,after_value
      from agai_private.fmpa_calendar_audit where item_key=$1 order by id`,
      [created.id])).rows;
    assert.equal(audit.length,2);
    assert.equal(audit[1].before_value.lieu,'');
    assert.equal(audit[1].after_value.lieu,'Caserne de Lapugnoy');
    await as('responsable_formation');
    const also=(await db.query(`select public.agai_shared_custom_event_save(
      null,'2027-05-13','Journée commune') as item`)).rows[0].item;
    assert.equal(also.event_kind,'common');
    const privilege=(await db.query(`select
      has_column_privilege('authenticated','public.agai_shared_calendar_events','title','SELECT') as title,
      has_column_privilege('authenticated','public.agai_shared_calendar_events','event_time','SELECT') as event_time,
      has_column_privilege('authenticated','public.agai_shared_calendar_events','lieu','SELECT') as lieu`)).rows[0];
    assert.deepEqual(privilege,{title:true,event_time:true,lieu:true});
  }finally{await db.close();}
});

test('rappels : horaires par caserne, rôle État-Major et obligation réservée au superadmin',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema agai_private;
      create table public.records(id text primary key,caserne text,type text,
        data jsonb not null,deleted boolean not null default false);
      insert into public.records values('_GLOBAL__global__main','_GLOBAL','global',
        '{"CASERNES":[{"id":"CIS02"},{"id":"CIS05"}]}',false);
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,
        can_login boolean,can_operate boolean)
      language sql stable as $$ select 'viewer'::text,
        current_setting('agai.station',true)::text,
        current_setting('agai.role',true)::text,true,true $$;
      create table public.agai_notification_rules(
        caserne_id text not null,event_type text not null,enabled boolean not null default false,
        role_codes text[] not null default '{}',recipient_ids uuid[] not null default '{}',
        mandatory boolean not null default false,updated_by text not null,
        updated_at timestamptz not null default now(),primary key(caserne_id,event_type));
      create table agai_private.notification_rules_audit(
        id bigint generated always as identity primary key,caserne_id text,event_type text,
        actor_login text,before_value jsonb,after_value jsonb);`);
    await db.exec(baseFmpa);
    await db.exec(reminderSql);
    const as=async(role,station)=>{
      await db.query('select set_config($1,$2,false)', ['agai.role',role]);
      await db.query('select set_config($1,$2,false)', ['agai.station',station]);
    };
    const set=(station,type,enabled,schedules)=>db.query(
      'select public.agai_notification_reminder_setting_set($1,$2,$3,$4) as item',
      [station,type,enabled,JSON.stringify(schedules)]);
    await as('agent','CIS05');
    await assert.rejects(set('CIS05','dispo_reminder',true,
      [{days_before:2,time:'18:00'}]),/AGAI_REMINDER_SETTING_FORBIDDEN/);
    await as('administrateur_caserne','CIS05');
    const own=(await set('CIS05','dispo_reminder',true,
      [{days_before:3,time:'18:00'},{days_before:1,time:'19:30'}])).rows[0].item;
    assert.equal(own.enabled,true);
    assert.equal(own.schedules.length,2);
    await assert.rejects(set('CIS02','dispo_reminder',true,
      [{days_before:2,time:'18:00'}]),/AGAI_REMINDER_SETTING_FORBIDDEN/);
    await assert.rejects(set('CIS05','dispo_reminder',true,
      [{days_before:2,time:'18:02'}]),/AGAI_REMINDER_SCHEDULE_INVALID/);
    await assert.rejects(set('CIS05','dispo_reminder',true,[]),
      /AGAI_REMINDER_SETTING_FORBIDDEN/);
    await assert.rejects(set('CIS05','dispo_reminder',true,
      [{days_before:2,time:'18:00'},{days_before:2,time:'18:00'}]),
      /AGAI_REMINDER_SCHEDULE_DUPLICATE/);
    await assert.rejects(db.query(`select public.agai_notification_mandatory_set(
      'CIS05','dispo_reminder',true)`),/AGAI_REMINDER_SUPERADMIN_REQUIRED/);
    await as('responsable_formation','EMAJ');
    await set('EMAJ','inter_uti_reminder',true,[{days_before:7,time:'18:00'}]);
    await set('EMAJ','common_event_reminder',true,[{days_before:1,time:'18:00'}]);
    await assert.rejects(set('EMAJ','sainte_barbe_reminder',true,
      [{days_before:7,time:'18:00'}]),/AGAI_REMINDER_SETTING_FORBIDDEN/);
    await as('chef_corps','EMAJ');
    await set('EMAJ','sainte_barbe_reminder',true,[{days_before:7,time:'18:00'}]);
    await as('superadmin','EMAJ');
    const mandatory=(await db.query(`select public.agai_notification_mandatory_set(
      'CIS05','dispo_reminder',true) as item`)).rows[0].item;
    assert.equal(mandatory.mandatory,true);
    assert.equal(mandatory.enabled,false);
    assert.equal((await db.query(`select count(*)::integer as n
      from agai_private.notification_rules_audit`)).rows[0].n,1);
  }finally{await db.close();}
});
