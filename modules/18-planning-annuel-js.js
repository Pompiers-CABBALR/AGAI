// === MODULE: planning_annuel.js ===
// ══════════════════════════════════════════════════════
// PLANNING ANNUEL DES ÉQUIPES DE GARDE
// ══════════════════════════════════════════════════════
let gardeAnnee=new Date().getFullYear();
const GARDE_CALENDAR_CACHE=Object.create(null);
const GARDE_CALENDAR_LOADING=Object.create(null);
function gardeSharedSetEvents(year,events){
  const cached=GARDE_CALENDAR_CACHE[year]||{dates:[],at:0};
  cached.events=Array.isArray(events)?events:[];
  GARDE_CALENDAR_CACHE[year]=cached;
}
function gardeCalendarLoad(year){
  if(!CU||typeof fmpaPlanRequest!=='function'||GARDE_CALENDAR_LOADING[year])return;
  const cached=GARDE_CALENDAR_CACHE[year];
  if(cached&&Date.now()-cached.at<60000)return;
  GARDE_CALENDAR_LOADING[year]=true;
  Promise.all([
    fmpaPlanRequest('agai_fmpa_dates?session_date=gte.'+year+'-01-01'
      +'&session_date=lte.'+year+'-12-31&status=eq.confirmed'
      +'&select=caserne_id,session_date,start_time,end_time'),
    fmpaPlanRequest('agai_shared_calendar_events?event_date=gte.'+year+'-01-01'
      +'&event_date=lte.'+year+'-12-31&select=event_kind,event_date,title,event_time,lieu')
  ]).then(([dates,events])=>{
    GARDE_CALENDAR_CACHE[year]={dates,events,at:Date.now()};
  }).catch(()=>{
    GARDE_CALENDAR_CACHE[year]={dates:cached?.dates||[],events:cached?.events||[],at:Date.now()};
  }).finally(()=>{
    delete GARDE_CALENDAR_LOADING[year];
    const body=document.getElementById('astr-garde-body');
    const annual=document.getElementById('cal-annuel');
    if(gardeAnnee===year&&annual?.style.display!=='none'
      &&document.getElementById('tab-calendrier')?.classList.contains('active')
      &&body&&!body.contains(document.activeElement))rAstrGarde();
  });
}
function showCalendarTab(sub,btn){
  if(!CU||!['annuel','fmpa'].includes(sub))return;
  document.querySelectorAll('#cal-subtabs .subtab-btn').forEach(button=>button.classList.remove('active'));
  if(btn)btn.classList.add('active');
  document.getElementById('cal-annuel').style.display=sub==='annuel'?'':'none';
  document.getElementById('cal-fmpa').style.display=sub==='fmpa'?'':'none';
  if(sub==='annuel')rAstrGarde();
  else {
    rFmpaPlan();
    if(typeof agaiReminderSettingsOpenCalendar==='function')
      agaiReminderSettingsOpenCalendar();
  }
}
function rCalendrier(){
  const fmpa=document.getElementById('cal-btn-fmpa');
  const sub=fmpa?.classList.contains('active')?'fmpa':'annuel';
  showCalendarTab(sub,document.getElementById('cal-btn-'+sub));
}
function gardeCalendarDayInfo(date){
  const cached=GARDE_CALENDAR_CACHE[Number(date.slice(0,4))];
  if(!cached)return {html:'',detail:''};
  const dates=(cached.dates||[]).filter(item=>item.session_date===date);
  const events=(cached.events||[]).filter(item=>item.event_date===date);
  if(!dates.length&&!events.length)return {html:'',detail:''};
  const own=dates.filter(item=>item.caserne_id===CURRENT_CASERNE_ID);
  const other=dates.filter(item=>item.caserne_id!==CURRENT_CASERNE_ID);
  const time=item=>item.start_time&&item.end_time
    ?String(item.start_time).slice(0,5)+'–'+String(item.end_time).slice(0,5)
    :'horaires à préciser';
  const labels=events.map(item=>item.event_kind==='inter_uti'
    ?'Manœuvre inter-UTI':item.event_kind==='sainte_barbe'
      ?'Sainte-Barbe communautaire':(item.title||'Événement commun')
        +(item.event_time?' · '+String(item.event_time).slice(0,5):'')
        +(item.lieu?' · '+item.lieu:''));
  const summary=own.map(item=>'🎓 FMPA de votre caserne · '+time(item))
    .concat(labels).concat(other.length?['FMPA · '+other.length+' autre(s) caserne(s)']:[]);
  return {html:'<span class="annual-duty-fmpa-row" aria-hidden="true">'
    +summary.map((label,index)=>'<span class="'+(index<own.length?'annual-duty-fmpa-local':
      index<own.length+labels.length?'annual-duty-shared-event':'annual-duty-fmpa-other')+'">'
      +escHtml(label)+'</span>').join('')+'</span>',detail:summary.join(' · ')};
}

