// Notifications opérationnelles AGAI. Les alertes ne sont envoyées que si la
// caserne, la catégorie, le destinataire et son appareil y consentent.
import { createECDH, randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
import ece from './vendor/http-ece.mjs';
const ORIGIN = 'https://pompiers-cabbalr.github.io';
const PROJECT_URL = Deno.env.get('SUPABASE_URL') || '';
const PUBLISHABLE = Deno.env.get('SUPABASE_ANON_KEY') || '';
const LEGACY_SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
let secretKeys = {};
try { secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); } catch { /* legacy fallback */ }
const SERVICE = secretKeys.default || LEGACY_SERVICE;
const encoder = new TextEncoder();
const EVENT_TYPES = new Set([
  'intervention_pending','pilp_pending','intervention_started','pilp_started',
  'intervention_review','astreinte_change_requested','renfort_requested',
  'relief_requested','pending_threshold','dispo_reminder',
  'week_validation_reminder','piquet_validation_reminder','fmpa_reminder',
  'inter_uti_reminder','sainte_barbe_reminder','common_event_reminder'
]);
const REMINDER_TYPES = new Set([
  'dispo_reminder','week_validation_reminder','piquet_validation_reminder',
  'fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder','common_event_reminder'
]);

function cors() { return {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Max-Age': '3600', 'Vary': 'Origin'
}; }
function reply(body, status = 200) { return new Response(JSON.stringify(body), {
  status, headers: {...cors(), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}
}); }
function b64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
}
function serviceHeaders(extra = {}) {
  return {apikey: SERVICE, ...(SERVICE === LEGACY_SERVICE ? {Authorization:'Bearer '+SERVICE} : {}), ...extra};
}
async function database(path, init = {}) {
  const response = await fetch(PROJECT_URL+'/rest/v1/'+path, {
    ...init, headers: serviceHeaders({'Content-Type':'application/json',...init.headers}),
    cache:'no-store'
  });
  if (!response.ok) throw new Error('database_'+response.status);
  const content = await response.text();
  return content ? JSON.parse(content) : null;
}
async function userRpc(name,token,body={}) {
  const response=await fetch(PROJECT_URL+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:PUBLISHABLE,Authorization:'Bearer '+token,
      'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'
  });
  if(!response.ok)throw new Error('user_rpc_'+response.status);
  return response.json();
}
function query(table, filters = {}) {
  const params = new URLSearchParams(filters);
  return table+'?'+params.toString();
}
async function ownUser(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') || '');
  if (!match) return null;
  const response = await fetch(PROJECT_URL+'/auth/v1/user', {
    headers: {apikey:PUBLISHABLE, Authorization:'Bearer '+match[1]}, cache:'no-store'
  });
  if (!response.ok) return null;
  const identity = await response.json();
  if (!/^[0-9a-f-]{36}$/i.test(String(identity.id||''))) return null;
  const actor = await userRpc('agai_notification_actor',match[1]);
  if (!actor?.can_login || !actor.login || !actor.caserne_id) return null;
  return {...actor,user_id:identity.id,token:match[1]};
}
function endpointAllowed(value) {
  if (typeof value !== 'string' || value.length < 40 || value.length > 2048) return false;
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && (
      host === 'fcm.googleapis.com' || host.endsWith('.push.apple.com') ||
      host.endsWith('.push.services.mozilla.com') || host.endsWith('.notify.windows.com')
    );
  } catch { return false; }
}
async function vapidKeys() {
  let found = await database(query('agai_notification_vapid_keys',{select:'public_key,private_jwk',id:'eq.1'}));
  if (found?.[0]) return found[0];
  const pair = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const public_key = b64url(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)));
  const private_jwk = await crypto.subtle.exportKey('jwk',pair.privateKey);
  await database('agai_notification_vapid_keys?on_conflict=id', {
    method:'POST', headers:{Prefer:'resolution=ignore-duplicates'},
    body:JSON.stringify({id:1,public_key,private_jwk})
  });
  found = await database(query('agai_notification_vapid_keys',{select:'public_key,private_jwk',id:'eq.1'}));
  if (!found?.[0]) throw new Error('vapid_unavailable');
  return found[0];
}
function notificationPushPayload(type,eventId) {
  const safeType=EVENT_TYPES.has(type)||type==='device_test'?type:'generic';
  return JSON.stringify({v:1,type:safeType,...(Number.isSafeInteger(eventId)&&eventId>0?{eventId}:{})});
}
async function sendPush(subscription, keys, type, eventId) {
  const endpoint=subscription.endpoint;
  if(!endpointAllowed(endpoint))throw new Error('push_endpoint_invalid');
  if(Buffer.from(subscription.p256dh||'','base64url').length!==65
    ||Buffer.from(subscription.auth_secret||'','base64url').length!==16)
    throw new Error('push_subscription_invalid');
  const ephemeral=createECDH('prime256v1');
  ephemeral.generateKeys();
  const ciphertext=ece.encrypt(Buffer.from(notificationPushPayload(type,eventId),'utf8'),{
    version:'aes128gcm',dh:subscription.p256dh,authSecret:subscription.auth_secret,
    privateKey:ephemeral,salt:randomBytes(16).toString('base64url')
  });
  const header = b64url(encoder.encode(JSON.stringify({typ:'JWT',alg:'ES256'})));
  const payload = b64url(encoder.encode(JSON.stringify({
    aud:new URL(endpoint).origin, exp:Math.floor(Date.now()/1000)+3600, sub:ORIGIN
  })));
  const input = header+'.'+payload;
  const key = await crypto.subtle.importKey('jwk',keys.private_jwk,
    {name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign(
    {name:'ECDSA',hash:'SHA-256'},key,encoder.encode(input)));
  const response = await fetch(endpoint,{method:'POST',headers:{
    TTL:'300',Urgency:'normal',
    'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',
    Authorization:'vapid t='+input+'.'+b64url(signature)+', k='+keys.public_key
  },body:new Uint8Array(ciphertext)});
  return response.status;
}
function currentPersonnelStatus(user, date = new Date()) {
  if (!user) return 'unknown';
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
  const periods = Array.isArray(user._personnelPeriods) ? user._personnelPeriods : [];
  const active = periods.filter(p => p && !p.cancelledAt && p.start <= day &&
    (!p.end || day <= p.end) && (!p.cancelledFrom || day < p.cancelledFrom));
  if (active.some(p => p.kind === 'suspension')) return 'suspension';
  if (active.some(p => p.kind === 'disponibilite')) return 'disponibilite';
  if (active.some(p => p.kind === 'arret')) return 'arret';
  return 'actif';
}
function currentAccessStatus(row,date = new Date()) {
  if (!row || row.status === 'actif') return 'actif';
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
  return row.starts_on <= day && (!row.ends_on || day <= row.ends_on)
    ? row.status : 'actif';
}
function crewLogins(intervention) {
  const found = new Set([intervention?.agr,intervention?._agr2,intervention?.tireur].filter(Boolean));
  for (const list of [intervention?._equipage1,intervention?._equipage2])
    for (const member of Array.isArray(list) ? list : [])
      if (member?.login) found.add(member.login);
  return found;
}
function rolesFor(link, profile, teamLeads, phoneLogin) {
  const roles = new Set(['personnel']);
  if (link.app_role) roles.add(link.app_role);
  const functionName = String(profile?.fonction||'').toLocaleLowerCase('fr');
  if (functionName.includes('adjoint au chef')) roles.add('adjoint_chef_centre');
  else if (functionName.includes('chef de centre')) roles.add('chef_centre');
  if (functionName.includes('chef d’agrès') || functionName.includes("chef d'agrès")) roles.add('chef_agres');
  if (Array.isArray(profile?.rights) && profile.rights.includes('Tireur PILP')) roles.add('tireur_pilp');
  if (teamLeads.has(link.login) || functionName.includes("chef d'équipe")) roles.add('responsable_equipe');
  if (phoneLogin === link.login) roles.add('astreinte_telephonique');
  return roles;
}
function recipientAllowed(link,profile,access,credential,crew,rule,teamLeads,phoneLogin,now,station) {
  if (!profile || credential?.active!==true ||
    currentPersonnelStatus(profile,now)!=='actif' ||
    currentAccessStatus(access,now)!=='actif' || crew.has(link.login)) return false;
  const roles=rolesFor(link,profile,teamLeads,phoneLogin);
  if(link.caserne_id!==station){
    for(const role of Array.from(roles))if(role!==link.app_role)roles.delete(role);
  }
  return (rule.recipient_ids||[]).includes(link.auth_user_id) ||
    (rule.role_codes||[]).some(code=>roles.has(code));
}
function preferenceAllows(preference,eventType,now,mandatory=false) {
  if(mandatory)return true;
  return preference?.enabled!==false &&
    !(preference?.mute_until&&Date.parse(preference.mute_until)>now.getTime()) &&
    !preference?.muted_types?.includes(eventType);
}
function reminderParisClock(now=new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{
    timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(now).filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));
  return {date:parts.year+'-'+parts.month+'-'+parts.day,
    minutes:Number(parts.hour)*60+Number(parts.minute)};
}
function reminderDateShift(date,days) {
  const d=new Date(date+'T12:00:00Z');
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
function reminderDayIndex(date) {return new Date(date+'T12:00:00Z').getUTCDay();}
function reminderDue(targetDate,schedule,clock) {
  const due=reminderDateShift(targetDate,-Number(schedule.days_before));
  const [hour,minute]=String(schedule.time).split(':').map(Number);
  const days=(Date.parse(clock.date+'T12:00:00Z')-Date.parse(due+'T12:00:00Z'))/86400000;
  const late=days*1440+clock.minutes-hour*60-minute;
  return late>=0&&late<15;
}
function reminderWeekStarts(clock,weekStartDay) {
  const dates=[];
  for(let delta=-7;delta<=43;delta++){
    const date=reminderDateShift(clock.date,delta);
    if(reminderDayIndex(date)===weekStartDay)dates.push(date);
  }
  return dates;
}
function reminderDeadline(weekStart,config,kind) {
  const startDay=Number(config?.weekStartDay??1);
  const deadline=config?.[kind]||{dayOfWeek:kind==='deadline'?5:0,hour:18,minute:0};
  return {date:reminderDateShift(weekStart,-7+(Number(deadline.dayOfWeek)-startDay+7)%7),
    minutes:Number(deadline.hour)*60+Number(deadline.minute)};
}
function reminderRuleEnabled(station,type,options,rules) {
  return options.some(row=>row.caserne_id===station&&row.notifications_enabled===true)
    &&rules.some(row=>row.caserne_id===station&&row.event_type===type&&row.enabled===true);
}
async function scanReminders(now=new Date()) {
  const settings=await database('agai_notification_reminder_settings?select=caserne_id,reminder_type,enabled,schedules&enabled=eq.true');
  if(!settings?.length)return {created:0,reason:'no_enabled_schedule'};
  const clock=reminderParisClock(now);
  const [options,rules,configs,dates,shared]=await Promise.all([
    database('agai_station_options?select=caserne_id,notifications_enabled'),
    database('agai_notification_rules?select=caserne_id,event_type,enabled'),
    database('records?select=caserne,data&type=eq.config&deleted=eq.false'),
    database(query('agai_fmpa_dates',{select:'id,caserne_id,session_date,status',
      session_date:'gte.'+clock.date,order:'session_date.asc',limit:'500'})),
    database(query('agai_shared_calendar_events',{select:'id,event_kind,event_date,title',
      event_date:'gte.'+clock.date,order:'event_date.asc',limit:'200'}))
  ]);
  const configByStation=new Map((configs||[]).map(row=>[row.caserne,row.data||{}]));
  const events=[];
  const append=(station,type,source,subjectDate,schedule,details)=>{
    if(!reminderRuleEnabled(station,type,options||[],rules||[]))return;
    if(!reminderDue(subjectDate,schedule,clock))return;
    events.push({caserne_id:station,event_type:type,source_id:source,
      dedupe_key:[source,subjectDate,schedule.days_before,schedule.time].join(':'),
      details:{...details,subject_date:subjectDate,days_before:schedule.days_before,
        reminder_time:schedule.time}});
  };
  for(const setting of settings){
    const type=setting.reminder_type,schedules=setting.schedules||[];
    if(!REMINDER_TYPES.has(type)||!Array.isArray(schedules)||!schedules.length)continue;
    if(['dispo_reminder','week_validation_reminder','piquet_validation_reminder'].includes(type)){
      const station=setting.caserne_id,config=configByStation.get(station);
      if(!config)continue;
      const astr=config.astrConfig||{},startDay=Number(astr.weekStartDay??1);
      for(const weekStart of reminderWeekStarts(clock,startDay)){
        const week=weekStart.replaceAll('-','');
        if(type==='week_validation_reminder'&&config.disposValidated?.[week]===true)continue;
        if(type==='piquet_validation_reminder'&&config.piquetsValidated?.[week]===true)continue;
        const deadline=reminderDeadline(weekStart,astr,
          type==='dispo_reminder'?'deadline':'deadlinePiquet');
        for(const schedule of schedules){
          const dueDate=reminderDateShift(deadline.date,-Number(schedule.days_before));
          const [hour,minute]=schedule.time.split(':').map(Number);
          if(dueDate>deadline.date||dueDate===deadline.date&&hour*60+minute>=deadline.minutes)continue;
          append(station,type,week,deadline.date,schedule,{week_key:week,deadline_date:deadline.date});
        }
      }
    }else if(type==='fmpa_reminder'){
      for(const item of dates||[]){
        if(item.caserne_id!==setting.caserne_id||item.status!=='confirmed')continue;
        for(const schedule of schedules)append(item.caserne_id,type,item.id,
          item.session_date,schedule,{event_date:item.session_date});
      }
    }else if(setting.caserne_id==='EMAJ'){
      const kind=type==='inter_uti_reminder'?'inter_uti'
        :type==='sainte_barbe_reminder'?'sainte_barbe':'common';
      for(const item of shared||[]){
        if(item.event_kind!==kind)continue;
        for(const station of options||[]){
          if(!/^CIS[0-9]{2,}$/.test(station.caserne_id))continue;
          for(const schedule of schedules)append(station.caserne_id,type,item.id,
            item.event_date,schedule,{event_date:item.event_date,
              ...(kind==='common'?{title:item.title}:{})});
        }
      }
    }
  }
  if(events.length>500)throw new Error('reminder_batch_limit');
  if(events.length)await database('agai_notification_events?on_conflict=caserne_id,event_type,dedupe_key',{
    method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify(events)
  });
  return {created:events.length};
}
async function reminderCurrent(event) {
  if(!REMINDER_TYPES.has(event.event_type))return {valid:true,submitted:new Set()};
  const type=event.event_type,details=event.details||{};
  const scope=['inter_uti_reminder','sainte_barbe_reminder','common_event_reminder'].includes(type)
    ?'EMAJ':event.caserne_id;
  const settings=await database(query('agai_notification_reminder_settings',{
    select:'enabled,schedules',caserne_id:'eq.'+scope,reminder_type:'eq.'+type,limit:'1'
  }));
  const entry=settings?.[0];
  if(!entry?.enabled||!entry.schedules?.some(item=>
    item.days_before===details.days_before&&item.time===details.reminder_time))
    return {valid:false,submitted:new Set()};
  if(['fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder',
    'common_event_reminder'].includes(type)){
    const table=type==='fmpa_reminder'?'agai_fmpa_dates':'agai_shared_calendar_events';
    const select=type==='fmpa_reminder'?'caserne_id,session_date,status':'event_kind,event_date';
    const item=(await database(query(table,{select,id:'eq.'+event.source_id,limit:'1'})))?.[0];
    const valid=type==='fmpa_reminder'
      ?item?.caserne_id===event.caserne_id&&item?.status==='confirmed'
        &&item?.session_date===details.event_date
      :item?.event_kind===(type==='inter_uti_reminder'?'inter_uti'
        :type==='sainte_barbe_reminder'?'sainte_barbe':'common')
        &&item?.event_date===details.event_date;
    return {valid,submitted:new Set()};
  }
  const week=String(details.week_key||'');
  if(!/^\d{8}$/.test(week)||week!==event.source_id)return {valid:false,submitted:new Set()};
  const config=(await database(query('records',{select:'data',type:'eq.config',
    caserne:'eq.'+event.caserne_id,deleted:'eq.false',limit:'1'})))?.[0]?.data;
  if(!config)return {valid:false,submitted:new Set()};
  if(type==='week_validation_reminder'&&config.disposValidated?.[week]===true
    ||type==='piquet_validation_reminder'&&config.piquetsValidated?.[week]===true)
    return {valid:false,submitted:new Set()};
  const deadline=reminderDeadline(week.slice(0,4)+'-'+week.slice(4,6)+'-'+week.slice(6,8),
    config.astrConfig||{},type==='dispo_reminder'?'deadline':'deadlinePiquet');
  if(deadline.date!==details.deadline_date)return {valid:false,submitted:new Set()};
  if(type!=='dispo_reminder')return {valid:true,submitted:new Set()};
  const rows=await database(query('records',{select:'data',type:'eq.dispo',
    caserne:'eq.'+event.caserne_id,deleted:'eq.false','data->>wk':'eq.'+week}));
  const submitted=new Set((rows||[]).filter(row=>row.data?.slots&&
    Object.keys(row.data.slots).length>0).map(row=>row.data.login));
  return {valid:true,submitted};
}
async function dispatch(event) {
  const [options, rules, links, users, teams, duties, access, credentials] = await Promise.all([
    database(query('agai_station_options',{select:'notifications_enabled',caserne_id:'eq.'+event.caserne_id,limit:'1'})),
    database(query('agai_notification_rules',{select:'enabled,role_codes,recipient_ids,mandatory',caserne_id:'eq.'+event.caserne_id,event_type:'eq.'+event.event_type,limit:'1'})),
    database(query('agai_auth_links',{select:'auth_user_id,login,caserne_id,app_role',
      or:'(caserne_id.eq.'+event.caserne_id+',app_role.eq.superadmin,app_role.eq.chef_corps'
        +(event.caserne_id==='EMAJ'?',app_role.eq.responsable_formation':'')+')'})),
    database(query('records',{select:'data',caserne:'eq.'+event.caserne_id,type:'eq.user',deleted:'eq.false'})),
    database(query('records',{select:'data',caserne:'eq.'+event.caserne_id,type:'eq.equipe',deleted:'eq.false'})),
    database(query('records',{select:'data',caserne:'eq.'+event.caserne_id,type:'eq.astrTelDuty',deleted:'eq.false'})),
    database('agai_personnel_access?select=login,status,starts_on,ends_on'),
    database('agai_identity_credentials?select=login,active')
  ]);
  if (!options?.[0]?.notifications_enabled || !rules?.[0]?.enabled) return {done:true,reason:'disabled'};
  const rule = rules[0];
  const reminder=await reminderCurrent(event);
  if(!reminder.valid)return {done:true,reason:'stale_reminder'};
  const profileByLogin = new Map((users||[]).map(row => [row.data?.l,row.data]));
  if(event.caserne_id==='EMAJ'){
    const globals=await database(query('records',{select:'data',caserne:'eq._GLOBAL',
      type:'eq.global',deleted:'eq.false',limit:'1'}));
    const accounts=globals?.[0]?.data?.GLOBAL_ACCOUNTS||[];
    for(const account of Array.isArray(accounts)?accounts:[])
      if(account?.role==='chef_corps'&&account.l)profileByLogin.set(account.l,account);
  }
  const external=(links||[]).filter(link=>link.caserne_id!==event.caserne_id
    &&(rule.role_codes||[]).includes(link.app_role));
  for(const link of external){
    const own=await database(query('records',{select:'data',caserne:'eq.'+link.caserne_id,
      type:'eq.user',deleted:'eq.false','data->>l':'eq.'+link.login,limit:'1'}));
    if(own?.[0]?.data)profileByLogin.set(link.login,own[0].data);
  }
  const teamLeads = new Set((teams||[]).map(row => row.data?.resp).filter(Boolean));
  const now = new Date();
  const phoneLogin = (duties||[]).map(row => row.data).find(duty =>
    duty?.login && Date.parse(duty.start) <= now.getTime() && now.getTime() < Date.parse(duty.end))?.login;
  let activeRecord = null;
  if (event.source_id && ['intervention_started','pilp_started','intervention_pending','pilp_pending'].includes(event.event_type)) {
    const source = await database(query('records',{select:'data,deleted',id:'eq.'+event.source_id,limit:'1'}));
    activeRecord = source?.[0] && !source[0].deleted ? source[0].data : null;
    if (!activeRecord || (event.source_status && activeRecord.s !== event.source_status))
      return {done:true,reason:'stale'};
  }
  const crew = event.event_type.endsWith('_started') ? crewLogins(activeRecord) : new Set();
  const accessByLogin = new Map((access||[]).map(row => [row.login,row]));
  const credentialByLogin = new Map((credentials||[]).map(row => [row.login,row]));
  const preselected = new Map();
  for (const link of links||[]) {
    if(event.event_type==='dispo_reminder'&&reminder.submitted.has(link.login))continue;
    const profile = profileByLogin.get(link.login);
    if (recipientAllowed(link,profile,accessByLogin.get(link.login),credentialByLogin.get(link.login),
      crew,rule,teamLeads,phoneLogin,now,event.caserne_id))
      preselected.set(link.auth_user_id,link);
  }
  const ids=Array.from(preselected.keys());
  const preferences=ids.length?await database(query('agai_notification_preferences',{
    select:'user_id,enabled,muted_types,mute_until',user_id:'in.('+ids.join(',')+')'
  })):[];
  const preferenceByUser=new Map((preferences||[]).map(row=>[row.user_id,row]));
  const chosen=new Set(ids.filter(id=>{
    return preferenceAllows(preferenceByUser.get(id),event.event_type,now,
      REMINDER_TYPES.has(event.event_type)&&rule.mandatory===true);
  }));
  const existingInbox = await database(query('agai_notification_inbox',{
    select:'event_id,user_id',event_id:'eq.'+event.id
  }));
  const already = new Set((existingInbox||[]).map(row => row.user_id));
  const newInbox = Array.from(chosen).filter(user_id => !already.has(user_id))
    .map(user_id => ({event_id:event.id,user_id}));
  if (newInbox.length) await database('agai_notification_inbox?on_conflict=event_id,user_id', {
    method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify(newInbox)
  });
  const subscriptions=chosen.size?await database(query('agai_notification_subscriptions',{
    select:'endpoint,user_id,p256dh,auth_secret',user_id:'in.('+Array.from(chosen).join(',')+')'
  })):[];
  const targets = (subscriptions||[]).filter(row => chosen.has(row.user_id) && endpointAllowed(row.endpoint));
  if (!targets.length) return {done:true,recipients:chosen.size,devices:0};
  const delivered = await database(query('agai_notification_deliveries',{
    select:'endpoint,status',event_id:'eq.'+event.id
  }));
  const accepted = new Set((delivered||[]).filter(row => row.status==='accepted').map(row => row.endpoint));
  const pending = targets.filter(row => !accepted.has(row.endpoint));
  if (!pending.length) return {done:true,recipients:chosen.size,devices:targets.length};
  const keys = await vapidKeys();
  const results = await Promise.all(pending.map(async row => {
    let status;
    try { status = await sendPush(row,keys,event.event_type,event.id); }
    catch { status = 0; }
    const outcome = status===201 || status===202 ? 'accepted' : 'http-'+status;
    await database('agai_notification_deliveries?on_conflict=event_id,endpoint', {
      method:'POST',headers:{Prefer:'resolution=merge-duplicates'},
      body:JSON.stringify({event_id:event.id,endpoint:row.endpoint,status:outcome,attempted_at:new Date().toISOString()})
    });
    await database(query('agai_notification_subscriptions',{endpoint:'eq.'+row.endpoint}), {
      method:'PATCH',body:JSON.stringify({last_delivery_at:new Date().toISOString(),last_delivery_status:outcome})
    });
    if (status===404 || status===410) await database(query('agai_notification_subscriptions',{endpoint:'eq.'+row.endpoint}),{method:'DELETE'});
    return outcome;
  }));
  return {done:results.every(item => item==='accepted' || item==='http-404' || item==='http-410'),
    recipients:chosen.size,devices:targets.length};
}
async function verifyDispatch(id,signature) {
  if (!Number.isSafeInteger(id) || id<1 || !/^[a-f0-9]{64}$/.test(String(signature||''))) return false;
  const secret = await database('rpc/agai_notification_service_secret',{method:'POST',body:'{}'});
  const key = await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(String(id))));
  const actual = Uint8Array.from(String(signature).match(/../g),hex => parseInt(hex,16));
  return expected.length===actual.length && expected.every((byte,index) => byte===actual[index]);
}
async function verifyReminderScan(minute,signature) {
  if(!Number.isSafeInteger(minute)||Math.abs(minute-Math.floor(Date.now()/60000))>2
    ||!/^[a-f0-9]{64}$/.test(String(signature||'')))return false;
  const secret=await database('rpc/agai_notification_service_secret',{method:'POST',body:'{}'});
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),
    {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const expected=new Uint8Array(await crypto.subtle.sign('HMAC',key,
    encoder.encode('scan:'+minute)));
  const actual=Uint8Array.from(signature.match(/../g),hex=>parseInt(hex,16));
  let different=0;
  for(let index=0;index<expected.length;index++)different|=expected[index]^actual[index];
  return different===0;
}
async function handleReminderScan(input) {
  if(!await verifyReminderScan(Number(input.minute),input.signature))
    return reply({error:'signature_refused'},403);
  return reply(await scanReminders());
}
async function handleDispatch(input) {
  if (!await verifyDispatch(Number(input.id),input.signature)) return reply({error:'signature_refused'},403);
  const event = await database('rpc/agai_notification_claim',{
    method:'POST',body:JSON.stringify({p_event_id:input.id})
  });
  if (!event) return reply({claimed:false});
  try {
    const result = await dispatch(event);
    await database(query('agai_notification_events',{id:'eq.'+event.id}),{
      method:'PATCH',body:JSON.stringify({delivered_at:result.done?new Date().toISOString():null,
        last_error:result.done?null:'delivery_pending'})
    });
    return reply({claimed:true,...result});
  } catch (error) {
    await database(query('agai_notification_events',{id:'eq.'+event.id}),{
      method:'PATCH',body:JSON.stringify({last_error:String(error?.message||'dispatch_error').slice(0,200)})
    }).catch(()=>{});
    return reply({error:'dispatch_unavailable'},503);
  }
}

