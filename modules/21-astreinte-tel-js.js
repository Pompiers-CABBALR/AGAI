// === MODULE: astreinte_tel.js ===
// ASTREINTE TÉLÉPHONIQUE — tableau mensuel type Excel
// ══════════════════════════════════════════════════════
const ASTRTEL_JOURS_SEMAINE=['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];
const ASTRTEL_MOIS_NOMS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
let astrTelAnnee=new Date().getFullYear();
let astrTelMois=new Date().getMonth(); // 0-11
let astrTelSub='tableau';

function astrTelGetData(){
  if(!CURRENT_CASERNE_ID||!CASERNE_DATA[CURRENT_CASERNE_ID])return{};
  if(!CASERNE_DATA[CURRENT_CASERNE_ID].astrTelData)CASERNE_DATA[CURRENT_CASERNE_ID].astrTelData={};
  return CASERNE_DATA[CURRENT_CASERNE_ID].astrTelData;
}
function astrTelGetParams(){
  if(!CURRENT_CASERNE_ID||!CASERNE_DATA[CURRENT_CASERNE_ID])return{quota:QUOTA_ASTREINTE_TEL_H};
  if(!CASERNE_DATA[CURRENT_CASERNE_ID].astrTelParams)CASERNE_DATA[CURRENT_CASERNE_ID].astrTelParams={quota:QUOTA_ASTREINTE_TEL_H};
  return CASERNE_DATA[CURRENT_CASERNE_ID].astrTelParams;
}

// Clé de stockage : "login_YYYY_M" → objet {jour: heures} ex: {1:24, 3:12}
function astrTelKey(login,y,m){return login+'_'+y+'_'+m;}
function astrTelDutyMonthHours(login,y,m){
  const hours={};
  astrTelGetDuties().forEach(function(duty){
    if(!duty||duty._deleted||duty._hoursSourceOfTruth!==true||duty.mode!=='person'||duty.login!==login)return;
    (duty._hoursApplied||[]).forEach(function(part){
      if(Number(part.y)!==y||Number(part.m)!==m)return;
      const day=Number(part.d),amount=Number(part.h);
      if(Number.isInteger(day)&&day>=1&&day<=31&&Number.isFinite(amount)&&amount>0)hours[day]=(hours[day]||0)+amount;
    });
  });
  return hours;
}
function astrTelGetMonth(login,y,m){
  if(CURRENT_CASERNE_ID==='EMAJ'&&typeof getChefCorpsAccount==='function'
    &&getChefCorpsAccount()?.l===login&&typeof AGAI_CHIEF_PHONE_HOURS!=='undefined'
    &&AGAI_CHIEF_PHONE_HOURS!==null)
    return AGAI_CHIEF_PHONE_HOURS[astrTelKey(login,y,m)]||{};
  const d=astrTelGetData();
  // La permanence est une fiche distincte de la grille. Si une ancienne
  // configuration écrase la grille, ses heures restent lisibles depuis la fiche.
  // Une cellule saisie manuellement, y compris 0, garde toutefois la priorité.
  return Object.assign(astrTelDutyMonthHours(login,y,m),d[astrTelKey(login,y,m)]||{});
}
function astrTelTotalJour(y,m,day,excludeLogin){
  const logins=new Set(astrTelRosterUsers().map(function(user){return user.l;}));
  astrTelGetDuties().forEach(function(duty){if(duty&&duty.login)logins.add(duty.login);});
  return [...logins].reduce(function(total,login){
    if(login===excludeLogin)return total;
    return total+(parseFloat(astrTelGetMonth(login,y,m)[day])||0);
  },0);
}
function astrTelRosterUsers(){
  const local=(USERS||[]).slice();
  const external=typeof agaiChiefPhoneRoster==='function'
    ?agaiChiefPhoneRoster(CURRENT_CASERNE_ID):[];
  external.forEach(function(user){if(!local.some(function(item){return item.l===user.l;}))local.push(user);});
  return local;
}
function astrTelParseHeures(value){
  if(value===null||value===undefined||String(value).trim()==='')return 0;
  if(typeof value==='number')return Number.isFinite(value)?Math.max(0,value):null;
  const text=String(value).trim();
  const hhmm=text.match(/^(\d{1,4}):(\d{1,2})$/);
  if(hhmm){
    const heures=parseInt(hhmm[1],10),minutes=parseInt(hhmm[2],10);
    if(minutes>59)return null;
    return heures+(minutes/60);
  }
  if(/^\d+(?:[.,]\d+)?$/.test(text))return parseFloat(text.replace(',','.'));
  return null;
}
function astrTelFormatHeures(value){
  const totalMinutes=Math.max(0,Math.round((parseFloat(value)||0)*60));
  const heures=Math.floor(totalMinutes/60),minutes=totalMinutes%60;
  return String(heures).padStart(2,'0')+':'+String(minutes).padStart(2,'0');
}
function astrTelSetHeure(login,y,m,day,val){
  // Vérifier verrouillage
  const today=new Date();
  const todayY=today.getFullYear(),todayM=today.getMonth(),todayD=today.getDate();
  const isMoisPasse=(y<todayY)||(y===todayY&&m<todayM);
  const isMoisSuivant=(y===todayY&&m===todayM-1)||(y===todayY-1&&m===11&&todayM===0);
  const moisVerrouille=isMoisPasse&&!(isMoisSuivant&&todayD<5);
  if(moisVerrouille&&!isSuperAdmin()){showToast('Ce mois est verrouillé — modification impossible','warn');return null;}
  const d=astrTelGetData();
  const k=astrTelKey(login,y,m);
  if(!d[k])d[k]={};
  let h=astrTelParseHeures(val);
  if(h===null){
    showToast('Saisissez les heures au format HH:MM (exemple : 08:30)','warn');
    return parseFloat(d[k][day])||0;
  }
  h=Math.round(h*60)/60;
  if(h<0)h=0;
  const autres=astrTelTotalJour(y,m,day,login);
  const disponible=Math.max(0,Math.round((24-autres)*60)/60);
  if(h>disponible){
    h=disponible;
    showToast('Le total de la journée ne peut pas dépasser 24:00 ('+astrTelFormatHeures(autres)+' déjà attribuées)','warn');
  }
  const previous=parseFloat(astrTelGetMonth(login,y,m)[day])||0;
  if(Math.abs(previous-h)<(1/120))return h;
  if(h>0)d[k][day]=h;
  else if((astrTelDutyMonthHours(login,y,m)[day]||0)>0)d[k][day]=0;
  else delete d[k][day];
  _jbEditLock=Date.now();
  if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function'){
    _rcPendingDirty.add(_rcId(CURRENT_CASERNE_ID,'config','main'));
  }
  if(typeof syncCaserneContext==='function')syncCaserneContext();
  saveData(true);
  return h;
}
let _astrTelInputSaveTimer=0;
let _astrTelPendingInput=null;
function astrTelScheduleSave(el){
  clearTimeout(_astrTelInputSaveTimer);
  _astrTelPendingInput=el;
  _astrTelInputSaveTimer=setTimeout(function(){astrTelCommitInput(el);},650);
}
function astrTelCommitInput(el){
  if(!el)return;
  clearTimeout(_astrTelInputSaveTimer);
  _astrTelInputSaveTimer=0;if(_astrTelPendingInput===el)_astrTelPendingInput=null;
  const y=el.dataset.year===undefined?astrTelAnnee:Number(el.dataset.year);
  const m=el.dataset.month===undefined?astrTelMois:Number(el.dataset.month);
  const h=astrTelSetHeure(el.dataset.login,y,m,parseInt(el.dataset.day,10),el.value);
  if(h===null){el.value=el.defaultValue;return;}
  el.value=h>0?astrTelFormatHeures(h):'';
  el.defaultValue=el.value;
  const cell=el.parentElement;
  if(cell){
    cell.style.background=h>0?'var(--bl)':(cell.dataset.emptyBg||'#fff');
    cell.style.borderColor=h>0?'var(--blu)':(cell.dataset.emptyBorder||'var(--brd)');
    el.style.fontWeight=h>0?'700':'400';
    el.style.color=h>0?'#1e3a5f':'var(--t2)';
  }
  const totalEl=Array.from(document.querySelectorAll('[data-astrtel-total]')).find(function(node){
    return node.dataset.astrtelTotal===el.dataset.login;
  });
  if(totalEl&&y===astrTelAnnee&&m===astrTelMois)totalEl.textContent=astrTelFormatHeures(astrTelTotalMois(el.dataset.login,y,m));
}
function astrTelFinishPendingInput(){
  if(_astrTelPendingInput)astrTelCommitInput(_astrTelPendingInput);
}
function astrTelKnownYears(){
  const years=new Set([new Date().getFullYear(),astrTelAnnee]);
  const add=function(value){const y=Number(value);if(Number.isInteger(y)&&y>=1000&&y<=9999)years.add(y);};
  Object.keys(astrTelGetData()).forEach(function(key){const match=key.match(/_(\d{4})_\d{1,2}$/);if(match)add(match[1]);});
  astrTelGetDuties().forEach(function(duty){
    (duty&&duty._hoursApplied||[]).forEach(function(part){add(part.y);});
    for(const value of [duty&&duty.start,duty&&duty.end])if(value)add(new Date(value).getFullYear());
  });
  if(typeof AGAI_CHIEF_PHONE_HOURS!=='undefined'&&AGAI_CHIEF_PHONE_HOURS)
    Object.keys(AGAI_CHIEF_PHONE_HOURS).forEach(function(key){const match=key.match(/_(\d{4})_\d{1,2}$/);if(match)add(match[1]);});
  return Array.from(years).sort(function(a,b){return a-b;});
}
function astrTelRenderPeriodControls(){
  const input=document.getElementById('astrtel-annee-input');if(input)input.value=String(astrTelAnnee);
  const known=document.getElementById('astrtel-annees-connues');
  if(known)known.innerHTML=astrTelKnownYears().map(function(y){return '<option value="'+y+'"></option>';}).join('');
  const month=document.getElementById('astrtel-mois-label');if(month)month.textContent=ASTRTEL_MOIS_NOMS[astrTelMois]+' '+astrTelAnnee;
  const year=document.getElementById('astrtel-annee-label');if(year)year.textContent=String(astrTelAnnee);
}
function astrTelSetAnnee(value){
  const y=Number(value);
  if(!Number.isInteger(y)||y<1000||y>9999){showToast('Saisissez une année sur quatre chiffres.','warn');astrTelRenderPeriodControls();return;}
  astrTelFinishPendingInput();astrTelAnnee=y;astrTelRenderPeriodControls();
  if(astrTelSub==='recap')astrTelRenderRecap();else astrTelRenderGrid();
}
function astrTelNavAnnee(dir){astrTelSetAnnee(astrTelAnnee+dir);}
function astrTelHighlightRow(el){
  document.querySelectorAll('.astrtel-agent-row.is-active').forEach(function(row){row.classList.remove('is-active');});
  const row=el&&el.classList&&el.classList.contains('astrtel-agent-row')?el:(el&&el.closest?el.closest('.astrtel-agent-row'):null);
  if(row)row.classList.add('is-active');
}
// Total heures d'un agent pour un mois
function astrTelTotalMois(login,y,m){
  return Object.values(astrTelGetMonth(login,y,m)).reduce((s,v)=>s+(parseFloat(v)||0),0);
}
// Total heures d'un agent pour une année
function astrTelTotalAnnee(login,y){
  let t=0;for(let m=0;m<12;m++)t+=astrTelTotalMois(login,y,m);return t;
}
function astrTelGetDuties(caserneId){
  const cid=caserneId||CURRENT_CASERNE_ID;if(!cid)return[];
  initCaserneData(cid);
  if(!Array.isArray(CASERNE_DATA[cid].astrTelDuties))CASERNE_DATA[cid].astrTelDuties=[];
  return CASERNE_DATA[cid].astrTelDuties;
}
function astrTelDutyTime(value){const t=new Date(value||0).getTime();return Number.isFinite(t)?t:0;}
function astrTelActiveDuty(at,caserneId){
  const stamp=at instanceof Date?at.getTime():Number(at)||Date.now();
  return astrTelGetDuties(caserneId).filter(function(duty){
    return duty&&!duty._deleted&&astrTelDutyTime(duty.start)<=stamp&&stamp<astrTelDutyTime(duty.end);
  }).sort(function(a,b){return (Number(b.updatedAt)||astrTelDutyTime(b.start))-(Number(a.updatedAt)||astrTelDutyTime(a.start));})[0]||null;
}
function astrTelDutyUser(duty){
  if(!duty||!duty.login)return null;
  return astrTelRosterUsers().find(function(user){return user&&user.l===duty.login;})
    ||(typeof getChefCorpsAccount==='function'&&getChefCorpsAccount()?.l===duty.login
      ?getChefCorpsAccount():null);
}
function astrTelDutyStation(duty){return duty&&duty.targetCaserneId?CASERNES.find(function(station){return station&&station.id===duty.targetCaserneId;}):null;}
function astrTelDutyDateLabel(value){
  const date=new Date(value);if(!Number.isFinite(date.getTime()))return'—';
  return date.toLocaleString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).replace(',',' à');
}
function astrTelDutyInputValue(value){
  const date=value?new Date(value):new Date();if(!Number.isFinite(date.getTime()))return'';
  return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
}
function astrTelDutyNextEight(value){
  const date=value?new Date(value):new Date(),end=new Date(date);end.setSeconds(0,0);end.setHours(8,0,0,0);
  if(end<=date)end.setDate(end.getDate()+1);
  return end;
}
function astrTelDutyAllocations(duty){
  if(!duty||duty.mode!=='person'||!duty.login)return[];
  const start=astrTelDutyTime(duty.start),end=astrTelDutyTime(duty.end);if(!start||end<=start)return[];
  const allocations=[];let cursor=start,guard=0;
  while(cursor<end&&guard++<370){
    const current=new Date(cursor),next=new Date(current);next.setHours(24,0,0,0);
    const segmentEnd=Math.min(end,next.getTime());
    // La grille attribue les heures d'horloge locale : le changement d'heure
    // ne doit pas transformer le 25/10 en une journée de 25 h attribuées.
    const wallMinutes=(segmentEnd-cursor)/60000+current.getTimezoneOffset()-new Date(segmentEnd).getTimezoneOffset();
    const hours=Math.round(wallMinutes)/60;
    if(hours>0)allocations.push({y:current.getFullYear(),m:current.getMonth(),d:current.getDate(),h:hours});
    cursor=segmentEnd;
  }
  return allocations;
}
function astrTelRemoveDutyHours(duty){
  if(!duty||!duty.login||!Array.isArray(duty._hoursApplied))return;
  const data=astrTelGetData();
  duty._hoursApplied.forEach(function(part){
    const key=astrTelKey(duty.login,part.y,part.m),month=data[key];if(!month)return;
    const next=Math.max(0,Math.round(((Number(month[part.d])||0)-(Number(part.h)||0))*60)/60);
    if(next>0)month[part.d]=next;else delete month[part.d];
  });
  duty._hoursApplied=[];
}
function astrTelApplyDutyHours(duty){
  duty._hoursApplied=[];
  if(duty.mode!=='person'||!duty.login)return true;
  const data=astrTelGetData(),parts=astrTelDutyAllocations(duty);
  for(const part of parts){
    const total=astrTelTotalJour(part.y,part.m,part.d,'')+part.h;
    if(total>24.0001)throw new Error('Le total d’astreinte du '+pad(part.d)+'/'+pad(part.m+1)+'/'+part.y+' dépasserait 24 heures.');
    const key=astrTelKey(duty.login,part.y,part.m);if(!data[key])data[key]={};
    data[key][part.d]=Math.round(((Number(data[key][part.d])||0)+part.h)*60)/60;
    duty._hoursApplied.push(part);
  }
  return true;
}
function astrTelDutyLabel(duty){
  if(!duty)return'Aucune astreinte téléphonique renseignée.';
  if(duty.mode==='forward'){
    const station=astrTelDutyStation(duty);
    return'Appels renvoyés vers '+(station?station.nom:'une autre UT')+' jusqu’au '+astrTelDutyDateLabel(duty.end)+'.';
  }
  const user=astrTelDutyUser(duty),name=user?fullNameAff(user):(duty.login||'Agent non trouvé');
  if(CU&&duty.login===CU.l)return'Vous avez l’astreinte téléphonique jusqu’au '+astrTelDutyDateLabel(duty.end)+'.';
  return'Astreinte téléphonique : '+name+' jusqu’au '+astrTelDutyDateLabel(duty.end)+'.';
}
function astrTelDutyModeChanged(){
  const mode=document.getElementById('astrtel-duty-mode')?.value||'person';
  const person=document.getElementById('astrtel-duty-person-wrap'),forward=document.getElementById('astrtel-duty-forward-wrap');
  if(person)person.style.display=mode==='person'?'':'none';
  if(forward)forward.style.display=mode==='forward'?'':'none';
}
function astrTelResetDutyForm(){
  const id=document.getElementById('astrtel-duty-id'),start=document.getElementById('astrtel-duty-start'),end=document.getElementById('astrtel-duty-end'),mode=document.getElementById('astrtel-duty-mode');
  if(id)id.value='';if(mode)mode.value='person';if(start)start.value=astrTelDutyInputValue(new Date());if(end)end.value=astrTelDutyInputValue(astrTelDutyNextEight(new Date()));
  astrTelDutyModeChanged();
  const save=document.getElementById('astrtel-duty-save');if(save)save.textContent='💾 Enregistrer';
}
function astrTelEditDuty(id){
  if(!hasAdministrativeAccount())return;
  const duty=astrTelGetDuties().find(function(item){return item&&item.id===id;});if(!duty)return;
  document.getElementById('astrtel-duty-id').value=duty.id;
  document.getElementById('astrtel-duty-mode').value=duty.mode||'person';
  document.getElementById('astrtel-duty-login').value=duty.login||'';
  document.getElementById('astrtel-duty-target').value=duty.targetCaserneId||'';
  document.getElementById('astrtel-duty-start').value=astrTelDutyInputValue(duty.start);
  document.getElementById('astrtel-duty-end').value=astrTelDutyInputValue(duty.end);
  document.getElementById('astrtel-duty-save').textContent='💾 Mettre à jour';
  astrTelDutyModeChanged();
  document.getElementById('astrtel-duty-admin')?.scrollIntoView({behavior:'smooth',block:'start'});
}
function astrTelTemporaryReliefSource(overlaps,id,startMs,endMs){
  if(id||overlaps.length!==1)return null;
  const source=overlaps[0];
  return astrTelDutyTime(source.start)<startMs&&endMs<astrTelDutyTime(source.end)?source:null;
}
function astrTelDutyOwnerName(duty){
  if(!duty)return'—';
  if(duty.mode==='forward'){
    const station=astrTelDutyStation(duty);
    return'Renvoi vers '+(station?station.nom:'une autre UT');
  }
  const user=astrTelDutyUser(duty);
  return user?fullNameAff(user):(duty.login||'Agent non trouvé');
}
function astrTelLastContinuationEnd(duty,list){
  let current=duty;const seen=new Set();
  while(current&&!seen.has(current.id)){
    seen.add(current.id);
    const next=list.find(function(item){return item&&!item._deleted&&item._splitFrom===current.id&&!seen.has(item.id);});
    if(!next)break;
    current=next;
  }
  return current&&current.end;
}
function astrTelReliefHistory(duty,list){
  if(!duty)return null;
  const saved=duty._relief;
  if(saved&&saved.original){
    return{original:saved.original,plannedEnd:saved.original.end,changedBy:saved.changedBy||duty.createdBy||''};
  }
  // Les relèves enregistrées avant le marquage explicite sont reconnaissables
  // par les deux morceaux de la permanence initiale et leurs bornes jointives.
  const matches=list.filter(function(resumed){
    if(!resumed||resumed._deleted||!resumed._splitFrom||astrTelDutyTime(resumed.start)!==astrTelDutyTime(duty.end))return false;
    const source=list.find(function(item){return item&&item.id===resumed._splitFrom;});
    return source&&!source._deleted&&astrTelDutyTime(source.end)===astrTelDutyTime(duty.start)
      &&source.mode===resumed.mode&&source.login===resumed.login&&source.targetCaserneId===resumed.targetCaserneId;
  });
  if(matches.length!==1)return null;
  const resumed=matches[0],source=list.find(function(item){return item&&item.id===resumed._splitFrom;});
  return{original:{mode:source.mode,login:source.login,targetCaserneId:source.targetCaserneId,start:source.start},
    plannedEnd:astrTelLastContinuationEnd(resumed,list),changedBy:duty.createdBy||duty.updatedBy||''};
}
async function astrTelSaveDuty(){
  if(!hasAdministrativeAccount()){showToast('Gestion réservée aux administrateurs.','warn');return;}
  const list=astrTelGetDuties(),id=document.getElementById('astrtel-duty-id').value||'',mode=document.getElementById('astrtel-duty-mode').value;
  const startValue=document.getElementById('astrtel-duty-start').value,endValue=document.getElementById('astrtel-duty-end').value;
  const start=new Date(startValue),end=new Date(endValue),startMs=start.getTime(),endMs=end.getTime();
  if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs){showToast('La date de fin doit être postérieure à la date de début.','warn');return;}
  const login=mode==='person'?document.getElementById('astrtel-duty-login').value:'',targetCaserneId=mode==='forward'?document.getElementById('astrtel-duty-target').value:'';
  if(mode==='person'&&!login){showToast('Sélectionnez la personne qui possède le portable.','warn');return;}
  if(mode==='person'&&!astrTelRosterUsers().some(function(user){return user.l===login;})
    &&!(id&&astrTelGetDuties().some(function(duty){return duty.id===id&&duty.login===login;}))){
    showToast('Cette personne n’est pas habilitée pour cette caserne.','warn');return;
  }
  if(mode==='forward'&&!targetCaserneId){showToast('Sélectionnez l’UT qui reçoit le renvoi.','warn');return;}
  const existing=id?list.find(function(item){return item&&item.id===id;}):null;
  const chief=typeof getChefCorpsAccount==='function'?getChefCorpsAccount():null;
  if(mode==='person'&&chief&&login===chief.l&&!(existing&&existing.login===login)){
    const saveButton=document.getElementById('astrtel-duty-save');
    if(saveButton)saveButton.disabled=true;
    try{
      await agaiChiefPhoneGrantsLoad(true);
      if(!agaiChiefPhoneEligible(CURRENT_CASERNE_ID,login)){
        showToast('Habilitation téléphonique du chef de corps absente ou indisponible.','warn');return;
      }
    }finally{if(saveButton)saveButton.disabled=false;}
    if(document.getElementById('astrtel-duty-id').value!==id
      ||document.getElementById('astrtel-duty-login').value!==login
      ||document.getElementById('astrtel-duty-start').value!==startValue
      ||document.getElementById('astrtel-duty-end').value!==endValue){
      showToast('Le formulaire a changé pendant le contrôle. Vérifiez-le avant d’enregistrer.','warn');return;
    }
  }
  const overlaps=list.filter(function(item){return item&&!item._deleted&&item.id!==id&&astrTelDutyTime(item.start)<endMs&&startMs<astrTelDutyTime(item.end);});
  const reliefSource=astrTelTemporaryReliefSource(overlaps,id,startMs,endMs);
  const replaceNow=!id&&Math.abs(startMs-Date.now())<=10*60*1000;
  const shorten=replaceNow&&!reliefSource?overlaps.filter(function(item){return astrTelDutyTime(item.start)<startMs&&startMs<astrTelDutyTime(item.end);}):[];
  const blocking=overlaps.filter(function(item){return item!==reliefSource&&!shorten.includes(item);});
  if(blocking.length){showToast('Cette période chevauche une permanence déjà enregistrée. Modifiez d’abord la période existante.','warn');return;}
  const dataSnapshot=JSON.stringify(astrTelGetData()),listSnapshot=JSON.stringify(list);
  const commit=function(){
    if(!hasAdministrativeAccount()){showToast('Gestion réservée aux administrateurs.','warn');return;}
    if(JSON.stringify(astrTelGetDuties())!==listSnapshot||JSON.stringify(astrTelGetData())!==dataSnapshot){
      showToast('Les permanences ont changé. Vérifiez les horaires avant de recommencer.','warn');return;
    }
    if(reliefSource&&(document.getElementById('astrtel-duty-id').value!==id||document.getElementById('astrtel-duty-mode').value!==mode||document.getElementById('astrtel-duty-start').value!==startValue||document.getElementById('astrtel-duty-end').value!==endValue||document.getElementById('astrtel-duty-login').value!==login||document.getElementById('astrtel-duty-target').value!==targetCaserneId)){
      showToast('Le formulaire a changé. Vérifiez les horaires avant de recommencer.','warn');return;
    }
    try{
      let reliefAudit=null;
      if(existing)astrTelRemoveDutyHours(existing);
      shorten.forEach(function(item){astrTelRemoveDutyHours(item);item.end=start.toISOString();item.updatedAt=Date.now();item.updatedBy=CU.l;astrTelApplyDutyHours(item);});
      if(reliefSource){
        const original={mode:reliefSource.mode,login:reliefSource.login,targetCaserneId:reliefSource.targetCaserneId,start:reliefSource.start,end:reliefSource.end};
        const originalEnd=reliefSource.end,changedAt=Date.now();
        astrTelRemoveDutyHours(reliefSource);
        reliefSource.end=start.toISOString();reliefSource.updatedAt=changedAt;reliefSource.updatedBy=CU.l;
        astrTelApplyDutyHours(reliefSource);reliefSource._hoursSourceOfTruth=true;
        const resumed=Object.assign({},reliefSource,{
          id:'ASTTEL_'+changedAt+'_'+Math.random().toString(36).slice(2,8),
          start:end.toISOString(),end:originalEnd,createdAt:changedAt,createdBy:CU.l,
          updatedAt:changedAt,updatedBy:CU.l,_splitFrom:reliefSource.id,_hoursApplied:[]
        });
        // Une reprise prolonge la période, mais ne constitue pas une seconde relève.
        delete resumed._relief;
        astrTelApplyDutyHours(resumed);resumed._hoursSourceOfTruth=true;list.push(resumed);
        reliefAudit={sourceId:reliefSource.id,resumedId:resumed.id,original:original,changedAt:changedAt,changedBy:CU.l};
      }
      const duty=existing||{id:'ASTTEL_'+Date.now()+'_'+Math.random().toString(36).slice(2,8),createdAt:Date.now(),createdBy:CU.l};
      duty.mode=mode;duty.login=login;duty.targetCaserneId=targetCaserneId;duty.start=start.toISOString();duty.end=end.toISOString();duty.updatedAt=Date.now();duty.updatedBy=CU.l;
      astrTelApplyDutyHours(duty);
      duty._hoursSourceOfTruth=true;
      if(reliefAudit)duty._relief=reliefAudit;
      if(!existing)list.push(duty);
    }catch(error){
      CD().astrTelData=JSON.parse(dataSnapshot);CD().astrTelDuties=JSON.parse(listSnapshot);
      showToast(error.message||'Enregistrement impossible.','warn');return;
    }
    _jbEditLock=Date.now();
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function')_rcPendingDirty.add(_rcId(CURRENT_CASERNE_ID,'config','main'));
    saveData(true);astrTelResetDutyForm();astrTelRenderDutyAdmin();astrTelRenderGrid();rAccueil();
    showToast(reliefSource?'Remplacement temporaire enregistré ; la permanence initiale reprend ensuite ✓':shorten.length?'Ancienne permanence arrêtée et nouvelle astreinte enregistrée ✓':'Astreinte téléphonique enregistrée ✓','success');
  };
  if(reliefSource){
    const newUser=mode==='person'?astrTelRosterUsers().find(function(user){return user&&user.l===login;}):null;
    const newDutyLabel=mode==='person'?(newUser?fullNameAff(newUser):login):'Renvoi vers une autre UT';
    confirmModal('Confirmer ce remplacement temporaire ?<br>La permanence actuelle sera conservée jusqu’au '+escHtml(astrTelDutyDateLabel(start))+' ; '+escHtml(newDutyLabel)+' assurera la relève jusqu’au '+escHtml(astrTelDutyDateLabel(end))+' ; la permanence initiale reprendra ensuite jusqu’au '+escHtml(astrTelDutyDateLabel(reliefSource.end))+'.',commit);
    return;
  }
  commit();
}
function astrTelDeleteDuty(id){
  if(!hasAdministrativeAccount())return;
  const list=astrTelGetDuties();if(!list.some(function(item){return item&&item.id===id;}))return;
  confirmModal('Supprimer cette période d’astreinte téléphonique ? Les heures créées automatiquement seront retirées.',function(){
    const currentIndex=list.findIndex(function(item){return item&&item.id===id;});if(currentIndex<0)return;
    const duty=list[currentIndex];astrTelRemoveDutyHours(duty);list.splice(currentIndex,1);
    if(typeof _rcMarkDeleted==='function')_rcMarkDeleted(CURRENT_CASERNE_ID,'astrTelDuty',[id]);
    _jbEditLock=Date.now();saveData(true);astrTelRenderDutyAdmin();astrTelRenderGrid();rAccueil();showToast('Période supprimée ✓','success');
  });
}
function astrTelRenderDutyAdmin(){
  const el=document.getElementById('astrtel-duty-admin');if(!el)return;
  const active=astrTelActiveDuty(new Date()),canManage=hasAdministrativeAccount();
  const activeText=astrTelDutyLabel(active),activeColor=active?(active.mode==='forward'?'#7C3AED':'#047857'):'#9A3412';
  const users=astrTelRosterUsers().sort(function(a,b){return fullNameAff(a).localeCompare(fullNameAff(b),'fr');});
  const stations=sortedCasernesForDisplay(OP_CASERNES().filter(function(station){return station.id!==CURRENT_CASERNE_ID;}));
  const periods=astrTelGetDuties().filter(function(duty){return duty&&!duty._deleted;}).slice().sort(function(a,b){return astrTelDutyTime(b.start)-astrTelDutyTime(a.start);});
  const reliefCount=periods.filter(function(duty){return!!astrTelReliefHistory(duty,periods);}).length;
  let html='<div class="panel" style="border-left:4px solid '+activeColor+';"><div class="panel-title" style="margin-bottom:6px;">📞 Portable d’astreinte</div>'
    +'<div style="font-size:13px;font-weight:700;color:'+activeColor+';margin-bottom:'+(canManage?'12':'0')+';">'+escHtml(activeText)+'</div>';
  if(canManage){
    html+='<div style="background:var(--bg);border-radius:10px;padding:10px;margin-bottom:10px;">'
      +'<input type="hidden" id="astrtel-duty-id" value="">'
      +'<div style="display:grid;grid-template-columns:repeat(2,minmax(180px,1fr));gap:8px;">'
      +'<div class="fg" style="margin:0;"><div class="fgl">GESTION *</div><select class="fi" id="astrtel-duty-mode" onchange="astrTelDutyModeChanged()"><option value="person">Personnel de la caserne</option><option value="forward">Renvoi vers une autre UT</option></select></div>'
      +'<div class="fg" id="astrtel-duty-person-wrap" style="margin:0;"><div class="fgl">PERSONNE *</div><select class="fi" id="astrtel-duty-login"><option value="">— Sélectionner —</option>'+users.map(function(user){return'<option value="'+escHtml(user.l)+'">'+escHtml(fullNameAff(user))+(user._externalChiefPhone?' · État-Major':'')+'</option>';}).join('')+'</select></div>'
      +'<div class="fg" id="astrtel-duty-forward-wrap" style="margin:0;display:none;"><div class="fgl">UT DE RENVOI *</div><select class="fi" id="astrtel-duty-target"><option value="">— Sélectionner —</option>'+stations.map(function(station){return'<option value="'+escHtml(station.id)+'">'+escHtml(station.nom)+'</option>';}).join('')+'</select></div>'
      +'<div class="fg" style="margin:0;"><div class="fgl">DÉBUT *</div><input class="fi" type="datetime-local" id="astrtel-duty-start"></div>'
      +'<div class="fg" style="margin:0;"><div class="fgl">FIN *</div><input class="fi" type="datetime-local" id="astrtel-duty-end"></div></div>'
      +'<div class="brow" style="margin-top:8px;"><button class="btn pr" id="astrtel-duty-save" onclick="astrTelSaveDuty()">💾 Enregistrer</button><button class="btn" onclick="astrTelResetDutyForm()">Effacer</button></div></div>';
    if(periods.length){
      html+='<details><summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--t2);">Historique et périodes prévues ('+periods.length+')'+(reliefCount?' · '+reliefCount+' relève'+(reliefCount>1?'s':''):'')+'</summary><div style="margin-top:7px;display:flex;flex-direction:column;gap:5px;">'
        +periods.map(function(duty){
          const relief=astrTelReliefHistory(duty,periods);
          const title=relief?'🔁 Relève : '+astrTelDutyOwnerName(relief.original)+' → '+astrTelDutyOwnerName(duty):astrTelDutyLabel(duty).replace(/ jusqu’au .*/,''),
            planned=relief?'<span style="flex-basis:100%;color:var(--t2);">Planification initiale : '+escHtml(astrTelDutyOwnerName(relief.original))+' · '+escHtml(astrTelDutyDateLabel(relief.original.start))+' → '+escHtml(astrTelDutyDateLabel(relief.plannedEnd))+' ; reprise après la relève.</span>':'';
          return'<div style="display:flex;align-items:center;gap:7px;padding:7px 8px;border:1px solid var(--brd);border-radius:8px;font-size:11px;flex-wrap:wrap;"><span style="font-weight:700;">'+escHtml(title)+'</span><span style="color:var(--t2);">'+escHtml(astrTelDutyDateLabel(duty.start))+' → '+escHtml(astrTelDutyDateLabel(duty.end))+'</span><span style="margin-left:auto;color:var(--t3);">'+escHtml(relief?relief.changedBy:(duty.updatedBy||''))+'</span>'+planned+'<button class="btn sm" onclick="astrTelEditDuty(\''+duty.id+'\')">✏️</button><button class="btn sm danger" onclick="astrTelDeleteDuty(\''+duty.id+'\')">✕</button></div>';
        }).join('')+'</div></details>';
    }
  }
  el.innerHTML=html+'</div>';
  if(canManage)astrTelResetDutyForm();
}
// Nb de jours dans un mois
function astrTelNbJours(y,m){return new Date(y,m+1,0).getDate();}