// Une date civile affiche l'équipe qui prend la semaine à l'heure de relève
// configurée pour la caserne. Le 1er janvier peut donc appartenir à la rotation
// commencée en décembre de l'année précédente.
function gardeWeekKeyForDay(date){
  const d=new Date(date.getFullYear(),date.getMonth(),date.getDate(),12);
  const startDay=ASTR_CONFIG.weekStartDay??1;
  d.setDate(d.getDate()-((d.getDay()-startDay+7)%7));
  return weekKey(d);
}
function gardeTeamsForWeek(wk){
  const value=PLANNING_ROTATIONS[wk];
  const slots=typeof value==='string'?[value]:Array.isArray(value)?value:[];
  const teams=sortEquipes(EQUIPES);
  const find=id=>teams.find(eq=>eq.id===id)||null;
  const forte=find(slots[0]),faible=find(slots[1]);
  // Le PDF d'une caserne à trois équipes nomme « Renfort » celle qui n'est
  // ni forte ni faible. Une 3e affectation explicite prime si elle existe.
  const renfort=find(slots[2])||(teams.length===3&&forte&&faible
    ?teams.find(eq=>eq.id!==forte.id&&eq.id!==faible.id)||null:null);
  return [forte,faible,renfort];
}
function gardeTeamShortLabel(eq){
  const name=String(eq&&eq.nom||'').trim();
  const words=name.split(/\s+/).filter(Boolean);
  return words.length>1?words.map(word=>word[0]).join('').slice(0,3).toUpperCase():name.slice(0,3).toUpperCase();
}
function gardeMonthHTML(year,month,cache){
  const rankLabel=typeof agaiDutyRankLabel==='function'?agaiDutyRankLabel:
    index=>index===0?'Forte':'Astreinte';
  const customTerms=typeof agaiStationUsesStrongWeak==='function'
    ?agaiStationUsesStrongWeak(CURRENT_CASERNE_ID):true;
  const monthName=new Intl.DateTimeFormat('fr-FR',{month:'long'}).format(new Date(year,month,1));
  const dayFormatter=new Intl.DateTimeFormat('fr-FR',{weekday:'short'});
  const dateFormatter=new Intl.DateTimeFormat('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit'});
  const count=new Date(year,month+1,0).getDate();
  const today=new Date();
  let rows='';
  for(let day=1;day<=count;day++){
    const date=new Date(year,month,day,12);
    const wk=gardeWeekKeyForDay(date);
    const teams=cache[wk]||(cache[wk]=gardeTeamsForWeek(wk));
    const dateLabel=dateFormatter.format(date);
    const current=date.toDateString()===today.toDateString();
    const transition=date.getDay()===(ASTR_CONFIG.weekStartDay??1);
    const hour=astrScheduleForWeek(wk).weekStartHour;
    const detail=[rankLabel(0),rankLabel(1),'Renfort'].map((role,i)=>role+' : '+(teams[i]?.nom||'non définie')).join(' · ');
    const dateKey=year+'-'+pad(month+1)+'-'+pad(day);
    const calendar=typeof gardeCalendarDayInfo==='function'
      ?gardeCalendarDayInfo(dateKey):{html:'',detail:''};
    const weekend=typeof weekendForecastDayInfo==='function'
      ?weekendForecastDayInfo(dateKey,wk,teams[0]):{html:'',detail:''};
    rows+='<button type="button" class="annual-duty-row'+(current?' annual-duty-today':'')+(transition?' annual-duty-transition':'')+'" onclick="openGardeWeek(\''+wk+'\')" title="'+escHtml(dateLabel+' — '+detail+(calendar.detail?' · '+calendar.detail:'')+(weekend.detail?' · '+weekend.detail:'')+(transition?' · relève à '+pad(hour)+' h':''))+'" aria-label="'+escHtml(dateLabel+' — '+detail+(calendar.detail?' · '+calendar.detail:'')+(weekend.detail?' · '+weekend.detail:''))+'">'
      +'<span class="annual-duty-date">'+escHtml(dayFormatter.format(date))+' '+pad(day)+'</span>'
      +teams.map(function(eq){
        const color=eq&&/^#[0-9a-f]{6}$/i.test(eq.color||'')?eq.color:'#64748B';
        return '<span class="annual-duty-team'+(eq?'':' annual-duty-empty')+'" style="--annual-team-color:'+color+';">'+(eq?escHtml(gardeTeamShortLabel(eq)):'—')+'</span>';
      }).join('')+calendar.html+weekend.html+'</button>';
  }
  return '<section class="annual-duty-month" aria-label="'+escHtml(monthName+' '+year)+'">'
    +'<h3>'+escHtml(monthName.charAt(0).toUpperCase()+monthName.slice(1))+'</h3>'
    +'<div class="annual-duty-row annual-duty-columns"><span>Jour</span><span>'+(customTerms?'Forte':'Principale')+'</span><span>'+(customTerms?'Astr.':'Second.')+'</span><span>Renf.</span></div>'
    +rows+'</section>';
}
function openGardeWeek(wk){
  astrPlanningWeek=getWeekOffset(wk);
  showT('astreintes',document.getElementById('nav-astreintes'));
  showAstrTab('planning',document.getElementById('astr-btn-planning'));
}

