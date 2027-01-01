const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const bundle=process.env.AGAI_TEST_BUNDLE==='1';
function extract(source,name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
  const body=source.indexOf('{',start);let depth=0;
  for(let i=body;i<source.length;i++){
    if(source[i]==='{')depth++;
    if(source[i]==='}'&&!--depth)return source.slice(start,i+1);
  }
  throw Error('Fonction incomplète : '+name);
}
function training(year,extra={}){
  return {id:'training-'+year,titre:'Formation '+year,ddebut:year+'-01-04',dfin:year+'-01-04',joursFormation:[year+'-01-04'],hmatind:'08:00',hmatinf:'12:00',participants:['agent'],auteur:'agent',...extra};
}
function harness({admin=true,records=[training('2026')]}={}){
  let now='2027-01-01T00:03:00';
  class Clock extends Date{
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return new Date(now).getTime();}
  }
  const elements=new Map();
  const element=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',value:'',style:{}});return elements.get(id);};
  const data={formStag:JSON.parse(JSON.stringify(records)),formForm:JSON.parse(JSON.stringify(records)),fmpas:[{id:'fmpa-2026',date:'2026-12-23',theme:'FMPA 2026',hDebut:'17:30',hFin:'19:30',participants:['agent'],formateurs:[],auteur:'agent',ts:1}]};
  const c=vm.createContext({Date:Clock,CURRENT_CASERNE_ID:'CIS05',CASERNE_DATA:{CIS05:data},CU:{l:'agent'},
    USERS:[{l:'agent',nom:'Agent',prenom:'Test'},{l:'autre',nom:'Autre',prenom:'Test'}],
    document:{getElementById:element},hasAdministrativeAccount:()=>admin,isAdminModeActive:()=>admin,isSuperAdmin:()=>admin,
    escHtml:x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
    pad:x=>String(x).padStart(2,'0'),fmpaNumStr:()=>'',dureeFormatHHMM:x=>x||'02:00',
    saveData:()=>assert.fail('Le rendu ne doit pas écrire'),fetch:()=>assert.fail('Le rendu ne doit pas contacter le serveur')});
  function load(file,name){vm.runInContext(extract(read(bundle?'app.js':file),name),c);}
  load('modules/14-stats-js.js','getJoursFeries');
  for(const name of ['formationCalendarDays','formationTrainingDays'])load('modules/09-pilp-js.js',name);
  load('modules/12-astreintes-js.js','dureeMinutesHHMM');
  for(const name of ['formStagGetData','formFormGetData','fmpaGetData','formationVisibleInHistory','formSlotMins','formMinsTotal','formMinsToStr','formationHistoryYears','formationHistoryYearGroup','rFormStagList','rFormFormList','rFormRecapByYear','rFormStagRecap','rFormFormRecap','rFmpaList'])load('modules/20-formations-js.js',name);
  return {c,data,element,setNow:value=>{now=value;},render(){c.rFormStagList();c.rFormStagRecap();c.rFormFormList();c.rFormFormRecap();c.rFmpaList();}};
}
function yearGroup(html,id){
  const escaped=id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const match=html.match(new RegExp('<details\\b([^>]*\\bid="'+escaped+'"[^>]*)>([\\s\\S]*?)</details>'));
  assert.ok(match,'Année absente : '+id);
  return {open:/\bopen\b/.test(match[1]),body:match[2]};
}
const views=[['formstag-list','fstag'],['formform-list','fform'],['fmpa-list','fmpa'],['formstag-recap','fstagrecap'],['formform-recap','fformrecap']];

test('au 1er janvier, 2027 est ouverte en premier et 2026 reste consultable mais repliée dans les cinq vues',()=>{
  const h=harness(),before=JSON.stringify(h.data);h.render();
  for(const [id,prefix] of views){
    const html=h.element(id).innerHTML;
    assert.ok(html.indexOf(prefix+'y2027')<html.indexOf(prefix+'y2026'));
    assert.equal(yearGroup(html,prefix+'y2027').open,true);
    assert.match(yearGroup(html,prefix+'y2027').body,/Aucune.*2027/);
    assert.equal(yearGroup(html,prefix+'y2026').open,false);
    assert.match(yearGroup(html,prefix+'y2026').body,/Formation 2026|FMPA 2026/);
  }
  assert.equal(JSON.stringify(h.data),before);
});