function rAstrTel(){
  if(typeof agaiChiefPhoneGrantsLoad==='function'&&hasAdministrativeAccount())agaiChiefPhoneGrantsLoad();
  if(!isAstreinteTelephoneDesktopAllowed()){
    const blocked=document.getElementById('astr-tel');
    if(blocked)blocked.innerHTML='<div style="text-align:center;padding:30px;color:#9A3412;background:#FFF7ED;border:1px solid #FDBA74;border-radius:10px;font-size:13px;">&#x1F4BB; Astreinte téléphonique disponible uniquement sur un ordinateur.</div>';
    return;
  }
  if(!isChefOuAdjoint()){
    const el=document.getElementById('astr-tel');
    if(el)el.innerHTML='<div style="text-align:center;padding:30px;color:var(--t2);font-size:13px;">🔒 Accès réservé au Chef de centre et à l\'Adjoint au chef de centre.</div>';
    return;
  }
  astrTelRenderPeriodControls();
  const p=astrTelGetParams();
  const qi=document.getElementById('astrtel-quota-input');
  if(qi)qi.value=p.quota||QUOTA_ASTREINTE_TEL_H;
  astrTelRenderDutyAdmin();
  astrTelShowSub(astrTelSub, document.getElementById('astrtel-btn-'+astrTelSub));
}

