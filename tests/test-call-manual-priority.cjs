const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

for(const file of ['modules/07-appel-js.js','app.js']){
  const source=fs.readFileSync(file,'utf8');
  const start=source.indexOf('function toggleAppelPriority(){');
  const end=source.indexOf('function getInterventionPhones(',start);
  assert.ok(start>=0&&end>start,`${file}: contrôle de priorité absent`);
  test(`${file}: un motif est obligatoire lorsque la priorité est cochée`,()=>{
    const fields={
      'chk-prioritaire':{checked:true},
      'appel-priorite-motif':{value:'  ',attrs:{},setAttribute(key,value){this.attrs[key]=value;}},
      'appel-priorite-error':{style:{}},
      'appel-priorite-wrap':{style:{}}
    };
    const ctx={document:{getElementById:id=>fields[id]||null}};
    vm.runInNewContext(source.slice(start,end)+'\nglobalThis.validate=validateAppelPriority;globalThis.toggle=toggleAppelPriority;',ctx);
    ctx.toggle();
    assert.equal(ctx.validate(),false);
    assert.equal(fields['appel-priorite-error'].style.display,'block');
    fields['appel-priorite-motif'].value='Guêpes dans le logement d’une personne âgée';
    assert.equal(ctx.validate(),true);
    fields['chk-prioritaire'].checked=false;
    assert.equal(ctx.validate(),true);
  });
}

test('la migration refuse une priorité sans motif côté serveur',()=>{
  const sql=fs.readFileSync('supabase/migrations/20261220214047_call_manual_priority_guard_20261220.sql','utf8');
  assert.match(sql,/new\.data->>'_prioritaire'/);
  assert.match(sql,/new\.data->>'_prioriteMotif'/);
  assert.match(sql,/before insert or update of data,deleted,type on public\.records/);
});

test('la justification figure dans le rapport avec échappement HTML',()=>{
  const report=fs.readFileSync('modules/16-email-js.js','utf8');
  assert.match(report,/if\(iv\._prioritaire&&iv\._prioriteMotif\)/);
  assert.match(report,/Intervention prioritaire — justification :<\/strong> '\+escHtml\(iv\._prioriteMotif\)/);
});
