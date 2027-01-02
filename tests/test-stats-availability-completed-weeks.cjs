const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const stats=read(process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/14-stats-js.js');
const a=stats.indexOf('function statsAvailabilityWeekIncluded('),b=stats.indexOf('function rStatsHeader(',a);assert.ok(a>=0&&b>a);
const astr=read('modules/12-astreintes-js.js'),published=astr.slice(astr.indexOf('function astrWeekIsPublished('),astr.indexOf('function canReadAstrWeek('));
const weekFns=astr.slice(astr.indexOf('function getMondayOfWeek('),astr.indexOf('function weekKey('));
function setup(){
  const pad=value=>String(value).padStart(2,'0');
  const ctx={stAnnee:2027,stMois:0,IVS:[],USERS:[{l:'agent.test',nom:'Agent',prenom:'Fictif',grade:'Sergent'}],
    DISPOS:{20261228:{'agent.test':{'4_0':1,'4_1':1}},20270104:{'agent.test':{'0_0':1,'0_1':1,'0_2':1}},
      20270111:{'agent.test':Object.fromEntries(Array.from({length:48},(_,i)=>['0_'+i,1]))},
      20270621:{'agent.test':Object.fromEntries(Array.from({length:48},(_,i)=>['0_'+i,1]))}},
    PIQUETS:{20261228:[{jour:'Vendredi',debut:'07:00',fin:'09:00',membres:[{login:'agent.test'}]}],
      20270104:[{jour:'Lundi',debut:'07:00',fin:'10:00',membres:[{login:'agent.test'}]}],
      20270111:[{jour:'Lundi',debut:'07:00',fin:'23:00',membres:[{login:'agent.test'}]}],
      20270621:[{jour:'Lundi',debut:'07:00',fin:'23:00',membres:[{login:'agent.test'}]}]},
    DISPOS_VALIDATED:{20270104:true,20270111:true,20270621:true},PIQUETS_VALIDATED:{20270104:true,20270111:true,20270621:true},
    ASTR_CONFIG:{granularity:60,weekStartDay:1,weekStartHour:7},getEquipeOfUser:()=>({granularity:30}),
    N:()=>new Date(2027,0,6,12),astrScheduleForWeek:()=>({weekStartHour:7}),
    weekKey:d=>d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate()),
    isInterventionPersonnelComptabilisee:()=>true,pad,fullName:u=>u.nom+' '+u.prenom,gradeAbbr:g=>g,
    ST_MOIS:['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'],
    JOURS_FULL:['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'],
    jourLabel:i=>ctx.JOURS_FULL[i],timeToMin:value=>{const [h,m]=value.split(':').map(Number);return h*60+m;},Date
  };
  vm.createContext(ctx);vm.runInContext(published+weekFns+stats.slice(a,b),ctx);return ctx;
}
test('les semaines terminées sont conservées même si aucun marqueur de validation ancien n’existe',()=>{
  const c=setup();assert.equal(c.statsAvailabilityWeekIncluded('20261228'),true);assert.equal(c.statsAvailabilityWeekIncluded('20261221'),true);
});
test('la semaine en cours exige la validation du planning et des piquets',()=>{
  const c=setup();assert.equal(c.statsAvailabilityWeekIncluded('20270104'),true);
  delete c.PIQUETS_VALIDATED['20270104'];assert.equal(c.statsAvailabilityWeekIncluded('20270104'),false);
  c.PIQUETS_VALIDATED['20270104']=true;delete c.DISPOS_VALIDATED['20270104'];assert.equal(c.statsAvailabilityWeekIncluded('20270104'),false);
});
test('aucune semaine future, même déjà validée, ne gonfle les statistiques du semestre',()=>{
  const c=setup();assert.equal(c.statsAvailabilityWeekIncluded('20270111'),false);assert.equal(c.statsAvailabilityWeekIncluded('20270621'),false);
  assert.equal(c.statsAvailabilityWeekIncluded('20280103'),false);
});
test('le passage à la semaine suivante respecte l’heure de début du planning',()=>{
  const c=setup();c.N=()=>new Date(2027,0,11,6,59);assert.equal(c.statsAvailabilityWeekIncluded('20270111'),false);
  c.N=()=>new Date(2027,0,11,7);assert.equal(c.statsAvailabilityWeekIncluded('20270111'),true);
  delete c.PIQUETS_VALIDATED['20270111'];assert.equal(c.statsAvailabilityWeekIncluded('20270111'),false);
  assert.equal(c.statsAvailabilityWeekIncluded('20270104'),true);
});
test('clés invalides et dates impossibles refusées sans confondre les années',()=>{
  const c=setup();for(const key of ['',null,'_log','20270230','20261301','20270001'])assert.equal(c.statsAvailabilityWeekIncluded(key),false,String(key));
  c.N=()=>new Date(2028,2,6,12);assert.equal(c.statsAvailabilityWeekIncluded('20280229'),true);
});
test('les tableaux jour et mois partagent le même périmètre, sans modifier les saisies ni piquets',()=>{
  const c=setup(),before=JSON.stringify({d:c.DISPOS,p:c.PIQUETS,dv:c.DISPOS_VALIDATED,pv:c.PIQUETS_VALIDATED});
  const html=c.rStatsPersonnel('pers-dispos');
  assert.equal((html.match(/02:30/g)||[]).length,3,'60 minutes de la semaine terminée + 90 de la semaine actuelle validée');
  assert.equal((html.match(/05:00/g)||[]).length,3,'2 heures de piquet passé + 3 heures du planning actuel validé');
  assert.doesNotMatch(html,/24:00|48:00|16:00/,'les semaines futures du semestre sont absentes des totaux');
  assert.equal(JSON.stringify({d:c.DISPOS,p:c.PIQUETS,dv:c.DISPOS_VALIDATED,pv:c.PIQUETS_VALIDATED}),before);
});
test('le retrait de validation de la semaine actuelle la retire des deux tableaux',()=>{
  const c=setup();c.PIQUETS_VALIDATED['20270104']=false;const html=c.rStatsPersonnel('pers-dispos');
  assert.equal((html.match(/01:00/g)||[]).length,4);assert.equal((html.match(/02:00/g)||[]).length,4);assert.doesNotMatch(html,/02:30|05:00/);
});
test('une année future ne compte pas les saisies anticipées',()=>{
  const c=setup();c.stAnnee=2028;c.DISPOS['20280103']={'agent.test':{'0_0':1}};c.PIQUETS_VALIDATED['20280103']=true;c.DISPOS_VALIDATED['20280103']=true;
  const html=c.rStatsPersonnel('pers-dispos');assert.doesNotMatch(html,/00:30|01:00|02:30|05:00/);
});