function rAstrGarde(){
  const body=document.getElementById('astr-garde-body');
  if(!body)return;
  if(typeof gardeCalendarLoad==='function')gardeCalendarLoad(gardeAnnee);
  if(typeof weekendForecastLoad==='function')weekendForecastLoad(gardeAnnee);

  /* ── Construire les semaines de l'année ── */
  const semaines=[];
  const jan1=new Date(gardeAnnee,0,1);
  const start0=new Date(jan1);
  start0.setDate(start0.getDate()-((jan1.getDay()-(ASTR_CONFIG.weekStartDay??1)+7)%7));
  let d=new Date(start0);
  for(let n=0;n<60;n++){
    if(d.getFullYear()>gardeAnnee)break;
    const wk=weekKey(d);
    const lbl=weekLabel(d);
    const sun=new Date(d);sun.setDate(sun.getDate()+6);
    if(d.getFullYear()<gardeAnnee&&sun.getFullYear()<gardeAnnee){d.setDate(d.getDate()+7);continue;}
    semaines.push({d:new Date(d),wk,lbl,num:n+1});
    d.setDate(d.getDate()+7);
  }

  const isAdmin=isAdminModeActive();

  /* ── Barre de navigation ── */
  let nav='<div style="background:#fff;border-radius:12px;padding:10px 14px;border:1px solid var(--brd);margin-bottom:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">'
    +'<button onclick="gardeAnnee--;rAstrGarde()" style="background:var(--bg);border:1px solid var(--brd);border-radius:8px;padding:4px 12px;cursor:pointer;font-size:14px;">&larr;</button>'
    +'<span style="font-size:16px;font-weight:700;">'+gardeAnnee+'</span>'
    +'<button onclick="gardeAnnee++;rAstrGarde()" style="background:var(--bg);border:1px solid var(--brd);border-radius:8px;padding:4px 12px;cursor:pointer;font-size:14px;">&rarr;</button>'
    +'<span style="font-size:12px;color:var(--t2);">'+semaines.length+' sem.</span>'
    +(isAdmin?'<button class="btn pr sm" style="margin-left:auto;" onclick="remplirGardeAuto()">&#x1F504; Remplissage auto</button>'+'<button class="btn sm" style="color:#E24B4A;border-color:#E24B4A;" onclick="effacerPlanningAnnee()">&#x1F5D1;️ Effacer</button>':'')
    +'</div>';

  /* ── Légende équipes ── */
  if(EQUIPES.length){
    nav+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">'
      +sortEquipes(EQUIPES).map(e=>'<span style="background:'+e.color+';color:#fff;padding:3px 10px;border-radius:10px;font-size:11px;font-weight:600;">'+e.nom+'</span>').join('')
      +'</div>';
  }

  /* ── Tableau ── */
  // En-tête : colonnes dynamiques selon nb équipes (max 3 : slot1, slot2, slot3)
  // Slots : on stocke jusqu'à N équipes par semaine
  // PLANNING_ROTATIONS[wk] peut être string (1 équipe) ou objet {e1,e2,...}

  function getSlots(wk){
    const v=PLANNING_ROTATIONS[wk];
    if(!v)return [];
    if(typeof v==='string')return v?[v]:[];
    if(Array.isArray(v))return v;
    return [];
  }
  const slotLabels=typeof agaiDutyRankLabel==='function'?[agaiDutyRankLabel(0),agaiDutyRankLabel(1)]:['Astr. Forte','Astreinte'];
  const today=new Date();

  let thSlots='';
  for(let s=0;s<2;s++)thSlots+='<th style="padding:6px 10px;text-align:left;font-size:11px;min-width:120px;">'+slotLabels[s]+'</th>';

  let rows='';
  semaines.forEach(function(s){
    const isCurrent=s.d<=today&&today<new Date(s.d.getTime()+7*24*3600000);
    const isPast=new Date(s.d.getTime()+7*24*3600000)<today;
    const slots=getSlots(s.wk);

    let slotCells='';
    for(let si=0;si<2;si++){
      const eqId=slots[si]||'';
      const eq=eqId?getEquipeById(eqId):null;
      if(isAdmin){
                slotCells+='<td style="padding:4px 8px;">'
          +'<select onchange="setGardeSlot(\''+s.wk+'\','+si+',this.value)" '
          +'style="padding:3px 7px;border-radius:8px;border:1px solid var(--brd);font-size:11px;width:100%;background:'+(eq?eq.color+'22':'')+';" data-wk="'+s.wk+'" data-si="'+si+'">'
          +'<option value="">—</option>'
          +sortEquipes(EQUIPES).map(function(e){return '<option value="'+e.id+'"'+(eqId===e.id?' selected':'')+'>'+e.nom+'</option>';}).join('')
          +'</select></td>';
      } else {
        slotCells+='<td style="padding:4px 8px;">'
          +(eq?'<span style="background:'+eq.color+';color:#fff;padding:2px 9px;border-radius:10px;font-size:11px;">'+eq.nom+'</span>':'<span style="color:var(--t2);font-size:11px;">—</span>')
          +'</td>';
      }
    }

    rows+='<tr style="border-bottom:1px solid #f5f5f5;'+(isCurrent?'background:#FFF8E1;':'')+(isPast?'opacity:.5;':'')+'\">'
      +'<td style="padding:6px 10px;font-size:12px;white-space:nowrap;font-weight:'+(isCurrent?'700':'400')+';">'+(isCurrent?'&#x1F4CD; ':'')+'S'+s.num+' &mdash; '+s.lbl+'</td>'
      +slotCells
      +'</tr>';
  });

  const rotationCache=Object.create(null);
  const months=Array.from({length:12},(_,month)=>gardeMonthHTML(gardeAnnee,month,rotationCache)).join('');
  body.innerHTML=nav
    +'<div class="annual-duty-note">Planning de '+escHtml(CC()?.nom||'la caserne')+' · chaque case montre l’équipe prévue pour la journée, selon la relève définie pour cette semaine. Touchez un jour pour ouvrir son planning.</div>'
    +'<div class="annual-duty-grid">'+months+'</div>'
    +(isAdmin?'<details class="annual-duty-editor"><summary>Modifier les affectations hebdomadaires</summary>'
    +'<div style="background:#fff;border-radius:12px;overflow:hidden;border:1px solid var(--brd);">'
    +'<table style="width:100%;border-collapse:collapse;">'
    +'<thead><tr style="background:#f5f5f5;">'
    +'<th style="padding:6px 10px;text-align:left;font-size:11px;min-width:140px;">Semaine</th>'
    +thSlots
    +'</tr></thead>'
    +'<tbody>'+rows+'</tbody>'
    +'</table></div></details>':'');
}

