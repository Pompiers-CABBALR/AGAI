const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const security=fs.readFileSync(path.join(root,'modules/03-security-js.js'),'utf8');
const admin=fs.readFileSync(path.join(root,'modules/11-admin-js-partie-2-2-gestion-utilisateurs.js'),'utf8');
const securityBlock=security.slice(security.indexOf('async function _agaiSetPersonnelStatusServer('),security.indexOf('let _agaiAdminStationOptions=',security.indexOf('async function _agaiSetPersonnelStatusServer(')));
const adminBlock=admin.slice(admin.indexOf('function personnelLifecycleFailureMessage('),admin.indexOf('function genLogin(',admin.indexOf('function personnelLifecycleFailureMessage(')));

test('un refus serveur conserve son code sans décider localement du statut',async()=>{
  const ctx={PERSONNEL_ONLINE_GATE:true,CU:{l:'admin.test'},AUTH_LINK_ENDPOINT:'https://example.invalid',SB_KEY:'public',
    _agaiOnlineAccessReady:()=>true,_agaiAuthAccessToken:()=> 'session',_agaiAdminStationEdgeHeaders:headers=>headers,
    _agaiAuthFetchWithTimeout:async()=>({ok:false,json:async()=>({error:'forbidden'})}),console};
  vm.createContext(ctx);
  vm.runInContext(securityBlock,ctx);
  const result=await ctx._agaiSetPersonnelStatusServer('agent.test','arret','2026-12-21','2027-01-22');
  assert.equal(result.error,'forbidden');
});

test('une session absente est signalée sans requête serveur',async()=>{
  let requests=0;
  const ctx={PERSONNEL_ONLINE_GATE:true,CU:{l:'admin.test'},_agaiOnlineAccessReady:()=>true,
    _agaiAuthAccessToken:()=>'',_agaiAuthFetchWithTimeout:async()=>{requests++;},console};
  vm.createContext(ctx);
  vm.runInContext(securityBlock,ctx);
  assert.equal((await ctx._agaiSetPersonnelStatusServer('agent.test','arret','2026-12-21','2027-01-22')).error,'session_expired');
  assert.equal(requests,0);
});

test('un refus du serveur laisse le dossier local inchangé et explique le blocage',async()=>{
  const user={l:'agent.test',_personnelPeriods:[],_personnelHistory:[]};
  const fields={
    'personnel-lifecycle-status':{value:'arret'},
    'personnel-lifecycle-start':{value:'2026-12-21'},
    'personnel-lifecycle-end':{value:'2027-01-22'}
  };
  let confirmed,confirmationMessage='',saveCount=0;
  const messages=[];
  const ctx={PERSONNEL_ONLINE_GATE:true,CU:{l:'admin.test'},USERS:[user],
    canManageUsersNow:()=>true,isSuperAdmin:()=>false,personnelStatusAt:()=> 'actif',
    personnelIsoDate:value=>value,personnelLocalDate:()=> '2026-12-21',
    PERSONNEL_STATUS_LABELS:{arret:'Arrêt de travail'},fullName:()=> 'Agent Test',escHtml:String,
    document:{getElementById:id=>fields[id]},
    confirmModal:(message,callback)=>{confirmationMessage=message;confirmed=callback();},
    _agaiSetPersonnelStatusServer:async()=>({error:'personnel_status_rejected'}),
    showToast:message=>messages.push(message),saveData:()=>{saveCount++;},rAdm:()=>{},
    personnelApplyDecision:()=>{throw Error('Une décision refusée ne doit pas être appliquée.');}
  };
  vm.createContext(ctx);
  vm.runInContext(adminBlock,ctx);
  ctx.savePersonnelLifecycle(encodeURIComponent(user.l));
  await confirmed;
  assert.equal(saveCount,0);
  assert.deepEqual(user._personnelHistory,[]);
  assert.match(confirmationMessage,/jusqu’au 2027-01-22/);
  assert.match(messages[0],/refusées par le serveur/);
});

test('une mise en disponibilité sans date de fin indique précisément le champ manquant',()=>{
  const user={l:'agent.test',_personnelPeriods:[],_personnelHistory:[]};
  const fields={
    'personnel-lifecycle-status':{value:'disponibilite'},
    'personnel-lifecycle-start':{value:'2026-12-21'},
    'personnel-lifecycle-end':{value:''}
  };
  const messages=[];
  const ctx={PERSONNEL_ONLINE_GATE:true,CU:{l:'admin.test'},USERS:[user],
    canManageUsersNow:()=>true,isSuperAdmin:()=>false,personnelStatusAt:()=> 'actif',
    personnelIsoDate:value=>value,personnelLocalDate:()=> '2026-12-21',
    document:{getElementById:id=>fields[id]},showToast:message=>messages.push(message),
    confirmModal:()=>{throw Error('La confirmation ne doit pas s’ouvrir.');}
  };
  vm.createContext(ctx);
  vm.runInContext(adminBlock,ctx);
  ctx.savePersonnelLifecycle(encodeURIComponent(user.l));
  assert.match(messages[0],/date de fin/);
});
