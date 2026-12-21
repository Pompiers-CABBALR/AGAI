const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const globalSource=fs.readFileSync(path.join(root,
  'modules/05-admin-js-partie-1-2-vues-globales-superadmin.js'),'utf8');
const authSource=fs.readFileSync(path.join(root,
  'supabase/functions/agai-account-link/index.ts'),'utf8');
const pinSource=fs.readFileSync(path.join(root,'modules/16-email-js.js'),'utf8');
function functionSource(source,name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name+' absent');
  const body=source.indexOf('{',start);let depth=0;
  for(let i=body;i<source.length;i++){
    if(source[i]==='{')depth++;
    if(source[i]==='}'&&!--depth)return source.slice(start,i+1);
  }
  throw Error(name+' incomplet');
}
test('le chef de corps ne peut pas ouvrir la vue superadministrateur',()=>{
  const app={style:{display:'flex'}},globalView={style:{display:'none'}},title={},role={},nav={};
  let rendered=0,warnings=0;
  const context=vm.createContext({GLOBAL_ROLE:'chef_corps',isSuperAdmin:()=>false,
    showToast:()=>{warnings++;},renderSuperAdmin:()=>{rendered++;},renderChefCorps:()=>{},
    document:{getElementById:id=>({app,'global-view':globalView,'gv-title':title,
      'gv-role':role,'gv-nav-extra':nav})[id]}});
  vm.runInContext(functionSource(globalSource,'showGlobalView'),context);
  context.showGlobalView('superadmin');
  assert.equal(rendered,0);
  assert.equal(globalView.style.display,'none');
  assert.equal(app.style.display,'flex');
  assert.equal(warnings,1);
  assert.match(globalSource,/function saAccederCaserne\(cid\)\{\s*if\(!isSuperAdmin\(\)\)return/);
  assert.match(globalSource,/function renderSuperAdmin\(\)\{\s*if\(!isSuperAdmin\(\)\)return/);
});
test('l’activation A du chef de corps reste limitée à EMAJ et le SA conserve ses droits',()=>{
  assert.match(globalSource,/if\(CU&&!superAdminWorkspace\)/);
  assert.match(globalSource,/CU\.rights\.push\('Administration'\)/);
  assert.match(authSource,/credentialRole === 'chef_corps'\) callerRole = pinState\?\.data\?\.admin/);
  assert.match(pinSource,/AGAI_ELEVATED_PIN_MS=30\*60\*1000/);
  assert.match(pinSource,/agaiLeaveExpiredSuperAdminView\(\)/);
});
