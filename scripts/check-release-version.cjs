const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {nextVersion,publicationMonth}=require('../operations/prochaine-version-agai.cjs');

function validateVersionTransition(previous,current,at){
  if(current===previous){
    if(!/^V[1-9]\d{3}(?:0[1-9]|1[0-2])_\d{4}$/.test(current))throw new Error('Version publiée invalide.');
    return {previous,current,versionChanged:false,publicationMonth:publicationMonth(at)};
  }
  const expected=nextVersion(previous,at);
  if(current!==expected)throw new Error('Numérotation mensuelle incorrecte : version attendue '+expected+', reçue '+current+'.');
  return {previous,current,expected,versionChanged:true,publicationMonth:publicationMonth(at)};
}

function checkRepositoryRelease({root=path.resolve(__dirname,'..'),env=process.env}={}){
  const git=args=>execFileSync('git',args,{cwd:root,env,encoding:'utf8',timeout:30000,maxBuffer:1024*1024,windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
  const event=env.GITHUB_EVENT_PATH?JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH,'utf8')):{};
  let base=env.AGAI_RELEASE_BASE||event.pull_request?.base?.sha||event.before;
  if(!base||/^0+$/.test(base))base=(git(['cat-file','-p','HEAD']).match(/^parent ([a-f0-9]{40})$/m)||[])[1];
  if(!/^[a-f0-9]{40}$/i.test(base||''))throw new Error('Commit précédent introuvable pour vérifier la numérotation.');
  try{git(['cat-file','-e',base+'^{commit}']);}
  catch(error){
    try{git(['fetch','--quiet','--no-tags','--depth=1','origin',base]);}
    catch(fetchError){throw new Error('Lecture du commit précédent impossible ; publication non validée.');}
  }
  const previous=JSON.parse(git(['show',base+':version.json'])).version;
  const current=JSON.parse(fs.readFileSync(path.join(root,'version.json'),'utf8')).version;
  const publicationAt=git(['show','-s','--format=%cI','HEAD']);
  return {...validateVersionTransition(previous,current,publicationAt),base,publicationAt};
}

if(require.main===module){
  try{console.log(JSON.stringify(checkRepositoryRelease()));}
  catch(error){console.error(error.message);process.exitCode=1;}
}

module.exports={validateVersionTransition,checkRepositoryRelease};
