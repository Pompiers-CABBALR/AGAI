const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const root=path.join(__dirname,'..');
const clone=x=>x===undefined?undefined:structuredClone(x);
const id='CIS05__config__main',otherId='CIS05__dispo__20261228__alice';
function between(source,start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,start);return source.slice(a,b);
}
function harness(source,options={}){
  const events=[],timers=[],storage=new Map(),databases=new Map();
  const owner=encodeURIComponent('CIS05__alice');
  const configKeys=['piquets','astrConfig','planningRotations','piquetsValidated','disposValidated','astrTelData','astrTelParams'];
  const state={CASERNE_DATA:{CIS05:{piquets:{_replacementRevision:0,20261228:[]},
    astrConfig:{weekStartHour:8},planningRotations:{},piquetsValidated:{},disposValidated:{},astrTelData:{},astrTelParams:{},
    ivs:[{id:'incident',obs:'saisie conservée'}],dispos:{20261228:{alice:{mon:true}}},users:[{l:'alice'}]},
    CIS01:{ivs:[{id:'autre-caserne'}],piquets:{untouched:[{id:'other'}]}}}};
  const config=(station='CIS05')=>Object.fromEntries(configKeys.map(key=>[key,clone(state.CASERNE_DATA[station][key])]));
  const memoryRow=()=>({id,caserne:'CIS05',type:'config',deleted:false,data:config()});
  const extra={id:otherId,caserne:'CIS05',type:'dispo',deleted:false,data:{wk:'20261228',login:'alice',slots:{mon:true}}};
  let server={id,caserne:'CIS05',type:'config',deleted:false,data:{...config(),piquets:{_replacementRevision:4,20261228:[{id:'official-1'},{id:'official-2'}]},astrConfig:{weekStartHour:7},piquetsValidated:{20261228:true}}};
  const outboxName='outbox-'+owner;
  const outbox=new Map([[id,{id,row:memoryRow()}],[otherId,{id:otherId,row:clone(extra)}]]);
  databases.set(outboxName,outbox);
  const errorOptions={...options};
  function dbFor(name){
    return {objectStoreNames:{contains:()=>databases.has(name)},createObjectStore(){databases.set(name,new Map());},close(){},
      transaction(_store,mode){
        const working=new Map([...databases.get(name)].map(([k,v])=>[k,clone(v)]));
        const tx={error:null,aborted:false},isBackup=name==='agai-config-recovery-v1';
        let pending=0,scheduled=false,acknowledging=false;
        function settle(){
          if(scheduled)return;scheduled=true;
          queueMicrotask(()=>{
            scheduled=false;if(pending||tx.aborted)return;
            if(mode==='readwrite'&&(isBackup&&errorOptions.backupAbort||!isBackup&&errorOptions.outboxAbort)){
              tx.aborted=true;tx.error=new Error('transaction interrompue');tx.onabort?.();return;
            }
            if(mode==='readwrite')databases.set(name,new Map([...working].map(([k,v])=>[k,clone(v)])));
            if(acknowledging)errorOptions.beforeAcknowledgeComplete?.({state,databases,outboxName});
            tx.oncomplete?.();
          });
        }
        tx.abort=()=>{tx.aborted=true;queueMicrotask(()=>tx.onabort?.());};
        function request(action){
          pending++;const req={};
          queueMicrotask(()=>{
            if(tx.aborted)return;
            try{req.result=action();req.onsuccess?.();}
            catch(error){tx.error=error;tx.aborted=true;req.onerror?.();tx.onerror?.();}
            finally{pending--;settle();}
          });return req;
        }
        tx.objectStore=()=>({
          get(key){return request(()=>{
            if(!isBackup&&mode==='readwrite'){acknowledging=true;errorOptions.beforeAcknowledgeRead?.({state,databases,outboxName,working});}
            let result=clone(working.get(key));
            if(isBackup&&errorOptions.backupCorrupt&&result)result.owner='different-owner';
            if(isBackup)errorOptions.afterBackupRead?.({state,databases,outboxName});
            return result;
          });},
          getAll(){return request(()=>[...working.values()].map(clone));},
          add(value){return request(()=>{if(working.has(value.id))throw Error('duplicate');working.set(value.id,clone(value));events.push('backup-added');});},
          put(value){return request(()=>working.set(value.id,clone(value)));},
          delete(key){return request(()=>{working.delete(key);events.push('outbox-delete');});}
        });
        return tx;
      }
    };
  }
  const indexedDB={open(name){
    const req={};queueMicrotask(()=>{req.result=dbFor(name);if(!databases.has(name))req.onupgradeneeded?.();req.onsuccess?.();});return req;
  }};
  let uuid=0;
  const c={
    CU:{l:'alice',caserneId:'CIS05',appRole:'agent'},PERSONNEL_ONLINE_GATE:true,USE_RECORDS:true,
    CURRENT_CASERNE_ID:'CIS05',CASERNE_DATA:state.CASERNE_DATA,
    _rcQueueOwner:owner,_rcQueueReady:true,_rcQueueSelecting:false,
    _rcSaving:false,_rcPulling:false,_rcOutboxSnapshotTimer:null,_rcRetryTimer:null,_rcRetryDelay:2500,
    _rcInitialReconciliationDone:true,_rcLastSyncError:'old',_rcPendingDirty:new Set([id,otherId]),
    _rcPendingSince:{[id]:Date.now()-10000,[otherId]:Date.now()},
    _rcDeferredDirty:{[id]:{kind:'server-refused',type:'config',reason:'AGAI_PIQUET_STALE_REPLACEMENT',until:Date.now()-1}},
    RC_OUTBOX_STORE:'records',RC_DEFERRED_DIRTY_KEY:'deferred',RC_SEP:'__',APP_VERSION:'test',
    _agaiLastDataSnapshot:clone(state),indexedDB,crypto:{randomUUID:()=>String(++uuid)},
    window:{indexedDB,setTimeout:(_fn,ms)=>{timers.push(ms);return timers.length;}},
    localStorage:{setItem:(key,value)=>storage.set(key,value)},clearTimeout(){},
    _agaiAuthAccessToken:()=>errorOptions.noAuth?'':'test-token',
    _rcId:(station,type,key)=>station+'__'+type+'__'+key,
    _rcTransportRow:row=>row,
    _rcPendingIdInScope:key=>key.startsWith(c.CURRENT_CASERNE_ID+'__'),
    _rcSyncScopeCaserne:()=>c.CURRENT_CASERNE_ID,
    _buildDataObject:()=>state,
    _rcSplitAll:()=>[memoryRow(),clone(extra)],
    _rcSplitCaserne:(_station,data)=>[{type:'config',data:Object.fromEntries(configKeys.map(key=>[key,data[key]]))}],
    _rcAssembleCaserne:rows=>clone(rows[0].data),
    _rcOutboxGetRows:async()=>[...databases.get(outboxName).values()].map(x=>clone(x.row)),
    _rcOpenOutboxDb:async()=>dbFor(outboxName),
    _rcOutboxPutRows:async rows=>{for(const row of rows)databases.get(outboxName).set(row.id,{id:row.id,row:clone(row)});return true;},
    _rcOutboxDelete:async ids=>{for(const key of ids)databases.get(outboxName).delete(key);return true;},
    _rcPersistPendingDirty:()=>events.push('pending-persisted'),
    _rcRememberCallReceipt(){},
    _rcFetchRemoteRowsForPending:async()=>{
      events.push('server-read');errorOptions.onServerRead?.({state,databases,outboxName});
      if(errorOptions.readFails)throw Error('GET HTTP 503');
      return errorOptions.noRemote?[]:[clone(server)];
    },
    syncCaserneContext:()=>events.push('bind-config'),
    _writeLocalCache:()=>{events.push('cache');if(errorOptions.cacheLimited)c.window._agaiLocalCacheLimited=true;},
    _jbSetStatus:status=>events.push('status:'+status),
    _rcPush:()=>events.push('FORBIDDEN-POST'),
    showToast:message=>events.push(message),console:{warn(){},info(){}},
    Date,JSON,Number,Math,Promise,Set,Map,Array,String,Object,encodeURIComponent,queueMicrotask
  };
  const selected=between(source,'function _rcPersistDeferredDirty(){','function _rcPersistPendingDirty(){')
    +between(source,'function _rcCanonicalSyncValue(','function _rcTrackChangedRecords(')
    +between(source,'function _rcScheduleRetry(delay){','// Les photos originales et les aperçus PDF')
    +between(source,'function _rcOverlayPendingLocalRows(','const RC_OPERATIONAL_STATUSES=')
    +between(source,'async function _rcReconcileOutboxWithRemote(','async function _rcFetchRemoteRowsForPending(')
    +between(source,'// === REPRISE LOCALE DE CONFIGURATION ===','// === FIN REPRISE LOCALE DE CONFIGURATION ===');
  vm.createContext(c);vm.runInContext(selected,c);
  return {c,state,events,timers,databases,outboxName,options:errorOptions,memoryRow,
    server:()=>server,setServer:value=>{server=value;},backup:()=>databases.get('agai-config-recovery-v1')};
}

