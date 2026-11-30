const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../modules/29-sync-conflict-js.js'),'utf8');
function setup(){
  const calls=[];
  const marker={kind:'local-conflict',localSignature:'local-v1',actionKey:'action-1'};
  const context={
    window:{setTimeout:()=>0,setInterval:()=>0},
    document:{getElementById:()=>null},
    CU:{appRole:'pompier'},PERSONNEL_ONLINE_GATE:true,
    _agaiAuthAccessToken:()=> 'jeton-test',
    _agaiFetchWithTimeout:async(url,options)=>{
      calls.push({url,options});
      return {ok:true,json:async()=>({id:'draft-1',status:'pending'})};
    },
    _sbHeaders:{},SB_URL:'https://test.invalid',
    _rcDeferredDirty:{'CIS05__iv__test':marker},
    _rcSyncSignature:()=>context.signature,
    _rcCanonicalSyncValue:value=>value,
    _rcPersistDeferredDirty:()=>{},
    agaiDeviceId:()=> 'appareil-a',
    showToast:()=>{},
    crypto:{randomUUID:()=> 'action-1'},
    console,JSON,String,Number,Array,Object,Set,Map,Promise
  };
  context.signature='local-v1';
  vm.createContext(context);
  vm.runInContext(source,context);
  return {context,calls,marker};
}

test('la comparaison n’autorise que les informations descriptives',()=>{
  const {context}=setup();
  const html=context.agaiConflictDiff(
    {obs:'Note locale',h:'18:10',eng:'VTU-01',addr:'Rue A'},
    {obs:'Note serveur',h:'18:20',eng:'VTU-02',addr:'Rue B'},true);
  assert.match(html,/data-conflict-key="obs"/);
  assert.doesNotMatch(html,/data-conflict-key="h"/);
  assert.doesNotMatch(html,/data-conflict-key="eng"/);
  assert.doesNotMatch(html,/data-conflict-key="addr"/);
  assert.match(html,/conservé depuis le serveur/);
});

test('un champ arbitrable est montré en entier et échappé avant la décision',()=>{
  const {context}=setup();
  const note='<script>'+('X'.repeat(1600))+'</script>';
  const html=context.agaiConflictDiff({obs:note},{obs:'Ancienne note'},true);
  assert.match(html,/data-conflict-key="obs"/);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/X{1600}/);
  assert.doesNotMatch(html,/<script>/);
  assert.doesNotMatch(html,/aperçu tronqué/);
});

test('un brouillon reste distinct et une nouvelle saisie ne part pas sous son ancienne signature',async()=>{
  const {context,calls,marker}=setup();
  const row={id:'CIS05__iv__test',data:{id:'test',obs:'Texte local'}};
  context.signature='local-v2';
  assert.equal(await context.agaiSubmitConflictDraft(row),false);
  assert.equal(calls.length,0);
  assert.equal(marker.draftId,undefined);
  context.signature='local-v1';
  assert.equal(await context.agaiSubmitConflictDraft(row),true);
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/agai_submit_intervention_conflict$/);
  assert.equal(marker.draftId,'draft-1');
  assert.equal(JSON.parse(calls[0].options.body).p_local_data.obs,'Texte local');
});

test('une réponse perdue réutilise la même décision et sa clé idempotente',async()=>{
  const {context}=setup();
  context.CU.appRole='administrateur_caserne';
  context.isAdminModeActive=()=>true;
  context.isSuperAdmin=()=>false;
  let created=0;
  context.crypto.randomUUID=()=> 'decision-'+(++created);
  const sent=[];
  context.agaiConflictRpc=async(_name,payload)=>{
    sent.push(payload);
    if(sent.length===1)throw new Error('Délai réseau');
    return {status:'resolved'};
  };
  context.agaiOpenConflictReview=async()=>{};
  const button={disabled:false};
  const body={
    querySelector:selector=>selector==='#agai-conflict-confirm'?button:{value:'Choix motivé'},
    querySelectorAll:()=>[{dataset:{conflictKey:'obs'}}]
  };
  context.document.getElementById=()=>body;
  vm.runInContext("_agaiConflictAdminItems.set('draft-1',{serverRevision:2});",context);
  await context.agaiDecideConflict('draft-1');
  assert.equal(button.disabled,false);
  await context.agaiDecideConflict('draft-1');
  assert.equal(sent.length,2);
  assert.equal(sent[0].p_action_key,sent[1].p_action_key);
  assert.equal(created,1);
});

test('une nouvelle saisie pendant la reprise reste dans la file et n’est pas écrasée',async()=>{
  const {context,marker}=setup();
  const id='CIS05__iv__test';
  const row={id,caserne:'CIS05',type:'iv',data:{id:'test',obs:'Texte de A'}};
  const outbox=new Map([[id,structuredClone(row)]]);
  const replaced=[];
  marker.draftId='draft-1';
  marker.localSignature=JSON.stringify(row.data);
  context._rcSyncSignature=item=>JSON.stringify(item.data);
  context._rcSplitAll=()=>[row];
  context._buildDataObject=()=>({});
  context._rcSaving=false;
  context._rcPulling=false;
  context._rcDirtyGeneration=0;
  context._rcPendingDirty=new Set([id]);
  context._rcScheduleRetry=()=>{};
  context._rcOutboxDelete=async ids=>{ids.forEach(key=>outbox.delete(key));return true;};
  context._rcOutboxPutRows=async rows=>{
    rows.forEach(item=>outbox.set(item.id,structuredClone(item)));return true;
  };
  context._rcReplaceLocalOperationalRecord=(...args)=>replaced.push(args);
  context.agaiConflictRpc=async()=>{
    row.data.obs='Nouvelle note pendant le réseau';
    context._rcDirtyGeneration++;
    return {status:'resolved',recordId:id,recordData:{id:'test',obs:'Fiche arbitrée'}};
  };
  await context.agaiApplyConflictDecision(id);
  assert.equal(replaced.length,0);
  assert.equal(row.data.obs,'Nouvelle note pendant le réseau');
  assert.equal(outbox.get(id).data.obs,'Nouvelle note pendant le réseau');
  assert.equal(context._rcPendingDirty.has(id),true);
});
