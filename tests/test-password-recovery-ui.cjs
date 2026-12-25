const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE?'app.js':file),'utf8');
function section(source,from,to){const a=source.indexOf(from),b=to?source.indexOf(to,a):-1;assert.ok(a>=0);return source.slice(a,b<0?undefined:b);}
const recovery=section(read('modules/36-password-recovery-js.js'),'// Provisoire : droit limité');
function harness(){
 const elements={},calls=[],dialogs=[],classes=new Set();
 function element(id){return elements[id]||(elements[id]={id,value:'',textContent:'',hidden:false,disabled:false,style:{display:''},focus(){this.focused=true;},select(){}});}
 const context={CU:null,SB_KEY:'fixture-public',AUTH_LINK_ENDPOINT:'http://127.0.0.1/edge',Date,Promise,console,
  document:{getElementById:element,body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},appendChild:dialog=>dialogs.push(dialog)},
   createElement:()=>{const fields={},events={};return {open:false,innerHTML:'',setAttribute(){},querySelector:id=>fields[id]||(fields[id]={value:'',textContent:'',hidden:false,disabled:false,focus(){},select(){}}),
    addEventListener:(name,fn)=>{events[name]=fn;},showModal(){this.open=true;},close(){this.open=false;events.close?.();},remove(){this.removed=true;}};}},
  navigator:{clipboard:{writeText:async text=>{calls.push(['clipboard',text]);}}},
  isSuperAdmin:()=>false,isAdminModeActive:()=>true,agaiPinAuthorize:async()=>true,
  _agaiOnlineDiscardPreparedLogin:()=>{context.CU=null;calls.push(['discard-session']);},
  _rcStopRealtime:()=>calls.push(['stop-realtime']),_rcStopPolling:()=>calls.push(['stop-polling']),
  _agaiAuthAccessToken:()=> 'fixture-session',_agaiAdminStationEdgeHeaders:h=>h,agaiDeviceId:()=> 'fixture-device',
  passwordPolicyError:p=>p.length<12?'Mot de passe trop court.':'',doLogin:()=>calls.push(['login']),
  saveData:()=>{throw Error('Recovery must not save operational data');},localStorage:{setItem:()=>{throw Error('No recovery secret in storage');}}};
 vm.createContext(context);vm.runInContext(recovery,context);
 context.agaiPasswordRecoveryRequest=async payload=>{calls.push(['request',payload]);return {status:'password_updated',requireLogin:true};};
 return {c:context,e:element,calls,dialogs,classes,state:()=>vm.runInContext('AGAI_PASSWORD_RECOVERY',context)};
}
test('a provisional opens only the password form, clears its login secret and does not load data',()=>{
 const h=harness();h.e('lp').value='provisoire';h.c.agaiPasswordRecoveryStart({login:'agent.test',resetToken:'a'.repeat(48)});
 assert.equal(h.e('lp').value,'');assert.equal(h.e('app').style.display,'none');
 assert.equal(h.e('agai-password-recovery').hidden,false);assert.ok(h.classes.has('password-recovery-active'));
 assert.equal(h.c.CU,null);assert.equal(h.calls.filter(c=>c[0]==='request').length,0);
 h.c.agaiPasswordRecoveryCancel();assert.equal(h.state(),null);assert.equal(h.e('agai-password-recovery').hidden,true);
});
test('confirmation mismatch does not send anything and a successful change requires a fresh login',async()=>{
 const h=harness();h.c.agaiPasswordRecoveryStart({login:'agent.test',resetToken:'a'.repeat(48)});
 h.e('agai-recovery-new').value='PasswordFictif7';h.e('agai-recovery-confirm').value='DifferentFictif7';
 await h.c.agaiPasswordRecoveryComplete();assert.equal(h.calls.filter(c=>c[0]==='request').length,0);
 assert.match(h.e('agai-recovery-message').textContent,/correspondent/);
 h.e('agai-recovery-confirm').value='PasswordFictif7';await h.c.agaiPasswordRecoveryComplete();
 const payload=h.calls.find(c=>c[0]==='request')[1];assert.equal(payload.mode,'complete_password_reset');
 assert.equal(payload.confirmPassword,payload.newPassword);assert.equal(h.state(),null);
 assert.equal(h.e('agai-recovery-new').value,'');assert.equal(h.e('agai-recovery-confirm').value,'');
 assert.match(h.e('lerr').textContent,/Connectez-vous/);assert.equal(h.calls.filter(c=>c[0]==='login').length,0);
});
test('a transient failure preserves the form without granting access or losing unrelated data',async()=>{
 const h=harness();h.c.agaiPasswordRecoveryStart({login:'agent.test',resetToken:'a'.repeat(48)});
 h.e('agai-recovery-new').value='PasswordFictif7';h.e('agai-recovery-confirm').value='PasswordFictif7';
 h.c.agaiPasswordRecoveryRequest=async()=>{throw Error('Service indisponible.');};await h.c.agaiPasswordRecoveryComplete();
 assert.equal(h.e('agai-recovery-new').value,'PasswordFictif7');assert.ok(h.state());assert.equal(h.c.CU,null);
 assert.equal(h.e('app').style.display,'none');assert.equal(h.e('agai-recovery-submit').disabled,false);
});
test('issuing is explicit, never accepts a password chosen by the administrator and clears the displayed value on close',async()=>{
 const h=harness();h.c.CU={l:'admin.test'};
 h.c.agaiPasswordRecoveryRequest=async payload=>{h.calls.push(['request',payload]);return {status:'provisional_password_issued',temporaryPassword:'FictitiousProvisoire7',expiresAt:'2026-12-26T18:00:00Z'};};
 const open=h.c.agaiAdminResetPassword('agent.test');await new Promise(setImmediate);
 assert.equal(h.calls.filter(c=>c[0]==='request').length,0);
 const dialog=h.dialogs[0],find=id=>dialog.querySelector('#agai-password-issue-'+id);
 await find('generate').onclick();
 const payload=h.calls.find(c=>c[0]==='request')[1];assert.equal(payload.mode,'admin_reset_provisional');assert.equal(payload.newPassword,undefined);
 assert.equal(find('secret').value,'FictitiousProvisoire7');assert.equal(find('generate').hidden,true);
 find('close').onclick();await open;assert.equal(find('secret').value,'');assert.equal(dialog.removed,true);
});
test('an account switch discards an outstanding recovery response and wipes a displayed provisional',async()=>{
 const h=harness();h.c.CU={l:'admin.test'};let resolve;
 h.c.agaiPasswordRecoveryRequest=()=>new Promise(r=>{resolve=r;});
 const open=h.c.agaiAdminResetPassword('agent.test');await new Promise(setImmediate);
 const dialog=h.dialogs[0],find=id=>dialog.querySelector('#agai-password-issue-'+id);
 const generating=find('generate').onclick();h.c.CU={l:'other.test'};h.c.agaiPasswordRecoveryDiscard();
 resolve({status:'provisional_password_issued',temporaryPassword:'FictitiousSecret7',expiresAt:'2026-12-26T18:00:00Z'});
 await generating;await open;assert.equal(find('secret').value,'');assert.equal(dialog.open,false);
});
test('the bootstrap refuses a normal session and never starts a data pull for a provisional',async()=>{
 const source=read('modules/03-security-js.js'),h=harness();let pulls=0;
 Object.assign(h.c,{_agaiOnlineAccessReady:()=>true,PERSONNEL_SECURE_CIS05_PILOT:false,
  _agaiAuthFetchJsonWithTimeout:async()=>({response:{ok:true},result:{status:'password_change_required',login:'agent.test',resetToken:'a'.repeat(48)}}),
  _rcSelectAuthenticatedQueue:()=>{pulls++;},_agaiLoginFailureReason:'',agaiPasswordRecoveryStart:()=>h.calls.push(['start-recovery'])});
 vm.runInContext(section(source,'async function _agaiOnlineBootstrapLogin(','function _agaiGlobalPendingCoveredByRemote('),h.c);
 vm.runInContext(section(source,'async function _agaiOnlinePrepareLogin(','function _agaiOnlineDiscardPreparedLogin('),h.c);
 const result=await h.c._agaiOnlinePrepareLogin('agent.test','TemporaryFictif7');
 assert.equal(result,null);assert.equal(h.c._agaiLoginFailureReason,'password_change_required');assert.equal(pulls,0);
 assert.equal(h.calls.filter(c=>c[0]==='start-recovery').length,1);
});
test('the old administrative helper cannot choose a permanent password',async()=>{
 const source=read('modules/03-security-js.js'),h=harness();
 vm.runInContext(section(source,'async function _agaiLinkedPasswordChange(','async function _agaiProvisionLinkedAccount('),h.c);
 assert.equal(await h.c._agaiLinkedPasswordChange('admin_reset','agent.test','ChosenByAdmin7'),false);
 assert.equal(h.calls.filter(c=>c[0]==='request').length,0);
});
