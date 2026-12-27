const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const ast=read('modules/12-astreintes-js.js'),auth=read('modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js');
const code=read(process.env.AGAI_TEST_BUNDLE?'app.js':'modules/26-piquet-weekly-js.js');
const start=code.indexOf('// Aide au piquet VTU : aperçu complet avant confirmation, sans écraser l\'existant.');
const end=code.indexOf('// === MODULE:',start+10),moduleCode=code.slice(start,end<0?undefined:end);
function definition(source,name){const from=source.indexOf('function '+name+'(');assert.ok(from>=0,name);const begin=source.indexOf('{',from);let depth=0;for(let i=begin;i<source.length;i++){if(source[i]==='{')depth++;if(source[i]==='}'&&!--depth)return source.slice(from,i+1);}throw Error(name);}
const wk='20261228',days=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
const clone=v=>JSON.parse(JSON.stringify(v));
function harness(options={}){
 const people=[{l:'chief',nom:'Chef',prenom:'Fictif',grade:'Sergent',fonction:'Chef d’agrès',p:'not-to-retain'},
  {l:'driver',nom:'Conducteur',prenom:'Fictif',grade:'Sapeur'}];
 const slots={};for(let d=0;d<7;d++)for(let s=0;s<24;s++)slots[d+'_'+s]=d===2&&s<6;
 const old=options.clean?[]:[{engin:'VTU-01',jour:'Mercredi',debut:'00:00',fin:'06:00',chefAgres:'chief',conducteur:'driver',membres:[
  {login:'chief',role:'Chef d’agrès',hDebut:'00:00',hFin:'06:00'},{login:'driver',role:'Conducteur',hDebut:'00:00',hFin:'06:00'}]}];
 const config={weekStartDay:1,weekStartHour:7,granularity:60,engins:['VTU-01','VTU-02'],scheduleHistory:[{effectiveWeek:'00000000',weekStartHour:7,afternoonStart:13,eveningStart:19,nightStart:24}]};
 const team={id:'team',nom:'Equipe',membres:['chief','driver'],resp:'leader',granularity:60};
 let records=[{id:'CIS05__config__main',caserne:'CIS05',type:'config',data:{astrConfig:config,piquets:{[wk]:clone(old)},planningRotations:{[wk]:['team']},piquetsValidated:{}}},
  {id:'CIS05__equipe__team',caserne:'CIS05',type:'equipe',data:team},...people.map(p=>({id:'CIS05__user__'+p.l,caserne:'CIS05',type:'user',data:p})),
  ...people.map(p=>({id:'CIS05__dispo__'+wk+'__'+p.l,caserne:'CIS05',type:'dispo',data:{wk,login:p.l,slots:clone(slots)}}))];
 const target={innerHTML:'',querySelector:()=>null},calls=[],toasts=[],saves=[],confirmations=[];
 const context={CU:{l:'leader'},CURRENT_CASERNE_ID:'CIS05',PERSONNEL_ONLINE_GATE:true,ASTR_CONFIG:options.localGood?clone(config):{weekStartDay:1,weekStartHour:0,granularity:60,engins:['VTU-01','VTU-02','VTU-03']},
  USERS:clone(people),EQUIPES:[clone(team)],DISPOS:{[wk]:{chief:clone(slots),driver:clone(slots)}},PIQUETS:{[wk]:clone(old)},PIQUETS_VALIDATED:{},PLANNING_ROTATIONS:{[wk]:['team']},CASERNE_DATA:{},
  astrPiquetWeek:1,JOURS_FULL:days,Date,Map,Set,Promise,Intl,URLSearchParams,console,
  N:()=>new Date(2026,11,27,12),getMondayOfWeek:()=>new Date(2026,11,28,7),weekKey:()=>wk,
  isAdminModeActive:()=>false,isRespEquipe:()=>true,sortVehicleNames:list=>list.slice().sort(),piquetDepartureLabel:e=>e,
  isChefAgresByGrade:u=>u.grade==='Sergent',escHtml:v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  fullName:u=>u.nom+' '+(u.prenom||''),personnelCurrentRecord:l=>context.USERS.find(u=>u.l===l),
  personnelScheduleWindows:(_kind,r)=>r.windows||[],personnelScheduleLogins:(_kind,r)=>r.participants||[],
  document:{getElementById:id=>id==='pq-suggestions'?target:null,querySelectorAll:()=>[]},
  RC_REST:'https://fixture.invalid/rest/v1/records',_sbHeaders:{Authorization:'Bearer fixture-token'},_agaiAuthAccessToken:()=> 'fixture-token',
  _rcPendingDirty:new Set(),showToast:(...args)=>toasts.push(args),confirmModal:(text,callback)=>confirmations.push({text,callback}),
  logPiquetChange:()=>{},saveData:()=>saves.push('save'),cM:()=>{},rAstrPiquets:()=>{},addPiquet:()=>{},weekLabel:()=>wk,
  _agaiFetchWithTimeout:async(url,request)=>{
   calls.push({url,request});if(options.transport)return options.transport(url,request,clone(records));
   const q=new URL(url).searchParams;let selected=records.filter(r=>!r.deleted);
   if(q.has('id'))selected=selected.filter(r=>r.id===q.get('id').slice(3));
   if(q.has('caserne'))selected=selected.filter(r=>r.caserne===q.get('caserne').slice(3));
   if(q.get('type')==='eq.dispo')selected=selected.filter(r=>r.type==='dispo'&&r.data.wk===q.get('data->>wk')?.slice(3));
   if(q.get('type')==='in.(user,equipe)')selected=selected.filter(r=>['user','equipe'].includes(r.type));
   if(q.get('type')==='in.(formStag,formForm)')selected=selected.filter(r=>['formStag','formForm'].includes(r.type));
   const total=selected.length,offset=Number(q.get('offset'))||0;selected=selected.slice(offset,offset+500);
   return {ok:true,headers:{get:()=>selected.length?offset+'-'+(offset+selected.length-1)+'/'+total:'*/'+total},json:async()=>clone(selected)};
  }};
 context.CASERNE_DATA.CIS05={piquets:context.PIQUETS,dispos:context.DISPOS,astrConfig:context.ASTR_CONFIG};
 vm.createContext(context);
 for(const name of ['personnelIsoDate','personnelLocalDate','personnelCanOperateForPeriod'])vm.runInContext(definition(auth,name),context);
 for(const name of ['astrScheduleHistory','astrScheduleForWeek','astrPeriodsForWeek','validDispoGranularity','dispoGranularityFor','getSlotsPerDay',
  'equipeBelongsToCurrentCaserne','getEquipeRecordById','equipeCompositionForWeek','equipeForWeek','getEquipeOfUser','getEquipeById','sortEquipes','planningEquipeGroups',
  'timeToMin','piquetToAbsRangeIdx','hasConflitPiquet','personnelPlanningSlotRange','personnelPlanningSlotState','personnelPlanningCheckContext','personnelDispoSlotAllowed'])vm.runInContext(definition(ast,name),context);
 vm.runInContext(moduleCode,context);
  vm.runInContext(definition(ast,'validerPiquets'),context);
 return {c:context,target,calls,toasts,saves,confirmations,config,records:()=>records,setRecords:v=>{records=v;},before:()=>JSON.stringify(context.CASERNE_DATA),draft:()=>vm.runInContext('_pqWeeklyDraft',context),snapshot:()=>vm.runInContext('_pqWeeklySnapshot',context)};
}

