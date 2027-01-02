// === MODULE: security.js ===
// ══════════════════════════════════════════════════════
// SÉCURITÉ — Hachage PBKDF2 (P1), Session (P2), XSS (P4)
// ══════════════════════════════════════════════════════

// ── Helpers binaire/hex ──
function _toHex(buf){return Array.from(new Uint8Array(buf)).map(x=>x.toString(16).padStart(2,'0')).join('');}
function _fromHex(hex){return new Uint8Array(hex.match(/.{2}/g).map(b=>parseInt(b,16)));}

// ── P1 : Hachage PBKDF2-SHA256 ──
// Retourne une promesse : "saltHex:hashHex"
async function hashPassword(password){
  const enc=new TextEncoder();
  const km=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:PBKDF2_ITERATIONS,hash:'SHA-256'},km,256);
  return _toHex(salt)+':'+_toHex(bits);
}

// Retourne une promesse booléenne
async function verifyPassword(password,stored){
  if(!stored||!stored.includes(':'))return false;
  const [saltHex,hashHex]=stored.split(':');
  const salt=_fromHex(saltHex);
  const enc=new TextEncoder();
  const km=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:PBKDF2_ITERATIONS,hash:'SHA-256'},km,256);
  return _toHex(bits)===hashHex;
}

// Détecte si un MDP est déjà haché (format "32hexChars:64hexChars")
function _isHashed(p){return typeof p==='string'&&/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(p);}

