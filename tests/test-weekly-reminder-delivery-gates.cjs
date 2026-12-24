const test=require('node:test');
const assert=require('node:assert/strict');

test('les trois rappels hebdomadaires respectent les catégories, échéances et dédoublonnages',async()=>{
 const previousFetch=globalThis.fetch,previousDeno=globalThis.Deno;
 globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-public',SUPABASE_SERVICE_ROLE_KEY:'fixture-service'})[k]||''},serve:()=>{}};
 const schedule={
  dispo_reminder:[{days_before:6,time:'18:00'},{days_before:3,time:'18:00'},{days_before:1,time:'18:00'},{days_before:0,time:'18:00'}],
  week_validation_reminder:[{days_before:1,time:'18:00'},{days_before:0,time:'12:00'}],
  piquet_validation_reminder:[{days_before:1,time:'18:00'},{days_before:0,time:'12:00'}]};
 const unique=new Map();let enabled=false,validated=false;
 globalThis.fetch=async (url,init={})=>{
  const u=new URL(url),table=u.pathname.split('/').pop();
  let rows=[];
  if(table==='agai_notification_reminder_settings')rows=Object.entries(schedule).map(([type,schedules])=>({caserne_id:'CIS05',reminder_type:type,enabled:true,schedules}));
  else if(table==='agai_station_options')rows=[{caserne_id:'CIS05',notifications_enabled:true}];
  else if(table==='agai_notification_rules')rows=Object.keys(schedule).map(type=>({caserne_id:'CIS05',event_type:type,enabled}));
  else if(table==='records')rows=[{caserne:'CIS05',data:{astrConfig:{weekStartDay:1,
   deadline:{dayOfWeek:5,hour:22,minute:0},deadlinePiquet:{dayOfWeek:6,hour:22,minute:0}},
   disposValidated:validated?{'20261228':true}:{},piquetsValidated:validated?{'20261228':true}:{}}}];
  else if(table==='agai_notification_events'){
   assert.equal(init.method,'POST');
   for(const event of JSON.parse(init.body))unique.set(event.caserne_id+':'+event.event_type+':'+event.dedupe_key,event);
   return new Response(null,{status:201});
  }else if(!['agai_fmpa_dates','agai_shared_calendar_events'].includes(table))throw Error('Unexpected request');
  return new Response(JSON.stringify(rows));
 };
 try{
  const mod=await import('../supabase/functions/agai-notifications/index.mjs?weekly-production-shape');
  assert.equal((await mod.scanReminders(new Date('2026-12-24T17:00:00Z'))).created,0);
  assert.equal(unique.size,0);
  enabled=true;
  assert.equal((await mod.scanReminders(new Date('2026-12-24T17:00:00Z'))).created,1);
  assert.equal([...unique.values()][0].source_id,'20261228');
  assert.equal([...unique.values()][0].event_type,'dispo_reminder');
  unique.clear();
  assert.equal((await mod.scanReminders(new Date('2026-12-25T17:00:00Z'))).created,3);
  assert.deepEqual([...unique.values()].map(x=>x.event_type).sort(),Object.keys(schedule).sort());
  await mod.scanReminders(new Date('2026-12-25T17:05:00Z'));
  assert.equal(unique.size,3);
  unique.clear();
  assert.equal((await mod.scanReminders(new Date('2026-12-26T11:00:00Z'))).created,2);
  assert.deepEqual([...unique.values()].map(x=>x.event_type).sort(),['piquet_validation_reminder','week_validation_reminder']);
  unique.clear();validated=true;
  assert.equal((await mod.scanReminders(new Date('2026-12-26T11:00:00Z'))).created,0);
  assert.equal(unique.size,0);
  assert.equal((await mod.scanReminders(new Date('2026-12-25T21:00:00Z'))).created,0);
 }finally{globalThis.fetch=previousFetch;if(previousDeno)globalThis.Deno=previousDeno;else delete globalThis.Deno;}
});
