const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

for(const file of ['modules/17-animal-js.js','app.js']){
  test(`${file}: la vue globale du chef de corps ne synchronise que l'État-Major`,()=>{
    const source=fs.readFileSync(file,'utf8');
    const start=source.indexOf('function _rcSyncScopeCaserne(){');
    const end=source.indexOf('async function _rcFetchAllActiveRows(',start);
    assert.ok(start>=0&&end>start);
    const ctx={document:{getElementById:()=>({style:{display:'block'}})},
      GLOBAL_ROLE:'chef_corps',CURRENT_CASERNE_ID:null,
      CU:{appRole:'chef_corps',caserneId:'EMAJ'}};
    vm.runInNewContext(source.slice(start,end),ctx);
    assert.equal(ctx._rcSyncScopeCaserne(),'EMAJ');
    assert.equal(ctx._rcPullScopeFilter(),'&caserne=in.(_GLOBAL,EMAJ)');
    ctx.CURRENT_CASERNE_ID='CIS05';
    assert.equal(ctx._rcSyncScopeCaserne(),'CIS05');
    ctx.GLOBAL_ROLE='superadmin';
    assert.equal(ctx._rcSyncScopeCaserne(),'');
  });
}