function setGardeSlot(wk,si,eqId){
  if(!isAdminModeActive())return;
  const v=PLANNING_ROTATIONS[wk];
  let arr=Array.isArray(v)?v.slice():(v?[v]:[]);
  while(arr.length<=si)arr.push('');
  arr[si]=eqId||'';
  while(arr.length&&!arr[arr.length-1])arr.pop();
  if(arr.length)PLANNING_ROTATIONS[wk]=arr.length===1?arr[0]:arr;
  else delete PLANNING_ROTATIONS[wk];
  // Synchroniser dans CASERNE_DATA
  const d=CD();
  if(d){d.planningRotations=PLANNING_ROTATIONS;}
  saveData();
  rAstrGarde();
}
function setEquipeSemaine(wk,eqId){
  if(!isAdminModeActive())return;
  if(!PLANNING_ROTATIONS)window.PLANNING_ROTATIONS={};
  if(eqId)PLANNING_ROTATIONS[wk]=eqId;
  else delete PLANNING_ROTATIONS[wk];
  // Synchroniser dans les données caserne
  if(CD())CD().planningRotations=PLANNING_ROTATIONS;
  saveData();
}

function remplirGardeAuto(){
  if(!isAdminModeActive())return;
  if(!EQUIPES.length){showToast('Créez d\'abord des équipes.','warn');return;}

  // Lire les 3 premières semaines pour déduire le pattern (slot 0 et slot 1)
  const jan1=new Date(gardeAnnee,0,1);
  const dow=jan1.getDay();
  const firstMon=new Date(jan1);
  firstMon.setDate(firstMon.getDate()+(dow===0?1:dow===1?0:8-dow));

  // Collecter les semaines de l'année (même logique que rAstrGarde)
  const allWks=[];
  let d=new Date(firstMon);
  for(let n=0;n<60;n++){
    if(d.getFullYear()>gardeAnnee)break;
    const wk=weekKey(d);
    const sun=new Date(d);sun.setDate(sun.getDate()+6);
    if(d.getFullYear()<gardeAnnee&&sun.getFullYear()<gardeAnnee){d.setDate(d.getDate()+7);continue;}
    allWks.push(wk);
    d.setDate(d.getDate()+7);
    if(d.getFullYear()>gardeAnnee&&d.getMonth()>0)break;
  }

  if(allWks.length<3){showToast('Pas assez de semaines pour détecter un pattern.','warn');return;}

  // Lire le pattern des 3 premières semaines remplies
  function getSlot(wk,si){
    const v=PLANNING_ROTATIONS[wk];
    if(!v)return '';
    const arr=Array.isArray(v)?v:(typeof v==='string'?[v]:[]);
    return arr[si]||'';
  }

  // Vérifier que les 3 premières semaines ont au moins le slot 0 rempli
  const p0=[getSlot(allWks[0],0),getSlot(allWks[1],0),getSlot(allWks[2],0)];
  const p1=[getSlot(allWks[0],1),getSlot(allWks[1],1),getSlot(allWks[2],1)];

  if(!p0[0]&&!p0[1]&&!p0[2]){
    showToast('Remplissez les 3 premières semaines avant de lancer le remplissage automatique.','warn');
    return;
  }

  confirmModal('Remplir toutes les semaines non définies en suivant le pattern des 3 premières semaines ?',function(){

  const period=3; // cycle de 3 semaines
  allWks.forEach(function(wk,i){
    const patIdx=i%period;
    const cur0=getSlot(wk,0);
    const cur1=getSlot(wk,1);
    const new0=p0[patIdx]||'';
    const new1=p1[patIdx]||'';
    // Ne remplir que les semaines non définies
    if(!cur0&&!cur1){
      const arr=[];
      if(new0)arr[0]=new0;
      if(new1)arr[1]=new1;
      if(arr.length){
        PLANNING_ROTATIONS[wk]=arr.length===1&&!arr[1]?arr[0]:arr;
      }
    }
  });

  if(CD())CD().planningRotations=PLANNING_ROTATIONS;
  saveData();
  rAstrGarde();
  });
}

function effacerPlanningAnnee(){
  if(!isAdminModeActive())return;
  confirmModal('Effacer tout le planning '+gardeAnnee+' ? Cette action est irréversible.',function(){
  // Construire la liste des semaines de l'année (même logique)
  const jan1=new Date(gardeAnnee,0,1);
  const dow=jan1.getDay();
  const firstMon=new Date(jan1);
  firstMon.setDate(firstMon.getDate()+(dow===0?1:dow===1?0:8-dow));
  let d=new Date(firstMon);
  for(let n=0;n<60;n++){
    if(d.getFullYear()>gardeAnnee)break;
    const wk=weekKey(d);
    delete PLANNING_ROTATIONS[wk];
    d.setDate(d.getDate()+7);
    if(d.getFullYear()>gardeAnnee&&d.getMonth()>0)break;
  }
  if(CD())CD().planningRotations=PLANNING_ROTATIONS;
  saveData();
  rAstrGarde();
  });
}
