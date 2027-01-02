// Notifications réelles : règles serveur par caserne, préférence personnelle,
// appareils Web Push et boîte de réception. Aucune alerte n'est simulée ici.
function agaiNotificationEndpoint(){
  return (typeof SB_URL==='string'?SB_URL:'').replace(/\/$/,'')+'/functions/v1/agai-notifications';
}
const AGAI_NOTIFICATION_TYPES=[
  ['intervention_pending','Intervention en attente'],
  ['pilp_pending','PILP en attente'],
  ['intervention_started','Intervention en cours'],
  ['pilp_started','PILP en cours'],
  ['intervention_review','Intervention à contrôler'],
  ['astreinte_change_requested','Demande de changement de disponibilité'],
  ['renfort_requested','Demande de renfort'],
  ['relief_requested','Demande de relève'],
  ['pending_threshold','Seuil d’interventions en attente'],
  ['dispo_reminder','Rappel de saisie des disponibilités'],
  ['week_validation_reminder','Rappel de validation de la semaine'],
  ['piquet_validation_reminder','Rappel de validation des piquets'],
  ['fmpa_reminder','Rappel FMPA de la caserne'],
  ['inter_uti_reminder','Rappel manœuvre inter-UTI'],
  ['sainte_barbe_reminder','Rappel Sainte-Barbe communautaire'],
  ['common_event_reminder','Rappel événement commun']
];
const AGAI_REMINDER_TYPES=new Set([
  'dispo_reminder','week_validation_reminder','piquet_validation_reminder',
  'fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder',
  'common_event_reminder'
]);
const AGAI_NOTIFICATION_ROLES=[
  ['personnel','Tout le personnel'],['administrateur_caserne','Administrateurs'],
  ['chef_centre','Chefs de centre'],['adjoint_chef_centre','Adjoints'],
  ['responsable_equipe','Responsables d’équipe'],['chef_agres','Chefs d’agrès'],
  ['tireur_pilp','Tireurs PILP'],
  ['astreinte_telephonique','Permanence téléphonique'],
  ['responsable_formation','Responsable formation'],['chef_corps','Chef de corps'],
  ['superadmin','Superadministrateurs']
];
let AGAI_NOTIFICATION_CONFIG=null;
let AGAI_NOTIFICATION_STATION='';
let AGAI_NOTIFICATION_SAVING=false;
let AGAI_NOTIFICATION_PROFILE_LOGIN='';
let AGAI_NOTIFICATION_INBOX=null;
let AGAI_NOTIFICATION_OPEN_PENDING=false;
let AGAI_NOTIFICATION_OPEN_NOTICED=false;
let AGAI_NOTIFICATION_SW=null;
function agaiNotificationWorker(){
  if(AGAI_NOTIFICATION_SW)return AGAI_NOTIFICATION_SW;
  if(typeof navigator==='undefined'||!('serviceWorker' in navigator))return Promise.resolve(null);
  AGAI_NOTIFICATION_SW=navigator.serviceWorker.register('agai-push-sw.js?v=V202701_0072',{scope:'/AGAI/'})
    .catch(function(){return null;});
  return AGAI_NOTIFICATION_SW;
}

