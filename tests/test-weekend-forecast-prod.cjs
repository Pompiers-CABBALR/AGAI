const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'modules/31-weekend-forecast-js.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const forecast=fs.readFileSync(path.join(root,'supabase/migrations/20261221093018_weekend_crew_forecast.sql'),'utf8');
const requests=fs.readFileSync(path.join(root,'supabase/migrations/20261221093022_weekend_crew_requests.sql'),'utf8');
const windowRule=fs.readFileSync(path.join(root,'supabase/migrations/20261221093025_weekend_request_window.sql'),'utf8');
const fullYear=fs.readFileSync(path.join(root,'supabase/migrations/20261221093029_weekend_crew_full_year.sql'),'utf8');
const perStation=fs.readFileSync(path.join(root,'supabase/migrations/20261221093033_weekend_per_station.sql'),'utf8');
const rlsScope=fs.readFileSync(path.join(root,'supabase/migrations/20261221093036_weekend_rls_scope.sql'),'utf8');
const partialCrew=fs.readFileSync(path.join(root,'supabase/migrations/20261221093040_weekend_partial_crew.sql'),'utf8');
function context(){
  const body={innerHTML:'',contains:()=>false};
  const c={
    body,gardeAnnee:2027,
    CURRENT_CASERNE_ID:'CIS05',CU:{l:'chef.test'},EQUIPES:[{id:'E1'}],
    DISPOS:{'20270104':{}},USERS:[
      {l:'chef.test',grade:'Sergent',n:'Test',p:'Chef'},
      {l:'cond.test',grade:'Caporal',n:'Test',p:'Conducteur'}],
    getSlotsPerDay:()=>24,dispoGranularityFor:()=>60,
    personnelDispoSlotAllowed:()=>true,
    gardeWeekKeyForDay:()=> '20270104',
    gardeTeamsForWeek:()=>[{id:'E1',nom:'Equipe 1',membres:['chef.test','cond.test'],resp:'chef.test'}],
    equipeCompositionForWeek:team=>team,
    isChefAgresByGrade:user=>user.grade==='Sergent',
    isSuperAdmin:()=>false,isAdminModeActive:()=>false,
    astrScheduleForWeek:()=>({weekStartHour:7}),
    astrVisibleDutyLabel:tone=>tone==='forte'?'Astreinte forte':'Astreinte faible',
    fullName:user=>user.p+' '+user.n,
    CC:()=>({nom:'UT Lapugnoy'}),
    escHtml:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;'),
    pad:value=>String(value).padStart(2,'0'),Date,Intl,
    document:{activeElement:null,querySelectorAll:()=>[],getElementById:id=>{
      if(id==='astr-weekend-body')return body;
      if(id==='tab-astreintes')return {classList:{contains:()=>true}};
      if(id==='astr-weekend')return {style:{display:''}};
      return null;
    }},
    fmpaPlanRequest:async()=>[],showToast:()=>{},ASTR_CONFIG:{weekStartDay:1}
  };
  vm.createContext(c);vm.runInContext(source,c);
  vm.runInContext("WEEKEND_FORECAST_SETTINGS.CIS05=true;WEEKEND_FORECAST_SETTINGS._at=Date.now()",c);
  return c;
}
test('une désignation seule est prévue, pas confirmée',()=>{
  const c=context();
  const crew={service_date:'2027-01-09',chief_login:'chef.test',driver_login:'cond.test',revision:1};
  assert.equal(c.weekendForecastState('2027-01-09',crew).kind,'planned');
  assert.equal(c.weekendForecastState('2027-01-09',{...crew,driver_login:null}).kind,'incomplete');
  assert.equal(c.weekendForecastState('2027-01-09',{...crew,chief_login:null}).kind,'incomplete');
  c.DISPOS['20270104']['chef.test']=Object.fromEntries(Array.from({length:24},(_,i)=>['5_'+i,true]));
  assert.equal(c.weekendForecastState('2027-01-09',crew).kind,'planned');
  c.DISPOS['20270104']['cond.test']=Object.fromEntries(Array.from({length:24},(_,i)=>['5_'+i,true]));
  assert.equal(c.weekendForecastState('2027-01-09',crew).kind,'confirmed');
  c.DISPOS['20270104']['cond.test']['5_23']=false;
  assert.equal(c.weekendForecastState('2027-01-09',crew).kind,'planned');
});
test('les 104 journées de week-end 2027 sont planifiables dans une caserne activée',()=>{
  const c=context();
  vm.runInContext("WEEKEND_FORECAST['CIS05:2027']={crews:[{service_date:'2027-01-09',chief_login:'chef.test',driver_login:'cond.test'}],requests:[],at:Date.now()}",c);
  const dates=Array.from(c.weekendForecastDates(2027));
  assert.equal(dates.length,104);
  assert.equal(dates[0],'2027-01-02');
  assert.equal(dates.at(-1),'2027-12-26');
  assert.match(c.weekendForecastDayInfo('2027-01-09','20270104',{nom:'Equipe 1'}).html,/Chef Test/);
  assert.equal(c.weekendForecastDayInfo('2027-01-08','20270104',{nom:'Equipe 1'}).html,'');
  assert.match(c.weekendForecastDayInfo('2027-07-03','20270628',{nom:'Equipe 1'}).html,/planifier/);
  assert.match(c.weekendForecastDayInfo('2027-12-26','20271220',{nom:'Equipe 1'}).html,/planifier/);
  assert.match(c.weekendForecastDayInfo('2028-01-01','20271227',{nom:'Equipe 1'}).html,/planifier/);
  const panel=c.weekendForecastPanel(2027);
  assert.match(panel,/Filtrer les week-ends par équipe/);
  assert.match(panel,/data-team-id="E1"/);
  c.weekendForecastApplyFilter('E1');
  assert.equal(vm.runInContext('WEEKEND_FORECAST_TEAM_FILTER.CIS05',c),'E1');
  assert.match(panel,/Janvier à juin/);
  assert.match(panel,/Juillet à décembre/);
  assert.doesNotMatch(panel,/à préparer en priorité|planification possible/);
  c.CURRENT_CASERNE_ID='CIS01';
  assert.equal(c.weekendForecastDayInfo('2027-01-09','20270104',{nom:'Equipe 1'}).html,'');
  vm.runInContext("WEEKEND_FORECAST_SETTINGS.CIS01=true",c);
  assert.match(c.weekendForecastDayInfo('2027-01-09','20270104',{nom:'Equipe 1'}).html,/planifier/);
});

