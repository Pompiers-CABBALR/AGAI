const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'modules/32-station-options-js.js'),'utf8');
const optionsSql=fs.readFileSync(path.join(root,'supabase/migrations/20261221100442_station_options_secure.sql'),'utf8');
const keyboxSql=fs.readFileSync(path.join(root,'supabase/migrations/20261221100603_station_keybox_vault.sql'),'utf8');
const stationAdminSql=fs.readFileSync(path.join(root,'supabase/migrations/20261228120650_home_shortcuts_keybox_superadmin.sql'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

function context(){
  const c={CURRENT_CASERNE_ID:'CIS05',CU:{caserneId:'CIS05',appRole:'utilisateur'},
    CASERNES:[{id:'CIS05',nom:'UT Lapugnoy'},{id:'CIS06',nom:'UT Test'}],
    CASERNE_DATA:{CIS05:{astrConfig:{weekStartDay:1,weekStartHour:7,deadline:{dayOfWeek:5,hour:22}}}},
    sortedCasernesForDisplay:items=>items,isSuperAdmin:()=>false,
    escHtml:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;'),
    document:{hidden:false,addEventListener(){},getElementById(){return null;}},
    showToast(){},fmpaPlanRequest:async()=>[],setTimeout,clearTimeout,Date};
  vm.createContext(c);vm.runInContext(source,c);
  return c;
}
test('seule Lapugnoy garde forte/faible par défaut et chaque caserne peut avoir ses termes',()=>{
  const c=context();
  assert.equal(c.agaiDutyRankLabel(0),'Astreinte forte');
  c.CURRENT_CASERNE_ID='CIS06';
  assert.equal(c.agaiDutyRankLabel(0),'Équipe d’astreinte principale');
  assert.equal(c.agaiDutyRankLabel(1),'Équipe d’astreinte secondaire');
  vm.runInContext('AGAI_STATION_OPTIONS.CIS06={strong_weak_terms_enabled:true}',c);
  assert.equal(c.agaiDutyRankLabel(1),'Astreinte faible');
});
test('le code n’entre pas dans la synchronisation locale et la lecture est explicite',()=>{
  assert.match(source,/rpc\/agai_station_keybox_read/);
  assert.match(source,/rpc\/agai_station_keybox_set/);
  assert.match(source,/cache:'no-store'|fmpaPlanRequest/);
  assert.doesNotMatch(source,/\blocalStorage\s*\.|saveData\(/);
  assert.match(source,/AGAI_KEYBOX_PRESS_ACTIVE/);
  assert.match(source,/requestId!==AGAI_KEYBOX_PRESS_ID/);
  assert.match(source,/window\.addEventListener\('blur',agaiKeyboxPressEnd\)/);
  assert.match(keyboxSql,/vault\.create_secret/);
  assert.match(keyboxSql,/vault\.decrypted_secrets/);
  assert.match(keyboxSql,/actor\.caserne_id is distinct from p_station/);
  assert.match(keyboxSql,/link\.caserne_id=p_station/);
  assert.match(keyboxSql,/actor\.can_login/);
  assert.match(keyboxSql,/actor\.can_operate/);
  assert.doesNotMatch(keyboxSql,/insert into public\.records/);
  assert.match(html,/id="agai-keybox-home" hidden/);
  assert.match(html,/onpointerdown="agaiKeyboxPressStart\('home',event\)"/);
  assert.match(html,/onpointerup="agaiKeyboxPressEnd\(\)"/);
  assert.doesNotMatch(html,/Le code reste masqué tant que vous ne demandez pas à l’afficher/);
  assert.doesNotMatch(html,/onclick="agaiKeyboxRead\('home'\)"/);
  assert.match(source,/\['agai-keybox-value','agai-keybox-home-value'\]/);
});
test('le code ne s’affiche que pendant l’appui, même si le serveur répond tard',async()=>{
  const c=context();
  c.CU.l='agent';
  vm.runInContext('AGAI_STATION_OPTIONS.CIS05={keybox_enabled:true}',c);
  const values={
    'agai-keybox-home-value':{hidden:true,textContent:''},
    'agai-keybox-value':{hidden:true,textContent:''},
    'agai-keybox-home-read':{textContent:'Maintenir',setAttribute(name,value){this[name]=value;}},
    'agai-keybox-read':{textContent:'Maintenir',setAttribute(name,value){this[name]=value;}}
  };
  c.document.getElementById=id=>values[id]||null;
  const event={type:'pointerdown',button:0,isPrimary:true,preventDefault(){}};
  let resolve;
  c.fmpaPlanRequest=()=>new Promise(done=>{resolve=done;});
  c.agaiKeyboxPressStart('home',event);
  assert.equal(values['agai-keybox-home-value'].hidden,true);
  c.agaiKeyboxPressEnd();
  resolve({configured:true,code:'code-test'});
  await new Promise(setImmediate);
  assert.equal(values['agai-keybox-home-value'].hidden,true);
  assert.equal(values['agai-keybox-home-value'].textContent,'');

  c.agaiKeyboxPressStart('home',event);
  resolve({configured:true,code:'code-test'});
  await new Promise(setImmediate);
  assert.equal(values['agai-keybox-home-value'].hidden,false);
  assert.equal(values['agai-keybox-home-value'].textContent,'code-test');
  c.agaiKeyboxPressEnd();
  assert.equal(values['agai-keybox-home-value'].hidden,true);
  assert.equal(values['agai-keybox-home-value'].textContent,'');
  assert.equal(values['agai-keybox-home-read']['aria-pressed'],'false');

  c.agaiKeyboxKeyDown('profile',{key:' ',repeat:false,preventDefault(){}});
  resolve({configured:true,code:'autre-code'});
  await new Promise(setImmediate);
  assert.equal(values['agai-keybox-value'].hidden,false);
  c.agaiKeyboxKeyUp({key:' '});
  assert.equal(values['agai-keybox-value'].hidden,true);
});
test('seul un admin avec pouvoir actif voit la saisie du code',()=>{
  const c=context();
  const panel={hidden:true},editor={hidden:true},label={textContent:''};
  c.document.getElementById=id=>({
    'agai-keybox-profile':panel,'agai-keybox-editor':editor,
    'agai-keybox-station':label
  })[id]||null;
  vm.runInContext('AGAI_STATION_OPTIONS.CIS05={keybox_enabled:true}',c);
  c.isAdminModeActive=()=>false;
  c.CU.appRole='administrateur_caserne';
  c.agaiKeyboxProfileRender();
  assert.equal(panel.hidden,false);
  assert.equal(editor.hidden,true);
  c.isAdminModeActive=()=>true;
  c.agaiKeyboxProfileRender();
  assert.equal(editor.hidden,false);
  c.CU.appRole='utilisateur';
  c.agaiKeyboxProfileRender();
  assert.equal(editor.hidden,true);
  const home={hidden:true};
  c.document.getElementById=id=>id==='agai-keybox-home'?home:null;
  c.agaiKeyboxHomeRender();
  assert.equal(home.hidden,false);
  vm.runInContext('AGAI_STATION_OPTIONS.CIS05.keybox_enabled=false',c);
  c.agaiKeyboxHomeRender();
  assert.equal(home.hidden,true);
});
test('seuls un administrateur ou superadmin actifs de cette caserne peuvent modifier le code',()=>{
  assert.match(stationAdminSql,/actor\.app_role not in \('administrateur_caserne','superadmin'\)/);
  assert.match(stationAdminSql,/actor\.caserne_id is distinct from p_station/);
  assert.match(stationAdminSql,/link\.caserne_id=p_station/);
  assert.match(source,/\['administrateur_caserne','superadmin'\]\.includes\(CU\.appRole\)/);
  assert.doesNotMatch(source,/isSuperAdmin\(\)\|\|CU\.appRole==='administrateur_caserne'/);
});
test('options et seuils sont désactivés par défaut et contrôlés côté serveur',()=>{
  assert.match(optionsSql,/notifications_enabled boolean not null default false/);
  assert.match(optionsSql,/alert_threshold_enabled boolean not null default false/);
  assert.match(optionsSql,/keybox_enabled boolean not null default false/);
  assert.match(optionsSql,/actor\.app_role<>'superadmin'/);
  assert.match(optionsSql,/actor\.app_role='administrateur_caserne'/);
  assert.match(optionsSql,/guard_dispo_error_strong_week/);
  assert.match(optionsSql,/o\.strong_weak_terms_enabled/);
});

test('le superadmin actif dispose du même éditeur protégé pour sa caserne',()=>{
  const c=context(),panel={hidden:true},editor={hidden:true},input={value:''},label={textContent:''};
  c.CU={l:'super.test',caserneId:'CIS05',appRole:'superadmin'};vm.runInContext('AGAI_STATION_OPTIONS.CIS05={keybox_enabled:true}',c);
  c.document.getElementById=id=>({'agai-keybox-profile':panel,'agai-keybox-editor':editor,'agai-keybox-new':input,'agai-keybox-station':label})[id]||null;
  c.isAdminModeActive=()=>false;c.agaiKeyboxProfileRender();assert.equal(editor.hidden,true);
  c.isAdminModeActive=()=>true;c.agaiKeyboxProfileRender();assert.equal(editor.hidden,false);input.value='fictif';c.agaiKeyboxProfileRender();assert.equal(input.value,'fictif');
  c.isAdminModeActive=()=>false;c.agaiKeyboxProfileRender();assert.equal(editor.hidden,true);assert.equal(input.value,'');
});
test('une réponse tardive de sauvegarde ne supprime pas une nouvelle saisie ni celle d’un autre compte',async()=>{
  for(const switchOwner of [false,true]){
    const c=context(),input={value:'LOCAL-OLD-1234'},button={disabled:false};let finish,calls=0;
    c.CU={l:'super.test',caserneId:'CIS05',appRole:'superadmin'};c.isAdminModeActive=()=>true;
    vm.runInContext('AGAI_STATION_OPTIONS.CIS05={keybox_enabled:true}',c);
    c.document.getElementById=id=>({'agai-keybox-new':input,'agai-keybox-save':button})[id]||null;
    c.fmpaPlanRequest=()=>{calls++;return new Promise(resolve=>{finish=resolve;});};
    const pending=c.agaiKeyboxSet();c.agaiKeyboxSet();assert.equal(calls,1);
    if(switchOwner)c.CU={l:'other.test',caserneId:'CIS05',appRole:'superadmin'};
    input.value='LOCAL-NEW-5678';finish({configured:true});await pending;
    assert.equal(input.value,'LOCAL-NEW-5678');assert.equal(button.disabled,false);
  }
});

