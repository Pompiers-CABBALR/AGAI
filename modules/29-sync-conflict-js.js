// === MODULE: intervention-conflict-review.js ===
// Un brouillon distinct conserve la copie locale. Seule la décision du RPC
// administrateur peut modifier la fiche officielle, avec contrôle de révision.
const _agaiConflictAdminItems=new Map();
const _agaiConflictSubmitting=new Set();
const _agaiConflictDecisionAttempts=new Map();
// Aucun horaire, équipage, statut ou montant ne se fusionne par ce formulaire.
// Ces données passent par leurs opérations métier et contrôles dédiés.
const _agaiConflictSelectableKeys=new Set(['det','obs']);
const _agaiConflictFieldLabels={
  n:'Nature',addr:'Adresse',com:'Commune',det:'Détails',
  req:'Requérant',tel:'Téléphone',tels:'Téléphones',obs:'Observations'
};
const _agaiConflictProtectedKeys=new Set([
  'id','s','_serverRevision','_statusRevision','_statusChangeId',
  '_numGlobal','_numCaserne','_numMois','_numSDIS','_numberFinalized',
  '_numberingScheme','_crValideAt','_crValidePar','_crDateValidation',
  '_departGeoReview','_departGeoReviewHistory','_departGeoControle',
  '_aplReservationKey','tl'
]);

function agaiConflictEscape(value){
  return String(value??'').replace(/[&<>"']/g,function(char){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char];
  });
}
function agaiConflictValue(value,full){
  if(value===undefined)return '— absent —';
  const raw=typeof value==='string'?value:JSON.stringify(value);
  return !full&&raw.length>1500?raw.slice(0,1500)+'… (aperçu tronqué)':raw;
}
function agaiCanReviewConflicts(){
  return !!CU&&isAdminModeActive()
    &&(CU.appRole==='administrateur_caserne'||isSuperAdmin());
}
async function agaiConflictRpc(name,payload){
  if(!PERSONNEL_ONLINE_GATE||!_agaiAuthAccessToken())throw new Error('Connexion Auth requise');
  if(typeof agaiApplyAdminStationHeader==='function')agaiApplyAdminStationHeader();
  const response=await _agaiFetchWithTimeout(SB_URL+'/rest/v1/rpc/'+name,{
    method:'POST',headers:_sbHeaders,body:JSON.stringify(payload)
  },15000);
  if(!response.ok){
    let detail='';try{detail=String(await response.text()||'');}catch(error){}
    const code=(detail.match(/AGAI_[A-Z_]+|PGRST202/)||[])[0]||'HTTP '+response.status;
    throw new Error(code);
  }
  return response.json();
}
async function agaiSubmitConflictDraft(row){
  if(!row||!row.id||!CU||!PERSONNEL_ONLINE_GATE)return false;
  const marker=_rcDeferredDirty[row.id];
  if(!marker||marker.kind!=='local-conflict'||marker.draftId
     ||_agaiConflictSubmitting.has(row.id))return false;
  if(!marker.actionKey){
    if(!globalThis.crypto||!crypto.randomUUID)return false;
    marker.actionKey=crypto.randomUUID();_rcPersistDeferredDirty();
  }
  if(marker.localSignature!==_rcSyncSignature(row))return false;
  _agaiConflictSubmitting.add(row.id);
  try{
    const result=await agaiConflictRpc('agai_submit_intervention_conflict',{
      p_action_key:marker.actionKey,p_record_id:row.id,
      p_local_data:row.data,p_device_id:agaiDeviceId()
    });
    const current=_rcDeferredDirty[row.id];
    if(current&&current.actionKey===marker.actionKey&&current.localSignature===marker.localSignature){
      current.draftId=result.id;current.draftState=result.status;
      _rcPersistDeferredDirty();
      showToast('Votre saisie a été conservée pour arbitrage ; la fiche officielle n’a pas été écrasée.','warn',7000);
    }
    return true;
  }catch(error){
    console.warn('[AGAI] Brouillon de conflit non transmis :',error);
    return false;
  }finally{_agaiConflictSubmitting.delete(row.id);}
}

