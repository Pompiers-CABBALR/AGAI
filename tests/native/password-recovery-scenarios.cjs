const assert=require('node:assert/strict');
const crypto=require('node:crypto');
exports.run=async function(h){
 const {sql,quote,json,edge,rpc,request,check,sessions,users,gatewayUrl,anonKey,serviceKey,reportRows,setFault,sourceRepo}=h;
 const fs=require('node:fs'),path=require('node:path');
 const seedPassword=crypto.randomBytes(20).toString('base64url')+'aA7';
 const seedSalt=crypto.randomBytes(16),seedHash=seedSalt.toString('hex')+':'+crypto.pbkdf2Sync(seedPassword,seedSalt,100000,32,'sha256').toString('hex');
 sql("insert into public.agai_identity_credentials(login,caserne_id,app_role,password_hash,first_name,last_name) values('never.local','CIS05','agent',"+quote(seedHash)+",'Fictif','Jamais connecté');insert into public.records(id,caserne,type,data) values('CIS05__user__never.local','CIS05','user','{\"l\":\"never.local\",\"rights\":[],\"appRole\":\"agent\"}')");
 const before=reportRows();
 const status=r=>JSON.stringify({error:r.value?.error,status:r.value?.status});
 const equal=(r,n)=>assert.equal(r.status,n,status(r));
 const uid=sessions['agent.local'].user.id;
 let temporary,grant,permanent;
 const old=sessions['agent.local'];
 async function authorize(name,scope){
  const state=await edge('pin_status',{},sessions[name]);equal(state,200);
  if(!state.value.configured)equal(await edge('pin_set',{pin:users[name].pin,currentPassword:users[name].password},sessions[name]),200);
  equal(await edge('pin_verify',{pin:users[name].pin,scope},sessions[name]),200);
 }
 const issue=(target='agent.local',actor='admin.local')=>edge('admin_reset_provisional',{login:target},sessions[actor]);
 const start=password=>edge('login',{login:'agent.local',password});
 const finish=(token,password,confirm=password)=>edge('complete_password_reset',{
  login:'agent.local',resetToken:token,newPassword:password,confirmPassword:confirm});
 const choose=()=>crypto.randomBytes(20).toString('base64url')+'aA7!';
 const read=session=>request(gatewayUrl+'/rest/v1/records?select=id&limit=1',undefined,session.access_token);
 async function recoveryLogin(){const r=await start(temporary);equal(r,200);assert.equal(r.value.status,'password_change_required');return r.value.resetToken;}
 await check('unused migration rollback restores access definition and can be reapplied without data changes',async()=>{
  const migration='supabase/migrations/20261225175838_password_recovery_24h.sql';
  const backup=sql('select original_current_access from agai_private.password_recovery_policy');
  sql(fs.readFileSync(path.join(sourceRepo,'supabase/rollback/20261225175838_password_recovery_24h.sql'),'utf8'));
  assert.equal(sql("select pg_get_functiondef('agai_private.current_access()'::regprocedure)"),backup);
  assert.equal(reportRows(),before);
  sql(fs.readFileSync(path.join(sourceRepo,migration),'utf8'));
  let ready;for(let attempt=0;attempt<40;attempt++){
    ready=await request(gatewayUrl+'/rest/v1/rpc/agai_password_recovery_service',{p_action:'status',p_args:{login:'agent.local'}},serviceKey);
    if(ready.status===200)break;await new Promise(resolve=>setTimeout(resolve,100));
  }
  equal(ready,200);
 });
 await check('recovery tables, service RPC and audit are inaccessible to ordinary and anonymous callers',async()=>{
  for(const session of [null,sessions['agent.local']]){
   const r=await rpc('agai_password_recovery_service',{p_action:'status',p_args:{login:'agent.local'}},session);
   assert.ok(r.status>=400,status(r));
  }
  assert.equal(sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='agai_private' and c.relname like 'password_%' and has_table_privilege('authenticated',c.oid,'select')"),'0');
 });
 await check('reset is refused without administrator PIN elevation and leaves credentials unchanged',async()=>{
  const r=await issue();equal(r,403);
  assert.equal(sql('select count(*) from agai_private.password_recoveries'),'0');
 });
 await authorize('admin.local','admin');
 await authorize('super.local','superadmin');
 await check('administrators cannot reset themselves, privileged accounts or another station',async()=>{
  for(const login of ['admin.local','corps.local','super.local','other.local'])equal(await issue(login),403);
  equal(await issue('chief.local','agent.local'),403);
  equal(await issue('super.local','super.local'),403);
  assert.equal(sql('select count(*) from agai_private.password_recoveries'),'0');
 });
 await check('legacy permanent administrative reset is rejected with no state change',async()=>{
  const r=await edge('admin_reset',{login:'agent.local',newPassword:choose()},sessions['admin.local']);equal(r,426);
  assert.equal(sql('select count(*) from agai_private.password_recoveries'),'0');
 });
 await check('a provisional expires exactly 24 hours after issue and only its hash is stored',async()=>{
  const original=sql("select password_hash from public.agai_identity_credentials where login='agent.local'");
  const authOriginal=sql('select encrypted_password from auth.users where id='+quote(uid));
  const r=await issue();equal(r,200);temporary=r.value.temporaryPassword;
  assert.equal(r.value.status,'provisional_password_issued');assert.match(temporary,/^[0-9a-f]{48}aA7$/);
  assert.deepEqual(Object.keys(r.value).sort(),['expiresAt','status','temporaryPassword']);
  assert.equal(sql("select expires_at-issued_at=interval '24 hours' from agai_private.password_recoveries where login='agent.local'"),'t');
  assert.equal(sql("select password_hash from public.agai_identity_credentials where login='agent.local'"),original);
  assert.equal(sql('select encrypted_password from auth.users where id='+quote(uid)),authOriginal);
  assert.doesNotMatch(sql('select row_to_json(r)::text from agai_private.password_recoveries r'),new RegExp(temporary));
 });
 await check('old JWTs cannot read tables, bypass RPCs, elevate PIN or access the notification service',async()=>{
  equal(await read(old),403);equal(await rpc('agai_test_access',{},old),403);
  equal(await edge('account_status',{},old),403);equal(await edge('pin_set',{pin:'582417',currentPassword:users['agent.local'].password},old),403);
  const notification=await request(gatewayUrl+'/functions/v1/agai-notifications',{action:'profile'},old.access_token);
  assert.ok(notification.status>=400,status(notification));
 });
 await check('restrictive RLS also blocks an own-row policy outside the REST pre-request hook',async()=>{
  const claims=JSON.parse(Buffer.from(old.access_token.split('.')[1],'base64url'));
  const count=sql('begin;set local role authenticated;set local request.jwt.claims='+quote(JSON.stringify(claims))+';select count(*) from public.agai_recovery_test_inbox;rollback;');
  assert.equal(count,'0');
 });
 await check('the provisional cannot create a direct Supabase Auth session',async()=>{
  const r=await request(gatewayUrl+'/auth/v1/token?grant_type=password',{email:old.user.email,password:temporary},anonKey);
  assert.ok(r.status>=400,status(r));
 });
 await check('a provisional login returns only a limited recovery token and creates no Auth session',async()=>{
  const count=sql('select count(*) from auth.sessions where user_id='+quote(uid));
  grant=await recoveryLogin();assert.match(grant,/^[0-9a-f]{48}$/);
  assert.equal(sql('select count(*) from auth.sessions where user_id='+quote(uid)),count);
  const r=await start(temporary);assert.equal(r.value.session,undefined);assert.equal(r.value.profile,undefined);
  grant=r.value.resetToken;
 });
 await check('mismatch, weak password, wrong token and reuse of the provisional do not change the credential',async()=>{
  equal(await finish(grant,choose(),'DifferentPassword7'),400);
  equal(await finish(grant,'weak'),400);equal(await finish('0'.repeat(48),choose()),403);
  equal(await finish(grant,temporary),400);
  equal(await read(old),403);
  assert.equal(sql("select count(*) from agai_private.password_recovery_audit where action='completed'"),'0');
 });
 await check('the provisional remains usable just before 24 hours without granting application access',async()=>{
  sql("update agai_private.password_recoveries set issued_at=statement_timestamp()-interval '23 hours 59 minutes',expires_at=statement_timestamp()+interval '1 minute' where login='agent.local'");
  grant=await recoveryLogin();equal(await read(old),403);
 });
 await check('expiry is enforced at exactly 24 hours by database time and does not restore the old password',async()=>{
  sql("update agai_private.password_recoveries set issued_at=statement_timestamp()-interval '24 hours',expires_at=statement_timestamp() where login='agent.local'");
  equal(await start(temporary),410);equal(await finish(grant,choose()),410);
  equal(await start(users['agent.local'].password),401);equal(await read(old),403);
 });
 await check('reissuing invalidates the previous provisional and recovery grant',async()=>{
  const previous=temporary,previousGrant=grant;const r=await issue();equal(r,200);temporary=r.value.temporaryPassword;
  assert.notEqual(temporary,previous);equal(await start(previous),401);equal(await finish(previousGrant,choose()),403);
  grant=await recoveryLogin();
 });
 await check('an expired form grant can be renewed without extending the 24-hour provisional',async()=>{
  const expiry=sql("select expires_at from agai_private.password_recoveries where login='agent.local'");
  sql("update agai_private.password_recoveries set challenge_expires_at=clock_timestamp()-interval '1 second' where login='agent.local'");
  equal(await finish(grant,choose()),403);grant=await recoveryLogin();
  assert.equal(sql("select expires_at from agai_private.password_recoveries where login='agent.local'"),expiry);
 });
 for(const fault of ['auth_update','signout','finish'])await check('an injected '+fault+' failure stays closed and permits a safe retry',async()=>{
  const secret=choose();setFault(fault);let r;
  try{r=await finish(grant,secret);}finally{setFault('');}
  equal(r,503);equal(await read(old),403);
  assert.equal(sql("select state from agai_private.password_recoveries where login='agent.local'"),'pending');
  // Keep the new value for the final successful retry; previous values cannot open data.
  permanent=secret;
 });
 await check('completion atomically consumes recovery rights and saves the personal password',async()=>{
  equal(await finish(grant,permanent),200);
  const state=JSON.parse(sql("select row_to_json(r) from agai_private.password_recoveries r where login='agent.local'"));
  assert.equal(state.state,'completed');assert.equal(state.temporary_hash,null);assert.equal(state.challenge_hash,null);
  equal(await finish(grant,choose()),403);equal(await start(temporary),401);equal(await start(users['agent.local'].password),401);
 });
 await check('only a new real Auth login can access data after completion; every prior token stays blocked',async()=>{
  const r=await start(permanent);equal(r,200);assert.ok(r.value.session?.access_token);
  equal(await read(r.value.session),200);equal(await read(old),403);
  const refresh=await request(gatewayUrl+'/auth/v1/token?grant_type=refresh_token',{refresh_token:old.refresh_token},anonKey);
  assert.ok(refresh.status>=400,status(refresh));sessions['agent.local']=r.value.session;users['agent.local'].password=permanent;
  const takeover=await request(gatewayUrl+'/auth/v1/user',{password:choose()},old.access_token,'PUT');
  assert.ok(takeover.status>=400,status(takeover));
 });
 await check('concurrent completions cannot consume the same recovery twice',async()=>{
  const r=await issue();equal(r,200);temporary=r.value.temporaryPassword;grant=await recoveryLogin();
  const secret=choose();const results=await Promise.all([finish(grant,secret),finish(grant,secret)]);
  assert.equal(results.filter(x=>x.status===200).length,1);assert.ok(results.every(x=>[200,403,409].includes(x.status)),JSON.stringify(results.map(x=>x.status)));
  const logged=await start(secret);equal(logged,200);sessions['agent.local']=logged.value.session;users['agent.local'].password=secret;
 });
 await check('superadmin can issue for a privileged account while that account still receives no provisional session',async()=>{
  const r=await issue('corps.local','super.local');equal(r,200);
  const reset=await edge('login',{login:'corps.local',password:r.value.temporaryPassword});equal(reset,200);
  assert.equal(reset.value.status,'password_change_required');assert.equal(reset.value.session,undefined);
 });
 await check('an agent who has never signed in can recover without a provisional Auth password or lost profile',async()=>{
  assert.equal(sql("select count(*) from public.agai_auth_links where login='never.local'"),'0');
  setFault('issue');let interrupted;try{interrupted=await issue('never.local');}finally{setFault('');}
  equal(interrupted,503);assert.equal(sql("select count(*) from public.agai_auth_links where login='never.local'"),'0');
  const issued=await issue('never.local');equal(issued,200);
  assert.equal(sql("select count(*) from auth.users where raw_app_meta_data->>'agai_login'='never.local'"),'1');
  const started=await edge('login',{login:'never.local',password:issued.value.temporaryPassword});equal(started,200);
  assert.equal(started.value.session,undefined);
  const direct=await request(gatewayUrl+'/auth/v1/token?grant_type=password',{
    email:'never.local.cis05@auth.agai-app.fr',password:issued.value.temporaryPassword},anonKey);assert.ok(direct.status>=400,status(direct));
  const personal=choose();equal(await edge('complete_password_reset',{login:'never.local',resetToken:started.value.resetToken,newPassword:personal,confirmPassword:personal}),200);
  const logged=await edge('login',{login:'never.local',password:personal});equal(logged,200);assert.ok(logged.value.session?.access_token);
  equal(await read(logged.value.session),200);assert.equal(reportRows(),before);
 });
 await check('rollback refuses to remove safeguards once recoveries exist and preserves all data and audit',async()=>{
  const count=sql('select count(*) from agai_private.password_recovery_audit');
  assert.throws(()=>sql(fs.readFileSync(path.join(sourceRepo,'supabase/rollback/20261225175838_password_recovery_24h.sql'),'utf8')),/AGAI_RECOVERY_ROLLBACK_REFUSED/);
  assert.equal(sql('select count(*) from agai_private.password_recovery_audit'),count);assert.equal(reportRows(),before);
 });
 await check('all operational records, validated reports, PILP and qualifications are byte-for-byte unchanged',async()=>{
  assert.equal(reportRows(),before);
  const fields=JSON.parse(sql("select jsonb_agg(column_name order by column_name) from information_schema.columns where table_schema='agai_private' and table_name='password_recovery_audit'"));
  assert.deepEqual(fields,['action','actor_login','created_at','id','reset_id','target_login']);
 });
};