function astrTelShowSub(sub,btn){
  astrTelFinishPendingInput();
  astrTelSub=sub;
  ['tableau','recap'].forEach(s=>{
    const el=document.getElementById('astrtel-sub-'+s);
    if(el)el.style.display=s===sub?'':'none';
  });
  document.querySelectorAll('[id^="astrtel-btn-"]').forEach(b=>b.classList.remove('pr'));
  if(btn)btn.classList.add('pr');
  const nav=document.getElementById('astrtel-nav');
  if(nav)nav.style.display=sub==='tableau'?'flex':'none';
  astrTelRenderPeriodControls();
  if(sub==='tableau')astrTelRenderGrid();
  else if(sub==='recap')astrTelRenderRecap();
}

function astrTelNavMois(dir){
  const date=new Date(astrTelAnnee,astrTelMois+dir,1),y=date.getFullYear();
  if(y<1000||y>9999)return;
  astrTelFinishPendingInput();astrTelMois=date.getMonth();astrTelAnnee=y;
  astrTelRenderPeriodControls();
  astrTelRenderGrid();
}

function astrTelNavKey(e, el, agentIdx, day, nbJours, nbAgents){
  // Navigation : flèches + Tab + Entrée
  let nextAgent=agentIdx, nextDay=day;
  if(e.key==='ArrowRight'||e.key==='Tab'&&!e.shiftKey){
    if(day<nbJours){nextDay=day+1;}
    else{nextDay=1;nextAgent=(agentIdx+1)%nbAgents;}
    e.preventDefault();
  } else if(e.key==='ArrowLeft'||e.key==='Tab'&&e.shiftKey){
    if(day>1){nextDay=day-1;}
    else{nextDay=nbJours;nextAgent=(agentIdx-1+nbAgents)%nbAgents;}
    e.preventDefault();
  } else if(e.key==='ArrowDown'||e.key==='Enter'){
    nextAgent=(agentIdx+1)%nbAgents;
    e.preventDefault();
  } else if(e.key==='ArrowUp'){
    nextAgent=(agentIdx-1+nbAgents)%nbAgents;
    e.preventDefault();
  } else {
    return; // laisser les autres touches (chiffres, etc.)
  }
  // Sauvegarder sans reconstruire toute la grille, pour conserver le focus.
  astrTelCommitInput(el);
  // Trouver et focuser le prochain input
  const next=document.querySelector(`input[data-agent="${nextAgent}"][data-day="${nextDay}"]`);
  if(next){
    window.requestAnimationFrame(function(){
      next.focus({preventScroll:true});
      next.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'});
      next.select();
    });
  }
}

