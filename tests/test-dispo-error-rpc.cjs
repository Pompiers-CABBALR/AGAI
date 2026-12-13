const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const week='20990105';
for(const filename of ['modules/12-astreintes-js.js','app.js']){
  const source=fs.readFileSync(path.join(__dirname,'..',filename),'utf8');
  const start=source.indexOf('function astrReplacementStrongLead(wk){');
  const end=source.indexOf('function toggleDispoUnlock(wk){',start);
  assert.ok(start>=0&&end>start,filename);
  function setup(){
    const request={id:'dr_error',wk:week,caserneId:'CIS05',kind:'erreur',
      statut:'en-attente',login:'agent',replacementLogin:'',
      slots:[{key:'0_14',newVal:'false'}]};
    const oldPiquet={jour:'Lundi',debut:'20:00',fin:'00:00',chefAgres:'agent'};
    const ctx={
      ASTR_REPLACEMENT_ENABLED:true,USE_RECORDS:true,
      CU:{l:'chef-fort'},CURRENT_CASERNE_ID:'CIS05',
      PLANNING_ROTATIONS:{[week]:['eq-forte']},
      getEquipeById:id=>id==='eq-forte'?{resp:'chef-fort'}:null,
      _agaiAuthAccessToken:()=> 'token',
      _rcId:(station,type,id)=>station+'__'+type+'__'+id,RC_SEP:'__',
      _rcSaving:false,_rcPulling:false,_rcPendingDirty:new Set(),
      _rcOutboxGetRows:async()=>[],_rcPull:async()=>{ctx.pulls++;return true;},
      _agaiFetchWithTimeout:async(url,options)=>{
        ctx.calls.push({url,body:JSON.parse(options.body)});
        return {ok:true,json:async()=>ctx.rpcResult};
      },
      SB_URL:'https://example.invalid',_sbHeaders:{},
      DISPO_REQUESTS:{[week]:[request]},DISPOS:{[week]:{agent:{'0_14':true}}},
      PIQUETS:{[week]:[oldPiquet]},
      CD:()=>ctx.station,_buildDataObject:()=>({}),_writeLocalCache:()=>{ctx.cached++;},
      rAstrDispo:()=>{},rAstrPiquets:()=>{},
      showToast:message=>{ctx.toast=message;},
      calls:[],pulls:0,cached:0,station:{},rpcResult:null
    };
    vm.createContext(ctx);
    vm.runInContext(source.slice(start,end),ctx);
    return {ctx,request,oldPiquet};
  }
  test(filename+' : la décision serveur retire uniquement les heures confirmées',async()=>{
    const {ctx,request}=setup();
    const nextPiquet={jour:'Lundi',debut:'20:00',fin:'00:00',membres:[]};
    ctx.rpcResult={request:{...request,statut:'accepte'},
      sourceDispo:{wk:week,login:'agent',slots:{'0_14':false,_updatedAt:42}},
      piquets:[nextPiquet],piquetLog:[{apresValidation:true,action:'correction'}],
      piquetRevision:3};
    await ctx.astrRespondDispoErrorRequest(week,request,'accepte');
    assert.match(ctx.calls[0].url,/agai_resolve_dispo_error$/);
    assert.equal(ctx.calls[0].body.p_request_id,'CIS05__dispoRequest__dr_error');
    assert.equal(ctx.calls[0].body.p_expected_piquets[0].chefAgres,'agent');
    assert.equal(ctx.DISPOS[week].agent['0_14'],false);
    assert.equal(ctx.PIQUETS[week][0],nextPiquet);
    assert.equal(ctx.PIQUETS._replacementRevision,3);
    assert.equal(ctx.DISPO_REQUESTS[week][0].statut,'accepte');
    assert.equal(ctx.pulls,1);
  });
  test(filename+' : un autre responsable ou une copie locale en attente ne décide pas',async()=>{
    const {ctx,request}=setup();
    ctx.CU.l='chef-autre';
    await ctx.astrRespondDispoErrorRequest(week,request,'accepte');
    assert.equal(ctx.calls.length,0);
    ctx.CU.l='chef-fort';
    ctx._rcPendingDirty.add('CIS05__config__main');
    await ctx.astrRespondDispoErrorRequest(week,request,'accepte');
    assert.equal(ctx.calls.length,0);
    assert.equal(ctx.DISPOS[week].agent['0_14'],true);
  });
}
