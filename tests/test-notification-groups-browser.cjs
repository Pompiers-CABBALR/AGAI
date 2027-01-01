const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process');
const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/33-notifications-js.js'),'utf8');
const start=source.indexOf('// Notifications réelles : règles serveur'),end=source.indexOf('// Code personnel : aucune valeur',start);
const ui=source.slice(start,end<0?undefined:end),css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const candidates=process.platform==='win32'?[process.env.AGAI_BROWSER_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']:[process.env.AGAI_BROWSER_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=candidates.find(p=>p&&fs.existsSync(p));
function html(width){
 const fixture=`
 let CU={l:'agent.fictif'},CURRENT_CASERNE_ID='CIS05';const CASERNES=[{id:'CIS05',nom:'Caserne fictive'}],calls=[];
 const PIQUETS={20261228:[{id:'unchanged'}]};const originalPiquets=JSON.stringify(PIQUETS);
 function escHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
 function weekKey(){return '20261221';}function getMondayOfWeek(){return new Date('2026-12-21T00:00:00Z');}
 function showToast(){}function showT(){}function showAstrTab(){}function rAstrPiquets(){}function saveData(){throw Error('Écriture de planning interdite');}
 agaiNotificationWorker=()=>Promise.resolve(null);
 const item=(id,type,read_at=null)=>({event_id:id,read_at,created_at:new Date().toISOString(),event:{event_type:type,caserne_id:'CIS05',details:{week_key:'20261228'}}});
 let box=[item(1,'week_validation_reminder'),item(2,'piquet_validation_reminder'),item(3,'intervention_pending'),item(4,'intervention_pending',new Date(Date.now()-31*86400000).toISOString())];
 agaiNotificationCall=async(action,data)=>{calls.push({action,data});if(action==='mark_read')box=box.map(row=>row.event_id===data.eventId?{...row,read_at:new Date().toISOString()}:row);return {inbox:box};};
 async function run(){try{
  const state=agaiNotificationsState();state.device.checked=true;state.device.status='active';
  await agaiNotificationsInboxLoad();
  if(document.getElementById('acc-notifications-button-count').textContent!=='2')throw Error('compteur brut non regroupé');
  document.getElementById('acc-notifications-toggle').click();
  const selector='[aria-controls="agai-notification-group-home-validation"]';
  let toggle=document.querySelector(selector);if(!toggle||toggle.getAttribute('aria-expanded')!=='false')throw Error('rubrique non repliée');
  const before=calls.length;toggle.click();toggle=document.querySelector(selector);
  if(toggle.getAttribute('aria-expanded')!=='true'||document.activeElement!==toggle||calls.length!==before)throw Error('dépliage non local ou focus perdu');
  const group=document.getElementById('agai-notification-group-home-validation');
  if(group.hidden||group.querySelectorAll('article').length!==1||!group.textContent.includes('Validation de la semaine et des piquets'))throw Error('double carte');
  group.querySelectorAll('article button')[1].click();for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,10));
  if(document.getElementById('acc-notifications-button-count').textContent!=='1')throw Error('lecture du groupe incomplète');
  if(JSON.stringify(calls.filter(x=>x.action==='mark_read').map(x=>x.data.eventId).sort())!=='[1,2]')throw Error('lectures incorrectes');
  const inbox=document.getElementById('agai-notifications-inbox');
  if(inbox.querySelector('[onclick="agaiNotificationConsult(4)"]'))throw Error('ancienne lue non archivée');
  [...inbox.querySelectorAll('button')].find(x=>x.textContent==='Voir les anciennes notifications lues').click();
  if(!document.getElementById('agai-notifications-inbox').querySelector('[onclick="agaiNotificationConsult(4)"]'))throw Error('archive perdue');
  if(agaiNotificationsState().rows.length!==4||JSON.stringify(PIQUETS)!==originalPiquets)throw Error('données modifiées');
  for(const el of document.querySelectorAll('.agai-notification-group'))if(el.getBoundingClientRect().width>${width})throw Error('groupe débordant');
  if(document.documentElement.scrollWidth>window.innerWidth+2)throw Error('débordement horizontal');
  await fetch('/result',{method:'POST',body:JSON.stringify({ok:true,width:${width},groupsRead:true,archivePreserved:true,piquetsPreserved:true})});
 }catch(error){await fetch('/result',{method:'POST',body:JSON.stringify({ok:false,error:error.message})});}}
 window.addEventListener('load',run);`;
 return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><main style="width:calc(100% - 24px);max-width:'+width+'px;margin:auto"><button id="acc-notifications-toggle" onclick="agaiNotificationsToggleHome()">Notifications <span id="acc-notifications-button-count"></span></button><span id="agai-notifications-count"></span><div id="acc-notifications"></div><div id="agai-notifications-inbox"></div></main><script>'+ui+fixture+'</script></body></html>';
}
test('navigateur isolé : rubriques, lecture groupée et archives conservées aux largeurs mobile et ordinateur',{timeout:100000},async()=>{
 assert.ok(browser,'Chrome/Chromium requis');let active,width;const results=[];
 const server=http.createServer((req,res)=>{
  if(req.url==='/result'){let body='';req.on('data',x=>body+=x);req.on('end',()=>{res.end('ok');try{active.resolve(JSON.parse(body));}catch(e){active.reject(e);}});return;}
  if(req.url==='/style.css'){res.setHeader('content-type','text/css');res.end(css);return;}
  res.setHeader('content-type','text/html; charset=utf-8');res.end(html(width));
 });
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  for(width of [320,390,412,1200]){
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'agai-notification-browser-'));let child,timer;
   try{
    const result=new Promise((resolve,reject)=>{active={resolve,reject};timer=setTimeout(()=>reject(Error('Délai navigateur dépassé')),18000);});
    child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--no-sandbox','--user-data-dir='+profile,'--window-size='+Math.max(width,500)+',915','http://127.0.0.1:'+server.address().port],{windowsHide:true,detached:process.platform!=='win32',stdio:'ignore'});
    child.on('error',active.reject);const checked=await result;assert.equal(checked.ok,true,checked.error);results.push(checked);
   }finally{
    clearTimeout(timer);if(child&&child.exitCode===null){const closed=new Promise(resolve=>child.once('close',resolve));if(process.platform!=='win32'&&Number.isInteger(child.pid)&&child.pid>0){try{process.kill(-child.pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')throw e;}}else child.kill();await closed;}
    const actual=fs.realpathSync(profile),parent=fs.realpathSync(os.tmpdir());assert.ok(actual.startsWith(parent+path.sep)&&path.basename(actual).startsWith('agai-notification-browser-'));
    await fs.promises.rm(actual,{recursive:true,force:true,maxRetries:20,retryDelay:100});
   }
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
 assert.equal(results.length,4);
});
