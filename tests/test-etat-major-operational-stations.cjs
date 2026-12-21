const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const migration=read('supabase/migrations/20261221074215_etat_major_operational_stations.sql');
const edge=read('supabase/functions/agai-account-link/index.ts');
const security=read('modules/03-security-js.js');
const animal=read('modules/17-animal-js.js');
const admin=read('modules/05-admin-js-partie-1-2-vues-globales-superadmin.js');

test('aucun accès État-Major n’est attribué implicitement et tout changement est historisé',()=>{
  assert.match(migration,/create table public\.agai_etat_major_station_grants/);
  assert.match(migration,/primary key \(login, caserne_id\)/);
  assert.match(migration,/c\.app_role='chef_corps' and c\.caserne_id='EMAJ'/);
  assert.match(migration,/c\.app_role='responsable_formation'/);
  assert.match(migration,/c\.caserne_id<>new\.caserne_id/);
  assert.match(migration,/create trigger agai_audit_etat_major_station_grant/);
  assert.match(migration,/create table public\.agai_etat_major_station_grant_audit/);
  assert.doesNotMatch(migration,/insert into public\.agai_etat_major_station_grants/i);
  assert.match(migration,/revoke all on public\.agai_etat_major_station_grants from public, anon, authenticated/);
});

test('le serveur vérifie lien, rôle, caserne et permission avant de basculer',()=>{
  assert.match(migration,/l\.auth_user_id=\(select auth\.uid\(\)\)/);
  assert.match(migration,/g\.login=c\.login and g\.caserne_id=requested\.caserne_id and g\.active/);
  assert.match(migration,/create policy agai_records_etat_major_station_select/);
  assert.match(migration,/p_type in \('iv','pilp','renfort'\)/);
  assert.match(migration,/can_read_etat_major_record\(caserne,type\)/);
  assert.match(migration,/AGAI_EM_LOGIN_HOME_ONLY/);
  assert.match(migration,/AGAI_EM_RECORD_SCOPE_FORBIDDEN/);
  assert.match(edge,/mode === 'etat_major_station_grant' \|\| mode === 'etat_major_station_grant_history'/);
  assert.match(edge,/callerRole !== 'superadmin'/);
  assert.match(edge,/isEtatMajorOperationalRole\(target\.app_role, target\.caserne_id\)/);
  assert.match(edge,/targetStation === target\.caserne_id/);
  assert.match(edge,/targetLink\.caserne_id !== target\.caserne_id/);
  assert.match(edge,/\.eq\('caserne_id', requestedStation\)[\s\S]*?\.eq\('active', true\)/);
});

test('le sélecteur client est réservé aux rôles attendus et conserve la caserne d’origine',()=>{
  const start=security.indexOf('function _agaiCanSwitchStation(){');
  const end=security.indexOf('function _agaiAdminStationEdgeHeaders(',start);
  const source=security.slice(start,end);
  const ctx={CU:null,isAdminModeActive:()=>false};
  vm.runInNewContext(source+'\nglobalThis.canSwitch=_agaiCanSwitchStation;',ctx);
  ctx.CU={appRole:'chef_corps',caserneId:'EMAJ'};
  assert.equal(ctx.canSwitch(),true);
  ctx.CU={appRole:'responsable_formation',caserneId:'EMAJ'};
  assert.equal(ctx.canSwitch(),true);
  ctx.CU={appRole:'responsable_formation',caserneId:'CIS05'};
  assert.equal(ctx.canSwitch(),true);
  ctx.CU={appRole:'agent',caserneId:'EMAJ'};
  assert.equal(ctx.canSwitch(),false);
  assert.match(security,/CURRENT_CASERNE_ID=previous;[\s\S]*?agaiApplyAdminStationHeader\(\);syncCaserneContext\(\)/);
  assert.match(animal,/CU\.appRole==='responsable_formation'[\s\S]*?\^CIS\[0-9\]/);
  assert.match(animal,/row\.caserne===scopedCaserne/);
});

test('le superadmin distingue fonction État-Major et rattachement à Lapugnoy',()=>{
  assert.match(admin,/État-Major · casernes d’exercice/);
  assert.match(admin,/fonction État-Major · rattachement/);
  assert.match(admin,/account\.appRole==='responsable_formation'/);
  assert.match(admin,/mode:'etat_major_station_grant'/);
  assert.match(admin,/mode:'etat_major_station_grant_history'/);
  assert.match(admin,/confirmModal\(/);
});
