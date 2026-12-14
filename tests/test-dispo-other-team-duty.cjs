const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

for(const file of ['modules/12-astreintes-js.js','app.js']){
  const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  test(`${file} : les autres équipes indiquent leur astreinte pour la semaine affichée`,()=>{
    const start=source.indexOf('function dispoOtherTeamHeading(');
    const end=source.indexOf('// ── Planning rotation',start);
    assert.ok(start>=0&&end>start);
    const context={escHtml:value=>String(value)};
    vm.createContext(context);
    vm.runInContext(source.slice(start,end),context);
    const team={nom:'Equipe 2',color:'#3498DB'};
    assert.match(context.dispoOtherTeamHeading(team,5,'forte'),/Equipe 2 \(5\).*Astreinte forte/);
    assert.match(context.dispoOtherTeamHeading(team,5,'faible'),/Equipe 2 \(5\).*Astreinte<\/span>/);
    assert.doesNotMatch(context.dispoOtherTeamHeading(team,5,'autre'),/Astreinte/);
    const other=source.slice(source.indexOf("} else if(dispoSubMode==='autres'){"),source.indexOf('// Modes mes / equipe'));
    assert.match(other,/planningEquipeGroups\(wk\)/);
    assert.match(other,/dispoOtherTeamHeading\(eq,membres\.length,dutyByTeam\.get\(eq\.id\)\)/);
  });
}
