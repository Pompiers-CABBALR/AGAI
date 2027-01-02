const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const file=process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/37-personnel-stations-transfers-js.js';
const full=read(file),feature=full.slice(full.indexOf('let PERSONNEL_STATION_STATE='));
const storage=read('modules/15-storage-js.js'),guard=storage.slice(storage.indexOf('function _saisieEnCours(){'),storage.indexOf('function _verSyncBusyOrPending(){'));
const security=read('modules/03-security-js.js'),transport=security.slice(security.indexOf('async function _agaiAuthFetchWithTimeout('),security.indexOf('async function _agaiAuthFetchJsonWithTimeout('));
const picker=read('index.html').match(/<select id="operational-station-switch"[\s\S]*?<\/select>/)[0];
const browsers=process.platform==='win32'?[process.env.AGAI_BROWSER_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']:[process.env.AGAI_BROWSER_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=browsers.find(p=>p&&fs.existsSync(p));
function page(){
  const globals=`
    let CU={l:'lead.test',appRole:'responsable_formation',caserneId:'CIS01',rights:["Prise d'appel",'Interventions']},SESSION_TOKEN='fixture-session',CURRENT_CASERNE_ID='CIS01';
    const CASERNES=[{id:'CIS01',nom:'Source'},{id:'CIS02',nom:'Accueil'},{id:'CIS03',nom:'Autre'}];
    const CASERNE_DATA={CIS01:{users:[],piquets:{unchanged:true},piquetsValidated:{unchanged:true}}};let USERS=[];
    const SB_REST=location.origin+'/rest/v1',SB_KEY='fixture-public';const PERSONNEL_ONLINE_GATE=true;
    let _rcSaving=false,_rcPulling=false,_appelEnrInFlight=false,pending=false,failPull=false,simulateFailure=false,lastConfirm=Promise.resolve();
    const messages=[],headersSeen=[];let SUPERADMIN_ACCESS_AUDIT={accounts:[{login:'lead.test',appRole:'responsable_formation'}]};
    const _rcHasActivePending=()=>pending,_verSyncBusyOrPending=()=>pending;
    const _agaiAuthAccessToken=()=> 'fixture-token',sortedCasernesForDisplay=x=>x,OP_CASERNES=()=>CASERNES;
    const isSuperAdmin=()=>CU.appRole==='superadmin',canManageUsersNow=()=>['superadmin','administrateur_caserne'].includes(CU.appRole);
    const escHtml=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    const showToast=m=>messages.push(m),confirmModal=(_m,fn)=>{lastConfirm=Promise.resolve(fn());};
    const personnelLocalDate=()=> '2027-01-02',personnelIsoDate=v=>/^\\d{4}-\\d{2}-\\d{2}$/.test(v)?v:'';
    function agaiApplyAdminStationHeader(){headersSeen.push(personnelContextHeaders({}));}
    async function _rcPull(){if(failPull)return false;CASERNE_DATA[CURRENT_CASERNE_ID]||={users:[],piquets:{target:true}};return true;}
    function syncCaserneContext(){personnelInjectExternalRoster(CURRENT_CASERNE_ID,CASERNE_DATA[CURRENT_CASERNE_ID]);USERS=CASERNE_DATA[CURRENT_CASERNE_ID].users;}
    function _rcRefreshRealtimeScope(){}function applyNavRights(){}function _reloadActiveView(){}function cM(){document.getElementById('mo').style.display='none';}
  `;
  const scenario=async function(){
    const ok=(value,message)=>{if(!value)throw Error(message);};
    const baseFetch=_agaiAuthFetchWithTimeout;
    _agaiAuthFetchWithTimeout=(url,options,timeout)=>baseFetch(url,{...options,headers:{...options.headers,...(simulateFailure?{'x-fixture-failure':'yes'}:{})}},timeout);
    let db;
    try{
      await personnelRefreshStationPicker(true);const select=document.getElementById('operational-station-switch');
      ok(!select.hidden&&select.options.length===2,'sélecteur de caserne absent');
      const original=JSON.stringify(CASERNE_DATA.CIS01),note=document.getElementById('protected-note');
      note.value='Brouillon à conserver';note.focus();document.body.focus();
      ok(await personnelSwitchOperationalStation('CIS02')===false,'texte modifié non protégé');ok(note.value==='Brouillon à conserver','texte perdu');
      note.value=note.defaultValue;note.blur();
      db=await new Promise((resolve,reject)=>{const r=indexedDB.open('agai-personnel-browser-fixture',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      const put=value=>new Promise((resolve,reject)=>{const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').put(value);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
      const get=()=>new Promise((resolve,reject)=>{const r=db.transaction('drafts').objectStore('drafts').get('one');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      await put({id:'one',text:'Fiche fictive conservée',pending:true});pending=true;
      ok(await personnelSwitchOperationalStation('CIS02')===false,'file durable non protégée');ok((await get()).text==='Fiche fictive conservée','brouillon IndexedDB perdu');
      await put({id:'one',text:'Fiche fictive conservée',pending:false});pending=false;
      ok(await personnelSwitchOperationalStation('CIS02')===true,'changement autorisé impossible');
      ok(CU.caserneId==='CIS01'&&CURRENT_CASERNE_ID==='CIS02','identité déplacée');ok(JSON.stringify(CASERNE_DATA.CIS01)===original,'données de départ modifiées');
      ok(USERS.filter(u=>u.l==='lead.test').length===1,'projection absente ou doublonnée');
      ok(headersSeen.at(-1)['x-agai-operational-caserne']==='CIS02','contexte non transmis');
      select.blur();ok(!_saisieEnCours(),'le contexte sélectionné devient une fausse saisie pour les futures mises à jour');
      failPull=true;ok(await personnelSwitchOperationalStation('CIS01')===false&&CURRENT_CASERNE_ID==='CIS02','échec de changement mal récupéré');failPull=false;
      CU={l:'sa.test',appRole:'superadmin',caserneId:'CIS01'};CURRENT_CASERNE_ID='CIS01';SESSION_TOKEN='admin-fixture';
      await personnelLoadTrainingStations(true);document.getElementById('sa-training-stations-card').innerHTML=personnelTrainingStationsCard();
      const checks=document.querySelectorAll('#sa-training-stations-card input');ok(checks.length===3&&checks[0].disabled,'droits du rattachement principal incorrects');
      checks[2].checked=true;checks[2].dispatchEvent(new Event('change',{bubbles:true}));await lastConfirm;
      ok(document.querySelectorAll('#sa-training-stations-card input')[2].checked,'autorisation non affichée après confirmation');
      await personnelOpenCareer('agent.fictif');const target=document.getElementById('personnel-transfer-target'),date=document.getElementById('personnel-transfer-date');
      ok(target&&date,'formulaire de mutation absent');target.value='CIS02';simulateFailure=true;await personnelRequestTransfer();
      ok(target.value==='CIS02'&&date.value==='2027-01-02'&&!document.getElementById('personnel-transfer-request').disabled,'saisie détruite après un refus');
      simulateFailure=false;await personnelRequestTransfer();ok(document.getElementById('personnel-career-feedback').textContent.includes('enregistrée'),'demande non confirmée');
      ok(!document.getElementById('mb').querySelector('script'),'contenu de dossier non échappé');
      ok((await get()).text==='Fiche fictive conservée','brouillon durable perdu pendant les autres opérations');
      await fetch('/result',{method:'POST',body:JSON.stringify({ok:true,viewport:innerWidth,dirtyTextPreserved:true,durableDraftPreserved:true,oneIdentity:true,grantConfirmed:true,transferFormPreserved:true,piquetsUnchanged:true})});
    }catch(error){await fetch('/result',{method:'POST',body:JSON.stringify({ok:false,error:error.message})});}
    finally{if(db)db.close();}
  };
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:Arial;max-width:900px;margin:10px}label{display:block}input,select,button{padding:7px;max-width:100%;margin:4px}table{max-width:100%}td{word-break:break-word}</style></head><body tabindex="-1">'
    +'<div>'+picker+'</div><input id="protected-note" value="initial"><div id="t2u"></div><div id="sa-training-stations-card"></div><div id="sa-personnel-transfers-card"></div>'
    +'<div id="mo" style="display:none"><h3 id="mt"></h3><div id="mi"></div><div id="mb"></div></div>'
    +'<script>'+globals+transport+guard+feature+'('+scenario.toString()+')();</script></body></html>';
}
test('navigateur local : casernes, brouillons IndexedDB, autorisations et demande de mutation',{timeout:90000},async t=>{
  assert.ok(browser,'Chrome/Chromium requis');
  for(const [label,width,height] of [['iPhone',390,844],['Android',412,915],['ordinateur',1280,915]])await t.test(label,async()=>{
    let resolve,reject,timer,child;const result=new Promise((yes,no)=>{resolve=yes;reject=no;});let extra=false;
    const grantData=()=>({login:'lead.test',homeStation:'CIS01',stations:['CIS01','CIS02',...(extra?['CIS03']:[])],grants:[{caserne_id:'CIS02',active:true,revision:1},...(extra?[{caserne_id:'CIS03',active:true,revision:1}]:[])],history:[]});
    const server=http.createServer((req,res)=>{
      if(req.method!=='POST'){res.setHeader('content-type','text/html;charset=utf-8');res.end(page());return;}
      let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
        try{
          const args=JSON.parse(raw||'{}');res.setHeader('content-type','application/json');
          if(req.url==='/result'){res.end('{}');resolve(args);return;}
          const name=req.url.split('/').at(-1);
          if(name==='agai_personnel_station_grants'){res.end(JSON.stringify(grantData()));return;}
          if(name==='agai_personnel_station_grant_set'){assert.equal(args.p_station,'CIS03');assert.equal(args.p_expected_revision,0);extra=args.p_enabled;res.end(JSON.stringify(grantData()));return;}
          if(name==='agai_personnel_external_roster'){assert.equal(req.headers['x-agai-operational-caserne'],'CIS02');res.end(JSON.stringify([{l:'lead.test',nom:'Fictif',prenom:'Formation',_operationalExternal:true,rights:['Interventions']}])) ;return;}
          if(name==='agai_personnel_career_read'){res.end(JSON.stringify({profile:{l:'agent.fictif',nom:'<script>fictif</script>',prenom:'Agent',gradeHistory:[],_personnelPeriods:[]},visits:[],audit:[],updatedAt:'2027-01-02T00:00:00.123456Z'}));return;}
          if(name==='agai_personnel_transfer_request'){if(req.headers['x-fixture-failure']){res.statusCode=409;res.end(JSON.stringify({message:'AGAI_PERSONNEL_STALE_DOSSIER'}));return;}res.end(JSON.stringify({id:'20000000-0000-4000-8000-000000000001',status:'requested'}));return;}
          if(name==='agai_personnel_transfers_read'){res.end('[]');return;}
          throw Error('Route fictive inconnue '+name);
        }catch(error){res.statusCode=500;res.end(JSON.stringify({message:error.message}));reject(error);}
      });
    });
    const profile=fs.mkdtempSync(path.join(os.tmpdir(),'agai-personnel-browser-'));
    try{
      await new Promise(done=>server.listen(0,'127.0.0.1',done));timer=setTimeout(()=>reject(Error('Délai navigateur dépassé')),25000);
      child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--no-sandbox','--user-data-dir='+profile,'--window-size='+width+','+height,'http://127.0.0.1:'+server.address().port],{windowsHide:true,detached:process.platform!=='win32',stdio:'ignore'});child.on('error',reject);
      const checked=await result;assert.equal(checked.ok,true,checked.error);assert.equal(checked.piquetsUnchanged,true);
    }finally{
      clearTimeout(timer);
      if(child&&child.exitCode===null){const closed=new Promise(done=>child.once('close',done));if(process.platform!=='win32'&&Number.isInteger(child.pid)&&child.pid>0){try{process.kill(-child.pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')throw e;}}else child.kill();await closed;}
      server.closeIdleConnections?.();await new Promise(done=>server.close(done));
      const actual=fs.realpathSync(profile),parent=fs.realpathSync(os.tmpdir());assert.ok(actual.startsWith(parent+path.sep)&&path.basename(actual).startsWith('agai-personnel-browser-'));
      await fs.promises.rm(actual,{recursive:true,force:true,maxRetries:20,retryDelay:100});
    }
  });
});
