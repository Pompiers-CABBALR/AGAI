// Horaires des rappels : la caserne choisit les heures ; l'activation des
// catégories et le caractère obligatoire restent réservés au superadmin.
const AGAI_REMINDER_LABELS={
  dispo_reminder:'Saisie des disponibilités',
  week_validation_reminder:'Validation de la semaine',
  piquet_validation_reminder:'Validation des piquets',
  fmpa_reminder:'FMPA de la caserne',
  inter_uti_reminder:'Manœuvre inter-UTI',
  sainte_barbe_reminder:'Sainte-Barbe communautaire',
  common_event_reminder:'Autres événements communs'
};
const AGAI_WEEKLY_REMINDERS=[
  'dispo_reminder','week_validation_reminder','piquet_validation_reminder'
];
const AGAI_COMMON_REMINDERS=[
  'inter_uti_reminder','sainte_barbe_reminder','common_event_reminder'
];
function agaiReminderCanManage(station,type){
  if(!CU)return false;
  if(station==='EMAJ')return CURRENT_CASERNE_ID==='EMAJ'&&(
    isSuperAdmin()||type==='inter_uti_reminder'&&CU.appRole==='responsable_formation'
    ||type==='sainte_barbe_reminder'&&CU.appRole==='chef_corps'
    ||type==='common_event_reminder'&&['responsable_formation','chef_corps'].includes(CU.appRole));
  return /^CIS[0-9]{2,}$/.test(station)&&station===CURRENT_CASERNE_ID
    &&isAdminModeActive()&&['administrateur_caserne','superadmin'].includes(CU.appRole);
}
function agaiReminderPreset(type){
  return type==='dispo_reminder'
    ?[{days_before:3,time:'18:00'},{days_before:1,time:'18:00'}]
    :['week_validation_reminder','piquet_validation_reminder'].includes(type)
      ?[{days_before:1,time:'18:00'},{days_before:0,time:'12:00'}]
      :[{days_before:7,time:'18:00'},{days_before:1,time:'18:00'}];
}
function agaiReminderDeliveryState(setting,stationState,rule){
  if(!setting.enabled)return 'Horaires désactivés';
  if(stationState===null)return 'Horaires actifs · activation par caserne à vérifier';
  if(!stationState)return 'Envoi bloqué · notifications de la caserne désactivées';
  if(!rule?.enabled)return 'Envoi bloqué · catégorie désactivée par le superadmin';
  if(!(rule.role_codes?.length||rule.recipient_ids?.length))return 'Envoi bloqué · aucun destinataire choisi';
  return 'Rappels programmés · appareils à inscrire';
}
function agaiReminderInputRow(type,item){
  return '<div class="agai-reminder-row" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:5px 0">'
    +'<label>J− <input class="fi" type="number" min="0" max="28" step="1" data-reminder-days="'+type+'" value="'+Number(item.days_before)+'" style="width:65px"></label>'
    +'<label>Heure <input class="fi" type="time" step="300" data-reminder-time="'+type+'" value="'+escHtml(item.time)+'" style="width:125px"></label>'
    +'<button type="button" class="btn sm" onclick="this.closest(\'.agai-reminder-row\').remove()">Retirer</button></div>';
}
async function agaiReminderSettingsLoad(targetId,station,types,force){
  const target=document.getElementById(targetId);
  if(!target||!CU)return;
  const allowed=types.filter(type=>agaiReminderCanManage(station,type));
  if(!allowed.length){delete target.dataset.reminderKey;target.innerHTML='';return;}
  const key=station+':'+allowed.join(',');
  if(!force&&target.dataset.reminderKey===key)return;
  target.textContent='Chargement des rappels…';
  try{
    const [rows,delivery]=await Promise.all([
      fmpaPlanRequest('agai_notification_reminder_settings?caserne_id=eq.'
        +encodeURIComponent(station)+'&select=caserne_id,reminder_type,enabled,schedules'),
      station==='EMAJ'?null:Promise.all([
        fmpaPlanRequest('agai_station_options?caserne_id=eq.'+encodeURIComponent(station)
          +'&select=notifications_enabled'),
        fmpaPlanRequest('agai_notification_rules?caserne_id=eq.'+encodeURIComponent(station)
          +'&select=event_type,enabled,role_codes,recipient_ids')
      ]).catch(function(){return null;})
    ]);
    if(!CU||!allowed.every(type=>agaiReminderCanManage(station,type)))return;
    target.dataset.reminderKey=key;
    target.innerHTML='<div class="panel" style="margin-top:10px"><div class="panel-title">🔔 Horaires des rappels</div>'
      +'<p style="font-size:12px;color:var(--t2)">Plusieurs rappels peuvent être prévus avant l’échéance ou la date. J−0 désigne le jour même. Un rappel cesse dès que la saisie ou la validation est faite. Le superadmin doit aussi activer la catégorie pour cette caserne. Chaque agent doit inscrire son appareil dans son profil → Notifications.</p>'
      +allowed.map(type=>{
        const row=(rows||[]).find(item=>item.reminder_type===type)||{};
        const schedules=Array.isArray(row.schedules)&&row.schedules.length
          ?row.schedules:agaiReminderPreset(type);
        const stationState=delivery?delivery[0]?.[0]?.notifications_enabled===true:null;
        const rule=delivery?.[1]?.find(function(item){return item.event_type===type;});
        return '<details style="border:1px solid #E2E8F0;border-radius:8px;padding:8px;margin:6px 0">'
          +'<summary><strong>'+escHtml(AGAI_REMINDER_LABELS[type])+'</strong>'
          +' · '+escHtml(agaiReminderDeliveryState(row,stationState,rule))+'</summary>'
          +'<label style="display:block;margin:8px 0"><input type="checkbox" data-reminder-enabled="'+type+'" '+(row.enabled?'checked':'')+'> Utiliser ces horaires</label>'
          +'<div data-reminder-list="'+type+'">'+schedules.map(item=>agaiReminderInputRow(type,item)).join('')+'</div>'
          +'<button type="button" class="btn sm" onclick="agaiReminderAdd(\''+type+'\')">+ Ajouter un rappel</button> '
          +'<button type="button" class="btn pr sm" onclick="agaiReminderSave(\''+station+'\',\''+type+'\',\''+targetId+'\')">Enregistrer</button>'
          +'</details>';
      }).join('')+'</div>';
  }catch(error){delete target.dataset.reminderKey;target.textContent='Horaires indisponibles pour le moment.';}
}
function agaiReminderAdd(type){
  const list=document.querySelector('[data-reminder-list="'+type+'"]');
  if(!list)return;
  if(list.querySelectorAll('.agai-reminder-row').length>=6){
    showToast('Maximum 6 rappels par catégorie.','warn');return;
  }
  list.insertAdjacentHTML('beforeend',agaiReminderInputRow(type,{days_before:1,time:'18:00'}));
}
async function agaiReminderSave(station,type,targetId){
  if(!agaiReminderCanManage(station,type))return;
  const list=document.querySelector('[data-reminder-list="'+type+'"]');
  if(!list)return;
  const schedules=Array.from(list.querySelectorAll('.agai-reminder-row')).map(row=>({
    days_before:Number(row.querySelector('[data-reminder-days]')?.value),
    time:row.querySelector('[data-reminder-time]')?.value||''
  }));
  const enabled=!!document.querySelector('[data-reminder-enabled="'+type+'"]:checked');
  const unique=new Set(schedules.map(item=>item.days_before+':'+item.time));
  if(enabled&&!schedules.length||schedules.length>6||unique.size!==schedules.length
    ||schedules.some(item=>!Number.isInteger(item.days_before)||item.days_before<0
      ||item.days_before>28||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(item.time)
      ||Number(item.time.slice(-2))%5!==0)){
    showToast('Choisissez 1 à 6 rappels distincts, entre J−28 et J−0, par pas de 5 minutes.','warn');return;
  }
  try{
    await fmpaPlanRequest('rpc/agai_notification_reminder_setting_set',{
      p_station:station,p_type:type,p_enabled:enabled,p_schedules:schedules});
    delete document.getElementById(targetId)?.dataset.reminderKey;
    await agaiReminderSettingsLoad(targetId,station,
      targetId==='agai-weekly-reminders'?AGAI_WEEKLY_REMINDERS
        :targetId==='agai-fmpa-reminders'?['fmpa_reminder']:AGAI_COMMON_REMINDERS,true);
    showToast('Horaires de rappel enregistrés.','success');
  }catch(error){showToast('Horaires non enregistrés. Vérifiez vos droits et réessayez.','warn');}
}
function agaiReminderSettingsOpenCalendar(){
  if(!CU)return;
  if(/^CIS[0-9]{2,}$/.test(CURRENT_CASERNE_ID)&&isAdminModeActive())
    agaiReminderSettingsLoad('agai-fmpa-reminders',CURRENT_CASERNE_ID,['fmpa_reminder']);
  else{const panel=document.getElementById('agai-fmpa-reminders');if(panel)panel.innerHTML='';}
  if(CURRENT_CASERNE_ID==='EMAJ')
    agaiReminderSettingsLoad('agai-common-reminders','EMAJ',AGAI_COMMON_REMINDERS);
  else{const panel=document.getElementById('agai-common-reminders');if(panel)panel.innerHTML='';}
}
