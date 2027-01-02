const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),bundle=process.env.AGAI_TEST_BUNDLE==='1';
const management=fs.readFileSync(path.join(root,bundle?'app.js':'modules/11-admin-js-partie-2-2-gestion-utilisateurs.js'),'utf8');
const sa=fs.readFileSync(path.join(root,bundle?'app.js':'modules/05-admin-js-partie-1-2-vues-globales-superadmin.js'),'utf8');
function section(source,first,next){const a=source.indexOf(first),b=source.indexOf(next,a);assert.ok(a>=0&&b>a,first);return source.slice(a,b);}
function setup(station='CIS05',superadmin=true){
 const user={l:'formation.test',nom:'Formation',prenom:'Test',responsableFormation:true,appRole:'responsable_formation',fonction:"Chef d'agrès tout engin",fonction2:"Chef d'agrès tout engin",rights:["Prise d'appel",'Interventions','Formation',"Chef d'agrès"],fonctionsFormateur:['FPS']};
 const users=[user],elements={'admin-tbody':{innerHTML:''},'admin-emaj-operational-link':{hidden:true,innerHTML:''}};
 const calls=[];const c=vm.createContext({CURRENT_CASERNE_ID:station,USERS:users,PERSONNEL_ONLINE_GATE:false,GLOBAL_ROLE:'superadmin',GRADES:[],FONCTIONS:[],CU:{l:'super.test'},
  document:{getElementById:id=>elements[id]||null},getChefCorpsAccount:()=>null,isSuperAdmin:()=>superadmin,sortByName:arr=>arr.slice(),
  CASERNES:[{id:'CIS05',nom:'UT test'}],OP_CASERNES:()=>[{id:'CIS05',nom:'UT test'}],CASERNE_DATA:{CIS05:{users}},SUPERADMIN_ACCESS_AUDIT:null,EMAJ_ROLE_ROSTER:null,
  getCaserneAdmins:()=>[],personnelStatusAt:()=> 'actif',FONCTIONS_FORMATEUR_SPORT:[],FONCTIONS_FORMATEUR_FORM:[],FONCTIONS_FORMATEUR_SAP:[],fullName:u=>u.nom+' '+u.prenom,escHtml:value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),
  saAccederEtatMajor:()=>calls.push('EMAJ'),showT:name=>calls.push(name),loadEtatMajorRoleRoster:()=>calls.push('roster')
 });
 for(const [a,b] of [['function renderChefCorpsPersonnelRow(','let EMAJ_ROLE_ROSTER='],['function etatMajorTrainingLead(){','function rAdm(){'],['function rAdm(){','function personnelLifecycleHistoryRows(']])vm.runInContext(section(management,a,b),c);
 vm.runInContext(section(sa,'function saOpenTrainingLeadManagement(){','function refreshSuperAdminTrainingLead(){'),c);
 return {c,user,users,elements,calls};
}
test('gestion locale : fiche opérationnelle conservée, responsabilité formation gérée dans l’État-major',()=>{
 const h=setup(),before=JSON.stringify(h.users);h.c.rAdm();
 assert.match(h.elements['admin-tbody'].innerHTML,/formation\.test/);assert.equal(h.elements['admin-emaj-operational-link'].hidden,false);
 assert.doesNotMatch(h.elements['admin-tbody'].innerHTML,/updateFormateurFn/);
 assert.doesNotMatch(h.elements['admin-tbody'].innerHTML,/updateUser\('formation\.test','fonction2'/);
 assert.match(h.elements['admin-emaj-operational-link'].innerHTML,/géré dans l’État-Major/);
 assert.match(h.elements['admin-emaj-operational-link'].innerHTML,/saOpenTrainingLeadManagement/);
 assert.equal(h.users[0],h.user);assert.equal(JSON.stringify(h.users),before);
 assert.ok(h.user.rights.includes("Prise d'appel"));assert.ok(h.user.rights.includes('Interventions'));assert.ok(h.user.rights.includes("Chef d'agrès"));
});
test('fiche État-major unique même sans chef de corps chargé, activité opérationnelle indiquée',()=>{
 const h=setup('EMAJ'),before=JSON.stringify(h.users);h.c.rAdm();
 const html=h.elements['admin-tbody'].innerHTML;
 assert.equal((html.match(/formation\.test/g)||[]).length,1);assert.match(html,/Responsable formation · État-Major/);
 assert.match(html,/Activité : UT test/);assert.match(html,/Modifier les fonctions/);assert.equal(JSON.stringify(h.users),before);
});
test('raccourci de gestion refusé sans superadmin et conservé avec ses droits',()=>{
 const denied=setup('CIS05',false);denied.c.rAdm();assert.doesNotMatch(denied.elements['admin-emaj-operational-link'].innerHTML,/onclick=/);
 denied.c.saOpenTrainingLeadManagement();assert.equal(denied.calls.length,0);
 const allowed=setup();allowed.c.saOpenTrainingLeadManagement();assert.deepEqual(allowed.calls,['EMAJ','users','roster']);
});
test('les anciennes désignations sont regroupées dans la carte État-major sans ajouter une mutation',()=>{
 const card=section(sa,'function renderSuperAdminTrainingLead(){','function saOpenTrainingLeadManagement(){');
 const render=section(sa,'function renderSuperAdmin(){','\nfunction ');
 assert.match(card,/Désignation · gestion État-Major/);assert.match(card,/setResponsableFormation/);
 assert.doesNotMatch(render,/onchange="setResponsableFormation/);
 assert.match(sa,/function setResponsableFormation\(caserneId,login\)\{\s*if\(!isSuperAdmin\(\)\)/);
});

