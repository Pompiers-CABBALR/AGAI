const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const options=fs.readFileSync('modules/32-station-options-js.js','utf8');
const grants=fs.readFileSync('supabase/migrations/20261221115500_chief_phone_station_grants.sql','utf8');
const contacts=fs.readFileSync('supabase/migrations/20261221121000_station_photo_recipients.sql','utf8');
const keybox=fs.readFileSync('supabase/migrations/20261221114000_keybox_station_admin_only.sql','utf8');

test('adresses chef et adjoint : saisie distincte, échappée et limitée au superadmin',()=>{
  const start=options.indexOf('function agaiStationPhotoRecipientFields(');
  const end=options.indexOf('function agaiStationPhotoRecipientsRender(',start);
  assert.ok(start>=0&&end>start);
  const ctx={AGAI_STATION_PHOTO_RECIPIENTS:[{caserne_id:'CIS05',chief_email:'chef"@example.fr',deputy_email:'adjoint@example.fr'}],
    escHtml:s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;')};
  vm.runInNewContext(options.slice(start,end),ctx);
  const html=ctx.agaiStationPhotoRecipientFields('CIS05');
  assert.match(html,/Destinataires des photos de nids/);
  assert.match(html,/id="agai-photo-chief-CIS05"/);
  assert.match(html,/id="agai-photo-deputy-CIS05"/);
  assert.match(html,/chef&quot;@example\.fr/);
  assert.doesNotMatch(html,/value="chef"@example\.fr"/);
  assert.match(options,/async function agaiStationPhotoRecipientsSave\(station\)\{\s*if\(!isSuperAdmin\(\)/);
  assert.match(contacts,/actor\.app_role<>'superadmin'/);
  assert.match(contacts,/station_photo_recipients_audit/);
  assert.match(contacts,/revoke all on agai_private\.station_photo_recipients from public,anon,authenticated/);
});

test('chef de corps : l’habilitation téléphonique est par caserne et vérifiée côté serveur',()=>{
  assert.match(grants,/primary key \(login,caserne_id\)/);
  assert.match(grants,/actor\.app_role<>'superadmin'/);
  assert.match(grants,/AGAI_CHIEF_PHONE_STATION_NOT_GRANTED/);
  assert.match(grants,/where g\.login=duty_login and g\.caserne_id=new\.caserne and g\.active/);
  assert.match(grants,/chief_phone_grant_audit/);
  assert.match(options,/function agaiChiefPhoneEligible\(station,login\)/);
  assert.match(options,/function agaiChiefPhoneRoster\(station\)/);
});

test('code boîte à clés : visible à la demande, édition serveur réservée à l’admin local',()=>{
  assert.match(options,/function agaiKeyboxHomeRender\(\)/);
  assert.match(options,/async function agaiKeyboxRead\(source,requestId\)/);
  assert.match(options,/function agaiKeyboxPressStart\(source,event\)/);
  assert.match(options,/function agaiKeyboxPressEnd\(\)\{agaiKeyboxHide\(\);\}/);
  assert.match(keybox,/actor\.app_role<>'administrateur_caserne'/);
  assert.match(keybox,/actor\.caserne_id is distinct from p_station/);
});