test('la proposition en ligne lit les paramètres réels, exclut la nuit indisponible et conserve feuille, cache et références',async()=>{
 const h=harness(),before=h.before(),config=h.c.ASTR_CONFIG,users=h.c.USERS,piquets=h.c.PIQUETS;
 await h.c.suggestCreneaux(wk,'VTU-01',{reviewOnly:true});
 assert.ok(h.snapshot());assert.equal(h.snapshot().authoritative.rule.weekStartHour,7);assert.equal(h.snapshot().engins.length,2);
 assert.equal(h.snapshot().reviewOnly,true);assert.equal(h.before(),before);
 assert.equal(h.c.ASTR_CONFIG,config);assert.equal(h.c.USERS,users);assert.equal(h.c.PIQUETS,piquets);
 assert.match(h.target.innerHTML,/feuille actuelle conservée/);assert.doesNotMatch(h.target.innerHTML,/onclick="pqWeeklySaveWeek|onclick="applySuggestion/);
 assert.ok(h.draft().filter(s=>s.chief||s.driver).every(s=>s.jour==='Mercredi'&&s.debut>='07:00'&&s.fin<='13:00'));
 assert.ok(h.calls.every(x=>x.request.method==='GET'&&x.request.headers.Authorization==='Bearer fixture-token'));
 assert.equal(h.saves.length,0);await h.c.pqWeeklySaveWeek();assert.equal(h.saves.length,0);
});