test('le responsable change d’année et charge uniquement les équipages et demandes de cette année',async()=>{
  const c=context(),calls=[];
  c.fmpaPlanRequest=async endpoint=>{calls.push(endpoint);return [];};
  c.weekendForecastSetYear('2028');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(vm.runInContext('WEEKEND_FORECAST_YEAR',c),2028);
  assert.equal(calls.length,2);
  assert.ok(calls.every(endpoint=>endpoint.includes('caserne_id=eq.CIS05')
    &&endpoint.includes('service_date=gte.2028-01-01&service_date=lte.2028-12-31')));
  assert.match(c.body.innerHTML,/<option value="2028" selected>2028/);
  assert.match(c.body.innerHTML,/UT Lapugnoy · 2028/);
  assert.equal((c.body.innerHTML.match(/class="annual-weekend-day"/g)||[]).length,106);
  assert.match(c.body.innerHTML,/weekend-2028-01-01/);
  assert.match(c.body.innerHTML,/weekend-2028-12-31/);
  assert.doesNotMatch(c.body.innerHTML,/data-persist-key="weekend-2027-/);
  const before=calls.length;c.weekendForecastSetYear('2028&caserne_id=eq.CIS06');
  assert.equal(calls.length,before);
  assert.equal(vm.runInContext('WEEKEND_FORECAST_YEAR',c),2028);
});

test('les calendriers annuels partagent le cache de leur propre année et les réponses tardives ne changent pas la sélection',async()=>{
  const c=context(),pending=[];
  c.fmpaPlanRequest=endpoint=>new Promise(resolve=>pending.push({endpoint,resolve}));
  c.weekendForecastSetYear(2028);c.weekendForecastSetYear(2029);
  for(const item of pending.filter(item=>item.endpoint.includes('2029-01-01')))item.resolve([]);
  await new Promise(resolve=>setImmediate(resolve));
  for(const item of pending.filter(item=>item.endpoint.includes('2028-01-01')))item.resolve(
    item.endpoint.startsWith('agai_weekend_crews')?[{service_date:'2028-01-01',chief_login:'chef.test',driver_login:'cond.test'}]:[]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(vm.runInContext('WEEKEND_FORECAST_YEAR',c),2029);
  assert.match(c.body.innerHTML,/UT Lapugnoy · 2029/);
  assert.equal(c.weekendForecastCrew('2028-01-01').chief_login,'chef.test');
  assert.equal(c.weekendForecastCrew('2029-01-06'),null);
  assert.match(c.weekendForecastDayInfo('2028-01-01','20271227',{nom:'Equipe 1'}).html,/Chef Test/);
});

test('une sauvegarde en cours rafraîchit son année sans effacer le cache d’une autre caserne',async()=>{
  const c=context(),requests=[];let finish;
  freezeClock(c,'2027-12-01T10:00:00Z');
  vm.runInContext("WEEKEND_FORECAST_YEAR=2028;WEEKEND_FORECAST['CIS05:2028']={crews:[],requests:[]};WEEKEND_FORECAST['CIS06:2029']={crews:[],requests:[],marker:'conservé'}",c);
  c.fmpaPlanRequest=endpoint=>{requests.push(endpoint);return new Promise(resolve=>{finish=resolve;});};
  const saving=c.weekendForecastWrite('agai_weekend_save_station',{p_station:'CIS05',p_date:'2028-01-08'});
  c.CURRENT_CASERNE_ID='CIS06';vm.runInContext('WEEKEND_FORECAST_YEAR=2029',c);
  finish({});await saving;
  assert.equal(requests.length,1);
  assert.equal(vm.runInContext("WEEKEND_FORECAST['CIS06:2029'].marker",c),'conservé');
  assert.equal(vm.runInContext("WEEKEND_FORECAST['CIS05:2028']",c),undefined);
});

function freezeClock(c,iso){
  c.Date=class extends Date{
    constructor(...args){super(...(args.length?args:[iso]));}
    static now(){return new Date(iso).getTime();}
  };
}
test('le jour courant est celui de Paris, y compris au passage de minuit en hiver et en été',()=>{
  const c=context();
  freezeClock(c,'2027-12-31T23:30:00Z');
  assert.equal(c.weekendForecastToday(),'2028-01-01');
  assert.equal(c.weekendForecastPast('2027-12-31'),true);
  assert.equal(c.weekendForecastPast('2028-01-01'),false);
  freezeClock(c,'2028-06-01T22:30:00Z');
  assert.equal(c.weekendForecastToday(),'2028-06-02');
});

test('les dates passées restent consultables sans action de modification, même pour un administrateur',async()=>{
  const c=context(),calls=[];
  freezeClock(c,'2028-01-02T00:30:00Z');c.isAdminModeActive=()=>true;
  vm.runInContext("WEEKEND_FORECAST_YEAR=2027;WEEKEND_FORECAST['CIS05:2027']={crews:[{service_date:'2027-01-09',chief_login:'chef.test',driver_login:'cond.test'}],requests:[{id:'past-request',service_date:'2027-01-09',candidate_login:'chef.test',source_login:'cond.test',status:'candidate_pending',role_key:'driver'},{id:'past-approval',service_date:'2027-01-09',status:'approval_pending',role_key:'driver'}],at:Date.now()}",c);
  const team={resp:'chef.test'};
  assert.equal(c.weekendForecastCanEdit('2027-01-09',team,'20270104'),false);
  assert.equal(c.weekendForecastCanDecide('2027-01-09',team,'20270104'),false);
  assert.equal(c.weekendForecastCanDecide('2028-01-02',team,'20271227'),true);
  const panel=c.weekendForecastPanel(2027);
  assert.match(panel,/Chef Test/);assert.match(panel,/Date passée · consultation uniquement/);
  assert.doesNotMatch(panel,/onclick="weekendForecast(?:Save|Request|Respond|Decide)\(/);
  c.fmpaPlanRequest=async(...args)=>{calls.push(args);return {};};
  await c.weekendForecastWrite('agai_weekend_save_station',{p_station:'CIS05',p_date:'2027-01-09'});
  await c.weekendForecastWrite('agai_weekend_respond',{p_id:'past-request',p_accept:true});
  assert.equal(calls.length,0);
});
test('l’interface ne crée aucun piquet ni indemnité',()=>{
  assert.match(html,/modules\/31-weekend-forecast-js\.js\?v=V202612_0062/);
  assert.match(source,/Aucun piquet n’est créé automatiquement/);
  assert.doesNotMatch(source,/PIQUETS\[|saveData\(|INDEMNIT/);
});
test('le serveur vérifie droits, échéance, chef qualifié et révise sans écrasement',()=>{
  assert.match(partialCrew,/alter column chief_login drop not null/);
  assert.match(partialCrew,/alter column driver_login drop not null/);
  assert.match(partialCrew,/v_chief is null and v_driver is null/);
  assert.match(partialCrew,/is distinct from actor\.login/);
  assert.match(forecast,/enable row level security/g);
  assert.match(forecast,/interval '7 days'/);
  assert.match(forecast,/weekend_user_ok\(p_chief,true\)/);
  assert.match(forecast,/p_chief = p_driver/);
  assert.match(forecast,/AGAI_WEEKEND_STALE/);
  assert.match(requests,/candidate_pending/);
  assert.match(requests,/approval_pending/);
  assert.match(requests,/candidate_login <> actor\.login/);
  assert.match(requests,/AGAI_WEEKEND_MANAGER_REQUIRED/);
  assert.match(requests,/AGAI_WEEKEND_STALE/);
  assert.match(windowRule,/before insert on public\.agai_weekend_requests/);
  assert.match(windowRule,/interval '7 days'/);
  assert.match(source,/assigned&&open&&weekendForecastDirectLocked\(date,wk\)/);
  assert.match(fullYear,/check \(service_date between date '2027-01-01' and date '2027-12-31'\)/);
  assert.match(fullYear,/if p_date not between date '2027-01-01' and date '2027-12-31'/);
  assert.doesNotMatch(fullYear,/2027-06-30/);
  assert.match(perStation,/agai_weekend_station_settings/);
  assert.match(perStation,/on conflict\(caserne_id,service_date\)/);
  assert.match(perStation,/actor\.app_role='superadmin'/);
  assert.match(source,/caserne_id=eq\./);
  assert.match(rlsScope,/actor\.caserne_id=agai_weekend_crews\.caserne_id/);
  assert.match(rlsScope,/actor\.caserne_id=agai_weekend_requests\.caserne_id/);
});

function refreshFixture(focused=true){
  const c=context();freezeClock(c,'2026-12-30T12:00:00Z');
  const message={textContent:''},rows=[],button={closest:()=>rows[0]},panel={contains:node=>node===button,scrollTop:137};
  function day(date,chief,driver,station='CIS05'){
    const a={value:chief,options:[{value:'',defaultSelected:true},{value:chief,defaultSelected:false}]};
    const b={value:driver,options:[{value:'',defaultSelected:true},{value:driver,defaultSelected:false}]};
    const summary={textContent:'À planifier'},info={textContent:'',hidden:true};
    const row={dataset:{serviceDate:date,weekendStation:station,savedChief:'',savedDriver:'',weekendRevision:'0'},open:true,style:{display:''},chief:a,driver:b,summary,info,
      querySelector:selector=>selector==='summary'?summary:selector==='[data-weekend-crew-info]'?info:selector.includes('weekend-chief-')?a:selector.includes('weekend-driver-')?b:null};
    rows.push(row);return row;
  }
  day('2027-02-13','chef.test','cond.test');day('2027-02-14','chef.test','cond.test');
  const originalGet=c.document.getElementById;
  c.document.getElementById=id=>id==='weekend-forecast-panel'?panel:id==='weekend-forecast-message'?message:originalGet(id);
  c.document.querySelectorAll=selector=>selector==='#weekend-forecast-panel'?[panel]:selector==='#weekend-forecast-panel .annual-weekend-day'?rows:[];
  c.document.activeElement=focused?button:null;
  let renders=0;Object.defineProperty(c.body,'innerHTML',{get:()=>'',set:()=>{renders++;}});
  vm.runInContext("WEEKEND_FORECAST['CIS05:2027']={crews:[],requests:[],at:Date.now()}",c);
  const crew={service_date:'2027-02-13',chief_login:'chef.test',driver_login:'cond.test',revision:1};
  return {c,rows,button,panel,message,crew,renders:()=>renders};
}

test('la journée enregistrée quitte À planifier sans rechargement et sans perdre les choix des autres jours',async()=>{
  for(const focused of [true,false]){
    const h=refreshFixture(focused),calls=[];
    h.c.fmpaPlanRequest=async(endpoint,payload)=>{calls.push({endpoint,payload});return endpoint.startsWith('rpc/')?{}:endpoint.startsWith('agai_weekend_crews')?[h.crew]:[];};
    await h.c.weekendForecastSave('2027-02-13',h.button);
    await new Promise(setImmediate);
    assert.match(h.rows[0].summary.textContent,/Équipage prévu · disponibilité à confirmer/);
    assert.doesNotMatch(h.rows[0].summary.textContent,/À planifier/);
    assert.equal(h.rows[0].info.hidden,false);assert.match(h.rows[0].info.textContent,/Chef Test/);
    assert.equal(h.rows[0].dataset.weekendRevision,'1');
    assert.equal(h.rows[1].chief.value,'chef.test');assert.equal(h.rows[1].driver.value,'cond.test');
    assert.equal(h.rows[1].open,true);assert.equal(h.panel.scrollTop,137);assert.equal(h.renders(),0);
    assert.equal(h.rows[0].chief.options.find(x=>x.value==='chef.test').defaultSelected,true);
    assert.equal(h.rows[1].chief.options[0].defaultSelected,true,'le brouillon voisin garde sa référence non enregistrée');
    assert.equal(calls.filter(x=>x.endpoint.startsWith('rpc/')).length,1);
    assert.equal(calls[0].payload.p_expected_revision,0);
    assert.equal(h.message.textContent,'Enregistré.');
  }
});

test('la lecture commencée avant une sauvegarde est suivie d’une lecture fraîche, sans nouvel envoi de l’écriture',async()=>{
  const h=refreshFixture(),pending=[],writes=[];
  h.c.fmpaPlanRequest=(endpoint,payload)=>{
    if(endpoint.startsWith('rpc/')){writes.push(payload);return Promise.resolve({});}
    return new Promise(resolve=>pending.push({endpoint,resolve}));
  };
  h.c.weekendForecastLoad(2027,true);
  await h.c.weekendForecastSave('2027-02-13',h.button);
  assert.equal(pending.length,2);
  pending.slice(0,2).forEach(item=>item.resolve([]));
  await new Promise(setImmediate);
  assert.equal(pending.length,4,'la demande de lecture fraîche ne doit pas être ignorée');
  pending.slice(2).forEach(item=>item.resolve(item.endpoint.startsWith('agai_weekend_crews')?[h.crew]:[]));
  await new Promise(setImmediate);
  assert.match(h.rows[0].summary.textContent,/Équipage prévu/);
  assert.equal(writes.length,1);assert.equal(h.renders(),0);
});

test('une erreur de sauvegarde ou de lecture ne remplace ni le libellé existant ni les sélections',async()=>{
  for(const failure of ['write','read']){
    const h=refreshFixture(),calls=[];
    h.c.fmpaPlanRequest=async endpoint=>{
      calls.push(endpoint);
      if(failure==='write'||!endpoint.startsWith('rpc/'))throw Error('Indisponible');
      return {};
    };
    await h.c.weekendForecastSave('2027-02-13',h.button);await new Promise(setImmediate);
    assert.equal(h.rows[0].summary.textContent,'À planifier');
    assert.equal(h.rows[1].driver.value,'cond.test');assert.equal(h.renders(),0);
    assert.equal(calls.filter(x=>x.startsWith('rpc/')).length,1);
    if(failure==='write')assert.match(h.message.textContent,/Action non enregistrée/);
  }
});

test('un formulaire resté sur une ancienne révision ne prend pas celle d’une modification distante',async()=>{
  const h=refreshFixture(),payloads=[];
  h.rows[0].dataset.weekendRevision='3';
  vm.runInContext("WEEKEND_FORECAST['CIS05:2027'].crews=[{service_date:'2027-02-13',chief_login:'autre.chef',driver_login:'cond.test',revision:4}]",h.c);
  h.c.weekendForecastRefreshViews(2027);
  assert.equal(h.rows[0].dataset.weekendRevision,'3');
  h.c.fmpaPlanRequest=async(endpoint,payload)=>{payloads.push(payload);throw Error('AGAI_WEEKEND_STALE');};
  await h.c.weekendForecastSave('2027-02-13',h.button);
  assert.equal(payloads[0].p_expected_revision,3);
  assert.equal(h.rows[0].chief.value,'chef.test');
  assert.match(h.message.textContent,/La fiche a changé/);
});

test('le rafraîchissement reste limité à la caserne et à l’année de la réponse',()=>{
  const h=refreshFixture();
  h.rows[1].dataset.serviceDate='2028-02-13';
  h.rows.push({...h.rows[1],dataset:{...h.rows[1].dataset,serviceDate:'2027-02-13',weekendStation:'CIS06'},summary:{textContent:'Caserne voisine'}});
  vm.runInContext("WEEKEND_FORECAST['CIS05:2027'].crews=[{service_date:'2027-02-13',chief_login:'chef.test',driver_login:null,revision:1}]",h.c);
  h.c.weekendForecastRefreshViews(2027);
  assert.match(h.rows[0].summary.textContent,/Équipage incomplet/);
  assert.equal(h.rows[1].summary.textContent,'À planifier');
  assert.equal(h.rows[2].summary.textContent,'Caserne voisine');
});

test('le badge du calendrier et son libellé accessible reflètent l’équipage enregistré',()=>{
  const h=refreshFixture();
  vm.runInContext("WEEKEND_FORECAST['CIS05:2027'].crews=[{service_date:'2027-02-13',chief_login:'chef.test',driver_login:'cond.test',revision:1}]",h.c);
  const old='Week-end : À planifier',attrs={title:'Date · '+old,'aria-label':'Date · '+old};
  const parent={getAttribute:key=>attrs[key],setAttribute:(key,value)=>{attrs[key]=value;}};
  const badge={dataset:{weekendDate:'2027-02-13',weekendStation:'CIS05',weekendStrong:'1',weekendDetail:old},closest:()=>parent,outerHTML:''};
  const original=h.c.document.querySelectorAll;
  h.c.document.querySelectorAll=selector=>selector==='[data-weekend-date]'?[badge]:original(selector);
  h.c.weekendForecastRefreshViews(2027);
  assert.match(badge.outerHTML,/Équipage prévu/);assert.match(attrs['aria-label'],/Équipage prévu/);
  assert.doesNotMatch(attrs.title,/À planifier/);
});