for(const file of ['modules/17-animal-js.js','app.js']){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  test(file+': une file ancienne reste prioritaire sur les valeurs initiales non hydratées',()=>{
    const h=harness(source);h.c._agaiLastDataSnapshot=null;
    const durable={...h.memoryRow(),data:{...h.memoryRow().data,piquets:{saved:[{id:'draft'}]}}};
    const rows=[h.server()];h.c._rcOverlayPendingLocalRows(rows,[durable]);
    assert.deepEqual(clone(rows[0].data.piquets),{saved:[{id:'draft'}]});
    h.c._agaiLastDataSnapshot={};h.c._rcOverlayPendingLocalRows(rows,[durable]);
    assert.deepEqual(clone(rows[0].data.piquets),h.memoryRow().data.piquets);
  });
  test(file+': comparaison distante bloque la vieille configuration sans acquitter le brouillon',async()=>{
    const h=harness(source);delete h.c._rcDeferredDirty[id];
    const rows=await h.c._rcReconcileOutboxWithRemote([h.server()],[h.memoryRow()]);
    assert.equal(rows.length,1);assert.equal(h.c._rcIsDeferred(id),true);
    assert.equal(h.c._rcRejectedSummary().configs,1);assert.equal(h.c._rcPendingDirty.has(id),true);
    assert.ok(h.databases.get(h.outboxName).has(id));
  });
  test(file+': contrôle avant envoi conserve les autres lignes mais exclut le piquet périmé',async()=>{
    const h=harness(source);delete h.c._rcDeferredDirty[id];
    const result=await h.c._rcProtectStationConfigRows([h.memoryRow(),{id:'iv',type:'iv'}]);
    assert.deepEqual(Array.from(result,x=>x.id),['iv']);assert.equal(h.c._rcConfigRecoveryHeld(id),true);
    assert.equal(h.events.includes('FORBIDDEN-POST'),false);
  });
  test(file+': configuration à jour autorisée, lecture incomplète ou panne bloque seulement cette configuration',async()=>{
    for(const mode of ['current','missing','failure']){
      const h=harness(source);delete h.c._rcDeferredDirty[id];
      if(mode==='current')h.setServer(h.memoryRow());
      if(mode==='missing')h.options.noRemote=true;
      if(mode==='failure')h.options.readFails=true;
      const result=await h.c._rcProtectStationConfigRows([h.memoryRow(),{id:'iv',type:'iv'}]);
      assert.equal(result.some(x=>x.id===id),mode==='current');assert.equal(result.some(x=>x.id==='iv'),true);
      assert.equal(h.c._rcPendingDirty.has(id),true);
    }
  });
  test(file+': un refus ancien de configuration ne repart ni après 24 h ni au clic de relance',()=>{
    const h=harness(source);h.c._rcPendingDirty.delete(otherId);
    assert.equal(h.c._rcIsDeferred(id),true);h.c._rcClearDeferred([id]);
    assert.equal(h.c._rcIsDeferred(id),true);h.c._rcScheduleRetry();assert.equal(h.timers.length,0);
    h.c._rcClearDeferred([id],true);assert.equal(h.c._rcConfigRecoveryHeld(id),false);
  });
  test(file+': reprise sauvegardée et relue sans écriture serveur, autres saisies et casernes conservées',async()=>{
    const h=harness(source),old=clone(h.memoryRow());
    const ivs=h.state.CASERNE_DATA.CIS05.ivs,dispos=h.state.CASERNE_DATA.CIS05.dispos,users=h.state.CASERNE_DATA.CIS05.users;
    const other=clone(h.state.CASERNE_DATA.CIS01),beforeServer=clone(h.server());
    const stage=await h.c._rcPrepareStationConfigRecovery();
    h.state.CASERNE_DATA.CIS05.ivs.push({id:'reçue-entretemps'});
    const result=await h.c._rcApplyStationConfigRecovery(stage);
    assert.equal(result.pending,1);assert.equal(h.c._rcPendingDirty.has(id),false);assert.equal(h.c._rcPendingDirty.has(otherId),true);
    assert.equal(h.databases.get(h.outboxName).has(id),false);assert.equal(h.databases.get(h.outboxName).has(otherId),true);
    const backup=await h.c._rcReadConfigRecoveryBackup(result.backupId);
    assert.deepEqual(clone(backup.memory),old);assert.deepEqual(clone(backup.durable),old);
    assert.deepEqual(clone(h.state.CASERNE_DATA.CIS05.piquets),beforeServer.data.piquets);
    assert.equal(h.state.CASERNE_DATA.CIS05.ivs,ivs);assert.equal(ivs.length,2);
    assert.equal(h.state.CASERNE_DATA.CIS05.dispos,dispos);assert.equal(h.state.CASERNE_DATA.CIS05.users,users);
    assert.deepEqual(clone(h.state.CASERNE_DATA.CIS01),other);assert.deepEqual(h.server(),beforeServer);
    assert.equal(h.c._rcSaving,false);assert.equal(h.events.includes('FORBIDDEN-POST'),false);
  });
  test(file+': absence Auth, autre titulaire, autre caserne et comparaison expirée sont refusés',async()=>{
    for(const mode of ['auth','owner','station','expired']){
      const h=harness(source),stage=await h.c._rcPrepareStationConfigRecovery();
      if(mode==='auth')h.options.noAuth=true;
      if(mode==='owner')h.c._rcQueueOwner='someone-else';
      if(mode==='station')h.c.CURRENT_CASERNE_ID='CIS01';
      if(mode==='expired')stage.createdAt-=6*60000;
      await assert.rejects(h.c._rcApplyStationConfigRecovery(stage));
      assert.equal(h.databases.get(h.outboxName).has(id),true);assert.equal(h.c._rcSaving,false);
    }
  });
  test(file+': échec ou corruption de sauvegarde interdit toute reprise',async()=>{
    for(const options of [{backupAbort:true},{backupCorrupt:true}]){
      const h=harness(source,options),before=clone(h.memoryRow()),stage=await h.c._rcPrepareStationConfigRecovery();
      await assert.rejects(h.c._rcApplyStationConfigRecovery(stage));
      assert.deepEqual(h.memoryRow(),before);assert.equal(h.databases.get(h.outboxName).has(id),true);
      assert.equal(h.events.includes('outbox-delete'),false);assert.equal(h.c._rcSaving,false);
    }
  });
  test(file+': serveur modifié ou indisponible après comparaison laisse le brouillon intact',async()=>{
    for(const mode of ['changed','failure','missing']){
      const h=harness(source),before=clone(h.memoryRow()),stage=await h.c._rcPrepareStationConfigRecovery();
      if(mode==='changed')h.server().data.piquets._replacementRevision++;
      if(mode==='failure')h.options.readFails=true;
      if(mode==='missing')h.options.noRemote=true;
      await assert.rejects(h.c._rcApplyStationConfigRecovery(stage));
      assert.deepEqual(h.memoryRow(),before);assert.equal(h.databases.get(h.outboxName).has(id),true);
      assert.equal(h.backup().size,1);assert.equal(h.c._rcSaving,false);
    }
  });
  test(file+': édition locale ou nouvelle action durable apparue après comparaison est protégée',async()=>{
    for(const mode of ['memory','durable','commit']){
      const h=harness(source),stage=await h.c._rcPrepareStationConfigRecovery();
      if(mode==='memory')h.state.CASERNE_DATA.CIS05.astrConfig.weekStartHour=9;
      if(mode==='durable')h.databases.get(h.outboxName).get(id).row.data.astrConfig.weekStartHour=10;
      if(mode==='commit')h.options.beforeAcknowledgeComplete=()=>{h.state.CASERNE_DATA.CIS05.astrConfig.weekStartHour=11;};
      await assert.rejects(h.c._rcApplyStationConfigRecovery(stage));
      assert.equal(h.c._rcPendingDirty.has(id),true);assert.equal(h.databases.get(h.outboxName).has(id),true);
      assert.equal(h.state.CASERNE_DATA.CIS05.piquets._replacementRevision,0);assert.equal(h.c._rcSaving,false);
      if(mode==='commit')assert.equal(h.databases.get(h.outboxName).get(id).row.data.astrConfig.weekStartHour,11);
    }
  });
  test(file+': interruption de la transaction d’acquittement conserve configuration et file',async()=>{
    const h=harness(source,{outboxAbort:true}),before=clone(h.memoryRow()),stage=await h.c._rcPrepareStationConfigRecovery();
    await assert.rejects(h.c._rcApplyStationConfigRecovery(stage));
    assert.deepEqual(h.memoryRow(),before);assert.equal(h.databases.get(h.outboxName).has(id),true);
    assert.equal(h.backup().size,1);assert.equal(h.c._rcSaving,false);
  });
  test(file+': quota du cache n’empêche pas la reprise quand la sauvegarde et la file sont durables',async()=>{
    const h=harness(source,{cacheLimited:true}),stage=await h.c._rcPrepareStationConfigRecovery();
    await h.c._rcApplyStationConfigRecovery(stage);
    assert.equal(h.c.window._agaiLocalCacheLimited,true);assert.equal(h.c._rcPendingDirty.has(id),false);assert.equal(h.backup().size,1);
  });
  test(file+': aucun instantané ni envoi des valeurs initiales avant hydratation Auth',async()=>{
    const h=harness(source);h.c._agaiLastDataSnapshot=null;
    h.c._rcRequestRealtimePull=()=>h.events.push('initial-pull-requested');
    vm.runInContext(between(source,'function _rcScheduleOutboxSnapshot(){','function _rcRequestPersistentStorage(){')
      +between(source,'async function _rcPush(fullPush){','function _rcPullScopeFilter(){'),h.c);
    h.c._rcScheduleOutboxSnapshot();await h.c._rcPush(false);await h.c._rcPush(true);
    assert.equal(h.timers.length,0);assert.equal(h.events.filter(x=>x==='initial-pull-requested').length,2);
    assert.equal(h.databases.get(h.outboxName).has(id),true);assert.equal(h.c._rcPendingDirty.has(id),true);
    assert.equal(h.events.includes('server-read'),false);assert.equal(h.events.includes('FORBIDDEN-POST'),false);
  });
  test(file+': badge de configuration ouvre la comparaison au lieu de rejouer le refus',()=>{
    const h=harness(source),badge={style:{}};let opened=0;
    h.c.document={getElementById:()=>badge};h.c.window._agaiSyncHealth={};
    h.c.agaiOpenStationConfigRecovery=()=>opened++;
    h.c.jbSyncNow=()=>{throw Error('rejeu interdit');};
    vm.runInContext(between(source,'function _jbSetStatus(state){','function saveData(immediate){'),h.c);
    h.c._jbSetStatus('ok');assert.match(badge.textContent,/Sync KO/);assert.match(badge.title,/comparer/);
    badge.onclick();assert.equal(opened,1);
  });
  test(file+': sauvegardes consultables après reprise, filtrées par titulaire',async()=>{
    const h=harness(source),stage=await h.c._rcPrepareStationConfigRecovery();
    const result=await h.c._rcApplyStationConfigRecovery(stage);
    h.backup().set('foreign',{id:'foreign',owner:'someone-else',createdAt:Date.now()});
    const list=await h.c._rcListConfigRecoveryBackups();
    assert.deepEqual(Array.from(list,x=>x.id),[result.backupId]);
    await assert.rejects(h.c._rcReadConfigRecoveryBackup('foreign'),/titulaire/);
    assert.equal((await h.c._rcReadConfigRecoveryBackup(result.backupId)).memory.id,id);
  });
  test(file+': une synchronisation déjà en cours ne peut pas être interrompue par une reprise',async()=>{
    for(const field of ['_rcSaving','_rcPulling']){
      const h=harness(source),stage=await h.c._rcPrepareStationConfigRecovery();h.c[field]=true;
      await assert.rejects(h.c._rcApplyStationConfigRecovery(stage),/en cours/);
      assert.equal(h.c[field],true);assert.equal(h.databases.get(h.outboxName).has(id),true);
      assert.equal(h.backup(),undefined);
    }
  });
  test(file+': reprise avec les véritables conversions de tous les champs de configuration',async()=>{
    const h=harness(source);
    h.c.GLOBAL_ACCOUNTS=[];h.c.nm=value=>String(value).toLowerCase();h.c.sortVehicleNames=values=>values.sort();
    vm.runInContext(between(source,'function _rcAccountWithoutCredential(','async function _rcPushRecords('),h.c);
    const old=h.c._rcSplitAll(h.state).find(row=>row.id===id);
    h.databases.get(h.outboxName).get(id).row=clone(old);
    const liveIvs=h.state.CASERNE_DATA.CIS05.ivs;
    const beforeServer=clone(h.server()),stage=await h.c._rcPrepareStationConfigRecovery();
    const result=await h.c._rcApplyStationConfigRecovery(stage);
    assert.deepEqual(clone(h.state.CASERNE_DATA.CIS05.piquets),beforeServer.data.piquets);
    assert.equal(h.state.CASERNE_DATA.CIS05.astrConfig.weekStartHour,7);
    assert.equal(h.state.CASERNE_DATA.CIS05.ivs,liveIvs);assert.deepEqual(h.server(),beforeServer);
    assert.equal((await h.c._rcReadConfigRecoveryBackup(result.backupId)).memory.data.astrConfig.weekStartHour,8);
  });
}
