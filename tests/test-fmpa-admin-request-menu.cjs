const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const client=fs.readFileSync(path.join(root,'modules/30-fmpa-plan-js.js'),'utf8');
const server=fs.readFileSync(path.join(root,'supabase/migrations/20261221102419_fmpa_admin_request_only.sql'),'utf8');

test('Calendrier FMPA est ouvert à tous et distinct des rapports',()=>{
  assert.match(html,/id="nav-calendrier"[^>]*>[^<]*🗓️/);
  assert.match(html,/id="cal-btn-fmpa"/);
  assert.match(html,/id="cal-fmpa"/);
  assert.match(html,/id="form-tab-fmpa"/);
  const calendar=html.slice(html.indexOf('id="cal-fmpa"'),html.indexOf('id="tab-params"'));
  assert.match(calendar,/id="fmpa-plan-root"/);
  assert.doesNotMatch(calendar,/id="fmpa-form-panel"/);
  assert.doesNotMatch(html,/id="form-btn-calendrier"/);
});
test('la demande exige pouvoir admin actif et même caserne, puis rôle serveur',()=>{
  assert.match(client,/CURRENT_CASERNE_ID===CU\.caserneId/);
  assert.match(client,/isAdminModeActive\(\)/);
  assert.match(client,/CU\.appRole==='administrateur_caserne'/);
  assert.match(server,/p_action = 'request' and actor\.caserne_id = p_station/);
  assert.match(server,/actor\.app_role in \('superadmin','administrateur_caserne'\)/);
  assert.match(server,/link\.caserne_id = p_station and link\.login = actor\.login/);
});
