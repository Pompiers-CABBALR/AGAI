const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..');
const candidates=process.platform==='win32'
 ?[process.env.AGAI_BROWSER_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
 :[process.env.AGAI_BROWSER_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=candidates.find(file=>file&&fs.existsSync(file));
const file=process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/15-storage-js.js';
const source=fs.readFileSync(path.join(root,file),'utf8');
const prefix=source.slice(source.indexOf("const APP_VERSION="),source.indexOf("const STORAGE_KEY="));
const current=(prefix.match(/const APP_VERSION='([^']+)'/)||[])[1];
assert.match(current,/^V\d{6}_\d{4}$/);
const newer=current.replace(/\d{4}$/,serial=>String(Number(serial)+1).padStart(4,'0'));

function html(url){
 const scenario=url.searchParams.get('scenario'),arrived=url.searchParams.get('appVersion')===newer;
 const version=arrived&&scenario!=='loop'?newer:current;
 const fixture=`
 let CU={l:'agent.fictif'},PERSONNEL_ONLINE_GATE=true,USE_RECORDS=true;
 let _rcQueueOwner='CIS05__agent.fictif',_rcQueueReady=true,_agaiLastDataSnapshot={ready:true},_rcDirtyGeneration=1;
 const _rcPendingDirty=new Set(),RC_OUTBOX_STORE='records';
 const scenario=${JSON.stringify(scenario)},arrived=${JSON.stringify(arrived)},testId=${JSON.stringify(url.searchParams.get('id'))};
 let confirmations=0,fixtureDb=null;
 window.confirm=function(){confirmations++;return false;};
 function _rcHasLegacyPending(){return false;}
 async function _rcOpenOutboxDb(){return fixtureDb;}
 async function readRows(){return new Promise(function(resolve,reject){const tx=fixtureDb.transaction('records','readonly'),request=tx.objectStore('records').getAll();request.onsuccess=function(){resolve(request.result);};request.onerror=reject;});}
 async function report(ok,details){await fetch('/result?id='+encodeURIComponent(testId),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:testId,ok:ok,scenario:scenario,version:APP_VERSION,arrived:arrived,details:details,confirmations:confirmations})});}
 window.addEventListener('load',async function(){
  try{
   fixtureDb=await new Promise(function(resolve,reject){const request=indexedDB.open('agai-auto-update-fixture',1);request.onupgradeneeded=function(){request.result.createObjectStore('records',{keyPath:'id'});};request.onsuccess=function(){resolve(request.result);};request.onerror=reject;});
   if(!localStorage.getItem('fixture-draft'))localStorage.setItem('fixture-draft','Brouillon fictif à conserver');
   if(scenario==='pending')await new Promise(function(resolve,reject){const tx=fixtureDb.transaction('records','readwrite');tx.objectStore('records').put({id:'action-fictive',text:'Saisie en attente'});tx.oncomplete=resolve;tx.onerror=reject;});
   const draft=document.getElementById('draft');
   if(scenario==='editing'){draft.hidden=false;draft.value='Texte non enregistré, après perte du focus';draft.blur();}
   const before=JSON.stringify(await readRows());
   await _startVersionCheck();
   if(!arrived&&(scenario==='idle'||scenario==='loop')){
    if(!_verReloading)await report(false,'Actualisation attendue mais non engagée');return;
   }
   const after=JSON.stringify(await readRows());
   const preserved=before===after&&localStorage.getItem('fixture-draft')==='Brouillon fictif à conserver'&&confirmations===0;
   let ok=preserved;
   if(scenario==='idle')ok=ok&&arrived&&APP_VERSION===${JSON.stringify(newer)};
   if(scenario==='editing')ok=ok&&!arrived&&draft.value==='Texte non enregistré, après perte du focus'&&!_verReloading;
   if(scenario==='pending')ok=ok&&!arrived&&(await readRows()).length===1&&!_verReloading;
   if(scenario==='loop')ok=ok&&arrived&&APP_VERSION===${JSON.stringify(current)}&&!_verReloading&&!!document.getElementById('ver-banner');
   await report(ok,ok?'Données et file locale conservées':'Vérification de conservation ou de navigation échouée');
  }catch(error){await report(false,String(error&&error.stack||error));}
 });`;
 return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>'
  +'<span id="login-app-version"></span><span id="top-app-version"></span><div id="login-version-status"></div><button id="lbtn">Connexion</button><div id="lw" style="display:none"></div><textarea id="draft" hidden></textarea>'
  +'<script>'+prefix.replace("const APP_VERSION='"+current+"'","const APP_VERSION='"+version+"'")+fixture+'</script></body></html>';
}

test('navigateur isolé : ouverture mobile, texte flouté, vraie file IndexedDB et absence de boucle',{timeout:150000},async()=>{
 assert.ok(browser,'Chrome/Chromium est requis pour ce test navigateur.');
 let active=null;
 const results=[];
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/result'){
   let body='';req.on('data',part=>{body+=part;});req.on('end',()=>{
    res.writeHead(200);res.end('ok');
    if(active&&url.searchParams.get('id')===active.id){try{active.resolve(JSON.parse(body));}catch(error){active.reject(error);}}
   });return;
  }
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/AGAI/version.json'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({version:newer}));return;}
  if(url.searchParams.has('_versionCheck')){res.setHeader('Content-Type','text/html');res.end('<link href="style.css?v='+newer+'">');return;}
  if(url.pathname==='/AGAI/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html(url));return;}
  res.writeHead(404);res.end();
 });
 const platforms=[{name:'iPhone',size:'390,844',ua:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'},
  {name:'Android',size:'412,915',ua:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'}];
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  for(const platform of platforms)for(const scenario of ['idle','editing','pending','loop']){
   const id=platform.name+'-'+scenario,profile=fs.mkdtempSync(path.join(os.tmpdir(),'agai-auto-update-test-'));
   let child,timer,stderr='';
   try{
    const result=new Promise((resolve,reject)=>{
     active={id,resolve,reject};timer=setTimeout(()=>reject(Error(id+' : délai navigateur dépassé '+stderr.slice(-400))),20000);
    });
    const args=['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--no-sandbox',
     '--user-data-dir='+profile,'--window-size='+platform.size,'--user-agent='+platform.ua,
     'http://127.0.0.1:'+server.address().port+'/AGAI/?scenario='+scenario+'&id='+id];
    child=spawn(browser,args,{windowsHide:true,stdio:['ignore','ignore','pipe']});
    child.stderr.on('data',chunk=>{stderr+=chunk;});
    child.on('error',error=>active&&active.reject(error));
    const checked=await result;assert.equal(checked.ok,true,id+' : '+checked.details);results.push({...checked,platform:platform.name});
   }finally{
    clearTimeout(timer);active=null;
    if(child&&child.exitCode===null){const closed=new Promise(resolve=>child.once('close',resolve));child.kill();await closed;}
    const actual=fs.realpathSync(profile),parent=fs.realpathSync(os.tmpdir());
    assert.ok(actual.startsWith(parent+path.sep)&&path.basename(actual).startsWith('agai-auto-update-test-'),'Nettoyage limité au profil fictif créé pour ce test');
    fs.rmSync(actual,{recursive:true,force:true,maxRetries:10,retryDelay:100});
   }
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
 assert.equal(results.length,8);
});
