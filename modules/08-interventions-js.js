// === MODULE: interventions.js ===
// ────────────────── INTERVENTIONS ──────────────────
function rIPostUpdate(){rStatsHeader();}
function sf(f,btn){flt=f;document.querySelectorAll('#tab-interv .fb').forEach(b=>b.classList.remove('active'));btn.classList.add('active');rI();}
const OPERATIONAL_STATUS_VALUES=['en-attente','selectionne','en-cours','terminee','annulee','avis-passage'];
function agaiStableStatusHash(value){
  let hash=2166136261,text=String(value||'');
  for(let index=0;index<text.length;index++){hash^=text.charCodeAt(index);hash=Math.imul(hash,16777619);}
  return (hash>>>0).toString(36);
}
function ensureOperationalStatusMetadata(iv){
  if(!iv||!OPERATIONAL_STATUS_VALUES.includes(iv.s))return false;
  const timeline=Array.isArray(iv.tl)?iv.tl:[];
  const operational=timeline.filter(function(entry){return entry&&OPERATIONAL_STATUS_VALUES.includes(entry.s);});
  const last=operational.length?operational[operational.length-1]:null;
  const entryRevision=operational.reduce(function(max,entry){return Math.max(max,Number(entry.statusRevision)||0);},0);
  const revision=Math.max(1,Number(iv._statusRevision)||0,entryRevision,operational.length);
  const stableSignature=[iv.id||'',iv.s,last&&last.s||'',last&&last.h||'',last&&last.who||'',revision].join('|');
  const changeId=String(iv._statusChangeId||last&&last.statusChangeId||('legacy-'+agaiStableStatusHash(stableSignature)+'-'+revision));
  const updatedAt=Math.max(Number(iv._statusUpdatedAt)||0,interventionStampMillis(last&&last.h||''));
  let changed=false;
  if(Number(iv._statusRevision)!==revision){iv._statusRevision=revision;changed=true;}
  if(iv._statusChangeId!==changeId){iv._statusChangeId=changeId;changed=true;}
  if(updatedAt&&Number(iv._statusUpdatedAt)!==updatedAt){iv._statusUpdatedAt=updatedAt;changed=true;}
  if(last){
    if(Number(last.statusRevision)!==revision){last.statusRevision=revision;changed=true;}
    if(last.statusChangeId!==changeId){last.statusChangeId=changeId;changed=true;}
  }
  return changed;
}
function agaiMigrateOperationalStatusMetadata(){
  let migrated=0;
  Object.keys(CASERNE_DATA||{}).forEach(function(caserneId){
    if(caserneId.startsWith('_'))return;
    const data=CASERNE_DATA[caserneId]||{};
    [].concat(data.ivs||[],data.pilpIvs||[]).forEach(function(iv){if(ensureOperationalStatusMetadata(iv))migrated++;});
  });
  window._agaiLegacyStatusMetadataCount=migrated;
  return migrated;
}
function pushTL(iv,s,who,note,timelineStamp){
  if(!iv.tl)iv.tl=[];
  const operationalStatuses=OPERATIONAL_STATUS_VALUES;
  const previous=[...iv.tl].reverse().find(function(item){return item&&operationalStatuses.includes(item.s);});
  const entry=mkTL(s,timelineStamp||getH(N()),who);
  entry.from=previous&&previous.s||null;
  entry.appVersion=APP_VERSION;
  entry.deviceId=agaiDeviceId();
  if(note)entry.note=note;
  if(operationalStatuses.includes(s)){
    const knownRevision=Math.max(Number(iv._statusRevision)||0,iv.tl.filter(function(item){return item&&operationalStatuses.includes(item.s);}).length);
    iv._statusRevision=knownRevision+1;
    iv._statusUpdatedAt=Date.now();
    iv._statusChangeId=agaiDeviceId()+'-'+iv._statusUpdatedAt+'-'+iv._statusRevision;
    entry.statusRevision=iv._statusRevision;
    entry.statusChangeId=iv._statusChangeId;
  }
  iv.tl.push(entry);
}
const _operationalActionLocks={};
function operationalActionLockKey(iv,action){return String(iv&&iv.id||'')+'::'+String(action||'status');}
function operationalActionInProgress(iv,action){
  const key=operationalActionLockKey(iv,action),started=Number(_operationalActionLocks[key])||0;
  if(started&&Date.now()-started<8000)return true;
  if(started)delete _operationalActionLocks[key];
  return false;
}
function beginOperationalAction(iv,action,expectedStatuses){
  if(!iv)return false;
  if(operationalActionInProgress(iv,action)){showToast('Cette action est déjà en cours d’enregistrement.','warn');return false;}
  if(Array.isArray(expectedStatuses)&&expectedStatuses.length&&!expectedStatuses.includes(iv.s)){
    showToast('Le statut de l’intervention a changé. La fiche va être actualisée.','warn');
    refreshOperationalInterventionViews();return false;
  }
  const key=operationalActionLockKey(iv,action);_operationalActionLocks[key]=Date.now();
  window.setTimeout(function(){delete _operationalActionLocks[key];},8000);
  return true;
}

// Les administrateurs doivent voir les corrections horaires même lorsque leur
// mode d'administration est désactivé. On contrôle donc ici le rôle du compte,
// et non l'état temporaire du bouton "pouvoir administrateur".
function hasAdministrativeAccount(){
  if(!CU)return false;
  return GLOBAL_ROLE==='superadmin'||CU.role==='superadmin'||CU.appRole==='superadmin'||CU.appRole==='administrateur_caserne'||CU._isSA===true||
    (Array.isArray(CU.rights)&&CU.rights.includes('Administration'));
}

const _pendingSdisClassificationInFlight=new Set();
function canClassifyPendingInterventionSdis(iv){
  return !!(iv&&iv.s==='en-attente'&&!iv._isRenfort&&!iv._isPilip
    &&!iv._lienPilp&&!iv._pilpId&&isAdminModeActive());
}
function showPendingSdisClassification(ivId){
  const iv=interventionById(ivId);
  if(!canClassifyPendingInterventionSdis(iv))return;
  const target=!iv._sdis;
  document.getElementById('mt').textContent='Modifier SDIS / non SDIS';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  document.getElementById('mb').innerHTML=`<div style="font-size:13px;line-height:1.5;">
    <p>Cette intervention est actuellement <strong>${iv._sdis?'SDIS':'non SDIS'}</strong>.</p>
    <p>La passer en <strong>${target?'SDIS':'non SDIS'}</strong> conserve la même fiche, son numéro, sa date et son historique. La correction et votre nom seront tracés.</p>
    <div class="brow" style="margin-top:14px;">
      <button class="btn sm" id="pending-sdis-classification-send" style="background:#1D4ED8;color:#fff;border-color:#1D4ED8;" onclick="confirmPendingSdisClassification('${iv.id}',${target})">Confirmer : ${target?'SDIS':'non SDIS'}</button>
      <button class="btn sm" onclick="oM('${iv.id}')">Annuler</button>
    </div></div>`;
  document.getElementById('mo').style.display='flex';
}
async function confirmPendingSdisClassification(ivId,target){
  if(_pendingSdisClassificationInFlight.has(ivId))return;
  const iv=interventionById(ivId);
  if(!canClassifyPendingInterventionSdis(iv)||typeof target!=='boolean'||!!iv._sdis===target){
    showToast('Cette intervention ne peut plus être modifiée. Actualisez la fiche.','warn');return;
  }
  if(typeof USE_RECORDS==='undefined'||!USE_RECORDS||!_agaiAuthAccessToken()||navigator.onLine===false){
    showToast('Connexion au serveur requise pour modifier cette intervention.','warn');return;
  }
  if(typeof _rcPendingCountInScope==='function'&&_rcPendingCountInScope()>0){
    showToast('Des actions restent à synchroniser dans cette caserne. Conservez-les et réessayez après « Sync OK ».','warn');return;
  }
  const button=document.getElementById('pending-sdis-classification-send');
  if(button)button.disabled=true;
  _pendingSdisClassificationInFlight.add(ivId);
  const station=CURRENT_CASERNE_ID,login=CU.l;
  try{
    const response=await _agaiAuthFetchWithTimeout(SB_URL+'/rest/v1/rpc/agai_toggle_pending_intervention_sdis',{
      method:'POST',
      headers:{'apikey':SB_KEY,'Authorization':'Bearer '+_agaiAuthAccessToken(),'Content-Type':'application/json'},
      body:JSON.stringify({
        p_record_id:_rcId(station,'iv',ivId),p_sdis:target,
        p_action_key:aplCreationActionKey('pending-sdis-classification',ivId),
        p_expected_record_revision:Number(iv._serverRevision)||0
      })
    },15000);
    if(!response.ok){
      let code='';try{code=(await response.json()).message||'';}catch(_error){}
      const messages={
        AGAI_SDIS_CLASSIFICATION_ROLE_FORBIDDEN:'Correction réservée aux admins et superadmins.',
        AGAI_SDIS_CLASSIFICATION_SOURCE_FORBIDDEN:'Cette intervention n’est plus en attente ou n’est pas modifiable.',
        AGAI_SDIS_CLASSIFICATION_STALE_SOURCE:'La fiche a changé. Actualisez-la avant de réessayer.',
        AGAI_SDIS_CLASSIFICATION_ALREADY_SET:'Cette catégorie est déjà enregistrée. Actualisez la fiche.'
      };
      throw new Error(messages[code]||(response.status===404?'Correction indisponible sur le serveur.':'Correction non enregistrée (HTTP '+response.status+').'));
    }
    const result=await response.json();
    if(!result||result.ok!==true||result.recordId!==_rcId(station,'iv',ivId)||result.sdis!==target)
      throw new Error('Réponse serveur incomplète. Actualisez avant de réessayer.');
    clearAplCreationActionKey('pending-sdis-classification',ivId);
    if(CURRENT_CASERNE_ID!==station||!CU||CU.l!==login){
      showToast('Correction enregistrée, mais la session a changé. Reconnectez-vous pour la consulter.','warn');return;
    }
    const refreshed=await _rcPull(true,false,true);
    const current=interventionById(ivId);
    if(!refreshed||!current||!!current._sdis!==target){
      showToast('Correction enregistrée sur le serveur. Elle apparaîtra après la prochaine synchronisation.','warn');return;
    }
    oM(ivId);
    showToast('Intervention classée '+(target?'SDIS':'non SDIS')+' sans nouveau numéro.','success');
  }catch(error){
    showToast(error&&error.message||'Correction non confirmée ; actualisez avant de réessayer.','warn');
  }finally{
    _pendingSdisClassificationInFlight.delete(ivId);
    if(button)button.disabled=false;
  }
}

const _routeConfirmationMemory=new Map();
const _routeConfirmationMemoryOnly=new Set();
let _routeOrderEditingKey='',_routeSelectionReviewKey='';
function routeConfirmationScope(iv){return isPilpIntervention(iv)?'pilp':'standard';}
function routeConfirmationOwnerKey(scope){
  if(!CU||!CU.l)return '';
  const station=CURRENT_CASERNE_ID||CU.caserneId;if(!station)return '';
  return 'agai_route_confirmation_v1:'+encodeURIComponent(station)+':'+encodeURIComponent(CU.l)+':'+scope;
}
function routeConfirmationSelection(scope){
  if(!CU)return [];
  const source=scope==='pilp'?(PILP_IVS||[]):(IVS||[]);
  return source.filter(function(iv){return iv&&iv.id&&iv.s==='selectionne'&&iv.agr===CU.l&&(scope==='pilp'||!iv._isPilip);});
}
function routeConfirmationTicket(iv){
  const selections=(iv.tl||[]).filter(function(entry){return entry&&entry.s==='selectionne';});
  const last=selections[selections.length-1];
  return JSON.stringify([selections.length,last&&last.h||'']);
}
function readRouteConfirmation(scope){
  const key=routeConfirmationOwnerKey(scope);if(!key)return null;
  let saved=_routeConfirmationMemoryOnly.has(key)?_routeConfirmationMemory.get(key):null;
  if(!saved)try{saved=JSON.parse(localStorage.getItem(key)||'null');}catch(error){}
  if(!saved)saved=_routeConfirmationMemory.get(key);
  if(!saved||saved.version!==1||saved.login!==CU.l||saved.caserneId!==(CURRENT_CASERNE_ID||CU.caserneId)||saved.scope!==scope||!saved.entries||typeof saved.entries!=='object'||Array.isArray(saved.entries))return null;
  _routeConfirmationMemory.set(key,saved);return saved;
}
function reconcileRouteConfirmation(){
  if(!CU)return;
  ['standard','pilp'].forEach(function(scope){
    const selected=routeConfirmationSelection(scope),saved=readRouteConfirmation(scope);
    // Une suppression ne change pas les tickets restants. Un ajout ou une
    // nouvelle sélection du même appel impose de revoir toute la sélection.
    const confirmed=!!saved&&selected.every(function(iv){return saved.entries[iv.id]===routeConfirmationTicket(iv);});
    selected.forEach(function(iv){if(confirmed)parcConfirmed.add(iv.id);else parcConfirmed.delete(iv.id);});
  });
}
function rememberRouteConfirmation(selected){
  if(!CU||!isSessionValid())return null;
  const approved=new Set((selected||[]).filter(function(iv){return iv&&iv.agr===CU.l&&iv.s==='selectionne';}).map(function(iv){return iv.id;}));
  let written=false,durable=true;
  ['standard','pilp'].forEach(function(scope){
    const current=routeConfirmationSelection(scope);
    if(!current.length||!current.every(function(iv){return approved.has(iv.id);}))return;
    const entries={};current.forEach(function(iv){entries[iv.id]=routeConfirmationTicket(iv);});
    const record={version:1,login:CU.l,caserneId:CURRENT_CASERNE_ID||CU.caserneId,scope:scope,entries:entries};
    const key=routeConfirmationOwnerKey(scope);
    _routeConfirmationMemory.set(key,record);written=true;
    try{localStorage.setItem(key,JSON.stringify(record));_routeConfirmationMemoryOnly.delete(key);}catch(error){durable=false;_routeConfirmationMemoryOnly.add(key);}
  });
  if(!written)return null;
  reconcileRouteConfirmation();return durable;
}
function routeOrderIsEditing(scope){
  const key=routeConfirmationOwnerKey(scope);return !!key&&_routeOrderEditingKey===key;
}

function routeSelectionReviewIsOpen(scope){
  const key=routeConfirmationOwnerKey(scope);
  return !!key&&(_routeSelectionReviewKey===key||routeOrderIsEditing(scope));
}
function openRouteSelectionReview(scope){
  if(!CU||!isSessionValid()||(scope==='pilp'&&!canOperatePilp()))return;
  _routeSelectionReviewKey=routeConfirmationOwnerKey(scope);
  if(scope==='pilp')rPilp();else rI();
  requestAnimationFrame(function(){
    const panel=document.getElementById(scope==='pilp'?'pilp-pap':'pap');
    if(panel)panel.scrollIntoView({behavior:'smooth',block:'start'});
  });
}
function continueRouteSelection(scope){
  _routeSelectionReviewKey='';_routeOrderEditingKey='';
  if(scope==='pilp')rPilp();else rI();
  const filters=document.getElementById(scope==='pilp'?'pilp-filter-row':'intervention-filter-row');
  if(filters)filters.scrollIntoView({behavior:'smooth',block:'start'});
}
function renderRouteSelectionControls(scope,selected){
  const zone=document.getElementById(scope==='pilp'?'pilp-route-selection-zone':'route-selection-zone');
  if(!zone)return;
  const allowed=!!CU&&(scope==='pilp'?canOperatePilp():(isAgres()||hasRight('Interventions')||isAdminModeActive()));
  zone.style.display=allowed?'block':'none';if(!allowed){zone.innerHTML='';return;}
  const count=(selected||[]).length,reviewing=routeSelectionReviewIsOpen(scope);
  zone.innerHTML='<div style="padding:10px 12px;margin:8px 0;border:1px solid var(--sel);border-radius:10px;background:#fff;font-size:12px;">'
    +'<strong>'+count+' intervention(s) à confirmer.</strong> '
    +(reviewing?'Vérifiez l’ordre avant de confirmer.':'Cochez toutes vos interventions, puis organisez la tournée.')
    +'<button type="button" class="btn sel-btn sm" style="margin-top:8px;width:100%;" '+(count?'':'disabled ')+'onclick="'+(reviewing?'continueRouteSelection':'openRouteSelectionReview')+'(\''+scope+'\')">'+(reviewing?'← Ajouter d’autres interventions':'Organiser et confirmer la tournée')+'</button>'
    +'</div>';
}

function interventionRouteSelectionKey(iv,index){
  if(iv&&Number.isFinite(Number(iv._routeSelectedAt)))return Number(iv._routeSelectedAt);
  const entries=(iv&&iv.tl||[]).filter(function(entry){return entry&&entry.s==='selectionne';});
  const last=entries[entries.length-1];
  const parsed=last&&Date.parse(String(last.h||'').replace('_','T'));
  return Number.isFinite(parsed)?parsed:(Number.MAX_SAFE_INTEGER-100000+(index||0));
}

function normalizeInterventionRoute(login,preferredBatch){
  if(!login)return [];
  const active=[].concat(IVS||[],PILP_IVS||[]).filter(function(iv){
    return iv&&iv.agr===login&&['selectionne','en-cours'].includes(iv.s);
  });
  if(!active.length)return [];
  const batch=preferredBatch||active.map(function(iv){return iv._routeBatchId;}).find(Boolean)||('ROUTE_'+String(Date.now())+'_'+login);
  const ordered=active.map(function(iv,index){return {iv:iv,index:index};}).sort(function(a,b){
    const ao=Number(a.iv._routeOrder),bo=Number(b.iv._routeOrder);
    const av=Number.isFinite(ao)&&ao>0?ao:Number.MAX_SAFE_INTEGER;
    const bv=Number.isFinite(bo)&&bo>0?bo:Number.MAX_SAFE_INTEGER;
    if(av!==bv)return av-bv;
    const at=interventionRouteSelectionKey(a.iv,a.index),bt=interventionRouteSelectionKey(b.iv,b.index);
    if(at!==bt)return at-bt;
    return String(a.iv.id||'').localeCompare(String(b.iv.id||''));
  }).map(function(item){return item.iv;});
  ordered.forEach(function(iv,index){iv._routeBatchId=batch;iv._routeOrder=index+1;});
  return ordered;
}

function assignInterventionRoute(iv,login){
  if(!iv||!login)return;
  const allInterventions=[].concat(IVS||[],PILP_IVS||[]);
  const active=allInterventions.filter(function(x){
    return x.id!==iv.id&&x.agr===login&&['selectionne','en-cours'].includes(x.s);
  });
  let batch=active.map(function(x){return x._routeBatchId;}).find(Boolean);
  if(!batch)batch='ROUTE_'+String(Date.now())+'_'+login;
  const maxOrder=active.reduce(function(max,x){return Math.max(max,Number(x._routeOrder)||0);},0);
  if(iv._routeBatchId!==batch||!(Number(iv._routeOrder)>0))iv._routeOrder=maxOrder+1;
  iv._routeBatchId=batch;
  if(!iv._routeSelectedAt)iv._routeSelectedAt=Date.now();
  normalizeInterventionRoute(login,batch);
}

function interventionRouteChefName(iv){
  const login=iv&&iv.agr||'';
  const user=USERS.find(function(item){return item.l===login;});
  return user?fullName(user):(login||'Chef non renseign\u00e9');
}

function interventionRouteBadgeHTML(iv){
  if(!iv||!['selectionne','en-cours'].includes(iv.s))return '';
  const order=Number(iv._routeOrder)||0;
  if(!order||!iv.agr)return '';
  const chef=interventionRouteChefName(iv);
  const label='Tourn\u00e9e '+order+' \u00b7 '+chef;
  const canEdit=iv.s==='selectionne'&&CU&&iv.agr===CU.l;
  if(canEdit){
    return `<button type="button" class="bdg route-order-badge" title="Modifier l'ordre de cette tourn\u00e9e" onclick="event.stopPropagation();editInterventionRoute('${escHtml(iv.agr)}','${escHtml(iv._routeBatchId||'')}')"><span class="route-order-number">&#x270F;&#xFE0F; n\u00b0${order}</span><span class="route-order-chef">${escHtml(chef)}</span></button>`;
  }
  return `<span class="bdg route-order-badge" title="${escHtml(label)}"><span class="route-order-number">n\u00b0${order}</span><span class="route-order-chef">${escHtml(chef)}</span></span>`;
}

function editInterventionRoute(chefLogin,batchId){
  if(!CU||chefLogin!==CU.l){showToast('Seul le chef d\u2019agr\u00e8s concern\u00e9 peut modifier cette tourn\u00e9e.','warn');return;}
  const route=[].concat(IVS||[],PILP_IVS||[]).filter(function(iv){
    return iv.s==='selectionne'&&iv.agr===chefLogin;
  });
  if(!route.length){showToast('Aucune intervention s\u00e9lectionn\u00e9e \u00e0 r\u00e9organiser.','info');return;}
  normalizeInterventionRoute(chefLogin,batchId||route.map(function(iv){return iv._routeBatchId;}).find(Boolean));
  const scope=route.every(function(iv){return isPilpIntervention(iv);})?'pilp':'standard';
  _routeOrderEditingKey=routeConfirmationOwnerKey(scope);
  saveData(true);
  if(scope==='pilp')rPilp();else rI();
  requestAnimationFrame(function(){
    const panel=document.getElementById(scope==='pilp'?'pilp-pap':'pap');
    if(panel)panel.scrollIntoView({behavior:'smooth',block:'start'});
  });
  showToast('L’ordre est enregistré au fur et à mesure. Fermez le panneau quand vous avez terminé.','info');
}

function prepareInterventionRoute(iv){
  if(!iv)return;
  assignInterventionRoute(iv,iv.agr||CU.l);
  const login=iv.agr||CU.l;
  normalizeInterventionRoute(login,iv._routeBatchId);
}

function isFirstInterventionOfRoute(iv){
  if(!iv||!iv._routeBatchId)return true;
  const route=[].concat(IVS||[],PILP_IVS||[]).filter(function(x){return x._routeBatchId===iv._routeBatchId;});
  if(route.length<2)return true;
  const first=route.slice().sort(function(a,b){
    return (Number(a._routeOrder)||9999)-(Number(b._routeOrder)||9999);
  })[0];
  return !!first&&first.id===iv.id;
}

function interventionCrewSignature(iv,equipage1,equipage2){
  const members=[].concat(equipage1||iv&&iv._equipage1||[],equipage2||iv&&iv._equipage2||[])
    .map(function(member){return member&&member.login||'';}).filter(Boolean);
  if(iv&&iv.agr)members.push(iv.agr);
  if(iv&&iv._agr2)members.push(iv._agr2);
  return [...new Set(members)].sort().join('|');
}

function interventionIsClosureTimelineEntry(entry){
  // Les rappels enregistrés par les anciennes versions portaient à tort
  // s='terminee' dans la chronologie, sans nouvelle clôture effective.
  return !!entry&&entry.s==='terminee'&&!/^Rappel du requérant\b/i.test(String(entry.note||'').trim());
}
function interventionWasClosedOnDay(iv,day){
  if(!iv||iv.s!=='terminee')return false;
  const closure=interventionTimelineStamp(iv,'terminee',true);
  // Une ancienne fiche sans chronologie de clôture reste visible le jour de
  // l'appel ; sinon seule la dernière clôture détermine le jour affiché.
  return closure?closure.startsWith(day):String(iv.h||'').startsWith(day);
}
function interventionTimelineStamp(iv,status,latest){
  const entries=(Array.isArray(iv&&iv.tl)?iv.tl:[]).filter(function(entry){
    return entry&&entry.s===status&&(status!=='terminee'||interventionIsClosureTimelineEntry(entry))
      &&/^\d{8}/.test(String(entry.h||''));
  });
  if(!entries.length)return '';
  return String(entries[latest?entries.length-1:0].h||'');
}

function interventionCompactStampMillis(value){
  const digits=String(value||'').replace(/\D/g,'');
  if(digits.length<12)return NaN;
  return new Date(
    parseInt(digits.slice(0,4),10),
    parseInt(digits.slice(4,6),10)-1,
    parseInt(digits.slice(6,8),10),
    parseInt(digits.slice(8,10),10),
    parseInt(digits.slice(10,12),10)
  ).getTime();
}

function isFollowingInterventionInSeries(iv){
  if(!iv)return false;
  if(iv._startLockedByChain===true||iv._chainedFromInterventionId)return true;
  const signature=interventionCrewSignature(iv);
  const startStamp=interventionTimelineStamp(iv,'en-cours',false);
  const startMillis=interventionCompactStampMillis(startStamp);
  if(!signature||!Number.isFinite(startMillis)||!iv._hDebut)return false;
  return [].concat(IVS||[],PILP_IVS||[]).some(function(previous){
    if(!previous||previous.id===iv.id||previous.s!=='terminee')return false;
    if(interventionCrewSignature(previous)!==signature)return false;
    if(!previous._hFin||previous._hFin!==iv._hDebut)return false;
    const endMillis=interventionCompactStampMillis(interventionTimelineStamp(previous,'terminee',true));
    const delay=startMillis-endMillis;
    return Number.isFinite(endMillis)&&delay>=0&&delay<=OPERATIONAL_START_GRACE_MINUTES*60*1000;
  });
}

function interventionChainBoundaryDay(iv,isEnd){
  const explicit=String(iv&&(isEnd?iv._dateFin:iv._dateDebut)||'').replace(/\D/g,'');
  if(explicit.length===8)return explicit;
  const stamp=interventionTimelineStamp(iv,isEnd?'terminee':'en-cours',isEnd);
  const digits=String(stamp||'').replace(/\D/g,'');
  // Sans date opérationnelle vérifiable, ne pas déduire un enchaînement
  // de la seule égalité des heures ou du numéro de l'intervention.
  return digits.length>=12?digits.slice(0,8):'';
}

function interventionChainedTimeNeighbors(iv){
  if(!iv||!iv._hDebut||!iv._hFin)return null;
  const startDay=interventionChainBoundaryDay(iv,false);
  const endDay=interventionChainBoundaryDay(iv,true);
  const signature=interventionCrewSignature(iv);
  if(!startDay||!endDay||!signature)return null;
  const all=[].concat(IVS||[],PILP_IVS||[]).filter(function(item){
    return item&&item.id!==iv.id&&item.s==='terminee'
      &&interventionCrewSignature(item)===signature;
  });
  const number=parseInt(iv._numCaserne,10)||0;
  const previous=all.find(function(item){
    if(number&&parseInt(item._numCaserne,10)!==number-1)return false;
    return item._hFin===iv._hDebut&&interventionChainBoundaryDay(item,true)===startDay;
  });
  const next=all.find(function(item){
    if(number&&parseInt(item._numCaserne,10)!==number+1)return false;
    return item._hDebut===iv._hFin&&interventionChainBoundaryDay(item,false)===endDay;
  });
  return previous&&next?{previous:previous,next:next}:null;
}

function isInterventionTimeLockedByNeighbors(iv){
  return !!interventionChainedTimeNeighbors(iv);
}

function canEditInterventionStart(iv){
  if(!iv||!CU)return false;
  // Une intervention exactement bornée par la fin de la précédente et le
  // départ de la suivante reste immuable, y compris en mode administrateur.
  if(isInterventionTimeLockedByNeighbors(iv))return false;
  if(typeof isAdminModeActive==='function'&&isAdminModeActive())return true;
  if(isFollowingInterventionInSeries(iv))return false;
  const own=isInterventionReportChef(iv,CU.l);
  return own&&!iv._crValide&&isFirstInterventionOfRoute(iv);
}

function interventionAddressLabel(iv){
  return [iv&&iv.addr,iv&&iv.com].filter(Boolean).join(', ');
}

function isInterventionReportChef(iv,login){
  if(!iv||!login)return false;
  if(iv.agr===login||iv._agr2===login)return true;
  const crews=[iv._equipage1,iv._equipage2];
  interventionInternalReinforcements(iv).forEach(function(renfort){crews.push(renfort.equipage||[]);});
  return crews.some(function(equipage){
    return Array.isArray(equipage)&&equipage.some(function(member){
      if(!member||member.login!==login)return false;
      const role=String(member.role||'').toLowerCase();
      return role==='ca'||role.includes('chef d')&&role.includes('agr');
    });
  });
}

function canCurrentUserCloseIntervention(iv){
  if(!iv||!CU||iv.s!=='en-cours')return false;
  return canCurrentUserManageOperationalOptions(iv);
}

function canCurrentUserManageOperationalOptions(iv){
  if(!iv||!CU)return false;
  // Les pouvoirs administrateur activés conservent leur rôle de secours.
  if(isAdminModeActive())return true;
  const assigned=iv.agr===CU.l||iv._agr2===CU.l;
  if(!assigned)return false;
  // Une affectation ancienne ou erronée ne transforme jamais un équipier en
  // chef d'agrès. En PILP, le tireur affecté est l'acteur opérationnel.
  return isPilpIntervention(iv)?isTireurPILP():isAgres();
}
function requireCurrentUserOperationalManager(iv,actionLabel){
  if(canCurrentUserManageOperationalOptions(iv))return true;
  showToast((actionLabel||'Cette action')+' est réservée au chef d’agrès affecté à cette intervention.','warn');
  return false;
}

