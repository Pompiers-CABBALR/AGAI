const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function fn(source,name){
  let start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name+' absent');
  if(source.slice(start-6,start)==='async ')start-=6;
  for(let end=source.indexOf('{',start);end<source.length;end++){
    if(source[end]!=='}')continue;
    const code=source.slice(start,end+1);
    try{new vm.Script('('+code+')');return code;}catch{}
  }
  throw Error('Fonction incomplète '+name);
}
for(const mode of ['modules','bundle']){
  test(mode+': le chef global est sélectionnable sans fiche user dupliquée',()=>{
    const source=mode==='bundle'?fs.readFileSync(path.join(root,'app.js'),'utf8'):
      ['02-auth-js-partie-1-2-structure-casernes-numerotation.js','17-animal-js.js','19-onedrive-sync-js.js','20-formations-js.js','12-astreintes-js.js']
        .map(n=>fs.readFileSync(path.join(root,'modules',n),'utf8')).join('\n');
    const chief={l:'chef.test',role:'chef_corps',prenom:'Chef',nom:'Test',grade:'Lieutenant-colonel',
      fonction2:"Chef d'agrès tout engin",fonctionsFormateur:['FOR ACC','FFPS'],rightsCC:["Chef d'agrès",'Formation'],p:'fictional-secret'};
    const station={users:[],ivs:[],equipes:[]};
    const context={CURRENT_CASERNE_ID:'EMAJ',GLOBAL_ACCOUNTS:[chief],CASERNE_DATA:{EMAJ:station,CIS05:{users:[]}},
      CD:()=>context.CASERNE_DATA[context.CURRENT_CASERNE_ID],
      getChefCorpsAccount:()=>context.GLOBAL_ACCOUNTS.find(x=>x.role==='chef_corps'),
      normalizeEquipesForCaserne:()=>({changed:false}),scheduleEquipeIsolationCleanup:()=>{},
      _rcSafeAstrConfig:()=>({}),deriveAccountRole:u=>u.role||u.appRole,
      sortByGradeThenName:x=>x,fullName:u=>u.nom+' '+u.prenom,gradeAbbr:x=>x,
      escHtml:x=>String(x),PERSONNEL_ONLINE_GATE:true,_rcId:(c,t,k)=>c+'__'+t+'__'+k,
      normalizeAllAccountMetadata:()=>{},_rcAccountWithoutCredential:u=>({...u}),
      CASERNES:[],NAT:[],ACT_TYPES:[],REPORT_TYPES:[],COM:[],ENGIN_TYPES:[],APL_COUNTER:{},
      INT_GLOBAL_COUNTER:{},INT_CAS_COUNTER:{},PILP_COUNTER:{},DISPOS_UNLOCKED:{},
      DISPO_REQUESTS:{},LOGIN_HISTORY:[],LOGIN_HISTORY_DELETED:{}};
    vm.createContext(context);
    vm.runInContext("const GRADES_CHEF_AGRES=[];\n"+
      ['syncCaserneContext','isChefAgresByGrade','declaredFormateurUsers','superAdminChiefOptions','astrReplacementLevel','_rcSplitCaserne','_buildDataObject'].map(n=>fn(source,n)).join('\n'),context);
    context.syncCaserneContext();context.syncCaserneContext();
    assert.equal(context.USERS.length,1);
    assert.equal(context.USERS[0].p,undefined);
    assert.equal(context.USERS[0].fonction,'Chef de corps');
    assert.deepEqual(Array.from(context.declaredFormateurUsers()[0].fonctionsFormateur),['FOR ACC','FFPS']);
    assert.match(context.superAdminChiefOptions('chef.test'),/value="chef.test" selected/);
    assert.equal(context.astrReplacementLevel(context.USERS[0]),4);
    assert.equal(context.isChefAgresByGrade({grade:'Sapeur',fonction2:"Chef d'agrès tout engin"}),true);
    assert.equal(context._rcSplitCaserne('EMAJ',station).some(x=>x.type==='user'),false);
    assert.equal(context._buildDataObject().CASERNE_DATA.EMAJ.users.length,0);
    assert.equal(chief.role,'chef_corps');assert.equal(chief.p,'fictional-secret');
    chief.fonctionsFormateur=[];chief.fonction2='Équipier';chief.rightsCC=[];
    context.syncCaserneContext();
    assert.equal(context.declaredFormateurUsers().length,0);
    assert.equal(context.superAdminChiefOptions(''),'');
    context.CURRENT_CASERNE_ID='CIS05';context.syncCaserneContext();
    assert.equal(context.USERS.length,0);
    context.CURRENT_CASERNE_ID='EMAJ';
    context.GLOBAL_ACCOUNTS=[{...chief,l:'new.chief',fonctionsFormateur:['FFPS']}];
    context.syncCaserneContext();
    assert.deepEqual(Array.from(context.USERS,x=>x.l),['new.chief']);
  });
}
test('les horaires actifs affichent les blocages réels avant de promettre un envoi',async()=>{
  const source=fs.readFileSync(path.join(root,'modules/35-reminder-settings-js.js'),'utf8');
  const panel={dataset:{},innerHTML:'',textContent:''};
  const calls=[];
  const context={document:{getElementById:()=>panel},CU:{l:'super.test'},
    agaiReminderCanManage:()=>true,AGAI_REMINDER_LABELS:{dispo_reminder:'Disponibilités'},
    escHtml:String,agaiReminderInputRow:()=>'',agaiReminderPreset:()=>[],
    fmpaPlanRequest:async url=>{
      calls.push(url);
      if(url.startsWith('agai_notification_reminder_settings'))return [{reminder_type:'dispo_reminder',enabled:true,schedules:[{days_before:1,time:'18:00'}]}];
      if(url.startsWith('agai_station_options'))return [{notifications_enabled:true}];
      if(url.startsWith('agai_notification_rules'))return [];
      throw Error('Unexpected request');
    }};
  vm.createContext(context);
  vm.runInContext(fn(source,'agaiReminderDeliveryState')+'\n'+fn(source,'agaiReminderSettingsLoad'),context);
  await context.agaiReminderSettingsLoad('panel','CIS05',['dispo_reminder'],true);
  assert.equal(calls.length,3);
  assert.match(panel.innerHTML,/Envoi bloqué · catégorie désactivée par le superadmin/);
  const label=context.agaiReminderDeliveryState;
  assert.match(label({enabled:true},false,{}),/caserne désactivées/);
  assert.match(label({enabled:true},true,{enabled:true,role_codes:[],recipient_ids:[]}),/aucun destinataire/);
  assert.match(label({enabled:true},true,{enabled:true,role_codes:['personnel']}),/Rappels programmés/);
  assert.match(label({enabled:true},null,{}),/à vérifier/);
  assert.equal(label({enabled:false},true,{}),'Horaires désactivés');
});
