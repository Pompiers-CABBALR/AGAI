const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const clone=value=>JSON.parse(JSON.stringify(value));

for(const file of ['modules/17-animal-js.js','app.js']){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  const between=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  function localReport(){return {id:'APL-fictif',s:'terminee',_serverRevision:9,_statusRevision:3,
    _crValide:true,_crTexte:'Rapport fictif conservé',_compteRendu:'Rapport fictif conservé',
    _crAuteur:'chef.fictif',_crClientValideAt:'2026-12-13T18:04:00.000Z',
    _crDateValidation:'19:04',obs:'Observation conservée',_hDebut:'18:00',_hFin:'19:00'};}
  function canonicalReport(local=localReport()){
    return {...clone(local),_serverRevision:10,_crValideAt:'2026-12-13T18:04:14.123451+00:00',
      _crValidePar:'chef.fictif',_crDateValidation:'2026-12-13 19:04',_crValidationDateLimite:'2027-01-05'};
  }
  function setup(options={}){
    const type=options.type||'iv',id='CIS05__'+type+'__APL-fictif';
    const original=clone(options.local||localReport()),server=clone(options.server||canonicalReport(original));
    const row={id,caserne:'CIS05',type,data:clone(original),deleted:!!options.deleted};
    let memory={...row,data:clone(original)};
    const calls={network:[],replacements:[],deleted:[],submitted:[],pulls:[]};
    const pending=new Set([id]),deferred={};
    const context={PERSONNEL_ONLINE_GATE:false,RC_ATOMIC_RPC:'/rpc',RC_REST:'/records',_sbHeaders:{},
      APP_VERSION:'test',CURRENT_CASERNE_ID:'CIS05',_rcAtomicServerState:'active',_rcAtomicServerCheckedAt:0,
      _rcPendingDirty:pending,_rcDeferredDirty:deferred,_rcDirtyGeneration:0,
      _rcSplitAll:()=>[memory],_buildDataObject:()=>({}),
      _rcReplaceLocalOperationalRecord:(station,recordType,data)=>{
        assert.equal(station,'CIS05');assert.equal(recordType,type);
        calls.replacements.push(clone(data));memory={...memory,data:clone(data)};
      },
      _rcOutboxDelete:async ids=>{calls.deleted.push(...ids);return true;},
      _rcPersistPendingDirty:()=>{},_rcPersistDeferredDirty:()=>{},
      _rcRequestRealtimePull:delay=>calls.pulls.push(delay),
      _rcMergeOperationalInterventionVersions:(_remote,incoming)=>({value:incoming,keptCurrentStatus:false}),
      ensureOperationalStatusMetadata:()=>{},agaiDeviceId:()=> 'appareil-fictif',
      agaiSubmitConflictDraft:async draft=>{calls.submitted.push(clone(draft));return true;},
      showToast:()=>{},crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000001'},
      console:{warn:()=>{}},
      _agaiFetchWithTimeout:async(url,request)=>{
        calls.network.push({url,method:request.method||'GET'});
        if(url==='/rpc'){
          if(options.duringRpc)options.duringRpc(memory.data);
          return {ok:true,json:async()=>({data:clone(options.rpc||{...original,_serverRevision:10})})};
        }
        if(url.includes('id=in.')){
          if(options.duringPreflight)options.duringPreflight(memory.data);
          return {ok:true,json:async()=>[{id,data:clone(server),deleted:false}]};
        }
        if(options.duringReceipt)options.duringReceipt(memory.data);
        if(options.receiptError)throw Error('Lecture indisponible');
        return {ok:true,json:async()=>[{id,caserne:'CIS05',type,data:clone(server),deleted:false}]};
      }
    };
    vm.createContext(context);
    vm.runInContext(between('function _rcTransportRow(','function _rcSentSignatureAfterProtectedPush(')
      +between('function _rcSameOperationalDataExceptServerRevision(','function _rcDispoSlotKeys(')
      +between('async function _rcSendAtomicOperationalRow(','async function _rcResolveAtomicRejection('),context);
    row._localSignatureAtSend=context._rcSyncSignature(memory);
    return {context,row,server,calls,pending,deferred,get memory(){return memory.data;},
      send:()=>context._rcSendAtomicOperationalRow(row,'chef.fictif'),
      guard:()=>context._rcProtectOperationalStatusRows([row])};
  }

  test(file+' : le reçu final n’est pas pris pour une nouvelle édition locale',async()=>{
    const h=setup();assert.equal((await h.send()).ok,true);
    assert.equal(h.calls.replacements.length,1);
    assert.deepEqual(h.memory,h.server);
    assert.equal(h.row._reportReceiptRefreshed,true);
  });
  test(file+' : un reçu avec auteur et horodatage mais sans date complète est relu',async()=>{
    const canonical=canonicalReport(),rpc={...canonical,_crDateValidation:'19:04'};
    delete rpc._crValidationDateLimite;
    const h=setup({rpc});await h.send();
    assert.equal(h.calls.network.length,2);
    assert.deepEqual(h.memory,canonical);
  });
  for(const type of ['iv','pilp'])test(file+' : validation '+type+' SDIS incluse, toutes les métadonnées sont reçues',async()=>{
    const local={...localReport(),_sdis:true};
    const h=setup({type,local});await h.send();
    assert.deepEqual(h.memory,h.server);
    assert.equal(h.calls.network.length,2);
  });
  for(const stage of ['duringRpc','duringReceipt'])test(file+' : une note saisie '+stage+' est conservée avec les métadonnées officielles',async()=>{
    const h=setup({[stage]:data=>{data.obs='Nouvelle observation locale';}});await h.send();
    assert.equal(h.memory.obs,'Nouvelle observation locale');
    for(const key of ['_crValideAt','_crValidePar','_crDateValidation','_crValidationDateLimite'])
      assert.equal(h.memory[key],h.server[key],key);
    assert.equal(h.memory._serverRevision,10);
    assert.notEqual(h.context._rcSyncSignature({...h.row,data:h.memory}),h.context._rcSyncSignature(h.row));
    assert.equal(h.pending.has(h.row.id),true);assert.deepEqual(h.calls.deleted,[]);
  });
  test(file+' : une autre demande de validation locale ne reçoit pas les anciens horodatages',async()=>{
    const h=setup({duringRpc:data=>{data._crClientValideAt='2026-12-14T10:00:00.000Z';data._crDateValidation='11:00';}});
    await h.send();assert.equal(h.memory._crClientValideAt,'2026-12-14T10:00:00.000Z');
    assert.equal(h.memory._crDateValidation,'11:00');assert.equal(h.memory._crValideAt,undefined);
  });
  test(file+' : les photos et documents locaux survivent à la réception',async()=>{
    const local={...localReport(),frelonPhotos:['photo-locale'],_pdfCache:'document-local',
      _pdfAttestations:['attestation-locale'],_frelonData:{type:'fictif',photo:'photo-locale'}};
    const server=canonicalReport(local);delete server.frelonPhotos;delete server._pdfCache;
    delete server._pdfAttestations;delete server._frelonData.photo;
    const h=setup({local,server});await h.send();
    assert.deepEqual(h.memory.frelonPhotos,local.frelonPhotos);
    assert.equal(h.memory._pdfCache,local._pdfCache);
    assert.deepEqual(h.memory._pdfAttestations,local._pdfAttestations);
    assert.equal(h.memory._frelonData.photo,'photo-locale');
    assert.equal(h.context._rcSyncSignature({...h.row,data:h.memory}),h.context._rcSyncSignature(h.row));
  });
  test(file+' : l’ancien décalage de métadonnées est confirmé sans perdre la file avant le RPC',async()=>{
    const local=localReport(),server=canonicalReport(local);
    local._crValideAt=server._crValideAt;local._crValidePar=server._crValidePar;
    const h=setup({local,server});const rows=await h.guard();
    assert.equal(rows.length,1);assert.deepEqual(clone(rows[0].data),server);
    assert.equal(rows[0]._expectedRecordRevision,10);
    assert.equal(h.pending.has(h.row.id),true);assert.deepEqual(h.calls.deleted,[]);
    assert.deepEqual(h.calls.submitted,[]);assert.equal(Object.keys(h.deferred).length,0);
    assert.deepEqual(h.memory,local,'la copie locale reste disponible jusqu’au reçu');
  });
  for(const [key,value] of [['obs','Note à examiner'],['_crTexte','Autre rapport'],
    ['_hFin','20:00'],['s','en-cours'],['_crValide',false],['_crAuteur','autre.fictif'],
    ['_crValideAt','2026-12-14T10:00:00Z'],['_crValidePar','autre.fictif'],
    ['_crClientValideAt','2026-12-14T10:00:00Z']])test(file+' : une vraie différence '+key+' reste soumise à arbitrage',async()=>{
    const server=canonicalReport(),local={...clone(server),_serverRevision:9,_crDateValidation:'19:04',[key]:value};
    delete local._crValidationDateLimite;
    const h=setup({local,server});assert.equal((await h.guard()).length,0);
    assert.equal(h.deferred[h.row.id].kind,'local-conflict');assert.deepEqual(h.memory,local);
    assert.equal(h.pending.has(h.row.id),true);assert.deepEqual(h.calls.deleted,[]);
  });
  test(file+' : une preuve serveur incomplète ne suffit pas à ignorer un conflit',async()=>{
    const server=canonicalReport();delete server._crValidePar;
    const h=setup({server});assert.equal((await h.guard()).length,0);
    assert.equal(h.deferred[h.row.id].kind,'local-conflict');
  });
  test(file+' : une saisie pendant le contrôle préalable n’est pas remplacée par les métadonnées',async()=>{
    const h=setup({duringPreflight:data=>{data.obs='Saisie pendant la lecture';}});
    assert.equal((await h.guard()).length,0);
    assert.equal(h.memory.obs,'Saisie pendant la lecture');
    assert.equal(h.pending.has(h.row.id),true);assert.deepEqual(h.calls.deleted,[]);
    assert.equal(Object.keys(h.deferred).length,0);
  });
  test(file+' : les configurations de piquets ne passent jamais par ce rapprochement',async()=>{
    const h=setup(),config={id:'CIS05__config__main',caserne:'CIS05',type:'config',data:{piquets:{semaine:['conservé']}}};
    const before=JSON.stringify(config);
    const rows=await h.context._rcProtectOperationalStatusRows([config]);
    assert.equal(rows[0],config);assert.equal(JSON.stringify(config),before);
    assert.equal(h.calls.network.length,0);assert.deepEqual(h.calls.deleted,[]);
  });
  test(file+' : un reçu déjà complet évite une lecture supplémentaire',async()=>{
    const h=setup({rpc:canonicalReport()});await h.send();
    assert.equal(h.calls.network.length,1);assert.deepEqual(h.memory,h.server);
  });
  test(file+' : une lecture échouée peut être reprise sans fabriquer de conflit',async()=>{
    const h=setup({receiptError:true});assert.equal((await h.send()).ok,true);
    assert.deepEqual(h.calls.pulls,[0]);assert.equal(h.row._reportReceiptRefreshed,undefined);
    h.row.data._serverRevision=9;
    const rows=await h.guard();assert.equal(rows.length,1);assert.deepEqual(h.calls.submitted,[]);
  });
  test(file+' : une écriture ordinaire ou une suppression ne déclenche pas de lecture de validation',async()=>{
    for(const options of [{local:{id:'APL-fictif',s:'en-attente',obs:'Note'}},{deleted:true}]){
      const h=setup(options);assert.equal((await h.send()).ok,true);
      assert.equal(h.calls.network.length,1);
      if(options.deleted)assert.equal(h.calls.replacements.length,0);
    }
  });
}