async function handleUser(req,input) {
  const actor = await ownUser(req);
  if (!actor) return reply({error:'Connexion requise'},401);
  if (input.action==='key') return reply({publicKey:(await vapidKeys()).public_key});
  if (input.action==='status' || input.action==='unsubscribe' || input.action==='test') {
    if (!endpointAllowed(input.endpoint)) return reply({error:'Abonnement invalide'},400);
    const own = await database(query('agai_notification_subscriptions',{
      select:'endpoint,p256dh,auth_secret,test_requested_at,last_delivery_status,last_delivery_at',endpoint:'eq.'+input.endpoint,
      user_id:'eq.'+actor.user_id,limit:'1'
    }));
    if (!own?.[0]) return reply({error:'Appareil non inscrit'},404);
    if (input.action==='status') return reply({active:true,delivery:own[0].last_delivery_status,
      deliveryAt:own[0].last_delivery_at});
    if (input.action==='unsubscribe') {
      await database(query('agai_notification_subscriptions',{endpoint:'eq.'+input.endpoint,user_id:'eq.'+actor.user_id}),{method:'DELETE'});
      return reply({active:false});
    }
    if (own[0].test_requested_at && Date.now()-Date.parse(own[0].test_requested_at)<30000)
      return reply({error:'Attendez 30 secondes entre deux essais'},429);
    await database(query('agai_notification_subscriptions',{endpoint:'eq.'+input.endpoint,user_id:'eq.'+actor.user_id}),{
      method:'PATCH',body:JSON.stringify({test_requested_at:new Date().toISOString()})
    });
    let status;
    try { status=await sendPush(own[0],await vapidKeys(),'device_test'); }
    catch { status=0; }
    const accepted=status===201||status===202;
    await database(query('agai_notification_subscriptions',{
      endpoint:'eq.'+input.endpoint,user_id:'eq.'+actor.user_id
    }),{method:'PATCH',body:JSON.stringify({
      last_delivery_at:new Date().toISOString(),
      last_delivery_status:accepted?'accepted':'http-'+status
    })});
    if(status===404||status===410)await database(query('agai_notification_subscriptions',{
      endpoint:'eq.'+input.endpoint,user_id:'eq.'+actor.user_id
    }),{method:'DELETE'});
    return reply({sent:accepted,status,...(accepted?{}:{error:status
      ?'Test refusé par le service de notification (HTTP '+status+').'
      :'Service de notification injoignable.'})},accepted?200:502);
  }
  if (input.action==='subscribe') {
    const sub=input.subscription, endpoint=sub?.endpoint;
    if (!endpointAllowed(endpoint) || !/^[\w-]{30,}$/.test(String(sub?.keys?.p256dh||'')) ||
      !/^[\w-]{10,}$/.test(String(sub?.keys?.auth||''))) return reply({error:'Abonnement invalide'},400);
    const own = await database(query('agai_notification_subscriptions',{select:'endpoint',user_id:'eq.'+actor.user_id}));
    if (own?.some(row => row.endpoint===endpoint)) return reply({active:true});
    if (own?.length>=8) return reply({error:'Limite de 8 appareils atteinte'},409);
    await database('agai_notification_subscriptions?on_conflict=endpoint',{
      method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({
      endpoint,user_id:actor.user_id,caserne_id:actor.caserne_id,
      p256dh:sub.keys.p256dh,auth_secret:sub.keys.auth
    })});
    return reply({active:true});
  }
  if (input.action==='profile' || input.action==='preference_save') {
    if (input.action==='preference_save') {
      const until=input.muteUntil ? new Date(input.muteUntil) : null;
      if (typeof input.enabled!=='boolean' || until && (!Number.isFinite(until.getTime()) ||
        until.getTime()<=Date.now() || until.getTime()>Date.now()+180*86400000))
        return reply({error:'Date de reprise invalide'},400);
      const muted=Array.isArray(input.mutedTypes)?input.mutedTypes:[];
      if (muted.length>EVENT_TYPES.size || muted.some(type=>!EVENT_TYPES.has(type)))
        return reply({error:'Catégorie invalide'},400);
      await userRpc('agai_notification_preference_set',actor.token,{
        p_enabled:input.enabled,p_muted_types:muted,p_mute_until:until?.toISOString()||null
      });
    }
    const preference = await database(query('agai_notification_preferences',{
      select:'enabled,muted_types,mute_until',user_id:'eq.'+actor.user_id,limit:'1'
    }));
    const option = await database(query('agai_station_options',{
      select:'notifications_enabled',caserne_id:'eq.'+actor.caserne_id,limit:'1'
    }));
    const rules = await database(query('agai_notification_rules',{
      select:'event_type,enabled,role_codes,recipient_ids,mandatory',caserne_id:'eq.'+actor.caserne_id
    }));
    const emOptions=actor.app_role==='responsable_formation'||actor.app_role==='chef_corps'
      ?await database(query('agai_station_options',{select:'notifications_enabled',
        caserne_id:'eq.EMAJ',limit:'1'})):[];
    const emRules=emOptions?.[0]?.notifications_enabled
      ?await database(query('agai_notification_rules',{
        select:'event_type,enabled,role_codes,recipient_ids,mandatory',caserne_id:'eq.EMAJ'})):[];
    const [userRows,teamRows,dutyRows]=await Promise.all([
      database(query('records',{select:'data',caserne:'eq.'+actor.caserne_id,type:'eq.user',deleted:'eq.false'})),
      database(query('records',{select:'data',caserne:'eq.'+actor.caserne_id,type:'eq.equipe',deleted:'eq.false'})),
      database(query('records',{select:'data',caserne:'eq.'+actor.caserne_id,type:'eq.astrTelDuty',deleted:'eq.false'}))
    ]);
    let profile=(userRows||[]).find(row=>row.data?.l===actor.login)?.data;
    if(!profile&&actor.app_role==='chef_corps'){
      const globals=await database(query('records',{select:'data',caserne:'eq._GLOBAL',
        type:'eq.global',deleted:'eq.false',limit:'1'}));
      profile=(globals?.[0]?.data?.GLOBAL_ACCOUNTS||[]).find(account=>
        account?.l===actor.login)||null;
    }
    const teamLeads=new Set((teamRows||[]).map(row=>row.data?.resp).filter(Boolean));
    const phoneLogin=(dutyRows||[]).map(row=>row.data).find(duty=>duty?.login&&
      Date.parse(duty.start)<=Date.now()&&Date.now()<Date.parse(duty.end))?.login;
    const roles=rolesFor(actor,profile,teamLeads,phoneLogin);
    const available=option?.[0]?.notifications_enabled&&currentPersonnelStatus(profile)==='actif'
      ?(rules||[]).filter(rule=>rule.enabled&&((rule.recipient_ids||[]).includes(actor.user_id)
        ||(rule.role_codes||[]).some(code=>roles.has(code)))).map(rule=>rule.event_type):[];
    if(emOptions?.[0]?.notifications_enabled&&currentPersonnelStatus(profile)==='actif')
      for(const rule of emRules||[])if(rule.enabled&&((rule.recipient_ids||[]).includes(actor.user_id)
        ||(rule.role_codes||[]).includes(actor.app_role))&&!available.includes(rule.event_type))
        available.push(rule.event_type);
    const mandatory=[...(rules||[]),...(emRules||[])].filter(rule=>rule.enabled&&rule.mandatory
      &&available.includes(rule.event_type)).map(rule=>rule.event_type);
    return reply({preference:preference?.[0]||{enabled:true,muted_types:[],mute_until:null},
      stationEnabled:option?.[0]?.notifications_enabled===true||emOptions?.[0]?.notifications_enabled===true,available,mandatory,
      automaticPause:currentPersonnelStatus(profile)!=='actif',rules});
  }
  if (input.action==='inbox' || input.action==='mark_read') {
    if (input.action==='mark_read') {
      const id=input.eventId;
      if (id!==null && id!==undefined && (!Number.isSafeInteger(id)||id<1))
        return reply({error:'Identifiant invalide'},400);
      await userRpc('agai_notification_mark_read',actor.token,{p_event_id:id||null});
    }
    const inbox=await database(query('agai_notification_inbox',{
      select:'event_id,read_at,created_at',user_id:'eq.'+actor.user_id,
      order:'created_at.desc',limit:'40'
    }));
    const ids=(inbox||[]).map(row=>row.event_id);
    const events=ids.length?await database(query('agai_notification_events',{
      select:'id,caserne_id,event_type,created_at,details,source_id',id:'in.('+ids.join(',')+')'
    })):[];
    return reply({inbox:(inbox||[]).map(row=>({...row,event:(events||[]).find(e=>e.id===row.event_id)||null}))});
  }
  if (input.action==='config') {
    if (actor.app_role!=='superadmin' || !actor.can_operate)
      return reply({error:'Réservé au superadmin'},403);
    const [stations,rules,accounts] = await Promise.all([
      database('agai_station_options?select=caserne_id,notifications_enabled,alert_threshold_enabled,alert_start,alert_step'),
      database('agai_notification_rules?select=caserne_id,event_type,enabled,role_codes,recipient_ids,mandatory'),
      database('agai_auth_links?select=auth_user_id,login,caserne_id,app_role')
    ]);
    return reply({stations,rules,accounts});
  }
  return reply({error:'Action inconnue'},400);
}

if (typeof Deno!=='undefined') Deno.serve(async req => {
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers:cors()});
  if (req.method!=='POST') return reply({error:'Méthode refusée'},405);
  if (req.headers.get('Origin') && req.headers.get('Origin')!==ORIGIN)
    return reply({error:'Origine refusée'},403);
  if (!PROJECT_URL || !PUBLISHABLE || !SERVICE) return reply({error:'Configuration indisponible'},503);
  let input;
  try { input=await req.json(); } catch { return reply({error:'Requête invalide'},400); }
  if (!input || typeof input.action!=='string') return reply({error:'Action invalide'},400);
  try { return input.action==='dispatch' ? await handleDispatch(input)
    :input.action==='scan_reminders'?await handleReminderScan(input):await handleUser(req,input); }
  catch { return reply({error:'Service momentanément indisponible'},503); }
});

export {endpointAllowed,currentPersonnelStatus,currentAccessStatus,crewLogins,rolesFor,
  recipientAllowed,preferenceAllows,reminderParisClock,reminderDateShift,
  reminderDue,reminderWeekStarts,reminderDeadline,scanReminders,reminderCurrent,
  notificationPushPayload,sendPush};