function _agaiReadAuthSession(){
  // Le pilote ne conserve aucun jeton : la liaison ne sert pas encore aux données.
  if(AUTH_LINK_MODE==='canary')return null;
  if(_agaiAuthSession)return _agaiAuthSession;
  if(!CU||!_agaiAuthLinkEligible(CU))return null;
  try{
    const saved=JSON.parse(localStorage.getItem(AUTH_LINK_SESSION_KEY)||'null');
    _agaiAuthSession=saved&&saved._agai_link_login===CU.l?saved:null;
  }catch(error){_agaiAuthSession=null;}
  if(_agaiAuthSession&&!_agaiAuthRefreshTimer)setTimeout(_agaiScheduleAuthRefresh,0);
  return _agaiAuthSession;
}
function _agaiAuthAccessToken(){
  const session=_agaiReadAuthSession();
  if(!CU||!_agaiAuthLinkEligible(CU)||!session||session._agai_link_login!==CU.l||!session.access_token)return'';
  const expires=Number(session.expires_at)||0;
  if(expires&&expires*1000<Date.now()+30000)return'';
  return String(session.access_token);
}
function _agaiStoreAuthSession(session){
  if((!session||session._agai_link_login!==_agaiAuthSession?._agai_link_login)
    &&typeof agaiNotificationsSessionReset==='function')agaiNotificationsSessionReset();
  if((!session||session._agai_link_login!==_agaiAuthSession?._agai_link_login)
    &&typeof agaiPasswordRecoveryDiscard==='function')agaiPasswordRecoveryDiscard();
  _agaiAuthSession=session&&session.access_token?session:null;
  if(!_agaiAuthSession)_agaiAuthRefreshFailureCount=0;
  try{
    if(_agaiAuthSession)localStorage.setItem(AUTH_LINK_SESSION_KEY,JSON.stringify(_agaiAuthSession));
    else localStorage.removeItem(AUTH_LINK_SESSION_KEY);
  }catch(error){}
  _agaiScheduleAuthRefresh();
}
function _agaiScheduleAuthRefresh(){
  if(_agaiAuthRefreshTimer){clearTimeout(_agaiAuthRefreshTimer);_agaiAuthRefreshTimer=null;}
  const session=_agaiAuthSession;if(!CU||!_agaiAuthLinkEligible(CU)||!session||session._agai_link_login!==CU.l||!session.refresh_token||!session.expires_at)return;
  const delay=Math.max(5000,Number(session.expires_at)*1000-Date.now()-90000);
  _agaiAuthRefreshTimer=setTimeout(_agaiRefreshAuthSession,delay);
}
async function _agaiAuthFetchWithTimeout(url,options,timeoutMs){
  // L'authentification auxiliaire ne touche jamais au coupe-circuit de la
  // synchronisation opérationnelle, même si la fonction Edge est indisponible.
  const controller=new AbortController();
  if(typeof personnelContextHeaders==='function'&&((typeof SB_REST==='string'&&String(url).startsWith(SB_REST+'/'))
    ||(typeof AUTH_LINK_ENDPOINT==='string'&&url===AUTH_LINK_ENDPOINT))){
    options=Object.assign({},options||{},{headers:personnelContextHeaders(options&&options.headers)});
  }
  const timer=setTimeout(function(){controller.abort();},Math.max(1000,Number(timeoutMs)||6000));
  try{return await fetch(url,Object.assign({},options||{},{signal:controller.signal}));}
  finally{clearTimeout(timer);}
}
async function _agaiAuthFetchJsonWithTimeout(url,options,timeoutMs){
  // Le délai couvre aussi la lecture du corps : fetch peut résoudre dès les
  // en-têtes, alors que response.json() reste encore bloqué sur le réseau.
  const controller=new AbortController();
  let timer;
  const deadline=new Promise(function(resolve,reject){
    timer=setTimeout(function(){controller.abort();reject(new Error('Délai de vérification dépassé'));},
      Math.max(1000,Number(timeoutMs)||6000));
  });
  try{
    return await Promise.race([
      (async function(){
        const response=await fetch(url,Object.assign({},options||{},{signal:controller.signal}));
        const result=await response.json().catch(function(error){
          if(controller.signal.aborted)throw error;
          return {};
        });
        return {response:response,result:result};
      })(),
      deadline
    ]);
  }finally{clearTimeout(timer);}
}
let _agaiAuthRefreshInFlight=null;
async function _agaiRefreshSessionOnce(login,session){
  if(_agaiAuthRefreshInFlight&&_agaiAuthRefreshInFlight.token===session.refresh_token)
    return _agaiAuthRefreshInFlight.promise;
  const request=(async function(){
    const response=await _agaiAuthFetchWithTimeout(SB_URL+'/auth/v1/token?grant_type=refresh_token',{
      method:'POST',headers:{'apikey':SB_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({refresh_token:session.refresh_token})
    },8000);
    const refreshed=await response.json().catch(function(){return{};});
    if(!response.ok||!refreshed.access_token||!refreshed.refresh_token)throw new Error('Renouvellement Auth indisponible');
    // Une déconnexion ou une autre session ouverte pendant la requête ne doit
    // jamais réinstaller l'ancien compte ni un jeton devenu obsolète.
    let current=_agaiAuthSession;
    if(!current)try{current=JSON.parse(localStorage.getItem(AUTH_LINK_SESSION_KEY)||'null');}catch(error){}
    if(!current||current._agai_link_login!==login)return null;
    if(current.refresh_token!==session.refresh_token)return current.access_token?current:null;
    const updated=Object.assign({},refreshed,{_agai_link_login:login});
    _agaiStoreAuthSession(updated);
    return updated;
  })();
  const flight={token:session.refresh_token,promise:request};
  _agaiAuthRefreshInFlight=flight;
  try{return await request;}
  finally{if(_agaiAuthRefreshInFlight===flight)_agaiAuthRefreshInFlight=null;}
}
// La session locale ne suffit plus lorsque le suivi du personnel est activé :
// chaque ouverture et chaque reprise d'AGAI doit recevoir un accord serveur.
let _agaiOnlineAccessTimer=null;
let _agaiOnlineAccessInFlight=false;
// Catégorie locale uniquement : jamais de mot de passe, jeton ni réponse serveur.
let _agaiLoginFailureReason='';
const AGAI_LOGIN_TIMING_KEY='agai_login_timing_v1';
let _agaiLoginTiming=null;
function _agaiLoginClock(){
  return typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now();
}
function _agaiLoginTimingBegin(){
  _agaiLoginTiming={started:_agaiLoginClock(),at:Date.now()};
}
function _agaiLoginTimingVerified(){
  if(_agaiLoginTiming&&!_agaiLoginTiming.verified)_agaiLoginTiming.verified=_agaiLoginClock();
}
function _agaiLoginTimingFetchBegin(){
  if(_agaiLoginTiming&&!_agaiLoginTiming.fetchStarted)_agaiLoginTiming.fetchStarted=_agaiLoginClock();
}
function _agaiLoginTimingFetchEnd(){
  if(_agaiLoginTiming&&_agaiLoginTiming.fetchStarted)_agaiLoginTiming.fetchEnded=_agaiLoginClock();
}
function _agaiLoginTimingFinish(){
  const timing=_agaiLoginTiming;
  _agaiLoginTiming=null;
  if(!timing)return;
  const ended=_agaiLoginClock();
  const duration=function(start,end){
    const value=Math.round(end-start);
    return Number.isFinite(value)&&value>=0&&value<=600000?value:null;
  };
  const record={at:timing.at,
    verificationMs:duration(timing.started,timing.verified||ended),
    chargementMs:timing.verified?duration(timing.verified,ended):null,
    receptionMs:timing.fetchStarted&&timing.fetchEnded?duration(timing.fetchStarted,timing.fetchEnded):null};
  // Uniquement des durées locales : aucun compte, jeton ou contenu de fiche.
  try{localStorage.setItem(AGAI_LOGIN_TIMING_KEY,JSON.stringify(record));}catch(error){}
}
function _agaiOnlineAccessReady(){
  return PERSONNEL_ONLINE_GATE&&AUTH_LINK_MODE==='on'&&typeof navigator!=='undefined'&&navigator.onLine!==false;
}
async function _agaiOnlineBootstrapLogin(login,password){
  if(!_agaiOnlineAccessReady()){_agaiLoginFailureReason='offline';return null;}
  const normalized=String(login||'').trim().toLowerCase();
  if(!normalized||!password){_agaiLoginFailureReason='input';return null;}
  try{
    const verified=await _agaiAuthFetchJsonWithTimeout(AUTH_LINK_ENDPOINT,{
      method:'POST',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+SB_KEY,'Content-Type':'application/json','x-device-id':agaiDeviceId()},
      body:JSON.stringify({mode:PERSONNEL_SECURE_CIS05_PILOT?'pilot_login':'login',login:normalized,password:password})
    },8000);
    const response=verified.response,result=verified.result;
    if(!response.ok&&response.status===410&&result.error==='password_reset_expired'){
      _agaiLoginFailureReason='password_reset_expired';return null;
    }
    if(!response.ok){_agaiLoginFailureReason=response.status===400||response.status===401||response.status===403?'refused':'service';return null;}
    if(result.status==='password_change_required'&&result.login===normalized
      &&/^[0-9a-f]{48}$/.test(String(result.resetToken||''))&&typeof agaiPasswordRecoveryStart==='function'){
      agaiPasswordRecoveryStart(result);_agaiLoginFailureReason='password_change_required';return null;
    }
    if(result.personnelEnforcementEnabled!==true||!result.session||!result.session.access_token
      ||result.login!==normalized||!result.profile||result.profile.login!==normalized
      ||result.profile.caserneId!==result.caserneId||result.profile.appRole!==result.appRole){_agaiLoginFailureReason='service';return null;}
    _agaiLoginFailureReason='';
    return {session:Object.assign({},result.session,{_agai_link_login:normalized}),profile:result.profile};
  }catch(error){_agaiLoginFailureReason='network';console.warn('[AGAI][ACCÈS] Connexion en ligne indisponible :',error);return null;}
}
function _agaiGlobalPendingCoveredByRemote(local,remote){
  if(!local||!remote||!Array.isArray(remote.GLOBAL_ACCOUNTS))return false;
  const same=function(a,b){return JSON.stringify(_rcCanonicalSyncValue(a))===JSON.stringify(_rcCanonicalSyncValue(b));};
  const withoutCredential=function(account){
    const safe=Object.assign({},account);
    ['p','password_hash','passwordHash'].forEach(function(key){delete safe[key];});
    return safe;
  };
  for(const key of Object.keys(local)){
    if(key==='LOGIN_HISTORY'||key==='LOGIN_HISTORY_DELETED')continue;
    const left=key==='GLOBAL_ACCOUNTS'?(local.GLOBAL_ACCOUNTS||[]).map(withoutCredential):local[key];
    const right=key==='GLOBAL_ACCOUNTS'?(remote.GLOBAL_ACCOUNTS||[]).map(withoutCredential):remote[key];
    if(!same(left,right))return false;
  }
  const remoteDeletes=remote.LOGIN_HISTORY_DELETED||{};
  if(Object.keys(local.LOGIN_HISTORY_DELETED||{}).some(function(id){return !Object.prototype.hasOwnProperty.call(remoteDeletes,id);}))return false;
  const remoteHistory=new Map((remote.LOGIN_HISTORY||[]).filter(function(entry){return entry&&entry.id;}).map(function(entry){return [entry.id,entry];}));
  return (local.LOGIN_HISTORY||[]).every(function(entry){
    return entry&&entry.id&&(Object.prototype.hasOwnProperty.call(remoteDeletes,entry.id)
      ||(remoteHistory.has(entry.id)&&same(entry,remoteHistory.get(entry.id))));
  });
}
async function _agaiClearCoveredGlobalPending(signed,durableRows){
  const globalId='_GLOBAL'+RC_SEP+'global'+RC_SEP+'main';
  if(!_rcPendingDirty.has(globalId))return durableRows;
  let localRow=(durableRows||[]).find(function(row){return row&&row.id===globalId;});
  const originalCache=localStorage.getItem(JB_CACHE_KEY);
  if(!localRow&&originalCache){
    try{localRow=_rcSplitAll(JSON.parse(originalCache)).find(function(row){return row.id===globalId;});}
    catch(error){return durableRows;}
  }
  if(!localRow||!localRow.data||!signed||!signed.session||!signed.session.access_token)return durableRows;
  const originalSignature=_rcSyncSignature(localRow);
  try{
    const response=await _agaiAuthFetchWithTimeout(SB_REST+'/records?id=eq.'+encodeURIComponent(globalId)+'&select=data&limit=1',{
      headers:{apikey:SB_KEY,Authorization:'Bearer '+signed.session.access_token}
    },8000);
    if(!response.ok)return durableRows;
    const rows=await response.json();
    if(!Array.isArray(rows)||!rows[0]||!_agaiGlobalPendingCoveredByRemote(localRow.data,rows[0].data))return durableRows;
    if(originalCache!==localStorage.getItem(JB_CACHE_KEY))return durableRows;
    const latestRows=await _rcOutboxGetRows();
    const latestGlobal=latestRows.find(function(row){return row&&row.id===globalId;});
    if(latestGlobal&&_rcSyncSignature(latestGlobal)!==originalSignature)return durableRows;
    if(!await _rcOutboxDelete([globalId]))return durableRows;
    _rcPendingDirty.delete(globalId);
    _rcPersistPendingDirty();
    return (durableRows||[]).filter(function(row){return row&&row.id!==globalId;});
  }catch(error){return durableRows;}
}
async function _agaiDeleteIdenticalCis05ConfigOutbox(row,signature){
  const db=await _rcOpenOutboxDb();
  if(!db||!db.objectStoreNames.contains(RC_OUTBOX_STORE))return false;
  return new Promise(function(resolve){
    let tx;
    try{
      tx=db.transaction(RC_OUTBOX_STORE,'readwrite');
      const store=tx.objectStore(RC_OUTBOX_STORE);
      const request=store.get(row.id);
      request.onsuccess=function(){
        const current=request.result&&request.result.row;
        // Lecture et suppression dans la même transaction : une nouvelle
        // modification locale ne doit jamais être effacée à sa place.
        if(!current||current.id!==row.id||current.caserne!=='CIS05'||current.type!=='config'
          ||current.deleted!==false||_rcSyncSignature(current)!==signature){tx.abort();return;}
        store.delete(row.id);
      };
      request.onerror=function(){tx.abort();};
      tx.oncomplete=function(){resolve(true);};
      tx.onabort=function(){resolve(false);};
      tx.onerror=function(){resolve(false);};
    }catch(error){try{if(tx)tx.abort();}catch(_error){}resolve(false);}
  });
}
async function _agaiClearCoveredCis05ConfigPending(signed,durableRows){
  const id='CIS05'+RC_SEP+'config'+RC_SEP+'main';
  if(!signed||!signed.profile||signed.profile.caserneId!=='CIS05'
    ||!signed.session||!signed.session.access_token||_rcSaving||_rcPulling)return durableRows;
  const local=(durableRows||[]).find(function(row){return row&&row.id===id;});
  if(!local||local.caserne!=='CIS05'||local.type!=='config'||local.deleted!==false
    ||!local.data||typeof local.data!=='object'||Array.isArray(local.data))return durableRows;
  const signature=_rcSyncSignature(local);
  // Le cache peut contenir une édition plus récente que le cliché durable.
  // Dans ce cas, conserver la file et exiger une vraie reprise de cette édition.
  const originalCache=localStorage.getItem(JB_CACHE_KEY);
  if(originalCache){
    try{
      const cached=_rcSplitAll(JSON.parse(originalCache)).find(function(row){return row&&row.id===id;});
      if(!cached||_rcSyncSignature(cached)!==signature)return durableRows;
    }catch(error){return durableRows;}
  }
  try{
    const response=await _agaiAuthFetchWithTimeout(SB_REST+'/records?id=eq.'+encodeURIComponent(id)
      +'&select=id,caserne,type,data,deleted&limit=1',{
        headers:{apikey:SB_KEY,Authorization:'Bearer '+signed.session.access_token},cache:'no-store'
      },8000);
    if(!response.ok)return durableRows;
    const rows=await response.json();
    const remote=Array.isArray(rows)&&rows.length===1?rows[0]:null;
    if(!remote||remote.id!==id||remote.caserne!=='CIS05'||remote.type!=='config'
      ||remote.deleted!==false||_rcSyncSignature(remote)!==signature
      ||originalCache!==localStorage.getItem(JB_CACHE_KEY)||_rcSaving||_rcPulling)return durableRows;
    if(!await _agaiDeleteIdenticalCis05ConfigOutbox(local,signature))return durableRows;
    _rcPendingDirty.delete(id);
    _rcClearDeferred([id]);
    _rcPersistPendingDirty();
    // Une autre fenêtre peut avoir recréé la ligne pendant le contrôle.
    // Relire les deux files ; au moindre doute, la connexion reste bloquée.
    const remaining=await _rcOutboxGetRows();
    const savedPending=JSON.parse(localStorage.getItem(RC_PENDING_DIRTY_KEY)||'[]');
    if(!Array.isArray(savedPending)||savedPending.includes(id)
      ||remaining.some(function(row){return row&&row.id===id;})){
      _rcPendingDirty.add(id);_rcPersistPendingDirty();
    }
    return remaining;
  }catch(error){_rcPendingDirty.add(id);_rcPersistPendingDirty();return durableRows;}
}
// Reprise d'une indication orpheline constatée sur le Chrome CIS05 concerné :
// la configuration n'est plus dans la file durable, mais son marqueur peut
// encore empêcher la connexion. Une copie locale vérifiée est conservée avant
// de libérer ce seul marqueur ; aucune configuration n'est envoyée au serveur.
async function _agaiClearOrphanCis05ConfigPending(signed,durableRows){
  const id='CIS05'+RC_SEP+'config'+RC_SEP+'main';
  if(!signed||!signed.profile||signed.profile.login!=='dumoulin.sebastien'
    ||signed.profile.caserneId!=='CIS05'||!signed.session||!signed.session.access_token
    ||!_rcPendingDirty.has(id)||(durableRows||[]).some(function(row){return row&&row.id===id;})
    ||_rcSaving||_rcPulling||!window.indexedDB||typeof indexedDB.databases!=='function')return durableRows;
  try{
    const databases=await indexedDB.databases();
    if(!databases.some(function(entry){return entry.name===RC_OUTBOX_DB_NAME;}))return durableRows;
    const outbox=await _rcOpenOutboxDb();
    if(!outbox||!outbox.objectStoreNames.contains(RC_OUTBOX_STORE))return durableRows;
    const readOutbox=()=>new Promise(function(resolve,reject){
      const tx=outbox.transaction(RC_OUTBOX_STORE,'readonly');
      const request=tx.objectStore(RC_OUTBOX_STORE).get(id);
      request.onsuccess=function(){resolve(request.result||null);};
      request.onerror=function(){reject(request.error||new Error('file locale illisible'));};
      tx.onabort=function(){reject(tx.error||new Error('lecture locale interrompue'));};
    });
    if(await readOutbox())return durableRows;
    const originalCache=localStorage.getItem(JB_CACHE_KEY);
    const pendingRaw=localStorage.getItem(RC_PENDING_DIRTY_KEY);
    const pending=JSON.parse(pendingRaw||'[]');
    if(!Array.isArray(pending)||!pending.includes(id))return durableRows;
    const response=await _agaiAuthFetchWithTimeout(SB_REST+'/records?id=eq.'+encodeURIComponent(id)
      +'&select=id,caserne,type,data,deleted,updated_at&limit=1',{
        headers:{apikey:SB_KEY,Authorization:'Bearer '+signed.session.access_token},cache:'no-store'
      },12000);
    if(!response.ok)return durableRows;
    const rows=await response.json();
    const remote=Array.isArray(rows)&&rows.length===1?rows[0]:null;
    if(!remote||remote.id!==id||remote.caserne!=='CIS05'||remote.type!=='config'
      ||remote.deleted!==false||!remote.data||typeof remote.data!=='object'
      ||!remote.updated_at)return durableRows;
    const backupName='agai-sync-recovery-backups';
    const backupDb=await new Promise(function(resolve,reject){
      const opened=indexedDB.open(backupName,1);
      opened.onupgradeneeded=function(){
        if(!opened.result.objectStoreNames.contains('records'))opened.result.createObjectStore('records',{keyPath:'id'});
      };
      opened.onsuccess=function(){resolve(opened.result);};
      opened.onerror=function(){reject(opened.error||new Error('sauvegarde locale indisponible'));};
      opened.onblocked=function(){reject(new Error('sauvegarde locale occupée'));};
    });
    try{
      if(!backupDb.objectStoreNames.contains('records'))return durableRows;
      const backup={id:id+'__'+crypto.randomUUID(),createdAt:new Date().toISOString(),
        entry:null,cache:originalCache,pending:pending.slice(),
        pendingSince:localStorage.getItem(RC_PENDING_SINCE_KEY),
        deferred:localStorage.getItem(RC_DEFERRED_DIRTY_KEY),serverUpdatedAt:remote.updated_at};
      await new Promise(function(resolve,reject){
        const tx=backupDb.transaction('records','readwrite');
        tx.objectStore('records').put(backup);
        tx.oncomplete=resolve;
        tx.onerror=function(){reject(tx.error||new Error('sauvegarde locale échouée'));};
        tx.onabort=function(){reject(tx.error||new Error('sauvegarde locale interrompue'));};
      });
      const saved=await new Promise(function(resolve,reject){
        const tx=backupDb.transaction('records','readonly');
        const request=tx.objectStore('records').get(backup.id);
        request.onsuccess=function(){resolve(request.result||null);};
        request.onerror=function(){reject(request.error||new Error('contrôle de sauvegarde échoué'));};
        tx.onabort=function(){reject(tx.error||new Error('contrôle de sauvegarde interrompu'));};
      });
      if(JSON.stringify(_rcCanonicalSyncValue(saved))!==JSON.stringify(_rcCanonicalSyncValue(backup)))return durableRows;
    }finally{backupDb.close();}
    if(await readOutbox()||originalCache!==localStorage.getItem(JB_CACHE_KEY)
      ||pendingRaw!==localStorage.getItem(RC_PENDING_DIRTY_KEY)||_rcSaving||_rcPulling)return durableRows;
    _rcPendingDirty.delete(id);
    _rcClearDeferred([id]);
    _rcPersistPendingDirty();
    const savedPending=JSON.parse(localStorage.getItem(RC_PENDING_DIRTY_KEY)||'[]');
    if(await readOutbox()||!Array.isArray(savedPending)||savedPending.includes(id)){
      _rcPendingDirty.add(id);_rcPersistPendingDirty();
    }
  }catch(error){console.warn('[AGAI][ACCÈS] Reprise locale ciblée indisponible :',error);}
  return durableRows;
}
// Le compte agent de Cédric ne peut pas publier une configuration CIS05 (RLS).
// Son navigateur a néanmoins conservé cette ligne. La reprise est limitée à
// cette identité, sauvegarde la ligne et le cache local, puis retire seulement
// la configuration après une nouvelle lecture authentifiée du serveur.
async function _agaiRecoverCedricConfigDuringLogin(signed,durableRows){
  const id='CIS05'+RC_SEP+'config'+RC_SEP+'main';
  if(!signed||!signed.profile||signed.profile.login!=='carre.cedric'
    ||signed.profile.caserneId!=='CIS05'||signed.profile.appRole!=='agent'
    ||!signed.session||!signed.session.access_token||!_rcPendingDirty.has(id)
    ||_rcSaving||_rcPulling||!window.indexedDB||typeof indexedDB.databases!=='function')return durableRows;
  const local=(durableRows||[]).find(function(row){return row&&row.id===id;});
  if(!local||local.caserne!=='CIS05'||local.type!=='config'||local.deleted!==false
    ||!local.data||typeof local.data!=='object'||Array.isArray(local.data)
    ||(durableRows||[]).some(function(row){return row&&row.id!==id
      &&(row.type!=='login'||row.caserne!=='CIS05'||!row.data
        ||row.data.login!==signed.profile.login);}))return durableRows;
  let removedMarker=false;
  try{
    const pendingRaw=localStorage.getItem(RC_PENDING_DIRTY_KEY);
    const pending=JSON.parse(pendingRaw||'[]');
    if(!Array.isArray(pending)||!pending.includes(id)
      ||pending.some(function(key){return key!==id&&!String(key).startsWith('CIS05'+RC_SEP+'login'+RC_SEP);}))return durableRows;
    const originalCache=localStorage.getItem(JB_CACHE_KEY);
    const databases=await indexedDB.databases();
    if(!databases.some(function(entry){return entry.name===RC_OUTBOX_DB_NAME;}))return durableRows;
    const outbox=await _rcOpenOutboxDb();
    if(!outbox||!outbox.objectStoreNames.contains(RC_OUTBOX_STORE))return durableRows;
    const readEntry=()=>new Promise(function(resolve,reject){
      const tx=outbox.transaction(RC_OUTBOX_STORE,'readonly');
      const request=tx.objectStore(RC_OUTBOX_STORE).get(id);
      request.onsuccess=function(){resolve(request.result||null);};
      request.onerror=function(){reject(request.error||new Error('file locale illisible'));};
      tx.onabort=function(){reject(tx.error||new Error('lecture locale interrompue'));};
    });
    const entry=await readEntry();
    const same=function(a,b){return JSON.stringify(_rcCanonicalSyncValue(a))===JSON.stringify(_rcCanonicalSyncValue(b));};
    if(!entry||entry.id!==id||!same(entry.row,local))return durableRows;
    const response=await _agaiAuthFetchWithTimeout(SB_REST+'/records?id=eq.'+encodeURIComponent(id)
      +'&select=id,caserne,type,data,deleted,updated_at&limit=1',{
        headers:{apikey:SB_KEY,Authorization:'Bearer '+signed.session.access_token},cache:'no-store'
      },12000);
    if(!response.ok)return durableRows;
    const rows=await response.json();
    const remote=Array.isArray(rows)&&rows.length===1?rows[0]:null;
    if(!remote||remote.id!==id||remote.caserne!=='CIS05'||remote.type!=='config'
      ||remote.deleted!==false||!remote.data||typeof remote.data!=='object'
      ||Array.isArray(remote.data)||!remote.updated_at)return durableRows;
    const backupDb=await new Promise(function(resolve,reject){
      const opened=indexedDB.open('agai-sync-recovery-backups',1);
      opened.onupgradeneeded=function(){
        if(!opened.result.objectStoreNames.contains('records'))opened.result.createObjectStore('records',{keyPath:'id'});
      };
      opened.onsuccess=function(){resolve(opened.result);};
      opened.onerror=function(){reject(opened.error||new Error('sauvegarde locale indisponible'));};
      opened.onblocked=function(){reject(new Error('sauvegarde locale occupée'));};
    });
    try{
      if(!backupDb.objectStoreNames.contains('records'))return durableRows;
      const backup={id:id+'__'+crypto.randomUUID(),createdAt:new Date().toISOString(),
        accountLogin:signed.profile.login,entry:entry,cache:originalCache,pending:pending.slice(),
        pendingSince:localStorage.getItem(RC_PENDING_SINCE_KEY),
        deferred:localStorage.getItem(RC_DEFERRED_DIRTY_KEY),serverUpdatedAt:remote.updated_at};
      await new Promise(function(resolve,reject){
        const tx=backupDb.transaction('records','readwrite');
        tx.objectStore('records').put(backup);
        tx.oncomplete=resolve;
        tx.onerror=function(){reject(tx.error||new Error('sauvegarde locale échouée'));};
        tx.onabort=function(){reject(tx.error||new Error('sauvegarde locale interrompue'));};
      });
      const saved=await new Promise(function(resolve,reject){
        const tx=backupDb.transaction('records','readonly');
        const request=tx.objectStore('records').get(backup.id);
        request.onsuccess=function(){resolve(request.result||null);};
        request.onerror=function(){reject(request.error||new Error('contrôle de sauvegarde échoué'));};
        tx.onabort=function(){reject(tx.error||new Error('contrôle de sauvegarde interrompu'));};
      });
      if(!same(saved,backup))return durableRows;
    }finally{backupDb.close();}
    if(!same(await readEntry(),entry)||pendingRaw!==localStorage.getItem(RC_PENDING_DIRTY_KEY)
      ||originalCache!==localStorage.getItem(JB_CACHE_KEY)||_rcSaving||_rcPulling)return durableRows;
    _rcPendingDirty.delete(id);
    removedMarker=true;
    localStorage.setItem(RC_PENDING_DIRTY_KEY,JSON.stringify(pending.filter(function(key){return key!==id;})));
    const removed=await new Promise(function(resolve){
      let tx;
      try{
        tx=outbox.transaction(RC_OUTBOX_STORE,'readwrite');
        const store=tx.objectStore(RC_OUTBOX_STORE);
        const request=store.get(id);
        request.onsuccess=function(){
          if(!same(request.result,entry)){tx.abort();return;}
          store.delete(id);
        };
        request.onerror=function(){tx.abort();};
        tx.oncomplete=function(){resolve(true);};
        tx.onabort=function(){resolve(false);};
        tx.onerror=function(){resolve(false);};
      }catch(error){try{if(tx)tx.abort();}catch(_error){}resolve(false);}
    });
    if(!removed)throw new Error('la file locale a changé');
    const savedPending=JSON.parse(localStorage.getItem(RC_PENDING_DIRTY_KEY)||'[]');
    if(await readEntry()||!Array.isArray(savedPending)||savedPending.includes(id)
      ||originalCache!==localStorage.getItem(JB_CACHE_KEY)||_rcSaving||_rcPulling)
      throw new Error('libération locale non confirmée');
    _rcClearDeferred([id]);
    _rcPersistPendingDirty();
    removedMarker=false;
    return (durableRows||[]).filter(function(row){return row&&row.id!==id;});
  }catch(error){
    if(removedMarker){_rcPendingDirty.add(id);_rcPersistPendingDirty();}
    console.warn('[AGAI][ACCÈS] Reprise CIS05 ciblée indisponible :',error);
    return durableRows;
  }
}
async function _agaiOnlinePrepareLogin(login,password,onVerified){
  _agaiLoginFailureReason='';
  const signed=await _agaiOnlineBootstrapLogin(login,password);
  if(!signed)return null;
  if(typeof onVerified==='function')onVerified();
  if(!USE_RECORDS||typeof _rcOutboxGetRows!=='function'||typeof _rcPull!=='function'){
    _agaiLoginFailureReason='configuration';return null;
  }
  // L'accord Supabase décide de l'accès. La file est propre au titulaire :
  // ses saisies reprennent après l'ouverture, celles des autres restent isolées.
  try{
    await _rcSelectAuthenticatedQueue(signed.profile);
    if(_rcSaving||_rcPulling){_agaiLoginFailureReason='busy';return null;}
  }catch(error){_agaiLoginFailureReason='storage';return null;}
  const previous={user:CU,role:GLOBAL_ROLE,station:CURRENT_CASERNE_ID};
  // Une autre personne peut s'identifier sans fermer l'onglet. Les fiches du
  // precedent compte ne doivent pas servir de repli si le serveur ne les rend pas.
  CU=null;CURRENT_CASERNE_ID=null;syncCaserneContext();
  Object.keys(CASERNE_DATA).forEach(function(caserneId){delete CASERNE_DATA[caserneId];});
  GLOBAL_ACCOUNTS.length=0;
  const profile=signed.profile;
  CU={l:profile.login,caserneId:profile.caserneId,appRole:profile.appRole,
      prenom:profile.firstName||'',nom:profile.lastName||''};
  GLOBAL_ROLE=profile.appRole==='superadmin'?'superadmin':profile.appRole==='chef_corps'?'chef_corps':null;
  CURRENT_CASERNE_ID=profile.appRole==='chef_corps'?null:profile.caserneId;
  if(typeof agaiApplyAdminStationHeader==='function')agaiApplyAdminStationHeader();
  _agaiAdminStationOptions=null;_agaiAdminStationOptionsAt=0;
  _agaiStoreAuthSession(signed.session);
  try{
    // La page de connexion n'a pas besoin de construire les onglets masqués.
    // Ils seront rendus à leur ouverture, après le chargement vérifié.
    if(await _rcPull(false,true,true)){_agaiLoginFailureReason='';return signed;}
  }catch(error){console.warn('[AGAI][ACCÈS] Chargement authentifié impossible :',error);}
  _agaiLoginFailureReason='data';
  _agaiStoreAuthSession(null);
  CU=previous.user;GLOBAL_ROLE=previous.role;CURRENT_CASERNE_ID=previous.station;
  if(typeof agaiApplyAdminStationHeader==='function')agaiApplyAdminStationHeader();
  return null;
}
function _agaiOnlineDiscardPreparedLogin(){
  _agaiStoreAuthSession(null);
  CU=null;GLOBAL_ROLE=null;CURRENT_CASERNE_ID=null;
}
async function _agaiOnlineSignIn(account,password){
  if(!account||!account.l)return null;
  const signed=await _agaiOnlineBootstrapLogin(account.l,password);
  return signed&&signed.profile.caserneId===account.caserneId?signed.session:null;
}
async function _agaiOnlineCheckSavedSession(login,caserneId){
  // Un contrôle impossible n'est pas un refus d'accès. En particulier, iOS et
  // Android peuvent signaler une coupure réseau fugace alors que l'app est au
  // premier plan. Le serveur reste seul juge des écritures pendant la coupure.
  if(!_agaiOnlineAccessReady())return 'unavailable';
  let session=_agaiAuthSession;
  if(!session)try{session=JSON.parse(localStorage.getItem(AUTH_LINK_SESSION_KEY)||'null');}catch(error){return 'unavailable';}
  if(!session||session._agai_link_login!==login||!session.access_token)return 'unavailable';
  if(Number(session.expires_at)*1000<Date.now()+30000){
    if(!session.refresh_token)return 'unavailable';
    try{
      session=await _agaiRefreshSessionOnce(login,session);
      if(!session)return 'unavailable';
    }catch(error){return 'unavailable';}
  }
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{
      method:'POST',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+session.access_token,'Content-Type':'application/json'},
      body:JSON.stringify({mode:PERSONNEL_SECURE_CIS05_PILOT?'pilot_account_status':'account_status'})
    },8000);
    const result=await response.json().catch(function(){return{};});
    // Un 403 générique peut venir d'une passerelle. Seuls les refus explicites
    // de compte ou d'identité ferment la session ; les écritures restent
    // protégées par le serveur si la vérification est indisponible.
    if(response.status===403)return ['account_unavailable','identity_unavailable','identity_link_invalid','pilot_not_allowed'].includes(result.error)?'denied':'unavailable';
    if(!response.ok)return 'unavailable';
    if(result.personnelEnforcementEnabled!==true||typeof result.canLogin!=='boolean'
      ||typeof result.login!=='string'||typeof result.caserneId!=='string')return 'unavailable';
    if(result.canLogin===false||result.login!==login||result.caserneId!==caserneId)return 'denied';
    // Ne jamais réinstaller un ancien jeton : un renouvellement ou une
    // déconnexion a pu intervenir pendant la requête account_status.
    if(!_agaiAuthSession){
      let persisted=null;
      try{persisted=JSON.parse(localStorage.getItem(AUTH_LINK_SESSION_KEY)||'null');}catch(error){}
      if(persisted&&persisted._agai_link_login===login&&persisted.refresh_token===session.refresh_token)
        _agaiStoreAuthSession(session);
    }
    return 'allowed';
  }catch(error){console.warn('[AGAI][ACCÈS] Vérification en ligne indisponible :',error);return 'unavailable';}
}
function _agaiOnlineStopChecks(){
  if(_agaiOnlineAccessTimer){clearInterval(_agaiOnlineAccessTimer);_agaiOnlineAccessTimer=null;}
}
async function _agaiOnlineCheckCurrent(){
  if(!PERSONNEL_ONLINE_GATE||!CU||_agaiOnlineAccessInFlight)return;
  _agaiOnlineAccessInFlight=true;
  const login=CU.l,caserneId=CU.caserneId,token=SESSION_TOKEN;
  try{
    const access=await _agaiOnlineCheckSavedSession(login,caserneId);
    if(access==='denied'&&CU&&CU.l===login&&SESSION_TOKEN===token){
      if(typeof personnelBeforeAutomaticLogout==='function'&&!personnelBeforeAutomaticLogout())return;
      doLogout();
      const error=document.getElementById('lerr');
      if(error){error.style.display='block';error.textContent='Accès suspendu ou refusé par le serveur. Contactez votre administrateur.';}
    }
  }finally{_agaiOnlineAccessInFlight=false;}
}
function _agaiOnlineArmChecks(){
  if(!PERSONNEL_ONLINE_GATE)return;
  _agaiOnlineStopChecks();
  _agaiOnlineAccessTimer=setInterval(_agaiOnlineCheckCurrent,60000);
}
async function _agaiSetPersonnelStatusServer(login,status,startsOn,endsOn){
  if(!PERSONNEL_ONLINE_GATE||!_agaiOnlineAccessReady()||!CU)return {error:'connection_unavailable'};
  const token=_agaiAuthAccessToken();
  if(!token)return {error:'session_expired'};
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{
      method:'POST',headers:_agaiAdminStationEdgeHeaders({'apikey':SB_KEY,'Authorization':'Bearer '+token,'Content-Type':'application/json'}),
      body:JSON.stringify({mode:'admin_personnel_status',login:login,status:status,startsOn:startsOn||null,endsOn:endsOn||null})
    },8000);
    const result=await response.json().catch(function(){return{};});
    if(response.ok&&result.status==='updated'&&result.login===login)return result;
    return {error:typeof result.error==='string'?result.error:'unexpected_response'};
  }catch(error){console.warn('[AGAI][PERSONNEL] Changement de statut différé :',error);return {error:'network_error'};}
}
let _agaiAdminStationOptions=null;
let _agaiAdminStationOptionsLogin='';
let _agaiAdminStationOptionsAt=0;
let _agaiAdminStationOptionsLoading=false;
let _agaiAdminStationSwitching=false;
function _agaiAdminStationEdgeHeaders(headers){
  const scoped=Object.assign({},headers);
  if(CU&&CU.appRole==='administrateur_caserne'&&CURRENT_CASERNE_ID&&CURRENT_CASERNE_ID!==CU.caserneId)
    scoped['x-agai-admin-caserne']=CURRENT_CASERNE_ID;
  return scoped;
}
function _agaiDrawAdminStationPicker(){
  const select=document.getElementById('admin-station-switch');
  if(!select)return;
  const allowed=!!(CU&&CU.appRole==='administrateur_caserne'&&isAdminModeActive()
    &&_agaiAdminStationOptionsLogin===CU.l&&Array.isArray(_agaiAdminStationOptions)
    &&_agaiAdminStationOptions.length>1);
  select.hidden=!allowed;
  select.parentElement?.classList.toggle('admin-multistation',allowed);
  if(!allowed)return;
  select.replaceChildren();
  sortedCasernesForDisplay(_agaiAdminStationOptions.map(function(cid){
    return CASERNES.find(function(item){return item.id===cid;});
  }).filter(Boolean)).forEach(function(station){
    const option=document.createElement('option');
    option.value=station.id;
    option.textContent=station.nom;
    select.appendChild(option);
  });
  select.value=CURRENT_CASERNE_ID;
}
async function agaiRefreshAdminStationPicker(force){
  const select=document.getElementById('admin-station-switch');
  if(!select)return;
  if(!CU||CU.appRole!=='administrateur_caserne'||!isAdminModeActive()){
    select.hidden=true;select.parentElement?.classList.remove('admin-multistation');return;
  }
  const token=_agaiAuthAccessToken();
  if(!token){select.hidden=true;select.parentElement?.classList.remove('admin-multistation');return;}
  const requestedLogin=CU.l;
  if(!force&&_agaiAdminStationOptionsLogin===CU.l&&Date.now()-_agaiAdminStationOptionsAt<60000){
    _agaiDrawAdminStationPicker();return;
  }
  if(_agaiAdminStationOptionsLoading)return;
  _agaiAdminStationOptionsLoading=true;
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',
      headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({mode:'my_admin_stations'})},10000);
    if(!response.ok)throw new Error('stations_unavailable');
    const result=await response.json();
    if(!CU||CU.l!==requestedLogin)return;
    if(result.homeStation!==CU.caserneId||!Array.isArray(result.stations))throw new Error('invalid_stations');
    _agaiAdminStationOptions=Array.from(new Set(result.stations.filter(function(cid){return CASERNES.some(function(station){return station.id===cid;});})));
    _agaiAdminStationOptionsLogin=CU.l;
    _agaiAdminStationOptionsAt=Date.now();
    _agaiDrawAdminStationPicker();
    if(CURRENT_CASERNE_ID!==CU.caserneId&&!_agaiAdminStationOptions.includes(CURRENT_CASERNE_ID)
      &&!_agaiAdminStationSwitching&&!_rcPulling&&!_rcSaving){
      CURRENT_CASERNE_ID=CU.caserneId;
      agaiApplyAdminStationHeader();syncCaserneContext();
      _rcRefreshRealtimeScope();_reloadActiveView();
      showToast('Le droit sur cette caserne a été retiré : retour à votre caserne.','warn');
    }
  }catch(error){select.hidden=true;select.parentElement?.classList.remove('admin-multistation');_agaiAdminStationOptionsAt=Date.now();}
  finally{_agaiAdminStationOptionsLoading=false;}
}
async function agaiSwitchAdminStation(target){
  const select=document.getElementById('admin-station-switch');
  const previous=CURRENT_CASERNE_ID;
  if(select)select.value=previous;
  if(!CU||CU.appRole!=='administrateur_caserne'||!isAdminModeActive()
    ||!Array.isArray(_agaiAdminStationOptions)||!_agaiAdminStationOptions.includes(target)
    ||_agaiAdminStationOptionsLogin!==CU.l||_agaiAdminStationSwitching)return;
  if(target===previous)return;
  const ownerLogin=CU.l;
  const sessionToken=SESSION_TOKEN;
  if(_rcSaving||_rcPulling||_rcHasActivePending()||(typeof _appelEnrInFlight!=='undefined'&&_appelEnrInFlight)||document.getElementById('mo')?.style.display==='flex'){
    showToast('Attendez la fin de la synchronisation et fermez la fiche ouverte avant de changer de caserne.','warn');return;
  }
  _agaiAdminStationSwitching=true;
  document.getElementById('mt').textContent='Changement de caserne';
  document.getElementById('mi').textContent='';
  document.getElementById('mb').textContent='Chargement de la caserne sélectionnée…';
  document.getElementById('mo').style.display='flex';
  try{
    CURRENT_CASERNE_ID=target;
    agaiApplyAdminStationHeader();
    const pulled=await _rcPull(true,false,true);
    if(!CU||CU.l!==ownerLogin||SESSION_TOKEN!==sessionToken)throw new Error('session_changed');
    if(!pulled||!CASERNE_DATA[target])throw new Error('station_pull_failed');
    syncCaserneContext();
    _rcRefreshRealtimeScope();
    const station=CASERNES.find(function(item){return item.id===target;});
    document.getElementById('t2u').textContent=CU.l+(station?' — '+station.nom:'');
    _agaiDrawAdminStationPicker();
    _reloadActiveView();
    showToast('Caserne chargée.','success');
  }catch(error){
    if(CU&&CU.l===ownerLogin&&SESSION_TOKEN===sessionToken){
      CURRENT_CASERNE_ID=previous;
      agaiApplyAdminStationHeader();syncCaserneContext();
      _agaiDrawAdminStationPicker();
      showToast('Changement impossible : votre caserne précédente reste active.','error');
    }
  }finally{
    _agaiAdminStationSwitching=false;
    cM();
  }
}
document.addEventListener('visibilitychange',function(){
  if(PERSONNEL_ONLINE_GATE&&CU&&!document.hidden)_agaiOnlineCheckCurrent();
});
// Le signal « offline » n'est jamais une preuve de révocation. Le contrôle
// reprend au retour du réseau, ainsi que par le minuteur périodique.
window.addEventListener('online',function(){
  if(PERSONNEL_ONLINE_GATE&&CU)_agaiOnlineCheckCurrent();
});
async function _agaiRefreshAuthSession(){
  const session=_agaiReadAuthSession();if(!CU||!_agaiAuthLinkEligible(CU)||!session||session._agai_link_login!==CU.l||!session.refresh_token)return false;
  try{
    const refreshed=await _agaiRefreshSessionOnce(session._agai_link_login,session);
    if(!refreshed)return false;
    _agaiAuthRefreshFailureCount=0;return true;
  }catch(error){
    if(_agaiAuthSession!==session)return false;
    _agaiAuthRefreshFailureCount=Math.min(6,_agaiAuthRefreshFailureCount+1);
    const wait=Math.min(15*60*1000,30000*Math.pow(2,_agaiAuthRefreshFailureCount-1));
    console.warn('[AGAI][AUTH] Renouvellement de session différé :',error);
    _agaiAuthRefreshTimer=setTimeout(_agaiRefreshAuthSession,wait);
    return false;
  }
}
function _agaiAuthLinkLoginEligible(login){
  if(!AUTH_LINK_ENABLED||!login)return false;
  return AUTH_LINK_MODE==='on'||AUTH_LINK_CANARY_LOGINS.has(String(login).trim().toLowerCase());
}
function _agaiAuthLinkEligible(account){
  return !!(account&&!account._operationalExternal&&!account._personnelTransferredOut&&_agaiAuthLinkLoginEligible(account.l));
}
function _agaiAuthOperationalReady(){
  const health=window._agaiSyncHealth||{};
  return health.state==='ok'&&Number(health.lastPullOkAt)>Date.now()-15*60*1000
    &&typeof _rcPendingCountInScope==='function'&&_rcPendingCountInScope()===0
    &&typeof _agaiServerCircuitOpenUntil==='number'&&_agaiServerCircuitOpenUntil<=Date.now()
    &&typeof _rcSaving!=='undefined'&&!_rcSaving&&typeof _rcPulling!=='undefined'&&!_rcPulling
    &&typeof navigator!=='undefined'&&navigator.onLine!==false;
}
function _agaiAuthPilotReady(){
  return AUTH_LINK_MODE==='canary'&&!!CU&&_agaiAuthLinkEligible(CU)&&!_agaiAuthPilotInFlight
    &&_agaiAuthBridgeState==='active'&&_agaiAuthOperationalReady()&&Date.now()>=_agaiAuthLinkRetryAfter
    &&(!_agaiIsNewLinkPilot(CU.l)||(_agaiPilotCreateOnlyAvailable&&_agaiPilotCreateOnlyCheckedLogin===CU.l&&!_agaiPilotNewLinkCompleteLogins.has(CU.l)));
}
async function _agaiLinkSupabaseAccount(account,password,loginSessionToken){
  if(AUTH_LINK_MODE!=='on'||!_agaiAuthLinkEligible(account)||Date.now()<_agaiAuthLinkRetryAfter)return false;
  if(_agaiAuthPilotInFlight)return false;
  _agaiAuthPilotInFlight=true;
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+SB_KEY,'Content-Type':'application/json','x-device-id':agaiDeviceId()},body:JSON.stringify({mode:'login',login:account.l,password:password})},6000);
    const result=await response.json().catch(function(){return{};});
    if(!response.ok||!result.session||!result.authUserId)throw new Error(result.error||('HTTP '+response.status));
    if(String(result.login||'').trim().toLowerCase()!==String(account.l).trim().toLowerCase()
       ||(account.caserneId&&result.caserneId&&result.caserneId!==account.caserneId))throw new Error('Identité liée incohérente');
    // Une déconnexion pendant l'appel réseau ne doit pas recréer une session Auth.
    if(!loginSessionToken||SESSION_TOKEN!==loginSessionToken||!CU||CU.l!==account.l)return false;
    _agaiStoreAuthSession(Object.assign({},result.session,{_agai_link_login:account.l}));
    _agaiAuthLinkRetryAfter=0;
    _agaiAuthBridgeState='active';
    _agaiAuthBridgeCheckedAt=0;
    return true;
  }catch(error){
    _agaiAuthBridgeState='error';
    _agaiAuthLinkRetryAfter=Date.now()+5*60*1000;
    console.warn('[AGAI][AUTH] Liaison Supabase différée :',error);
    return false;
  }finally{_agaiAuthPilotInFlight=false;}
}
function _agaiTechnicalAuthEmail(account){
  const login=String(account&&account.l||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9._-]/g,'-').slice(0,60);
  const station=String(account&&account.caserneId||'').trim().toLowerCase().replace(/[^a-z0-9-]/g,'-').slice(0,30);
  return login&&station?login+'.'+station+'@auth.agai-app.fr':'';
}
async function _agaiVerifyExistingAuthAccount(account,password,loginSessionToken){
  if(!_agaiAuthPilotReady()||Date.now()<_agaiAuthLinkRetryAfter||!loginSessionToken||!account||!CU||account.l!==CU.l||account.caserneId!==CU.caserneId)return false;
  const email=_agaiTechnicalAuthEmail(account);if(!email)return false;
  _agaiAuthPilotInFlight=true;
  let accessToken='',verified=false,cleanupOk=true;
  try{
    const response=await _agaiAuthFetchWithTimeout(SB_URL+'/auth/v1/token?grant_type=password',{
      method:'POST',headers:{'apikey':SB_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({email:email,password:password})
    },6000);
    const result=await response.json().catch(function(){return{};});
    if(!response.ok||!result.access_token||!result.user)throw new Error('Connexion Auth refusée (HTTP '+response.status+')');
    accessToken=result.access_token;
    const metadata=result.user.app_metadata||{};
    if(String(metadata.agai_login||'').trim().toLowerCase()!==String(account.l||'').trim().toLowerCase()
      ||String(metadata.caserne_id||'')!==String(account.caserneId||''))throw new Error('Identité Auth incohérente');
    if(CU&&CU.l===account.l&&SESSION_TOKEN===loginSessionToken)verified=true;
  }catch(error){
    _agaiAuthLinkRetryAfter=Date.now()+5*60*1000;
    console.warn('[AGAI][AUTH] Vérification du compte existant différée :',error);
  }finally{
    if(accessToken){
      try{
        const logout=await _agaiAuthFetchWithTimeout(SB_URL+'/auth/v1/logout?scope=local',{
          method:'POST',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+accessToken}
        },6000);
        if(!logout.ok)throw new Error('HTTP '+logout.status);
      }catch(error){cleanupOk=false;console.warn('[AGAI][AUTH] Session de test non révoquée :',error);}
    }
    _agaiAuthPilotInFlight=false;
  }
  if(!cleanupOk)_agaiAuthLinkRetryAfter=Date.now()+5*60*1000;
  return verified&&cleanupOk;
}
async function _agaiCreateNewAuthAccount(account,password,loginSessionToken){
  if(!_agaiAuthPilotReady()||!account||!_agaiIsNewLinkPilot(account.l)||!loginSessionToken
    ||!CU||CU.l!==account.l||CU.caserneId!==account.caserneId)return 'deferred';
  _agaiAuthPilotInFlight=true;
  let accessToken='',outcome='deferred',cleanupOk=true;
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{
      method:'POST',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+SB_KEY,'Content-Type':'application/json','x-device-id':agaiDeviceId()},
      body:JSON.stringify({mode:'pilot_link',login:account.l,password:password})
    },6000);
    const result=await response.json().catch(function(){return{};});
    if(response.status===409&&result.error==='already_linked')outcome='already_linked';
    else if(!response.ok)throw new Error('Rattachement refusé (HTTP '+response.status+')');
    else if(result.status!=='linked'||result.login!==account.l||result.caserneId!==account.caserneId)outcome='uncertain';
    else{
      accessToken=String(result.session&&result.session.access_token||'');
      outcome=accessToken?'linked':'uncertain';
      _agaiPilotNewLinkCompleteLogins.add(account.l);
    }
  }catch(error){console.warn('[AGAI][AUTH] Pilote de création différé :',error);}
  finally{
    if(accessToken){
      try{
        const logout=await _agaiAuthFetchWithTimeout(SB_URL+'/auth/v1/logout?scope=local',{
          method:'POST',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+accessToken}
        },6000);
        if(!logout.ok)throw new Error('HTTP '+logout.status);
      }catch(error){cleanupOk=false;console.warn('[AGAI][AUTH] Session de test non révoquée :',error);}
    }
    _agaiAuthPilotInFlight=false;
  }
  if(outcome!=='linked'||!cleanupOk)_agaiAuthLinkRetryAfter=Date.now()+5*60*1000;
  if(outcome==='linked'&&!cleanupOk)outcome='linked_cleanup_failed';
  if(SESSION_TOKEN!==loginSessionToken&&outcome==='linked')outcome='linked_session_changed';
  return outcome;
}
async function _agaiLinkedPasswordChange(mode,login,newPassword,currentPassword){
  if(mode!=='change_password')return false;
  if(AUTH_LINK_MODE!=='on'||!_agaiAuthLinkLoginEligible(login))return false;
  const token=_agaiAuthAccessToken();
  if(!token)return false;
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:_agaiAdminStationEdgeHeaders({'apikey':SB_KEY,'Authorization':'Bearer '+token,'Content-Type':'application/json','x-device-id':agaiDeviceId()}),body:JSON.stringify({mode:mode,login:login,newPassword:newPassword,currentPassword:currentPassword||''})},6000);
    if(!response.ok){const detail=await response.json().catch(function(){return{};});throw new Error(detail.error||('HTTP '+response.status));}
    return true;
  }catch(error){console.warn('[AGAI][AUTH] Mot de passe non synchronisé :',error);return false;}
}
async function _agaiProvisionLinkedAccount(account,password){
  if(AUTH_LINK_MODE==='canary')return true;
  if(!_agaiAuthLinkEligible(account))return true;
  const token=_agaiAuthAccessToken();if(!token)return false;
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:_agaiAdminStationEdgeHeaders({'apikey':SB_KEY,'Authorization':'Bearer '+token,'Content-Type':'application/json','x-device-id':agaiDeviceId()}),body:JSON.stringify({mode:'admin_provision',login:account.l,newPassword:password,caserneId:account.caserneId,appRole:account.appRole||deriveAccountRole(account),firstName:account.prenom||'',lastName:account.nom||''})},6000);
    if(!response.ok){const detail=await response.json().catch(function(){return{};});throw new Error(detail.error||('HTTP '+response.status));}
    return true;
  }catch(error){console.warn('[AGAI][AUTH] Création du compte lié impossible :',error);return false;}
}
async function _agaiSyncLinkedAccount(account){
  if(AUTH_LINK_MODE==='canary')return true;
  if(!_agaiAuthLinkEligible(account))return true;
  const token=_agaiAuthAccessToken();if(!token)return false;
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:_agaiAdminStationEdgeHeaders({'apikey':SB_KEY,'Authorization':'Bearer '+token,'Content-Type':'application/json','x-device-id':agaiDeviceId()}),body:JSON.stringify({mode:'admin_sync',login:account.l,caserneId:account.caserneId||CURRENT_CASERNE_ID,appRole:account.appRole||deriveAccountRole(account),firstName:account.prenom||'',lastName:account.nom||''})},6000);
    if(!response.ok)throw new Error('HTTP '+response.status);
    return true;
  }catch(error){console.warn('[AGAI][AUTH] Métadonnées du compte à resynchroniser :',error);return false;}
}
async function _agaiDeactivateLinkedAccount(login){
  if(AUTH_LINK_MODE==='canary')return true;
  if(!_agaiAuthLinkLoginEligible(login))return true;
  const token=_agaiAuthAccessToken();if(!token)return false;
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:_agaiAdminStationEdgeHeaders({'apikey':SB_KEY,'Authorization':'Bearer '+token,'Content-Type':'application/json'}),body:JSON.stringify({mode:'admin_deactivate',login:login})},6000);
    return response.ok;
  }catch(error){return false;}
}
function _agaiUpdatePilotProfileState(){
  if(!CU||!_agaiIsNewLinkPilot(CU.l))return;
  const state=document.getElementById('agai-auth-pilot-profile-state');
  const button=document.getElementById('agai-auth-pilot-profile-launch');
  if(state)state.textContent=_agaiPilotNewLinkCompleteLogins.has(CU.l)?'Compte technique rattaché. Aucun nouvel essai nécessaire.'
    :!_agaiAuthOperationalReady()?'Attendez Sync OK, une réception récente et une file vide.'
    :_agaiAuthBridgeState!=='active'?'Service de liaison indisponible.'
    :!_agaiPilotCreateOnlyAvailable?'Service pilote non disponible.':'Service pilote prêt pour une seule tentative.';
  if(button)button.disabled=!_agaiAuthPilotReady();
}
function refreshAccountLinkPilotProfile(){
  _agaiUpdatePilotProfileState();
  _agaiCheckAccountLinkServer(true);
}
async function _agaiCheckPilotCreateOnlyServer(force){
  if(AUTH_LINK_MODE!=='canary'||!CU||!_agaiIsNewLinkPilot(CU.l))return false;
  if(!_agaiAuthOperationalReady()||_agaiAuthBridgeState!=='active'){
    _agaiPilotCreateOnlyAvailable=false;
    const button=document.getElementById('agai-auth-pilot-launch');if(button)button.disabled=true;
    _agaiUpdatePilotProfileState();
    return false;
  }
  if(!_agaiPilotCreateOnlyCheckedAt||_agaiPilotCreateOnlyCheckedLogin!==CU.l||force||Date.now()-_agaiPilotCreateOnlyCheckedAt>=60000){
    _agaiPilotCreateOnlyCheckedAt=Date.now();
    _agaiPilotCreateOnlyCheckedLogin=CU.l;
    try{
      const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{
        method:'GET',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+SB_KEY}
      },6000);
      const result=await response.json().catch(function(){return{};});
      _agaiPilotCreateOnlyAvailable=response.ok&&result.status==='ready'&&Array.isArray(result.pilotCreateOnlyLogins)&&result.pilotCreateOnlyLogins.includes(CU.l);
    }catch(error){_agaiPilotCreateOnlyAvailable=false;}
  }
  const state=document.getElementById('agai-pilot-server-state');
  if(state)state.textContent=_agaiPilotCreateOnlyAvailable?'Service pilote prêt':'Service pilote non disponible';
  const button=document.getElementById('agai-auth-pilot-launch');if(button)button.disabled=!_agaiAuthPilotReady();
  _agaiUpdatePilotProfileState();
  return _agaiPilotCreateOnlyAvailable;
}
async function _agaiCheckAccountLinkServer(force){
  if(!AUTH_LINK_ENABLED){_agaiAuthBridgeState='disabled';return false;}
  const target=document.getElementById('sa-auth-link-state');
  const pilotButton=document.getElementById('agai-auth-pilot-launch');
  if(AUTH_LINK_MODE==='canary'&&!_agaiAuthOperationalReady()){
    _agaiAuthBridgeState='deferred';_agaiAuthBridgeHealth=null;
    _agaiPilotCreateOnlyAvailable=false;
    if(target){target.textContent='En attente de Sync OK';target.style.color='#B45309';}
    if(pilotButton)pilotButton.disabled=true;
    _agaiUpdatePilotProfileState();
    return false;
  }
  if(!force&&_agaiAuthBridgeCheckedAt&&Date.now()-_agaiAuthBridgeCheckedAt<60000){
    if(target){
      const health=_agaiAuthBridgeHealth||{},linked=Number(health.linkedAccounts)||0,total=Number(health.eligibleAccounts)||0;
      target.textContent=_agaiAuthBridgeState==='active'?(linked+' / '+total+' compte(s) rattaché(s)'):_agaiAuthBridgeState==='missing'?'Script v239 à installer':'Vérification impossible';
      target.style.color=_agaiAuthBridgeState==='active'&&total&&linked===total?'#047857':_agaiAuthBridgeState==='error'?'#B91C1C':'#B45309';
    }
    if(pilotButton)pilotButton.disabled=!_agaiAuthPilotReady();
    if(CU&&_agaiIsNewLinkPilot(CU.l))await _agaiCheckPilotCreateOnlyServer(false);
    return _agaiAuthBridgeState==='active';
  }
  _agaiAuthBridgeCheckedAt=Date.now();
  try{
    const response=await _agaiAuthFetchWithTimeout(SB_REST+'/rpc/agai_account_link_health',{method:'POST',headers:_sbHeaders,body:'{}'},6000);
    _agaiAuthBridgeState=response.ok?'active':response.status===404?'missing':'error';
    _agaiAuthBridgeHealth=response.ok?await response.json():null;
  }catch(error){_agaiAuthBridgeState='error';_agaiAuthBridgeHealth=null;}
  if(target){
    const health=_agaiAuthBridgeHealth||{},linked=Number(health.linkedAccounts)||0,total=Number(health.eligibleAccounts)||0;
    target.textContent=_agaiAuthBridgeState==='active'?(linked+' / '+total+' compte(s) rattaché(s)'):_agaiAuthBridgeState==='missing'?'Script v239 à installer':_agaiAuthBridgeState==='disabled'?'Suspendue pour stabilité':'Vérification impossible';
    target.style.color=_agaiAuthBridgeState==='active'&&total&&linked===total?'#047857':_agaiAuthBridgeState==='error'?'#B91C1C':'#B45309';
  }
  if(pilotButton)pilotButton.disabled=!_agaiAuthPilotReady();
  if(CU&&_agaiIsNewLinkPilot(CU.l))await _agaiCheckPilotCreateOnlyServer(force);
  _agaiUpdatePilotProfileState();
  return _agaiAuthBridgeState==='active';
}
function startManualAccountLinkPilot(){
  if(!_agaiAuthPilotReady()){
    showToast('Pilote indisponible : attendre Sync OK, une réception récente et une file vide.','warn');
    return;
  }
  const source=(GLOBAL_ACCOUNTS||[]).find(function(account){return account&&account.l===CU.l;})
    ||(CASERNE_DATA[CURRENT_CASERNE_ID]&&CASERNE_DATA[CURRENT_CASERNE_ID].users||[]).find(function(account){return account&&account.l===CU.l;});
  if(!source||!source.p){showToast('Compte pilote introuvable sur cet appareil.','error');return;}
  const pilotAccount=CU,pilotSessionToken=SESSION_TOKEN;
  const createNew=_agaiIsNewLinkPilot(pilotAccount.l);
  const pilotName=String(pilotAccount.prenom||pilotAccount.l||'ce compte');
  const title=document.getElementById('mt'),info=document.getElementById('mi'),body=document.getElementById('mb'),modal=document.getElementById('mo');
  if(!title||!info||!body||!modal)return;
  title.textContent=createNew?'Pilote '+pilotName+' — rattachement technique unique':'Identité technique AGAI — cet appareil uniquement';
  info.textContent=createNew
    ?'Cette action crée uniquement le compte technique Supabase Auth de '+pilotName+', s’il n’existe pas déjà. Elle ne change ni son accès AGAI ni la synchronisation. Le titulaire doit saisir lui-même son mot de passe AGAI.'
    :'Le compte technique AGAI dans Supabase Auth est distinct de votre accès au tableau de bord Supabase. Cette vérification ne crée ni ne modifie de compte et ne change pas la synchronisation.';
  body.innerHTML='<div style="padding:8px 0;"><label for="agai-auth-pilot-password" style="display:block;font-size:12px;margin-bottom:6px;">Mot de passe AGAI (jamais celui du tableau de bord Supabase)</label>'
    +'<input class="fi" type="password" id="agai-auth-pilot-password" autocomplete="current-password" style="width:100%;margin-bottom:12px;">'
    +'<div class="brow"><button type="button" class="btn pr sm" id="agai-auth-pilot-confirm">'+(createNew?'Rattacher mon compte':'Vérifier mon compte existant')+'</button>'
    +'<button type="button" class="btn sm" onclick="cM()">Annuler</button></div></div>';
  modal.style.display='flex';
  const field=document.getElementById('agai-auth-pilot-password');
  const button=document.getElementById('agai-auth-pilot-confirm');
  button.onclick=async function(){
    const password=field.value;field.value='';button.disabled=true;
    if(!password||!await verifyPassword(password,source.p)){
      cM();showToast('Mot de passe AGAI incorrect : aucun appel Supabase envoyé.','warn');return;
    }
    cM();
    if(!CU||SESSION_TOKEN!==pilotSessionToken||CU.l!==pilotAccount.l)return;
    const result=createNew?await _agaiCreateNewAuthAccount(pilotAccount,password,pilotSessionToken)
      :await _agaiVerifyExistingAuthAccount(pilotAccount,password,pilotSessionToken);
    if(!CU||SESSION_TOKEN!==pilotSessionToken)return;
    if(createNew){
      const message=result==='linked'?'Compte technique de '+pilotName+' rattaché. La synchronisation reste inchangée.'
        :result==='already_linked'?'Compte déjà rattaché : aucune identité existante modifiée.'
        :result==='linked_cleanup_failed'?'Compte rattaché, mais déconnexion de la session test non confirmée : arrêter le pilote.'
        :result==='uncertain'?'Résultat incertain : vérifier la liste des comptes avant tout nouvel essai.'
        :'Rattachement différé. Aucune modification de la synchronisation.';
      showToast(message,result==='linked'?'success':result==='already_linked'?'info':'warn');
    }else showToast(result?'Compte Supabase existant vérifié. La synchronisation reste inchangée.':'Vérification différée. L’application reste utilisable.',result?'success':'warn');
    _agaiUpdatePilotProfileState();
    refreshOperationalHealthPanel();
  };
  field.focus();
}

