const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'modules/32-station-options-js.js'),'utf8');
const optionsSql=fs.readFileSync(path.join(root,'supabase/migrations/20261221100442_station_options_secure.sql'),'utf8');
const keyboxSql=fs.readFileSync(path.join(root,'supabase/migrations/20261221100603_station_keybox_vault.sql'),'utf8');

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
  assert.match(source,/setTimeout\(agaiKeyboxHide,20000\)/);
  assert.match(keyboxSql,/vault\.create_secret/);
  assert.match(keyboxSql,/vault\.decrypted_secrets/);
  assert.match(keyboxSql,/actor\.caserne_id is distinct from p_station/);
  assert.match(keyboxSql,/link\.caserne_id=p_station/);
  assert.match(keyboxSql,/actor\.can_login/);
  assert.match(keyboxSql,/actor\.can_operate/);
  assert.doesNotMatch(keyboxSql,/insert into public\.records/);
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

