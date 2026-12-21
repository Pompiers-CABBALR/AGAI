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
  const c={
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
    document:{activeElement:null,querySelectorAll:()=>[]},
    fmpaPlanRequest:async()=>({}),showToast:()=>{},ASTR_CONFIG:{weekStartDay:1}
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
  const dates=Array.from(c.weekendForecastDates());
  assert.equal(dates.length,104);
  assert.equal(dates[0],'2027-01-02');
  assert.equal(dates.at(-1),'2027-12-26');
  assert.match(c.weekendForecastDayInfo('2027-01-09','20270104',{nom:'Equipe 1'}).html,/Chef Test/);
  assert.equal(c.weekendForecastDayInfo('2027-01-08','20270104',{nom:'Equipe 1'}).html,'');
  assert.match(c.weekendForecastDayInfo('2027-07-03','20270628',{nom:'Equipe 1'}).html,/planifier/);
  assert.match(c.weekendForecastDayInfo('2027-12-26','20271220',{nom:'Equipe 1'}).html,/planifier/);
  assert.equal(c.weekendForecastDayInfo('2028-01-01','20271227',{nom:'Equipe 1'}).html,'');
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
test('l’interface ne crée aucun piquet ni indemnité',()=>{
  assert.match(html,/modules\/31-weekend-forecast-js\.js\?v=V202612_0039/);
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