function astrTelRenderGrid(){
  const grid=document.getElementById('astrtel-grid');
  if(!grid)return;
  const y=astrTelAnnee,m=astrTelMois;
  const nbJ=astrTelNbJours(y,m);
  const agents=astrTelRosterUsers().sort((a,b)=>a.nom.localeCompare(b.nom,'fr')||a.prenom.localeCompare(b.prenom,'fr'));
  const today=new Date();
  const todayY=today.getFullYear(),todayM=today.getMonth(),todayD=today.getDate();
  const joursFeries=getJoursFeries(y);

  // Calcul du verrouillage :
  // - Mois en cours ou futur → éditable
  // - Mois passé ET on est encore avant le 5 du mois suivant → éditable (délai de saisie)
  // - Mois passé ET on est le 5 ou après → verrouillé
  const isMoisPasse=(y<todayY)||(y===todayY&&m<todayM);
  const isMoisSuivant=(y===todayY&&m===todayM-1)||(y===todayY-1&&m===11&&todayM===0);
  const graceEnd5 = isMoisSuivant && todayD < 5; // encore dans les 5 premiers jours
  const moisVerrouille = isMoisPasse && !graceEnd5;
  // Superadmin peut toujours modifier
  const canEdit=(isChefOuAdjoint()||isAdminModeActive())&&(!moisVerrouille||isSuperAdmin());
  // Seules les largeurs minimales sont calculées ici. Les colonnes libres
  // suivent ensuite la largeur du panneau, même après un redimensionnement.
  const desktopMinWidth=160+50+nbJ*36+(nbJ+1);
  const touchMinWidth=118+54+nbJ*48+(nbJ+1);
  grid.style.setProperty('--astrtel-days',nbJ);
  grid.style.setProperty('--astrtel-desktop-min-width',desktopMinWidth+'px');
  grid.style.setProperty('--astrtel-touch-min-width',touchMinWidth+'px');

  // En-tête jours
  let hdr='<div class="astrtel-header-row" style="font-size:10px;font-weight:700;color:var(--t2);margin-bottom:2px;align-items:end;">';
  hdr+='<div class="astrtel-sticky-agent" style="padding:2px 4px;">Agent</div><div class="astrtel-sticky-total" style="text-align:center;padding:2px;">Total</div>';
  for(let d=1;d<=nbJ;d++){
    const dow=new Date(y,m,d).getDay();
    const isWE=dow===0||dow===6;
    const iso=y+'-'+pad(m+1)+'-'+pad(d);
    const isFerie=joursFeries.has(iso);
    const isToday=y===todayY&&m===todayM&&d===todayD;
    hdr+=`<div${isFerie?' title="Jour férié"':''} style="text-align:center;padding:1px 0;border-radius:3px;${isFerie?'color:#7E22CE;background:#F3E8FF;':isWE?'color:var(--red);':''}${isToday?'font-weight:900;text-decoration:underline;':''}">${d}<br><span style="font-weight:400;">${ASTRTEL_JOURS_SEMAINE[dow][0]}</span></div>`;
  }
  hdr+='</div>';
  const legend='<div style="display:flex;justify-content:flex-end;gap:12px;margin:0 2px 7px;font-size:10px;color:var(--t2);">'
    +'<span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#fdf0f0;border:1px solid #F5C2C2;vertical-align:-1px;margin-right:4px;"></i>Week-end</span>'
    +'<span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#F3E8FF;border:1px solid #C084FC;vertical-align:-1px;margin-right:4px;"></i>Jour férié</span>'
    +'</div>';

  // Bandeau verrouillage
  let lockBanner='';
  if(moisVerrouille){
    lockBanner=`<div style="background:#FEF9C3;border:1px solid #D4A017;border-radius:8px;padding:8px 12px;margin-bottom:8px;font-size:12px;color:#854F0B;">
      🔒 Ce mois est verrouillé — la saisie n'est possible que jusqu'au 5 du mois suivant.${isSuperAdmin()?' (Superadmin : modification autorisée)':''}
    </div>`;
  } else if(isMoisPasse&&!moisVerrouille){
    lockBanner=`<div style="background:#EAF3DE;border:1px solid #3B6D11;border-radius:8px;padding:8px 12px;margin-bottom:8px;font-size:12px;color:#3B6D11;">
      ✏️ Saisie possible jusqu'au 5 du mois en cours inclus.
    </div>`;
  }

  // Lignes agents
  let rows='';
  agents.forEach(u=>{
    const moisData=astrTelGetMonth(u.l,y,m);
    const total=astrTelTotalMois(u.l,y,m);
    const totalAn=astrTelTotalAnnee(u.l,y);
    const quota=astrTelGetParams().quota||QUOTA_ASTREINTE_TEL_H;
    const overQuota=totalAn>quota;
    rows+='<div class="astrtel-agent-row" onclick="astrTelHighlightRow(this)" style="margin-bottom:1px;align-items:stretch;">';
    rows+=`<div class="astrtel-sticky-agent" style="font-size:11px;padding:2px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${u.nom} ${u.prenom}">${u.nom} ${u.prenom}</div>`;
    rows+=`<div class="astrtel-sticky-total" data-astrtel-total="${u.l}" style="text-align:center;font-size:11px;font-weight:700;color:${overQuota?'#E24B4A':'var(--t)'};" title="Total annuel : ${astrTelFormatHeures(totalAn)}">${astrTelFormatHeures(total)}</div>`;
    for(let d=1;d<=nbJ;d++){
      const h=moisData[d]||0;
      const dow=new Date(y,m,d).getDay();
      const isWE=dow===0||dow===6;
      const iso=y+'-'+pad(m+1)+'-'+pad(d);
      const isFerie=joursFeries.has(iso);
      const bg=h>0?'var(--bl)':isFerie?'#F3E8FF':isWE?'#fdf0f0':'#fff';
      const borderColor=h>0?'var(--blu)':isFerie?'#C084FC':'var(--brd)';
      const color=h>0?'#1e3a5f':'var(--t2)';
      if(canEdit){
        rows+=`<div${isFerie?' title="Jour férié"':''} data-empty-bg="${isFerie?'#F3E8FF':isWE?'#fdf0f0':'#fff'}" data-empty-border="${isFerie?'#C084FC':'var(--brd)'}" style="background:${bg};border:1px solid ${borderColor};border-radius:3px;">
          <input type="text" inputmode="numeric" pattern="[0-9:]*" maxlength="5" value="${h?astrTelFormatHeures(h):''}"
            data-login="${u.l}" data-year="${y}" data-month="${m}" data-day="${d}" data-agent="${agents.indexOf(u)}"
            oninput="astrTelScheduleSave(this)"
            onchange="astrTelCommitInput(this)"
            onblur="astrTelCommitInput(this)"
            onfocus="astrTelHighlightRow(this);this.select();"
            onkeydown="astrTelNavKey(event,this,${agents.indexOf(u)},${d},${nbJ},${agents.length})"
            aria-label="${u.nom} ${u.prenom}, ${d} ${ASTRTEL_MOIS_NOMS[m]} : nombre d'heures"
            style="width:100%;border:none;background:transparent;text-align:center;font-size:10px;font-weight:${h>0?'700':'400'};color:${color};padding:3px 1px;outline:none;">
        </div>`;
      } else {
        rows+=`<div${isFerie?' title="Jour férié"':''} style="background:${bg};border:1px solid ${borderColor};border-radius:3px;text-align:center;font-size:10px;font-weight:${h>0?'700':'400'};color:${color};padding:4px 1px;">${h>0?astrTelFormatHeures(h):''}</div>`;
      }
    }
    rows+='</div>';
  });

  if(!agents.length)rows='<div style="text-align:center;padding:20px;color:var(--t2);font-size:13px;">Aucun agent disponible.</div>';
  grid.innerHTML=lockBanner+legend+hdr+rows;
}

