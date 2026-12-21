const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/14-stats-js.js'),'utf8');
function extract(name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
  const open=source.indexOf('{',start);let depth=0;
  for(let i=open;i<source.length;i++){
    if(source[i]==='{')depth++;
    else if(source[i]==='}'&&!--depth)return source.slice(start,i+1);
  }
  throw Error('Fonction incomplète : '+name);
}
function setup(month,periods,options={}){
  const user={l:'agent',nom:'Agent',prenom:'Test',grade:'Sapeur'};
  const activities=[
    {date:'2026-11-24',minutes:60},
    {date:'2026-11-26',minutes:60},
    {date:'2026-12-01',minutes:60}
  ];
  const c=vm.createContext({
    Date,Number,String,Object,Array,Math,encodeURIComponent,
    CURRENT_CASERNE_ID:'CIS05',USERS:[user],IVS:[],statsIndemnityAgents:()=>[user],
    ST_MOIS:['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'],
    indemnityPeriodRows:()=>({status:'ready',rows:periods}),
    getStatsTaux:()=>({actSvc:100,astrTel:5}),
    actGetData:()=>activities,activityIsFraisAdministratifs:()=>false,
    statsActivityRecordedMinutes:a=>a.minutes,activityParticipantLogins:()=>['agent'],
    fmpaGetData:()=>[],formStagGetData:()=>[],formFormGetData:()=>[],astrTelGetMonth:()=>({}),
    indemnityScaleForDate:()=>({rates:{sapeur:10}}),personnelGradeForDate:u=>u.grade,
    indemnityGradeGroup:()=> 'sapeur',fullName:u=>u.nom+' '+u.prenom,
    adminExportMinutesHHMM:mins=>String(mins),indemnityEuro:n=>String(n),
    escHtml:s=>String(s),indemnityAgentDailyDetailHTML:()=>'',isSuperAdmin:()=>!!options.superAdmin,
  });
  vm.runInContext('let stAnnee=2026,stMois='+month+',statsIndemnitySelectedLogin="",statsIndemnityDailyDetails={},indemnityCurrentSnapshot=null;',c);
  for(const name of ['indemnityMonthKey','indemnityMonthEnd','indemnityPreviousMonth','indemnityPeriodBounds','rStatsIndemnites'])vm.runInContext(extract(name),c);
  return {c,render:()=>c.rStatsIndemnites(),snapshot:()=>vm.runInContext('indemnityCurrentSnapshot',c)};
}

test('coupure au 25 : novembre finit le 25 et décembre commence le 26, sans double compte',()=>{
  const periods={'2026-11':{close_on:'2026-11-25',status:'planned'},'2026-12':{close_on:'2026-12-31',status:'planned'}};
  const november=setup(11,periods);november.render();
  assert.equal(november.snapshot().start,'2026-11-01');
  assert.equal(november.snapshot().end,'2026-11-25');
  assert.equal(november.snapshot().rows[0].values.ac.minutes,60);
  const december=setup(12,periods);december.render();
  assert.equal(december.snapshot().start,'2026-11-26');
  assert.equal(december.snapshot().rows[0].values.ac.minutes,120);
});

test('une période validée affiche le montant figé, même si les sources ont changé',()=>{
  const frozen={caserneId:'CIS05',month:'2026-11',start:'2026-11-01',end:'2026-11-25',
    rows:[{user:{l:'agent',nom:'Agent',prenom:'Test',grade:'Sapeur'},
      values:{ac:{minutes:30,amount:5}},daily:{'2026-11-24':{ac:{minutes:30,amount:5,grades:['Sapeur']}}}}]};
  const periods={'2026-11':{close_on:'2026-11-25',status:'validated',snapshot:frozen}};
  const november=setup(11,periods),html=november.render();
  assert.equal(november.snapshot(),null);
  assert.match(html,/Montants figés/);
  assert.match(html,/>5</);
  const year=setup(0,periods),annualHtml=year.render();
  assert.match(annualHtml,/>25</); // 5 € figés en novembre + 20 € encore calculés du 26/11 au 31/12.
});

test('une coupure de décembre reporte le reliquat sur janvier de l’année suivante',()=>{
  const h=setup(1,{'2025-12':{close_on:'2025-12-25',status:'planned'}});
  const bounds=h.c.indemnityPeriodBounds(2026,1,{'2025-12':{close_on:'2025-12-25'}});
  assert.equal(bounds.start,'2025-12-26');
  assert.equal(bounds.end,'2026-01-31');
});

test('le superadmin trouve la clôture depuis la vue annuelle et la date après le choix du mois',()=>{
  const annual=setup(0,{}, {superAdmin:true}).render();
  assert.match(annual,/Clôture des interventions pour les indemnités/);
  assert.match(annual,/id="indem-month-to-close"/);
  assert.match(annual,/Choisir la date de clôture/);
  assert.doesNotMatch(annual,/id="indem-close-on"/);
  const monthly=setup(11,{}, {superAdmin:true}).render();
  assert.match(monthly,/Date de clôture des indemnités/);
  assert.match(monthly,/id="indem-close-on"/);
  assert.match(monthly,/Enregistrer la date/);
  assert.match(monthly,/sans modifier le registre mensuel/);
  assert.doesNotMatch(setup(0,{}).render(),/id="indem-month-to-close"/);
});

test('le choix du mois de clôture exige le pouvoir superadmin actif',()=>{
  const fn=extract('showIndemnityCloseMonth');
  let active=false,rendered=0;
  const ctx=vm.createContext({Number,document:{getElementById:()=>({value:'11'})},
    isSuperAdmin:()=>active,rStats:()=>rendered++});
  vm.runInContext('let stMois=0;',ctx);
  vm.runInContext(fn,ctx);
  ctx.showIndemnityCloseMonth();
  assert.equal(vm.runInContext('stMois',ctx),0);
  assert.equal(rendered,0);
  active=true;ctx.showIndemnityCloseMonth();
  assert.equal(vm.runInContext('stMois',ctx),11);
  assert.equal(rendered,1);
});

test('la migration interdit les écritures directes et verrouille les montants validés',()=>{
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261130231717_indemnity_period_cutoffs.sql'),'utf8');
  assert.match(migration,/revoke all on public\.agai_indemnity_periods from anon, authenticated/i);
  assert.match(migration,/saved\.status <> 'planned'/i);
  assert.match(migration,/p\.status = 'validated'/i);
  assert.match(migration,/app_role = 'superadmin'/i);
});