function agaiRenderConflictReviewEntry(){
  const zone=document.getElementById('conflict-review-zone');
  if(zone)zone.style.display=agaiCanReviewConflicts()?'block':'none';
}
function agaiConflictModal(title){
  let overlay=document.getElementById('agai-conflict-modal');
  if(!overlay){
    overlay=document.createElement('div');overlay.id='agai-conflict-modal';
    overlay.style.cssText='display:none;position:fixed;inset:0;z-index:11000;background:rgba(15,23,42,.65);padding:12px;overflow:auto;';
    overlay.innerHTML='<div style="max-width:980px;margin:4vh auto;background:white;border-radius:12px;padding:18px;max-height:88vh;overflow:auto;">'
      +'<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">'
      +'<h3 id="agai-conflict-title" style="margin:0;"></h3>'
      +'<button type="button" class="btn sm" onclick="agaiCloseConflictModal()">Fermer</button></div>'
      +'<div id="agai-conflict-body" style="margin-top:14px;"></div></div>';
    document.body.appendChild(overlay);
  }
  document.getElementById('agai-conflict-title').textContent=title;
  overlay.style.display='block';
  return document.getElementById('agai-conflict-body');
}
function agaiCloseConflictModal(){
  const overlay=document.getElementById('agai-conflict-modal');if(overlay)overlay.style.display='none';
}
function agaiConflictDiff(local,remote,selectable){
  const keys=Array.from(new Set(Object.keys(local||{}).concat(Object.keys(remote||{})))).sort();
  const changed=keys.filter(function(key){
    return JSON.stringify(_rcCanonicalSyncValue(local&&local[key]))
      !==JSON.stringify(_rcCanonicalSyncValue(remote&&remote[key]));
  });
  if(!changed.length)return '<p>Aucune différence de champ visible.</p>';
  return '<div style="display:grid;gap:8px;">'+changed.map(function(key){
    const canChoose=selectable&&_agaiConflictSelectableKeys.has(key)
      &&!_agaiConflictProtectedKeys.has(key)
      &&Object.prototype.hasOwnProperty.call(local,key);
    return '<div style="border:1px solid #CBD5E1;border-radius:8px;padding:9px;">'
      +'<div style="font-weight:700;word-break:break-word;">'
      +agaiConflictEscape(_agaiConflictFieldLabels[key]||key)
      +(canChoose?' <label style="font-weight:400;"><input type="checkbox" data-conflict-key="'
        +agaiConflictEscape(key)+'"> Retenir la saisie locale</label>'
        :'<small style="color:#64748B;"> · conservé depuis le serveur</small>')+'</div>'
      +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:8px;margin-top:6px;">'
      +'<div><strong>Copie locale</strong><pre style="white-space:pre-wrap;word-break:break-word;margin:4px 0;">'
      +agaiConflictEscape(agaiConflictValue(local&&local[key],canChoose))+'</pre></div>'
      +'<div><strong>Fiche officielle</strong><pre style="white-space:pre-wrap;word-break:break-word;margin:4px 0;">'
      +agaiConflictEscape(agaiConflictValue(remote&&remote[key],canChoose))+'</pre></div></div></div>';
  }).join('')+'</div>';
}

