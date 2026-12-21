const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

for(const file of ['modules/18-planning-annuel-js.js','app.js']){
  const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  function context(){
    const start=source.indexOf('function gardeWeekKeyForDay(');
    const end=source.indexOf('function rAstrGarde(',start);
    assert.ok(start>=0&&end>start);
    const c={
      ASTR_CONFIG:{weekStartDay:1},
      PLANNING_ROTATIONS:{'20261228':['E3','E2'],'20270104':['E1','E3']},
      EQUIPES:[
        {id:'E1',nom:'Equipe 1',color:'#16A34A'},
        {id:'E2',nom:'Equipe 2',color:'#2563EB'},
        {id:'E3',nom:'Equipe 3',color:'#F59E0B'}
      ],
      weekKey:d=>`${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`,
      sortEquipes:list=>list,
      astrScheduleForWeek:()=>({weekStartHour:7}),
      pad:n=>String(n).padStart(2,'0'),
      escHtml:value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;'),
      Intl,Date
    };
    vm.createContext(c);
    vm.runInContext(source.slice(start,end),c);
    return c;
  }

  test(`${file} : le début de janvier reprend la semaine de décembre`,()=>{
    const c=context();
    assert.equal(c.gardeWeekKeyForDay(new Date(2027,0,1)),'20261228');
    assert.equal(c.gardeWeekKeyForDay(new Date(2027,0,3)),'20261228');
    assert.equal(c.gardeWeekKeyForDay(new Date(2027,0,4)),'20270104');
    c.ASTR_CONFIG.weekStartDay=0;
    assert.equal(c.gardeWeekKeyForDay(new Date(2027,0,1)),'20261227');
  });

  test(`${file} : forte, astreinte et renfort suivent les équipes de la semaine`,()=>{
    const c=context();
    assert.deepEqual(Array.from(c.gardeTeamsForWeek('20261228'),eq=>eq?.id),['E3','E2','E1']);
    assert.deepEqual(Array.from(c.gardeTeamsForWeek('20270104'),eq=>eq?.id),['E1','E3','E2']);
    c.EQUIPES.push({id:'E4',nom:'Equipe 4',color:'#C026D3'});
    assert.equal(c.gardeTeamsForWeek('20270104')[2],null);
  });

  test(`${file} : le mois montre chaque jour et ouvre la semaine correspondante`,()=>{
    const c=context();
    const html=c.gardeMonthHTML(2027,0,Object.create(null));
    assert.equal((html.match(/class="annual-duty-row/g)||[]).length,32); // en-tête + 31 jours
    assert.match(html,/openGardeWeek\('20261228'\)/);
    assert.match(html,/openGardeWeek\('20270104'\)/);
    assert.match(html,/Forte<\/span><span>Astr\.<\/span><span>Renf\./);
    assert.match(html,/E3/);
    assert.match(html,/E1/);
  });

  test(`${file} : tout agent voit les douze mois, sans commandes de modification`,()=>{
    const c=context();
    const body={innerHTML:''};
    c.document={getElementById:id=>id==='astr-garde-body'?body:null};
    c.isAdminModeActive=()=>false;
    c.CC=()=>({nom:'UT test'});
    c.getMondayOfWeek=()=>new Date(2026,11,14);
    c.weekLabel=d=>d.toLocaleDateString('fr-FR');
    c.getEquipeById=id=>c.EQUIPES.find(eq=>eq.id===id);
    const start=source.indexOf('function rAstrGarde(');
    const end=source.indexOf('function setGardeSlot(',start);
    vm.runInContext('let gardeAnnee=2027;'+source.slice(start,end),c);
    c.rAstrGarde();
    assert.equal((body.innerHTML.match(/class="annual-duty-month"/g)||[]).length,12);
    assert.match(body.innerHTML,/UT test/);
    assert.match(body.innerHTML,/Renf\./);
    assert.doesNotMatch(body.innerHTML,/Modifier les affectations hebdomadaires/);
    c.isAdminModeActive=()=>true;
    c.rAstrGarde();
    assert.match(body.innerHTML,/Modifier les affectations hebdomadaires/);
    assert.match(body.innerHTML,/data-wk="20261228"/);
  });
}

const rights=fs.readFileSync(path.join(__dirname,'..','modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js'),'utf8');
test('la consultation annuelle est ouverte à tous mais les écritures restent administrateur',()=>{
  assert.match(rights,/navCalendrier\.classList\.toggle\('hidden',!CU\)/);
  const source=fs.readFileSync(path.join(__dirname,'..','modules/18-planning-annuel-js.js'),'utf8');
  assert.match(source,/function rCalendrier\(\)/);
  for(const name of ['setGardeSlot','setEquipeSemaine','remplirGardeAuto','effacerPlanningAnnee']){
    assert.match(source,new RegExp('function '+name+'\\([^]*?\\)\\{\\s*if\\(!isAdminModeActive\\(\\)\\)return;'));
  }
});
