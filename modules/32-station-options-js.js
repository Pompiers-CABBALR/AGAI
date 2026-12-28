// Réglages facultatifs confirmés par le serveur. Aucune valeur sensible n'entre
// dans CASERNE_DATA, localStorage ni la file de synchronisation.
let AGAI_STATION_OPTIONS=Object.create(null);
let AGAI_STATION_OPTIONS_FETCHED_AT=0;
let AGAI_STATION_OPTIONS_LOADING=false;
let AGAI_KEYBOX_VISIBLE_STATION='';
let AGAI_KEYBOX_PRESS_ID=0;
let AGAI_KEYBOX_PRESS_ACTIVE=false;
let AGAI_KEYBOX_PRESS_SOURCE='';

function agaiStationOption(station){
  return AGAI_STATION_OPTIONS[station]||null;
}
function agaiStationOptionEnabled(station,key){
  const field=key.endsWith('_enabled')?key:key+'_enabled';
  return agaiStationOption(station)?.[field]===true;
}
function agaiStationUsesStrongWeak(station){
  const option=agaiStationOption(station);
  return option?option.strong_weak_terms_enabled===true:station==='CIS05';
}
function agaiDutyRankLabel(index,station){
  const strong=agaiStationUsesStrongWeak(station||CURRENT_CASERNE_ID);
  return strong?(index===0?'Astreinte forte':'Astreinte faible')
    :(index===0?'Équipe d’astreinte principale':'Équipe d’astreinte secondaire');
}
async function agaiStationOptionsLoad(force){
  if(AGAI_STATION_OPTIONS_LOADING||!force&&Date.now()-AGAI_STATION_OPTIONS_FETCHED_AT<60000)return;
  AGAI_STATION_OPTIONS_LOADING=true;
  try{
    const rows=await fmpaPlanRequest('agai_station_options?select=caserne_id,strong_weak_terms_enabled,keybox_enabled,notifications_enabled,alert_threshold_enabled,alert_start,alert_step,updated_at');
    const next=Object.create(null);
    (Array.isArray(rows)?rows:[]).forEach(row=>{next[row.caserne_id]=row;});
    AGAI_STATION_OPTIONS=next;
    AGAI_STATION_OPTIONS_FETCHED_AT=Date.now();
    const overview=document.getElementById('agai-station-options-overview');
    if(overview)overview.innerHTML=agaiStationOptionsOverview();
    agaiKeyboxProfileRender();
    agaiKeyboxHomeRender();
  }catch(error){
    const overview=document.getElementById('agai-station-options-overview');
    if(overview)overview.innerHTML='<p role="alert">Réglages momentanément indisponibles. Aucun paramètre n’a été modifié. <button class="btn sm" onclick="agaiStationOptionsLoad(true)">Réessayer</button></p>';
  }finally{AGAI_STATION_OPTIONS_LOADING=false;}
}
function agaiStationScheduleSummary(station){
  const data=CASERNE_DATA[station]||{};
  const config=data.astrConfig||{};
  const day=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'][Number(config.weekStartDay)]||'à définir';
  const hour=Number.isInteger(Number(config.weekStartHour))?String(config.weekStartHour).padStart(2,'0')+' h':'—';
  const rotations=Object.keys(data.planningRotations||{}).length;
  return 'Semaine : '+day+' '+hour+' · Rotation : '+rotations+' semaine(s) · Validation dispo : '
    +(config.deadline?['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'][Number(config.deadline.dayOfWeek)]+' '+String(config.deadline.hour??0).padStart(2,'0')+' h':'à définir');
}
function agaiStationOptionsOverview(){
  if(!isSuperAdmin())return '';
  const stations=typeof sortedCasernesForDisplay==='function'?sortedCasernesForDisplay(CASERNES):CASERNES;
  return '<div class="panel"><div class="panel-title">Options et astreintes par caserne</div>'
    +'<p style="font-size:12px;color:#64748b">Les horaires, rotations et délais restent propres à chaque caserne. Les nouvelles options sont désactivées tant que vous ne les activez pas. Le code de boîte à clés se définit dans le profil d’un administrateur ou du superadmin de la caserne, avec son mode d’administration activé.</p>'
    +stations.filter(station=>/^CIS[0-9]{2,}$/.test(station.id)).map(station=>{
      const option=agaiStationOption(station.id)||{};
      return '<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin:9px 0">'
        +'<strong>'+escHtml(station.nom)+'</strong><div style="font-size:11px;color:#64748b;margin:4px 0">'
        +escHtml(agaiStationScheduleSummary(station.id))+'</div>'
        +'<div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px">'
        +agaiStationOptionToggle(station.id,'strong_weak_terms','Termes astreinte forte / faible',option.strong_weak_terms_enabled===true)
        +agaiStationOptionToggle(station.id,'keybox','Code de boîte à clés',option.keybox_enabled===true)
        +'</div></div>';
    }).join('')+'</div>';
}
function agaiStationOptionToggle(station,option,label,enabled){
  return '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" '
    +(enabled?'checked ':'')+'onchange="agaiStationOptionSet(\''+station+'\',\''+option+'\',this.checked,this)">'
    +escHtml(label)+'</label>';
}
async function agaiStationOptionSet(station,option,enabled,input){
  if(!isSuperAdmin()||!['strong_weak_terms','keybox'].includes(option)){input.checked=!enabled;return;}
  input.disabled=true;
  try{
    await fmpaPlanRequest('rpc/agai_station_option_set',{p_station:station,p_option:option,p_enabled:enabled});
    await agaiStationOptionsLoad(true);
    showToast('Option de la caserne enregistrée.','success');
  }catch(error){
    input.checked=!enabled;input.disabled=false;
    showToast('Option non enregistrée par le serveur.','warn');
  }
}
function agaiKeyboxHide(){
  AGAI_KEYBOX_PRESS_ID++;
  AGAI_KEYBOX_PRESS_ACTIVE=false;
  AGAI_KEYBOX_PRESS_SOURCE='';
  AGAI_KEYBOX_VISIBLE_STATION='';
  ['agai-keybox-value','agai-keybox-home-value'].forEach(function(id){
    const output=document.getElementById(id);
    if(output){output.textContent='';output.hidden=true;}
  });
  ['agai-keybox-read','agai-keybox-home-read'].forEach(function(id){
    const button=document.getElementById(id);
    if(button){button.textContent=id==='agai-keybox-home-read'?'🔑 Boîte à clés':'Maintenir';button.setAttribute('aria-pressed','false');}
  });
}
function agaiKeyboxHomeRender(){
  const panel=document.getElementById('agai-keybox-home');
  if(!panel)return;
  if(AGAI_KEYBOX_VISIBLE_STATION&&AGAI_KEYBOX_VISIBLE_STATION!==CU?.caserneId)agaiKeyboxHide();
  const enabled=!!(CU&&agaiStationOptionEnabled(CU.caserneId,'keybox'));
  panel.hidden=!enabled;
  if(!enabled)agaiKeyboxHide();
}
let AGAI_KEYBOX_EDITOR_OWNER='';
let AGAI_KEYBOX_SAVING=false;
function agaiKeyboxCanSet(){
  return !!(CU&&typeof isAdminModeActive==='function'&&isAdminModeActive()
    &&['administrateur_caserne','superadmin'].includes(CU.appRole)
    &&agaiStationOptionEnabled(CU.caserneId,'keybox'));
}
function agaiKeyboxProfileRender(){
  const panel=document.getElementById('agai-keybox-profile');
  if(!panel||!CU)return;
  const station=CU.caserneId;
  const enabled=agaiStationOptionEnabled(station,'keybox');
  panel.hidden=!enabled;
  const canSet=enabled&&agaiKeyboxCanSet(),owner=station+'|'+CU.l,input=document.getElementById('agai-keybox-new');
  if(input&&(!canSet||AGAI_KEYBOX_EDITOR_OWNER!==owner))input.value='';
  AGAI_KEYBOX_EDITOR_OWNER=canSet?owner:'';
  if(!enabled){agaiKeyboxHide();return;}
  const editor=document.getElementById('agai-keybox-editor');
  if(editor)editor.hidden=!canSet;
  const label=document.getElementById('agai-keybox-station');
  if(label)label.textContent=CASERNES.find(item=>item.id===station)?.nom||station;
}
function agaiKeyboxPressStart(source,event){
  if(event?.type==='pointerdown'&&(event.button!==0||event.isPrimary===false))return;
  if(AGAI_KEYBOX_PRESS_ACTIVE)return;
  if(!CU||!agaiStationOptionEnabled(CU.caserneId,'keybox'))return;
  event?.preventDefault();
  agaiKeyboxHide();
  AGAI_KEYBOX_PRESS_ACTIVE=true;
  AGAI_KEYBOX_PRESS_SOURCE=source;
  const requestId=AGAI_KEYBOX_PRESS_ID;
  const button=document.getElementById(source==='home'?'agai-keybox-home-read':'agai-keybox-read');
  if(button){button.textContent='Chargement…';button.setAttribute('aria-pressed','true');}
  void agaiKeyboxRead(source,requestId);
}
function agaiKeyboxKeyDown(source,event){
  if(event.key!==' '&&event.key!=='Enter')return;
  event.preventDefault();
  if(!event.repeat)agaiKeyboxPressStart(source,event);
}
function agaiKeyboxKeyUp(event){
  if(event.key===' '||event.key==='Enter')agaiKeyboxPressEnd();
}
function agaiKeyboxPressEnd(){agaiKeyboxHide();}
async function agaiKeyboxRead(source,requestId){
  if(!AGAI_KEYBOX_PRESS_ACTIVE||requestId!==AGAI_KEYBOX_PRESS_ID
    ||!CU||!agaiStationOptionEnabled(CU.caserneId,'keybox'))return;
  const station=CU.caserneId,login=CU.l;
  const home=source==='home';
  const button=document.getElementById(home?'agai-keybox-home-read':'agai-keybox-read');
  try{
    const result=await fmpaPlanRequest('rpc/agai_station_keybox_read',{p_station:station});
    if(!AGAI_KEYBOX_PRESS_ACTIVE||requestId!==AGAI_KEYBOX_PRESS_ID
      ||AGAI_KEYBOX_PRESS_SOURCE!==source||!CU||CU.caserneId!==station||CU.l!==login
      ||!agaiStationOptionEnabled(station,'keybox'))return;
    const output=document.getElementById(home?'agai-keybox-home-value':'agai-keybox-value');
    if(output){
      output.textContent=result&&result.configured?String(result.code):'Aucun code défini pour cette caserne.';
      output.hidden=false;
      AGAI_KEYBOX_VISIBLE_STATION=station;
    }
  }catch(error){
    if(AGAI_KEYBOX_PRESS_ACTIVE&&requestId===AGAI_KEYBOX_PRESS_ID)
      showToast('Code indisponible ou accès refusé.','warn');
  }finally{
    if(button&&AGAI_KEYBOX_PRESS_ACTIVE&&requestId===AGAI_KEYBOX_PRESS_ID)
      button.textContent=home?'🔑 Boîte à clés':'Maintenir';
  }
}
async function agaiKeyboxSet(){
  const input=document.getElementById('agai-keybox-new');
  const button=document.getElementById('agai-keybox-save');
  if(!input||!button||AGAI_KEYBOX_SAVING||!agaiKeyboxCanSet())return;
  const code=input.value,owner=CU,station=CU.caserneId,login=CU.l;
  if(code.length<4||code.length>32||code!==code.trim()){
    showToast('Le code doit contenir de 4 à 32 caractères sans espace autour.','warn');return;
  }
  AGAI_KEYBOX_SAVING=true;button.disabled=true;
  try{
    await fmpaPlanRequest('rpc/agai_station_keybox_set',{p_station:station,p_code:code});
    if(CU!==owner||CU?.l!==login||CU?.caserneId!==station)return;
    if(input.value===code)input.value='';agaiKeyboxHide();
    showToast('Code de la caserne remplacé sur le serveur.','success');
  }catch(error){if(CU===owner&&CU?.caserneId===station)showToast('Code non enregistré par le serveur.','warn');}
  finally{AGAI_KEYBOX_SAVING=false;button.disabled=false;}
}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function')
  document.addEventListener('visibilitychange',function(){if(document.hidden)agaiKeyboxHide();});
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
  window.addEventListener('pointerup',agaiKeyboxPressEnd);
  window.addEventListener('pointercancel',agaiKeyboxPressEnd);
  window.addEventListener('blur',agaiKeyboxPressEnd);
}