async function agaiOpenConflictReview(){
  if(!agaiCanReviewConflicts())return;
  const body=agaiConflictModal('Conflits de synchronisation');
  body.textContent='Chargement des brouillons…';
  try{
    const list=await agaiConflictRpc('agai_list_intervention_conflicts',{
      p_caserne:CURRENT_CASERNE_ID
    });
    _agaiConflictAdminItems.clear();
    (Array.isArray(list)?list:[]).forEach(function(item){_agaiConflictAdminItems.set(item.id,item);});
    body.innerHTML=list.length?'<p>La fiche officielle ne change qu’après votre validation. '
      +'Chaque champ est conservé depuis le serveur, sauf ceux que vous sélectionnez.</p>'
      +list.map(function(item){return '<button type="button" class="btn sm" '
        +'data-conflict-open="'+agaiConflictEscape(item.id)+'" style="display:block;margin:6px 0;">'
        +agaiConflictEscape(item.recordId)+' · '+agaiConflictEscape(item.submittedBy)
        +' · '+agaiConflictEscape(new Date(item.submittedAt).toLocaleString('fr-FR'))
        +'</button>';}).join('')
      :'<p>Aucun conflit en attente dans cette caserne.</p>';
    body.querySelectorAll('[data-conflict-open]').forEach(function(button){
      button.addEventListener('click',function(){agaiCompareConflict(button.dataset.conflictOpen);});
    });
  }catch(error){body.textContent='Liste indisponible : '+error.message;}
}
function agaiCompareConflict(id){
  if(!agaiCanReviewConflicts())return;
  const item=_agaiConflictAdminItems.get(id);if(!item)return;
  const body=agaiConflictModal('Arbitrer '+item.recordId);
  body.innerHTML='<p>Révision officielle '+Number(item.serverRevision||0)
    +'. Seuls les détails et observations peuvent être retenus ici. Nature, adresse, horaires, équipage, rapport et autres champs sensibles restent sur la fiche officielle et suivent leurs procédures de correction. Le brouillon initial restera dans l’historique.</p>'
    +agaiConflictDiff(item.localData,item.serverData,true)
    +'<label style="display:block;margin-top:12px;">Motif de la décision (obligatoire)<br>'
    +'<textarea id="agai-conflict-reason" maxlength="500" style="width:100%;min-height:65px;"></textarea></label>'
    +'<button type="button" class="btn pr" id="agai-conflict-confirm" style="margin-top:8px;">Valider la décision</button>';
  body.querySelector('#agai-conflict-confirm').addEventListener('click',function(){agaiDecideConflict(id);});
}
async function agaiDecideConflict(id){
  if(!agaiCanReviewConflicts())return;
  const item=_agaiConflictAdminItems.get(id),body=document.getElementById('agai-conflict-body');
  if(!item||!body)return;
  const button=body.querySelector('#agai-conflict-confirm');
  const reason=String(body.querySelector('#agai-conflict-reason')?.value||'').trim();
  if(reason.length<5){showToast('Indiquez le motif de la décision.','warn');return;}
  const keys=Array.from(body.querySelectorAll('[data-conflict-key]:checked'))
    .map(function(input){return input.dataset.conflictKey;});
  const fingerprint=JSON.stringify([Number(item.serverRevision),keys.slice().sort(),reason]);
  const previous=_agaiConflictDecisionAttempts.get(id);
  const actionKey=previous&&previous.fingerprint===fingerprint
    ?previous.actionKey:crypto.randomUUID();
  _agaiConflictDecisionAttempts.set(id,{fingerprint: fingerprint,actionKey:actionKey});
  button.disabled=true;
  try{
    await agaiConflictRpc('agai_resolve_intervention_conflict',{
      p_conflict_id:id,p_expected_revision:Number(item.serverRevision),
      p_local_keys:keys,p_reason:reason,p_action_key:actionKey
    });
    _agaiConflictDecisionAttempts.delete(id);
    showToast('Décision enregistrée et tracée.','success');
    await agaiOpenConflictReview();
  }catch(error){
    showToast(error.message==='AGAI_CONFLICT_STALE_REVIEW'
      ?'La fiche a changé : rechargez la comparaison avant de décider.'
      :'Décision non enregistrée : '+error.message,'error');
    button.disabled=false;
  }
}

