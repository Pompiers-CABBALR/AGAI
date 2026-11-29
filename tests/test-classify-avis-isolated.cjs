const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');

const source=fs.readFileSync(path.join(__dirname,'..',process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/08-interventions-js.js'),'utf8');
function extract(name){
  const at=source.indexOf('function '+name+'(');
  const start=source.slice(Math.max(0,at-6),at)==='async '?at-6:at;
  assert.ok(start>=0,name);
  const body=source.indexOf('{',start);
  let depth=0;
  for(let index=body;index<source.length;index++){
    if(source[index]==='{')depth++;
    if(source[index]==='}'&&!--depth)return source.slice(start,index+1);
  }
  throw Error(name);
}
function harness(options={}){
  const notices=[],calls=[];
  const remote={id:'notice',s:'terminee',_avisPassage:true,_avisEnAttente:true,
    _crValide:true,_serverRevision:8,_statusRevision:3,tl:[]};
  const local=structuredClone(remote);
  let approve,resolveWrite;
  const c=vm.createContext({
    CU:{l:'admin.test'},CURRENT_CASERNE_ID:'CIS05',IVS:[local],PILP_IVS:[],
    USE_RECORDS:true,PERSONNEL_ONLINE_GATE:true,RC_REST:'https://example.test/records',
    RC_NOTICE_CLASSIFY_RPC:'https://example.test/rpc/classify-notice',_sbHeaders:{},APP_VERSION:'test',
    _rcPendingDirty:new Set(options.pending?['CIS05__iv__notice']:[]),
    _rcId:(station,type,id)=>station+'__'+type+'__'+id,
    _rcReplaceLocalOperationalRecord:(station,type,data)=>{c.IVS[0]=data;},
    _writeLocalCache:()=>calls.push('cache'),_buildDataObject:()=>({}),
    isAdminModeActive:()=>true,isSessionValid:()=>true,
    _agaiFetchWithTimeout:async(url,init)=>{
      calls.push([url,init&&init.method||'GET',init&&init.body||'']);
      if(!init||!init.method)return {ok:true,json:async()=>[{id:'CIS05__iv__notice',caserne:'CIS05',type:'iv',deleted:false,data:structuredClone(remote)}]};
      return new Promise(resolve=>{resolveWrite=resolve;});
    },
    agaiDeviceId:()=> 'device',getH:()=> '20261129_1630',N:()=>new Date(),
    getAvisPassageHour:()=> '15:00',confirmModal:(message,callback)=>{approve=callback;},
    showToast:(message,level)=>notices.push([message,level]),
    cM(){},rI(){},rPilp(){},rAccueil(){},rStatsHeader(){},
    saveData:()=>calls.push('broad-save')
  });
  for(const name of ['classerAvisPassage','classerAvisPassageCible'])vm.runInContext(extract(name),c);
  return {c,remote,local,notices,calls,approve:()=>approve(),
    succeed:()=>resolveWrite({ok:true,json:async()=>({data:{...remote,
      _avisEnAttente:false,_avisPassageClasse:true,_avisPassageClasseAt:'20261129_1630',
      _avisPassageClassePar:'admin.test',tl:[{s:'avis-classe',h:'20261129_1630'}]}})}),
    fail:()=>resolveWrite({ok:false,status:400})};
}

test('le classement ne transmet que son avis et attend la confirmation serveur',async()=>{
  const h=harness();h.c.classerAvisPassage('notice','standard');
  const pending=h.approve();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.local._avisEnAttente,true);
  assert.equal(h.notices.length,0);
  assert.deepEqual(h.calls.filter(x=>Array.isArray(x)).map(x=>x[1]),['GET','POST']);
  assert.equal(h.calls[1][0],'https://example.test/rpc/classify-notice');
  assert.deepEqual(Object.keys(JSON.parse(h.calls[1][2])).sort(),
    ['p_action_id','p_expected_record_revision','p_record_id']);
  h.succeed();await pending;
  assert.equal(h.c.IVS[0]._avisEnAttente,false);
  assert.equal(h.c.IVS[0]._avisPassageClasse,true);
  assert.equal(h.calls.includes('broad-save'),false);
  assert.match(h.notices.at(-1)[0],/confirmé par le serveur/);
});

test('un refus serveur garde l’avis en attente sans faux succès',async()=>{
  const h=harness();h.c.classerAvisPassage('notice','standard');
  const pending=h.approve();await new Promise(resolve=>setImmediate(resolve));
  h.fail();await pending;
  assert.equal(h.c.IVS[0]._avisEnAttente,true);
  assert.equal(h.calls.includes('broad-save'),false);
  assert.match(h.notices.at(-1)[0],/Avis non classé/);
});

test('une autre fiche en attente ne part pas avec le classement',async()=>{
  const h=harness({pending:true});h.c._rcPendingDirty.add('CIS05__iv__autre-rapport');
  h.c.classerAvisPassage('notice','standard');
  const pending=h.approve();await new Promise(resolve=>setImmediate(resolve));
  h.succeed();await pending;
  assert.equal(h.c._rcPendingDirty.has('CIS05__iv__autre-rapport'),true);
  assert.equal(h.c._rcPendingDirty.has('CIS05__iv__notice'),true);
  assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[1]==='POST').length,1);
});

test('deux confirmations rapprochées ne créent pas deux classements',async()=>{
  const h=harness();h.c.classerAvisPassage('notice','standard');
  const first=h.approve();await new Promise(resolve=>setImmediate(resolve));
  const second=h.c.classerAvisPassageCible('notice',false);
  assert.equal(await second,false);
  assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[1]==='POST').length,1);
  h.succeed();await first;
  assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[1]==='POST').length,1);
});
