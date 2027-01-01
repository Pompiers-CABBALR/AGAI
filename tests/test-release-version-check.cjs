const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const {validateVersionTransition}=require('../scripts/check-release-version.cjs');
const root=path.resolve(__dirname,'..');

for(const [label,previous,current,at,accepted,changed] of [
  ['la suite de janvier reste croissante','V202701_0063','V202701_0064','2027-01-01T12:00:00Z',true,true],
  ['la première publication de février est un','V202701_0064','V202702_0001','2027-02-01T12:00:00Z',true,true],
  ['le changement d’année repart à un','V202712_9999','V202801_0001','2028-01-01T12:00:00Z',true,true],
  ['janvier déjà diffusé ne peut pas être renuméroté','V202701_0063','V202701_0001','2027-01-01T12:00:00Z',false,true],
  ['février ne prolonge pas le compteur de janvier','V202701_0063','V202702_0064','2027-02-01T12:00:00Z',false,true],
  ['une reconstruction sans nouvelle version ne publie pas un numéro au changement de mois','V202701_0063','V202701_0063','2027-02-01T12:00:00Z',true,false]
])test(label,()=>{
  if(!accepted){assert.throws(()=>validateVersionTransition(previous,current,at),/version attendue/);return;}
  assert.equal(validateVersionTransition(previous,current,at).versionChanged,changed);
});

for(const file of ['modules/15-storage-js.js','app.js'])test(file+' : le client accepte un compteur un au mois suivant',()=>{
  const source=fs.readFileSync(path.join(root,file),'utf8'),start=source.indexOf('function _versionInfo('),end=source.indexOf('function _remoteVersionIsNewer(',start);
  const context=vm.createContext({});vm.runInContext(source.slice(start,end),context);
  assert.ok(context._compareVersions('V202702_0001','V202701_0064')>0);
  assert.ok(context._compareVersions('V202801_0001','V202712_9999')>0);
  assert.ok(context._compareVersions('V202701_0001','V202701_0063')<0);
});

test('la vérification de publication existante bloque réellement les mauvaises versions en contexte CI',{timeout:30000},()=>{
  const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'agai-monthly-release-'));
  const emptyConfig=path.join(fixture,'git-test-config');fs.writeFileSync(emptyConfig,'');
  const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:emptyConfig,GIT_TERMINAL_PROMPT:'0',GITHUB_ACTIONS:'true',GITHUB_EVENT_PATH:path.join(fixture,'event-test.json')};
  delete env.AGAI_RELEASE_BASE;
  const git=args=>execFileSync('git',args,{cwd:fixture,env,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
  const commit=(version,date)=>{
    fs.writeFileSync(path.join(fixture,'version.json'),JSON.stringify({version}));git(['add','version.json']);
    execFileSync('git',['-c','user.name=AGAI test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-qm',version],{cwd:fixture,env:{...env,GIT_AUTHOR_DATE:date,GIT_COMMITTER_DATE:date},windowsHide:true,stdio:'pipe'});
    return git(['rev-parse','HEAD']);
  };
  const check=base=>{
    fs.writeFileSync(env.GITHUB_EVENT_PATH,JSON.stringify({before:base}));
    return execFileSync(process.execPath,['scripts/build-app-bundle.cjs','--check'],{cwd:fixture,env,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']});
  };
  try{
    git(['init','-q']);
    for(const file of ['scripts/build-app-bundle.cjs','scripts/check-release-version.cjs','operations/prochaine-version-agai.cjs']){
      fs.mkdirSync(path.dirname(path.join(fixture,file)),{recursive:true});fs.copyFileSync(path.join(root,file),path.join(fixture,file));
    }
    fs.mkdirSync(path.join(fixture,'modules'));fs.writeFileSync(path.join(fixture,'modules/00-fixture.js'),'// module fictif\r\n');
    fs.writeFileSync(path.join(fixture,'app.js'),'// module fictif\r\n');
    fs.writeFileSync(path.join(fixture,'index.html'),'<script src="modules/00-fixture.js" defer></script>');
    git(['add','scripts','operations','modules','app.js','index.html']);
    const before=commit('V202701_0063','2027-01-01T10:00:00Z');
    const january=commit('V202701_0064','2027-01-01T10:01:00Z');
    assert.match(check(before),/"expected":"V202701_0064"/);
    commit('V202701_0001','2027-01-01T10:02:00Z');
    assert.throws(()=>check(january),error=>error.status===1&&String(error.stderr).includes('version attendue V202701_0065'));
    commit('V202702_0065','2027-01-31T23:00:00Z');
    assert.throws(()=>check(january),error=>error.status===1&&String(error.stderr).includes('version attendue V202702_0001'));
    commit('V202702_0001','2027-01-31T23:01:00Z');
    const february=check(january);
    assert.match(february,/"expected":"V202702_0001"/);
    assert.match(february,/"publicationMonth":"202702"/);
    const shallow=path.join(fixture,'ci-shallow');
    git(['clone','--quiet','--depth=1',pathToFileURL(fixture).href,shallow]);
    assert.throws(()=>execFileSync('git',['cat-file','-e',january+'^{commit}'],{cwd:shallow,env,stdio:'pipe'}));
    const fetched=execFileSync(process.execPath,['scripts/build-app-bundle.cjs','--check'],{cwd:shallow,env,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']});
    assert.match(fetched,/"expected":"V202702_0001"/);
  }finally{
    const actual=fs.realpathSync(fixture),parent=fs.realpathSync(os.tmpdir());
    assert.ok(actual.startsWith(parent+path.sep)&&path.basename(actual).startsWith('agai-monthly-release-'),'Nettoyage limité à la copie fictive créée pour ce test');
    fs.rmSync(actual,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  }
});
