// Réglages facultatifs confirmés par le serveur. Aucune valeur sensible n'entre
// dans CASERNE_DATA, localStorage ni la file de synchronisation.
let AGAI_STATION_OPTIONS=Object.create(null);
let AGAI_STATION_OPTIONS_FETCHED_AT=0;
let AGAI_STATION_OPTIONS_LOADING=false;
let AGAI_KEYBOX_HIDE_TIMER=0;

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
    +'<p style="font-size:12px;color:#64748b">Les horaires, rotations et délais restent propres à chaque caserne. Les nouvelles options sont désactivées tant que vous ne les activez pas. Le code de boîte à clés se définit ensuite dans le profil d’un administrateur de la caserne.</p>'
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
  if(AGAI_KEYBOX_HIDE_TIMER){clearTimeout(AGAI_KEYBOX_HIDE_TIMER);AGAI_KEYBOX_HIDE_TIMER=0;}
  const output=document.getElementById('agai-keybox-value');
  if(output){output.textContent='';output.hidden=true;}
}
function agaiKeyboxProfileRender(){
  const panel=document.getElementById('agai-keybox-profile');
  if(!panel||!CU)return;
  const station=CU.caserneId;
  const enabled=agaiStationOptionEnabled(station,'keybox');
  panel.hidden=!enabled;
  if(!enabled){agaiKeyboxHide();return;}
  const editor=document.getElementById('agai-keybox-editor');
  if(editor)editor.hidden=!(typeof isAdminModeActive==='function'&&isAdminModeActive()
    &&(isSuperAdmin()||CU.appRole==='administrateur_caserne'));
  const label=document.getElementById('agai-keybox-station');
  if(label)label.textContent=CASERNES.find(item=>item.id===station)?.nom||station;
}
async function agaiKeyboxRead(){
  agaiKeyboxHide();
  if(!CU||!agaiStationOptionEnabled(CU.caserneId,'keybox'))return;
  const button=document.getElementById('agai-keybox-read');
  if(button)button.disabled=true;
  try{
    const result=await fmpaPlanRequest('rpc/agai_station_keybox_read',{p_station:CU.caserneId});
    const output=document.getElementById('agai-keybox-value');
    if(output){
      output.textContent=result&&result.configured?String(result.code):'Aucun code défini pour cette caserne.';
      output.hidden=false;
      AGAI_KEYBOX_HIDE_TIMER=setTimeout(agaiKeyboxHide,20000);
    }
  }catch(error){showToast('Code indisponible ou accès refusé.','warn');}
  finally{if(button)button.disabled=false;}
}
async function agaiKeyboxSet(){
  const input=document.getElementById('agai-keybox-new');
  const button=document.getElementById('agai-keybox-save');
  if(!CU||!input||!button||typeof isAdminModeActive!=='function'
    ||!isAdminModeActive()||!(isSuperAdmin()||CU.appRole==='administrateur_caserne'))return;
  const code=input.value;
  if(code.length<4||code.length>32||code!==code.trim()){
    showToast('Le code doit contenir de 4 à 32 caractères sans espace autour.','warn');return;
  }
  button.disabled=true;
  try{
    await fmpaPlanRequest('rpc/agai_station_keybox_set',{p_station:CU.caserneId,p_code:code});
    input.value='';agaiKeyboxHide();
    showToast('Code de la caserne remplacé sur le serveur.','success');
  }catch(error){showToast('Code non enregistré par le serveur.','warn');}
  finally{button.disabled=false;}
}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function')
  document.addEventListener('visibilitychange',function(){if(document.hidden)agaiKeyboxHide();});