function interventionRoleKey(role){
  const key=String(role||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z]/g,'');
  if(key==='ca'||key.startsWith('chefdagres'))return 'chefdagres';
  if(key==='cond'||key==='conductrice'||key.startsWith('conducteur'))return 'conducteur';
  if(key==='chefeq'||key.startsWith('chefdequipe'))return 'chefdequipe';
  if(key==='eq'||key==='equ'||key==='equipiere'||key.startsWith('equipier'))return 'equipier';
  return key;
}
function interventionMainReportCrew(iv){
  if(!iv)return[];
  if(iv._isSdisPersonnelRenfort===true)return (Array.isArray(iv._equipage1)?iv._equipage1:[])
    .map(function(member){return Object.assign({},member);});
  const crew=[],seen=new Set();
  const add=function(login,role){
    if(!login||seen.has(login))return;
    seen.add(login);crew.push({login:login,role:role||'Agent'});
  };
  add(iv.agr,"Chef d'agrès");
  const vehicle=iv._engin1||iv.eng||'';
  if(vehicle){
    interventionConfiguredCrewSlots(iv).forEach(function(slot){
      const member=interventionConfiguredCrewMember(iv,slot);
      if(member)add(member.login,slot.role);
    });
  }else{
    (Array.isArray(iv._equipage1)?iv._equipage1:[]).forEach(function(member){
      if(member)add(member.login,member.role);
    });
  }
  return crew;
}
function allConfiguredCrewSlotsForVehicle(vehicle,roleConfig){
  const counters={},slots=[];
  const definitions=Array.isArray(roleConfig)&&roleConfig.length?roleConfig:getEnginRoles(vehicle);
  (Array.isArray(definitions)?definitions:[]).forEach(function(definition){
    const role=definition&&definition.role||'Agent';
    const key=interventionRoleKey(role)||'agent';
    const count=Math.max(0,parseInt(definition&&definition.n,10)||0);
    for(let index=0;index<count;index++){
      counters[key]=(counters[key]||0)+1;
      slots.push({role:role,key:key,ordinal:counters[key]});
    }
  });
  const totals={};
  slots.forEach(function(slot){totals[slot.key]=(totals[slot.key]||0)+1;});
  slots.forEach(function(slot){slot.total=totals[slot.key]||1;});
  return slots;
}
function interventionInternalReinforcements(iv){
  if(!iv)return [];
  const modern=(Array.isArray(iv._renfortsInternes)?iv._renfortsInternes:[]).filter(function(item){return item&&!item.missionLiee;}).map(function(item,index){
    if(!item.id)item.id='ri-'+String(index+1)+'-'+String(item.hDebut||'').replace(/\D/g,'');
    return item;
  });
  const legacy=[];
  (Array.isArray(iv._releves)?iv._releves:[]).forEach(function(releve,index){
    if(!releve||!releve.isRenfortInterne||releve._migratedInternal)return;
    legacy.push({
      id:'legacy-ri-'+index,
      hDebut:releve.hReleve||iv._hDebut||'',
      engin:releve.enginRenfort||releve.engin||'',
      equipage:(Array.isArray(releve.nouvelEquipage)?releve.nouvelEquipage:[]).filter(function(member){return member&&member.renfortInterne;}),
      roleConfig:Array.isArray(releve.roleConfig)?releve.roleConfig:null,
      _legacyReleveIndex:index
    });
  });
  return modern.concat(legacy);
}
function linkedInternalReinforcementsHTML(iv){
  const links=(Array.isArray(iv&&iv._renfortsInternes)?iv._renfortsInternes:[]).filter(function(item){return item&&item.missionLiee;});
  if(!links.length)return '';
  const labels={'en-attente':'En attente','selectionne':'Sélectionné','en-cours':'En cours','terminee':'Terminé'};
  const rows=links.map(function(link,index){
    const mission=IVS.find(function(item){return item&&item.id===(link.ivRenfortId||link.id);});
    const status=mission&&mission.s||link.statut||'en-attente';
    const chef=mission&&mission.agr||link.chefAgres||'';
    const vehicle=mission&&(mission._engin1||mission.eng)||link.engin||'';
    return '<button class="btn sm" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;border-color:#A7F3D0;color:#065F46;margin-top:5px;text-align:left;" onclick="oM(\''+escHtml(link.ivRenfortId||link.id)+'\')"><span><strong>Renfort '+(index+1)+'</strong>'+(chef?' · '+escHtml(interventionTeammateName(chef)):'')+(vehicle?' · '+escHtml(vehicle):'')+'</span><span class="bdg" style="background:#D1FAE5;color:#047857;">'+escHtml(labels[status]||status)+'</span></button>';
  }).join('');
  return '<div class="mr"><div class="ml" style="color:#047857;">🏠 Missions de renfort interne</div><div class="mv2" style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;padding:8px 10px;">'+rows+'</div></div>';
}
function interventionReportParticipants(iv){
  if(!iv)return [];
  const participants=[],seen=new Set();
  const add=function(member,fallbackRole){
    if(!member)return;
    const login=String(member.login||'').trim();
    if(!login||seen.has(login))return;
    seen.add(login);
    participants.push(Object.assign({},member,{login:login,role:member.role||fallbackRole||'Agent'}));
  };
  interventionMainReportCrew(iv).forEach(function(member){add(member,member&&member.role);});
  (Array.isArray(iv._equipage2)?iv._equipage2:[]).forEach(function(member){add(member,member&&member.role);});
  if(iv._agr2)add({login:iv._agr2,role:"Chef d'agrès"});

  // Les anciennes relèves internes migrées ne sont que des traces techniques.
  // Leur équipage corrigé est désormais lu dans _renfortsInternes.
  (Array.isArray(iv._releves)?iv._releves:[]).filter(function(releve){
    return releve&&!releve.isRenfortInterne&&!releve._migratedInternal;
  }).forEach(function(releve){
    (Array.isArray(releve.nouvelEquipage)?releve.nouvelEquipage:[]).forEach(function(member){add(member,member&&member.role);});
  });
  interventionInternalReinforcements(iv).forEach(function(renfort){
    (Array.isArray(renfort&&renfort.equipage)?renfort.equipage:[]).forEach(function(member){add(member,member&&member.role);});
  });
  return participants;
}
function interventionSupplementaryCrewRecords(iv){
  const records=[];
  if(iv&&(iv._engin2||(Array.isArray(iv._equipage2)&&iv._equipage2.length))){
    records.push({id:'secondary',kind:'secondary',label:'Deuxième véhicule',engin:iv._engin2||'',equipage:Array.isArray(iv._equipage2)?iv._equipage2:[],roleConfig:iv._engin2RoleConfig||null,hDebut:iv._hDebut||''});
  }
  interventionInternalReinforcements(iv).forEach(function(item,index){
    records.push(Object.assign({kind:'internal',label:'Renfort interne '+(index+1)},item));
  });
  return records;
}
function interventionCrewBadgesHTML(crew,color){
  const members=Array.isArray(crew)?crew:[];
  if(!members.length)return '<span style="font-size:11px;color:#64748B;">Aucun agent renseigné.</span>';
  return members.map(function(member){
    return '<span style="display:inline-flex;align-items:center;gap:4px;background:#fff;border:1px solid '+color+';border-radius:7px;padding:3px 7px;font-size:11px;">'
      +'<span style="font-weight:700;color:#1D4ED8;">'+escHtml(member.role||'Agent')+'</span> '+escHtml(interventionTeammateName(member.login))+'</span>';
  }).join('');
}
function interventionSupplementaryCrewOptions(iv,recordId,currentLogin){
  const occupied=new Set();
  interventionMainReportCrew(iv).forEach(function(member){if(member&&member.login)occupied.add(member.login);});
  interventionSupplementaryCrewRecords(iv).forEach(function(record){
    if(record.id===recordId)return;
    (record.equipage||[]).forEach(function(member){if(member&&member.login)occupied.add(member.login);});
  });
  (Array.isArray(iv&&iv._releves)?iv._releves:[]).filter(function(releve){return releve&&releve.isRenfort&&!releve.isRenfortInterne;}).forEach(function(releve){
    (releve.nouvelEquipage||[]).forEach(function(member){if(member&&member.login)occupied.add(member.login);});
  });
  if(currentLogin)occupied.delete(currentLogin);
  const candidates=(USERS||[]).filter(function(user){return user&&user.l&&(user.l===currentLogin||!occupied.has(user.l));}).slice().sort(function(a,b){return fullName(a).localeCompare(fullName(b),'fr');});
  let html='<option value="">— Aucun agent —</option>';
  html+=candidates.map(function(user){return '<option value="'+escHtml(user.l)+'"'+(user.l===currentLogin?' selected':'')+'>'+escHtml(fullName(user))+'</option>';}).join('');
  if(currentLogin&&!candidates.some(function(user){return user.l===currentLogin;}))html+='<option value="'+escHtml(currentLogin)+'" selected>'+escHtml(interventionTeammateName(currentLogin))+'</option>';
  return html;
}
function supplementaryCrewDomKey(recordId){return String(recordId||'crew').replace(/[^a-zA-Z0-9_-]/g,'-');}
function interventionSupplementaryCrewFieldsHTML(iv,record,vehicle){
  const key=supplementaryCrewDomKey(record.id);
  const slots=allConfiguredCrewSlotsForVehicle(vehicle,record.roleConfig);
  const currentCrew=Array.isArray(record.equipage)?record.equipage:[];
  const used=new Set();
  return slots.map(function(slot){
    const matches=currentCrew.filter(function(member){return member&&interventionRoleKey(member.role)===slot.key&&!used.has(member.login);});
    let current=matches[slot.ordinal-1]||matches[0]||null;
    if(!current)current=currentCrew.find(function(member){return member&&!used.has(member.login);})||null;
    if(current)used.add(current.login);
    const label=slot.role+(slot.total>1?' '+slot.ordinal:'');
    return '<div class="fg" style="margin:0;"><div class="fgl" style="font-size:11px;">'+escHtml(label)+'</div><select class="fi" data-supplementary-slot="1" data-record-id="'+escHtml(record.id)+'" data-role-label="'+escHtml(slot.role)+'" data-role-key="'+escHtml(slot.key)+'" data-role-ordinal="'+slot.ordinal+'" id="cr-supp-'+key+'-'+slot.key+'-'+slot.ordinal+'">'+interventionSupplementaryCrewOptions(iv,record.id,current&&current.login||'')+'</select></div>';
  }).join('');
}
function interventionSupplementaryVehicleOptions(iv,record){
  const current=record&&record.engin||'';
  const vehicles=[current].concat(ASTR_CONFIG&&Array.isArray(ASTR_CONFIG.engins)?ASTR_CONFIG.engins:[]).filter(Boolean);
  const unique=[];
  vehicles.forEach(function(vehicle){if(!unique.some(function(existing){return nm(existing)===nm(vehicle);}))unique.push(vehicle);});
  return sortVehicleNames(unique).map(function(vehicle){return '<option value="'+escHtml(vehicle)+'"'+(nm(vehicle)===nm(current)?' selected':'')+'>'+escHtml(vehicle)+'</option>';}).join('');
}
function interventionSupplementaryCrewsEditorHTML(iv){
  if(!iv||!CU)return '';
  const records=interventionSupplementaryCrewRecords(iv);
  if(!records.length)return '';
  const canManage=isInterventionReportChef(iv,CU.l)||hasAdministrativeAccount();
  return records.map(function(record,index){
    const key=supplementaryCrewDomKey(record.id);
    const title=record.kind==='internal'?'🏠 '+record.label:'🚒 '+record.label;
    const summary='<div style="display:flex;flex-wrap:wrap;gap:5px;margin:6px 0 9px;">'+interventionCrewBadgesHTML(record.equipage,'#A7F3D0')+'</div>';
    if(!canManage)return '<div style="background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;padding:10px 12px;margin-bottom:10px;"><div style="font-size:12px;font-weight:700;color:#0F766E;">'+title+' · '+escHtml(record.engin||'Véhicule non renseigné')+'</div>'+summary+'</div>';
    const fields=interventionSupplementaryCrewFieldsHTML(iv,record,record.engin||'');
    return '<div style="background:#F0FDFA;border:1px solid #5EEAD4;border-radius:10px;padding:10px 12px;margin-bottom:10px;">'
      +'<div style="font-size:12px;font-weight:700;color:#0F766E;margin-bottom:7px;">'+title+'</div>'+summary
      +'<div class="fg" style="margin:0 0 9px;"><div class="fgl" style="font-size:11px;">Corriger le véhicule</div><select class="fi" id="cr-supp-vehicle-'+key+'" onchange="refreshSupplementaryCrewForVehicle(\''+escHtml(iv.id)+'\',\''+escHtml(record.id)+'\',this.value)">'+interventionSupplementaryVehicleOptions(iv,record)+'</select></div>'
      +'<div class="cr-teammate-grid" id="cr-supp-fields-'+key+'">'+(fields||'<div style="font-size:11px;color:#64748B;">Sélectionnez un véhicule.</div>')
      +'<button class="btn sm" style="background:#0F766E;color:#fff;white-space:nowrap;" onclick="saveSupplementaryInterventionCrew(\''+escHtml(iv.id)+'\',\''+escHtml(record.id)+'\')">💾 Enregistrer ce véhicule et son équipage</button></div></div>';
  }).join('');
}
function refreshSupplementaryCrewForVehicle(ivId,recordId,vehicle){
  const iv=IVS.find(function(item){return item.id===ivId;});if(!iv)return;
  let record=interventionSupplementaryCrewRecords(iv).find(function(item){return item.id===recordId;});
  const container=document.getElementById('cr-supp-fields-'+supplementaryCrewDomKey(recordId));
  if(!record||!container)return;
  record=Object.assign({},record,{roleConfig:null,engin:vehicle});
  container.innerHTML=interventionSupplementaryCrewFieldsHTML(iv,record,vehicle)
    +'<button class="btn sm" style="background:#0F766E;color:#fff;white-space:nowrap;" onclick="saveSupplementaryInterventionCrew(\''+escHtml(ivId)+'\',\''+escHtml(recordId)+'\')">💾 Enregistrer ce véhicule et son équipage</button>';
}
function mutableInternalReinforcement(iv,recordId){
  if(!Array.isArray(iv._renfortsInternes))iv._renfortsInternes=[];
  let target=iv._renfortsInternes.find(function(item){return item&&item.id===recordId;});
  if(target)return target;
  const legacy=interventionInternalReinforcements(iv).find(function(item){return item.id===recordId&&Number.isInteger(item._legacyReleveIndex);});
  if(!legacy)return null;
  target={id:'ri-'+Date.now(),hDebut:legacy.hDebut||iv._hDebut||'',engin:legacy.engin||'',equipage:(legacy.equipage||[]).map(function(member){return Object.assign({},member);}),roleConfig:legacy.roleConfig||null};
  iv._renfortsInternes.push(target);
  if(iv._releves&&iv._releves[legacy._legacyReleveIndex])iv._releves[legacy._legacyReleveIndex]._migratedInternal=true;
  return target;
}
function saveSupplementaryInterventionCrew(ivId,recordId){
  const iv=IVS.find(function(item){return item.id===ivId;});if(!iv||!CU)return;
  if(!isInterventionReportChef(iv,CU.l)&&!hasAdministrativeAccount()){showToast('Modification réservée au chef d’agrès ou à un administrateur.','warn');return;}
  const key=supplementaryCrewDomKey(recordId);
  const vehicleField=document.getElementById('cr-supp-vehicle-'+key);
  const vehicle=vehicleField&&vehicleField.value||'';
  if(!vehicle){showToast('Sélectionnez le véhicule de cet équipage.','warn');return;}
  const fields=Array.from(document.querySelectorAll('[data-supplementary-slot="1"][data-record-id="'+recordId+'"]'));
  const crew=fields.map(function(field){return {role:field.dataset.roleLabel||'Agent',login:field.value||''};}).filter(function(member){return member.login;});
  const logins=crew.map(function(member){return member.login;});
  if(new Set(logins).size!==logins.length){showToast('Un agent ne peut pas occuper deux places dans le même véhicule.','warn');return;}
  if(!crew.some(function(member){return interventionRoleKey(member.role)==='chefdagres';})){showToast('Renseignez le chef d’agrès de ce véhicule.','warn');return;}
  const otherVehicles=interventionVehicleNames(iv).filter(function(name){
    const current=interventionSupplementaryCrewRecords(iv).find(function(record){return record.id===recordId;});
    return !current||nm(name)!==nm(current.engin||'');
  });
  if(otherVehicles.some(function(name){return nm(name)===nm(vehicle);})){showToast('Ce véhicule est déjà engagé sur cette intervention.','warn');return;}
  const occupied=new Set();
  interventionMainReportCrew(iv).forEach(function(member){if(member&&member.login)occupied.add(member.login);});
  interventionSupplementaryCrewRecords(iv).forEach(function(record){if(record.id!==recordId)(record.equipage||[]).forEach(function(member){if(member&&member.login)occupied.add(member.login);});});
  const duplicate=logins.find(function(login){return occupied.has(login);});
  if(duplicate){showToast(interventionTeammateName(duplicate)+' est déjà affecté à un autre véhicule de cette intervention.','warn');return;}
  for(const login of logins){const conflict=findActivePersonnelConflict(login,iv.id);if(conflict){showOperationalConflict('personnel',login,conflict);return;}}
  const vehicleConflict=findActiveVehicleConflict(vehicle,iv.id);if(vehicleConflict){showOperationalConflict('vehicle',vehicle,vehicleConflict);return;}
  const scheduleConflict=findInterventionAssignmentScheduleConflict(iv,logins);
  const reportField=document.getElementById('cr-texte');if(reportField)writeCompteRenduDraft(ivId,reportField.value);
  let target;
  if(recordId==='secondary'){
    iv._engin2=vehicle;iv._equipage2=crew;iv._engin2RoleConfig=JSON.parse(JSON.stringify(getEnginRoles(vehicle)));target={kind:'secondary'};
  }else{
    target=mutableInternalReinforcement(iv,recordId);if(!target)return;
    target.engin=vehicle;target.equipage=crew;target.roleConfig=JSON.parse(JSON.stringify(getEnginRoles(vehicle)));
  }
  pushTL(iv,'modif-equipage',CU.l,(recordId==='secondary'?'Deuxième véhicule':'Renfort interne')+' corrigé : '+vehicle+' · '+crew.map(function(member){return member.role+' '+interventionTeammateName(member.login);}).join(', '));
  if(scheduleConflict)recordPersonnelScheduleAlert(iv,scheduleConflict);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);rI();rHist();showCompteRenduModal(ivId);
  if(scheduleConflict)showPersonnelScheduleConflict(scheduleConflict);else showToast('Véhicule et équipage enregistrés dans le rapport.','success');
}
function interventionMainCrewRoleMember(iv,roleKey){
  const crew=Array.isArray(iv&&iv._equipage1)?iv._equipage1:[];
  return crew.find(function(member){return member&&interventionRoleKey(member.role)===roleKey;})||null;
}
function interventionMainDriver(iv){
  return interventionMainCrewRoleMember(iv,'conducteur');
}
function interventionMainTeammate(iv){
  return interventionMainCrewRoleMember(iv,'equipier');
}
function interventionTeammateName(login){
  if(!login)return 'Aucun';
  const user=USERS.find(function(item){return item.l===login;});
  return user?fullName(user):login;
}
function interventionConfiguredCrewMember(iv,slot){
  const matches=(Array.isArray(iv&&iv._equipage1)?iv._equipage1:[]).filter(function(member){
    return member&&member.login!==iv.agr&&interventionRoleKey(member.role)===slot.key;
  });
  return matches[slot.ordinal-1]||null;
}
function interventionTeammateEditorHTMLLegacy(iv){
  if(!iv||!CU)return '';
  const current=interventionMainTeammate(iv);
  const reportCrew=interventionMainReportCrew(iv);
  const canManage=isInterventionReportChef(iv,CU.l)||hasAdministrativeAccount();
  const currentLogin=current&&current.login||'';
  const crewSummary=reportCrew.length?reportCrew.map(function(member){
    return '<span style="display:inline-flex;align-items:center;gap:4px;background:#fff;border:1px solid #BFDBFE;border-radius:7px;padding:3px 7px;font-size:11px;">'
      +'<span style="color:#1D4ED8;font-weight:700;">'+escHtml(member.role||'Agent')+'</span> '
      +escHtml(interventionTeammateName(member.login))+'</span>';
  }).join(''):'<span style="font-size:12px;color:#64748B;">Aucun agent renseigné.</span>';
  const crewHeader='<div style="font-size:12px;font-weight:700;color:#1D4ED8;margin-bottom:7px;">🚒 Équipage repris dans le rapport</div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:'+(canManage?'10':'0')+'px;">'+crewSummary+'</div>';
  if(!canManage){
    return '<div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:10px 12px;margin-bottom:10px;">'
      +crewHeader+'</div>';
  }
  const occupied=new Set();
  [iv._equipage1,iv._equipage2].forEach(function(crew){
    (Array.isArray(crew)?crew:[]).forEach(function(member){
      if(member&&member.login&&member.login!==currentLogin)occupied.add(member.login);
    });
  });
  if(iv.agr)occupied.add(iv.agr);
  if(iv._agr2)occupied.add(iv._agr2);
  const candidates=USERS.filter(function(user){return user&&user.l&&!occupied.has(user.l);}).slice().sort(function(a,b){
    return fullName(a).localeCompare(fullName(b),'fr');
  });
  if(currentLogin&&!candidates.some(function(user){return user.l===currentLogin;})){
    const currentUser=USERS.find(function(user){return user.l===currentLogin;});
    if(currentUser)candidates.unshift(currentUser);
  }
  let options='<option value="">\u2014 Aucun équipier supplémentaire \u2014</option>';
  options+=candidates.map(function(user){
    return '<option value="'+escHtml(user.l)+'"'+(user.l===currentLogin?' selected':'')+'>'+escHtml(fullName(user))+'</option>';
  }).join('');
  if(currentLogin&&!USERS.some(function(user){return user.l===currentLogin;})){
    options+='<option value="'+escHtml(currentLogin)+'" selected>'+escHtml(currentLogin)+'</option>';
  }
  return '<div style="background:#EFF6FF;border:1px solid #93C5FD;border-radius:10px;padding:10px 12px;margin-bottom:10px;">'
    +crewHeader
    +'<div class="cr-teammate-grid">'
    +'<div class="fg" style="margin:0;"><div class="fgl" style="font-size:11px;">Ajouter ou corriger un équipier</div><select class="fi" id="cr-equipier" style="min-width:0;">'+options+'</select></div>'
    +'<button class="btn sm" style="background:#2563EB;color:#fff;white-space:nowrap;" onclick="saveInterventionTeammate(\''+escHtml(iv.id)+'\')">\ud83d\udcbe Enregistrer</button>'
    +'</div><div style="font-size:10px;color:#64748B;margin-top:6px;">Le conducteur affecté est repris automatiquement. Toute correction d’un équipier est ajoutée à l’historique, au rapport et aux exports.</div></div>';
}
function saveInterventionTeammateLegacy(ivId){
  const iv=IVS.find(function(item){return item.id===ivId;});if(!iv||!CU)return;
  if(!isInterventionReportChef(iv,CU.l)&&!hasAdministrativeAccount()){
    showToast('Modification r\u00e9serv\u00e9e au chef d\u2019agr\u00e8s de l\u2019intervention ou \u00e0 un administrateur.','warn');return;
  }
  const field=document.getElementById('cr-equipier');if(!field)return;
  const before=interventionMainTeammate(iv);
  const beforeLogin=before&&before.login||'';
  const afterLogin=field.value||'';
  if(beforeLogin===afterLogin){showToast('L\u2019\u00e9quipier est d\u00e9j\u00e0 enregistr\u00e9.','info');return;}
  const duplicate=[iv._equipage1,iv._equipage2].some(function(crew){
    return (Array.isArray(crew)?crew:[]).some(function(member){
      return member&&member.login===afterLogin&&interventionRoleKey(member.role)!=='equipier';
    });
  });
  if(afterLogin&&duplicate){showToast('Cet agent est d\u00e9j\u00e0 enregistr\u00e9 avec une autre fonction dans l\u2019\u00e9quipage.','warn');return;}
  const scheduleConflict=findInterventionAssignmentScheduleConflict(iv,[afterLogin]);
  const reportField=document.getElementById('cr-texte');
  if(reportField)writeCompteRenduDraft(ivId,reportField.value);
  const crew=(Array.isArray(iv._equipage1)?iv._equipage1:[]).filter(function(member){
    return !member||interventionRoleKey(member.role)!=='equipier';
  });
  if(afterLogin)crew.push({role:'\u00c9quipier',login:afterLogin});
  iv._equipage1=crew;
  if(!Array.isArray(iv._equipierModifications))iv._equipierModifications=[];
  iv._equipierModifications.push({date:getH(N()),auteur:CU.l,avant:beforeLogin||null,apres:afterLogin||null});
  let note='\u00c9quipier retir\u00e9 : '+interventionTeammateName(beforeLogin);
  if(!beforeLogin&&afterLogin)note='\u00c9quipier ajout\u00e9 : '+interventionTeammateName(afterLogin);
  else if(beforeLogin&&afterLogin)note='\u00c9quipier modifi\u00e9 : '+interventionTeammateName(beforeLogin)+' \u2192 '+interventionTeammateName(afterLogin);
  pushTL(iv,'modif-equipier',CU.l,note);
  if(scheduleConflict)recordPersonnelScheduleAlert(iv,scheduleConflict);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);rI();rHist();
  showCompteRenduModal(ivId);
  if(scheduleConflict)showPersonnelScheduleConflict(scheduleConflict);else showToast('Composition de l\u2019\u00e9quipage enregistr\u00e9e.','success');
}

