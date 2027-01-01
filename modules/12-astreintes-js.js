// === MODULE: astreintes.js ===
// ══════════════════════════════════════════════════════
// ASTREINTES — Données
// ══════════════════════════════════════════════════════
// PLANNING_ROTATIONS est global (déclaré plus haut avec les proxies)
let selEqColor_ = '#3498DB';
let astrPlanningWeek = 0; // offset semaines depuis aujourd'hui
let astrDispoWeek = 1;    // par défaut = semaine prochaine
let astrPiquetWeek = 0;
let astrPiquetNowTimer=null;
// La relève n'est appliquée qu'après confirmation du remplaçant puis
// validation atomique par le responsable de l'astreinte forte côté serveur.
const ASTR_REPLACEMENT_ENABLED=true;

// La date limite ferme les saisies ; seule la validation de la semaine ET
// des piquets publie le planning au personnel. Les responsables gardent
// l'accès aux brouillons dans leur mode habituel.
function astrWeekIsPublished(wk){
  return astrWeekIsPublishedFromData(wk,DISPOS_VALIDATED,PIQUETS_VALIDATED,PIQUETS);
}
function astrWeekIsPublishedFromData(wk,disposValidated,piquetsValidated,piquets){
  if(!disposValidated||disposValidated[wk]!==true)return false;
  if(piquetsValidated&&piquetsValidated[wk]===true)return true;
  // Compatibilité des semaines déjà validées avant la confidentialité V65 :
  // elles pouvaient ne pas avoir de marqueur séparé pour leurs piquets.
  // La borne reste fixe : elle ne publie jamais une nouvelle semaine.
  return /^\d{8}$/.test(wk)&&wk<='20261228'
    &&!Object.prototype.hasOwnProperty.call(piquetsValidated||{},wk)
    &&Array.isArray(piquets&&piquets[wk])&&piquets[wk].length>0;
}
function canReadAstrWeek(wk){
  return !!CU&&(isRespEquipe()||isAdminModeActive()||astrWeekIsPublished(wk));
}
function canReadAstrDispo(wk,login){
  return !!CU&&(login===CU.l||canReadAstrWeek(wk));
}
function visiblePiquetsForWeek(wk){
  return canReadAstrWeek(wk)?(PIQUETS[wk]||[]):[];
}

// Chaque changement d'horaires entre en vigueur au début d'une semaine.
// Les semaines antérieures continuent d'utiliser leur propre règle.
function astrScheduleHistory(){
  const saved=Array.isArray(ASTR_CONFIG.scheduleHistory)?ASTR_CONFIG.scheduleHistory:[];
  if(saved.length)return saved;
  // Transition confirmée pour UT Lapugnoy : 08 h avant le 16/11/2026,
  // puis 07 h. Les autres casernes conservent intégralement leur réglage.
  if(typeof CURRENT_CASERNE_ID!=='undefined'&&CURRENT_CASERNE_ID==='CIS05'
    &&Number(ASTR_CONFIG.weekStartHour)===7){
    return [
      {effectiveWeek:'00000000',weekStartHour:8,afternoonStart:12,eveningStart:18,nightStart:24,author:'Règle antérieure'},
      {effectiveWeek:'20261116',weekStartHour:7,afternoonStart:12,eveningStart:18,nightStart:24,author:'Transition du 16/11/2026'}
    ];
  }
  return saved;
}
function astrScheduleForWeek(wk){
  const fallback={weekStartHour:Number(ASTR_CONFIG.weekStartHour??8),afternoonStart:12,eveningStart:18,nightStart:24};
  const history=astrScheduleHistory();
  const rule=history.filter(function(entry){return entry&&/^\d{8}$/.test(entry.effectiveWeek||'')&&entry.effectiveWeek<=wk;})
    .sort(function(a,b){return a.effectiveWeek.localeCompare(b.effectiveWeek);})
    .reduce(function(value,entry){return Object.assign(value,{
      weekStartHour:Number(entry.weekStartHour),afternoonStart:Number(entry.afternoonStart),
      eveningStart:Number(entry.eveningStart),nightStart:Number(entry.nightStart)
    });},fallback);
  // Les casernes historiques à 00 h stockent leurs disponibilités depuis minuit,
  // mais leurs quatre créneaux visuels restent 08–12 / 12–18 / 18–00 / 00–08.
  rule.morningStart=rule.weekStartHour===0?8:rule.weekStartHour;
  return rule;
}
function astrPeriodsForWeek(wk){
  const rule=astrScheduleForWeek(wk),start=rule.morningStart*60;
  return [
    {key:'m',label:'Matin',from:start,to:rule.afternoonStart*60},
    {key:'a',label:'Après-midi',from:rule.afternoonStart*60,to:rule.eveningStart*60},
    {key:'s',label:'Soir',from:rule.eveningStart*60,to:rule.nightStart*60},
    rule.weekStartHour===0
      ?{key:'n',label:'Nuit',from:0,to:start}
      :{key:'n',label:'Nuit',from:rule.nightStart*60,to:1440+start}
  ];
}

// ── Utilitaires dates semaine ──
function getWeekOffset(wk){
  // Retourne l'offset en semaines par rapport à la semaine courante
  const thisMon=getMondayOfWeek(0);
  const yr=parseInt(wk.slice(0,4)),mo=parseInt(wk.slice(4,6))-1,da=parseInt(wk.slice(6,8));
  const wkMon=new Date(yr,mo,da);
  return Math.round((wkMon-thisMon)/(7*24*3600*1000));
}
function getMondayOfWeek(offsetWeeks){
  // Retourne le début de la semaine d'astreinte selon ASTR_CONFIG.weekStartDay/Hour
  const startDay=ASTR_CONFIG.weekStartDay??1; // 0=dim,1=lun,...,6=sam
  const now=N(),d=new Date(now);
  // Trouver le dernier "startDay" <= aujourd'hui
  let dow=d.getDay(); // 0=dim
  let diff=((dow-startDay)+7)%7;
  d.setDate(d.getDate()-diff);
  const thisStartHour=astrScheduleForWeek(weekKey(d)).weekStartHour;
  if(diff===0&&now.getHours()<thisStartHour)d.setDate(d.getDate()-7);
  d.setDate(d.getDate()+offsetWeeks*7);
  d.setHours(astrScheduleForWeek(weekKey(d)).weekStartHour,0,0,0);
  return d;
}
function weekKey(startDate){
  return `${startDate.getFullYear()}${pad(startDate.getMonth()+1)}${pad(startDate.getDate())}`;
}
function weekLabel(startDate){
  const end=new Date(startDate);end.setDate(end.getDate()+6);
  const fmt=d=>d.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'});
  const wn=getWeekNumber(startDate);
  return `Semaine ${wn} — du ${fmt(startDate)} au ${fmt(end)}`;
}
// Retourne les N jours de la semaine d'astreinte (peut être 8 si heure != 00:00)
function getWeekDays(startDate){
  const startHour=ASTR_CONFIG.weekStartHour??0;
  // Si heure de début != 0, on a 8 demi-journées : jour1 startHour→minuit, puis 6 jours complets, puis jour8 minuit→startHour
  // Pour simplicité : on affiche toujours 7 jours (du startDay au startDay+6)
  // mais le premier et dernier jour sont partiels si startHour != 0
  const days=[];
  for(let i=0;i<7;i++){
    const d=new Date(startDate);
    d.setDate(d.getDate()+i);
    days.push(d);
  }
  return days;
}
// Retourne le nombre de slots du 1er jour (de startHour à minuit) et du dernier (de minuit à startHour)
function getSlotsFirstDay(gran){
  const startHour=ASTR_CONFIG.weekStartHour??0;
  if(startHour===0)return Math.floor(1440/gran);
  return Math.floor((1440-startHour*60)/gran);
}
function getSlotsLastDay(gran){
  const startHour=ASTR_CONFIG.weekStartHour??0;
  if(startHour===0)return 0; // pas de jour partiel
  return Math.floor((startHour*60)/gran);
}
function getWeekNumber(d){
  const date=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));
  date.setUTCDate(date.getUTCDate()+4-(date.getUTCDay()||7));
  const yearStart=new Date(Date.UTC(date.getUTCFullYear(),0,1));
  return Math.ceil((((date-yearStart)/86400000)+1)/7);
}
const JOURS=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
const JOURS_FULL=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
// Retourne le libellé du jour d (0-6) relatif au début de semaine d'astreinte
function jourLabel(d,full){
  const startDay=ASTR_CONFIG.weekStartDay??1; // 0=dim
  // js: 0=dim,1=lun. JOURS[0]=Lun => index js 1
  // JOURS/JOURS_FULL sont indexés 0=Lun..6=Dim
  // js day for JOURS[i]: (i+1)%7
  const jsDay=(startDay+d)%7; // js day index
  const idx=jsDay===0?6:jsDay-1; // convert to JOURS index (0=Lun)
  return full?JOURS_FULL[idx]:JOURS[idx];
}
function jourDate(startDate,d){
  const dd=new Date(startDate);dd.setDate(dd.getDate()+d);return dd;
}

function validDispoGranularity(value){
  const minutes=Number(value);
  return Number.isInteger(minutes)&&minutes>0&&1440%minutes===0?minutes:60;
}
function dispoGranularityFor(login,wk){
  const eq=getEquipeOfUser(login,wk);
  return validDispoGranularity(eq&&eq.granularity||ASTR_CONFIG&&ASTR_CONFIG.granularity);
}
function getSlotsPerDay(granularity){return Math.floor(1440/validDispoGranularity(granularity));}
function slotToLabel(slotIdx,granularity){
  const totalMin=slotIdx*granularity;
  const h=Math.floor(totalMin/60),m=totalMin%60;
  return `${pad(h)}:${pad(m)}`;
}
// Retourne le label d'un slot : chaque jour commence à startHour
function slotToLabelDay(dayIdx,slotIdx,granularity,wk){
  const startHour=astrScheduleForWeek(wk||weekKey(getMondayOfWeek(0))).weekStartHour;
  const totalMin=(startHour*60+slotIdx*validDispoGranularity(granularity))%1440;
  const h=Math.floor(totalMin/60),m=totalMin%60;
  return `${pad(h)}h${m>0?pad(m):''}`;
}
// Retourne le nb de slots pour un jour donné
function getSlotsForDay(dayIdx,granularity){
  // Chaque jour affiché = 24h complets démarrant à startHour
  return getSlotsPerDay(granularity);
}
function equipeBelongsToCurrentCaserne(e){return !!(e&&(!e.caserneId||e.caserneId===CURRENT_CASERNE_ID));}
function getEquipeRecordById(id){return EQUIPES.find(e=>equipeBelongsToCurrentCaserne(e)&&e.id===id);}
function equipeCompositionForWeek(eq,wk){
  if(!eq)return {membres:[],resp:''};
  const key=wk||weekKey(getMondayOfWeek(0));
  const history=Array.isArray(eq.compositionHistory)?eq.compositionHistory:[];
  const entry=history.filter(item=>item&&/^\d{8}$/.test(item.effectiveWeek||'')&&item.effectiveWeek<=key)
    .sort((a,b)=>a.effectiveWeek.localeCompare(b.effectiveWeek)).at(-1);
  const aliases=eq.loginAliases&&typeof eq.loginAliases==='object'&&!Array.isArray(eq.loginAliases)?eq.loginAliases:{};
  function currentLogin(login){
    let value=login||'';const seen=new Set();
    while(value&&typeof aliases[value]==='string'&&aliases[value]&&!seen.has(value)){
      seen.add(value);value=aliases[value];
    }
    return value;
  }
  const members=Array.isArray(entry?.membres)?entry.membres:Array.isArray(eq.membres)?eq.membres:[];
  return {membres:[...new Set(members.map(currentLogin).filter(Boolean))],
    resp:currentLogin(entry?.resp!==undefined?entry.resp:eq.resp||'')};
}
function equipeForWeek(eq,wk){return eq?Object.assign({},eq,equipeCompositionForWeek(eq,wk)):null;}
function getEquipeOfUser(login,wk){
  const eq=EQUIPES.find(e=>equipeBelongsToCurrentCaserne(e)&&equipeCompositionForWeek(e,wk).membres.includes(login));
  return equipeForWeek(eq,wk);
}
function getEquipeById(id,wk){return equipeForWeek(getEquipeRecordById(id),wk);}
function teamEarliestEditableWeek(){
  const today=N(),startDay=ASTR_CONFIG.weekStartDay??1;
  if(today.getDay()===startDay)return weekKey(today);
  return weekKey(getMondayOfWeek(1));
}
let teamEditorWeek='';
let teamEditorCaserne='';
function teamSetEditorWeek(value){
  if(!isAdminModeActive())return;
  const date=/^\d{4}-\d{2}-\d{2}$/.test(value||'')?new Date(value+'T12:00:00'):new Date(NaN);
  const key=Number.isNaN(date.getTime())?'':weekKey(date);
  if(!key||key!==value.replaceAll('-','')||date.getDay()!==(ASTR_CONFIG.weekStartDay??1)||key<teamEarliestEditableWeek()){
    showToast('Choisissez un début de semaine autorisé pour cette caserne.','warn');
    const input=document.getElementById('eq-effective-week');if(input)input.value=teamEditorWeek.slice(0,4)+'-'+teamEditorWeek.slice(4,6)+'-'+teamEditorWeek.slice(6,8);
    return;
  }
  teamEditorWeek=key;teamEditorCaserne=CURRENT_CASERNE_ID;rAstrEquipes();
}
function teamCompositionChange(eqId,mutate){
  if(!isAdminModeActive()){showToast('Seuls les administrateurs peuvent modifier la composition.','warn');return false;}
  const eq=getEquipeRecordById(eqId),key=teamEditorWeek||teamEarliestEditableWeek();if(!eq)return false;
  const targetDate=new Date(key.slice(0,4)+'-'+key.slice(4,6)+'-'+key.slice(6,8)+'T12:00:00');
  if(key<teamEarliestEditableWeek()||Number.isNaN(targetDate.getTime())||targetDate.getDay()!==(ASTR_CONFIG.weekStartDay??1)){
    showToast('Les compositions des semaines passées sont conservées sans modification.','warn');return false;
  }
  const before=equipeCompositionForWeek(eq,key),next={membres:before.membres.slice(),resp:before.resp};
  if(mutate(next)===false)return false;
  if(!Array.isArray(eq.compositionHistory)||!eq.compositionHistory.length){
    eq.compositionHistory=[{effectiveWeek:'00000000',membres:(eq.membres||[]).slice(),resp:eq.resp||'',
      createdAt:'',createdBy:'Composition connue avant activation de l’historique'}];
  }
  const changed=JSON.stringify(before.membres.slice().sort())!==JSON.stringify(next.membres.slice().sort())||before.resp!==next.resp;
  if(!changed)return false;
  const previousEntry=eq.compositionHistory.find(entry=>entry.effectiveWeek===key);
  const nextHistory=eq.compositionHistory.filter(entry=>entry.effectiveWeek!==key);
  nextHistory.push({effectiveWeek:key,membres:[...new Set(next.membres)],resp:next.resp,
    revision:Number(previousEntry?.revision||0)+1,
    createdAt:new Date().toISOString(),createdBy:CU?.l||''});
  eq.compositionHistory=nextHistory.sort((a,b)=>a.effectiveWeek.localeCompare(b.effectiveWeek));
  // Les anciens lecteurs utilisent ces champs pour la semaine courante. Une
  // programmation future ne doit jamais y changer prématurément l'effectif.
  if(key<=weekKey(getMondayOfWeek(0))){eq.membres=next.membres.slice();eq.resp=next.resp;}
  saveData(true);rAstrEquipes();return true;
}
function sortEquipes(list){
  return [...(list||[])].filter(equipeBelongsToCurrentCaserne).sort(function(a,b){
    return String(a&&a.nom||a&&a.id||'').localeCompare(String(b&&b.nom||b&&b.id||''),'fr',{numeric:true,sensitivity:'base'});
  });
}
function planningEquipeGroups(wKey){
  const rotation=PLANNING_ROTATIONS[wKey];
  const slots=typeof rotation==='string'?[rotation]:Array.isArray(rotation)?rotation:[];
  const groups=[],seen=new Set();
  function add(id,tone){
    const eq=id&&getEquipeById(id,wKey);
    if(eq&&!seen.has(eq.id)){seen.add(eq.id);groups.push({eq,tone});}
  }
  add(slots[0],'forte');
  add(slots[1],'faible');
  sortEquipes(EQUIPES).forEach(eq=>add(eq.id,'autre'));
  return groups;
}
function dispoOtherTeamHeading(eq,count,tone){
  const rankLabel=typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel:
    index=>index===0?'Astreinte forte':'Astreinte faible';
  const duty=tone==='forte'
    ?{label:rankLabel(0),background:'#FCE7F3',color:'#9D174D',border:'#F9A8D4'}
    :tone==='faible'
      ?{label:typeof agaiDutyRankLabel==='function'?rankLabel(1):'Astreinte',background:'#FEF3C7',color:'#92400E',border:'#FCD34D'}
      :null;
  return '<div style="font-size:11px;font-weight:700;color:'+eq.color+';text-transform:uppercase;letter-spacing:.5px;margin:14px 0 8px;padding:4px 8px;border-left:3px solid '+eq.color+';background:'+eq.color+'18;border-radius:0 6px 6px 0;">'
    +escHtml(eq.nom)+' ('+count+')'
    +(duty?' <span style="display:inline-block;margin-left:7px;padding:2px 6px;border:1px solid '+duty.border+';border-radius:6px;background:'+duty.background+';color:'+duty.color+';text-transform:none;letter-spacing:0;white-space:nowrap;">'+duty.label+'</span>':'')
    +'</div>';
}

// ── Planning rotation : assigner équipe par semaine ──
function getEquipeSemaine(wKey){
  if(PLANNING_ROTATIONS[wKey])return getEquipeById(PLANNING_ROTATIONS[wKey],wKey);
  // Auto-rotation basée sur numéro de semaine
  const d=new Date(wKey.slice(0,4)+'-'+wKey.slice(4,6)+'-'+wKey.slice(6,8));
  const wn=getWeekNumber(d);
  const idx=wn%EQUIPES.length;
  return equipeForWeek(EQUIPES[idx]||EQUIPES[0],wKey);
}

// ══════════════════════════════════════════════════════
// ASTREINTES — Navigation onglets
// ══════════════════════════════════════════════════════
function isChefOuAdjoint(){
  if(!CU)return false;
  if(hasAdministrativeAccount())return true;
  return CU.fonction==='Chef de centre'||CU.fonction==='Adjoint au chef de centre';
}
function isAstreinteTelephoneDesktopAllowed(){
  // Même détection stricte que l'impression des rapports : les smartphones
  // et tablettes restent bloqués, y compris en paysage ou avec un UA iPad desktop.
  return typeof isReportPrintingAllowed==='function'&&isReportPrintingAllowed();
}
function rAstreintes(){
  if(typeof agaiStationOptionsLoad==='function')agaiStationOptionsLoad();
  if(typeof weekendForecastSettingsLoad==='function')weekendForecastSettingsLoad();
  applyNavRights();
  const btnTel=document.getElementById('astr-btn-tel');
  if(btnTel)btnTel.style.display=isChefOuAdjoint()&&isAstreinteTelephoneDesktopAllowed()?'':'none';
  let activeBtn=document.querySelector('#astr-subtabs .subtab-btn.active');
  let sub='planning';
  if(activeBtn){const m=activeBtn.getAttribute('onclick').match(/'([^']+)'/);if(m)sub=m[1];}
  if(sub==='tel'&&(!isChefOuAdjoint()||!isAstreinteTelephoneDesktopAllowed())){
    sub='planning';
    activeBtn=document.getElementById('astr-btn-planning');
  }
  showAstrTab(sub,activeBtn||document.getElementById('astr-btn-planning'));
}
function showAstrTab(sub,btn){
  // La gestion des équipes exige le pouvoir administrateur actif ; les autres
  // sous-onglets conservent leurs propres règles d'accès.
  if(sub==='equipes'&&!isAdminModeActive()){
    sub='planning';
    btn=document.getElementById('astr-btn-planning');
  }
  if(sub==='weekend'&&!(typeof weekendForecastScope==='function'&&weekendForecastScope())){
    sub='planning';
    btn=document.getElementById('astr-btn-planning');
  }
  if(sub==='tel'&&!isAstreinteTelephoneDesktopAllowed()){
    showToast('L\u2019astreinte t\u00e9l\u00e9phonique est disponible uniquement sur un ordinateur.','warn');
    sub='planning';
    btn=document.getElementById('astr-btn-planning');
  } else if(sub==='tel'&&!isChefOuAdjoint()){
    sub='planning';
    btn=document.getElementById('astr-btn-planning');
  }
  document.querySelectorAll('#astr-subtabs .subtab-btn').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  ['planning','dispo','piquets','equipes','weekend','tel'].forEach(s=>{
    const el=document.getElementById('astr-'+s);
    if(el)el.style.display=s===sub?'':'none';
  });
  if(sub==='planning')rAstrPlanning();
  if(sub==='dispo')rAstrDispo();
  if(sub==='piquets'){astrPiquetWeek=0;rAstrPiquets();}
  if(sub==='equipes'){
    rAstrEquipes();loadTeamAudit();
    if(typeof agaiReminderSettingsLoad==='function')
      agaiReminderSettingsLoad('agai-weekly-reminders',CURRENT_CASERNE_ID,
        AGAI_WEEKLY_REMINDERS);
  }
  if(sub==='weekend')rAstrWeekend();
  if(sub==='tel')rAstrTel();
}

// ══════════════════════════════════════════════════════
// PLANNING — vue hebdomadaire par équipe
// ══════════════════════════════════════════════════════
let astrPlanningFilter=new Set(['all']);
let astrPlanningNowTimer=null;
function canExportAstrPlanningPDF(){
  return !!CU&&(isRespEquipe()||isAdminModeActive());
}
function astrWeekNav(dir){astrPlanningWeek+=dir;rAstrPlanning();}
function setAstrFilter(f,btn){
  if(f==='all'){
    astrPlanningFilter=new Set(['all']);
  } else {
    astrPlanningFilter.delete('all');
    if(astrPlanningFilter.has(f))astrPlanningFilter.delete(f);
    else astrPlanningFilter.add(f);
    if(astrPlanningFilter.size===0)astrPlanningFilter=new Set(['all']);
  }
  rAstrPlanning();
}
function rAstrPlanning(){
  if(astrPlanningNowTimer){clearTimeout(astrPlanningNowTimer);astrPlanningNowTimer=null;}
  if(!CU){document.getElementById('astr-planning-grid').innerHTML='';return;}
  const mon=getMondayOfWeek(astrPlanningWeek);
  const wk=weekKey(mon);
  const canReadFullWeek=canReadAstrWeek(wk);
  const availabilityContext=personnelPlanningWeekContext(wk);
  document.getElementById('astr-week-label').textContent=weekLabel(mon);
  const exportButton=document.getElementById('astr-planning-export');
  if(exportButton)exportButton.style.display=canExportAstrPlanningPDF()?'inline-flex':'none';
  const now=new Date();
  const todayStr=getDS(now);
  const gran=EQUIPES.reduce((mn,e)=>Math.min(mn,validDispoGranularity(e.granularity)),60);

  // Rangs de départ : même ordre que piquetDepartureLabel, sans modifier
  // le catalogue ni les affectations. Les libellés inconnus gardent X.
  const departureRanks=new Map();
  for(const type of ['VTU','VPI']){
    const names=(ASTR_CONFIG.engins||[]).filter(function(name){return new RegExp('^'+type,'i').test(name);});
    if(names.length)sortVehicleNames(names).forEach(function(name,index){departureRanks.set(name,index+1);});
  }
  function departureMarker(piquets,conflict){
    const names=Array.from(new Set(piquets.map(function(p){return String(p.engin||'');})));
    const ranks=Array.from(new Set(names.map(function(name){return departureRanks.get(name)||0;}))).sort(function(a,b){return a-b;});
    const codes=ranks.map(function(rank){return 'X'+(rank||'')+(conflict?'!':'');});
    const label=names.map(function(name){return departureRanks.has(name)&&typeof piquetDepartureLabel==='function'
      ?piquetDepartureLabel(name):(name||'Piquet')+' — rang non identifié';}).join(' ; ');
    // Deux affectations simultanées restent toutes les deux visibles. La
    // barre conserve aussi un texte clair dans l'export PDF du planning.
    const html='<span class="astr-departure-marker" style="font-size:'+(codes.length>1?9:10)+'px;font-weight:700;display:inline-flex;flex-direction:column;line-height:1.05;">'
      +codes.map(function(code,index){return '<span>'+code+(index<codes.length-1?'/':'')+'</span>';}).join('')+'</span>';
    return {html:html,label:label};
  }

  // Équipes de garde
  const equipeGroups=planningEquipeGroups(wk);
  const eq1=equipeGroups.find(group=>group.tone==='forte')?.eq||null;
  const eq2=equipeGroups.find(group=>group.tone==='faible')?.eq||null;

  // Filtres équipes
  const sansEqAll=USERS.filter(u=>!getEquipeOfUser(u.l,wk));
  const filterDiv=document.getElementById('astr-planning-filter');
  if(filterDiv){
    filterDiv.style.display=canReadFullWeek?'':'none';
    filterDiv.innerHTML=`<button class="fb${astrPlanningFilter.has('all')?' active':''}" onclick="setAstrFilter('all',this)">Toutes</button>`
      +equipeGroups.map(function(group){
        const e=group.eq;
        const accent=group.tone==='forte'?'#BE185D':group.tone==='faible'?'#A16207':e.color;
        const prefix=group.tone==='forte'?'◆ Forte · ':group.tone==='faible'?'● Faible · ':'';
        const toneClass=group.tone==='forte'?' astr-filter-forte':group.tone==='faible'?' astr-filter-faible':'';
        return `<button class="fb${toneClass}${astrPlanningFilter.has(e.id)?' active':''}" style="border-left:4px solid ${accent};" onclick="setAstrFilter('${e.id}',this)">${prefix}${escHtml(e.nom)}</button>`;
      }).join('')
      +(sansEqAll.length?`<button class="fb${astrPlanningFilter.has('sans-equipe')?' active':''}" onclick="setAstrFilter('sans-equipe',this)">Sans équipe</button>`:'');
  }

  // Agents à afficher selon les filtres sélectionnés
  const showAll=astrPlanningFilter.has('all');
  let allRows=[];
  equipeGroups.forEach(function(group){
    const eq=group.eq;
    if(showAll||astrPlanningFilter.has(eq.id)){
      const members=sortByGradeThenName(equipeCompositionForWeek(eq,wk).membres.map(l=>USERS.find(x=>x.l===l)).filter(Boolean));
      members.forEach(u=>allRows.push({u,eqColor:eq.color,groupKey:eq.id,
        groupTone:group.tone,groupLabel:eq.nom,groupCount:members.length}));
    }
  });
  if(showAll||astrPlanningFilter.has('sans-equipe')){
    const members=sortByGradeThenName(sansEqAll);
    members.forEach(u=>allRows.push({u,eqColor:'#888',groupKey:'sans-equipe',
      groupTone:'sans-equipe',groupLabel:'Sans équipe',groupCount:members.length}));
  }
  if(!canReadFullWeek){
    const own=USERS.find(function(u){return u.l===CU.l;});
    const eq=getEquipeOfUser(CU.l,wk);
    allRows=own?[{u:own,eqColor:eq?eq.color:'#888',groupKey:'mes-disponibilites',
      groupTone:'personnel',groupLabel:'Mes disponibilités',groupCount:1}]:[];
  }

  // Validation / deadline
  const badge1=eq1?`<span style="background:#FCE7F3;color:#9D174D;border:1px solid #F9A8D4;border-radius:8px;padding:3px 8px;font-size:11px;font-weight:700;">${escHtml(eq1.nom)}</span>`:'<span style="color:var(--t2);">Non définie</span>';
  const badge2=eq2?`<span style="background:#FEF3C7;color:#92400E;border:1px solid #FCD34D;border-radius:8px;padding:3px 8px;font-size:11px;font-weight:700;">${escHtml(eq2.nom)}</span>`:'<span style="color:var(--t2);">Non définie</span>';
  const validated=isDispoValidated(wk);
  const isPastWeek=astrPlanningWeek<0;
  const dlPassed=TODAY>getDeadlineDate(astrPlanningWeek);
  const canValid=(isRespEqForte(wk)||isRespEquipe()||hasRight('Administration'))&&!isPastWeek;
  const isSAPlanning=isSuperAdmin();

  // Consulter une semaine passée ne doit jamais la valider ni la publier.
  const effectivelyValidated=validated;

  let validBadge='';
  if(isPastWeek){
    validBadge=`<span style="background:#F3F4F6;color:#6B7280;border-radius:8px;padding:2px 9px;font-size:11px;font-weight:600;margin-left:8px;">&#x1F512; Semaine pass\u00e9e \u2014 lecture seule</span>`;
    if(isSAPlanning)validBadge+=`<button class="btn sm" style="font-size:10px;margin-left:6px;color:#854F0B;" onclick="toggleDispoUnlock('${wk}')">&#x1F513; D\u00e9verrouiller (SA)</button>`;
  } else if(effectivelyValidated){
    const published=astrWeekIsPublished(wk);
    validBadge=`<span style="background:${published?'#EAF3DE':'#FAEEDA'};color:${published?'#3B6D11':'#854F0B'};border-radius:8px;padding:2px 9px;font-size:11px;font-weight:600;margin-left:8px;">${published?'&#x2705; Semaine validée':'&#x23F3; Disponibilités validées · piquets à valider'}</span>`;
    if(canValid)validBadge+=`<button class="btn sm" style="font-size:10px;margin-left:6px;color:#E24B4A;" onclick="devaliderDispos('${wk}')">Annuler validation</button>`;
  } else if(dlPassed){
    validBadge=`<span style="background:#FAEEDA;color:#854F0B;border-radius:8px;padding:2px 9px;font-size:11px;font-weight:600;margin-left:8px;">&#x23F3; En attente de validation</span>`;
    if(canValid)validBadge+=`<button class="btn pr sm" style="font-size:10px;margin-left:6px;" onclick="validerDispos('${wk}')">&#x2705; Valider</button>`;
  }

  let html=`<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;padding:8px 12px;background:var(--bg);border-radius:10px;border:1px solid var(--brd);flex-wrap:wrap;">
    <span style="font-size:11px;color:#9D174D;font-weight:700;">${typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(0):'Astreinte forte'} :</span> ${badge1}
    <span style="font-size:11px;color:#92400E;font-weight:700;margin-left:8px;">${typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(1):'Astreinte faible'} :</span> ${badge2}
    ${validBadge}
  </div>`;
  html+=personnelPlanningLegendHTML();

  if(!canReadFullWeek){
    html+='<div role="status" style="padding:12px;margin-bottom:12px;font-size:13px;color:#854F0B;background:#FAEEDA;border-radius:10px;">Le planning complet sera visible après validation de la semaine et des piquets par un responsable d’équipe. En attendant, seules vos disponibilités sont affichées.</div>';
  }
  if(!allRows.length){
    html+='<div style="padding:20px;text-align:center;font-size:13px;color:var(--t2);">Aucun agent \u00e0 afficher.</div>';
    document.getElementById('astr-planning-grid').innerHTML=html;return;
  }

  // Rôles à comptabiliser (selon fonction)
  const ROLE_KEYS=['INC2','CA1Eq','CE','Eq'];
  const ROLE_LABELS={'INC2':'CATE','CA1Eq':'CA1E','CE':'CE','Eq':'\u00c9q'};
  function fonctionToRole(f){
    if(!f)return 'Eq';
    if(f==='Chef de centre'||f==='Adjoint au chef de centre'){
      // Utiliser la fonction2 si définie, sinon INC2 par défaut
      return 'INC2';
    }
    if(f.includes('tout engin'))return 'INC2';
    if(f.includes('1 équipe')||f.includes('1 equipe'))return 'CA1Eq';
    if(f.includes('équipe')||f.includes('equipe'))return 'CE';
    if(f==='Stagiaire')return 'Eq';
    return 'Eq';
  }
  function getRoleKey(u){
    // Les fonctions de commandement gardent leur qualification opérationnelle.
    const f=u.fonction||'';
    if(['Chef de centre','Adjoint au chef de centre','Chef de corps','Responsable formation'].includes(f)&&u.fonction2){
      return fonctionToRole(u.fonction2);
    }
    return fonctionToRole(f);
  }

  // Créneaux horaires : de 08h à 08h (24 colonnes de 1h) ou selon gran
  const weekRule=astrScheduleForWeek(wk);
  const startHour=weekRule.morningStart;
  const dispoStartHour=weekRule.weekStartHour; // base de stockage de cette semaine
  const nbSlots=Math.floor(1440/gran);

  // Créneaux piquets de la semaine
  const piquetsSemaine=visiblePiquetsForWeek(wk);

  // Un bloc par jour
  JOURS_FULL.forEach(function(jour,di){
    const jourDate2=new Date(mon);jourDate2.setDate(jourDate2.getDate()+di);
    const isToday=getDS(jourDate2)===todayStr;
    const MOIS_FR=['janvier','f\u00e9vrier','mars','avril','mai','juin','juillet','ao\u00fbt','septembre','octobre','novembre','d\u00e9cembre'];
    const dateStr=jourDate2.getDate()+' '+MOIS_FR[jourDate2.getMonth()]+' '+jourDate2.getFullYear();
    const jourBgs=['#EEF2FF','#FFF7ED','#ECFDF5','#FFF1F2','#F0F9FF','#FFFBEB','#F5F3FF'];
    const jourFgs=['#4338CA','#C2410C','#065F46','#BE123C','#0369A1','#92400E','#6D28D9'];
    const bg=isToday?'#E6F1FB':jourBgs[di];
    const fg=isToday?'#185FA5':jourFgs[di];
    const planningDayStart=new Date(jourDate2);
    planningDayStart.setHours(startHour,0,0,0);
    const planningDayEnd=new Date(planningDayStart.getTime()+24*60*60*1000);
    const currentSlotIndex=now>=planningDayStart&&now<planningDayEnd
      ?Math.floor((now-planningDayStart)/(gran*60*1000))
      :-1;

    // En-tête du tableau
    html+='<div class="astr-planning-day" style="margin-bottom:16px;border:1.5px solid var(--brd);border-radius:10px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.05);">';
    html+=`<div style="padding:8px 14px;background:${bg};border-bottom:1.5px solid var(--brd);display:flex;align-items:center;gap:8px;">
      <span style="font-size:14px;font-weight:700;color:${fg};">${jour} ${dateStr}</span>
      ${isToday?'<span style="background:#185FA5;color:#fff;border-radius:10px;padding:1px 8px;font-size:10px;margin-left:4px;">Aujourd\'hui</span>':''}
    </div>`;
    html+='<div style="overflow-x:auto;"><table style="width:max-content;min-width:100%;border-collapse:collapse;font-size:11px;">';

    // En-tête colonnes horaires
    // Générer les labels d'heure
    const heureLabels=[];
    for(let s=0;s<nbSlots;s++){
      const totalMin=(startHour*60+s*gran)%1440;
      const hh2=Math.floor(totalMin/60);
      const mm3=totalMin%60;
      heureLabels.push(pad(hh2)+'h'+(mm3?pad(mm3):''));
    }
    // En-tête ligne 1 : heures début
    html+='<thead><tr>';
    html+='<th style="padding:4px 8px;background:var(--bg);border-right:1px solid var(--brd);border-bottom:1px solid var(--brd);white-space:nowrap;position:sticky;left:0;z-index:2;min-width:130px;">Grade Nom Pr\u00e9nom</th>';
    html+='<th class="astr-fct-col" title="Fonction" style="padding:4px 3px;background:var(--bg);border-right:1px solid var(--brd);border-bottom:1px solid var(--brd);font-size:9px;white-space:nowrap;">Fct</th>';
    for(let s=0;s<nbSlots;s++){
      const isHourMark=gran<=60||(s%(60/gran)===0);
      const currentClass=s===currentSlotIndex?' astr-current-slot astr-current-slot-top':'';
      html+=`<th class="astr-slot-col${currentClass}"${s===currentSlotIndex?' title="Créneau horaire actuel"':''} style="--astr-slot-width:${gran>=60?30:18}px;padding:3px 2px;background:var(--bg);border-right:0.5px solid #e5e7eb;border-bottom:1px solid var(--brd);text-align:center;font-size:9px;font-weight:400;color:var(--t2);">${heureLabels[s]}</th>`;
    }
    html+='</tr>';
    // Ligne 2 : heures fin (décalées)
    html+='<tr>';
    html+='<th style="padding:2px 8px;background:var(--bg);border-right:1px solid var(--brd);border-bottom:1px solid var(--brd);position:sticky;left:0;z-index:2;"></th>';
    html+='<th class="astr-fct-col" style="background:var(--bg);border-right:1px solid var(--brd);border-bottom:1px solid var(--brd);"></th>';
    for(let s=0;s<nbSlots;s++){
      const totalMin=(startHour*60+(s+1)*gran)%1440;
      const hh2=Math.floor(totalMin/60);const mm3=totalMin%60;
      const currentClass=s===currentSlotIndex?' astr-current-slot':'';
      html+=`<th class="astr-slot-col${currentClass}" style="--astr-slot-width:${gran>=60?30:18}px;padding:2px 2px;background:var(--bg);border-right:0.5px solid #e5e7eb;border-bottom:1px solid var(--brd);text-align:center;font-size:9px;font-weight:400;color:#aaa;">${pad(hh2)}h${mm3?pad(mm3):''}</th>`;
    }
    html+='</tr></thead><tbody>';

    // Comptes par rôle
    const roleCounts={};
    const dayAvailability=new Map();
    ROLE_KEYS.forEach(function(r){roleCounts[r]=new Array(nbSlots).fill(0);});

    // Les bandeaux ordonnent la lecture sans modifier la disponibilité ni
    // les couleurs propres aux équipes et aux créneaux.
    let previousGroup='';
    allRows.forEach(function({u,eqColor,groupKey,groupTone,groupLabel,groupCount}){
      if(groupKey!==previousGroup){
        const palette=groupTone==='forte'?{bg:'#FCE7F3',fg:'#9D174D',line:'#DB2777'}
          :groupTone==='faible'?{bg:'#FEF3C7',fg:'#92400E',line:'#D97706'}
          :{bg:'#F1F5F9',fg:'#475569',line:'#94A3B8'};
        const label=groupTone==='personnel'?'Mes disponibilités':groupTone==='forte'?(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(0):'Astreinte forte'):groupTone==='faible'?(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(1):'Astreinte faible')
          :groupTone==='sans-equipe'?'Sans équipe':'Autre équipe';
        const heading=groupTone==='sans-equipe'||groupTone==='personnel'?label:label+' · '+groupLabel;
        html+=`<tr><th scope="row" style="position:sticky;left:0;z-index:1;min-width:130px;max-width:130px;padding:5px 8px;text-align:left;white-space:normal;overflow-wrap:anywhere;line-height:1.3;background:${palette.bg};color:${palette.fg};border-left:4px solid ${palette.line};border-top:1px solid ${palette.line};font-size:10px;">${escHtml(heading)} (${groupCount})</th>`
          +`<td colspan="${nbSlots+1}" style="background:${palette.bg};border-top:1px solid ${palette.line};"></td></tr>`;
        previousGroup=groupKey;
      }
      const login=u.l;
      const uGran=dispoGranularityFor(login);
      const roleKey=getRoleKey(u);
      const slotStates=Array.from({length:nbSlots},function(_,slot){
        const range=personnelPlanningSlotRange(wk,di,startHour*60+slot*gran,gran);
        return personnelPlanningSlotState(login,range.start,range.end,availabilityContext);
      });
      dayAvailability.set(login,slotStates);

      html+=`<tr${slotStates.every(function(state){return state&&state.kind==='absence';})?' class="astr-personnel-unavailable-row"':''}>`;
      html+=`<td style="padding:3px 8px;border-bottom:0.5px solid #f0f0f0;border-right:1px solid var(--brd);position:sticky;left:0;background:#fff;white-space:nowrap;border-left:3px solid ${eqColor};font-size:11px;font-weight:500;">${gradeAbbr(u.grade)} ${u.nom} ${u.prenom}</td>`;
      const displayFonction=['Chef de centre','Adjoint au chef de centre','Chef de corps','Responsable formation'].includes(u.fonction)&&u.fonction2?ROLE_LABELS[fonctionToRole(u.fonction2)]||u.fonction2:ROLE_LABELS[roleKey]||roleKey;
      html+=`<td class="astr-fct-col" title="${escHtml(displayFonction)}" style="padding:3px 3px;border-bottom:0.5px solid #f0f0f0;border-right:1px solid var(--brd);font-size:9px;color:var(--t2);white-space:nowrap;text-align:center;">${displayFonction}</td>`;

      for(let s=0;s<nbSlots;s++){
        const currentCellClass=s===currentSlotIndex?' class="astr-current-slot"':'';
        // Minutes du slot dans la journée (avec gestion passage minuit)
        const slotRawMin=startHour*60+s*gran;
        const slotAbsMin=slotRawMin%1440; // heure réelle dans la journée
        const slotDayOff=Math.floor(slotRawMin/1440); // 1 si slot passe minuit
        // Trouver le slot de dispo correspondant pour cet agent
        const uSlotsDay=getSlotsPerDay(uGran);
        const uStartMin=dispoStartHour*60; // même base que le stockage des dispos
        // Calculer index dispo : tout est ramené aux minutes absolues écoulées
        // depuis lundi à dispoStartHour (la base réelle du stockage des dispos),
        // indépendamment de l'heure d'affichage startHour. Évite le décalage de
        // jour quand dispoStartHour !== startHour.
        const absFromStore=((di+slotDayOff)*1440+slotAbsMin-uStartMin+1440*7)%(1440*7);
        const dispoDay=Math.floor(absFromStore/1440)%7;
        const dispoIdx=Math.floor((absFromStore%1440)/uGran);
        const dispoKey=dispoDay+'_'+dispoIdx;
        const unavailable=slotStates[s];
        const lifecycleAllowed=!unavailable;
        const isDispo=lifecycleAllowed&&DISPOS[wk]?.[login]?.[dispoKey]===true;

        // Piquet sur ce créneau ? — minutes absolues depuis lundi 00h00
        const slotAbsWeekMin=(di+slotDayOff)*1440+slotAbsMin;
        const slotPiquets=piquetsSemaine.filter(function(p){
          const membres=p.membres&&p.membres.length?p.membres:[
            p.chefAgres?{login:p.chefAgres,hDebut:p.debut,hFin:p.fin}:null,
            p.conducteur?{login:p.conducteur,hDebut:p.debut,hFin:p.fin}:null,
            p.chefEquipe?{login:p.chefEquipe,hDebut:p.debut,hFin:p.fin}:null,
            p.stagiaire?{login:p.stagiaire,hDebut:p.debut,hFin:p.fin}:null,
          ].filter(Boolean);
          const hasLogin=membres.some(function(m){return m.login===login;});
          if(!hasLogin)return false;
          const pJourIdx=JOURS_FULL.indexOf(p.jour);
          if(pJourIdx<0)return false;
          return membres.filter(function(m){return m.login===login;}).some(function(m){
            const pDeb=timeToMin(m.hDebut||p.debut),pFin=timeToMin(m.hFin||p.fin);
            const isON=pFin<=pDeb;
            // Si le créneau commence avant startHour, il appartient au lendemain dans le planning
            const pDebPlanDay=pDeb<startHour*60?pJourIdx+1:pJourIdx;
            const pDebAbs=pDebPlanDay*1440+pDeb;
            const pFinAbs=isON?pDebPlanDay*1440+pFin+1440:pDebPlanDay*1440+pFin;
            return slotAbsWeekMin>=pDebAbs&&slotAbsWeekMin<pFinAbs;
          });
        });
        const hasPiquet=slotPiquets.length>0;

        if(unavailable){
          const unavailableClass=unavailable.kind==='formation'?'astr-formation':'astr-personnel-unavailable';
          html+=`<td class="${unavailableClass}${s===currentSlotIndex?' astr-current-slot':''}" title="${escHtml(unavailable.label)}" style="padding:0;border-bottom:0.5px solid #f0f0f0;border-right:0.5px solid #e5e7eb;font-size:9px;">${unavailable.code}</td>`;
        } else if(isDispo){
          roleCounts[roleKey][s]++;
          if(hasPiquet){
            const marker=departureMarker(slotPiquets,false);
            html+=`<td${currentCellClass} title="${escHtml(marker.label)}" aria-label="${escHtml(marker.label)}" style="padding:0;border-bottom:0.5px solid #f0f0f0;border-right:0.5px solid #e5e7eb;text-align:center;background:#DCFCE7;color:${eqColor};">${marker.html}</td>`;
          } else {
            // Disponible : vert
            html+=`<td${currentCellClass} style="padding:0;border-bottom:0.5px solid #f0f0f0;border-right:0.5px solid #e5e7eb;background:#22C55E;"></td>`;
          }
        } else if(hasPiquet){
          const declared=DISPOS[wk]?.[login]?.[dispoKey];
          const marker=departureMarker(slotPiquets,true);
          const conflictLabel=(declared===false?'Piquet sur une indisponibilité déclarée — affectation à vérifier':'Piquet sans disponibilité déclarée — affectation à vérifier')+' · '+marker.label;
          html+=`<td class="astr-piquet-conflict${s===currentSlotIndex?' astr-current-slot':''}" title="${escHtml(conflictLabel)}" aria-label="${escHtml(conflictLabel)}" style="padding:0;border-bottom:0.5px solid #f0f0f0;border-right:0.5px solid #e5e7eb;text-align:center;color:#991B1B;background:${declared===false?'#FEE2E2':'#FEF3C7'};">${marker.html}</td>`;
        } else if(!lifecycleAllowed||DISPOS[wk]?.[login]?.[dispoDay+'_'+dispoIdx]===false){
          // Indisponible : rouge
          html+=`<td${currentCellClass} style="padding:0;border-bottom:0.5px solid #f0f0f0;border-right:0.5px solid #e5e7eb;background:#EF4444;"></td>`;
        } else {
          // Non renseigné : blanc
          html+=`<td${currentCellClass} style="padding:0;border-bottom:0.5px solid #f0f0f0;border-right:0.5px solid #e5e7eb;background:#fff;"></td>`;
        }
      }
      html+='</tr>';
    });

    // Lignes de comptage par rôle — piquets (X) et dispos (D) séparés
    const roleCountsX={};
    ROLE_KEYS.forEach(function(r){roleCountsX[r]=new Array(nbSlots).fill(0);});
    // Recalculer piquets indépendamment des dispos
    allRows.forEach(function({u}){
      const login=u.l;
      const roleKey=getRoleKey(u);
      for(let s=0;s<nbSlots;s++){
        if((dayAvailability.get(login)||[])[s])continue;
        const slotRawMinX=startHour*60+s*gran;
        const slotAbsMinX=slotRawMinX%1440;
        const slotDayOffX=Math.floor(slotRawMinX/1440);
        const slotAbsWeekMinX=(di+slotDayOffX)*1440+slotAbsMinX;
        const hasPiquetX=piquetsSemaine.some(function(p){
          const membresX=p.membres&&p.membres.length?p.membres:[
            p.chefAgres?{login:p.chefAgres,hDebut:p.debut,hFin:p.fin}:null,
            p.conducteur?{login:p.conducteur,hDebut:p.debut,hFin:p.fin}:null,
            p.chefEquipe?{login:p.chefEquipe,hDebut:p.debut,hFin:p.fin}:null,
            p.stagiaire?{login:p.stagiaire,hDebut:p.debut,hFin:p.fin}:null,
          ].filter(Boolean);
          if(!membresX.some(function(m){return m.login===login;}))return false;
          const pJourIdx=JOURS_FULL.indexOf(p.jour);if(pJourIdx<0)return false;
          return membresX.filter(function(m){return m.login===login;}).some(function(m){
            const pDeb=timeToMin(m.hDebut||p.debut),pFin=timeToMin(m.hFin||p.fin);
            const isON=pFin<=pDeb;
            const pDebPlanDay=pDeb<startHour*60?pJourIdx+1:pJourIdx;
            const pDebAbs=pDebPlanDay*1440+pDeb;
            const pFinAbs=isON?pDebPlanDay*1440+pFin+1440:pDebPlanDay*1440+pFin;
            return slotAbsWeekMinX>=pDebAbs&&slotAbsWeekMinX<pFinAbs;
          });
        });
        if(hasPiquetX)roleCountsX[roleKey][s]++;
      }
    });

    // Séparateur avant les lignes de comptage
    html+=`<tr><td colspan="${nbSlots+2}" style="background:var(--brd);height:1.5px;padding:0;"></td></tr>`;

    // Une seule ligne par rôle : X / D
    ROLE_KEYS.forEach(function(rk){
      const isLastRole=rk===ROLE_KEYS[ROLE_KEYS.length-1];
      html+=`<tr style="background:var(--bg);">`;
      html+=`<td style="padding:3px 8px;border-right:1px solid var(--brd);border-bottom:0.5px solid #e5e7eb;position:sticky;left:0;background:var(--bg);font-size:10px;font-weight:600;color:var(--t2);white-space:nowrap;">${ROLE_LABELS[rk]}</td>`;
      html+=`<td class="astr-fct-col" style="border-right:1px solid var(--brd);border-bottom:0.5px solid #e5e7eb;background:var(--bg);"></td>`;
      for(let s=0;s<nbSlots;s++){
        const x=roleCountsX[rk][s];
        const d=roleCounts[rk][s];
        const hasAny=x>0||d>0;
        const currentCellClass=s===currentSlotIndex?` class="astr-current-slot${isLastRole?' astr-current-slot-bottom':''}"`:'';
        html+=`<td${currentCellClass} style="padding:1px 2px;border-right:0.5px solid #e5e7eb;border-bottom:0.5px solid #e5e7eb;text-align:center;font-size:9px;white-space:nowrap;">`
          +(hasAny
            ?`<span style="color:#854F0B;font-weight:700;">${x||'0'}</span><span style="color:#aaa;">/</span><span style="color:#0369A1;font-weight:700;">${d||'0'}</span>`
            :`<span style="color:#e5e7eb;">—</span>`)
          +`</td>`;
      }
      html+='</tr>';
    });

    html+='</tbody></table></div></div>';
  });

  document.getElementById('astr-planning-grid').innerHTML=html;

  // Le repère change automatiquement au prochain début de créneau tant que
  // le planning reste affiché.
  const granMs=gran*60*1000;
  const minuteOfDay=now.getHours()*60+now.getMinutes();
  const elapsedInSlot=(minuteOfDay%gran)*60*1000+now.getSeconds()*1000+now.getMilliseconds();
  astrPlanningNowTimer=setTimeout(function(){
    const planning=document.getElementById('astr-planning');
    if(planning&&planning.style.display!=='none')rAstrPlanning();
  },Math.max(1000,granMs-elapsedInSlot+100));

  // Légende
  const sansEqLeg=USERS.filter(u=>!getEquipeOfUser(u.l,wk));
  document.getElementById('astr-legende').innerHTML=
    '<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:20px;height:12px;border-radius:2px;background:#22C55E;border:1px solid #16A34A;"></div>Disponible</div>'
    +'<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:20px;height:12px;border-radius:2px;background:#DCFCE7;border:1px solid #16A34A;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:10px;color:#166534;">X1</div>Dispo + piquet du 1er départ</div>'
    +'<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:24px;height:12px;border-radius:2px;background:#DCFCE7;border:1px solid #16A34A;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:10px;color:#166534;">X2</div>Dispo + piquet du 2e départ</div>'
    +'<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="padding:0 3px;border-radius:2px;background:#FEE2E2;color:#991B1B;font-weight:700;">X!</div>Affectation à vérifier : indisponible ou non renseigné</div>'
    +'<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:20px;height:12px;border-radius:2px;background:#EF4444;border:1px solid #DC2626;"></div>Indisponible</div>'
    +'<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:20px;height:12px;border-radius:2px;background:#fff;border:1px solid #e5e7eb;"></div>Non renseign\u00e9</div>'
    +'<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:20px;height:12px;border-radius:2px;background:#DBEAFE;border:2px solid #2563EB;box-sizing:border-box;"></div>Cr\u00e9neau actuel</div>'
    +'<div style="font-size:11px;color:var(--t2);margin-left:8px;"><span style="color:#854F0B;font-weight:700;">x</span> = piquets &nbsp;/&nbsp; <span style="color:#0369A1;font-weight:700;">y</span> = dispos</div>'
    +equipeGroups.map(function(group){
      const label=group.tone==='forte'?(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(0):'Astreinte forte'):group.tone==='faible'?(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(1):'Astreinte faible'):'Équipe';
      return `<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:20px;height:12px;border-radius:2px;background:${group.eq.color};"></div>${label} · ${escHtml(group.eq.nom)}</div>`;
    }).join('')
    +(sansEqLeg.length?'<div style="display:flex;align-items:center;gap:5px;font-size:11px;"><div style="width:20px;height:12px;border-radius:2px;background:#888;"></div>Sans équipe</div>':'');
}


function oAstrCellDetailSansEq(wk,dayIdx,slotIdx){
  const sansEq=USERS.filter(u=>!getEquipeOfUser(u.l,wk));
  const mon=new Date(wk.slice(0,4)+'-'+wk.slice(4,6)+'-'+wk.slice(6,8));
  const dd=new Date(mon);dd.setDate(dd.getDate()+dayIdx);
  const gran=validDispoGranularity(ASTR_CONFIG.granularity);
  const label=`${jourLabel(dayIdx,true)} ${dd.getDate()}/${dd.getMonth()+1} — ${slotToLabelDay(dayIdx,slotIdx,gran,wk)}`;
  const agents=sansEq.map(u=>{
    const dispo=personnelDispoSlotAllowed(wk,u.l,dayIdx,slotIdx,gran)&&DISPOS[wk]?.[u.l]?.[`${dayIdx}_${slotIdx}`]===true;
    return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--brd);font-size:12px;">
      <div style="flex:1;font-weight:500;">${u.prenom} ${u.nom}</div>
      <span class="astr-status-badge ${dispo?'valide':'attente'}">${dispo?'Dispo':'Indispo'}</span>
    </div>`;
  }).join('');
  document.getElementById('mt').textContent=label;
  document.getElementById('mi').textContent='Agents sans équipe';
  document.getElementById('mb').innerHTML=`<div>${agents}</div><button class="btn sm" style="width:100%;margin-top:10px;" onclick="cM()">Fermer</button>`;
  document.getElementById('mo').style.display='flex';
}

function hexAlpha(hex,alpha){
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function changerEquipeSemaine(wk){
  const opts=sortEquipes(EQUIPES).map(e=>`<option value="${e.id}">${e.nom}</option>`).join('');
  const cur=getEquipeSemaine(wk);
  document.getElementById('mt').textContent='Équipe de garde';
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML=`
    <div style="padding:4px 0;">
      <div class="fg"><div class="fgl">Équipe assignée à cette semaine</div>
        <select class="fi" id="chg-eq-sel">${opts}</select>
      </div>
      <div class="brow">
        <button class="btn pr sm" onclick="confirmerChangerEq('${wk}')">✅ Confirmer</button>
        <button class="btn sm" onclick="cM()">Annuler</button>
      </div>
    </div>`;
  document.getElementById('chg-eq-sel').value=cur?.id||'';
  document.getElementById('mo').style.display='flex';
}
function confirmerChangerEq(wk){
  PLANNING_ROTATIONS[wk]=document.getElementById('chg-eq-sel').value;
  cM();rAstrPlanning();
}

function oAstrCellDetail(wk,dayIdx,slotIdx,eqId){
  const eq=eqId?getEquipeById(eqId,wk):getEquipeSemaine(wk);
  if(!eq)return;
  const mon=new Date(wk.slice(0,4)+'-'+wk.slice(4,6)+'-'+wk.slice(6,8));
  const dd=new Date(mon);dd.setDate(dd.getDate()+dayIdx);
  const label=`${jourLabel(dayIdx,true)} ${dd.getDate()}/${dd.getMonth()+1} — ${slotToLabelDay(dayIdx,slotIdx,eq.granularity,wk)}`;
  const agents=equipeCompositionForWeek(eq,wk).membres.map(login=>{
    const u=USERS.find(x=>x.l===login);
    const dispo=personnelDispoSlotAllowed(wk,login,dayIdx,slotIdx,eq.granularity)&&DISPOS[wk]?.[login]?.[`${dayIdx}_${slotIdx}`]===true;
    return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--brd);font-size:12px;">
      <div style="flex:1;font-weight:500;">${u?fullName(u):login}</div>
      <span class="astr-status-badge ${dispo?'valide':'attente'}">${dispo?'Dispo':'Indispo'}</span>
    </div>`;
  }).join('');
  document.getElementById('mt').textContent=label;
  document.getElementById('mi').textContent=eq.nom;
  document.getElementById('mb').innerHTML=`<div>${agents||'<div style="color:var(--t2);font-size:12px;">Aucun membre</div>'}</div>
    <button class="btn sm" style="width:100%;margin-top:10px;" onclick="cM()">Fermer</button>`;
  document.getElementById('mo').style.display='flex';
}

// ══════════════════════════════════════════════════════
// DISPONIBILITÉS — saisie agent
// ══════════════════════════════════════════════════════
let dispoSubMode='mes'; // 'mes' | 'equipe' | 'autres'
function astrDispoWeekNav(dir){astrDispoWeek+=dir;rAstrDispo();}
function showDispoSub(sub,btn){
  dispoSubMode=sub;
  document.querySelectorAll('#dispo-subnav .subtab-btn').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  rAstrDispo();
}
// ── Demandes de modification de dispos ──
function showDispoRequestModal(wk,login){
  const u=USERS.find(x=>x.l===login);
  const strongDuty=astrDispoErrorRequesterIsStrong(wk,login);
  const gran=dispoGranularityFor(login);
  const mon=new Date(wk.slice(0,4)+'-'+wk.slice(4,6)+'-'+wk.slice(6,8));
  const MOIS_FR=['janv.','f\u00e9vr.','mars','avr.','mai','juin','juil.','ao\u00fbt','sept.','oct.','nov.','d\u00e9c.'];
  const startHour=astrScheduleForWeek(wk).weekStartHour;
  const alreadyRequested=new Set((DISPO_REQUESTS[wk]||[]).filter(function(request){
    return request&&request.login===login&&dispoRequestIsPending(request);
  }).flatMap(function(request){return (request.slots||[]).map(function(slot){return slot.key;});}));

  function slotLabel(s){
    const totalMin=(startHour*60+s*gran)%1440;
    return pad(Math.floor(totalMin/60))+'h'+(totalMin%60?pad(totalMin%60):'');
  }
  function valSelect(keyPrefix,curVal){
    // Sélecteur de valeur pour un créneau
    const opts=[
      {v:'true',label:'Dispo',color:'#22C55E'},
      {v:'false',label:'Indispo',color:'#EF4444'}
    ];
    return '<select id="val_'+keyPrefix+'" style="font-size:10px;padding:1px 3px;border:1px solid var(--brd);border-radius:4px;margin-left:4px;" onchange="reqApplyGlobal(this,\''+keyPrefix+'\')">'
      +opts.map(function(o){return '<option value="'+o.v+'"'+(String(curVal)===o.v?' selected':'')+' style="background:'+o.color+';color:#fff;">'+o.label+'</option>';}).join('')
      +'</select>';
  }

  // Construire le sélecteur de créneaux jour par jour
  let creneauxHtml='<div style="max-height:360px;overflow-y:auto;margin-bottom:10px;">';
  JOURS_FULL.forEach(function(jour,di){
    const jourDate=new Date(mon);jourDate.setDate(jourDate.getDate()+di);
    const dateStr=jourDate.getDate()+' '+MOIS_FR[jourDate.getMonth()];
    const nbSlots=getSlotsPerDay(gran);

    let slotsHtml='<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">';
    for(let s=0;s<nbSlots;s++){
      const key=di+'_'+s;
      const pending=alreadyRequested.has(key);
      const curVal=DISPOS[wk]?.[login]?.[key];
      const curBg=curVal===true?'#22C55E':curVal===false?'#EF4444':'#E5E7EB';
      const curColor=curVal===true||curVal===false?'#fff':'#555';
      slotsHtml+='<div style="display:flex;align-items:center;background:#f9f9f9;border:1px solid #e5e7eb;border-radius:6px;padding:2px 5px;gap:3px;" id="slot-block-'+key+'">'
        +'<input type="checkbox" id="slot_'+di+'_'+s+'" name="req-slots" value="'+key+'" data-current="'+String(curVal)+'" data-pending="'+(pending?'true':'false')+'"'+(pending||ASTR_REPLACEMENT_ENABLED&&curVal===true?' disabled title="Créneau indisponible pour ce type de demande"':'')+' style="accent-color:#7C3AED;width:13px;height:13px;" onchange="reqToggleVal(this,\''+key+'\')">'
        +'<span style="font-size:10px;font-weight:500;padding:1px 4px;border-radius:3px;background:'+curBg+';color:'+curColor+';">'+slotLabel(s)+'</span>'
        +(pending?'<span title="Demande déjà en attente" style="font-size:10px;">⏳</span>':'')
        +'<span id="valsel_'+key+'" style="display:none;">'+valSelect(key,String(curVal))+'</span>'
        +'</div>';
    }
    slotsHtml+='</div>';

    creneauxHtml+='<div style="margin-bottom:8px;padding:6px 8px;background:var(--bg);border-radius:8px;border:1px solid var(--brd);">'
      +'<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:2px;">'
      +'<span style="font-size:11px;font-weight:600;">'+jour+' <span style="font-weight:400;color:var(--t2);">'+dateStr+'</span></span>'
      +'<div style="display:flex;gap:3px;">'
      +'<button type="button" class="btn sm" style="font-size:9px;padding:1px 5px;" onclick="reqSelectDay('+di+','+nbSlots+',true)">Tout</button>'
      +'<button type="button" class="btn sm" style="font-size:9px;padding:1px 5px;" onclick="reqSelectDay('+di+','+nbSlots+',false)">Aucun</button>'
      +'</div></div>'
      +slotsHtml+'</div>';
  });
  creneauxHtml+='</div>';

  document.getElementById('mt').textContent='Demande de modification de disponibilit\u00e9s';
  document.getElementById('mi').textContent=(u?fullName(u):login)+' \u2014 '+weekLabel(mon);
  document.getElementById('mb').innerHTML=
    '<div>'
    +'<div style="background:#EDE9FE;border-radius:8px;padding:8px 12px;margin-bottom:8px;font-size:12px;color:#5B21B6;">'
    +(ASTR_REPLACEMENT_ENABLED?'Choisissez le type de demande, puis seulement les heures concernées.'
      :'Cochez les cr\u00e9neaux \u00e0 modifier puis indiquez la nouvelle valeur souhait\u00e9e.')+'</div>'
    +(ASTR_REPLACEMENT_ENABLED?'<div class="fg"><div class="fgl">Type de demande</div>'
      +'<select class="fi" id="dispo-req-kind" onchange="reqKindChanged(\''+wk+'\',\''+login+'\')">'
      +'<option value="renfort">Ajouter des disponibilités pour renforcer</option>'
      +'<option value="remplacement">Je ne peux pas assurer mes heures : demander un remplaçant</option>'
      +'<option value="erreur"'+(strongDuty?' disabled':'')+'>Disponibilité saisie par erreur : retirer des heures sans remplaçant</option>'
      +'</select></div>':'')
    +(ASTR_REPLACEMENT_ENABLED&&strongDuty?'<div style="font-size:11px;color:#9A3412;margin:-5px 0 8px;">Astreinte forte : si vous ne pouvez pas assurer vos heures, choisissez un remplaçant.</div>':'')
    // Valeur globale
    +(!ASTR_REPLACEMENT_ENABLED?'<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;padding:6px 10px;background:#F5F3FF;border-radius:8px;border:1px solid #DDD6FE;">'
    +'<span style="font-size:11px;font-weight:600;color:#5B21B6;">Appliquer \u00e0 tous les cr\u00e9neaux coch\u00e9s :</span>'
    +'<button type="button" class="btn sm" style="font-size:10px;background:#22C55E;color:#fff;border-color:#22C55E;" onclick="reqApplyAllVal(\'true\')">Dispo</button>'
    +'<button type="button" class="btn sm" style="font-size:10px;background:#EF4444;color:#fff;border-color:#EF4444;" onclick="reqApplyAllVal(\'false\')">Indispo</button>'
    +'<button type="button" class="btn sm" style="font-size:10px;margin-left:auto;" onclick="reqSelectAll(true)">Tout s\u00e9lectionner</button>'
    +'</div>':'')
    +creneauxHtml
    +(ASTR_REPLACEMENT_ENABLED?'<div class="fg" id="dispo-req-replacement-field" style="display:none;"><div class="fgl">Personne qui accepte de me remplacer</div>'
    +'<select class="fi" id="dispo-req-replacement"><option value="">— Choisir un remplaçant —</option>'
    +sortByName(USERS.filter(function(candidate){return candidate&&candidate.l!==login;}))
      .map(function(candidate){return '<option value="'+escHtml(candidate.l)+'">'+escHtml(fullNameAff(candidate))+'</option>';}).join('')
    +'</select></div>':'')
    +'<div class="fg"><div class="fgl">Motif <span style="font-size:10px;color:var(--t2);font-weight:400;">(optionnel)</span></div>'
    +'<textarea class="fi" id="dispo-req-motif" rows="2" placeholder="Ex: Contrainte professionnelle..." style="resize:vertical;"></textarea></div>'
    +'<div class="brow" style="margin-top:10px;">'
    +'<button class="btn sm" style="background:#7C3AED;color:#fff;" onclick="envoyerDispoRequest(\''+wk+'\',\''+login+'\')">&#x1F4E8; Envoyer la demande</button>'
    +'<button class="btn sm" onclick="cM()">Annuler</button></div></div>';
  document.getElementById('mo').style.display='flex';
  if(ASTR_REPLACEMENT_ENABLED)reqKindChanged(wk,login);
}

function reqToggleVal(cb,key){
  const sel=document.getElementById('valsel_'+key);
  if(sel)sel.style.display=cb.checked?'inline':'none';
  if(ASTR_REPLACEMENT_ENABLED)reqRefreshReplacementCandidates();
}
function astrDispoErrorSlotIsFuture(wk,login,key){
  const parts=/^([0-6])_(\d{1,4})$/.exec(String(key||''));
  const gran=dispoGranularityFor(login);
  if(!parts||!gran||Number(parts[2])>=1440/gran)return false;
  const start=new Date(wk.slice(0,4)+'-'+wk.slice(4,6)+'-'+wk.slice(6,8)+'T00:00:00');
  if(Number.isNaN(start.getTime()))return false;
  start.setDate(start.getDate()+Number(parts[1]));
  start.setMinutes(astrScheduleForWeek(wk).weekStartHour*60+Number(parts[2])*gran);
  return start.getTime()>Date.now();
}
function astrDispoErrorRequesterIsStrong(wk,login){
  if(typeof agaiStationUsesStrongWeak==='function'&&!agaiStationUsesStrongWeak(CURRENT_CASERNE_ID))return false;
  const rotation=PLANNING_ROTATIONS[wk];
  const strongTeamId=Array.isArray(rotation)?rotation[0]:typeof rotation==='string'?rotation:'';
  const members=strongTeamId?getEquipeById(strongTeamId,wk)?.membres:[];
  return Array.isArray(members)&&members.includes(login);
}
function reqKindChanged(wk,login){
  if(!ASTR_REPLACEMENT_ENABLED)return;
  const kindSelect=document.getElementById('dispo-req-kind');
  let kind=kindSelect?.value||'renfort';
  if(kind==='erreur'&&astrDispoErrorRequesterIsStrong(wk,login)){
    kind='remplacement';if(kindSelect)kindSelect.value=kind;
    showToast('En astreinte forte, choisissez une demande avec remplaçant.','warn');
  }
  const field=document.getElementById('dispo-req-replacement-field');
  if(field)field.style.display=kind==='remplacement'?'':'none';
  document.querySelectorAll('input[name="req-slots"]').forEach(function(cb){
    const current=cb.dataset.current;
    cb.disabled=cb.dataset.pending==='true'
      ||(kind==='remplacement'||kind==='erreur'?current!=='true':current==='true')
      ||kind==='erreur'&&!astrDispoErrorSlotIsFuture(wk,login,cb.value);
    if(cb.disabled){cb.checked=false;reqToggleVal(cb,cb.value);}
  });
  reqRefreshReplacementCandidates(wk,login);
}
function reqRefreshReplacementCandidates(wk,login){
  if(!ASTR_REPLACEMENT_ENABLED)return;
  const select=document.getElementById('dispo-req-replacement');
  if(!select||document.getElementById('dispo-req-kind')?.value!=='remplacement')return;
  const slots=Array.from(document.querySelectorAll('input[name="req-slots"]:checked'))
    .map(function(cb){return {key:cb.value,newVal:'false'};});
  const week=wk||select.dataset.week,requester=login||select.dataset.requester;
  if(!week||!requester)return;
  select.dataset.week=week;select.dataset.requester=requester;
  Array.from(select.options).forEach(function(option){
    if(!option.value)return;
    const draft={login:requester,replacementLogin:option.value,slots:slots};
    option.disabled=slots.length>0
      ?!!astrReplacementDraftError(week,draft)
      :!astrReplacementCandidateAllowed(USERS.find(function(user){return user.l===option.value;}),
        week,requester,slots,dispoGranularityFor(requester));
  });
  if(select.selectedOptions[0]?.disabled)select.value='';
}
function reqApplyAllVal(val){
  document.querySelectorAll('input[name="req-slots"]:checked').forEach(function(cb){
    const key=cb.value;
    const sel=document.getElementById('val_'+key);
    if(sel)sel.value=val;
  });
}
function reqSelectDay(di,nbSlots,checked){
  for(let s=0;s<nbSlots;s++){
    const cb=document.getElementById('slot_'+di+'_'+s);
    if(cb&&!cb.disabled){cb.checked=checked;reqToggleVal(cb,di+'_'+s);}
  }
}
function reqSelectAll(checked){
  document.querySelectorAll('input[name="req-slots"]').forEach(function(cb){
    if(!cb.disabled){cb.checked=checked;reqToggleVal(cb,cb.value);}
  });
}

function astrRequestAffectedPiquets(wk,login,slots,granularity){
  const start=astrScheduleForWeek(wk).weekStartHour*60;
  const requested=(slots||[]).filter(function(slot){return slot&&slot.newVal==='false';})
    .map(function(slot){
      const parts=String(slot.key||'').split('_').map(Number);
      if(parts.length!==2||!Number.isInteger(parts[0])||parts[0]<0||parts[0]>6
        ||!Number.isInteger(parts[1])||parts[1]<0)return null;
      const from=parts[0]*1440+start+parts[1]*granularity;
      return [from,from+granularity];
    }).filter(Boolean);
  if(!requested.length)return [];
  return (PIQUETS[wk]||[]).filter(function(p){
    const day=JOURS_FULL.indexOf(p.jour);
    if(day<0||!p.debut||!p.fin)return false;
    const members=p.membres&&p.membres.length?p.membres:[
      p.chefAgres?{login:p.chefAgres}:null,p.conducteur?{login:p.conducteur}:null,
      p.chefEquipe?{login:p.chefEquipe}:null,p.stagiaire?{login:p.stagiaire}:null
    ].filter(Boolean);
    return members.some(function(member){
      if(member.login!==login)return false;
      const begin=member.hDebut||p.debut,end=member.hFin||p.fin;
      const effectiveDay=day+(timeToMin(begin)<start?1:0);
      const range=piquetToAbsRangeIdx(effectiveDay,begin,end);
      return requested.some(function(slot){return slot[0]<range[1]&&range[0]<slot[1];});
    });
  });
}

// La qualification exigée dépend de la place réellement occupée dans le
// piquet. Tous les agents peuvent conduire le VTU ; un CA doit rester un CA.
function astrReplacementLevel(user){
  if(!user)return 0;
  const functionName=(user.fonction2&&['Chef de centre','Adjoint au chef de centre','Chef de corps','Responsable formation'].includes(user.fonction)
    ?user.fonction2:user.fonction||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  let level=functionName.includes('tout engin')?4:functionName.includes('agres')?3
    :functionName.includes('chef d')&&functionName.includes('equipe')?2
    :functionName.includes('stagiaire')?0:1;
  if(user.fonction==='Chef de centre'||user.fonction==='Adjoint au chef de centre')level=Math.max(level,3);
  if(typeof isChefAgresByGrade==='function'&&isChefAgresByGrade(user))level=Math.max(level,3);
  return level;
}
function astrReplacementRequiredLevel(wk,login,slots,granularity){
  const piquets=astrRequestAffectedPiquets(wk,login,slots,granularity);
  if(!piquets.length)return astrReplacementLevel(USERS.find(function(user){return user.l===login;}));
  let level=1;
  piquets.forEach(function(p){
    const members=p.membres&&p.membres.length?p.membres:[
      p.chefAgres?{role:"Chef d'agrès",login:p.chefAgres}:null,
      p.conducteur?{role:'Conducteur',login:p.conducteur}:null,
      p.chefEquipe?{role:"Chef d'équipe",login:p.chefEquipe}:null,
      p.stagiaire?{role:'Équipier',login:p.stagiaire}:null
    ].filter(Boolean);
    members.filter(function(member){return member.login===login;}).forEach(function(member){
      const role=String(member.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      if(role.includes('agres'))level=Math.max(level,3);
      else if(role.includes('chef')&&role.includes('equipe'))level=Math.max(level,2);
    });
  });
  return level;
}
function astrReplacementCandidateAllowed(candidate,wk,login,slots,granularity){
  return !!candidate&&candidate.l!==login
    &&astrReplacementLevel(candidate)>=astrReplacementRequiredLevel(wk,login,slots,granularity);
}

// Aperçu pur de la relève : on ne change que les heures demandées, sans
// réécrire le piquet initial tant que le serveur n'a pas validé la transaction.
function astrProjectReplacementPiquets(wk,request){
  if(!request||!request.login||!request.replacementLogin)throw new Error('Remplaçant manquant.');
  const gran=dispoGranularityFor(request.login);
  const weekStart=astrScheduleForWeek(wk).weekStartHour*60;
  const ranges=(request.slots||[]).filter(function(slot){return slot&&slot.newVal==='false';})
    .map(function(slot){
      const parts=String(slot.key||'').split('_').map(Number);
      if(parts.length!==2||!Number.isInteger(parts[0])||parts[0]<0||parts[0]>6
        ||!Number.isInteger(parts[1])||parts[1]<0||parts[1]>=1440/gran)return null;
      const from=parts[0]*1440+weekStart+parts[1]*gran;
      return [from,from+gran];
    }).filter(Boolean);
  const clock=function(minute){const local=((minute%1440)+1440)%1440;return pad(Math.floor(local/60))+':'+pad(local%60);};
  let changed=0;
  const next=(PIQUETS[wk]||[]).map(function(original){
    const p=JSON.parse(JSON.stringify(original));
    const day=JOURS_FULL.indexOf(p.jour);
    if(day<0||!p.debut||!p.fin)return p;
    const members=Array.isArray(p.membres)&&p.membres.length?p.membres:[
      p.chefAgres?{role:"Chef d'agrès",login:p.chefAgres,hDebut:p.debut,hFin:p.fin}:null,
      p.conducteur?{role:'Conducteur',login:p.conducteur,hDebut:p.debut,hFin:p.fin}:null,
      p.chefEquipe?{role:"Chef d'équipe",login:p.chefEquipe,hDebut:p.debut,hFin:p.fin}:null,
      p.stagiaire?{role:'Équipier',login:p.stagiaire,hDebut:p.debut,hFin:p.fin}:null
    ].filter(Boolean);
    const projected=[];
    let touched=false;
    members.forEach(function(member){
      if(member.login!==request.login){projected.push(member);return;}
      const fromClock=member.hDebut||p.debut,toClock=member.hFin||p.fin;
      const effectiveDay=day+(timeToMin(fromClock)<weekStart?1:0);
      const [from,to]=piquetToAbsRangeIdx(effectiveDay,fromClock,toClock);
      const overlaps=ranges.map(function(range){return [Math.max(from,range[0]),Math.min(to,range[1])];})
        .filter(function(range){return range[1]>range[0];});
      if(!overlaps.length){projected.push(member);return;}
      touched=true;
      const cuts=[...new Set([from,to].concat(overlaps.flat()))].sort(function(a,b){return a-b;});
      const segments=[];
      for(let i=0;i<cuts.length-1;i++){
        const assigned=overlaps.some(function(range){return range[0]<=cuts[i]&&cuts[i+1]<=range[1];})
          ?request.replacementLogin:request.login;
        const prior=segments[segments.length-1];
        if(prior&&prior.login===assigned&&prior.to===cuts[i])prior.to=cuts[i+1];
        else segments.push({login:assigned,from:cuts[i],to:cuts[i+1]});
      }
      segments.forEach(function(segment){
        projected.push(Object.assign({},member,{login:segment.login,
          hDebut:segment.from===from?fromClock:clock(segment.from),
          hFin:segment.to===to?toClock:clock(segment.to)}));
      });
    });
    if(!touched)return p;
    changed++;
    p.membres=projected;
    [['chefAgres','agres'],['conducteur','conducteur'],['chefEquipe','chef'],['stagiaire','equipier']]
      .forEach(function(entry){
        if(p[entry[0]]!==request.login)return;
        const stillPresent=projected.some(function(member){
          const role=String(member.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
          return member.login===request.login&&(entry[0]==='chefEquipe'
            ?role.includes('chef')&&role.includes('equipe'):role.includes(entry[1]));
        });
        if(!stillPresent)p[entry[0]]=request.replacementLogin;
      });
    // La V41 calcule l'avertissement depuis les membres ; effacer l'ancienne
    // phrase générée, dont les heures peuvent être devenues inexactes.
    if(String(p.note||'').startsWith('Présence partielle : '))p.note='';
    return p;
  });
  return {piquets:next,changed:changed};
}

// Convertir les heures demandées vers la granularité de l'équipe du
// remplaçant. Refuser une plage qui exigerait de lui ajouter des heures non
// demandées (ex. 30 minutes remplacées dans une grille d'une heure).
function astrReplacementCandidateKeys(request){
  const sourceGran=dispoGranularityFor(request.login);
  const targetGran=dispoGranularityFor(request.replacementLogin);
  if(!sourceGran||!targetGran||!Array.isArray(request.slots))return null;
  const intervals=request.slots.map(function(slot){
    const match=/^(\d+)_(\d+)$/.exec(String(slot.key||''));
    if(!match||Number(match[1])>6||Number(match[2])>=1440/sourceGran)return null;
    const begin=Number(match[1])*1440+Number(match[2])*sourceGran;
    return [begin,begin+sourceGran];
  });
  if(intervals.some(function(interval){return !interval;}))return null;
  intervals.sort(function(a,b){return a[0]-b[0];});
  const merged=[];
  intervals.forEach(function(interval){
    const prior=merged[merged.length-1];
    if(prior&&interval[0]<=prior[1])prior[1]=Math.max(prior[1],interval[1]);
    else merged.push(interval.slice());
  });
  const targetPerDay=1440/targetGran,keys=[];
  for(const range of merged){
    if(range[0]%targetGran||range[1]%targetGran)return null;
    for(let minute=range[0];minute<range[1];minute+=targetGran){
      const index=minute/targetGran;
      keys.push(Math.floor(index/targetPerDay)+'_'+(index%targetPerDay));
    }
  }
  return keys;
}

// Contrôles d'aperçu uniquement. Ils sont refaits sur les lignes verrouillées
// par le serveur au moment de la validation définitive de la relève.
function astrReplacementDraftError(wk,request){
  if(!request||!request.login||!request.replacementLogin||request.login===request.replacementLogin)
    return 'Choisissez un remplaçant distinct.';
  const gran=dispoGranularityFor(request.login);
  const slots=request.slots||[];
  if(!slots.length||slots.length>7*1440/gran
    ||new Set(slots.map(function(slot){return slot.key;})).size!==slots.length
    ||slots.some(function(slot){
      const match=/^(\d+)_(\d+)$/.exec(String(slot.key||''));
      return !match||Number(match[1])>6||Number(match[2])>=1440/gran||slot.newVal!=='false';
    }))return 'Sélectionnez des heures de relève valides et distinctes.';
  const candidate=USERS.find(function(user){return user&&user.l===request.replacementLogin;});
  if(!astrReplacementCandidateAllowed(candidate,wk,request.login,slots,gran))
    return 'Le remplaçant ne possède pas la qualification nécessaire.';
  if(slots.some(function(slot){return DISPOS[wk]?.[request.login]?.[slot.key]!==true;}))
    return 'Certaines heures ne sont plus disponibles pour le demandeur.';
  const candidateKeys=astrReplacementCandidateKeys(request);
  if(!candidateKeys)return 'Les heures demandées ne correspondent pas à la grille du remplaçant.';
  const candidateGran=dispoGranularityFor(request.replacementLogin);
  if(candidateKeys.some(function(key){return !personnelDispoKeyAllowed(wk,request.replacementLogin,key,candidateGran);}))
    return 'Le remplaçant est absent ou en formation sur ces heures.';
  const projected=astrProjectReplacementPiquets(wk,request);
  const weekStart=astrScheduleForWeek(wk).weekStartHour*60;
  const occupied=[];
  projected.piquets.forEach(function(p){
    const day=JOURS_FULL.indexOf(p.jour);
    if(day<0)return;
    const members=Array.isArray(p.membres)&&p.membres.length?p.membres:[
      p.chefAgres?{login:p.chefAgres}:null,p.conducteur?{login:p.conducteur}:null,
      p.chefEquipe?{login:p.chefEquipe}:null,p.stagiaire?{login:p.stagiaire}:null
    ].filter(Boolean);
    members.filter(function(member){return member.login===request.replacementLogin;}).forEach(function(member){
      const begin=member.hDebut||p.debut,end=member.hFin||p.fin;
      if(!begin||!end)return;
      const effectiveDay=day+(timeToMin(begin)<weekStart?1:0);
      occupied.push(piquetToAbsRangeIdx(effectiveDay,begin,end));
    });
  });
  occupied.sort(function(a,b){return a[0]-b[0]||a[1]-b[1];});
  if(occupied.some(function(range,index){return index>0&&range[0]<occupied[index-1][1];}))
    return 'Le remplaçant figure déjà sur un autre départ aux mêmes heures.';
  return '';
}

function envoyerDispoRequest(wk,login){
  const kind=ASTR_REPLACEMENT_ENABLED?(document.getElementById('dispo-req-kind')?.value||'renfort'):'modification';
  const motif=document.getElementById('dispo-req-motif')?.value.trim()||'';
  const replacementLogin=kind==='remplacement'?document.getElementById('dispo-req-replacement')?.value||'':'';
  const checkedSlots=Array.from(document.querySelectorAll('input[name="req-slots"]:checked'));
  if(!checkedSlots.length){showToast('S\u00e9lectionnez au moins un cr\u00e9neau.','warn');return;}

  const gran=dispoGranularityFor(login);
  const startHour=astrScheduleForWeek(wk).weekStartHour;
  const mon=new Date(wk.slice(0,4)+'-'+wk.slice(4,6)+'-'+wk.slice(6,8));
  const MOIS_FR=['janv.','f\u00e9vr.','mars','avr.','mai','juin','juil.','ao\u00fbt','sept.','oct.','nov.','d\u00e9c.'];

  // Récupérer les slots avec leur valeur souhaitée
  const slots=checkedSlots.map(function(cb){
    const key=cb.value;
    const sel=document.getElementById('val_'+key);
    const newVal=ASTR_REPLACEMENT_ENABLED?(kind==='remplacement'||kind==='erreur'?'false':'true'):(sel?sel.value:'true');
    return {key:key,newVal:newVal};
  });
  if(slots.some(function(slot){return slot.newVal==='true'&&!personnelDispoKeyAllowed(wk,login,slot.key,gran);})){showToast('Disponibilité impossible pendant une absence ou une sortie du personnel.','warn');return;}
  if(replacementLogin&&(!USERS.some(function(user){return user&&user.l===replacementLogin;})||replacementLogin===login)){
    showToast('Choisissez un autre agent de cette caserne comme remplaçant.','warn');return;
  }
  if(kind==='remplacement'){
    const error=astrReplacementDraftError(wk,{login:login,replacementLogin:replacementLogin,slots:slots});
    if(error){showToast(error,'warn');return;}
  }
  if(kind==='erreur'){
    if(astrDispoErrorRequesterIsStrong(wk,login)){
      showToast('En astreinte forte, choisissez une demande avec remplaçant.','warn');return;
    }
    if(wk<weekKey(getMondayOfWeek(0))){showToast('Une semaine passée ne peut pas être corrigée par cette demande.','warn');return;}
    if(slots.some(function(slot){return !astrDispoErrorSlotIsFuture(wk,login,slot.key);})){
      showToast('Une disponibilité déjà passée ne peut pas être retirée par cette demande.','warn');return;
    }
    if(slots.some(function(slot){return DISPOS[wk]?.[login]?.[slot.key]!==true;})){
      showToast('Sélectionnez uniquement des heures actuellement disponibles.','warn');return;
    }
  }

  // Grouper par jour pour affichage
  const slotsByDay={};
  slots.forEach(function(s){
    const parts=s.key.split('_');
    const di=parseInt(parts[0]),si=parseInt(parts[1]);
    if(!slotsByDay[di])slotsByDay[di]=[];
    slotsByDay[di].push({s:si,newVal:s.newVal});
  });
  const slotsDetail=Object.keys(slotsByDay).map(function(d){
    const jourDate=new Date(mon);jourDate.setDate(jourDate.getDate()+parseInt(d));
    const dateStr=JOURS_FULL[d]+' '+jourDate.getDate()+' '+MOIS_FR[jourDate.getMonth()];
    const valLabels={'true':'Dispo','false':'Indispo'};
    const heures=slotsByDay[d].map(function(x){
      const totalMin=(startHour*60+x.s*gran)%1440;
      const h=pad(Math.floor(totalMin/60))+'h'+(totalMin%60?pad(totalMin%60):'');
      return h+' \u2192 '+valLabels[x.newVal];
    }).join(', ');
    return {jour:dateStr,heures:heures,slots:slotsByDay[d]};
  });

  if(!DISPO_REQUESTS[wk])DISPO_REQUESTS[wk]=[];
  // Chaque demande a sa propre ligne serveur : une demande oubliée ne doit
  // jamais annuler les précédentes encore en attente.
  const pendingKeys=new Set(DISPO_REQUESTS[wk].filter(function(r){
    return r&&r.login===login&&dispoRequestIsPending(r);
  }).flatMap(function(r){return (r.slots||[]).map(function(slot){return slot.key;});}));
  if(slots.some(function(slot){return pendingKeys.has(slot.key);})){showToast('Un de ces créneaux fait déjà l’objet d’une demande en attente. Choisissez seulement les créneaux à ajouter.','warn');return;}
  const requesterTeam=getEquipeOfUser(login,wk);
  const rotation=PLANNING_ROTATIONS[wk];
  const strongTeamId=Array.isArray(rotation)?rotation[0]:typeof rotation==='string'?rotation:'';
  const strongTeam=strongTeamId?getEquipeById(strongTeamId,wk):null;
  const replacementTeam=replacementLogin?getEquipeOfUser(replacementLogin,wk):null;
  const notifiedLogins=[...new Set([requesterTeam?.resp,strongTeam?.resp,replacementTeam?.resp].filter(Boolean))];
  DISPO_REQUESTS[wk].push({
    id:'dr_'+Date.now()+'_'+Math.random().toString(36).slice(2,8),
    caserneId:CURRENT_CASERNE_ID,login:login,wk:wk,motif:motif,kind:kind,replacementLogin:replacementLogin,
    notifiedLogins:notifiedLogins,
    slots:slots,slotsDetail:slotsDetail,
    hDemande:getHHMM(N()),dateDemande:getDS(N()),
    statut:'en-attente',reponduPar:null,hReponse:null
  });
  saveData();cM();rAstrDispo();
  showToast('Demande conservée sur cet appareil ; envoi au serveur en cours.','info');
}

function dispoRequestIsPending(request){
  return !!request&&['en-attente','en-attente-responsable'].includes(request.statut);
}
function dispoRequestDecisionScope(request,wk,viewerLogin){
  if(!request||!viewerLogin)return false;
  if(request.kind==='remplacement'&&request.replacementLogin===viewerLogin)return true;
  if(isAdminModeActive())return true;
  if(!isRespEquipe())return false;
  const requesterTeam=getEquipeOfUser(request.login,wk);
  const rotation=PLANNING_ROTATIONS[wk];
  const strongTeamId=Array.isArray(rotation)?rotation[0]:typeof rotation==='string'?rotation:'';
  const strongTeam=strongTeamId?getEquipeById(strongTeamId,wk):null;
  const replacementTeam=request.replacementLogin?getEquipeOfUser(request.replacementLogin,wk):null;
  return (Array.isArray(request.notifiedLogins)&&request.notifiedLogins.includes(viewerLogin))
    ||requesterTeam?.resp===viewerLogin||strongTeam?.resp===viewerLogin||replacementTeam?.resp===viewerLogin;
}
function dispoRequestInCurrentStation(request){
  return !!request&&(!request.caserneId||request.caserneId===CURRENT_CASERNE_ID)
    &&USERS.some(function(user){return user&&user.l===request.login
      &&(!user.caserneId||user.caserneId===CURRENT_CASERNE_ID);});
}
function dispoRequestVisibleTo(request,wk,viewerLogin){
  if(!dispoRequestInCurrentStation(request)||!viewerLogin)return false;
  // Tous les vrais responsables de la caserne consultent les demandes en
  // mode normal ; la consultation ne donne pas le droit de les décider.
  return dispoRequestDecisionScope(request,wk,viewerLogin)
    ||viewerLogin===CU?.l&&isRespEquipe();
}
function dispoRequestCanRespond(request,wk,viewerLogin){
  if(!dispoRequestInCurrentStation(request)||!dispoRequestIsPending(request)
    ||!viewerLogin||viewerLogin!==CU?.l||!dispoRequestDecisionScope(request,wk,viewerLogin))return false;
  if(typeof ASTR_REPLACEMENT_ENABLED!=='undefined'&&ASTR_REPLACEMENT_ENABLED){
    if(request.kind==='erreur')return request.statut==='en-attente'&&astrReplacementStrongLead(wk)===viewerLogin;
    if(request.kind==='remplacement')return request.statut==='en-attente'&&request.replacementLogin===viewerLogin
      ||request.statut==='en-attente-responsable'&&astrReplacementStrongLead(wk)===viewerLogin;
  }
  return true;
}
function getDispoRequestsBadge(wk){
  if(!DISPO_REQUESTS[wk])return 0;
  if(!isRespEquipe()&&!hasRight('Administration')&&!isSuperAdmin()
    &&!(ASTR_REPLACEMENT_ENABLED&&(DISPO_REQUESTS[wk]||[]).some(function(request){
      return request&&request.kind==='remplacement'&&request.replacementLogin===CU?.l;
    })))return 0;
  return DISPO_REQUESTS[wk].filter(function(r){
    if(!dispoRequestIsPending(r))return false;
    return (!r.caserneId||r.caserneId===CURRENT_CASERNE_ID)
      &&USERS.some(function(user){return user&&user.l===r.login;})
      &&dispoRequestVisibleTo(r,wk,CU.l);
  }).length;
}

function astrReplacementStrongLead(wk){
  const rotation=PLANNING_ROTATIONS[wk];
  const teamId=Array.isArray(rotation)?rotation[0]:typeof rotation==='string'?rotation:'';
  return teamId?getEquipeById(teamId,wk)?.resp||'':'';
}
async function astrRespondReplacementRequest(wk,req,reponse){
  if(!ASTR_REPLACEMENT_ENABLED||!USE_RECORDS||!CU||!CURRENT_CASERNE_ID
    ||typeof _agaiAuthAccessToken!=='function'||!_agaiAuthAccessToken()){
    showToast('Relève indisponible : connexion au serveur requise. Aucune donnée modifiée.','warn');return;
  }
  const candidateStep=req.statut==='en-attente'&&CU.l===req.replacementLogin;
  const leaderStep=req.statut==='en-attente-responsable'
    &&CU.l===astrReplacementStrongLead(wk);
  if(!candidateStep&&!leaderStep){
    showToast('Cette demande attend la réponse de la personne concernée.','warn');return;
  }
  const cid=CURRENT_CASERNE_ID;
  const affectedIds=[_rcId(cid,'dispoRequest',req.id)];
  if(leaderStep)affectedIds.push(_rcId(cid,'config','main'),
    _rcId(cid,'dispo',wk+RC_SEP+req.login),
    _rcId(cid,'dispo',wk+RC_SEP+req.replacementLogin));
  const affected=new Set(affectedIds);
  let queuedRows;
  try{queuedRows=await _rcOutboxGetRows();}
  catch(error){showToast('File locale indisponible : aucune relève envoyée.','warn');return;}
  if(_rcSaving||_rcPulling||affectedIds.some(function(id){return _rcPendingDirty.has(id);})
    ||queuedRows.some(function(row){return row&&affected.has(row.id);})){
    showToast('Synchronisation en cours sur cette demande ou ces piquets. Attendez Sync OK.','warn');return;
  }
  const endpoint=SB_URL+'/rest/v1/rpc/'
    +(candidateStep?'agai_confirm_dispo_replacement':'agai_resolve_dispo_replacement');
  const payload={p_request_id:affectedIds[0],p_decision:reponse};
  if(leaderStep)payload.p_expected_piquets=PIQUETS[wk]||[];
  let response;
  try{
    response=await _agaiFetchWithTimeout(endpoint,{
      method:'POST',headers:_sbHeaders,body:JSON.stringify(payload)
    },45000);
  }catch(error){
    await _rcPull(true,false,true);
    showToast('Réponse réseau incertaine : vérifiez l’état de la demande avant de réessayer.','warn');return;
  }
  if(!response.ok){
    const detail=String(await response.text()||'');
    if(/AGAI_REPLACEMENT_(?:PIQUET_REVISION_CONFLICT|REVISION_CONFLICT|SOURCE_CHANGED)/.test(detail)){
      await _rcPull(true,false,true);
      showToast('Les disponibilités ou piquets ont changé. Vérifiez la demande actualisée.','warn');
    }else showToast('Relève refusée par le serveur (HTTP '+response.status+'). Aucune donnée locale modifiée.','warn');
    return;
  }
  let result;
  try{result=await response.json();}
  catch(error){
    await _rcPull(true,false,true);
    showToast('Réponse serveur illisible. Vérifiez la demande actualisée.','warn');return;
  }
  const confirmed=leaderStep?result&&result.request:result;
  if(!confirmed||confirmed.id!==req.id||confirmed.wk!==wk){
    await _rcPull(true,false,true);
    showToast('Réponse serveur incomplète. Vérifiez la demande actualisée.','warn');return;
  }
  const index=DISPO_REQUESTS[wk].findIndex(function(item){return item&&item.id===req.id;});
  if(index>=0)DISPO_REQUESTS[wk][index]=confirmed;
  if(leaderStep&&reponse==='accepte'){
    if(!result.sourceDispo||!result.candidateDispo||!Array.isArray(result.piquets)){
      await _rcPull(true,false,true);
      showToast('Relève enregistrée ; vérification des piquets en cours.','info');return;
    }
    if(!DISPOS[wk])DISPOS[wk]={};
    DISPOS[wk][req.login]=result.sourceDispo.slots;
    DISPOS[wk][req.replacementLogin]=result.candidateDispo.slots;
    PIQUETS[wk]=result.piquets;
    if(Number.isSafeInteger(result.piquetRevision)&&result.piquetRevision>=0){
      PIQUETS._replacementRevision=result.piquetRevision;
    }
    if(Array.isArray(result.piquetLog)){
      if(!PIQUETS._log)PIQUETS._log={};
      PIQUETS._log[wk]=result.piquetLog;
    }
    if(CD()){CD().dispos=DISPOS;CD().piquets=PIQUETS;}
  }
  try{_writeLocalCache(_buildDataObject());}catch(error){}
  rAstrDispo();
  if(leaderStep)rAstrPiquets();
  await _rcPull(true,false,true);
  showToast(candidateStep&&reponse==='accepte'?'Accord transmis au responsable de l’astreinte forte.'
    :reponse==='refuse'?'Demande refusée et tracée.':'Relève validée et piquets mis à jour.','success');
}

async function astrRespondDispoErrorRequest(wk,req,reponse){
  if(!USE_RECORDS||!CU||!CURRENT_CASERNE_ID||!_agaiAuthAccessToken()
    ||CU.l!==astrReplacementStrongLead(wk)){
    showToast('Seul le responsable de l’astreinte forte peut décider de cette correction.','warn');return;
  }
  const cid=CURRENT_CASERNE_ID;
  const requestId=_rcId(cid,'dispoRequest',req.id);
  const affectedIds=[requestId,_rcId(cid,'config','main'),
    _rcId(cid,'dispo',wk+RC_SEP+req.login)];
  let queuedRows;
  try{queuedRows=await _rcOutboxGetRows();}
  catch(error){showToast('File locale indisponible : aucune correction envoyée.','warn');return;}
  const affected=new Set(affectedIds);
  if(_rcSaving||_rcPulling||affectedIds.some(function(id){return _rcPendingDirty.has(id);})
    ||queuedRows.some(function(row){return row&&affected.has(row.id);})){
    showToast('Synchronisation en cours sur la demande ou les piquets. Attendez Sync OK.','warn');return;
  }
  let response;
  try{
    response=await _agaiFetchWithTimeout(SB_URL+'/rest/v1/rpc/agai_resolve_dispo_error',{
      method:'POST',headers:_sbHeaders,
      body:JSON.stringify({p_request_id:requestId,p_decision:reponse,
        p_expected_piquets:PIQUETS[wk]||[]})
    },45000);
  }catch(error){
    await _rcPull(true,false,true);
    showToast('Réponse réseau incertaine : vérifiez la demande avant de réessayer.','warn');return;
  }
  if(!response.ok){
    const detail=String(await response.text()||'');
    if(/AGAI_DISPO_ERROR_(?:SOURCE_CHANGED|PIQUET_REVISION_CONFLICT|REVISION_CONFLICT)/.test(detail)){
      await _rcPull(true,false,true);
      showToast('La disponibilité ou les piquets ont changé. Vérifiez la demande actualisée.','warn');
    }else if(/AGAI_DISPO_ERROR_PAST_SLOT/.test(detail)){
      showToast('Les heures concernées ont déjà commencé : cette demande ne peut plus modifier le piquet.','warn');
    }else if(/AGAI_DISPO_ERROR_STRONG_REQUIRES_REPLACEMENT/.test(detail)){
      await _rcPull(true,false,true);
      showToast('Astreinte forte : cette erreur doit passer par une demande avec remplaçant.','warn');
    }else showToast('Correction refusée par le serveur (HTTP '+response.status+'). Aucune donnée locale modifiée.','warn');
    return;
  }
  let result;
  try{result=await response.json();}
  catch(error){await _rcPull(true,false,true);showToast('Réponse serveur illisible. Vérifiez la demande.','warn');return;}
  if(!result||!result.request||result.request.id!==req.id||result.request.wk!==wk){
    await _rcPull(true,false,true);showToast('Réponse serveur incomplète. Vérifiez la demande.','warn');return;
  }
  const index=(DISPO_REQUESTS[wk]||[]).findIndex(function(item){return item&&item.id===req.id;});
  if(index>=0)DISPO_REQUESTS[wk][index]=result.request;
  if(reponse==='accepte'){
    if(!result.sourceDispo||!Array.isArray(result.piquets)){
      await _rcPull(true,false,true);
      showToast('Correction enregistrée ; vérification des piquets en cours.','info');return;
    }
    if(!DISPOS[wk])DISPOS[wk]={};
    DISPOS[wk][req.login]=result.sourceDispo.slots;
    PIQUETS[wk]=result.piquets;
    if(Number.isSafeInteger(result.piquetRevision)&&result.piquetRevision>=0)
      PIQUETS._replacementRevision=result.piquetRevision;
    if(Array.isArray(result.piquetLog)){
      if(!PIQUETS._log)PIQUETS._log={};
      PIQUETS._log[wk]=result.piquetLog;
    }
    if(CD()){CD().dispos=DISPOS;CD().piquets=PIQUETS;}
  }
  try{_writeLocalCache(_buildDataObject());}catch(error){}
  rAstrDispo();rAstrPiquets();
  await _rcPull(true,false,true);
  showToast(reponse==='accepte'
    ?'Erreur corrigée : seules les heures demandées ont été retirées. Vérifiez les piquets à compléter.'
    :'Demande refusée et tracée.','success');
}

function repondreDispoRequest(wk,reqId,reponse){
  if(!DISPO_REQUESTS[wk])return;
  const req=DISPO_REQUESTS[wk].find(function(r){return r.id===reqId;});
  if(!req)return;
  if(!dispoRequestCanRespond(req,wk,CU?.l)){
    showToast('Demande consultable. La réponse reste réservée au responsable concerné ou au mode administrateur autorisé. Aucune donnée modifiée.','warn');return;
  }
  if(req.kind==='remplacement'&&ASTR_REPLACEMENT_ENABLED){
    astrRespondReplacementRequest(wk,req,reponse);return;
  }
  if(req.kind==='erreur'&&ASTR_REPLACEMENT_ENABLED){
    astrRespondDispoErrorRequest(wk,req,reponse);return;
  }
  if(reponse==='accepte'&&req.replacementLogin){
    showToast('Relève non appliquée : la validation atomique avec les piquets doit être disponible sur le serveur. Aucune donnée modifiée.','warn');
    return;
  }
  if(reponse==='accepte'){
    const gran=dispoGranularityFor(req.login);
    if((req.slots||[]).some(function(slot){return slot&&slot.newVal==='true'&&!personnelDispoKeyAllowed(wk,req.login,slot.key,gran);})){showToast('Demande refusée : la situation du personnel interdit ces disponibilités.','warn');return;}
  }
  req.statut=reponse;
  req.reponduPar=CU.l;
  req.hReponse=getHHMM(N());
  req.dateReponse=getDS(N());
  // Si accepté → appliquer les valeurs demandées
  if(reponse==='accepte'){
    if(!DISPOS[wk])DISPOS[wk]={};
    if(!DISPOS[wk][req.login])DISPOS[wk][req.login]={};
    const changedKeys=[];
    (req.slots||[]).forEach(function(s){
      const key=typeof s==='string'?s:s.key;
      const newVal=typeof s==='object'?s.newVal:'true';
      if(newVal==='true'||newVal==='false'){DISPOS[wk][req.login][key]=newVal==='true';changedKeys.push(key);}
    });
    markDispoSlotsChanged(wk,req.login,changedKeys);
    // Sauvegarder les dispos dans la caserne
    if(CD())CD().dispos=DISPOS;
  }
  saveData();rAstrDispo();
  showToast('Réponse conservée sur cet appareil ; envoi au serveur en cours.','info');
}

function toggleDispoUnlock(wk){
  if(!isSuperAdmin())return;
  const wasLocked=!DISPOS_UNLOCKED[wk];
  if(DISPOS_UNLOCKED[wk])delete DISPOS_UNLOCKED[wk];
  else DISPOS_UNLOCKED[wk]=true;
  saveData();
  // Rafraîchir les deux vues
  try{rAstrDispo();}catch(e){}
  try{rAstrPlanning();}catch(e){}
  showToast(wasLocked?'Semaine d\u00e9verrouill\u00e9e pour modification':'Semaine reverrouillee','success');
}

function getDeadlineDate(weekOffset,customDl){
  // La deadline est le jour dl.dayOfWeek de la SEMAINE PRÉCÉDANT la semaine concernée
  const dl=customDl||ASTR_CONFIG.deadline;
  const weekStart=getMondayOfWeek(weekOffset); // début de la semaine concernée
  // Semaine précédente = weekStart - 7 jours
  const prevWeekStart=new Date(weekStart);prevWeekStart.setDate(prevWeekStart.getDate()-7);
  // Trouver le jour dl.dayOfWeek dans cette semaine précédente
  const startDay=ASTR_CONFIG.weekStartDay??1;
  let dayOffset=((dl.dayOfWeek-startDay)+7)%7;
  const dlDate=new Date(prevWeekStart);
  dlDate.setDate(dlDate.getDate()+dayOffset);
  dlDate.setHours(dl.hour,dl.minute,59,0);
  return dlDate;
}
function dispoDayLabel(wk,dayIdx,full){
  const value=String(wk||'');
  const start=new Date(Number(value.slice(0,4)),Number(value.slice(4,6))-1,Number(value.slice(6,8)));
  start.setDate(start.getDate()+Number(dayIdx||0));
  return jourLabel(dayIdx,!!full)+' '+pad(start.getDate())+'/'+pad(start.getMonth()+1);
}
function personnelPlanningSlotRange(wk,dayIdx,minute,duration){
  const key=String(wk||'');
  if(!/^\d{8}$/.test(key)||!Number.isInteger(dayIdx)||!Number.isFinite(minute)||!Number.isFinite(duration)||duration<=0)return null;
  const start=new Date(Number(key.slice(0,4)),Number(key.slice(4,6))-1,Number(key.slice(6,8)));
  if(Number.isNaN(start.getTime()))return null;
  start.setDate(start.getDate()+dayIdx);
  start.setMinutes(minute);
  const end=new Date(start);
  end.setMinutes(end.getMinutes()+duration);
  return {start:start.getTime(),end:end.getTime()};
}
function personnelPlanningWeekContext(wk){
  const context={training:new Map(),dates:new Map(),lifecycle:new Map(),users:new Map()};
  const range=personnelPlanningSlotRange(wk,0,0,8*1440);if(!range)return context;
  personnelScheduleRecords().forEach(function(source){
    if(!['Formation','Formation formateur'].includes(source.kind))return;
    const windows=personnelScheduleWindows(source.kind,source.record,range.start,range.end);
    if(!windows.length)return;
    const title=source.record.titre||source.record.theme||source.kind;
    personnelScheduleLogins(source.kind,source.record).forEach(function(login){
      if(!context.training.has(login))context.training.set(login,[]);
      windows.forEach(function(window){context.training.get(login).push({start:window.start,end:window.end,label:'En formation — '+title});});
    });
  });
  return context;
}
function personnelPlanningSlotState(login,start,end,context){
  const day=function(stamp){
    if(!context.dates.has(stamp))context.dates.set(stamp,personnelLocalDate(new Date(stamp)));
    return context.dates.get(stamp);
  };
  const from=day(start),through=day(end-1),key=login+'|'+from+'|'+through;
  if(!context.users.has(login))context.users.set(login,personnelCurrentRecord(login));
  if(!context.lifecycle.has(key)){
    const user=context.users.get(login);
    context.lifecycle.set(key,!!user&&!personnelCanOperateForPeriod(user,from,through));
  }
  if(context.lifecycle.get(key))return {kind:'absence',code:'—',label:'Indisponible — situation du personnel'};
  const training=(context.training.get(login)||[]).find(function(window){return start<window.end&&end>window.start;});
  return training?{kind:'formation',code:'FOR',label:training.label}:null;
}
function personnelPlanningLegendHTML(){
  return '<div class="astr-availability-legend"><span><span class="astr-personnel-unavailable">—</span> Indisponibilité du personnel</span><span><span class="astr-formation">FOR</span> Formation</span></div>';
}
function personnelPlanningCheckContext(wk){
  // Partager les calculs d'une même action, sans conserver un état entre deux mises à jour.
  if(!personnelPlanningCheckContext.cache){
    personnelPlanningCheckContext.cache=new Map();
    Promise.resolve().then(function(){personnelPlanningCheckContext.cache=null;});
  }
  const contexts=personnelPlanningCheckContext.cache;
  if(!contexts.has(wk))contexts.set(wk,personnelPlanningWeekContext(wk));
  return contexts.get(wk);
}
function personnelDispoSlotAllowed(wk,login,dayIdx,slotIdx,granularity,context){
  if(!Number.isInteger(dayIdx)||dayIdx<0||dayIdx>6||!Number.isInteger(slotIdx)||slotIdx<0)return false;
  const range=personnelPlanningSlotRange(wk,dayIdx,astrScheduleForWeek(wk).weekStartHour*60+slotIdx*granularity,granularity);
  if(!range)return false;
  if(PERSONNEL_ONLINE_GATE&&!personnelCurrentRecord(login))return false;
  return !personnelPlanningSlotState(login,range.start,range.end,context||personnelPlanningCheckContext(wk));
}
function personnelDispoKeyAllowed(wk,login,key,granularity){
  const match=/^(\d+)_(\d+)$/.exec(String(key||''));
  return !!match&&personnelDispoSlotAllowed(wk,login,Number(match[1]),Number(match[2]),granularity);
}
function personnelPiquetMemberAllowed(wk,login,jour,debut,fin){
  if(!PERSONNEL_ONLINE_GATE)return true;
  const user=personnelCurrentRecord(login);
  if(!user||!/^\d{8}$/.test(String(wk||''))||!/^\d{2}:\d{2}$/.test(String(debut||''))||!/^\d{2}:\d{2}$/.test(String(fin||'')))return false;
  const dayIdx=Array.from({length:7},function(_,idx){return idx;}).find(function(idx){return jourLabel(idx,true)===jour;});
  if(dayIdx===undefined)return false;
  const start=new Date(Number(wk.slice(0,4)),Number(wk.slice(4,6))-1,Number(wk.slice(6,8)));
  start.setDate(start.getDate()+dayIdx+(timeToMin(debut)<astrScheduleForWeek(wk).weekStartHour*60?1:0));
  start.setHours(Number(debut.slice(0,2)),Number(debut.slice(3,5)),0,0);
  const end=new Date(start);
  end.setHours(Number(fin.slice(0,2)),Number(fin.slice(3,5)),0,0);
  if(end<=start)end.setDate(end.getDate()+1);
  end.setMilliseconds(end.getMilliseconds()-1);
  return personnelCanOperateForPeriod(user,personnelLocalDate(start),personnelLocalDate(end));
}
function renderDispoAgentBlock(login,wk,isResp,isAdmin,pastDeadline,astrDispoWeek,myEq,availabilityContext){
  if(!canReadAstrDispo(wk,login))return '';
  const availability=availabilityContext||personnelPlanningWeekContext(wk);
  const u=USERS.find(x=>x.l===login)||{prenom:login,nom:''};
  const eq=getEquipeOfUser(login,wk)||(myEq&&myEq.membres&&myEq.membres.includes(login)?myEq:null);
  const agGran=dispoGranularityFor(login,wk);
  const isMe=login===CU.l;
  const isFuture=astrDispoWeek>=1;
  const isCurrent=astrDispoWeek===0;
  const isPast=astrDispoWeek<0;
  const isSA=isSuperAdmin();
  const isUnlocked=DISPOS_UNLOCKED[wk]===true;
  // Règles :
  // Passées : seul superadmin avec déverrouillage explicite
  // Courante : resp/admin/SA uniquement
  // Futures : tout le monde si deadline non dépassée
  const isValidated=isDispoValidated(wk);
  const isAgentUnlocked=isMe&&(DISPOS_UNLOCKED[wk+'_agents']||[]).includes(login);
  // Si semaine validée → seul superadmin ou agent déverrouillé par resp peut modifier
  const canEdit=isValidated
    ? (isSA&&isUnlocked)||isAgentUnlocked
    : isPast
      ? (isSA&&isUnlocked)||isAgentUnlocked
      : isCurrent
        ? (isResp||isAdmin||isSA)
        : (isMe?(isFuture&&!pastDeadline):(isResp||isAdmin||isSA));
  if(!DISPOS[wk])DISPOS[wk]={};
  if(!DISPOS[wk][login])DISPOS[wk][login]={};
  let h='';
  h+='<div style="margin-bottom:16px;padding:10px;background:#fff;border-radius:10px;border:1px solid var(--brd);box-sizing:border-box;max-width:100%;">';
  h+=personnelPlanningLegendHTML();
  // En-tête bloc agent
  const pendingCount=isMe?(DISPO_REQUESTS[wk]||[]).filter(function(r){return r.login===login&&dispoRequestIsPending(r);}).length:0;
  h+='<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">'
    +'<div style="font-size:12px;font-weight:600;">'+(isMe?'Mes disponibilit\u00e9s':fullName(u))+'</div>'
    +(eq?'<span class="eq-badge" style="background:'+eq.color+';font-size:10px;padding:2px 7px;">'+eq.nom+'</span>':'')
    +(!canEdit&&isMe&&isValidated?'<span style="background:#FAEEDA;color:#854F0B;border-radius:6px;padding:2px 8px;font-size:10px;">&#x1F512; Semaine valid\u00e9e</span>':'')
    +(!canEdit&&(isCurrent||isPast)&&isMe&&!isValidated?'<span style="background:#FAEEDA;color:#854F0B;border-radius:6px;padding:2px 8px;font-size:10px;">&#x1F512; Semaine verrouill\u00e9e</span>':'')
    // Bouton demande de modif pour l'agent (semaine validée ou courante verrouillée)
    +(!canEdit&&isMe&&(isValidated||isCurrent||isPast)&&!isSA
      ?'<span style="margin-left:auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">'
        +(pendingCount?'<span style="background:#EFF6FF;color:#1D4ED8;border-radius:6px;padding:2px 8px;font-size:10px;">&#x23F3; '+pendingCount+' demande(s) en attente</span>':'')
        +'<button class="btn sm" style="font-size:10px;background:#7C3AED;color:#fff;border-color:#7C3AED;" onclick="showDispoRequestModal(\''+wk+'\',\''+login+'\')">&#x270F; Nouvelle demande</button></span>'
      :'')
    +((canEdit&&!isMe)?'<div style="margin-left:auto;display:flex;gap:4px;">'
      +'<button class="btn sm" style="font-size:10px;padding:2px 7px;" onclick="setAllDispoFor(\''+wk+'\',\''+login+'\',true,\''+(eq?eq.color:'#22C55E')+'\')">&#x2705; Tout</button>'
      +'<button class="btn sm" style="font-size:10px;padding:2px 7px;" onclick="setAllDispoFor(\''+wk+'\',\''+login+'\',false,\''+(eq?eq.color:'#22C55E')+'\')">&#x274C; Rien</button>'
      +'<button class="btn sm" title="Tout effacer" style="font-size:10px;padding:2px 7px;color:#E24B4A;" onclick="clearAllDispoFor(\''+wk+'\',\''+login+'\',\''+(eq?eq.color:'#888')+'\')">&#x1F5D1;</button>'
      +'</div>':'')
    +'</div>';
  // Une grille CSS partage les mêmes colonnes entre en-tête et journées. Elle
  // suit la largeur du panneau sans nécessiter un nouveau rendu au resize.
  const slotsDay0=getSlotsForDay(0,agGran);
  const _lw=78; // largeur du libellé "Lun 27/07" (px)
  const _rowGrid='display:grid;grid-template-columns:'+_lw+'px repeat('+slotsDay0+',minmax(0,1fr));';
  h+='<div class="dispo-scroll">';
  h+='<div class="dispo-grid-inner" style="--dispo-min-width:'+(_lw+slotsDay0*16)+'px;--dispo-touch-min-width:'+(_lw+slotsDay0*24)+'px;">';
  // En-tête des heures — même présentation que le planning :
  // ligne 1 = heures de début, ligne 2 = heures de fin (décalées, grisées).
  const _startH=astrScheduleForWeek(wk).weekStartHour;
  const _hLabel=function(slotIdx){
    const totalMin=(_startH*60+slotIdx*agGran)%1440;
    const hh=Math.floor(totalMin/60),mm=totalMin%60;
    return pad(hh)+'h'+(mm>0?pad(mm):'');
  };
  // Ligne 1 : heures de début
  h+='<div style="'+_rowGrid+'">'+'<div></div>';
  for(let s=0;s<slotsDay0;s++){
    const showLbl=(agGran>=60)||(s%(60/agGran)===0);
    h+='<div style="min-width:0;text-align:center;font-size:10px;font-weight:500;color:var(--t2);white-space:nowrap;overflow:hidden;">'+(showLbl?_hLabel(s):'')+'</div>';
  }
  h+='</div>';
  // Ligne 2 : heures de fin (créneau suivant)
  h+='<div style="'+_rowGrid+'margin-bottom:2px;">'+'<div></div>';
  for(let s=0;s<slotsDay0;s++){
    const showLbl=(agGran>=60)||(s%(60/agGran)===0);
    h+='<div style="min-width:0;text-align:center;font-size:9px;font-weight:400;color:var(--t3,#9CA3AF);white-space:nowrap;overflow:hidden;">'+(showLbl?_hLabel(s+1):'')+'</div>';
  }
  h+='</div>';
  for(let d=0;d<7;d++){
    const slotsD=getSlotsForDay(d,agGran);
    h+='<div style="'+_rowGrid+'align-items:center;margin-bottom:3px;"><div style="font-size:11px;font-weight:600;color:var(--t);white-space:nowrap;">'+dispoDayLabel(wk,d,false)+'</div>';
    for(let s=0;s<slotsD;s++){
      const key=d+'_'+s;
      const range=personnelPlanningSlotRange(wk,d,astrScheduleForWeek(wk).weekStartHour*60+s*agGran,agGran);
      const unavailable=personnelPlanningSlotState(login,range.start,range.end,availability);
      const allowed=!unavailable&&personnelDispoSlotAllowed(wk,login,d,s,agGran,availability);
      const val=allowed?DISPOS[wk][login][key]:false;
      const isDispo=val===true,isIndispo=val===false;
      const bg=isDispo?'#22C55E':isIndispo?'#EF4444':'#E5E7EB';
      const cursor=canEdit&&allowed?'pointer':'default';
      const oc=canEdit&&allowed?'toggleDispoCell(\''+wk+'\',\''+login+'\','+d+','+s+',this,\''+(eq?eq.color:'#22C55E')+'\')':'';
      const dragVal=isDispo?'true':isIndispo?'false':'null';
      h+='<div class="dispo-cell'+(unavailable?(unavailable.kind==='formation'?' astr-formation':' astr-personnel-unavailable'):'')+'" style="display:flex;align-items:center;justify-content:center;font-size:9px;min-width:0;box-sizing:border-box;height:28px;background:'+bg+';cursor:'+cursor+';transition:background .1s;border-radius:3px;border:1px solid #fff;user-select:none;touch-action:manipulation;"'
        +' title="'+escHtml(dispoDayLabel(wk,d,true)+' '+slotToLabelDay(d,s,agGran,wk)+(unavailable?' — '+unavailable.label:allowed?'':' — Indisponible durant la situation du personnel'))+'"'
        +' data-wk="'+wk+'" data-login="'+login+'" data-d="'+d+'" data-s="'+s+'" data-val="'+dragVal+'" data-personnel-allowed="'+(allowed?'true':'false')+'" data-can-edit="'+(canEdit&&allowed?'true':'false')+'"'
        +(oc?' onclick="'+oc+'"':'')+'>'+(unavailable?unavailable.code:'')+'</div>';
    }
    h+='</div>';
  }
  // Fermer : conteneur interne, conteneur de défilement (.dispo-scroll),
  // puis le bloc agent lui-même. Sans cette 3e fermeture, les blocs agents
  // s'imbriquent en cascade les uns dans les autres.
  h+='</div></div></div>';
  return h;
}

// Échelle progressive de couleur pour un pourcentage de disponibilité :
//   ≤ 25 %  → rouge franc
//   25→50 % → rouge vers orange
//   50→75 % → orange vers vert-jaune
//   ≥ 75 %  → vert franc
// Le dégradé est continu (interpolation), pas par paliers.
function pctDispoColor(pct){
  const p=Math.max(0,Math.min(100,pct||0));
  const rouge=[226,75,74];    // #E24B4A
  const orange=[245,158,11];  // #F59E0B
  const vert=[34,197,94];     // #22C55E
  const mix=function(a,b,t){
    return 'rgb('+Math.round(a[0]+(b[0]-a[0])*t)+','
                 +Math.round(a[1]+(b[1]-a[1])*t)+','
                 +Math.round(a[2]+(b[2]-a[2])*t)+')';
  };
  if(p<=25)return 'rgb(226,75,74)';           // rouge franc
  if(p>=75)return 'rgb(34,197,94)';           // vert franc
  if(p<=50)return mix(rouge,orange,(p-25)/25); // 25→50 : rouge → orange
  return mix(orange,vert,(p-50)/25);           // 50→75 : orange → vert
}

function rAstrDispo(){
  const mon=getMondayOfWeek(astrDispoWeek);
  const wk=weekKey(mon);
  document.getElementById('astr-dispo-week-label').textContent=weekLabel(mon);
  const myEq=getEquipeOfUser(CU.l,wk);
  const isResp=isRespEquipe();
  const isAdmin=hasRight('Administration');
  if(!isResp&&!isAdmin&&!isSuperAdmin()&&dispoSubMode!=='mes'){
    dispoSubMode='mes';
    document.querySelectorAll('#dispo-subnav .subtab-btn').forEach(function(button){button.classList.remove('active');});
    document.getElementById('dispo-btn-mes')?.classList.add('active');
  }

  // Afficher/cacher sous-onglets selon droits
  const dispoEquipeBtn=document.getElementById('dispo-btn-equipe');
  const dispoAutresBtn=document.getElementById('dispo-btn-autres');
  if(dispoEquipeBtn)dispoEquipeBtn.style.display=(isResp||isAdmin||isSuperAdmin())?'':'none';
  if(dispoAutresBtn)dispoAutresBtn.style.display=(isResp||isAdmin||isSuperAdmin())?'':'none';

  // Deadline
  const dlDate=getDeadlineDate(astrDispoWeek);
  const isNextWeek=astrDispoWeek===1;
  const pastDeadline=isNextWeek&&TODAY>dlDate;
  const JOURS_DL=['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
  const dl=ASTR_CONFIG.deadline;
  const dlLabel=`${JOURS_DL[dl.dayOfWeek]} ${pad(dl.hour)}:${pad(dl.minute)}`;
  const infoEl=document.getElementById('astr-dispo-info');
  const isSADispo=isSuperAdmin();
  const isUnlockedDispo=DISPOS_UNLOCKED[wk]===true;
  if(astrDispoWeek<0){
    const unlockBtn=isSADispo
      ?' <button class="btn sm" style="font-size:11px;background:'+(isUnlockedDispo?'#E24B4A':'#854F0B')+';color:#fff;" onclick="toggleDispoUnlock(\''+wk+'\')">'+(isUnlockedDispo?'&#x1F512; Reverrouiller':'&#x1F513; D\u00e9verrouiller')+'</button>'
      :'';
    infoEl.innerHTML=(isUnlockedDispo
      ?'<span style="color:#854F0B;font-weight:600;">&#x1F513; Semaine d\u00e9verrouill\u00e9e par le superadmin.</span>'
      :'<span style="color:#888;">&#x1F512; Semaine pass\u00e9e \u2014 modifications bloqu\u00e9es.</span>')
      +unlockBtn;
  } else if(isDispoValidated(wk)){
    const unlockBtn=isSADispo
      ?' <button class="btn sm" style="font-size:11px;background:'+(isUnlockedDispo?'#E24B4A':'#854F0B')+';color:#fff;" onclick="toggleDispoUnlock(\''+wk+'\')">'+(isUnlockedDispo?'&#x1F512; Reverrouiller':'&#x1F513; D\u00e9verrouiller')+'</button>'
      :'';
    infoEl.innerHTML='<span style="color:#3B6D11;font-weight:600;">&#x2705; Semaine valid\u00e9e.</span>'
      +(isSADispo?' '+unlockBtn:'');
  } else if(astrDispoWeek===0&&!(isResp||isAdmin||isSADispo)){
    infoEl.innerHTML='<span style="color:#888;">&#x1F512; Semaine en cours \u2014 modification impossible.</span>';
  } else if(astrDispoWeek===0&&(isResp||isAdmin||isSADispo)){
    infoEl.innerHTML='<span style="color:var(--amb);">Semaine en cours \u2014 vous pouvez modifier les disponibilit\u00e9s des agents.</span>';
  } else if(pastDeadline&&isNextWeek){
    infoEl.innerHTML='<span style="color:#E24B4A;">&#x26A0; Deadline ('+dlLabel+') d\u00e9pass\u00e9e.'+(isResp||isAdmin?' Vous pouvez toujours modifier.':' Contactez votre responsable.')+'</span>';
  } else {
    infoEl.innerHTML='Non renseignés = gris clair. Disponible = vert, indisponible = rouge. Une indisponibilité du personnel est grisée avec « — » ; une formation est hachurée avec « FOR ». <strong>Deadline\u00a0: '+dlLabel+'.</strong>';
  }
  const myGroup=myEq?planningEquipeGroups(wk).find(function(group){return group.eq.id===myEq.id;}):null;
  const teamTone=myGroup?.tone||'autre';
  const teamLabel=teamTone==='forte'?(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(0):'Astreinte forte'):teamTone==='faible'?(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(1):'Astreinte faible'):'Hors astreinte';
  const teamColors=teamTone==='forte'?['#FCE7F3','#9D174D','#F9A8D4']
    :teamTone==='faible'?['#FEF3C7','#92400E','#FCD34D']:['#F3F4F6','#374151','#D1D5DB'];
  infoEl.insertAdjacentHTML('afterbegin','<div style="display:inline-flex;align-items:center;gap:6px;max-width:100%;margin:0 0 7px;padding:5px 9px;border-radius:8px;background:'+teamColors[0]+';color:'+teamColors[1]+';border:1px solid '+teamColors[2]+';font-size:12px;font-weight:700;">'
    +escHtml(myEq?myEq.nom:'Sans équipe')+' · '+teamLabel+'</div><br>');
  if(!isDispoValidated(wk)&&(astrDispoWeek>0&&!pastDeadline||isResp||isAdmin||isSADispo)){
    infoEl.insertAdjacentHTML('beforeend','<div style="margin-top:5px;font-size:11px;color:var(--t2);">Pour remettre un créneau en gris : double-touchez-le sur smartphone ou faites Ctrl + clic gauche sur ordinateur. Enregistrez ensuite vos disponibilités.</div>');
  }

  // Panneau demandes de modification en attente (resp/admin seulement)
  const reqPanel=document.getElementById('dispo-req-panel');
  if(reqPanel){
    const pendingReqs=(DISPO_REQUESTS[wk]||[]).filter(function(r){
      if(!dispoRequestIsPending(r))return false;
      return (!r.caserneId||r.caserneId===CURRENT_CASERNE_ID)
        &&USERS.some(function(user){return user&&user.l===r.login;})
        &&dispoRequestVisibleTo(r,wk,CU.l);
    });
    if(pendingReqs.length&&(isResp||isAdmin||isSuperAdmin()
      ||ASTR_REPLACEMENT_ENABLED&&pendingReqs.some(function(r){return r.replacementLogin===CU?.l;}))){
      reqPanel.innerHTML='<div style="background:#F5F3FF;border-radius:10px;padding:10px;margin-bottom:10px;border:2px solid #DDD6FE;">'
        +'<div style="font-size:13px;font-weight:700;color:#7C3AED;margin-bottom:8px;">&#x270F; Demandes de modification ('+pendingReqs.length+')</div>'
        +pendingReqs.map(function(r){
          const u=USERS.find(function(x){return x.l===r.login;});
          const replacement=USERS.find(function(user){return user&&user.l===r.replacementLogin;});
          const replacementFlow=ASTR_REPLACEMENT_ENABLED&&r.kind==='remplacement';
          const errorFlow=ASTR_REPLACEMENT_ENABLED&&r.kind==='erreur';
          const mayDecide=dispoRequestCanRespond(r,wk,CU.l);
          const waitingFor=replacementFlow
            ?r.statut==='en-attente'?'En attente de l’accord du remplaçant.'
              :'En attente du responsable de l’astreinte forte.'
            :errorFlow?'En attente du responsable de l’astreinte forte.'
              :'Consultation seule : réponse par le responsable de l’agent ou de l’astreinte forte, ou par un administrateur en mode actif.';
          return '<div style="background:#fff;border-radius:8px;padding:8px 10px;margin-bottom:6px;border:1px solid #DDD6FE;">'
            +'<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">'
            +'<span style="font-size:12px;font-weight:600;">'+escHtml(u?fullName(u):r.login)+'</span>'
            +'<span style="font-size:10px;color:var(--t2);">'+escHtml(r.dateDemande||'')+' \u00e0 '+escHtml(r.hDemande||'')+'</span></div>'
            +(errorFlow?'<div style="font-size:11px;font-weight:600;color:#B45309;margin-bottom:5px;">Disponibilité saisie par erreur · sans remplaçant</div>':'')
            +(r.replacementLogin?'<div style="font-size:11px;font-weight:600;margin-bottom:5px;">Remplaçant proposé : '+escHtml(replacement?fullName(replacement):r.replacementLogin)+'</div>':'')
            +(r.motif?'<div style="font-size:11px;color:var(--t2);margin-bottom:6px;font-style:italic;">'+escHtml(r.motif)+'</div>':'')
            +(r.slotsDetail&&r.slotsDetail.length?'<div style="margin-bottom:6px;">'
              +r.slotsDetail.map(function(d){
                return '<div style="font-size:11px;margin-bottom:2px;"><span style="font-weight:600;color:var(--t);">'+escHtml(d.jour)+'</span> : <span style="color:#7C3AED;">'+escHtml(d.heures)+'</span></div>';
              }).join('')+'</div>':'')
            +(mayDecide?'<div style="display:flex;gap:6px;">'
              +'<button class="btn sm" style="background:#3B6D11;color:#fff;" onclick="repondreDispoRequest(\''+wk+'\',\''+r.id+'\',\'accepte\')">&#x2705; '+(replacementFlow&&r.statut==='en-attente'?'Confirmer mon accord':'Accepter')+'</button>'
              +'<button class="btn sm" style="color:#E24B4A;" onclick="repondreDispoRequest(\''+wk+'\',\''+r.id+'\',\'refuse\')">&#x274C; Refuser</button>'
              +'</div>':'<div style="font-size:11px;color:var(--t2);">'+waitingFor+'</div>')+'</div>';
        }).join('')+'</div>';
    } else {
      reqPanel.innerHTML='';
    }
    const history=(DISPO_REQUESTS[wk]||[]).filter(function(r){
      return r&&r.statut&&!dispoRequestIsPending(r)
        &&(!r.caserneId||r.caserneId===CURRENT_CASERNE_ID)
        &&(r.login===CU.l||dispoRequestVisibleTo(r,wk,CU.l));
    }).slice(-50).reverse();
    if(history.length){
      reqPanel.innerHTML+='<details style="margin:8px 0;border:1px solid var(--brd);border-radius:8px;padding:8px 10px;">'
        +'<summary style="cursor:pointer;font-size:12px;font-weight:700;">Historique des demandes ('+history.length+')</summary>'
        +history.map(function(r){
          const requester=USERS.find(function(user){return user&&user.l===r.login;});
          const replacement=USERS.find(function(user){return user&&user.l===r.replacementLogin;});
          return '<div style="font-size:11px;padding:6px 0;border-bottom:1px solid var(--brd);">'
            +escHtml(requester?fullName(requester):r.login)+' · '
            +escHtml(r.kind==='erreur'?'Erreur de disponibilité':r.kind==='remplacement'?'Remplacement':'Renfort')
            +' → '+escHtml(r.statut)
            +(r.replacementLogin?' · remplaçant '+escHtml(replacement?fullName(replacement):r.replacementLogin):'')
            +(r.reponduPar?' · '+escHtml(r.reponduPar):'')
            +(r.dateReponse?' · '+escHtml(r.dateReponse):'')
            +(r.hReponse?' '+escHtml(r.hReponse):'')+'</div>';
        }).join('')+'</details>';
    }
  }

  // Déterminer quels agents afficher selon le sous-mode
  let loginsList=[];
  if(dispoSubMode==='mes'){
    loginsList=[CU.l];
  } else if(dispoSubMode==='equipe'){
    loginsList=[CU.l,...(myEq?myEq.membres.filter(l=>l!==CU.l):[])];
  } else if(dispoSubMode==='autres'){
    // Rendu direct avec séparateurs : sans équipe puis autres équipes
    const myEqId=myEq?myEq.id:null;
    const autresEqs=EQUIPES.filter(e=>e.id!==myEqId).map(e=>equipeForWeek(e,wk));
    const dutyByTeam=new Map(planningEquipeGroups(wk).map(function(group){return [group.eq.id,group.tone];}));
    const sansEqLogins=sortByGradeThenName(USERS.filter(u=>!getEquipeOfUser(u.l,wk)&&u.l!==CU.l)).map(u=>u.l);

    let html='';
    if(sansEqLogins.length){
      html+='<div style="font-size:11px;font-weight:700;color:var(--t2);text-transform:uppercase;letter-spacing:.5px;margin:4px 0 8px;padding:4px 8px;background:#f5f5f5;border-radius:6px;">Sans \u00e9quipe ('+sansEqLogins.length+')</div>';
      sansEqLogins.forEach(function(login){html+=renderDispoAgentBlock(login,wk,isResp,isAdmin,pastDeadline,astrDispoWeek,myEq);});
    }
    autresEqs.forEach(function(eq){
      const membres=sortByGradeThenName(eq.membres.map(l=>USERS.find(u=>u.l===l)).filter(Boolean));
      if(!membres.length)return;
      html+=dispoOtherTeamHeading(eq,membres.length,dutyByTeam.get(eq.id));
      membres.forEach(function(u){html+=renderDispoAgentBlock(u.l,wk,isResp,isAdmin,pastDeadline,astrDispoWeek,myEq);});
    });
    if(!html)html='<div style="padding:20px;text-align:center;font-size:13px;color:var(--t2);">Aucun agent \u00e0 afficher.</div>';
    document.getElementById('astr-dispo-grid').innerHTML=html;
    // Boutons actions — toujours afficher Enregistrer en mode autres
    const btnDiv=document.getElementById('dispo-action-btns');
    if(btnDiv){
      btnDiv.style.display='flex';
      const btnSave=btnDiv.querySelector('button[onclick="saveDispo()"]');
      if(btnSave)btnSave.disabled=false;
      // Masquer les commandes globales qui n'ont pas de sens en mode autres
      btnDiv.querySelectorAll('button[onclick^="setAllDispo"],button[onclick="clearDispo()"]').forEach(b=>b.style.display='none');
    }
    const validBannerEl=document.getElementById('dispo-valid-banner');
    if(validBannerEl)validBannerEl.style.display='none';
    return;
  }

  // Modes mes / equipe
  const loginsKnown=loginsList.filter(l=>USERS.find(u=>u.l===l));
  const loginsUnknown=loginsList.filter(l=>!USERS.find(u=>u.l===l));
  const loginsListFinal=[...loginsUnknown,...sortByGradeThenName(loginsKnown.map(l=>USERS.find(u=>u.l===l))).map(u=>u.l)];
  if(dispoSubMode==='equipe'){
    const ownIndex=loginsListFinal.indexOf(CU.l);
    if(ownIndex>=0)loginsListFinal.splice(ownIndex,1);
    loginsListFinal.unshift(CU.l);
  }
  const availabilityContext=personnelPlanningWeekContext(wk);
  let html='';
  loginsListFinal.forEach(function(login){
    html+=renderDispoAgentBlock(login,wk,isResp,isAdmin,pastDeadline,astrDispoWeek,myEq,availabilityContext);
  });

  if(!loginsList.length) html='<div style="padding:20px;text-align:center;font-size:13px;color:var(--t2);">Aucun agent à afficher.</div>';
  document.getElementById('astr-dispo-grid').innerHTML=html;

  // Boutons actions (uniquement pour ses propres dispos)
  const btnDiv=document.getElementById('dispo-action-btns');
  // Bannière de validation pour resp équipe forte
  const validBannerEl=document.getElementById('dispo-valid-banner');
  if(validBannerEl){
    const wkD=weekKey(getMondayOfWeek(astrDispoWeek));
    const dlPassedD=TODAY>getDeadlineDate(astrDispoWeek);
    const canValidD=isRespEqForte(wkD)||hasRight('Administration');
    const validatedD=isDispoValidated(wkD);
    if(canValidD&&dlPassedD){
      if(validatedD){
        validBannerEl.style.display='block';
        validBannerEl.innerHTML=`<div style="background:#EAF3DE;border-radius:10px;padding:10px 14px;font-size:12px;color:#3B6D11;display:flex;align-items:center;gap:10px;">&#x2705; Disponibilités validées pour cette semaine.</div>`;
      } else {
        validBannerEl.style.display='block';
        validBannerEl.innerHTML=`<div style="background:#FAEEDA;border-radius:10px;padding:10px 14px;font-size:12px;color:#854F0B;display:flex;align-items:center;gap:10px;">&#x23F3; Deadline passée — la validation se fait dans le Planning.</div>`;
      }
    } else {
      validBannerEl.style.display='none';
    }
  }
  if(btnDiv){
    const canEdit=dispoSubMode==='mes'||(isAdmin||isResp||isSuperAdmin());
    btnDiv.style.display=canEdit?'flex':'none';
    const btnSave=btnDiv.querySelector('button[onclick="saveDispo()"]');
    const btnsAll=btnDiv.querySelectorAll('button[onclick^="setAllDispo"],button[onclick="clearDispo()"]');
    const locked=pastDeadline&&!isAdmin&&!isResp;
    if(btnSave)btnSave.disabled=locked;
    // Réafficher les commandes globales en mode mes/equipe
    btnsAll.forEach(b=>{b.style.display='';b.disabled=locked;});
  }
}

let _dispoRevisionSequence=0;
function markDispoSlotsChanged(wk,login,keys){
  if(!wk||!login)return;
  if(_rcIsForeignSuperAdminDispoIdentity(CURRENT_CASERNE_ID,login)){
    showToast('Disponibilité refusée : ce compte superadmin n’appartient pas à cette caserne.','warn');
    return false;
  }
  if(!DISPOS[wk])DISPOS[wk]={};
  if(!DISPOS[wk][login])DISPOS[wk][login]={};
  const slots=DISPOS[wk][login];
  if(!slots._slotUpdatedAt||typeof slots._slotUpdatedAt!=='object')slots._slotUpdatedAt={};
  // La séquence évite deux révisions identiques lors d'un remplissage rapide.
  const stamp=Date.now()*1000+(++_dispoRevisionSequence%1000);
  (Array.isArray(keys)?keys:[]).forEach(function(key){if(/^\d+_\d+$/.test(String(key||'')))slots._slotUpdatedAt[key]=stamp;});
  slots._updatedAt=stamp;slots._updatedBy=CU&&CU.l||'';
  _jbEditLock=Date.now();
  if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function'&&CURRENT_CASERNE_ID){
    _rcPendingDirty.add(_rcId(CURRENT_CASERNE_ID,'dispo',wk+RC_SEP+login));
    if(typeof _rcDirtyGeneration!=='undefined')_rcDirtyGeneration++;
    if(typeof _rcPersistPendingDirty==='function')_rcPersistPendingDirty();
  }
  return true;
}

function toggleDispoCell(wk,login,d,s,el,eqColor){
  // Ignore le click synthétique généré juste après un geste tactile (évite le double-toggle)
  if(_dispoTouchHandled && (Date.now()-_dispoTouchHandled)<600){return;}
  if(el.dataset.canEdit!=='true')return;
  const gran=dispoGranularityFor(login);
  if(!personnelDispoSlotAllowed(wk,login,d,s,gran)){showToast('Créneau indisponible pour cet agent.','warn');return;}
  _jbEditLock=Date.now();
  if(!DISPOS[wk])DISPOS[wk]={};
  if(!DISPOS[wk][login])DISPOS[wk][login]={};
  const key=`${d}_${s}`;
  const cur=DISPOS[wk][login][key];
  const next=cur===true?false:true;
  DISPOS[wk][login][key]=next;
  markDispoSlotsChanged(wk,login,[key]);
  el.style.background=next?'#22C55E':'#EF4444';
  el.dataset.val=String(next);
}
function clearDispoCell(wk,login,d,s,el){
  if(!el||el.dataset.canEdit!=='true'||isDispoValidated(wk))return false;
  const gran=dispoGranularityFor(login);
  if(!personnelDispoSlotAllowed(wk,login,d,s,gran))return false;
  const key=`${d}_${s}`;
  const current=DISPOS[wk]?.[login]?.[key];
  if(current!==true&&current!==false)return false;
  if(!markDispoSlotsChanged(wk,login,[key]))return false;
  delete DISPOS[wk][login][key];
  el.style.background='#E5E7EB';
  el.dataset.val='null';
  _dispoTouchHandled=Date.now();
  return true;
}
// ── Appui simple et glisser pour la saisie des disponibilités ──
let _dragActive=false,_dragTargetVal=true,_dispoTouchHandled=0;
let _dispoGestureCell=null,_dispoGestureX=0,_dispoGestureY=0,_dispoGestureMoved=false;
let _dispoGestureTouch=false,_dispoPendingTouchTap=null;
const DISPO_DOUBLE_TAP_MS=350;
function _dispoCellKey(cell){
  return [cell.dataset.wk,cell.dataset.login,cell.dataset.d,cell.dataset.s].join('|');
}
function _commitPendingDispoTap(){
  const pending=_dispoPendingTouchTap;
  if(!pending)return;
  clearTimeout(pending.timer);
  _dispoPendingTouchTap=null;
  if(pending.cell.isConnected!==false)startDispoDrag(pending.cell);
  _dragActive=false;
}
function _handleDispoTouchTap(cell){
  const key=_dispoCellKey(cell);
  if(_dispoPendingTouchTap&&_dispoPendingTouchTap.key===key){
    clearTimeout(_dispoPendingTouchTap.timer);
    _dispoPendingTouchTap=null;
    clearDispoCell(cell.dataset.wk,cell.dataset.login,Number(cell.dataset.d),Number(cell.dataset.s),cell);
    return;
  }
  _commitPendingDispoTap();
  const pending={cell,key,timer:null};
  pending.timer=setTimeout(function(){if(_dispoPendingTouchTap===pending)_commitPendingDispoTap();},DISPO_DOUBLE_TAP_MS);
  _dispoPendingTouchTap=pending;
}
function startDispoDrag(el){
  if(el.dataset.canEdit!=='true')return;
  _jbEditLock=Date.now();
  _dragActive=true;
  // Gris (jamais renseigné) devient vert ; ensuite alternance vert ↔ rouge.
  const cur=el.dataset.val==='true'?true:el.dataset.val==='false'?false:null;
  _dragTargetVal=cur===true?false:true;
  applyDispoDrag(el);
}
function continueDispoDrag(el){
  if(!_dragActive)return;
  applyDispoDrag(el);
}
function applyDispoDrag(el){
  if(el.dataset.canEdit!=='true')return;
  const wk=el.dataset.wk,login=el.dataset.login,d=parseInt(el.dataset.d),s=parseInt(el.dataset.s);
  const gran=dispoGranularityFor(login);
  if(!personnelDispoSlotAllowed(wk,login,d,s,gran))return;
  if(!DISPOS[wk])DISPOS[wk]={};
  if(!DISPOS[wk][login])DISPOS[wk][login]={};
  const key=`${d}_${s}`;
  DISPOS[wk][login][key]=_dragTargetVal;
  markDispoSlotsChanged(wk,login,[key]);
  const bg=_dragTargetVal===true?'#22C55E':'#EF4444';
  el.style.background=bg;
  el.dataset.val=String(_dragTargetVal);
}

// ── Support tactile du glisser pour les disponibilités (iPhone + Android) ──
function _dispoCellAtPoint(x,y){
  const el=document.elementFromPoint(x,y);
  const cell=el&&el.closest?el.closest('.dispo-cell'):null;
  if(cell&&cell.dataset&&cell.dataset.wk&&cell.dataset.login&&cell.dataset.d!==undefined&&cell.dataset.s!==undefined)return cell;
  return null;
}
function _beginDispoGesture(cell,x,y,isTouch){
  if(cell.dataset.canEdit!=='true')return;
  _dispoGestureCell=cell;
  _dispoGestureX=x;
  _dispoGestureY=y;
  _dispoGestureMoved=false;
  _dispoGestureTouch=!!isTouch;
  _dragActive=false;
  _dispoTouchHandled=Date.now();
}
function _moveDispoGesture(x,y){
  if(!_dispoGestureCell)return;
  if(!_dispoGestureMoved&&Math.hypot(x-_dispoGestureX,y-_dispoGestureY)>=7){
    _commitPendingDispoTap();
    _dispoGestureMoved=true;
    startDispoDrag(_dispoGestureCell);
  }
  if(_dispoGestureMoved){
    const cell=_dispoCellAtPoint(x,y);
    if(cell)continueDispoDrag(cell);
  }
}
function _finishDispoGesture(cancelled){
  // Un appui sans déplacement modifie exactement le créneau touché.
  if(_dispoGestureCell&&!_dispoGestureMoved&&!cancelled){
    if(_dispoGestureTouch)_handleDispoTouchTap(_dispoGestureCell);
    else startDispoDrag(_dispoGestureCell);
  }
  _dragActive=false;
  _dispoTouchHandled=Date.now();
  _dispoGestureCell=null;
  _dispoGestureMoved=false;
  _dispoGestureTouch=false;
}

// Pointer Events : comportement commun aux versions récentes de Safari,
// Chrome Android, Samsung Internet, Firefox Android et aux ordinateurs.
if(window.PointerEvent){
  document.addEventListener('pointerdown',function(e){
    const cell=e.target&&e.target.closest?e.target.closest('.dispo-cell'):null;
    if(!cell)return;
    if(e.pointerType==='mouse'&&e.button!==0)return;
    e.preventDefault();
    if(e.pointerType==='mouse'&&e.ctrlKey){
      clearDispoCell(cell.dataset.wk,cell.dataset.login,Number(cell.dataset.d),Number(cell.dataset.s),cell);
      return;
    }
    try{cell.setPointerCapture(e.pointerId);}catch(err){}
    _beginDispoGesture(cell,e.clientX,e.clientY,e.pointerType==='touch');
  },{passive:false});
  document.addEventListener('pointermove',function(e){
    if(!_dispoGestureCell)return;
    e.preventDefault();
    _moveDispoGesture(e.clientX,e.clientY);
  },{passive:false});
  document.addEventListener('pointerup',function(){_finishDispoGesture(false);},{passive:true});
  document.addEventListener('pointercancel',function(){_finishDispoGesture(true);},{passive:true});
}else{
  // Repli pour les anciens appareils ne prenant pas en charge Pointer Events.
  document.addEventListener('touchstart',function(e){
    const t=e.touches[0];if(!t)return;
    const cell=_dispoCellAtPoint(t.clientX,t.clientY);
    if(!cell)return;
    e.preventDefault();
    _beginDispoGesture(cell,t.clientX,t.clientY,true);
  },{passive:false});
  document.addEventListener('touchmove',function(e){
    if(!_dispoGestureCell)return;
    const t=e.touches[0];if(!t)return;
    e.preventDefault();
    _moveDispoGesture(t.clientX,t.clientY);
  },{passive:false});
  document.addEventListener('touchend',function(){_finishDispoGesture(false);},{passive:true});
  document.addEventListener('touchcancel',function(){_finishDispoGesture(true);},{passive:true});
}
function setAllDispoFor(wk,login,val,eqColor,allowClear){
  _jbEditLock=Date.now();
  if(val!==true&&val!==false&&!(val===null&&allowClear===true)){showToast('Choisissez disponible ou indisponible.','warn');return;}
  // Vérifier les droits avant toute modification
  const isResp=isRespEquipe();
  const isAdmin=hasRight('Administration');
  const isSA=isSuperAdmin();
  const isMe=login===CU.l;
  const weekOffset=getWeekOffset(wk);
  const isPast=weekOffset<0;
  const isCurrent=weekOffset===0;
  const isValidated=isDispoValidated(wk);
  const isUnlocked=DISPOS_UNLOCKED[wk]===true;
  const isAgentUnlocked=isMe&&(DISPOS_UNLOCKED[wk+'_agents']||[]).includes(login);
  const canEdit=isValidated
    ?(isSA&&isUnlocked)||isAgentUnlocked
    :isPast
      ?(isSA&&isUnlocked)||isAgentUnlocked
      :isCurrent
        ?(isResp||isAdmin||isSA)
        :(isMe||(isResp||isAdmin||isSA));
  if(!canEdit){showToast('Modification non autoris\u00e9e pour cette semaine.','warn');return;}
  if(!DISPOS[wk])DISPOS[wk]={};
  if(!DISPOS[wk][login])DISPOS[wk][login]={};
  const gran=dispoGranularityFor(login);
  const slots=getSlotsPerDay(gran);
  const changedKeys=[];
  const availabilityContext=personnelPlanningWeekContext(wk);
  for(let d=0;d<7;d++)for(let s=0;s<slots;s++){
    if(!personnelDispoSlotAllowed(wk,login,d,s,gran,availabilityContext))continue;
    const key=`${d}_${s}`;changedKeys.push(key);
    if(val===null)delete DISPOS[wk][login][key];
    else DISPOS[wk][login][key]=val;
  }
  if(!changedKeys.length){showToast('Aucun créneau modifiable pour cet agent sur cette semaine.','info');return;}
  markDispoSlotsChanged(wk,login,changedKeys);
  saveData();rAstrDispo();
}
function clearAllDispoFor(wk,login,eqColor){
  confirmModal('Tout effacer et remettre tous les créneaux en gris ?',function(){
    setAllDispoFor(wk,login,null,eqColor,true);
  });
}
function clearDispo(){
  const mon=getMondayOfWeek(astrDispoWeek);
  const wk=weekKey(mon);
  const eq=getEquipeOfUser(CU.l,wk);
  clearAllDispoFor(wk,CU.l,eq?eq.color:'#888');
}
function saveDispo(){
  // Marquer l'édition AVANT le push pour protéger les dispos locales pendant la propagation
  _jbEditLock=Date.now();
  saveData(true); // push immédiat : les disponibilités sont critiques
  const msg=document.getElementById('astr-dispo-msg');
  if(msg){msg.style.display='block';msg.style.color='var(--amb)';msg.textContent='Disponibilités conservées sur cet appareil ; envoi au serveur en cours. Vérifiez le badge de synchronisation.';setTimeout(()=>msg.style.display='none',6000);}
}
function setAllDispo(val){
  const mon=getMondayOfWeek(astrDispoWeek);
  const wk=weekKey(mon);
  const eq=getEquipeOfUser(CU.l,wk);
  setAllDispoFor(wk,CU.l,val,eq?eq.color:'#22C55E');
}

// ══════════════════════════════════════════════════════
// PIQUETS — responsable / admin
// ══════════════════════════════════════════════════════
function astrPiquetWeekNav(dir){astrPiquetWeek+=dir;rAstrPiquets();}

// Vérifie si un agent a déjà un piquet sur le même créneau (même jour, horaires qui se chevauchent)
function timeToMin(t){const[h,m]=t.split(':').map(Number);return h*60+m;}
function piquetToAbsRange(jour,debut,fin){
  // Convertit un piquet en plage absolue en minutes depuis lundi 00h00
  const jourIdx=JOURS_FULL.indexOf(jour); // 0=Lundi..6=Dimanche
  const startMin=jourIdx*1440+timeToMin(debut);
  const finMin=timeToMin(fin);
  // Si fin <= debut, le créneau passe minuit : +1440
  const endMin=jourIdx*1440+(fin<=debut?finMin+1440:finMin);
  return [startMin,endMin];
}
function hasConflitPiquet(wk,login,jour,debut,fin,excludeIdx){
  const startH=astrScheduleForWeek(wk).weekStartHour*60;
  // Si debut < startHour, le créneau appartient au jour suivant dans le planning
  const jourIdx=JOURS_FULL.indexOf(jour);
  const debutMin=timeToMin(debut);
  const effectiveJourIdx=debutMin<startH?jourIdx+1:jourIdx;
  const [ns,ne]=piquetToAbsRangeIdx(effectiveJourIdx,debut,fin);

  return (PIQUETS[wk]||[]).some(function(p,i){
    if(i===excludeIdx)return false;
    const membres=p.membres&&p.membres.length?p.membres:[
      p.chefAgres?{login:p.chefAgres,hDebut:p.debut,hFin:p.fin}:null,
      p.conducteur?{login:p.conducteur,hDebut:p.debut,hFin:p.fin}:null,
      p.chefEquipe?{login:p.chefEquipe,hDebut:p.debut,hFin:p.fin}:null,
      p.stagiaire?{login:p.stagiaire,hDebut:p.debut,hFin:p.fin}:null,
    ].filter(Boolean);
    const pJourIdx=JOURS_FULL.indexOf(p.jour);
    if(pJourIdx<0)return false;
    return membres.some(function(m){
      if(m.login!==login)return false;
      const mDeb=timeToMin(m.hDebut||p.debut);
      const effectivePJourIdx=mDeb<startH?pJourIdx+1:pJourIdx;
      const [ps,pe]=piquetToAbsRangeIdx(effectivePJourIdx,m.hDebut||p.debut,m.hFin||p.fin);
      return ns<pe&&ps<ne;
    });
  });
}

function piquetToAbsRangeIdx(jourIdx,debut,fin){
  const d=timeToMin(debut),f=timeToMin(fin);
  const s=jourIdx*1440+d;
  const e=f<=d?jourIdx*1440+f+1440:jourIdx*1440+f;
  return [s,e];
}

// Le piquet désigne un rang de départ, pas un camion garé à une place fixe.
// La clé historique `engin` reste conservée pour les plannings existants ;
// le véhicule réellement engagé est choisi lors du premier départ.
function piquetDepartureLabel(engin){
  const name=String(engin||'');
  const type=(name.match(/^(VTU|VPI)/i)||[])[1];
  if(!type)return name;
  const sameType=sortVehicleNames(ASTR_CONFIG.engins||[]).filter(function(candidate){
    return new RegExp('^'+type,'i').test(candidate);
  });
  const index=sameType.findIndex(function(candidate){return candidate===name;});
  if(index<0)return name;
  return type.toUpperCase()+' — '+(index+1)+(index===0?'er':'e')+' départ';
}

// Les avertissements produits à la création du piquet deviennent obsolètes
// après l'ajout d'un membre. Les recalculer depuis les horaires individuels.
function piquetPresenceWarning(p){
  if(!p||!p.debut||!p.fin)return '';
  const start=timeToMin(p.debut),rawEnd=timeToMin(p.fin);
  const duration=rawEnd<=start?rawEnd+1440-start:rawEnd-start;
  const members=Array.isArray(p.membres)&&p.membres.length?p.membres:[
    p.chefAgres?{role:"Chef d'agrès",login:p.chefAgres}:null,
    p.conducteur?{role:'Conducteur',login:p.conducteur}:null
  ].filter(Boolean);
  const display=function(offset){const minute=(start+offset)%1440;return pad(Math.floor(minute/60))+':'+pad(minute%60);};
  const gaps=[];
  [['agres','sans chef'],['conducteur','sans conducteur']].forEach(function(role){
    const ranges=members.filter(function(member){
      const label=String(member.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      return member.login&&label.includes(role[0]);
    }).map(function(member){
      const fromClock=timeToMin(member.hDebut||p.debut),toClock=timeToMin(member.hFin||p.fin);
      const from=(fromClock-start+1440)%1440;
      let to=(toClock-start+1440)%1440;
      if(to<=from)to+=1440;
      return [Math.max(0,from),Math.min(duration,to)];
    }).filter(function(range){return range[1]>range[0];}).sort(function(a,b){return a[0]-b[0];});
    if(!ranges.length)return;
    let coveredUntil=0;
    ranges.forEach(function(range){
      if(range[0]>coveredUntil)gaps.push(display(coveredUntil)+'–'+display(range[0])+' '+role[1]);
      coveredUntil=Math.max(coveredUntil,range[1]);
    });
    if(coveredUntil<duration)gaps.push(display(coveredUntil)+'–'+display(duration)+' '+role[1]);
  });
  return gaps.length?'Présence partielle : '+gaps.join(' ; '):'';
}

function piquetDisplayMembers(p){
  if(Array.isArray(p.membres))return p.membres;
  const members=[];
  if(p.chefAgres)members.push({role:"Chef d'agrès",login:p.chefAgres,hDebut:p.debut,hFin:p.fin});
  if(p.conducteur)members.push({role:'Conducteur',login:p.conducteur,hDebut:p.debut,hFin:p.fin});
  if(p.chefEquipe)members.push({role:"Chef d'équipe",login:p.chefEquipe,hDebut:p.debut,hFin:p.fin});
  if(p.stagiaire)members.push({role:'Équipier',login:p.stagiaire,hDebut:p.debut,hFin:p.fin});
  return members;
}
function rAstrPiquets(){
  if(astrPiquetNowTimer){clearTimeout(astrPiquetNowTimer);astrPiquetNowTimer=null;}
  if(!CU){document.getElementById('astr-piquet-content').innerHTML='';return;}
  const mon=getMondayOfWeek(astrPiquetWeek);
  const wk=weekKey(mon);
  const periods=astrPeriodsForWeek(wk);
  const periodByKey=Object.fromEntries(periods.map(function(period){return [period.key,period];}));
  const now=N(),dayZero=new Date(mon);dayZero.setHours(0,0,0,0);
  const nowAbs=Math.floor((now-dayZero)/60000),startMinute=astrScheduleForWeek(wk).weekStartHour*60;
  const currentDayIdx=Math.floor((nowAbs-startMinute)/1440);
  const currentMinute=nowAbs-currentDayIdx*1440;
  const currentPeriod=periods.find(function(period){return currentMinute>=period.from&&currentMinute<period.to;});
  document.getElementById('astr-piquet-week-label').textContent=weekLabel(mon);
  if(!canReadAstrWeek(wk)){
    ['validerPiquets','exportPiquets','clearPiquetsSemaine'].forEach(function(fn){
      document.querySelectorAll('[onclick="'+fn+'()"]')
        .forEach(function(button){button.style.display='none';});
    });
    document.getElementById('astr-piquet-content').innerHTML='<div role="status" style="padding:20px;text-align:center;">Le planning et les piquets seront visibles après validation de la semaine par un responsable d’équipe.</div>';
    return;
  }
  if(!PIQUETS[wk])PIQUETS[wk]=[];

  const _pv=PLANNING_ROTATIONS[wk];
  const planSlots=!_pv?[]:(typeof _pv==='string'?[_pv]:(Array.isArray(_pv)?_pv:[]));
  const eq1=planSlots[0]?getEquipeById(planSlots[0],wk):null;
  const eq2=planSlots[1]?getEquipeById(planSlots[1],wk):null;
  const badge1=eq1?'<span class="eq-badge" style="background:'+eq1.color+';font-size:11px;">'+eq1.nom+'</span>':'<span style="color:var(--t2);font-size:11px;">&mdash;</span>';
  const badge2=eq2?'<span class="eq-badge" style="background:'+eq2.color+';font-size:11px;">'+eq2.nom+'</span>':'<span style="color:var(--t2);font-size:11px;">&mdash;</span>';

  const isAdmin=isAdminModeActive();
  const isPastPiquet=astrPiquetWeek<0;
  const dlp=ASTR_CONFIG.deadlinePiquet||{dayOfWeek:0,hour:18,minute:0};
  // Deadline = dimanche (ou jour configuré) de la SEMAINE PRÉCÉDENTE
  // Ex: semaine du 25-31 mai → deadline = dimanche 24 mai
  const dlpMonday=getMondayOfWeek(astrPiquetWeek);
  const dlpDate=new Date(dlpMonday);
  // Reculer au dimanche précédent = lundi - 1 jour
  dlpDate.setDate(dlpDate.getDate()-1);
  // Si le jour configuré n'est pas dimanche, ajuster
  const dlpJsDay=dlp.dayOfWeek; // 0=dim, 1=lun...
  const daysBack = (dlpDate.getDay()-dlpJsDay+7)%7;
  dlpDate.setDate(dlpDate.getDate()-daysBack);
  dlpDate.setHours(dlp.hour,dlp.minute,59,0);
  const pastDeadlinePiquet=astrPiquetWeek===0&&TODAY>dlpDate;
  const JOURS_DL=['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
  const isResp=isRespEquipe();
  // Peut modifier : admin ou resp/membre équipe, semaine courante ou future seulement
  const piquetsValidated = PIQUETS_VALIDATED[wk]===true;
  // Après validation, les responsables corrigent un seul créneau à la fois
  // via le serveur. Les actions groupées restent réservées aux autres cas.
  const canAdd = !isPastPiquet && (isAdmin || isResp);
  const canAction = !isPastPiquet && (isAdmin || (isResp && !piquetsValidated));
  const validatedTeamCorrection=!isPastPiquet&&piquetsValidated&&isResp&&!isAdmin;
  ['validerPiquets','exportPiquets','clearPiquetsSemaine'].forEach(function(fn){
    const btns=document.querySelectorAll('[onclick="'+fn+'()"]');
    btns.forEach(function(b){b.style.display=canAction?'':'none';});
  });

  let html='<div style="display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;padding:8px 12px;background:var(--bg);border-radius:10px;border:1px solid var(--brd);">'
    +'<span style="font-size:12px;color:#9D174D;font-weight:700;">◆ '+(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(0):'Astreinte forte')+' :</span> '+badge1
    +'<span style="font-size:12px;color:#854D0E;font-weight:700;margin-left:6px;">● '+(typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel(1):'Astreinte faible')+' :</span> '+badge2
    +(piquetsValidated?'<span style="background:#22C55E;color:#fff;border-radius:10px;padding:2px 10px;font-size:11px;font-weight:600;">&#x2705; Validé</span>':'')
    +'</div>';
  if(piquetsValidated&&!isAdmin){
    html+='<div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:#166534;">&#x2705; Piquets validés. '+(validatedTeamCorrection?'Vous pouvez corriger un créneau avec un motif ; chaque correction est tracée.':'Semaine passée : lecture seule.')+'</div>';
  }
  html+='<div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:8px 10px;margin-bottom:10px;font-size:11px;color:#1D4ED8;">Les rangs « 1er départ », « 2e départ » désignent les équipages du piquet. Le camion réellement utilisé est choisi au premier départ de la tournée.</div>';
  if(canAction&&(ASTR_CONFIG.engins||[]).some(function(e){return /^VTU\b/i.test(String(e));})){
    html+='<button type="button" class="btn sm" style="margin-bottom:10px;background:#059669;color:#fff;border-color:#059669;" onclick="openPiquetWeekly(\''+wk+'\')">💡 Préparer la semaine VTU</button>';
    if((PIQUETS[wk]||[]).length)html+='<button type="button" class="btn sm" style="margin:0 0 10px 8px;" onclick="openPiquetWeeklyReview(\''+wk+'\')">Nouvelle proposition sans modifier la feuille</button>';
  }

  // Afficher avertissement si deadline piquet passee
  if(pastDeadlinePiquet&&!isAdmin){
    html+='<div style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:#854F0B;">';
    const dlpLabel=JOURS_DL[dlp.dayOfWeek]+' '+pad(dlp.hour)+':'+pad(dlp.minute);
    html+='\u26A0\uFE0F D\u00e9lai de validation d\u00e9pass\u00e9 ('+dlpLabel+'). '+(validatedTeamCorrection?'Corrections ciblées possibles avec motif.':'Contactez un administrateur pour toute modification.')+'</div>';
  } else if(astrPiquetWeek===0&&!pastDeadlinePiquet&&isRespEquipe()&&!isAdmin){
    const dlpDateStr=dlpDate.getDate()+'/'+(dlpDate.getMonth()+1)+'/'+dlpDate.getFullYear();
    const dlpLabel=JOURS_DL[dlp.dayOfWeek]+' '+dlpDateStr+' \u00e0 '+pad(dlp.hour)+'h'+pad(dlp.minute);
    html+='<div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:11px;color:#1D4ED8;">\u23F0 D\u00e9lai de validation\u00a0: '+dlpLabel+'</div>';
  }
  const periodColors={m:'#B5D4F4',a:'#C0DD97',s:'#CECBF6',n:'#FAC775'};
  html+='<div style="display:flex;flex-wrap:wrap;gap:14px;margin-bottom:10px;font-size:11px;color:var(--t2);">'
    +periods.map(function(period){return '<span><span style="display:inline-block;width:10px;height:10px;background:'+periodColors[period.key]+';border-radius:2px;margin-right:4px;"></span>'
      +period.label+' '+pad(Math.floor(period.from/60)%24)+':00&ndash;'+pad(Math.floor(period.to/60)%24)+':00</span>';}).join('')
    +'</div>';

  function getTranche(p){
    const d=timeToMin(p.debut);
    if(d<periods[0].from||periods[3].from<1440&&d>=periods[3].from)return 'n';
    if(d<periods[0].to)return 'm';
    if(d<periods[1].to)return 'a';
    return 's';
  }

  JOURS_FULL.forEach(function(jour,di){
    const jourDate=new Date(mon);jourDate.setDate(jourDate.getDate()+di);
    const isToday=getDS(jourDate)===getDS(N());
    const MOIS_PIQUET=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
    const JOUR_BG=['#EEF2FF','#FFF7ED','#ECFDF5','#FFF1F2','#F0F9FF','#FFFBEB','#F5F3FF'];
    const JOUR_FG=['#4338CA','#C2410C','#065F46','#BE123C','#0369A1','#92400E','#6D28D9'];
    const dateFullStr=jourDate.getDate()+' '+MOIS_PIQUET[jourDate.getMonth()]+' '+jourDate.getFullYear();
    const bg=isToday?'#E6F1FB':JOUR_BG[di];
    const fg=isToday?'#185FA5':JOUR_FG[di];

    html+='<div style="margin-bottom:14px;border:1.5px solid var(--brd);border-radius:10px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);">';
    html+='<div style="display:flex;align-items:center;gap:8px;padding:9px 14px;background:'+bg+';border-bottom:1.5px solid var(--brd);">'
      +'<span style="font-size:14px;font-weight:700;color:'+fg+';">'+jour+' '+dateFullStr+'</span>'
      +(isToday?'<span style="background:#185FA5;color:#fff;border-radius:10px;padding:1px 8px;font-size:10px;margin-left:4px;">Aujourd&rsquo;hui</span>':'')
      +'</div>';

    html+='<table style="width:100%;border-collapse:collapse;table-layout:fixed;">'
      +'<colgroup>'
      +'<col style="width:80px"/>'
      +'<col style="width:calc((100% - 80px - 100px)/4)"/>'
      +'<col style="width:calc((100% - 80px - 100px)/4)"/>'
      +'<col style="width:calc((100% - 80px - 100px)/4)"/>'
      +'<col style="width:calc((100% - 80px - 100px)/4)"/>'
      +'<col style="width:100px"/>'
      +'</colgroup>'
      +'<thead><tr style="background:var(--bg);">'
      +'<th style="padding:5px 8px;font-size:10px;font-weight:500;color:var(--t2);border-right:0.5px solid var(--brd);border-bottom:0.5px solid var(--brd);text-align:center;">Engin</th>'
      +'<th style="padding:5px 8px;font-size:10px;font-weight:500;color:var(--t2);border-right:0.5px solid var(--brd);border-bottom:0.5px solid var(--brd);">Matin</th>'
      +'<th style="padding:5px 8px;font-size:10px;font-weight:500;color:var(--t2);border-right:0.5px solid var(--brd);border-bottom:0.5px solid var(--brd);">Apr&egrave;s-midi</th>'
      +'<th style="padding:5px 8px;font-size:10px;font-weight:500;color:var(--t2);border-right:0.5px solid var(--brd);border-bottom:0.5px solid var(--brd);">Soir</th>'
      +'<th style="padding:5px 8px;font-size:10px;font-weight:500;color:var(--t2);border-bottom:0.5px solid var(--brd);border-right:0.5px solid var(--brd);">Nuit</th>'
      +'<th style="padding:5px 8px;font-size:10px;border-bottom:0.5px solid var(--brd);text-align:right;"></th>'
      +'</tr></thead><tbody>';

    sortVehicleNames(ASTR_CONFIG.engins).forEach(function(engin){
      const pJour=PIQUETS[wk].filter(function(p){return p.engin===engin&&p.jour===jour;});
      const tranches={m:[],a:[],s:[],n:[]};
      pJour.forEach(function(p){tranches[getTranche(p)].push(p);});

      function cellHtml(list,bg,fg){
        if(!list.length)return '<span style="font-size:11px;color:var(--t2);">&mdash;</span>';
        return list.map(function(p){
          const globalIdx=PIQUETS[wk].indexOf(p);
          // Lire l'ancien format sans modifier la copie locale : le serveur
          // compare l'état exact avant d'accepter une correction ciblée.
          const displayMembres=piquetDisplayMembers(p);
          // Grouper par rôle
          const roles=['Chef d\u2019agr\u00e8s','Conducteur','Chef d\u2019\u00e9quipe','\u00c9quipier'];
          const roleAbbr={'Chef d\u2019agr\u00e8s':'CA','Conducteur':'Cond.','Chef d\u2019\u00e9quipe':'CE','\u00c9quipier':'\u00c9q.'};
          let crew='';
          roles.forEach(function(role){
            const ms=displayMembres.filter(function(m){
              return String(m.role||'').replace(/[’']/g,'')===role.replace(/[’']/g,'');
            });
            if(!ms.length)return;
            crew+='<div style="font-size:9px;opacity:.7;margin-top:2px;">'+roleAbbr[role]+'</div>';
            ms.forEach(function(m){
              const u=USERS.find(function(x){return x.l===m.login;});
              const heures=(m.hDebut&&m.hFin&&(m.hDebut!==p.debut||m.hFin!==p.fin))
                ?'<span style="font-size:9px;opacity:.7;margin-left:3px;">'+m.hDebut+'&ndash;'+m.hFin+'</span>':'';
              const sol=getSollicitation(m.login);
              const solBadge='';
              crew+='<div style="font-weight:500;font-size:11px;">'+(u?fullName(u):m.login)+heures+solBadge+'</div>';
            });
          });
          const del=canAdd&&!validatedTeamCorrection?'<button class="btn sm" style="font-size:10px;padding:1px 5px;color:#E24B4A;margin-top:2px;" onclick="delPiquet(\''+wk+'\','+globalIdx+')">&times;</button>':'';
          const incomplete=!p.chefAgres||!p.conducteur;
          const presenceWarning=piquetPresenceWarning(p);
          const warning=incomplete?'<div style="font-size:10px;font-weight:700;color:#9A3412;background:#FFEDD5;border-radius:4px;padding:3px;margin:3px 0;">À compléter — départ non garanti</div>'
            :presenceWarning
              ?'<div style="font-size:10px;font-weight:700;color:#9A3412;background:#FFEDD5;border-radius:4px;padding:3px;margin:3px 0;">'+escHtml(presenceWarning)+'</div>':'';
          const edit=canAdd?'<button class="btn sm" style="font-size:10px;padding:1px 5px;margin-top:2px;margin-right:2px;" onclick="editPiquet(\''+wk+'\','+globalIdx+')">&#x270F;</button>':'';
          const dragAttrs=canAction?' draggable="true" ondragstart="piquetDragStart(event,\''+wk+'\','+globalIdx+')" style="background:'+bg+';color:'+fg+';border-radius:5px;padding:4px 7px;margin-bottom:3px;cursor:grab;"':' style="background:'+bg+';color:'+fg+';border-radius:5px;padding:4px 7px;margin-bottom:3px;"';
          return '<div'+dragAttrs+'>'
            +'<div style="font-size:10px;font-weight:500;opacity:.8;margin-bottom:2px;">'+p.debut+'&ndash;'+p.fin+'</div>'
            +crew+warning+'<div>'+edit+del+'</div></div>';
        }).join('');
      }

      const addBtn=canAdd?'<button class="btn pr sm" style="font-size:10px;padding:2px 7px;white-space:nowrap;" onclick="addPiquet(\''+wk+'\',\''+engin+'\',\''+jour+'\')">+ Cr&eacute;neau</button>':'';

      html+='<tr style="border-bottom:0.5px solid var(--brd);">'
        +'<td style="padding:6px 8px;font-size:11px;font-weight:500;text-align:center;background:var(--bg);border-right:0.5px solid var(--brd);">&#x1F692; '+piquetDepartureLabel(engin)+'</td>'
        +'<td class="pq-drop-cell'+(currentDayIdx===di&&currentPeriod?.key==='m'?' pq-current-slot':'')+'" data-wk="'+wk+'" data-jour="'+jour+'" data-tr="m" data-engin="'+engin+'" style="padding:6px 8px;border-right:0.5px solid var(--brd);">'+cellHtml(tranches.m,'#E6F1FB','#185FA5','m')+'</td>'
        +'<td class="pq-drop-cell'+(currentDayIdx===di&&currentPeriod?.key==='a'?' pq-current-slot':'')+'" data-wk="'+wk+'" data-jour="'+jour+'" data-tr="a" data-engin="'+engin+'" style="padding:6px 8px;border-right:0.5px solid var(--brd);">'+cellHtml(tranches.a,'#EAF3DE','#3B6D11','a')+'</td>'
        +'<td class="pq-drop-cell'+(currentDayIdx===di&&currentPeriod?.key==='s'?' pq-current-slot':'')+'" data-wk="'+wk+'" data-jour="'+jour+'" data-tr="s" data-engin="'+engin+'" style="padding:6px 8px;border-right:0.5px solid var(--brd);">'+cellHtml(tranches.s,'#EEEDFE','#534AB7','s')+'</td>'
        +'<td class="pq-drop-cell'+(currentDayIdx===di&&currentPeriod?.key==='n'?' pq-current-slot':'')+'" data-wk="'+wk+'" data-jour="'+jour+'" data-tr="n" data-engin="'+engin+'" style="padding:6px 8px;border-right:0.5px solid var(--brd);">'+cellHtml(tranches.n,'#FAEEDA','#854F0B','n')+'</td>'
        +'<td style="padding:4px 6px;text-align:right;vertical-align:middle;white-space:nowrap;">'+addBtn+'</td>'
        +'</tr>';
    });

    html+='</tbody></table></div>';
  });

  // Synthese dispos - toutes les équipes
  const sansEqPiquet=USERS.filter(function(u){return !getEquipeOfUser(u.l,wk);});
  html+='<div style="font-size:12px;font-weight:600;margin-top:12px;margin-bottom:6px;">Disponibilit&eacute;s</div>';
  html+='<div style="background:var(--bg);border:1px solid var(--brd);border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:10.5px;color:var(--t2);line-height:1.5;">'
    +'<div style="font-weight:600;color:var(--t1);margin-bottom:3px;">L&eacute;gende des indicateurs</div>'
    +'<div style="display:flex;align-items:center;gap:5px;margin-bottom:2px;flex-wrap:wrap;"><span style="display:inline-block;width:44px;height:8px;border-radius:3px;background:linear-gradient(to right,rgb(226,75,74),rgb(245,158,11),rgb(34,197,94));flex-shrink:0;"></span><b>Dispo</b>&nbsp;: part des heures o&ugrave; l\'agent s\'est d&eacute;clar&eacute; disponible dans la semaine <span style="color:var(--t2);">(rouge &le;&nbsp;25&nbsp;% &rarr; vert &ge;&nbsp;75&nbsp;%)</span>.</div>'
    +'<div style="display:flex;align-items:center;gap:5px;margin-bottom:2px;"><span style="display:inline-block;width:11px;height:8px;border-radius:3px;background:#378ADD;flex-shrink:0;"></span><b>R&eacute;partition</b>&nbsp;: part des heures de piquet de l\'agent sur le total des heures de piquet de la caserne (&eacute;quilibre entre agents).</div>'
    +'<div style="display:flex;align-items:center;gap:5px;"><span style="display:inline-block;width:11px;height:8px;border-radius:3px;background:#7F77DD;flex-shrink:0;"></span><b>Occupation</b>&nbsp;: part des heures de piquet de l\'agent sur les 168&nbsp;h de la semaine.</div>'
    +'</div>';
  const dispoPlanSlots=!PLANNING_ROTATIONS[wk]?[]:(typeof PLANNING_ROTATIONS[wk]==='string'?[PLANNING_ROTATIONS[wk]]:(Array.isArray(PLANNING_ROTATIONS[wk])?PLANNING_ROTATIONS[wk]:[]));
  sortEquipes(EQUIPES).map(eq=>equipeForWeek(eq,wk)).forEach(function(eq){
    if(!eq.membres.length)return;
    const isEq1=dispoPlanSlots[0]===eq.id,isEq2=dispoPlanSlots[1]===eq.id;
    const labelSuffix=isEq1?' <span style="background:#FDF2F8;color:#9D174D;border:1px solid #F9A8D4;border-radius:4px;padding:1px 5px;font-size:9px;">◆ Forte</span>':isEq2?' <span style="background:#FEF9C3;color:#713F12;border:1px solid #FCD34D;border-radius:4px;padding:1px 5px;font-size:9px;">● Faible</span>':'';
    html+='<div class="panel" style="padding:8px;margin-bottom:6px;">'
      +'<div style="font-size:11px;font-weight:600;color:'+eq.color+';margin-bottom:6px;">'+eq.nom+labelSuffix+'</div>';
    sortByGradeThenName(eq.membres.map(function(l){return USERS.find(function(x){return x.l===l;});}).filter(Boolean)).forEach(function(u){
      const dispos=DISPOS[wk]?.[u.l]||{};
      const nb=Object.entries(dispos).filter(function(entry){return entry[1]===true&&personnelDispoKeyAllowed(wk,u.l,entry[0],eq.granularity);}).length;
      const total=getSlotsPerDay(eq.granularity)*7;
      const pct=total>0?Math.round(nb/total*100):0;
      const pctColor=pctDispoColor(pct); // échelle progressive : rouge ≤25%, vert ≥75%
      // Nombre de piquets affectés à cet agent cette semaine
      const piquetsSem=PIQUETS[wk]||[];
      const nbPiquet=piquetsSem.filter(function(p){
        const membres=p.membres&&p.membres.length?p.membres:[
          p.chefAgres?{login:p.chefAgres}:null,
          p.conducteur?{login:p.conducteur}:null,
          p.chefEquipe?{login:p.chefEquipe}:null,
          p.stagiaire?{login:p.stagiaire}:null,
        ].filter(Boolean);
        return membres.some(function(m){return m.login===u.l;});
      }).length;
      const sol=getSollicitation(u.l);
      html+='<div class="eq-member-row" style="display:block;">'
        +'<div style="font-weight:500;font-size:12px;">'+fullName(u)+'</div>'
        +_renderAgentBars(u.l,pct,pctColor)
        +'</div>';
    });
    html+='</div>';
  });
  if(sansEqPiquet.length){
    html+='<div class="panel" style="padding:8px;margin-bottom:6px;"><div style="font-size:11px;font-weight:600;color:#888;margin-bottom:6px;">Sans &eacute;quipe</div>';
    sortByGradeThenName(sansEqPiquet).forEach(function(u){
      const dispos=DISPOS[wk]?.[u.l]||{};
      const gran=dispoGranularityFor(u.l);
      const nb=Object.entries(dispos).filter(function(entry){return entry[1]===true&&personnelDispoKeyAllowed(wk,u.l,entry[0],gran);}).length;
      const total=getSlotsPerDay(gran)*7;
      const pct=total>0?Math.round(nb/total*100):0;
      const pctColor=pctDispoColor(pct); // échelle progressive : rouge ≤25%, vert ≥75%
      const nbPiquet=(PIQUETS[wk]||[]).filter(function(p){
        const membres=p.membres&&p.membres.length?p.membres:[
          p.chefAgres?{login:p.chefAgres}:null,
          p.conducteur?{login:p.conducteur}:null,
        ].filter(Boolean);
        return membres.some(function(m){return m.login===u.l;});
      }).length;
      const solSE=getSollicitation(u.l);
      html+='<div class="eq-member-row" style="display:block;">'
        +'<div style="font-weight:500;font-size:12px;">'+fullName(u)+'</div>'
        +_renderAgentBars(u.l,pct,pctColor)
        +'</div>';
    });
    html+='</div>';
  }

  // Seules les modifications faites après validation figurent au journal.
  // Les anciennes lignes sans marqueur sont conservées, mais non affichées.
  if(piquetsValidated&&(isAdmin||isResp)){
    const log=piquetVisibleChangeLog(wk);
    if(log.length){
      html+='<details style="margin-top:12px;background:var(--bg);border-radius:10px;">'
        +'<summary style="padding:10px 12px;cursor:pointer;font-size:11px;font-weight:600;color:var(--t2);text-transform:uppercase;letter-spacing:.04em;display:flex;align-items:center;justify-content:space-between;">'
        +'&#x1F4DD; Journal des modifications'
        +' <span style="font-size:10px;background:var(--brd);border-radius:10px;padding:1px 7px;font-weight:400;">'+log.length+'</span></summary>'
        +'<div style="padding:0 12px 10px;">';
      log.slice().reverse().forEach(function(e){
        html+='<div style="padding:6px 0;border-bottom:1px solid var(--brd);font-size:11px;">'
          +'<span style="font-weight:600;">'+escHtml(String(e.auteur||''))+'</span>'
          +' <span style="color:var(--t2);">'+escHtml(String(e.date||''))+'</span>'
          +' — <span style="text-transform:uppercase;font-size:10px;background:'+(e.action==='suppression'?'#FEE2E2':e.action==='ajout'?'#DCFCE7':'#FEF9C3')+';padding:1px 6px;border-radius:4px;">'+escHtml(String(e.action||''))+'</span>'
          +' <span>'+escHtml(String(e.piquet||''))+'</span>'
          +(e.membres&&e.membres!=='-'?'<br><span style="color:var(--t2);padding-left:8px;">Membres : '+escHtml(String(e.membres))+'</span>':'')
          +(e.details?'<br><span style="color:var(--t2);padding-left:8px;">'+escHtml(String(e.details))+'</span>':'')
          +'</div>';
      });
      html+='</div></details>';
    }
  }
  document.getElementById('astr-piquet-content').innerHTML=html;
  if(astrPiquetWeek===0&&currentPeriod){
    const nextBoundary=dayZero.getTime()+(currentDayIdx*1440+currentPeriod.to)*60000;
    astrPiquetNowTimer=setTimeout(function(){
      const pane=document.getElementById('astr-piquets');
      if(pane&&pane.style.display!=='none')rAstrPiquets();
    },Math.max(1000,nextBoundary-Date.now()+100));
  }
}

// ── Drag & drop des piquets entre tranches et engins ──
let _piquetDragData=null;
function piquetDragStart(event,wk,globalIdx){
  _piquetDragData={wk,globalIdx};
  event.dataTransfer.effectAllowed='move';
}
document.addEventListener('dragover',function(e){
  const cell=e.target.closest('.pq-drop-cell');
  if(cell){e.preventDefault();cell.style.outline='2px dashed #C0392B';cell.style.background='rgba(192,57,43,.06)';}
});
document.addEventListener('dragleave',function(e){
  const cell=e.target.closest('.pq-drop-cell');
  if(cell&&!cell.contains(e.relatedTarget)){cell.style.outline='';cell.style.background='';}
});
document.addEventListener('drop',function(e){
  const cell=e.target.closest('.pq-drop-cell');
  if(cell){cell.style.outline='';cell.style.background='';}
  if(!cell||!_piquetDragData)return;
  e.preventDefault();
  const wk=cell.dataset.wk;
  const jour=cell.dataset.jour;
  const tranche=cell.dataset.tr;
  const newEngin=cell.dataset.engin;
  if(_piquetDragData.wk!==wk)return;
  const p=PIQUETS[wk][_piquetDragData.globalIdx];
  if(!p)return;
  const original=JSON.stringify(p);
  const previousSlot=piquetDepartureLabel(p.engin)+' '+p.jour+' '+p.debut+'-'+p.fin;
  // Changer de tranche applique les horaires de référence de cette période.
  const tranchesHoraires=Object.fromEntries(astrPeriodsForWeek(wk).map(function(period){
    return [period.key,[pad(Math.floor(period.from/60)%24)+':00',pad(Math.floor(period.to/60)%24)+':00']];
  }));
  const anciennesHeures=[p.debut,p.fin];
  const nouvellesHeures=tranchesHoraires[tranche];
  const nextDebut=nouvellesHeures?nouvellesHeures[0]:p.debut;
  const nextFin=nouvellesHeures?nouvellesHeures[1]:p.fin;
  const membres=p.membres&&p.membres.length?p.membres:[p.chefAgres,p.conducteur,p.chefEquipe,p.stagiaire].filter(Boolean).map(function(login){return {login:login,hDebut:p.debut,hFin:p.fin};});
  const indisponible=membres.find(function(member){
    const debut=nouvellesHeures&&member.hDebut===p.debut?nextDebut:member.hDebut||nextDebut;
    const fin=nouvellesHeures&&member.hFin===p.fin?nextFin:member.hFin||nextFin;
    return !personnelPiquetMemberAllowed(wk,member.login,jour,debut,fin);
  });
  if(indisponible){
    _piquetDragData=null;
    showToast('Déplacement refusé : '+personnelScheduleName(indisponible.login)+' est indisponible sur ce créneau.','warn');
    return;
  }
  if(nouvellesHeures){
    p.debut=nouvellesHeures[0];p.fin=nouvellesHeures[1];
    (p.membres||[]).forEach(function(m){
      if(m.hDebut===anciennesHeures[0])m.hDebut=p.debut;
      if(m.hFin===anciennesHeures[1])m.hFin=p.fin;
    });
  }
  delete p._tranche;
  p.jour=jour;
  if(newEngin&&newEngin!==p.engin)p.engin=newEngin;
  _piquetDragData=null;
  if(JSON.stringify(p)!==original)logPiquetChange(wk,'modification',p,'Déplacé depuis '+previousSlot);
  saveData();rAstrPiquets();
});

// ── Édition d'un créneau existant par double-clic ──
function editPiquet(wk,globalIdx){
  const p=PIQUETS[wk]?.[globalIdx];if(!p)return;
  document.getElementById('mt').textContent='Modifier le cr\u00e9neau';
  document.getElementById('mi').textContent=piquetDepartureLabel(p.engin)+' \u2014 '+p.jour;
  document.getElementById('mb').innerHTML=pqBuildForm(wk,p.engin,p.jour,{...p,membres:piquetDisplayMembers(p)})
    +'<div id="pq-err" style="font-size:12px;color:#E24B4A;display:none;margin-bottom:8px;"></div>'
    +'<div class="brow">'
    +'<button class="btn pr sm" onclick="confirmEditPiquet(\'' + wk + '\',' + globalIdx + ')">&#x2714; Enregistrer</button>'
    +'<button class="btn sm danger" onclick="delPiquet(\'' + wk + '\',' + globalIdx + ')">&#x1F5D1; Supprimer</button>'
    +'<button class="btn sm" onclick="cM()">Annuler</button></div>';
  document.getElementById('mo').style.display='flex';
  setTimeout(function(){
    pqPrefillSelects(p);
    pqFinHint(document.getElementById('pq-fin'));
    const d=document.getElementById('pq-debut'),f=document.getElementById('pq-fin');
    if(d)d.dataset.prev=d.value;if(f)f.dataset.prev=f.value;
    pqRefreshDispos();
  },50);
}

function piquetTeamCorrectionRequired(wk){
  return PIQUETS_VALIDATED[wk]===true&&isRespEquipe()&&!isAdminModeActive();
}
let _agaiPiquetCorrectionRunning=false;
async function correctValidatedPiquet(wk,action,index,nextPiquet){
  if(_agaiPiquetCorrectionRunning){
    showToast('Correction déjà en cours. Attendez la réponse du serveur.','warn');return false;
  }
  const reasonEl=document.getElementById('pq-correction-reason');
  const reason=String(reasonEl?.value||'').trim();
  if(reason.length<10||reason.length>500){
    showToast('Indiquez un motif de correction de 10 à 500 caractères.','warn');return false;
  }
  if(getWeekOffset(wk)<0||!piquetTeamCorrectionRequired(wk)){
    showToast('Correction non autorisée pour cette semaine.','warn');return false;
  }
  if(!USE_RECORDS||!PERSONNEL_ONLINE_GATE||!_agaiAuthAccessToken()){
    showToast('Connexion au serveur requise. Aucun piquet modifié.','warn');return false;
  }
  const configId=_rcId(CURRENT_CASERNE_ID,'config','main');
  let queuedRows;
  try{queuedRows=await _rcOutboxGetRows();}
  catch(error){showToast('État de synchronisation indisponible. Aucun piquet modifié.','warn');return false;}
  if(_rcSaving||_rcPulling||_rcPendingDirty.has(configId)
    ||queuedRows.some(function(row){return row.id===configId;})){
    showToast('Une synchronisation du planning est en cours. Réessayez après « Sync OK ».','warn');return false;
  }
  _agaiPiquetCorrectionRunning=true;
  try{
  const expected=JSON.parse(JSON.stringify(PIQUETS[wk]||[]));
  let response;
  try{
    response=await _agaiFetchWithTimeout(SB_URL+'/rest/v1/rpc/agai_correct_validated_piquet',{
      method:'POST',headers:_sbHeaders,body:JSON.stringify({
        p_week:wk,p_expected:expected,p_action:action,p_index:index,
        p_next_piquet:nextPiquet||null,p_reason:reason
      })
    },45000);
  }catch(error){
    showToast('Serveur inaccessible. Aucun piquet modifié.','warn');return false;
  }
  if(!response.ok){
    let detail='';try{detail=await response.text();}catch(error){}
    showToast(/AGAI_PIQUET_REVISION_CONFLICT/.test(detail)
      ?'Le piquet a changé sur un autre appareil. Rechargez les données avant de réessayer.'
      :'Correction refusée par le serveur. Aucun piquet modifié.','warn');
    _rcRequestRealtimePull(150);return false;
  }
  let result;try{result=await response.json();}
  catch(error){
    showToast('Réponse serveur illisible. Actualisez les données.','warn');
    _rcRequestRealtimePull(150);return false;
  }
  if(!result||!Array.isArray(result.piquets)){
    showToast('Réponse serveur incomplète. Actualisez les données.','warn');
    _rcRequestRealtimePull(150);return false;
  }
  PIQUETS[wk]=result.piquets;
  if(!PIQUETS._log)PIQUETS._log={};
  PIQUETS._log[wk]=Array.isArray(result.log)?result.log:[];
  PIQUETS._replacementRevision=result.revision;
  if(CD())CD().piquets=PIQUETS;
  cM();rAstrPiquets();
  _rcRequestRealtimePull(150);
  showToast('Correction enregistrée et tracée.','success');return true;
  }finally{_agaiPiquetCorrectionRunning=false;}
}

function confirmEditPiquet(wk,globalIdx){
  const p=PIQUETS[wk]?.[globalIdx];if(!p)return;
  const original=JSON.stringify(p);
  const enginEl=document.getElementById('pq-engin');
  const jour=document.getElementById('pq-jour').value;
  const debut=document.getElementById('pq-debut').value;
  const fin=document.getElementById('pq-fin').value;
  const note=document.getElementById('pq-note')?.value.trim()||'';
  const membres=pqGetMembres(wk);
  const err=document.getElementById('pq-err');err.style.display='none';
  const indisponible=membres.find(function(m){return !personnelPiquetMemberAllowed(wk,m.login,jour,m.hDebut||debut,m.hFin||fin);});
  if(indisponible){err.style.display='block';err.textContent='Cet agent ne peut pas être affecté pendant son absence : '+personnelScheduleName(indisponible.login);return;}
  const conflits=[];
  membres.forEach(function(m){
    if(hasConflitPiquet(wk,m.login,jour,m.hDebut||debut,m.hFin||fin,globalIdx)){
      const u=USERS.find(function(x){return x.l===m.login;});
      conflits.push((u?u.prenom+' '+u.nom:m.login)+' ('+m.role+')');
    }
  });
  if(conflits.length){err.style.display='block';err.textContent='&#x26A0; Conflit : '+conflits.join(', ');return;}
  const nextP={...p};
  if(enginEl)nextP.engin=enginEl.value;
  nextP.jour=jour;nextP.debut=debut;nextP.fin=fin;nextP.note=note;nextP.membres=membres;
  // Rétrocompatibilité
  const _nr=function(s){return (s||'').toLowerCase().replace(/[èéê]/g,'e').replace(/[^a-z]/g,'');};
  const ca=membres.find(function(m){return _nr(m.role)===_nr("Chef d'agrès");});
  const co=membres.find(function(m){return _nr(m.role)===_nr('Conducteur');});
  const ceq=membres.find(function(m){return _nr(m.role)===_nr("Chef d'équipe");});
  const eq=membres.find(function(m){return _nr(m.role)===_nr('Équipier');});
  nextP.chefAgres=ca?ca.login:'';nextP.conducteur=co?co.login:'';
  nextP.chefEquipe=ceq?ceq.login:'';nextP.stagiaire=eq?eq.login:'';
  if(note.startsWith('Présence partielle : '))nextP.note=piquetPresenceWarning(nextP);
  delete nextP._tranche;
  if(piquetTeamCorrectionRequired(wk)){
    correctValidatedPiquet(wk,'modification',globalIdx,nextP);return;
  }
  Object.assign(p,nextP);
  delete p._tranche;
  if(JSON.stringify(p)!==original)logPiquetChange(wk,'modification',p);
  saveData();cM();rAstrPiquets();
}



function piquetVisibleChangeLog(wk){
  return (PIQUETS._log&&PIQUETS._log[wk]||[]).filter(function(entry){
    return entry&&entry.apresValidation===true;
  });
}
function logPiquetChange(wk, action, piquet, details) {
  if(PIQUETS_VALIDATED[wk]!==true)return false;
  if(!PIQUETS._log) PIQUETS._log = {};
  if(!PIQUETS._log[wk]) PIQUETS._log[wk] = [];
  const membres = (piquet.membres||[]).map(function(m){
    const u = USERS.find(function(x){return x.l===m.login;});
    return (u ? u.nom+' '+u.prenom : m.login) + ' ('+m.role+')';
  }).join(', ');
  PIQUETS._log[wk].push({
    apresValidation: true,
    date: new Date().toLocaleString('fr-FR'),
    auteur: CU ? CU.nom+' '+CU.prenom : '?',
    action: action,
    piquet: piquetDepartureLabel(piquet.engin)+' '+piquet.jour+' '+piquet.debut+'-'+piquet.fin,
    membres: membres||'-',
    details: details||''
  });
  if(CD()) CD().piquets = PIQUETS;
  return true;
}

function delPiquet(wk,globalIdx){
  if(astrPiquetWeek<0){showToast('Semaine passée — lecture seule','warn');return;}
  const p=PIQUETS[wk][globalIdx];
  if(piquetTeamCorrectionRequired(wk)){
    if(!document.getElementById('pq-correction-reason')){
      editPiquet(wk,globalIdx);
      showToast('Indiquez le motif dans le formulaire avant de supprimer.','info');return;
    }
    correctValidatedPiquet(wk,'suppression',globalIdx,null);return;
  }
  confirmModal('Supprimer ce créneau ?',function(){
    logPiquetChange(wk,'suppression',p);
    PIQUETS[wk].splice(globalIdx,1);
    saveData();rAstrPiquets();
  });
}
function clearPiquetsSemaine(){
  const mon=getMondayOfWeek(astrPiquetWeek);
  const wk=weekKey(mon);
  confirmModal('Supprimer tous les créneaux de la semaine '+weekLabel(mon)+' ?',function(){
    (PIQUETS[wk]||[]).forEach(function(p){
      logPiquetChange(wk,'suppression',p,'Effacement de la semaine');
    });
    PIQUETS[wk]=[];
    if(CD())CD().piquets=PIQUETS;
    saveData();rAstrPiquets();
    showToast('Tous les créneaux supprimés','success');
  });
}
let _agaiPiquetValidationRunning=false;
function validerPiquets(verified){
  if(typeof _agaiPiquetValidationRunning!=='undefined'&&_agaiPiquetValidationRunning)return;
  if(astrPiquetWeek<0){showToast('Impossible de modifier une semaine passée','warn');return;}
  const mon=getMondayOfWeek(astrPiquetWeek);
  const wk=weekKey(mon);
  if(PERSONNEL_ONLINE_GATE&&verified!==(typeof _pqPlanningValidationPermit==='undefined'?null:_pqPlanningValidationPermit)){
    if(typeof pqPlanningValidateBefore!=='function'){showToast('Vérification des disponibilités indisponible. Aucun piquet validé.','warn');return;}
    return pqPlanningValidateBefore(wk);
  }
  if(!(PIQUETS[wk]||[]).length){showToast('Aucun piquet à valider pour cette semaine.','warn');return;}
  const validationSnapshot=JSON.stringify(PIQUETS[wk]);
  const incomplete=(PIQUETS[wk]||[]).filter(function(p){return !p.chefAgres||!p.conducteur;}).length;
  const partialHours=(PIQUETS[wk]||[]).filter(function(p){return String(p.note||'').startsWith('Présence partielle : ');}).length;
  confirmModal(
    'Valider les piquets ET les disponibilités de la semaine '+weekLabel(mon)+'. '
      +(incomplete?incomplete+' piquet(s) restent à compléter : départ non garanti sur ces créneaux. ':'')
      +(partialHours?partialHours+' piquet(s) gardent des heures sans binôme : vérifiez les horaires individuels. ':'')
      +'Après validation, seuls les administrateurs pourront compléter ou corriger ces piquets.',
    async function(){
      if(PERSONNEL_ONLINE_GATE&&!await pqPlanningValidateCurrent(wk,validationSnapshot))return;
      if(JSON.stringify(PIQUETS[wk]||[])!==validationSnapshot){
        showToast('Les piquets ont changé pendant la confirmation. Vérifiez la semaine avant de valider.','warn');return;
      }
      if(PERSONNEL_ONLINE_GATE&&!isAdminModeActive()){
        if(typeof _rcValidateTeamPiquetWeek!=='function'){
          showToast('Validation sécurisée indisponible sur cette version.','warn');return;
        }
        _agaiPiquetValidationRunning=true;
        try{
          await _rcValidateTeamPiquetWeek(wk,PIQUETS[wk]||[]);
          await _rcPull(true);
          showToast(incomplete?'Semaine validée avec '+incomplete+' piquet(s) à compléter — départ non garanti.':'Piquets et disponibilités validés sur le serveur ✔',incomplete?'warn':'success');
          rAstrPiquets();
        }catch(error){
          showToast(String(error&&error.message||'Validation non enregistrée.'),'warn',7000);
        }finally{_agaiPiquetValidationRunning=false;}
        return;
      }
      // Valider piquets
      PIQUETS_VALIDATED[wk]=true;
      if(CD())CD().piquetsValidated=PIQUETS_VALIDATED;
      // Valider dispos en même temps
      DISPOS_VALIDATED[wk]=true;
      if(CD())CD().disposValidated=DISPOS_VALIDATED;
      saveData();
      showToast(incomplete?'Semaine validée avec '+incomplete+' piquet(s) à compléter — départ non garanti.':'Piquets et disponibilités validés ✔',incomplete?'warn':'success');
      rAstrPiquets();
    }
  );
}

function exportPiquets(){
  const mon=getMondayOfWeek(astrPiquetWeek);
  const wk=weekKey(mon);
  if(!canReadAstrWeek(wk)){showToast('La semaine et les piquets ne sont pas encore validés.','warn');return;}
  const piquetsSem=PIQUETS[wk]||[];
  const rule=astrScheduleForWeek(wk);
  const MOIS_FR=['janvier','f\u00e9vrier','mars','avril','mai','juin','juillet','ao\u00fbt','septembre','octobre','novembre','d\u00e9cembre'];

  function getTranche(p){
    const d=timeToMin(p.debut);
    if(d<rule.morningStart*60||d>=rule.nightStart*60)return 'nuit';
    if(d<rule.afternoonStart*60)return 'matin';
    if(d<rule.eveningStart*60)return 'am';
    return 'soir';
  }

  function getMembresExport(p){
    return p.membres&&p.membres.length?p.membres:[
      p.chefAgres?{role:'CA',login:p.chefAgres,hDebut:p.debut,hFin:p.fin}:null,
      p.conducteur?{role:'Cond.',login:p.conducteur,hDebut:p.debut,hFin:p.fin}:null,
      p.chefEquipe?{role:'CE',login:p.chefEquipe,hDebut:p.debut,hFin:p.fin}:null,
      p.stagiaire?{role:'\u00c9q.',login:p.stagiaire,hDebut:p.debut,hFin:p.fin}:null,
    ].filter(Boolean);
  }

  function membresNoms(p){
    const membres=getMembresExport(p);
    return membres.map(function(m){
      const u=USERS.find(function(x){return x.l===m.login;});
      const role=m.role?m.role+' : ':'';
      const hInfo=(m.hDebut&&m.hFin&&(m.hDebut!==p.debut||m.hFin!==p.fin))?' ('+m.hDebut+'-'+m.hFin+')':'';
      if(!u)return role+(m.login||'')+hInfo;
      return role+u.nom+' '+u.prenom.charAt(0)+'.'+hInfo;
    }).join('\n');
  }

  function trancheData(pJour,tranche){
    const list=pJour.filter(function(p){return getTranche(p)===tranche;});
    if(!list.length)return['',''];
    const noms=list.map(function(p,i){
      const prefix=list.length>1?'Cr\u00e9neau '+(i+1)+'\n':'';
      const membres=membresNoms(p)||'Aucun agent affect\u00e9';
      return prefix+membres+(p.note?'\nNote : '+p.note:'');
    }).join('\n\n');
    const horaires=list.map(function(p,i){
      return (list.length>1?'#'+(i+1)+' ':'')+p.debut+'-'+p.fin;
    }).join('\n');
    return[noms,horaires];
  }

  function doExport(){
    const XLSX=window.XLSX;
    const wb=XLSX.utils.book_new();
    const engins=sortVehicleNames(ASTR_CONFIG.engins);

    // Feuille r\u00e9cap semaine (1 tableau par jour, tous les engins)
    const recapData=[];
    recapData.push(['Fiche des piquets \u00e0 la semaine - '+weekLabel(mon),'','','','','','','','']);
    recapData.push(['Rang de d\u00e9part','Matin','Cr\u00e9neau','Apr\u00e8s-midi','Cr\u00e9neau','Soir','Cr\u00e9neau','Nuit','Cr\u00e9neau']);

    JOURS_FULL.forEach(function(jour,di){
      const jourDate=new Date(mon);jourDate.setDate(jourDate.getDate()+di);
      const dateStr=jour+' '+jourDate.getDate()+' '+MOIS_FR[jourDate.getMonth()]+' '+jourDate.getFullYear();
      recapData.push([dateStr,'','','','','','','','']);
      engins.forEach(function(engin){
        const pJour=piquetsSem.filter(function(p){return p.engin===engin&&p.jour===jour;});
        const [mN,mC]=trancheData(pJour,'matin');
        const [aN,aC]=trancheData(pJour,'am');
        const [sN,sC]=trancheData(pJour,'soir');
        const [nN,nC]=trancheData(pJour,'nuit');
        recapData.push([piquetDepartureLabel(engin),mN,mC,aN,aC,sN,sC,nN,nC]);
      });
      recapData.push(['','','','','','','','','']);
    });

    const wsRecap=XLSX.utils.aoa_to_sheet(recapData);
    wsRecap['!cols']=[{wch:14},{wch:25},{wch:12},{wch:25},{wch:12},{wch:25},{wch:12},{wch:25},{wch:12}];
    // Wrapping pour les cellules multi-agents
    for(const key in wsRecap){
      if(key[0]==='!')continue;
      if(!wsRecap[key].s)wsRecap[key].s={};
      wsRecap[key].s.alignment={wrapText:true,vertical:'top'};
    }
    XLSX.utils.book_append_sheet(wb,wsRecap,'Semaine');

    // Données exhaustives : une ligne par agent affecté, sans perdre les
    // créneaux multiples, les rôles, les horaires individuels ni les notes.
    const detailData=[[
      'Caserne','Semaine','Date','Jour','Rang de d\u00e9part','P\u00e9riode',
      'D\u00e9but piquet','Fin piquet','R\u00f4le','Identifiant',
      'Agent','D\u00e9but agent','Fin agent','Note'
    ]];
    const trancheLabels={matin:'Matin',am:'Apr\u00e8s-midi',soir:'Soir',nuit:'Nuit'};
    const caserneNom=(CC()&&CC().nom)||CURRENT_CASERNE_ID||'';
    JOURS_FULL.forEach(function(jour,di){
      const jourDate=new Date(mon);jourDate.setDate(jourDate.getDate()+di);
      const dateIso=jourDate.getFullYear()+'-'+pad(jourDate.getMonth()+1)+'-'+pad(jourDate.getDate());
      piquetsSem.filter(function(p){return p.jour===jour;}).forEach(function(p){
        const membres=getMembresExport(p);
        const base=[
          caserneNom,wk,dateIso,jour,piquetDepartureLabel(p.engin),trancheLabels[getTranche(p)]||'',
          p.debut||'',p.fin||''
        ];
        if(!membres.length){
          detailData.push(base.concat(['','','','','',p.note||'']));
          return;
        }
        membres.forEach(function(m){
          const u=USERS.find(function(x){return x.l===m.login;});
          detailData.push(base.concat([
            m.role||'',m.login||'',u?fullName(u):m.login||'',
            m.hDebut||p.debut||'',m.hFin||p.fin||'',p.note||''
          ]));
        });
      });
    });
    const wsDetail=XLSX.utils.aoa_to_sheet(detailData);
    wsDetail['!cols']=[
      {wch:24},{wch:12},{wch:12},{wch:12},{wch:12},{wch:14},{wch:12},
      {wch:12},{wch:22},{wch:22},{wch:28},{wch:12},{wch:12},{wch:35}
    ];
    for(const key in wsDetail){
      if(key[0]==='!')continue;
      if(!wsDetail[key].s)wsDetail[key].s={};
      wsDetail[key].s.alignment={wrapText:true,vertical:'top'};
    }
    XLSX.utils.book_append_sheet(wb,wsDetail,'Donn\u00e9es compl\u00e8tes');

    // Un onglet par jour
    JOURS_FULL.forEach(function(jour,di){
      const jourDate=new Date(mon);jourDate.setDate(jourDate.getDate()+di);
      const dateStr=jour+' '+jourDate.getDate()+'/'+pad(jourDate.getMonth()+1);
      const wsData=[];
      wsData.push([dateStr,'','','','','','','','']);
      wsData.push(['Rang de d\u00e9part','Matin','Cr\u00e9neau','Apr\u00e8s-midi','Cr\u00e9neau','Soir','Cr\u00e9neau','Nuit','Cr\u00e9neau']);
      engins.forEach(function(engin){
        const pJour=piquetsSem.filter(function(p){return p.engin===engin&&p.jour===jour;});
        const [mN,mC]=trancheData(pJour,'matin');
        const [aN,aC]=trancheData(pJour,'am');
        const [sN,sC]=trancheData(pJour,'soir');
        const [nN,nC]=trancheData(pJour,'nuit');
        wsData.push([piquetDepartureLabel(engin),mN,mC,aN,aC,sN,sC,nN,nC]);
      });
      const ws=XLSX.utils.aoa_to_sheet(wsData);
      ws['!cols']=[{wch:14},{wch:25},{wch:12},{wch:25},{wch:12},{wch:25},{wch:12},{wch:25},{wch:12}];
      XLSX.utils.book_append_sheet(wb,ws,jour.slice(0,3)+'.');
    });

    const fileName='Piquets_'+wk+'.xlsx';
    XLSX.writeFile(wb,fileName);
    showToast('Export t\u00e9l\u00e9charg\u00e9 : '+fileName,'success');
  }

  if(window.XLSX){doExport();}
  else{
    showToast('Chargement de SheetJS...','info');
    const s=document.createElement('script');
    s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload=doExport;
    s.onerror=function(){showToast('Impossible de charger SheetJS. V\u00e9rifiez votre connexion.','error');};
    document.head.appendChild(s);
  }
}


// ══════════════════════════════════════════════════════
// ÉQUIPES — gestion admin
// ══════════════════════════════════════════════════════
function saveAstrGranularity(){
  if(!isAdminModeActive())return;
  const value=Number(document.getElementById('astr-granularity-global')?.value);
  if(![15,30,60].includes(value))return;
  ASTR_CONFIG.granularity=value;
  if(CD())CD().astrConfig=ASTR_CONFIG;
  saveData();rAstrDispo();
}
function saveDeadline(){
  if(!isAdminModeActive())return;
  const day=parseInt(document.getElementById('dl-day').value);
  const time=document.getElementById('dl-time').value||'23:59';
  const [h,m]=time.split(':').map(Number);
  ASTR_CONFIG.deadline={dayOfWeek:day,hour:h,minute:m};
  if(CD())CD().astrConfig=ASTR_CONFIG;saveData();
  const saved=document.getElementById('dl-saved');
  saved.style.display='inline';
  setTimeout(()=>saved.style.display='none',2000);
}
function saveDeadlinePiquet(){
  if(!isAdminModeActive())return;
  const day=parseInt(document.getElementById('dlp-day').value);
  const time=document.getElementById('dlp-time').value||'18:00';
  const [h,m]=time.split(':').map(Number);
  if(!ASTR_CONFIG.deadlinePiquet)ASTR_CONFIG.deadlinePiquet={};
  ASTR_CONFIG.deadlinePiquet={dayOfWeek:day,hour:h,minute:m};
  if(CD())CD().astrConfig=ASTR_CONFIG;saveData();
  const saved=document.getElementById('dlp-saved');
  if(saved){saved.style.display='inline';setTimeout(()=>saved.style.display='none',2000);}
}
function saveWeekStart(){
  if(!isAdminModeActive()){showToast('Activez vos pouvoirs administrateur pour modifier les horaires.','warn');return;}
  const day=parseInt(document.getElementById('ws-day').value);
  if(day!==(ASTR_CONFIG.weekStartDay??1)){showToast('Le jour de début ne peut pas être déplacé sur une semaine déjà planifiée.','warn');return;}
  const hour=function(id){
    const value=document.getElementById(id)?.value||'';
    return /^\d{2}:00$/.test(value)?Number(value.slice(0,2)):NaN;
  };
  const h=hour('ws-hour'),afternoon=hour('ws-afternoon'),evening=hour('ws-evening');
  const nightRaw=hour('ws-night'),night=nightRaw===0?24:nightRaw;
  if(![h,afternoon,evening,night].every(Number.isInteger)||h<6||h>=12
    ||!(h<afternoon&&afternoon<evening&&evening<night&&night<=24)){
    showToast('Horaires invalides : matin < après-midi < soir < nuit < fin de nuit.','warn');return;
  }
  const date=document.getElementById('ws-effective-week')?.value||'';
  const monday=new Date(date+'T12:00:00');
  const effectiveWeek=date.replace(/-/g,'');
  if(!/^\d{8}$/.test(effectiveWeek)||Number.isNaN(monday.getTime())||monday.getDay()!==1
    ||effectiveWeek<=weekKey(getMondayOfWeek(0))){
    showToast('Choisissez un lundi futur comme date d’application.','warn');return;
  }
  if(!Array.isArray(ASTR_CONFIG.scheduleHistory))ASTR_CONFIG.scheduleHistory=[];
  if(!ASTR_CONFIG.scheduleHistory.length){
    const initial=astrScheduleHistory();
    if(initial.length)ASTR_CONFIG.scheduleHistory=initial.map(function(entry){return Object.assign({},entry);});
    else ASTR_CONFIG.scheduleHistory.push(Object.assign({effectiveWeek:'00000000',createdAt:'',author:'Règle antérieure'},astrScheduleForWeek('00000000')));
  }
  ASTR_CONFIG.scheduleHistory=ASTR_CONFIG.scheduleHistory.filter(function(entry){return entry.effectiveWeek!==effectiveWeek;});
  ASTR_CONFIG.scheduleHistory.push({effectiveWeek,weekStartHour:h,afternoonStart:afternoon,
    eveningStart:evening,nightStart:night,createdAt:new Date().toISOString(),author:CU.l});
  ASTR_CONFIG.scheduleHistory.sort(function(a,b){return a.effectiveWeek.localeCompare(b.effectiveWeek);});
  ASTR_CONFIG.weekStartHour=h;
  if(CD())CD().astrConfig=ASTR_CONFIG;saveData();
  const saved=document.getElementById('ws-saved');
  saved.style.display='inline';
  setTimeout(()=>saved.style.display='none',2000);
  rAstrEquipes();rAstrPlanning();rAstrDispo();
}
let _teamAuditRequest=0;
async function loadTeamAudit(){
  const panel=document.getElementById('astr-team-audit-panel');
  const state=document.getElementById('astr-team-audit-state');
  const list=document.getElementById('astr-team-audit-list');
  if(!panel||!state||!list||!isAdminModeActive())return;
  const caserne=CURRENT_CASERNE_ID,token=_agaiAuthAccessToken();
  if(!caserne||!token){state.textContent='Historique indisponible : connexion serveur nécessaire.';list.innerHTML='';return;}
  const request=++_teamAuditRequest;
  state.textContent='Chargement des changements confirmés par le serveur…';
  try{
    const headers={apikey:SB_KEY,Authorization:'Bearer '+token};
    if(CU&&CU.appRole==='administrateur_caserne'&&caserne!==CU.caserneId)
      headers['x-agai-admin-caserne']=caserne;
    const url=SB_REST+'/agai_personnel_audit?caserne_id=eq.'+encodeURIComponent(caserne)
      +'&action=in.(team_composition,team_identity_alias)'
      +'&select=occurred_at,actor_login,target_login,action,changes&order=occurred_at.desc,id.desc&limit=150';
    const response=await _agaiAuthFetchWithTimeout(url,{headers:headers},10000);
    if(!response.ok)throw new Error('HTTP '+response.status);
    const entries=await response.json();
    if(request!==_teamAuditRequest||!isAdminModeActive()||CURRENT_CASERNE_ID!==caserne)return;
    state.textContent=entries.length?entries.length+' changement'+(entries.length>1?'s':'')+' récent'+(entries.length>1?'s':'')+' (maximum 150).'
      :'Aucun changement d’équipe enregistré depuis l’activation du journal.';
    list.innerHTML=entries.map(function(entry){
      const changes=entry.changes||{};
      const after=changes.after||{};
      const aliasChange=entry.action==='team_identity_alias';
      const memberNames=(Array.isArray(after.membres)?after.membres:[]).map(function(login){
        const user=USERS.find(function(candidate){return candidate&&candidate.l===login;});
        return user?fullName(user):login;
      });
      const lead=USERS.find(function(user){return user&&user.l===after.resp;});
      const effective=String(changes.effectiveWeek||'');
      const effectiveLabel=/^\d{8}$/.test(effective)?effective.slice(6,8)+'/'+effective.slice(4,6)+'/'+effective.slice(0,4):'date inconnue';
      const date=new Date(entry.occurred_at);
      const when=Number.isNaN(date.getTime())?'Date inconnue':new Intl.DateTimeFormat('fr-FR',
        {dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(date);
      const aliasDetail=aliasChange?Object.entries(after).filter(function(pair){
        return !changes.before||changes.before[pair[0]]!==pair[1];
      }).map(function(pair){return escHtml(pair[0])+' → '+escHtml(pair[1]);}).join(', '):'';
      return '<div class="admin-audit-entry"><strong>'+escHtml(changes.equipe_nom||changes.equipe_id||'équipe inconnue')+'</strong>'
        +(aliasChange?' · identifiant modifié': ' · applicable semaine du '+escHtml(effectiveLabel))
        +(aliasChange?'<div>'+aliasDetail+'</div>':'<div>Responsable : '+escHtml(lead?fullName(lead):after.resp||'—')
          +' · Membres : '+escHtml(memberNames.join(', ')||'aucun')+'</div>')
        +'<div class="admin-audit-meta">Saisi '+escHtml(when)+' · par '+escHtml(entry.actor_login||'système')+'</div></div>';
    }).join('');
  }catch(error){
    if(request!==_teamAuditRequest)return;
    state.textContent='Historique indisponible pour le moment ; aucune équipe n’a été modifiée.';
    list.innerHTML='';
  }
}
function rAstrEquipes(){
  if(!isAdminModeActive()){
    const list=document.getElementById('astr-equipes-list');
    if(list)list.innerHTML='';
    const audit=document.getElementById('astr-team-audit-list');
    if(audit)audit.innerHTML='';
    return;
  }
  // Défense d'affichage : une ancienne configuration avec engins=null ne doit
  // jamais interrompre le rendu des équipes et des types de véhicules.
  if(!ASTR_CONFIG||typeof ASTR_CONFIG!=='object')ASTR_CONFIG={};
  if(!Array.isArray(ASTR_CONFIG.engins))ASTR_CONFIG.engins=_rcVehicleCatalogFromCaserneData(CD()||{});
  if(!ASTR_CONFIG.deadline)ASTR_CONFIG.deadline={dayOfWeek:5,hour:23,minute:59};
  if(!ASTR_CONFIG.deadlinePiquet)ASTR_CONFIG.deadlinePiquet={dayOfWeek:0,hour:18,minute:0};
  const globalGranularity=document.getElementById('astr-granularity-global');
  if(globalGranularity)globalGranularity.value=String([15,30,60].includes(Number(ASTR_CONFIG.granularity))?ASTR_CONFIG.granularity:60);
  // Initialiser les champs deadline
  const dlDay=document.getElementById('dl-day');
  const dlTime=document.getElementById('dl-time');
  if(dlDay)dlDay.value=String(ASTR_CONFIG.deadline.dayOfWeek);
  if(dlTime)dlTime.value=`${pad(ASTR_CONFIG.deadline.hour)}:${pad(ASTR_CONFIG.deadline.minute)}`;
  const dlpDay=document.getElementById('dlp-day');
  const dlpTime=document.getElementById('dlp-time');
  const dlp=ASTR_CONFIG.deadlinePiquet||{dayOfWeek:0,hour:18,minute:0};
  if(dlpDay)dlpDay.value=String(dlp.dayOfWeek);
  if(dlpTime)dlpTime.value=`${pad(dlp.hour)}:${pad(dlp.minute)}`;
  const wsDay=document.getElementById('ws-day');
  const wsHour=document.getElementById('ws-hour');
  if(wsDay)wsDay.value=String(ASTR_CONFIG.weekStartDay??1);
  const nextMonday=getMondayOfWeek(1),nextWeek=weekKey(nextMonday),nextRule=astrScheduleForWeek(nextWeek);
  if(wsHour)wsHour.value=pad(nextRule.weekStartHour)+':00';
  const af=document.getElementById('ws-afternoon'),ev=document.getElementById('ws-evening'),ni=document.getElementById('ws-night');
  if(af)af.value=pad(nextRule.afternoonStart)+':00';
  if(ev)ev.value=pad(nextRule.eveningStart)+':00';
  if(ni)ni.value=pad(nextRule.nightStart%24)+':00';
  const effective=document.getElementById('ws-effective-week');
  if(effective)effective.value=nextMonday.getFullYear()+'-'+pad(nextMonday.getMonth()+1)+'-'+pad(nextMonday.getDate());
  const historyEl=document.getElementById('ws-history');
  if(historyEl){
    const entries=astrScheduleHistory();
    historyEl.innerHTML=isAdminModeActive()&&entries.length
      ?'<details><summary>Historique des horaires ('+entries.length+')</summary>'
        +entries.slice().reverse().map(function(entry){
          const date=entry.effectiveWeek==='00000000'?'Avant les changements':entry.effectiveWeek.slice(6,8)+'/'+entry.effectiveWeek.slice(4,6)+'/'+entry.effectiveWeek.slice(0,4);
          return '<div style="padding:5px 0;border-bottom:1px solid var(--brd);font-size:11px;">'
            +escHtml(date)+' · '+pad(entry.weekStartHour)+' h–'+pad(entry.afternoonStart)+' h / '
            +pad(entry.afternoonStart)+' h–'+pad(entry.eveningStart)+' h / '
            +pad(entry.eveningStart)+' h–'+pad(entry.nightStart%24)+' h / nuit jusqu’à '+pad(entry.weekStartHour)+' h'
            +(entry.author?' · '+escHtml(entry.author):'')+'</div>';
        }).join('')+'</details>':'';
  }
  // Remplir select responsable
  const respSel=document.getElementById('eq-resp');
  // USERS contient déjà le superadmin via syncCaserneContext — tri alphabétique nom prénom
  const respSorted=sortByName(USERS);
  if(respSel)respSel.innerHTML=respSorted.map(u=>`<option value="${u.l}">${fullNameAff(u)}</option>`).join('');
  // Remplir engins
  const enginsList=document.getElementById('engins-list');
  if(enginsList)enginsList.innerHTML=ASTR_CONFIG.engins.map((e,i)=>({e,i})).sort((a,b)=>compareVehicleNames(a.e,b.e)).map(({e,i})=>
    `<span style="background:var(--bg);border:1px solid var(--brd);border-radius:20px;padding:3px 10px;font-size:12px;display:flex;align-items:center;gap:5px;">${e} <span style="font-size:10px;color:var(--t2);">(${getEnginType(e)})</span>
      <button style="background:none;border:none;color:#E24B4A;cursor:pointer;font-size:12px;" onclick="delEngin(${i})">✕</button>
    </span>`).join('');
  // Remplir le select de types pour la création d'engin
  const typeSel=document.getElementById('new-engin-type');
  if(typeSel)typeSel.innerHTML=ENGIN_TYPES.map(function(t){return '<option value="'+escHtml(t.type)+'">'+escHtml(t.type)+'</option>';}).join('');
  // Liste équipes
  const list=document.getElementById('astr-equipes-list');
  if(!list)return;
  const selectedDate=/^\d{8}$/.test(teamEditorWeek)
    ?new Date(teamEditorWeek.slice(0,4)+'-'+teamEditorWeek.slice(4,6)+'-'+teamEditorWeek.slice(6,8)+'T12:00:00'):new Date(NaN);
  if(teamEditorCaserne!==CURRENT_CASERNE_ID||teamEditorWeek<teamEarliestEditableWeek()
    ||Number.isNaN(selectedDate.getTime())||selectedDate.getDay()!==(ASTR_CONFIG.weekStartDay??1)){
    teamEditorWeek=teamEarliestEditableWeek();teamEditorCaserne=CURRENT_CASERNE_ID;
  }
  const effectiveInput=document.getElementById('eq-effective-week');
  const effectivePanel=document.getElementById('eq-effective-week-panel');
  if(effectivePanel)effectivePanel.style.display=isAdminModeActive()?'':'none';
  if(effectiveInput){
    effectiveInput.value=teamEditorWeek.slice(0,4)+'-'+teamEditorWeek.slice(4,6)+'-'+teamEditorWeek.slice(6,8);
    const earliest=teamEarliestEditableWeek();
    effectiveInput.min=earliest.slice(0,4)+'-'+earliest.slice(4,6)+'-'+earliest.slice(6,8);
  }
  const teamAuditPanel=document.getElementById('astr-team-audit-panel');
  if(teamAuditPanel)teamAuditPanel.style.display=isAdminModeActive()?'':'none';
  list.innerHTML=sortEquipes(EQUIPES).map(raw=>{
    const eq=equipeForWeek(raw,teamEditorWeek);
    const localHistory=(raw.compositionHistory||[]).filter(entry=>entry.effectiveWeek!=='00000000').slice().reverse();
    return `
    <div style="background:${eq.color}18;border:1.5px solid ${eq.color}44;border-radius:12px;padding:12px;margin-bottom:10px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
        <span class="eq-badge" style="background:${eq.color};">${eq.nom}</span>
        <span style="font-size:11px;color:var(--t2);">Créneau ${eq.granularity}min</span>
        <span style="font-size:11px;color:var(--t2);">Resp. : ${(u=>u?fullNameAff(u):eq.resp)(USERS.find(u=>u.l===eq.resp)||GLOBAL_ACCOUNTS.find(a=>a.l===eq.resp))}</span>
        <button class="btn sm" style="margin-left:auto;font-size:10px;" onclick="editEquipe('${eq.id}')">✏️ Modifier</button>
        <button class="btn sm" style="font-size:10px;color:#E24B4A;" onclick="delEquipe('${eq.id}')">✕</button>
      </div>
      <div style="font-size:11px;color:var(--t2);margin-bottom:6px;">${eq.membres.length} membre(s)</div>
      <div id="eq-members-${eq.id}">
        ${sortByGradeThenName(eq.membres.map(l=>USERS.find(u=>u.l===l)).filter(Boolean)).map(u=>`<div class="eq-member-row">
          <div style="flex:1;font-weight:500;">${fullName(u)}</div>
          <div style="font-size:10px;color:var(--t2);">${u.grade||''}</div>
          <button class="btn sm" style="font-size:10px;padding:2px 6px;color:#E24B4A;" onclick="removeMembre('${eq.id}','${u.l}')">✕</button>
        </div>`).join('')}
      </div>
      <div style="display:flex;gap:6px;margin-top:8px;">
        <select class="fi" id="add-membre-sel-${eq.id}" style="flex:1;font-size:12px;padding:5px 8px;">
          ${(()=>{const libres=USERS.filter(u=>{if(eq.membres.includes(u.l))return false;return !EQUIPES.some(e=>e.id!==eq.id&&equipeCompositionForWeek(e,teamEditorWeek).membres.includes(u.l));});return libres.length?sortByGradeThenName(libres).map(u=>`<option value="${u.l}">${fullName(u)}</option>`).join(''):'<option disabled value="">Tous les agents sont dans une équipe</option>';})()}
        </select>
        <button class="btn pr sm" onclick="addMembre('${eq.id}')">+ Ajouter</button>
      </div>
      ${isAdminModeActive()&&localHistory.length?'<details style="margin-top:8px;font-size:11px;"><summary>Compositions programmées et passées ('+localHistory.length+')</summary>'
        +localHistory.map(entry=>'<div style="padding:6px 0;border-top:1px solid var(--brd);">'
          +'Semaine du '+escHtml(entry.effectiveWeek.slice(6,8)+'/'+entry.effectiveWeek.slice(4,6)+'/'+entry.effectiveWeek.slice(0,4))
          +' · responsable : '+escHtml(USERS.find(u=>u.l===entry.resp)?fullName(USERS.find(u=>u.l===entry.resp)):entry.resp||'—')
          +' · membres : '+escHtml((entry.membres||[]).map(login=>{const user=USERS.find(u=>u.l===login);return user?fullName(user):login;}).join(', ')||'aucun')
          +'<br>Programmé '+escHtml(entry.createdAt?new Date(entry.createdAt).toLocaleString('fr-FR'):'date antérieure inconnue')
          +' par '+escHtml(entry.createdBy||'inconnu')+'</div>').join('')+'</details>':''}
    </div>`;
  }).join('');
}
function showAddEquipe(){
  if(!isAdminModeActive())return;
  document.getElementById('astr-equipe-add').style.display=document.getElementById('astr-equipe-add').style.display==='none'?'block':'none';
}
let selEqColorVal='#3498DB';
function selEqColor(el,color){
  if(!isAdminModeActive())return;
  selEqColorVal=color;
  document.querySelectorAll('.eq-color-opt').forEach(e=>e.style.borderColor='transparent');
  el.style.borderColor='#333';
}
function addEquipe(){
  if(!isAdminModeActive())return;
  const nom=document.getElementById('eq-nom').value.trim();
  const err=document.getElementById('eq-err');
  if(!nom){err.style.display='block';err.textContent='Nom obligatoire.';return;}
  err.style.display='none';
  const id='eq'+Date.now();
  const granularity=parseInt(document.getElementById('eq-granularity').value);
  const resp=document.getElementById('eq-resp').value;
  if(resp&&!USERS.some(function(user){return user.l===resp;})){err.style.display='block';err.textContent='Le responsable doit appartenir à cette caserne.';return;}
  const initial=resp?[resp]:[];
  const key=teamEditorWeek||teamEarliestEditableWeek();
  const active=key<=weekKey(getMondayOfWeek(0));
  EQUIPES.push({id,caserneId:CURRENT_CASERNE_ID,nom,color:selEqColorVal,granularity,
    resp:active?resp:'',membres:active?initial:[],compositionHistory:[
      {effectiveWeek:'00000000',membres:[],resp:'',createdAt:'',createdBy:'Nouvelle équipe'},
      {effectiveWeek:key,membres:initial,resp,revision:1,createdAt:new Date().toISOString(),createdBy:CU?.l||''}]});
  if(CD())CD().equipes=EQUIPES;
  document.getElementById('eq-nom').value='';
  document.getElementById('astr-equipe-add').style.display='none';
  saveData();rAstrEquipes();applyNavRights();
}
function delEquipe(id){
  if(!isAdminModeActive())return;
  const record=getEquipeRecordById(id);
  const used=Object.values(PLANNING_ROTATIONS||{}).some(rotation=>
    (Array.isArray(rotation)?rotation:[rotation]).includes(id));
  if(record&&(used||Array.isArray(record.compositionHistory)&&record.compositionHistory.length)){
    showToast('Équipe conservée pour l’historique. Programmez plutôt une composition sans membre.','warn');return;
  }
  confirmModal('Supprimer cette équipe ?',async function(){
    if(!isAdminModeActive())return;
    const index=EQUIPES.findIndex(function(eq){return equipeBelongsToCurrentCaserne(eq)&&eq.id===id;});
    if(index<0)return;
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcMarkDeleted==='function'&&CURRENT_CASERNE_ID){
      try{await _rcMarkDeleted(CURRENT_CASERNE_ID,'equipe',[id]);}catch(e){}
    }
    EQUIPES.splice(index,1);
    if(CD())CD().equipes=EQUIPES;
    saveData(true);rAstrEquipes();applyNavRights();
  });
}
function editEquipe(id){
  if(!isAdminModeActive())return;
  const eq=getEquipeById(id,teamEditorWeek);if(!eq)return;
  const respOpts=sortByName(USERS).map(u=>`<option value="${u.l}"${u.l===eq.resp?' selected':''}>${fullNameAff(u)}</option>`).join('');
  const currentColor=/^#[0-9a-fA-F]{6}$/.test(eq.color||'')?eq.color:'#3498DB';
  document.getElementById('mt').textContent='Modifier '+eq.nom;
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML=`
    <div>
      <div class="fg"><div class="fgl">Nom</div><input class="fi" type="text" id="edit-eq-nom" value="${eq.nom}"/></div>
      <div class="fg"><label class="fgl" for="edit-eq-color">Couleur de l'équipe</label>
        <div style="display:flex;align-items:center;gap:10px;">
          <input type="color" id="edit-eq-color" value="${currentColor}" aria-label="Choisir la couleur de l'équipe" oninput="document.getElementById('edit-eq-color-code').textContent=this.value.toUpperCase()" style="width:64px;height:42px;padding:2px;border:1px solid var(--brd);border-radius:8px;background:#fff;cursor:pointer;"/>
          <span id="edit-eq-color-code" style="font-size:12px;color:var(--t2);font-family:monospace;">${currentColor.toUpperCase()}</span>
        </div>
      </div>
      <div class="fg"><div class="fgl">Granularité</div>
        <select class="fi" id="edit-eq-gran">
          <option value="60"${eq.granularity===60?' selected':''}>1 heure</option>
          <option value="30"${eq.granularity===30?' selected':''}>30 minutes</option>
          <option value="15"${eq.granularity===15?' selected':''}>15 minutes</option>
        </select>
      </div>
      <div class="fg"><div class="fgl">Responsable</div><select class="fi" id="edit-eq-resp">${respOpts}</select></div>
      <div class="brow">
        <button class="btn pr sm" onclick="saveEditEquipe('${id}')">&#x1F4BE; Enregistrer</button>
        <button class="btn sm" onclick="cM()">Annuler</button>
      </div>
    </div>`;
  document.getElementById('mo').style.display='flex';
}
function saveEditEquipe(id){
  if(!isAdminModeActive())return;
  const eq=getEquipeRecordById(id);if(!eq)return;
  const nom=document.getElementById('edit-eq-nom').value.trim()||eq.nom;
  const granularity=parseInt(document.getElementById('edit-eq-gran').value);
  const color=document.getElementById('edit-eq-color').value;
  const resp=document.getElementById('edit-eq-resp').value;
  if(resp&&!USERS.some(function(user){return user.l===resp;})){showToast('Le responsable doit appartenir à cette caserne.','warn');return;}
  if(!/^#[0-9a-fA-F]{6}$/.test(color)){showToast('Choisissez une couleur valide.','warn');return;}
  eq.nom=nom;eq.granularity=granularity;eq.color=color;
  eq.caserneId=CURRENT_CASERNE_ID;
  const current=equipeCompositionForWeek(eq,teamEditorWeek);
  cM();
  if(current.resp!==resp)teamCompositionChange(id,next=>{next.resp=resp;});
  else{saveData();rAstrEquipes();}
  applyNavRights();
}
function addMembre(eqId){
  if(!isAdminModeActive())return;
  const eq=getEquipeRecordById(eqId);if(!eq)return;
  const sel=document.getElementById('add-membre-sel-'+eqId);
  if(!sel||!sel.value)return;
  const login=sel.value;
  if(!USERS.some(function(user){return user.l===login;})){showToast('Cet agent n’appartient pas à cette caserne.','warn');return;}
  const autreEq=EQUIPES.find(e=>e.id!==eqId&&equipeCompositionForWeek(e,teamEditorWeek).membres.includes(login));
  if(autreEq){showToast((USERS.find(u=>u.l===login)?.prenom||login)+' est déjà dans '+autreEq.nom+'.','warn');return;}
  teamCompositionChange(eqId,next=>{if(!next.membres.includes(login))next.membres.push(login);});
}
function removeMembre(eqId,login){
  if(!isAdminModeActive())return;
  const eq=getEquipeRecordById(eqId);if(!eq)return;
  teamCompositionChange(eqId,next=>{next.membres=next.membres.filter(l=>l!==login);});
}
function addEngin(){
  if(!isAdminModeActive())return;
  const inp=document.getElementById('new-engin');
  const val=inp.value.trim().toUpperCase();
  if(!val)return;
  if(!ASTR_CONFIG.engins.includes(val))ASTR_CONFIG.engins.push(val);
  // Associer le type choisi (sinon déduction par préfixe via getEnginType)
  const typeSel=document.getElementById('new-engin-type');
  if(typeSel&&typeSel.value){
    if(!ASTR_CONFIG.enginTypes)ASTR_CONFIG.enginTypes={};
    ASTR_CONFIG.enginTypes[val]=typeSel.value;
  }
  inp.value='';
  if(CD())CD().astrConfig=ASTR_CONFIG;
  saveData();rAstrEquipes();
}
function delEngin(idx){
  if(!isAdminModeActive())return;
  ASTR_CONFIG.engins.splice(idx,1);
  if(CD())CD().astrConfig=ASTR_CONFIG;
  saveData();rAstrEquipes();
}

function requireSecureCrossStationWorkflow(){
  if(typeof PERSONNEL_ONLINE_GATE==='undefined'||!PERSONNEL_ONLINE_GATE)return true;
  showToast('Transfert ou renfort entre casernes indisponible : validation serveur requise. Aucune modification effectuée.','warn');
  return false;
}

function transfererIV(id){
  if(!requireSecureCrossStationWorkflow())return;
  const iv=IVS.find(v=>v.id===id);if(!iv)return;
  const casOptions=sortedCasernesForDisplay(CASERNES.filter(c=>c.id!==CURRENT_CASERNE_ID))
    .map(c=>`<option value="${c.id}">${c.nom}</option>`).join('');
  document.getElementById('mt').textContent='Transférer l’intervention';
  document.getElementById('mi').textContent=id;
  document.getElementById('mb').innerHTML=`<div>
    <div style="font-size:12px;color:var(--t2);margin-bottom:10px;">
      L’intervention sera copiée dans la caserne destinataire. Un historique de transfert sera conservé ici.
    </div>
    <div class="fg"><div class="fgl">Caserne destinataire</div>
      <select class="fi" id="tr-dest">${casOptions}</select>
    </div>
    <div class="fg"><div class="fgl">Motif du transfert</div>
      <textarea class="fta" id="tr-motif" placeholder="ex. Zone géographique, spécialité..." style="height:60px;"></textarea>
    </div>
    <div class="brow">
      <button class="btn pr sm" onclick="confirmerTransfert('${id}')">&#x1F500; Transférer</button>
      <button class="btn sm" onclick="cM()">Annuler</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
function confirmerTransfert(id){
  if(!requireSecureCrossStationWorkflow())return;
  const iv=IVS.find(v=>v.id===id);if(!iv)return;
  const destId=document.getElementById('tr-dest').value;
  const motif=document.getElementById('tr-motif').value.trim();
  const destCas=CASERNES.find(c=>c.id===destId);if(!destCas)return;
  supprimerDemandesRenfortSansReponse(iv,CURRENT_CASERNE_ID);
  initCaserneData(destId);
  const h=getH(N());
  // Créer une copie dans la caserne destinataire
  const ivCopie={...iv,
    _transfertDe:CURRENT_CASERNE_ID,
    _origId:id,
    s:'en-attente',
    tl:[...( iv.tl||[]),{s:'transfert-reçu',h,who:CU.l,note:`Transfert de ${CC()?.nom||CURRENT_CASERNE_ID}${motif?' : '+motif:''}`}]
  };
  // Nouveau numéro APL pour la caserne destinataire
  const annee=new Date().getFullYear();
  const anneeT=new Date().getFullYear();
  ivCopie._numApl=nextAplNum(anneeT); // Compteur atomique global
  ivCopie.id=makeInterventionRecordId(ivCopie._numApl);
  CASERNE_DATA[destId].ivs.unshift(ivCopie);
  // Marquer l'original comme transféré
  iv._transfertVers=destId;
  iv.s='annulee';
  pushTL(iv,'annulee',CU.l);
  iv.tl[iv.tl.length-1].note='Transféré vers '+destCas.nom+(motif?' : '+motif:'');
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true); // push immédiat : annulation de l'original (caserne active)
  // Pousser explicitement la copie vers la caserne destinataire (mode records)
  try{
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPushRecords==='function'){
      _rcPushRecords([{id:_rcId(destId,'iv',ivCopie.id),caserne:destId,type:'iv',data:ivCopie,deleted:false}]);
    }
  }catch(e){}
  cM();rI();rAccueil();
  // Confirmation
  setTimeout(()=>{
    const cm=document.getElementById('cm');
    cm.style.display='block';
    cm.innerHTML=`&#x1F500; Intervention transférée vers <strong>${destCas.nom}</strong>`;
    setTimeout(()=>cm.style.display='none',4000);
  },100);
}
function refugeAnimalier(id){
  const iv=IVS.find(v=>v.id===id);if(!iv)return;
  document.getElementById('mt').textContent='&#x1F43E; Refuge animalier';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  document.getElementById('mb').innerHTML=`<div>
    <div style="background:#EAF3DE;border:1px solid #A9D18E;border-radius:10px;padding:12px;margin-bottom:12px;font-size:13px;color:#1E6B1E;text-align:center;">
      &#x1F43E; L'intervention sera transmise au refuge animalier et archivée.
    </div>
    <div style="font-size:12px;margin-bottom:8px;"><strong>Nature :</strong> ${escHtml(iv.n)}</div>
    <div style="font-size:12px;margin-bottom:12px;"><strong>Adresse :</strong> ${escHtml(iv.addr)}${iv.com?' — '+escHtml(iv.com):''}</div>
    <div class="brow">
      <button class="btn sm" style="background:#27AE60;color:#fff;border-color:#27AE60;" onclick="confirmerRefuge('${id}')">
        &#x1F43E; Confirmer la transmission
      </button>
      <button class="btn sm" onclick="cM()">Annuler</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
function confirmerRefuge(id){
  const iv=IVS.find(v=>v.id===id);if(!iv)return;
  const h=getH(N());
  iv._refugeAnimalier='Refuge animalier';
  iv.s='annulee';
  supprimerDemandesRenfortSansReponse(iv,CURRENT_CASERNE_ID);
  pushTL(iv,'annulee',CU.l);
  iv.tl[iv.tl.length-1].note='Transmis au refuge animalier';
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true); // push immédiat : sinon écrasé au prochain pull
  cM();rI();rAccueil();
}

function annulerIV(id){
  const iv=IVS.find(v=>v.id===id);if(!iv)return;
  document.getElementById('mt').textContent='Annuler l’intervention';
  document.getElementById('mi').textContent=id;
  document.getElementById('mb').innerHTML=`
    <div>
      <div style="font-size:13px;color:var(--t);margin-bottom:12px;">
        Justificatif de l'annulation <span style="color:#B91C1C;">*</span>
      </div>
      <textarea class="fta" id="cancel-motif" required placeholder="ex. Faux appel, requérant a rappelé pour annuler…" style="height:70px;" oninput="clearCancellationJustificationError('cancel-motif','cancel-motif-error')"></textarea>
      <div id="cancel-motif-error" style="display:none;color:#B91C1C;font-size:11px;font-weight:700;margin-top:6px;">Saisissez un justificatif précis. Les espaces ou la ponctuation seuls ne sont pas acceptés.</div>
      <div style="font-size:11px;color:var(--t2);margin:8px 0 12px;">
        ℹ️ L’intervention sera marquée comme annulée et ne sera plus comptabilisée dans les statistiques. Elle restera dans l’historique.
      </div>
      <div class="brow">
        <button class="btn sm" style="background:#888;color:#fff;border-color:#888;" onclick="confirmerAnnulation('${id}')">Confirmer l’annulation</button>
        <button class="btn pr sm" onclick="cM()">Conserver</button>
      </div>
    </div>`;
  openModalAtTop('cancel-motif');
}
function cancellationJustificationIsValid(value){
  const text=String(value||'').trim();
  if(!text)return false;
  const meaningful=text.replace(/[^0-9A-Za-zÀ-ÖØ-öø-ÿŒœÆæ]/g,'');
  const letters=(meaningful.match(/[A-Za-zÀ-ÖØ-öø-ÿŒœÆæ]/g)||[]).length;
  return meaningful.length>=5&&letters>=3;
}
function clearCancellationJustificationError(inputId,errorId){
  const input=document.getElementById(inputId),error=document.getElementById(errorId);
  if(input)input.style.borderColor='';
  if(error)error.style.display='none';
}
function validateCancellationJustification(value,inputId,errorId){
  const valid=cancellationJustificationIsValid(value);
  const input=document.getElementById(inputId),error=document.getElementById(errorId);
  if(input)input.style.borderColor=valid?'':'#B91C1C';
  if(error)error.style.display=valid?'none':'block';
  if(!valid&&input){input.focus();showToast('Un justificatif précis est obligatoire pour annuler l’intervention.','warn');}
  return valid;
}
function confirmerAnnulation(id){
  const iv=IVS.find(v=>v.id===id);if(!iv)return;
  const motif=document.getElementById('cancel-motif')?.value.trim()||'';
  if(!validateCancellationJustification(motif,'cancel-motif','cancel-motif-error'))return;
  iv.s='annulee';
  iv._annulationJustification=motif;
  supprimerDemandesRenfortSansReponse(iv,CURRENT_CASERNE_ID);
  pushTL(iv,'annulee',CU.l);
  iv.tl[iv.tl.length-1].note=motif;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true); // push immédiat : sinon l'annulation est écrasée au prochain pull
  cM();rI();rAccueil();
}
// ── Échelle de toit ──
function demandeEchelleToiture(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande d’échelle'))return;
  document.getElementById('mt').textContent='\U0001FA9C \u00c9chelle de toit requise';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  document.getElementById('mb').innerHTML=`<div>
    <div style="background:#FEF3C7;border:2px solid #F59E0B;border-radius:10px;padding:12px;margin-bottom:12px;font-size:14px;font-weight:700;color:#92400E;text-align:center;">
      &#x26A0;&#xFE0F; INTERVENTION \u00c0 FAIRE AVEC \u00c9CHELLE DE TOIT
    </div>
    <div class="fg"><div class="fgl">Observations</div><textarea class="fta" id="et-obs" style="height:80px;"></textarea></div>
    <div class="brow">
      <button class="btn pr sm" onclick="confirmerEchelleToiture('${ivId}')">Cr\u00e9er la demande</button>
      <button class="btn sm" onclick="oM('${ivId}')" >Retour</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
const _secondaryAplInFlight=new Set();
async function confirmerEchelleToiture(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande d’échelle'))return;
  const operation='echelle:'+ivId;
  if(_secondaryAplInFlight.has(operation))return;
  _secondaryAplInFlight.add(operation);
  try{
  const obs=document.getElementById('et-obs').value.trim();
  const h=getH(N());
  const allocation=await allocateNewApl('echelle',operation);
  if(interventionById(ivId)!==iv||document.getElementById('et-obs').value.trim()!==obs
     ||!requireCurrentUserOperationalManager(iv,'La demande d’échelle')){
    showToast('La demande a changé : vérifiez-la avant de réessayer.','warn');return;
  }
  const numApl=allocation.apl;
  incCallCounter();
  const newIv={id:makeInterventionRecordId(numApl),_numApl:numApl,_aplReservationKey:allocation.actionKey,n:iv.n,addr:iv.addr,addrComp:iv.addrComp||'',com:iv.com,
    h,op:CU.l,s:'en-attente',det:obs,eng:null,req:iv.req,tel:iv.tel,obs:'',agr:null,
    rappels:0,avisIds:[],_echelleToiture:true,tl:[mkTL('en-attente',h,CU.l)]};
  IVS.unshift(newIv);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  clearAplCreationActionKey('echelle',operation);
  showToast('Demande avec \u00e9chelle enregistr\u00e9e \u2713','success');
  cM();rI();rAccueil();
  }catch(error){showToast(error&&error.message||'Demande non enregistrée.','warn');}
  finally{_secondaryAplInFlight.delete(operation);}
}
// ── Inter. SDIS ──
function demandeEPA(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande EPA'))return;
  document.getElementById('mt').textContent='&#x1F9F0; EPA requis';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  document.getElementById('mb').innerHTML='<div>'
    +'<div style="background:#F3EAF8;border:2px solid #8E44AD;border-radius:10px;padding:12px;margin-bottom:12px;font-size:14px;font-weight:700;color:#6C3483;text-align:center;">'
    +'&#x1F9F0; INTERVENTION À FAIRE AVEC EPA</div>'
    +'<div class="fg"><div class="fgl">Observations</div><textarea class="fta" id="epa-obs" style="height:80px;"></textarea></div>'
    +'<div class="brow">'
    +'<button class="btn pr sm" onclick="confirmerEPA(\''+ivId+'\')" style="background:#8E44AD;border-color:#8E44AD;">Créer la demande</button>'
    +'<button class="btn sm" onclick="oM(\''+ivId+'\')" >Retour</button>'
    +'</div></div>';
  document.getElementById('mo').style.display='flex';
}
async function confirmerEPA(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande EPA'))return;
  const operation='epa:'+ivId;
  if(_secondaryAplInFlight.has(operation))return;
  _secondaryAplInFlight.add(operation);
  try{
  const obs=document.getElementById('epa-obs').value.trim();
  const h=getH(N());
  const allocation=await allocateNewApl('epa',operation);
  if(interventionById(ivId)!==iv||document.getElementById('epa-obs').value.trim()!==obs
     ||!requireCurrentUserOperationalManager(iv,'La demande EPA')){
    showToast('La demande a changé : vérifiez-la avant de réessayer.','warn');return;
  }
  const numApl=allocation.apl;
  incCallCounter();
  const newIv={id:makeInterventionRecordId(numApl),_numApl:numApl,_aplReservationKey:allocation.actionKey,n:iv.n,addr:iv.addr,addrComp:iv.addrComp||'',com:iv.com,
    h,op:CU.l,s:'en-attente',det:obs,eng:null,req:iv.req,tel:iv.tel,obs:'',agr:null,
    rappels:0,avisIds:[],_epa:true,tl:[mkTL('en-attente',h,CU.l)]};
  IVS.unshift(newIv);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  clearAplCreationActionKey('epa',operation);
  showToast('Demande EPA enregistr\u00e9e \u2713','success');
  cM();rI();rAccueil();
  }catch(error){showToast(error&&error.message||'Demande non enregistrée.','warn');}
  finally{_secondaryAplInFlight.delete(operation);}
}
function demandeSDIS(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'Le passage en intervention SDIS'))return;
  document.getElementById('mt').textContent='&#x1F691; Inter. SDIS';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  document.getElementById('mb').innerHTML=`<div>
    <div style="background:#DBEAFE;border:1px solid #93C5FD;border-radius:10px;padding:12px;margin-bottom:12px;font-size:13px;color:#1D4ED8;text-align:center;">
      &#x1F691; L'intervention actuelle sera clôturée et recréée en cours avec la mention SDIS.
    </div>
    <div style="font-size:12px;margin-bottom:4px;"><strong>Nature :</strong> ${escHtml(iv.n)}</div>
    <div style="font-size:12px;margin-bottom:12px;"><strong>Adresse :</strong> ${escHtml(iv.addr)}${iv.com?' — '+escHtml(iv.com):''}</div>
    <div class="brow">
      <button class="btn sm" style="background:#1D4ED8;color:#fff;border-color:#1D4ED8;" onclick="confirmerSDIS('${ivId}')">
        &#x1F691; Confirmer Inter. SDIS
      </button>
      <button class="btn sm" onclick="oM('${ivId}')" >Retour</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
async function confirmerSDIS(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'Le passage en intervention SDIS'))return;
  if(!canUseOperationalStartInterface()){showToast('La mise en cours d’une intervention SDIS est réservée au mobile ou à la tablette.','warn');return;}
  const operation='sdis:'+ivId;
  if(_secondaryAplInFlight.has(operation))return;
  _secondaryAplInFlight.add(operation);
  try{
  const previousStatus=iv.s,previousRevision=iv._serverRevision;
  const allocation=await allocateNewApl('sdis',operation);
  if(interventionById(ivId)!==iv||iv.s!==previousStatus||iv._serverRevision!==previousRevision
     ||!requireCurrentUserOperationalManager(iv,'Le passage en intervention SDIS'))return;
  if(!beginOperationalAction(iv,'conversion-sdis',[previousStatus]))return;
  const h=getH(N());
  iv.s='terminee';
  supprimerDemandesRenfortSansReponse(iv,CURRENT_CASERNE_ID);
  pushTL(iv,'terminee',CU.l,'Recréée en inter. SDIS',h);
  const numApl=allocation.apl;
  incCallCounter();
  const newIv={
    id:makeInterventionRecordId(numApl),_numApl:numApl,_aplReservationKey:allocation.actionKey,n:iv.n,addr:iv.addr,addrComp:iv.addrComp||'',com:iv.com,
    h,op:CU.l,s:'en-cours',det:iv.det,eng:iv.eng,req:iv.req,tel:iv.tel,obs:'',
    agr:iv.agr||CU.l,rappels:0,avisIds:[],_sdis:true,_refOrig:iv.id,
    tl:[]
  };
  pushTL(newIv,'en-attente',CU.l,'',h);
  pushTL(newIv,'en-cours',CU.l+' (SDIS)','',h);
  IVS.unshift(newIv);
  assignInterventionNumbersAtStart(newIv);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  clearAplCreationActionKey('sdis',operation);
  cM();rI();rAccueil();
  // Ouvrir directement la nouvelle intervention
  setTimeout(()=>oM(newIv.id),100);
  }catch(error){showToast(error&&error.message||'Conversion non enregistrée.','warn');}
  finally{_secondaryAplInFlight.delete(operation);}
}
// ── Heure affichage HH:MM ──
function getHHMM(d){return pad(d.getHours())+':'+pad(d.getMinutes());}

// ── Durée entre deux HH:MM ──
function dureeHHMM(debut,fin){
  if(!debut||!fin)return null;
  const [dh,dm]=debut.split(':').map(Number);
  const [fh,fm]=fin.split(':').map(Number);
  let diff=(fh*60+fm)-(dh*60+dm);
  if(diff<0)diff+=1440;
  return pad(Math.floor(diff/60))+':'+pad(diff%60);
}

// Format de durée unique dans AGAI, identique à celui des interventions.
// Accepte également les anciennes valeurs "4h30" pour préserver l'historique.
function dureeMinutesHHMM(minutes){
  const total=Math.max(0,Math.round(Number(minutes)||0));
  return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
}
function dureeValeurMinutes(value){
  if(typeof value==='number'&&Number.isFinite(value))return Math.max(0,value);
  const text=String(value||'').trim();
  let match=text.match(/^(\d+):(\d{1,2})$/);
  if(match)return Number(match[1])*60+Number(match[2]);
  match=text.match(/^(\d+)\s*h\s*(\d{0,2})$/i);
  if(match)return Number(match[1])*60+Number(match[2]||0);
  return 0;
}
function dureeFormatHHMM(value,debut,fin){
  const calculee=dureeHHMM(debut,fin);
  if(calculee!==null)return calculee;
  return value?dureeMinutesHHMM(dureeValeurMinutes(value)):'';
}

// ── Modale personnel avant départ ──
// ── Détermine si un engin est VPI ──
function isVPI(engin){return engin&&engin.toUpperCase().startsWith('VPI');}

// Détecte le type d'un engin (VTU, VPI, VL...).
// Priorité : association explicite (ASTR_CONFIG.enginTypes), sinon préfixe avant le tiret.
function getEnginType(nom){
  if(!nom)return '';
  const map=(ASTR_CONFIG&&ASTR_CONFIG.enginTypes)||{};
  if(map[nom])return map[nom];
  // Déduire par préfixe : "VTU-01" -> "VTU", "VPI" -> "VPI"
  const base=nom.toUpperCase().split('-')[0].trim();
  const found=ENGIN_TYPES.find(function(t){return t.type.toUpperCase()===base;});
  return found?found.type:base;
}

// Renvoie la composition (rôles + nombre) d'un engin selon son type.
function getEnginRoles(nom){
  const type=getEnginType(nom);
  const t=ENGIN_TYPES.find(function(x){return x.type.toUpperCase()===type.toUpperCase();});
  if(t&&Array.isArray(t.roles))return t.roles;
  // Repli si type inconnu : comportement historique (VPI=4, autres=3)
  if(isVPI(nom))return [{role:"Chef d\u2019agrès",n:1},{role:'Conducteur',n:1},{role:"Chef d\u2019équipe",n:1},{role:'Équipier',n:1}];
  return [{role:"Chef d\u2019agrès",n:1},{role:'Conducteur',n:1},{role:'Équipier',n:1}];
}

// Nombre total de places d'un engin
function getEnginNbPlaces(nom){
  return getEnginRoles(nom).reduce(function(s,r){return s+(r.n||0);},0);
}

// Déplie le référentiel du superadmin en une place par agent. La première
// place de chef d'agrès est occupée par le chef ayant pris le départ.
function configuredCrewSlotsFromRoles(roleDefinitions){
  const counters={},slots=[];
  let fixedChiefUsed=false;
  (Array.isArray(roleDefinitions)?roleDefinitions:[]).forEach(function(definition){
    const role=definition&&definition.role||'Agent';
    const key=interventionRoleKey(role)||'agent';
    const count=Math.max(0,parseInt(definition&&definition.n,10)||0);
    for(let index=0;index<count;index++){
      if(key==='chefdagres'&&!fixedChiefUsed){fixedChiefUsed=true;continue;}
      counters[key]=(counters[key]||0)+1;
      slots.push({role:role,key:key,ordinal:counters[key]});
    }
  });
  const totals={};
  slots.forEach(function(slot){totals[slot.key]=(totals[slot.key]||0)+1;});
  slots.forEach(function(slot){slot.total=totals[slot.key]||1;});
  return slots;
}
function configuredCrewSlotsForVehicle(nom){
  return configuredCrewSlotsFromRoles(getEnginRoles(nom));
}
function interventionConfiguredCrewSlots(iv){
  const saved=Array.isArray(iv&&iv._engin1RoleConfig)&&iv._engin1RoleConfig.length?iv._engin1RoleConfig:null;
  return configuredCrewSlotsFromRoles(saved||getEnginRoles(iv&&((iv._engin1||iv.eng))||''));
}
function interventionConfiguredCrewPlaceCount(iv){
  const saved=Array.isArray(iv&&iv._engin1RoleConfig)&&iv._engin1RoleConfig.length?iv._engin1RoleConfig:null;
  return (saved||getEnginRoles(iv&&((iv._engin1||iv.eng))||'')).reduce(function(total,role){return total+(parseInt(role&&role.n,10)||0);},0);
}

function departureCrewSlotId(prefix,slot){
  if(prefix==='eq1'&&slot.key==='conducteur'&&slot.ordinal===1)return 'eq-conducteur';
  if(prefix==='eq1'&&slot.key==='chefdequipe'&&slot.ordinal===1)return 'eq-chef-equipe';
  if(prefix==='eq1'&&slot.key==='equipier'&&slot.ordinal===1)return 'eq-equipier1';
  if(prefix==='eq2'&&slot.key==='conducteur'&&slot.ordinal===1)return 'eq-cond2';
  if(prefix==='eq2'&&slot.key==='chefdequipe'&&slot.ordinal===1)return 'eq-chef-equipe2';
  if(prefix==='eq2'&&slot.key==='equipier'&&slot.ordinal===1)return 'eq-equipier2';
  return prefix+'-'+slot.key+'-'+slot.ordinal;
}

function buildDepartureCrewFields(engin,prefix,suggestions,excludeLogins,requireAll){
  suggestions=suggestions||{};
  return configuredCrewSlotsForVehicle(engin).map(function(slot){
    const label=slot.role+(slot.total>1?' '+slot.ordinal:'');
    const values=suggestions[slot.key]||'';
    const suggested=Array.isArray(values)?(values[slot.ordinal-1]||''):(slot.ordinal===1?values:'');
    return agentSelectHtml(label,departureCrewSlotId(prefix,slot),suggested,!!suggested,requireAll===true||slot.key==='conducteur',excludeLogins||[]);
  }).join('');
}

function readDepartureCrewFields(engin,prefix,chiefLogin){
  const crew=chiefLogin?[{role:'CA',login:chiefLogin}]:[];
  configuredCrewSlotsForVehicle(engin).forEach(function(slot){
    const field=document.getElementById(departureCrewSlotId(prefix,slot));
    const login=field&&field.value||'';
    if(login)crew.push({role:slot.role,login:login});
  });
  return crew;
}

// Compte, pour un engin, combien de chaque rôle standard la config prévoit.
// Renvoie {conducteur:N, chefEquipe:N, equipier:N}. Le chef d'agrès est implicite.
function _enginRoleCount(nom){
  const roles=getEnginRoles(nom);
  const norm=function(s){return (s||'').toLowerCase().replace(/[\u00e8\u00e9\u00ea]/g,'e').replace(/[^a-z]/g,'');};
  let conducteur=0,chefEquipe=0,equipier=0;
  roles.forEach(function(r){
    const k=norm(r.role);const n=r.n||0;
    if(k==='conducteur')conducteur+=n;
    else if(k==='chefdequipe')chefEquipe+=n;
    else if(k==='equipier')equipier+=n;
  });
  return {conducteur:conducteur,chefEquipe:chefEquipe,equipier:equipier};
}

// ── Récupère le piquet actif pour un login donné ──
function getPiquetActif(wk,login){
  if(!canReadAstrWeek(wk))return null;
  const now=N();
  const year=Number(wk.slice(0,4)),month=Number(wk.slice(4,6))-1,day=Number(wk.slice(6,8));
  if(!Number.isFinite(year)||!Number.isFinite(month)||!Number.isFinite(day))return null;
  // Comparer les jours calendaires en UTC évite le décalage du changement d'heure.
  const dayIndex=Math.round((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())
    -Date.UTC(year,month,day))/86400000);
  const nowAbs=dayIndex*1440+now.getHours()*60+now.getMinutes();
  const weekStart=astrScheduleForWeek(wk).weekStartHour*60;
  return (PIQUETS[wk]||[]).find(function(p){
    const piquetDay=JOURS_FULL.indexOf(p.jour);
    if(piquetDay<0||!p.debut||!p.fin)return false;
    const chiefs=Array.isArray(p.membres)&&p.membres.length?p.membres.filter(function(member){
      return String(member.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes('agres');
    }):p.chefAgres?[{login:p.chefAgres,hDebut:p.debut,hFin:p.fin}]:[];
    return chiefs.some(function(member){
      if(member.login!==login)return false;
      const begin=member.hDebut||p.debut,end=member.hFin||p.fin;
      const effectiveDay=piquetDay+(timeToMin(begin)<weekStart?1:0);
      const [from,to]=piquetToAbsRangeIdx(effectiveDay,begin,end);
      return from<=nowAbs&&nowAbs<to;
    });
  })||null;
}

// ── Extrait l'équipage d'un piquet (robuste : lit les membres, repli sur les raccourcis) ──
function getPiquetEquipage(piq,wk){
  const res={conducteur:'',chefEquipe:'',equipier:''};
  if(!piq)return res;
  const _nr=function(s){return (s||'').toLowerCase().replace(/[\u00e8\u00e9\u00ea]/g,'e').replace(/[^a-z]/g,'');};
  const seen={conducteur:false,chefEquipe:false,equipier:false};
  const now=N(),weekStart=wk?astrScheduleForWeek(wk).weekStartHour*60:0;
  const weekDate=wk?new Date(Number(wk.slice(0,4)),Number(wk.slice(4,6))-1,Number(wk.slice(6,8))):null;
  const dayIndex=weekDate?Math.round((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())
    -Date.UTC(weekDate.getFullYear(),weekDate.getMonth(),weekDate.getDate()))/86400000):0;
  const nowAbs=dayIndex*1440+now.getHours()*60+now.getMinutes();
  if(piq.membres&&piq.membres.length){
    piq.membres.forEach(function(m){
      const k=_nr(m.role);
      const field=k===_nr('Conducteur')?'conducteur':k===_nr("Chef d'\u00e9quipe")?'chefEquipe'
        :k===_nr('\u00c9quipier')?'equipier':'';
      if(!field)return;
      seen[field]=true;
      const begin=m.hDebut||piq.debut,end=m.hFin||piq.fin;
      const piquetDay=JOURS_FULL.indexOf(piq.jour);
      const effectiveDay=piquetDay+(timeToMin(begin)<weekStart?1:0);
      const [from,to]=piquetToAbsRangeIdx(effectiveDay,begin,end);
      if(!res[field]&&(!wk||(from<=nowAbs&&nowAbs<to)))res[field]=m.login;
    });
  }
  // Repli sur les raccourcis si membres absents/incomplets
  if(!seen.conducteur&&piq.conducteur)res.conducteur=piq.conducteur;
  if(!seen.chefEquipe&&piq.chefEquipe)res.chefEquipe=piq.chefEquipe;
  if(!seen.equipier&&piq.stagiaire)res.equipier=piq.stagiaire;
  return res;
}

// La tournée garde l'engin et les agents réellement partis sur la première
// intervention. Le chef et le conducteur peuvent échanger leurs rôles.
function chainedDepartureSuggestions(previous,chief,secondChief){
  if(!previous||!operationalStartChainWithinGrace(previous))return null;
  const crew=[].concat(previous._equipage1||[],previous._equipage2||[]);
  if(!crew.some(function(member){return member&&member.login===chief;})
      &&previous.agr!==chief&&previous._agr2!==chief)return null;
  const effectiveSecondChief=secondChief||previous._agr2||'';
  const excluded=[chief,effectiveSecondChief].filter(Boolean);
  const fromCrew=function(members,oldChief){
    const result={conducteur:[],chefdequipe:[],equipier:[]},used=new Set(excluded);
    // Si le conducteur est devenu chef, l'ancien chef occupe en priorité
    // la place de conducteur ; les autres agents conservent leur rôle.
    if(oldChief&&oldChief!==chief&&!used.has(oldChief)){
      result.conducteur.push(oldChief);used.add(oldChief);
    }
    (members||[]).forEach(function(member){
      const key=interventionRoleKey(member&&member.role),login=member&&member.login;
      if(!login||used.has(login)||!Object.prototype.hasOwnProperty.call(result,key))return;
      result[key].push(login);used.add(login);
    });
    return result;
  };
  return {
    engin1:previous._engin1||previous.eng||'',
    engin2:previous._engin2||'',
    agr2:effectiveSecondChief,
    equipage1:fromCrew(previous._equipage1,previous.agr),
    equipage2:fromCrew(previous._equipage2,previous._agr2)
  };
}

// ── Construit le HTML d'un sélecteur d'agent avec rôle ──
// Renvoie la liste des agents venus en renfort sur l'intervention en cours d'édition.
// IMPORTANT : on lit l'équipage depuis les demandes de renfort stockées dans la
// caserne qui aide (caserneDest), car ces données se synchronisent correctement.
// (Modifier _equipage1 de l'intervention source ne survit pas à la fusion par ID.)
function _getRenfortPersonnel(){
  const d=window._piqData||{};
  if(!d.ivId)return [];
  const out=[];
  // Parcourir toutes les casernes à la recherche de demandes de renfort
  // acceptées pour cette intervention, avec un équipage composé.
  Object.keys(CASERNE_DATA).forEach(function(destCid){
    if(destCid==='_cabbalrActif'||destCid==='_initCabbalr'||destCid==='_global')return;
    const dd=CASERNE_DATA[destCid];
    if(!dd||!Array.isArray(dd.renforts))return;
    dd.renforts.forEach(function(r){
      if(r.ivId!==d.ivId)return;
      if(r.caserneSource!==CURRENT_CASERNE_ID)return; // c'est bien une demande émise par MA caserne
      if(!Array.isArray(r.equipageRenfort)||!r.equipageRenfort.length)return;
      if(r.statut==='refuse'||r.statut==='annule')return;
      const cas=CASERNES.find(function(c){return c.id===destCid;});
      r.equipageRenfort.forEach(function(e){
        if(e&&e.login&&!out.find(function(x){return x.login===e.login;})){
          out.push({login:e.login,nom:e.nom||'',prenom:e.prenom||'',grade:e.grade||'',role:e.role||'',caserneNom:cas?cas.nom:(destCid||'Renfort')});
        }
      });
    });
  });
  return out;
}

// Une demande de renfort "personnel" adressée à une autre caserne autorise
// exceptionnellement le passage en cours sans départ local complet.
function hasActiveOutgoingPersonnelReinforcementRequest(iv){
  if(!iv||!Array.isArray(iv._renforts))return false;
  return iv._renforts.some(function(request){
    if(!request||request.type!=='personnel')return false;
    if(['refuse','annule','termine'].includes(request.statut))return false;
    return Array.isArray(request.destinataires)&&request.destinataires.some(function(cid){
      return cid&&cid!==CURRENT_CASERNE_ID;
    });
  });
}

function canCurrentUserStartIntervention(iv){
  if(!iv||!CU)return false;
  // Une fois sélectionnée, l'intervention appartient à son chef d'agrès :
  // aucun autre chef ne peut prendre le départ à sa place.
  if(iv.s==='selectionne'&&iv.agr&&iv.agr!==CU.l&&iv._agr2!==CU.l&&!isAdminModeActive())return false;
  if(isPilpIntervention(iv))return canOperatePilp();
  if(isAdminModeActive())return true;
  if(isAgres())return true;
  // Exception opérationnelle : un équipier peut assurer le départ seulement
  // si cette intervention attend réellement du personnel provenant d’une autre caserne.
  return hasActiveOutgoingPersonnelReinforcementRequest(iv);
}

function canCurrentUserSelectIntervention(iv){
  if(!iv||!CU)return false;
  if(isPilpIntervention(iv))return canOperatePilp();
  if(isAdminModeActive()||isAgres())return true;
  // Le droit Interventions permet à un équipier de sélectionner la fiche afin
  // de demander un renfort. Il ne lui donne pas, à lui seul, le droit au départ.
  return hasRight('Interventions');
}

function agentSelectHtml(role,idSel,suggestedLogin,piqLabel,required,excludeLogins){
  const reqBadge=required?'<span style="color:#E24B4A;">*</span>':'<span style="font-size:10px;color:var(--t2);font-weight:400;">(optionnel)</span>';
  const piqBadge=suggestedLogin?'<span style="font-size:9px;background:#EAF3DE;color:#3B6D11;border-radius:4px;padding:1px 5px;margin-left:4px;">piquet</span>':'';
  // Les options sont recalculées dynamiquement via refreshEquipageSelects
  // On stocke les données dans data-attributes pour pouvoir les reconstruire
  return '<div style="margin-bottom:8px;" data-role-block="1">'
    +'<div style="font-size:11px;font-weight:600;color:var(--t);margin-bottom:3px;">'+role+' '+reqBadge+piqBadge+'</div>'
    +'<select class="fi eq-sel" id="'+idSel+'"'
    +' data-suggested="'+suggestedLogin+'"'
    +' data-exclude="'+excludeLogins.join(',')+'"'
    +' onchange="refreshEquipageSelects()"></select></div>';
}

// ── Reconstruit toutes les options en excluant les agents déjà pris ──
function refreshEquipageSelects(){
  const sels=Array.from(document.querySelectorAll('.eq-sel'));
  const currentIvId=window._piqData&&window._piqData.ivId;
  const allowHistoricalBusy=!!(window._piqData&&window._piqData.allowHistoricalBusy);
  const vals={};
  sels.forEach(function(s){
    // La suggestion du piquet ne s'applique QU'À LA PREMIÈRE initialisation du champ.
    // Ensuite, on respecte le choix de l'utilisateur — y compris "— Aucun —" (valeur vide).
    if(s.dataset.init==='1'){
      vals[s.id]=s.value||'';
    } else {
      vals[s.id]=s.value||s.dataset.suggested||'';
      s.dataset.init='1';
    }
  });
  sels.forEach(function(sel){
    const currentVal=vals[sel.id]||'';
    const baseExclude=(sel.dataset.exclude||'').split(',').filter(Boolean);
    const takenByOthers=sels.filter(function(o){return o.id!==sel.id&&vals[o.id];}).map(function(o){return vals[o.id];});
    const allExclude=baseExclude.concat(takenByOthers);
    const users=USERS.filter(function(u){
      return (allowHistoricalBusy||personnelCanOperate(u))
        &&(u.l===currentVal||!allExclude.includes(u.l))
        &&(allowHistoricalBusy||!findActivePersonnelConflict(u.l,currentIvId));
    }).sort(function(a,b){return (a.nom+' '+a.prenom).localeCompare(b.nom+' '+b.prenom,'fr');});
    const suggested=sel.dataset.suggested||'';
    // Personnel renfort (autre caserne) — affiché en tête de liste
    const renforts=_getRenfortPersonnel().filter(function(r){
      return (r.login===currentVal||!allExclude.includes(r.login))&&(allowHistoricalBusy||!findActivePersonnelConflict(r.login,currentIvId));
    });
    const renfortOpts=renforts.map(function(r){
      const nom=(r.prenom||r.nom)?((r.prenom||'')+' '+(r.nom||'')).trim():r.login;
      return '<option value="'+r.login+'"'+(r.login===currentVal?' selected':'')+'>&#x1F692; '+nom+(r.grade?' ('+gradeAbbr(r.grade)+')':'')+' — '+r.caserneNom+'</option>';
    }).join('');
    const renfortLogins=renforts.map(function(r){return r.login;});
    const usersFiltered=users.filter(function(u){return !renfortLogins.includes(u.l);});
    sel.innerHTML='<option value="">— Aucun —</option>'
      +(renfortOpts?'<optgroup label="Renfort UT">'+renfortOpts+'</optgroup><optgroup label="Ma caserne">':'')
      +usersFiltered.map(function(u){
      return '<option value="'+u.l+'"'+(u.l===currentVal?' selected':'')+'>'+fullName(u)+' ('+gradeAbbr(u.grade)+')'+(u.l===suggested?' ★':'')+'</option>';
    }).join('')+(renfortOpts?'</optgroup>':'');
  });
  renderSuperAdmin._lastCall=Date.now();
  setTimeout(function(){renderJoursFeries(new Date().getFullYear());},0);
}

function renderEnginTypes(){
  const cont=document.getElementById('sa-engin-types');if(!cont)return;
  let html='<div style="display:flex;flex-direction:column;gap:10px;">';
  ENGIN_TYPES.forEach(function(t,ti){
    const nbPlaces=t.roles.reduce(function(s,r){return s+(r.n||0);},0);
    html+='<div style="border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;background:#fafafa;">'
      +'<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">'
        +'<input type="text" value="'+escHtml(t.type)+'" onchange="etRenameType('+ti+',this.value)" style="font-weight:700;font-size:13px;width:90px;padding:4px 8px;border:1px solid #ccc;border-radius:6px;text-transform:uppercase;"/>'
        +'<span style="font-size:11px;color:#666;">'+nbPlaces+' place'+(nbPlaces>1?'s':'')+'</span>'
        +'<button onclick="etDelType('+ti+')" style="margin-left:auto;background:none;border:none;color:#E24B4A;cursor:pointer;font-size:13px;" title="Supprimer ce type">&times;</button>'
      +'</div>'
      +'<div style="display:flex;flex-direction:column;gap:5px;">';
    t.roles.forEach(function(r,ri){
      html+='<div style="display:flex;align-items:center;gap:6px;">'
        +'<select onchange="etSetRole('+ti+','+ri+',this.value)" style="flex:1;padding:4px 6px;border:1px solid #ccc;border-radius:6px;font-size:12px;">'
        +ENGIN_ROLES_DISPONIBLES.map(function(ro){return '<option'+(ro===r.role?' selected':'')+'>'+escHtml(ro)+'</option>';}).join('')
        +(ENGIN_ROLES_DISPONIBLES.includes(r.role)?'':'<option selected>'+escHtml(r.role)+'</option>')
        +'</select>'
        +'<input type="number" min="1" max="20" value="'+(r.n||1)+'" onchange="etSetRoleN('+ti+','+ri+',this.value)" style="width:54px;padding:4px 6px;border:1px solid #ccc;border-radius:6px;font-size:12px;text-align:center;"/>'
        +'<button onclick="etDelRole('+ti+','+ri+')" style="background:none;border:none;color:#E24B4A;cursor:pointer;font-size:13px;" title="Retirer ce rôle">&times;</button>'
      +'</div>';
    });
    html+='<div style="display:flex;gap:6px;margin-top:4px;">'
      +'<button class="btn sm" style="font-size:11px;" onclick="etAddRole('+ti+')">+ Ajouter un rôle</button>'
      +'<input type="text" id="et-newrole-'+ti+'" placeholder="Nouveau rôle personnalisé" style="flex:1;padding:4px 8px;border:1px solid #ccc;border-radius:6px;font-size:11px;"/>'
      +'<button class="btn sm" style="font-size:11px;" onclick="etAddCustomRole('+ti+')">+ Perso</button>'
      +'</div>';
    html+='</div></div>';
  });
  html+='</div>';
  html+='<div style="display:flex;gap:6px;margin-top:10px;">'
    +'<input type="text" id="et-newtype" placeholder="Nouveau type (ex: VSAV)" style="flex:1;padding:6px 10px;border:1px solid #ccc;border-radius:6px;font-size:12px;text-transform:uppercase;"/>'
    +'<button class="btn pr sm" onclick="etAddType()">+ Ajouter un type</button>'
    +'</div>';
  cont.innerHTML=html;
}
function _etSave(){if(typeof saveData==='function')saveData();renderEnginTypes();}
function etRenameType(ti,val){val=(val||'').trim().toUpperCase();if(!val)return;ENGIN_TYPES[ti].type=val;_etSave();}
function etDelType(ti){if(!confirm('Supprimer le type "'+ENGIN_TYPES[ti].type+'" ?'))return;ENGIN_TYPES.splice(ti,1);_etSave();}
function etAddType(){const inp=document.getElementById('et-newtype');const val=(inp.value||'').trim().toUpperCase();if(!val)return;if(ENGIN_TYPES.find(function(t){return t.type.toUpperCase()===val;})){showToast('Ce type existe déjà','warn');return;}ENGIN_TYPES.push({type:val,roles:[{role:"Chef d'agrès",n:1}]});inp.value='';_etSave();}
function etSetRole(ti,ri,val){ENGIN_TYPES[ti].roles[ri].role=val;_etSave();}
function etSetRoleN(ti,ri,val){const n=Math.max(1,Math.min(20,parseInt(val)||1));ENGIN_TYPES[ti].roles[ri].n=n;_etSave();}
function etDelRole(ti,ri){ENGIN_TYPES[ti].roles.splice(ri,1);_etSave();}
function etAddRole(ti){ENGIN_TYPES[ti].roles.push({role:ENGIN_ROLES_DISPONIBLES[0],n:1});_etSave();}
function etAddCustomRole(ti){const inp=document.getElementById('et-newrole-'+ti);const val=(inp.value||'').trim();if(!val)return;ENGIN_TYPES[ti].roles.push({role:val,n:1});inp.value='';_etSave();}

function saSaveBgLogout(){
  const inp=document.getElementById('sa-bglogout');if(!inp)return;
  let v=parseInt(inp.value);
  if(isNaN(v)||v<0)v=0;
  if(v>480)v=480;
  ASTR_CONFIG.bgLogoutMin=v;
  if(typeof CD==='function'&&CD())CD().astrConfig=ASTR_CONFIG;
  if(typeof saveData==='function')saveData();
  showToast(v>0?('Déconnexion auto réglée sur '+v+' min'):'Déconnexion auto désactivée','success');
}

// ── Outil de diagnostic d'affichage (superadmin) ──
// Surligne en rouge tout élément qui dépasse la largeur de l'écran, pour
// identifier précisément la cause d'un débordement horizontal sur un appareil.
let _diagAffichageActif=false;
function toggleDiagAffichage(){
  if(!isSuperAdmin())return;
  _diagAffichageActif=!_diagAffichageActif;
  const btn=document.getElementById('sa-diag-btn');
  if(_diagAffichageActif){
    _runDiagAffichage();
    if(btn){btn.textContent='🛑 Arrêter le diagnostic';btn.style.background='#7C2D2D';}
  } else {
    _clearDiagAffichage();
    if(btn){btn.textContent='🔎 Diagnostiquer l\u2019affichage';btn.style.background='';}
  }
}
function _clearDiagAffichage(){
  document.querySelectorAll('[data-diag-overflow]').forEach(function(el){
    el.style.outline='';el.removeAttribute('data-diag-overflow');
  });
  const banner=document.getElementById('diag-affichage-banner');
  if(banner)banner.remove();
}
function _runDiagAffichage(){
  _clearDiagAffichage();
  const docW=document.documentElement.clientWidth;
  const coupables=[];
  document.querySelectorAll('body *').forEach(function(el){
    const r=el.getBoundingClientRect();
    // On ignore les éléments volontairement défilables (leur débordement est maîtrisé)
    const st=window.getComputedStyle(el);
    if(st.overflowX==='auto'||st.overflowX==='scroll'||st.overflowX==='clip'||st.overflowX==='hidden')return;
    // Élément qui dépasse à droite ou commence hors écran à gauche
    if(r.right>docW+1||r.left<-1){
      el.style.outline='2px solid #E24B4A';
      el.setAttribute('data-diag-overflow','1');
      const id=el.id?('#'+el.id):'';
      const cls=(typeof el.className==='string'&&el.className)?('.'+el.className.trim().split(/\s+/).join('.')):'';
      coupables.push((el.tagName.toLowerCase()+id+cls).slice(0,60)+' ('+Math.round(r.right)+'px)');
    }
  });
  const banner=document.createElement('div');
  banner.id='diag-affichage-banner';
  banner.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:99999;background:#1a1a1a;color:#fff;font-size:11px;padding:8px 12px;max-height:35vh;overflow-y:auto;font-family:monospace;box-shadow:0 -2px 12px rgba(0,0,0,.4);';
  if(coupables.length){
    banner.innerHTML='<b>Largeur écran : '+docW+'px — '+coupables.length+' élément(s) qui débordent :</b><br>'
      +coupables.map(function(c){return '• '+c;}).join('<br>');
  } else {
    banner.innerHTML='<b>Largeur écran : '+docW+'px — ✅ Aucun débordement détecté sur cet écran.</b>';
  }
  document.body.appendChild(banner);
}

function renderJoursFeries(annee){
  const grid=document.getElementById('sa-feries-grid');if(!grid)return;
  annee=parseInt(annee);
  const feries=getJoursFeries(annee);
  const NOMS_FERIES={
    [annee+'-01-01']:'Jour de l\u2019an',
    [annee+'-05-01']:'F\u00eate du Travail',
    [annee+'-05-08']:'Victoire 1945',
    [annee+'-07-14']:'F\u00eate Nationale',
    [annee+'-08-15']:'Assomption',
    [annee+'-11-01']:'Toussaint',
    [annee+'-11-11']:'Armistice',
    [annee+'-12-25']:'No\u00ebl',
  };
  // Ajouter les fériés calculés (Pâques, Ascension, Pentecôte, Lundi de Pâques)
  const allFeries=[...feries].sort();
  const JFULL=['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
  const MFULL=['Janvier','F\u00e9vrier','Mars','Avril','Mai','Juin','Juillet','Ao\u00fbt','Septembre','Octobre','Novembre','D\u00e9cembre'];
  // Calcul Pâques pour nommage
  const a=annee%19,b=Math.floor(annee/100),c=annee%100;
  const d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25);
  const g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30;
  const ii=Math.floor(c/4),k=c%4,l=(32+2*e+2*ii-h-k)%7;
  const m=Math.floor((a+11*h+22*l)/451);
  const pmonth=Math.floor((h+l-7*m+114)/31),pday=((h+l-7*m+114)%31)+1;
  const paques=new Date(annee,pmonth-1,pday);
  const fmtIso=function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
  const lundi=new Date(paques);lundi.setDate(paques.getDate()+1);
  const ascension=new Date(paques);ascension.setDate(paques.getDate()+39);
  const pentecote=new Date(paques);pentecote.setDate(paques.getDate()+50);
  NOMS_FERIES[fmtIso(paques)]='P\u00e2ques';
  NOMS_FERIES[fmtIso(lundi)]='Lundi de P\u00e2ques';
  NOMS_FERIES[fmtIso(ascension)]='Ascension';
  NOMS_FERIES[fmtIso(pentecote)]='Lundi de Pent\u00e9c\u00f4te';
  grid.innerHTML=allFeries.map(function(iso){
    const dt=new Date(iso);
    const nom=NOMS_FERIES[iso]||'F\u00e9ri\u00e9';
    const jourNom=JFULL[dt.getDay()];
    const moisNom=MFULL[dt.getMonth()];
    return '<div style="background:#FEF9C3;border-radius:8px;padding:8px 12px;display:flex;flex-direction:column;gap:2px;">'
      +'<div style="font-size:12px;font-weight:700;">'+nom+'</div>'
      +'<div style="font-size:11px;color:#666;">'+jourNom+' '+dt.getDate()+' '+moisNom+' '+annee+'</div>'
      +'</div>';
  }).join('');
}
function updateEquipageExclusions(){refreshEquipageSelects();}

function showPersonnelModal(id){
  const iv=interventionById(id);if(!iv)return;
  if(!canCurrentUserStartIntervention(iv)){
    showToast('Vous n’êtes pas autorisé à passer cette intervention en cours.','warn');
    return;
  }
  const departureVehicleCatalog=availableCaserneVehicleNames('');
  if(!departureVehicleCatalog.length){
    showToast('Départ impossible : aucun véhicule n’est chargé pour cette caserne. Un administrateur doit vérifier la configuration des engins.','warn');
    try{refreshOperationalHealthPanel();}catch(e){}
    return;
  }
  const interruptedHandoff=findInterruptedDepartureHandoff(CU.l,id);
  const heure=interruptedHandoff?interruptedHandoff.handoff.heure:(_pendingNextInterventionStarts[id]||getHHMM(N()));
  const chained=!interruptedHandoff&&!!_pendingNextInterventionStarts[id];
  const piquetNow=N(),piquetStart=new Date(piquetNow);
  const piquetStartDay=ASTR_CONFIG.weekStartDay??1;
  piquetStart.setDate(piquetStart.getDate()-((piquetStart.getDay()-piquetStartDay+7)%7));
  piquetStart.setHours(astrScheduleForWeek(weekKey(piquetStart)).weekStartHour,0,0,0);
  if(piquetNow<piquetStart)piquetStart.setDate(piquetStart.getDate()-7);
  const wk=weekKey(piquetStart);
  const previous=chained&&iv._chainPreviousInterventionId?interventionById(iv._chainPreviousInterventionId):null;
  const inherited=chainedDepartureSuggestions(previous,CU.l,iv._agr2||'');

  // Piquet du CA principal
  const piq1=getPiquetActif(wk,CU.l);
  const _eq1=getPiquetEquipage(piq1,wk);
  const engin1Sugg=inherited?inherited.engin1:'';
  const cond1Sugg=inherited?inherited.equipage1.conducteur:_eq1.conducteur;
  const chefEq1Sugg=inherited?inherited.equipage1.chefdequipe:_eq1.chefEquipe;
  const eq1Sugg=inherited?inherited.equipage1.equipier:_eq1.equipier;

  // Piquet du 2ème chef d'agrès (si présent)
  const agr2=iv._agr2||inherited&&inherited.agr2||'';
  const piq2=agr2?getPiquetActif(wk,agr2):null;
  const _eq2=getPiquetEquipage(piq2,wk);
  const engin2Sugg=inherited?inherited.engin2:'';
  const cond2Sugg=inherited?inherited.equipage2.conducteur:_eq2.conducteur;
  const chefEq2Sugg=inherited?inherited.equipage2.chefdequipe:_eq2.chefEquipe;
  const eq2Sugg=inherited?inherited.equipage2.equipier:_eq2.equipier;

  const enginOpts=function(sugg){
    const vehicles=departureVehicleCatalog.slice();
    if(sugg&&!vehicles.some(function(vehicle){return nm(vehicle)===nm(sugg);}))vehicles.push(sugg);
    return [''].concat(vehicles).map(function(e){
      const conflict=e?findActiveVehicleConflict(e,id):null;
      return '<option value="'+escHtml(e)+'"'+(e===sugg?' selected':'')+(conflict?' disabled':'')+'>'+(e?escHtml(e):'\u2014 Sélectionner un véhicule \u2014')+(conflict?' \u2014 D\u00e9j\u00e0 en intervention':'')+'</option>';
    }).join('');
  };

  // ── Équipage engin 1 ──
  function buildEquipage1(enginVal){
    const caHtml='<div style="margin-bottom:8px;background:#EEF2FF;border-radius:8px;padding:8px 10px;">'
      +'<div style="font-size:11px;font-weight:600;color:#3730A3;margin-bottom:2px;">Chef d\u2019agr\u00e8s du premier v\u00e9hicule</div>'
      +'<div style="font-size:12px;font-weight:700;">'+fullName(USERS.find(function(u){return u.l===CU.l;})||{prenom:CU.l,nom:''})+' <span style="font-size:10px;color:var(--t2);">(vous)</span></div>'
      +'</div>';
    return caHtml+buildDepartureCrewFields(enginVal,'eq1',{
      conducteur:cond1Sugg,chefdequipe:chefEq1Sugg,equipier:eq1Sugg
    },[CU.l]);
  }

  const u2=agr2?USERS.find(function(u){return u.l===agr2;}):null;

  // ── Équipage engin 2 : le chef principal peut l'ajouter directement ──
  function buildEquipage2(enginVal){
    if(!enginVal)return '<div style="font-size:11px;color:var(--t2);">Laissez vide si un seul véhicule part.</div>';
    const ca2Html=agr2?'<div style="margin-bottom:8px;background:#EEF2FF;border-radius:8px;padding:8px 10px;">'
      +'<div style="font-size:11px;font-weight:600;color:#3730A3;margin-bottom:2px;">Chef d\u2019agr\u00e8s du deuxi\u00e8me v\u00e9hicule</div>'
      +'<div style="font-size:12px;font-weight:700;">'+(u2?fullName(u2):agr2)+'</div>'
      +'</div>':agentSelectHtml('Chef d\u2019agr\u00e8s du deuxi\u00e8me v\u00e9hicule','eq2-ca','',false,true,[CU.l]);
    return ca2Html+buildDepartureCrewFields(enginVal,'eq2',{
      conducteur:cond2Sugg,chefdequipe:chefEq2Sugg,equipier:eq2Sugg
    },[CU.l,agr2]);
  }

  const eq1Html=buildEquipage1(engin1Sugg);
  const eq2Html=buildEquipage2(engin2Sugg);

  const engin2Block=
    '<div style="margin-top:14px;border-top:2px solid var(--brd);padding-top:12px;">'
    +'<div style="font-size:12px;font-weight:700;color:var(--t);margin-bottom:8px;">&#x1F692; Deuxième véhicule <span style="font-size:10px;color:var(--t2);font-weight:500;">(optionnel)</span></div>'
    +'<div class="fg" style="margin-bottom:8px;"><div class="fgl">Engin engag\u00e9</div>'
    +'<select class="fi" id="pers-engin2" onchange="document.getElementById(\'eq2-body\').innerHTML=buildEquipage2Dyn(this.value);refreshEquipageSelects()">'+enginOpts(engin2Sugg)+'</select></div>'
    +'<div id="eq2-body">'+eq2Html+'</div></div>'
    ;

  document.getElementById('mt').textContent='D\u00e9part en intervention';
  document.getElementById('mi').textContent=iv.n+' \u2014 '+iv.com;
  document.getElementById('mb').innerHTML=
    '<div>'
    +'<div style="background:#FEF0E7;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:12px;color:#854F0B;">'
    +'\u23F1\uFE0F Heure de d\u00e9part : <strong>'+heure+'</strong>'
    +(interruptedHandoff?' <span style="font-size:10px;font-weight:600;color:#B45309;">(départ repris de '+escHtml(interruptedHandoff.source.id)+')</span>':'')
    +(chained?' <span style="font-size:10px;font-weight:600;color:#7C3AED;">(enchaînée après l’intervention précédente'+(inherited?' : véhicule et équipage proposés':'')+')</span>':'')+'</div>'
    +'<div style="font-size:12px;font-weight:700;color:var(--t);margin-bottom:8px;">&#x1F692; Engin 1 \u2014 '+fullName(USERS.find(function(u){return u.l===CU.l;})||{prenom:CU.l,nom:''})+'</div>'
    +'<div class="fg" style="margin-bottom:8px;"><div class="fgl">Engin engag\u00e9</div>'
    +'<select class="fi" id="pers-engin" onchange="document.getElementById(\'eq1-body\').innerHTML=buildEquipage1Dyn(this.value);refreshEquipageSelects()">'+enginOpts(engin1Sugg)+'</select></div>'
    +'<div id="eq1-body">'+eq1Html+'</div>'
    +engin2Block
    +'<div class="brow" style="margin-top:12px;">'
    +'<button class="btn am sm" onclick="confirmerDepart(\''+id+'\')">&#x25B6; Confirmer le d\u00e9part</button>'
    +'<button class="btn sm" onclick="cM()">Annuler</button></div></div>';
  document.getElementById('mo').style.display='flex';
  // Initialiser les options après insertion du HTML
  setTimeout(function(){refreshEquipageSelects();},0);
  // Exposer buildEquipage1Dyn/2Dyn pour le onchange
  window._piqData={cond1Sugg,chefEq1Sugg,eq1Sugg,cond2Sugg,chefEq2Sugg,eq2Sugg,agr2,u2,CUl:CU.l,ivId:id};
}

function buildEquipage1Dyn(enginVal){
  const d=window._piqData||{};
  const caHtml='<div style="margin-bottom:8px;background:#EEF2FF;border-radius:8px;padding:8px 10px;">'
    +'<div style="font-size:11px;font-weight:600;color:#3730A3;margin-bottom:2px;">Chef d\u2019agr\u00e8s du premier v\u00e9hicule</div>'
    +'<div style="font-size:12px;font-weight:700;">'+fullName(USERS.find(function(u){return u.l===d.CUl;})||{prenom:d.CUl,nom:''})+' <span style="font-size:10px;color:var(--t2);">(vous)</span></div>'
    +'</div>';
  return caHtml+buildDepartureCrewFields(enginVal,'eq1',{
    conducteur:d.cond1Sugg,chefdequipe:d.chefEq1Sugg,equipier:d.eq1Sugg
  },[d.CUl]);
}

function buildEquipage2Dyn(enginVal){
  const d=window._piqData||{};
  if(!enginVal)return '<div style="font-size:11px;color:var(--t2);">Laissez vide si un seul véhicule part.</div>';
  const ca2Html=d.agr2?'<div style="margin-bottom:8px;background:#EEF2FF;border-radius:8px;padding:8px 10px;">'
    +'<div style="font-size:11px;font-weight:600;color:#3730A3;margin-bottom:2px;">Chef d\u2019agr\u00e8s du deuxi\u00e8me v\u00e9hicule</div>'
    +'<div style="font-size:12px;font-weight:700;">'+(d.u2?fullName(d.u2):d.agr2)+'</div></div>':agentSelectHtml('Chef d\u2019agr\u00e8s du deuxi\u00e8me v\u00e9hicule','eq2-ca','',false,true,[d.CUl]);
  return ca2Html+buildDepartureCrewFields(enginVal,'eq2',{
    conducteur:d.cond2Sugg,chefdequipe:d.chefEq2Sugg,equipier:d.eq2Sugg
  },[d.CUl,d.agr2]);
}

// ── Départ saisi par le superadmin pour un autre chef d'agrès ──
function superAdminChiefOptions(selected){
  return sortByGradeThenName(USERS.filter(function(user){return user&&user.l&&isChefAgresByGrade(user);})).map(function(user){
    return '<option value="'+escHtml(user.l)+'"'+(user.l===selected?' selected':'')+'>'+escHtml(fullName(user))+' ('+escHtml(gradeAbbr(user.grade)) +')</option>';
  }).join('');
}
function caserneVehicleCatalog(caserneId,selected){
  const vehicles=[];
  const add=function(value){
    const vehicle=String(value||'').trim();
    if(vehicle&&!vehicles.some(function(existing){return nm(existing)===nm(vehicle);}))vehicles.push(vehicle);
  };
  add(selected);
  const data=CASERNE_DATA&&CASERNE_DATA[caserneId]||{};
  const activeConfig=caserneId===CURRENT_CASERNE_ID?ASTR_CONFIG:null;
  [activeConfig&&activeConfig.engins,data.astrConfig&&data.astrConfig.engins].forEach(function(list){
    (Array.isArray(list)?list:[]).forEach(add);
  });
  Object.values(data.piquets||{}).forEach(function(list){
    (Array.isArray(list)?list:[]).forEach(function(piquet){add(piquet&&piquet.engin);});
  });
  [].concat(data.ivs||[],data.pilpIvs||[]).forEach(function(iv){
    interventionVehicleNames(iv).forEach(add);
  });
  return sortVehicleNames(vehicles);
}
function availableCaserneVehicleNames(selected){
  return caserneVehicleCatalog(CURRENT_CASERNE_ID,selected);
}
function superAdminVehicleOptions(selected){
  return [''].concat(availableCaserneVehicleNames(selected)).map(function(engin){
    return '<option value="'+escHtml(engin)+'"'+(engin===selected?' selected':'')+'>'+(engin?escHtml(engin):'— Sélectionner le véhicule —')+'</option>';
  }).join('');
}
function refreshSuperAdminDepartureCrew(){
  const chief=document.getElementById('superadmin-depart-chief')?.value||'';
  const vehicle=document.getElementById('superadmin-depart-vehicle')?.value||'';
  const body=document.getElementById('superadmin-depart-crew');if(!body)return;
  body.innerHTML=vehicle
    ?buildDepartureCrewFields(vehicle,'saeq',{},chief?[chief]:[],false)
    :'<div style="font-size:11px;color:var(--t2);">Choisissez d’abord le véhicule pour afficher toutes les places de l’équipage.</div>';
  refreshEquipageSelects();
}
const _historicalSdisCreationId='__historical_sdis__';
let _historicalSdisCreationInFlight=false;
function showHistoricalSdisInterventionModal(){
  if(!canAdministrativelyClosePastIntervention()){showToast('Cette saisie n’est pas autorisée pour la caserne.','warn');return;}
  const today=getDS(N()),date=today.slice(0,4)+'-'+today.slice(4,6)+'-'+today.slice(6,8);
  document.getElementById('mt').textContent='Saisir une intervention SDIS passée';
  document.getElementById('mi').textContent='La date réelle et la date de saisie resteront distinctes dans l’historique.';
  document.getElementById('mb').innerHTML=
    '<div style="background:#EFF6FF;border:1px solid #93C5FD;border-radius:8px;padding:10px;margin-bottom:12px;font-size:12px;">Réservé aux interventions effectivement réalisées. Vérifiez le numéro SDIS, les heures et l’équipage avant la clôture. Aucun départ en cours ne sera créé.</div>'
    +'<div class="fg"><div class="fgl">Nature de l’intervention <span class="req">*</span></div><input class="fi" id="historical-sdis-nature" placeholder="Ex. Intervention PCA — tempête"/></div>'
    +'<div class="fg"><div class="fgl">Numéro SDIS <span class="req">*</span></div><input class="fi" id="historical-sdis-number" placeholder="Numéro figurant sur l’ordre de mission"/></div>'
    +'<div class="fg"><div class="fgl">Adresse / lieu réel <span class="req">*</span></div><input class="fi" id="historical-sdis-address"/></div>'
    +'<div class="fg"><div class="fgl">Commune <span class="req">*</span></div><input class="fi" id="historical-sdis-commune"/></div>'
    +'<div class="fg"><div class="fgl">Date et heure de l’appel SDIS <span class="req">*</span></div><div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;"><input class="fi" style="min-width:0;" type="date" id="historical-sdis-call-date" value="'+date+'"/><input class="fi" style="min-width:0;" type="time" id="historical-sdis-call-time"/></div></div>'
    +'<div class="fg"><div class="fgl">Motif de la saisie tardive <span class="req">*</span></div><textarea class="fta" id="historical-sdis-reason" placeholder="Ex. Intervention gérée au PCA pendant la tempête"></textarea></div>'
    +'<div class="fg"><div class="fgl">Chef d’agrès <span class="req">*</span></div><select class="fi" id="superadmin-depart-chief" onchange="refreshSuperAdminDepartureCrew()"><option value="">— Sélectionner le chef d’agrès —</option>'+superAdminChiefOptions('')+'</select></div>'
    +'<div class="fg"><div class="fgl">Date de l’intervention <span class="req">*</span></div><input class="fi" type="date" id="superadmin-direct-date" value="'+date+'"/></div>'
    +'<div class="fg"><div class="fgl">Heure de départ <span class="req">*</span></div><input class="fi" type="time" id="superadmin-depart-time"/></div>'
    +'<div class="fg"><div class="fgl">Date de retour <span class="req">*</span></div><input class="fi" type="date" id="superadmin-direct-end-date" value="'+date+'"/></div>'
    +'<div class="fg"><div class="fgl">Heure de retour <span class="req">*</span></div><input class="fi" type="time" id="superadmin-direct-end-time"/></div>'
    +'<div class="fg"><div class="fgl">Véhicule <span class="req">*</span></div><select class="fi" id="superadmin-depart-vehicle" onchange="refreshSuperAdminDepartureCrew()">'+superAdminVehicleOptions('')+'</select></div>'
    +'<div style="font-size:12px;font-weight:700;margin:12px 0 8px;">Équipage réel</div><div id="superadmin-depart-crew"></div>'
    +'<div class="brow" style="margin-top:12px;"><button class="btn gn sm" onclick="confirmerClotureSuperAdminDirecte(\''+_historicalSdisCreationId+'\')">🛡️ Vérifier avant de créer et clôturer</button><button class="btn sm" onclick="cM()">Annuler</button></div>';
  document.getElementById('mo').style.display='flex';
  window._piqData={allowHistoricalBusy:true};
  refreshSuperAdminDepartureCrew();
}
function historicalSdisInput(){
  const read=function(id){return String(document.getElementById(id)?.value||'').trim();};
  return {nature:read('historical-sdis-nature'),number:read('historical-sdis-number'),address:read('historical-sdis-address'),commune:read('historical-sdis-commune'),
    callDate:read('historical-sdis-call-date').replace(/\D/g,'').slice(0,8),callTime:read('historical-sdis-call-time'),reason:read('historical-sdis-reason')};
}
function historicalSdisAlreadyExists(data){
  const number=String(data&&data.number||'').trim().toLocaleLowerCase('fr');
  const year=String(data&&data.callDate||'').slice(0,4);
  return (IVS||[]).some(function(iv){return iv&&iv._sdis
    &&String(iv._numSDIS||'').trim().toLocaleLowerCase('fr')===number
    &&String(iv.h||iv._dateDebut||'').slice(0,4)===year;});
}
function historicalDayIsValid(value){
  const text=String(value||'');if(!/^\d{8}$/.test(text))return false;
  const year=Number(text.slice(0,4)),month=Number(text.slice(4,6)),day=Number(text.slice(6,8));
  const parsed=new Date(year,month-1,day);
  return parsed.getFullYear()===year&&parsed.getMonth()===month-1&&parsed.getDate()===day;
}
function capturedStationChanged(captured){
  return !captured||captured.stationId!==CURRENT_CASERNE_ID||!CU||captured.actor!==CU.l
    ||!canAdministrativelyClosePastIntervention();
}
function requestHistoricalSdisConfirmation(captured){
  const title=document.getElementById('mt'),info=document.getElementById('mi'),body=document.getElementById('mb');
  title.textContent='Confirmer la saisie historique';info.textContent='Création et clôture d’une intervention SDIS passée';
  body.innerHTML='<div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:12px;line-height:1.6;font-size:13px;">'
    +escHtml(captured.call.nature)+' · SDIS '+escHtml(captured.call.number)+'<br>'+escHtml(captured.call.address)+', '+escHtml(captured.call.commune)
    +'<br>Appel : '+escHtml(captured.call.callDate)+' '+escHtml(captured.call.callTime)
    +'<br>Départ : '+escHtml(captured.operationalDate)+' '+escHtml(captured.time)+' · Retour : '+escHtml(captured.returnDate)+' '+escHtml(captured.endTime)
    +'<br>Véhicule : '+escHtml(captured.vehicle)+' · Chef : '+escHtml(captured.chief)+'</div>'
    +'<label style="display:flex;gap:8px;margin:14px 0;font-size:12px;"><input type="checkbox" id="historical-sdis-confirm-check">Je confirme que ces données correspondent à une intervention réellement effectuée.</label>'
    +'<div class="brow"><button class="btn sm" onclick="cM()">Annuler</button><button class="btn gn sm" id="historical-sdis-confirm-button" disabled>Créer et clôturer</button></div>';
  const check=document.getElementById('historical-sdis-confirm-check'),button=document.getElementById('historical-sdis-confirm-button');
  check.onchange=function(){button.disabled=!check.checked;};
  button.onclick=function(){if(button.disabled)return;button.disabled=true;cM();confirmerClotureSuperAdminDirecte(_historicalSdisCreationId,captured);};
}
function showSuperAdminDirectClosureModal(id){
  const iv=interventionById(id);if(!iv)return;
  if(!canAdministrativelyClosePastIntervention()){showToast('Cette saisie administrative n’est pas autorisée pour la caserne.','warn');return;}
  const initialChief=iv.agr&&USERS.some(function(user){return user.l===iv.agr&&isChefAgresByGrade(user);})?iv.agr:'';
  const initialVehicle=iv._engin1||iv.eng||'';
  document.getElementById('mt').textContent='Saisir et clôturer l’intervention';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv)+' — '+iv.n;
  document.getElementById('mb').innerHTML=
    '<div style="background:#EEF2FF;border:1px solid #A5B4FC;border-radius:10px;padding:12px;margin-bottom:12px;font-size:12px;color:#3730A3;">L’intervention sera enregistrée directement comme terminée, sans apparaître auparavant en cours. Le chef d’agrès choisi restera le responsable opérationnel et figurera dans le rapport.</div>'
    +'<div class="fg"><div class="fgl">Chef d’agrès <span class="req">*</span></div><select class="fi" id="superadmin-depart-chief" onchange="refreshSuperAdminDepartureCrew()"><option value="">— Sélectionner le chef d’agrès —</option>'+superAdminChiefOptions(initialChief)+'</select></div>'
    +'<div class="fg"><div class="fgl">Date de l’intervention <span class="req">*</span></div><input class="fi" type="date" id="superadmin-direct-date" value="'+getDS(N()).slice(0,4)+'-'+getDS(N()).slice(4,6)+'-'+getDS(N()).slice(6,8)+'"/></div>'
    +'<div class="fg"><div class="fgl">Heure de départ <span class="req">*</span></div><input class="fi" type="time" id="superadmin-depart-time" value="'+getHHMM(N())+'"/></div>'
    +'<div class="fg"><div class="fgl">Date de retour <span class="req">*</span></div><input class="fi" type="date" id="superadmin-direct-end-date" value="'+getDS(N()).slice(0,4)+'-'+getDS(N()).slice(4,6)+'-'+getDS(N()).slice(6,8)+'"/></div>'
    +'<div class="fg"><div class="fgl">Heure de retour <span class="req">*</span></div><input class="fi" type="time" id="superadmin-direct-end-time" value="'+getHHMM(N())+'"/></div>'
    +'<div class="fg"><div class="fgl">Véhicule <span class="req">*</span></div><select class="fi" id="superadmin-depart-vehicle" onchange="refreshSuperAdminDepartureCrew()">'+superAdminVehicleOptions(initialVehicle)+'</select></div>'
    +'<div style="font-size:12px;font-weight:700;margin:12px 0 8px;">Équipage complet selon les places du véhicule</div><div id="superadmin-depart-crew"></div>'
    +'<div class="brow" style="margin-top:12px;"><button class="btn gn sm" onclick="confirmerClotureSuperAdminDirecte(\''+id+'\')">🛡️ Vérifier avant de clôturer</button><button class="btn sm" onclick="cM()">Annuler</button></div>';
  document.getElementById('mo').style.display='flex';
  // Une saisie rétroactive doit proposer tout le personnel, y compris les agents
  // actuellement engagés. Le contrôle porte ensuite sur la plage horaire saisie.
  window._piqData={ivId:id,allowHistoricalBusy:true};
  refreshSuperAdminDepartureCrew();
}
function findManualOperationalStartConflict(iv,time,vehicles,personnel){
  const proposed=interventionClockMillis(iv,time,'en-cours',false);
  if(!Number.isFinite(proposed))return null;
  const wantedVehicles=(vehicles||[]).map(nm).filter(Boolean),wantedPersonnel=(personnel||[]).filter(Boolean);
  const candidates=[].concat(IVS||[],PILP_IVS||[]).filter(function(other){return other&&other.id!==iv.id&&['en-cours','terminee'].includes(other.s);});
  for(const other of candidates){
    const bounds=interventionOperationalBounds(other);
    if(!Number.isFinite(bounds.start)||!Number.isFinite(bounds.end)||bounds.start>proposed||proposed>=bounds.end)continue;
    const vehicle=interventionVehicleNames(other).find(function(name){return wantedVehicles.includes(nm(name));});
    if(vehicle)return {kind:'vehicle',value:vehicle,iv:other,end:bounds.end};
    const otherPersonnel=interventionHistoricalPersonnelLogins(other);
    const login=wantedPersonnel.find(function(item){return otherPersonnel.includes(item);});
    if(login)return {kind:'personnel',value:login,iv:other,end:bounds.end};
  }
  return null;
}
function interventionOperationalConflictBounds(iv){
  if(!iv)return {start:NaN,end:NaN};
  const starts=(Array.isArray(iv.tl)?iv.tl:[]).filter(function(entry){return entry&&entry.s==='en-cours'&&/^\d{8}/.test(String(entry.h||''));});
  // Après un retour en attente, _hDebut peut provenir de la première tentative.
  // Le dernier passage en cours constitue alors le vrai début de l'engagement.
  let start=starts.length>1?interventionCompactStampMillis(starts[starts.length-1].h):interventionClockMillis(iv,iv._hDebut||iv._hDebutReelle||iv._hDebutInitiale||'','en-cours',true);
  let end=interventionClockMillis(iv,iv._hFin||iv._hFinReelle||iv._hFinInitiale||'','terminee',true);
  if(!Number.isFinite(end)&&iv.s==='en-cours')end=Number.POSITIVE_INFINITY;
  if(Number.isFinite(start)&&Number.isFinite(end)&&end<start)end+=24*60*60*1000;
  return {start:start,end:end};
}
function findManualOperationalIntervalConflict(iv,startTime,endTime,vehicles,personnel,operationalDate,returnDate){
  const dateKey=String(operationalDate||'').replace(/\D/g,'').slice(0,8);
  const datedIntervention=dateKey?Object.assign({},iv,{_dateDebut:dateKey}):iv;
  const proposedStart=interventionClockMillis(datedIntervention,startTime,'en-cours',false);
  if(!Number.isFinite(proposedStart))return null;
  const returnKey=String(returnDate||dateKey).replace(/\D/g,'').slice(0,8);
  const proposedEndDate=/^\d{8}$/.test(returnKey)
    ?new Date(Number(returnKey.slice(0,4)),Number(returnKey.slice(4,6))-1,Number(returnKey.slice(6,8)))
    :new Date(proposedStart);
  const endMinutes=hhmmToMinutes(endTime);
  if(endMinutes===null)return null;
  proposedEndDate.setHours(Math.floor(endMinutes/60),endMinutes%60,0,0);
  const proposedEnd=proposedEndDate.getTime();
  const wantedVehicles=(vehicles||[]).map(nm).filter(Boolean),wantedPersonnel=(personnel||[]).filter(Boolean);
  const candidates=[].concat(IVS||[],PILP_IVS||[]).filter(function(other){return other&&other.id!==iv.id&&['en-cours','terminee'].includes(other.s);});
  for(const other of candidates){
    const bounds=interventionOperationalConflictBounds(other);
    if(!Number.isFinite(bounds.start))continue;
    const activeWithoutEnd=other.s==='en-cours'&&!Number.isFinite(bounds.end);
    const comparisonEnd=activeWithoutEnd?Number.POSITIVE_INFINITY:bounds.end;
    if(!Number.isFinite(comparisonEnd)&&!activeWithoutEnd)continue;
    if(proposedStart>=comparisonEnd||proposedEnd<=bounds.start)continue;
    const vehicle=interventionVehicleNames(other).find(function(name){return wantedVehicles.includes(nm(name));});
    if(vehicle)return {kind:'vehicle',value:vehicle,iv:other,end:comparisonEnd,active:activeWithoutEnd};
    const otherPersonnel=interventionHistoricalPersonnelLogins(other);
    const login=wantedPersonnel.find(function(item){return otherPersonnel.includes(item);});
    if(login)return {kind:'personnel',value:login,iv:other,end:comparisonEnd,active:activeWithoutEnd};
  }
  return null;
}
async function confirmerClotureSuperAdminDirecte(id,validated){
  const isNew=id===_historicalSdisCreationId;
  const iv=isNew?{id:_historicalSdisCreationId,s:'en-attente'}:interventionById(id);if(!iv)return;
  if(!isNew&&operationalActionInProgress(iv,'cloture-directe')){showToast('Cette clôture est déjà en cours d’enregistrement.','warn');return;}
  if(!canAdministrativelyClosePastIntervention()){cM();showToast('La saisie administrative rétroactive n’est plus autorisée.','warn');return;}
  const call=isNew?(validated?validated.call:historicalSdisInput()):null;
  if(isNew){
    if(!call.nature||!call.number||!call.address||!call.commune||!call.reason
      ||!historicalDayIsValid(call.callDate)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(call.callTime)){
      showToast('Renseignez la nature, le numéro SDIS, le lieu, la commune, l’heure de l’appel et le motif.','warn');return;
    }
    if(historicalSdisAlreadyExists(call)){showToast('Une intervention portant ce numéro SDIS existe déjà dans cette caserne.','warn');return;}
  }
  const chief=validated?validated.chief:document.getElementById('superadmin-depart-chief')?.value||'';
  const operationalDate=validated?validated.operationalDate:String(document.getElementById('superadmin-direct-date')?.value||'').replace(/\D/g,'').slice(0,8);
  const returnDate=validated?validated.returnDate:String(document.getElementById('superadmin-direct-end-date')?.value||'').replace(/\D/g,'').slice(0,8);
  const time=validated?validated.time:document.getElementById('superadmin-depart-time')?.value||'';
  const endTime=validated?validated.endTime:document.getElementById('superadmin-direct-end-time')?.value||'';
  const vehicle=validated?validated.vehicle:document.getElementById('superadmin-depart-vehicle')?.value||'';
  const chiefUser=USERS.find(function(user){return user.l===chief;});
  if(!chiefUser||!isChefAgresByGrade(chiefUser)){showToast('Sélectionnez obligatoirement un chef d’agrès qualifié.','warn');return;}
  if(!historicalDayIsValid(operationalDate)){showToast('Sélectionnez obligatoirement la date réelle de l’intervention.','warn');return;}
  if(!historicalDayIsValid(returnDate)){showToast('Sélectionnez obligatoirement la date réelle du retour.','warn');return;}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){showToast('Saisissez une heure de départ valide.','warn');return;}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)){showToast('Saisissez une heure de retour valide.','warn');return;}
  const directStart=interventionCompactStampMillis(operationalDate+'_'+time.replace(':',''));
  const directEnd=interventionCompactStampMillis(returnDate+'_'+endTime.replace(':',''));
  if(!Number.isFinite(directStart)||!Number.isFinite(directEnd)||directEnd<=directStart){showToast('Le retour doit être postérieur au départ. Vérifiez les dates et les heures.','warn');return;}
  if(isNew){
    const callStamp=interventionCompactStampMillis(call.callDate+'_'+call.callTime.replace(':',''));
    if(!Number.isFinite(callStamp)||callStamp>directStart){showToast('L’appel SDIS doit précéder le départ réel.','warn');return;}
    if(directEnd>Date.now()){showToast('Une intervention passée ne peut pas avoir une heure de retour future.','warn');return;}
  }
  if(!vehicle){showToast('Sélectionnez obligatoirement le véhicule.','warn');return;}
  const crew=validated?validated.crew:readDepartureCrewFields(vehicle,'saeq',chief);
  const driver=crew.find(function(member){return member&&interventionRoleKey(member.role)==='conducteur'&&member.login;});
  if(!driver){showToast('Sélectionnez obligatoirement le conducteur. Les autres membres de l’équipage sont optionnels.','warn');return;}
  const logins=crew.map(function(member){return member.login;}).filter(Boolean);
  if(new Set(logins).size!==logins.length){showToast('Un agent ne peut pas occuper plusieurs places dans le même véhicule.','warn');return;}
  const intervalConflict=findManualOperationalIntervalConflict(iv,time,endTime,[vehicle],logins,operationalDate,returnDate);
  if(intervalConflict){
    if(intervalConflict.active)showOperationalConflict(intervalConflict.kind,intervalConflict.value,intervalConflict.iv);
    else showStartCorrectionOperationalConflict(intervalConflict);
    return;
  }
  const scheduleConflict=findPersonnelScheduleConflict(logins,directStart,directEnd);
  if(!validated){
    const captured={chief:chief,operationalDate:operationalDate,returnDate:returnDate,time:time,endTime:endTime,vehicle:vehicle,crew:JSON.parse(JSON.stringify(crew))};
    if(isNew){captured.call=call;captured.stationId=CURRENT_CASERNE_ID;captured.actor=CU.l;requestHistoricalSdisConfirmation(captured);}
    else requestOperationalCloseConfirmation(iv,'Saisie administrative · Véhicule : '+vehicle+' · Chef d’agrès : '+chief+' · Départ : '+time+' · Retour : '+endTime
      +(scheduleConflict?' · ⚠ '+personnelScheduleConflictMessage(scheduleConflict):''),
      function(){confirmerClotureSuperAdminDirecte(id,captured);});
    return;
  }
  if(isNew){
    if(_historicalSdisCreationInFlight)return;
    if(capturedStationChanged(validated)){showToast('La session ou la caserne a changé. Rouvrez la saisie historique.','warn');return;}
    _historicalSdisCreationInFlight=true;
    const context='historical-sdis:'+CURRENT_CASERNE_ID+':'+call.number;
    let created=null;
    try{
      const allocation=await allocateNewApl('appel',context);
      if(capturedStationChanged(validated)||historicalSdisAlreadyExists(call))throw new Error('La session a changé ou cette intervention SDIS existe déjà. Aucune fiche ajoutée.');
      const callStamp=call.callDate+'_'+call.callTime.replace(':','');
      const newIv={id:makeInterventionRecordId(allocation.apl),_numApl:allocation.apl,_aplReservationKey:allocation.actionKey,
        n:call.nature,_natureAppelInitiale:call.nature,addr:call.address,_addrBase:call.address,com:call.commune,h:callStamp,op:CU.l,
        s:'en-attente',det:call.reason,obs:'',eng:null,_sdis:true,_numSDIS:call.number,req:'SDIS',tel:'',tels:[],
        agr:null,rappels:0,avisIds:[],tl:[mkTL('en-attente',callStamp,'SDIS — appel saisi rétroactivement par '+CU.l)],
        _historicalEntry:{createdAt:getH(N()),createdBy:CU.l,caserneId:CURRENT_CASERNE_ID,reason:call.reason,source:'SDIS / PCA'}};
      created=newIv;
      IVS.unshift(newIv);if(CD())CD().ivs=IVS;
      await confirmerClotureSuperAdminDirecte(newIv.id,validated);
      if(newIv.s!=='terminee'){
        throw new Error('La clôture n’a pas abouti. Aucune fiche historique ajoutée.');
      }
      clearAplCreationActionKey('appel',context);
      showToast('Intervention SDIS passée créée et clôturée.','success');
    }catch(error){
      if(created&&created.s!=='terminee'){
        const index=IVS.indexOf(created);if(index>=0)IVS.splice(index,1);
        if(CD())CD().ivs=IVS;
      }
      showToast(error&&error.message||'La saisie historique n’a pas abouti.','warn');
    }
    finally{_historicalSdisCreationInFlight=false;}
    return;
  }
  if(!beginOperationalAction(iv,'cloture-directe',['en-attente','selectionne']))return;
  if(!iv.tl)iv.tl=[];
  iv.s='en-cours';iv.agr=chief;iv._agr2=null;
  iv._dateDebut=operationalDate;
  iv._dateFin=returnDate;
  iv._hDebut=time;iv._hDebutReelle=time;if(!iv._hDebutInitiale)iv._hDebutInitiale=time;
  iv._equipage1=crew;iv._engin1=vehicle;iv.eng=vehicle;
  iv._engin1RoleConfig=JSON.parse(JSON.stringify(getEnginRoles(vehicle)));
  iv._equipage2=null;iv._engin2=null;iv._engin2RoleConfig=null;
  delete iv._retourAttenteDepuis;delete iv._chainPreviousInterventionId;
  const who=chief+' (départ saisi par '+CU.l+')';
  pushTL(iv,'en-cours',who,'Départ manuel à '+time+' — '+vehicle,manualOperationalTimelineStamp(iv,time,false));
  if(scheduleConflict)recordPersonnelScheduleAlert(iv,scheduleConflict);
  iv._superAdminOperationalEdits=Array.isArray(iv._superAdminOperationalEdits)?iv._superAdminOperationalEdits:[];
  iv._superAdminOperationalEdits.push({action:'saisie-directe',at:getH(N()),by:CU.l,chef:chief,dateIntervention:operationalDate,dateRetour:returnDate,heureDepart:time,heureRetour:endTime,engin:vehicle,equipage:crew.map(function(member){return {role:member.role,login:member.login};})});
  assignInterventionNumbersAtStart(iv);syncInternalReinforcementSource(iv);markOperationalInterventionDirty(iv);
  clot(id,{superAdminManual:true,endTime:endTime,directClosure:true,_closeConfirmed:true});
}

function showOperationalDepartureFormError(message,fieldId){
  const body=document.getElementById('mb');
  if(!body){showToast(message,'warn');return;}
  let notice=document.getElementById('operational-departure-form-error');
  if(!notice){
    notice=document.createElement('div');
    notice.id='operational-departure-form-error';
    notice.setAttribute('role','alert');
    notice.style.cssText='background:#FEF2F2;border:1px solid #FCA5A5;color:#991B1B;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:13px;line-height:1.4;';
  }
  const field=fieldId&&document.getElementById(fieldId);
  const anchor=field&&(field.closest('[data-role-block]')||field.closest('.fg')||field.parentElement);
  if(anchor&&anchor.parentElement)anchor.parentElement.insertBefore(notice,anchor);
  else body.prepend(notice);
  notice.textContent=message;
  notice.scrollIntoView({block:'center'});
  if(field)field.setAttribute('aria-invalid','true');
}
function confirmerDepart(id){
  const iv=interventionById(id);if(!iv)return;
  const previousFormError=document.getElementById('operational-departure-form-error');
  if(previousFormError)previousFormError.remove();
  if(operationalActionInProgress(iv,'depart')){showToast('Ce départ est déjà en cours d’enregistrement.','warn');return;}
  if(!canCurrentUserStartIntervention(iv)){
    cM();
    showToast('Départ refusé : cette action est réservée aux chefs d’agrès, sauf demande active de renfort de personnel vers une autre caserne.','warn');
    return;
  }
  const interruptedHandoff=findInterruptedDepartureHandoff(CU.l,id);
  const chained=!interruptedHandoff&&!!_pendingNextInterventionStarts[id];
  const restartedAfterPending=iv._retourAttenteDepuis==='en-cours';
  const chainedPreviousId=iv._chainPreviousInterventionId||'';
  const heure=interruptedHandoff?interruptedHandoff.handoff.heure:(_pendingNextInterventionStarts[id]||getHHMM(N()));
  const engin1=document.getElementById('pers-engin')?.value||'';
  const engin2=document.getElementById('pers-engin2')?.value||'';
  const agr2=iv._agr2||(document.getElementById('eq2-ca')?.value||'')
    ||(window._piqData&&window._piqData.ivId===id?window._piqData.agr2||'':'');
  const personnelReinforcementException=hasActiveOutgoingPersonnelReinforcementRequest(iv);
  if(engin2&&!agr2){
    showToast('Le chef affiché est celui du premier véhicule. Choisissez le chef du deuxième véhicule, ou retirez ce véhicule.','warn');
    const secondChiefField=document.getElementById('eq2-ca');
    if(secondChiefField){secondChiefField.scrollIntoView({block:'center'});secondChiefField.focus();}
    return;
  }
  if(agr2){
    const chef2=USERS.find(function(user){return user&&user.l===agr2;});
    if(chef2&&typeof isChefAgresByGrade==='function'&&!isChefAgresByGrade(chef2)){showToast('Le chef du deuxième véhicule doit avoir la qualification chef d’agrès.','warn');return;}
  }
  // Tous les membres des deux equipages sont controles juste avant le depart.
  const eq1=readDepartureCrewFields(engin1,'eq1',CU.l);
  const eq2=agr2?readDepartureCrewFields(engin2,'eq2',agr2):[];
  const driver1=eq1.find(function(member){return member&&interventionRoleKey(member.role)==='conducteur'&&member.login;});
  const driver2=eq2.find(function(member){return member&&interventionRoleKey(member.role)==='conducteur'&&member.login;});
  if(!personnelReinforcementException){
    if(!engin1){showOperationalDepartureFormError('Sélectionnez obligatoirement le véhicule avant de passer l’intervention en cours.','pers-engin');return;}
    if(!CU||!CU.l){showToast('Votre session ne permet plus d’identifier le chef d’agrès. Reconnectez-vous avant de confirmer le départ.','warn');return;}
    if(!driver1){showOperationalDepartureFormError('Sélectionnez obligatoirement le conducteur avant de passer l’intervention en cours.','eq-conducteur');return;}
  }else if(engin1&&!driver1){
    showToast('Un véhicule local a été sélectionné : renseignez aussi son conducteur.','warn');return;
  }
  if(engin2&&!driver2){showToast('Renseignez le conducteur du deuxième véhicule.','warn');return;}
  const personnelLogins=eq1.concat(eq2).map(function(member){return member&&member.login;}).filter(Boolean);
  const conflict=validateOperationalDeparture(iv,engin1,engin2,personnelLogins);
  if(conflict){
    if(conflict.kind==='lifecycle'){
      showToast(personnelScheduleName(conflict.value)+' ne peut pas être affecté à cette intervention pendant sa période d’indisponibilité.','warn');
    }else if(conflict.sameDeparture&&conflict.kind==='vehicle'){
      showToast('Le même véhicule ne peut pas être engagé deux fois sur la même intervention.','warn');
    }else if(conflict.sameDeparture){
      showToast('Le même agent ne peut pas occuper plusieurs places ou plusieurs véhicules sur le même départ.','warn');
    }else{
      showOperationalConflict(conflict.kind,conflict.value,conflict.iv);
    }
    return;
  }
  const previous=chainedPreviousId?interventionById(chainedPreviousId):null;
  const sameCrewAndVehicle=operationalStartSameCrewAndVehicle(previous,CU.l,agr2,eq1,eq2,engin1,engin2);
  if(chained&&(!operationalStartChainWithinGrace(previous)||!sameCrewAndVehicle)){
    // La préparation du départ ne vaut pas autorisation permanente : un
    // formulaire resté ouvert peut franchir la limite des 15 minutes.
    delete _pendingNextInterventionStarts[id];
    delete iv._chainPreviousInterventionId;
    delete _operationalStartAuthorizations[id];
    showToast('Enchaînement non confirmé : nouveau départ avec vérification de présence à la caserne.','info');
    requestOperationalStartAuthorization(iv,function(){confirmerDepart(id);},{skipChaining:true});
    return;
  }
  const departureStart=personnelOperationalStartMillis(heure,interruptedHandoff&&interruptedHandoff.handoff&&interruptedHandoff.handoff.date);
  const scheduleConflict=findPersonnelScheduleConflict(personnelLogins,departureStart,Math.max(departureStart+60000,Date.now()+1000));
  if(scheduleConflict)showPersonnelScheduleConflict(scheduleConflict);
  const startAuthorization=takeOperationalStartAuthorization(iv);
  if(!startAuthorization){
    cM();
    showToast(OPERATIONAL_START_DENIED_MESSAGE,'warn');
    return;
  }
  if(!beginOperationalAction(iv,'depart',['selectionne','en-attente']))return;
  prepareInterventionRoute(iv);
  delete _pendingNextInterventionStarts[id];
  const actualDepartureTime=getHHMM(N());
  if(!iv.tl)iv.tl=[];
  iv.s='en-cours';iv.agr=CU.l;
  saveOperationalStartAuthorization(iv,startAuthorization);
  iv._hDebut=heure;
  if(!iv._hDebutReelle)iv._hDebutReelle=interruptedHandoff?heure:actualDepartureTime;
  if(!iv._hDebutInitiale)iv._hDebutInitiale=interruptedHandoff?heure:actualDepartureTime;
  if(interruptedHandoff){
    const source=interruptedHandoff.source,handoff=interruptedHandoff.handoff;
    iv._departureInheritedFromInterventionId=source.id;
    iv._departureInheritedDate=handoff.date||'';
    handoff.available=false;handoff.consumedBy=iv.id;handoff.consumedAt=getH(N());
  }
  // Compléter les infos des agents renfort (absents de USERS) pour l'affichage et le PDF
  const _renfortList=_getRenfortPersonnel();
  const _enrich=function(arr){arr.forEach(function(e){if(e&&e.login&&!USERS.find(function(u){return u.l===e.login;})){const rf=_renfortList.find(function(r){return r.login===e.login;});if(rf){e.renfort=true;e.nom=rf.nom;e.prenom=rf.prenom;e.grade=rf.grade;e.caserneNom=rf.caserneNom;}}});};
  _enrich(eq1);_enrich(eq2);
  if(chained&&sameCrewAndVehicle){
    iv._startLockedByChain=true;
    iv._chainedFromInterventionId=previous.id;
  }else{
    delete iv._startLockedByChain;
    delete iv._chainedFromInterventionId;
  }
  delete iv._chainPreviousInterventionId;
  iv._equipage1=eq1;
  iv._engin1=engin1;
  iv._engin1RoleConfig=JSON.parse(JSON.stringify(getEnginRoles(engin1)));
  iv._equipage2=eq2.length?eq2:null;
  iv._engin2=engin2||null;
  iv._engin2RoleConfig=engin2?JSON.parse(JSON.stringify(getEnginRoles(engin2))):null;
  iv._agr2=engin2?agr2:null;
  if(engin1)iv.eng=engin1;
  syncInternalReinforcementSource(iv);
  const agr2Label=agr2?(function(){const u=USERS.find(function(u){return u.l===agr2;});return u?' + '+fullName(u)+' (2\u00e8me)':' + '+agr2;})():'';
  const persLabel=' ['+eq1.concat(eq2).map(function(e){const u=USERS.find(function(x){return x.l===e.login;});return e.role+': '+(u?fullName(u):e.login);}).join(', ')+']';
  pushTL(iv,'en-cours',CU.l+agr2Label+persLabel,
    interruptedHandoff?'Départ à '+heure+' repris de l’intervention '+interruptedHandoff.source.id:(restartedAfterPending?'Nouveau départ à '+heure+' après retour en attente':(chained?'Début enchaîné à '+heure+' (départ réel '+actualDepartureTime+') après l’intervention précédente':'Départ réel à '+heure)));
  if(scheduleConflict)recordPersonnelScheduleAlert(iv,scheduleConflict);
  delete iv._retourAttenteDepuis;
  assignInterventionNumbersAtStart(iv);
  markOperationalInterventionDirty(iv);
  saveData(true);cM();refreshOperationalInterventionViews();rStatsHeader(); // push immédiat : changement de statut partagé
  setTimeout(function(){oM(id);},80);
}

// ── Correction requérant ──
function canEditInterventionRequester(iv){
  return !!(iv&&['en-attente','selectionne','en-cours'].includes(iv.s))
    &&!isPilpReadOnlyForCurrentUser(iv)
    &&(hasRight('Interventions')||isAgres()||isChef()||isAdminModeActive());
}
function editRequerant(id){
  const iv=interventionById(id);if(!iv)return;
  if(!canEditInterventionRequester(iv)){showToast('Le requérant ne peut être corrigé que sur une intervention en attente, sélectionnée ou en cours.','warn');return;}
  document.getElementById('mt').textContent='Corriger le requ\u00e9rant';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  const initBanner=iv._reqInit
    ?'<div style="background:#FEF9C3;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:11px;color:#713F12;">'
      +'Informations initiales conserv\u00e9es : <strong>'+iv._reqInit+'</strong>'+(iv._telInit?' \u00b7 '+iv._telInit:'')+'</div>'
    :'';
  document.getElementById('mb').innerHTML=
    '<div>'+initBanner
    +'<div class="fg"><div class="fgl">Nom du requ\u00e9rant</div>'
    +'<input class="fi" type="text" id="edit-req" value="'+escHtml(iv.req||'')+'"/></div>'
    +'<div class="fg"><div class="fgl">T\u00e9l\u00e9phone</div>'
    +'<input class="fi" type="tel" id="edit-tel" value="'+escHtml(iv.tel||'')+'"/></div>'
    +'<div class="brow">'
    +'<button class="btn pr sm" onclick="saveRequerant(\''+id+'\')">&#x1F4BE; Enregistrer</button>'
    +'<button class="btn sm" onclick="cM()">Annuler</button></div></div>';
  document.getElementById('mo').style.display='flex';
}
function saveRequerant(id){
  const iv=interventionById(id);if(!iv)return;
  if(!canEditInterventionRequester(iv)){showToast('Cette intervention ne peut plus être modifiée.','warn');return;}
  const newReq=document.getElementById('edit-req').value.trim();
  const newTel=document.getElementById('edit-tel').value.trim();
  if(!newReq){showToast('Le nom du requérant est obligatoire.','warn');return;}
  const notes=[];
  if((iv.req||'')!==newReq)notes.push('Requérant : '+(iv.req||'—')+' → '+newReq);
  if((iv.tel||'')!==newTel)notes.push('Téléphone : '+(iv.tel||'—')+' → '+(newTel||'—'));
  if(!iv._reqInit){iv._reqInit=iv.req;iv._telInit=iv.tel||'';}
  iv.req=newReq;iv.tel=newTel;
  if(Array.isArray(iv.tels)){if(iv.tels.length)iv.tels[0]=newTel;else if(newTel)iv.tels=[newTel];}
  if(!Array.isArray(iv.tl))iv.tl=[];
  iv.tl.push({s:'modif',h:getH(N()),who:CU.l,note:notes.length?notes.join(' ; '):'Requérant corrigé'});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  markOperationalInterventionDirty(iv);
  saveData(true);cM();refreshOperationalInterventionViews(); // push immédiat : sinon la correction est écrasée au prochain pull
  setTimeout(function(){oM(id);},80);
}

// ────────────────── INTERVENTIONS PASSÉES AU MÊME LIEU ──────────────────
// Affiche les interventions déjà enregistrées à la MÊME ADRESSE EXACTE et du
// MÊME TYPE, pour savoir si on est déjà intervenu ici pour la même chose.
// Réservé aux administrateurs.
function showInterventionsLiees(id){
  if(!isAdminModeActive()){showToast('Consultation réservée aux administrateurs.','warn');return;}
  const iv=IVS.find(function(v){return v.id===id;})||PILP_IVS.find(function(v){return v.id===id;});
  if(!iv)return;
  const adrRef=normalizeInterventionAddressForMatch(iv.addr), natRef=nm(iv.n), communeRef=nm(iv.com);
  // Même adresse exacte ET même nature d'intervention (hors celle consultée).
  const toutes=[].concat(IVS||[],PILP_IVS||[]).filter(function(x){return x.id!==id;});
  const memeLieuType=toutes.filter(function(x){return adrRef&&sameInterventionAddress(x.addr,iv.addr)&&nm(x.com)===communeRef&&nm(x.n)===natRef;});
  const fmtLigne=function(x){
    const stLbl={'en-attente':'En attente','selectionne':'Sélectionné','en-cours':'En cours','terminee':'Terminée','avis-passage':'Avis de passage','annulee':'Annulée'}[x.s]||x.s;
    return '<div style="background:#fff;border:1px solid var(--brd);border-radius:8px;padding:8px 10px;margin-bottom:6px;cursor:pointer;" onclick="oM(\''+x.id+'\')">'
      +'<div style="font-weight:600;font-size:13px;">'+escHtml(x.n||'')+' <span style="font-size:10px;color:var(--t2);font-weight:400;">('+escHtml(stLbl)+')</span></div>'
      +'<div style="font-size:12px;color:var(--t2);">&#x1F4C5; '+escHtml((x.h||'').slice(0,10))+' &#x00B7; &#x1F4CD; '+escHtml(x.addr||'')+', '+escHtml(x.com||'')+'</div>'
      +(x.req?'<div style="font-size:11px;color:var(--t2);">Requérant : '+escHtml(x.req)+'</div>':'')
      +'</div>';
  };
  let html='<div>';
  if(!memeLieuType.length){
    html+='<div style="font-size:13px;color:var(--t2);padding:12px 0;">Aucune autre intervention du même type à cette adresse.</div>';
  } else {
    html+='<div style="font-size:12px;font-weight:700;color:#0369A1;margin:4px 0 8px;">&#x1F4CD; Même adresse et même type ('+memeLieuType.length+')</div>';
    html+=memeLieuType.map(fmtLigne).join('');
  }
  html+='<div class="brow" style="margin-top:10px;"><button class="btn sm" onclick="oM(\''+id+'\')">Retour</button></div></div>';
  document.getElementById('mt').textContent='Déjà intervenu ici ?';
  document.getElementById('mi').textContent=(iv.n||'')+' — '+(iv.addr||'')+', '+(iv.com||'');
  document.getElementById('mb').innerHTML=html;
  document.getElementById('mo').style.display='flex';
}

// ────────────────── COMPLÉMENT D'INFORMATION ──────────────────
// Permet d'ajouter un commentaire, des telephones et les disponibilites du
// requerant apres l'enregistrement initial de l'appel.
function readComplementPhones(){
  const seen=new Set();
  return Array.from(document.querySelectorAll('#compl-phone-list [data-compl-phone]')).map(function(input){return String(input.value||'').trim();}).filter(function(phone){if(!phone||seen.has(phone))return false;seen.add(phone);return true;});
}
function renderComplementPhones(phones){
  const box=document.getElementById('compl-phone-list');if(!box)return;
  const values=Array.isArray(phones)&&phones.length?phones:[''];
  box.innerHTML=values.map(function(phone,index){
    const action=index===0
      ?'<button type="button" class="appel-phone-add" onclick="addComplementPhone()" aria-label="Ajouter un numéro" title="Ajouter un numéro">+</button>'
      :'<button type="button" class="appel-phone-remove" onclick="removeComplementPhone('+index+')" aria-label="Supprimer ce numéro" title="Supprimer ce numéro">−</button>';
    return '<div class="appel-phone-row"><input class="fi" id="compl-phone-'+index+'" type="tel" data-compl-phone value="'+escHtml(phone)+'" placeholder="06 XX XX XX XX">'+action+'</div>';
  }).join('');
  registerMobileModalFields(box);
}
function addComplementPhone(){
  const values=Array.from(document.querySelectorAll('#compl-phone-list [data-compl-phone]')).map(function(input){return input.value||'';});
  values.push('');renderComplementPhones(values);
  const field=document.getElementById('compl-phone-'+(values.length-1));if(field)field.focus();
}
function removeComplementPhone(index){
  const values=Array.from(document.querySelectorAll('#compl-phone-list [data-compl-phone]')).map(function(input){return input.value||'';});
  values.splice(index,1);renderComplementPhones(values);
}
function complementAvailabilityPeriods(iv){
  const dispo=iv&&iv.reqDispo;
  if(dispo&&Array.isArray(dispo.periods)&&dispo.periods.length)return dispo.periods.map(function(period){return Object.assign({},period);});
  if(dispo&&Array.isArray(dispo.days)&&dispo.days.length)return dispo.days.map(function(day){return{state:dispo.state==='mixte'?'disponible':dispo.state,day:day,mode:dispo.mode||'journee',h1:dispo.h1||'',h2:dispo.h2||''};});
  return[{state:'',day:'',mode:'journee',h1:'',h2:''}];
}
function complementAvailabilityPeriodHTML(period,index){
  period=period||{};
  const selected=function(value,current){return value===current?' selected':'';};
  const action=index===0
    ?'<button type="button" class="appel-phone-add" onclick="addComplementAvailabilityPeriod()" aria-label="Ajouter une disponibilité" title="Ajouter une disponibilité">+</button>'
    :'<button type="button" class="appel-phone-remove" onclick="removeComplementAvailabilityPeriod('+index+')" aria-label="Supprimer cette disponibilité" title="Supprimer cette disponibilité">−</button>';
  return '<div class="appel-dispo-period" data-compl-dispo-period>'
    +'<div class="appel-dispo-period-grid"><div><div class="fgl">État</div><select class="fi" id="compl-dispo-state-'+index+'" data-compl-dispo-state onchange="toggleComplementAvailability(this)"><option value=""'+selected('',period.state||'')+'>Non précisé</option><option value="disponible"'+selected('disponible',period.state)+'>Disponible</option><option value="indisponible"'+selected('indisponible',period.state)+'>Indisponible</option></select></div>'
    +'<div><div class="fgl">Jour concerné</div><div class="appel-day-row"><input class="fi" id="compl-dispo-day-'+index+'" type="date" data-compl-dispo-day value="'+escHtml(period.day||'')+'">'+action+'</div></div></div>'
    +'<div class="appel-dispo-period-grid appel-dispo-time-grid"><div><div class="fgl">Précision horaire</div><select class="fi" id="compl-dispo-mode-'+index+'" data-compl-dispo-mode onchange="toggleComplementAvailability(this)"><option value="journee"'+selected('journee',period.mode||'journee')+'>Toute la journée</option><option value="avant"'+selected('avant',period.mode)+'>Avant une heure</option><option value="entre"'+selected('entre',period.mode)+'>Entre deux heures</option><option value="apres"'+selected('apres',period.mode)+'>Après une heure</option></select></div>'
    +'<div data-compl-dispo-hours><div class="fgl" data-compl-dispo-h1-label>Horaire</div><div class="appel-dispo-hours-row"><input class="fi" id="compl-dispo-h1-'+index+'" type="time" data-compl-dispo-h1 value="'+escHtml(period.h1||'')+'"><div data-compl-dispo-h2-wrap><input class="fi" id="compl-dispo-h2-'+index+'" type="time" data-compl-dispo-h2 value="'+escHtml(period.h2||'')+'" aria-label="Heure de fin"></div></div></div></div></div>';
}
function renderComplementAvailabilityPeriods(periods){
  const box=document.getElementById('compl-dispo-list');if(!box)return;
  const values=Array.isArray(periods)&&periods.length?periods:[{state:'',day:'',mode:'journee',h1:'',h2:''}];
  box.innerHTML=values.map(complementAvailabilityPeriodHTML).join('');
  box.querySelectorAll('[data-compl-dispo-period]').forEach(toggleComplementAvailability);
  registerMobileModalFields(box);
}
function readComplementAvailabilityPeriods(){
  return Array.from(document.querySelectorAll('#compl-dispo-list [data-compl-dispo-period]')).map(function(row){return{
    state:row.querySelector('[data-compl-dispo-state]')?.value||'',day:row.querySelector('[data-compl-dispo-day]')?.value||'',mode:row.querySelector('[data-compl-dispo-mode]')?.value||'journee',
    h1:row.querySelector('[data-compl-dispo-h1]')?.value||'',h2:row.querySelector('[data-compl-dispo-h2]')?.value||''
  };});
}
function addComplementAvailabilityPeriod(){
  const periods=readComplementAvailabilityPeriods();periods.push({state:'',day:'',mode:'journee',h1:'',h2:''});renderComplementAvailabilityPeriods(periods);
  const field=document.getElementById('compl-dispo-state-'+(periods.length-1));if(field)field.focus();
}
function removeComplementAvailabilityPeriod(index){const periods=readComplementAvailabilityPeriods();periods.splice(index,1);renderComplementAvailabilityPeriods(periods);}
function toggleComplementAvailability(source){
  const row=source&&source.closest?source.closest('[data-compl-dispo-period]'):source;if(!row)return;
  const state=row.querySelector('[data-compl-dispo-state]')?.value||'',mode=row.querySelector('[data-compl-dispo-mode]')?.value||'journee';
  const modeSelect=row.querySelector('[data-compl-dispo-mode]'),hours=row.querySelector('[data-compl-dispo-hours]'),second=row.querySelector('[data-compl-dispo-h2-wrap]'),label=row.querySelector('[data-compl-dispo-h1-label]'),hoursRow=row.querySelector('.appel-dispo-hours-row');
  if(modeSelect)modeSelect.disabled=!state;
  if(hours)hours.style.display=state&&['avant','entre','apres'].includes(mode)?'block':'none';
  if(second)second.style.display=mode==='entre'?'':'none';
  if(hoursRow)hoursRow.classList.toggle('single',mode!=='entre');
  if(label)label.textContent=mode==='avant'?'Avant':mode==='apres'?'Après':'À partir de';
}
function validateComplementAvailability(periods){
  const started=periods.filter(function(period){return period.state||period.day||period.h1||period.h2;});
  for(let index=0;index<started.length;index++){
    const period=started[index],prefix=started.length>1?'Disponibilité '+(index+1)+' : ':'';
    if(!period.state)return prefix+'précisez si le requérant est disponible ou indisponible.';
    if(!period.day)return prefix+'renseignez le jour concerné.';
    if(['avant','entre','apres'].includes(period.mode)&&!period.h1)return prefix+"renseignez l'horaire.";
    if(period.mode==='entre'&&!period.h2)return prefix+"renseignez l'heure de fin.";
    if(period.mode==='entre'&&period.h2<=period.h1)return prefix+"l'heure de fin doit être après l'heure de début.";
  }
  return'';
}
function reqAvailabilityFromPeriods(periods){
  const filled=periods.filter(function(period){return period.state&&period.day;});if(!filled.length)return null;
  const states=Array.from(new Set(filled.map(function(period){return period.state;}))),first=filled[0];
  return{state:states.length===1?states[0]:'mixte',days:filled.map(function(period){return period.day;}),mode:first.mode,h1:first.h1,h2:first.h2,periods:filled,label:filled.map(reqAvailabilityPeriodLabel).join(' ; ')};
}
function showComplementModal(id){
  const iv=interventionById(id);if(!iv)return;
  if(!(hasRight('Interventions')||isAgres()||isChef()||isAdminModeActive())){showToast('Action réservée aux personnes ayant le droit Interventions.','warn');return;}
  const gps=interventionGpsCoordinates(iv)||[];
  document.getElementById('mt').textContent='Complément d\u2019information';
  document.getElementById('mi').textContent=iv.n+' — '+(iv.com||'');
  document.getElementById('mb').innerHTML=
    '<div>'
    +'<div style="font-size:12px;color:var(--t2);margin-bottom:10px;">Mettez à jour les informations transmises après l\u2019enregistrement de l\u2019appel. Les changements seront horodatés.</div>'
    +'<div class="fg"><div class="fgl">Téléphone(s)</div><div id="compl-phone-list"></div></div>'
    +(isPilpIntervention(iv)?'<div class="fg"><div class="fgl">Autres requérants PILP</div><div id="compl-extra-req"></div><button type="button" class="btn sm" onclick="addAdditionalRequesterField(\'compl-extra-req\')">+ Ajouter un requérant</button></div>':'')
    +'<div class="fg"><div class="fgl">Disponibilité du requérant <span style="font-size:10px;color:var(--t2);">(optionnel)</span></div><div id="compl-dispo-list"></div><button type="button" class="btn sm" onclick="renderComplementAvailabilityPeriods([])">Effacer toutes les disponibilités / indisponibilités</button></div>'
    +'<div class="fg"><div class="fgl">Coordonnées GPS <span style="font-size:10px;color:var(--t2);">(optionnel, point précis pour Maps)</span></div><div class="appel-requerant-grid"><input class="fi" id="compl-lat" type="text" inputmode="decimal" value="'+escHtml(gps[0]??'')+'" placeholder="Latitude" aria-label="Latitude GPS"><input class="fi" id="compl-lon" type="text" inputmode="decimal" value="'+escHtml(gps[1]??'')+'" placeholder="Longitude" aria-label="Longitude GPS"></div></div>'
    +'<label class="appel-erp" style="margin-bottom:10px;"><input type="checkbox" id="compl-erp"'+((iv._erp||iv._urgence&&!iv._prioritaire)?' checked':'')+'><span><strong>Établissement recevant du public (ERP)</strong><br><span style="font-size:11px;color:var(--t2);">L\u2019intervention sera signalée comme prioritaire dans les listes et sur sa fiche.</span></span></label>'
    +'<div class="fg"><div class="fgl">Information complémentaire <span style="font-size:10px;color:var(--t2);">(optionnel)</span></div>'
    +'<textarea class="fi" id="compl-info-val" rows="4" placeholder="ex. Le requérant signale que le nid est en hauteur, prévoir une échelle."></textarea></div>'
    +'<div id="compl-info-err" style="font-size:12px;color:#E24B4A;display:none;margin-bottom:8px;"></div>'
    +'<div class="brow">'
    +'<button class="btn pr sm" onclick="saveComplementInfo(\''+id+'\')">&#x1F4BE; Enregistrer les informations</button>'
    +'<button class="btn sm" onclick="deactivateMobileModalField();oM(\''+id+'\')">Retour</button></div></div>';
  renderComplementPhones(getInterventionPhones(iv));
  if(isPilpIntervention(iv))renderAdditionalRequesterFields('compl-extra-req',iv._additionalRequesters||[]);
  renderComplementAvailabilityPeriods(complementAvailabilityPeriods(iv));
  openModalAtTop('compl-info-val');
  activateMobileModalField('compl-info-val');
  registerMobileModalFields(document.getElementById('mb'));
}
function saveComplementInfo(id){
  const iv=interventionById(id);if(!iv)return;
  const txt=(document.getElementById('compl-info-val').value||'').trim();
  const err=document.getElementById('compl-info-err');
  const phones=readComplementPhones();
  if(!phones.length){err.style.display='block';err.textContent='Conservez au moins un numéro de téléphone.';return;}
  const gps=readInterventionGpsFields(document.getElementById('compl-lat')?.value,document.getElementById('compl-lon')?.value);
  if(!gps.valid){err.style.display='block';err.textContent='Coordonnées GPS invalides : renseignez latitude et longitude, ou laissez les deux champs vides.';return;}
  const periods=readComplementAvailabilityPeriods(),availabilityError=validateComplementAvailability(periods);
  if(availabilityError){err.style.display='block';err.textContent=availabilityError;return;}
  const reqDispo=reqAvailabilityFromPeriods(periods),oldPhones=getInterventionPhones(iv),oldLabel=iv.reqDispo&&iv.reqDispo.label||'',newLabel=reqDispo&&reqDispo.label||'';
  const erp=!!document.getElementById('compl-erp')?.checked,oldErp=!!(iv._erp||iv._urgence&&!iv._prioritaire);
  const additional=isPilpIntervention(iv)?readAdditionalRequesterFields('compl-extra-req'):(iv._additionalRequesters||[]);
  const phonesChanged=JSON.stringify(oldPhones)!==JSON.stringify(phones),availabilityChanged=oldLabel!==newLabel,erpChanged=oldErp!==erp;
  const requestersChanged=JSON.stringify(iv._additionalRequesters||[])!==JSON.stringify(additional),gpsChanged=JSON.stringify(interventionGpsCoordinates(iv))!==JSON.stringify(gps.coordinates);
  if(!txt&&!phonesChanged&&!availabilityChanged&&!erpChanged&&!requestersChanged&&!gpsChanged){err.style.display='block';err.textContent='Aucune nouvelle information à enregistrer.';return;}
  const notes=[];
  if(txt)notes.push(txt);
  if(phonesChanged)notes.push('Téléphone(s) mis à jour : '+phones.join(' · '));
  if(availabilityChanged)notes.push(reqDispo?'Disponibilité du requérant : '+reqDispo.label:'Disponibilité du requérant supprimée');
  if(requestersChanged)notes.push('Autres requérants : '+(additional.join(' · ')||'aucun'));
  if(gpsChanged)notes.push(gps.coordinates?'Position GPS mise à jour : '+gps.coordinates.join(', '):'Position GPS supprimée');
  if(erpChanged)notes.push(erp?'Intervention signalée comme prioritaire — ERP':'Signalement ERP retiré');
  iv.tel=phones[0]||'';iv.tels=phones;iv.reqDispo=reqDispo;iv._additionalRequesters=additional;iv._gpsCoordinates=gps.coordinates;iv._erp=erp;iv._urgence=erp||!!iv._prioritaire;
  if(!iv._appelDetails||typeof iv._appelDetails!=='object')iv._appelDetails={};
  if(reqDispo)iv._appelDetails['Disponibilité du requérant']=reqDispo.label;else delete iv._appelDetails['Disponibilité du requérant'];
  if(erp)iv._appelDetails['Établissement recevant du public']='Oui — prioritaire';else delete iv._appelDetails['Établissement recevant du public'];
  if(!Array.isArray(iv.tl))iv.tl=[];
  iv.tl.push({s:'info-compl',h:getH(N()),who:CU.l,note:notes.join(' ; ')});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  markOperationalInterventionDirty(iv);
  saveData(true);
  cM();refreshOperationalInterventionViews();
  setTimeout(function(){oM(id);},80);
}

// ────────────────── RELÈVE DE PERSONNEL ──────────────────
function showReleveModal(id){
  const iv=interventionById(id);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La relève'))return;
  const heure=getHHMM(N());
  // Équipage actuel (dernier équipage actif)
  const releves=(iv._releves||[]).filter(function(releve){return releve&&!releve.isRenfort&&!releve.isRenfortInterne;});
  const equipActuel=releves.length?releves[releves.length-1].nouvelEquipage:(iv._equipage1||[]);

  document.getElementById('mt').textContent='Relève de personnel';
  document.getElementById('mi').textContent=iv.n+' — '+iv.com;

  // Construire les sélecteurs par rôle pour les remplaçants
  function agentOpts(excludeLogins){
    return '<option value="">\u2014 Inchangé \u2014</option>'
      +sortByGradeThenName(USERS.filter(function(u){
        return !excludeLogins.includes(u.l)&&!findActivePersonnelConflict(u.l,id);
      })).map(function(u){
        const eq=getEquipeOfUser(u.l);
        return '<option value="'+u.l+'">'+fullName(u)+' ('+gradeAbbr(u.grade)+(eq?', '+eq.nom:'')+')' +'</option>';
      }).join('');
  }

  const currentLogins=equipActuel.map(e=>e.login);
  const rolesHtml=equipActuel.map(function(e,i){
    const u=USERS.find(x=>x.l===e.login);
    const uName=u?fullName(u):e.login;
    return '<div style="margin-bottom:10px;background:var(--bg);border-radius:8px;padding:8px 10px;">'
      +'<div style="font-size:11px;font-weight:600;color:var(--t2);margin-bottom:4px;">'+e.role+'</div>'
      +'<div style="font-size:12px;margin-bottom:4px;">Actuel : <strong>'+uName+'</strong></div>'
      +'<select class="fi" id="releve-role-'+i+'" style="font-size:12px;">'
      +agentOpts(currentLogins.filter((_,j)=>j!==i))
      +'</select></div>';
  }).join('');

  document.getElementById('mb').innerHTML=
    '<div>'
    +'<div style="background:#DBEAFE;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:12px;color:#1D4ED8;">'
    +'&#x1F504; Heure de relève enregistrée automatiquement : <strong>'+heure+'</strong></div>'
    +'<div style="font-size:12px;font-weight:600;margin-bottom:8px;">Sélectionner les remplaçants :</div>'
    +rolesHtml
    +'<div class="brow" style="margin-top:10px;">'
    +'<button class="btn sm" style="background:#0369A1;color:#fff;" onclick="validerReleve(\''+id+'\')">&#x1F504; Valider la relève</button>'
    +'<button class="btn sm" onclick="oM(\''+id+'\')" >Retour</button>'
    +'</div></div>';
  document.getElementById('mo').style.display='flex';
}

function validerReleve(id){
  const iv=interventionById(id);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La relève'))return;
  const heure=getHHMM(N());
  const releves=(iv._releves||[]).filter(function(releve){return releve&&!releve.isRenfort&&!releve.isRenfortInterne;});
  const equipActuel=releves.length?releves[releves.length-1].nouvelEquipage:(iv._equipage1||[]);

  const ancienEquipage=[];
  const nouvelEquipage=[];
  let hasChange=false;

  equipActuel.forEach(function(e,i){
    const sel=document.getElementById('releve-role-'+i);
    const newLogin=sel?sel.value:'';
    if(newLogin&&newLogin!==e.login){
      // Ce rôle est remplacé
      ancienEquipage.push({role:e.role,login:e.login,hDepart:heure,hRetour:null});
      nouvelEquipage.push({role:e.role,login:newLogin,hDebut:heure});
      hasChange=true;
    } else {
      // Inchangé — reste dans le nouvel équipage
      nouvelEquipage.push({role:e.role,login:e.login,hDebut:e.hDebut||iv._hDebut});
    }
  });

  if(!hasChange){showToast('Aucun remplacement sélectionné.','warn');return;}

  const newLogins=nouvelEquipage.map(function(member){return member.login;}).filter(Boolean);
  const duplicateLogin=newLogins.find(function(login,index){return newLogins.indexOf(login)!==index;});
  if(duplicateLogin){
    showToast('Le même agent ne peut pas occuper plusieurs places dans le véhicule.','warn');
    return;
  }
  for(const login of newLogins){
    const conflict=findActivePersonnelConflict(login,id);
    if(conflict){showOperationalConflict('personnel',login,conflict);return;}
  }
  const joiningLogins=nouvelEquipage.filter(function(member){return !equipActuel.some(function(old){return old.login===member.login;});}).map(function(member){return member.login;});
  const reliefStart=personnelOperationalStartMillis(heure);
  const scheduleConflict=findPersonnelScheduleConflict(joiningLogins,reliefStart,reliefStart+60000);
  if(scheduleConflict)showPersonnelScheduleConflict(scheduleConflict);

  if(!iv._releves)iv._releves=[];
  iv._releves.push({hReleve:heure,ancienEquipage,nouvelEquipage});
  iv.tl.push({s:'releve',h:getH(N()),who:CU.l,
    note:'Relève : '+ancienEquipage.map(function(e){
      const ua=USERS.find(x=>x.l===e.login);
      const nb=nouvelEquipage.find(x=>x.role===e.role&&x.login!==e.login);
      const un=nb?USERS.find(x=>x.l===nb.login):null;
      return e.role+' : '+(ua?fullName(ua):e.login)+' → '+(un?fullName(un):nb?nb.login:'?');
    }).join(', ')});
  if(scheduleConflict)recordPersonnelScheduleAlert(iv,scheduleConflict);

  saveData();cM();
  setTimeout(function(){oM(id);},80);
  showToast('Relève enregistrée à '+heure,'success');
}

function confirmerRetour(ivId,releveIdx,login){
  const iv=interventionById(ivId);if(!iv||!iv._releves)return;
  const releve=iv._releves[releveIdx];if(!releve)return;
  const heure=getHHMM(N());
  // Enregistrer le retour pour TOUS les membres sans hRetour de cette relève
  const enAttente=releve.ancienEquipage.filter(e=>!e.hRetour);
  enAttente.forEach(function(membre){membre.hRetour=heure;});
  const noms=enAttente.map(function(e){const u=USERS.find(x=>x.l===e.login);return u?fullName(u):e.login;}).join(', ');
  iv.tl.push({s:'releve',h:getH(N()),who:CU.l,
    note:'Retour caserne : '+noms+' à '+heure});
  saveData();
  setTimeout(function(){oM(ivId);},80);
  showToast('Retour caserne enregistré à '+heure+' pour '+enAttente.length+' personne'+(enAttente.length>1?'s':''),'success');
}

// ────────────────── DEMANDE DE RENFORT UT ──────────────────
function showRenfortInterneModal(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande de renfort interne'))return;
  document.getElementById('mt').textContent='Demande de renfort interne';
  document.getElementById('mi').textContent=iv.n+' \u2014 '+iv.com;
  document.getElementById('mb').innerHTML=
    '<div>'
    +'<div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12px;color:#047857;">Une seconde ligne <strong>Renfort interne</strong> va être créée dans la liste des interventions. Un autre chef d’agrès pourra la sélectionner, choisir son véhicule et son équipage, puis établir son propre rapport de renfort.</div>'
    +'<div class="fg"><div class="fgl">Précision pour le renfort <span style="font-size:10px;color:var(--t2);font-weight:400;">(optionnel)</span></div><textarea class="fi" id="renfort-int-note" rows="3" placeholder="Ex. besoin d’un deuxième véhicule et de son équipage"></textarea></div>'
    +'<div class="brow" style="margin-top:10px;">'
    +'<button class="btn sm" style="background:#047857;color:#fff;" onclick="confirmerRenfortInterne(\''+ivId+'\')">🚒 Créer la mission de renfort</button>'
    +'<button class="btn sm" onclick="oM(\''+ivId+'\')" >Retour</button>'
    +'</div></div>';
  document.getElementById('mo').style.display='flex';
}

function confirmerRenfortInterne(ivId){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande de renfort interne'))return;
  const h=getH(N()),heure=getHHMM(N());
  const note=((document.getElementById('renfort-int-note')||{}).value||'').trim();
  const childId=iv.id+'-RI-'+Date.now();
  const sourceNumber=interventionDisplayCallNumber(iv);
  const renfort={
    id:childId,_numApl:iv._numApl||sourceNumber,_appelCopie:true,
    n:iv.n,addr:iv.addr||'',adr:iv.adr||'',addrComp:iv.addrComp||'',com:iv.com||'',
    h:h,op:CU.l,s:'en-attente',det:note||iv.det||'',req:iv.req||'',tel:iv.tel||'',tels:Array.isArray(iv.tels)?iv.tels.slice():[],
    agr:null,eng:null,rappels:0,avisIds:[],
    _isRenfort:true,_isRenfortInterneMission:true,_ivSourceId:iv.id,
    _sourceInterventionNumber:sourceNumber,_caserneSource:CURRENT_CASERNE_ID,
    _caserneSourceNom:(CC()&&CC().nom)||'',_renfortInterneId:childId,
    tl:[{s:'en-attente',h:h,who:CU.l,note:'Demande de renfort interne pour '+sourceNumber+(note?' — '+note:'')}]
  };
  IVS.unshift(renfort);
  if(!Array.isArray(iv._renfortsInternes))iv._renfortsInternes=[];
  iv._renfortsInternes.push({id:childId,missionLiee:true,ivRenfortId:childId,hDemande:heure,statut:'en-attente',note:note});
  if(!iv.tl)iv.tl=[];
  iv.tl.push({s:'renfort-interne',h:h,who:CU.l,note:'Mission de renfort interne créée : '+childId+(note?' — '+note:'')});
  if(CD())CD().ivs=IVS;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);cM();
  rI();
  showToast('Mission de renfort interne créée dans la liste des interventions.','success');
}

function syncInternalReinforcementSource(child){
  if(!child||child._isRenfortInterneMission!==true||!child._ivSourceId)return;
  const source=IVS.find(function(item){return item&&item.id===child._ivSourceId;});
  if(!source)return;
  if(!Array.isArray(source._renfortsInternes))source._renfortsInternes=[];
  let link=source._renfortsInternes.find(function(item){return item&&(item.ivRenfortId===child.id||item.id===child._renfortInterneId);});
  if(!link){link={id:child._renfortInterneId||child.id,missionLiee:true,ivRenfortId:child.id};source._renfortsInternes.push(link);}
  link.statut=child.s;link.chefAgres=child.agr||'';link.engin=child._engin1||child.eng||'';
  link.equipage=Array.isArray(child._equipage1)?child._equipage1.map(function(member){return Object.assign({},member);}):[];
  link.hDebut=child._hDebut||'';link.hFin=child._hFin||'';
}

function showRenfortModal(ivId,forcePersonnel){
  if(!requireSecureCrossStationWorkflow())return;
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande de renfort'))return;
  if(forcePersonnel===undefined)forcePersonnel=false;
  const autresCasernes=CASERNES.filter(function(c){return c.id!==CURRENT_CASERNE_ID;});
  if(!autresCasernes.length){showToast('Aucune autre caserne disponible.','warn');return;}

  const caseCheckboxes=autresCasernes.map(function(c){
    return '<label style="display:flex;align-items:center;gap:8px;padding:6px;border:1px solid var(--brd);border-radius:8px;cursor:pointer;margin-bottom:4px;">'
      +'<input type="checkbox" class="renfort-cas-chk" value="'+c.id+'" style="accent-color:#7C3AED;width:16px;height:16px;"/>'
      +'<span style="font-size:12px;font-weight:500;">'+c.nom+'</span>'
      +'</label>';
  }).join('');

  document.getElementById('mt').textContent='Demande de Renfort UT';
  document.getElementById('mi').textContent=iv.n+' \u2014 '+iv.com;
  document.getElementById('mb').innerHTML=
    '<div>'
    +(forcePersonnel
      ?'<div style="background:#F5F3FF;border:1px solid #DDD6FE;border-radius:10px;padding:10px;margin-bottom:14px;font-size:12px;color:#5B21B6;">&#x1F465; <strong>Renfort personnel</strong> \u2014 Personnel uniquement.<div style="font-size:10px;color:var(--t2);margin-top:2px;">Le renfort complet (camion + \u00e9quipage) est r\u00e9serv\u00e9 au chef d\u2019agr\u00e8s.</div><input type="hidden" name="renfort-type" value="personnel"/></div>'
      :'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;">'
    +'<label style="display:flex;align-items:center;gap:8px;padding:10px;border:2px solid #7C3AED;border-radius:10px;cursor:pointer;background:#F5F3FF;" id="lbl-renfort-complet">'
    +'<input type="radio" name="renfort-type" value="complet" style="accent-color:#7C3AED;" onchange="updateRenfortType()" checked/>'
    +'<span><div style="font-size:12px;font-weight:600;color:#7C3AED;">&#x1F692; Renfort complet</div><div style="font-size:10px;color:var(--t2);">Camion + \u00e9quipage</div></span>'
    +'</label>'
    +'<label style="display:flex;align-items:center;gap:8px;padding:10px;border:1px solid var(--brd);border-radius:10px;cursor:pointer;" id="lbl-renfort-personnel">'
    +'<input type="radio" name="renfort-type" value="personnel" style="accent-color:#7C3AED;" onchange="updateRenfortType()"/>'
    +'<span><div style="font-size:12px;font-weight:600;color:var(--t);">&#x1F465; Renfort personnel</div><div style="font-size:10px;color:var(--t2);">Personnel uniquement</div></span>'
    +'</label>'
    +'</div>')
    +'<div style="font-size:12px;font-weight:600;margin-bottom:8px;">Caserne(s) destinataire(s) :</div>'
    +'<div id="renfort-cas-list">'+caseCheckboxes+'</div>'
    +'<div id="renfort-note-block" style="margin-top:10px;">'
    +'<div class="fgl">Message / précision <span style="font-size:10px;color:var(--t2);font-weight:400;">(optionnel)</span></div>'
    +'<textarea class="fi" id="renfort-note" rows="2" placeholder="Ex: besoin d\u2019un conducteur, demande urgente..." style="resize:vertical;"></textarea>'
    +'</div>'
    +'<div class="brow" style="margin-top:12px;">'
    +'<button class="btn sm" style="background:#7C3AED;color:#fff;" onclick="envoyerRenfort(\''+ivId+'\')">&#x1F4E2; Envoyer la demande</button>'
    +'<button class="btn sm" onclick="oM(\''+ivId+'\')" >Retour</button>'
    +'</div></div>';
  document.getElementById('mo').style.display='flex';
}

function updateRenfortType(){
  const type=document.querySelector('input[name="renfort-type"]:checked')?.value;
  const lblC=document.getElementById('lbl-renfort-complet');
  const lblP=document.getElementById('lbl-renfort-personnel');
  if(lblC)lblC.style.borderColor=type==='complet'?'#7C3AED':'var(--brd)';
  if(lblC)lblC.style.background=type==='complet'?'#F5F3FF':'';
  if(lblP)lblP.style.borderColor=type==='personnel'?'#7C3AED':'var(--brd)';
  if(lblP)lblP.style.background=type==='personnel'?'#F5F3FF':'';
}

function envoyerRenfort(ivId){
  if(!requireSecureCrossStationWorkflow())return;
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La demande de renfort'))return;
  const checkedType=document.querySelector('input[name="renfort-type"]:checked')?.value;
  const hiddenType=document.querySelector('input[type="hidden"][name="renfort-type"]')?.value;
  const type=checkedType||hiddenType||'complet';
  const note=document.getElementById('renfort-note')?.value.trim()||'';
  const destinataires=Array.from(document.querySelectorAll('.renfort-cas-chk:checked')).map(function(c){return c.value;});
  if(!destinataires.length){showToast('S\u00e9lectionne au moins une caserne.','warn');return;}
  const heure=getHHMM(N());
  const caserneSource=CC();
  const renfortId='renfort_'+Date.now();
  const renfort={
    id:renfortId,
    ivId:ivId,
    ivNature:iv.n,
    ivCommune:iv.com,
    ivAdresse:iv.adr||'',
    type:type,
    hDemande:heure,
    hDebut:null,
    hFin:null,
    caserneSource:CURRENT_CASERNE_ID,
    caserneSourceNom:caserneSource?caserneSource.nom:'',
    note:note,
    statut:'en-attente', // en-attente | accepte | en-cours | termine | refuse
    equipageRendort:null,
  };
  // Envoyer à chaque caserne destinataire
  const _renfortRecords=[];
  destinataires.forEach(function(cid){
    if(!CASERNE_DATA[cid])initCaserneData(cid);
    if(!CASERNE_DATA[cid].renforts)CASERNE_DATA[cid].renforts=[];
    const renfortDest={...renfort,caserneDest:cid};
    CASERNE_DATA[cid].renforts.push(renfortDest);
    // En mode records : préparer l'enregistrement à pousser vers la caserne destinataire
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcId==='function'){
      _renfortRecords.push({id:_rcId(cid,'renfort',renfortDest.id),caserne:cid,type:'renfort',data:renfortDest,deleted:false});
    }
  });
  // Pousser explicitement ces demandes vers Supabase (sinon elles ne partent pas,
  // car la synchro ne pousse normalement que la caserne active de l'émetteur)
  if(_renfortRecords.length&&typeof _rcPushRecords==='function'){_rcPushRecords(_renfortRecords);}
  // Garder trace dans l'intervention
  if(!iv._renforts)iv._renforts=[];
  iv._renforts.push({id:renfortId,type,destinataires,hDemande:heure,note,statut:'en-attente'});
  iv.tl.push({s:'renfort',h:getH(N()),who:CU.l,
    note:'Demande de renfort '+( type==='complet'?'complet (camion+\u00e9quipage)':'personnel')
      +' vers : '+destinataires.map(function(cid){const c=CASERNES.find(x=>x.id===cid);return c?c.nom:cid;}).join(', ')});
  saveData();cM();
  setTimeout(function(){oM(ivId);},80);
  showToast('Demande de renfort envoy\u00e9e \u00e0 '+destinataires.length+' caserne(s)','success');
}

// Accepter / refuser un renfort (caserne destinataire)
// Supprime uniquement les branches d'une demande auxquelles la caserne
// destinataire n'a pas encore répondu lorsque l'intervention source se termine.
function nettoyerDemandesRenfortSansReponse(iv,caserneSourceId){
  const result={changed:false,deletions:[],casernes:[]};
  if(!iv||!Array.isArray(iv._renforts)||!iv._renforts.length)return result;
  const keptRequests=[];
  const casernesSupprimees=new Set();
  iv._renforts.forEach(function(request){
    if(!request||!request.id){result.changed=true;return;}
    const destinations=Array.isArray(request.destinataires)?request.destinataires.slice():[];
    const keptDestinations=[];
    destinations.forEach(function(cid){
      const destData=CASERNE_DATA[cid];
      const destList=destData&&Array.isArray(destData.renforts)?destData.renforts:null;
      const index=destList?destList.findIndex(function(item){
        return item&&item.id===request.id&&(!item.ivId||item.ivId===iv.id)&&(!item.caserneSource||item.caserneSource===caserneSourceId);
      }):-1;
      const destination=index>=0?destList[index]:null;
      if(!destination||destination.statut==='en-attente'){
        if(index>=0)destList.splice(index,1);
        result.changed=true;
        result.deletions.push({caserneId:cid,id:request.id});
        casernesSupprimees.add(cid);
      }else keptDestinations.push(cid);
    });
    if(keptDestinations.length){
      if(keptDestinations.length!==destinations.length){request.destinataires=keptDestinations;result.changed=true;}
      keptRequests.push(request);
    }else result.changed=true;
  });
  if(keptRequests.length!==iv._renforts.length||result.changed)iv._renforts=keptRequests;
  result.casernes=Array.from(casernesSupprimees);
  if(result.casernes.length){
    if(!Array.isArray(iv.tl))iv.tl=[];
    const labels=result.casernes.map(function(cid){const cas=CASERNES.find(function(item){return item.id===cid;});return cas?cas.nom:cid;});
    iv.tl.push({s:'renfort',h:getH(N()),who:CU?CU.l:'',note:'Demande de renfort supprimée automatiquement à la clôture — aucune réponse de '+labels.join(', ')});
  }
  return result;
}
function supprimerDemandesRenfortSansReponse(iv,caserneSourceId){
  const result=nettoyerDemandesRenfortSansReponse(iv,caserneSourceId);
  if(!result.deletions.length)return result;
  if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcMarkDeleted==='function'){
    const grouped={};
    result.deletions.forEach(function(item){if(!grouped[item.caserneId])grouped[item.caserneId]=[];grouped[item.caserneId].push(item.id);});
    Object.keys(grouped).forEach(function(cid){_rcMarkDeleted(cid,'renfort',Array.from(new Set(grouped[cid])));});
  }
  return result;
}

function repondreRenfort(cid,renfortId,reponse){
  if(!requireSecureCrossStationWorkflow())return;
  const d=CASERNE_DATA[cid];if(!d)return;
  const r=d.renforts.find(function(x){return x.id===renfortId;});if(!r)return;
  r.statut=reponse;
  r.hReponse=getHHMM(N());
  r.reponduPar=CU?CU.l:'';
  // Mettre à jour le statut dans l'intervention source
  const dSource=CASERNE_DATA[r.caserneSource];
  if(dSource){
    const ivSrc=(dSource.ivs||[]).find(function(iv){return iv.id===r.ivId;});
    if(ivSrc&&ivSrc._renforts){
      const rSrc=ivSrc._renforts.find(function(x){return x.id===renfortId;});
      if(rSrc){
        rSrc.statut=reponse;
        const cas=CASERNES.find(function(c){return c.id===cid;});
        if(!ivSrc.tl)ivSrc.tl=[];
        ivSrc.tl.push({s:'renfort',h:getH(N()),who:CU?CU.l:'',
          note:'Renfort '+(reponse==='accepte'?'accept\u00e9':'refus\u00e9')+' par '+(cas?cas.nom:cid)});
      }
    }
  }
  saveData(true); // push immédiat : réponse renfort partagée entre casernes
  rI();
  showToast('Renfort '+(reponse==='accepte'?'accept\u00e9 \u2014 l\u00e9quipage va d\u00e9partir':'refus\u00e9'),'success');
  // Si accepté, ouvrir la modale d'équipage renfort
  if(reponse==='accepte')setTimeout(function(){showRenfortEquipageModal(cid,renfortId);},200);
}

function showRenfortEquipageModal(cid,renfortId){
  if(!requireSecureCrossStationWorkflow())return;
  const r=CASERNE_DATA[cid]?.renforts?.find(function(x){return x.id===renfortId;});if(!r)return;
  if(r.statut==='en-cours'||r.statut==='termine'){
    showToast('Ce renfort a déjà été composé et enregistré.','warn');return;
  }
  const heure=getHHMM(N());
  r.hDebut=heure;
  // Construire sélecteurs selon le type
  const isComplet=r.type==='complet';
  const ivSrc=renfortSourceIntervention(r);
  const enginOpts=[''].concat(availableCaserneVehicleNames('')).map(function(e){
    if(!e)return '<option value="">\u2014 Sélectionner un véhicule \u2014</option>';
    const usedHere=renfortSourceHasVehicle(ivSrc,cid,e);
    const conflict=findActiveVehicleConflict(e,null);
    return '<option value="'+escHtml(e)+'"'+((usedHere||conflict)?' disabled':'')+'>'+escHtml(e)+(usedHere?' \u2014 déjà ajouté à ce renfort':conflict?' \u2014 déjà engagé':'')+'</option>';
  }).join('');
  const enginBlock=isComplet?'<div class="fg"><div class="fgl">Engin engag\u00e9</div><select class="fi" id="renfort-engin">'+enginOpts+'</select></div>':'';

  document.getElementById('mt').textContent='Composition de l\u2019\u00e9quipage de renfort';
  document.getElementById('mi').textContent=r.ivNature+' \u2014 '+r.ivCommune+' ('+(isComplet?'Renfort complet':'Renfort personnel')+')';
  document.getElementById('mb').innerHTML=
    '<div>'
    +'<div style="background:#EDE9FE;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:12px;color:#5B21B6;">'
    +'Caserne demandeuse : <strong>'+r.caserneSourceNom+'</strong> \u2014 D\u00e9part : <strong>'+heure+'</strong></div>'
    +enginBlock
    +'<div style="font-size:12px;font-weight:600;margin-bottom:8px;">\u00c9quipage :</div>'
    +'<div id="renfort-equip-rows">'
    +buildRenfortEquipRow(0,null,'Chef d\u2019agr\u00e8s',r)
    +buildRenfortEquipRow(1,null,'Conducteur',r)
    +(isComplet?buildRenfortEquipRow(2,null,'\u00c9quipier',r):'')
    +'</div>'
    +'<div class="brow" style="margin-top:10px;">'
    +(canUseOperationalStartInterface()?'<button class="btn sm" style="background:#7C3AED;color:#fff;" onclick="confirmerRenfortEquipage(\''+cid+'\',\''+renfortId+'\')">&#x1F692; Confirmer le d\u00e9part</button>':'<button class="btn sm" disabled style="opacity:.65;">📱 Départ : mobile/tablette</button>')
    +'<button class="btn sm" onclick="cM()">Retour</button>'
    +'</div></div>';
  document.getElementById('mo').style.display='flex';
  setTimeout(refreshRenfortEquipageSelects,0);
}

function renfortSourceIntervention(r){
  const dSrc=r&&CASERNE_DATA[r.caserneSource];
  return dSrc?(dSrc.ivs||[]).find(function(iv){return iv.id===r.ivId;}):null;
}
function renfortSourceHasVehicle(ivSrc,cid,engin){
  const key=nm(engin);if(!ivSrc||!key)return false;
  return (ivSrc._releves||[]).some(function(releve){
    return releve&&releve.isRenfort&&!releve.isRenfortInterne&&releve.caserneRenfort===cid&&nm(releve.enginRenfort)===key;
  });
}
function renfortUnavailablePersonnel(r){
  const unavailable=new Set();
  const ivSrc=renfortSourceIntervention(r);
  interventionActivePersonnelLogins(ivSrc).forEach(function(login){unavailable.add(login);});
  getActiveOperationalInterventions(null).forEach(function(iv){
    interventionActivePersonnelLogins(iv).forEach(function(login){unavailable.add(login);});
  });
  return unavailable;
}
function refreshRenfortEquipageSelects(){
  const selects=Array.from(document.querySelectorAll('select[id^="renfort-eq-"]'));
  const selected=selects.map(function(sel){return sel.value;}).filter(Boolean);
  selects.forEach(function(sel){
    Array.from(sel.options).forEach(function(option){
      if(!option.value)return;
      const baseDisabled=option.dataset.unavailable==='1';
      const selectedElsewhere=selected.includes(option.value)&&sel.value!==option.value;
      option.disabled=baseDisabled||selectedElsewhere;
    });
  });
}

function buildRenfortEquipRow(idx,login,role,r){
  const unavailable=renfortUnavailablePersonnel(r);
  const opts='<option value="">\u2014 Aucun \u2014</option>'
    +sortByGradeThenName(USERS).map(function(u){
      const blocked=unavailable.has(u.l)&&u.l!==login;
      return '<option value="'+u.l+'"'+(u.l===login?' selected':'')+(blocked?' disabled data-unavailable="1"':'')+'>'+fullName(u)+' ('+gradeAbbr(u.grade)+')'+(blocked?' \u2014 déjà engagé':'')+'</option>';
    }).join('');
  return '<div style="margin-bottom:6px;display:grid;grid-template-columns:120px 1fr;gap:8px;align-items:center;">'
    +'<span style="font-size:11px;font-weight:600;color:var(--t2);">'+role+'</span>'
    +'<select class="fi" id="renfort-eq-'+idx+'" onchange="refreshRenfortEquipageSelects()">'+opts+'</select></div>';
}

function confirmerRenfortEquipage(cid,renfortId,confirmed){
  if(!requireSecureCrossStationWorkflow())return;
  const r=CASERNE_DATA[cid]?.renforts?.find(function(x){return x.id===renfortId;});if(!r)return;
  if(r.statut==='en-cours'||r.statut==='termine'){
    showToast('Ce renfort a déjà été composé et enregistré.','warn');return;
  }
  const startTarget=renfortSourceIntervention(r)||{id:'RENFORT-'+renfortId};
  if(confirmed!=='start-authorized'){
    requestOperationalStartAuthorization(startTarget,function(){confirmerRenfortEquipage(cid,renfortId,'start-authorized');});return;
  }
  const engin=document.getElementById('renfort-engin')?.value||'';
  const equip=[];
  [0,1,2,3].forEach(function(i){
    const sel=document.getElementById('renfort-eq-'+i);
    const roles=['Chef d\u2019agr\u00e8s','Conducteur','\u00c9quipier','\u00c9quipier 2'];
    if(sel&&sel.value){
      const u=USERS.find(function(x){return x.l===sel.value;})||{};
      equip.push({role:roles[i],login:sel.value,hDebut:getHHMM(N()),nom:u.nom||'',prenom:u.prenom||'',grade:u.grade||''});
    }
  });
  if(r.type==='complet'&&!engin){showToast('Sélectionnez le véhicule du renfort.','warn');return;}
  if(!equip.length){showToast('Renseignez au moins un agent pour ce renfort.','warn');return;}
  const logins=equip.map(function(member){return member.login;});
  if(new Set(logins).size!==logins.length){showToast('Un même agent ne peut être sélectionné qu’une seule fois dans le renfort.','warn');return;}

  const ivSrc=renfortSourceIntervention(r);
  if(r.type==='complet'&&renfortSourceHasVehicle(ivSrc,cid,engin)){
    showToast('Ce véhicule a déjà été ajouté à cette intervention par cette caserne.','warn');return;
  }
  if(r.type==='complet'){
    const vehicleConflict=findActiveVehicleConflict(engin,null);
    if(vehicleConflict){showOperationalConflict('vehicle',engin,vehicleConflict);return;}
  }
  const sourcePersonnel=new Set(interventionActivePersonnelLogins(ivSrc));
  const duplicate=logins.find(function(login){return sourcePersonnel.has(login);});
  if(duplicate){showToast(interventionTeammateName(duplicate)+' est déjà affecté à cette intervention.','warn');return;}
  for(const login of logins){
    const conflict=findActivePersonnelConflict(login,null);
    if(conflict){showOperationalConflict('personnel',login,conflict);return;}
  }
  const reinforcementStart=personnelOperationalStartMillis(getHHMM(N()));
  const scheduleConflict=findPersonnelScheduleConflict(logins,reinforcementStart,reinforcementStart+60000);
  if(scheduleConflict)showPersonnelScheduleConflict(scheduleConflict);
  const startAuthorization=takeOperationalStartAuthorization(startTarget);
  if(!startAuthorization){cM();showToast(OPERATIONAL_START_DENIED_MESSAGE,'warn');return;}
  r.equipageRenfort=equip;
  r.enginRenfort=engin;
  r.statut='en-cours';
  r.hDebut=getHHMM(N());

  // ── Créer l'IV locale dans la caserne renforcée ──
  const dSrc=CASERNE_DATA[r.caserneSource];
  const casSrc=CASERNES.find(function(c){return c.id===r.caserneSource;});
  if(!CASERNE_DATA[cid].ivs)CASERNE_DATA[cid].ivs=[];
  // Éviter les doublons
  const ivId=r.ivId+'_renfort_'+cid;
  if(!CASERNE_DATA[cid].ivs.find(function(iv){return iv.id===ivId;})){
    const renfortIv={
      id:ivId,
      _isRenfort:true,
      _renfortId:renfortId,
      _caserneSource:r.caserneSource,
      _caserneSourceNom:casSrc?casSrc.nom:r.caserneSource,
      _ivSourceId:r.ivId,
      h:ivSrc?ivSrc.h:getH(N()),
      n:r.ivNature,
      com:r.ivCommune,
      adr:r.ivAdresse||'',
      addr:r.ivAdresse||r.ivCommune||'',
      s:'en-cours',
      agr:equip.length?equip[0].login:(CU?CU.l:''),
      _hDebut:r.hDebut,
      _hFin:null,
      _equipage1:equip,
      _personnel:equip.map(function(e){return e.login;}),
      eng:engin,
      tl:[{s:'en-cours',h:getH(N()),who:CU?CU.l:'',note:'Renfort depuis '+(casSrc?casSrc.nom:r.caserneSource)}],
      req:ivSrc?ivSrc.req:'',
      tel:ivSrc?ivSrc.tel:'',
      op:CU?CU.l:'',
    };
    saveOperationalStartAuthorization(renfortIv,startAuthorization);
    if(scheduleConflict)recordPersonnelScheduleAlert(renfortIv,scheduleConflict);
    CASERNE_DATA[cid].ivs.push(renfortIv);
    assignInterventionNumbersAtStart(renfortIv);
  }

  // Intégrer dans l'intervention source
  if(ivSrc){
    if(r.type==='personnel'){
      if(!ivSrc._equipage1)ivSrc._equipage1=[];
      equip.forEach(function(e){ivSrc._equipage1.push({...e,renfort:true,caserneRenfort:cid});});
    } else {
      if(!ivSrc._releves)ivSrc._releves=[];
      ivSrc._releves.push({
        hReleve:r.hDebut,isRenfort:true,caserneRenfort:cid,enginRenfort:engin,
        ancienEquipage:[],
        nouvelEquipage:equip.map(function(e){return{...e,hDebut:r.hDebut};})
      });
    }
    if(!ivSrc.tl)ivSrc.tl=[];
    const cas=CASERNES.find(function(c){return c.id===cid;});
    ivSrc.tl.push({s:'renfort',h:getH(N()),who:CU?CU.l:'',
      note:'Renfort '+(r.type==='complet'?'complet':'personnel')+' de '+(cas?cas.nom:cid)+' en route'});
  }

  saveData(true); // push immédiat : état renfort partagé entre casernes
  // Recharger le contexte si on est sur la caserne renforcée
  if(CURRENT_CASERNE_ID===cid){syncCaserneContext();}
  cM();rI();
  showToast('\u00c9quipage de renfort en route !','success');
}

function cloturerRenfort(cid,renfortId,confirmed){
  if(!requireSecureCrossStationWorkflow())return;
  const r=CASERNE_DATA[cid]?.renforts?.find(function(x){return x.id===renfortId;});if(!r)return;
  if(r.statut==='termine'){showToast('Ce renfort est déjà clôturé.','warn');return;}
  const ivLocale=(CASERNE_DATA[cid]?.ivs||[]).find(function(iv){return iv._renfortId===renfortId;});
  if(!confirmed){
    if(!ivLocale){showToast('Fiche de renfort introuvable : clôture impossible.','warn');return;}
    requestOperationalCloseConfirmation(ivLocale,'Renfort · Véhicule : '+(ivLocale.eng||ivLocale._engin1||'non renseigné')+' · Retour : '+getHHMM(N()),
      function(snapshot){cloturerRenfort(cid,renfortId,snapshot);});
    return;
  }
  if(!ivLocale||confirmed!==operationalCloseSnapshot(ivLocale)){showToast('La fiche du renfort a changé : rouvrez-la avant de clôturer.','warn');return;}
  r.statut='termine';
  r.hFin=getHHMM(N());
  // Clôturer aussi l'IV de renfort locale (sinon elle reste affichée "en-cours")
  if(ivLocale){
    ivLocale.s='terminee';
    ivLocale._hFin=r.hFin;
    if(!ivLocale.tl)ivLocale.tl=[];
    pushTL(ivLocale,'terminee',CU?CU.l:'','Clôture renfort');
  }
  saveData(true);cM();rI(); // push immédiat : changement de statut partagé ; fermeture du modal
  showToast('Renfort cl\u00f4tur\u00e9 \u00e0 '+r.hFin,'success');
}

// Annulation ciblée d'un renfort pour une seule UT (seulement si pas encore répondu)
function annulerRenfortUT(ivId,renfortId,cid){
  if(!requireSecureCrossStationWorkflow())return;
  const ivSrc=IVS.find(function(iv){return iv.id===ivId;});if(!ivSrc)return;
  const rSrc=ivSrc._renforts?.find(function(x){return x.id===renfortId;});if(!rSrc)return;
  // Vérifier que l'UT n'a pas encore répondu
  const rDest=(CASERNE_DATA[cid]?.renforts||[]).find(function(x){return x.id===renfortId;});
  if(rDest&&rDest.statut!=='en-attente'){
    showToast('Cette UT a d\u00e9j\u00e0 r\u00e9pondu \u2014 annulation impossible.','warn');return;
  }
  // Annuler pour cette caserne
  if(rDest)rDest.statut='annule';
  // Supprimer l'IV locale renfort si elle existe
  if(CASERNE_DATA[cid]?.ivs){
    CASERNE_DATA[cid].ivs=CASERNE_DATA[cid].ivs.filter(function(iv){return iv._renfortId!==renfortId;});
  }
  // Si toutes les casernes sont annulées/terminées/refusées → marquer la demande globale
  const toutesTerminees=rSrc.destinataires.every(function(destCid){
    const rd=(CASERNE_DATA[destCid]?.renforts||[]).find(function(x){return x.id===renfortId;});
    return !rd||['annule','termine','refuse'].includes(rd.statut);
  });
  if(toutesTerminees)rSrc.statut='annule';
  const cas=CASERNES.find(function(c){return c.id===cid;});
  ivSrc.tl.push({s:'renfort',h:getH(N()),who:CU?CU.l:'',note:'Annulation renfort pour '+(cas?cas.nom:cid)});
  saveData(true);setTimeout(function(){oM(ivId);},80); // push immédiat
  showToast('Demande annul\u00e9e pour '+(cas?cas.nom:cid),'success');
}
