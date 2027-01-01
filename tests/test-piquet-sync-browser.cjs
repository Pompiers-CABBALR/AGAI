const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process');
const {part}=require('./helpers/piquet-sync-harness.cjs');
const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/17-animal-js.js'),'utf8');
const ui=part(source,'function _rcShowPiquetReview(','async function _rcListConfigRecoveryBackups(');
const candidates=process.platform==='win32'?[process.env.AGAI_BROWSER_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']:[process.env.AGAI_BROWSER_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=candidates.find(p=>p&&fs.existsSync(p));
function html(choice){
 const fixture=`
 const events=[],APP_VERSION='test',USERS=[{l:'lead',nom:'Agent fictif'}];function fullName(u){return u.nom;}
 const stage={memory:{data:{piquets:{20270104:[{jour:'Lundi',debut:'07:00',fin:'09:00',engin:'VTU-01',chefAgres:'lead',conducteur:'driver',note:'<img src=x onerror=alert(1)>'}]}}},remote:{data:{piquets:{20270104:[]}}}};
 function _rcTeamPiquetPlan(){return {weeks:{20270104:{expected:[]}}};}function _rcCanWriteTeamPiquetConfig(){return true;}
 function _rcCanonicalSyncValue(x){return x;}async function _rcPrepareStationConfigRecovery(){return stage;}
 function agaiOpenConfigRecoveryBackups(){}function confirmModal(message,action){events.push('confirm');return action();}
 async function _rcResumeReviewedPiquets(s){if(s!==stage)throw Error('wrong stage');events.push('backup');events.push('resume');return {backupId:'test'};}
 async function _rcApplyStationConfigRecovery(s){if(s!==stage)throw Error('wrong stage');events.push('backup');events.push('adopt');return {backupId:'test',pending:0};}
 function _rcScheduleRetry(){events.push('retry');}function showToast(){}
 window.alert=()=>{throw Error('HTML non échappé');};
 async function run(){try{
  await agaiOpenStationConfigRecovery();const modal=document.getElementById('agai-config-recovery');
  if(!modal||!modal.textContent.includes('Comparer les piquets à synchroniser'))throw Error('dialog absent');
  if(!modal.textContent.includes('Mes piquets sur cet appareil')||!modal.textContent.includes('Feuille actuelle du serveur'))throw Error('comparaison absente');
  if(modal.querySelector('img'))throw Error('HTML injecté');
  const details=modal.querySelector('details');details.open=true;
  if(!details.textContent.includes('Agent fictif')||!details.textContent.includes('07:00–09:00'))throw Error('détail métier absent');
  if(document.documentElement.scrollWidth>window.innerWidth+2)throw Error('débordement mobile');
  const choice=${JSON.stringify(choice)};
  const button=choice==='mine'?[...modal.querySelectorAll('button')].find(x=>x.textContent==='Conserver et envoyer mes piquets'):modal.querySelector('#agai-config-recovery-apply');
  button.click();for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,10));
  const wanted=choice==='mine'?['confirm','backup','resume','retry']:['backup','adopt'];
  if(JSON.stringify(events)!==JSON.stringify(wanted))throw Error('ordre incorrect '+JSON.stringify(events));
  if(choice==='mine'&&document.getElementById('agai-config-recovery'))throw Error('dialog encore présent');
  await fetch('/result',{method:'POST',body:JSON.stringify({ok:true,choice,events})});
 }catch(error){await fetch('/result',{method:'POST',body:JSON.stringify({ok:false,error:error.message})});}}
 window.addEventListener('load',run);`;
 return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script>'+ui+fixture+'</script></body></html>';
}
test('navigateur mobile isolé : conflit de piquets compréhensible et choix sauvegardés sans accès admin',{timeout:90000},async()=>{
 assert.ok(browser,'Chrome/Chromium requis');let active,choice;const results=[];
 const server=http.createServer((req,res)=>{
  if(req.url==='/result'){let body='';req.on('data',x=>body+=x);req.on('end',()=>{res.end('ok');try{active.resolve(JSON.parse(body));}catch(e){active.reject(e);}});return;}
  res.setHeader('content-type','text/html; charset=utf-8');res.end(html(choice));
 });
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  for(const size of ['390,844','412,915'])for(choice of ['mine','server']){
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'agai-piquet-browser-'));let child,timer;
   try{
    const result=new Promise((resolve,reject)=>{active={resolve,reject};timer=setTimeout(()=>reject(Error('Délai navigateur dépassé')),18000);});
    child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--no-sandbox','--user-data-dir='+profile,'--window-size='+size,'http://127.0.0.1:'+server.address().port],{windowsHide:true,detached:process.platform!=='win32',stdio:'ignore'});
    child.on('error',active.reject);const checked=await result;assert.equal(checked.ok,true,checked.error);results.push(checked);
   }finally{
    clearTimeout(timer);if(child&&child.exitCode===null){
     const closed=new Promise(resolve=>child.once('close',resolve));
     // Linux : arrêter uniquement le groupe isolé créé ci-dessus, afin que
     // les sous-processus de Chrome ne recréent pas le profil après sa suppression.
     if(process.platform!=='win32'&&Number.isInteger(child.pid)&&child.pid>0){try{process.kill(-child.pid,'SIGTERM');}catch(error){if(error.code!=='ESRCH')throw error;}}
     else child.kill();await closed;
    }
    const actual=fs.realpathSync(profile),parent=fs.realpathSync(os.tmpdir());assert.ok(actual.startsWith(parent+path.sep)&&path.basename(actual).startsWith('agai-piquet-browser-'));
    await fs.promises.rm(actual,{recursive:true,force:true,maxRetries:20,retryDelay:100});
   }
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
 assert.equal(results.length,4);
});
