const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),file=process.env.AGAI_TEST_BUNDLE?'app.js':'modules/26-piquet-weekly-js.js';
const raw=fs.readFileSync(path.join(root,file),'utf8'),start=raw.indexOf('// Aide au piquet VTU :'),end=raw.indexOf('// === MODULE:',start+10),source=raw.slice(start,end<0?undefined:end);
const days=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'],wk='20261228';
function fixture(users,gran=60,engins=['VTU-01']){
 const dispos=Object.fromEntries(users.map(u=>[u.l,{}]));
 const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
 const c={USERS:users,DISPOS:{[wk]:dispos},PIQUETS:{[wk]:[]},PIQUETS_VALIDATED:{},PLANNING_ROTATIONS:{[wk]:['forte','faible']},
  CURRENT_CASERNE_ID:'CIS05',PERSONNEL_ONLINE_GATE:false,astrPiquetWeek:1,ASTR_CONFIG:{granularity:gran,weekStartHour:7,engins},JOURS_FULL:days,
  astrScheduleForWeek:()=>({weekStartHour:7,morningStart:7,afternoonStart:13,eveningStart:19,nightStart:24}),
  astrPeriodsForWeek:()=>[{label:'Matin',from:420,to:780},{label:'Après-midi',from:780,to:1140},{label:'Soir',from:1140,to:1440},{label:'Nuit',from:1440,to:1860}],
  getSlotsPerDay:()=>1440/gran,sortVehicleNames:a=>a.slice().sort(),piquetDepartureLabel:e=>e,
  planningEquipeGroups:()=>['forte','faible','renfort'].map(id=>({eq:{id}})),getEquipeOfUser:l=>({id:users.find(u=>u.l===l).tier||'renfort'}),
  isChefAgresByGrade:u=>!!u.chief,personnelDispoSlotAllowed:()=>true,hasConflitPiquet:()=>false,
  piquetToAbsRangeIdx:(di,a,b)=>{const x=minutes(a),y=minutes(b);return [di*1440+x,di*1440+y+(y<=x?1440:0)];},timeToMin:minutes,
  isAdminModeActive:()=>true,isRespEquipe:()=>true,getMondayOfWeek:()=>new Date(2026,11,28),weekKey:()=>wk,
  escHtml:String,fullName:u=>u.l,showToast:()=>{},logPiquetChange:()=>{},saveData:()=>{},cM:()=>{},rAstrPiquets:()=>{},confirmModal:()=>{},
  document:{getElementById:()=>null}};
 vm.createContext(c);vm.runInContext(source,c);
 const allow=(login,from,to,day=0)=>{for(let m=from*60;m<to*60;m+=gran)dispos[login][day+'_'+((m-420)/gran)]=true;};
 const plan=()=>c.pqDraftPlan(wk,engins);
 function membersAt(draft,from,engin='VTU-01',day=0){
  const at=day*1440+from*60,out=[];
  for(const s of draft.filter(s=>s.engin===engin&&s.jour===days[day]))for(const role of ['chief','driver']){
   if(!s[role])continue;const r=c.pqWeeklyRange({wk,jour:s.jour,debut:(role==='chief'?s.chiefHDebut:s.driverHDebut)||s.debut,fin:(role==='chief'?s.chiefHFin:s.driverHFin)||s.fin});
   if(r[0]<=at&&r[1]>at)out.push({login:s[role],role});
  }return out;
 }
 return {c,dispos,allow,plan,membersAt};
}
const people=[{l:'cf',chief:true,tier:'forte'},{l:'df',tier:'forte'},{l:'cb',chief:true,tier:'faible'},{l:'db',tier:'faible'}];
const role=(h,d,time,r)=>h.membersAt(d,time).find(m=>m.role===r)?.login;

test('un binôme faible commencé reste deux heures avant le retour de la forte',()=>{
 const h=fixture(people);h.allow('cb',7,13);h.allow('db',7,13);h.allow('cf',8,13);h.allow('df',8,13);
 const d=h.plan();assert.equal(role(h,d,7,'chief'),'cb');assert.equal(role(h,d,8,'chief'),'cb');assert.equal(role(h,d,9,'chief'),'cf');
 assert.ok(d.filter(s=>s.chief==='cb').every(s=>!s.shortCrew));
});

test('un binôme de deux heures est préféré à une forte disponible une seule heure',()=>{
 const h=fixture(people);for(const l of ['cb','db'])h.allow(l,7,13);for(const l of ['cf','df'])h.allow(l,7,8);
 const d=h.plan();assert.equal(role(h,d,7,'chief'),'cb');assert.equal(role(h,d,8,'chief'),'cb');assert.equal(role(h,d,7,'driver'),'db');
});

test('parmi les binômes tenant deux heures, forte puis faible restent prioritaires',()=>{
 const h=fixture([...people,{l:'cr',chief:true},{l:'dr'}]);for(const u of h.c.USERS)h.allow(u.l,7,13);
 const d=h.plan();assert.equal(role(h,d,7,'chief'),'cf');assert.equal(role(h,d,7,'driver'),'df');
 for(const l of ['cf','df'])h.dispos[l]={};h.c.DISPOS[wk]=h.dispos;
 const second=h.plan();assert.equal(role(h,second,7,'chief'),'cb');assert.equal(role(h,second,7,'driver'),'db');
});