// ── P2 : Session token + timeout automatique ──
let SESSION_TOKEN=null;
let SESSION_EXPIRY=null;
let _sessionTimer=null;
let _sessionWarnTimer=null;
let _sessionLastPersist=0;
let _loginPresenceLastPush=0;
// SESSION_DURATION_MS est défini dans config.js

function agaiDeviceId(){
  const key='agai_device_id';
  try{
    let value=localStorage.getItem(key);
    if(!value){value=(typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'device-'+Date.now()+'-'+Math.random().toString(36).slice(2));localStorage.setItem(key,value);}
    return value;
  }catch(e){return'SESSION-'+String(SESSION_TOKEN||'temp');}
}

function _readStoredSession(){
  try{return JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY)||'null');}catch(e){return null;}
}
function _persistSessionState(extra){
  if(!SESSION_TOKEN||!CU)return;
  const previous=_readStoredSession()||{};
  const record=Object.assign({},previous,{
    token:SESSION_TOKEN,
    login:CU.l,
    caserneId:CURRENT_CASERNE_ID||CU.caserneId||'',
    globalRole:GLOBAL_ROLE||null,
    expiresAt:SESSION_EXPIRY,
    lastSeenAt:Date.now()
  },extra||{});
  try{localStorage.setItem(SESSION_STORAGE_KEY,JSON.stringify(record));_sessionLastPersist=Date.now();}catch(e){}
}
function _armSessionTimers(){
  if(_sessionTimer)clearTimeout(_sessionTimer);
  if(_sessionWarnTimer)clearTimeout(_sessionWarnTimer);
  const remaining=Math.max(0,(SESSION_EXPIRY||0)-Date.now());
  const token=SESSION_TOKEN,expiresAt=SESSION_EXPIRY;
  if(remaining>10*60*1000){
    _sessionWarnTimer=setTimeout(function(){
      if(SESSION_TOKEN!==token||SESSION_EXPIRY!==expiresAt||Date.now()>=expiresAt)return;
      showToast('⏱ Session expire dans 10 min — votre travail est sauvegardé.','warn');
    },remaining-10*60*1000);
  }
  _sessionTimer=setTimeout(function(){
    if(SESSION_TOKEN!==token||SESSION_EXPIRY!==expiresAt||Date.now()<expiresAt)return;
    showToast('Session expirée. Reconnexion requise.','warn');
    setTimeout(function(){if(SESSION_TOKEN===token&&SESSION_EXPIRY===expiresAt&&Date.now()>=expiresAt)doLogout();},2000);
  },remaining);
}

