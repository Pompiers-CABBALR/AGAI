const assert=require('node:assert/strict'),vm=require('node:vm');
const clone=x=>x===undefined?undefined:structuredClone(x);
const week='20270104',other='20270111',id='CIS05__config__main';
function part(source,a,b){const from=source.indexOf(a),to=source.indexOf(b,from);assert.ok(from>=0&&to>from,a);return source.slice(from,to);}
function harness(source,options={}){
  const entries=options.entries||new Map(),storage=options.storage||new Map(),requests=[],events=[];
  const initial={piquets:{_replacementRevision:1,[week]:[{id:'initial',jour:'Lundi',debut:'07:00',fin:'09:00',chefAgres:'lead',conducteur:'driver',membres:[{login:'lead',role:'CA'},{login:'driver',role:'Cond.'}]}],[other]:[{id:'other'}]},piquetsValidated:{},disposValidated:{[other]:true},astrConfig:{weekStartHour:7}};
  let server={id,caserne:'CIS05',type:'config',deleted:false,data:clone(initial)},failStorage=false;
  const c={PERSONNEL_ONLINE_GATE:true,USE_RECORDS:true,CU:{l:'lead',appRole:options.role||'agent'},
    CASERNE_DATA:{CIS05:clone(initial)},_agaiLastDataSnapshot:{},
    isRespEquipe:()=>options.lead!==false,isAdminModeActive:()=>!!options.active,
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>{if(options.quota)throw Error('quota');storage.set(key,value);}},
    _rcPendingDirty:new Set(),_rcDeferredDirty:{},_rcPendingSince:{},_rcDirtyGeneration:0,
    _rcSyncScopeCaserne:()=> 'CIS05',_rcPersistPendingDirty(){},_rcPendingIdInScope:()=>true,
    RC_DEFERRED_DIRTY_KEY:'deferred',RC_OUTBOX_STORE:'records',RC_SEP:'__',_sbHeaders:{},RC_REST:'/records',RC_TEAM_PIQUET_RPC:'/rpc/piquets',
    _rcTransportRow:row=>row,_rcUniqueRowsById:rows=>[...new Map(rows.map(r=>[r.id,r])).values()],
    _rcResetOutboxDb(){},_rcRequestRealtimePull:()=>events.push('pull'),_rcRememberCallReceipt(){},
    _buildDataObject:()=>({CASERNE_DATA:c.CASERNE_DATA}),
    _rcSplitAll:data=>[{id,caserne:'CIS05',type:'config',deleted:false,data:data.CASERNE_DATA.CIS05}],
    _rcFetchRemoteRowsForPending:async()=>{if(options.readFail)throw Error('offline');return [clone(server)];},
    _rcConfigRecoveryValidateRemote(remote,target,station){assert.equal(remote.id,target);assert.equal(remote.caserne,station);assert.equal(remote.type,'config');assert.ok(remote.data?.piquets);},
    _rcOpenOutboxDb:async()=>({transaction(_name,mode){
      const tx={error:null},writes=[];
      function complete(){queueMicrotask(()=>{if(failStorage){tx.onabort?.();return;}for(const op of writes)op();tx.oncomplete?.();});}
      tx.objectStore=()=>({put(value){const saved=clone(value);writes.push(()=>entries.set(saved.id,saved));complete();},
        delete(key){writes.push(()=>entries.delete(key));complete();},
        getAll(){const r={};queueMicrotask(()=>{r.result=[...entries.values()].map(clone);r.onsuccess?.();});return r;}});
      return tx;
    }}),
    _agaiFetchWithTimeout:async(url,params)=>{
      const body=JSON.parse(params.body);requests.push({url,body:clone(body)});
      if(url==='/records')return {ok:true,status:201};
      if(options.beforeRpc)await options.beforeRpc({c,body,server});
      if(server.data.piquetsValidated[body.p_week]===true)return {ok:false,status:400,text:async()=> 'AGAI_PIQUET_ALREADY_VALIDATED'};
      const prior=server.data.piquets[body.p_week]??null;
      if(JSON.stringify(prior)!==JSON.stringify(body.p_expected)&&JSON.stringify(prior)!==JSON.stringify(body.p_next))
        return {ok:false,status:400,text:async()=> 'AGAI_PIQUET_REVISION_CONFLICT'};
      if(options.offline)throw Error('offline');
      server.data.piquets[body.p_week]=clone(body.p_next);
      if(options.afterCommit)await options.afterCommit({c,body,server});
      return {ok:true,status:200};
    },
    _rcConfigRecoveryAssert(stage){assert.equal(c._rcSyncSignature(row()),stage.memorySignature);assert.equal(c._rcConfigRecoveryHeld(id),true);if(options.stageFail)throw Error('stage changed');},
    _rcSaveConfigRecoveryBackup:async()=>{events.push('backup');if(options.backupFail)throw Error('backup failed');return 'backup-test';},
    _rcSaving:false,_rcPulling:false,_rcLastSyncError:'',_jbSetStatus:status=>events.push(status),
    console:{warn(){},info(){}},Date,JSON,Number,Math,Promise,Set,Map,Array,String,Object,encodeURIComponent,queueMicrotask
  };
  const selected=part(source,'function _rcPersistDeferredDirty(){','function _rcPersistPendingDirty(){')
    +part(source,'function _rcCanWriteStationConfig(){','function _rcRowWritableHere(')
    +part(source,'function _rcCanonicalSyncValue(','function _rcOverlayPendingLocalRows(')
    +part(source,'async function _rcOutboxPutRows(','// Les pierres tombales')
    +part(source,'async function _rcReconcileOutboxWithRemote(','async function _rcFetchRemoteRowsForPending(')
    +part(source,'async function _rcSendRowsWithIsolation(','async function _rcPush(')
    +part(source,'async function _rcResumeReviewedPiquets(','function _rcShowPiquetReview(');
  c._rcRowWritableHere=()=>true;
  vm.createContext(c);vm.runInContext(selected+`;globalThis.pending=_rcTeamPiquetPending;`,c);
  function row(){return {id,caserne:'CIS05',type:'config',deleted:false,data:clone(c.CASERNE_DATA.CIS05)};}
  async function edit(change){const before=clone(c._buildDataObject());change(c.CASERNE_DATA.CIS05);return c._rcTrackChangedRecords(before,c._buildDataObject());}
  return {c,entries,storage,requests,events,options,row,edit,server:()=>server,
    setServer:s=>{server=clone(s);},failStorage:()=>{failStorage=true;},
    send:()=>c._rcSendRowsWithIsolation([row()],c.CU.l),
    stage:()=>({id,station:'CIS05',memory:row(),memorySignature:c._rcSyncSignature(row()),remote:clone(server),remoteSignature:c._rcSyncSignature(server)})};
}
module.exports={harness,clone,week,other,id,part};