function astrTelRenderRecap(){
  const el=document.getElementById('astrtel-recap-body');
  if(!el)return;
  const y=astrTelAnnee;
  const quota=astrTelGetParams().quota||QUOTA_ASTREINTE_TEL_H;
  const agents=astrTelRosterUsers().sort((a,b)=>a.nom.localeCompare(b.nom,'fr')||a.prenom.localeCompare(b.prenom,'fr'));
  if(!agents.length){el.innerHTML='<div style="text-align:center;padding:20px;color:var(--t2);">Aucun agent.</div>';return;}

  // En-tête quota
  let html=`<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;padding:10px;background:var(--bg);border-radius:8px;">
    <div style="font-size:13px;">Quota annuel : <strong>${astrTelFormatHeures(quota)}</strong></div>
    <div style="font-size:11px;color:var(--t2);">1 jour = 24:00 · ${Math.round(quota/24)} jours max</div>
  </div>`;

  // Tableau récap
  html+='<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">';
  html+='<thead><tr style="background:#f5f5f7;"><th style="padding:6px 8px;text-align:left;">Agent</th>';
  ASTRTEL_MOIS_NOMS.forEach(n=>html+=`<th style="padding:4px 6px;text-align:center;">${n.slice(0,3)}</th>`);
  html+='<th style="padding:6px 8px;text-align:center;">Total</th><th style="padding:6px 8px;text-align:center;">Restant</th><th style="padding:6px;min-width:80px;">Quota</th></tr></thead><tbody>';

  agents.forEach((u,i)=>{
    const bg=i%2===0?'#fff':'#fafafa';
    const totalAn=astrTelTotalAnnee(u.l,y);
    const restant=Math.max(0,quota-totalAn);
    const pct=Math.min(100,Math.round(totalAn/quota*100));
    const overQuota=totalAn>quota;
    html+=`<tr style="background:${bg};border-bottom:1px solid var(--brd);">`;
    html+=`<td style="padding:5px 8px;white-space:nowrap;">${u.nom} ${u.prenom}</td>`;
    for(let m=0;m<12;m++){
      const t=astrTelTotalMois(u.l,y,m);
      html+=`<td style="padding:4px 6px;text-align:center;color:${t>0?'var(--blu)':'var(--t3)'};">${t>0?astrTelFormatHeures(t):'-'}</td>`;
    }
    html+=`<td style="padding:5px 8px;text-align:center;font-weight:700;color:${overQuota?'#E24B4A':'var(--t)'};">${astrTelFormatHeures(totalAn)}</td>`;
    html+=`<td style="padding:5px 8px;text-align:center;color:var(--t2);">${astrTelFormatHeures(restant)}</td>`;
    html+=`<td style="padding:5px 8px;"><div style="background:#eee;border-radius:4px;height:8px;overflow:hidden;"><div style="width:${pct}%;background:${overQuota?'#E24B4A':'var(--blu)'};height:100%;border-radius:4px;transition:width .3s;"></div></div><div style="font-size:9px;text-align:center;color:var(--t2);margin-top:1px;">${pct}%</div></td>`;
    html+='</tr>';
  });
  html+='</tbody></table></div>';
  el.innerHTML=html;
}

