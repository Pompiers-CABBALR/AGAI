const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

for(const file of ['modules/12-astreintes-js.js','app.js']){
  const source=read(file);
  test(file+' : le sous-menu Équipes refuse un responsable sans pouvoir admin actif',()=>{
    const start=source.indexOf('function showAstrTab(sub,btn){');
    const end=source.indexOf('// ═',start);
    assert.ok(start>=0&&end>start);
    const buttons=['planning','equipes'].map(name=>({name,classList:{remove(){},add(){}}}));
    const sections=Object.fromEntries(['planning','dispo','piquets','equipes','garde','tel'].map(name=>['astr-'+name,{style:{display:'none'}}]));
    let planningRenders=0,teamRenders=0,admin=false;
    const context={
      isAdminModeActive:()=>admin,isAstreinteTelephoneDesktopAllowed:()=>true,isChefOuAdjoint:()=>true,
      document:{getElementById:id=>id==='astr-btn-planning'?buttons[0]:sections[id]||null,
        querySelectorAll:()=>buttons},
      rAstrPlanning:()=>planningRenders++,rAstrDispo:()=>{},rAstrPiquets:()=>{},
      rAstrEquipes:()=>teamRenders++,loadTeamAudit:()=>{},rAstrGarde:()=>{},rAstrTel:()=>{},
    };
    vm.runInNewContext(source.slice(start,end)+'\nglobalThis.open=showAstrTab;',context);
    context.open('equipes',buttons[1]);
    assert.equal(sections['astr-equipes'].style.display,'none');
    assert.equal(sections['astr-planning'].style.display,'');
    assert.equal(teamRenders,0);
    assert.equal(planningRenders,1);
    admin=true;
    context.open('equipes',buttons[1]);
    assert.equal(sections['astr-equipes'].style.display,'');
    assert.equal(teamRenders,1);
  });

  test(file+' : les paramètres des équipes refusent les écritures hors mode admin',()=>{
    const start=source.indexOf('function saveAstrGranularity(){');
    const end=source.indexOf('function saveWeekStart(){',start);
    assert.ok(start>=0&&end>start);
    let admin=false,saved=0,dispoRenders=0;
    const elements={
      'astr-granularity-global':{value:'30'},'dl-day':{value:'5'},'dl-time':{value:'20:00'},
      'dlp-day':{value:'0'},'dlp-time':{value:'18:00'},
      'dl-saved':{style:{}},'dlp-saved':{style:{}},
    };
    const config={granularity:60,deadline:{dayOfWeek:5,hour:23,minute:59},deadlinePiquet:{dayOfWeek:0,hour:18,minute:0}};
    const caserne={};
    const context={isAdminModeActive:()=>admin,document:{getElementById:id=>elements[id]},
      ASTR_CONFIG:config,CD:()=>caserne,saveData:()=>saved++,rAstrDispo:()=>dispoRenders++,setTimeout:()=>{}};
    vm.runInNewContext(source.slice(start,end)+'\nglobalThis.api={saveAstrGranularity,saveDeadline,saveDeadlinePiquet};',context);
    context.api.saveAstrGranularity();context.api.saveDeadline();context.api.saveDeadlinePiquet();
    assert.equal(saved,0);
    assert.equal(config.granularity,60);
    assert.equal(config.deadline.hour,23);
    admin=true;
    context.api.saveAstrGranularity();context.api.saveDeadline();context.api.saveDeadlinePiquet();
    assert.equal(saved,3);
    assert.equal(dispoRenders,1);
    assert.equal(config.granularity,30);
    assert.equal(config.deadline.hour,20);
    assert.equal(caserne.astrConfig,config);
  });
}

test('Équipes et date d’effet sont réservés au mode admin actif',()=>{
  const auth=read('modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js');
  const teams=read('modules/12-astreintes-js.js');
  const html=read('index.html');
  assert.match(auth,/equipesBtn\.style\.display=isAdminModeActive\(\)\?'':'none'/);
  assert.match(auth,/!isAdminModeActive\(\)&&equipesBtn\.classList\.contains\('active'\)/);
  assert.match(html,/Date d’effet des changements d’équipe — début de semaine/);
  assert.match(html,/id="astr-granularity-global" onchange="saveAstrGranularity\(\)"/);
  for(const name of ['teamSetEditorWeek','saveDeadline','saveDeadlinePiquet','showAddEquipe',
    'selEqColor','editEquipe','addMembre','removeMembre','addEngin','delEngin']){
    assert.match(teams,new RegExp('function '+name+'\\([^)]*\\)\\{\\s*if\\(!isAdminModeActive\\(\\)\\)return;'));
  }
});

test('la politique Supabase refuse déjà config et équipe aux responsables',()=>{
  const sql=read('supabase/migrations/20261130100000_audit_team_membership_changes.sql');
  assert.match(sql,/if p_type in \('user','config','equipe','astrTelDuty'\) then\s*return actor\.app_role='administrateur_caserne'/);
});
