const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const escape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const stations=[{id:'CIS02',nom:'UT Divion',couleur:'#145DBF'},
  {id:'CIS05',nom:'UT Lapugnoy',couleur:'#CA3128'}];

for(const file of ['modules/05-admin-js-partie-1-2-vues-globales-superadmin.js','app.js']){
  const source=fs.readFileSync(file,'utf8');
  const start=source.indexOf('async function refreshChefCorpsStaffing(){');
  const end=source.indexOf('function getIvsForCC(){',start);
  assert.ok(start>=0&&end>start,`${file}: vue des effectifs absente`);
  test(`${file}: le chef de corps voit les situations par caserne sans données individuelles`,async()=>{
    const panel={innerHTML:''};
    const ctx={CU:{l:'chef'},document:{getElementById:id=>id==='cc-staffing'?panel:null},
      etatMajorReadRpc:async()=>[{caserne_id:'CIS05',actifs:12,arrets:1,disponibilites:2}],
      OP_CASERNES:()=>stations,sortedCasernesForDisplay:items=>items,escHtml:escape};
    vm.runInNewContext(source.slice(start,end),ctx);
    await ctx.refreshChefCorpsStaffing();
    assert.match(panel.innerHTML,/UT Lapugnoy/);
    assert.match(panel.innerHTML,/Actifs : 12/);
    assert.match(panel.innerHTML,/Arrêt de travail : 1/);
    assert.match(panel.innerHTML,/Mise en disponibilité : 2/);
    assert.match(panel.innerHTML,/UT Divion/);
    assert.doesNotMatch(panel.innerHTML,/secret@example/);
    ctx.etatMajorReadRpc=async()=>{throw new Error('offline');};
    await ctx.refreshChefCorpsStaffing();
    assert.match(panel.innerHTML,/Effectifs indisponibles/);
    assert.match(panel.innerHTML,/Réessayer/);
    assert.doesNotMatch(panel.innerHTML,/Actifs : 0/);
  });
}

for(const file of ['modules/20-formations-js.js','app.js']){
  const source=fs.readFileSync(file,'utf8');
  const start=source.indexOf('async function refreshEtatMajorTrainers(){');
  const end=source.indexOf('function rFormStagList(){',start);
  assert.ok(start>=0&&end>start,`${file}: vue des formateurs absente`);
  test(`${file}: seuls les rôles État-Major voient les formateurs inter-casernes`,async()=>{
    const panel={innerHTML:'',style:{}};
    let calls=0;
    const ctx={CU:{l:'agent',appRole:'agent'},
      document:{getElementById:id=>id==='etat-major-trainers-panel'?panel:null},
      etatMajorReadRpc:async()=>{calls++;return [{caserne_id:'CIS02',nom:'<script>',prenom:'Agent',grade:'Caporal',fonctions:['FMPA']}];},
      OP_CASERNES:()=>stations,sortedCasernesForDisplay:items=>items,escHtml:escape};
    vm.runInNewContext(source.slice(start,end),ctx);
    await ctx.refreshEtatMajorTrainers();
    assert.equal(panel.style.display,'none');
    assert.equal(calls,0);
    ctx.CU={l:'chef',appRole:'chef_corps'};
    await ctx.refreshEtatMajorTrainers();
    assert.equal(panel.style.display,'none');
    assert.equal(calls,0);
    ctx.CU={l:'formateur',appRole:'responsable_formation'};
    await ctx.refreshEtatMajorTrainers();
    assert.equal(calls,1);
    assert.match(panel.innerHTML,/UT Divion/);
    assert.match(panel.innerHTML,/&lt;script&gt;/);
    assert.doesNotMatch(panel.innerHTML,/<script>/);
    ctx.etatMajorReadRpc=async()=>{throw new Error('offline');};
    await ctx.refreshEtatMajorTrainers();
    assert.match(panel.innerHTML,/Liste indisponible/);
    assert.match(panel.innerHTML,/Réessayer/);
  });
}