for(const [id,prefix] of [['formstag-recap','fstagrecap'],['formform-recap','fformrecap']]){
  test(id+' : les totaux de 2027 ne cumulent ni 2026 ni les formations futures',()=>{
    const h=harness({records:[training('2026',{hmatinf:'15:00'}),training('2027'),training('2028',{hmatinf:'10:00'})]});h.render();
    const html=h.element(id).innerHTML,current=yearGroup(html,prefix+'y2027');
    assert.match(current.body,/Total : <strong>04:00/);assert.doesNotMatch(current.body,/Formation 2026|Formation 2028|13:00/);
    assert.match(yearGroup(html,prefix+'y2026').body,/Total : <strong>07:00/);
    assert.match(yearGroup(html,prefix+'y2028').body,/Total : <strong>02:00/);
    assert.equal(yearGroup(html,prefix+'y2028').open,false);
  });
}

test('une formation à cheval sur le nouvel an répartit ses seules journées retenues sans doubler les heures',()=>{
  const entry=training('2026',{ddebut:'2026-12-28',dfin:'2027-01-04',joursFormation:['2026-12-28','2026-12-30','2027-01-02','2027-01-04']});
  const h=harness({records:[entry]});h.render();
  assert.equal(h.c.formMinsTotal(entry),16*60);
  assert.equal(h.c.formMinsTotal(entry,'2026'),8*60);assert.equal(h.c.formMinsTotal(entry,'2027'),8*60);
  assert.equal(h.c.formMinsTotal(entry,'2028'),0);
  for(const [id,prefix] of views.filter(([id])=>id.endsWith('recap'))){
    assert.match(yearGroup(h.element(id).innerHTML,prefix+'y2027').body,/Total : <strong>08:00/);
    assert.match(yearGroup(h.element(id).innerHTML,prefix+'y2026').body,/Total : <strong>08:00/);
  }
  assert.equal(h.data.formStag.length,1);assert.equal(h.data.formForm.length,1);
});

test('en mode normal les années ne révèlent pas les formations ou heures des autres agents',()=>{
  const h=harness({admin:false,records:[training('2026'),training('2027'),training('2027',{id:'private',titre:'Formation confidentielle',participants:['autre'],auteur:'autre'})]});
  h.data.fmpas.push({id:'private',date:'2027-01-01',theme:'FMPA confidentielle',participants:['autre'],formateurs:[],auteur:'autre'});h.render();
  for(const [id] of views){assert.doesNotMatch(h.element(id).innerHTML,/confidentielle|Autre Test/);}
  assert.match(yearGroup(h.element('formstag-recap').innerHTML,'fstagrecapy2027').body,/Total : <strong>04:00/);
});

test('un formateur FMPA garde accès à sa séance sans être participant ni auteur',()=>{
  const h=harness({admin:false,records:[]});
  h.data.fmpas=[{id:'trainer',date:'2027-01-01',theme:'Séance encadrée',participants:['autre'],formateurs:['agent'],auteur:'autre'}];h.c.rFmpaList();
  assert.match(yearGroup(h.element('fmpa-list').innerHTML,'fmpay2027').body,/Séance encadrée/);
});

test('les cinq vues présentent aussi la nouvelle année quand leur historique est vide',()=>{
  const h=harness({records:[]});h.data.fmpas=[];h.render();
  for(const [id,prefix] of views){const group=yearGroup(h.element(id).innerHTML,prefix+'y2027');assert.equal(group.open,true);assert.match(group.body,/Aucune.*2027/);}
});

test('le passage à 2028 est recalculé au prochain affichage sans numéro d’année figé',()=>{
  const h=harness({records:[training('2026'),training('2027')]});h.render();h.setNow('2028-01-01T00:01:00');h.render();
  for(const [id,prefix] of views){
    assert.equal(yearGroup(h.element(id).innerHTML,prefix+'y2028').open,true);
    assert.equal(yearGroup(h.element(id).innerHTML,prefix+'y2026').open,false);
  }
  assert.equal(yearGroup(h.element('formstag-recap').innerHTML,'fstagrecapy2027').open,false);
});

test('le rendu des historiques préserve les champs non enregistrés et les données de l’autre caserne',()=>{
  const h=harness();h.c.CASERNE_DATA.CIS04={formStag:[training('2027',{titre:'Autre caserne'})]};
  const before=JSON.stringify(h.c.CASERNE_DATA);h.element('fstag-titre').value='Saisie en cours';h.render();
  assert.equal(h.element('fstag-titre').value,'Saisie en cours');assert.equal(JSON.stringify(h.c.CASERNE_DATA),before);
  for(const [id] of views)assert.doesNotMatch(h.element(id).innerHTML,/Autre caserne/);
});