function astrTelSaveParams(){
  const val=parseInt(document.getElementById('astrtel-quota-input').value)||QUOTA_ASTREINTE_TEL_H;
  // Appliquer à toutes les casernes
  if(CASERNES){
    CASERNES.forEach(cas=>{
      if(!CASERNE_DATA[cas.id])CASERNE_DATA[cas.id]={};
      if(!CASERNE_DATA[cas.id].astrTelParams)CASERNE_DATA[cas.id].astrTelParams={};
      CASERNE_DATA[cas.id].astrTelParams.quota=val;
    });
  }
  if(typeof syncCaserneContext==='function')syncCaserneContext();
  saveData(true);
  showToast('Quota astreinte téléphonique mis à jour : '+val+'h ✓','success');
  cM();
}

function showAstrTelParams(){
  // Lire quota actuel (depuis la 1ère caserne dispo ou valeur globale)
  let currentQuota=QUOTA_ASTREINTE_TEL_H;
  if(CASERNES&&CASERNES.length){
    const cd=CASERNE_DATA[CASERNES[0].id];
    if(cd&&cd.astrTelParams&&cd.astrTelParams.quota)currentQuota=cd.astrTelParams.quota;
  }
  document.getElementById('mt').textContent='📞 Paramètres astreinte téléphonique';
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML=`<div>
    <div class="fg">
      <div class="fgl">Nombre d'heures maximum annuel par agent</div>
      <input class="fi" type="number" id="astrtel-quota-input" style="max-width:140px;" min="0" step="24" value="${currentQuota}"/>
      <div style="font-size:11px;color:var(--t2);margin-top:4px;">Par défaut : 3 024 heures (18 semaines × 7 jours × 24h)</div>
    </div>
    <div class="fg">
      <div class="fgl">Ce quota s'applique à toutes les casernes.</div>
    </div>
    <div class="brow">
      <button class="btn pr" onclick="astrTelSaveParams()">💾 Enregistrer</button>
      <button class="btn" onclick="cM()">Annuler</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}

