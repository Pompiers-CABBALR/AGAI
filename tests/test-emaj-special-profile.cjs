const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const root=path.join(__dirname,'..');
const moduleSource=fs.readFileSync(path.join(root,'modules/05-admin-js-partie-1-2-vues-globales-superadmin.js'),'utf8');
const rosterSource=fs.readFileSync(path.join(root,'modules/11-admin-js-partie-2-2-gestion-utilisateurs.js'),'utf8');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261221234500_emaj_special_profile_edit.sql'),'utf8');

function functionSource(source,name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,name+' absent');
  let quote='',escaped=false,depth=0,body=false;
  for(let i=source.indexOf('{',start);i<source.length;i++){
    const char=source[i];
    if(quote){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char===quote)quote='';continue;}
    if(char==='\''||char==='"'||char==='`'){quote=char;continue;}
    if(char==='{'){depth++;body=true;}
    if(char==='}'&&!--depth&&body)return source.slice(start,i+1);
  }
  throw new Error(name+' incomplet');
}

test('Mes informations du chef de corps est une lecture protégée par code, sans édition',()=>{
  const open=functionSource(moduleSource,'ccEditMesInfos');
  assert.match(open,/agaiPinAuthorize\('profile',true\)/);
  assert.match(open,/agai_emaj_profile_get/);
  assert.match(open,/agaiShowEtatMajorProfile\(profile,false\)/);
  const modal=functionSource(moduleSource,'agaiShowEtatMajorProfile');
  assert.match(modal,/profile\.matricule/);
  assert.match(modal,/editable\?/);
});

test('les fonctions du chef et du responsable formation sont enregistrées par RPC, pas localement',()=>{
  const save=functionSource(moduleSource,'ccSaveMesInfos');
  assert.match(save,/agai_emaj_profile_update/);
  assert.match(save,/p_expected_fonction2/);
  assert.match(save,/p_expected_fonctions_formateur/);
  assert.doesNotMatch(save,/saveData\(/);
  assert.match(rosterSource,/saEditEtatMajorTrainingLead\(\)/);
  assert.match(migration,/AGAI_EMAJ_PROFILE_CHANGED/);
  assert.match(migration,/revoke all on function public\.agai_emaj_profile_update/);
});
