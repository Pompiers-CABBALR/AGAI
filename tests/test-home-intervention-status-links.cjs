const assert=require('node:assert/strict');
const fs=require('./helpers/normalized-fs.cjs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const moduleSource=fs.readFileSync(path.join(root,'modules/06-ui-js-accueil-js.js'),'utf8');
const bundle=fs.readFileSync(path.join(root,'app.js'),'utf8');
const markup=fs.readFileSync(path.join(root,'index.html'),'utf8');
const styles=fs.readFileSync(path.join(root,'style.css'),'utf8');
function sourceOf(source,name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name+' absent');
  const body=source.indexOf('{',start);let depth=0;
  for(let i=body;i<source.length;i++){
    if(source[i]==='{')depth++;
    if(source[i]==='}'&&!--depth)return source.slice(start,i+1);
  }
  throw Error(name+' incomplet');
}
function classes(){
  const values=new Set();
  return {add:name=>values.add(name),remove:name=>values.delete(name),contains:name=>values.has(name)};
}
function contextForNavigation(access=true){
  const stdPending={classList:classes()},stdOngoing={classList:classes()};
  const pilpPending={classList:classes()},pilpOngoing={classList:classes()};
  const elements={
    'fb-en-attente':stdPending,'fb-en-cours':stdOngoing,
    'pilp-fb-en-attente':pilpPending,'pilp-fb-en-cours':pilpOngoing,
    'subtab-btn-std':{},'subtab-btn-pilp':{},'nav-interv':{},
    'intervention-filter-row':{querySelectorAll:()=>[stdPending,stdOngoing]},
    'pilp-filter-row':{querySelectorAll:()=>[pilpPending,pilpOngoing]}
  };
  const calls=[];
  const context={CU:{l:'agent'},flt:'all',fltPilp:'all',
    hasRight:()=>access,canSeePILP:()=>true,
    document:{getElementById:id=>elements[id]||null},
    showSubtab:(scope,button,defer)=>calls.push(['subtab',scope,button,defer]),
    showT:(page,button)=>calls.push(['page',page,button])
  };
  vm.createContext(context);
  for(const name of ['accueilInterventionStatCard','openAccueilInterventionFilter'])
    vm.runInContext(sourceOf(moduleSource,name),context);
  return {context,calls,elements};
}

test('les cartes ouvrent la liste normale avec le bon filtre, sans changer les statuts',()=>{
  const {context,calls,elements}=contextForNavigation();
  assert.match(context.accueilInterventionStatCard(2,'En cours','std','en-cours'),
    /openAccueilInterventionFilter\('std','en-cours'\)/);
  context.openAccueilInterventionFilter('std','en-cours');
  assert.equal(context.flt,'en-cours');
  assert.equal(context.fltPilp,'all');
  assert.equal(elements['fb-en-cours'].classList.contains('active'),true);
  assert.equal(calls[0][1],'std');
  assert.equal(calls[0][3],true,'la liste est rendue une seule fois par la navigation');
  assert.equal(calls[1][1],'interv');
});

test('la carte PILP ouvre directement le sous-onglet PILP filtré en attente',()=>{
  const {context,calls,elements}=contextForNavigation();
  assert.match(context.accueilInterventionStatCard(1,'Interventions PILP en attente','pilp','en-attente'),
    /openAccueilInterventionFilter\('pilp','en-attente'\)/);
  context.openAccueilInterventionFilter('pilp','en-attente');
  assert.equal(context.fltPilp,'en-attente');
  assert.equal(context.flt,'all');
  assert.equal(elements['pilp-fb-en-attente'].classList.contains('active'),true);
  assert.equal(calls[0][1],'pilp');
  assert.equal(calls[1][1],'interv');
});

test('une carte reste en lecture seule si le menu Interventions est interdit',()=>{
  const {context,calls}=contextForNavigation(false);
  assert.doesNotMatch(context.accueilInterventionStatCard(1,'En attente','std','en-attente'),/<button/);
  context.openAccueilInterventionFilter('pilp','en-attente');
  assert.equal(calls.length,0);
});

