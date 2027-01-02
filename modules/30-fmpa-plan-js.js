// Programme prévisionnel distinct des rapports FMPA réalisés.
let FMPA_PLAN_YEAR=(function(){const d=new Date();return d.getFullYear()+(d.getMonth()===11?1:0);})();
let FMPA_PLAN_THEMES=[];
let FMPA_PLAN_DATES=[];
let FMPA_PLAN_EVENTS=[];
let FMPA_PLAN_LOADING=false;
let FMPA_PLAN_BUSY=false;
let FMPA_PLAN_RELOAD=false;

function fmpaPlanStations(){
  const stations=typeof sortedCasernesForDisplay==='function'
    ?sortedCasernesForDisplay(CASERNES):CASERNES;
  return (stations||[]).filter(station=>station&&/^CIS[0-9]{2,}$/.test(station.id));
}
function fmpaPlanCanPlan(){
  if(typeof personnelOperationalContext==='function'&&personnelOperationalContext())return false;
  return !!CU&&(isSuperAdmin()||CU.appRole==='responsable_formation');
}
function fmpaSharedCanManage(kind){
  if(typeof personnelOperationalContext==='function'&&personnelOperationalContext())return false;
  return !!CU&&(isSuperAdmin()
    ||kind==='inter_uti'&&CU.appRole==='responsable_formation'
    ||kind==='sainte_barbe'&&CU.appRole==='chef_corps'
    ||kind==='common'&&['responsable_formation','chef_corps'].includes(CU.appRole));
}
function fmpaSharedLabel(kind){
  return kind==='inter_uti'?'Manœuvre inter-UTI'
    :kind==='sainte_barbe'?'Sainte-Barbe communautaire':'Événement commun';
}
function fmpaPlanCanRequest(){
  return !!CU&&/^CIS[0-9]{2,}$/.test(CURRENT_CASERNE_ID)
    &&CURRENT_CASERNE_ID===CU.caserneId
    &&typeof isAdminModeActive==='function'&&isAdminModeActive()
    &&(CU.appRole==='administrateur_caserne'||isSuperAdmin());
}
function fmpaPlanCanHours(station){
  return !!CU&&(isSuperAdmin()||station===CURRENT_CASERNE_ID&&[
    'administrateur_caserne','chef_centre','adjoint_chef_centre'].includes(CU.appRole));
}
function fmpaPlanMonth(month){
  return new Intl.DateTimeFormat('fr-FR',{month:'long'}).format(new Date(2027,month-1,1));
}
function fmpaPlanSuggestMonth(dateInput,monthId){
  const month=document.getElementById(monthId);
  const value=String(dateInput?.value||'');
  if(month&&/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(value))
    month.value=String(Number(value.slice(5,7)));
}
function fmpaPlanDateLabel(value){
  const date=new Date(String(value||'')+'T12:00:00');
  return Number.isNaN(date.getTime())?String(value||''):
    new Intl.DateTimeFormat('fr-FR',{weekday:'short',day:'numeric',month:'long',year:'numeric'}).format(date);
}
function fmpaPlanPendingInput(root){
  const active=document.activeElement;
  if(active&&root.contains(active)&&/^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))return true;
  if(Array.from(root.querySelectorAll('input')).some(input=>input.value!==input.defaultValue))return true;
  return Array.from(root.querySelectorAll('select')).some(select=>{
    const original=Array.from(select.options).find(option=>option.defaultSelected)||select.options[0];
    return original&&select.value!==original.value;
  });
}
async function fmpaPlanRequest(path,body){
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token)throw new Error('Session absente');
  const headers={apikey:SB_KEY,Authorization:'Bearer '+token,Accept:'application/json',
    ...(body?{'Content-Type':'application/json'}:{})};
  const response=await _agaiAuthFetchWithTimeout(SB_URL.replace(/\/$/,'')+'/rest/v1/'+path,{
    method:body?'POST':'GET',
    headers:typeof _agaiAdminStationEdgeHeaders==='function'
      ?_agaiAdminStationEdgeHeaders(headers):headers,
    ...(body?{body:JSON.stringify(body)}:{}),cache:'no-store'
  },10000);
  if(!response.ok)throw new Error('HTTP '+response.status);
  return response.json();
}
async function rFmpaPlan(force){
  const root=document.getElementById('fmpa-plan-root');
  if(!root||FMPA_PLAN_LOADING||FMPA_PLAN_BUSY)return;
  // Un pull de synchronisation ne doit pas détruire une date ou une heure en cours de saisie.
  if(!force&&root.querySelector('.fmpa-plan-content')&&fmpaPlanPendingInput(root))return;
  FMPA_PLAN_LOADING=true;
  if(!root.querySelector('.fmpa-plan-content'))root.textContent='Chargement du programme…';
  try{
    const year=FMPA_PLAN_YEAR;
    const [themes,dates,events]=await Promise.all([
      fmpaPlanRequest('agai_fmpa_themes?program_year=eq.'+year
        +'&select=program_year,program_month,theme'),
      fmpaPlanRequest('agai_fmpa_dates?program_year=eq.'+year
        +'&select=id,caserne_id,session_date,program_year,program_month,status,start_time,end_time,lieu,updated_at&order=session_date.asc'),
      fmpaPlanRequest('agai_shared_calendar_events?event_date=gte.'+year+'-01-01'
        +'&event_date=lte.'+year+'-12-31&select=id,event_kind,event_date,title,event_time,lieu,updated_at&order=event_date.asc')
    ]);
    if(year!==FMPA_PLAN_YEAR)return;
    FMPA_PLAN_THEMES=Array.isArray(themes)?themes:[];
    FMPA_PLAN_DATES=Array.isArray(dates)?dates:[];
    FMPA_PLAN_EVENTS=Array.isArray(events)?events:[];
    if(typeof gardeSharedSetEvents==='function')gardeSharedSetEvents(year,FMPA_PLAN_EVENTS);
    fmpaPlanRender();
  }catch(error){
    if(!root.querySelector('.fmpa-plan-content'))root.innerHTML=
      '<div role="alert">Programme momentanément indisponible. Aucune saisie n’a été modifiée. '
      +'<button class="btn sm" onclick="rFmpaPlan(true)">Réessayer</button></div>';
    else showToast('Actualisation du programme FMPA indisponible.','warn');
  }finally{
    FMPA_PLAN_LOADING=false;
    if(FMPA_PLAN_RELOAD){FMPA_PLAN_RELOAD=false;rFmpaPlan(true);}
  }
}
function fmpaPlanYear(delta){
  const year=FMPA_PLAN_YEAR+delta;
  if(year<2026||year>2100)return;
  FMPA_PLAN_YEAR=year;
  if(FMPA_PLAN_LOADING){FMPA_PLAN_RELOAD=true;return;}
  rFmpaPlan(true);
}
function fmpaPlanRender(){
  const root=document.getElementById('fmpa-plan-root');if(!root)return;
  const stations=fmpaPlanStations();
  const stationName=id=>(stations.find(station=>station.id===id)||{}).nom||id;
  const planner=fmpaPlanCanPlan();
  const sharedForms=['inter_uti','sainte_barbe'].filter(fmpaSharedCanManage)
    .map(kind=>'<div style="padding:8px;background:#F5F3FF;border-radius:8px;">'
      +'<strong>'+escHtml(fmpaSharedLabel(kind))+'</strong> '
      +'<input class="fi" type="date" id="fmpa-shared-new-'+kind+'" min="'+FMPA_PLAN_YEAR
      +'-01-01" max="'+FMPA_PLAN_YEAR+'-12-31"> '
      +'<button class="btn sm" onclick="fmpaSharedAdd(\''+kind+'\')">Ajouter la date</button></div>').join('');
  const sharedCards=FMPA_PLAN_EVENTS.map(item=>{
    const id=escHtml(item.id);
    return '<div style="border:1px solid #E5E7EB;border-radius:8px;padding:8px;margin:6px 0;">'
      +'<strong>'+escHtml(item.event_kind==='common'?item.title:fmpaSharedLabel(item.event_kind))+'</strong> · '
      +escHtml(fmpaPlanDateLabel(item.event_date))
      +(item.event_time?' · '+escHtml(String(item.event_time).slice(0,5)):'')
      +(item.lieu?' · '+escHtml(item.lieu):'')
      +(fmpaSharedCanManage(item.event_kind)?'<details><summary>Corriger ou retirer</summary>'
        +(item.event_kind==='common'?'<label>Titre <input class="fi" type="text" maxlength="120" id="fmpa-shared-title-'+id+'" value="'+escHtml(item.title||'')+'"></label> ':'')
        +'<input class="fi" type="date" id="fmpa-shared-date-'+id+'" value="'+escHtml(item.event_date)+'"> '
        +(item.event_kind==='common'?'<label>Heure <input class="fi" type="time" id="fmpa-shared-time-'+id+'" value="'+escHtml(String(item.event_time||'').slice(0,5))+'"></label> '
          +'<label>Lieu <input class="fi" type="text" maxlength="200" id="fmpa-shared-place-'+id+'" value="'+escHtml(item.lieu||'')+'"></label> ':'')
        +'<button class="btn sm" onclick="fmpaSharedChange(\''+id+'\')">Enregistrer</button> '
        +'<button class="btn sm" onclick="fmpaSharedRemove(\''+id+'\')">Retirer</button></details>':'')
      +'</div>';
  }).join('');
  const stationOptions=stations.map(station=>'<option value="'+escHtml(station.id)
    +'">'+escHtml(station.nom)+'</option>').join('');
  const months=Array.from({length:12},(_,index)=>index+1).map(month=>{
    const theme=(FMPA_PLAN_THEMES.find(item=>item.program_month===month)||{}).theme||'';
    const dates=FMPA_PLAN_DATES.filter(item=>item.program_month===month)
      .sort((a,b)=>(a.caserne_id===CURRENT_CASERNE_ID?-1:0)
        -(b.caserne_id===CURRENT_CASERNE_ID?-1:0)
        ||a.session_date.localeCompare(b.session_date));
    const dateCards=dates.map(item=>{
      const local=item.caserne_id===CURRENT_CASERNE_ID;
      const id=escHtml(item.id);
      const status=item.status==='confirmed'?'Date confirmée':
        item.status==='requested'?'Date demandée':'Date refusée';
      const hours=item.start_time&&item.end_time
        ?item.start_time.slice(0,5)+'–'+item.end_time.slice(0,5):'Horaires à préciser';
      const place=item.lieu||stationName(item.caserne_id);
      const canHours=item.status==='confirmed'&&fmpaPlanCanHours(item.caserne_id);
      return '<div style="border:1px solid '+(local?'#93C5FD':'#E2E8F0')
        +';border-radius:8px;padding:8px;margin:6px 0;background:'+(local?'#EFF6FF':'#fff')+'">'
        +'<strong>'+escHtml(stationName(item.caserne_id))+(local?' · Votre caserne':'')+'</strong>'
        +' · '+escHtml(fmpaPlanDateLabel(item.session_date))
        +(Number(item.session_date.slice(5,7))!==month?' · FMPA de '+escHtml(fmpaPlanMonth(month)):'')
        +'<div>'+escHtml(status)+' · '+escHtml(hours)+' · '+escHtml(place)+'</div>'
        +(item.status==='requested'&&planner?'<div style="margin-top:5px;">'
          +'<button class="btn sm" onclick="fmpaPlanUpdate(\''+id+'\',\'approve\')">Accepter</button> '
          +'<button class="btn sm" onclick="fmpaPlanUpdate(\''+id+'\',\'decline\')">Refuser</button></div>':'')
        +(item.status==='confirmed'&&planner?'<details style="margin-top:5px;"><summary>Corriger la date ou le mois</summary>'
          +'<label>Date <input class="fi" type="date" id="fmpa-revise-date-'+id+'" value="'+escHtml(item.session_date)+'" onchange="fmpaPlanSuggestMonth(this,\'fmpa-revise-month-'+id+'\')"></label> '
          +'<label>Mois de FMPA (modifiable) <select class="fi" id="fmpa-revise-month-'+id+'">'
          +Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'"'+(month===i+1?' selected':'')+'>'
            +escHtml(fmpaPlanMonth(i+1))+'</option>').join('')+'</select></label> '
          +'<button class="btn sm" onclick="fmpaPlanUpdate(\''+id+'\',\'revise\')">Enregistrer</button></details>':'')
        +(canHours?'<details style="margin-top:5px;"><summary>Définir les horaires</summary>'
          +'<label>Début <input class="fi" type="time" id="fmpa-hour-start-'+id+'" value="'+escHtml((item.start_time||'').slice(0,5))+'"></label> '
          +'<label>Fin <input class="fi" type="time" id="fmpa-hour-end-'+id+'" value="'+escHtml((item.end_time||'').slice(0,5))+'"></label> '
          +'<label>Lieu <input class="fi" type="text" maxlength="200" id="fmpa-hour-place-'+id+'" value="'+escHtml(item.lieu||'')+'" placeholder="À la caserne par défaut"></label> '
          +'<button class="btn sm" onclick="fmpaPlanUpdate(\''+id+'\',\'hours\')">Enregistrer</button></details>':'')
        +'</div>';
    }).join('');
    return '<details style="border:1px solid #E5E7EB;border-radius:8px;padding:9px;margin:7px 0;"'
      +(month===new Date().getMonth()+1?' open':'')+'><summary><strong>'
      +escHtml(fmpaPlanMonth(month))+'</strong> · '+escHtml(theme||'Thème à définir')
      +' · '+dates.length+' date(s)</summary>'
      +(planner?'<div style="margin:8px 0;"><label>Thème du mois <input class="fi" type="text" maxlength="200" id="fmpa-theme-'+month
        +'" value="'+escHtml(theme)+'"></label> '
        +'<button class="btn sm" onclick="fmpaPlanSaveTheme('+month+')">Enregistrer le thème</button></div>':'')
      +(dateCards||'<div style="color:var(--t2);font-size:12px;padding:6px;">Aucune date programmée.</div>')
      +'</details>';
  }).join('');
  root.innerHTML='<div class="fmpa-plan-content">'
    +'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:9px;">'
    +'<button class="btn sm" onclick="fmpaPlanYear(-1)">←</button><strong>'+FMPA_PLAN_YEAR+'</strong>'
    +'<button class="btn sm" onclick="fmpaPlanYear(1)">→</button>'
    +'<button class="btn sm" onclick="rFmpaPlan(true)">Actualiser</button></div>'
    +'<p style="font-size:12px;color:var(--t2);">Programme prévisionnel partagé. La date réelle peut différer du mois de FMPA ; la programmation ne crée pas de rapport ni d’indemnité.</p>'
    +(planner?'<div style="padding:8px;background:#F5F3FF;border-radius:8px;margin-bottom:8px;">'
      +'<strong>Programmer une date</strong> '
      +'<select class="fi" id="fmpa-new-station"><option value="" selected>Choisir la caserne</option>'
      +stationOptions+'</select> '
      +'<input class="fi" type="date" id="fmpa-new-date" onchange="fmpaPlanSuggestMonth(this,\'fmpa-new-month\')"> '
      +'<label>Mois de FMPA (modifiable) <select class="fi" id="fmpa-new-month">'
      +Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'">'+escHtml(fmpaPlanMonth(i+1))+'</option>').join('')
      +'</select></label> <button class="btn sm" onclick="fmpaPlanSubmit(\'publish\')">Confirmer</button></div>':'')
    +(fmpaPlanCanRequest()?'<div style="padding:8px;background:#EFFCF8;border-radius:8px;margin-bottom:8px;">'
      +'<strong>Demander une date pour '+escHtml(stationName(CURRENT_CASERNE_ID))+'</strong> '
      +'<input class="fi" type="date" id="fmpa-request-date" onchange="fmpaPlanSuggestMonth(this,\'fmpa-request-month\')"> '
      +'<label>Mois de FMPA (modifiable) <select class="fi" id="fmpa-request-month">'
      +Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'">'+escHtml(fmpaPlanMonth(i+1))+'</option>').join('')
      +'</select></label> <button class="btn sm" onclick="fmpaPlanSubmit(\'request\')">Envoyer</button></div>':'')
    +'<section style="border:1px solid #DDD6FE;border-radius:10px;padding:10px;margin-bottom:10px;">'
    +'<h3 style="margin:0 0 7px;">Événements communs à toutes les casernes</h3>'
    +'<p style="font-size:12px;color:var(--t2);">Visibles au planning annuel, sans rapport ni indemnité.</p>'
    +sharedForms+(sharedCards||'<p>Aucune date commune enregistrée pour cette année.</p>')
    +(fmpaSharedCanManage('common')?'<div style="padding:8px;background:#F5F3FF;border-radius:8px;margin-top:8px;">'
      +'<strong>Ajouter un événement commun</strong> '
      +'<input class="fi" type="text" maxlength="120" id="fmpa-custom-new-title" placeholder="Titre"> '
      +'<input class="fi" type="date" id="fmpa-custom-new-date" min="'+FMPA_PLAN_YEAR
      +'-01-01" max="'+FMPA_PLAN_YEAR+'-12-31"> '
      +'<button class="btn sm" onclick="fmpaSharedCustomAdd()">Ajouter</button>'
      +'<div style="font-size:11px;color:var(--t2);">Heure et lieu pourront être ajoutés ensuite.</div></div>':'')
    +'</section>'
    +months+'</div>';
}
function fmpaSharedAdd(kind){
  if(!fmpaSharedCanManage(kind))return;
  const date=document.getElementById('fmpa-shared-new-'+kind)?.value;
  if(!date||!date.startsWith(String(FMPA_PLAN_YEAR)+'-')){
    showToast('Choisissez une date dans l’année affichée.','warn');return;
  }
  fmpaPlanWrite('agai_shared_event_save',{p_id:null,p_kind:kind,p_date:date});
}
function fmpaSharedChange(id){
  const item=FMPA_PLAN_EVENTS.find(row=>row.id===id);
  if(!item||!fmpaSharedCanManage(item.event_kind))return;
  const date=document.getElementById('fmpa-shared-date-'+id)?.value;
  if(!date||!date.startsWith(String(FMPA_PLAN_YEAR)+'-')){
    showToast('Choisissez une date dans l’année affichée.','warn');return;
  }
  if(item.event_kind==='common'){
    const title=document.getElementById('fmpa-shared-title-'+id)?.value.trim()||'';
    const time=document.getElementById('fmpa-shared-time-'+id)?.value||null;
    const place=document.getElementById('fmpa-shared-place-'+id)?.value.trim()||'';
    if(!title){showToast('Indiquez le titre de l’événement.','warn');return;}
    fmpaPlanWrite('agai_shared_custom_event_save',{p_id:id,p_date:date,p_title:title,
      p_time:time,p_lieu:place,p_expected_updated_at:item.updated_at});
  }else fmpaPlanWrite('agai_shared_event_save',{p_id:id,p_kind:item.event_kind,p_date:date,
    p_expected_updated_at:item.updated_at});
}
function fmpaSharedCustomAdd(){
  if(!fmpaSharedCanManage('common'))return;
  const title=document.getElementById('fmpa-custom-new-title')?.value.trim()||'';
  const date=document.getElementById('fmpa-custom-new-date')?.value||'';
  if(!title||!date.startsWith(String(FMPA_PLAN_YEAR)+'-')){
    showToast('Indiquez un titre et une date dans l’année affichée.','warn');return;
  }
  fmpaPlanWrite('agai_shared_custom_event_save',
    {p_id:null,p_date:date,p_title:title,p_time:null,p_lieu:''});
}
function fmpaSharedRemove(id){
  const item=FMPA_PLAN_EVENTS.find(row=>row.id===id);
  if(!item||!fmpaSharedCanManage(item.event_kind))return;
  confirmModal('Retirer cette date du calendrier commun ?',()=>fmpaPlanWrite(
    'agai_shared_event_delete',{p_id:id,p_expected_updated_at:item.updated_at}));
}
async function fmpaPlanWrite(rpc,payload){
  if(FMPA_PLAN_BUSY)return;
  FMPA_PLAN_BUSY=true;
  try{
    await fmpaPlanRequest('rpc/'+rpc,payload);
    showToast('Programme FMPA enregistré.','success');
  }catch(error){
    showToast(error.message&&error.message.includes('409')
      ?'La date existe déjà ou a changé : actualisez le programme.'
      :'Enregistrement refusé ou indisponible. Votre saisie reste affichée.','warn');
    return;
  }finally{FMPA_PLAN_BUSY=false;}
  await rFmpaPlan(true);
}
function fmpaPlanSaveTheme(month){
  if(!fmpaPlanCanPlan())return;
  const input=document.getElementById('fmpa-theme-'+month);
  const theme=input&&input.value.trim();
  if(!theme){showToast('Indiquez le thème du mois.','warn');return;}
  fmpaPlanWrite('agai_fmpa_set_theme',
    {p_year:FMPA_PLAN_YEAR,p_month:month,p_theme:theme});
}
function fmpaPlanSubmit(mode){
  if(mode==='publish'&&!fmpaPlanCanPlan()||mode==='request'&&!fmpaPlanCanRequest())return;
  const date=document.getElementById(mode==='publish'?'fmpa-new-date':'fmpa-request-date')?.value;
  const month=Number(document.getElementById(mode==='publish'?'fmpa-new-month':'fmpa-request-month')?.value);
  const station=mode==='publish'?document.getElementById('fmpa-new-station')?.value:CURRENT_CASERNE_ID;
  if(!date||!month||!station){showToast('Choisissez la date, le mois de programme et la caserne.','warn');return;}
  fmpaPlanWrite('agai_fmpa_submit_date',
    {p_station:station,p_date:date,p_program_year:FMPA_PLAN_YEAR,
      p_program_month:month,p_mode:mode});
}
function fmpaPlanUpdate(id,action){
  const item=FMPA_PLAN_DATES.find(row=>row.id===id);if(!item)return;
  const planner=fmpaPlanCanPlan();
  if(action==='hours'&&!fmpaPlanCanHours(item.caserne_id)||
    action!=='hours'&&!planner)return;
  const payload={p_id:id,p_expected_updated_at:item.updated_at,p_action:action};
  if(action==='revise'){
    payload.p_date=document.getElementById('fmpa-revise-date-'+id)?.value;
    payload.p_program_year=FMPA_PLAN_YEAR;
    payload.p_program_month=Number(document.getElementById('fmpa-revise-month-'+id)?.value);
    if(!payload.p_date||!payload.p_program_month){showToast('Date et mois requis.','warn');return;}
  }
  if(action==='hours'){
    payload.p_start=document.getElementById('fmpa-hour-start-'+id)?.value;
    payload.p_end=document.getElementById('fmpa-hour-end-'+id)?.value;
    payload.p_lieu=document.getElementById('fmpa-hour-place-'+id)?.value||'';
    if(!payload.p_start||!payload.p_end||payload.p_end<=payload.p_start){
      showToast('Vérifiez les horaires de début et de fin.','warn');return;
    }
  }
  fmpaPlanWrite('agai_fmpa_update_date',payload);
}