test('une feuille incohérente bascule automatiquement en aperçu protégé',async()=>{
 const h=harness();await h.c.suggestCreneaux(wk,'VTU-01');assert.equal(h.snapshot().reviewOnly,true);assert.equal(h.snapshot().issues.length,1);
 assert.equal(h.snapshot().authoritative.users.some(u=>'p' in u),false);
});

test('absence de réglage, horaire absent, périodes invalides et catalogue vide bloquent sans valeurs de secours',async()=>{
 for(const change of [r=>r.filter(x=>x.type!=='config'),r=>{delete r[0].data.astrConfig.weekStartHour;return r;},
  r=>{r[0].data.astrConfig.engins=[];return r;},r=>{r[0].data.astrConfig.scheduleHistory[0].afternoonStart=6;return r;}]){
  const h=harness();h.setRecords(change(h.records()));const before=h.before();await h.c.suggestCreneaux(wk,'VTU-01');
  assert.equal(h.snapshot(),null);assert.match(h.target.innerHTML,/feuille actuelle est conservée/);assert.equal(h.before(),before);assert.equal(h.saves.length,0);
 }
});

test('panne ou réponse tronquée bloquent le calcul sans reprendre le cache local',async()=>{
 for(const transport of [async()=>({ok:false}),async()=>({ok:true,headers:{get:()=>null},json:async()=>[]})]){
  const h=harness({transport});await h.c.suggestCreneaux(wk,'VTU-01');assert.equal(h.snapshot(),null);assert.match(h.target.innerHTML,/conservée/);assert.equal(h.saves.length,0);
 }
});

test('un changement de compte pendant la lecture empêche tout aperçu tardif',async()=>{
 const releases=[];const h=harness({transport:async()=>new Promise(resolve=>{releases.push(resolve);})});const pending=h.c.suggestCreneaux(wk,'VTU-01');
 h.c.CU={l:'other'};for(const release of releases)release({ok:true,headers:{get:()=> '*/0'},json:async()=>[]});
 await pending;assert.equal(h.saves.length,0);assert.equal(h.snapshot(),null);
});

test('le contexte temporaire restaure les références et le cache même si le calcul échoue',async()=>{
 const h=harness(),snapshot=await h.c.pqPlanningLoad(wk),before=h.before(),config=h.c.ASTR_CONFIG;
 const cache=new Map([['original',{}]]);h.c.personnelPlanningCheckContext.cache=cache;
 assert.throws(()=>h.c.pqPlanningWith(snapshot,()=>{throw Error('fixture');}),/fixture/);
 assert.equal(h.before(),before);assert.equal(h.c.ASTR_CONFIG,config);assert.equal(h.c.personnelPlanningCheckContext.cache,cache);
});

test('les absences et formations bloquent les propositions malgré des disponibilités vertes',async()=>{
 for(const kind of ['absence','training']){
  const h=harness();if(kind==='absence')h.records().find(r=>r.type==='user'&&r.data.l==='chief').data._personnelPeriods=[{kind:'arret',start:'2026-12-28',end:'2027-01-03'}];
  else h.records().push({id:'CIS05__formStag__f',caserne:'CIS05',type:'formStag',data:{participants:['chief'],windows:[{start:new Date(2026,11,30,7).getTime(),end:new Date(2026,11,30,13).getTime()}]}});
  await h.c.suggestCreneaux(wk,'VTU-01',{reviewOnly:true});assert.ok(h.snapshot());assert.ok(h.draft().every(s=>s.chief!=='chief'&&s.driver!=='chief'));
 }
});

