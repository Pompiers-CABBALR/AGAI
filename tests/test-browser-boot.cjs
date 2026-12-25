const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {spawn}=require('node:child_process');

const root=path.resolve(__dirname,'..');
const candidates=process.platform==='win32'
  ?[process.env.AGAI_BROWSER_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
  :[process.env.AGAI_BROWSER_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=candidates.find(candidate=>candidate&&fs.existsSync(candidate));

const smokeScript=`<script>
window.addEventListener('load',async function(){
  const errors=[];
  const health=window.__agaiBootHealth&&window.__agaiBootHealth.check();
  if(!health||health.failed.length||health.missing.length)errors.push('modules:'+JSON.stringify(health));
  try{
    window._adminRoleDisabled=true;
    toggleAdminRole();
    if(window._adminRoleDisabled!==true)errors.push('admin-active-sans-code');
    window._superAdminDisabled=true;
    toggleSuperAdminRole();
    if(window._superAdminDisabled!==true)errors.push('superadmin-active-sans-code');
  }catch(error){errors.push('pouvoirs:'+String(error&&error.message||error));}
  try{
    showAstrTab('planning',document.getElementById('astr-btn-planning'));
    if(document.getElementById('astr-planning').style.display==='none')errors.push('planning-masque');
  }catch(error){errors.push('astreintes:'+String(error&&error.message||error));}
  try{
    document.getElementById('app').style.display='flex';
    document.getElementById('lw').style.display='none';
    showT('appel',document.getElementById('nav-appel'));
    if(!document.querySelector('#nl .nature-option'))errors.push('natures-appel-vides');
    syncAppelNatureViewport();
    if(document.getElementById('nl').getBoundingClientRect().height<160)errors.push('appel-liste-standard-ecrasee');
    const step=document.getElementById('e1');
    const originalRect=step.getBoundingClientRect.bind(step);
    step.getBoundingClientRect=function(){return {top:(window.visualViewport?.offsetTop||0)+(window.visualViewport?.height||window.innerHeight)-120};};
    syncAppelNatureViewport();
    if(!document.documentElement.classList.contains('appel-nature-fallback'))errors.push('appel-repli-absent');
    if(document.getElementById('nl').getBoundingClientRect().height<180)errors.push('appel-liste-ecrasee:'+document.getElementById('nl').getBoundingClientRect().height+':'+getComputedStyle(document.getElementById('nl')).minHeight+':'+getComputedStyle(step).height+':'+getComputedStyle(document.getElementById('tab-appel')).display+':'+getComputedStyle(step).display);
    step.getBoundingClientRect=originalRect;
    syncAppelNatureViewport();
  }catch(error){errors.push('appel:'+String(error&&error.message||error));}
  try{
    CU={l:'smoke.local',prenom:'Agent',nom:'Fictif',rights:[]};CURRENT_CASERNE_ID='CIS05';
    agaiNotificationCall=async function(){return {inbox:[{event_id:1,read_at:null,created_at:'2026-12-25T18:00:00Z',
      event:{caserne_id:'CIS05',event_type:'piquet_validation_reminder',details:{week_key:'20261228'}}}]};};
    showT('home',document.getElementById('nav-home'));
    await agaiNotificationsInboxLoad();
    const home=document.getElementById('acc-notifications'),reports=document.getElementById('acc-rapports');
    if(home.hidden||!home.textContent.includes('Notifications')||!home.textContent.includes('piquets'))errors.push('notifications-accueil-absentes');
    if(!document.getElementById('acc-notifications-list').hidden)errors.push('notifications-non-repliees');
    document.getElementById('acc-notifications-toggle').click();
    if(document.getElementById('acc-notifications-list').hidden||document.getElementById('acc-notifications-toggle').getAttribute('aria-expanded')!=='true')errors.push('notifications-depliage-inactif');
    if(document.activeElement.id!=='acc-notifications-toggle')errors.push('notifications-focus-perdu');
    if(!(home.compareDocumentPosition(reports)&Node.DOCUMENT_POSITION_FOLLOWING))errors.push('notifications-apres-rapports');
    if(!home.querySelector('button[onclick="agaiNotificationConsult(1)"]'))errors.push('notifications-consulter-absent');
  }catch(error){errors.push('notifications:'+String(error&&error.message||error));}
  try{
    agaiPasswordRecoveryStart({login:'agent.fictif',resetToken:'a'.repeat(48)});
    if(document.getElementById('agai-password-recovery').hidden)errors.push('recuperation-absente');
    if(getComputedStyle(document.getElementById('lu').parentElement).display!=='none')errors.push('ancienne-connexion-visible');
    if(getComputedStyle(document.getElementById('agai-recovery-new').parentElement).display==='none')errors.push('nouveau-mot-de-passe-masque');
    if(document.getElementById('app').style.display!=='none'||CU)errors.push('application-ouverte-au-provisoire');
    agaiPasswordRecoveryCancel();
  }catch(error){errors.push('recuperation:'+String(error&&error.message||error));}
  document.body.setAttribute('data-agai-smoke',errors.length?'FAIL':'PASS');
  document.body.setAttribute('data-agai-smoke-details',errors.join(' | '));
});
</script>`;

function runChrome(url,profile){
  return new Promise((resolve,reject)=>{
    const args=['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--no-sandbox','--user-data-dir='+profile,'--dump-dom',url];
    const child=spawn(browser,args,{windowsHide:true});
    let stdout='',stderr='';
    const timer=setTimeout(()=>{child.kill();reject(new Error('Le navigateur n’a pas terminé en 25 secondes.'));},25000);
    child.stdout.on('data',chunk=>{stdout+=chunk;});
    child.stderr.on('data',chunk=>{stderr+=chunk;});
    child.on('error',error=>{clearTimeout(timer);reject(error);});
    child.on('close',code=>{
      clearTimeout(timer);
      if(code!==0)return reject(new Error('Chrome a quitté avec le code '+code+': '+stderr.slice(-700)));
      if(!stdout)return reject(new Error('Chrome n’a renvoyé aucun HTML : '+stderr.slice(-700)));
      resolve(stdout);
    });
  });
}

test('le navigateur charge Astreintes, les pouvoirs A/SA et les natures d’appel', {timeout:35000}, async()=>{
  assert.ok(browser,'Chrome/Chromium est requis pour ce test navigateur.');
  const server=http.createServer((req,res)=>{
    const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    if(pathname==='/runtime-config.js'){
      res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
      res.end('window.AGAI_CONFIG=Object.freeze({supabaseUrl:"http://127.0.0.1:1",supabasePublishableKey:"smoke",personnelOnlineGateEnabled:false});');
      return;
    }
    const file=pathname==='/smoke'?path.join(root,'index.html'):path.resolve(root,'.'+pathname);
    if(file!==path.join(root,'index.html')&&!file.startsWith(root+path.sep)){
      res.writeHead(403);res.end();return;
    }
    try{
      let body=fs.readFileSync(file);
      if(pathname==='/smoke')body=Buffer.from(body.toString().replace('</body>',smokeScript+'</body>'));
      const ext=path.extname(file);
      res.writeHead(200,{'Content-Type':ext==='.js'?'text/javascript; charset=utf-8':ext==='.css'?'text/css; charset=utf-8':ext==='.json'?'application/json; charset=utf-8':'text/html; charset=utf-8'});
      res.end(body);
    }catch(_error){res.writeHead(404);res.end();}
  });
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'agai-browser-smoke-'));
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+'/smoke';
    const html=await runChrome(url,profile);
    const result=html.match(/data-agai-smoke="([^"]+)"/);
    const details=html.match(/data-agai-smoke-details="([^"]*)"/);
    assert.equal(result&&result[1],'PASS',details&&details[1]||'Aucun résultat du test navigateur : '+html.slice(-700));
  }finally{
    await new Promise(resolve=>server.close(resolve));
    fs.rmSync(profile,{recursive:true,force:true});
  }
});
