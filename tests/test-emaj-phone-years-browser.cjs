const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process');
const root=path.join(__dirname,'..'),index=fs.readFileSync(path.join(root,'index.html'),'utf8'),css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const source=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/21-astreinte-tel-js.js'),'utf8');
const begin=source.indexOf('const ASTRTEL_JOURS_SEMAINE='),end=source.indexOf('function astrTelSaveParams(){',begin);assert.ok(begin>=0&&end>begin);
const htmlStart=index.indexOf('<!-- Astreinte téléphonique -->'),htmlEnd=index.indexOf('<div id="astr-equipes"',htmlStart);assert.ok(htmlStart>=0&&htmlEnd>htmlStart);
const candidates=process.platform==='win32'?[process.env.AGAI_BROWSER_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']:[process.env.AGAI_BROWSER_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=candidates.find(p=>p&&fs.existsSync(p));
function page(){
 const globals="let CURRENT_CASERNE_ID='CIS05',USE_RECORDS=false,_jbEditLock=0;const QUOTA_ASTREINTE_TEL_H=1000;let saved=0;const USERS=[{l:'formation.test',nom:'Formation',prenom:'Test',responsableFormation:true,rights:[\"Prise d'appel\",'Interventions',\"Chef d’agrès\"]}];const CU=USERS[0];const CASERNE_DATA={CIS05:{users:USERS,astrTelData:{'formation.test_2026_11':{3:12.5}},astrTelDuties:[],astrTelParams:{quota:1000}}};function isSuperAdmin(){return true;}function isAdminModeActive(){return true;}function isChefOuAdjoint(){return true;}function getJoursFeries(){return new Set();}function pad(v){return String(v).padStart(2,'0');}function showToast(){}function initCaserneData(){}function saveData(){saved++;}function syncCaserneContext(){}";
 const scenario=async function(){
  const require=(v,m)=>{if(!v)throw Error(m);};
  try{
   document.getElementById('astr-tel').style.display='';
   astrTelMois=11;astrTelSetAnnee(2026);
   const input=document.querySelector('input[data-login="formation.test"][data-day="3"]');
   require(input&&input.dataset.year==='2026','ligne opérationnelle ou année absente');
   input.focus();input.value='08:30';input.dispatchEvent(new Event('input',{bubbles:true}));
   const year=document.getElementById('astrtel-annee-input');year.value='2030';year.dispatchEvent(new Event('change',{bubbles:true}));
   require(CASERNE_DATA.CIS05.astrTelData['formation.test_2026_11'][3]===8.5,'saisie du mois précédent perdue');
   require(CASERNE_DATA.CIS05.astrTelData['formation.test_2030_11']===undefined,'saisie déplacée vers une autre année');
   document.getElementById('astrtel-btn-recap').click();
   require(document.getElementById('astrtel-nav').style.display==='none','navigation mensuelle encore visible');
   require(year.getBoundingClientRect().height>0,'année cachée dans le récapitulatif');
   document.querySelector('[aria-label="Année précédente"]').click();
   require(astrTelAnnee===2029&&document.getElementById('astrtel-annee-label').textContent==='2029','navigation annuelle inactive');
   year.value='2026';year.dispatchEvent(new Event('change',{bubbles:true}));
   const recap=document.getElementById('astrtel-recap-body');
   require(recap.textContent.includes('08:30')&&!/pondéré|pondere/i.test(recap.textContent),'récapitulatif incorrect');
   document.getElementById('astrtel-btn-tableau').click();
   document.querySelector('[aria-label="Mois suivant"]').click();
   require(astrTelAnnee===2027&&astrTelMois===0&&year.value==='2027','passage décembre-janvier incohérent');
   require(saved===1,'sauvegarde supplémentaire inattendue');
   require(astrTelRosterUsers()[0]===CU,'compte opérationnel retiré');
   await fetch('/result',{method:'POST',body:JSON.stringify({ok:true,saved,oldYearHours:8.5,yearNavigation:true,annualYearVisible:true,realHoursOnly:true})});
  }catch(error){await fetch('/result',{method:'POST',body:JSON.stringify({ok:false,error:error.message})});}
 };
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body>'+index.slice(htmlStart,htmlEnd)+'<script>'+globals+source.slice(begin,end)+'('+scenario.toString()+')();</script></body></html>';
}
test('navigateur isolé : année accessible dans les deux vues et saisie conservée dans son année',{timeout:35000},async()=>{
 assert.ok(browser,'Chrome/Chromium requis');let resolve,reject,timer,child;
 const result=new Promise((yes,no)=>{resolve=yes;reject=no;});
 const server=http.createServer((req,res)=>{
  if(req.url==='/result'){let body='';req.on('data',x=>body+=x);req.on('end',()=>{res.end('ok');try{resolve(JSON.parse(body));}catch(e){reject(e);}});return;}
  if(req.url==='/style.css'){res.setHeader('content-type','text/css');res.end(css);return;}
  res.setHeader('content-type','text/html; charset=utf-8');res.end(page());
 });
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'agai-emaj-phone-browser-'));
 try{
  await new Promise(done=>server.listen(0,'127.0.0.1',done));timer=setTimeout(()=>reject(Error('Délai du contrôle navigateur dépassé')),20000);
  child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--no-sandbox','--user-data-dir='+profile,'--window-size=1280,915','http://127.0.0.1:'+server.address().port],{windowsHide:true,detached:process.platform!=='win32',stdio:'ignore'});child.on('error',reject);
  const checked=await result;assert.equal(checked.ok,true,checked.error);assert.equal(checked.saved,1);
 }finally{
  clearTimeout(timer);
  if(child&&child.exitCode===null){const closed=new Promise(done=>child.once('close',done));if(process.platform!=='win32'&&Number.isInteger(child.pid)&&child.pid>0){try{process.kill(-child.pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')throw e;}}else child.kill();await closed;}
  await new Promise(done=>server.close(done));
  const actual=fs.realpathSync(profile),parent=fs.realpathSync(os.tmpdir());assert.ok(actual.startsWith(parent+path.sep)&&path.basename(actual).startsWith('agai-emaj-phone-browser-'));
  await fs.promises.rm(actual,{recursive:true,force:true,maxRetries:20,retryDelay:100});
 }
});