function _createSession(){
  SESSION_TOKEN=crypto.randomUUID();
  SESSION_EXPIRY=Date.now()+SESSION_DURATION_MS;
  // Enregistrer la connexion
  if(CU){
    const nowIso=new Date().toISOString();
    // Un compte ne conserve qu'une seule session active. Une nouvelle connexion
    // ferme les anciennes sessions restées ouvertes (onglet fermé brutalement,
    // téléphone éteint ou absence d'événement de déconnexion).
    LOGIN_HISTORY.forEach(function(previous){
      if(previous.login===CU.l&&previous.actif&&!previous.hDeconnexion){
        previous.hDeconnexion=nowIso;
        previous.actif=false;
        previous.fermetureAuto='Remplacée par une nouvelle connexion';
      }
    });
    const ua=String(navigator.userAgent||'');
    const support=/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)?'Tablette':/iPhone|Android.*Mobile|Mobile/i.test(ua)?'Smartphone':'Ordinateur';
    const navigateur=/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/CriOS|Chrome\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'Navigateur';
    const entry={
      id:SESSION_TOKEN,
      login:CU.l,
      prenom:CU.prenom,
      nom:CU.nom,
      caserneId:CURRENT_CASERNE_ID||CU.caserneId||(GLOBAL_ROLE?'EMAJ':''),
      caserne:CC()?.nom||(GLOBAL_ROLE?'État-Major':'Global'),
      hConnexion:nowIso,
      hDeconnexion:null,
      actif:true,
      lastSeenAt:nowIso,
      support:support,
      navigateur:navigateur,
      appVersion:APP_VERSION,
      deviceId:agaiDeviceId()
    };
    LOGIN_HISTORY.unshift(entry);
    _loginPresenceLastPush=Date.now();
    pruneLoginHistoryToRecentLimit(true);
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    saveData(true);
  }
  _persistSessionState({backgroundAt:0});
  _armSessionTimers();
}