test('la granularité individuelle empêche de proposer une heure partiellement indisponible',async()=>{
 const h=harness();h.records().find(r=>r.type==='equipe').data.granularity=30;
 for(const row of h.records().filter(r=>r.type==='dispo')){row.data.slots={};for(let i=0;i<48;i++)row.data.slots['2_'+i]=i<12;row.data.slots['2_1']=false;}
 await h.c.suggestCreneaux(wk,'VTU-01',{reviewOnly:true});assert.ok(h.draft().filter(s=>s.chief||s.driver).every(s=>s.debut>='08:00'));
});

test('une nouvelle répartition VTU conserve les conflits avec un VPI existant',async()=>{
 const h=harness({clean:true});h.records()[0].data.astrConfig.engins.push('VPI');h.records()[0].data.piquets[wk]=[{engin:'VPI',jour:'Mercredi',debut:'07:00',fin:'13:00',chefAgres:'chief',conducteur:'driver'}];
 await h.c.suggestCreneaux(wk,'VTU-01',{reviewOnly:true});assert.ok(h.draft().every(s=>!s.chief&&!s.driver));assert.equal(h.saves.length,0);
});

test('les modifications locales non synchronisées ne sont ni appliquées ni perdues par l’aperçu',async()=>{
 const h=harness();h.c._rcPendingDirty.add('CIS05__dispo__'+wk+'__chief');h.c.DISPOS[wk].chief['2_0']=false;const before=h.before();
 await h.c.suggestCreneaux(wk,'VTU-01',{reviewOnly:true});assert.ok(h.snapshot());assert.equal(h.before(),before);assert.equal(h.saves.length,0);
});

test('une disponibilité changée entre aperçu et enregistrement annule tout',async()=>{
 const h=harness({clean:true,localGood:true});await h.c.suggestCreneaux(wk,'VTU-01');assert.equal(h.snapshot().reviewOnly,false);
 h.records().find(r=>r.type==='dispo'&&r.data.login==='chief').data.slots['2_0']=false;
 await h.c.pqWeeklySaveWeek();assert.equal(h.confirmations.length,0);assert.equal(h.saves.length,0);assert.match(h.toasts.at(-1)[0],/ont changé/);
});

test('la confirmation relit les données et conserve la feuille si elles ont changé',async()=>{
 const h=harness({clean:true,localGood:true});await h.c.suggestCreneaux(wk,'VTU-01');await h.c.pqWeeklySaveWeek();assert.equal(h.confirmations.length,1);
 h.records().find(r=>r.type==='dispo'&&r.data.login==='driver').data.slots['2_1']=false;
 await h.confirmations[0].callback();assert.equal(h.saves.length,0);assert.equal(h.c.PIQUETS[wk].length,0);
});

test('un ajout futur confirmé ajoute seulement les créneaux proposés après la seconde relecture',async()=>{
 const h=harness({clean:true,localGood:true});await h.c.suggestCreneaux(wk,'VTU-01');await h.c.pqWeeklySaveWeek();await h.confirmations[0].callback();
 assert.equal(h.saves.length,1);assert.ok(h.c.PIQUETS[wk].length);assert.ok(h.c.PIQUETS[wk].every(p=>p.jour==='Mercredi'&&p.debut>='07:00'&&p.fin<='13:00'));
});

test('la validation refuse la feuille existante incompatible et n’appelle aucun enregistrement',async()=>{
 const h=harness();const before=h.before();assert.equal(await h.c.pqPlanningValidateCurrent(wk,JSON.stringify(h.c.PIQUETS[wk])),false);
 assert.equal(h.before(),before);assert.equal(h.saves.length,0);assert.match(h.toasts.at(-1)[0],/heures non disponibles/);
});

test('le bouton de validation s’arrête avant confirmation lorsque la feuille contient une indisponibilité',async()=>{
 const h=harness();await h.c.validerPiquets();assert.equal(h.confirmations.length,0);assert.equal(h.saves.length,0);
 assert.match(h.toasts.at(-1)[0],/heures non disponibles/);
});