function interventionCrewRoleOptions(iv,roleKey,currentLogin,emptyLabel,allowMainCrewReassignment){
  const occupied=new Set();
  [iv._equipage1,iv._equipage2].forEach(function(crew){
    (Array.isArray(crew)?crew:[]).forEach(function(member){
      if(member&&member.login&&interventionRoleKey(member.role)!==roleKey){
        const isMainCrew=Array.isArray(iv._equipage1)&&iv._equipage1.includes(member);
        if(!allowMainCrewReassignment||!isMainCrew)occupied.add(member.login);
      }
    });
  });
  interventionInternalReinforcements(iv).forEach(function(renfort){
    (renfort.equipage||[]).forEach(function(member){if(member&&member.login&&member.login!==currentLogin)occupied.add(member.login);});
  });
  if(iv.agr)occupied.add(iv.agr);
  if(iv._agr2)occupied.add(iv._agr2);
  const candidates=USERS.filter(function(user){return user&&user.l&&!occupied.has(user.l);}).slice().sort(function(a,b){
    return fullName(a).localeCompare(fullName(b),'fr');
  });
  if(currentLogin&&!candidates.some(function(user){return user.l===currentLogin;})){
    const currentUser=USERS.find(function(user){return user.l===currentLogin;});
    if(currentUser)candidates.unshift(currentUser);
  }
  let options='<option value="">\u2014 '+emptyLabel+' \u2014</option>';
  options+=candidates.map(function(user){
    return '<option value="'+escHtml(user.l)+'"'+(user.l===currentLogin?' selected':'')+'>'+escHtml(fullName(user))+'</option>';
  }).join('');
  if(currentLogin&&!USERS.some(function(user){return user.l===currentLogin;})){
    options+='<option value="'+escHtml(currentLogin)+'" selected>'+escHtml(currentLogin)+'</option>';
  }
  return options;
}
function interventionReportCrewSlotId(slot){
  if(slot.key==='conducteur'&&slot.ordinal===1)return 'cr-conducteur';
  if(slot.key==='equipier'&&slot.ordinal===1)return 'cr-equipier';
  if(slot.key==='chefdequipe'&&slot.ordinal===1)return 'cr-chef-equipe';
  return 'cr-crew-'+slot.key+'-'+slot.ordinal;
}
function interventionReportCrewFieldHTML(iv,slot,currentLogin){
  const options=interventionCrewRoleOptions(iv,slot.key,currentLogin,'Aucun agent',true);
  const label='Ajouter ou corriger '+slot.role.toLowerCase()+(slot.total>1?' '+slot.ordinal:'');
  const attrs=' data-report-crew-slot="1" data-role-key="'+escHtml(slot.key)+'" data-role-label="'+escHtml(slot.role)+'" data-role-ordinal="'+slot.ordinal+'"';
  if(slot.key==='conducteur'&&slot.ordinal===1){
    return '<div class="fg" style="margin:0;"><div class="fgl" style="font-size:11px;">Ajouter ou corriger le conducteur</div><select class="fi" id="cr-conducteur"'+attrs+' style="min-width:0;">'+options+'</select></div>';
  }
  if(slot.key==='equipier'&&slot.ordinal===1){
    return '<div class="fg" style="margin:0;"><div class="fgl" style="font-size:11px;">Ajouter ou corriger l’équipier</div><select class="fi" id="cr-equipier"'+attrs+' style="min-width:0;">'+options+'</select></div>';
  }
  return '<div class="fg" style="margin:0;"><div class="fgl" style="font-size:11px;">'+escHtml(label)+'</div><select class="fi" id="'+escHtml(interventionReportCrewSlotId(slot))+'"'+attrs+' style="min-width:0;">'+options+'</select></div>';
}
function interventionReportVehicleOptions(iv){
  const current=iv&&((iv._engin1||iv.eng))||'';
  const vehicles=[current].concat(ASTR_CONFIG&&Array.isArray(ASTR_CONFIG.engins)?ASTR_CONFIG.engins:[]).filter(Boolean);
  const unique=[];
  vehicles.forEach(function(vehicle){
    if(!unique.some(function(existing){return nm(existing)===nm(vehicle);}))unique.push(vehicle);
  });
  return sortVehicleNames(unique).map(function(vehicle){
    return '<option value="'+escHtml(vehicle)+'"'+(nm(vehicle)===nm(current)?' selected':'')+'>'+escHtml(vehicle)+'</option>';
  }).join('');
}
function interventionReportCrewFieldsHTML(iv,vehicle){
  const slots=configuredCrewSlotsForVehicle(vehicle);
  const currentCrew=(Array.isArray(iv&&iv._equipage1)?iv._equipage1:[]).filter(function(member){
    return member&&member.login&&member.login!==iv.agr;
  });
  const used=new Set();
  return slots.map(function(slot){
    const sameRole=currentCrew.filter(function(member){
      return interventionRoleKey(member.role)===slot.key&&!used.has(member.login);
    });
    let current=sameRole[slot.ordinal-1]||sameRole[0]||null;
    if(!current)current=currentCrew.find(function(member){return !used.has(member.login);})||null;
    if(current)used.add(current.login);
    return interventionReportCrewFieldHTML(iv,slot,current&&current.login||'');
  }).join('');
}
function refreshInterventionReportCrewForVehicle(ivId,vehicle){
  const iv=interventionById(ivId);
  const container=document.getElementById('cr-crew-fields');
  if(!iv||!container)return;
  const fields=interventionReportCrewFieldsHTML(iv,vehicle);
  container.innerHTML=(fields||'<div style="font-size:11px;color:#64748B;">Aucune place suppl&eacute;mentaire d&eacute;finie pour ce type d&rsquo;engin.</div>')
    +'<button class="btn sm" style="background:#2563EB;color:#fff;white-space:nowrap;" onclick="saveInterventionTeammate(\''+escHtml(iv.id)+'\')">&#128190; Enregistrer le v&eacute;hicule et l&rsquo;&eacute;quipage</button>';
  const places=getEnginNbPlaces(vehicle);
  const info=document.getElementById('cr-vehicle-place-info');
  if(info)info.textContent=places+' place'+(places>1?'s':'')+' d&eacute;finie'+(places>1?'s':'')+' pour cet engin';
}
function interventionTeammateEditorHTML(iv){
  if(!iv||!CU)return '';
  const vehicle=iv._engin1||iv.eng||'';
  const configuredSlots=interventionConfiguredCrewSlots(iv);
  const reportCrew=interventionMainReportCrew(iv);
  const canManage=isInterventionReportChef(iv,CU.l)||hasAdministrativeAccount();
  const crewSummary=reportCrew.length?reportCrew.map(function(member){
    return '<span style="display:inline-flex;align-items:center;gap:4px;background:#fff;border:1px solid #BFDBFE;border-radius:7px;padding:3px 7px;font-size:11px;">'
      +'<span style="color:#1D4ED8;font-weight:700;">'+escHtml(member.role||'Agent')+'</span> '
      +escHtml(interventionTeammateName(member.login))+'</span>';
  }).join(''):'<span style="font-size:12px;color:#64748B;">Aucun agent renseign\u00e9.</span>';
  const configuredPlaces=interventionConfiguredCrewPlaceCount(iv);
  const canReassignChief=canSuperAdminOperateForAnotherChief();
  const chiefEditor=canReassignChief
    ?'<div class="fg" style="margin:0 0 9px 0;"><div class="fgl" style="font-size:11px;">Corriger le chef d’agrès</div><select class="fi" id="cr-chief" style="min-width:0;"><option value="">— Sélectionner le chef d’agrès —</option>'+superAdminChiefOptions(iv.agr||'')+'</select></div>'
    :'';
  const vehicleInfo=vehicle?'<span style="font-size:10px;font-weight:500;color:#475569;margin-left:6px;">'+escHtml(vehicle)+' · '+configuredPlaces+' place'+(configuredPlaces>1?'s':'')+' définie'+(configuredPlaces>1?'s':'')+' au départ</span>':'';
  const crewHeader='<div style="font-size:12px;font-weight:700;color:#1D4ED8;margin-bottom:7px;">\ud83d\ude92 \u00c9quipage repris dans le rapport'+vehicleInfo+'</div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:'+(canManage?'10':'0')+'px;">'+crewSummary+'</div>';
  if(!canManage){
    return '<div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:10px;padding:10px 12px;margin-bottom:10px;">'
      +crewHeader+'</div>';
  }
  const configuredFields=interventionReportCrewFieldsHTML(iv,vehicle);
  return '<div style="background:#EFF6FF;border:1px solid #93C5FD;border-radius:10px;padding:10px 12px;margin-bottom:10px;">'
    +crewHeader
    +chiefEditor
    +'<div class="fg" style="margin:0 0 9px 0;"><div class="fgl" style="font-size:11px;">Corriger le v&eacute;hicule principal</div>'
    +'<select class="fi" id="cr-vehicle" style="min-width:0;" onchange="refreshInterventionReportCrewForVehicle(\''+escHtml(iv.id)+'\',this.value)">'+interventionReportVehicleOptions(iv)+'</select>'
    +'<div id="cr-vehicle-place-info" style="font-size:10px;color:#64748B;margin-top:3px;">'+configuredPlaces+' place'+(configuredPlaces>1?'s':'')+' d&eacute;finie'+(configuredPlaces>1?'s':'')+' pour cet engin</div></div>'
    +'<div class="cr-teammate-grid" id="cr-crew-fields">'
    +(configuredFields||'<div style="font-size:11px;color:#64748B;">Aucune place supplémentaire définie pour ce type d’engin.</div>')
    +'<button class="btn sm" style="background:#2563EB;color:#fff;white-space:nowrap;" onclick="saveInterventionTeammate(\''+escHtml(iv.id)+'\')">\ud83d\udcbe Enregistrer le v&eacute;hicule et l\u2019\u00e9quipage</button>'
    +'</div><div style="font-size:10px;color:#64748B;margin-top:6px;">Les places correspondent au type d’engin configuré par le superadmin. Toute correction est ajoutée à l’historique, au rapport et aux exports.</div></div>';
}
function saveInterventionTeammate(ivId){
  const iv=interventionById(ivId);if(!iv||!CU)return;
  if(!isInterventionReportChef(iv,CU.l)&&!hasAdministrativeAccount()){
    showToast('Modification r\u00e9serv\u00e9e au chef d\u2019agr\u00e8s de l\u2019intervention ou \u00e0 un administrateur.','warn');return;
  }
  const vehicleField=document.getElementById('cr-vehicle');
  const selectedVehicle=vehicleField?vehicleField.value||'':(iv._engin1||iv.eng||'');
  const chiefField=document.getElementById('cr-chief');
  const selectedChief=chiefField?chiefField.value||'':(iv.agr||'');
  if(chiefField){
    if(!canSuperAdminOperateForAnotherChief()){showToast('Activez les pouvoirs superadmin pour modifier le chef d’agrès.','warn');return;}
    const chiefUser=USERS.find(function(user){return user&&user.l===selectedChief;});
    if(!chiefUser||!isChefAgresByGrade(chiefUser)){showToast('Sélectionnez un chef d’agrès qualifié.','warn');return;}
  }
  const configuredFields=document.querySelectorAll?Array.from(document.querySelectorAll('[data-report-crew-slot="1"]')):[];
  if(configuredFields.length||vehicleField){saveInterventionConfiguredCrew(iv,configuredFields,selectedVehicle,selectedChief);return;}
  const driverField=document.getElementById('cr-conducteur');
  const teammateField=document.getElementById('cr-equipier');
  if(!driverField&&!teammateField)return;
  const beforeDriver=interventionMainDriver(iv);
  const beforeTeammate=interventionMainTeammate(iv);
  const beforeDriverLogin=beforeDriver&&beforeDriver.login||'';
  const beforeTeammateLogin=beforeTeammate&&beforeTeammate.login||'';
  const afterDriverLogin=driverField?driverField.value||'':beforeDriverLogin;
  const afterTeammateLogin=teammateField?teammateField.value||'':beforeTeammateLogin;
  if(beforeDriverLogin===afterDriverLogin&&beforeTeammateLogin===afterTeammateLogin){showToast('L\u2019\u00e9quipage est d\u00e9j\u00e0 enregistr\u00e9.','info');return;}
  if(afterDriverLogin&&afterDriverLogin===afterTeammateLogin){showToast('Le conducteur et l\u2019\u00e9quipier doivent \u00eatre deux agents diff\u00e9rents.','warn');return;}
  const duplicate=[iv._equipage1,iv._equipage2].some(function(crew){
    return (Array.isArray(crew)?crew:[]).some(function(member){
      const role=member&&interventionRoleKey(member.role);
      if(role==='conducteur'||role==='equipier')return false;
      return member&&(member.login===afterDriverLogin||member.login===afterTeammateLogin);
    });
  });
  const chiefs=[iv.agr,iv._agr2].filter(Boolean);
  if(duplicate||chiefs.includes(afterDriverLogin)||chiefs.includes(afterTeammateLogin)){
    showToast('Cet agent est d\u00e9j\u00e0 enregistr\u00e9 avec une autre fonction dans l\u2019\u00e9quipage.','warn');return;
  }
  const scheduleConflict=findInterventionAssignmentScheduleConflict(iv,[afterDriverLogin,afterTeammateLogin]);
  const reportField=document.getElementById('cr-texte');
  if(reportField)writeCompteRenduDraft(ivId,reportField.value);
  const crew=(Array.isArray(iv._equipage1)?iv._equipage1:[]).filter(function(member){
    const role=member&&interventionRoleKey(member.role);
    return role!=='conducteur'&&role!=='equipier';
  });
  if(afterDriverLogin)crew.push({role:'Conducteur',login:afterDriverLogin});
  if(afterTeammateLogin)crew.push({role:'\u00c9quipier',login:afterTeammateLogin});
  iv._equipage1=crew;
  if(!Array.isArray(iv._equipierModifications))iv._equipierModifications=[];
  const notes=[];
  const traceRole=function(roleLabel,roleKey,beforeLogin,afterLogin){
    if(beforeLogin===afterLogin)return;
    iv._equipierModifications.push({date:getH(N()),auteur:CU.l,role:roleKey,avant:beforeLogin||null,apres:afterLogin||null});
    if(!beforeLogin&&afterLogin)notes.push(roleLabel+' ajout\u00e9 : '+interventionTeammateName(afterLogin));
    else if(beforeLogin&&!afterLogin)notes.push(roleLabel+' retir\u00e9 : '+interventionTeammateName(beforeLogin));
    else notes.push(roleLabel+' modifi\u00e9 : '+interventionTeammateName(beforeLogin)+' \u2192 '+interventionTeammateName(afterLogin));
  };
  traceRole('Conducteur','conducteur',beforeDriverLogin,afterDriverLogin);
  traceRole('\u00c9quipier','equipier',beforeTeammateLogin,afterTeammateLogin);
  pushTL(iv,'modif-equipier',CU.l,notes.join(' \u00b7 '));
  if(scheduleConflict)recordPersonnelScheduleAlert(iv,scheduleConflict);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  markOperationalInterventionDirty(iv);
  saveData(true);refreshOperationalInterventionViews();rHist();
  showCompteRenduModal(ivId);
  if(scheduleConflict)showPersonnelScheduleConflict(scheduleConflict);else showToast('Composition de l\u2019\u00e9quipage enregistr\u00e9e.','success');
}

function saveInterventionConfiguredCrew(iv,fields,selectedVehicle,selectedChief){
  const beforeVehicle=iv._engin1||iv.eng||'';
  const afterVehicle=selectedVehicle||beforeVehicle;
  const vehicleChanged=nm(beforeVehicle)!==nm(afterVehicle);
  const beforeChief=iv.agr||'';
  const afterChief=selectedChief||beforeChief;
  const chiefChanged=beforeChief!==afterChief;
  if(chiefChanged&&!canSuperAdminOperateForAnotherChief()){showToast('Activez les pouvoirs superadmin pour modifier le chef d’agrès.','warn');return;}
  if(chiefChanged){
    const chiefUser=USERS.find(function(user){return user&&user.l===afterChief;});
    if(!chiefUser||!isChefAgresByGrade(chiefUser)){showToast('Sélectionnez un chef d’agrès qualifié.','warn');return;}
  }
  if(!afterVehicle){showToast('Sélectionnez un véhicule pour le rapport.','warn');return;}
  if(iv._engin2&&nm(afterVehicle)===nm(iv._engin2)){
    showToast('Le même véhicule ne peut pas être affecté aux deux engins de l’intervention.','warn');return;
  }
  if(iv.s==='en-cours'){
    const vehicleConflict=findActiveVehicleConflict(afterVehicle,iv.id);
    if(vehicleConflict){showOperationalConflict('vehicle',afterVehicle,vehicleConflict);return;}
  }
  const selected=fields.map(function(field){
    return {login:field.value||'',role:field.dataset.roleLabel||'Agent',key:field.dataset.roleKey||interventionRoleKey(field.dataset.roleLabel),ordinal:parseInt(field.dataset.roleOrdinal,10)||1};
  });
  const logins=selected.map(function(item){return item.login;}).filter(Boolean);
  const occupiedOutside=[iv._agr2].concat((Array.isArray(iv._equipage2)?iv._equipage2:[]).map(function(member){return member&&member.login;})).filter(Boolean);
  interventionInternalReinforcements(iv).forEach(function(renfort){(renfort.equipage||[]).forEach(function(member){if(member&&member.login)occupiedOutside.push(member.login);});});
  if(new Set(logins).size!==logins.length||logins.includes(afterChief)||logins.some(function(login){return occupiedOutside.includes(login);})){ 
    showToast('Chaque place de l’équipage doit être occupée par un agent différent.','warn');return;
  }
  if(iv.s==='en-cours'){
    const personnelConflict=logins.map(function(login){
      return {login:login,iv:findActivePersonnelConflict(login,iv.id)};
    }).find(function(item){return item.iv;});
    if(personnelConflict){showOperationalConflict('personnel',personnelConflict.login,personnelConflict.iv);return;}
  }
  const beforeCrew=Array.isArray(iv._equipage1)?iv._equipage1.slice():[];
  const previousBySlot={};
  interventionConfiguredCrewSlots(iv).forEach(function(slot){
    const member=interventionConfiguredCrewMember(iv,slot);
    previousBySlot[slot.key+'-'+slot.ordinal]=member&&member.login||'';
  });
  const chiefExisting=beforeCrew.find(function(member){return member&&member.login===afterChief;});
  const nextCrew=afterChief?[Object.assign({},chiefExisting||{},{role:'CA',login:afterChief})]:[];
  selected.forEach(function(item){
    if(!item.login)return;
    const existing=beforeCrew.find(function(member){return member&&member.login===item.login;});
    nextCrew.push(Object.assign({},existing||{},{role:item.role,login:item.login}));
  });
  const changes=[];
  selected.forEach(function(item){
    const before=previousBySlot[item.key+'-'+item.ordinal]||'';
    if(before===item.login)return;
    const place=item.role+(fields.filter(function(field){return field.dataset.roleKey===item.key;}).length>1?' '+item.ordinal:'');
    if(!before&&item.login)changes.push(place+' ajouté : '+interventionTeammateName(item.login));
    else if(before&&!item.login)changes.push(place+' retiré : '+interventionTeammateName(before));
    else changes.push(place+' modifié : '+interventionTeammateName(before)+' → '+interventionTeammateName(item.login));
  });
  if(!changes.length&&!vehicleChanged&&!chiefChanged){showToast('Le véhicule et l’équipage sont déjà enregistrés.','info');return;}
  const scheduleConflict=findInterventionAssignmentScheduleConflict(iv,[afterChief].concat(logins));
  const reportField=document.getElementById('cr-texte');
  if(reportField)writeCompteRenduDraft(iv.id,reportField.value);
  if(vehicleChanged){
    iv._engin1=afterVehicle;
    iv.eng=afterVehicle;
    iv._engin1RoleConfig=JSON.parse(JSON.stringify(getEnginRoles(afterVehicle)));
    if(!Array.isArray(iv._enginModifications))iv._enginModifications=[];
    iv._enginModifications.push({date:getH(N()),auteur:CU.l,avant:beforeVehicle||null,apres:afterVehicle});
  }
  if(chiefChanged){
    iv.agr=afterChief;
    if(!Array.isArray(iv._chefAgresModifications))iv._chefAgresModifications=[];
    iv._chefAgresModifications.push({date:getH(N()),auteur:CU.l,avant:beforeChief||null,apres:afterChief});
  }
  iv._equipage1=nextCrew;
  if(changes.length){
    if(!Array.isArray(iv._equipierModifications))iv._equipierModifications=[];
    iv._equipierModifications.push({date:getH(N()),auteur:CU.l,role:'equipage-configure',details:changes.slice()});
  }
  const notes=[];
  if(chiefChanged)notes.push('Chef d’agrès modifié : '+interventionTeammateName(beforeChief)+' → '+interventionTeammateName(afterChief));
  if(vehicleChanged)notes.push('Véhicule modifié : '+(beforeVehicle||'Aucun')+' → '+afterVehicle);
  if(changes.length)notes.push(changes.join(' · '));
  pushTL(iv,chiefChanged?'modif-chef-agres':(vehicleChanged?'modif-engin':'modif-equipier'),CU.l,notes.join(' · '));
  if(scheduleConflict)recordPersonnelScheduleAlert(iv,scheduleConflict);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  markOperationalInterventionDirty(iv);
  saveData(true);refreshOperationalInterventionViews();rHist();
  showCompteRenduModal(iv.id);
  if(scheduleConflict)showPersonnelScheduleConflict(scheduleConflict);else showToast('Véhicule et composition de l’équipage enregistrés dans le rapport.','success');
}

const _pendingNextInterventionStarts={};

function interventionById(id){
  return (IVS||[]).find(function(iv){return iv&&iv.id===id;})||(PILP_IVS||[]).find(function(iv){return iv&&iv.id===id;})||null;
}
function interventionCollection(iv){
  return iv&&(PILP_IVS||[]).includes(iv)?PILP_IVS:IVS;
}
function isPilpIntervention(iv){
  return !!(iv&&(PILP_IVS||[]).includes(iv));
}
function pilpAxeEtat(iv){
  if(iv&&['disponible','a-verifier','indisponible'].includes(iv._axeTirEtat))return iv._axeTirEtat;
  return iv&&iv.axeTir===true?'disponible':'a-verifier';
}
function pilpAxeLabel(iv){
  const labels={disponible:'Axe de tir disponible','a-verifier':'Axe de tir à vérifier',indisponible:'Axe de tir non satisfaisant'};
  return labels[pilpAxeEtat(iv)]||labels['a-verifier'];
}
function pilpPeriodeLabel(iv){
  const value=iv&&iv._pilpPeriode||'a-determiner';
  const labels={'des-que-possible':'Dès que possible',printemps:'Au printemps',ete:'En été',automne:'En automne',hiver:'En hiver','apres-feuilles':'Après la chute des feuilles','a-determiner':'Période à déterminer',personnalisee:'Période personnalisée'};
  const base=labels[value]||labels['a-determiner'];
  return iv&&iv._pilpPeriodePrecision?base+' — '+iv._pilpPeriodePrecision:base;
}
function refreshOperationalInterventionViews(){
  rI();rPilp();
}
function markOperationalInterventionDirty(iv){
  if(!iv)return;
  if(CD()){CD().ivs=IVS;CD().pilpIvs=PILP_IVS;}
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function'&&CURRENT_CASERNE_ID){
    _rcPendingDirty.add(_rcId(CURRENT_CASERNE_ID,isPilpIntervention(iv)?'pilp':'iv',iv.id));
    if(typeof _rcDirtyGeneration!=='undefined')_rcDirtyGeneration++;
    if(typeof _rcPersistPendingDirty==='function')_rcPersistPendingDirty();
  }
}

function reqAvailabilityBadgeHTML(iv){
  const dispo=iv&&iv.reqDispo;
  if(!dispo||!dispo.label)return'';
  const unavailable=dispo.state==='indisponible';
  const mixed=dispo.state==='mixte';
  const color=mixed?'#854D0E':unavailable?'#991B1B':'#166534';
  const bg=mixed?'#FEF9C3':unavailable?'#FEE2E2':'#DCFCE7';
  const icon=mixed?'&#x1F4C5;':unavailable?'&#x274C;':'&#x2705;';
  return '<div class="iv-req-dispo" title="'+escHtml(dispo.label)+'" style="margin-top:3px;display:flex;align-items:flex-start;gap:4px;font-size:10px;font-weight:600;color:'+color+';">'
    +'<span style="flex:0 0 auto;background:'+bg+';border-radius:5px;padding:1px 5px;">'+icon+' Requérant</span>'
    +'<span style="min-width:0;white-space:normal;line-height:1.25;">'+escHtml(dispo.label)+'</span></div>';
}

// === P8 : Fonction de rendu dédiée (évite XSS + facilite les tests) ===
/**
 * Génère le HTML d'une ligne d'intervention pour la liste.
 * Toutes les données utilisateur passent par escHtml().
 * @param {object} iv - Objet intervention
 * @param {boolean} ag - L'utilisateur est chef d'agrès
 * @param {boolean} tireur - L'utilisateur est tireur PILP
 * @returns {string} HTML de la ligne
 */
function renderInterventionRow(iv, ag, tireur) {
  const STATUS_BADGE = {
    'en-attente':['br','En attente'],
    'selectionne':['bsel','Sélect.'],
    'en-cours':['ba','En cours'],
    'terminee':['bg2','Terminée'],
  };
  const [bc, bt] = STATUS_BADGE[iv.s] || ['bgr', '—'];
  const isPilp = isPilpIntervention(iv);
  const callAwaitingServer=iv.s==='en-attente'&&iv._aplReservationKey
    &&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function'
    &&_rcPendingDirty.has(_rcId(CURRENT_CASERNE_ID,isPilp?'pilp':'iv',iv.id));
  const isRenfortInternal = iv._isRenfortInterneMission === true;
  const isRenfortUT = iv._isRenfort === true && !isRenfortInternal;
  const writingCredit=reportWritingCreditWindow(iv);
  const chkShow = canCurrentUserSelectIntervention(iv) && !isRenfortUT && (iv.s === 'en-attente' || (iv.s === 'selectionne' && iv.agr === CU.l));
  const checked = iv.s === 'selectionne' && iv.agr === CU.l;
  const onchg = isPilp ? `toggleChkPilp('${iv.id}',this)` : `toggleChk('${iv.id}',this)`;
  const onclick = isPilp ? `oPilp('${iv.id}')` : `oM('${iv.id}')`;

  const dualNumbering=iv._numberingScheme==='dual-v1'&&!iv._isRenfort;
  const pendingFinalNumber=dualNumbering&&iv.s==='terminee'&&iv._numberFinalized!==true;
  const provisionalNumber=dualNumbering&&iv.s==='en-cours';
  const numBadges = pendingFinalNumber
    ? ' · <span style="font-size:10px;color:#92400E;font-weight:700;">Numéro définitif non confirmé</span>'
    : provisionalNumber
    ? ` · <span style="font-size:10px;color:#92400E;font-weight:700;">Provisoire ${iv._numCaserne?'UT:'+escHtml(String(iv._numCaserne))+' ':''}${iv._numMois?'M:'+escHtml(String(iv._numMois)):''}</span>`
    : iv.s === 'terminee' ? (
    iv._isRenfort
      ? (iv._numGlobal || iv._numRenfort
          ? ` · ${iv._numGlobal ? `<span style="color:#1A6B1A;font-weight:600;font-size:10px;">C:${escHtml(String(iv._numGlobal))}</span> ` : ''}${iv._numRenfort ? `<span style="color:#7C3AED;font-weight:600;font-size:10px;">Renfort:${escHtml(String(iv._numRenfort))}</span>` : ''}` : '')
      : (iv._numGlobal || iv._numCaserne || iv._numMois
          ? ` · <span style="font-size:10px;">${iv._numGlobal ? `<span style="color:#1A6B1A;font-weight:600;">C:${escHtml(String(iv._numGlobal))}</span> ` : ''}${iv._numCaserne ? `<span style="color:#6A0DAD;font-weight:600;">UT:${escHtml(interventionDisplayUTNumber(iv))}</span> ` : ''}${iv._numMois ? `<span style="color:#C0392B;font-weight:600;">M:${escHtml(String(iv._numMois))}</span>` : ''}${iv._numSDIS ? ` <span style="color:#003399;font-weight:600;">S:${escHtml(String(iv._numSDIS))}</span>` : ''}</span>` : '')
  ) : '';

  return `<div class="ivr ${iv.s}${isPilp ? ' pilp' : ''}${iv._isRenfort ? ' renfort-ut' : ''}${iv._urgence ? ' urgence' : ''}">
    ${chkShow ? `<div class="ivr-chk"><input type="checkbox" ${checked ? 'checked' : ''} onchange="${onchg}"/></div>` : ''}
    <div class="ivrl" onclick="${onclick}">
      <div class="ivrh">&#x1F4C5; ${(iv.h || '').slice(0, 8)}${isRenfortUT ? ' <span style="background:#7C3AED;color:#fff;border-radius:4px;padding:0 5px;font-size:9px;font-weight:700;margin-left:4px;">RENFORT UT</span>' : isRenfortInternal ? ' <span style="background:#047857;color:#fff;border-radius:4px;padding:0 5px;font-size:9px;font-weight:700;margin-left:4px;">RENFORT INTERNE</span>' : ''}</div>
      <div class="ivrn">${isPilp ? '&#x1F3AF; ' : ''}${escHtml(iv.n)}${isRenfortUT ? ` <span style="font-size:10px;color:#7C3AED;font-weight:400;">— ${escHtml(iv._caserneSourceNom || '')}</span>` : isRenfortInternal ? ` <span style="font-size:10px;color:#047857;font-weight:400;">— pour ${escHtml(iv._sourceInterventionNumber || iv._ivSourceId || '')}</span>` : ''}${iv._avisPassage ? ' <span style="background:#9B59B6;color:#fff;border-radius:4px;padding:0 5px;font-size:9px;font-weight:700;margin-left:4px;">🟣 Avis passage</span>' : ''}</div>
      <div class="ivrc">&#x1F4CD; ${escHtml(interventionAddressLabel(iv))}${iv.eng ? ' · ' + escHtml(iv.eng) : ''}${isRenfortUT && iv._hDebut ? ' · depuis ' + escHtml(iv._hDebut) : ''}${numBadges}</div>
      ${iv._followupSourceId?`<div class="ivrc" style="color:#9A3412;font-weight:700;">⚠️ Suite à vérifier : ${escHtml(iv._followupReason||'adresse à confirmer')}</div>`:''}
      ${isPilp?`<div class="ivrc" style="display:flex;gap:5px;flex-wrap:wrap;margin-top:3px;">
        <span style="padding:2px 6px;border-radius:6px;background:${iv.reconnaissanceFaite===true?'#DCFCE7':pilpReconnaissanceAConfirmer(iv)?'#FEF3C7':'#FEE2E2'};color:${iv.reconnaissanceFaite===true?'#166534':pilpReconnaissanceAConfirmer(iv)?'#92400E':'#991B1B'};font-weight:600;">${escHtml(pilpReconnaissanceLabel(iv))}</span>
        <span style="padding:2px 6px;border-radius:6px;background:${pilpAxeEtat(iv)==='disponible'?'#DCFCE7':pilpAxeEtat(iv)==='indisponible'?'#FEE2E2':'#FEF3C7'};color:${pilpAxeEtat(iv)==='disponible'?'#166534':pilpAxeEtat(iv)==='indisponible'?'#991B1B':'#92400E'};font-weight:600;">${pilpAxeEtat(iv)==='disponible'?'🎯':'⚠️'} ${escHtml(pilpAxeLabel(iv))}</span>
        <span style="padding:2px 6px;border-radius:6px;background:#EEF2FF;color:#3730A3;font-weight:600;">🗓️ ${escHtml(pilpPeriodeLabel(iv))}</span>
      </div>`:''}
      ${interventionRainSummary(iv)?`<div class="ivrc" style="display:flex;gap:5px;flex-wrap:wrap;margin-top:3px;">${interventionRainBadgeHTML(iv)}</div>`:''}
      ${iv.s==='en-attente'?reqAvailabilityBadgeHTML(iv):''}
    </div>
    <div class="ivrr" onclick="${onclick}">
      ${interventionRouteBadgeHTML(iv)}
      <span class="bdg ${bc}">${bt}</span>
      ${callAwaitingServer?'<span class="bdg" style="background:#FEF3C7;color:#92400E;font-size:10px;">⏳ Appel non confirmé par le serveur</span>':''}
      ${iv._departGeoControle&&iv._departGeoControle.degrade===true?'<span class="bdg" style="background:#FFF7ED;color:#92400E;font-size:10px;">⚠️ Position à contrôler</span>':''}
      ${hasAdministrativeAccount()&&operationalStartOffsiteConfirmed(iv._departGeoControle)?'<span class="bdg" style="background:#FFF7ED;color:#92400E;font-size:10px;">'+(typeof offsiteReviewFor==='function'&&offsiteReviewFor(iv)?'✓ Départ contrôlé':'⚠️ Départ hors caserne')+'</span>':''}
      ${isPilp ? '<span class="bdg bpilp" style="font-size:10px;">PILP</span>' : ''}
      ${isRenfortUT ? '<span class="bdg" style="background:#7C3AED;color:#fff;font-size:10px;">Renfort UT</span>' : isRenfortInternal ? '<span class="bdg" style="background:#047857;color:#fff;font-size:10px;">Renfort interne</span>' : ''}
      ${iv._urgence ? '<span class="bdg" style="background:#B91C1C;color:#fff;font-size:10px;font-weight:700;">'+(iv._erp||!iv._prioritaire?'PRIORITAIRE — ERP':'PRIORITAIRE')+'</span>' : ''}
      ${iv._sdis ? '<span class="bdg" style="background:#1D4ED8;color:#fff;font-size:10px;font-weight:700;">SDIS</span>' : ''}
      ${writingCredit ? '<span class="bdg" style="background:#F0FDFA;color:#0F766E;font-size:10px;" title="Clôture opérationnelle '+escHtml(iv._hFin)+' conservée">⏱ Fin après rapport '+escHtml(writingCredit.endTime)+'</span>' : ''}
      ${(iv._heureDebutModifiee&&hasAdministrativeAccount()||iv._heureFinModifiee&&hasAdministrativeAccount())&&!iv._sdis ? '<span class="bdg" title="Horaire corrigé — consulter la traçabilité" style="background:#FFF7ED;color:#9A3412;border:1px solid #FDBA74;font-size:10px;font-weight:700;">&#x23F1; Horaire corrigé</span>' : ''}
      ${iv._echelleToiture ? '<span class="bdg" style="background:#F59E0B;color:#fff;font-size:10px;">Echelle de toit</span>' : ''}
      ${iv._epa ? '<span class="bdg" style="background:#8E44AD;color:#fff;font-size:10px;">EPA</span>' : ''}
      ${iv.rappels ? `<span class="bdg bp" style="font-size:10px;${isAdminModeActive()?'cursor:pointer;':''}"${isAdminModeActive()?` title="Déjà intervenu ici ?" onclick="event.stopPropagation();showInterventionsLiees('${iv.id}')"`:''}>${iv.rappels}×</span>` : ''}
      ${iv.s === 'terminee' && iv._crValide ? '<span title="Compte rendu validé" style="font-size:12px;">📋✔</span>' : iv.s === 'terminee' && (iv._crTexte || iv._compteRendu) ? '<span title="Compte rendu rédigé" style="font-size:12px;opacity:.6;">📋</span>' : ''}
      ${iv._mailsEnvoyes && iv._mailsEnvoyes.length ? `<span title="Envoyé par mail (${iv._mailsEnvoyes.length}x)" style="font-size:12px;">✉️</span>` : ''}
      ${iv._impressions && iv._impressions.length ? `<span title="Rapport imprimé (${iv._impressions.length}x)" style="font-size:12px;">🖨</span>` : ''}
    </div>
  </div>`;
}

// Tri : en-attente par date asc, autres par dernière action desc
function interventionTerminationSortKey(iv){
  if(!iv)return '';
  const terminaisons=(iv.tl||[]).filter(function(entry){return interventionIsClosureTimelineEntry(entry)&&entry.h;});
  if(terminaisons.length)return terminaisons.map(function(entry){return entry.h;}).sort()[0];
  const day=String(iv.h||'').slice(0,8);
  const end=String(iv._hFin||'').replace(':','');
  return day+(end?'_'+end:String(iv.h||'').slice(8));
}

function sortedIVS(list){
  return list.sort((a,b)=>{
    // Une intervention ERP n'est prioritaire que tant qu'elle est active.
    // Une fois terminée, elle rejoint le groupe des interventions terminées.
    const urgenceActiveA=!!a._urgence&&a.s!=='terminee';
    const urgenceActiveB=!!b._urgence&&b.s!=='terminee';
    if(urgenceActiveA!==urgenceActiveB)return urgenceActiveA?-1:1;
    const ORDER={'en-attente':0,'selectionne':1,'en-cours':2,'terminee':3,'avis-passage':4};
    const oa=ORDER[a.s]??5,ob=ORDER[b.s]??5;
    if(oa!==ob)return oa-ob;
    if(a.s==='en-attente')return a.h.localeCompare(b.h); // asc
    // Pour les autres : date du dernier changement de statut desc
    const la=a.tl&&a.tl.length?a.tl[a.tl.length-1].h:a.h;
    const lb=b.tl&&b.tl.length?b.tl[b.tl.length-1].h:b.h;
    // Dans le groupe « Terminées », conserver l'ordre chronologique :
    // la dernière intervention clôturée vient s'ajouter en bas du groupe.
    if(a.s==='terminee')return interventionTerminationSortKey(a).localeCompare(interventionTerminationSortKey(b));
    return lb.localeCompare(la); // desc
  });
}

