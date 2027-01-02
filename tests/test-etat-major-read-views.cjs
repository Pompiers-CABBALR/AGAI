const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');

const escape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const stations=[{id:'CIS02',nom:'UT Divion',couleur:'#145DBF'},
  {id:'CIS05',nom:'UT Lapugnoy',couleur:'#CA3128'}];

test('la liste des formateurs est séparée des rapports et masquée sans rôle autorisé',()=>{
  assert.match(html,/id="form-btn-repertoire"[^>]+style="display:none;"/);
  const formateurs=html.slice(html.indexOf('id="form-tab-formateurs"'),html.indexOf('id="form-tab-repertoire"'));
  assert.doesNotMatch(formateurs,/id="etat-major-trainers-panel"/);
  assert.match(html.slice(html.indexOf('id="form-tab-repertoire"')),/id="etat-major-trainers-panel"/);
  const source=fs.readFileSync('modules/20-formations-js.js','utf8');
  assert.match(source,/tab==='repertoire'&&!canReadTrainerDirectory\(\)/);
  assert.match(html,/id="acc-etat-major-formation" hidden/);
  assert.match(html,/Voir la liste des formateurs de toutes les casernes/);
});
test('le calendrier FMPA est visible pour tout agent, sans ouvrir les rapports de formation',()=>{
  const rights=fs.readFileSync('modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js','utf8');
  const form=fs.readFileSync('modules/20-formations-js.js','utf8');
  const ui=fs.readFileSync('modules/06-ui-js-accueil-js.js','utf8');
  assert.match(rights,/navCalendrier\.classList\.toggle\('hidden',!CU\)/);
  assert.match(ui,/if\(id==='calendrier'\)rCalendrier\(\)/);
  assert.match(form,/\['fmpa','stagiaires','formateurs'\]\.forEach/);
  assert.doesNotMatch(form,/showFormTab\('calendrier'/);
  const calendarSql=fs.readFileSync('supabase/migrations/20261220202951_fmpa_shared_calendar.sql','utf8');
  assert.match(calendarSql,/agai_fmpa_themes_read[\s\S]*actor\.can_login/);
  assert.match(calendarSql,/agai_fmpa_dates_read[\s\S]*status = 'confirmed'/);
});
test('la carte État-Major montre le responsable formation sans déplacer sa caserne',()=>{
  const source=fs.readFileSync('modules/05-admin-js-partie-1-2-vues-globales-superadmin.js','utf8');
  const start=source.indexOf('function renderSuperAdminTrainingLead(){');
  const end=source.indexOf('function refreshSuperAdminTrainingLead(){',start);
  assert.ok(start>=0&&end>start);
  const ctx={SUPERADMIN_ACCESS_AUDIT:{accounts:[{login:'formateur.test',firstName:'Valéry',lastName:'Exemple',caserneId:'CIS05',appRole:'responsable_formation'}]},
    SUPERADMIN_ALL_STATIONS_LOADED:false,CASERNES:stations,OP_CASERNES:()=>stations,CASERNE_DATA:{},escHtml:escape};
  vm.runInNewContext(source.slice(start,end),ctx);
  const card=ctx.renderSuperAdminTrainingLead();
  assert.match(card,/Valéry Exemple/);
  assert.match(card,/Rattachement opérationnel conservé : UT Lapugnoy/);
  assert.match(card,/saOpenEtatMajorTrainers/);
  assert.doesNotMatch(card,/mot de passe|secret/i);
});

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
      etatMajorReadRpc:async()=>{calls++;return [{caserne_id:'CIS02',nom:'<script>',prenom:'Agent',grade:'Caporal',fonctions:['FMPA']},
        {caserne_id:'EMAJ',nom:'Formateur',prenom:'Exemple',grade:'Lieutenant',fonction:'Responsable formation',caserne_exercice:'CIS05',fonctions:['Secourisme']}];},
      CASERNES:stations,OP_CASERNES:()=>stations,sortedCasernesForDisplay:items=>items,escHtml:escape};
    const rights=fs.readFileSync('modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js','utf8');
    vm.runInNewContext(rights.slice(rights.indexOf('function canReadTrainerDirectory(){'),rights.indexOf('function hasFormationRight(){')),ctx);
    vm.runInNewContext(source.slice(source.indexOf('function hideTrainerDirectory(){'),source.indexOf('function rFormation()')),ctx);
    vm.runInNewContext(source.slice(start,end),ctx);
    await ctx.refreshEtatMajorTrainers();
    assert.equal(panel.style.display,'none');
    assert.equal(calls,0);
    ctx.CU={l:'chef',appRole:'chef_corps'};
    await ctx.refreshEtatMajorTrainers();
    assert.equal(panel.style.display,'');
    assert.equal(calls,1);
    ctx.CU={l:'formateur',appRole:'responsable_formation'};
    await ctx.refreshEtatMajorTrainers();
    assert.equal(calls,2);
    assert.match(panel.innerHTML,/UT Divion/);
    assert.match(panel.innerHTML,/État-Major/);
    assert.match(panel.innerHTML,/Rattachement opérationnel actuel : UT Lapugnoy/);
    assert.match(panel.innerHTML,/&lt;script&gt;/);
    assert.doesNotMatch(panel.innerHTML,/<script>/);
    ctx.etatMajorReadRpc=async()=>{throw new Error('offline');};
    await ctx.refreshEtatMajorTrainers();
    assert.match(panel.innerHTML,/Liste indisponible/);
    assert.match(panel.innerHTML,/Réessayer/);
  });
}