test('le maintien se prolonge après deux heures sans créer de relève inutile',()=>{
 const h=fixture(people);for(const u of people)h.allow(u.l,7,19);const d=h.plan();
 assert.ok(d.filter(s=>s.jour==='Lundi'&&s.state==='ready').every(s=>s.chief==='cf'&&s.driver==='df'));
});

test('une limite matin/après-midi ne coupe pas le maintien de deux heures',()=>{
 const h=fixture(people);for(const l of ['cb','db'])h.allow(l,12,19);for(const l of ['cf','df'])h.allow(l,13,19);
 const d=h.plan();assert.equal(role(h,d,12,'chief'),'cb');assert.equal(role(h,d,13,'chief'),'cb');assert.equal(role(h,d,14,'chief'),'cf');
 assert.ok(d.filter(s=>s.chief==='cb').every(s=>s.crewDurationMinutes===120&&!s.shortCrew));
});

test('un binôme disponible une heure reste à compléter sans affectation automatique',()=>{
 const h=fixture(people.slice(0,2));h.allow('cf',7,8);h.allow('df',7,8);const before=JSON.stringify(h.c.PIQUETS),d=h.plan();
 assert.equal(h.membersAt(d,7).length,0);assert.equal(h.membersAt(d,8).length,0);
 const unfilled=d.find(s=>s.minimumDurationUnfilled);assert.equal(unfilled.state,'empty');assert.equal(unfilled.omittedCrewMinutes,60);
 const target={innerHTML:'',querySelector:()=>null};h.c.document.getElementById=id=>id==='pq-suggestions'?target:null;h.c.suggestCreneaux(wk,'VTU-01');
 assert.match(target.innerHTML,/À compléter/);assert.match(target.innerHTML,/60 min/);assert.match(target.innerHTML,/Aucune affectation automatique/);
 assert.doesNotMatch(target.innerHTML,/onclick="pqWeeklySaveWeek/);assert.equal(h.c.pqWeeklyWrites().entries.length,0);assert.equal(JSON.stringify(h.c.PIQUETS),before);
});

test('deux heures correspondent à quatre cases pour une granularité de trente minutes',()=>{
 const h=fixture(people,30);for(const l of ['cb','db'])h.allow(l,7,13);for(const l of ['cf','df'])h.allow(l,7.5,13);
 const d=h.plan();assert.equal(role(h,d,8.5,'chief'),'cb');assert.equal(role(h,d,9,'chief'),'cf');
});

test('un binôme commencé à six heures peut terminer ses deux heures après la relève de sept heures',()=>{
 const h=fixture(people);
 for(const l of ['cb','db']){h.allow(l,30,31);h.allow(l,7,13,1);}
 for(const l of ['cf','df'])h.allow(l,7,13,1);
 const d=h.plan();
 assert.equal(h.membersAt(d,30,'VTU-01',0).find(m=>m.role==='chief')?.login,'cb');
 assert.equal(h.membersAt(d,7,'VTU-01',1).find(m=>m.role==='chief')?.login,'cb');
 assert.equal(h.membersAt(d,8,'VTU-01',1).find(m=>m.role==='chief')?.login,'cf');
 assert.ok(d.filter(s=>s.chief==='cb'&&s.driver==='db').every(s=>!s.shortCrew));
});

test('le binôme commencé garde ses deux heures avant une répartition différente des chefs',()=>{
 const users=[{l:'ca',chief:true,tier:'forte'},{l:'cb',chief:true,tier:'faible'},{l:'d1'},{l:'d2'}],h=fixture(users,60,['VTU-01','VTU-02']);
 for(const l of ['ca','cb'])h.allow(l,7,13);for(const l of ['d1','d2'])h.allow(l,8,13);
 const d=h.plan();assert.equal(h.membersAt(d,7).length,2);
 assert.equal(h.membersAt(d,8,'VTU-01').length,2);
 assert.deepEqual(h.membersAt(d,8,'VTU-01'),h.membersAt(d,7,'VTU-01'));
 assert.equal(h.membersAt(d,9,'VTU-01').length,2);assert.equal(h.membersAt(d,9,'VTU-02').length,2);
 const all=[...h.membersAt(d,9,'VTU-01'),...h.membersAt(d,9,'VTU-02')];assert.equal(new Set(all.map(m=>m.login)).size,4);
});

test('des disponibilités morcelées ne créent ni binôme court, ni indisponibilité, ni doublon',()=>{
 const users=[...people,{l:'cr',chief:true},{l:'dr'}];
 for(let seed=1;seed<=12;seed++){
  const h=fixture(users,60,['VTU-01','VTU-02']);let state=seed;
  for(let i=0;i<24;i++)for(const u of users){state=(Math.imul(state,1664525)+1013904223)>>>0;if(state%3)h.dispos[u.l]['0_'+i]=true;}
  const before=JSON.stringify({p:h.c.PIQUETS,d:h.c.DISPOS}),d=h.plan();
  for(let i=0;i<24;i++){
   const available=users.filter(u=>h.dispos[u.l]['0_'+i]),expected=Math.min(2,Math.floor(available.length/2),available.filter(u=>u.chief).length);
   const crews=['VTU-01','VTU-02'].map(e=>h.membersAt(d,7+i,e)),members=crews.flat();
   assert.ok(crews.filter(c=>c.length===2).length<=expected,'capacité réelle, cas '+seed+', heure '+i);
   assert.equal(new Set(members.map(m=>m.login)).size,members.length);
   assert.ok(members.every(m=>available.some(u=>u.l===m.login)));
  }
  assert.ok(d.some(s=>s.crewDurationMinutes>=120),'les binômes longs disponibles restent proposés');
  assert.ok(d.every(s=>!s.shortCrew&&(!s.crewDurationMinutes||s.crewDurationMinutes>=120)));
  assert.equal(JSON.stringify({p:h.c.PIQUETS,d:h.c.DISPOS}),before);
 }
});

test('retirer une heure de binôme laisse les présences partielles réelles autour intactes',()=>{
 const h=fixture(people.slice(0,2));h.allow('cf',11,12);h.allow('df',7,13);const d=h.plan();
 assert.deepEqual(h.membersAt(d,7),[{login:'df',role:'driver'}]);
 assert.equal(h.membersAt(d,11).length,0);
 assert.deepEqual(h.membersAt(d,12),[{login:'df',role:'driver'}]);
 assert.ok(d.some(s=>s.debut==='11:00'&&s.fin==='12:00'&&s.minimumDurationUnfilled));
});

test('une présence de quatre-vingt-dix minutes reste à compléter, deux heures exactes sont proposées',()=>{
 const h=fixture(people.slice(0,2),30);for(const l of ['cf','df'])h.allow(l,7,8.5);
 let d=h.plan();assert.ok(d.some(s=>s.minimumDurationUnfilled&&s.omittedCrewMinutes===90));assert.equal(h.membersAt(d,7).length,0);
 for(const l of ['cf','df'])h.allow(l,8.5,9);d=h.plan();assert.equal(h.membersAt(d,7).length,2);assert.equal(h.membersAt(d,8.5).length,2);
 assert.ok(d.filter(s=>s.chief&&s.driver).every(s=>s.crewDurationMinutes===120));
});

test('un piquet existant d’une heure reste intact pendant la nouvelle préparation',()=>{
 const h=fixture(people.slice(0,2));for(const l of ['cf','df'])h.allow(l,7,8);
 h.c.PIQUETS[wk]=[{engin:'VTU-01',jour:'Lundi',debut:'07:00',fin:'08:00',chefAgres:'cf',conducteur:'df'}];
 const before=JSON.stringify(h.c.PIQUETS),d=h.plan();assert.equal(JSON.stringify(h.c.PIQUETS),before);
 assert.ok(d.some(s=>s.state==='existing'&&s.debut==='07:00'&&s.fin==='08:00'));
});

test('le responsable peut compléter manuellement une plage laissée vide sans enregistrement automatique',()=>{
 const h=fixture(people.slice(0,2));for(const l of ['cf','df'])h.allow(l,7,8);
 const target={innerHTML:'',querySelector:()=>null};h.c.document.getElementById=id=>id==='pq-suggestions'?target:null;
 h.c.suggestCreneaux(wk,'VTU-01');const d=vm.runInContext('_pqWeeklyDraft',h.c),index=d.findIndex(s=>s.minimumDurationUnfilled);
 h.c.pqWeeklySetChoice(index,'chief','cf');h.c.pqWeeklySetChoice(index,'driver','df');
 assert.equal(d[index].state,'ready');assert.equal(d[index].shortCrew,true);assert.equal(d[index].minimumDurationUnfilled,false);
 assert.equal(h.c.pqWeeklyWrites().entries.length,1);assert.equal(h.c.PIQUETS[wk].length,0);
});

test('les chefs capables de tenir deux heures sont répartis entre les deux départs',()=>{
 const users=[{l:'ca',chief:true,tier:'forte'},{l:'cb',chief:true,tier:'forte'},
  {l:'court',chief:true,tier:'faible'},{l:'d1'},{l:'d2'}],h=fixture(users,60,['VTU-01','VTU-02']);
 for(const l of ['ca','cb','d1','d2'])h.allow(l,7,13);h.allow('court',7,8);
 const d=h.plan();
 for(const e of ['VTU-01','VTU-02']){assert.equal(h.membersAt(d,7,e).length,2);assert.equal(h.membersAt(d,8,e).length,2);}
 assert.ok(d.filter(s=>s.chief&&s.driver).every(s=>s.crewDurationMinutes>=120));
 assert.ok(d.every(s=>s.chief!=='court'&&s.driver!=='court'));
});