test('la carte En cours PILP ouvre le filtre PILP en cours et respecte les droits',()=>{
  const {context,calls,elements}=contextForNavigation();
  assert.match(context.accueilInterventionStatCard(2,'En cours PILP','pilp','en-cours'),
    /openAccueilInterventionFilter\('pilp','en-cours'\)/);
  elements['pilp-fb-en-attente'].classList.add('active');
  context.openAccueilInterventionFilter('pilp','en-cours');
  assert.equal(context.fltPilp,'en-cours');
  assert.equal(context.flt,'all');
  assert.equal(elements['pilp-fb-en-cours'].classList.contains('active'),true);
  assert.equal(elements['pilp-fb-en-attente'].classList.contains('active'),false);
  assert.equal(calls[0][1],'pilp');
  assert.equal(calls[1][1],'interv');
  calls.length=0;context.canSeePILP=()=>false;
  assert.doesNotMatch(context.accueilInterventionStatCard(2,'En cours PILP','pilp','en-cours'),/<button/);
  context.openAccueilInterventionFilter('pilp','en-cours');
  assert.equal(calls.length,0);
});

test('l’accueil compte les statuts actifs, même commencés avant aujourd’hui',()=>{
  const {context}=contextForNavigation();
  const nodes={'acc-bonjour':{},'acc-date':{},'acc-stats':{}};
  context.document.getElementById=id=>nodes[id]||null;
  context.N=()=>new Date(2026,10,2,12,0);
  context.IVS=[{s:'en-attente',h:'20261031_1000'},
    {s:'en-cours',h:'20261031_1100'},{s:'en-cours',_isPilip:true}];
  context.PILP_IVS=[{s:'en-attente',h:'20261031_1200'},
    {s:'en-cours',h:'20261031_1300'},{s:'en-cours',h:'20261101_1400'},
    {s:'selectionne'},{s:'terminee'},{s:'annulee'}];
  context.isInterventionComptabilisee=()=>true;
  context.statsInterventionInPeriod=()=>false;
  context.rStatsHeader=()=>{};
  vm.runInContext(sourceOf(moduleSource,'rAccueil'),context);
  context.rAccueil();
  const before=JSON.stringify([context.IVS,context.PILP_IVS]);
  assert.match(nodes['acc-stats'].innerHTML,/<div class="acc-stat-val">1<\/div><div class="acc-stat-lbl">En attente<\/div>/);
  assert.match(nodes['acc-stats'].innerHTML,/<div class="acc-stat-val">1<\/div><div class="acc-stat-lbl">En cours<\/div>/);
  assert.match(nodes['acc-stats'].innerHTML,/Interventions PILP en attente/);
  assert.match(nodes['acc-stats'].innerHTML,/acc-stat-val">2<\/div><div class="acc-stat-lbl">En cours PILP/);
  context.PILP_IVS[1].s='terminee';context.rAccueil();
  assert.match(nodes['acc-stats'].innerHTML,/acc-stat-val">1<\/div><div class="acc-stat-lbl">En cours PILP/);
  context.PILP_IVS[2].s='terminee';context.rAccueil();
  assert.match(nodes['acc-stats'].innerHTML,/acc-stat-val">0<\/div><div class="acc-stat-lbl">En cours PILP/);
  context.PILP_IVS[1].s='en-cours';context.PILP_IVS[2].s='en-cours';
  assert.equal(JSON.stringify([context.IVS,context.PILP_IVS]),before);
  context.canSeePILP=()=>false;context.rAccueil();
  assert.doesNotMatch(nodes['acc-stats'].innerHTML,/En cours PILP|Interventions PILP en attente/);
});

test('les cinq compteurs occupent deux lignes sur téléphone et une sur ordinateur',()=>{
  const {context}=contextForNavigation();
  const nodes={'acc-bonjour':{},'acc-date':{},'acc-stats':{}};
  context.document.getElementById=id=>nodes[id]||null;
  context.N=()=>new Date(2026,10,2,12,0);
  context.IVS=[];context.PILP_IVS=[];
  context.isInterventionComptabilisee=()=>true;
  context.statsInterventionInPeriod=()=>false;
  context.rStatsHeader=()=>{};
  vm.runInContext(sourceOf(moduleSource,'rAccueil'),context);
  context.rAccueil();
  const html=nodes['acc-stats'].innerHTML;
  assert.equal((html.match(/acc-stat-status/g)||[]).length,2);
  assert.equal((html.match(/acc-stat-summary/g)||[]).length,3);
  assert.equal((html.match(/class="acc-stat pilp/g)||[]).length,2);
  assert.match(html,/acc-stat-val">0<\/div><div class="acc-stat-lbl">En cours PILP/);
  assert.match(styles,/\.accueil-stats\{display:grid;grid-template-columns:repeat\(6,minmax\(0,1fr\)\);gap:10px;\}/);
  assert.match(styles,/\.accueil-stats \.acc-stat-status\{grid-column:span 3;\}/);
  assert.match(styles,/\.accueil-stats \.acc-stat-summary\{grid-column:span 2;\}/);
  assert.match(styles,/@media\(min-width:768px\)\{\s*\.accueil-stats\{grid-template-columns:repeat\(10,minmax\(0,1fr\)\);\}/);
  assert.match(styles,/\.acc-stat\.pilp\{grid-column:span 3;\}/);
  assert.match(styles,/\.accueil-stats \.acc-stat-status,\.accueil-stats \.acc-stat-summary\{grid-column:span 2;\}/);
  assert.match(styles,/\.accueil-stats \.acc-stat\.pilp\{grid-column:span 5;\}/);
  assert.equal((styles.match(/\.accueil-stats\{grid-template-columns:/g)||[]).length,1,'aucune règle ultérieure ne doit rétablir quatre colonnes');
  assert.match(styles,/@media\(max-width:767px\)\{\s*\.accueil-stats\{gap:6px;\}/);
  assert.match(styles,/\.accueil-stats \.acc-stat:not\(\.pilp\)\{padding:8px 5px;/);
  assert.match(styles,/\.accueil-stats \.acc-stat-summary \.acc-stat-val\{font-size:clamp\(20px,6\.5vw,26px\);\}/);
});

test('les compteurs jour, mois et année incluent les PILP terminées et excluent leurs copies techniques',()=>{
  const {context}=contextForNavigation(),nodes={'acc-bonjour':{},'acc-date':{},'acc-stats':{}};
  context.document.getElementById=id=>nodes[id]||null;context.N=()=>new Date(2026,10,2,12,0);
  context.IVS=[{s:'terminee',h:'20261102_0900'},{s:'terminee',h:'20261102_0900',_lienPilpSourceId:'pilp-1'},{s:'terminee',h:'20261102_0900',_isPilip:true}];
  context.PILP_IVS=[{s:'terminee',h:'20261102_0900'},{s:'terminee',h:'20261101_0900'},{s:'terminee',h:'20261010_0900'},{s:'terminee',h:'20251102_0900'},{s:'en-attente',h:'20261102_0900'},{s:'annulee',h:'20261102_0900'}];
  const auth=fs.readFileSync(path.join(root,'modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js'),'utf8');vm.runInContext(sourceOf(auth,'isInterventionComptabilisee'),context);
  context.statsInterventionInPeriod=(iv,prefix)=>iv.h.startsWith(prefix);context.rStatsHeader=()=>{};vm.runInContext(sourceOf(moduleSource,'rAccueil'),context);context.rAccueil();
  const html=nodes['acc-stats'].innerHTML;
  assert.match(html,/acc-stat-val[^>]*>2<\/div><div class="acc-stat-lbl">Interventions aujourd'hui/);
  assert.match(html,/acc-stat-val[^>]*>3<\/div><div class="acc-stat-lbl">Ce mois de novembre/);
  assert.match(html,/acc-stat-val[^>]*>4<\/div><div class="acc-stat-lbl">Depuis le début de l'année 2026/);
  assert.match(html,/acc-stat-val[^>]*>1<\/div><div class="acc-stat-lbl">Interventions PILP en attente/);
});

test('les fonctions du module et du bundle restent identiques',()=>{
  for(const name of ['accueilInterventionStatCard','openAccueilInterventionFilter'])
    assert.equal(sourceOf(moduleSource,name),sourceOf(bundle,name),name);
  for(const fragment of [
    "const nbEnCours=IVS.filter(iv=>!iv._isPilip&&iv.s==='en-cours').length;",
    "accueilInterventionStatCard(nbPilpAtt,'Interventions PILP en attente','pilp','en-attente')",
    "const nbPilpEnCours=PILP_IVS.filter(iv=>iv.s==='en-cours').length;",
    "accueilInterventionStatCard(nbPilpEnCours,'En cours PILP','pilp','en-cours')"
  ])assert.ok(sourceOf(bundle,'rAccueil').includes(fragment));
  for(const id of ['fb-en-attente','fb-en-cours','pilp-fb-en-attente','pilp-fb-en-cours'])
    assert.match(markup,new RegExp('id="'+id+'"'));
});