async function agaiNotificationCall(action,data){
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!CU||!token)throw new Error('Connexion requise.');
  const response=await _agaiAuthFetchWithTimeout(agaiNotificationEndpoint(),{
    method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(Object.assign({action:action},data||{})),cache:'no-store'
  },15000);
  const result=await response.json().catch(function(){return {};});
  if(!response.ok){
    const error=new Error(result.error||'Service de notification indisponible (HTTP '+response.status+').');
    error.status=response.status;throw error;
  }
  return result;
}
function agaiNotificationLabel(type){
  return (AGAI_NOTIFICATION_TYPES.find(function(item){return item[0]===type;})||['','Notification AGAI'])[1];
}
function agaiNotificationDetail(event){
  const request=agaiNotificationCachedRequest(event);
  if(request){
    const user=typeof USERS!=='undefined'&&USERS.find(function(u){return u.l===request.login;});
    return [(user?fullName(user):request.login),agaiNotificationRequestWeekLabel(request.wk),
      request.statut==='en-attente'||request.statut==='en-attente-responsable'?'En attente':request.statut].filter(Boolean).join(' · ');
  }
  if(!event||!AGAI_REMINDER_TYPES.has(event.event_type))return '';
  const details=event.details||{};
  const date=String(details.subject_date||'');
  const formatted=/^\d{4}-\d{2}-\d{2}$/.test(date)
    ?new Date(date+'T12:00:00Z').toLocaleDateString('fr-FR'):'';
  if(event.event_type==='common_event_reminder')
    return [String(details.title||'').slice(0,120),formatted].filter(Boolean).join(' · ');
  if(['fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder'].includes(event.event_type))
    return formatted?'Date : '+formatted:'';
  return formatted?'Échéance : '+formatted:'';
}
function agaiNotificationRequestSource(event){
  if(!event||!['astreinte_change_requested','relief_requested'].includes(event.event_type)
    ||event.caserne_id!==CURRENT_CASERNE_ID)return '';
  const source=String(event.source_id||''),prefix=CURRENT_CASERNE_ID+'__dispoRequest__';
  return source.startsWith(prefix)&&/^[A-Za-z0-9_-]{1,160}$/.test(source.slice(prefix.length))?source:'';
}
function agaiNotificationCachedRequest(event){
  const source=agaiNotificationRequestSource(event);
  if(!source||typeof DISPO_REQUESTS==='undefined'||!DISPO_REQUESTS)return null;
  for(const wk of Object.keys(DISPO_REQUESTS)){
    const request=(DISPO_REQUESTS[wk]||[]).find(function(r){return r&&r.caserneId===CURRENT_CASERNE_ID
      &&CURRENT_CASERNE_ID+'__dispoRequest__'+r.id===source;});
    if(request)return Object.assign({wk:wk},request);
  }
  return null;
}
function agaiNotificationRequestWeekLabel(wk){
  if(agaiNotificationWeekOffset(wk)===null)return '';
  const start=new Date(Date.UTC(Number(wk.slice(0,4)),Number(wk.slice(4,6))-1,Number(wk.slice(6,8)),12));
  const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
  return 'Du '+start.toLocaleDateString('fr-FR',{timeZone:'UTC'})+' au '+end.toLocaleDateString('fr-FR',{timeZone:'UTC'});
}
async function agaiNotificationConsultRequest(row,state){
  const source=agaiNotificationRequestSource(row.event),cid=CURRENT_CASERNE_ID;
  if(!source||!agaiNotificationsCurrent(state)||!_agaiAuthAccessToken())return false;
  const modal=document.getElementById('mo'),title=document.getElementById('mt'),intro=document.getElementById('mi'),body=document.getElementById('mb');
  if(!modal||!title||!intro||!body)return false;
  title.textContent='Demande de disponibilité';intro.textContent='Consultation en lecture seule';
  body.innerHTML='<div id="agai-notification-request-detail" role="status">Chargement de la demande…</div>';
  modal.style.display='flex';
  const target=document.getElementById('agai-notification-request-detail');
  const current=function(){return agaiNotificationsCurrent(state)&&CURRENT_CASERNE_ID===cid
    &&document.getElementById('agai-notification-request-detail')===target&&modal.style.display!=='none';};
  try{
    const query=new URLSearchParams({select:'id,caserne,type,data',id:'eq.'+source,caserne:'eq.'+cid,type:'eq.dispoRequest',deleted:'eq.false',limit:'1'});
    const response=await _agaiFetchWithTimeout(RC_REST+'?'+query.toString(),{method:'GET',headers:_sbHeaders,cache:'no-store'},15000);
    if(!current())return false;
    if(!response.ok)throw new Error('Lecture de la demande impossible. Réessayez après synchronisation.');
    const rows=await response.json();if(!current())return false;
    const record=Array.isArray(rows)&&rows.length===1?rows[0]:null,request=record?.data;
    if(!record||record.id!==source||record.caserne!==cid||record.type!=='dispoRequest'||!request
      ||request.caserneId&&request.caserneId!==cid||cid+'__dispoRequest__'+request.id!==source
      ||agaiNotificationWeekOffset(request.wk)===null)throw new Error('Demande introuvable ou non accessible.');
    const user=typeof USERS!=='undefined'&&USERS.find(function(u){return u.l===request.login;});
    const name=user?fullName(user):request.login;
    const status={'en-attente':'En attente','en-attente-responsable':'En attente du responsable','accepte':'Acceptée','refuse':'Refusée'}[request.statut]||request.statut||'Non renseigné';
    const details=(Array.isArray(request.slotsDetail)?request.slotsDetail:[]).slice(0,14).map(function(day){
      return '<div style="margin:6px 0;"><strong>'+escHtml(String(day?.jour||'').slice(0,120))+'</strong><br>'
        +escHtml(String(day?.heures||'').slice(0,2000))+'</div>';
    }).join('');
    title.textContent='Demande de disponibilité — '+name;
    target.removeAttribute('role');
    target.innerHTML='<p><strong>'+escHtml(agaiNotificationRequestWeekLabel(request.wk))+'</strong></p>'
      +'<p>Agent : '+escHtml(name)+'<br>État : '+escHtml(status)+'</p>'
      +(request.motif?'<p><strong>Commentaire de l’agent</strong><br>'+escHtml(String(request.motif).slice(0,2000))+'</p>':'')
      +'<div style="border:1px solid #CBD5E1;border-radius:8px;padding:10px;"><strong>Créneaux cochés, tels qu’enregistrés</strong>'
      +(details||'<p>'+Number(Array.isArray(request.slots)?request.slots.length:0)+' créneau(x) demandé(s). Consultez la semaine pour le détail.</p>')+'</div>'
      +'<p style="font-size:12px;color:#475569;">Le commentaire ne remplace pas les créneaux cochés. Cette consultation ne modifie aucune disponibilité et ne valide pas la demande.</p>'
      +'<button class="btn sm" onclick="agaiNotificationOpenRequestWeek(\''+cid+'\',\''+request.wk+'\')">Voir les demandes de la semaine</button>';
    if(!row.read_at)await agaiNotificationsMarkRead(row.event_id);
    return true;
  }catch(error){if(current()){target.setAttribute('role','alert');target.textContent=error.message||'Consultation indisponible.';}return false;}
}
function agaiNotificationOpenRequestWeek(cid,wk){
  const offset=agaiNotificationWeekOffset(wk);
  if(!CU||cid!==CURRENT_CASERNE_ID||offset===null)return;
  cM();showT('astreintes',document.getElementById('nav-astreintes'));astrDispoWeek=offset;
  showAstrTab('dispo',document.getElementById('astr-btn-dispo'));
}
function agaiNotificationStationRows(){
  return (typeof sortedCasernesForDisplay==='function'?sortedCasernesForDisplay(CASERNES):CASERNES)
    .filter(function(station){return station&&(station.id==='EMAJ'||/^CIS[0-9]{2,}$/.test(station.id));});
}
function agaiNotificationRule(station,type){
  return AGAI_NOTIFICATION_CONFIG?.rules?.find(function(row){
    return row.caserne_id===station&&row.event_type===type;
  })||{enabled:false,mandatory:false,role_codes:AGAI_REMINDER_TYPES.has(type)
    ?(['week_validation_reminder','piquet_validation_reminder'].includes(type)
      ?['responsable_equipe']:['personnel']):[],recipient_ids:[]};
}
function agaiNotificationsConfigRender(){
  const target=document.getElementById('agai-notifications-config');
  if(!target||!isSuperAdmin()||!AGAI_NOTIFICATION_CONFIG)return;
  const stations=agaiNotificationStationRows();
  if(!stations.some(function(station){return station.id===AGAI_NOTIFICATION_STATION;}))
    AGAI_NOTIFICATION_STATION=stations[0]?.id||'';
  const station=AGAI_NOTIFICATION_STATION;
  const emSection=station==='EMAJ';
  const types=emSection?AGAI_NOTIFICATION_TYPES.filter(function(type){return [
    'intervention_pending','pilp_pending','intervention_started','pilp_started',
    'intervention_review'].includes(type[0]);}):AGAI_NOTIFICATION_TYPES;
  const roleChoices=emSection?AGAI_NOTIFICATION_ROLES.filter(function(role){return [
    'chef_corps','responsable_formation','superadmin'].includes(role[0]);}):AGAI_NOTIFICATION_ROLES;
  const setting=AGAI_NOTIFICATION_CONFIG.stations?.find(function(row){return row.caserne_id===station;})||{};
  const accounts=(AGAI_NOTIFICATION_CONFIG.accounts||[]).filter(function(row){return row.caserne_id===station;});
  target.innerHTML='<div class="panel"><div class="panel-title">🔔 Notifications réelles · toutes les casernes</div>'
    +'<p style="font-size:12px;color:#64748b">Les alertes ne partent que si la caserne, le type d’alerte, un rôle et l’appareil du destinataire sont activés. Les agents peuvent les suspendre depuis leur profil. Les interventions restent utilisables même si le service d’alerte échoue.</p>'
    +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:7px">'
    +stations.map(function(item){
      const option=AGAI_NOTIFICATION_CONFIG.stations?.find(function(row){return row.caserne_id===item.id;})||{};
      const active=(item.id==='EMAJ'?AGAI_NOTIFICATION_TYPES.filter(function(type){return [
        'intervention_pending','pilp_pending','intervention_started','pilp_started',
        'intervention_review'].includes(type[0]);}):AGAI_NOTIFICATION_TYPES)
        .filter(function(type){return agaiNotificationRule(item.id,type[0]).enabled;}).length;
      return '<button type="button" class="btn sm" style="text-align:left;border-color:'+(item.id===station?'#C0392B':'#CBD5E1')+'" onclick="agaiNotificationSelectStation(\''+item.id+'\')"><strong>'
        +escHtml(item.nom)+'</strong><br><span style="font-size:11px;color:'+(option.notifications_enabled?'#166534':'#92400E')+'">'
        +(option.notifications_enabled?'Activées':'Désactivées')+' · '+active+' catégorie(s) configurée(s)</span></button>';
    }).join('')+'</div>'
    +'<section style="border-top:1px solid #E2E8F0;margin-top:15px;padding-top:12px">'
    +'<h3 style="font-size:15px;margin:0 0 8px">'+escHtml(stations.find(function(item){return item.id===station;})?.nom||station)+'</h3>'
    +'<label style="display:block;font-size:13px;font-weight:700"><input type="checkbox" id="agai-notif-station-enabled" '
    +(setting.notifications_enabled?'checked':'')+'> Autoriser les notifications pour cette caserne</label>'
    +(emSection?'':'<div style="font-size:12px;margin:10px 0;padding:9px;border:1px solid #E2E8F0;border-radius:8px">'
    +'<label><input type="checkbox" id="agai-notif-threshold-enabled" '+(setting.alert_threshold_enabled?'checked':'')+'> Alerter lorsque les interventions en attente atteignent un seuil</label>'
    +'<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:7px">'
    +'<label>Premier seuil <input class="fi" type="number" id="agai-notif-threshold-start" min="1" max="100" value="'+Number(setting.alert_start||10)+'" style="width:75px"></label>'
    +'<label>Puis tous les <input class="fi" type="number" id="agai-notif-threshold-step" min="1" max="50" value="'+Number(setting.alert_step||5)+'" style="width:75px"></label></div></div>')
    +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:10px;margin-top:12px">'
    +types.map(function(type){
      const rule=agaiNotificationRule(station,type[0]);
      const roles=new Set(rule.role_codes||[]),recipients=new Set(rule.recipient_ids||[]);
      return '<div style="border:1px solid #E2E8F0;border-radius:9px;padding:10px">'
        +'<label style="font-size:12px;font-weight:700"><input type="checkbox" data-notif-type="'+type[0]+'" '+(rule.enabled?'checked':'')+'> '+escHtml(type[1])+'</label>'
        +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:4px;margin:8px 0">'
        +roleChoices.map(function(role){return '<label style="font-size:11px"><input type="checkbox" data-notif-role="'+type[0]+'" value="'+role[0]+'" '
          +(roles.has(role[0])?'checked':'')+'> '+escHtml(role[1])+'</label>';}).join('')+'</div>'
        +(AGAI_REMINDER_TYPES.has(type[0])?'<label style="display:block;font-size:11px;margin:6px 0"><input type="checkbox" data-notif-mandatory="'+type[0]+'" '
          +(rule.mandatory?'checked':'')+'> Obligatoire dans AGAI : l’agent ne peut pas suspendre ce rappel dans ses préférences</label>':'')
        +(emSection?'':'<details><summary style="font-size:11px;cursor:pointer">Ajouter des personnes précises</summary>'
        +'<div style="max-height:150px;overflow:auto">'+accounts.map(function(account){return '<label style="display:block;font-size:11px;padding:3px"><input type="checkbox" data-notif-user="'+type[0]+'" value="'
          +escHtml(account.auth_user_id)+'" '+(recipients.has(account.auth_user_id)?'checked':'')+'> '+escHtml(account.login)+'</label>';}).join('')+'</div></details>')+'</div>';
    }).join('')+'</div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px"><button type="button" class="btn pr" id="agai-notif-save" '
    +(AGAI_NOTIFICATION_SAVING?'disabled':'')+' onclick="agaiNotificationsConfigSave()">Enregistrer pour cette caserne</button>'
    +(emSection?'':'<button type="button" class="btn" onclick="agaiNotificationsCopyRoles()">Copier les catégories et rôles aux autres casernes</button>')+'</div>'
    +'<div id="agai-notif-config-message" role="status" style="font-size:12px;margin-top:7px"></div></section></div>';
}
function agaiNotificationSelectStation(station){
  if(station!=='EMAJ'&&!/^CIS[0-9]{2,}$/.test(station))return;
  AGAI_NOTIFICATION_STATION=station;agaiNotificationsConfigRender();
}
async function agaiNotificationsConfigLoad(){
  const target=document.getElementById('agai-notifications-config');
  if(!target||!isSuperAdmin())return;
  if(!AGAI_NOTIFICATION_CONFIG)target.textContent='Chargement des réglages sécurisés…';
  try{
    AGAI_NOTIFICATION_CONFIG=await agaiNotificationCall('config');
    agaiNotificationsConfigRender();
  }catch(error){target.textContent=error.message||'Réglages indisponibles.';}
}
function agaiNotificationChecked(attribute,type){
  return Array.from(document.querySelectorAll('[data-'+attribute+'="'+type+'"]:checked'))
    .map(function(input){return input.value;});
}
async function agaiNotificationsConfigSave(){
  if(!isSuperAdmin()||AGAI_NOTIFICATION_SAVING)return;
  const station=AGAI_NOTIFICATION_STATION;
  const enabled=!!document.getElementById('agai-notif-station-enabled')?.checked;
  const threshold=!!document.getElementById('agai-notif-threshold-enabled')?.checked;
  const start=Number(document.getElementById('agai-notif-threshold-start')?.value);
  const step=Number(document.getElementById('agai-notif-threshold-step')?.value);
  if(threshold&&(!Number.isInteger(start)||start<1||start>100||!Number.isInteger(step)||step<1||step>50)){
    showToast('Seuils invalides.','warn');return;
  }
  const types=station==='EMAJ'?AGAI_NOTIFICATION_TYPES.filter(function(type){return [
    'intervention_pending','pilp_pending','intervention_started','pilp_started',
    'intervention_review'].includes(type[0]);}):AGAI_NOTIFICATION_TYPES;
  const rows=types.map(function(type){return {
    type:type[0],enabled:!!document.querySelector('[data-notif-type="'+type[0]+'"]:checked'),
    mandatory:AGAI_REMINDER_TYPES.has(type[0])&&!!document.querySelector('[data-notif-mandatory="'+type[0]+'"]:checked'),
    roles:agaiNotificationChecked('notif-role',type[0]),
    recipients:agaiNotificationChecked('notif-user',type[0])
  };});
  AGAI_NOTIFICATION_SAVING=true;
  const button=document.getElementById('agai-notif-save');if(button)button.disabled=true;
  const message=document.getElementById('agai-notif-config-message');if(message)message.textContent='Enregistrement…';
  let saved=0;
  try{
    if(station==='EMAJ'){
      await fmpaPlanRequest('rpc/agai_emaj_notification_set',{
        p_enabled:enabled,p_rules:rows.map(function(row){return {
          type:row.type,enabled:row.enabled,roles:row.roles};})});
      await agaiNotificationsConfigLoad();
      showToast('Notifications de l’État-Major enregistrées.','success');
      return;
    }
    // Couper d'abord la caserne si demandé ; l'activation n'arrive qu'après
    // la réussite de toutes les règles.
    if(!enabled||!threshold)await fmpaPlanRequest('rpc/agai_station_option_set',{
      p_station:station,p_option:'alert_threshold',p_enabled:false});
    if(!enabled)await fmpaPlanRequest('rpc/agai_station_option_set',{
      p_station:station,p_option:'notifications',p_enabled:false});
    for(const row of rows){
      await fmpaPlanRequest('rpc/agai_notification_rule_set',{
        p_station:station,p_type:row.type,p_enabled:row.enabled,
        p_roles:row.roles,p_recipients:row.recipients});
      if(AGAI_REMINDER_TYPES.has(row.type))await fmpaPlanRequest('rpc/agai_notification_mandatory_set',{
        p_station:station,p_type:row.type,p_mandatory:row.mandatory});
      saved++;
    }
    if(enabled)await fmpaPlanRequest('rpc/agai_station_option_set',{
      p_station:station,p_option:'notifications',p_enabled:true});
    if(enabled&&threshold){
      await fmpaPlanRequest('rpc/agai_station_option_set',{
        p_station:station,p_option:'alert_threshold',p_enabled:true});
      await fmpaPlanRequest('rpc/agai_station_alert_threshold_set',{
        p_station:station,p_start:start,p_step:step});
    }
    await agaiNotificationsConfigLoad();
    showToast('Notifications de la caserne enregistrées.','success');
  }catch(error){
    if(message)message.textContent='Enregistrement incomplet ('+saved+'/'+rows.length+' catégories). Vérifiez la configuration avant de réessayer.';
  }finally{AGAI_NOTIFICATION_SAVING=false;if(button)button.disabled=false;}
}
function agaiNotificationsCopyRoles(){
  if(!isSuperAdmin()||!AGAI_NOTIFICATION_CONFIG)return;
  const source=AGAI_NOTIFICATION_STATION;
  if(source==='EMAJ')return;
  confirmModal('Copier les catégories et les rôles de '+escHtml(CASERNES.find(function(item){return item.id===source;})?.nom||source)
    +' aux autres casernes ? Les personnes choisies individuellement ne sont pas copiées. Les autres casernes resteront désactivées tant que vous ne les activerez pas.',
    async function(){
      const stations=agaiNotificationStationRows().filter(function(row){return row.id!==source&&row.id!=='EMAJ';});
      let completed=0;
      try{
        for(const station of stations){
          for(const type of AGAI_NOTIFICATION_TYPES){
            const rule=agaiNotificationRule(source,type[0]);
            await fmpaPlanRequest('rpc/agai_notification_rule_set',{
              p_station:station.id,p_type:type[0],p_enabled:rule.enabled,
              p_roles:rule.role_codes||[],p_recipients:[]});
          }
          completed++;
        }
        await agaiNotificationsConfigLoad();
        showToast('Règles copiées vers '+completed+' caserne(s), non activées.','success');
      }catch(error){showToast('Copie partielle : '+completed+' caserne(s) terminée(s).','warn');}
    });
}
function agaiNotificationSupported(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
function agaiNotificationIOSBrowser(){return (/iPhone|iPad|iPod/.test(navigator.userAgent)
  ||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  &&!(navigator.standalone||window.matchMedia('(display-mode: standalone)').matches);}
function agaiNotificationKeyBytes(value){
  const padded=value.replace(/-/g,'+').replace(/_/g,'/');
  const binary=atob(padded+'='.repeat((4-padded.length%4)%4));
  return Uint8Array.from(binary,function(char){return char.charCodeAt(0);});
}
async function agaiNotificationProfileLoad(){
  const panel=document.getElementById('agai-notifications-profile-content');
  if(!panel||!CU)return;
  const login=CU.l;
  if(AGAI_NOTIFICATION_PROFILE_LOGIN!==login)panel.textContent='Chargement des préférences…';
  try{
    const data=await agaiNotificationCall('profile');
    if(!CU||CU.l!==login)return;
    AGAI_NOTIFICATION_PROFILE_LOGIN=login;
    const pref=data.preference||{};
    const eligible=new Set(data.available||[]);
    const mandatory=new Set(data.mandatory||[]);
    const until=pref.mute_until&&Date.parse(pref.mute_until)>Date.now()
      ?new Date(pref.mute_until).toLocaleDateString('fr-FR'):'';
    panel.innerHTML='<p style="font-size:12px;color:#475569">'+(data.stationEnabled?'Notifications autorisées dans votre caserne.':'Notifications non activées pour votre caserne.')
      +' Chaque appareil doit aussi être inscrit. Vous pouvez mettre les alertes facultatives en pause pendant vos vacances ; les rappels obligatoires restent dans AGAI. Les alertes système dépendent toujours des autorisations du téléphone ou du navigateur.</p>'
      +'<div style="font-size:12px;margin:8px 0"><strong>Types que vous pouvez recevoir :</strong> '
      +(eligible.size?AGAI_NOTIFICATION_TYPES.filter(function(type){return eligible.has(type[0]);}).map(function(type){return escHtml(type[1]);}).join(' · '):'Aucun actuellement')+'</div>'
      +(mandatory.size?'<div style="font-size:12px;color:#92400E;margin:8px 0"><strong>Rappels obligatoires :</strong> '
        +AGAI_NOTIFICATION_TYPES.filter(function(type){return mandatory.has(type[0]);}).map(function(type){return escHtml(type[1]);}).join(' · ')+'</div>':'')
      +'<label style="display:block;font-size:12px"><input type="checkbox" id="agai-notif-me-enabled" '+(pref.enabled!==false?'checked':'')+'> Autoriser mes notifications facultatives</label>'
      +'<label class="fgl" for="agai-notif-me-until" style="margin-top:9px">Suspendre pendant mes vacances jusqu’au soir du</label>'
      +'<input class="fi" type="date" id="agai-notif-me-until" style="max-width:230px" value="'+(until?new Date(pref.mute_until).toISOString().slice(0,10):'')+'">'
      +(until?'<div style="font-size:11px;color:#92400E">Suspendues jusqu’au '+escHtml(until)+' inclus.</div>':'')
      +'<div style="margin:10px 0;font-size:12px"><strong>Couper seulement certains types :</strong><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:4px;margin-top:6px">'
      +AGAI_NOTIFICATION_TYPES.filter(function(type){return eligible.has(type[0])&&!mandatory.has(type[0]);}).map(function(type){return '<label><input type="checkbox" data-notif-mute="'+type[0]+'" '
        +(pref.muted_types?.includes(type[0])?'checked':'')+'> '+escHtml(type[1])+'</label>';}).join('')+'</div></div>'
      +'<button type="button" class="btn pr sm" onclick="agaiNotificationProfileSave()">Enregistrer mon choix</button>'
      +'<div style="border-top:1px solid #E2E8F0;margin-top:13px;padding-top:10px"><strong style="font-size:12px">Cet appareil</strong>'
      +'<div id="agai-notif-device-status" role="status" style="font-size:12px;margin:7px 0">Vérification…</div>'
      +'<div class="brow"><button type="button" class="btn sm" id="agai-notif-enable-device" onclick="agaiNotificationDeviceEnable()">Activer sur cet appareil</button>'
      +'<button type="button" class="btn sm" id="agai-notif-test-device" onclick="agaiNotificationDeviceTest()">Tester</button>'
      +'<button type="button" class="btn sm" id="agai-notif-disable-device" onclick="agaiNotificationDeviceDisable()">Désactiver cet appareil</button></div></div>';
    agaiNotificationDeviceRefresh();
  }catch(error){panel.textContent=error.message||'Préférences indisponibles.';}
}
async function agaiNotificationProfileSave(){
  if(!CU)return;
  const enabled=!!document.getElementById('agai-notif-me-enabled')?.checked;
  const date=document.getElementById('agai-notif-me-until')?.value||'';
  const parsed=date?new Date(date+'T23:59:59'):null;
  if(parsed&&!Number.isFinite(parsed.getTime())){
    showToast('Date de reprise invalide.','warn');return;
  }
  const until=parsed?parsed.toISOString():null;
  const mutedTypes=Array.from(document.querySelectorAll('[data-notif-mute]:checked')).map(function(input){return input.dataset.notifMute;});
  try{
    await agaiNotificationCall('preference_save',{enabled:enabled,muteUntil:until,mutedTypes:mutedTypes});
    await agaiNotificationProfileLoad();
    showToast('Préférences de notification enregistrées pour tous vos appareils.','success');
  }catch(error){showToast(error.message||'Choix non enregistré.','warn');}
}
async function agaiNotificationsDeviceCheck(force=false){
  const state=agaiNotificationsState();if(!state)return;
  const device=state.device;
  if(device.checking)return device.checking;
  if(device.checked&&!force)return;
  device.status='checking';
  device.checking=(async function(){
    if(agaiNotificationIOSBrowser()){device.status='install';return;}
    if(!agaiNotificationSupported()){device.status='unsupported';return;}
    if(Notification.permission==='denied'){device.status='blocked';return;}
    if(Notification.permission!=='granted'){device.status='inactive';return;}
    const registration=await agaiNotificationWorker();
    if(!agaiNotificationsCurrent(state))return;
    if(!registration){device.status='unavailable';return;}
    const subscription=await registration.pushManager.getSubscription();
    if(!agaiNotificationsCurrent(state))return;
    if(!subscription){device.status='inactive';return;}
    try{
      const delivery=await agaiNotificationCall('status',{endpoint:subscription.endpoint});
      if(!agaiNotificationsCurrent(state))return;
      device.status=delivery.active===true?'active':'inactive';device.delivery=delivery;
    }catch(error){
      if(!agaiNotificationsCurrent(state))return;
      device.status=error.status===404?'inactive':'unavailable';
    }
  })().catch(function(){if(agaiNotificationsCurrent(state))device.status='unavailable';})
    .finally(function(){device.checked=true;device.checking=null;if(agaiNotificationsCurrent(state))agaiNotificationsRender();});
  agaiNotificationsRender();return device.checking;
}
function agaiNotificationsActivationHtml(state){
  const device=state.device;if(device.dismissed)return '';
  if(device.status==='active')return device.justActivated?'<p class="agai-notification-status acc-notifications-activated" role="status">✓ Notifications activées sur cet appareil.</p>':'';
  if(!device.checked||device.status==='checking')return '<p class="agai-notification-status" role="status">Vérification de l’activation des notifications…</p>';
  const messages={
    inactive:'Recevez les alertes et rappels autorisés sur cet appareil.',
    install:'Sur iPhone ou iPad : Partager → Ajouter à l’écran d’accueil, puis ouvrez AGAI depuis son icône pour activer les notifications.',
    blocked:'Notifications bloquées sur cet appareil. Autorisez AGAI dans les réglages des notifications du système ou du navigateur, puis vérifiez l’activation.',
    unsupported:'Les notifications ne sont pas disponibles dans ce navigateur. Utilisez un navigateur compatible à jour.',
    unavailable:'Impossible de vérifier l’activation des notifications pour le moment.'
  };
  const retry=device.status==='blocked'||device.status==='unavailable';
  return '<div class="acc-notifications-activation"><p class="agai-notification-status">'+escHtml(messages[device.status]||messages.unavailable)+'</p>'
    +'<div class="agai-notification-actions">'
    +(device.status==='inactive'?'<button type="button" class="btn pr sm" id="agai-notif-home-enable" '+(device.busy?'disabled ':'')
      +'onclick="agaiNotificationDeviceEnable()">'+(device.busy?'Activation…':'Activer les notifications')+'</button>':'')
    +(retry?'<button type="button" class="btn sm" onclick="agaiNotificationsDeviceCheck(true)">Vérifier l’activation</button>':'')
    +'<button type="button" class="btn sm" '+(device.busy?'disabled ':'')+'onclick="agaiNotificationsActivationLater()">Plus tard</button></div>'
    +(device.message?'<p class="agai-notification-status" role="status">'+escHtml(device.message)+'</p>':'')+'</div>';
}
function agaiNotificationsActivationLater(){
  const state=agaiNotificationsState();if(!state||state.device.busy)return;
  state.device.dismissed=true;agaiNotificationsRender();
}
async function agaiNotificationDeviceRefresh(force=true){
  const state=agaiNotificationsState();if(!state)return;
  await agaiNotificationsDeviceCheck(force);
  if(!agaiNotificationsCurrent(state))return;
  const status=document.getElementById('agai-notif-device-status');
  const enable=document.getElementById('agai-notif-enable-device');
  const test=document.getElementById('agai-notif-test-device');
  const disable=document.getElementById('agai-notif-disable-device');
  if(!status||!enable||!test||!disable)return;
  const device=state.device,active=device.status==='active',delivery=device.delivery;
  const messages={install:'Sur iPhone ou iPad : ajoutez AGAI à l’écran d’accueil, puis ouvrez son icône.',
    unsupported:'Ce navigateur ne prend pas en charge les notifications Web Push.',
    blocked:'Notifications bloquées dans les réglages du système ou du navigateur.',
    unavailable:'Vérification indisponible. Réessayez dans quelques instants.',inactive:'Appareil non inscrit.'};
  status.textContent=active?'Appareil inscrit. Les envois dépendent des catégories activées et des horaires de la caserne.':messages[device.status]||'Vérification…';
  if(active&&delivery?.delivery==='accepted')status.textContent+=' Dernier envoi accepté par le service ; vérifiez son affichage sur cet appareil.';
  else if(active&&/^http-/.test(delivery?.delivery||''))status.textContent+=' Le dernier envoi a échoué. Utilisez « Tester » pour vérifier cet appareil.';
  enable.disabled=device.busy||device.status!=='inactive';
  test.disabled=device.busy||!active;disable.disabled=device.busy||!active;
}
async function agaiNotificationDeviceEnable(){
  const state=agaiNotificationsState();if(!state)return;
  const device=state.device;
  if(device.busy||device.checking||!agaiNotificationSupported()||agaiNotificationIOSBrowser())return;
  if(Notification.permission==='denied'){await agaiNotificationsDeviceCheck(true);return;}
  device.busy=true;device.dismissed=false;device.message='';agaiNotificationsRender();
  try{
    // L'autorisation est demandée dans le geste du bouton, avant tout appel réseau.
    const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
    if(!agaiNotificationsCurrent(state))return;
    if(permission!=='granted'){
      device.status=permission==='denied'?'blocked':'inactive';
      device.message='L’activation n’a pas été autorisée. Vous pourrez réessayer ultérieurement.';return;
    }
    const registration=await agaiNotificationWorker();
    if(!agaiNotificationsCurrent(state))return;
    if(!registration)throw new Error('Service de notification non installé.');
    const key=await agaiNotificationCall('key');
    if(!agaiNotificationsCurrent(state))return;
    let subscription=await registration.pushManager.getSubscription();
    if(!agaiNotificationsCurrent(state))return;
    if(!subscription)subscription=await registration.pushManager.subscribe({
      userVisibleOnly:true,applicationServerKey:agaiNotificationKeyBytes(key.publicKey)
    });
    if(!agaiNotificationsCurrent(state))return;
    await agaiNotificationCall('subscribe',{subscription:subscription.toJSON()});
    if(!agaiNotificationsCurrent(state))return;
    const delivery=await agaiNotificationCall('status',{endpoint:subscription.endpoint});
    if(!agaiNotificationsCurrent(state))return;
    if(delivery.active!==true)throw new Error('Activation non confirmée.');
    device.status='active';device.delivery=delivery;device.checked=true;device.justActivated=true;
    showToast('Notifications activées sur cet appareil.','success');
  }catch(error){
    if(agaiNotificationsCurrent(state)){
      device.status='inactive';device.message='Activation non confirmée. Réessayez dans quelques instants.';
      showToast(error.message||'Activation impossible.','warn');
    }
  }finally{
    device.busy=false;device.checked=true;
    if(agaiNotificationsCurrent(state)){agaiNotificationsRender();await agaiNotificationDeviceRefresh(false);}
  }
}
async function agaiNotificationDeviceDisable(){
  try{
    const registration=await agaiNotificationWorker();
    const subscription=registration&&await registration.pushManager.getSubscription();
    if(subscription){await agaiNotificationCall('unsubscribe',{endpoint:subscription.endpoint});await subscription.unsubscribe();}
    await agaiNotificationDeviceRefresh();
  }catch(error){showToast(error.message||'Désactivation impossible.','warn');}
}
async function agaiNotificationDeviceTest(){
  try{
    const registration=await agaiNotificationWorker();
    const subscription=registration&&await registration.pushManager.getSubscription();
    if(!subscription)throw new Error('Inscrivez d’abord cet appareil.');
    await agaiNotificationCall('test',{endpoint:subscription.endpoint});
    showToast('Test accepté par le service. Vérifiez la notification sur cet appareil.','success');
  }catch(error){showToast(error.message||'Test impossible.','warn');}
  finally{await agaiNotificationDeviceRefresh();}
}
function agaiNotificationsSessionReset(){
  AGAI_NOTIFICATION_INBOX=null;
  const badge=document.getElementById('agai-notifications-count');
  if(badge){badge.textContent='0';badge.hidden=true;}
  const homeBadge=document.getElementById('acc-notifications-button-count'),toggle=document.getElementById('acc-notifications-toggle');
  if(homeBadge)homeBadge.textContent='0';
  if(toggle)toggle.setAttribute('aria-expanded','false');
  for(const id of ['acc-notifications','agai-notifications-inbox']){
    const target=document.getElementById(id);if(target){target.innerHTML='';if(id==='acc-notifications')target.hidden=true;}
  }
  // Ne pas inscrire un appareil à la déconnexion ; effacer seulement son badge existant.
  if(AGAI_NOTIFICATION_SW)AGAI_NOTIFICATION_SW.then(function(registration){
    if(!AGAI_NOTIFICATION_INBOX&&registration?.active)
      registration.active.postMessage({type:'AGAI_NOTIFICATION_COUNT',count:0});
  }).catch(function(){});
}
function agaiNotificationsState(){
  if(!CU){if(AGAI_NOTIFICATION_INBOX)agaiNotificationsSessionReset();return null;}
  if(!AGAI_NOTIFICATION_INBOX||AGAI_NOTIFICATION_INBOX.owner!==CU||AGAI_NOTIFICATION_INBOX.login!==CU.l){
    agaiNotificationsSessionReset();
    AGAI_NOTIFICATION_INBOX={owner:CU,login:CU.l,rows:[],loaded:false,attemptAt:0,loading:null,error:'',marking:new Set(),homeExpanded:false,
      device:{checked:false,checking:null,status:'unknown',busy:false,dismissed:false,justActivated:false,message:'',delivery:null}};
  }
  return AGAI_NOTIFICATION_INBOX;
}
function agaiNotificationsCurrent(state){return !!state&&state===AGAI_NOTIFICATION_INBOX&&state.owner===CU&&state.login===CU?.l;}
const AGAI_NOTIFICATION_READ_RETENTION_DAYS=30;
const AGAI_NOTIFICATION_CATEGORIES=[
  ['validation','Validation de la semaine et des piquets'],
  ['availability','Disponibilités et demandes'],
  ['interventions','Interventions et PILP'],
  ['training','Formations et événements'],
  ['other','Autres notifications']
];
function agaiNotificationCategory(row){
  const type=row.event?.event_type;
  if(['week_validation_reminder','piquet_validation_reminder'].includes(type))return 'validation';
  if(['dispo_reminder','astreinte_change_requested','relief_requested'].includes(type))return 'availability';
  if(['intervention_pending','pilp_pending','intervention_started','pilp_started','intervention_review','renfort_requested','pending_threshold'].includes(type))return 'interventions';
  return ['fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder','common_event_reminder'].includes(type)?'training':'other';
}
function agaiNotificationArchived(row,now=Date.now()){
  const readAt=Date.parse(row.read_at);
  return !!row.read_at&&Number.isFinite(readAt)&&readAt<now-AGAI_NOTIFICATION_READ_RETENTION_DAYS*86400000;
}
function agaiNotificationGroupRows(rows){
  const groups=new Map();
  for(const row of rows){
    const type=row.event?.event_type,week=row.event?.details?.week_key,station=row.event?.caserne_id;
    // Une demande, une intervention ou une semaine différente conserve son action.
    const weekly=['week_validation_reminder','piquet_validation_reminder'].includes(type)
      &&typeof station==='string'&&station&&agaiNotificationWeekOffset(week)!==null;
    const key=weekly?'validation:'+station+':'+week:'event:'+row.event_id;
    let group=groups.get(key);
    if(!group){group={members:[],weekly:weekly};groups.set(key,group);}
    group.members.push(row);
  }
  return [...groups.values()].map(function(group){
    const sorted=group.members.slice().sort(function(a,b){return Number(!!a.read_at)-Number(!!b.read_at)
      ||(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||b.event_id-a.event_id;});
    const row=Object.assign({},sorted[0]);
    row._notificationIds=sorted.map(function(item){return item.event_id;});
    row._weeklyValidation=group.weekly;
    row.read_at=sorted.some(function(item){return !item.read_at;})?null:row.read_at;
    return row;
  }).sort(function(a,b){return Number(!!a.read_at)-Number(!!b.read_at)
    ||(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||b.event_id-a.event_id;});
}
function agaiNotificationGroupsHtml(rows,state,surface){
  if(!state.expandedCategories)state.expandedCategories={home:new Set(),inbox:new Set()};
  return AGAI_NOTIFICATION_CATEGORIES.map(function(category){
    const items=rows.filter(function(row){return agaiNotificationCategory(row)===category[0];});if(!items.length)return '';
    const unread=items.filter(function(row){return !row.read_at;}).length;
    const expanded=state.expandedCategories[surface].has(category[0]);
    const id='agai-notification-group-'+surface+'-'+category[0];
    return '<section class="agai-notification-group"><button type="button" class="agai-notification-group-toggle" aria-expanded="'+expanded+'" aria-controls="'+id+'" '
      +'onclick="agaiNotificationsToggleCategory(\''+surface+'\',\''+category[0]+'\')"><span>'+escHtml(category[1])+'</span>'
      +'<span class="agai-notification-group-count">'+unread+' non lue'+(unread>1?'s':'')+' · '+items.length+' au total</span><span aria-hidden="true">'+(expanded?'▾':'▸')+'</span></button>'
      +'<div id="'+id+'"'+(expanded?'':' hidden')+'>'+items.map(function(row){return agaiNotificationRowHtml(row,state);}).join('')+'</div></section>';
  }).join('');
}
function agaiNotificationsToggleCategory(surface,category){
  if(!['home','inbox'].includes(surface)||!AGAI_NOTIFICATION_CATEGORIES.some(function(item){return item[0]===category;}))return;
  const state=agaiNotificationsState();if(!state)return;
  if(!state.expandedCategories)state.expandedCategories={home:new Set(),inbox:new Set()};
  const expanded=state.expandedCategories[surface];
  if(expanded.has(category))expanded.delete(category);else expanded.add(category);
  agaiNotificationsRender();
  document.querySelector('[aria-controls="agai-notification-group-'+surface+'-'+category+'"]')?.focus?.();
}
function agaiNotificationsToggleArchive(){
  const state=agaiNotificationsState();if(!state)return;
  state.showArchived=!state.showArchived;agaiNotificationsRender();
}
function agaiNotificationRows(state){
  return agaiNotificationGroupRows(state.rows.filter(function(row){return state.showArchived||!agaiNotificationArchived(row);})).sort(function(a,b){
    return Number(!!a.read_at)-Number(!!b.read_at)
      ||(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||b.event_id-a.event_id;
  });
}
function agaiNotificationRowHtml(row,state){
  const id=row.event_id,detail=row._weeklyValidation
    ?agaiNotificationRequestWeekLabel(row.event?.details?.week_key):agaiNotificationDetail(row.event);
  const station=CASERNES.find(function(item){return item.id===row.event?.caserne_id;})?.nom||'Caserne';
  const date=new Date(row.created_at);
  const busy=state.marking.has('all')||(row._notificationIds||[id]).some(function(eventId){return state.marking.has(eventId);});
  return '<article class="agai-notification-item'+(!row.read_at?' agai-notification-unread':'')+'">'
    +'<div class="agai-notification-title">'+escHtml(row._weeklyValidation?'Validation de la semaine et des piquets':agaiNotificationLabel(row.event?.event_type))+'</div>'
    +'<div class="agai-notification-detail">'+escHtml(station)+(detail?' · '+escHtml(detail):'')+'</div>'
    +'<div class="agai-notification-date">'+escHtml(Number.isFinite(date.getTime())?date.toLocaleString('fr-FR'):'')
    +(row.read_at?' · Lue':' · Non lue')+'</div>'
    +'<div class="agai-notification-actions"><button type="button" class="btn sm" onclick="agaiNotificationConsult('+id+')">Consulter</button>'
    +(row.read_at?'':'<button type="button" class="btn sm" '+(busy?'disabled ':'')+'onclick="agaiNotificationsMarkRead('+id+')">Marquer comme lue</button>')+'</div></article>';
}
function agaiNotificationsRender(){
  const state=agaiNotificationsState();if(!state)return;
  const rows=agaiNotificationRows(state),unreadRows=rows.filter(function(row){return !row.read_at;}),unread=unreadRows.length;
  if(state.loaded&&!unread&&!state.error&&state.previousHomeUnread>0)state.homeExpanded=false;
  state.previousHomeUnread=unread;
  const badge=document.getElementById('agai-notifications-count');
  if(badge){badge.textContent=String(unread);badge.hidden=!unread;}
  const homeBadge=document.getElementById('acc-notifications-button-count'),toggle=document.getElementById('acc-notifications-toggle');
  if(homeBadge)homeBadge.textContent=String(unread);
  if(toggle){
    toggle.setAttribute('aria-expanded',String(state.homeExpanded));
    toggle.setAttribute('aria-label','Notifications : '+unread+' non lue'+(unread>1?'s':''));
    toggle.setAttribute('data-state',state.error?'unavailable':state.loaded?'ready':'loading');
  }
  const status=state.error?'Actualisation indisponible. Réessayez dans quelques instants.'
    :!state.loaded?'Chargement des notifications…':!rows.length?(state.rows.length?'Aucune notification récente.':'Aucune notification reçue.') :'';
  const home=document.getElementById('acc-notifications');
  if(home){
    const activation=agaiNotificationsActivationHtml(state);
    home.hidden=!state.homeExpanded&&!activation;
    home.innerHTML='<div id="acc-notifications-list"'+(state.homeExpanded?'':' hidden')+'>'
      +'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;"><strong>Notifications non lues · '+unread+'</strong>'
      +'<button type="button" class="btn sm" onclick="agaiNotificationsOpen()">Historique</button></div>'
      +agaiNotificationGroupsHtml(unreadRows,state,'home')
      +'<p class="agai-notification-status" role="status">'+escHtml(state.error||!state.loaded?status:!unread?'Aucune notification non lue.':'')+'</p>'
      +(state.error?'<button type="button" class="btn sm" onclick="agaiNotificationsInboxLoad()">Réessayer</button>':'')+'</div>'
      +activation;
  }
  const target=document.getElementById('agai-notifications-inbox');
  if(target)target.innerHTML=(unread?'<button type="button" class="btn sm" '+(state.marking.has('all')?'disabled ':'')
    +'onclick="agaiNotificationsMarkRead()">Tout marquer comme lu</button>':'')
    +agaiNotificationGroupsHtml(rows,state,'inbox')
    +'<p class="agai-notification-status">Les notifications lues depuis plus de '+AGAI_NOTIFICATION_READ_RETENTION_DAYS+' jours sont archivées hors de la liste courante.</p>'
    +(state.rows.some(function(row){return agaiNotificationArchived(row);})?'<button type="button" class="btn sm" aria-pressed="'+!!state.showArchived+'" onclick="agaiNotificationsToggleArchive()">'+(state.showArchived?'Masquer les anciennes notifications lues':'Voir les anciennes notifications lues')+'</button>':'')
    +'<p class="agai-notification-status" role="status">'+escHtml(status)+'</p>';
}
function agaiNotificationsToggleHome(){
  const state=agaiNotificationsState();if(!state)return;
  state.homeExpanded=!state.homeExpanded;agaiNotificationsRender();
  document.getElementById('acc-notifications-toggle')?.focus();
}
function agaiNotificationsSyncDeviceBadge(state){
  const unread=agaiNotificationGroupRows(state.rows.filter(function(row){return !row.read_at;})).length;
  // L'inscription du worker est facultative et ne doit pas retenir la boîte.
  agaiNotificationWorker().then(function(registration){
    if(agaiNotificationsCurrent(state)&&registration?.active)
      registration.active.postMessage({type:'AGAI_NOTIFICATION_COUNT',count:unread});
  }).catch(function(){});
}
async function agaiNotificationsInboxLoad(force=true){
  const state=agaiNotificationsState();if(!state)return;
  if(state.loading)return state.loading;
  if(!force&&state.attemptAt&&Date.now()-state.attemptAt<30000)return;
  state.attemptAt=Date.now();state.error='';
  state.loading=(async function(){
    try{
      const data=await agaiNotificationCall('inbox');
      if(!agaiNotificationsCurrent(state))return;
      state.rows=(Array.isArray(data.inbox)?data.inbox:[]).filter(function(row){
        return row&&Number.isSafeInteger(row.event_id)&&row.event_id>0;
      });
      state.loaded=true;agaiNotificationsRender();
      agaiNotificationsSyncDeviceBadge(state);
    }catch(error){if(agaiNotificationsCurrent(state)){state.error='unavailable';agaiNotificationsRender();}}
    finally{state.loading=null;}
  })();
  agaiNotificationsRender();
  return state.loading;
}
function agaiNotificationsHomeLoad(){
  const state=agaiNotificationsState();if(!state)return;
  agaiNotificationsRender();
  if(!state.device.checked&&!state.device.checking)agaiNotificationsDeviceCheck();
  // La boîte de l'accueil partage la requête et le rafraîchissement existants.
  if(!state.loaded)agaiNotificationsInboxLoad(false);
  if(AGAI_NOTIFICATION_OPEN_PENDING)agaiNotificationsShowHome();
}
async function agaiNotificationsMarkRead(eventId){
  const state=agaiNotificationsState();if(!state)return;
  if(eventId!==undefined&&(!Number.isSafeInteger(eventId)||!state.rows.some(function(row){return row.event_id===eventId;})))return;
  const group=eventId===undefined?null:agaiNotificationGroupRows(state.rows).find(function(row){return row._notificationIds.includes(eventId);});
  const ids=eventId===undefined?state.rows.filter(function(row){return !row.read_at;}).map(function(row){return row.event_id;})
    :(group?group._notificationIds:[]).filter(function(id){return state.rows.some(function(row){return row.event_id===id&&!row.read_at;});});
  if(!ids.length||state.marking.has('all')||ids.some(function(id){return state.marking.has(id);}))return;
  const keys=eventId===undefined?['all']:ids;
  keys.forEach(function(key){state.marking.add(key);});agaiNotificationsRender();
  let failure=null;
  try{
    const requests=eventId===undefined?[undefined]:ids;
    for(const id of requests){
      if(!agaiNotificationsCurrent(state))return;
      try{
        await agaiNotificationCall('mark_read',id===undefined?{}:{eventId:id});
        if(state.loading)await state.loading;
        if(!agaiNotificationsCurrent(state))return;
        const markedIds=new Set(id===undefined?ids:[id]),readAt=new Date().toISOString();
        // Une lecture partielle ne masque jamais un rappel dont l'accusé a échoué.
        state.rows=state.rows.map(function(row){return !row.read_at&&markedIds.has(row.event_id)?Object.assign({},row,{read_at:readAt}):row;});
        agaiNotificationsRender();agaiNotificationsSyncDeviceBadge(state);
      }catch(error){failure=error;}
    }
    if(failure){if(agaiNotificationsCurrent(state))showToast(failure.message||'Certaines lectures restent à enregistrer.','warn');}
    else if(agaiNotificationsCurrent(state))await agaiNotificationsInboxLoad();
  }finally{keys.forEach(function(key){state.marking.delete(key);});if(agaiNotificationsCurrent(state))agaiNotificationsRender();}
}
function agaiNotificationWeekOffset(wk){
  if(typeof wk!=='string'||!/^\d{8}$/.test(wk))return null;
  const date=function(key){return Date.UTC(Number(key.slice(0,4)),Number(key.slice(4,6))-1,Number(key.slice(6,8)));};
  const target=date(wk),parsed=new Date(target);
  if(parsed.getUTCFullYear()!==Number(wk.slice(0,4))||parsed.getUTCMonth()+1!==Number(wk.slice(4,6))
    ||parsed.getUTCDate()!==Number(wk.slice(6,8)))return null;
  const offset=(target-date(weekKey(getMondayOfWeek(0))))/604800000;
  return Number.isInteger(offset)&&Math.abs(offset)<=520?offset:null;
}
function agaiNotificationConsult(eventId){
  const state=agaiNotificationsState();
  const row=state?.rows.find(function(item){return item.event_id===eventId;});if(!row)return;
  if(agaiNotificationRequestSource(row.event))return agaiNotificationConsultRequest(row,state);
  const type=row.event?.event_type,wk=row.event?.details?.week_key;
  const offset=agaiNotificationWeekOffset(wk);
  if(['dispo_reminder','week_validation_reminder','piquet_validation_reminder'].includes(type)
    &&row.event.caserne_id===CURRENT_CASERNE_ID&&offset!==null){
    showT('astreintes',document.getElementById('nav-astreintes'));
    if(['week_validation_reminder','piquet_validation_reminder'].includes(type)){
      showAstrTab('piquets',document.getElementById('astr-btn-piquets'));
      astrPiquetWeek=offset;rAstrPiquets();
    }else{
      astrDispoWeek=offset;
      showAstrTab('dispo',document.getElementById('astr-btn-dispo'));
    }
  }else agaiNotificationsOpen();
  if(!row.read_at)return agaiNotificationsMarkRead(eventId);
}
function agaiNotificationsEditing(){
  const modal=document.getElementById('mo');
  if(modal&&modal.style.display!=='none')return true;
  const active=document.querySelector('.sec.active');
  if(active?.id==='tab-appel')return true;
  return !!active&&Array.from(active.querySelectorAll('input,textarea,select')).some(function(field){
    if(field.disabled||['hidden','button','submit','reset'].includes(field.type))return false;
    if(field.type==='checkbox'||field.type==='radio')return field.checked!==field.defaultChecked;
    if(field.tagName==='SELECT')return Array.from(field.options).some(function(option,index){
      const defaultSelected=option.defaultSelected||(!Array.from(field.options).some(function(item){return item.defaultSelected;})&&index===0);
      return option.selected!==defaultSelected;
    });
    return field.value!==field.defaultValue;
  });
}
function agaiNotificationsShowHome(){
  if(!CU)return;
  if(agaiNotificationsEditing()){
    if(!AGAI_NOTIFICATION_OPEN_NOTICED)showToast('Une notification est disponible sur l’accueil. Votre saisie reste ouverte.','info',6500);
    AGAI_NOTIFICATION_OPEN_NOTICED=true;return;
  }
  AGAI_NOTIFICATION_OPEN_PENDING=false;AGAI_NOTIFICATION_OPEN_NOTICED=false;
  const state=agaiNotificationsState();if(state)state.homeExpanded=true;
  showT('home',document.getElementById('nav-home'));
  agaiNotificationsRender();
  const target=document.getElementById('acc-notifications');
  if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}
}
function agaiNotificationsOpen(){
  const nav=document.getElementById('nav-params');
  showT('params',nav,'notifications');
}
if(typeof window!=='undefined'){
  try{
    const url=new URL(window.location.href);
    if(url.searchParams.get('notifications')==='1'){
      AGAI_NOTIFICATION_OPEN_PENDING=true;url.searchParams.delete('notifications');
      window.history.replaceState(window.history.state,'',url.href);
    }
  }catch(_error){}
  if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',function(event){
    if(event.data?.type==='AGAI_NOTIFICATION_NEW'&&CU)agaiNotificationsInboxLoad();
    if(event.data?.type==='AGAI_NOTIFICATION_OPEN'){
      AGAI_NOTIFICATION_OPEN_PENDING=true;agaiNotificationsShowHome();
    }
  });
  window.addEventListener('focus',function(){if(CU)agaiNotificationsInboxLoad(false);});
  document.addEventListener('visibilitychange',function(){if(!document.hidden&&CU)agaiNotificationsInboxLoad(false);});
  window.setInterval(function(){if(CU&&!document.hidden)agaiNotificationsInboxLoad(false);},120000);
}