// Habilitations téléphoniques du chef de corps : lues du serveur, jamais de
// CASERNE_DATA. Un droit absent ou illisible n'autorise aucune attribution.
let AGAI_CHIEF_PHONE_GRANTS=null;
let AGAI_CHIEF_PHONE_GRANTS_AT=0;
let AGAI_CHIEF_PHONE_GRANTS_LOADING=false;
function agaiChiefPhoneEligible(station,login){
  return Array.isArray(AGAI_CHIEF_PHONE_GRANTS)&&AGAI_CHIEF_PHONE_GRANTS.some(function(row){
    return row.active===true&&row.caserne_id===station&&row.login===login;
  });
}
function agaiChiefPhoneRoster(station){
  if(!Array.isArray(AGAI_CHIEF_PHONE_GRANTS))return [];
  const chief=typeof getChefCorpsAccount==='function'?getChefCorpsAccount():null;
  return AGAI_CHIEF_PHONE_GRANTS.filter(function(row){
    return row.active===true&&row.caserne_id===station&&chief&&chief.l===row.login;
  }).map(function(row){
    return {l:row.login,nom:row.nom||chief.nom,prenom:row.prenom||chief.prenom,
      grade:chief.grade||'',caserneId:'EMAJ',_externalChiefPhone:true};
  });
}
function agaiChiefPhoneGrantCard(){
  const chief=typeof getChefCorpsAccount==='function'?getChefCorpsAccount():null;
  const grants=AGAI_CHIEF_PHONE_GRANTS;
  return '<div style="background:#fff;border:1px solid #BFDBFE;border-radius:10px;padding:10px;margin-bottom:10px;">'
    +'<div style="font-size:11px;font-weight:700;color:#1D4ED8;">Astreinte téléphonique · chef de corps</div>'
    +'<p style="font-size:11px;color:#475569;">Autorisez les casernes où le chef de corps peut être désigné au portable d’astreinte. Son compte reste à l’État-Major ; les équipes et piquets ne sont pas modifiés.</p>'
    +(!chief?'<div style="font-size:12px;">Désignez d’abord le chef de corps.</div>'
      :!Array.isArray(grants)?'<div style="font-size:12px;color:#92400E;">Habilitations en cours de chargement ou indisponibles.</div>'
      :'<div style="font-size:12px;font-weight:600;margin-bottom:6px;">'+escHtml([chief.prenom,chief.nom].filter(Boolean).join(' '))+'</div>'
        +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:5px;">'
        +sortedCasernesForDisplay(OP_CASERNES()).map(function(station){
          return '<label style="display:flex;align-items:center;gap:7px;border:1px solid #DBEAFE;border-radius:7px;padding:7px;font-size:11px;">'
            +'<input type="checkbox" '+(agaiChiefPhoneEligible(station.id,chief.l)?'checked ':'')
            +'onchange="agaiChiefPhoneGrantConfirm(\''+escHtml(chief.l)+'\',\''+escHtml(station.id)+'\',this.checked)">'
            +escHtml(station.nom)+'</label>';
        }).join('')+'</div>')+'</div>';
}
function agaiChiefPhoneGrantCardRefresh(){
  const target=document.getElementById('sa-chief-phone-card');
  if(target)target.innerHTML=agaiChiefPhoneGrantCard();
}
async function agaiChiefPhoneGrantsLoad(force){
  if(AGAI_CHIEF_PHONE_GRANTS_LOADING||!force&&Array.isArray(AGAI_CHIEF_PHONE_GRANTS)
    &&Date.now()-AGAI_CHIEF_PHONE_GRANTS_AT<60000)return;
  if(!CU||!['superadmin','administrateur_caserne','chef_corps'].includes(CU.appRole))return;
  AGAI_CHIEF_PHONE_GRANTS_LOADING=true;
  try{
    const rows=await fmpaPlanRequest('rpc/agai_chief_phone_grants_read',{});
    if(!Array.isArray(rows))throw new Error('invalid_grants');
    AGAI_CHIEF_PHONE_GRANTS=rows;AGAI_CHIEF_PHONE_GRANTS_AT=Date.now();
    agaiChiefPhoneGrantCardRefresh();
    const form=document.getElementById('astrtel-duty-admin');
    if(form&&!form.contains(document.activeElement)){
      astrTelRenderDutyAdmin();
      astrTelRenderGrid();
      if(astrTelSub==='recap')astrTelRenderRecap();
    }
  }catch(error){
    AGAI_CHIEF_PHONE_GRANTS=null;
    agaiChiefPhoneGrantCardRefresh();
  }finally{AGAI_CHIEF_PHONE_GRANTS_LOADING=false;}
}
function agaiChiefPhoneGrantConfirm(login,station,enabled){
  agaiChiefPhoneGrantCardRefresh();
  if(!isSuperAdmin()||!getChefCorpsAccount()||getChefCorpsAccount().l!==login)return;
  const named=CASERNES.find(function(item){return item.id===station;});
  if(!named)return;
  confirmModal((enabled?'Autoriser':'Retirer')+' l’astreinte téléphonique de '+escHtml(named.nom)
    +' pour le chef de corps ? Les permanences déjà enregistrées ne sont pas effacées.',function(){
      agaiChiefPhoneGrantSet(login,station,enabled);
    });
}
async function agaiChiefPhoneGrantSet(login,station,enabled){
  if(!isSuperAdmin())return;
  try{
    await fmpaPlanRequest('rpc/agai_chief_phone_grant_set',{
      p_login:login,p_station:station,p_enabled:enabled});
    await agaiChiefPhoneGrantsLoad(true);
    showToast('Habilitation téléphonique enregistrée.','success');
  }catch(error){
    await agaiChiefPhoneGrantsLoad(true);
    showToast('Habilitation refusée par le serveur.','warn');
  }
}

