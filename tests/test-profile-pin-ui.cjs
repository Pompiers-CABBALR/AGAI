const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'modules/34-profile-pin-js.js'),'utf8');
const powers=fs.readFileSync(path.join(root,'modules/16-email-js.js'),'utf8');
const edge=fs.readFileSync(path.join(root,'supabase/functions/agai-account-link/index.ts'),'utf8');
const login=fs.readFileSync(path.join(root,'modules/05-admin-js-partie-1-2-vues-globales-superadmin.js'),'utf8');

test('le code est requis à chaque nouvelle activation de A et SA',()=>{
  assert.match(powers,/agaiPinAuthorize\('admin',true\)/);
  assert.match(powers,/agaiPinAuthorize\('superadmin',true\)/);
  assert.match(powers,/agaiPinRevoke\('admin'\)/);
  assert.match(powers,/agaiPinRevoke\('superadmin'\)/);
});

test('la première connexion exige la création du code avant usage',()=>{
  assert.match(login,/function doLoginSuccess\(\)\{\s*if\(PERSONNEL_ONLINE_GATE\)agaiPinRequireEnrollment\(\)/);
  assert.match(source,/function agaiPinRequireEnrollment\(\)/);
  assert.match(source,/if\(!setup\)\{doLogout\(\);return false;\}/);
  assert.match(source,/await agaiPinCall\('pin_set',setup\)/);
});

test('sans premier code, la connexion est bloquée jusqu’à enregistrement ou déconnexion',async()=>{
  const blocker={style:{},querySelector:()=>({textContent:''}),remove(){this.removed=true;}};
  let logouts=0;
  const context=vm.createContext({CU:{l:'agent.test'},PERSONNEL_ONLINE_GATE:true,
    document:{createElement:()=>blocker,body:{appendChild:()=>{}}},showToast:()=>{},
    doLogout:()=>{logouts++;},Promise});
  vm.runInContext(source,context);
  const calls=[];
  context.agaiPinCall=async(mode)=>{calls.push(mode);return mode==='pin_status'?{configured:false}:{status:'set'};};
  context.agaiPinDialog=async()=>({pin:'492836',currentPassword:'actuel'});
  assert.equal(await context.agaiPinRequireEnrollment(),true);
  assert.deepEqual(calls,['pin_status','pin_set']);
  assert.equal(logouts,0);
  context.agaiPinDialog=async()=>null;
  assert.equal(await context.agaiPinRequireEnrollment(),false);
  assert.equal(logouts,1);
});

test('un code est créé avec le mot de passe puis vérifié pour la portée demandée',async()=>{
  const context=vm.createContext({showToast:()=>{},Promise});
  vm.runInContext(source,context);
  const calls=[];
  context.agaiPinCall=async(mode,fields)=>{
    calls.push({mode,fields});
    if(mode==='pin_status')return{configured:false};
    if(mode==='pin_set')return{status:'set'};
    if(mode==='pin_verify')return{status:'verified'};
    throw new Error('appel inattendu');
  };
  context.agaiPinDialog=async()=>({pin:'492836',currentPassword:'mot-de-passe-actuel'});
  assert.equal(await context.agaiPinAuthorize('superadmin',true),true);
  assert.deepEqual(calls.map(call=>call.mode),['pin_status','pin_set','pin_verify']);
  assert.equal(calls[2].fields.scope,'superadmin');
  assert.equal(calls[1].fields.currentPassword,'mot-de-passe-actuel');
});

test('un code refusé ne donne aucun pouvoir, même si une session avait déjà une validation',async()=>{
  const context=vm.createContext({showToast:()=>{},Promise});
  vm.runInContext(source,context);
  context.agaiPinCall=async(mode)=>mode==='pin_status'?{configured:true,admin:true}:
    Promise.reject(new Error('invalid'));
  context.agaiPinDialog=async()=>({pin:'000001'});
  assert.equal(await context.agaiPinAuthorize('admin',true),false);
});

test('le serveur vérifie la session, limite les essais et exige le code pour le mot de passe',()=>{
  assert.match(edge,/admin\.auth\.getUser\(accessToken\)/);
  assert.match(edge,/const sessionId = verifiedSessionId\(accessToken\)/);
  assert.match(edge,/AGAI_PIN_PEPPER/);
  assert.match(edge,/mode === 'change_password'[\s\S]*?pinState\?\.data\?\.profile !== true/);
  assert.match(edge,/verifyCurrentPasswordWithThrottle/);
});
