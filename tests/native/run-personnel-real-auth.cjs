// Real GoTrue, PostgreSQL, PostgREST and the prepared AGAI Edge handler.
// Requires already-installed native binaries and cached dependencies. No downloads.
// All test identities and records are fictional. Every HTTP listener uses loopback.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const http=require('node:http'),net=require('node:net'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sourceRepo=path.resolve(__dirname,'../..');
const fixtureRepo=process.env.AGAI_BASELINE_REPO;
const nativeRoot=process.env.AGAI_NATIVE_ROOT;
if(!fixtureRepo||!nativeRoot)throw Error('AGAI_BASELINE_REPO and AGAI_NATIVE_ROOT are required local fixture paths');
const {nativeSchema}=require(path.join(fixtureRepo,'tests/supabase-full/native-schema.cjs'));
const migration='supabase/migrations/20270102170659_personnel_station_grants_and_career_transfers.sql';
const rollback='supabase/rollback/20270102170659_personnel_station_grants_and_career_transfers.sql';
const read=f=>fs.readFileSync(path.join(sourceRepo,f),'utf8');
const runRoot=path.join(nativeRoot,'personnel-auth-'+Date.now());fs.mkdirSync(runRoot,{recursive:true});
const ports={gateway:55330,auth:55331,rest:55332,edge:55333,pg:55334};
const gatewayUrl='http://127.0.0.1:'+ports.gateway,dbName='agai_personnel_fictional';
const pgData=path.join(runRoot,'pgdata'),passwords={pg:crypto.randomBytes(24).toString('hex'),auth:crypto.randomBytes(24).toString('hex'),rest:crypto.randomBytes(24).toString('hex')};
const jwtSecret=crypto.randomBytes(48).toString('hex'),pepper=crypto.randomBytes(48).toString('hex');
const baseEnv={...process.env,PATH:path.join(nativeRoot,'pgsql/bin')+path.delimiter+process.env.PATH};
const sqlEnv={...baseEnv,PGPASSWORD:passwords.pg};
const children=[],results=[],users={},sessions={},traffic={auth:0,rest:0,edge:0,metadataUpdates:0,passwordUpdates:0};
let gateway,postgresStarted=false,dropResponse='',injectFailure='';
const quote=v=>"'"+String(v).replaceAll("'","''")+"'",json=v=>quote(JSON.stringify(v))+'::jsonb';
const bin=n=>path.join(nativeRoot,'pgsql/bin',n+'.exe');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function sql(statement,database=dbName){
  const out=cp.spawnSync(bin('psql'),['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',String(ports.pg),'-U','postgres','-d',database],
    {input:statement,encoding:'utf8',env:sqlEnv,windowsHide:true,maxBuffer:8e6});
  if(out.status!==0)throw Error('Local SQL: '+out.stderr.slice(-2500));return out.stdout.trim();
}
const query=s=>JSON.parse(sql('select coalesce(jsonb_agg(to_jsonb(q)),\'[]\'::jsonb)::text from ('+s+') q'));
const one=s=>query(s)[0];
function launch(name,exe,args,env={}){
  const log=fs.openSync(path.join(runRoot,name+'.log'),'a');
  const child=cp.spawn(exe,args,{cwd:runRoot,env:{...baseEnv,...env},windowsHide:true,stdio:['ignore',log,log]});
  child.on('error',e=>{fs.appendFileSync(path.join(runRoot,name+'.log'),e.message);});children.push({name,child});fs.closeSync(log);return child;
}
function localToken(role){const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const input=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iss:'supabase',iat:Math.floor(Date.now()/1000)-10,exp:Math.floor(Date.now()/1000)+7200});
  return input+'.'+crypto.createHmac('sha256',jwtSecret).update(input).digest('base64url');}
