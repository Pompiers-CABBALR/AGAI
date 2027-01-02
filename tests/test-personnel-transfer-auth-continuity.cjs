// Exécute le vrai gestionnaire TypeScript avec les appels Auth remplacés par
// un service fictif en mémoire. Ce test n'est pas une connexion GoTrue réelle.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/agai-account-link/index.ts'),'utf8').replace(/^import[^\n]*\n/,'');
const executable=stripTypeScriptTypes(source,{mode:'strip'});
async function fixture(station='CIS02',emailStation='CIS01',oldMetadata=false){
  const login='agent.fictif',uid='00000000-0000-4000-8000-000000000001',password='Fiction-Initial-Password9';
  const calls={signs:[],updates:[],recovery:[],creates:0};
  const credential={login,caserne_id:station,auth_email_station:emailStation,app_role:'agent',first_name:'Agent',last_name:'Fictif',active:true};
  let activePassword=password,handler;
  const authUser={id:uid,email:'agent.fictif.'+(emailStation||station).toLowerCase()+'@auth.agai-app.fr',
    app_metadata:{agai_login:login,caserne_id:oldMetadata?'CIS01':station,app_role:'agent'},user_metadata:{first_name:'Agent',last_name:'Fictif'}};
  const options={claim:null,failStableLookup:false};
  function from(table){
    let columns='',mutation=null;
    const result=()=>{
      if(table==='agai_auth_attempts')return {data:null,error:null};
      if(table==='agai_identity_credentials')return options.failStableLookup&&columns==='auth_email_station,caserne_id'
        ?{data:null,error:{message:'fictional read failure'}}:{data:credential,error:null};
      if(table==='agai_auth_links')return {data:{login,auth_user_id:uid,caserne_id:station,app_role:'agent'},error:null};
      throw new Error('Unexpected fixture table '+table);
    };
    const q={select(value){columns=value;return q;},eq(){return q;},upsert(value){mutation=value;return q;},update(value){mutation=value;return q;},
      async maybeSingle(){return result();},then(yes,no){return Promise.resolve(result()).then(yes,no);}};
    return q;
  }
  const admin={from,async rpc(name,args){
    if(name==='agai_personnel_can_login'||name==='agai_personnel_can_operate')return {data:true,error:null};
    if(name==='agai_password_recovery_service'){
      calls.recovery.push(args.p_action);
      if(args.p_action==='claim')return {data:options.claim,error:null};
      if(args.p_action==='status')return {data:{required:false},error:null};
      return {data:true,error:null};
    }
    throw new Error('Unexpected fixture RPC '+name);
  },auth:{admin:{async updateUserById(id,payload){
    calls.updates.push({id,passwordChanged:'password' in payload,metadataChanged:'app_metadata' in payload});
    if(payload.password)activePassword=payload.password;
    if(payload.email)authUser.email=payload.email;if(payload.app_metadata)authUser.app_metadata=payload.app_metadata;
    if(payload.user_metadata)authUser.user_metadata=payload.user_metadata;
    return {data:{user:authUser},error:null};
  },async createUser(){calls.creates++;throw Error('An existing identity must not be duplicated');},async signOut(){return {error:null};}}}};
  const client={auth:{async signInWithPassword(args){
    calls.signs.push({email:args.email});
    if(args.email!==authUser.email||args.password!==activePassword)return {error:{code:'invalid_credentials'},data:{session:null,user:null}};
    return {error:null,data:{user:authUser,session:{access_token:'fictional-access-token',refresh_token:'fictional-refresh-token'}}};
  }}};
  const ctx={Request,Response,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,atob,btoa,crypto:webcrypto,Date,console,
    createClient:(_url,key)=>key==='fixture-service'?admin:client,
    Deno:{env:{get:key=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',SUPABASE_ANON_KEY:'fixture-anon'})[key]},serve:fn=>handler=fn}};
  vm.createContext(ctx);vm.runInContext(executable,ctx);credential.password_hash=await ctx.hashLegacyPassword(password);
  async function send(payload){const response=await handler(new Request('https://fixture.invalid/account-link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}));return {status:response.status,body:await response.json()};}
  return {ctx,send,calls,credential,options,uid,login,password,authUser};
}
test('après mutation, la connexion garde la même identité et le même mot de passe',async()=>{
  const c=await fixture();const result=await c.send({mode:'login',login:c.login,password:c.password});
  assert.equal(result.status,200);assert.equal(result.body.caserneId,'CIS02');assert.equal(result.body.authUserId,c.uid);
  assert.equal(c.calls.creates,0);assert.equal(c.calls.updates.length,0);assert.equal(c.calls.signs[0].email,'agent.fictif.cis01@auth.agai-app.fr');
  assert.equal('auth_email_station' in result.body.profile,false);assert.equal('password_hash' in result.body.profile,false);
});
test('deux mutations successives continuent d’utiliser l’adresse technique initiale',async()=>{
  const c=await fixture('CIS03','CIS01');assert.equal((await c.send({mode:'login',login:c.login,password:c.password})).status,200);
  assert.equal(c.calls.signs[0].email,'agent.fictif.cis01@auth.agai-app.fr');assert.equal(c.calls.updates.length,0);
});
test('les anciennes métadonnées sont réparées sans modifier le mot de passe',async()=>{
  const c=await fixture('CIS02','CIS01',true);assert.equal((await c.send({mode:'login',login:c.login,password:c.password})).status,200);
  assert.equal(c.calls.updates.length,1);assert.equal(c.calls.updates[0].passwordChanged,false);assert.equal(c.authUser.app_metadata.caserne_id,'CIS02');
});
test('un compte non muté conserve son adresse et son parcours de connexion',async()=>{
  const c=await fixture('CIS01',null);assert.equal((await c.send({mode:'login',login:c.login,password:c.password})).status,200);
  assert.equal(c.calls.updates.length,0);assert.equal(c.calls.signs[0].email,'agent.fictif.cis01@auth.agai-app.fr');
});
test('le changement de mot de passe provisoire fonctionne aussi après mutation',async()=>{
  const c=await fixture();c.options.claim={authUserId:c.uid,temporaryHash:await c.ctx.hashLegacyPassword('Fiction-Temporary-Password8'),claimId:'fixture-claim',emailStation:'CIS02'};
  const result=await c.send({mode:'complete_password_reset',login:c.login,resetToken:'a'.repeat(48),newPassword:'Fiction-New-Password7',confirmPassword:'Fiction-New-Password7'});
  assert.equal(result.status,200);assert.equal(result.body.status,'password_updated');assert.equal(c.calls.signs[0].email,'agent.fictif.cis01@auth.agai-app.fr');
  assert.deepEqual(c.calls.recovery,['claim','finish']);assert.equal(c.calls.updates[0].id,c.uid);
});
test('une panne de lecture libère la demande de changement provisoire sans réinitialiser un mot de passe',async()=>{
  const c=await fixture();c.options.claim={authUserId:c.uid,temporaryHash:'fixture',claimId:'fixture-claim'};c.options.failStableLookup=true;
  const result=await c.send({mode:'complete_password_reset',login:c.login,resetToken:'a'.repeat(48),newPassword:'Fiction-New-Password7',confirmPassword:'Fiction-New-Password7'});
  assert.equal(result.status,503);assert.equal(c.calls.updates.length,0);assert.deepEqual(c.calls.recovery,['claim','release']);
});