function _clearSession(){
  if(typeof _agaiStopSessionRestoreRetry==='function')_agaiStopSessionRestoreRetry();
  SESSION_TOKEN=null;SESSION_EXPIRY=null;
  if(_sessionTimer){clearTimeout(_sessionTimer);_sessionTimer=null;}
  if(_sessionWarnTimer){clearTimeout(_sessionWarnTimer);_sessionWarnTimer=null;}
  try{localStorage.removeItem(SESSION_STORAGE_KEY);}catch(e){}
}

function isSessionValid(){return SESSION_TOKEN!==null&&Date.now()<(SESSION_EXPIRY||0);}

// ── P4 : Échappement XSS ──
function escHtml(s){
  return String(s??'')
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

function passwordPolicyError(password){
  if(String(password||'').length<12)return 'Le mot de passe doit contenir au moins 12 caractères.';
  if(!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password))return 'Ajoutez au moins une minuscule, une majuscule et un chiffre.';
  return '';
}

// ── Migration P1 : hacher les MDP en clair au premier chargement ──
// Appelé après loadData(), ne bloque pas l'interface
async function _migratePasswords(){
  let changed=false;
  // Comptes globaux
  for(const acc of GLOBAL_ACCOUNTS){
    if(acc.p&&!_isHashed(acc.p)){acc.p=await hashPassword(acc.p);changed=true;}
  }
  // Agents de toutes les casernes
  for(const cid of Object.keys(CASERNE_DATA)){
    for(const u of (CASERNE_DATA[cid].users||[])){
      if(u.p&&!_isHashed(u.p)){u.p=await hashPassword(u.p);changed=true;}
    }
  }
  if(changed){saveData();}
}