const anonKey=localToken('anon'),serviceKey=localToken('service_role');
async function request(url,body,token,method=body===undefined?'GET':'POST',headers={}){
  assert.equal(new URL(url).hostname,'127.0.0.1','Only loopback requests are authorized');
  const response=await fetch(url,{method,signal:AbortSignal.timeout(20000),headers:{apikey:anonKey,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const raw=await response.text();let value;try{value=JSON.parse(raw);}catch{value=raw;}return {status:response.status,value};
}
async function health(url,label){for(let i=0;i<100;i++){try{if((await request(url)).status<500)return;}catch{}
  const failed=children.find(x=>x.child.exitCode!==null);if(failed)throw Error(label+' exited: '+failed.name);await wait(200);}throw Error(label+' readiness timeout');}
async function portOpen(port){return new Promise(resolve=>{const s=net.connect({host:'127.0.0.1',port});s.on('connect',()=>{s.destroy();resolve(true);});s.on('error',()=>resolve(false));});}
async function check(name,run){try{await run();results.push({name,status:'passed'});console.log('PASS '+name);}catch(e){results.push({name,status:'failed',error:e.message});console.log('FAIL '+name+': '+e.message);throw e;}}
const edge=(mode,payload={},session)=>request(gatewayUrl+'/functions/v1/agai-account-link',{mode,...payload},session?.access_token||anonKey);
const rpc=(name,payload={},session,headers={})=>request(gatewayUrl+'/rest/v1/rpc/'+name,payload,session?.access_token||anonKey,'POST',headers);
const get=(resource,session,headers={})=>request(gatewayUrl+'/rest/v1/'+resource,undefined,session?.access_token||anonKey,'GET',headers);
const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.value));return r.value;};
const deny=(r,pattern)=>{assert.ok(r.status>=400,JSON.stringify(r.value));if(pattern)assert.match(JSON.stringify(r.value),pattern);};
async function login(name){const value=ok(await edge('login',{login:name,password:users[name].password}));assert.ok(value.session?.access_token);return value.session;}
async function elevate(name,scope='admin'){
  ok(await edge('pin_set',{pin:users[name].pin,currentPassword:users[name].password},sessions[name]));
  ok(await edge('pin_verify',{pin:users[name].pin,scope},sessions[name]));
}
function functionDdl(file,name){const f=[...read(file).matchAll(/create(?: or replace)? function\s+([\w.]+)\([\s\S]*?\bas\s+(\$[a-z_]*\$)[\s\S]*?\2\s*;/gim)].find(x=>x[1].toLowerCase()===name);if(!f)throw Error('Missing fixture '+name);return f[0];}
function fixture(station,type,id,data){sql(`alter table public.records disable trigger user;insert into public.records(id,caserne,type,data) values(${quote(station+'__'+type+'__'+id)},${quote(station)},${quote(type)},${json(data)}) on conflict(id) do update set data=excluded.data,deleted=false;alter table public.records enable trigger user;`);}
const profile=(login,station)=>one(`select data,updated_at::text from public.records where id=${quote(station+'__user__'+login)}`);
const protectedSnapshot=()=>query("select * from public.records where type in ('config','equipe','dispo','dispoRequest') order by id");
function loadSchema(){
  sql(nativeSchema(sourceRepo,fixtureRepo,{applyMigration:false}));
  const audit=read('supabase/migrations/20261029081106_personnel_management_audit.sql');
  sql(audit.match(/create table public\.agai_personnel_audit \([\s\S]*?\n\);/)[0]);
  sql('alter table public.agai_personnel_audit enable row level security;revoke all on public.agai_personnel_audit from public,anon,authenticated;');
  sql(read('supabase/migrations/20261225175838_password_recovery_24h.sql'));
  sql(functionDdl('supabase/migrations/20261115173000_team_lead_unvalidated_piquets_only.sql','agai_private.team_lead_piquet_scope'));
  sql(functionDdl('supabase/migrations/20261115194500_team_lead_validate_piquet_week.sql','agai_private.team_lead_piquet_update'));
  sql(functionDdl('supabase/migrations/20261130100000_audit_team_membership_changes.sql','agai_private.team_roster_at'));
  sql(read('tests/local-db/personnel-baseline-v70.sql'));
  const renfort=read('supabase/migrations/20261014224500_secure_renfort_requests.sql');
  sql(renfort.match(/create table public\.agai_renfort_requests[\s\S]*?\n\);/)[0]);
  for(const name of ['agai_private.renfort_active_member_logins','agai_private.renfort_active_vehicle_names'])sql(functionDdl('supabase/renfort-server-availability-review.sql',name));
  sql(read('tests/local-db/personnel-operation-baseline-v70.sql'));
  sql(read('supabase/migrations/20261015230000_secure_apl_allocation.sql'));
  sql('create trigger agai_audit_personnel_record after insert or update on public.records for each row when(new.type in (\'user\',\'config\')) execute function agai_private.audit_personnel_record();');
  sql(read('supabase/migrations/20270101172557_planning_visibility_read_view.sql'));
  sql(read('supabase/migrations/20270101172558_planning_visibility_enforce_reads.sql'));
  sql('grant all on public.records,public.agai_personnel_access to service_role;grant usage on schema auth to anon,authenticated,service_role;');
  // Diagnostic façade calls the real deployed renfort implementation, without rewriting it.
  sql("create function public.agai_test_start_renfort(p_id uuid,p_members text[],p_vehicle text,p_action_key uuid) returns jsonb language sql security invoker set search_path='' as $$select agai_private.start_renfort(p_id,p_members,p_vehicle,p_action_key)$$;revoke all on function public.agai_test_start_renfort(uuid,text[],text,uuid) from public,anon;grant execute on function public.agai_test_start_renfort(uuid,text[],text,uuid) to authenticated;grant execute on function agai_private.start_renfort(uuid,text[],text,uuid) to authenticated;");
}
async function startServices(){
  for(const port of Object.values(ports))await new Promise((resolve,reject)=>{const probe=net.createServer();probe.once('error',reject);probe.listen(port,'127.0.0.1',()=>probe.close(resolve));});
  const pwFile=path.join(runRoot,'init-password');fs.writeFileSync(pwFile,passwords.pg);
  const init=cp.spawnSync(bin('initdb'),['-D',pgData,'-U','postgres','--pwfile='+pwFile,'--auth-host=scram-sha-256','--auth-local=scram-sha-256','--encoding=UTF8','--locale=C','--no-instructions'],{env:baseEnv,windowsHide:true,encoding:'utf8'});fs.unlinkSync(pwFile);
  if(init.status!==0)throw Error('initdb failed: '+init.stderr);
  fs.appendFileSync(path.join(pgData,'postgresql.conf'),`\nlisten_addresses='127.0.0.1'\nport=${ports.pg}\nmax_connections=30\nshared_buffers='32MB'\n`);
  const start=cp.spawnSync(bin('pg_ctl'),['-D',pgData,'-l',path.join(runRoot,'postgres.log'),'-w','start'],{env:baseEnv,windowsHide:true,stdio:'ignore'});if(start.status!==0)throw Error('Postgres startup failed');postgresStarted=true;
  sql('create database '+dbName,'postgres');
  sql(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
    create role authenticator login noinherit password ${quote(passwords.rest)};grant anon,authenticated,service_role to authenticator;
    create role supabase_auth_admin login noinherit createrole password ${quote(passwords.auth)};
    create schema auth authorization supabase_auth_admin;create schema extensions;
    create extension pgcrypto with schema extensions;create extension "uuid-ossp" with schema extensions;
    grant usage on schema extensions,public to supabase_auth_admin;alter role supabase_auth_admin set search_path=auth,public,extensions;`);
  launch('auth',path.join(nativeRoot,'supabase-auth.exe'),[],{
    GOTRUE_DB_DRIVER:'postgres',DB_NAMESPACE:'auth',GOTRUE_DB_NAMESPACE:'auth',
    DATABASE_URL:`postgres://supabase_auth_admin:${passwords.auth}@127.0.0.1:${ports.pg}/${dbName}?sslmode=disable`,
    GOTRUE_DB_DATABASE_URL:`postgres://supabase_auth_admin:${passwords.auth}@127.0.0.1:${ports.pg}/${dbName}?sslmode=disable`,
    API_EXTERNAL_URL:gatewayUrl+'/auth/v1',GOTRUE_API_HOST:'127.0.0.1',PORT:String(ports.auth),GOTRUE_API_PORT:String(ports.auth),
    GOTRUE_SITE_URL:gatewayUrl,GOTRUE_JWT_SECRET:jwtSecret,GOTRUE_JWT_EXP:'3600',GOTRUE_JWT_AUD:'authenticated',
    GOTRUE_JWT_ADMIN_ROLES:'service_role',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',
    GOTRUE_MAILER_AUTOCONFIRM:'true',GOTRUE_SMTP_HOST:'127.0.0.1',GOTRUE_SMTP_PORT:'9',GOTRUE_DISABLE_SIGNUP:'true',LOG_LEVEL:'warn',
    GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED:'false',GOTRUE_MAILER_NOTIFICATIONS_EMAIL_CHANGED_ENABLED:'false'});
  await health('http://127.0.0.1:'+ports.auth+'/health','GoTrue');console.log('Real GoTrue migrations completed.');loadSchema();
  launch('postgrest',path.join(nativeRoot,'postgrest/postgrest.exe'),[],{PGRST_DB_URI:`postgres://authenticator:${passwords.rest}@127.0.0.1:${ports.pg}/${dbName}`,PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:jwtSecret,PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:String(ports.rest),PGRST_LOG_LEVEL:'warn'});
  await health('http://127.0.0.1:'+ports.rest+'/','PostgREST');
  const original=read('supabase/functions/agai-account-link/index.ts'),edgeFile=path.join(runRoot,'agai-account-link.ts');
  assert.equal(original.split('Deno.serve(async (req) => {').length,2);
  fs.writeFileSync(edgeFile,original.replace('Deno.serve(async (req) => {',`Deno.serve({hostname:'127.0.0.1',port:${ports.edge}},async (req) => {`));
  const lock=path.join(runRoot,'deno.lock');fs.copyFileSync(path.join(sourceRepo,'supabase/functions/agai-account-link/deno.lock'),lock);
  const denoEnv={DENO_DIR:path.join(nativeRoot,'deno-cache'),SUPABASE_URL:gatewayUrl,SUPABASE_SERVICE_ROLE_KEY:serviceKey,SUPABASE_ANON_KEY:anonKey,AGAI_PIN_PEPPER:pepper};
  launch('edge',path.join(nativeRoot,'deno/deno.exe'),['run','--cached-only','--frozen','--lock='+lock,'--no-prompt','--allow-net=127.0.0.1','--allow-env',edgeFile],denoEnv);
  await health('http://127.0.0.1:'+ports.edge+'/','Edge');
  gateway=http.createServer(async(req,res)=>{
    const routes=[['/auth/v1',ports.auth,'auth'],['/rest/v1',ports.rest,'rest'],['/functions/v1/agai-account-link',ports.edge,'edge']];
    const route=routes.find(([prefix])=>req.url.startsWith(prefix));if(!route){res.writeHead(404);res.end();return;}traffic[route[2]]++;
    const chunks=[];for await(const chunk of req)chunks.push(chunk);const raw=Buffer.concat(chunks);
    if(injectFailure==='identity_lookup'&&route[2]==='rest'&&req.method==='GET'
      &&req.url.startsWith('/rest/v1/agai_identity_credentials?')
      &&new URL(req.url,gatewayUrl).searchParams.get('select')==='auth_email_station,caserne_id'){
      res.writeHead(503,{'content-type':'application/json'});res.end('{"code":"FIXTURE","message":"local test unavailable"}');return;
    }
    if(route[2]==='auth'&&req.method==='PUT'&&req.url.startsWith('/auth/v1/admin/users/')){
      const b=JSON.parse(raw.toString());traffic.metadataUpdates++;if('password' in b)traffic.passwordUpdates++;
      if(injectFailure==='metadata'){res.writeHead(503,{'content-type':'application/json'});res.end('{"error":"fixture_unavailable"}');return;}
    }
    const drop=dropResponse===req.url;if(drop)dropResponse='';
    const forward=http.request({hostname:'127.0.0.1',port:route[1],method:req.method,path:req.url.slice(route[0].length)||'/',headers:req.headers},incoming=>{
      if(drop){incoming.resume();incoming.on('end',()=>{res.writeHead(503,{'content-type':'application/json'});res.end('{"error":"test_lost_response"}');});return;}
      res.writeHead(incoming.statusCode,incoming.headers);incoming.pipe(res);
    });forward.on('error',()=>{res.writeHead(502);res.end();});forward.end(raw);
  });
  await new Promise(resolve=>gateway.listen(ports.gateway,'127.0.0.1',resolve));
}
async function main(){
  await startServices();
  await require('./personnel-real-auth-scenarios.cjs').run({assert,check,sql,query,one,quote,json,read,fixture,profile,protectedSnapshot,
    edge,rpc,get,request,ok,deny,login,elevate,users,sessions,gatewayUrl,anonKey,serviceKey,traffic,sourceRepo,migration,rollback,
    setDrop:v=>{dropResponse=v;},setFailure:v=>{injectFailure=v;}});
}
(async()=>{let fatal;try{await main();}catch(e){fatal=e.message;console.log('BLOCKED '+fatal);}finally{
  if(gateway)await new Promise(resolve=>gateway.close(resolve));
  for(const {child} of children.reverse())if(child.exitCode===null)child.kill();await wait(300);
  if(postgresStarted)cp.spawnSync(bin('pg_ctl'),['-D',pgData,'-m','fast','-w','stop'],{env:baseEnv,windowsHide:true,stdio:'ignore'});
  const openPorts=[];for(const p of Object.values(ports))if(await portOpen(p))openPorts.push(p);
  if(openPorts.length)fatal=(fatal?fatal+'; ':'')+'Local cleanup incomplete: '+openPorts.join(',');
  const report={executedAt:new Date().toISOString(),mode:'real-native-gotrue-postgres-postgrest-edge',productionAccess:false,cloudInstancesCreated:0,downloads:0,extraHostingCost:0,
    sourceRepo,migration,rollback,services:{postgres:'17.12',auth:'v2.200.0',postgrest:'16.8',deno:'2.9.10',supabaseJs:'2.121.0'},
    sources:Object.fromEntries([migration,rollback,'supabase/functions/agai-account-link/index.ts'].map(f=>[f,crypto.createHash('sha256').update(read(f)).digest('hex')])),
    fictionalIdentities:Object.keys(users).length,traffic,results,passed:results.filter(x=>x.status==='passed').length,failed:results.filter(x=>x.status==='failed').length,
    servicesStopped:openPorts.length===0,...(fatal?{blocked:fatal}:{})};
  const reportPath=path.join(runRoot,'report.json');fs.writeFileSync(reportPath,JSON.stringify(report,null,2));
  fs.writeFileSync(path.join(nativeRoot,'latest-personnel-real-auth-report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({report:reportPath,passed:report.passed,failed:report.failed,blocked:!!fatal,servicesStopped:report.servicesStopped}));process.exitCode=fatal||report.failed?1:0;
}})();
