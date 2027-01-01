const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
process.env.TZ='Europe/Paris';
const root=path.join(__dirname,'..'),bundle=process.env.AGAI_TEST_BUNDLE==='1';
const planning=fs.readFileSync(path.join(root,bundle?'app.js':'modules/12-astreintes-js.js'),'utf8');
const sync=fs.readFileSync(path.join(root,bundle?'app.js':'modules/17-animal-js.js'),'utf8');
function load(c,source,name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
  const next=source.indexOf('\nfunction ',start+1);
  vm.runInContext(source.slice(start,next<0?undefined:next),c);
}
function harness(role='agent',wk='20270104'){
  const elements=new Map(),events=[];
  const element=id=>{
    if(!elements.has(id))elements.set(id,{style:{},clientWidth:1000,innerHTML:'',
      classList:{add(){},remove(){}},querySelector(){return null;},querySelectorAll(){return [];}});
    return elements.get(id);
  };
  const users=[{l:'alice',nom:'Alice',prenom:'Moi',grade:'Sap',fonction:'Équipier'},
    {l:'bob',nom:'Bob',prenom:'Autre',grade:'Sap',fonction:'Équipier'}];
  const eq={id:'team',nom:'Équipe test',color:'#336699',granularity:60,membres:['alice','bob']};
  const c=vm.createContext({CU:{l:'alice'},USERS:users,EQUIPES:[eq],
    DISPOS:{[wk]:{alice:{'0_0':true,'0_1':false},bob:{'0_0':true,'0_1':true}}},
    DISPOS_VALIDATED:{},PIQUETS_VALIDATED:{},PIQUETS:{[wk]:[{jour:'Lundi',debut:'07:00',fin:'09:00',chefAgres:'bob',conducteur:'alice'}]},
    PLANNING_ROTATIONS:{[wk]:['team']},ASTR_CONFIG:{weekStartHour:7},
    isRespEquipe:()=>role==='lead',isRespEqForte:()=>role==='lead',isAdminModeActive:()=>role==='admin',
    hasRight:()=>role==='admin',isSuperAdmin:()=>role==='admin',isDispoValidated:key=>c.DISPOS_VALIDATED[key]===true,
    astrPlanningWeek:1,astrPiquetWeek:1,astrPlanningNowTimer:null,astrPiquetNowTimer:null,
    astrPlanningFilter:new Set(['all']),TODAY:new Date('2027-01-01T18:00:00+01:00'),
    N:()=>c.TODAY,weekKey:()=>wk,getMondayOfWeek:()=>new Date(Number(wk.slice(0,4)),Number(wk.slice(4,6))-1,Number(wk.slice(6,8))),weekLabel:()=>wk==='20261228'?'28 décembre 2026 au 3 janvier 2027':'4 au 10 janvier 2027',
    getDeadlineDate:()=>new Date('2027-01-01T22:00:00+01:00'),
    getDS:date=>date.getFullYear()+String(date.getMonth()+1).padStart(2,'0')+String(date.getDate()).padStart(2,'0'),
    planningEquipeGroups:()=>[{eq,tone:'forte'}],getEquipeOfUser:()=>eq,getEquipeById:()=>eq,
    equipeCompositionForWeek:team=>team,sortByGradeThenName:list=>list,validDispoGranularity:()=>60,
    dispoGranularityFor:()=>60,getSlotsPerDay:()=>24,canExportAstrPlanningPDF:()=>role!=='agent',
    personnelPlanningWeekContext:()=>({}),personnelPlanningLegendHTML:()=>'',
    personnelPlanningSlotRange:()=>({}),personnelPlanningSlotState:()=>null,
    astrScheduleForWeek:()=>({morningStart:7,weekStartHour:7,afternoonStart:12,eveningStart:18,nightStart:24}),
    astrPeriodsForWeek:()=>[],timeToMin:value=>Number(value.slice(0,2))*60+Number(value.slice(3)),
    JOURS_FULL:['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'],
    gradeAbbr:value=>value,pad:value=>String(value).padStart(2,'0'),escHtml:value=>String(value),
    document:{getElementById:element,querySelectorAll:()=>[]},window:{matchMedia:()=>({matches:false})},
    setTimeout:()=>1,clearTimeout(){},saveData:()=>events.push('save'),showToast:()=>events.push('toast')
  });
  for(const name of ['astrWeekIsPublishedFromData','astrWeekIsPublished','canReadAstrWeek','canReadAstrDispo','visiblePiquetsForWeek','rAstrPlanning','rAstrPiquets','renderDispoAgentBlock','exportPiquets','getPiquetActif'])load(c,planning,name);
  load(c,sync,'_rcCanMergeCachedDispo');
  return {c,wk,element,events};
}
for(const date of ['2027-01-01T18:00:00+01:00','2027-01-01T22:01:00+01:00',
  '2027-01-02T22:01:00+01:00','2027-01-04T10:00:00+01:00']){
  test('sans validation, seule la disponibilité personnelle apparaît : '+date,()=>{
    const h=harness();h.c.TODAY=new Date(date);h.c.rAstrPlanning();
    const html=h.element('astr-planning-grid').innerHTML;
    assert.match(html,/Alice Moi/);assert.doesNotMatch(html,/Bob Autre/);
    assert.match(html,/seules vos disponibilités/);assert.equal(h.element('astr-planning-filter').style.display,'none');
    assert.equal(h.c.visiblePiquetsForWeek(h.wk).length,0);assert.deepEqual(h.events,[]);
  });
}
for(const [dispos,piquets] of [[false,false],[true,false],[false,true],[true,true]]){
  test('publication explicite : disponibilités='+dispos+', piquets='+piquets,()=>{
    const h=harness();h.c.DISPOS_VALIDATED[h.wk]=dispos;h.c.PIQUETS_VALIDATED[h.wk]=piquets;
    const before=JSON.stringify(h.c.PIQUETS);h.c.rAstrPlanning();
    const html=h.element('astr-planning-grid').innerHTML;
    assert.equal(html.includes('Bob Autre'),dispos&&piquets);
    assert.equal(h.c.canReadAstrDispo(h.wk,'alice'),true);
    assert.equal(h.c.canReadAstrDispo(h.wk,'bob'),dispos&&piquets);
    assert.equal(JSON.stringify(h.c.PIQUETS),before);assert.deepEqual(h.events,[]);
  });
}
for(const role of ['lead','admin'])test(role+' : accès aux saisies avant toute validation, sans modifier la semaine',()=>{
  const h=harness(role),before=JSON.stringify([h.c.DISPOS,h.c.PIQUETS,h.c.DISPOS_VALIDATED,h.c.PIQUETS_VALIDATED]);
  h.c.rAstrPlanning();assert.match(h.element('astr-planning-grid').innerHTML,/Bob Autre/);
  assert.equal(h.c.canReadAstrWeek(h.wk),true);
  assert.equal(JSON.stringify([h.c.DISPOS,h.c.PIQUETS,h.c.DISPOS_VALIDATED,h.c.PIQUETS_VALIDATED]),before);
  assert.deepEqual(h.events,[]);
});
test('consulter une semaine passée ne la valide pas automatiquement',()=>{
  const h=harness();h.c.astrPlanningWeek=-1;h.c.rAstrPlanning();
  assert.doesNotMatch(h.element('astr-planning-grid').innerHTML,/Bob Autre/);
  assert.equal(h.c.DISPOS_VALIDATED[h.wk],undefined);assert.deepEqual(h.events,[]);
});
test('un ancien filtre équipe ne cache pas les disponibilités personnelles',()=>{
  const h=harness();h.c.astrPlanningFilter=new Set(['une-autre-equipe']);h.c.rAstrPlanning();
  assert.match(h.element('astr-planning-grid').innerHTML,/Alice Moi/);
});
test('une annulation de validation masque de nouveau le planning complet',()=>{
  const h=harness();h.c.DISPOS_VALIDATED[h.wk]=true;h.c.PIQUETS_VALIDATED[h.wk]=true;h.c.rAstrPlanning();
  assert.match(h.element('astr-planning-grid').innerHTML,/Bob Autre/);
  h.c.PIQUETS_VALIDATED[h.wk]=false;h.c.rAstrPlanning();
  assert.doesNotMatch(h.element('astr-planning-grid').innerHTML,/Bob Autre/);
});
test('accès direct à une grille autre agent : refus avant toute initialisation',()=>{
  const h=harness();const before=JSON.stringify(h.c.DISPOS);
  assert.equal(h.c.renderDispoAgentBlock('bob',h.wk,false,false,false,1,null),'');
  assert.equal(JSON.stringify(h.c.DISPOS),before);
});
test('les piquets non publiés restent masqués dans leur onglet, export et aide au départ',()=>{
  const h=harness(),before=JSON.stringify(h.c.PIQUETS);h.c.rAstrPiquets();
  assert.match(h.element('astr-piquet-content').innerHTML,/après validation/);
  assert.doesNotMatch(h.element('astr-piquet-content').innerHTML,/bob|alice|07:00/);
  h.c.exportPiquets();assert.equal(h.c.getPiquetActif(h.wk,'bob'),null);
  assert.equal(JSON.stringify(h.c.PIQUETS),before);
});
test('la copie locale des autres agents ne redevient pas une modification à envoyer',()=>{
  const h=harness(),station={_planningRead:{restricted:true},disposValidated:{},piquetsValidated:{}};
  assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'alice'),true);
  assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'bob'),false);
  station.disposValidated[h.wk]=true;assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'bob'),false);
  station.piquetsValidated[h.wk]=true;assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'bob'),true);
  delete station._planningRead;assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'bob'),true);
});
test('la lecture utilise la vue filtrée sans repli vers une lecture générale',()=>{
  const start=sync.indexOf('async function _rcFetchAllActiveRows('),end=sync.indexOf('function _rcCanMergeCachedDispo(',start);
  const fn=sync.slice(start,end);assert.match(fn,/RC_READ_REST\+query/);assert.doesNotMatch(fn,/RC_REST\+query/);
});
test('la validation existante publie la semaine et ses piquets sans changer les équipages',async()=>{
  const h=harness('lead');let pending;
  h.c.PERSONNEL_ONLINE_GATE=false;h.c.astrPiquetWeek=1;h.c.CD=()=>null;
  h.c.confirmModal=(_text,callback)=>{pending=callback();};h.c.rAstrPiquets=()=>{};
  load(h.c,planning,'validerPiquets');
  const before=JSON.stringify(h.c.PIQUETS);h.c.validerPiquets();await pending;
  assert.equal(h.c.DISPOS_VALIDATED[h.wk],true);assert.equal(h.c.PIQUETS_VALIDATED[h.wk],true);
  assert.equal(JSON.stringify(h.c.PIQUETS),before);
  h.c.isRespEquipe=()=>false;assert.equal(h.c.canReadAstrWeek(h.wk),true);
});
test('régression V65 : semaine du 28 décembre déjà validée sans ancien marqueur de piquets',()=>{
  const h=harness('agent','20261228');h.c.DISPOS_VALIDATED[h.wk]=true;h.c.astrPlanningWeek=0;
  const before=JSON.stringify([h.c.DISPOS,h.c.PIQUETS,h.c.DISPOS_VALIDATED,h.c.PIQUETS_VALIDATED]);
  h.c.rAstrPlanning();const html=h.element('astr-planning-grid').innerHTML;
  assert.match(html,/Alice Moi/);assert.match(html,/Bob Autre/);assert.match(html,/Semaine validée/);
  assert.match(html,/Lundi 28 décembre 2026/);
  assert.doesNotMatch(html,/seules vos disponibilités|planning complet sera visible/);
  assert.equal(h.c.visiblePiquetsForWeek(h.wk).length,1);
  assert.equal(h.c.canReadAstrDispo(h.wk,'alice'),true);
  assert.equal(JSON.stringify([h.c.DISPOS,h.c.PIQUETS,h.c.DISPOS_VALIDATED,h.c.PIQUETS_VALIDATED]),before);
  assert.deepEqual(h.events,[]);
});
for(const flag of [false,null])test('une invalidation explicite ne devient pas une validation historique : '+flag,()=>{
  const h=harness('agent','20261228');h.c.DISPOS_VALIDATED[h.wk]=true;h.c.PIQUETS_VALIDATED[h.wk]=flag;
  assert.equal(h.c.astrWeekIsPublished(h.wk),false);h.c.rAstrPlanning();
  assert.doesNotMatch(h.element('astr-planning-grid').innerHTML,/Bob Autre/);
});
for(const piquets of [[],{},null])test('aucune publication historique sans feuille de piquets : '+JSON.stringify(piquets),()=>{
  const h=harness('agent','20261228');h.c.DISPOS_VALIDATED[h.wk]=true;h.c.PIQUETS[h.wk]=piquets;
  assert.equal(h.c.astrWeekIsPublished(h.wk),false);
});
test('une ancienne semaine sans validation des disponibilités reste privée',()=>{
  const h=harness('agent','20261221');assert.equal(h.c.astrWeekIsPublished(h.wk),false);
  h.c.DISPOS_VALIDATED[h.wk]=true;assert.equal(h.c.astrWeekIsPublished(h.wk),true);
  delete h.c.DISPOS_VALIDATED[h.wk];assert.equal(h.c.astrWeekIsPublished(h.wk),false);
});
test('le 4 janvier ne devient jamais historique à la date courante',()=>{
  const h=harness();h.c.DISPOS_VALIDATED[h.wk]=true;h.c.TODAY=new Date('2027-02-01T10:00:00+01:00');
  h.c.astrPlanningWeek=-4;h.c.rAstrPlanning();assert.equal(h.c.astrWeekIsPublished(h.wk),false);
  assert.doesNotMatch(h.element('astr-planning-grid').innerHTML,/Bob Autre/);
});
test('le badge distingue la validation des disponibilités de la publication de la semaine',()=>{
  const h=harness();h.c.DISPOS_VALIDATED[h.wk]=true;h.c.rAstrPlanning();
  const html=h.element('astr-planning-grid').innerHTML;
  assert.match(html,/Disponibilités validées · piquets à valider/);assert.doesNotMatch(html,/Semaine validée/);
});
test('la fusion des copies locales suit aussi la compatibilité des semaines validées',()=>{
  const h=harness('agent','20261228'),station={_planningRead:{restricted:true},disposValidated:{[h.wk]:true},piquetsValidated:{},piquets:h.c.PIQUETS};
  assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'bob'),true);
  station.piquetsValidated[h.wk]=false;assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'bob'),false);
  assert.equal(h.c._rcCanMergeCachedDispo(station,h.wk,'alice'),true);
});
