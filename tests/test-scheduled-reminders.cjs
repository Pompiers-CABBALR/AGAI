const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const migration=read('supabase/migrations/20261221211703_scheduled_notification_reminders.sql');
const worker=read('supabase/functions/agai-notifications/index.mjs');
const ui=read('modules/35-reminder-settings-js.js');

test('les rappels sont inactifs à l’installation et la décision reste côté serveur',()=>{
  assert.match(migration,/enabled boolean not null default false/);
  assert.match(migration,/create policy agai_notification_reminder_settings_read/);
  assert.match(migration,/AGAI_REMINDER_SETTING_FORBIDDEN/);
  assert.match(migration,/AGAI_REMINDER_SUPERADMIN_REQUIRED/);
  assert.match(migration,/notification_dispatch_secret/);
  assert.match(migration,/extensions\.hmac\('scan:'/);
  assert.doesNotMatch(migration,/grant (?:insert|update|delete) on public\.agai_notification_reminder_settings to authenticated/);
  assert.match(worker,/verifyReminderScan/);
  assert.match(worker,/reminderCurrent\(event\)/);
  assert.match(worker,/reminder\.submitted\.has\(link\.login\)/);
  assert.match(worker,/REMINDER_TYPES\.has\(event\.event_type\)&&rule\.mandatory===true/);
});

test('les horaires suivent le fuseau français et la date réelle des événements',async()=>{
  globalThis.Deno={env:{get:()=>''},serve:()=>{}};
  try{
    const mod=await import('../supabase/functions/agai-notifications/index.mjs');
    const winter=mod.reminderParisClock(new Date('2027-01-30T17:00:00Z'));
    const summer=mod.reminderParisClock(new Date('2027-07-30T16:00:00Z'));
    assert.deepEqual(winter,{date:'2027-01-30',minutes:1080});
    assert.deepEqual(summer,{date:'2027-07-30',minutes:1080});
    assert.equal(mod.reminderDue('2027-02-06',{days_before:7,time:'18:00'},winter),true);
    assert.equal(mod.reminderDue('2027-02-06',{days_before:7,time:'18:00'},
      {date:'2027-01-30',minutes:1095}),false);
    assert.equal(mod.reminderDue('2027-02-06',{days_before:7,time:'18:00'},
      {date:'2027-01-29',minutes:1080}),false);
    assert.equal(mod.reminderDeadline('2027-01-04',{weekStartDay:1,
      deadline:{dayOfWeek:5,hour:18,minute:0}},'deadline').date,'2027-01-01');
    assert.equal(mod.preferenceAllows({enabled:false},'fmpa_reminder',new Date(),true),true);
    assert.equal(mod.preferenceAllows({enabled:false},'fmpa_reminder',new Date(),false),false);
  }finally{delete globalThis.Deno;}
});

test('les administrateurs règlent plusieurs horaires sans activer eux-mêmes une catégorie',()=>{
  assert.match(ui,/AGAI_WEEKLY_REMINDERS/);
  assert.match(ui,/agi_notification_reminder_setting_set|agai_notification_reminder_setting_set/);
  assert.match(ui,/schedules\.length>6/);
  assert.match(ui,/Le superadmin doit aussi activer la catégorie/);
  assert.match(read('modules/12-astreintes-js.js'),/agaiReminderSettingsLoad\('agai-weekly-reminders'/);
  assert.match(read('modules/18-planning-annuel-js.js'),/agaiReminderSettingsOpenCalendar\(\)/);
});

test('le balayage prépare un rappel FMPA du mois suivant et un événement commun sans envoi direct',async()=>{
  const previousFetch=globalThis.fetch;
  globalThis.Deno={env:{get:key=>key==='SUPABASE_URL'?'https://example.supabase.co':
    key==='SUPABASE_ANON_KEY'?'test-public-key':key==='SUPABASE_SERVICE_ROLE_KEY'?'test-service-key':''},
    serve:()=>{}};
  const posted=[];
  globalThis.fetch=async (url,init={})=>{
    const path=new URL(url).pathname;
    let rows=[];
    if(path.endsWith('/agai_notification_reminder_settings'))rows=[
      {caserne_id:'CIS05',reminder_type:'fmpa_reminder',enabled:true,
        schedules:[{days_before:1,time:'18:00'}]},
      {caserne_id:'EMAJ',reminder_type:'common_event_reminder',enabled:true,
        schedules:[{days_before:1,time:'18:00'}]}];
    else if(path.endsWith('/agai_station_options'))rows=[{caserne_id:'CIS05',notifications_enabled:true}];
    else if(path.endsWith('/agai_notification_rules'))rows=[
      {caserne_id:'CIS05',event_type:'fmpa_reminder',enabled:true},
      {caserne_id:'CIS05',event_type:'common_event_reminder',enabled:true}];
    else if(path.endsWith('/agai_fmpa_dates'))rows=[{id:'date-1',caserne_id:'CIS05',
      session_date:'2027-01-30',program_month:2,status:'confirmed'}];
    else if(path.endsWith('/agai_shared_calendar_events'))rows=[{id:'event-1',
      event_kind:'common',event_date:'2027-01-30',title:'Réunion des centres'}];
    else if(path.endsWith('/agai_notification_events')){
      posted.push(...JSON.parse(init.body));return new Response('',{status:201});
    }
    return new Response(JSON.stringify(rows),{status:200});
  };
  try{
    const mod=await import('../supabase/functions/agai-notifications/index.mjs?scan-reminders-test');
    const result=await mod.scanReminders(new Date('2027-01-29T17:00:00Z'));
    assert.equal(result.created,2);
    assert.deepEqual(posted.map(row=>row.event_type).sort(),
      ['common_event_reminder','fmpa_reminder']);
    assert.equal(posted[0].details.subject_date,'2027-01-30');
    assert.equal(posted.find(row=>row.event_type==='common_event_reminder').details.title,
      'Réunion des centres');
  }finally{globalThis.fetch=previousFetch;delete globalThis.Deno;}
});

test('un rappel de disponibilité ignore les agents ayant déjà saisi et une semaine validée est caduque',async()=>{
  const previousFetch=globalThis.fetch;
  globalThis.Deno={env:{get:key=>key==='SUPABASE_URL'?'https://example.supabase.co':
    key==='SUPABASE_ANON_KEY'?'test-public-key':key==='SUPABASE_SERVICE_ROLE_KEY'?'test-service-key':''},
    serve:()=>{}};
  let validated=false;
  globalThis.fetch=async url=>{
    const path=new URL(url).pathname;
    const rows=path.endsWith('/agai_notification_reminder_settings')
      ?[{enabled:true,schedules:[{days_before:1,time:'18:00'}]}]
      :path.endsWith('/records')&&new URL(url).searchParams.get('type')==='eq.config'
        ?[{data:{astrConfig:{weekStartDay:1,deadline:{dayOfWeek:5,hour:18,minute:0},
          deadlinePiquet:{dayOfWeek:0,hour:18,minute:0}},
          disposValidated:validated?{'20270104':true}:{}}}]
        :path.endsWith('/records')
          ?[{data:{login:'deja.saisi',slots:{'2027-01-04-07':true}}},
            {data:{login:'pas.saisi',slots:{}}}]:[];
    return new Response(JSON.stringify(rows),{status:200});
  };
  try{
    const mod=await import('../supabase/functions/agai-notifications/index.mjs?current-reminder-test');
    const event={event_type:'dispo_reminder',caserne_id:'CIS05',source_id:'20270104',
      details:{week_key:'20270104',deadline_date:'2027-01-01',
        days_before:1,reminder_time:'18:00'}};
    const current=await mod.reminderCurrent(event);
    assert.equal(current.valid,true);
    assert.deepEqual([...current.submitted],['deja.saisi']);
    validated=true;
    const done=await mod.reminderCurrent({...event,event_type:'week_validation_reminder'});
    assert.equal(done.valid,false);
  }finally{globalThis.fetch=previousFetch;delete globalThis.Deno;}
});
