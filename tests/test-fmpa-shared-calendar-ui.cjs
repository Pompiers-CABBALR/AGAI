const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const escape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;')
  .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const sample={id:'11111111-1111-4111-8111-111111111111',caserne_id:'CIS02',
  session_date:'2099-01-30',program_year:2099,program_month:2,status:'confirmed',
  start_time:'08:00:00',end_time:'12:00:00',lieu:'',updated_at:'2098-01-01T10:00:00Z'};

for(const file of ['modules/30-fmpa-plan-js.js','app.js']){
  const source=fs.readFileSync(file,'utf8');
  const moduleSource=file==='app.js'?source.slice(source.indexOf('// Programme prévisionnel distinct')):source;
  test(`${file}: le calendrier distingue la date réelle du mois de programme et échappe les noms`,()=>{
    const root={innerHTML:'',querySelector:()=>null};
    const context={Date,Intl,CU:{l:'agent',appRole:'personnel',caserneId:'CIS02'},
      CURRENT_CASERNE_ID:'CIS02',CASERNES:[{id:'CIS02',nom:'UT <Divion>'},
        {id:'CIS05',nom:'UT Lapugnoy'}],
      document:{getElementById:id=>id==='fmpa-plan-root'?root:null},
      sortedCasernesForDisplay:items=>items,isSuperAdmin:()=>false,isAdminModeActive:()=>false,escHtml:escape,
      showToast:()=>{}};
    vm.createContext(context);
    vm.runInContext(moduleSource,context);
    context.__sample=sample;
    vm.runInContext('FMPA_PLAN_YEAR=2099;FMPA_PLAN_THEMES=[{program_month:2,theme:"Secourisme"}];FMPA_PLAN_DATES=[__sample];',context);
    context.fmpaPlanRender();
    assert.match(root.innerHTML,/FMPA de février/);
    assert.match(root.innerHTML,/30 janvier 2099/);
    assert.match(root.innerHTML,/&lt;Divion&gt;/);
    assert.doesNotMatch(root.innerHTML,/<Divion>/);
    assert.doesNotMatch(root.innerHTML,/fmpa-new-station/);
    assert.doesNotMatch(root.innerHTML,/fmpa-request-date/);
    context.CU.appRole='chef_centre';
    context.fmpaPlanRender();
    assert.doesNotMatch(root.innerHTML,/fmpa-request-date/);
    assert.doesNotMatch(root.innerHTML,/fmpa-new-station/);
    context.CU.appRole='administrateur_caserne';
    context.CU.fonction='Chef de centre';
    context.fmpaPlanRender();
    assert.doesNotMatch(root.innerHTML,/fmpa-request-date/);
    context.isAdminModeActive=()=>true;
    context.fmpaPlanRender();
    assert.match(root.innerHTML,/fmpa-request-date/);
    context.CU.caserneId='CIS05';
    context.fmpaPlanRender();
    assert.doesNotMatch(root.innerHTML,/fmpa-request-date/);
    context.CU.caserneId='CIS02';
    context.CU.appRole='responsable_formation';
    context.fmpaPlanRender();
    assert.match(root.innerHTML,/fmpa-new-station/);
    assert.match(root.innerHTML,/Choisir la caserne/);
  });
  test(`${file}: un pull ne remplace pas une saisie FMPA active`,async()=>{
    const active={tagName:'INPUT'};
    const root={innerHTML:'saisie en cours',querySelector:selector=>selector==='.fmpa-plan-content'?{}:null,
      querySelectorAll:()=>[],contains:element=>element===active};
    let reads=0;
    const context={Date,Intl,CU:{appRole:'chef_centre'},
      CURRENT_CASERNE_ID:'CIS02',CASERNES:[],
      document:{activeElement:active,getElementById:()=>root},
      isSuperAdmin:()=>false,escHtml:escape,showToast:()=>{},
      _agaiAuthAccessToken:()=>{reads++;return 'token';}};
    vm.createContext(context);
    vm.runInContext(moduleSource,context);
    await context.rFmpaPlan();
    assert.equal(reads,0);
    assert.equal(root.innerHTML,'saisie en cours');
  });
  test(`${file}: les dates communes sont visibles par tous mais éditables selon la fonction`,()=>{
    const root={innerHTML:''};
    const context={Date,Intl,CU:{l:'agent',appRole:'personnel',caserneId:'CIS05'},
      CURRENT_CASERNE_ID:'CIS05',CASERNES:[{id:'CIS05',nom:'UT Lapugnoy'}],
      document:{getElementById:id=>id==='fmpa-plan-root'?root:null},
      sortedCasernesForDisplay:items=>items,isSuperAdmin:()=>false,escHtml:escape,
      showToast:()=>{}};
    vm.createContext(context);
    vm.runInContext(moduleSource,context);
    vm.runInContext(`FMPA_PLAN_YEAR=2027;FMPA_PLAN_EVENTS=[
      {id:'11111111-1111-4111-8111-111111111111',event_kind:'inter_uti',
       event_date:'2027-06-05',updated_at:'2026-12-21T09:00:00Z'},
      {id:'22222222-2222-4222-8222-222222222222',event_kind:'sainte_barbe',
       event_date:'2027-12-04',updated_at:'2026-12-21T09:00:00Z'}];`,context);
    context.fmpaPlanRender();
    assert.match(root.innerHTML,/Manœuvre inter-UTI/);
    assert.match(root.innerHTML,/Sainte-Barbe communautaire/);
    assert.doesNotMatch(root.innerHTML,/fmpa-shared-new-inter_uti/);
    context.CU.appRole='responsable_formation';context.fmpaPlanRender();
    assert.match(root.innerHTML,/fmpa-shared-new-inter_uti/);
    assert.doesNotMatch(root.innerHTML,/fmpa-shared-new-sainte_barbe/);
    context.CU.appRole='chef_corps';context.fmpaPlanRender();
    assert.doesNotMatch(root.innerHTML,/fmpa-shared-new-inter_uti/);
    assert.match(root.innerHTML,/fmpa-shared-new-sainte_barbe/);
  });
  test(`${file}: un événement commun accepte un titre et une date, puis une heure et un lieu`,()=>{
    const root={innerHTML:''};
    const context={Date,Intl,CU:{l:'agent',appRole:'chef_corps',caserneId:'EMAJ'},
      CURRENT_CASERNE_ID:'EMAJ',CASERNES:[],document:{getElementById:id=>id==='fmpa-plan-root'?root:null},
      sortedCasernesForDisplay:items=>items,isSuperAdmin:()=>false,escHtml:escape,
      showToast:()=>{}};
    vm.createContext(context);
    vm.runInContext(moduleSource,context);
    vm.runInContext(`FMPA_PLAN_YEAR=2027;FMPA_PLAN_EVENTS=[{
      id:'33333333-3333-4333-8333-333333333333',event_kind:'common',
      title:'Réunion des centres',event_date:'2027-03-16',event_time:null,
      lieu:'',updated_at:'2026-12-21T09:00:00Z'}];`,context);
    context.fmpaPlanRender();
    assert.match(root.innerHTML,/Ajouter un événement commun/);
    assert.match(root.innerHTML,/fmpa-custom-new-title/);
    assert.match(root.innerHTML,/Heure et lieu pourront être ajoutés ensuite/);
    assert.match(root.innerHTML,/fmpa-shared-time-33333333-3333-4333-8333-333333333333/);
    assert.match(root.innerHTML,/fmpa-shared-place-33333333-3333-4333-8333-333333333333/);
    context.CU.appRole='personnel';context.fmpaPlanRender();
    assert.match(root.innerHTML,/Réunion des centres/);
    assert.doesNotMatch(root.innerHTML,/fmpa-custom-new-title/);
    assert.doesNotMatch(root.innerHTML,/fmpa-shared-time-33333333/);
  });
}
