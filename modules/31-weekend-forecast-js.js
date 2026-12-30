// Prévision des équipages samedi/dimanche, activée par caserne par le superadmin.
const WEEKEND_FORECAST=Object.create(null);
const WEEKEND_FORECAST_LOADING=Object.create(null);
const WEEKEND_FORECAST_RELOAD=Object.create(null);
const WEEKEND_FORECAST_SETTINGS=Object.create(null);
const WEEKEND_FORECAST_TEAM_FILTER=Object.create(null);
let WEEKEND_FORECAST_SETTINGS_LOADING=false;
let WEEKEND_FORECAST_BUSY=false;
let WEEKEND_FORECAST_YEAR=Math.max(2027,new Date().getFullYear());

function weekendForecastValidYear(year){
  return Number.isInteger(year)&&year>=2026&&year<=2099;
}
function weekendForecastToday(){
  const parts=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',
    year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const value=type=>parts.find(part=>part.type===type).value;
  return value('year')+'-'+value('month')+'-'+value('day');
}
function weekendForecastPast(date){
  return date<weekendForecastToday();
}
function weekendForecastScope(year=WEEKEND_FORECAST_YEAR){
  return weekendForecastValidYear(year)&&!!CU&&WEEKEND_FORECAST_SETTINGS[CURRENT_CASERNE_ID]===true;
}
function weekendForecastSetYear(value){
  const year=Number(value);
  if(!weekendForecastValidYear(year))return;
  WEEKEND_FORECAST_YEAR=year;
  rAstrWeekend();
}
function weekendForecastYearNavigation(){
  const year=WEEKEND_FORECAST_YEAR,current=new Date().getFullYear();
  const first=Math.max(2026,Math.min(year,current)-2),last=Math.min(2099,Math.max(year,current)+5);
  const years=Array.from({length:last-first+1},(_,index)=>first+index);
  return '<div class="annual-weekend-filter">'
    +'<button type="button" aria-label="Année précédente" '+(year===2026?'disabled ':'')
    +'onclick="weekendForecastSetYear('+(year-1)+')">←</button> '
    +'<label>Année <select aria-label="Année du planning prévisionnel du week-end" '
    +'onchange="weekendForecastSetYear(this.value)">'
    +years.map(item=>'<option value="'+item+'"'+(item===year?' selected':'')+'>'+item+'</option>').join('')
    +'</select></label> '
    +'<button type="button" aria-label="Année suivante" '+(year===2099?'disabled ':'')
    +'onclick="weekendForecastSetYear('+(year+1)+')">→</button></div>';
}
function rAstrWeekend(){
  const body=document.getElementById('astr-weekend-body');
  if(!body)return;
  if(!WEEKEND_FORECAST_SETTINGS._at)weekendForecastSettingsLoad();
  weekendForecastLoad(WEEKEND_FORECAST_YEAR);
  body.innerHTML=weekendForecastYearNavigation()+(weekendForecastPanel(WEEKEND_FORECAST_YEAR)
    ||'<p>La planification prévisionnelle des week-ends n’est pas activée pour cette caserne.</p>');
}
function weekendForecastRefreshViews(year){
  weekendForecastRefreshReadOnlyState(year);
  const root=document.getElementById('weekend-forecast-panel');
  const panels=Array.from(document.querySelectorAll?.('#weekend-forecast-panel')||[]);
  if(root&&root.contains(document.activeElement)
    ||panels.some(panel=>panel.contains(document.activeElement))
    ||weekendForecastHasCrewDrafts(year))return;
  if(year===WEEKEND_FORECAST_YEAR&&document.getElementById('tab-astreintes')?.classList.contains('active')
    &&document.getElementById('astr-weekend')?.style.display!=='none')rAstrWeekend();
  const annual=document.getElementById('cal-annuel');
  const body=document.getElementById('astr-garde-body');
  if(gardeAnnee===year&&annual?.style.display!=='none'
    &&document.getElementById('tab-calendrier')?.classList.contains('active')
    &&body&&!body.contains(document.activeElement))rAstrGarde();
}
function weekendForecastHasCrewDrafts(year){
  return Array.from(document.querySelectorAll?.('#weekend-forecast-panel .annual-weekend-day')||[])
    .some(function(row){
      const date=row.dataset.serviceDate;
      if(!date||!date.startsWith(year+'-')||row.dataset.weekendStation!==CURRENT_CASERNE_ID)return false;
      const chief=row.querySelector('[id="weekend-chief-'+date+'"]');
      const driver=row.querySelector('[id="weekend-driver-'+date+'"]');
      return chief&&driver&&(chief.value!==row.dataset.savedChief||driver.value!==row.dataset.savedDriver);
    });
}
function weekendForecastRefreshReadOnlyState(year){
  const data=WEEKEND_FORECAST[CURRENT_CASERNE_ID+':'+year];
  if(!data||data.error)return;
  document.querySelectorAll?.('#weekend-forecast-panel .annual-weekend-day').forEach(function(row){
    const date=row.dataset.serviceDate;
    if(!date||!date.startsWith(year+'-')||row.dataset.weekendStation!==CURRENT_CASERNE_ID)return;
    const crew=weekendForecastCrew(date),team=weekendForecastTeam(date),state=weekendForecastState(date,crew);
    const summary=row.querySelector('summary'),info=row.querySelector('[data-weekend-crew-info]');
    if(summary)summary.textContent=weekendForecastDateLabel(date)+' · '+(team?.nom||'équipe forte non programmée')+' · '+state.label;
    if(info){
      info.hidden=!crew;
      info.textContent=crew?'CA : '+(crew.chief_login?weekendForecastUser(crew.chief_login):'à désigner')
        +' · conducteur : '+(crew.driver_login?weekendForecastUser(crew.driver_login):'à désigner'):'';
    }
    const chief=row.querySelector('[id="weekend-chief-'+date+'"]'),driver=row.querySelector('[id="weekend-driver-'+date+'"]');
    if(chief&&driver&&chief.value===(crew?.chief_login||'')&&driver.value===(crew?.driver_login||'')){
      row.dataset.savedChief=chief.value;row.dataset.savedDriver=driver.value;
      row.dataset.weekendRevision=String(crew?.revision||0);
      for(const field of [chief,driver]){
        const value=field.value;
        Array.from(field.options||[]).forEach(option=>{option.defaultSelected=option.value===value;});
        field.value=value;
      }
    }
  });
  document.querySelectorAll?.('[data-weekend-date]').forEach(function(badge){
    const date=badge.dataset.weekendDate;
    if(!date||!date.startsWith(year+'-')||badge.dataset.weekendStation!==CURRENT_CASERNE_ID)return;
    const updated=weekendForecastDayInfo(date,weekendForecastWeek(date),badge.dataset.weekendStrong==='1');
    const parent=badge.closest('.annual-duty-row'),previous=badge.dataset.weekendDetail;
    if(parent&&previous)for(const attribute of ['title','aria-label']){
      const value=parent.getAttribute(attribute);
      if(value&&value.includes(previous))parent.setAttribute(attribute,value.replace(previous,updated.detail));
    }
    if(updated.html)badge.outerHTML=updated.html;
  });
}
function weekendForecastSettingsLoad(force){
  if(WEEKEND_FORECAST_SETTINGS_LOADING||!force&&WEEKEND_FORECAST_SETTINGS._at
    &&Date.now()-WEEKEND_FORECAST_SETTINGS._at<60000)return;
  WEEKEND_FORECAST_SETTINGS_LOADING=true;
  fmpaPlanRequest('agai_weekend_station_settings?select=caserne_id,enabled')
    .then(function(rows){
      Object.keys(WEEKEND_FORECAST_SETTINGS).forEach(key=>delete WEEKEND_FORECAST_SETTINGS[key]);
      rows.forEach(row=>{WEEKEND_FORECAST_SETTINGS[row.caserne_id]=row.enabled===true;});
      WEEKEND_FORECAST_SETTINGS._at=Date.now();
    }).catch(function(){WEEKEND_FORECAST_SETTINGS._at=Date.now();})
    .finally(function(){
      WEEKEND_FORECAST_SETTINGS_LOADING=false;
      document.querySelectorAll?.('[data-weekend-station-control]').forEach(function(node){
        const station=OP_CASERNES().find(item=>item.id===node.dataset.weekendStationControl);
        if(station)node.innerHTML=weekendForecastStationControl(station);
      });
      applyNavRights();
      weekendForecastRefreshViews(WEEKEND_FORECAST_YEAR);
      if(gardeAnnee!==WEEKEND_FORECAST_YEAR)weekendForecastRefreshViews(gardeAnnee);
    });
}
function weekendForecastStationControl(station){
  const active=WEEKEND_FORECAST_SETTINGS[station.id]===true;
  return '<label style="display:flex;align-items:center;gap:8px;font-size:12px;">'
    +'<input type="checkbox" '+(active?'checked ':'')
    +'onchange="weekendForecastSetStation(\''+station.id+'\',this.checked,this)">'
    +'Équipage prévisionnel du week-end · '+(active?'activé':'désactivé')+'</label>'
    +'<div style="font-size:11px;color:#64748b;margin-top:3px;">'
    +'Activation par le superadmin après accord du chef de centre. Aucun piquet créé automatiquement.</div>';
}
async function weekendForecastSetStation(station,enabled,input){
  input.disabled=true;
  try{
    await fmpaPlanRequest('rpc/agai_weekend_set_station',
      {p_station:station,p_enabled:enabled});
    WEEKEND_FORECAST_SETTINGS[station]=enabled;
    WEEKEND_FORECAST_SETTINGS._at=Date.now();
    const node=input.closest('[data-weekend-station-control]');
    const info=OP_CASERNES().find(item=>item.id===station);
    if(node&&info)node.innerHTML=weekendForecastStationControl(info);
    if(station===CURRENT_CASERNE_ID){
      applyNavRights();
      weekendForecastRefreshViews(WEEKEND_FORECAST_YEAR);
      if(gardeAnnee!==WEEKEND_FORECAST_YEAR)weekendForecastRefreshViews(gardeAnnee);
    }
    showToast('Réglage du week-end enregistré.','success');
  }catch(error){
    input.checked=!enabled;input.disabled=false;
    showToast('Réglage non enregistré : vérifiez les droits superadmin.','warn');
  }
}
function weekendForecastWeek(date){
  return gardeWeekKeyForDay(new Date(date+'T12:00:00'));
}
function weekendForecastTeam(date){
  return gardeTeamsForWeek(weekendForecastWeek(date))[0];
}
function weekendForecastDateLabel(date){
  return new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long'})
    .format(new Date(date+'T12:00:00'));
}
function weekendForecastUser(login){
  const user=USERS.find(item=>item.l===login);
  return user?fullName(user):login||'—';
}
function weekendForecastCovered(login,date,wk){
  if(!login||!DISPOS[wk]?.[login])return false;
  const day=new Date(date+'T12:00:00').getDay();
  const index=(day-(ASTR_CONFIG.weekStartDay??1)+7)%7;
  const gran=dispoGranularityFor(login,wk);
  for(let slot=0;slot<getSlotsPerDay(gran);slot++){
    if(DISPOS[wk][login][index+'_'+slot]!==true
      ||!personnelDispoSlotAllowed(wk,login,index,slot,gran))return false;
  }
  return true;
}
function weekendForecastState(date,crew){
  if(!crew)return {label:'À planifier',kind:'missing'};
  if(!crew.chief_login||!crew.driver_login)
    return {label:'Équipage incomplet · départ non garanti',kind:'incomplete'};
  const wk=weekendForecastWeek(date);
  return weekendForecastCovered(crew.chief_login,date,wk)
    &&weekendForecastCovered(crew.driver_login,date,wk)
    ?{label:'Couverture confirmée',kind:'confirmed'}
    :{label:'Équipage prévu · disponibilité à confirmer',kind:'planned'};
}
function weekendForecastCrew(date){
  return (WEEKEND_FORECAST[CURRENT_CASERNE_ID+':'+date.slice(0,4)]?.crews||[])
    .find(item=>item.service_date===date)||null;
}
function weekendForecastDayInfo(date,wk,strong){
  if(!weekendForecastScope(Number(date.slice(0,4)))
    ||![0,6].includes(new Date(date+'T12:00:00').getDay()))
    return {html:'',detail:''};
  const crew=weekendForecastCrew(date);
  if(WEEKEND_FORECAST[CURRENT_CASERNE_ID+':'+date.slice(0,4)]?.error)
    return {html:'',detail:'Planning week-end indisponible'};
  const state=weekendForecastState(date,crew);
  const detail=strong
    ?'Week-end : '+state.label+(crew?' · CA '+(crew.chief_login?weekendForecastUser(crew.chief_login):'à désigner')
      +' · conducteur '+(crew.driver_login?weekendForecastUser(crew.driver_login):'à désigner'):'')
    :'Week-end : équipe forte non programmée';
  return {html:'<span class="annual-weekend-crew annual-weekend-'+state.kind+'" aria-hidden="true"'
    +' data-weekend-date="'+escHtml(date)+'" data-weekend-station="'+escHtml(CURRENT_CASERNE_ID)+'"'
    +' data-weekend-strong="'+(strong?'1':'0')+'" data-weekend-detail="'+escHtml(detail)+'">'
    +escHtml(strong&&crew?'🚒 CA '+(crew.chief_login?weekendForecastUser(crew.chief_login):'à désigner')
      +' / conducteur '+(crew.driver_login?weekendForecastUser(crew.driver_login):'à désigner')+' · '+state.label
      :'🚒 '+(strong?state.label:'Équipe forte à définir'))+'</span>',detail};
}
function weekendForecastLoad(year,force){
  if(!weekendForecastValidYear(year)||!CU)return;
  if(!WEEKEND_FORECAST_SETTINGS._at){weekendForecastSettingsLoad();return;}
  if(!weekendForecastScope(year))return;
  const station=CURRENT_CASERNE_ID,key=station+':'+year;
  if(WEEKEND_FORECAST_LOADING[key]){
    if(force)WEEKEND_FORECAST_RELOAD[key]=true;
    return;
  }
  if(!force&&WEEKEND_FORECAST[key]
    &&Date.now()-WEEKEND_FORECAST[key].at<60000)return;
  WEEKEND_FORECAST_LOADING[key]=true;
  Promise.all([
    fmpaPlanRequest('agai_weekend_crews?caserne_id=eq.'+encodeURIComponent(station)
      +'&service_date=gte.'+year+'-01-01&service_date=lte.'+year+'-12-31&select=service_date,team_id,chief_login,driver_login,revision,updated_at'),
    fmpaPlanRequest('agai_weekend_requests?caserne_id=eq.'+encodeURIComponent(station)
      +'&service_date=gte.'+year+'-01-01&service_date=lte.'+year+'-12-31&select=id,service_date,role_key,source_login,candidate_login,reason,status,created_at,decided_by&order=created_at.desc')
  ]).then(function(result){
    WEEKEND_FORECAST[key]={crews:result[0],requests:result[1],at:Date.now(),error:''};
  }).catch(function(error){
    WEEKEND_FORECAST[key]={crews:[],requests:[],at:Date.now(),error:String(error?.message||error)};
  }).finally(function(){
    delete WEEKEND_FORECAST_LOADING[key];
    if(WEEKEND_FORECAST_RELOAD[key]){
      delete WEEKEND_FORECAST_RELOAD[key];
      if(CURRENT_CASERNE_ID===station)weekendForecastLoad(year,true);
      else delete WEEKEND_FORECAST[key];
      return;
    }
    // Ne jamais effacer une sélection ou un motif que l'utilisateur est en train de saisir.
    if(CURRENT_CASERNE_ID===station)weekendForecastRefreshViews(year);
  });
}
function weekendForecastDirectLocked(date,wk){
  const hour=astrScheduleForWeek(wk).weekStartHour;
  return Date.now()>=new Date(date+'T'+pad(hour)+':00:00').getTime()-7*86400000;
}
function weekendForecastCanEdit(date,team,wk){
  if(!team||!CU||weekendForecastPast(date))return false;
  const manager=isSuperAdmin()||isAdminModeActive()
    ||equipeCompositionForWeek(team,wk).resp===CU.l;
  return manager&&!weekendForecastDirectLocked(date,wk);
}
function weekendForecastCanDecide(date,team,wk){
  return !weekendForecastPast(date)&&!!team&&!!CU&&(isSuperAdmin()||isAdminModeActive()
    ||equipeCompositionForWeek(team,wk).resp===CU.l);
}
function weekendForecastOptions(logins,selected){
  return '<option value="">— Choisir —</option>'+logins.map(function(login){
    return '<option value="'+escHtml(login)+'"'+(login===selected?' selected':'')+'>'
      +escHtml(weekendForecastUser(login))+'</option>';
  }).join('');
}
function weekendForecastDates(year=WEEKEND_FORECAST_YEAR){
  const dates=[];
  if(!weekendForecastValidYear(year))return dates;
  for(let time=new Date(year,0,1,12);time.getFullYear()===year;time.setDate(time.getDate()+1)){
    if(![0,6].includes(time.getDay()))continue;
    const date=time.getFullYear()+'-'+pad(time.getMonth()+1)+'-'+pad(time.getDate());
    dates.push(date);
  }
  return dates;
}
function weekendForecastApplyFilter(teamId){
  const selected=teamId&&EQUIPES.some(team=>String(team.id)===teamId)?teamId:'';
  WEEKEND_FORECAST_TEAM_FILTER[CURRENT_CASERNE_ID]=selected;
  document.querySelectorAll('#weekend-forecast-panel .annual-weekend-day').forEach(function(node){
    node.style.display=!selected||node.dataset.teamId===selected?'':'none';
  });
}
function weekendForecastPanel(year){
  if(!weekendForecastScope(year))return '';
  const data=WEEKEND_FORECAST[CURRENT_CASERNE_ID+':'+year];
  if(!data)return '<section class="annual-weekend-panel" id="weekend-forecast-panel">Chargement du planning prévisionnel des week-ends…</section>';
  if(data.error)return '<section class="annual-weekend-panel" id="weekend-forecast-panel">'
    +'Planning des week-ends momentanément indisponible. <button onclick="weekendForecastLoad('+year+',true)">Réessayer</button></section>';
  const selectedTeam=WEEKEND_FORECAST_TEAM_FILTER[CURRENT_CASERNE_ID]||'';
  const dates=weekendForecastDates(year);
  const rows=dates.map(function(date){
    const wk=weekendForecastWeek(date),team=weekendForecastTeam(date),crew=weekendForecastCrew(date);
    const readonly=weekendForecastPast(date);
    const state=weekendForecastState(date,crew);
    const members=team?equipeCompositionForWeek(team,wk).membres:[];
    const chiefMembers=members.filter(login=>{
      const user=USERS.find(item=>item.l===login);
      return user&&isChefAgresByGrade(user);
    });
    const editable=weekendForecastCanEdit(date,team,wk);
    const assigned=crew&&(crew.chief_login===CU.l||crew.driver_login===CU.l);
    const requests=data.requests.filter(item=>item.service_date===date);
    const hour=astrScheduleForWeek(wk).weekStartHour;
    const open=team&&date>='2026-12-15'&&new Date(date+'T'+pad(hour)+':00:00')>new Date();
    const candidates=USERS.filter(user=>user.l!==CU.l
      &&user.l!==crew?.chief_login&&user.l!==crew?.driver_login
      &&(crew?.chief_login!==CU.l||isChefAgresByGrade(user)))
      .map(user=>user.l);
    const saveForm=editable?'<div class="annual-weekend-form">'
      +'<label>Chef d’agrès <select id="weekend-chief-'+date+'">'
      +weekendForecastOptions(chiefMembers,crew?.chief_login)+'</select></label>'
      +'<label>Équipier conducteur <select id="weekend-driver-'+date+'">'
      +weekendForecastOptions(members,crew?.driver_login)+'</select></label>'
      +'<button type="button" onclick="weekendForecastSave(\''+date+'\',this)">Enregistrer</button></div>':'';
    const requestForm=!readonly&&assigned&&open&&weekendForecastDirectLocked(date,wk)
      ?'<div class="annual-weekend-form">'
      +'<label>Remplaçant <select id="weekend-candidate-'+date+'">'
      +weekendForecastOptions(candidates,'')+'</select></label>'
      +'<label>Motif <input id="weekend-reason-'+date+'" maxlength="500" placeholder="Motif de la relève"></label>'
      +'<button type="button" onclick="weekendForecastRequest(\''+date+'\')">Demander une relève</button></div>':'';
    const requestList=requests.map(function(req){
      const role=req.role_key==='chief'?'CA':'conducteur';
      const status={candidate_pending:'accord du remplaçant attendu',approval_pending:'validation attendue',
        approved:'validée',declined:'refusée'}[req.status]||req.status;
      const respond=!readonly&&open&&req.status==='candidate_pending'&&req.candidate_login===CU.l
        ?'<button onclick="weekendForecastRespond(\''+req.id+'\',true)">Accepter</button>'
          +'<button onclick="weekendForecastRespond(\''+req.id+'\',false)">Refuser</button>':'';
      const decide=req.status==='approval_pending'&&weekendForecastCanDecide(date,team,wk)
        ?'<button onclick="weekendForecastDecide(\''+req.id+'\',true)">Valider</button>'
          +'<button onclick="weekendForecastDecide(\''+req.id+'\',false)">Refuser</button>':'';
      return '<div class="annual-weekend-request">'+escHtml(role+' : '+weekendForecastUser(req.source_login)
        +' → '+weekendForecastUser(req.candidate_login)+' · '+status)+' '+respond+decide+'</div>';
    }).join('');
    const teamId=String(team?.id||'');
    return '<details class="annual-weekend-day" data-team-id="'+escHtml(teamId)+'"'
      +' data-service-date="'+date+'" data-weekend-station="'+escHtml(CURRENT_CASERNE_ID)+'"'
      +' data-saved-chief="'+escHtml(crew?.chief_login||'')+'" data-saved-driver="'+escHtml(crew?.driver_login||'')+'"'
      +' data-weekend-revision="'+(crew?.revision||0)+'"'
      +(selectedTeam&&selectedTeam!==teamId?' style="display:none"':'')
      +' data-persist-key="weekend-'+date+'"><summary>'
      +escHtml(weekendForecastDateLabel(date)+' · '+(team?.nom||'équipe forte non programmée')+' · '+state.label)
      +'</summary><div>Disponibilité visée : '+pad(hour)+' h–'+pad(hour)+' h le lendemain.</div>'
      +(readonly?'<div>Date passée · consultation uniquement.</div>':'')
      +'<div data-weekend-crew-info'+(crew?'':' hidden')+'>'
      +(crew?'CA : '+escHtml(crew.chief_login?weekendForecastUser(crew.chief_login):'à désigner')
        +' · conducteur : '+escHtml(crew.driver_login?weekendForecastUser(crew.driver_login):'à désigner'):'')+'</div>'
      +saveForm+requestForm+requestList+'</details>';
  });
  const firstHalfCount=dates.filter(date=>date<year+'-07-01').length;
  return '<section class="annual-weekend-panel" id="weekend-forecast-panel">'
    +'<h3>Équipage prévisionnel du week-end · '+escHtml(CC()?.nom||'Caserne')+' · '+year+'</h3>'
    +'<p>Désignez au moins une personne pour chaque samedi et dimanche d’'+escHtml('Astreinte forte').toLowerCase()+'. '
    +'La couverture n’est confirmée que si un chef d’agrès et un conducteur distincts ont déclaré toutes les heures.</p>'
    +'<p>Modification directe jusqu’à J−7. Ensuite, l’agent demande une relève, le remplaçant accepte, '
    +'puis le responsable d’équipe ou un admin valide. Aucun piquet n’est créé automatiquement.</p>'
    +(!EQUIPES.length?'<p><strong>Cette caserne n’a pas encore d’équipes ni de rotation : '
      +'créez-les dans « Équipes » pour pouvoir désigner les agents.</strong></p>':'')
    +'<label class="annual-weekend-filter">Filtrer les week-ends par équipe <select aria-label="Filtrer les week-ends par équipe" '
    +'onchange="weekendForecastApplyFilter(this.value)"><option value="">Toutes les équipes</option>'
    +EQUIPES.map(team=>'<option value="'+escHtml(String(team.id))+'"'
      +(selectedTeam===String(team.id)?' selected':'')+'>'+escHtml(team.nom)+'</option>').join('')
    +'</select></label>'
    +'<div id="weekend-forecast-message" role="status" aria-live="polite"></div>'
    +'<details class="annual-weekend-half" data-persist-key="weekend-first-half" open><summary>Janvier à juin</summary>'
    +'<div class="annual-weekend-list">'+rows.slice(0,firstHalfCount).join('')+'</div></details>'
    +'<details class="annual-weekend-half" data-persist-key="weekend-second-half"><summary>Juillet à décembre</summary>'
    +'<div class="annual-weekend-list">'+rows.slice(firstHalfCount).join('')+'</div></details></section>';
}
async function weekendForecastWrite(name,payload){
  if(WEEKEND_FORECAST_BUSY)return;
  const station=CURRENT_CASERNE_ID;
  const year=payload.p_date?Number(payload.p_date.slice(0,4)):WEEKEND_FORECAST_YEAR;
  const date=payload.p_date||(WEEKEND_FORECAST[station+':'+year]?.requests||[])
    .find(request=>request.id===payload.p_id)?.service_date;
  if(date&&weekendForecastPast(date)){
    showToast('Les dates passées sont consultables uniquement.','warn');return;
  }
  const message=document.getElementById('weekend-forecast-message');
  WEEKEND_FORECAST_BUSY=true;
  if(message)message.textContent='Enregistrement en cours…';
  try{
    await fmpaPlanRequest('rpc/'+name,payload);
    delete WEEKEND_FORECAST[station+':'+year];
    if(CURRENT_CASERNE_ID===station)weekendForecastLoad(year,true);
    if(message)message.textContent='Enregistré.';
  }catch(error){
    const detail=String(error?.message||error);
    if(message)message.textContent=detail.includes('PAST_DATE')?'Date passée : consultation uniquement.'
      :detail.includes('STALE')?'La fiche a changé. Actualisez le planning.'
      :detail.includes('LOCKED')?'Modification directe verrouillée à J−7.'
      :detail.includes('23505')?'Une demande est déjà en cours pour ce poste.'
      :'Action non enregistrée. Vérifiez les droits, la qualification et la date.';
  }finally{WEEKEND_FORECAST_BUSY=false;}
}
function weekendForecastSave(date,button){
  const row=button?.closest('.annual-weekend-day');
  const chief=(row?.querySelector('[id="weekend-chief-'+date+'"]')||document.getElementById('weekend-chief-'+date))?.value;
  const driver=(row?.querySelector('[id="weekend-driver-'+date+'"]')||document.getElementById('weekend-driver-'+date))?.value;
  if((!chief&&!driver)||(chief&&driver&&chief===driver)){
    showToast('Choisissez au moins un agent ; si deux, ils doivent être distincts.','warn');return;
  }
  return weekendForecastWrite('agai_weekend_save_station',{p_station:CURRENT_CASERNE_ID,
    p_date:date,p_chief:chief,p_driver:driver,
    p_expected_revision:row?Number(row.dataset.weekendRevision)||0:weekendForecastCrew(date)?.revision||0});
}
function weekendForecastRequest(date){
  const crew=weekendForecastCrew(date);
  const candidate=document.getElementById('weekend-candidate-'+date)?.value;
  const reason=document.getElementById('weekend-reason-'+date)?.value.trim();
  if(!crew||!candidate||!reason){showToast('Indiquez le remplaçant et le motif.','warn');return;}
  weekendForecastWrite('agai_weekend_request_station',{p_station:CURRENT_CASERNE_ID,p_date:date,
    p_role:crew.chief_login===CU.l?'chief':'driver',p_candidate:candidate,p_reason:reason});
}
function weekendForecastRespond(id,accept){
  weekendForecastWrite('agai_weekend_respond',{p_id:id,p_accept:accept});
}
function weekendForecastDecide(id,approve){
  weekendForecastWrite('agai_weekend_decide',{p_id:id,p_approve:approve});
}
