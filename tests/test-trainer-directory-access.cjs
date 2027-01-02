const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),bundle=process.env.AGAI_TEST_BUNDLE==='1';
const rights=fs.readFileSync(path.join(root,bundle?'app.js':'modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js'),'utf8');
const form=fs.readFileSync(path.join(root,bundle?'app.js':'modules/20-formations-js.js'),'utf8');
function section(source,a,b){const x=source.indexOf(a),y=source.indexOf(b,x);assert.ok(x>=0&&y>x,a);return source.slice(x,y);}
function setup(role,manage=false){
 const elements=new Map(),calls=[];let selected=null,release;
 const node=id=>{if(!elements.has(id)){const value={id,style:{},innerHTML:'',getAttribute:()=>id.startsWith('form-btn-')?"showFormTab('"+id.slice(9)+"',this)":'',
  classList:{add(){selected=value;},remove(){if(selected===value)selected=null;}}};elements.set(id,value);}return elements.get(id);};
 const c=vm.createContext({CU:role===null?null:{l:'viewer.test',appRole:role,rights:['Formation']},document:{getElementById:node,querySelector:()=>selected,querySelectorAll:()=>['fmpa','stagiaires','formateurs','repertoire'].map(x=>node('form-btn-'+x))},
  hasFormationManageRight:()=>manage,rFmpaInit:()=>calls.push('fmpa'),rFormStagiaires:()=>calls.push('stagiaires'),rFormFormateurs:()=>calls.push('formateurs'),
  etatMajorReadRpc:async()=>{calls.push('roster');if(release)return await new Promise(resolve=>release=resolve);return [{caserne_id:'CIS05',nom:'Formateur',prenom:'Test',fonctions:['FPS']}];},
  OP_CASERNES:()=>[{id:'CIS05',nom:'UT test'}],CASERNES:[],sortedCasernesForDisplay:a=>a,escHtml:value=>String(value)
 });
 vm.runInContext(section(rights,'function canReadTrainerDirectory(){','function hasFormationManageRight(){'),c);
 vm.runInContext(section(form,'function hideTrainerDirectory(){','// ── Heures stagiaires'),c);
 vm.runInContext(section(form,'async function refreshEtatMajorTrainers(){','function formationHistoryYears('),c);
 return {c,node,calls,hold(){release=true;},finish(rows){release(rows);}};
}
for(const role of ['responsable_formation','chef_corps','superadmin'])test(role+' : sous-menu et lecture autorisés, même sans droit de gestion de formation',async()=>{
 const h=setup(role);assert.equal(h.c.hasFormationRight(),true);h.c.rFormation();await new Promise(setImmediate);
 assert.equal(h.node('form-btn-repertoire').style.display,'');
 assert.equal(h.node('form-tab-repertoire').style.display,'');
 assert.match(h.node('etat-major-trainers-panel').innerHTML,/Formateur Test/);
 assert.equal(h.calls.filter(x=>x==='roster').length,1);assert.equal(h.node('form-btn-fmpa').style.display,'none');
});
for(const role of ['agent','administrateur_caserne','responsable_equipe','formateur',null])test(String(role)+' : aucun accès à la liste, même avec la gestion de formation',async()=>{
 const h=setup(role,role!==null);h.node('etat-major-trainers-panel').innerHTML='ancien répertoire';
 h.c.rFormation();h.c.showFormTab('repertoire',h.node('form-btn-repertoire'));await h.c.refreshEtatMajorTrainers();
 assert.equal(h.node('form-btn-repertoire').style.display,'none');
 assert.equal(h.node('form-tab-repertoire').style.display,'none');
 assert.equal(h.node('etat-major-trainers-panel').innerHTML,'');
 assert.equal(h.calls.includes('roster'),false);
});
test('retrait du rôle pendant une lecture : la réponse attendue ne réaffiche pas la liste',async()=>{
 const h=setup('responsable_formation');h.hold();const promise=h.c.refreshEtatMajorTrainers();
 h.c.CU.appRole='agent';h.finish([{caserne_id:'CIS05',nom:'Ne pas afficher',fonctions:['FPS']}]);await promise;
 assert.equal(h.node('etat-major-trainers-panel').style.display,'none');assert.equal(h.node('etat-major-trainers-panel').innerHTML,'');
});
test('changement de compte pendant la lecture : aucune réponse du premier compte affichée',async()=>{
 const h=setup('responsable_formation');h.hold();const promise=h.c.refreshEtatMajorTrainers();
 h.c.CU={l:'another.test',appRole:'chef_corps'};h.node('etat-major-trainers-panel').innerHTML='nouveau compte';
 h.finish([{caserne_id:'CIS05',nom:'Ancien compte'}]);await promise;
 assert.equal(h.node('etat-major-trainers-panel').innerHTML,'nouveau compte');
});

