const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const moduleSource=fs.readFileSync(path.join(root,'modules/11-admin-js-partie-2-2-gestion-utilisateurs.js'),'utf8');
const appSource=fs.readFileSync(path.join(root,'app.js'),'utf8');

test('le suivi affiche Radiation pour les dossiers existants sans changer leur statut enregistré',()=>{
  for(const source of [moduleSource,appSource]){
    const line=source.match(/^const PERSONNEL_STATUS_LABELS=\{[^\n]+/m)?.[0];
    assert.ok(line,'table des libellés absente');
    const label=vm.runInNewContext(`${line}\nPERSONNEL_STATUS_LABELS.licenciement`);
    assert.equal(label,'Radiation');
    assert.match(source,/const options=\['actif','arret','disponibilite','suspension','demission','licenciement','retraite'\]/);
    assert.doesNotMatch(source,/licenciement:'Licenciement'/);
  }
});