function getRenfortsEnAttente(){
  if(!CURRENT_CASERNE_ID)return[];
  // Lire directement depuis CASERNE_DATA (pas de proxy, toujours à jour)
  const d=CASERNE_DATA[CURRENT_CASERNE_ID];
  return(d&&d.renforts||[]).filter(function(r){return r.statut==='en-attente';});
}
function updateRenfortBadge(){
  const nb=getRenfortsEnAttente().length;
  const badge=document.getElementById('renfort-badge');
  if(badge){badge.textContent=nb;badge.style.display=nb>0?'inline-flex':'none';}
}
function rI(){
  reconcileRouteConfirmation();
  // Lecture seule : aucune migration ni correction automatique pendant le rendu.
  // Les réparations historiques restent disponibles pour une maintenance
  // volontaire, mais ne sont plus déclenchées en ouvrant Interventions.
  updateRenfortBadge();
  if(typeof agaiRenderConflictReviewEntry==='function')agaiRenderConflictReviewEntry();
  const retroZone=document.getElementById('retroactive-intervention-zone');
  if(retroZone)retroZone.innerHTML=canAdministrativelyClosePastIntervention()
    ?'<div style="margin:0 0 10px;"><button type="button" class="btn sm" onclick="showHistoricalSdisInterventionModal()">🛡️ Saisir une intervention SDIS passée</button></div>':'';
  // Afficher les renforts reçus en attente
  const renforts=getRenfortsEnAttente();
  const rz=document.getElementById('renfort-zone');
  if(rz){
    if(renforts.length){
      rz.innerHTML='<div style="background:#F5F3FF;border-radius:12px;padding:12px;margin-bottom:12px;border:2px solid #DDD6FE;">'
        +'<div style="font-size:13px;font-weight:700;color:#7C3AED;margin-bottom:8px;">&#x1F4E2; Demandes de renfort reçues ('+renforts.length+')</div>'
        +renforts.map(function(r){
          const src=CASERNES.find(function(c){return c.id===r.caserneSource;});
          return '<div style="background:#fff;border-radius:8px;padding:10px;margin-bottom:6px;border:1px solid #DDD6FE;">'
            +'<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:4px;">'
            +'<span style="font-size:12px;font-weight:600;color:#7C3AED;">'+(r.type==='complet'?'&#x1F692; Renfort complet':'&#x1F465; Renfort personnel')+'</span>'
            +'<span style="font-size:11px;background:var(--bg);border-radius:6px;padding:2px 8px;">De : <strong>'+(src?src.nom:r.caserneSource)+'</strong></span>'
            +'<span style="font-size:10px;color:var(--t2);">'+r.hDemande+'</span>'
            +'</div>'
            +'<div style="font-size:12px;margin-bottom:4px;">'+r.ivNature+' — <strong>'+r.ivCommune+'</strong>'+(r.ivAdresse?' · '+r.ivAdresse:'')+'</div>'
            +(r.note?'<div style="font-size:11px;color:var(--t2);margin-bottom:6px;">'+r.note+'</div>':'')
            +'<div style="display:flex;gap:6px;">'
            +'<button class="btn sm" style="background:#3B6D11;color:#fff;" onclick="repondreRenfort(\''+CURRENT_CASERNE_ID+'\',\''+r.id+'\',\'accepte\')">✅ Accepter</button>'
            +'<button class="btn sm" style="color:#E24B4A;" onclick="repondreRenfort(\''+CURRENT_CASERNE_ID+'\',\''+r.id+'\',\'refuse\')">❌ Refuser</button>'
            +'</div></div>';
        }).join('')+'</div>';
    } else {
      rz.innerHTML='';
    }
  }
  const ag=isAgres(),chef=isChef()||hasRight('Administration');
  // Les statuts actifs restent comptés après minuit tant qu'ils ne sont pas traités.
  const ti=IVS.filter(iv=>!iv._isPilip&&['en-attente','selectionne','en-cours'].includes(iv.s));
  document.getElementById('nb1').textContent=ti.filter(iv=>iv.s==='en-attente').length;
  document.getElementById('nb2s').textContent=ti.filter(iv=>iv.s==='selectionne').length;
  document.getElementById('nb2').textContent=IVS.filter(iv=>iv._avisEnAttente&&!iv._isPilip&&!iv._lienPilpSourceId&&iv.s!=='annulee').length;
  document.getElementById('nb3').textContent=ti.filter(iv=>iv.s==='en-cours').length;
  const currentDay=getDS(N());
  const isTermAuj=iv=>interventionWasClosedOnDay(iv,currentDay);
  document.getElementById('nb4').textContent=IVS.filter(iv=>!iv._isPilip&&!iv._isSdisPersonnelRenfort&&isTermAuj(iv)).length;

  // Avis de passage EN ATTENTE DE RAPPEL — interventions terminées où l'équipe a
  // laissé un avis (requérant absent). Reste affiché jusqu'au rappel du requérant.
  const avis=IVS.filter(iv=>!iv._isPilip&&!iv._lienPilpSourceId&&iv._avisEnAttente&&iv.s!=='annulee');
  const as=document.getElementById('avsec');document.getElementById('avc').textContent=avis.length;
  if(avis.length){
    as.style.display='block';
    const avExpanded=as.dataset.expanded==='1';
    const avisToggle=document.getElementById('av-toggle');
    if(avisToggle){
      avisToggle.textContent=avExpanded?'▲ Réduire':'▼ Voir tous';
      avisToggle.setAttribute('aria-expanded',String(avExpanded));
    }
    document.getElementById('avl').innerHTML=`
      <div id="av-detail" class="avsec-detail" style="display:${avExpanded?'block':'none'};">
        ${avis.map(iv=>`<div class="ivr avis-passage" onclick="oM('${iv.id}')">
          <div class="ivrl"><div class="ivrh">&#x1F4C5; ${escHtml(getAvisPassageDateTimeLabel(iv)||'Date non renseignée')}</div><div class="ivrn">${escHtml(iv.n)}</div><div class="ivrc">&#x1F4CD; ${escHtml(interventionAddressLabel(iv))}${iv.rappels?' · '+Number(iv.rappels)+' rappel(s)':''}</div></div>
          <div class="ivrr"><span class="bdg bp">Avis passage</span>${hasRight('Prise d\'appel')?`<button class="btn sm" style="font-size:10px;padding:3px 8px;background:#1D4ED8;color:#fff;border-color:#1D4ED8;" onclick="event.stopPropagation();reprendreAvisPassage('${iv.id}')">Reprendre cet avis</button>`:''}${isAdminModeActive()?`<button class="btn sm" style="font-size:10px;padding:3px 8px;background:#6B21A8;color:#fff;border-color:#6B21A8;" onclick="event.stopPropagation();classerAvisPassage('${iv.id}','standard')">&#x1F5C3;&#xFE0F; Classer</button>`:''}</div></div>`).join('')}
      </div>`;
  } else as.style.display='none';
  // Les avis classés restent accessibles aux administrateurs afin qu'un
  // classement involontaire puisse être annulé sans perdre le document.
  const avisClasses=isAdminModeActive()?IVS.filter(iv=>!iv._isPilip&&!iv._lienPilpSourceId&&iv._avisPassageClasse===true&&!iv._avisEnAttente&&iv.s!=='annulee'):[];
  const acs=document.getElementById('avcsec'),acc=document.getElementById('avcc'),acl=document.getElementById('avcl');
  if(acc)acc.textContent=avisClasses.length;
  if(acs&&acl&&avisClasses.length){
    acs.style.display='block';
    const classExpanded=acs.dataset.expanded==='1';
    acl.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 4px;">
        <span style="font-size:12px;color:#6B7280;font-weight:500;">🗃️ ${avisClasses.length} avis classé(s)</span>
        <button class="btn sm" style="font-size:11px;padding:3px 10px;" onclick="toggleAvisClasses(this)">${classExpanded?'▲ Réduire':'▼ Voir'}</button>
      </div>
      <div id="avc-detail" style="display:${classExpanded?'block':'none'};">
        ${avisClasses.map(iv=>`<div class="ivr avis-passage" onclick="oM('${iv.id}')" style="opacity:.88;">
          <div class="ivrl"><div class="ivrh">📅 ${escHtml(String(iv.h||'').slice(0,8))}</div><div class="ivrn">${escHtml(iv.n)}</div><div class="ivrc">📍 ${escHtml(interventionAddressLabel(iv))}</div></div>
          <div class="ivrr"><span class="bdg bgr">Classé</span><button class="btn sm" style="font-size:10px;padding:3px 8px;background:#fff;color:#6B21A8;border-color:#A855F7;" onclick="event.stopPropagation();restaurerAvisPassage('${iv.id}','standard')">↩ Remettre en attente</button></div></div>`).join('')}
      </div>`;
  }else if(acs){acs.style.display='none';if(acl)acl.innerHTML='';}
  // Panneau tournée
  // Une tournée peut contenir des appels des jours précédents. Leur date de
  // création ne doit jamais empêcher le chef d'agrès d'en choisir l'ordre.
  const selNonConf=getSelMixte();
  const pp=document.getElementById('pap');
  if((ag||hasRight('Interventions')||isAdminModeActive())&&selNonConf.length>0&&routeSelectionReviewIsOpen('standard')){pp.style.display='block';document.getElementById('pagl').textContent=interventionRouteChefName({agr:CU.l});document.getElementById('pac').textContent=selNonConf.length;rPL(selNonConf);}
  else{pp.style.display='none';rEgrid();}
  renderRouteSelectionControls('standard',selNonConf);
  const routeReopen=document.getElementById('route-reopen-zone');
  const selectedMine=IVS.filter(function(iv){return iv.s==='selectionne'&&iv.agr===CU.l&&!iv._isPilip;});
  if(routeReopen&&ag&&selectedMine.length&&selNonConf.length===0){
    const batch=selectedMine.map(function(iv){return iv._routeBatchId;}).find(Boolean)||'';
    routeReopen.style.display='block';
    routeReopen.innerHTML='<button type="button" class="btn" style="width:100%;border-color:var(--sel);color:var(--sel);font-weight:700;" onclick="editInterventionRoute(\''+escHtml(CU.l)+'\',\''+escHtml(batch)+'\')">&#x270F;&#xFE0F; Modifier l\'ordre de ma tournée ('+selectedMine.length+')</button>';
  }else if(routeReopen){routeReopen.style.display='none';routeReopen.innerHTML='';}
  // Liste
  const tireur=isTireurPILP();
  // Statuts actifs quelle que soit la date ; terminées uniquement le jour de leur clôture.
  let list=IVS.filter(iv=>(iv.s==='terminee'?isTermAuj(iv):(isTdy(iv)||['en-attente','selectionne','en-cours'].includes(iv.s)))&&iv.s!=='avis-passage'&&!iv._isPilip&&!iv._isSdisPersonnelRenfort&&iv.s!=='annulee');
  // Si tireur PILP et filtre sélect. ou mes-sel : ajouter aussi les PILP sélectionnées
  let listPilpSel=tireur?PILP_IVS.filter(iv=>iv.s==='selectionne'&&iv.agr===CU.l):[];
  if(flt==='all'){
    // « Tout » comprend les interventions clôturées aujourd'hui, même si
    // leur appel a été créé un jour précédent.
    // en mode "Tout", on n'ajoute pas les PILP (elles sont dans leur propre menu)
    listPilpSel=[];
  } else if(flt==='mes-sel'){
    list=list.filter(iv=>(iv.s==='selectionne'||iv.s==='en-cours')&&iv.agr===CU.l);
    // listPilpSel : inclure aussi les en-cours PILP
    listPilpSel=tireur?PILP_IVS.filter(iv=>(iv.s==='selectionne'||iv.s==='en-cours')&&iv.agr===CU.l):[];
  } else if(flt==='mes-resp'){
    // Interventions que j'ai sélectionnées, mises en cours ou clôturées (pas juste prise d'appel)
    list=list.filter(iv=>iv.agr===CU.l&&['selectionne','en-cours','terminee'].includes(iv.s)&&!iv._lienPilp);
    listPilpSel=tireur?PILP_IVS.filter(iv=>iv.agr===CU.l&&['selectionne','en-cours','terminee'].includes(iv.s)):[];
  } else if(flt==='selectionne'){
    list=list.filter(iv=>iv.s==='selectionne');
    // on affiche aussi les PILP sélectionnées par le tireur
  } else {
    list=list.filter(iv=>iv.s===flt);
    listPilpSel=[];
  }
  list=sortedIVS(list);
  const combined=[...list,...listPilpSel];
  const cont=document.getElementById('ivl');
  if(!combined.length){cont.innerHTML='<div style="padding:20px;text-align:center;font-size:13px;color:var(--t2);">Aucune intervention.</div>';return;}
  // P8 : délégation au helper renderInterventionRow (logique + XSS centralisés)
  cont.innerHTML=combined.map(iv=>renderInterventionRow(iv,ag,tireur)).join('');
}

function toggleChk(id,el,rainConfirmed){
  const iv=interventionById(id);if(!iv||!el)return;
  const status=el.checked?'selectionne':'en-attente';
  if(iv.s===status)return;
  const x=window.scrollX||0,y=window.scrollY||0;
  cS(id,status);
  el.checked=iv.s==='selectionne'&&CU&&iv.agr===CU.l;
  requestAnimationFrame(function(){window.scrollTo(x,y);});
}
function toggleAvisIVS(btn){
  const as=document.getElementById('avsec');
  const expanded=as.dataset.expanded==='1';
  as.dataset.expanded=expanded?'0':'1';
  const detail=document.getElementById('av-detail');
  if(detail)detail.style.display=expanded?'none':'block';
  btn.textContent=expanded?'▼ Voir tous':'▲ Réduire';
  btn.setAttribute('aria-expanded',String(!expanded));
}
function toggleAvisPILP(btn){
  const pas=document.getElementById('pilp-avsec');
  const expanded=pas.dataset.expanded==='1';
  pas.dataset.expanded=expanded?'0':'1';
  const detail=document.getElementById('pilp-av-detail');
  if(detail)detail.style.display=expanded?'none':'block';
  btn.textContent=expanded?'▼ Voir tous':'▲ Réduire';
  btn.setAttribute('aria-expanded',String(!expanded));
}

function toggleAvisPassageHour(checkbox,timeId,wrapId){
  const wrap=document.getElementById(wrapId);
  const input=document.getElementById(timeId);
  const checked=!!(checkbox&&checkbox.checked);
  if(wrap)wrap.style.display=checked?'block':'none';
  if(input){
    input.required=checked;
    if(checked&&!input.value)input.value=getHHMM(N());
  }
}
function toggleAvisClasses(btn){
  const section=document.getElementById('avcsec');if(!section)return;
  const expanded=section.dataset.expanded==='1';
  section.dataset.expanded=expanded?'0':'1';
  const detail=document.getElementById('avc-detail');if(detail)detail.style.display=expanded?'none':'block';
  if(btn)btn.textContent=expanded?'▼ Voir':'▲ Réduire';
}
function toggleAvisClassesPilp(btn){
  const section=document.getElementById('pilp-avcsec');if(!section)return;
  const expanded=section.dataset.expanded==='1';
  section.dataset.expanded=expanded?'0':'1';
  const detail=document.getElementById('pilp-avc-detail');if(detail)detail.style.display=expanded?'none':'block';
  if(btn)btn.textContent=expanded?'▼ Voir':'▲ Réduire';
}

function avisPassageCancellationTarget(id,scope){
  const source=(scope==='pilp'?PILP_IVS:scope==='standard'?IVS:[].concat(IVS,PILP_IVS)).find(function(iv){return iv&&iv.id===id;});
  if(source&&source._lienPilpSourceId)return PILP_IVS.find(function(iv){return iv&&iv.id===source._lienPilpSourceId;})||source;
  return source;
}
function canCancelAvisPassage(iv){
  return !!(CU&&isSessionValid()&&isAdminModeActive()&&iv&&['terminee','avis-passage'].includes(iv.s)
    &&(iv._avisPassage||iv._avisEnAttente||iv._avisPassageClasse||iv.s==='avis-passage'));
}
function avisPassageCancellationFingerprint(iv){
  return JSON.stringify([iv.id,iv.s,iv._avisPassage,iv._avisEnAttente,iv._avisPassageClasse,iv._avisPassageAt,iv._avisPassageHeure,iv._avisPassageDate,iv.tl||[]]);
}
function avisPassageCancellationButtonHTML(iv,scope){
  if(!canCancelAvisPassage(iv))return '';
  return '<button type="button" class="btn sm danger" data-cancel-avis-id="'+escHtml(iv.id)+'" data-cancel-avis-scope="'+scope+'" onclick="annulerAvisPassage(this.dataset.cancelAvisId,this.dataset.cancelAvisScope)">Annuler l’avis saisi par erreur</button>';
}
function annulerAvisPassage(id,scope){
  const iv=avisPassageCancellationTarget(id,scope);
  if(!canCancelAvisPassage(iv)){showToast('L’annulation d’un avis est réservée aux administrateurs et au superadmin avec leurs pouvoirs activés.','warn');return;}
  const actor=CU.l,station=CURRENT_CASERNE_ID,fingerprint=avisPassageCancellationFingerprint(iv);
  confirmModal('Annuler cet avis de passage saisi par erreur ? L’intervention restera clôturée. L’avis ne sera plus proposé au rappel ni affiché dans les documents ; la correction restera dans l’historique.',function(){
    const current=avisPassageCancellationTarget(id,scope);
    if(!CU||CU.l!==actor||CURRENT_CASERNE_ID!==station||!canCancelAvisPassage(current)||avisPassageCancellationFingerprint(current)!==fingerprint){
      showToast('La session ou l’avis a changé. Actualisez la fiche avant de recommencer.','warn');return;
    }
    if(!beginOperationalAction(current,'annulation-avis',[current.s]))return;
    const h=getH(N()),notice=getAvisPassageTimelineEntry(current);
    const closedAt=current._avisPassageAt||(notice&&notice.h)||'';
    const hour=getAvisPassageHour(current);
    const audit={at:h,by:actor,avisAt:closedAt,avisDate:current._avisPassageDate||'',avisHeure:hour,ancienStatut:current.s};
    const targets=[current].concat(IVS.filter(function(item){return item&&item._lienPilpSourceId===current.id;}));
    targets.forEach(function(item){
      if(!Array.isArray(item._avisPassageAnnulations))item._avisPassageAnnulations=[];
      item._avisPassageAnnulations.push(Object.assign({},audit));
      item._avisPassage=false;item._avisEnAttente=false;item._avisPassageClasse=false;
      item._avisPassageAnnuleAt=h;item._avisPassageAnnulePar=actor;
      if(item.s==='avis-passage'){
        item.s='terminee';
        if(!item._hFin&&hour)item._hFin=hour;
        if(/^\d{8}_\d{4}/.test(closedAt))pushTL(item,'terminee',notice&&notice.who||item.agr||actor,'Clôture initiale conservée ; avis annulé le '+h,closedAt);
      }
      item.avisIds=(item.avisIds||[]).filter(function(avisId){return avisId!==item.id&&avisId!==current.id;});
      pushTL(item,'avis-annule',actor,'Avis de passage saisi par erreur annulé ; intervention conservée clôturée',h);
      if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function'&&CURRENT_CASERNE_ID){
        _rcPendingDirty.add(_rcId(CURRENT_CASERNE_ID,PILP_IVS.includes(item)?'pilp':'iv',item.id));
        if(typeof _rcDirtyGeneration!=='undefined')_rcDirtyGeneration++;
      }
    });
    if(typeof _rcPersistPendingDirty==='function')_rcPersistPendingDirty();
    if(CD()){CD().ivs=IVS;CD().pilpIvs=PILP_IVS;}
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    saveData(true);cM();refreshOperationalInterventionViews();rAccueil();rStatsHeader();
    showToast('Avis de passage annulé. L’intervention reste clôturée.','success');
  });
}

function restaurerAvisPassage(id,scope){
  if(!isAdminModeActive()){
    showToast('Activez vos pouvoirs administrateur pour remettre un avis en attente.','warn');
    return;
  }
  const isPilp=scope==='pilp';
  const iv=(isPilp?PILP_IVS:IVS).find(function(item){return item&&item.id===id&&item._avisPassageClasse===true;});
  if(!iv){showToast('Avis classé introuvable.','warn');return;}
  confirmModal('Remettre cet avis de passage dans la liste des avis en attente ?',function(){
    const h=getH(N());
    iv._avisEnAttente=true;
    iv._avisPassageClasse=false;
    if(isPilp)iv.s='avis-passage';
    iv._avisPassageRestaureAt=h;
    iv._avisPassageRestaurePar=CU.l;
    if(!Array.isArray(iv.tl))iv.tl=[];
    iv.tl.push({s:'avis-restaure',h:h,who:CU.l,note:'Avis de passage remis en attente'});
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function'&&CURRENT_CASERNE_ID){
      _rcPendingDirty.add(_rcId(CURRENT_CASERNE_ID,isPilp?'pilp':'iv',iv.id));
      if(typeof _rcDirtyGeneration!=='undefined')_rcDirtyGeneration++;
      if(typeof _rcPersistPendingDirty==='function')_rcPersistPendingDirty();
    }
    cM();rI();rPilp();rAccueil();rStatsHeader();
    saveData(true);
    showToast('Avis de passage remis en attente.','success');
  });
}
function classerAvisPassage(id,scope){
  if(!isAdminModeActive()){
    showToast('Activez vos pouvoirs administrateur pour classer un avis de passage.','warn');
    return;
  }
  const isPilp=scope==='pilp';
  const iv=(isPilp?PILP_IVS:IVS).find(function(item){return item&&item.id===id;});
  if(!iv||(!iv._avisPassage&&iv.s!=='avis-passage')){
    showToast('Avis de passage introuvable.','warn');
    return;
  }
  if(iv._avisPassageClasse===true&&!iv._avisEnAttente&&iv.s!=='avis-passage'){
    showToast('Cet avis de passage est déjà classé.','info');
    return;
  }
  confirmModal('Classer cet avis de passage ? Il disparaîtra de la liste des avis en attente, mais restera conservé dans la fiche, le rapport et la traçabilité de l’intervention.',async function(){
    // Une action sur un ancien avis ne doit pas envoyer en même temps les autres
    // fiches restées dans la file locale (un rapport tardif peut les faire refuser).
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof PERSONNEL_ONLINE_GATE!=='undefined'&&PERSONNEL_ONLINE_GATE&&iv.s==='terminee'){
      await classerAvisPassageCible(id,isPilp);
      return;
    }
    const h=getH(N());
    const heure=getAvisPassageHour(iv);
    iv._avisEnAttente=false;
    iv._avisPassageClasse=true;
    iv._avisPassageClasseAt=h;
    iv._avisPassageClassePar=CU.l;
    if(!Array.isArray(iv.tl))iv.tl=[];
    iv.tl.push({s:'avis-classe',h:h,who:CU.l,note:'Avis de passage classé'+(heure?' (déposé à '+heure+')':'')});
    // La ligne de l'intervention est explicitement prioritaire jusqu'à la fin
    // de son envoi. Un rafraîchissement temps réel ne peut ainsi pas rétablir
    // l'avis dans la liste d'attente avec une ancienne version distante.
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcPendingDirty!=='undefined'&&typeof _rcId==='function'&&CURRENT_CASERNE_ID){
      _rcPendingDirty.add(_rcId(CURRENT_CASERNE_ID,isPilp?'pilp':'iv',iv.id));
      if(typeof _rcDirtyGeneration!=='undefined')_rcDirtyGeneration++;
      if(typeof _rcPersistPendingDirty==='function')_rcPersistPendingDirty();
    }
    if(iv.s==='avis-passage'){
      if(isPilp){
        clotAvisPilp(id);
        return;
      }
      iv.s='terminee';
      pushTL(iv,'terminee',CU.l,'Avis classé',h);
    }
    // Retirer immédiatement l'avis de la liste avant le lancement de l'envoi.
    // Le document reste dans l'intervention et dans son historique.
    cM();rI();rPilp();rAccueil();rStatsHeader();
    saveData(true);
    showToast('Avis de passage classé.','success');
  });
}
async function classerAvisPassageCible(id,isPilp){
  const actor=CU&&CU.l,station=CURRENT_CASERNE_ID,type=isPilp?'pilp':'iv';
  if(!actor||!station||!isAdminModeActive()||typeof isSessionValid==='function'&&!isSessionValid()){
    showToast('Session ou droits administrateur indisponibles. Avis inchangé.','warn');return false;
  }
  const recordId=_rcId(station,type,id);
  const inProgress=classerAvisPassageCible.enCours||(classerAvisPassageCible.enCours=new Set());
  if(inProgress.has(recordId)){showToast('Classement déjà en cours.','info');return false;}
  inProgress.add(recordId);
  let response,remote;
  try{
    response=await _agaiFetchWithTimeout(RC_REST+'?id=eq.'+encodeURIComponent(recordId)+'&select=id,caserne,type,data,deleted&limit=1',{headers:_sbHeaders},45000);
    if(!response.ok)throw new Error('Lecture serveur HTTP '+response.status);
    const rows=await response.json();remote=Array.isArray(rows)?rows[0]:null;
    if(!remote||remote.deleted||remote.caserne!==station||remote.type!==type||!remote.data||remote.data.id!==id)
      throw new Error('Avis introuvable sur le serveur');
    if(remote.data._avisPassageClasse===true&&!remote.data._avisEnAttente){
      if(_rcPendingDirty.has(recordId)){
        const local=(isPilp?PILP_IVS:IVS).find(function(item){return item&&item.id===id;});
        if(local){local._avisEnAttente=false;local._avisPassageClasse=true;
          local._avisPassageClasseAt=remote.data._avisPassageClasseAt;
          local._avisPassageClassePar=remote.data._avisPassageClassePar;
          const event=(remote.data.tl||[]).find(function(entry){return entry&&entry.s==='avis-classe'&&entry.h===remote.data._avisPassageClasseAt;});
          if(event){if(!Array.isArray(local.tl))local.tl=[];
            if(!local.tl.some(function(entry){return entry&&entry.s==='avis-classe'&&entry.h===event.h;}))local.tl.push(event);}
        }
      }else _rcReplaceLocalOperationalRecord(station,type,remote.data);
      _writeLocalCache(_buildDataObject());
      cM();rI();rPilp();rAccueil();rStatsHeader();
      showToast('Cet avis est déjà classé sur le serveur.','info');return true;
    }
    if(remote.data.s!=='terminee'||!remote.data._avisPassage||remote.data._avisEnAttente!==true)
      throw new Error('L’avis a changé sur le serveur ; actualisez sa fiche');
    if(CURRENT_CASERNE_ID!==station||!CU||CU.l!==actor||!isAdminModeActive())
      throw new Error('Session ou caserne modifiée ; avis inchangé');
    response=await _agaiFetchWithTimeout(RC_NOTICE_CLASSIFY_RPC,{
      method:'POST',headers:_sbHeaders,body:JSON.stringify({
        p_record_id:recordId,
        p_expected_record_revision:Number(remote.data._serverRevision)||0,
        p_action_id:'avis-classe:'+Date.now()+':'+String(agaiDeviceId()).slice(0,40)
      })
    },45000);
    if(!response.ok)throw new Error('Enregistrement serveur HTTP '+response.status);
    const result=await response.json();
    if(!result||!result.data||result.data._avisPassageClasse!==true||result.data._avisEnAttente!==false)
      throw new Error('Classement non confirmé par le serveur');
    if(CURRENT_CASERNE_ID!==station||!CU||CU.l!==actor)return true;
    // Une éventuelle autre saisie locale de cette fiche reste dans la file ;
    // la confirmation du classement ne l'efface pas silencieusement.
    if(_rcPendingDirty.has(recordId)){
      const local=(isPilp?PILP_IVS:IVS).find(function(item){return item&&item.id===id;});
      if(local){
        local._avisEnAttente=false;local._avisPassageClasse=true;
        local._avisPassageClasseAt=result.data._avisPassageClasseAt;
        local._avisPassageClassePar=result.data._avisPassageClassePar;
        if(!Array.isArray(local.tl))local.tl=[];
        const event=(result.data.tl||[]).find(function(entry){return entry&&entry.s==='avis-classe'&&entry.h===result.data._avisPassageClasseAt;});
        if(event&&!local.tl.some(function(entry){return entry&&entry.s==='avis-classe'&&entry.h===event.h;}))
          local.tl.push(event);
      }
    }else _rcReplaceLocalOperationalRecord(station,type,result.data);
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    _writeLocalCache(_buildDataObject());
    cM();rI();rPilp();rAccueil();rStatsHeader();
    showToast('Avis de passage classé et confirmé par le serveur.','success');
    return true;
  }catch(error){
    showToast('Avis non classé : '+String(error&&error.message||error||'réponse serveur indisponible')+'.','warn');
    return false;
  }finally{
    inProgress.delete(recordId);
  }
}
function autorisationDocumentsHTML(iv){
  if(!iv)return'';
  if(!canOpenInterventionPdfOnThisDevice())return desktopOnlyInterventionPdfMessageHTML();
  const list=Array.isArray(iv._autorisationNids)?iv._autorisationNids:(iv._autorisationData?[iv._autorisationData]:[]);
  const rows=list.map(function(data,index){
    if(!data)return'';
    const nid=interventionNids(iv)[index];
    const label=nid?[nid.nature,nid.localisation].filter(Boolean).join(' · '):iv.n;
    return '<div style="background:#fff;border:1px solid #DDD6FE;border-radius:8px;padding:8px;margin-top:6px;">'
      +'<div style="font-size:11px;font-weight:700;color:#6B3AA0;margin-bottom:6px;">'+autorisationDocumentNumberLabel(iv,index)+(label?' — '+escHtml(label):'')+'</div>'
      +'<div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn sm" style="background:#185FA5;color:#fff;" onclick="viewPdfDocument(\''+iv.id+'\',\'autorisation\','+index+')">&#x1F4CB; Autorisation</button>'
      +'<button class="btn sm" style="background:#3B6D11;color:#fff;" onclick="viewPdfDocument(\''+iv.id+'\',\'attestation\','+index+')">&#x1F4CB; Attestation</button></div></div>';
  }).join('');
  return rows;
}

// ────────────────── MODAL ──────────────────
function interventionAppelDetailValue(iv,key,value){
  const text=String(value??'');
  // Compatibilité avec les interventions ERP enregistrées avant le changement
  // de vocabulaire : la donnée technique reste intacte, seul l'affichage évolue.
  if(key==='Établissement recevant du public'&&text==='Oui — urgence')return 'Oui — prioritaire';
  if(key!=='Animaux à prendre en charge')return text;
  const animalCount=Array.isArray(iv&&iv._animauxAppel)?iv._animauxAppel.length:0;
  const isSingleAnimal=animalCount===1||(!animalCount&&!text.includes(' ; '));
  return isSingleAnimal?text.replace(/^\s*1\.\s*/,''):text;
}
function oM(id){
  dismissAppKeyboard();
  const iv=interventionById(id);if(!iv)return;
  const pilpScope=isPilpIntervention(iv);
  const showMissingVehicle=pilpScope&&iv.s!=='en-attente';
  const pilpReadOnly=isPilpReadOnlyForCurrentUser(iv);
  const isInternalReinforcement=iv._isRenfortInterneMission===true;
  // Pour un départ SDIS, la synthèse opérationnelle commence à l'acquis
  // présence et se termine à l'opération terminée. Les heures de départ et
  // de retour de l'engin restent conservées séparément pour le rapport.
  const detailStart=iv._sdis?(iv._hAcquis||iv._hDebut||''):(iv._hDebut||'');
  const detailEnd=iv._sdis?(iv._hOpTerminee||iv._hFin||''):interventionDisplayEndHHMM(iv);
  const ag=isAgres(),chef=isChef()||hasRight('Administration');
  const canSelect=canCurrentUserSelectIntervention(iv);
  const canStart=canCurrentUserStartIntervention(iv);
  const operationalActor=!pilpReadOnly&&canSelect;
  // _showAutoBtn défini globalement pour toute la fonction oM
  const _isOwnAgres_=(iv.agr===CU.l||iv._agr2===CU.l);
  // Autorisation disponible pour toutes les interventions (sauf renforts)
  const _showAutoBtn=!pilpReadOnly&&canCurrentUserManageOperationalOptions(iv)&&!iv._isRenfort;
  document.getElementById('mt').textContent=iv.n;
    // Seul le numéro APL est affiché (numérotation INT désactivée)
  const dispApl=interventionDisplayCallNumber(iv);
  const dispTransfert=iv._transfertDe?` ↩ transféré de ${CASERNES.find(cas=>cas.id===iv._transfertDe)?.nom||iv._transfertDe}`:'';
  const transferDestApl=String(iv._transfertDestId||'').match(/^APL_\d{4}_\d{6}/)?.[0]||'';
  const dispUt=iv._numberingScheme==='dual-v1'&&iv.s==='terminee'&&iv._numberFinalized!==true
    ?' · numéro définitif non confirmé'
    :iv._numCaserne?' · UT '+interventionDisplayUTNumber(iv)+(iv._numberingScheme==='dual-v1'&&iv.s==='en-cours'?' (provisoire)':''):'';
  document.getElementById('mi').textContent=dispApl+dispUt+dispTransfert;
   const bm={'en-attente':['br','En attente'],'selectionne':['bsel','Sélectionné'],'en-cours':['ba','En cours'],'terminee':['bg2','Terminée'],'annulee':['bgr','Annulée'],'avis-passage':['bp','Avis de passage'],'avis-rappel':['bp','Rappel de l’avis'],'avis-classe':['bp','Avis classé'],'avis-restaure':['binfo','Avis remis en attente'],'avis-annule':['binfo','Avis annulé par un administrateur'],'modif':['bgr','Modification'],'modif-adresse':['bgr','Adresse corrigée'],'modif-heure':['binfo','Horaire corrigé'],'modif-equipier':['binfo','Équipage corrigé'],'modif-engin':['binfo','Véhicule corrigé'],'reclasse':['bgr','Reclasé'],'releve':['binfo','Relève'],'info-compl':['binfo','ℹ️ Complément d\u2019info']};
  const[bc,bt]=iv.s==='annulee'&&iv._transfertVers?['binfo','Transférée']:bm[iv.s]||['bgr','—'];
  const sdots={'en-attente':'#E24B4A','selectionne':'var(--sel)','en-cours':'var(--amb)','terminee':'var(--grn)','avis-passage':'var(--pur)','avis-rappel':'var(--pur)','avis-classe':'#6B21A8','avis-restaure':'#2563EB','avis-annule':'#C2410C','modif':'#888','modif-adresse':'#888','modif-heure':'#C2410C','modif-equipier':'#2563EB','modif-engin':'#0F766E','reclasse':'#888','releve':'#0369A1','info-compl':'#0369A1'};
  const tlHtml=hasAdministrativeAccount()?(iv.tl||[]).map(t=>`<div class="tl-item"><div class="tl-dot" style="background:${sdots[t.s]||'#aaa'};"></div><div class="tl-info"><span class="tl-status">${bm[t.s]?bm[t.s][1]:t.s}${t.note?` — ${escHtml(t.note)}`:''}</span> <span class="tl-horo">&#x1F4C5; ${t.h}</span><div class="tl-who">${t.who}</div></div></div>`).join(''):'';
  const appelDetailEntries=iv._appelDetails&&typeof iv._appelDetails==='object'
    ?Object.entries(iv._appelDetails).filter(([key])=>(key!=='Nids à traiter'||!Array.isArray(iv._nidsAppel)||iv._nidsAppel.length!==1)&&key!=='Disponibilité du requérant')
    :[];
  const canReclassClosed=!iv._pilpSurPlace&&iv.s==='terminee'&&!pilpScope&&!pilpReadOnly&&isAdminModeActive();
  const canReclassCurrent=!iv._pilpSurPlace&&canStart&&iv.s==='en-cours'&&(iv.agr===CU.l||iv._agr2===CU.l||isAdminModeActive());
  const reclassHtml=(canReclassClosed||canReclassCurrent)?`<div class="reclass-box">
    <div class="reclass-title">${canReclassClosed?'Corriger la nature après clôture':'Reclasser la nature'}</div>
    ${canReclassClosed?'<div style="font-size:11px;color:var(--t2);margin-bottom:8px;">Cette correction sera ajoutée à l’historique sans rouvrir l’intervention.</div>':''}
    <select class="fi" id="reclass-sel" style="margin-bottom:8px;">${NAT.map(n=>`<option value="${n.l}"${n.l===iv.n?' selected':''}>${n.l}</option>`).join('')}</select>
    <button class="btn sm" onclick="reclasser('${iv.id}')">✏️ Appliquer</button>
  </div>`:'';
  const onsitePilpHtml=canReclassifyPilpOnsite(iv)?'<div class="reclass-box"><div class="reclass-title">🎯 PILP avec l’équipage sur place</div><button class="btn pilp-btn sm" style="white-space:normal;width:100%;text-align:left;" onclick="showPilpOnsiteReclassification(\''+escHtml(iv.id)+'\')">Reclasser en nid de frelons asiatiques — PILP</button></div>':iv._pilpSurPlace?'<div style="font-size:12px;color:var(--pilp);margin:8px 0;">🎯 PILP sur place · tireur enregistré : '+escHtml(interventionTeammateName(iv._pilpTireur))+'</div>':'';
  const linkedPilp=linkedPilpForSource(iv);
  const requalPilpHtml=iv.s==='en-attente'&&!pilpScope&&!iv._isRenfort&&!iv._sdis&&!iv._lienPilp&&!iv._pilpId&&!iv._isPilip
    &&iv.n==='Nid de frelons asiatiques'&&isAdminModeActive()
    ?`<div style="background:var(--pilpl);border:1.5px solid var(--pilp);border-radius:10px;padding:10px 12px;margin-bottom:10px;">
      <div style="font-size:12px;font-weight:700;color:var(--pilp);margin-bottom:6px;">🎯 Requalifier cet appel en PILP</div>
      <div style="font-size:11px;color:var(--t2);margin-bottom:8px;">Conserve l’APL et l’historique. La hauteur reste déclarative ; reconnaissance non réalisée.</div>
      <button class="btn pilp-btn sm" onclick="showPendingPilpRequalification('${iv.id}')">Requalifier en PILP</button>
    </div>`:'';
  const pendingSdisClassificationHtml=!pilpScope&&canClassifyPendingInterventionSdis(iv)
    ?`<div style="background:#EFF6FF;border:1px solid #93C5FD;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
      <div style="font-size:12px;font-weight:700;color:#1D4ED8;margin-bottom:6px;">🚑 Catégorie de l'intervention : ${iv._sdis?'SDIS':'non SDIS'}</div>
      <div style="font-size:11px;color:var(--t2);margin-bottom:8px;">Corriger avant le départ, sans créer une nouvelle intervention.</div>
      <button class="btn sm" onclick="showPendingSdisClassification('${iv.id}')">Passer en ${iv._sdis?'non SDIS':'SDIS'}</button>
    </div>`:'';
  const retroPilpHtml=iv.s==='terminee'&&!pilpScope&&!iv._isRenfort&&iv.n==='Nid de frelons asiatiques'&&isAdminModeActive()
    ?`<div style="background:var(--pilpl);border:1.5px solid var(--pilp);border-radius:10px;padding:10px 12px;margin-bottom:10px;">
      <div style="font-size:12px;font-weight:700;color:var(--pilp);margin-bottom:6px;">🎯 Intervention PILP après clôture</div>
      ${linkedPilp||iv._lienPilp
        ?`<div style="font-size:11px;color:var(--t2);">Une intervention PILP est déjà liée${linkedPilp?' : '+escHtml(interventionDisplayCallNumber(linkedPilp)):''}.</div>`
        :`<div style="font-size:11px;color:var(--t2);margin-bottom:8px;">Crée une nouvelle intervention PILP en attente, sans modifier la clôture ni le rapport existant.</div><button class="btn pilp-btn sm" onclick="showPilpForm('${iv.id}')">🎯 Créer l’intervention PILP liée</button>`}
    </div>`:'';
  let actions='';
  if(operationalActor){
    if(iv.s==='en-attente'){
      const dejaPris=iv.agr&&iv.agr!==CU.l;
      const autreAgr=dejaPris?USERS.find(u=>u.l===iv.agr):null;
      const nomAutre=autreAgr?fullName(autreAgr):(iv.agr||'');
      actions=`<div class="brow">
        ${dejaPris
          ?`<button class="btn sel-btn sm" disabled style="opacity:0.5;cursor:not-allowed;">⏳ Sélectionné par ${nomAutre}</button>`
          :`<button class="btn sel-btn sm" onclick="cS('${iv.id}','selectionne')">☑ Sélectionner</button>`
        }
        ${canAdministrativelyClosePastIntervention()?`<button class="btn gn sm" onclick="showSuperAdminDirectClosureModal('${iv.id}')">🛡️ Saisir et clôturer</button>`:''}
        ${!iv._isRenfort&&(chef||isAgres())?`<button class="btn sm" style="color:#E67E22;border-color:#E67E22;" onclick="transfererIV('${iv.id}')">&#x1F500; Transférer</button>`:''}
        ${!iv._isRenfort&&chef&&iv.n&&(iv.n.toLowerCase().includes('animal')||iv.n.toLowerCase().includes('animaux'))?`<button class="btn sm" style="color:#27AE60;border-color:#27AE60;" onclick="refugeAnimalier('${iv.id}')">&#x1F43E; Refuge animalier</button>`:''}
        ${!iv._isRenfort&&chef?`<button class="btn sm" style="color:#888;border-color:#ccc;" onclick="annulerIV('${iv.id}')">✕ Annuler</button>`:''}
      </div>`;
    } else if(iv.s==='selectionne'){
      const enCours=agresEnCours();
      const blocage=enCours&&enCours.id!==iv.id;
      // Blocage si l'intervention appartient à un autre chef d'agrès
      const autreAgres=iv.agr&&iv.agr!==CU.l&&!(iv._agr2===CU.l)&&!isAdminModeActive();
      // Sélecteur 2ème chef pour interventions échelle
      const chefPool=sortByGradeThenName(USERS.filter(u=>isChefAgresByGrade(u)&&u.l!==CU.l));
      const agr2Sel=iv._agr2||'';
      const agr2Html=iv._echelleToiture&&canCurrentUserManageOperationalOptions(iv)?`
        <div style="margin-top:8px;background:#FFF7ED;border:1px solid #FED7AA;border-radius:8px;padding:10px;">
          <div style="font-size:12px;font-weight:600;color:#92400E;margin-bottom:6px;">&#x1FA9C; 2ème chef d'agrès (optionnel)</div>
          <select class="fi" style="width:100%;" onchange="setAgr2('${iv.id}',this.value)">
            <option value="">— Aucun —</option>
            ${chefPool.map(u=>`<option value="${u.l}"${u.l===agr2Sel?' selected':''}>${fullName(u)} (${gradeAbbr(u.grade)})</option>`).join('')}
          </select>
        </div>`:''
      ;
      actions=`<div class="brow">
        ${autreAgres?`<div style="padding:6px 8px;background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;font-size:12px;color:#991B1B;">🔒 Sélectionnée par ${iv.agr}</div>`:
        `${canAdministrativelyClosePastIntervention()
          ?`<button class="btn gn sm" onclick="showSuperAdminDirectClosureModal('${iv.id}')">🛡️ Saisir et clôturer</button>`
          :canStart
            ?(canUseOperationalStartInterface()
              ?`<button class="btn am sm" onclick="cS('${iv.id}','en-cours')"${blocage?' style="opacity:.4;pointer-events:none;" title="Cl&#244;turez d&#39;abord '+enCours.id+'"':''}>▶ En cours</button>`
              :`<button class="btn sm" disabled title="Le départ est réservé aux mobiles et tablettes" style="opacity:.65;">📱 En cours : mobile/tablette</button>`)
            :`<button class="btn sm" disabled title="Demandez d’abord un renfort de personnel à une autre caserne" style="opacity:.65;">🔒 Renfort personnel requis</button>`}
        ${!iv._isRenfort&&canCurrentUserManageOperationalOptions(iv)?`<button class="btn sm" style="background:#7C3AED;color:#fff;border-color:#7C3AED;" onclick="showRenfortModal('${iv.id}',true)">&#x1F4E2; Renfort personnel</button>`:''}
        <button class="btn sm" onclick="cS('${iv.id}','en-attente')">↩ En attente</button>`}
      </div>
      ${agr2Html}
      ${blocage?`<div style="margin-top:8px;padding:8px 10px;background:var(--rl);border:1px solid var(--rd);border-radius:8px;font-size:12px;color:var(--rd);">
        ⛔ Clôturez d'abord <strong>${enCours.id}</strong>
        <button class="btn sm" style="margin-top:6px;background:var(--red);color:#fff;border-color:var(--red);width:100%;" onclick="cM();oM('${enCours.id}')">&#x1F449; Aller clôturer</button>
      </div>`:''}`;
    } else if(iv.s==='en-cours'&&canCurrentUserCloseIntervention(iv)){
      const ds=getDS(N()),hh=pad(N().getHours()),mm2=pad(N().getMinutes());
      const pilpBtn=!iv._isRenfort&&iv.n==='Nid de frelons asiatiques'?`<button class="btn pilp-btn sm" onclick="showPilpForm('${iv.id}')">&#x1F3AF; PILP</button>`:'';
      const natsEchelle=['Nid de guêpes et frelons','Nid de frelons asiatiques',"Essaim d'abeilles"];
      const echelleBtn=!iv._isRenfort&&natsEchelle.includes(iv.n)&&!iv._echelleToiture?`<button class="btn sm" style="background:#D35400;color:#fff;border-color:#D35400;" onclick="demandeEchelleToiture('${iv.id}')">&#x1FA9C; Échelle</button>`:'';
      const sdisBtn2=!iv._isRenfort&&chef&&!iv._sdis?(canUseOperationalStartInterface()?`<button class="btn sm" style="background:#1D4ED8;color:#fff;border-color:#1D4ED8;" onclick="demandeSDIS('${iv.id}')">&#x1F691; SDIS</button>`:`<button class="btn sm" disabled title="Conversion SDIS réservée au mobile ou à la tablette" style="opacity:.65;">📱 SDIS</button>`):'';
      const epaBtn=!iv._isRenfort&&chef&&!iv._epa?`<button class="btn sm" style="background:#8E44AD;color:#fff;border-color:#8E44AD;" onclick="demandeEPA('${iv.id}')">&#x1F9F0; EPA</button>`:'';
      // Bouton clôture renfort si c'est une IV de renfort UT
      const renfortCloBtn=iv._isRenfort&&!isInternalReinforcement?`<div style="background:#EDE9FE;border-radius:10px;padding:12px;margin-bottom:10px;border:2px solid #7C3AED;">
        <div style="font-size:12px;font-weight:600;color:#7C3AED;margin-bottom:6px;">&#x1F692; Renfort UT — ${iv._caserneSourceNom||''}</div>
        <div style="font-size:11px;color:var(--t2);margin-bottom:8px;">Clôturez votre partie quand votre équipage rentre à la caserne. L'intervention principale reste ouverte chez la caserne demandeuse.</div>
        <button class="btn gn" style="width:100%;" onclick="cloturerRenfort('${CURRENT_CASERNE_ID}','${iv._renfortId}')">Vérifier la clôture du renfort</button>
      </div>`:'';
      const _natExclus=["Sauvetage et capture d'animaux","Sauvetage de personne"];
      const _isOwnAgres=(iv.agr===CU.l||iv._agr2===CU.l);
      const _canSeeAuto=canCurrentUserManageOperationalOptions(iv);
      const autorisationBtn=_showAutoBtn
        ?`<button class="btn sm" style="width:100%;margin-bottom:10px;background:#8E44AD;color:#fff;border-color:#8E44AD;" onclick="showAutorisationModal('${iv.id}')">&#x1F4DD; Autorisation &amp; Attestation</button>`
        :'';
      const addNidBtn=_showAutoBtn&&natsEchelle.includes(iv.n)
        ?`<button class="btn sm" style="width:100%;margin-bottom:8px;background:#FFF7ED;color:#9A3412;border:1px dashed #F97316;font-weight:700;" onclick="showAddRecognizedNidModal('${iv.id}')">➕ Ajouter un nid découvert sur place</button>`
        :'';
      // Bouton prise en charge animal (sauvetage/capture uniquement)
      const _isAnimal=iv.n&&iv.n.toLowerCase().includes('sauvetage et capture d');
      const _showAnimalBtn=_isAnimal&&canCurrentUserManageOperationalOptions(iv)&&!iv._isRenfort;
      const _animalCount=Array.isArray(iv._prisesEnCharge)?iv._prisesEnCharge.length:Array.isArray(iv._animauxAppel)&&iv._animauxAppel.length?iv._animauxAppel.length:(iv._priseEnCharge?1:0);
      const animalBtn=_showAnimalBtn
        ?`<button class="btn sm" style="width:100%;margin-bottom:10px;background:#E67E22;color:#fff;border-color:#E67E22;" onclick="showPriseEnChargeModal('${iv.id}')">&#x1F43E; Prises en charge animaux${_animalCount?' ('+_animalCount+')':''}</button>`
        :'';
      actions=`<div class="clotbox">
        ${renfortCloBtn}
        ${iv._isRenfort&&!isInternalReinforcement?'':`${animalBtn}${addNidBtn}${autorisationBtn}
        <div style="font-size:13px;font-weight:600;margin-bottom:10px;">${isInternalReinforcement?'Clôturer le renfort':'Clôturer l’intervention'}</div>
        ${isInternalReinforcement?'':`<label class="avislbl"><input type="checkbox" id="chk-av" style="accent-color:var(--pur);" onchange="toggleAvisPassageHour(this,'avis-passage-hour','avis-passage-hour-wrap')"/>&#x1F7E3; Requérant absent — Avis de passage</label>
        <div id="avis-passage-hour-wrap" style="display:none;background:#FAF5FF;border:1px solid #D8B4FE;border-radius:9px;padding:9px 10px;margin:-2px 0 10px;">
          <label for="avis-passage-hour" style="display:block;font-size:11px;font-weight:700;color:#6B21A8;margin-bottom:5px;">Heure de dépôt dans la boîte aux lettres *</label>
          <input class="fi" type="time" id="avis-passage-hour" value="${getHHMM(N())}" style="width:100%;"/>
        </div>`}
        ${canCurrentUserCloseIntervention(iv)?(canSuperAdminOperateForAnotherChief()?`<div style="background:#EEF2FF;border:1px solid #A5B4FC;border-radius:9px;padding:10px;margin-bottom:10px;">
          <label for="superadmin-end-time" style="display:block;font-size:11px;font-weight:700;color:#3730A3;margin-bottom:5px;">Heure de retour saisie manuellement *</label>
          <input class="fi" type="time" id="superadmin-end-time" value="${getHHMM(N())}" style="width:100%;margin-bottom:8px;"/>
          <button class="btn gn" style="width:100%;" onclick="clotSuperAdmin('${iv.id}')">🛡️ Vérifier avant de clôturer pour ${escHtml(iv.agr||'le chef d’agrès')}</button>
        </div>`:`<button class="btn gn" style="width:100%;margin-bottom:10px;" onclick="clot('${iv.id}')">Vérifier avant de clôturer</button>`):`<div style="font-size:12px;color:#991B1B;background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;padding:8px;margin-bottom:10px;">🔒 Clôture réservée au chef d'agrès assigné ou à un administrateur.</div>`}
        ${canCurrentUserCloseIntervention(iv)&&!iv._followupNewId&&!iv._isRenfort?`<button class="btn sm" style="width:100%;margin-bottom:10px;background:#FFF7ED;color:#9A3412;border-color:#FDBA74;" onclick="ouvrirSuiteAdresseIntrouvable('${iv.id}')">Adresse introuvable : clôturer et créer une suite</button>`:''}
        <div style="border-top:1px solid var(--brd);padding-top:10px;margin-bottom:6px;">
          <div style="font-size:10px;font-weight:600;color:var(--t2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;">Gestion de l'équipage</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:5px;">
            <button class="btn sm" style="background:#0369A1;color:#fff;border-color:#0369A1;" onclick="showReleveModal('${iv.id}')">&#x1F504; Relève</button>
            ${iv._isRenfort?'':`<button class="btn sm" style="background:#0369A1;color:#fff;border-color:#0369A1;" onclick="showRenfortInterneModal('${iv.id}')">&#x1F3E0; Renfort interne</button>
            <button class="btn sm" style="background:#7C3AED;color:#fff;border-color:#7C3AED;" onclick="showRenfortModal('${iv.id}')">&#x1F4E2; Renfort UT</button>`}
          </div>
        </div>
        ${pilpBtn||echelleBtn||sdisBtn2||epaBtn?`<div style="border-top:1px solid var(--brd);padding-top:10px;margin-top:4px;">
          <div style="font-size:10px;font-weight:600;color:var(--t2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;">Intervention / Renfort SDIS</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:5px;">
            ${pilpBtn}${echelleBtn}${sdisBtn2}${epaBtn}
          </div>
        </div>`:''}`}
      </div>
      <div class="brow" style="margin-top:8px;">${iv._isRenfort&&!isInternalReinforcement?'':`<button class="btn sm danger" onclick="cS('${iv.id}','en-attente')">↩ Remettre en attente</button>`}</div>`;
    }
  }
  if(!pilpReadOnly&&(chef||operationalActor)&&iv.s==='avis-passage'){
    const ds=getDS(N()),hh=pad(N().getHours()),mm2=pad(N().getMinutes());
    // Bouton reprendre — visible pour le chef d'agrès qui avait l'intervention
    if(iv.agr===CU.l||isAgres()||chef){
      actions+=`<div class="clotbox" style="margin-top:10px;background:#EFF6FF;border:1px solid #BFDBFE;">
        <div style="font-size:12px;font-weight:600;color:#1D4ED8;margin-bottom:8px;">🔄 Reprendre cette intervention</div>
        ${canUseOperationalStartInterface()
          ?`<button class="btn bl" style="width:100%;" onclick="cS('${iv.id}','en-cours')">▶ Remettre en cours</button>`
          :`<button class="btn" disabled style="width:100%;opacity:.65;">📱 Reprise réservée au mobile ou à la tablette</button>`}
      </div>`;
    }
    if(isAdminModeActive()){
      actions+=`<div class="clotbox" style="margin-top:10px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:10px;">Classer l'avis de passage</div>
        <button class="btn" style="width:100%;background:#6B21A8;color:#fff;border-color:#6B21A8;" onclick="classerAvisPassage('${iv.id}','standard')">&#x1F5C3;&#xFE0F; Classer l'avis</button>
      </div>`;
    } else {
      actions+=`<div class="clotbox" style="margin-top:10px;background:var(--rl);border:1px solid var(--rd);">
        <div style="font-size:12px;color:var(--rd);">&#x1F512; Activez les pouvoirs administrateur pour classer cet avis de passage.</div>
      </div>`;
    }
  }
  const startControl=iv._departGeoControle||{};
  const offsiteAdmin=hasAdministrativeAccount()&&operationalStartOffsiteConfirmed(startControl);
  const legacyOffsiteSignal=hasAdministrativeAccount()&&startControl.horsCaserne===true&&!offsiteAdmin;
  const offsiteLat=Number(startControl.latitude),offsiteLon=Number(startControl.longitude);
  const offsiteCoords=offsiteAdmin&&Number.isFinite(offsiteLat)&&Number.isFinite(offsiteLon)
    &&Math.abs(offsiteLat)<=90&&Math.abs(offsiteLon)<=180;
  const offsiteInfo=offsiteAdmin
    ?'<div style="background:#FFF7ED;border:1px solid #FDBA74;border-radius:8px;padding:9px 12px;margin-bottom:10px;font-size:12px;color:#92400E;">'
      +'<strong>Départ pris hors caserne — contrôle administrateur</strong><br>'
      +'Distance : '+escHtml(String(startControl.distanceMetres??'—'))+' m · précision : '+escHtml(String(startControl.precisionMetres??'—'))+' m'
      +(offsiteCoords?' · <a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query='+offsiteLat+','+offsiteLon+'">Voir la position</a>':'')
      +'</div>'
    :'';
  const offsiteReviewInfo=typeof offsiteReviewPanelHTML==='function'?offsiteReviewPanelHTML(iv):'';
  const legacyOffsiteInfo=legacyOffsiteSignal
    ?'<div style="background:#EFF6FF;border:1px solid #93C5FD;border-radius:8px;padding:9px 12px;margin-bottom:10px;font-size:12px;color:#1D4ED8;">'
      +'<strong>Ancien signalement hors caserne non confirmé avec le rayon de 2 km.</strong> Distance enregistrée : '
      +escHtml(String(startControl.distanceMetres??'—'))+' m · précision : '+escHtml(String(startControl.precisionMetres??'—'))+' m. Trace conservée dans l’historique.'
      +'</div>'
    :'';
  const reportCredit=typeof reportWritingCreditWindow==='function'?reportWritingCreditWindow(iv):null;
  const reportCreditInfo=reportCredit
    ?'<div style="background:#F0FDFA;border:1px solid #99F6E4;border-radius:8px;padding:9px 12px;margin-bottom:10px;font-size:12px;color:#0F766E;">'
      +'<strong>Fin corrigée après rédaction : '+escHtml(iv._hFin)+' → '+escHtml(reportCredit.endTime)+'</strong>. '
      +reportCredit.minutes+' min comptabilisées pour l’équipage présent à la clôture. Heure initiale conservée dans la trace.'
      +'</div>'
    :'';
  document.getElementById('mb').innerHTML=`
    <div style="margin-bottom:8px;"><span class="bdg ${bc}">${bt}</span>${iv._departGeoControle&&iv._departGeoControle.degrade===true?' <span class="bdg" style="background:#FFF7ED;color:#92400E;">⚠️ Départ dégradé — position à contrôler</span>':''}${offsiteAdmin?' <span class="bdg" style="background:#FFF7ED;color:#92400E;">'+(typeof offsiteReviewFor==='function'&&offsiteReviewFor(iv)?'✓ Départ contrôlé':'⚠️ Départ hors caserne')+'</span>':''}${pilpScope?' <span class="bdg bpilp">PILP</span>':''}${iv.rappels?` <span class="bdg bp" style="${isAdminModeActive()?'cursor:pointer;':''}"${isAdminModeActive()?` title="Déjà intervenu ici ?" onclick="showInterventionsLiees('${iv.id}')"`:''}>${iv.rappels} rappel(s)</span>`:''}</div>
    ${offsiteInfo}
    ${offsiteReviewInfo}
    ${legacyOffsiteInfo}
    ${reportCreditInfo}
    ${pilpReadOnly?'<div style="background:#EFF6FF;border:1px solid #93C5FD;border-radius:8px;padding:8px 12px;font-size:12px;font-weight:600;color:#1D4ED8;margin-bottom:10px;">👁️ Consultation PILP en lecture seule</div>':''}
    ${iv._urgence?'<div style="background:#FEE2E2;border:2px solid #B91C1C;border-radius:8px;padding:10px 12px;font-size:14px;font-weight:800;color:#991B1B;margin-bottom:10px;text-align:center;">'+(iv._erp?'PRIORITAIRE — ÉTABLISSEMENT RECEVANT DU PUBLIC (ERP)':'INTERVENTION PRIORITAIRE')+(iv._prioriteMotif?'<div style="font-size:12px;font-weight:500;overflow-wrap:anywhere;">Motif : '+escHtml(iv._prioriteMotif)+'</div>':'')+'</div>':''}
    ${iv._sdis?'<div style="background:#DBEAFE;border:1px solid #93C5FD;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:700;color:#1D4ED8;margin-bottom:10px;text-align:center;">&#x1F691; INTERVENTION SDIS</div>':''}
    ${iv._historicalEntry&&hasAdministrativeAccount()?'<div style="background:#FFF7ED;border:1px solid #FDBA74;border-radius:8px;padding:10px;margin-bottom:10px;font-size:11px;line-height:1.5;">Saisie historique le '+escHtml(iv._historicalEntry.createdAt||'')+' par '+escHtml(iv._historicalEntry.createdBy||'')+' · Motif : '+escHtml(iv._historicalEntry.reason||'')+'</div>':''}
    ${iv._avisPassage?'<div style="background:#F3EAF8;border:2px solid #9B59B6;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:700;color:#6C3483;margin-bottom:10px;text-align:center;">🟣 Un avis de passage a été laissé'+(getAvisPassageDateTimeLabel(iv)?' le '+escHtml(getAvisPassageDateTimeLabel(iv)):'')+(iv._avisPassageClasse?' — classé':'')+' pour cette intervention</div>':''}
    ${iv._echelleToiture?'<div style="background:#FEF3C7;border:2px solid #F59E0B;border-radius:8px;padding:10px 12px;font-size:14px;font-weight:700;color:#92400E;margin-bottom:10px;text-align:center;">&#x26A0;&#xFE0F; INTERVENTION À FAIRE AVEC ÉCHELLE DE TOIT</div>':''}
    ${iv._epa?'<div style="background:#F3EAF8;border:2px solid #8E44AD;border-radius:8px;padding:10px 12px;font-size:14px;font-weight:700;color:#6C3483;margin-bottom:10px;text-align:center;">&#x1F9F0; INTERVENTION À FAIRE AVEC EPA</div>':''}
    <div class="mr"><div class="ml">Adresse</div><div class="mv2" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">&#x1F4CD; ${escHtml(iv.addr)}, ${escHtml(iv.com)}${iv.addrComp?' · '+escHtml(iv.addrComp):''}${!pilpReadOnly&&(isAgres()||isChef()||hasRight('Administration'))&&iv.s!=='terminee'?`<button class="btn sm" style="font-size:10px;padding:2px 7px;" onclick="editAdresse('${iv.id}')">✏️ Corriger</button>`:''}<a class="btn sm" style="font-size:10px;padding:2px 7px;background:#4285F4;color:#fff;border-color:#4285F4;text-decoration:none;" href="${escHtml(interventionMapsDirectionsUrl(iv))}" target="_blank" rel="noopener noreferrer">🗺️ Maps</a>${interventionGpsCoordinates(iv)?`<span style="font-size:11px;color:var(--t2);">GPS : ${escHtml(interventionGpsCoordinates(iv).join(', '))}</span>`:''}</div></div>
    <div class="mr"><div class="ml">Requérant</div><div class="mv2" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <span>${escHtml(iv.req||'—')}${getInterventionPhones(iv).length?' · '+getInterventionPhones(iv).map(escHtml).join(' · '):''}</span>
      ${Array.isArray(iv._additionalRequesters)&&iv._additionalRequesters.length?`<span style="font-size:12px;color:var(--t2);">Autres requérants : ${iv._additionalRequesters.map(escHtml).join(' · ')}</span>`:''}
      ${getInterventionPhones(iv).map((phone,index)=>`<button class="btn sm" style="font-size:10px;padding:2px 7px;background:#16A34A;color:#fff;border-color:#16A34A;" onclick="callRequerantMasque('${iv.id}',${index})" title="Appeler ${escHtml(phone)} en numéro masqué (non garanti selon téléphone)">📞 ${escHtml(phone)}</button>`).join('')}
      ${(iv._reqInit||iv._telInit)?`<span style="font-size:10px;color:var(--t2);font-style:italic;">(initial : ${escHtml(iv._reqInit||'')}${iv._telInit?' · '+escHtml(iv._telInit):''})</span>`:''}
      ${canEditInterventionRequester(iv)?`<button class="btn sm" style="font-size:10px;padding:2px 7px;" onclick="editRequerant('${iv.id}')">✏️ Corriger</button>`:''}
    </div></div>
    ${iv.reqDispo&&iv.reqDispo.label?`<div class="mr"><div class="ml">Disponibilité du requérant</div><div class="mv2">${reqAvailabilityBadgeHTML(iv)}</div></div>`:''}
    <div class="mr" style="padding:4px 0;">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12px;">
        ${iv.op?`<span style="color:var(--t2);">&#x260E;&#xFE0F; Op.&nbsp;<span style="font-family:monospace;font-weight:600;color:var(--tx);">${iv.op}</span></span>`:''}
        ${iv.agr?`<span style="color:var(--t2);">&#x1F3AF; Chef&nbsp;<span style="font-family:monospace;font-weight:600;color:var(--tx);">${iv.agr}</span></span>`:''}
        ${iv._agr2?`<span style="color:var(--t2);">&#x1F3AF; 2e&nbsp;<span style="font-family:monospace;font-weight:600;color:var(--tx);">${iv._agr2}</span></span>`:''}
      </div>
    </div>
    ${(()=>{
      const nn=nm(iv.n);
      const autres=[].concat(IVS||[],PILP_IVS||[]).filter(x=>x.id!==iv.id&&sameInterventionAddress(x.addr,iv.addr)&&nm(x.com)===nm(iv.com)&&nm(x.n)===nn&&x.s!=='annulee');
      if(!autres.length)return '';
      const avisN=autres.filter(x=>x._avisEnAttente).length;
      const cliquable=isAdminModeActive();
      const detail=avisN?` · <strong>${avisN}</strong> avis de passage en attente`:'';
      const lien=cliquable?' — <u>voir</u>':'';
      const onclick=cliquable?` onclick="showInterventionsLiees('${iv.id}')" style="cursor:pointer;"`:'';
      return `<div${onclick} style="background:#FEF3C7;border:1px solid #F59E0B;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:#92400E;${cliquable?'cursor:pointer;':''}">&#x26A0;&#xFE0F; <strong>${autres.length}</strong> autre${autres.length>1?'s':''} intervention${autres.length>1?'s':''} à cette adresse pour ce type${detail}${lien}</div>`;
    })()}
    ${appelDetailEntries.length?`<div class="mr"><div class="ml">Informations de l'appel</div><div class="mv2"><div style="display:flex;flex-direction:column;gap:3px;">${appelDetailEntries.map(([key,value])=>`<span style="font-size:13px;"><span style="color:var(--t2);">${escHtml(key)} :</span> <strong>${escHtml(interventionAppelDetailValue(iv,key,value))}</strong></span>`).join('')}</div></div></div>`:''}
    ${interventionRainCardHTML(iv)}
    ${(()=>{const compls=(iv.tl||[]).filter(t=>t.s==='info-compl');return compls.length?`<div class="mr"><div class="ml" style="color:#0369A1;">&#x2139;&#xFE0F; Compléments d'information</div><div class="mv2"><div style="display:flex;flex-direction:column;gap:6px;">${compls.map(t=>`<div style="background:#EFF6FF;border-left:3px solid #0369A1;border-radius:6px;padding:6px 10px;font-size:13px;"><div>${escHtml(t.note||'')}</div><div style="font-size:10px;color:var(--t2);margin-top:2px;">&#x1F4C5; ${escHtml(t.h||'')} · ${escHtml(t.who||'')}</div></div>`).join('')}</div></div></div>`:'';})()}
    ${pilpScope?`<div class="mr"><div class="ml">Informations PILP</div><div class="mv2"><div style="display:flex;flex-direction:column;gap:4px;"><span>📏 Hauteur du nid : <strong>${escHtml(pilpHeightLabel(iv))}</strong></span><span>👤 ${escHtml(pilpReconnaissanceLabel(iv))}</span><strong>${pilpAxeEtat(iv)==='disponible'?'🎯':'⚠️'} ${escHtml(pilpAxeLabel(iv))}</strong><span>🗓️ ${escHtml(pilpPeriodeLabel(iv))}</span>${canEditPilpReconnaissance(iv)?`<button class="btn sm" style="margin-top:4px;align-self:flex-start;background:#4C1D95;color:#fff;border-color:#4C1D95;" onclick="showPilpPlanningModal('${iv.id}')">✏️ Modifier hauteur et reconnaissance${canOperatePilp()?' / programmation':''}</button>`:''}</div></div></div>`:''}
    ${iv._transfertDe?`<div class="mr"><div class="ml">Transfert reçu de</div><div class="mv2" style="color:var(--amb);font-weight:500;">&#x1F500; ${CASERNES.find(c=>c.id===iv._transfertDe)?.nom||iv._transfertDe}</div></div>`:''}
    ${iv._transfertVers?`<div class="mr"><div class="ml">Transférée vers</div><div class="mv2" style="color:#1D4ED8;font-weight:700;">↪ ${escHtml(CASERNES.find(c=>c.id===iv._transfertVers)?.nom||iv._transfertVers)}${transferDestApl?' · nouvel '+escHtml(transferDestApl):''}</div></div>`:''}
    ${iv._refugeAnimalier?`<div class="mr"><div class="ml">Refuge animalier</div><div class="mv2" style="color:var(--grn);">&#x1F43E; Transmis au refuge — ${iv._refugeAnimalier}</div></div>`:''}

    ${(iv.eng||detailStart||detailEnd||showMissingVehicle)?'<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(70px,1fr));gap:8px;margin:6px 0;">'+(iv.eng?'<div style="background:var(--bg);border-radius:8px;padding:8px 10px;"><div style="font-size:10px;font-weight:600;color:var(--t2);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Engin</div><span class="bdg bb">'+iv.eng+'</span></div>':showMissingVehicle?'<div style="background:var(--bg);border-radius:8px;padding:8px 10px;"><div style="font-size:10px;font-weight:600;color:var(--t2);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Engin</div><span style="font-size:11px;color:var(--t2);">Non renseigné</span></div>':'')+(detailStart?'<div style="background:#FEF9EC;border-radius:8px;padding:8px 10px;"><div style="font-size:10px;font-weight:600;color:var(--amb);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">&#x23F1; Début</div><div style="font-weight:700;color:var(--amb);font-size:15px;">'+detailStart+'</div></div>':'')+(detailEnd?'<div style="background:#F0FAF0;border-radius:8px;padding:8px 10px;"><div style="font-size:10px;font-weight:600;color:var(--grn);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">&#x2705; Fin</div><div style="font-weight:700;color:var(--grn);font-size:15px;">'+detailEnd+'</div></div>':'')+(detailStart&&detailEnd?'<div style="background:#F0F4FF;border-radius:8px;padding:8px 10px;"><div style="font-size:10px;font-weight:600;color:var(--pur);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">&#x23F3; Durée</div><div style="font-weight:700;color:var(--pur);font-size:15px;">'+dureeHHMM(detailStart,detailEnd)+'</div></div>':'')+'</div>':''}
    ${iv._equipage1?`<div class="mr"><div class="ml">&#x1F692; ${iv._engin1||'Engin 1'}</div><div class="mv2"><div style="display:flex;flex-wrap:wrap;gap:4px;">${iv._equipage1.map(e=>{const u=USERS.find(x=>x.l===e.login);const nom=u?fullName(u):((e.prenom||e.nom)?((e.prenom||'')+' '+(e.nom||'')).trim():e.login);return'<span style="background:'+(e.renfort?'#F5F3FF':'#EEF2FF')+';color:'+(e.renfort?'#6D28D9':'#3730A3')+';border-radius:6px;padding:2px 8px;font-size:11px;">'+(e.renfort?'&#x1F692; ':'')+'<span style="font-size:9px;opacity:.7;">'+e.role+'</span> '+nom+(e.renfort&&e.caserneNom?' <span style="font-size:9px;opacity:.7;">('+e.caserneNom+')</span>':'')+'</span>';}).join('')}</div></div></div>`:''}
    ${iv._equipage2?`<div class="mr"><div class="ml">&#x1F692; ${iv._engin2||'Engin 2'}</div><div class="mv2"><div style="display:flex;flex-wrap:wrap;gap:4px;">${iv._equipage2.map(e=>{const u=USERS.find(x=>x.l===e.login);const nom=u?fullName(u):((e.prenom||e.nom)?((e.prenom||'')+' '+(e.nom||'')).trim():e.login);return'<span style="background:'+(e.renfort?'#F5F3FF':'#F0FDF4')+';color:'+(e.renfort?'#6D28D9':'#166534')+';border-radius:6px;padding:2px 8px;font-size:11px;">'+(e.renfort?'&#x1F692; ':'')+'<span style="font-size:9px;opacity:.7;">'+e.role+'</span> '+nom+(e.renfort&&e.caserneNom?' <span style="font-size:9px;opacity:.7;">('+e.caserneNom+')</span>':'')+'</span>';}).join('')}</div></div></div>`:''}
    ${pilpScope&&iv.s==='terminee'&&!iv._equipage1?'<div style="background:#FFF7ED;border:1px solid #FDBA74;border-radius:8px;padding:8px 10px;margin:6px 0;font-size:11px;color:#9A3412;">Ancienne fiche PILP : l’équipage n’avait pas été enregistré par la version utilisée lors du départ.</div>':''}
    ${linkedInternalReinforcementsHTML(iv)}
    ${interventionInternalReinforcements(iv).length?`<div class="mr"><div class="ml" style="color:#047857;">🏠 Renforts internes</div><div class="mv2"><div style="display:flex;flex-direction:column;gap:6px;">${interventionInternalReinforcements(iv).map((renfort,index)=>'<div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;padding:8px 10px;"><div style="font-size:11px;font-weight:700;color:#047857;margin-bottom:5px;">Renfort interne '+(index+1)+' · '+(renfort.engin||'Véhicule à corriger')+' · '+(renfort.hDebut||'')+'</div><div style="display:flex;flex-wrap:wrap;gap:4px;">'+(renfort.equipage||[]).map(e=>{const u=USERS.find(x=>x.l===e.login);return'<span style="background:#fff;color:#065F46;border:1px solid #A7F3D0;border-radius:6px;padding:2px 8px;font-size:10px;"><span style="opacity:.75;">'+(e.role||'Agent')+'</span> '+(u?fullName(u):e.login)+'</span>';}).join('')+'</div></div>').join('')}</div></div></div>`:''}
    ${(iv._releves&&iv._releves.filter(r=>!r.isRenfort&&!r.isRenfortInterne).length)?`<div class="mr"><div class="ml" style="color:#0369A1;">&#x1F504; Relèves</div><div class="mv2"><div style="display:flex;flex-direction:column;gap:6px;">${iv._releves.filter(r=>!r.isRenfort&&!r.isRenfortInterne).map((r,ri)=>{
      const originalReleveIndex=iv._releves.indexOf(r);
      const enAttenteRetour=r.ancienEquipage.filter(e=>!e.hRetour);
      const rentres=r.ancienEquipage.filter(e=>e.hRetour);
      return'<div style="background:#F0F9FF;border-radius:8px;padding:8px 10px;border:1px solid #BAE6FD;">'
        +'<div style="font-size:10px;font-weight:600;color:#0369A1;margin-bottom:4px;">Relève n°'+(ri+1)+' — '+r.hReleve+'</div>'
        +'<div style="display:flex;flex-wrap:wrap;gap:3px;margin-bottom:4px;">'
        +r.nouvelEquipage.map(e=>{const u=USERS.find(x=>x.l===e.login);return'<span style="background:#DBEAFE;color:#1D4ED8;border-radius:5px;padding:2px 7px;font-size:10px;"><span style="opacity:.7;">'+e.role+'</span> '+(u?fullName(u):e.login)+'</span>';}).join('')
        +'</div>'
        +(enAttenteRetour.length?'<div style="font-size:10px;color:#854F0B;margin-top:4px;display:flex;align-items:center;flex-wrap:wrap;gap:6px;">En route retour : <span>'+enAttenteRetour.map(e=>{const u=USERS.find(x=>x.l===e.login);return u?fullName(u):e.login;}).join(', ')+'</span>'+(iv.agr===CU.l||iv._agr2===CU.l||enAttenteRetour.some(e=>e.login===CU.l)?'<button class="btn sm" style="font-size:9px;padding:1px 6px;background:#0369A1;color:#fff;" onclick="confirmerRetour(\''+iv.id+'\','+originalReleveIndex+',\'\')">&#x2705; Retour caserne (tous)</button>':'')+'</div>':'')
        +(rentres.length?'<div style="font-size:10px;color:#3B6D11;margin-top:2px;">Rentrés : '+rentres.map(e=>{const u=USERS.find(x=>x.l===e.login);return(u?fullName(u):e.login)+' ('+e.hRetour+')';}).join(', ')+'</div>':'')
        +'</div>';
    }).join('')}</div></div></div>`:''}
    ${(iv._releves&&iv._releves.filter(r=>r.isRenfort&&!r.isRenfortInterne).length)?`<div class="mr"><div class="ml" style="color:#7C3AED;">&#x1F692; Renforts UT présents</div><div class="mv2"><div style="display:flex;flex-direction:column;gap:6px;">${iv._releves.filter(r=>r.isRenfort&&!r.isRenfortInterne).map(r=>{
      const cas=CASERNES.find(x=>x.id===r.caserneRenfort);
      const casNom=cas?cas.nom:r.caserneRenfort;
      return'<div style="background:#F5F3FF;border-radius:8px;padding:8px 10px;border:1px solid #DDD6FE;">'
        +'<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">'
        +(r.enginRenfort?'<span class="bdg bb">'+r.enginRenfort+'</span>':'')
        +'<span style="font-size:11px;font-weight:600;color:#7C3AED;">'+casNom+'</span>'
        +'<span style="font-size:10px;color:var(--t2);margin-left:auto;">depuis '+r.hReleve+'</span>'
        +'</div>'
        +'<div style="display:flex;flex-wrap:wrap;gap:3px;">'
        +r.nouvelEquipage.map(e=>{const u=USERS.find(x=>x.l===e.login);return'<span style="background:#EDE9FE;color:#5B21B6;border-radius:5px;padding:2px 7px;font-size:10px;"><span style="opacity:.7;">'+e.role+'</span> '+(u?fullName(u):e.login)+'</span>';}).join('')
        +'</div></div>';
    }).join('')}</div></div></div>`:''}

    ${(iv._renforts&&iv._renforts.length)?`<div class="mr"><div class="ml" style="color:#7C3AED;">&#x1F4E2; Renforts UT demandés</div><div class="mv2"><div style="display:flex;flex-direction:column;gap:6px;">${iv._renforts.map(r=>{
      const canCancel=r.statut!=='annule'&&r.statut!=='termine';
      // Récupérer le statut réel depuis chaque caserne destinataire
      const destDetails=r.destinataires.map(function(cid){
        const c=CASERNES.find(function(x){return x.id===cid;});
        const rDest=(CASERNE_DATA[cid]?.renforts||[]).find(function(x){return x.id===r.id;});
        const statDest=rDest?rDest.statut:r.statut;
        const reponduPar=rDest?.reponduPar||'';
        const hReponse=rDest?.hReponse||'';
        const statColors={'en-attente':'#854F0B','accepte':'#3B6D11','en-cours':'#185FA5','termine':'#3B6D11','refuse':'#E24B4A','annule':'#888'};
        const statLabels={'en-attente':'Demande en cours','accepte':'Accept\u00e9','en-cours':'En cours','termine':'Termin\u00e9','refuse':'Refus\u00e9','annule':'Annul\u00e9'};
        const canCancelDest=statDest==='en-attente'; // annulation seulement si pas encore répondu
        const statDisplay=statDest==='en-attente'?'Demande en cours':statLabels[statDest]||statDest;
        return'<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:5px 8px;background:#fff;border-radius:6px;border:1px solid #E9D5FF;">'
          +'<span style="font-size:12px;font-weight:500;flex:1;">'+(c?c.nom:cid)+'</span>'
          +'<span style="font-size:10px;font-weight:600;background:'+(statColors[statDest]||'#666')+';color:#fff;border-radius:5px;padding:1px 7px;">'+statDisplay+'</span>'
          +(reponduPar?'<span style="font-size:10px;color:var(--t2);">par '+reponduPar+(hReponse?' à '+hReponse:'')+'</span>':'')
          +(canCancelDest?'<button class="btn sm" style="font-size:9px;padding:1px 6px;color:#E24B4A;border-color:#E24B4A;" onclick="annulerRenfortUT(\''+iv.id+'\',\''+r.id+'\',\''+cid+'\')">✕</button>':'')
          +'</div>';
      }).join('');
      return'<div style="background:#F5F3FF;border-radius:8px;padding:8px 10px;border:1px solid #DDD6FE;">'
        +'<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">'
        +'<span style="font-size:11px;font-weight:600;color:#7C3AED;">'+(r.type==='complet'?'&#x1F692; Renfort complet':'&#x1F465; Renfort personnel')+'</span>'
        +'<span style="font-size:10px;color:var(--t2);">'+r.hDemande+'</span>'
        +(canCancel?'<button class="btn sm" style="font-size:9px;padding:1px 8px;color:#E24B4A;border-color:#E24B4A;margin-left:auto;" onclick="annulerRenfort(\''+iv.id+'\',\''+r.id+'\')">✕ Annuler tout</button>':'<span style="font-size:10px;color:#888;margin-left:auto;">Annulé</span>')
        +'</div>'
        +(r.note?'<div style="font-size:10px;color:var(--t2);margin-bottom:5px;">'+r.note+'</div>':'')
        +destDetails
        +'</div>';
    }).join('')}</div></div></div>`:''}
    ${iv._isRenfort?`<div class="mr"><div class="ml" style="color:${isInternalReinforcement?'#047857':'#7C3AED'};">&#x1F692; ${isInternalReinforcement?'Renfort interne':'Mode Renfort UT'}</div><div class="mv2" style="font-size:12px;background:${isInternalReinforcement?'#ECFDF5':'#F5F3FF'};border-radius:8px;padding:8px 12px;border:1px solid ${isInternalReinforcement?'#A7F3D0':'#DDD6FE'};"><span style="font-weight:600;color:${isInternalReinforcement?'#047857':'#7C3AED'};">${isInternalReinforcement?'Renfort lié à '+(iv._sourceInterventionNumber||iv._ivSourceId||'l’intervention principale'):'Renfort pour '+(iv._caserneSourceNom||iv._caserneSource||'')}</span><br><span style="font-size:11px;color:var(--t2);">${isInternalReinforcement?'Cette mission dispose de son propre véhicule, de son équipage et de son rapport de renfort.':'Votre caserne est intervenue en renfort sur cette intervention.'}</span></div></div>`:''}
    ${iv.det?`<div class="mr"><div class="ml">Détails</div><div class="mv2">${escHtml(iv.det)}</div></div>`:''}
    ${iv.s==='terminee'&&(iv._crTexte||iv._compteRendu)&&(isInterventionReportChef(iv,CU.l)||agentInIV(iv,CU.l)||hasAdministrativeAccount())?`<div class="mr"><div class="ml" style="color:#0F766E;">&#x1F4CB; Compte rendu${iv._crValide?' &#x1F512;':''}</div><div class="mv2" style="white-space:pre-wrap;font-size:12px;background:#F0FDFA;border-radius:8px;padding:8px 10px;border:1px solid #99F6E4;">${iv._crTexte||iv._compteRendu}</div></div>`:''}
    ${sdisPersonnelRenfortSectionHTML(iv)}
    ${iv.s==='terminee'&&(isInterventionReportChef(iv,CU.l)||hasAdministrativeAccount())?`<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 2px 0;">
      ${!pilpReadOnly?`<button class="btn sm" style="background:#0F766E;color:#fff;border-color:#0F766E;" onclick="showCompteRenduModal('${iv.id}')">${iv._crValide?'&#x1F512; Voir':iv._crTexte||iv._compteRendu?'&#x270F;&#xFE0F; Modifier':'&#x1F4CB; Rédiger le compte rendu'}</button>`:''}
      ${canOpenInterventionPdfOnThisDevice()?`<button class="btn sm" style="background:#C0392B;color:#fff;" onclick="voirRapportIntervention('${iv.id}')">&#x1F5A8; Rapport PDF</button>`:''}
    </div>`:``}    <div class="msep"></div>
    ${(iv._pdfAutorisation||iv._pdfAttestation||iv._autorisationData||(Array.isArray(iv._autorisationNids)&&iv._autorisationNids.some(Boolean)))&&_showAutoBtn&&(iv.agr===CU.l||iv._agr2===CU.l||isAdminModeActive())?`<div style="background:#F5F3FF;border:1px solid #DDD6FE;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
      <div style="font-size:11px;font-weight:700;color:#6B3AA0;margin-bottom:8px;">&#x1F4DD; Documents autorisation / attestation</div>
      ${autorisationDocumentsHTML(iv)}
    </div>`:''}
    ${iv._avisPassage&&(iv.agr===CU.l||iv._agr2===CU.l||hasAdministrativeAccount()||(pilpScope&&hasRight('Prise d\'appel')))?`<div style="background:#FAF5FF;border:1px solid #D8B4FE;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
      <div style="font-size:11px;font-weight:700;color:#6B21A8;margin-bottom:8px;">&#x1F4EC; Avis de passage${getAvisPassageDateTimeLabel(iv)?' — déposé le '+escHtml(getAvisPassageDateTimeLabel(iv)):''}${iv._avisPassageClasse?' — classé':''}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">${canOpenInterventionPdfOnThisDevice()?`<button class="btn sm" style="background:#7E22CE;color:#fff;border-color:#7E22CE;" onclick="viewAvisPassageDocument('${iv.id}')">&#x1F4CB; Voir l'avis de passage</button>`:desktopOnlyInterventionPdfMessageHTML()}${pilpScope&&iv._avisEnAttente&&hasRight('Prise d\'appel')?`<button class="btn sm" style="background:#1D4ED8;color:#fff;border-color:#1D4ED8;" onclick="cM();reprendreAvisPassage('${iv.id}')">Reprendre cet avis</button>`:''}${isAdminModeActive()&&iv._avisEnAttente?`<button class="btn sm" style="background:#6B21A8;color:#fff;border-color:#6B21A8;" onclick="classerAvisPassage('${iv.id}','${pilpScope?'pilp':'standard'}')">&#x1F5C3;&#xFE0F; Classer</button>`:''}${isAdminModeActive()&&iv._avisPassageClasse===true&&!iv._avisEnAttente?`<button class="btn sm" style="background:#fff;color:#6B21A8;border-color:#A855F7;" onclick="restaurerAvisPassage('${iv.id}','${pilpScope?'pilp':'standard'}')">↩ Remettre en attente</button>`:''}</div>
    </div>`:''}
    ${avisPassageCancellationButtonHTML(iv,pilpScope?'pilp':'standard')}
    ${(!pilpReadOnly&&['en-attente','selectionne','en-cours'].includes(iv.s)&&(hasRight('Interventions')||isAgres()||isChef()||isAdminModeActive()))?`<button class="btn sm" style="width:100%;margin-bottom:8px;background:#0369A1;color:#fff;border-color:#0369A1;" onclick="showComplementModal('${iv.id}')">&#x2139;&#xFE0F; Compléter : ERP, information, téléphone ou disponibilité</button>`:''}
    ${hasAdministrativeAccount()?`<details style="background:var(--bg);border-radius:10px;margin-bottom:8px;" id="tl-details-${iv.id}">
      <summary style="font-size:11px;font-weight:600;color:var(--t2);text-transform:uppercase;letter-spacing:.04em;padding:10px 12px;cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;">
        Historique des statuts <span style="font-size:10px;background:var(--brd);border-radius:10px;padding:1px 7px;color:var(--t2);font-weight:400;">${(iv.tl||[]).length}</span>
      </summary>
      <div style="padding:0 12px 10px 12px;">${tlHtml||'<div style="font-size:12px;color:var(--t2);">Aucun historique.</div>'}</div>
    </details>`:''}
    ${pendingSdisClassificationHtml}${requalPilpHtml}${retroPilpHtml}${onsitePilpHtml}${reclassHtml}${operationalScheduleWarningHTML(iv)}${actions}`;
  document.getElementById('mo').style.display='flex';
}
function setAgr2(ivId,login){
  const iv=interventionById(ivId);if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La modification du second chef d’agrès'))return;
  if(login){
    const conflict=findActivePersonnelConflict(login,ivId);
    if(conflict){
      showOperationalConflict('personnel',login,conflict);
      oM(ivId);
      return;
    }
  }
  const old2=iv._agr2;
  iv._agr2=login||null;
  // Tracer dans la timeline
  if(login&&login!==old2){
    const u2=USERS.find(u=>u.l===login);
    const nom2=u2?fullName(u2):login;
    pushTL(iv,'selectionne',CU.l+' + '+nom2+' (2\u00e8me chef)');
  }
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  refreshOperationalInterventionViews();oM(ivId);
}
let _modalLocked = false;
function cM(){
  if(_modalLocked)return;
  dismissAppKeyboard();
  if(typeof closeLargeSignature==='function')closeLargeSignature();
  const mo=document.getElementById('mo'),panel=mo&&mo.querySelector('.mod');
  if(mo&&mo.classList.contains('cr-modal-overlay'))window._activeReportDraftIvId=null;
  deactivateMobileModalField();
  if(mo)mo.style.display='none';
  if(mo)mo.classList.remove('cr-modal-overlay','pec-modal-overlay','pec-form-active','autorisation-modal-overlay');
  if(mo)mo.classList.remove('address-edit-modal');
  if(panel)panel.scrollTop=0;
}
window._activeMobileModalFieldId='';
function keepMobileModalFieldVisible(){
  const fieldId=window._activeMobileModalFieldId;
  const field=fieldId&&document.getElementById(fieldId);
  const overlay=document.getElementById('mo');
  if(!field||!overlay||!overlay.classList.contains('keyboard-aware-modal'))return;
  const scrollHost=field.closest&&field.closest('.pec-form-scroll');
  if(scrollHost){
    const fieldRect=field.getBoundingClientRect(),hostRect=scrollHost.getBoundingClientRect();
    const viewport=window.visualViewport;
    const viewportBottom=viewport?viewport.offsetTop+viewport.height:window.innerHeight;
    const visibleBottom=Math.min(hostRect.bottom,viewportBottom);
    const margin=16;
    if(fieldRect.bottom>visibleBottom-margin){
      scrollHost.scrollTop+=fieldRect.bottom-(visibleBottom-margin);
    }else if(fieldRect.top<hostRect.top+margin){
      scrollHost.scrollTop-=hostRect.top+margin-fieldRect.top;
    }
    return;
  }
  try{field.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});}catch(e){field.scrollIntoView();}
}
function activateMobileModalField(fieldId){
  const overlay=document.getElementById('mo');
  const field=document.getElementById(fieldId);
  if(!overlay||!field)return;
  window._activeMobileModalFieldId=fieldId;
  overlay.classList.add('keyboard-aware-modal');
  const keep=function(){setTimeout(keepMobileModalFieldVisible,80);};
  field.addEventListener('focus',function(){keep();setTimeout(keepMobileModalFieldVisible,350);},{passive:true});
  field.addEventListener('input',keep,{passive:true});
  requestAnimationFrame(keep);
}
function deactivateMobileModalField(){
  const overlay=document.getElementById('mo');
  window._activeMobileModalFieldId='';
  if(overlay)overlay.classList.remove('keyboard-aware-modal');
}
function registerMobileModalFields(root){
  const overlay=document.getElementById('mo');
  if(!overlay||!root)return;
  overlay.classList.add('keyboard-aware-modal');
  root.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]),textarea,select').forEach(function(field){
    if(!field.id)return;
    const keep=function(){
      window._activeMobileModalFieldId=field.id;
      setTimeout(keepMobileModalFieldVisible,80);
      setTimeout(keepMobileModalFieldVisible,350);
    };
    field.addEventListener('focus',keep,{passive:true});
    field.addEventListener('input',keep,{passive:true});
  });
}
// Tous les formulaires du panneau partagé utilisent le viewport visible quand
// le clavier mobile s'ouvre, même si leur écran n'a pas d'enregistrement dédié.
let _mobileModalGeneratedField=0;
document.addEventListener('focusin',function(event){
  if(window.innerWidth>900)return;
  const overlay=document.getElementById('mo');
  const field=event.target;
  if(!overlay||overlay.style.display==='none'||!overlay.contains(field)
    ||!field.matches||!field.matches('input:not([type="checkbox"]):not([type="radio"]),textarea,select'))return;
  if(!field.id)field.id='mobile-modal-field-'+(++_mobileModalGeneratedField);
  window._activeMobileModalFieldId=field.id;
  overlay.classList.add('keyboard-aware-modal');
  setTimeout(keepMobileModalFieldVisible,80);
});
function prepareAnimalModal(formActive){
  const overlay=document.getElementById('mo');
  if(!overlay)return;
  deactivateMobileModalField();
  overlay.classList.add('pec-modal-overlay');
  overlay.classList.toggle('pec-form-active',!!formActive);
  if(formActive)overlay.classList.add('keyboard-aware-modal');
}
function openModalAtTop(focusId){
  const mo=document.getElementById('mo'),panel=mo&&mo.querySelector('.mod');
  if(!mo)return;
  mo.style.display='flex';
  const reset=function(){
    if(panel)panel.scrollTop=0;
    const body=document.getElementById('mb');if(body)body.scrollTop=0;
  };
  reset();
  requestAnimationFrame(function(){
    reset();
    if(focusId){
      const field=document.getElementById(focusId);
      if(field){try{field.focus({preventScroll:true});}catch(err){field.focus();}reset();}
    }
  });
}

let _modalScrollY=0;
function syncModalBackgroundLock(){
  const mo=document.getElementById('mo'),iframeModal=document.getElementById('iframe-modal');
  const isOpen=(mo&&getComputedStyle(mo).display!=='none')||(iframeModal&&getComputedStyle(iframeModal).display!=='none');
  const root=document.documentElement,body=document.body;
  if(isOpen&&!root.classList.contains('modal-scroll-locked')){
    _modalScrollY=window.scrollY||window.pageYOffset||0;
    root.classList.add('modal-scroll-locked');
    body.style.top=(-_modalScrollY)+'px';
  }else if(!isOpen&&root.classList.contains('modal-scroll-locked')){
    root.classList.remove('modal-scroll-locked');
    body.style.removeProperty('top');
    window.scrollTo(0,_modalScrollY);
  }
}
requestAnimationFrame(function(){
  ['mo','iframe-modal'].forEach(function(id){
    const el=document.getElementById(id);
    if(el)new MutationObserver(syncModalBackgroundLock).observe(el,{attributes:true,attributeFilter:['style','class']});
  });
  syncModalBackgroundLock();
});

function agresEnCours(){
  // La règle 1 seul en-cours s'applique dès que l'utilisateur est chef d'agrès OU tireur PILP,
  // quels que soient ses autres droits (chef, admin...).
  if(!isAgres()&&!isTireurPILP())return null;
  const ivNorm=IVS.find(v=>v.s==='en-cours'&&(v.agr===CU.l||v._agr2===CU.l)&&!v._isPilip);
  if(ivNorm)return ivNorm;
  const ivPilp=PILP_IVS.find(v=>v.s==='en-cours'&&(v.agr===CU.l||v._agr2===CU.l));
  return ivPilp||null;
}
function showBlockModal(enCours){
  document.getElementById('mt').textContent='Action bloquée';
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML=`
    <div style="padding:14px;background:var(--rl);border:1.5px solid var(--rd);border-radius:12px;">
      <div style="font-size:14px;font-weight:700;color:var(--rd);margin-bottom:8px;">⛔ Intervention déjà en cours</div>
      <div style="font-size:13px;color:var(--rd);margin-bottom:12px;">
        Vous avez déjà une intervention en cours.<br>
        Vous devez la clôturer avant d'en commencer une nouvelle.
      </div>
      <div style="background:#fff;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:12px;border:1px solid var(--brd);">
        <strong>${enCours.id}</strong> — ${enCours.n}<br>
        <span style="color:var(--t2);">&#x1F4CD; ${enCours.com}</span>
      </div>
      <button class="btn sm" style="background:var(--red);color:#fff;border-color:var(--red);width:100%;margin-bottom:8px;" onclick="cM();oM('${enCours.id}')">&#x1F449; Clôturer ${enCours.id}</button>
      <button class="mclose" onclick="cM()">Annuler</button>
    </div>`;
  document.getElementById('mo').style.display='flex';
}
const OPERATIONAL_START_RADIUS_METERS=2000;
const OPERATIONAL_START_GRACE_MINUTES=15;
const OPERATIONAL_START_MAX_GPS_UNCERTAINTY_METERS=500;
const OPERATIONAL_START_OFFSITE_MAX_ACCURACY_METERS=250;
const OPERATIONAL_START_DENIED_MESSAGE='Impossible de passer cette intervention « En cours ».';
const _operationalStartAuthorizations={};
const _operationalStartLocationPending=new Set();
const _operationalStartDegradedEligibility={};
function operationalStartGeolocationEnabled(caserneId){
  if((typeof isChefCorps==='function'&&isChefCorps())||(CU&&CU.appRole==='chef_corps'))return false;
  const id=caserneId||CURRENT_CASERNE_ID;
  const caserne=CASERNES.find(function(item){return item.id===id;});
  const data=CASERNE_DATA[id]||{};
  if(data._operationalStartGeolocationEnabled!==undefined)return data._operationalStartGeolocationEnabled!==false;
  return !(caserne&&caserne._operationalStartGeolocationEnabled===false);
}
function canUseOperationalStartDevice(){
  if(typeof navigator==='undefined')return false;
  if(navigator.userAgentData&&navigator.userAgentData.mobile===true)return true;
  const ua=String(navigator.userAgent||'');
  if(/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle/i.test(ua))return true;
  // Depuis iPadOS 13, Safari peut se présenter comme un Mac.
  return /Macintosh/i.test(ua)&&Number(navigator.maxTouchPoints||0)>1;
}
function canOpenInterventionPdfOnThisDevice(){
  return !canUseOperationalStartDevice();
}
function requireInterventionPdfDesktop(){
  if(canOpenInterventionPdfOnThisDevice())return true;
  showToast('Les documents PDF des interventions sont consultables uniquement sur ordinateur.','warn');
  return false;
}
function desktopOnlyInterventionPdfMessageHTML(){
  return '<span style="font-size:11px;color:var(--t2);padding:4px 0;">PDF consultable uniquement sur ordinateur.</span>';
}
function hasSuperAdminOperationalStartOverride(){
  return GLOBAL_ROLE==='superadmin'&&typeof isSuperAdmin==='function'&&isSuperAdmin();
}
function canSuperAdminOperateForAnotherChief(){
  return hasSuperAdminOperationalStartOverride()&&isAdminModeActive();
}
function canAdministrativelyClosePastIntervention(){
  if(canSuperAdminOperateForAnotherChief())return true;
  const station=CASERNES.find(function(item){return item&&item.id===CURRENT_CASERNE_ID;});
  return !!(station&&station.retroactiveInterventionsEnabled===true&&CU
    &&CU.appRole==='administrateur_caserne'&&isAdminModeActive());
}
function canUseOperationalStartInterface(){
  return canUseOperationalStartDevice()||hasSuperAdminOperationalStartOverride();
}
function operationalDistanceMeters(lat1,lon1,lat2,lon2){
  const rad=Math.PI/180,dLat=(lat2-lat1)*rad,dLon=(lon2-lon1)*rad;
  const a=Math.sin(dLat/2)*Math.sin(dLat/2)+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dLon/2)*Math.sin(dLon/2);
  return 6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
function operationalStartPositionAccepted(distance,accuracy){
  const measuredDistance=Math.max(0,Number(distance)||0),measuredAccuracy=Math.max(0,Number(accuracy)||0);
  if(measuredDistance<=OPERATIONAL_START_RADIUS_METERS)return true;
  // Sur certains téléphones, notamment lorsque la position précise n'est pas
  // encore stabilisée, le navigateur fournit un point central éloigné mais un
  // rayon d'incertitude fiable. La présence est acceptée uniquement lorsque ce
  // rayon recoupe réellement le périmètre de 2 km de la caserne.
  return measuredAccuracy>0&&measuredAccuracy<=OPERATIONAL_START_MAX_GPS_UNCERTAINTY_METERS&&Math.max(0,measuredDistance-measuredAccuracy)<=OPERATIONAL_START_RADIUS_METERS;
}
function operationalStartOffsiteEvidence(position,distance,accuracy){
  const coords=position&&position.coords||{};
  const measuredAt=Number(position&&position.timestamp)||0;
  const age=Date.now()-measuredAt;
  return Number.isFinite(coords.latitude)&&Number.isFinite(coords.longitude)
    &&Number.isFinite(distance)&&Number.isFinite(accuracy)
    &&accuracy>0&&accuracy<=OPERATIONAL_START_OFFSITE_MAX_ACCURACY_METERS
    // La même limite de 2 km sert à autoriser ET à signaler le départ.
    // Le point doit être au-delà du rayon même en tenant compte de sa précision.
    &&distance>OPERATIONAL_START_RADIUS_METERS+accuracy
    &&measuredAt>0&&age>=0&&age<=30000;
}
function operationalStartOffsiteConfirmed(control){
  if(!control||control.horsCaserne!==true)return false;
  const distance=control.distanceMetres,accuracy=control.precisionMetres;
  // Les anciennes traces sans mesure restent à contrôler, sans être masquées.
  if(distance==null||accuracy==null)return true;
  const measuredDistance=Number(distance),measuredAccuracy=Number(accuracy);
  if(!Number.isFinite(measuredDistance)||!Number.isFinite(measuredAccuracy)||measuredAccuracy<0)return true;
  return measuredDistance>OPERATIONAL_START_RADIUS_METERS+measuredAccuracy;
}
function operationalStartMeasurementScore(distance,accuracy){
  const measuredDistance=Math.max(0,Number(distance)||0),measuredAccuracy=Math.max(0,Number(accuracy)||0);
  const usableAccuracy=measuredAccuracy>0&&measuredAccuracy<=OPERATIONAL_START_MAX_GPS_UNCERTAINTY_METERS?measuredAccuracy:0;
  return Math.max(0,measuredDistance-usableAccuracy);
}
function operationalStartChainWithinGrace(previous){
  if(!previous||previous.s!=='terminee')return false;
  const end=interventionOperationalBounds(previous).end;
  const delay=N().getTime()-end;
  return Number.isFinite(end)&&delay>=0&&delay<=OPERATIONAL_START_GRACE_MINUTES*60*1000;
}
function operationalStartSameCrewAndVehicle(previous,chief,secondChief,crew1,crew2,vehicle1,vehicle2){
  if(!previous||!vehicle1)return false;
  const previousCrew=interventionCrewSignature(previous);
  return !!previousCrew
    &&previousCrew===interventionCrewSignature({agr:chief,_agr2:secondChief},crew1,crew2)
    &&nm(previous._engin1||previous.eng)===nm(vehicle1)
    &&nm(previous._engin2||'')===nm(vehicle2||'');
}
function recentFinishedInterventionForChef(login,excludeId){
  const now=N().getTime(),maxDelay=OPERATIONAL_START_GRACE_MINUTES*60*1000;
  return [].concat(IVS||[],PILP_IVS||[]).map(function(item){
    if(!item||item.id===excludeId||item.s!=='terminee')return null;
    // Le conducteur de la mission précédente peut devenir chef d'agrès
    // sans que l'équipage ait changé.
    const crew=[].concat(item._equipage1||[],item._equipage2||[]);
    const involved=item.agr===login||item._agr2===login||crew.some(function(member){return member&&member.login===login;});
    if(!involved)return null;
    const bounds=interventionOperationalBounds(item),delay=now-bounds.end;
    return Number.isFinite(bounds.end)&&delay>=0&&delay<=maxDelay?{iv:item,end:bounds.end,delay:delay}:null;
  }).filter(Boolean).sort(function(a,b){return b.end-a.end;})[0]||null;
}
function previousRouteInterventionForStart(iv,login){
  if(!iv||!iv._routeBatchId)return null;
  const order=Number(iv._routeOrder)||0;
  return [].concat(IVS||[],PILP_IVS||[]).filter(function(candidate){
    if(!candidate||candidate.id===iv.id||candidate.s!=='terminee'||candidate._routeBatchId!==iv._routeBatchId)return false;
    if(candidate.agr!==login&&candidate._agr2!==login)return false;
    const candidateOrder=Number(candidate._routeOrder)||0;
    return candidateOrder>0&&(!order||candidateOrder<order)&&!!candidate._hFin;
  }).sort(function(a,b){return (Number(b._routeOrder)||0)-(Number(a._routeOrder)||0);})[0]||null;
}
function prepareRouteChainedOperationalStart(iv){
  const previous=previousRouteInterventionForStart(iv,CU&&CU.l);
  if(!operationalStartChainWithinGrace(previous))return null;
  _pendingNextInterventionStarts[iv.id]=previous._hFin;
  iv._chainPreviousInterventionId=previous.id;
  return previous;
}
function prepareOperationalChainedStart(iv){
  if(!iv)return null;
  const interrupted=(IVS||[]).includes(iv)?findInterruptedDepartureHandoff(CU&&CU.l,iv.id):null;
  if(interrupted)return null;
  if(_pendingNextInterventionStarts[iv.id]){
    const source=iv._chainPreviousInterventionId?interventionById(iv._chainPreviousInterventionId):null;
    if(operationalStartChainWithinGrace(source)){
      return {iv:source,reason:'enchaînement confirmé',sourceId:source.id};
    }
    delete _pendingNextInterventionStarts[iv.id];
    delete iv._chainPreviousInterventionId;
  }
  // L'ordre de tournée reste une intention. Si le chef d'agrès vient de
  // terminer une autre intervention, la chronologie réellement effectuée
  // doit toujours primer, même si l'ordre prévu a été modifié en route.
  const recent=recentFinishedInterventionForChef(CU&&CU.l,iv.id);
  if(recent){
    _pendingNextInterventionStarts[iv.id]=recent.iv._hFin||getHHMM(new Date(recent.end));
    iv._chainPreviousInterventionId=recent.iv.id;
    return {iv:recent.iv,reason:'intervention précédente terminée depuis moins de 15 minutes',sourceId:recent.iv.id};
  }
  const routePrevious=prepareRouteChainedOperationalStart(iv);
  if(!routePrevious)delete iv._chainPreviousInterventionId;
  return routePrevious?{iv:routePrevious,reason:'enchaînement de tournée après '+routePrevious.id,sourceId:routePrevious.id}:null;
}
function operationalStartGeoExemption(iv){
  if(iv&&(IVS||[]).includes(iv)){
    const interrupted=findInterruptedDepartureHandoff(CU.l,iv.id);
    if(interrupted)return {reason:'reprise d’un départ interrompu',sourceId:interrupted.source.id};
  }
  const chained=prepareOperationalChainedStart(iv);
  if(chained)return {reason:chained.reason,sourceId:chained.sourceId};
  return null;
}
function canCurrentUserUseDegradedStart(iv){
  const eligible=iv&&_operationalStartDegradedEligibility[iv.id];
  return !!(eligible&&Date.now()-eligible.at>=0&&Date.now()-eligible.at<=2*60*1000
    &&CU&&isAgres()&&!isPilpIntervention(iv)&&canCurrentUserStartIntervention(iv)
    &&canUseOperationalStartDevice()
    &&(!PERSONNEL_ONLINE_GATE||(typeof _agaiAuthAccessToken==='function'&&_agaiAuthAccessToken())));
}
function openOperationalStartDialog(title,message){
  const previous=document.getElementById('operational-start-dialog');
  if(previous)previous.remove();
  const overlay=document.createElement('div');
  overlay.id='operational-start-dialog';
  overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-modal','true');
  overlay.style.cssText='position:fixed;inset:0;z-index:20000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto;';
  const panel=document.createElement('div');
  panel.style.cssText='width:min(100%,520px);max-height:calc(100vh - 32px);overflow:auto;background:#fff;color:#1F2937;border-radius:14px;padding:20px;box-shadow:0 14px 40px rgba(0,0,0,.25);';
  const heading=document.createElement('h2');
  heading.textContent=title;heading.style.cssText='font-size:18px;margin:0 0 10px;';
  const body=document.createElement('p');
  body.textContent=message;body.style.cssText='font-size:14px;line-height:1.5;margin:0 0 14px;';
  const actions=document.createElement('div');
  actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;';
  panel.append(heading,body,actions);overlay.appendChild(panel);document.body.appendChild(overlay);
  return {overlay:overlay,panel:panel,actions:actions,close:function(){overlay.remove();}};
}
function addOperationalStartDialogButton(dialog,label,onClick,primary){
  const button=document.createElement('button');
  button.type='button';button.className='btn sm';button.textContent=label;
  if(primary)button.style.cssText='background:#B45309;color:#fff;border-color:#B45309;';
  button.onclick=function(){dialog.close();if(onClick)onClick();};
  dialog.actions.appendChild(button);
  return button;
}
function showOperationalDegradedStartConfirmation(iv,onApproved){
  if(!canCurrentUserUseDegradedStart(iv)){
    showToast('Départ dégradé indisponible : vérifiez votre session et vos droits de chef d’agrès.','warn',10000);return;
  }
  const dialog=openOperationalStartDialog('Départ dégradé — position non vérifiée',
    'Le téléphone n’a pas pu vérifier votre position. Confirmez uniquement si vous êtes physiquement à la caserne. Votre attestation et la cause de l’échec seront conservées dans l’historique pour un contrôle après coup.');
  const check=document.createElement('label');
  check.style.cssText='display:flex;align-items:flex-start;gap:8px;padding:10px;margin-bottom:14px;border:1px solid #F59E0B;border-radius:8px;font-size:13px;';
  const input=document.createElement('input');
  input.type='checkbox';input.style.cssText='margin-top:3px;accent-color:#B45309;';
  const text=document.createElement('span');
  text.textContent='Je confirme être physiquement à la caserne et demande ce départ sans position vérifiée.';
  check.append(input,text);dialog.panel.insertBefore(check,dialog.actions);
  const button=addOperationalStartDialogButton(dialog,'Confirmer le départ dégradé',function(){
    if(!input.checked){showToast('Attestation de présence non confirmée : départ annulé.','warn',10000);return;}
    if(!canCurrentUserUseDegradedStart(iv)){
      showToast('Départ dégradé annulé : session ou droit de chef d’agrès indisponible.','warn',10000);return;
    }
    const reason=_operationalStartDegradedEligibility[iv.id].reason;
    delete _operationalStartDegradedEligibility[iv.id];
    _operationalStartAuthorizations[iv.id]={at:Date.now(),exempt:false,degraded:true,reason:reason,actor:CU.l,caserneId:CURRENT_CASERNE_ID};
    onApproved();
  },true);
  button.disabled=true;
  input.onchange=function(){button.disabled=!input.checked;};
  addOperationalStartDialogButton(dialog,'Annuler');
}
function showOperationalStartLocationFailure(message,onRetry,onDegraded){
  const progress=document.getElementById('app-toast');
  if(progress){clearTimeout(progress._timer);progress.style.opacity='0';progress.style.transform='translateX(-50%) translateY(80px)';}
  const dialog=openOperationalStartDialog('Départ non lancé',message+' Aucun statut d’intervention n’a été modifié.');
  if(onRetry)addOperationalStartDialogButton(dialog,'Réessayer la position',onRetry);
  if(onDegraded)addOperationalStartDialogButton(dialog,'Départ dégradé',onDegraded,true);
  addOperationalStartDialogButton(dialog,'Fermer');
}
function requestOperationalStartAuthorization(iv,onApproved,options){
  if(hasSuperAdminOperationalStartOverride()){
    _operationalStartAuthorizations[iv.id]={at:Date.now(),exempt:true,reason:'départ autorisé sur ordinateur par le superadmin avec pouvoirs activés'};
    onApproved();return;
  }
  if(!canUseOperationalStartDevice()){
    showToast('Le passage « En cours » est autorisé uniquement sur mobile ou tablette.','warn');return;
  }
  // Les départs SDIS ne sont jamais soumis au contrôle de position.
  if(iv&&iv._sdis){
    _operationalStartAuthorizations[iv.id]={at:Date.now(),exempt:true,reason:'intervention SDIS — contrôle de position non requis'};
    onApproved();return;
  }
  if(!operationalStartGeolocationEnabled()){
    const exemptReason=(typeof isChefCorps==='function'&&isChefCorps())||(CU&&CU.appRole==='chef_corps')?'chef de corps exempté du contrôle de présence':'contrôle de présence désactivé pour cette caserne';
    _operationalStartAuthorizations[iv.id]={at:Date.now(),exempt:true,reason:exemptReason};
    onApproved();return;
  }
  const exemption=options&&options.skipChaining?null:operationalStartGeoExemption(iv);
  if(exemption){
    _operationalStartAuthorizations[iv.id]={at:Date.now(),exempt:true,reason:exemption.reason,sourceId:exemption.sourceId||''};
    onApproved();return;
  }
  const caserne=CC(),stationLocation=getCaserneStationLocation(CURRENT_CASERNE_ID);
  const stationLat=stationLocation.latitude,stationLon=stationLocation.longitude;
  if(!caserne||!validCaserneCoordinates(stationLat,stationLon)){
    showOperationalStartLocationFailure('La position de la caserne est indisponible. Le départ ne peut pas être autorisé sur cet appareil.');return;
  }
  if(!navigator.geolocation){
    _operationalStartDegradedEligibility[iv.id]={at:Date.now(),reason:'localisation indisponible dans le navigateur'};
    showOperationalStartLocationFailure('Ce navigateur ne fournit pas la position. Vérifiez que la localisation est autorisée pour ce navigateur, puis rouvrez l’intervention.',null,
      canCurrentUserUseDegradedStart(iv)?function(){showOperationalDegradedStartConfirmation(iv,onApproved);}:null);return;
  }
  if(_operationalStartLocationPending.has(iv.id)){
    showToast('La vérification de présence est déjà en cours.','info',6000);return;
  }
  delete _operationalStartDegradedEligibility[iv.id];
  _operationalStartLocationPending.add(iv.id);
  let bestMeasurement=null,offsiteCandidate=null,authorizationCompleted=false;
  const approvePosition=function(distance,accuracy){
    if(authorizationCompleted)return;
    authorizationCompleted=true;
    _operationalStartLocationPending.delete(iv.id);
    delete _operationalStartDegradedEligibility[iv.id];
    _operationalStartAuthorizations[iv.id]={at:Date.now(),exempt:false,distanceMeters:Math.round(distance),accuracyMeters:Math.round(accuracy),caserneId:caserne.id};
    showToast('Présence à la caserne confirmée.','success');
    onApproved();
  };
  const approveOffsitePosition=function(position,distance,accuracy){
    if(authorizationCompleted)return;
    authorizationCompleted=true;
    _operationalStartLocationPending.delete(iv.id);
    delete _operationalStartDegradedEligibility[iv.id];
    if(!CU||!isAgres()||isPilpIntervention(iv)||!canCurrentUserStartIntervention(iv)){
      showToast('Départ annulé : les droits du chef d’agrès ont changé.','warn');return;
    }
    _operationalStartAuthorizations[iv.id]={at:Date.now(),exempt:false,offsite:true,
      reason:'départ pris hors du périmètre de la caserne',actor:CU.l,caserneId:caserne.id,
      distanceMeters:Math.round(distance),accuracyMeters:Math.round(accuracy),
      latitude:Number(position.coords.latitude.toFixed(5)),longitude:Number(position.coords.longitude.toFixed(5)),
      measuredAt:new Date(position.timestamp).toISOString()};
    // Aucune confirmation supplémentaire sur le terrain ; le contrôle est
    // présenté aux administrateurs dans l'accueil et la fiche d'intervention.
    onApproved();
  };
  const evaluatePosition=function(position,attempt){
    const coords=position&&position.coords||{};
    const latitude=coords.latitude,longitude=coords.longitude;
    if(typeof latitude!=='number'||typeof longitude!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)
      ||latitude < -90||latitude > 90||longitude < -180||longitude > 180){
      if(attempt<4){window.setTimeout(function(){locateForOperationalStart(attempt+1);},600);return;}
      authorizationCompleted=true;
      _operationalStartLocationPending.delete(iv.id);
      const unreliable=!bestMeasurement||bestMeasurement.accuracy>OPERATIONAL_START_MAX_GPS_UNCERTAINTY_METERS;
      if(unreliable)_operationalStartDegradedEligibility[iv.id]={at:Date.now(),reason:'position invalide ou trop imprécise après les essais'};
      showOperationalStartLocationFailure('Le téléphone a fourni une position invalide. Réessayez après avoir vérifié la localisation.',
        function(){requestOperationalStartAuthorization(iv,onApproved,options);},
        unreliable&&canCurrentUserUseDegradedStart(iv)?function(){showOperationalDegradedStartConfirmation(iv,onApproved);}:null);
      return;
    }
    const accuracy=Math.max(0,Number(coords.accuracy)||0);
    const distance=operationalDistanceMeters(latitude,longitude,stationLat,stationLon);
    const score=operationalStartMeasurementScore(distance,accuracy);
    if(!bestMeasurement||score<bestMeasurement.score)bestMeasurement={distance:distance,accuracy:accuracy,score:score};
    // La précision représente le rayon d’incertitude annoncé par le téléphone.
    // On accepte si cette zone recoupe le rayon autorisé, après une seconde
    // mesure fraîche quand la première semble extérieure ou trop imprécise.
    // Une précision médiocre ne doit jamais refuser un téléphone dont le point
    // central est déjà à l'intérieur des 2 km. En dehors du rayon, la marge
    // d'incertitude n'est utilisée que si elle reste raisonnable.
    const accepted=operationalStartPositionAccepted(distance,accuracy);
    const offsite=!!(CU&&isAgres()&&!isPilpIntervention(iv)&&canCurrentUserStartIntervention(iv)
      &&operationalStartOffsiteEvidence(position,distance,accuracy));
    if(offsite){
      // Deux mesures récentes et distinctes évitent de traiter une unique
      // position aberrante comme un départ réellement pris hors caserne.
      if(offsiteCandidate&&Number(position.timestamp)>offsiteCandidate.timestamp){
        approveOffsitePosition(position,distance,accuracy);return;
      }
      offsiteCandidate={timestamp:Number(position.timestamp)};
    }
    if(accepted&&!offsite){approvePosition(distance,accuracy);return;}
    if(attempt<4){
      window.setTimeout(function(){locateForOperationalStart(attempt+1);},600);return;
    }
    if(bestMeasurement&&operationalStartPositionAccepted(bestMeasurement.distance,bestMeasurement.accuracy))approvePosition(bestMeasurement.distance,bestMeasurement.accuracy);
    else{
      authorizationCompleted=true;
      _operationalStartLocationPending.delete(iv.id);
      const unreliable=!bestMeasurement||bestMeasurement.accuracy>OPERATIONAL_START_MAX_GPS_UNCERTAINTY_METERS;
      if(unreliable)_operationalStartDegradedEligibility[iv.id]={at:Date.now(),reason:'position trop imprécise pour confirmer la présence'};
      else delete _operationalStartDegradedEligibility[iv.id];
      showOperationalStartLocationFailure('La position reçue ne confirme pas la présence dans le périmètre de la caserne. Vérifiez la localisation du téléphone, puis réessayez.',
        function(){requestOperationalStartAuthorization(iv,onApproved,options);},
        unreliable&&canCurrentUserUseDegradedStart(iv)?function(){showOperationalDegradedStartConfirmation(iv,onApproved);}:null);
    }
  };
  const locateForOperationalStart=function(attempt){
    showToast('Vérification de présence à la caserne — essai '+attempt+'/4…','info',24000);
    navigator.geolocation.getCurrentPosition(function(position){evaluatePosition(position,attempt);},function(error){
      const denied=error&&error.code===1;
      if(!denied&&attempt<4){window.setTimeout(function(){locateForOperationalStart(attempt+1);},600);return;}
      authorizationCompleted=true;
      _operationalStartLocationPending.delete(iv.id);
      const reason=denied
        ?'Le navigateur n’a pas accès à la position. Autorisez sa localisation sur ce téléphone, puis réessayez.'
        :'Le téléphone n’a pas fourni de position utilisable. Vérifiez que la localisation est activée, puis réessayez.';
      const unreliable=!bestMeasurement||bestMeasurement.accuracy>OPERATIONAL_START_MAX_GPS_UNCERTAINTY_METERS;
      if(unreliable)_operationalStartDegradedEligibility[iv.id]={at:Date.now(),reason:denied?'accès à la position refusé':'position indisponible ou trop imprécise après les essais'};
      showOperationalStartLocationFailure(reason,function(){requestOperationalStartAuthorization(iv,onApproved,options);},
        unreliable&&canCurrentUserUseDegradedStart(iv)
          ?function(){showOperationalDegradedStartConfirmation(iv,onApproved);}:null);
    },attempt<=2
      ?{enableHighAccuracy:true,timeout:18000,maximumAge:0}
      :{enableHighAccuracy:false,timeout:20000,maximumAge:60000});
  };
  locateForOperationalStart(1);
}
function takeOperationalStartAuthorization(iv){
  const authorization=iv&&_operationalStartAuthorizations[iv.id];
  if(!authorization)return null;
  if(Date.now()-authorization.at>5*60*1000){delete _operationalStartAuthorizations[iv.id];return null;}
  delete _operationalStartAuthorizations[iv.id];
  return authorization;
}
function saveOperationalStartAuthorization(iv,authorization){
  if(!iv||!authorization)return;
  iv._departGeoControle={date:getH(N()),caserneId:authorization.caserneId||CURRENT_CASERNE_ID,exonere:authorization.exempt===true,
    degrade:authorization.degraded===true,horsCaserne:authorization.offsite===true,
    attestePar:authorization.actor||'',motif:authorization.reason||'',
    distanceMetres:authorization.distanceMeters==null?null:authorization.distanceMeters,precisionMetres:authorization.accuracyMeters==null?null:authorization.accuracyMeters,
    latitude:authorization.latitude==null?null:authorization.latitude,longitude:authorization.longitude==null?null:authorization.longitude,
    positionMesureeAt:authorization.measuredAt||''};
  if(!Array.isArray(iv.tl))iv.tl=[];
  const note=authorization.offsite
    ?'Départ hors caserne à contrôler — position à '+authorization.distanceMeters+' m (précision '+authorization.accuracyMeters+' m), prise par '+(authorization.actor||CU.l)
    :authorization.degraded
    ?'Départ dégradé — position non vérifiée, présence à la caserne attestée par '+(authorization.actor||CU.l)+' ; '+authorization.reason+' ; contrôle après coup requis'
    :authorization.exempt?'Contrôle de position non requis — '+authorization.reason
      :'Présence à la caserne confirmée à '+authorization.distanceMeters+' m (précision '+authorization.accuracyMeters+' m)';
  iv.tl.push({s:'controle-depart',h:getH(N()),who:CU.l,note:note});
}
function cS(id,s,confirmed){
  const iv=interventionById(id);if(!iv)return;
  if(isPilpReadOnlyForCurrentUser(iv)){
    showToast('Consultation PILP en lecture seule. Les actions sont réservées aux tireurs PILP, aux administrateurs actifs et au superadmin.','warn');
    return;
  }
  const previousStatus=iv.s;
  if(s===previousStatus)return;
  if(s==='selectionne'&&!canCurrentUserSelectIntervention(iv)){
    showToast('Vous n’êtes pas autorisé à sélectionner cette intervention.','warn');
    return;
  }
  if(s==='en-attente'&&['selectionne','en-cours'].includes(previousStatus)&&!requireCurrentUserOperationalManager(iv,'La remise en attente'))return;
  if(s==='en-attente'&&previousStatus==='en-cours'&&confirmed!==true){
    const oldStart=iv._hDebut||iv._hDebutReelle||'';
    confirmModal('Remettre cette intervention en attente ?'+(oldStart?' Le départ enregistré à '+oldStart+' sera annulé.':'')+' Le numéro UT sera retiré et l’intervention devra être sélectionnée puis redémarrée.',function(){cS(id,s,true);});
    return;
  }
  if(s==='en-cours'){
    if(!canCurrentUserStartIntervention(iv)){
      showToast('Le passage « En cours » est réservé aux chefs d’agrès. Un équipier ne peut le faire que lorsqu’un renfort de personnel a été demandé à une autre caserne.','warn');
      return;
    }
    if(confirmed!=='start-authorized'){
      prepareOperationalChainedStart(iv);
      requestOperationalStartAuthorization(iv,function(){cS(id,s,'start-authorized');});return;
    }
    const ec=agresEnCours();
    if(ec&&ec.id!==id){showBlockModal(ec);return;}
    showPersonnelModal(id);
    return;
  }
  // Bloquer si déjà sélectionné par quelqu'un d'autre
  if(s==='selectionne'&&iv.s==='en-attente'){
    if(iv.agr&&iv.agr!==CU.l){
      const autreAgr=USERS.find(u=>u.l===iv.agr);
      const nom=autreAgr?fullName(autreAgr):iv.agr;
      showToast('⚠️ Déjà sélectionné par '+nom,'warn');
      return;
    }
  }
  if(!beginOperationalAction(iv,'status-'+s,[previousStatus]))return;
  if(!iv.tl)iv.tl=[];
  iv.s=s;
  if(s==='selectionne'&&canCurrentUserSelectIntervention(iv))iv.agr=CU.l;
  if(s==='en-cours'&&canCurrentUserStartIntervention(iv))iv.agr=CU.l;
  if(isPilpIntervention(iv)&&(s==='selectionne'||s==='en-cours'))iv.tireur=CU.l;
  if(s==='selectionne'){
    _routeSelectionReviewKey='';_routeOrderEditingKey='';
    parcConfirmed.delete(iv.id);
    assignInterventionRoute(iv,iv.agr||CU.l);
  }
  if(s==='en-attente'){
    if(previousStatus==='en-cours'){
      iv._retourAttenteDepuis='en-cours';
      iv._hDebutAvantRetourAttente=iv._hDebut||iv._hDebutReelle||'';
      iv._dateDebutAvantRetourAttente=iv._dateDebut||'';
      iv._retourAttenteAt=getH(N());
      iv._retourAttentePar=CU.l;
      clearInterventionDepartureForPending(iv,CU.l);
    }
    else clearInterventionOperationalAssignmentForPending(iv,CU.l);
    clearInterventionNumbersForPending(iv);
    parcConfirmed.delete(iv.id);
    iv.agr=null;
    if(isPilpIntervention(iv))iv.tireur=null;
    delete iv._routeBatchId;delete iv._routeOrder;
  }
  const agr2Label=iv._agr2?(()=>{const u=USERS.find(u=>u.l===iv._agr2);return u?' + '+fullName(u)+' (2\u00e8me)':' + '+iv._agr2;})():'';
  const statusNote=s==='selectionne'
    ?'Ordre de tournée : '+iv._routeOrder
    :(s==='en-attente'&&previousStatus==='en-cours'?'Retour en attente confirmé'+(iv._hDebutAvantRetourAttente?' — ancien départ : '+iv._hDebutAvantRetourAttente:''):'');
  pushTL(iv,s,CU.l+agr2Label,statusNote);
  syncInternalReinforcementSource(iv);
  if(CD()){CD().ivs=IVS;CD().pilpIvs=PILP_IVS;}
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  cM();refreshOperationalInterventionViews();
  if(s==='terminee')rAccueil();
  rStatsHeader();
}

function getNextSelectedInterventions(closedIv){
  if(!closedIv)return[];
  return [].concat(IVS||[],PILP_IVS||[]).filter(function(candidate){
    return candidate&&candidate.id!==closedIv.id&&candidate.s==='selectionne'&&candidate.agr===closedIv.agr;
  }).sort(function(a,b){
    const aSameBatch=closedIv._routeBatchId&&a._routeBatchId===closedIv._routeBatchId?0:1;
    const bSameBatch=closedIv._routeBatchId&&b._routeBatchId===closedIv._routeBatchId?0:1;
    if(aSameBatch!==bSameBatch)return aSameBatch-bSameBatch;
    const routeOrder=(Number(a._routeOrder)||9999)-(Number(b._routeOrder)||9999);
    if(routeOrder)return routeOrder;
    return String(a.h||'').localeCompare(String(b.h||''));
  });
}

function chooseNextSelectedIntervention(nextId,previousId){
  const next=interventionById(nextId);
  const previous=interventionById(previousId);
  if(!next||!previous)return;
  if(operationalStartChainWithinGrace(previous)){
    _pendingNextInterventionStarts[nextId]=previous._hFin||getHHMM(N());
    next._chainPreviousInterventionId=previous.id;
  }else{
    delete _pendingNextInterventionStarts[nextId];
    delete next._chainPreviousInterventionId;
  }
  cM();
  cS(nextId,'en-cours');
}

function showNextSelectedInterventionModal(closedIv){
  if(!closedIv||closedIv.agr!==CU.l)return;
  const nextItems=getNextSelectedInterventions(closedIv);
  if(!nextItems.length)return;
  document.getElementById('mt').textContent='Intervention suivante';
  document.getElementById('mi').textContent='Départ enchaîné possible pendant 15 minutes après '+(closedIv._hFin||getHHMM(N()));
  document.getElementById('mb').innerHTML=
    '<div style="background:#EEF2FF;border:1px solid #C7D2FE;border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12px;color:#3730A3;">'
    +'Sélectionnez l’intervention suivante. Si le départ est confirmé dans les 15 minutes avec le même équipage et le même véhicule, son heure de début reprendra la fin de cette intervention. Sinon, un nouveau départ avec contrôle de présence à la caserne sera nécessaire.</div>'
    +nextItems.map(function(next,index){
      return '<button class="btn" style="width:100%;text-align:left;justify-content:flex-start;margin-bottom:8px;padding:10px 12px;" onclick="chooseNextSelectedIntervention(\''+next.id+'\',\''+closedIv.id+'\')">'
        +'<span style="display:inline-flex;width:24px;height:24px;border-radius:50%;align-items:center;justify-content:center;background:#E0E7FF;color:#3730A3;font-weight:700;margin-right:8px;flex:0 0 auto;">'+(index+1)+'</span>'
        +'<span><strong>'+escHtml(next.n)+'</strong><br><span style="font-size:11px;color:var(--t2);">Ordre de tournée '+(Number(next._routeOrder)||index+1)+' · &#x1F4CD; '+escHtml(interventionAddressLabel(next))+'</span></span></button>';
    }).join('')
    +'<button class="mclose" onclick="cM()">Plus tard</button>';
  document.getElementById('mo').style.display='flex';
}

function manualOperationalTimelineStamp(iv,time,isEnd){
  const explicitDate=String(isEnd&&iv&&iv._dateFin||iv&&iv._dateDebut||'').replace(/\D/g,'').slice(0,8);
  let startStamp=interventionTimelineStamp(iv,'en-cours',false)||(explicitDate?explicitDate+'_'+String(iv&&iv._hDebut||time||'').replace(':',''):'')||iv&&iv.h||getH(N());
  const digits=String(startStamp||'').replace(/\D/g,'');
  let date=digits.length>=8?new Date(Number(digits.slice(0,4)),Number(digits.slice(4,6))-1,Number(digits.slice(6,8))):new Date();
  if(isEnd){
    const startMinutes=hhmmToMinutes(iv&&iv._hDebut||''),endMinutes=hhmmToMinutes(time);
    if(startMinutes!==null&&endMinutes!==null&&endMinutes<startMinutes)date.setDate(date.getDate()+1);
  }
  return getDS(date)+'_'+String(time||'').replace(':','');
}
function clotSuperAdmin(id){
  if(!canSuperAdminOperateForAnotherChief()){showToast('Activez le pouvoir superadmin pour utiliser cette commande.','warn');return;}
  const field=document.getElementById('superadmin-end-time'),time=field&&field.value||'';
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){showToast('Saisissez une heure de retour valide.','warn');return;}
  clot(id,{superAdminManual:true,endTime:time});
}
function ouvrirSuiteAdresseIntrouvable(id){
  const iv=interventionById(id);
  if(!iv||iv.s!=='en-cours'||iv._followupNewId||!canCurrentUserCloseIntervention(iv)||isPilpReadOnlyForCurrentUser(iv)){
    showToast('Cette intervention ne peut plus être clôturée et dupliquée.','warn');return;
  }
  document.getElementById('mt').textContent='Clôturer et créer une suite';
  document.getElementById('mi').textContent='L’intervention actuelle conservera ses heures et son numéro. Une nouvelle fiche restera en attente, sans équipage ni numéro d’intervention.';
  document.getElementById('mb').innerHTML='<div style="font-size:12px;margin-bottom:12px;">'+escHtml(iv.n||'Intervention')+' · '+escHtml(iv.addr||'')+'</div>'
    +'<label class="fgl" for="suite-adresse-motif">Motif *</label><select class="fi" id="suite-adresse-motif"><option value="">Choisir…</option><option value="Adresse erronée ou introuvable">Adresse erronée ou introuvable</option><option value="Requérant injoignable">Requérant injoignable</option><option value="Autre difficulté de localisation">Autre difficulté de localisation</option></select>'
    +'<label class="fgl" for="suite-adresse-detail" style="margin-top:10px;">Précisions pour la prochaine équipe *</label><textarea class="fta" id="suite-adresse-detail" placeholder="Adresse recherchée, appels tentés, éléments à vérifier…" style="height:85px;"></textarea>'
    +'<div style="font-size:11px;color:#92400E;margin:8px 0 14px;">La nouvelle fiche reprendra les contacts et les informations d’appel, mais pas les anciens horaires, disponibilités ni l’équipage. L’adresse devra être vérifiée avant un nouveau départ.</div>'
    +'<div class="brow"><button type="button" class="btn sm" onclick="cM()">Annuler</button><button type="button" class="btn sm" style="background:#9A3412;color:#fff;" onclick="verifierSuiteAdresseIntrouvable(\''+id+'\')">Vérifier la clôture et la suite</button></div>';
  document.getElementById('mo').style.display='flex';
}
function verifierSuiteAdresseIntrouvable(id){
  const motif=document.getElementById('suite-adresse-motif')?.value||'',detail=document.getElementById('suite-adresse-detail')?.value.trim()||'';
  if(!motif||detail.length<5){showToast('Choisissez un motif et indiquez des précisions utiles (au moins 5 caractères).','warn');return;}
  const iv=interventionById(id);if(!iv||iv.s!=='en-cours'||iv._followupNewId){showToast('La fiche a changé. Recommencez après actualisation.','warn');return;}
  cM();
  const followup={motif,detail};
  if(isPilpIntervention(iv))clotPilp(id,{_followup:followup});else clot(id,{_followup:followup});
}
function creerSuiteApresCloture(iv,followup,h,allocation){
  if(!followup||iv._followupNewId)return null;
  const apl=allocation?allocation.apl:nextAplNum(new Date().getFullYear());
  const annee=Number(apl.slice(4,8)),pilp=isPilpIntervention(iv);
  const note='Suite de '+(interventionDisplayCallNumber(iv)||iv.id)+' — '+followup.motif+' : '+followup.detail;
  const tels=getInterventionPhones(iv);
  const base={id:pilp?nextPilpId(annee):makeInterventionRecordId(apl),_numApl:apl,
    _aplReservationKey:allocation?allocation.actionKey:null,
    n:iv.n,_natureAppelInitiale:iv._natureAppelInitiale||iv.n,
    addr:iv.addr,_addrBase:interventionBaseAddressForDuplicate(iv),_addressCoordinates:Array.isArray(iv._addressCoordinates)?iv._addressCoordinates.slice():null,
    _gpsCoordinates:Array.isArray(iv._gpsCoordinates)?iv._gpsCoordinates.slice():null,com:iv.com,h,op:CU.l,s:'en-attente',
    req:iv.req||'',tel:tels[0]||'',tels,_additionalRequesters:Array.isArray(iv._additionalRequesters)?iv._additionalRequesters.slice():[],
    reqDispo:null,_nidsAppel:Array.isArray(iv._nidsAppel)?JSON.parse(JSON.stringify(iv._nidsAppel)):[],
    _appelDetails:iv._appelDetails?JSON.parse(JSON.stringify(iv._appelDetails)):null,
    _erp:!!iv._erp,_prioritaire:!!iv._prioritaire,_prioriteMotif:iv._prioritaire?String(iv._prioriteMotif||''):'',_urgence:!!iv._urgence,agr:null,eng:null,
    _followupSourceId:iv.id,_followupReason:followup.motif,_followupDetails:followup.detail,
    avisIds:[],rappels:0,tl:[Object.assign(mkTL('en-attente',h,CU.l),{note})]};
  if(pilp){
    Object.assign(base,{ivRef:null,obs:note,localisation:iv.localisation||null,hauteur:iv.hauteur??null,
      reconnaissanceFaite:null,_pilpReconnaissanceChef:null,axeTir:null,_axeTirEtat:'a-verifier',_pilpPeriode:'a-determiner',
      _pilpPeriodePrecision:'',_pilpPlanningUpdatedAt:Date.now(),_pilpPlanningUpdatedBy:CU.l,tireur:null});
    PILP_IVS.unshift(base);
  }else{
    Object.assign(base,{det:[iv.det,note].filter(Boolean).join('\n'),obs:'',_sdis:!!iv._sdis,
      _animauxAppel:Array.isArray(iv._animauxAppel)?JSON.parse(JSON.stringify(iv._animauxAppel)):[]});
    IVS.unshift(base);
  }
  iv._followupNewId=base.id;iv._followupReason=followup.motif;
  if(!Array.isArray(iv.tl))iv.tl=[];
  const last=iv.tl[iv.tl.length-1],followupNote='Suite créée : '+apl+' — '+followup.motif+' : '+followup.detail;
  if(last&&last.s==='terminee'&&last.h===h)last.note=[last.note,followupNote].filter(Boolean).join(' · ');
  else iv.tl.push(Object.assign(mkTL('terminee',h,CU.l),{note:followupNote}));
  markOperationalInterventionDirty(iv);markOperationalInterventionDirty(base);
  return base;
}
const _followupAplInFlight=new Set();
function clot(id,options){
  const iv=interventionById(id);if(!iv)return;
  if(isPilpReadOnlyForCurrentUser(iv)){
    showToast('La clôture d’une intervention PILP est réservée aux tireurs PILP, aux administrateurs actifs et au superadmin.','warn');
    return;
  }
  const opts=options||{};
  if(opts.superAdminManual&&!canAdministrativelyClosePastIntervention()){showToast('La saisie administrative rétroactive n’est plus autorisée.','warn');return;}
  if(!opts.superAdminManual&&!canCurrentUserCloseIntervention(iv)){
    showToast('Seul le chef d’agrès affecté à cette intervention peut la clôturer.','warn');return;
  }
  const collection=interventionCollection(iv);
  // Ne pas re-clôturer une intervention déjà liée à une PILP
  if(iv._lienPilp&&iv.s==='terminee'){showToast('Cette intervention est déjà clôturée (liée à une PILP).','warn');cM();return;}
  const avis=opts._closeConfirmed?opts._closeAvis===true:!!(document.getElementById('chk-av')&&document.getElementById('chk-av').checked);
  const avisHeure=opts._closeConfirmed?opts._closeAvisHeure||'':avis&&document.getElementById('avis-passage-hour')?document.getElementById('avis-passage-hour').value:'';
  if(avis&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(avisHeure)){
    showToast('Renseignez l’heure à laquelle l’avis de passage a été déposé.','warn');
    const field=document.getElementById('avis-passage-hour');if(field){field.focus();field.scrollIntoView({behavior:'smooth',block:'center'});}
    return;
  }
  if(!['en-cours','avis-passage'].includes(iv.s)){showToast('Cette intervention n’est plus en cours.','warn');return;}
  if(opts._followup&&iv._followupNewId){showToast('Une suite existe déjà pour cette intervention.','warn');return;}
  if(!opts._closeConfirmed){
    const capturedAt=N(),capturedTime=getHHMM(capturedAt),capturedStamp=getH(capturedAt);
    requestOperationalCloseConfirmation(iv,
      'Véhicule : '+(iv.eng||iv._engin1||'non renseigné')+' · Chef d’agrès : '+(iv.agr||'non renseigné')
      +' · Retour : '+(opts.superAdminManual?opts.endTime:capturedTime)+(avis?' · Avis de passage à '+avisHeure:'')
      +(opts._followup?' · Clôture avec suite : '+opts._followup.motif+' — '+opts._followup.detail:''),
      function(snapshot){clot(id,Object.assign({},opts,{_closeConfirmed:true,_closeSnapshot:snapshot,_closeAvis:avis,_closeAvisHeure:avisHeure,_closeTime:capturedTime,_closeStamp:capturedStamp,_closeIso:capturedAt.toISOString()}));});
    return;
  }
  if(!opts.directClosure&&opts._closeSnapshot!==operationalCloseSnapshot(iv)){showToast('La fiche a changé : rouvrez-la avant de clôturer.','warn');return;}
  if(opts._followup&&SECURE_APL_ENABLED&&!opts._followupAllocation){
    if(_followupAplInFlight.has(id))return;
    _followupAplInFlight.add(id);
    allocateNewApl('suite','suite:'+id).then(function(allocation){
      _followupAplInFlight.delete(id);
      clot(id,Object.assign({},opts,{_followupAllocation:allocation}));
    }).catch(function(error){
      _followupAplInFlight.delete(id);
      showToast(error&&error.message||'Suite non créée : numéro APL indisponible.','warn');
    });
    return;
  }
  if(!beginOperationalAction(iv,'cloture',['en-cours','avis-passage']))return;
  const endTime=opts.superAdminManual?opts.endTime:opts._closeTime||getHHMM(N());
  const h=opts.superAdminManual?manualOperationalTimelineStamp(iv,endTime,true):opts._closeStamp||getH(N());
  const agr2Lbl=iv._agr2?(()=>{const u=USERS.find(u=>u.l===iv._agr2);return u?' + '+fullName(u)+' (2\u00e8me)':' + '+iv._agr2;})():'';
  if(avis){
    // Avis de passage : le requérant était absent. L'intervention de CETTE équipe
    // est TERMINÉE (avec compte rendu), mais on garde le marqueur _avisPassage pour
    // signaler qu'un avis a été laissé et qu'on attend le rappel du requérant.
    iv._avisPassage=true;
    iv._avisEnAttente=true; // indicateur "en attente de rappel" (levé quand le requérant rappelle)
    iv._avisPassageHeure=avisHeure;
    iv._avisPassageDate=getDS(N());
    iv._avisPassageAt=h;
    pushTL(iv,'avis-passage',CU.l,'Avis déposé à '+avisHeure,h);
    // On NE retourne PAS : on laisse le flux de clôture normale terminer l'intervention.
  }
  // Clôture normale : verrouiller immédiatement avant toute autre opération afin
  // qu'un pull déjà en cours ne puisse pas restaurer l'ancien statut.
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  iv.s='terminee';iv._hFin=endTime;
  if(!opts.superAdminManual)iv._closeClientAtIso=opts._closeIso||N().toISOString();
  const closeWho=opts.superAdminManual?(iv.agr+agr2Lbl+' (clôture saisie par '+CU.l+')'):(CU.l+agr2Lbl);
  pushTL(iv,'terminee',closeWho,opts.superAdminManual?'Retour manuel à '+endTime:'',h);
  if(opts.superAdminManual)iv._dateFin=historyDateKey(h)||iv._dateDebut||'';
  if(opts.superAdminManual){
    iv._superAdminOperationalEdits=Array.isArray(iv._superAdminOperationalEdits)?iv._superAdminOperationalEdits:[];
    iv._superAdminOperationalEdits.push({action:'cloture',at:getH(N()),by:CU.l,chef:iv.agr||'',heure:endTime});
  }
  syncInternalReinforcementSource(iv);
  supprimerDemandesRenfortSansReponse(iv,CURRENT_CASERNE_ID);
  (iv.avisIds||[]).forEach(aid=>{const av=collection.find(v=>v.id===aid&&v.s==='avis-passage'&&v.id!==iv.id);if(av){av.s='terminee';pushTL(av,'terminee',CU.l+' (fusion)','',h);}});
  const autorisationNids=Array.isArray(iv._autorisationNids)?iv._autorisationNids:(iv._autorisationData?[iv._autorisationData]:[]);
  if(autorisationNids.some(function(data){return data&&data.nom;})){
    iv._pdfAutorisations=[];iv._pdfAttestations=[];
    autorisationNids.forEach(function(data,index){
      if(!data||!data.nom)return;
      iv._pdfAutorisations[index]=_buildAutorisationHTML(id,'autorisation',index);
      iv._pdfAttestations[index]=_buildAutorisationHTML(id,'attestation',index);
    });
    iv._pdfAutorisation=iv._pdfAutorisations[0]||'';
    iv._pdfAttestation=iv._pdfAttestations[0]||'';
  }
  if(!iv.eng&&selEng)iv.eng=selEng;
  if(opts._followup)creerSuiteApresCloture(iv,opts._followup,h,opts._followupAllocation);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);cM();refreshOperationalInterventionViews();rAccueil();rStatsHeader(); // push immédiat : clôture d'intervention
  if(opts._followupAllocation)clearAplCreationActionKey('suite','suite:'+id);
  setTimeout(function(){showNextSelectedInterventionModal(iv);},80);
}
function clotAvis(id){
  const iv=IVS.find(v=>v.id===id);if(!iv)return;
  if(!beginOperationalAction(iv,'cloture-avis',['avis-passage']))return;
  const h=getH(N());
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  iv.s='terminee';pushTL(iv,'terminee',CU.l,'',h);
  supprimerDemandesRenfortSansReponse(iv,CURRENT_CASERNE_ID);
  (iv.avisIds||[]).forEach(aid=>{const av=IVS.find(v=>v.id===aid&&v.s==='avis-passage'&&v.id!==iv.id);if(av){av.s='terminee';pushTL(av,'terminee',CU.l+' (fusion)','',h);}});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);cM();rI();
}
function pilpOnsiteCrewLogins(iv){
  if(!iv)return [];
  const rows=[].concat(Array.isArray(iv._equipage1)?iv._equipage1:[],Array.isArray(iv._equipage2)?iv._equipage2:[]);
  return [...new Set([iv.agr,iv._agr2].concat(rows.filter(function(m){return m&&!m.hRetour&&!m.hFin;}).map(function(m){return m.login;})).filter(Boolean))];
}
function pilpOnsiteShooters(iv){
  const members=new Set(pilpOnsiteCrewLogins(iv));
  return (USERS||[]).filter(function(user){return user&&members.has(user.l)&&Array.isArray(user.rights)&&user.rights.includes('Tireur PILP')
    &&(typeof personnelCanOperate!=='function'||personnelCanOperate(user));});
}
function canReclassifyPilpOnsite(iv){
  return !!(iv&&CU&&CU.caserneId===CURRENT_CASERNE_ID&&iv.s==='en-cours'&&!iv._crValide&&!isPilpIntervention(iv)&&!iv._isPilip&&!iv._isRenfort&&!iv._sdis
    &&!iv._lienPilp&&!iv._pilpId&&!iv._lienPilpSourceId&&!iv._pilpSurPlace&&canCurrentUserManageOperationalOptions(iv)&&pilpOnsiteShooters(iv).length);
}
function showPilpOnsiteReclassification(id){
  const iv=interventionById(id);if(!canReclassifyPilpOnsite(iv))return;
  const people=pilpOnsiteShooters(iv);
  document.getElementById('mt').textContent='Reclasser en PILP sur place';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  document.getElementById('mb').innerHTML='<p>L’intervention reste en cours avec le même équipage, le même véhicule et les mêmes horaires.</p>'
    +'<label class="fgl" for="pilp-onsite-shooter">Tireur PILP de l’équipage</label><select class="fi" id="pilp-onsite-shooter">'
    +people.map(function(user){return '<option value="'+escHtml(user.l)+'">'+escHtml(fullName(user))+'</option>';}).join('')+'</select>'
    +'<p style="font-size:12px;color:var(--t2);">Confirmez que le matériel PILP est disponible pour cette intervention. Ce reclassement enregistre la nature de l’intervention ; il ne valide pas automatiquement une reconnaissance ou un contrôle opérationnel.</p>'
    +'<label style="display:flex;gap:8px;align-items:center;margin:12px 0;"><input type="checkbox" id="pilp-onsite-equipment"> Matériel PILP disponible avec l’équipage</label>'
    +'<div class="brow"><button class="btn pilp-btn sm" id="pilp-onsite-confirm" onclick="confirmPilpOnsiteReclassification(\''+escHtml(id)+'\')">Confirmer le reclassement</button><button class="btn sm" onclick="cM()">Annuler</button></div>';
}
const _pilpOnsiteInFlight=new Set();
async function confirmPilpOnsiteReclassification(id){
  if(_pilpOnsiteInFlight.has(id))return;
  const iv=interventionById(id),shooter=document.getElementById('pilp-onsite-shooter')?.value;
  if(!canReclassifyPilpOnsite(iv)||!pilpOnsiteShooters(iv).some(function(u){return u.l===shooter;})){
    showToast('Le reclassement exige un tireur PILP habilité dans l’équipage engagé.','warn');return;
  }
  if(!document.getElementById('pilp-onsite-equipment')?.checked){showToast('Confirmez la présence du matériel PILP avec l’équipage.','warn');return;}
  if(typeof USE_RECORDS==='undefined'||!USE_RECORDS||!_agaiAuthAccessToken()||navigator.onLine===false){showToast('Connexion requise pour vérifier et enregistrer le reclassement.','warn');return;}
  if(typeof _rcPendingCountInScope==='function'&&_rcPendingCountInScope()>0){showToast('Attendez « Sync OK » avant de reclasser cette intervention.','warn');return;}
  const button=document.getElementById('pilp-onsite-confirm'),station=CURRENT_CASERNE_ID,owner=CU,login=CU.l;
  if(button)button.disabled=true;_pilpOnsiteInFlight.add(id);
  try{
    const response=await _agaiAuthFetchWithTimeout(SB_URL+'/rest/v1/rpc/agai_reclassify_pilp_onsite',{
      method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+_agaiAuthAccessToken(),'Content-Type':'application/json'},
      body:JSON.stringify({p_record_id:_rcId(station,'iv',id),p_shooter:shooter,p_equipment_available:true,
        p_expected_revision:Number(iv._serverRevision)||0,p_action_key:aplCreationActionKey('pilp-onsite',id)})},15000);
    if(!response.ok){
      let code='';try{code=(await response.json()).message||'';}catch(_error){}
      const messages={AGAI_PILP_ONSITE_CHANGED:'La fiche a changé. Actualisez avant de réessayer.',AGAI_PILP_ONSITE_SHOOTER_REQUIRED:'Le serveur ne confirme plus ce tireur dans l’équipage actif.',AGAI_PILP_ONSITE_FORBIDDEN:'Reclassement réservé au chef d’agrès affecté ou à l’administration active.',AGAI_PILP_ONSITE_STATE:'Cette intervention ne peut plus être reclassée en cours.'};
      throw Error(messages[code]||'Reclassement non confirmé. Actualisez la fiche avant de réessayer.');
    }
    const result=await response.json();if(!result||result.ok!==true||result.id!==_rcId(station,'iv',id))throw Error('Réponse incomplète. Vérifiez la fiche avant de réessayer.');
    clearAplCreationActionKey('pilp-onsite',id);
    if(CU!==owner||CU?.l!==login||CURRENT_CASERNE_ID!==station)return;
    const refreshed=await _rcPull(true,false,true);
    if(CU!==owner||CU?.l!==login||CURRENT_CASERNE_ID!==station)return;
    if(!refreshed){showToast('Reclassement enregistré. Actualisez la fiche après la synchronisation.','warn');return;}
    cM();refreshOperationalInterventionViews();rAccueil();oM(id);showToast('Intervention reclassée en PILP sur place.','success');
  }catch(error){if(CU===owner&&CURRENT_CASERNE_ID===station)showToast(error.message||'Reclassement non confirmé.','warn');}
  finally{_pilpOnsiteInFlight.delete(id);if(button)button.disabled=false;}
}

function reclasser(id){
  const iv=interventionById(id);if(!iv)return;
  if(iv._pilpSurPlace){showToast('La nature PILP sur place est enregistrée par le serveur.','warn');return;}
  const correctionApresCloture=iv.s==='terminee';
  if(correctionApresCloture){
    if(!isAdminModeActive()){showToast('Activez les pouvoirs administrateur pour corriger la nature après clôture.','warn');return;}
    if(isPilpIntervention(iv)){showToast('La nature d’une intervention PILP clôturée ne peut pas être modifiée.','warn');return;}
  }else if(!requireCurrentUserOperationalManager(iv,'Le reclassement'))return;
  const sel=document.getElementById('reclass-sel');if(!sel)return;
  const oldN=iv.n,newN=sel.value;
  if(newN===oldN){showToast('La nature sélectionnée est déjà celle de l’intervention.','info');return;}
  iv.n=newN;
  if(!Array.isArray(iv.tl))iv.tl=[];
  iv.tl.push({s:'reclasse',h:getH(N()),who:CU.l,note:`${oldN} → ${iv.n}${correctionApresCloture?' — correction après clôture':''}`});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  if(typeof markOperationalInterventionDirty==='function')markOperationalInterventionDirty(iv);
  saveData(true); // push immédiat : sinon le changement de nature est écrasé au prochain pull
  cM();refreshOperationalInterventionViews();
  // Reopen modal with fresh data
  setTimeout(()=>oM(id),50);
}