let AGAI_STATION_PHOTO_RECIPIENTS=null;
let AGAI_STATION_PHOTO_RECIPIENTS_LOADING=false;
let AGAI_STATION_PHOTO_RECIPIENTS_AT=0;
function agaiStationPhotoRecipientFields(station){
  const ready=Array.isArray(AGAI_STATION_PHOTO_RECIPIENTS);
  const row=ready?AGAI_STATION_PHOTO_RECIPIENTS.find(function(item){return item.caserne_id===station;}):null;
  return '<div id="agai-photo-recipients-'+station+'" style="margin-top:10px;border-top:1px solid #E2E8F0;padding-top:10px;">'
    +'<div style="font-size:11px;font-weight:700;color:#334155;">Destinataires des photos de nids</div>'
    +'<div style="font-size:10px;color:#64748B;margin:3px 0 7px;">L’adresse générique ci-dessus reste l’expéditeur. Les deux destinataires sont distincts.</div>'
    +'<label class="fgl" for="agai-photo-chief-'+station+'">Chef de centre</label>'
    +'<input class="fi" type="email" autocomplete="off" id="agai-photo-chief-'+station+'" value="'+escHtml(row?.chief_email||'')+'" placeholder="chef@exemple.fr" '+(ready?'':'disabled')+' style="width:100%;margin-bottom:6px;">'
    +'<label class="fgl" for="agai-photo-deputy-'+station+'">Adjoint au chef de centre</label>'
    +'<input class="fi" type="email" autocomplete="off" id="agai-photo-deputy-'+station+'" value="'+escHtml(row?.deputy_email||'')+'" placeholder="adjoint@exemple.fr" '+(ready?'':'disabled')+' style="width:100%;margin-bottom:6px;">'
    +'<button type="button" class="btn sm" '+(ready?'':'disabled')+' onclick="agaiStationPhotoRecipientsSave(\''+station+'\')">Enregistrer les deux adresses</button>'
    +(!ready?'<div style="font-size:10px;color:#92400E;margin-top:5px;">Adresses en cours de chargement ou indisponibles.</div>':'')
    +'</div>';
}
function agaiStationPhotoRecipientsRender(){
  if(!Array.isArray(AGAI_STATION_PHOTO_RECIPIENTS))return;
  sortedCasernesForDisplay(OP_CASERNES()).forEach(function(station){
    const target=document.getElementById('agai-photo-recipients-'+station.id);
    if(target&&(!target.contains(document.activeElement)))
      target.outerHTML=agaiStationPhotoRecipientFields(station.id);
  });
}
async function agaiStationPhotoRecipientsLoad(force){
  if(!isSuperAdmin()||AGAI_STATION_PHOTO_RECIPIENTS_LOADING
    ||!force&&Array.isArray(AGAI_STATION_PHOTO_RECIPIENTS)
      &&Date.now()-AGAI_STATION_PHOTO_RECIPIENTS_AT<60000)return;
  AGAI_STATION_PHOTO_RECIPIENTS_LOADING=true;
  try{
    const rows=await fmpaPlanRequest('rpc/agai_station_photo_recipients_read',{});
    if(!Array.isArray(rows))throw new Error('invalid_recipients');
    AGAI_STATION_PHOTO_RECIPIENTS=rows;
    AGAI_STATION_PHOTO_RECIPIENTS_AT=Date.now();
    agaiStationPhotoRecipientsRender();
  }catch(error){AGAI_STATION_PHOTO_RECIPIENTS=null;}
  finally{AGAI_STATION_PHOTO_RECIPIENTS_LOADING=false;}
}
async function agaiStationPhotoRecipientsSave(station){
  if(!isSuperAdmin()||!Array.isArray(AGAI_STATION_PHOTO_RECIPIENTS))return;
  const chief=document.getElementById('agai-photo-chief-'+station);
  const deputy=document.getElementById('agai-photo-deputy-'+station);
  if(!chief||!deputy||!chief.checkValidity()||!deputy.checkValidity()){
    showToast('Vérifiez les deux adresses e-mail.','warn');return;
  }
  try{
    await fmpaPlanRequest('rpc/agai_station_photo_recipients_set',{
      p_station:station,p_chief_email:chief.value,p_deputy_email:deputy.value});
    await agaiStationPhotoRecipientsLoad(true);
    showToast('Adresses enregistrées côté serveur.','success');
  }catch(error){showToast('Adresses non enregistrées.','warn');}
}

