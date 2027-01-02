const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
process.env.TZ='Europe/Paris';
const root=path.join(__dirname,'..'),bundle=process.env.AGAI_TEST_BUNDLE==='1';
const source=fs.readFileSync(path.join(root,bundle?'app.js':'modules/21-astreinte-tel-js.js'),'utf8');
const start=source.indexOf('const ASTRTEL_JOURS_SEMAINE='),end=source.indexOf('function astrTelSaveParams(){',start);
assert.ok(start>=0&&end>start);
function setup(){
 const timers=new Map(),saved=[],elements=new Map();let sequence=0;
 const users=[{l:'formation.test',nom:'Formation',prenom:'Test',responsableFormation:true,rights:["Prise d'appel",'Interventions',"Chef d'agrès",'Formation']}];
 const station={users,astrTelData:{'formation.test_2026_11':{3:12.5},'formation.test_2027_0':{1:24}},astrTelDuties:[{id:'d',mode:'person',login:'formation.test',start:'2028-12-31T08:00:00+01:00',end:'2029-01-01T08:00:00+01:00',_hoursApplied:[{y:2028,m:11,d:31,h:16},{y:2029,m:0,d:1,h:8}]}],astrTelParams:{quota:1000}};
 const node=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',value:'',style:{setProperty(){}},classList:{add(){},remove(){}}});return elements.get(id);};
 class FixedDate extends Date{constructor(...args){super(...(args.length?args:['2027-01-02T10:00:00+01:00']));}}
 const c=vm.createContext({Date:FixedDate,console,USERS:users,CASERNE_DATA:{CIS05:station},CURRENT_CASERNE_ID:'CIS05',CU:users[0],AGAI_CHIEF_PHONE_HOURS:{'chief.test_2019_6':{1:24}},
  QUOTA_ASTREINTE_TEL_H:1000,USE_RECORDS:false,_jbEditLock:0,
  document:{getElementById:node,querySelectorAll:()=>[]},
  setTimeout:fn=>{timers.set(++sequence,fn);return sequence;},clearTimeout:id=>timers.delete(id),
  isSuperAdmin:()=>true,isChefOuAdjoint:()=>true,isAdminModeActive:()=>true,hasAdministrativeAccount:()=>false,initCaserneData(){},
  getJoursFeries:()=>new Set(),pad:value=>String(value).padStart(2,'0'),escHtml:value=>String(value),showToast(){},
  saveData:()=>saved.push(structuredClone(station)),syncCaserneContext(){},getStatsTaux:()=>({astrTel:5}),dureeMinutesHHMM:()=>{throw Error('colonne pondérée retirée');},
  window:{requestAnimationFrame:fn=>fn()}
 });
 vm.runInContext(source.slice(start,end),c);
 return {c,station,users,node,timers,saved,get:key=>vm.runInContext(key,c)};
}
test('choix d’une année passée ou future dans les deux vues, sans sauvegarde métier',()=>{
 const h=setup(),before=JSON.stringify(h.station);
 for(const sub of ['tableau','recap'])for(const year of [2019,2026,2027,2035,2111]){
  h.c.astrTelShowSub(sub,null);h.c.astrTelSetAnnee(year);
  assert.equal(h.get('astrTelAnnee'),year);assert.equal(h.node('astrtel-annee-input').value,String(year));
  assert.equal(h.node('astrtel-annee-label').textContent,String(year));
  assert.equal(h.node('astrtel-nav').style.display,sub==='tableau'?'flex':'none');
 }
 assert.equal(h.saved.length,0);assert.equal(JSON.stringify(h.station),before);
});
test('les années des heures et permanences historiques restent proposées',()=>{
 const h=setup();h.c.astrTelSetAnnee(2035);
 assert.deepEqual(Array.from(h.c.astrTelKnownYears()),[2019,2026,2027,2028,2029,2035]);
 assert.match(h.node('astrtel-annees-connues').innerHTML,/value="2026"/);
});
test('navigation décembre-janvier et février bissextile : année et récapitulatif cohérents',()=>{
 const h=setup();vm.runInContext('astrTelAnnee=2026;astrTelMois=11',h.c);h.c.astrTelNavMois(1);
 assert.equal(h.get('astrTelAnnee'),2027);assert.equal(h.get('astrTelMois'),0);
 assert.equal(h.node('astrtel-annee-label').textContent,'2027');
 h.c.astrTelNavMois(-1);assert.equal(h.get('astrTelAnnee'),2026);
 assert.equal(h.c.astrTelNbJours(2028,1),29);assert.equal(h.c.astrTelNbJours(2027,1),28);
});
test('une saisie en attente reste dans son mois et son année lors du changement de période',()=>{
 for(const next of ['year','month','recap']){
  const h=setup();vm.runInContext('astrTelAnnee=2026;astrTelMois=11',h.c);
  const input={dataset:{login:'formation.test',year:'2026',month:'11',day:'3'},value:'08:30',defaultValue:'12:30',parentElement:null};
  h.c.astrTelScheduleSave(input);const lateCallback=[...h.timers.values()][0];
  if(next==='year')h.c.astrTelSetAnnee(2028);
  if(next==='month')h.c.astrTelNavMois(1);
  if(next==='recap')h.c.astrTelShowSub('recap',null);
  assert.equal(h.station.astrTelData['formation.test_2026_11'][3],8.5);
  assert.equal(h.station.astrTelData['formation.test_2028_0'],undefined);
  assert.equal(h.station.astrTelData['formation.test_2027_0'][3],undefined);
  lateCallback();assert.equal(h.saved.length,1,'une ancienne temporisation ne crée pas une autre saisie');
 }
});
test('récapitulatif en heures réelles, quota et restant sans colonne pondérée',()=>{
 const h=setup();h.c.astrTelSetAnnee(2026);h.c.astrTelShowSub('recap',null);
 const html=h.node('astrtel-recap-body').innerHTML;
 assert.doesNotMatch(html,/pondéré|pondere|Taux pondéré/i);assert.match(html,/12:30/);assert.match(html,/987:30/);
 assert.equal((html.match(/<th\b/g)||[]).length,16);assert.equal(h.c.astrTelTotalAnnee('formation.test',2026),12.5);
 h.c.astrTelSetAnnee(2027);assert.equal(h.c.astrTelTotalAnnee('formation.test',2027),24);
 assert.equal(h.saved.length,0);
});
test('le responsable reste sélectionnable pour l’astreinte avec son même compte opérationnel',()=>{
 const h=setup(),before=JSON.stringify(h.users);h.c.astrTelSetAnnee(2027);
 assert.equal(h.c.astrTelRosterUsers().find(u=>u.l==='formation.test'),h.users[0]);
 assert.equal(JSON.stringify(h.users),before);
 assert.match(h.node('astrtel-grid').innerHTML,/data-login="formation.test" data-year="2027" data-month="0"/);
});
test('année invalide : pas de navigation ni écriture',()=>{
 const h=setup(),before=h.get('astrTelAnnee');
 for(const value of ['',0,999,10000,2027.5,'NaN'])h.c.astrTelSetAnnee(value);
 assert.equal(h.get('astrTelAnnee'),before);assert.equal(h.saved.length,0);
});