async function agaiRefreshLocalConflictDrafts(){
  if(!CU||!PERSONNEL_ONLINE_GATE)return;
  const entries=Object.entries(_rcDeferredDirty).filter(function(pair){
    return pair[1]&&pair[1].kind==='local-conflict'&&_rcPendingDirty.has(pair[0])
      &&_rcPendingIdInScope(pair[0]);
  });
  if(!entries.length)return;
  const localRows=_rcSplitAll(_buildDataObject());
  for(const [id,marker] of entries.slice(0,5)){
    const local=localRows.find(function(row){return row.id===id;});
    if(local&&marker.localSignature!==_rcSyncSignature(local)){
      // Une saisie faite après le dépôt constitue un nouveau conflit. Ne pas
      // appliquer une ancienne décision à cette nouvelle version locale.
      delete _rcDeferredDirty[id];_rcPersistDeferredDirty();_rcScheduleRetry(0);
      continue;
    }
    if(!marker.draftId){
      if(local&&marker.localSignature===_rcSyncSignature(local))await agaiSubmitConflictDraft(_rcTransportRow(local));
      continue;
    }
    if(marker.draftState==='resolved')continue;
    try{
      const state=await agaiConflictRpc('agai_intervention_conflict_status',{
        p_conflict_id:marker.draftId
      });
      if(state.status==='resolved'){
        marker.draftState='resolved';_rcPersistDeferredDirty();
        showToast('Un arbitrage est prêt. Touchez « Sync KO » pour appliquer la décision sur cet appareil.','warn',9000);
      }
    }catch(error){console.warn('[AGAI] État du conflit indisponible :',error);}
  }
}
async function agaiShowLocalConflictResolution(){
  const body=agaiConflictModal('Mes saisies en conflit');
  const entries=Object.entries(_rcDeferredDirty).filter(function(pair){
    return pair[1]&&pair[1].kind==='local-conflict'&&_rcPendingDirty.has(pair[0])
      &&_rcPendingIdInScope(pair[0]);
  });
  if(!entries.length){body.textContent='Aucun brouillon local en conflit.';return;}
  body.innerHTML=entries.map(function(pair){
    const marker=pair[1];return '<div style="border:1px solid #F59E0B;border-radius:8px;padding:10px;margin-bottom:8px;">'
      +'<strong>'+agaiConflictEscape(pair[0])+'</strong><br>'
      +(marker.draftState==='resolved'?'Décision administrateur disponible.'
        :marker.draftId?'Brouillon transmis, en attente de décision.'
          :'Brouillon encore sur cet appareil ; transmission en attente.')
      +(!marker.draftId?'<br><button type="button" class="btn sm" '
        +'data-conflict-send="'+agaiConflictEscape(pair[0])+'">Transmettre maintenant</button>':'')
      +(marker.draftState==='resolved'?'<br><button type="button" class="btn sm" '
        +'data-conflict-apply="'+agaiConflictEscape(pair[0])+'">Voir et appliquer la décision</button>':'')
      +'</div>';
  }).join('')+'<p>Ne videz pas les données de cet appareil avant la résolution.</p>';
  body.querySelectorAll('[data-conflict-send]').forEach(function(button){
    button.addEventListener('click',async function(){
      button.disabled=true;
      await agaiRefreshLocalConflictDrafts();
      agaiShowLocalConflictResolution();
    });
  });
  body.querySelectorAll('[data-conflict-apply]').forEach(function(button){
    button.addEventListener('click',function(){agaiShowConflictDecision(button.dataset.conflictApply);});
  });
}
async function agaiShowConflictDecision(id){
  const marker=_rcDeferredDirty[id];if(!marker||!marker.draftId)return;
  const body=agaiConflictModal('Décision sur '+id);
  body.textContent='Lecture de la fiche arbitrée…';
  try{
    const result=await agaiConflictRpc('agai_intervention_conflict_status',{
      p_conflict_id:marker.draftId
    });
    const local=_rcSplitAll(_buildDataObject()).find(function(row){return row.id===id;});
    if(result.status!=='resolved'||!result.recordData||!local){
      body.textContent='La décision ou la fiche n’est pas encore disponible.';return;
    }
    body.innerHTML='<p>Comparez votre saisie conservée et la fiche officielle après arbitrage. '
      +'En acceptant, la fiche officielle remplacera la copie locale sur cet appareil.</p>'
      +agaiConflictDiff(local.data,result.recordData,false)
      +'<button type="button" class="btn pr" id="agai-conflict-apply" style="margin-top:12px;">'
      +'Accepter la fiche arbitrée sur cet appareil</button>';
    body.querySelector('#agai-conflict-apply').addEventListener('click',function(){agaiApplyConflictDecision(id);});
  }catch(error){body.textContent='Décision indisponible : '+error.message;}
}
async function agaiApplyConflictDecision(id){
  const marker=_rcDeferredDirty[id];
  if(!marker||!marker.draftId||_rcSaving||_rcPulling)return;
  const button=document.getElementById('agai-conflict-apply');
  if(button)button.disabled=true;
  try{
  const local=_rcSplitAll(_buildDataObject()).find(function(row){return row.id===id;});
  if(!local||_rcSyncSignature(local)!==marker.localSignature){
    showToast('Une nouvelle saisie locale existe : elle ne sera pas effacée. Un nouvel arbitrage est nécessaire.','warn');
    delete _rcDeferredDirty[id];_rcPersistDeferredDirty();_rcScheduleRetry(0);return;
  }
  const result=await agaiConflictRpc('agai_intervention_conflict_status',{
    p_conflict_id:marker.draftId
  });
  if(result.status!=='resolved'||result.recordId!==id||!result.recordData)return;
  const before=_rcDirtyGeneration;
  if(!await _rcOutboxDelete([id])){
    showToast('La file locale n’a pas pu être mise à jour. Rien n’a été effacé.','error');return;
  }
  const latest=_rcSplitAll(_buildDataObject()).find(function(row){return row.id===id;});
  if(before!==_rcDirtyGeneration||!latest||_rcSyncSignature(latest)!==marker.localSignature){
    if(latest&&!await _rcOutboxPutRows([latest])){
      showToast('Nouvelle saisie locale détectée : sa conservation doit être vérifiée avant de quitter cette page.','error',10000);
      return;
    }
    delete _rcDeferredDirty[id];_rcPersistDeferredDirty();_rcScheduleRetry(0);
    showToast('Nouvelle modification détectée : elle reste en attente, sans écrasement.','warn');
    return;
  }
  const adopted=Object.assign({},result.recordData);
  for(const key of ['frelonPhotos','_pdfCache','_pdfAutorisation',
    '_pdfAttestation','_pdfAutorisations','_pdfAttestations']){
    if(local.data&&Object.prototype.hasOwnProperty.call(local.data,key))adopted[key]=local.data[key];
  }
  if(local.data&&local.data._frelonData&&local.data._frelonData.photo){
    adopted._frelonData=Object.assign({},adopted._frelonData||{},
      {photo:local.data._frelonData.photo});
  }
  _rcReplaceLocalOperationalRecord(local.caserne,local.type,adopted);
  _rcPendingDirty.delete(id);delete _rcDeferredDirty[id];
  _rcPersistPendingDirty();_rcPersistDeferredDirty();
  _writeLocalCache(_buildDataObject());
  _jbSetStatus(_rcPendingCountInScope()?'pending':'ok');
  agaiCloseConflictModal();
  showToast('Fiche arbitrée reçue sur cet appareil.','success');
  }catch(error){
    showToast('La fiche arbitrée n’a pas pu être appliquée : '+error.message,'error');
  }finally{if(button)button.disabled=false;}
}

window.setTimeout(function(){agaiRefreshLocalConflictDrafts().catch(function(error){
  console.warn('[AGAI] Suivi initial des conflits indisponible :',error);
});},10000);
window.setInterval(function(){agaiRefreshLocalConflictDrafts().catch(function(error){
  console.warn('[AGAI] Suivi des conflits indisponible :',error);
});},120000);