let AGAI_CHIEF_PHONE_HOURS=null;
let AGAI_CHIEF_PHONE_HOURS_STATUS='idle';
let AGAI_CHIEF_PHONE_HOURS_AT=0;
async function agaiChiefPhoneHoursLoad(force){
  if(!CU||!['superadmin','chef_corps'].includes(CU.appRole)
    ||CURRENT_CASERNE_ID!=='EMAJ'||AGAI_CHIEF_PHONE_HOURS_STATUS==='loading'
    ||!force&&AGAI_CHIEF_PHONE_HOURS_STATUS==='ready'
      &&Date.now()-AGAI_CHIEF_PHONE_HOURS_AT<60000)return;
  AGAI_CHIEF_PHONE_HOURS_STATUS='loading';
  try{
    const rows=await fmpaPlanRequest('rpc/agai_chief_phone_hours_read',{});
    if(!Array.isArray(rows))throw new Error('invalid_hours');
    const next=Object.create(null);
    rows.forEach(function(row){
      if(!row||!row.login||!row.months||typeof row.months!=='object')return;
      Object.entries(row.months).forEach(function([key,days]){
        if(!key.startsWith(row.login+'_')||!days||typeof days!=='object')return;
        const month=next[key]||(next[key]=Object.create(null));
        Object.entries(days).forEach(function([day,value]){
          const hours=Number(value);
          if(/^([1-9]|[12]\d|3[01])$/.test(day)&&Number.isFinite(hours)&&hours>=0)
            month[day]=(month[day]||0)+hours;
        });
      });
    });
    AGAI_CHIEF_PHONE_HOURS=next;
    AGAI_CHIEF_PHONE_HOURS_STATUS='ready';
    AGAI_CHIEF_PHONE_HOURS_AT=Date.now();
  }catch(error){
    AGAI_CHIEF_PHONE_HOURS=null;
    AGAI_CHIEF_PHONE_HOURS_STATUS='error';
  }
  if(CURRENT_CASERNE_ID==='EMAJ'&&typeof rStatsContent==='function'
    &&typeof stVue!=='undefined'&&stVue==='indemnites')rStatsContent();
}
let AGAI_CHIEF_PHONE_DUTIES=null;
let AGAI_CHIEF_PHONE_DUTIES_AT=0;
let AGAI_CHIEF_PHONE_DUTIES_LOADING=false;
function agaiChiefPhoneDutiesRender(){
  const panel=document.getElementById('acc-chief-phone-duty');
  if(!panel)return;
  panel.hidden=!(CU&&CU.appRole==='chef_corps');
  if(panel.hidden)return;
  const now=Date.now();
  const duties=(Array.isArray(AGAI_CHIEF_PHONE_DUTIES)?AGAI_CHIEF_PHONE_DUTIES:[])
    .filter(function(duty){return Number.isFinite(Date.parse(duty.start))
      &&Number.isFinite(Date.parse(duty.end))&&Date.parse(duty.end)>now;})
    .sort(function(a,b){return Date.parse(a.start)-Date.parse(b.start);});
  const current=duties.find(function(duty){return Date.parse(duty.start)<=now;});
  const upcoming=duties.find(function(duty){return Date.parse(duty.start)>now;});
  const item=current||upcoming;
  const station=item&&CASERNES.find(function(row){return row.id===item.caserne_id;});
  panel.innerHTML='<div class="panel-title">📞 Mes astreintes téléphoniques · État-Major</div>'
    +(AGAI_CHIEF_PHONE_DUTIES===null
      ?'<div style="font-size:12px;color:#92400E;">Permanences en cours de chargement ou indisponibles.</div>'
      :item?'<div style="font-size:12px;">'+(current?'En cours':'À venir')+' · '
        +escHtml(station?.nom||item.caserne_id)+' · '+escHtml(astrTelDutyDateLabel(item.start))
        +' → '+escHtml(astrTelDutyDateLabel(item.end))+'</div>'
        :'<div style="font-size:12px;color:var(--t2);">Aucune permanence en cours ou à venir.</div>');
}
async function agaiChiefPhoneDutiesLoad(force){
  if(!CU||CU.appRole!=='chef_corps'||AGAI_CHIEF_PHONE_DUTIES_LOADING
    ||!force&&Array.isArray(AGAI_CHIEF_PHONE_DUTIES)
      &&Date.now()-AGAI_CHIEF_PHONE_DUTIES_AT<60000)return;
  AGAI_CHIEF_PHONE_DUTIES_LOADING=true;
  try{
    const rows=await fmpaPlanRequest('rpc/agai_chief_phone_duties_read',{});
    if(!Array.isArray(rows))throw new Error('invalid_duties');
    AGAI_CHIEF_PHONE_DUTIES=rows;AGAI_CHIEF_PHONE_DUTIES_AT=Date.now();
  }catch(error){AGAI_CHIEF_PHONE_DUTIES=null;}
  finally{AGAI_CHIEF_PHONE_DUTIES_LOADING=false;agaiChiefPhoneDutiesRender();}
}

