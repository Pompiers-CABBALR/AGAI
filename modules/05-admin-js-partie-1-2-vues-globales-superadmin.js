// === MODULE: admin.js (partie 1/2 — vues globales superadmin) ===
// ══════════════════════════════════════════════════════
// VUES GLOBALES — Superadmin & Chef de corps
// ══════════════════════════════════════════════════════
function showGlobalView(role){
  if(role==='superadmin'&&!isSuperAdmin()){
    showToast('Activez vos pouvoirs superadministrateur pour cette vue.','warn');
    return;
  }
  if(role==='chef_corps'&&GLOBAL_ROLE!=='chef_corps'&&!isSuperAdmin())return;
  document.getElementById('app').style.display='none';
  const gv=document.getElementById('global-view');
  gv.style.display='block';
  document.getElementById('gv-title').textContent=role==='superadmin'?'Super Administrateur — Toutes casernes':'Chef de Corps — Tableau de bord';
  document.getElementById('gv-role').textContent=role==='superadmin'?'Gestion globale':'Statistiques consolidées';
  // Bouton retour caserne pour superadmin
  const gvNav=document.getElementById('gv-nav-extra');
  if(gvNav){
    if(role==='superadmin'&&CC()){
      gvNav.innerHTML=`<button onclick="retourCaserne()" style="background:rgba(255,255,255,.15);border:none;color:#fff;padding:6px 14px;border-radius:8px;cursor:pointer;font-size:12px;margin-right:8px;">← ${CC().nom}</button>`;
    } else if(role==='chef_corps'){
      gvNav.innerHTML='<button onclick="ccEditMesInfos()" style="background:rgba(255,255,255,.15);border:none;color:#fff;padding:6px 14px;border-radius:8px;cursor:pointer;font-size:12px;margin-right:8px;">&#x1F464; Mes informations</button>'
        +'<button onclick="ccAccederEspaceSaisie()" style="background:rgba(255,255,255,.25);border:none;color:#fff;padding:6px 14px;border-radius:8px;cursor:pointer;font-size:12px;font-weight:600;">✏️ Mon espace de saisie</button>';
    } else {
      gvNav.innerHTML='';
    }
  }
  if(role==='superadmin')renderSuperAdmin();
  else renderChefCorps();
  if(typeof _rcRefreshRealtimeScope==='function')_rcRefreshRealtimeScope();
}
function retourCaserne(){
  document.getElementById('global-view').style.display='none';
  document.getElementById('app').style.display='flex';
  if(typeof _rcRefreshRealtimeScope==='function')_rcRefreshRealtimeScope();
}

// ══════════════════════════════════════════════════════
// CONFIGURATION DES TYPES D'ENGINS (superadmin)
// ══════════════════════════════════════════════════════

function _trimLoginHistoryDeleted(){
  const entries=Object.entries(LOGIN_HISTORY_DELETED||{}).sort(function(a,b){return String(b[1]).localeCompare(String(a[1]));}).slice(0,2000);
  LOGIN_HISTORY_DELETED=Object.fromEntries(entries);
}
function loginHistoryRetentionPartition(entries){
  const sorted=(entries||[]).filter(function(entry){return entry&&entry.id&&!LOGIN_HISTORY_DELETED[entry.id];}).slice().sort(function(a,b){return String(b.hConnexion||'').localeCompare(String(a.hConnexion||''));});
  const counts={},kept=[],removed=[];
  sorted.forEach(function(entry){
    // Le même identifiant peut théoriquement exister dans deux casernes : la
    // limite s'applique donc à un compte dans sa caserne, pas au seul login.
    const key=String(entry.caserneId||'_GLOBAL')+'\u0000'+String(entry.login||'Compte inconnu');
    counts[key]=(counts[key]||0)+1;
    if(counts[key]<=LOGIN_HISTORY_PER_ACCOUNT_MAX)kept.push(entry);else removed.push(entry);
  });
  return {kept:kept.slice(0,LOGIN_HISTORY_MAX),removed:removed};
}
function pruneLoginHistoryToRecentLimit(syncDeletes){
  const partition=loginHistoryRetentionPartition(LOGIN_HISTORY);
  if(!partition.removed.length){LOGIN_HISTORY=partition.kept;return partition.removed;}
  const deletedAt=new Date().toISOString(),groups={};
  partition.removed.forEach(function(entry){
    LOGIN_HISTORY_DELETED[entry.id]=deletedAt;
    const caserneId=entry.caserneId||'_GLOBAL';
    (groups[caserneId]||(groups[caserneId]=[])).push(entry.id);
  });
  LOGIN_HISTORY=partition.kept;_trimLoginHistoryDeleted();
  if(syncDeletes&&typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcMarkDeleted==='function'){
    Object.keys(groups).forEach(function(caserneId){_rcMarkDeleted(caserneId,'login',groups[caserneId]);});
  }
  return partition.removed;
}
function deleteLoginHistoryEntries(ids){
  if(!isSuperAdmin()){showToast('Accès réservé au super-administrateur','warn');return;}
  const unique=[...new Set((ids||[]).filter(Boolean))];
  if(!unique.length){showToast('Aucune connexion sélectionnée','warn');return;}
  const deletedAt=new Date().toISOString();
  unique.forEach(function(id){LOGIN_HISTORY_DELETED[id]=deletedAt;});
  _trimLoginHistoryDeleted();
  const before=LOGIN_HISTORY.length;
  LOGIN_HISTORY=LOGIN_HISTORY.filter(function(entry){return!LOGIN_HISTORY_DELETED[entry.id];});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  showToast((before-LOGIN_HISTORY.length)+' connexion(s) supprimée(s)','success');
  renderSuperAdmin();
}
function deleteAllLoginHistory(){
  if(!isSuperAdmin()){showToast('Accès réservé au super-administrateur','warn');return;}
  if(!LOGIN_HISTORY.length){showToast('L’historique est déjà vide','info');return;}
  confirmModal('Effacer définitivement la totalité de l’historique des connexions ?',function(){
    deleteLoginHistoryEntries(LOGIN_HISTORY.map(function(entry){return entry.id;}));
  });
}
function updateLoginHistorySelectionCount(){
  const selected=[...document.querySelectorAll('.login-history-check:checked')];
  const btn=document.getElementById('login-history-delete-selected');
  if(btn){btn.disabled=!selected.length;btn.textContent='🗑️ Supprimer la sélection'+(selected.length?' ('+selected.length+')':'');}
  document.querySelectorAll('.login-history-group-all').forEach(function(all){
    const checks=[...all.closest('table').querySelectorAll('.login-history-check')];
    const selectedGroup=checks.filter(function(box){return box.checked;});
    all.checked=!!checks.length&&selectedGroup.length===checks.length;
    all.indeterminate=selectedGroup.length>0&&selectedGroup.length<checks.length;
  });
}
function toggleLoginHistoryGroupSelection(master){
  master.closest('table').querySelectorAll('.login-history-check').forEach(function(box){box.checked=master.checked;});
  updateLoginHistorySelectionCount();
}
function deleteSelectedLoginHistory(){
  if(!isSuperAdmin()){showToast('Accès réservé au super-administrateur','warn');return;}
  const ids=[...document.querySelectorAll('.login-history-check:checked')].map(function(box){return box.dataset.sessionId;}).filter(Boolean);
  if(!ids.length){showToast('Sélectionnez au moins une connexion','warn');return;}
  confirmModal('Supprimer définitivement les '+ids.length+' connexion(s) sélectionnée(s) ?',function(){deleteLoginHistoryEntries(ids);});
}

function normalizeLoginHistorySessions(){
  let changed=false;
  const now=Date.now();
  const byLogin={};
  LOGIN_HISTORY.forEach(function(entry){
    if(!entry)return;
    if(entry.hDeconnexion&&entry.actif){entry.actif=false;changed=true;}
    const key=entry.login||'';
    if(!byLogin[key])byLogin[key]=[];
    byLogin[key].push(entry);
  });
  Object.values(byLogin).forEach(function(entries){
    entries.sort(function(a,b){return String(b.hConnexion||'').localeCompare(String(a.hConnexion||''));});
    entries.forEach(function(entry,index){
      if(!entry.actif||entry.hDeconnexion)return;
      const started=new Date(entry.hConnexion||0).getTime();
      if(index>0){
        entry.actif=false;
        entry.hDeconnexion=entries[0].hConnexion||new Date().toISOString();
        entry.fermetureAuto='Remplacée par une connexion plus récente';
        changed=true;
      }else if(!Number.isFinite(started)||now-started>=SESSION_DURATION_MS){
        entry.actif=false;
        entry.hDeconnexion=Number.isFinite(started)?new Date(started+SESSION_DURATION_MS).toISOString():new Date().toISOString();
        entry.fermetureAuto='Session expirée automatiquement';
        changed=true;
      }
    });
  });
  return changed;
}

function isLoginHistorySessionActive(entry){
  if(!entry||!entry.actif||entry.hDeconnexion)return false;
  const lastSeen=new Date(entry.lastSeenAt||entry.hConnexion||0).getTime();
  return Number.isFinite(lastSeen)&&Date.now()-lastSeen<LOGIN_PRESENCE_TIMEOUT_MS;
}

const LOGIN_HISTORY_PANEL_STATE=new Map();
function loginHistoryPanelKey(type,id){return type+':'+String(id||'inconnu');}
function toggleLoginHistoryPanel(header){
  const content=header&&header.nextElementSibling;
  if(!content)return;
  const key=header.getAttribute('data-login-panel-key')||'';
  const open=content.style.display==='none';
  content.style.display=open?'block':'none';
  if(key)LOGIN_HISTORY_PANEL_STATE.set(key,open);
  const arrow=header.querySelector('[data-login-panel-arrow]');
  if(arrow)arrow.textContent=open?'▲':'▼';
}
function loginHistoryPanelDisplay(key,defaultOpen){
  return LOGIN_HISTORY_PANEL_STATE.has(key)?LOGIN_HISTORY_PANEL_STATE.get(key):defaultOpen;
}

function renderLoginHistoryAccount(group,colour){
  group.entries.sort(function(a,b){return String(b.hConnexion||'').localeCompare(String(a.hConnexion||''));});
  const fmt=function(value){
    const date=new Date(value);
    return Number.isNaN(date.getTime())?'—':date.toLocaleDateString('fr-FR')+' '+date.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
  };
  const latest=group.entries[0];
  const active=isLoginHistorySessionActive(latest);
  const panelKey=loginHistoryPanelKey('compte',group.login);
  const panelOpen=loginHistoryPanelDisplay(panelKey,false);
  return '<div style="border:1px solid #eee;border-radius:10px;margin:8px 10px;overflow:hidden;background:#fff;">'
    +'<div data-login-panel-key="'+escHtml(panelKey)+'" style="background:#fafafa;padding:9px 12px;display:flex;align-items:center;gap:10px;cursor:pointer;" onclick="toggleLoginHistoryPanel(this)">'
    +'<div style="flex:1;"><span style="font-weight:600;font-size:13px;">'+escHtml(group.prenom||'')+' '+escHtml(group.nom||'')+'</span>'
    +'<span style="font-family:monospace;font-size:11px;color:#999;margin-left:8px;">'+escHtml(group.login||'')+'</span></div>'
    +(active?'<span style="background:#ECFDF5;color:#065F46;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600;">🟢 Connecté</span>':'<span style="background:#F3F4F6;color:#6B7280;padding:2px 8px;border-radius:10px;font-size:11px;">Déconnecté</span>')
    +'<span style="font-size:11px;color:#999;">'+group.entries.length+' connexion(s)</span><span data-login-panel-arrow style="color:#aaa;">'+(panelOpen?'▲':'▼')+'</span></div>'
    +'<div style="display:'+(panelOpen?'block':'none')+';overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:11px;">'
    +'<thead><tr style="background:#f5f5f7;"><th style="padding:6px;width:34px;text-align:center;"><input type="checkbox" class="login-history-group-all" onchange="toggleLoginHistoryGroupSelection(this)" aria-label="Sélectionner toutes les connexions de ce compte"/></th>'
    +'<th style="padding:6px 12px;font-weight:600;text-align:left;">Connexion</th><th style="padding:6px 12px;font-weight:600;text-align:left;">Dernière activité</th><th style="padding:6px 12px;font-weight:600;text-align:left;">Déconnexion</th><th style="padding:6px 12px;font-weight:600;text-align:left;">Support</th><th style="padding:6px 12px;font-weight:600;text-align:left;">Statut</th></tr></thead><tbody>'
    +group.entries.map(function(entry){
      const online=isLoginHistorySessionActive(entry);
      const closure=entry.fermetureAuto?' title="'+escHtml(entry.fermetureAuto)+'"':'';
      return '<tr style="border-top:1px solid #f0f0f0;"><td style="padding:6px;text-align:center;"><input type="checkbox" class="login-history-check" data-session-id="'+escHtml(entry.id)+'" onchange="updateLoginHistorySelectionCount()" aria-label="Sélectionner cette connexion"/></td>'
        +'<td style="padding:6px 12px;color:#444;">'+fmt(entry.hConnexion)+'</td><td style="padding:6px 12px;color:#444;">'+fmt(entry.lastSeenAt||entry.hConnexion)+'</td><td style="padding:6px 12px;color:#444;"'+closure+'>'+(entry.hDeconnexion?fmt(entry.hDeconnexion):'—')+'</td><td style="padding:6px 12px;color:#64748B;">'+escHtml([entry.support,entry.navigateur,entry.appVersion].filter(Boolean).join(' · ')||'Non renseigné')+'</td>'
        +'<td style="padding:6px 12px;">'+(online?'<span style="color:#065F46;font-weight:600;">🟢 En ligne</span>':'<span style="color:#9CA3AF;">Déconnecté</span>')+'</td></tr>';
    }).join('')
    +'</tbody></table></div></div>';
}

function renderLoginHistoryByCaserne(){
  if(!LOGIN_HISTORY.length)return '<div style="font-size:12px;color:#999;text-align:center;padding:20px;">Aucune connexion enregistrée</div>';
  const normalized=normalizeLoginHistorySessions();
  if(normalized)window.setTimeout(function(){saveData();},0);
  const caserneGroups={};
  LOGIN_HISTORY.forEach(function(entry){
    const caserneId=entry.caserneId||'_GLOBAL';
    if(!caserneGroups[caserneId]){
      const known=CASERNES.find(function(c){return c.id===caserneId;});
      caserneGroups[caserneId]={
        id:caserneId,
        name:entry.caserne||(known&&known.nom)||(caserneId==='_GLOBAL'?'Comptes globaux':'Caserne non renseignée'),
        colour:(known&&known.couleur)||'#64748B',
        entries:[],
        accounts:{}
      };
    }
    const caserne=caserneGroups[caserneId];
    caserne.entries.push(entry);
    const login=entry.login||'Compte inconnu';
    if(!caserne.accounts[login])caserne.accounts[login]={login:login,prenom:entry.prenom,nom:entry.nom,entries:[]};
    caserne.accounts[login].entries.push(entry);
  });
  return Object.values(caserneGroups).sort(function(a,b){return a.name.localeCompare(b.name,'fr');}).map(function(caserne){
    const accounts=Object.values(caserne.accounts).sort(function(a,b){
      return ((a.nom||'')+' '+(a.prenom||'')).localeCompare((b.nom||'')+' '+(b.prenom||''),'fr');
    });
    const activeCount=accounts.filter(function(account){
      account.entries.sort(function(a,b){return String(b.hConnexion||'').localeCompare(String(a.hConnexion||''));});
      return isLoginHistorySessionActive(account.entries[0]);
    }).length;
    const panelKey=loginHistoryPanelKey('caserne',caserne.id);
    const panelOpen=loginHistoryPanelDisplay(panelKey,true);
    return '<div style="border:1px solid '+caserne.colour+'55;border-radius:12px;margin-bottom:12px;overflow:hidden;">'
      +'<div data-login-panel-key="'+escHtml(panelKey)+'" style="background:'+caserne.colour+'12;padding:11px 14px;display:flex;align-items:center;gap:10px;cursor:pointer;" onclick="toggleLoginHistoryPanel(this)">'
      +'<span style="width:10px;height:10px;border-radius:50%;background:'+caserne.colour+';"></span><strong style="font-size:13px;color:'+caserne.colour+';">'+escHtml(caserne.name)+'</strong>'
      +'<span style="font-size:11px;color:#64748B;">'+accounts.length+' compte(s) · '+caserne.entries.length+' connexion(s)</span>'
      +(activeCount?'<span style="margin-left:auto;background:#ECFDF5;color:#065F46;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600;">🟢 '+activeCount+' en ligne</span>':'<span style="margin-left:auto;font-size:11px;color:#94A3B8;">Aucune session en ligne</span>')
      +'<span data-login-panel-arrow style="color:#94A3B8;">'+(panelOpen?'▲':'▼')+'</span></div><div style="display:'+(panelOpen?'block':'none')+';">'
      +accounts.map(function(account){return renderLoginHistoryAccount(account,caserne.colour);}).join('')
      +'</div></div>';
  }).join('');
}
function renderLoginHistorySummary(){
  if(!LOGIN_HISTORY.length)return'';
  const sorted=LOGIN_HISTORY.slice().sort(function(a,b){return String(a.hConnexion||'').localeCompare(String(b.hConnexion||''));});
  const fmt=function(value){const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleDateString('fr-FR')+' '+d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});};
  return '<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:9px;padding:8px 11px;margin-bottom:10px;font-size:11px;color:#475569;display:flex;gap:14px;flex-wrap:wrap;"><strong>'+LOGIN_HISTORY.length+' connexion(s) conservée(s)</strong><span>6 dernières maximum par compte</span><span>Du '+fmt(sorted[0]&&sorted[0].hConnexion)+' au '+fmt(sorted[sorted.length-1]&&sorted[sorted.length-1].hConnexion)+'</span><span>Support et navigateur enregistrés</span></div>';
}
function refreshLoginHistoryPanel(){
  const panel=document.getElementById('login-history-content');if(!panel)return;
  panel.innerHTML=renderLoginHistorySummary()+renderLoginHistoryByCaserne();
}
window.setInterval(function(){
  const globalView=document.getElementById('global-view');
  if(globalView&&globalView.style.display!=='none'&&GLOBAL_ROLE==='superadmin')refreshLoginHistoryPanel();
},30000);

function operationalHealthReport(){
  const issues=[],vehicleUse={},personnelUse={},seenIds={};
  const add=function(severity,station,iv,message){issues.push({severity:severity,station:station,iv:iv&&iv.id||'',message:message});};
  OP_CASERNES().forEach(function(caserne){
    const data=CASERNE_DATA[caserne.id]||{},all=[].concat(data.ivs||[],data.pilpIvs||[]);
    if(!caserneVehicleCatalog(caserne.id,'').length)add('error',caserne.nom,null,'Aucun véhicule détecté : le passage d’une intervention en cours est impossible.');
    all.forEach(function(iv){
      if(!iv||!iv.id)return;
      const idKey=caserne.id+'|'+iv.id;
      if(seenIds[idKey])add('error',caserne.nom,iv,'Identifiant d’intervention présent plusieurs fois.');
      seenIds[idKey]=true;
      if(iv.s==='selectionne'&&!iv.agr)add('error',caserne.nom,iv,'Intervention sélectionnée sans chef d’agrès.');
      if(iv.s!=='en-cours')return;
      if(!iv.agr)add('error',caserne.nom,iv,'Intervention en cours sans chef d’agrès.');
      const vehicles=interventionVehicleNames(iv),personnel=interventionActivePersonnelLogins(iv);
      const scheduleBounds=interventionOperationalConflictBounds(iv);
      const scheduleConflict=findPersonnelScheduleConflict(personnel,scheduleBounds.start,Date.now()+1000);
      if(scheduleConflict)add('warn',caserne.nom,iv,'Présence à régulariser : '+personnelScheduleConflictMessage(scheduleConflict));
      if(!vehicles.length)add('error',caserne.nom,iv,'Intervention en cours sans véhicule enregistré.');
      if(!personnel.length)add('error',caserne.nom,iv,'Intervention en cours sans équipage enregistré.');
      if(iv.agr&&personnel.length&&!personnel.includes(iv.agr))add('error',caserne.nom,iv,'Le chef d’agrès responsable n’apparaît pas dans l’équipage engagé.');
      const structuredCrew=[].concat(iv._equipage1||[],iv._equipage2||[]);
      if(structuredCrew.length&&!structuredCrew.some(function(member){return /conduct/i.test(String(member&&member.role||''));}))add('error',caserne.nom,iv,'Aucun conducteur identifié dans l’équipage engagé.');
      vehicles.forEach(function(vehicle){const key=caserne.id+'|'+vehicle;(vehicleUse[key]||(vehicleUse[key]=[])).push({iv:iv,station:caserne.nom,value:vehicle});});
      personnel.forEach(function(login){const key=caserne.id+'|'+login;(personnelUse[key]||(personnelUse[key]=[])).push({iv:iv,station:caserne.nom,value:login});});
    });
    const routeGroups={};
    all.filter(function(iv){return iv&&iv.agr&&['selectionne','en-cours'].includes(iv.s);}).forEach(function(iv){
      const key=iv.agr,order=Number(iv._routeOrder)||0;
      if(!order)return;
      const orderKey=key+'|'+order;
      if(routeGroups[orderKey])add('warn',caserne.nom,iv,'Numéro de tournée '+order+' déjà utilisé par '+iv.agr+'.');
      routeGroups[orderKey]=iv.id;
    });
  });
  Object.values(vehicleUse).filter(function(list){return list.length>1;}).forEach(function(list){list.forEach(function(item){add('error',item.station,item.iv,'Véhicule '+item.value+' engagé simultanément sur plusieurs interventions.');});});
  Object.values(personnelUse).filter(function(list){return list.length>1;}).forEach(function(list){list.forEach(function(item){add('error',item.station,item.iv,'Agent '+item.value+' engagé simultanément sur plusieurs interventions.');});});
  const pendingIds=typeof _rcPendingDirty!=='undefined'?Array.from(_rcPendingDirty):[];
  const pending=pendingIds.length,now=Date.now();
  const deferredDetails=pendingIds.filter(function(id){return typeof _rcDeferredDirty!=='undefined'&&(Number(_rcDeferredDirty[id]&&_rcDeferredDirty[id].until||0)>now||typeof _rcConfigRecoveryHeld==='function'&&_rcConfigRecoveryHeld(id));}).map(function(id){return {id:id,until:Number(_rcDeferredDirty[id].until||0),reason:String(_rcDeferredDirty[id].reason||'')};});
  const pendingDetails=pendingIds.map(function(id){return {id:id,since:typeof _rcPendingSince!=='undefined'?Number(_rcPendingSince[id]||0):0,deferred:deferredDetails.some(function(item){return item.id===id;}),reason:typeof _rcDeferredDirty!=='undefined'&&_rcDeferredDirty[id]?String(_rcDeferredDirty[id].reason||''):''};}).sort(function(a,b){return (a.since||now)-(b.since||now);});
  const oldestPendingAt=pendingDetails.length?Number(pendingDetails[0].since||0):0;
  const online=(LOGIN_HISTORY||[]).filter(isLoginHistorySessionActive);
  const health=window._agaiSyncHealth||{};
  return {issues:issues,pending:pending,pendingDetails:pendingDetails,deferred:deferredDetails.length,oldestPendingAt:oldestPendingAt,online:online,legacyProtected:Number(window._agaiLegacyStatusMetadataCount)||0,atomicState:typeof _rcAtomicServerState==='string'?_rcAtomicServerState:'unknown',authBridgeState:_agaiAuthBridgeState,authBridgeHealth:_agaiAuthBridgeHealth,serverCircuitUntil:typeof _agaiServerCircuitOpenUntil==='number'?_agaiServerCircuitOpenUntil:0,syncState:health.state||'loading',lastOkAt:health.lastOkAt||null,lastPushOkAt:health.lastPushOkAt||null,lastPullOkAt:health.lastPullOkAt||null,lastErrorAt:health.lastErrorAt||null,lastError:health.lastError||'',lastPushError:health.lastPushError||'',lastPullError:health.lastPullError||''};
}
function renderOperationalHealthPanel(){
  const report=operationalHealthReport(),errors=report.issues.filter(function(issue){return issue.severity==='error';}).length,warnings=report.issues.length-errors;
  const syncFailed=report.syncState==='error'||!!report.lastError;
  const colour=errors||syncFailed?'#B91C1C':warnings||report.pending?'#B45309':'#047857';
  const background=errors||syncFailed?'#FEF2F2':warnings||report.pending?'#FFFBEB':'#ECFDF5';
  const fmt=function(value){if(!value)return'Jamais sur cet appareil';const date=new Date(value);return Number.isNaN(date.getTime())?'—':date.toLocaleDateString('fr-FR')+' '+date.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});};
  const age=function(value){if(!value)return'Âge inconnu';const minutes=Math.max(0,Math.floor((Date.now()-value)/60000));return minutes<1?'moins d’une minute':minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+(minutes%60)+' min';};
  const deviceVersions=[...new Set(report.online.map(function(entry){return entry.appVersion||'Version non renseignée';}))];
  const outdated=report.online.filter(function(entry){return entry.appVersion&&entry.appVersion!==APP_VERSION;}).length;
  const healthLabel=errors?errors+' anomalie(s)':syncFailed?'Synchronisation en erreur':report.deferred?report.deferred+' action(s) isolée(s)':report.pending?report.pending+' action(s) en attente':warnings?warnings+' vigilance(s)':'Aucune anomalie détectée';
  return '<div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #E2E8F0;">'
    +'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;"><h3 style="font-size:15px;font-weight:700;margin:0;">🩺 Santé opérationnelle</h3><span style="background:'+background+';color:'+colour+';border-radius:12px;padding:3px 9px;font-size:11px;font-weight:700;">'+healthLabel+'</span><button class="btn sm" style="margin-left:auto;" onclick="refreshOperationalHealthPanel()">↻ Actualiser</button></div>'
    +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin-bottom:12px;">'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">ACTIONS EN ATTENTE</div><strong style="font-size:18px;color:'+(report.pending?'#B45309':'#047857')+';">'+report.pending+'</strong><div style="font-size:10px;color:#64748B;">'+(report.pending?escHtml(age(report.oldestPendingAt)):'File vide')+(report.deferred?' · '+report.deferred+' isolée(s)':'')+'</div></div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">UTILISATEURS EN LIGNE</div><strong style="font-size:18px;">'+report.online.length+'</strong></div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">FICHES ANCIENNES PROTÉGÉES</div><strong style="font-size:18px;color:#047857;">'+report.legacyProtected+'</strong></div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">PROTECTION SERVEUR V238</div><strong id="sa-atomic-state" style="font-size:11px;color:'+(report.atomicState==='active'?'#047857':report.atomicState==='missing'?'#B45309':'#64748B')+';">'+(report.atomicState==='active'?'Active':report.atomicState==='missing'?'Script v238 à installer':report.atomicState==='error'?'Vérification impossible':'Vérification…')+'</strong></div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">LIAISON DES COMPTES V239</div><strong id="sa-auth-link-state" style="font-size:11px;color:#B45309;">'+(report.authBridgeState==='disabled'?'Suspendue pour stabilité':report.authBridgeState==='deferred'?'En attente de Sync OK':report.authBridgeState==='missing'?'Script v239 à installer':report.authBridgeState==='error'?'Vérification impossible':'Vérification…')+'</strong>'+(AUTH_LINK_MODE==='canary'&&CU&&_agaiAuthLinkEligible(CU)?'<div style="margin-top:6px;"><button type="button" class="btn sm" id="agai-auth-pilot-launch" onclick="startManualAccountLinkPilot()"'+(_agaiAuthPilotReady()?'':' disabled')+'>'+(_agaiIsNewLinkPilot(CU.l)?'Rattacher mon compte':'Vérifier mon compte existant')+'</button>'+(_agaiIsNewLinkPilot(CU.l)?'<div id="agai-pilot-server-state" style="font-size:10px;color:#64748B;margin-top:4px;">Vérification du service pilote…</div>':'')+'</div>':'')+'</div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">DERNIER ENVOI RÉUSSI</div><strong style="font-size:11px;">'+escHtml(fmt(report.lastPushOkAt))+'</strong></div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">DERNIÈRE RÉCEPTION RÉUSSIE</div><strong style="font-size:11px;">'+escHtml(fmt(report.lastPullOkAt))+'</strong></div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">PROTECTION ANTI-SATURATION</div><strong style="font-size:11px;color:'+(report.serverCircuitUntil>Date.now()?'#B45309':'#047857')+';">'+(report.serverCircuitUntil>Date.now()?'Pause jusqu’à '+new Date(report.serverCircuitUntil).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'Disponible')+'</strong></div>'
    +'<div style="background:#F8FAFC;border-radius:9px;padding:9px;"><div style="font-size:10px;color:#64748B;">VERSIONS ACTIVES</div><strong style="font-size:10px;overflow-wrap:anywhere;color:'+(outdated?'#B45309':'inherit')+';">'+escHtml(deviceVersions.join(' · ')||APP_VERSION)+'</strong>'+(outdated?'<div style="font-size:10px;color:#B45309;">'+outdated+' appareil(s) à actualiser</div>':'')+'</div></div>'
    +(report.lastError?'<div style="background:#FEF2F2;color:#991B1B;border-radius:8px;padding:8px 10px;font-size:11px;margin-bottom:10px;"><strong>Dernière erreur :</strong> '+escHtml(report.lastError)+' · '+escHtml(fmt(report.lastErrorAt))+'</div>':'')
    +'<div style="margin-bottom:10px;"><button class="btn sm" onclick="agaiOpenConfigRecoveryBackups()">Configurations sauvegardées sur cet appareil</button></div>'
    +(report.pendingDetails.length?'<div style="margin-bottom:10px;border:1px solid #FDE68A;border-radius:9px;overflow:hidden;">'+(report.deferred?'<div style="padding:7px 9px;background:#FFFBEB;text-align:right;"><button class="btn sm" style="font-size:10px;padding:4px 8px;" onclick="retryAllPendingRecords()">↻ Réessayer toutes les actions</button></div>':'')+report.pendingDetails.slice(0,10).map(function(item){return '<div style="padding:7px 9px;border-bottom:1px solid #FEF3C7;font-size:10px;display:flex;align-items:center;gap:7px;"><span style="flex:1;overflow-wrap:anywhere;"><strong>'+escHtml(item.id)+'</strong> · '+escHtml(age(item.since))+(item.deferred?' · isolée'+(item.reason?' : '+escHtml(item.reason):''):'')+'</span><button class="btn sm" style="font-size:10px;padding:3px 7px;" onclick="retrySinglePendingRecord(\''+encodeURIComponent(item.id)+'\')">Réessayer</button></div>';}).join('')+'</div>':'')
    +(report.issues.length?'<div style="max-height:260px;overflow:auto;border:1px solid #E5E7EB;border-radius:9px;">'+report.issues.slice(0,100).map(function(issue){return '<div style="padding:7px 9px;border-bottom:1px solid #F1F5F9;font-size:11px;display:flex;gap:8px;"><span>'+(issue.severity==='error'?'🔴':'🟠')+'</span><span><strong>'+escHtml(issue.station)+'</strong>'+(issue.iv?' · '+escHtml(issue.iv):'')+' — '+escHtml(issue.message)+'</span></div>';}).join('')+'</div>':'<div style="font-size:12px;color:#047857;">Les statuts actifs, véhicules, personnels et numéros de tournée sont cohérents.</div>')
    +'</div>';
}
function retrySinglePendingRecord(encodedId){
  if(!isSuperAdmin()){showToast('Action réservée au superadministrateur.','warn');return;}
  const id=decodeURIComponent(String(encodedId||''));
  if(!id||typeof _rcPendingDirty==='undefined'||!_rcPendingDirty.has(id)){showToast('Cette action n’est plus en attente.','info');refreshOperationalHealthPanel();return;}
  if(typeof _rcConfigRecoveryHeld==='function'&&_rcConfigRecoveryHeld(id)){agaiOpenStationConfigRecovery();return;}
  if(typeof _agaiAllowServerProbeNow==='function')_agaiAllowServerProbeNow();
  if(typeof _rcClearDeferred==='function')_rcClearDeferred([id]);
  if(typeof _rcScheduleRetry==='function')_rcScheduleRetry(0);
  showToast('Nouvelle tentative lancée uniquement pour cette action.','info');
  window.setTimeout(refreshOperationalHealthPanel,800);
}
function retryAllPendingRecords(){
  if(!isSuperAdmin()){showToast('Action réservée au superadministrateur.','warn');return;}
  const pending=typeof _rcPendingDirty!=='undefined'?Array.from(_rcPendingDirty):[];
  const ids=pending.filter(function(id){return typeof _rcConfigRecoveryHeld!=='function'||!_rcConfigRecoveryHeld(id);});
  if(!ids.length&&pending.length){agaiOpenStationConfigRecovery();return;}
  if(!ids.length){showToast('Aucune action en attente.','info');refreshOperationalHealthPanel();return;}
  if(typeof _agaiAllowServerProbeNow==='function')_agaiAllowServerProbeNow();
  if(typeof _rcClearDeferred==='function')_rcClearDeferred(ids);
  if(typeof _rcScheduleRetry==='function')_rcScheduleRetry(0);
  _jbSetStatus('pending');
  showToast('Nouvelle tentative lancée pour '+ids.length+' action(s).','info');
  window.setTimeout(refreshOperationalHealthPanel,800);
}
function refreshOperationalHealthPanel(){const panel=document.getElementById('sa-health-panel');if(panel)panel.innerHTML=renderOperationalHealthPanel();if(typeof _rcCheckAtomicServer==='function')_rcCheckAtomicServer(true);if(typeof _agaiCheckAccountLinkServer==='function')_agaiCheckAccountLinkServer(true);}

const SUPERADMIN_SECTIONS=[
  {id:'casernes',icon:'🏠',label:'Casernes'},
  {id:'acces',icon:'🔑',label:'Accès et rôles'},
  {id:'numerotation',icon:'🔢',label:'Numérotation'},
  {id:'parametres',icon:'⚙️',label:'Paramètres'},
  {id:'options',icon:'🧩',label:'Options par caserne'},
  {id:'notifications',icon:'🔔',label:'Notifications'},
  {id:'referentiels',icon:'📋',label:'Référentiels'},
  {id:'connexions',icon:'🔐',label:'Connexions'},
  {id:'maintenance',icon:'🛠️',label:'Maintenance'}
];
let superAdminActiveSection=(function(){
  try{
    const saved=sessionStorage.getItem('agai-superadmin-section');
    if(SUPERADMIN_SECTIONS.some(function(item){return item.id===saved;}))return saved;
  }catch(e){}
  return 'casernes';
})();
function rememberSuperAdminSection(section){
  if(!SUPERADMIN_SECTIONS.some(function(item){return item.id===section;}))section='casernes';
  superAdminActiveSection=section;
  try{sessionStorage.setItem('agai-superadmin-section',section);}catch(e){}
}
function renderSuperAdminSubnav(){
  return '<nav class="sa-subnav" aria-label="Rubriques Super Admin">'+SUPERADMIN_SECTIONS.map(function(item){
    const active=item.id===superAdminActiveSection;
    return '<button type="button" class="sa-subnav-btn'+(active?' active':'')+'" data-sa-nav="'+item.id+'" aria-selected="'+(active?'true':'false')+'" onclick="setSuperAdminSection(\''+item.id+'\')">'+item.icon+' '+item.label+'</button>';
  }).join('')+'</nav>';
}
function applySuperAdminSection(){
  document.querySelectorAll('#gv-body [data-sa-section]').forEach(function(section){
    section.hidden=section.getAttribute('data-sa-section')!==superAdminActiveSection;
  });
  document.querySelectorAll('#gv-body [data-sa-nav]').forEach(function(button){
    const active=button.getAttribute('data-sa-nav')===superAdminActiveSection;
    button.classList.toggle('active',active);
    button.setAttribute('aria-selected',active?'true':'false');
  });
}
function setSuperAdminSection(section){
  rememberSuperAdminSection(section);
  applySuperAdminSection();
  if(section==='acces'||section==='casernes')loadSuperAdminAccessAudit();
  if(section==='notifications'&&typeof agaiNotificationsConfigLoad==='function')agaiNotificationsConfigLoad();
  const body=document.getElementById('gv-body');
  if(body)body.scrollIntoView({block:'start',behavior:'smooth'});
}
function saOpenChefCorpsManagement(){
  if(!isSuperAdmin())return;
  setSuperAdminSection('acces');
  const select=document.getElementById('sa-chef-corps-select');
  if(select)select.scrollIntoView({block:'center',behavior:'smooth'});
}

let SUPERADMIN_ACCESS_AUDIT=null;
let SUPERADMIN_ALL_STATIONS_LOADED=false;
function superAdminAdminOverview(){
  const byLogin=new Map();
  OP_CASERNES().forEach(function(caserne){
    const users=((CASERNE_DATA[caserne.id]||{}).users||[]);
    getCaserneAdmins(caserne.id).forEach(function(admin){
      if(!admin||!admin.l)return;
      const key=String(admin.l).toLowerCase();
      if(!byLogin.has(key))byLogin.set(key,{login:admin.l,name:[admin.prenom,admin.nom].filter(Boolean).join(' '),home:admin.caserneId||caserne.id,stations:[]});
      const row=byLogin.get(key);
      if(!row.stations.includes(caserne.id))row.stations.push(caserne.id);
    });
  });
  if(SUPERADMIN_ACCESS_AUDIT&&Array.isArray(SUPERADMIN_ACCESS_AUDIT.accounts)){
    SUPERADMIN_ACCESS_AUDIT.accounts.filter(function(account){return account.appRole==='administrateur_caserne';}).forEach(function(account){
      const key=String(account.login).toLowerCase();
      const existing=byLogin.get(key);
      byLogin.set(key,{login:account.login,name:[account.firstName,account.lastName].filter(Boolean).join(' ')||existing&&existing.name||account.login,
        home:account.caserneId,stations:[account.caserneId].concat((account.adminStations||[]).filter(function(id){return id!==account.caserneId;})),
        linkStatus:account.linkStatus});
    });
  }
  return [...byLogin.values()].sort(function(a,b){return a.name.localeCompare(b.name,'fr');});
}
function renderSuperAdminStationAdmins(caserneId){
  const admins=superAdminAdminOverview().filter(function(row){return row.stations.includes(caserneId);});
  const content=admins.length?admins.map(function(row){
    const home=CASERNES.find(function(station){return station.id===row.home;});
    const origin=row.home===caserneId?'Admin de la caserne':'Depuis '+(home?home.nom:row.home);
    return '<div style="padding:4px 0;border-top:1px solid #F1F5F9;font-size:11px;">'
      +'<strong>'+escHtml(row.name||row.login)+'</strong> <span style="color:#64748B;">· '+escHtml(origin)+'</span>'
      +(row.linkStatus&&row.linkStatus!=='linked'?'<span style="color:#B45309;"> · liaison à vérifier</span>':'')+'</div>';
  }).join(''):'<div style="font-size:11px;color:#92400E;">Aucun administrateur désigné'+(SUPERADMIN_ACCESS_AUDIT?'':' · vérification des accès en cours')+'</div>';
  return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:5px;">'
    +'<strong style="font-size:11px;color:#334155;">ADMINISTRATEURS</strong>'
    +'<button type="button" class="btn sm" style="font-size:10px;" onclick="setSuperAdminSection(\'acces\')">Gérer les accès</button></div>'
    +content;
}
function refreshSuperAdminStationAdmins(){
  OP_CASERNES().forEach(function(station){
    const target=document.getElementById('sa-station-admin-'+station.id);
    if(target)target.innerHTML=renderSuperAdminStationAdmins(station.id);
  });
}
function renderSuperAdminStationRoster(station){
  if(!SUPERADMIN_ALL_STATIONS_LOADED)return '<div style="font-size:11px;color:#64748B;">Chargement des effectifs et des interventions…</div>';
  const data=CASERNE_DATA[station.id]||{users:[],ivs:[],equipes:[]};
  const users=Array.isArray(data.users)?data.users:[];
  const counted=(data.ivs||[]).filter(isInterventionComptabilisee).length;
  return '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:12px;">'
    +'<div style="background:#f5f5f5;border-radius:8px;padding:8px;text-align:center;"><div style="font-size:22px;font-weight:700;color:'+station.couleur+';">'+users.length+'</div><div style="color:#666;">Pompiers</div></div>'
    +'<div style="background:#f5f5f5;border-radius:8px;padding:8px;text-align:center;"><div style="font-size:22px;font-weight:700;">'+counted+'</div><div style="color:#666;">Interventions</div></div>'
    +'<div style="background:#f5f5f5;border-radius:8px;padding:8px;text-align:center;"><div style="font-size:22px;font-weight:700;">'+(data.equipes||[]).length+'</div><div style="color:#666;">Équipes</div></div></div>'
    +'<div style="margin-top:10px;"><div style="font-size:11px;font-weight:600;color:#666;margin-bottom:6px;">AGENTS</div>'
    +users.slice().sort(function(a,b){return String(a.nom||'').localeCompare(String(b.nom||''),'fr');}).slice(0,5).map(function(user){return '<div style="font-size:11px;padding:3px 0;border-bottom:1px solid #f0f0f0;display:flex;gap:8px;"><span style="font-weight:500;">'+escHtml((user.nom||'')+' '+(user.prenom||''))+'</span><span style="color:#999;">'+escHtml(user.grade||'')+'</span></div>';}).join('')
    +(users.length>5?'<div style="font-size:11px;color:#999;margin-top:4px;">+ '+(users.length-5)+' autres</div>':'')
    +(!users.length?'<div style="font-size:11px;color:#64748B;">Aucune fiche de personnel dans cette caserne.</div>':'')
    +'<div style="font-size:10px;color:#64748B;margin-top:5px;">Un admin d’une autre caserne n’est pas compté dans cet effectif.</div></div>';
}
function refreshSuperAdminStationRoster(){
  const firstLoad=!SUPERADMIN_ALL_STATIONS_LOADED;
  SUPERADMIN_ALL_STATIONS_LOADED=true;
  const body=document.getElementById('gv-body');
  const modal=document.getElementById('mo');
  const editing=body&&body.contains(document.activeElement)&&/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
  if(firstLoad&&!editing&&(!modal||modal.style.display!=='flex')){
    renderSuperAdmin();
    return;
  }
  OP_CASERNES().forEach(function(station){
    const target=document.getElementById('sa-station-roster-'+station.id);
    if(target)target.innerHTML=renderSuperAdminStationRoster(station);
  });
  refreshSuperAdminStationAdmins();
  refreshSuperAdminTrainingLead();
}
function superAdminStationRosterLoadFailed(){
  if(SUPERADMIN_ALL_STATIONS_LOADED)return;
  OP_CASERNES().forEach(function(station){
    const target=document.getElementById('sa-station-roster-'+station.id);
    if(target)target.innerHTML='<div style="font-size:11px;color:#B45309;">Effectifs non chargés. Vérifiez la synchronisation.</div>';
  });
}
function renderSuperAdminAdminOverview(){
  const rows=superAdminAdminOverview();
  const stationName=function(id){const station=CASERNES.find(function(item){return item.id===id;});return station?station.nom:id;};
  const manageable=!!(SUPERADMIN_ACCESS_AUDIT&&SUPERADMIN_ACCESS_AUDIT.grantsAvailable);
  return '<div style="background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:16px;margin-bottom:16px;">'
    +'<h3 style="font-size:15px;margin:0 0 5px;">Administrateurs · vue globale</h3>'
    +'<p style="font-size:12px;color:#64748B;margin:0 0 12px;">Un compte par personne. La caserne d’appartenance reste distincte des casernes administrées.</p>'
    +(rows.length?'<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr style="background:#F8FAFC;text-align:left;"><th style="padding:8px;">Compte</th><th style="padding:8px;">Appartenance</th><th style="padding:8px;">Administration actuelle</th><th style="padding:8px;">Gestion</th></tr></thead><tbody>'
      +rows.map(function(row){
        const login=escHtml(row.login);
        const choices=sortedCasernesForDisplay(CASERNES.filter(function(station){return station.id!==row.home&&/^CIS[0-9]{2,}$/.test(station.id);}));
        return '<tr style="border-top:1px solid #E2E8F0;"><td style="padding:8px;"><strong>'+escHtml(row.name||row.login)+'</strong><br><span style="color:#64748B;">'+login+'</span>'+(row.linkStatus&&row.linkStatus!=='linked'?'<br><span style="color:#B45309;">Liaison à vérifier</span>':'')+'</td><td style="padding:8px;">'+escHtml(stationName(row.home))+'</td><td style="padding:8px;">'+row.stations.map(function(id){return '<span style="display:inline-block;background:#EFF6FF;color:#1D4ED8;border-radius:12px;padding:3px 8px;margin:2px;">'+escHtml(stationName(id))+'</span>';}).join('')+'</td><td style="padding:8px;">'
          +(manageable&&row.linkStatus==='linked'?'<select aria-label="Casernes administrées par '+login+'" data-sa-grant-login="'+login+'" onchange="saRequestAdminStationGrant(this)"><option value="">Choisir une caserne…</option>'+choices.map(function(station){return '<option value="'+escHtml(station.id)+'">'+(row.stations.includes(station.id)?'✓ Retirer · ':'+ Ajouter · ')+escHtml(station.nom)+'</option>';}).join('')+'</select> <button class="btn sm" data-sa-history-login="'+login+'" onclick="saShowAdminStationHistory(this.dataset.saHistoryLogin)">Historique</button>':'<span style="color:#64748B;">Lecture seule</span>')+'</td></tr>';
      }).join('')+'</tbody></table></div>'
      :'<div style="font-size:12px;color:#64748B;">Aucun administrateur de caserne défini.</div>')
    +(manageable?'<p style="font-size:11px;color:#64748B;margin:12px 0 0;">Les changements sont confirmés puis enregistrés et historisés côté serveur. La caserne d’appartenance ne change pas.</p>':'<p style="font-size:11px;color:#92400E;margin:12px 0 0;">Gestion multi-casernes indisponible tant que le contrôle serveur n’est pas actif.</p>')+'</div>';
}
function saRequestAdminStationGrant(select){
  if(!isSuperAdmin()||!select)return;
  const login=select.dataset.saGrantLogin;
  const stationId=select.value;
  select.value='';
  const row=superAdminAdminOverview().find(function(item){return item.login===login;});
  const station=CASERNES.find(function(item){return item.id===stationId;});
  if(!row||!station||row.home===stationId||row.linkStatus!=='linked'||!SUPERADMIN_ACCESS_AUDIT?.grantsAvailable)return;
  const enabled=!row.stations.includes(stationId);
  const verb=enabled?'Ajouter':'Retirer';
  confirmModal(verb+' <strong>'+escHtml(row.name||row.login)+'</strong> '+(enabled?'à':'de')+' la gestion de <strong>'+escHtml(station.nom)+'</strong> ?',function(){saSetAdminStationGrant(login,stationId,enabled);});
}
async function saSetAdminStationGrant(login,stationId,enabled){
  if(!isSuperAdmin()||!SUPERADMIN_ACCESS_AUDIT?.grantsAvailable)return;
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token){showToast('Session non vérifiée : droit inchangé.','warn');return;}
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({mode:'admin_station_grant',login:login,caserneId:stationId,enabled:enabled})},10000);
    if(!response.ok)throw new Error('grant_failed');
    showToast(enabled?'Caserne ajoutée.':'Caserne retirée.','success');
    await loadSuperAdminAccessAudit();
  }catch(error){showToast('Changement non enregistré. Aucun droit n’a été modifié.','error');}
}
async function saShowAdminStationHistory(login){
  if(!isSuperAdmin()||!login)return;
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token){showToast('Session non vérifiée.','warn');return;}
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({mode:'admin_station_grant_history',login:login})},10000);
    if(!response.ok)throw new Error('history_failed');
    const result=await response.json();
    const entries=Array.isArray(result.history)?result.history:[];
    document.getElementById('mt').textContent='Historique des casernes · '+login;
    document.getElementById('mi').textContent='';
    document.getElementById('mb').innerHTML='<div style="max-height:60vh;overflow:auto;">'+(entries.length?entries.map(function(entry){
      const date=new Date(entry.changed_at);
      const when=Number.isNaN(date.getTime())?entry.changed_at:date.toLocaleString('fr-FR');
      return '<div style="padding:7px 0;border-bottom:1px solid #E2E8F0;">'+escHtml(when)+' · '+escHtml(entry.changed_by)+' · '+escHtml(entry.new_active?'ajout':'retrait')+' · '+escHtml(entry.caserne_id)+'</div>';
    }).join(''):'Aucun changement enregistré.')+'</div><button class="btn sm" onclick="cM()">Fermer</button>';
    document.getElementById('mo').style.display='flex';
  }catch(error){showToast('Historique indisponible.','warn');}
}
function superAdminLatestDeviceVersions(){
  const byDevice=new Map();
  (LOGIN_HISTORY||[]).forEach(function(entry){
    if(!entry||!entry.login)return;
    const key=String(entry.login).toLowerCase()+'|'+String(entry.deviceId||entry.id||entry.hConnexion||'');
    const seen=String(entry.lastSeenAt||entry.hConnexion||'');
    const previous=byDevice.get(key);
    if(!previous||seen>String(previous.lastSeenAt||previous.hConnexion||''))byDevice.set(key,entry);
  });
  return [...byDevice.values()].sort(function(a,b){return String(b.lastSeenAt||b.hConnexion||'').localeCompare(String(a.lastSeenAt||a.hConnexion||''));});
}
function renderSuperAdminDeviceVersions(accounts){
  const rows=superAdminLatestDeviceVersions();
  const observed=new Set(rows.map(function(entry){return String(entry.login||'').toLowerCase();}));
  const unobserved=(accounts||[]).filter(function(account){return account&&account.login&&!observed.has(String(account.login).toLowerCase());});
  const fmt=function(value){const date=new Date(value||0);return Number.isNaN(date.getTime())?'—':date.toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});};
  return '<div style="background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:16px;margin-bottom:16px;">'
    +'<h3 style="font-size:15px;margin:0 0 5px;">Versions par appareil</h3>'
    +'<p style="font-size:11px;color:#64748B;margin:0 0 10px;">Dernière version observée pour chaque appareil dans l’historique conservé ; une ancienne connexion ne signifie pas que l’appareil est actuellement en ligne. Version actuelle : '+escHtml(APP_VERSION)+'.</p>'
    +(rows.length||unobserved.length?'<div style="overflow:auto;max-height:320px;"><table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr style="background:#F8FAFC;text-align:left;"><th style="padding:7px;">Compte</th><th style="padding:7px;">Support</th><th style="padding:7px;">Version observée</th><th style="padding:7px;">Dernière activité</th></tr></thead><tbody>'
      +rows.map(function(entry){const version=entry.appVersion||'';const state=version?(version===APP_VERSION?'À jour':'Ancienne version observée'):'Inconnue';return '<tr style="border-top:1px solid #E2E8F0;"><td style="padding:7px;">'+escHtml(entry.login)+'</td><td style="padding:7px;">'+escHtml([entry.support,entry.navigateur].filter(Boolean).join(' · ')||'Non renseigné')+'</td><td style="padding:7px;color:'+(state==='À jour'?'#047857':'#B45309')+';">'+escHtml(version||'Non transmise')+' · '+state+'</td><td style="padding:7px;">'+escHtml(fmt(entry.lastSeenAt||entry.hConnexion))+'</td></tr>';}).join('')
      +unobserved.map(function(account){return '<tr style="border-top:1px solid #E2E8F0;"><td style="padding:7px;">'+escHtml(account.login)+'</td><td style="padding:7px;">—</td><td style="padding:7px;color:#B45309;">Version inconnue</td><td style="padding:7px;">Aucune connexion conservée</td></tr>';}).join('')+'</tbody></table></div>'
      :'<div style="font-size:12px;color:#64748B;">Aucune version observée dans l’historique conservé.</div>')+'</div>';
}
function superAdminLocalAccountIssues(serverAccounts){
  const server=new Map((serverAccounts||[]).map(function(account){return [String(account.login||'').toLowerCase(),account];}));
  const issues=[];
  OP_CASERNES().forEach(function(station){
    ((CASERNE_DATA[station.id]||{}).users||[]).forEach(function(user){
      if(!user||!user.l||user._isSA||user._personnelTransferredOut)return;
      const account=server.get(String(user.l).toLowerCase());
      if(!account)issues.push({login:user.l,name:[user.prenom,user.nom].filter(Boolean).join(' '),issue:'aucun compte serveur actif'});
      else if(account.caserneId!==station.id)issues.push({login:user.l,name:[user.prenom,user.nom].filter(Boolean).join(' '),issue:'caserne locale différente du compte serveur'});
    });
  });
  return issues;
}
async function loadSuperAdminAccessAudit(){
  const target=document.getElementById('sa-access-audit');
  if(!target||!isSuperAdmin())return;
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token){target.textContent='Contrôle serveur indisponible : session non vérifiée.';return;}
  target.textContent='Vérification des rattachements…';
  try{
    const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({mode:'admin_access_audit'})},10000);
    if(!response.ok)throw new Error('service_unavailable');
    const result=await response.json();
    if(!Array.isArray(result.accounts))throw new Error('invalid_response');
    SUPERADMIN_ACCESS_AUDIT=result;
    if(typeof agaiPinRenderSuperAdminReset==='function')agaiPinRenderSuperAdminReset(result.accounts);
    refreshSuperAdminTrainingLead();
    const adminPanel=document.getElementById('sa-admin-overview');
    if(adminPanel)adminPanel.innerHTML=renderSuperAdminAdminOverview();
    refreshSuperAdminStationAdmins();
    const known=new Set(CASERNES.map(function(station){return station.id;}));
    const anomalies=result.accounts.filter(function(account){return account.linkStatus!=='linked'||!known.has(account.caserneId);});
    const localIssues=superAdminLocalAccountIssues(result.accounts);
    const versionPanel=document.getElementById('sa-version-overview');
    if(versionPanel)versionPanel.innerHTML=renderSuperAdminDeviceVersions(result.accounts);
    target.innerHTML=anomalies.length||localIssues.length?'<strong>'+anomalies.length+' compte(s) serveur et '+localIssues.length+' fiche(s) locale(s) à vérifier</strong><div style="margin-top:7px;">'+anomalies.map(function(account){
      const issues=[];
      if(!known.has(account.caserneId))issues.push('caserne absente ou inconnue');
      if(account.linkStatus==='missing')issues.push('liaison de connexion absente');
      else if(account.linkStatus==='mismatch')issues.push('liaison de connexion incohérente');
      return '<div style="border-top:1px solid #E2E8F0;padding:7px 0;">'+escHtml([account.firstName,account.lastName].filter(Boolean).join(' ')||account.login)+' · '+escHtml(account.login)+' — '+escHtml(issues.join(', '))+'</div>';
    }).join('')+localIssues.map(function(item){return '<div style="border-top:1px solid #E2E8F0;padding:7px 0;">'+escHtml(item.name||item.login)+' · '+escHtml(item.login)+' — '+escHtml(item.issue)+'</div>';}).join('')+'</div>':'<strong>Aucun rattachement anormal détecté parmi les '+result.accounts.length+' comptes actifs.</strong>';
  }catch(error){target.textContent='Contrôle serveur indisponible. Aucun compte ni droit n’a été modifié.';}
}

function superAdminSortedCasernes(){
  return sortedCasernesForDisplay(OP_CASERNES());
}
function renderSuperAdminTrainingLead(){
  const server=SUPERADMIN_ACCESS_AUDIT?.accounts?.find(function(account){return account.appRole==='responsable_formation';});
  let lead=server&&{login:server.login,prenom:server.firstName,nom:server.lastName,caserneId:server.caserneId};
  if(!lead){
    for(const station of OP_CASERNES()){
      const user=(CASERNE_DATA[station.id]?.users||[]).find(function(item){return item.responsableFormation===true;});
      if(user){lead={login:user.l,prenom:user.prenom,nom:user.nom,caserneId:station.id};break;}
    }
  }
  const station=lead&&CASERNES.find(function(item){return item.id===lead.caserneId;});
  const designation=OP_CASERNES().map(function(item){
    const users=(CASERNE_DATA[item.id]?.users||[]).filter(function(user){return user&&!user._isSA;})
      .slice().sort(function(a,b){return (a.nom+' '+a.prenom).localeCompare(b.nom+' '+b.prenom,'fr');});
    const selected=users.find(function(user){return user.responsableFormation===true;});
    return '<label style="display:block;margin-top:8px;font-size:11px;">'+escHtml(item.nom)+' · rattachement opérationnel'
      +'<select class="fi" aria-label="Responsable formation rattaché à '+escHtml(item.nom)+'" onchange="setResponsableFormation(\''+escHtml(item.id)+'\',this.value)">'
      +'<option value="">— Aucun responsable —</option>'
      +users.map(function(user){return '<option value="'+escHtml(user.l)+'"'+(selected&&selected.l===user.l?' selected':'')+'>'+escHtml(user.nom+' '+user.prenom)+'</option>';}).join('')
      +'</select></label>';
  }).join('');
  return '<div style="background:#fff;border:1px solid #DBEAFE;border-radius:10px;padding:10px;margin-bottom:10px;">'
    +'<div style="font-size:10px;font-weight:700;color:#1D4ED8;text-transform:uppercase;margin-bottom:4px;">Responsable formation · gestion État-Major</div>'
    +(lead?'<div style="font-size:13px;font-weight:600;">'+escHtml([lead.prenom,lead.nom].filter(Boolean).join(' ')||lead.login)+'</div>'
      +'<div style="font-size:11px;color:#64748B;">Rattachement opérationnel conservé : '+escHtml(station?.nom||lead.caserneId)+'</div>'
      :'<div style="font-size:11px;color:#64748B;">'+(SUPERADMIN_ALL_STATIONS_LOADED||SUPERADMIN_ACCESS_AUDIT?'Aucun responsable formation désigné.':'Vérification du responsable formation…')+'</div>')
    +(lead?'<button type="button" class="btn sm" style="margin-top:8px;margin-right:5px;" onclick="saEditEtatMajorTrainingLead()">✏️ Fonction secondaire et rôles formateur</button>':'')
    +(lead?'<button type="button" class="btn sm" style="margin-top:8px;margin-right:5px;" onclick="saOpenTrainingLeadManagement()">Gérer dans l’État-Major</button>':'')
    +'<button type="button" class="btn sm" style="margin-top:8px;" onclick="saOpenEtatMajorTrainers()">📋 Liste des formateurs</button>'
    +'<details style="margin-top:10px;"><summary style="cursor:pointer;font-size:11px;">Désignation · gestion État-Major</summary>'+designation+'</details></div>';
}
function saOpenTrainingLeadManagement(){
  if(!isSuperAdmin())return;
  saAccederEtatMajor();showT('users',document.getElementById('nav-users'));
  if(typeof loadEtatMajorRoleRoster==='function')loadEtatMajorRoleRoster();
}
function refreshSuperAdminTrainingLead(){
  const target=document.getElementById('sa-training-lead-card');
  if(target)target.innerHTML=renderSuperAdminTrainingLead();
  if(typeof personnelRefreshTrainingCard==='function')personnelRefreshTrainingCard();
  if(typeof personnelLoadTrainingStations==='function')personnelLoadTrainingStations();
}
function saOpenEtatMajorTrainers(){
  if(!isSuperAdmin())return;
  saAccederEtatMajor();
  const nav=document.getElementById('nav-formation');
  if(nav)showT('formation',nav);
  const btn=document.getElementById('form-btn-repertoire');
  if(btn)showFormTab('repertoire',btn);
}
function renderSuperAdmin(){
  if(!isSuperAdmin())return;
  // Lecture seule : ouvrir la superadministration ne déclenche aucune
  // réparation ni écriture automatique vers Supabase.
  const body=document.getElementById('gv-body');
  if(typeof weekendForecastSettingsLoad==='function')weekendForecastSettingsLoad();
  if(typeof agaiStationOptionsLoad==='function')agaiStationOptionsLoad();
  if(typeof agaiChiefPhoneGrantsLoad==='function')agaiChiefPhoneGrantsLoad();
  if(typeof personnelLoadTrainingStations==='function')personnelLoadTrainingStations();
  if(typeof personnelLoadTransfers==='function')personnelLoadTransfers();
  if(typeof agaiStationPhotoRecipientsLoad==='function')agaiStationPhotoRecipientsLoad();
  // Section gestion des comptes (admins casernes + chef de corps)
  const sa=getSuperAdminAccount();
  const cc=getChefCorpsAccount();
  const chefCorpsCandidates=getChefCorpsCandidates();
  const comptesHtml=`
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:12px;display:flex;align-items:center;gap:8px;">&#x1F511; Gestion des accès
        <span style="font-size:11px;color:#999;font-weight:400;">Comptes spéciaux et administrateurs de casernes</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px;">
        <!-- Compte superadmin -->
        <div style="background:#FEF2F2;border-radius:10px;padding:12px;border:1px solid #FECACA;">
          <div style="font-size:11px;font-weight:700;color:#C0392B;margin-bottom:6px;text-transform:uppercase;">⚡ Super Administrateur</div>
          <div style="font-size:13px;font-weight:600;">${sa.prenom} ${sa.nom}</div>
          <div style="font-size:11px;color:#666;font-family:monospace;margin:3px 0;">${sa.l}</div>
          <div style="font-size:11px;color:#666;">Caserne : ${CASERNES.find(c=>c.id===sa.caserneId)?.nom||'—'}</div>
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button class="btn sm" style="font-size:11px;" onclick="editCompteSpecial('superadmin')">✏️ Modifier</button>
            <select class="fi" style="font-size:11px;padding:3px 6px;flex:1;" onchange="changeSACaserne(this.value)">
              ${sortedCasernesForDisplay(CASERNES).map(c=>`<option value="${c.id}"${c.id===sa.caserneId?' selected':''}>${c.nom}</option>`).join('')}
            </select>
          </div>
        </div>
        <!-- Compte chef de corps -->
        <div style="background:#EFF6FF;border-radius:10px;padding:12px;border:1px solid #BFDBFE;">
          <div style="font-size:11px;font-weight:700;color:#1D4ED8;margin-bottom:6px;text-transform:uppercase;">&#x1F396;️ Chef de Corps</div>
           <div style="font-size:13px;font-weight:600;">${cc.prenom} ${cc.nom}</div>
           <div style="font-size:11px;color:#666;font-family:monospace;margin:3px 0;">${cc.l}</div>
           <div style="font-size:11px;color:#999;">Espace : État-Major · Statistiques consolidées</div>
           <select class="fi" id="sa-chef-corps-select" style="font-size:11px;padding:4px 6px;width:100%;margin-top:7px;" onchange="setChefCorpsAccount(this.value)">
             <option value="">— Désigner le chef de corps —</option>
             ${chefCorpsCandidates.map(u=>`<option value="${escHtml(u.l)}"${cc&&cc.l===u.l?' selected':''}>${escHtml((u.nom||'')+' '+(u.prenom||''))} · ${escHtml(u._sourceCaserneNom||'État-Major')}</option>`).join('')}
           </select>
           <div style="display:flex;align-items:center;gap:6px;margin-top:6px;">
             <button class="btn sm" style="font-size:11px;" onclick="ccEditMesInfos()">✏️ Fonction secondaire et informations</button>
             <button class="btn sm" style="font-size:11px;" onclick="editCompteSpecial('chef_corps')">&#x1F511; Mot de passe et droits</button>
           </div>
           <div style="font-size:10px;color:#777;margin-top:4px;">Désignation unique, modifiable uniquement par le superadmin. Les identifiants actuels sont conservés.</div>
         </div>
        <!-- Admins casernes -->
        ${superAdminSortedCasernes().map(c=>{
          const d=CASERNE_DATA[c.id]||{users:[]};
          const admins=getCaserneAdmins(c.id);
          const adminLogins=new Set(admins.map(a=>a.l));
          return `<div id="sa-admin-${encodeURIComponent(c.id)}" style="background:${c.couleur}11;border-radius:10px;padding:12px;border:1px solid ${c.couleur}33;">
            <div style="font-size:11px;font-weight:700;color:${c.couleur};margin-bottom:6px;text-transform:uppercase;">&#x1F6E1;️ Admins ${c.nom}</div>
            ${admins.length?admins.map(admin=>`<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 0;border-bottom:1px solid ${c.couleur}22;">
              <div><div style="font-size:12px;font-weight:600;">${admin.prenom} ${admin.nom}</div><div style="font-size:10px;color:#666;font-family:monospace;">${admin.l}</div></div>
              <button class="btn sm" style="font-size:10px;white-space:nowrap;" onclick="editAdminCaserne('${c.id}','${admin.l}')">&#x1F511; Modifier</button>
            </div>`).join(''):`<div style="font-size:12px;color:#999;">Aucun admin local défini</div>`}
            <div style="margin-top:7px;max-height:120px;overflow:auto;background:#fff;border:1px solid ${c.couleur}22;border-radius:7px;padding:5px 7px;">
              ${[...(d.users||[])].filter(u=>!u._isSA).sort((a,b)=>(a.nom+' '+a.prenom).localeCompare(b.nom+' '+b.prenom,'fr')).map(u=>`<label style="display:flex;align-items:center;gap:6px;font-size:11px;padding:3px 0;cursor:pointer;"><input type="checkbox" ${adminLogins.has(u.l)?'checked':''} onchange="setCaserneAdmin('${c.id}','${u.l}',this.checked)"> ${u.nom} ${u.prenom}</label>`).join('')}
            </div>
            <div style="font-size:10px;color:#777;margin-top:4px;">Plusieurs administrateurs locaux peuvent être désignés. Le superadmin conserve toujours l'accès à toutes les casernes.</div>
             <label style="display:flex;align-items:flex-start;gap:7px;margin-top:10px;padding:8px;background:#fff;border:1px solid ${c.couleur}33;border-radius:7px;font-size:11px;line-height:1.4;cursor:pointer;">
               <input type="checkbox" ${c.retroactiveInterventionsEnabled===true?'checked':''} onchange="setCaserneRetroactiveInterventions('${c.id}',this.checked)">
               <span>Autoriser les admins de cette caserne à saisir et clôturer des interventions passées. Désactivé par défaut.</span>
             </label>
             ${Array.isArray(c.retroactiveInterventionsAudit)&&c.retroactiveInterventionsAudit.length?'<div style="font-size:10px;color:#64748B;margin-top:5px;">Dernier réglage : '+escHtml(c.retroactiveInterventionsAudit[c.retroactiveInterventionsAudit.length-1].at||'')+' · '+escHtml(c.retroactiveInterventionsAudit[c.retroactiveInterventionsAudit.length-1].by||'')+'</div>':''}
          </div>`;
        }).join('')}
      </div>
    </div>`;
  const casHtml=superAdminSortedCasernes().map(c=>{
    const d=CASERNE_DATA[c.id]||{users:[],ivs:[],pilpIvs:[]};
    const stationLocation=getCaserneStationLocation(c.id);
    const stationConfigured=validCaserneCoordinates(stationLocation.latitude,stationLocation.longitude);
    return `<div style="background:#fff;border-radius:14px;padding:16px;border-left:4px solid ${c.couleur};">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
        <span style="background:${c.couleur};color:#fff;padding:4px 12px;border-radius:20px;font-size:12px;font-weight:700;">${c.code}</span>
        <span style="font-size:15px;font-weight:700;">${c.nom}</span>
        <button class="btn sm" style="margin-left:auto;font-size:11px;background:${c.couleur};color:#fff;border-color:${c.couleur};" onclick="saAccederCaserne('${c.id}')">▶ Accéder</button>
        <button class="btn pr sm" style="font-size:11px;" onclick="editCaserne('${c.id}')">✏️</button>
        <button class="btn sm" style="font-size:11px;color:#E24B4A;" onclick="delCaserne('${c.id}')">✕</button>
      </div>
      <div id="sa-station-roster-${c.id}">${renderSuperAdminStationRoster(c)}</div>
      <div id="sa-station-admin-${c.id}" style="margin-top:10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px;">${renderSuperAdminStationAdmins(c.id)}</div>
      <div data-weekend-station-control="${c.id}" style="margin-top:10px;background:#FFF7ED;border:1px solid #FED7AA;border-radius:8px;padding:8px;">${typeof weekendForecastStationControl==='function'?weekendForecastStationControl(c):''}</div>
      <div style="margin-top:10px;border-top:1px solid #f0f0f0;padding-top:10px;">
        <div style="font-size:11px;font-weight:600;color:#666;margin-bottom:6px;">&#x2709;&#xFE0F; E-MAIL GÉNÉRIQUE</div>
        <div style="display:flex;gap:6px;align-items:center;">
          <input class="fi" type="email" id="email-${c.id}" value="${c.email||''}" placeholder="caserne@exemple.fr" style="flex:1;font-size:11px;padding:4px 8px;"/>
          <button class="btn sm" style="font-size:11px;" onclick="saSaveEmail('${c.id}')">&#x1F4BE; OK</button>
        </div>
      </div>
      ${agaiStationPhotoRecipientFields(c.id)}
      <div style="margin-top:10px;border-top:1px solid #f0f0f0;padding-top:10px;">
        <div style="font-size:11px;font-weight:600;color:#666;margin-bottom:6px;">&#x1F4F1; PORTABLE D’ASTREINTE</div>
        <div style="display:flex;gap:6px;align-items:center;">
          <input class="fi" type="tel" inputmode="tel" id="astreinte-phone-${c.id}" value="${escHtml(c.astreintePhone||'')}" placeholder="06 00 00 00 00" style="flex:1;font-size:11px;padding:4px 8px;"/>
          <button class="btn sm" style="font-size:11px;" onclick="saSaveAstreintePhone('${c.id}')">&#x1F4BE; OK</button>
        </div>
        <div style="font-size:10px;color:#777;margin-top:4px;">Ce numéro est imprimé sur les avis de passage de cette caserne.</div>
      </div>
      <div style="margin-top:10px;border-top:1px solid #f0f0f0;padding-top:10px;">
        <div style="font-size:11px;font-weight:600;color:#666;margin-bottom:6px;">📍 POSITION DE LA CASERNE</div>
        <div style="font-size:11px;color:${stationConfigured?'#047857':'#B45309'};">${stationLocation.address?escHtml(stationLocation.address):'Adresse non renseignée'}${stationConfigured?' · position enregistrée':' · géolocalisation inactive'}</div>
        ${stationConfigured?`<div style="font-size:10px;color:#64748B;margin-top:3px;font-family:monospace;">${stationLocation.latitude}, ${stationLocation.longitude}</div>`:''}
        <div style="font-size:10px;color:#777;margin-top:4px;">Modifiez la caserne pour enregistrer son adresse. La première mise en cours doit se faire à moins de 2 km.</div>
        <label style="display:flex;align-items:flex-start;gap:7px;font-size:11px;cursor:pointer;line-height:1.35;margin-top:8px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px;">
          <input type="checkbox" style="margin-top:2px;accent-color:${c.couleur};" ${operationalStartGeolocationEnabled(c.id)?'checked':''} onchange="saSetOperationalStartGeolocation('${c.id}',this.checked)">
          <span><strong>Contrôler la présence au premier départ</strong><br><span style="font-size:10px;color:#64748B;">Réglage propre à ${c.nom}. Le chef de corps est toujours exempté.</span></span>
        </label>
      </div>
      <div style="margin-top:10px;border-top:1px solid #f0f0f0;padding-top:10px;">
        <div style="font-size:11px;font-weight:600;color:#666;margin-bottom:6px;">&#x23F1; STATISTIQUES PERSONNEL / HEURES</div>
        <label style="display:flex;align-items:flex-start;gap:7px;font-size:11px;cursor:pointer;line-height:1.35;">
          <input type="checkbox" style="margin-top:2px;accent-color:${c.couleur};" ${d._statsPersonnelHoursReal===true?'checked':''} onchange="saSetPersonnelHoursMode('${c.id}',this.checked)">
          <span>Afficher les heures réelles pour ${c.nom}</span>
        </label>
        <div style="font-size:10px;color:#777;margin-top:4px;">Si cette option est désactivée, la vue affiche uniquement les heures utilisées pour l’export.</div>
      </div>
      <div style="margin-top:10px;border-top:1px solid #f0f0f0;padding-top:10px;">
        <div style="font-size:11px;font-weight:600;color:#666;margin-bottom:6px;">💶 STATISTIQUES DES INDEMNITÉS</div>
        <label style="display:flex;align-items:flex-start;gap:7px;font-size:11px;cursor:pointer;line-height:1.35;">
          <input type="checkbox" style="margin-top:2px;accent-color:${c.couleur};" ${d._indemnitesAdmins===true?'checked':''} onchange="saSetIndemnitesAdmins('${c.id}',this.checked)">
          <span>Autoriser les admins de ${c.nom}</span>
        </label>
        <div style="font-size:10px;color:#777;margin-top:4px;">Désactivé par défaut : seul le super-administrateur voit cette rubrique.</div>
      </div>
    </div>`;
  }).join('');
  const etatMajor=CASERNES.find(c=>c.id==='EMAJ')||{id:'EMAJ',nom:'État-Major',couleur:'#1D4ED8'};
  const etatMajorData=CASERNE_DATA.EMAJ||{ivs:[],activites:[],formations:[]};
  const etatMajorHtml=`<div style="background:#EFF6FF;border-radius:14px;padding:16px;border-left:4px solid ${etatMajor.couleur};border-top:1px solid #BFDBFE;border-right:1px solid #BFDBFE;border-bottom:1px solid #BFDBFE;">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
      <span style="background:${etatMajor.couleur};color:#fff;padding:4px 12px;border-radius:20px;font-size:12px;font-weight:700;">ÉTAT-MAJOR</span>
      <span style="font-size:15px;font-weight:700;">Espace de l’État-Major</span>
      <button type="button" class="btn sm" style="font-size:11px;" onclick="saOpenChefCorpsManagement()">Gérer le chef de corps</button>
      <button class="btn sm" style="margin-left:auto;font-size:11px;background:${etatMajor.couleur};color:#fff;border-color:${etatMajor.couleur};" onclick="saAccederEtatMajor()">▶ Accéder à l'espace</button>
    </div>
    <div style="background:#fff;border:1px solid #DBEAFE;border-radius:10px;padding:10px;margin-bottom:10px;">
      <div style="font-size:10px;font-weight:700;color:#1D4ED8;text-transform:uppercase;margin-bottom:4px;">Chef de corps désigné</div>
      <div style="font-size:13px;font-weight:600;">${cc?escHtml(fullName(cc)):'Aucun chef de corps désigné'}</div>
      ${cc?`<div style="font-size:11px;color:#64748B;font-family:monospace;margin-top:2px;">${escHtml(cc.l||'')}</div>`:''}
    </div>
    <div id="sa-training-lead-card">${renderSuperAdminTrainingLead()}</div>
    <div id="sa-training-stations-card">${typeof personnelTrainingStationsCard==='function'?personnelTrainingStationsCard():''}</div>
    <div id="sa-personnel-transfers-card">${typeof personnelTransfersCard==='function'?personnelTransfersCard():''}</div>
    <div id="sa-chief-phone-card">${agaiChiefPhoneGrantCard()}</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:12px;">
      <div style="background:#fff;border-radius:8px;padding:8px;text-align:center;"><div style="font-size:22px;font-weight:700;color:${etatMajor.couleur};">${(etatMajorData.ivs||[]).filter(isInterventionComptabilisee).length}</div><div style="color:#666;">Interventions</div></div>
      <div style="background:#fff;border-radius:8px;padding:8px;text-align:center;"><div style="font-size:22px;font-weight:700;">${(etatMajorData.activites||[]).length}</div><div style="color:#666;">Activités</div></div>
      <div style="background:#fff;border-radius:8px;padding:8px;text-align:center;"><div style="font-size:22px;font-weight:700;">${(etatMajorData.formations||[]).length}</div><div style="color:#666;">Formations</div></div>
    </div>
    <div style="margin-top:10px;border-top:1px solid #BFDBFE;padding-top:10px;">
      <div style="font-size:11px;font-weight:600;color:#1D4ED8;margin-bottom:6px;">&#x2709;&#xFE0F; E-MAIL GÉNÉRIQUE</div>
      <div style="display:flex;gap:6px;align-items:center;">
        <input class="fi" type="email" id="email-EMAJ" value="${escHtml(etatMajor.email||'')}" placeholder="etat-major@exemple.fr" style="flex:1;font-size:11px;padding:6px 8px;min-width:0;"/>
        <button class="btn sm" style="font-size:11px;background:${etatMajor.couleur};color:#fff;border-color:${etatMajor.couleur};" onclick="saSaveEmail('EMAJ')">&#x1F4BE; Enregistrer</button>
      </div>
    </div>
    <div style="font-size:10px;color:#64748B;margin-top:9px;">Cet espace est distinct des casernes opérationnelles et ne possède pas d'administrateur de caserne.</div>
  </div>`;
  body.innerHTML=`
    ${renderSuperAdminSubnav()}
    <section class="sa-section" data-sa-section="options"><div id="agai-station-options-overview">${typeof agaiStationOptionsOverview==='function'?agaiStationOptionsOverview():'Chargement des options…'}</div></section>
    <section class="sa-section" data-sa-section="notifications"><div id="agai-notifications-config">Ouvrez cette rubrique pour charger les réglages sécurisés.</div></section>
    <section class="sa-section" data-sa-section="acces">
      <div id="sa-admin-overview">${renderSuperAdminAdminOverview()}</div>
      <div style="background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:16px;margin-bottom:16px;"><h3 style="font-size:15px;margin:0 0 6px;">Comptes à vérifier</h3><div style="font-size:11px;color:#64748B;margin-bottom:8px;">Lecture seule du serveur. Aucun compte n’est corrigé ou effacé automatiquement.</div><div id="sa-access-audit" style="font-size:12px;">Ouvrir cette rubrique pour vérifier les rattachements.</div></div>
      <div id="sa-pin-reset-panel" style="background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:16px;margin-bottom:16px;">Ouvrir cette rubrique pour gérer les codes personnels.</div>
      <div id="sa-version-overview">${renderSuperAdminDeviceVersions()}</div>
      ${comptesHtml}
      <div style="display:flex;justify-content:flex-end;margin:-6px 0 16px;">
        <button class="btn pr" onclick="addSuperAdmin()">+ Super Admin</button>
      </div>
    </section>
    <section class="sa-section" data-sa-section="numerotation">
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:12px;display:flex;align-items:center;gap:8px;">⚙️ Paramètres globaux de numérotation
        <span style="font-size:11px;color:#999;font-weight:400;">Transition et démarrage en cours d'année</span>
      </div>
      <!-- Toggle CABBALR -->
      <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:10px;padding:12px;margin-bottom:12px;display:flex;align-items:center;gap:12px;">
        <div style="flex:1;">
          <div style="font-size:13px;font-weight:600;color:#15803D;">🔢 Numérotation Inter CABBALR</div>
          <div style="font-size:11px;color:#666;margin-top:2px;">Désactiver pendant la période où toutes les casernes ne sont pas encore sur AGAI.</div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
          <input type="checkbox" id="sa-cabbalr-toggle" ${CASERNE_DATA._cabbalrActif!==false?'checked':''} onchange="saToggleCabbalr(this.checked)" style="width:18px;height:18px;accent-color:#15803D;">
          <span style="font-size:12px;font-weight:600;" id="sa-cabbalr-lbl">${CASERNE_DATA._cabbalrActif!==false?'Activé':'Désactivé'}</span>
        </label>
      </div>
      <!-- Valeur de départ CABBALR (globale) -->
      <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:10px;padding:12px;margin-bottom:12px;display:flex;align-items:center;gap:12px;">
        <div style="flex:1;">
          <div style="font-size:12px;font-weight:600;color:#15803D;">Valeur de départ Inter CABBALR (globale)</div>
          <div style="font-size:11px;color:#666;">Numéro à partir duquel les nouvelles interventions s'incrémentent (toutes casernes).</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <input class="fi" type="number" min="0" id="init-cabbalr-global" value="${CASERNE_DATA._initCabbalr||0}" style="width:90px;font-size:13px;padding:4px 8px;font-weight:700;">
          <button class="btn sm" style="background:#15803D;color:#fff;border-color:#15803D;font-size:11px;" onclick="saSaveCabbalrGlobal()">💾 OK</button>
        </div>
      </div>
      <!-- Init par caserne : UT, mois, stats -->
      <div style="font-size:12px;font-weight:600;color:#666;margin-bottom:8px;">📋 Initialisation par caserne (démarrage en cours d'année)</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:10px;">
        ${OP_CASERNES().map(c=>{
          const d=CASERNE_DATA[c.id]||{};
          const init=d._initCompteurs||{};
          const ivsInit=init.ivsParNature||[];
          return `<div style="background:#F8F9FA;border-radius:10px;padding:12px;border:1px solid #E5E7EB;">
            <div style="font-size:12px;font-weight:700;color:${c.couleur};margin-bottom:8px;">📍 ${c.nom}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px;">
              <div>
                <div style="font-size:10px;color:#666;margin-bottom:2px;">Inter UT (départ année)</div>
                <input class="fi" type="number" min="0" id="init-ut-${c.id}" value="${init.ut||0}" style="font-size:11px;padding:3px 6px;">
              </div>
              <div>
                <div style="font-size:10px;color:#666;margin-bottom:2px;">Inter mois (départ mois)</div>
                <input class="fi" type="number" min="0" id="init-mois-${c.id}" value="${init.mois||0}" style="font-size:11px;padding:3px 6px;">
              </div>
              <div>
                <div style="font-size:10px;color:#666;margin-bottom:2px;">Activités service (heures)</div>
                <input class="fi" type="number" min="0" id="init-act-${c.id}" value="${init.actHeures||0}" style="font-size:11px;padding:3px 6px;">
              </div>
              <div>
                <div style="font-size:10px;color:#666;margin-bottom:2px;">Formations (heures)</div>
                <input class="fi" type="number" min="0" id="init-form-${c.id}" value="${init.formHeures||0}" style="font-size:11px;padding:3px 6px;">
              </div>
            </div>
            <!-- Interventions par commune / nature -->
            <div style="font-size:11px;font-weight:600;color:#555;margin-bottom:6px;border-top:1px solid #E5E7EB;padding-top:8px;">
              🗺️ Interventions passées par commune / nature
              <button class="btn sm" style="font-size:10px;margin-left:6px;" onclick="saAddIvInit('${c.id}')">+ Ajouter</button>
            </div>
            <div id="iv-init-list-${c.id}">
              ${ivsInit.map((r,i)=>`<div style="display:flex;gap:4px;align-items:center;margin-bottom:4px;" id="iv-init-row-${c.id}-${i}">
                <select class="fi" style="flex:2;font-size:10px;padding:2px 4px;" id="iv-init-com-${c.id}-${i}">
                  <option value="">-- Commune --</option>
                  ${COM.map(cc=>`<option value="${cc.nom}"${cc.nom===r.commune?' selected':''}>${cc.nom}</option>`).join('')}
                </select>
                <select class="fi" style="flex:2;font-size:10px;padding:2px 4px;" id="iv-init-nat-${c.id}-${i}">
                  <option value="">-- Nature --</option>
                  ${NAT.map(n=>`<option value="${n.l}"${n.l===r.nature?' selected':''}>${n.i} ${n.l}</option>`).join('')}
                </select>
                <input class="fi" type="number" min="1" style="width:52px;font-size:10px;padding:2px 4px;" value="${r.nb||1}" id="iv-init-nb-${c.id}-${i}">
                <button class="btn sm danger" style="font-size:10px;padding:1px 5px;" onclick="saRemIvInit('${c.id}',${i})">✕</button>
              </div>`).join('')}
            </div>
            <button class="btn sm" style="font-size:11px;width:100%;margin-top:6px;background:${c.couleur};color:#fff;border-color:${c.couleur};" onclick="saSaveInitCompteurs('${c.id}')">💾 Enregistrer</button>
          </div>`;
        }).join('')}
      </div>
    </div>
    </section>
    <section class="sa-section" data-sa-section="parametres">
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:4px;">📋 Dates de début des rappels de rapports</div>
      <div style="font-size:12px;color:#666;margin-bottom:12px;">Le suivi des comptes rendus commence par défaut le 01/10/2026. L'édition officielle reste désactivée jusqu'à votre activation distincte.</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <label style="font-size:12px;">Comptes rendus à finaliser <input class="fi" type="date" id="sa-report-finalize-start" value="${escHtml(CASERNE_DATA._global&&CASERNE_DATA._global.reportFinalizeReminderStartDate||'2026-10-01')}" style="max-width:190px;"/></label>
        <button class="btn sm" onclick="saSaveReportReminderDates()">💾 Enregistrer</button>
      </div>
    </div>
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:4px;">🖨️ Édition officielle des rapports</div>
      <div style="font-size:12px;color:#666;margin-bottom:10px;">Fonction préparée mais désactivée. Choisissez la date de début avant de l'activer. L'original n'est émis qu'une fois ; seuls les administrateurs aux pouvoirs activés peuvent demander un duplicata. Une impression physique ou un PDF déjà sauvegardé ne peut pas être techniquement retiré.</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <label style="font-size:12px;">Date de début <input class="fi" type="date" id="sa-report-edition-start" style="max-width:190px;"/></label>
        <button class="btn sm" onclick="checkReportEditionSettings()">↻ Vérifier l'état</button>
        <button class="btn sm" onclick="saveReportEditionSettings(false)">Laisser désactivée</button>
        <button class="btn sm pr" onclick="saveReportEditionSettings(true)">Activer après confirmation</button>
        <span id="sa-report-edition-state" style="font-size:12px;color:#666;">État serveur à vérifier</span>
      </div>
    </div>
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:4px;">📞 Astreinte téléphonique</div>
      <div style="font-size:12px;color:#666;margin-bottom:12px;">Gérez les règles et paramètres de l'astreinte téléphonique.</div>
      <button class="btn" style="font-size:12px;" onclick="rememberSuperAdminSection('parametres');showAstrTelParams()">Ouvrir les paramètres</button>
    </div>
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:4px;display:flex;align-items:center;gap:8px;">&#x1F510; Déconnexion automatique</div>
      <div style="font-size:12px;color:#666;margin-bottom:12px;">Délai d'inactivité en arrière-plan (app quittée, écran verrouillé) avant déconnexion. 0 = désactivé.</div>
      <div style="display:flex;align-items:center;gap:8px;">
        <input type="number" id="sa-bglogout" min="0" max="480" value="15" style="width:90px;padding:6px 10px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;"/>
        <span style="font-size:13px;color:#444;">minutes</span>
        <button class="btn pr sm" style="margin-left:auto;" onclick="saSaveBgLogout()">💾 Enregistrer</button>
      </div>
    </div>
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:4px;display:flex;align-items:center;gap:8px;">&#x1F50E; Diagnostic d'affichage</div>
      <div style="font-size:12px;color:#666;margin-bottom:12px;">Surligne en rouge les éléments qui dépassent la largeur de l'écran. Utile pour signaler précisément un problème d'affichage sur un appareil.</div>
      <button id="sa-diag-btn" class="btn pr sm" onclick="toggleDiagAffichage()">🔎 Diagnostiquer l'affichage</button>
    </div>
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:4px;display:flex;align-items:center;gap:8px;">&#x1F692; Types d'engins</div>
      <div style="font-size:12px;color:#666;margin-bottom:12px;">Définissez le nombre de places et les rôles de chaque type d'engin (VTU, VPI, VL…). Appliqué à tous les engins de ce type.</div>
      <div id="sa-engin-types"></div>
    </div>
    <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
      <div style="font-size:14px;font-weight:700;margin-bottom:12px;display:flex;align-items:center;gap:8px;">&#x1F4C5; Jours fériés
        <span style="font-size:11px;color:#999;font-weight:400;">Calendrier français — calculé dynamiquement</span>
        <select id="sa-feries-annee" style="margin-left:auto;padding:3px 8px;border-radius:6px;border:1px solid #ccc;font-size:12px;" onchange="renderJoursFeries(this.value)">${
          Array.from({length:5},function(_,i){const y=new Date().getFullYear()-1+i;return'<option value="'+y+'"'+(y===new Date().getFullYear()?' selected':'')+'>'+y+'</option>';}).join('')
        }</select>
      </div>
      <div id="sa-feries-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;"></div>
    </div>
    </section>
    <section class="sa-section" data-sa-section="casernes">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:8px;">
      <h2 style="font-size:18px;font-weight:700;">Casernes</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn" style="font-size:12px;" onclick="saAccederChefCorps()">&#x1F396;️ Vue chef de corps</button>
        <button class="btn pr" onclick="addCaserne()">+ Nouvelle caserne</button>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px;">${etatMajorHtml}${casHtml}</div>
    <div style="margin-top:20px;background:#fff;border-radius:14px;padding:16px;">
      <h3 style="font-size:15px;font-weight:700;margin-bottom:12px;">Statistiques globales</h3>
      ${renderGlobalStats()}
    </div>
    </section>
    <section class="sa-section" data-sa-section="referentiels">
      <div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #eee;">
        <h2 style="font-size:18px;font-weight:700;margin-bottom:4px;">📋 Référentiels et barèmes</h2>
        <div style="font-size:12px;color:#666;margin-bottom:14px;">Choisissez la rubrique que vous souhaitez consulter ou modifier.</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;">
          <button class="btn" style="min-height:46px;font-size:12px;" onclick="rememberSuperAdminSection('referentiels');showReferentiel()">&#x1F4CB; Communes, natures et activités</button>
          <button class="btn" style="min-height:46px;font-size:12px;" onclick="rememberSuperAdminSection('referentiels');showReferentiel('taux')">📊 Rapports et taux</button>
          <button class="btn" style="min-height:46px;font-size:12px;" onclick="rememberSuperAdminSection('referentiels');showIndemnityParams()">💶 Barèmes des indemnités</button>
        </div>
      </div>
    </section>
    <section class="sa-section" data-sa-section="parametres">
    <div style="margin-top:20px;background:#fff;border-radius:14px;padding:16px;border:1px solid #eee;">
      <h3 style="font-size:15px;font-weight:700;margin-bottom:4px;">&#x1F5BC;&#xFE0F; Logo des documents (Autorisation / Attestation / Avis de passage)</h3>
      <div style="font-size:12px;color:#666;margin-bottom:12px;">Ce logo apparaît en haut à gauche de l'autorisation, de l'attestation d'intervention et de l'avis de passage. Taille recommandée : 1,5 cm de haut × 6 cm de large.</div>
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
        <div style="border:1px solid #eee;border-radius:8px;padding:8px;background:#f9f9f9;min-width:80px;min-height:40px;display:flex;align-items:center;justify-content:center;">
          <img id="sa-logo-preview" src="" style="height:42px;max-width:170px;object-fit:contain;display:none;">
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <label class="btn sm" style="cursor:pointer;background:#185FA5;color:#fff;border-color:#185FA5;">
            &#x1F4C2; Choisir un nouveau logo
            <input type="file" id="sa-logo-input" accept="image/*" style="display:none;" onchange="saUploadLogo(this)">
          </label>
          <div style="font-size:11px;color:#888;">PNG, JPG, SVG acceptés — max 500 Ko</div>
        </div>
      </div>
      <div id="sa-logo-status" style="margin-top:8px;font-size:12px;"></div>
    </div>
    <div style="margin-top:20px;background:#fff;border-radius:14px;padding:16px;border:1px solid #eee;">
      <h3 style="font-size:15px;font-weight:700;margin-bottom:4px;">&#x1F43E; Email fourrière (prise en charge animal)</h3>
      <div style="font-size:12px;color:#666;margin-bottom:10px;">Adresse email de la fourrière pour l'envoi automatique des attestations de prise en charge.</div>
      <div style="display:flex;gap:8px;align-items:center;">
        <input class="fi" type="email" id="sa-fourriere-email" placeholder="fourriere@exemple.fr" style="flex:1;" value="${(CASERNE_DATA._global&&CASERNE_DATA._global._emailFourriere)||''}"/>
        <button class="btn sm" onclick="saSaveFourriereEmail()">&#x1F4BE; Sauvegarder</button>
      </div>
    </div>
    </section>
    <section class="sa-section" data-sa-section="connexions">
    <div style="margin-top:20px;background:#fff;border-radius:14px;padding:16px;border:1px solid #eee;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
        <h3 style="font-size:15px;font-weight:700;margin:0;">🔐 Historique des connexions</h3>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <button class="btn sm danger" id="login-history-delete-selected" onclick="deleteSelectedLoginHistory()" disabled>🗑️ Supprimer la sélection</button>
          <button class="btn sm danger" onclick="deleteAllLoginHistory()">🧹 Tout effacer</button>
        </div>
      </div>
      <div style="font-size:11px;color:#64748B;margin:-4px 0 10px;">Seules les 6 connexions les plus récentes de chaque compte sont conservées.</div>
      <div id="login-history-content">${renderLoginHistorySummary()}${renderLoginHistoryByCaserne()}</div>
    </div>
    </section>
    <section class="sa-section" data-sa-section="maintenance">
    <div id="sa-health-panel">${renderOperationalHealthPanel()}</div>
    ${renderRecoveryCheckpointsPanel()}
    <div style="margin-top:20px;background:#FEF2F2;border-radius:14px;padding:16px;border:1px solid #FECACA;">
      <h3 style="font-size:15px;font-weight:700;margin-bottom:4px;color:#C0392B;">⚠️ Zone dangereuse — Gestion des interventions</h3>
      <div style="font-size:12px;color:#666;margin-bottom:12px;">Ces actions sont irr\u00e9versibles. \u00c0 utiliser avec pr\u00e9caution.</div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${CASERNES.map(c=>`
          <div style="background:#fff;border-radius:10px;padding:12px;border:1px solid #FECACA;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:13px;font-weight:600;">${c.nom}</div>
              <div style="font-size:11px;color:#666;">${(CASERNE_DATA[c.id]?.ivs||[]).length} intervention(s) enregistr\u00e9e(s)</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn sm" style="background:#fff;border:1px solid #E24B4A;color:#E24B4A;font-size:11px;" onclick="saDeleteIvModal('${c.id}')">&#x1F5D1;️ Supprimer des interventions</button>
              <button class="btn sm" style="background:#E24B4A;color:#fff;font-size:11px;" onclick="saResetIvs('${c.id}')">⚠️ Remettre à zéro toutes les interventions</button>
            </div>
          </div>`).join('')}
      </div>
    </div>
    </section>`;
  applySuperAdminSection();
  if(superAdminActiveSection==='acces'||superAdminActiveSection==='casernes')loadSuperAdminAccessAudit();
  if(superAdminActiveSection==='notifications'&&typeof agaiNotificationsConfigLoad==='function')agaiNotificationsConfigLoad();
  if(typeof renderReportEditionSettings==='function')renderReportEditionSettings();
  // Initialise la prévisualisation du logo
  const _lprev=document.getElementById('sa-logo-preview');
  if(_lprev){_lprev.src=_getLogoSrc();_lprev.style.display='block';}
  // Rendu de la configuration des types d'engins
  try{renderEnginTypes();}catch(e){}
  try{refreshRecoveryCheckpointsPanel();}catch(e){}
  // Les diagnostics serveur sont lancés uniquement par le bouton Actualiser du
  // panneau Maintenance. Un simple rendu ne doit générer aucune requête SQL.
  try{
    const _bg=document.getElementById('sa-bglogout');
    if(_bg)_bg.value=(ASTR_CONFIG&&typeof ASTR_CONFIG.bgLogoutMin==='number')?ASTR_CONFIG.bgLogoutMin:15;
  }catch(e){}
}
function saSaveReportReminderDates(){
  if(!isSuperAdmin()){showToast('Réglage réservé au superadministrateur.','warn');return;}
  const finalize=String(document.getElementById('sa-report-finalize-start')?.value||'');
  const validDate=function(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const chosen=new Date(value+'T12:00:00');
    return !Number.isNaN(chosen.getTime())&&chosen.getFullYear()+'-'+String(chosen.getMonth()+1).padStart(2,'0')+'-'+String(chosen.getDate()).padStart(2,'0')===value;
  };
  if(!validDate(finalize)){
    showToast('Date de début invalide.','warn');return;
  }
  if(!CASERNE_DATA._global||typeof CASERNE_DATA._global!=='object')CASERNE_DATA._global={};
  CASERNE_DATA._global.reportFinalizeReminderStartDate=finalize;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  showToast('Date de finalisation enregistrée.','success');
}
function saSetOperationalStartGeolocation(caserneId,enabled){
  if(!isSuperAdmin()){showToast('Réglage réservé au superadmin.','warn');return;}
  const caserne=CASERNES.find(function(item){return item.id===caserneId&&item.id!=='EMAJ';});
  if(!caserne){showToast('Caserne introuvable.','warn');return;}
  caserne._operationalStartGeolocationEnabled=enabled===true;
  initCaserneData(caserneId);
  CASERNE_DATA[caserneId]._operationalStartGeolocationEnabled=enabled===true;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);renderSuperAdmin();
  showToast((enabled?'Contrôle activé pour ':'Contrôle désactivé pour ')+caserne.nom+'.','success');
}


function saUploadLogo(input) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 512000) {
    document.getElementById('sa-logo-status').innerHTML = '<span style="color:#C0392B;">&#x274C; Fichier trop lourd (max 500 Ko)</span>';
    return;
  }
  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    // Extract base64 and mime type
    const m = dataUrl.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
    if (!m) return;
    // Store in CASERNE_DATA global config
    if (!CASERNE_DATA._global) CASERNE_DATA._global = {};
    CASERNE_DATA._global.logoB64 = m[2];
    CASERNE_DATA._global.logoMime = m[1];
    // Update runtime constant
    window._LOGO_OVERRIDE = dataUrl;
    // Update preview
    const prev = document.getElementById('sa-logo-preview');
    if (prev) { prev.src = dataUrl; prev.style.display = 'block'; }
    saveData();
    document.getElementById('sa-logo-status').innerHTML = '<span style="color:#27AE60;">&#x2705; Logo mis à jour et sauvegardé</span>';
  };
  reader.readAsDataURL(file);
}

function _getLogoSrc() {
  // Returns the current logo dataURL (custom override or built-in)
  if (window._LOGO_OVERRIDE) return window._LOGO_OVERRIDE;
  if (CASERNE_DATA._global && CASERNE_DATA._global.logoB64) {
    return 'data:' + (CASERNE_DATA._global.logoMime || 'image/jpeg') + ';base64,' + CASERNE_DATA._global.logoB64;
  }
  return 'data:image/jpeg;base64,' + LOGO_IMG_B64;
}


function saToggleCabbalr(val){
  CASERNE_DATA._cabbalrActif=val;
  const lbl=document.getElementById('sa-cabbalr-lbl');
  if(lbl)lbl.textContent=val?'Activé':'Désactivé';
  saveData();
  showToast('Inter CABBALR '+(val?'activée':'désactivée'),'success');
}
function saSaveCabbalrGlobal(){
  const val=parseInt(document.getElementById('init-cabbalr-global')?.value)||0;
  CASERNE_DATA._initCabbalr=val;
  saveData();
  showToast('Valeur de départ CABBALR enregistrée : '+val,'success');
}
function saSaveInitCompteurs(cid){
  if(!CASERNE_DATA[cid])CASERNE_DATA[cid]={};
  // Récupérer les lignes commune/nature
  const list=CASERNE_DATA[cid]._initCompteurs?.ivsParNature||[];
  const ivsParNature=list.map(function(_,i){
    const com=(document.getElementById('iv-init-com-'+cid+'-'+i)||{}).value||'';
    const nat=(document.getElementById('iv-init-nat-'+cid+'-'+i)||{}).value||'';
    const nb=parseInt((document.getElementById('iv-init-nb-'+cid+'-'+i)||{}).value)||1;
    return {commune:com,nature:nat,nb:nb};
  }).filter(function(r){return r.commune||r.nature;});
  CASERNE_DATA[cid]._initCompteurs={
    ut:parseInt(document.getElementById('init-ut-'+cid)?.value)||0,
    mois:parseInt(document.getElementById('init-mois-'+cid)?.value)||0,
    actHeures:parseInt(document.getElementById('init-act-'+cid)?.value)||0,
    formHeures:parseInt(document.getElementById('init-form-'+cid)?.value)||0,
    ivsParNature:ivsParNature,
  };
  saveData();
  showToast('Initialisations enregistrées pour '+cid,'success');
}
function saAddIvInit(cid){
  if(!CASERNE_DATA[cid])CASERNE_DATA[cid]={};
  if(!CASERNE_DATA[cid]._initCompteurs)CASERNE_DATA[cid]._initCompteurs={};
  if(!CASERNE_DATA[cid]._initCompteurs.ivsParNature)CASERNE_DATA[cid]._initCompteurs.ivsParNature=[];
  // Sauvegarder l'état actuel avant d'ajouter
  saSaveInitCompteurs(cid);
  CASERNE_DATA[cid]._initCompteurs.ivsParNature.push({commune:'',nature:'',nb:1});
  saveData();
  renderSuperAdmin();
}
function saRemIvInit(cid,idx){
  saSaveInitCompteurs(cid);
  CASERNE_DATA[cid]._initCompteurs.ivsParNature.splice(idx,1);
  saveData();
  renderSuperAdmin();
}
function cabbalrActif(){return CASERNE_DATA._cabbalrActif!==false;}

function saSaveEmail(cid) {
  const input = document.getElementById('email-' + cid);
  if (!input) return;
  const email = input.value.trim();
  const cas = CASERNES.find(function(c){return c.id===cid;});
  if (!cas) return;
  cas.email = email;
  saveData();
  showToast('E-mail sauvegardé pour ' + cas.nom, 'success');
}

function saSetPersonnelHoursMode(cid,showReal){
  if(!isSuperAdmin()){showToast('Réglage réservé au super-administrateur','warn');return;}
  if(!CASERNE_DATA[cid])return;
  CASERNE_DATA[cid]._statsPersonnelHoursReal=showReal===true;
  if(CURRENT_CASERNE_ID===cid)syncCaserneContext();
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  showToast(showReal?'Statistiques : heures réelles affichées':'Statistiques : heures utilisées pour l’export affichées','success');
}

function saSetIndemnitesAdmins(cid,allowed){
  if(!isSuperAdmin()){showToast('Réglage réservé au super-administrateur','warn');return;}
  if(!CASERNE_DATA[cid])return;
  CASERNE_DATA[cid]._indemnitesAdmins=allowed===true;
  if(CURRENT_CASERNE_ID===cid)syncCaserneContext();
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  showToast(allowed?'Indemnités accessibles aux admins de la caserne':'Indemnités réservées au super-administrateur','success');
}

const DEFAULT_INDEMNITY_SCALE={
  id:'indem-2025-12-01',effectiveDate:'2025-12-01',updateDate:'2025-11-28',
  complement:'NOR : INTE2522673A du 17 novembre 2025',
  rates:{sapeur:8.71,caporal:9.35,sousOfficier:10.55,officier:13.11}
};
function getIndemnityHistory(){
  if(!CASERNE_DATA._global||typeof CASERNE_DATA._global!=='object')CASERNE_DATA._global={};
  if(!Array.isArray(CASERNE_DATA._global.indemnityHistory)||!CASERNE_DATA._global.indemnityHistory.length){
    CASERNE_DATA._global.indemnityHistory=[JSON.parse(JSON.stringify(DEFAULT_INDEMNITY_SCALE))];
  }
  return CASERNE_DATA._global.indemnityHistory.slice().sort(function(a,b){return String(a.effectiveDate||'').localeCompare(String(b.effectiveDate||''));});
}
function indemnityScaleForDate(dateIso){
  const date=String(dateIso||'').slice(0,10);let scale=null;
  getIndemnityHistory().forEach(function(item){if(item&&item.effectiveDate&&item.effectiveDate<=date)scale=item;});
  return scale;
}
function indemnityGradeGroup(grade){
  const value=nm(String(grade||'')).replace(/[^a-z0-9]+/g,' ').trim();
  if(/lieutenant|capitaine|commandant|colonel/.test(value))return 'officier';
  if(/sergent|adjudant/.test(value))return 'sousOfficier';
  if(/caporal/.test(value))return 'caporal';
  if(/sapeur|(^| )(1cl|2cl)( |$)/.test(value))return 'sapeur';
  return '';
}
const PERSONNEL_GRADE_HISTORY_BASELINE='1900-01-01';
function personnelGradeTodayIso(){
  const now=new Date();
  return now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
}
function personnelGradeDateIso(value){
  const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match?match[1]+'-'+match[2]+'-'+match[3]:'';
}
function normalizePersonnelGradeHistory(user){
  if(!user||typeof user!=='object')return [];
  const fallback=String(user.grade||'').trim();
  const source=Array.isArray(user.gradeHistory)?user.gradeHistory:[];
  const byDate={};
  source.forEach(function(entry,index){
    const grade=String(entry&&entry.grade||'').trim(),effectiveDate=personnelGradeDateIso(entry&&entry.effectiveDate);
    if(!grade||!effectiveDate)return;
    byDate[effectiveDate]={id:String(entry.id||('grade-'+effectiveDate+'-'+index)),grade:grade,effectiveDate:effectiveDate,recordedAt:String(entry.recordedAt||''),recordedBy:String(entry.recordedBy||'')};
  });
  if(!Object.keys(byDate).length&&fallback)byDate[PERSONNEL_GRADE_HISTORY_BASELINE]={id:'grade-initial',grade:fallback,effectiveDate:PERSONNEL_GRADE_HISTORY_BASELINE,recordedAt:'',recordedBy:''};
  user.gradeHistory=Object.keys(byDate).sort().map(function(date){return byDate[date];});
  return user.gradeHistory;
}
function personnelGradeForDate(user,dateIso){
  if(!user)return '';
  const date=personnelGradeDateIso(dateIso)||personnelGradeTodayIso();let applicable='';
  normalizePersonnelGradeHistory(user).forEach(function(entry){if(entry.effectiveDate<=date)applicable=entry.grade;});
  return applicable||String(user.grade||'').trim();
}
function recordPersonnelGradeChange(user,newGrade,effectiveDate,recordedBy){
  if(!user)return false;
  const grade=String(newGrade||'').trim(),date=personnelGradeDateIso(effectiveDate);if(!grade||!date)return false;
  const history=normalizePersonnelGradeHistory(user).filter(function(entry){return entry.effectiveDate!==date;});
  const stamp=new Date().toISOString();
  history.push({id:'grade-'+date+'-'+Date.now(),grade:grade,effectiveDate:date,recordedAt:stamp,recordedBy:String(recordedBy||'')});
  user.gradeHistory=history.sort(function(a,b){return a.effectiveDate.localeCompare(b.effectiveDate);});
  user._gradeHistoryUpdatedAt=Date.now();
  user.grade=personnelGradeForDate(user,personnelGradeTodayIso())||grade;
  return true;
}
function mergePersonnelGradeData(current,incoming){
  if(!current)return Object.assign({},incoming||{});if(!incoming)return Object.assign({},current||{});
  const next=Object.assign({},incoming),localRevision=Number(current._gradeHistoryUpdatedAt||0),remoteRevision=Number(incoming._gradeHistoryUpdatedAt||0);
  if(localRevision>remoteRevision){next.grade=current.grade;next.gradeHistory=JSON.parse(JSON.stringify(normalizePersonnelGradeHistory(current)));next._gradeHistoryUpdatedAt=localRevision;next._keptLocalGradeHistory=true;}
  else normalizePersonnelGradeHistory(next);
  return next;
}
function indemnityEuro(value){return Number(value||0).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';}
function showIndemnityParams(){
  if(!isSuperAdmin()){showToast('Accès réservé au super-administrateur','warn');return;}
  const body=document.getElementById('gv-body');if(!body)return;
  const history=getIndemnityHistory().slice().reverse(),latestRates=(history[0]&&history[0].rates)||DEFAULT_INDEMNITY_SCALE.rates;
  const rows=history.map(function(item,index){const r=item.rates||{};return '<tr style="border-bottom:1px solid #eee;'+(index===0?'background:#ECFDF5;':'')+'">'
    +'<td style="padding:8px;white-space:nowrap;">'+escHtml(item.effectiveDate||'—')+(index===0?' <span style="color:#047857;font-weight:700;">Actuel</span>':'')+'</td><td style="padding:8px;white-space:nowrap;">'+escHtml(item.updateDate||'—')+'</td>'
    +'<td style="padding:8px;text-align:right;">'+indemnityEuro(r.sapeur)+'</td><td style="padding:8px;text-align:right;">'+indemnityEuro(r.caporal)+'</td><td style="padding:8px;text-align:right;">'+indemnityEuro(r.sousOfficier)+'</td><td style="padding:8px;text-align:right;">'+indemnityEuro(r.officier)+'</td><td style="padding:8px;min-width:240px;">'+escHtml(item.complement||'')+'</td></tr>';}).join('');
  body.innerHTML='<div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap;"><button class="btn" onclick="renderSuperAdmin()">← Retour</button><h2 style="font-size:19px;">💶 Barèmes des indemnités</h2></div>'
    +'<div style="background:#fff;border:1px solid #eee;border-radius:14px;padding:16px;margin-bottom:16px;"><div style="font-size:14px;font-weight:700;margin-bottom:5px;">Ajouter un nouveau barème à 100 %</div><div style="font-size:11px;color:#666;margin-bottom:12px;">Le nouveau montant s’appliquera à compter de sa date de mise en place. Les calculs antérieurs conserveront leur ancien barème.</div>'
    +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;"><label class="fg"><span class="fgl">Date de mise à jour</span><input class="fi" id="ind-update" type="date"></label><label class="fg"><span class="fgl">Date de mise en place *</span><input class="fi" id="ind-effective" type="date"></label>'
    +'<label class="fg"><span class="fgl">Sapeur (€ / h)</span><input class="fi" id="ind-sapeur" type="number" min="0" step="0.01" value="'+Number(latestRates.sapeur||0).toFixed(2)+'"></label><label class="fg"><span class="fgl">Caporal (€ / h)</span><input class="fi" id="ind-caporal" type="number" min="0" step="0.01" value="'+Number(latestRates.caporal||0).toFixed(2)+'"></label><label class="fg"><span class="fgl">Sous-officier (€ / h)</span><input class="fi" id="ind-sousoff" type="number" min="0" step="0.01" value="'+Number(latestRates.sousOfficier||0).toFixed(2)+'"></label><label class="fg"><span class="fgl">Officier (€ / h)</span><input class="fi" id="ind-officier" type="number" min="0" step="0.01" value="'+Number(latestRates.officier||0).toFixed(2)+'"></label></div>'
    +'<label class="fg" style="margin-top:10px;"><span class="fgl">Complément / référence</span><input class="fi" id="ind-complement" value="NOR : INTE2522673A du 17 novembre 2025"></label><button class="btn pr" style="margin-top:10px;" onclick="saveIndemnityScale()">💾 Ajouter le barème</button></div>'
    +'<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:12px;margin-bottom:16px;font-size:11px;line-height:1.6;"><strong>Groupes de grades utilisés</strong><br><strong>Sapeur :</strong> Sapeur 2e classe, Sapeur 1e classe · <strong>Caporal :</strong> Caporal, Caporal-chef<br><strong>Sous-officier :</strong> Sergent, Sergent-chef, Adjudant, Adjudant-chef · <strong>Officier :</strong> Lieutenant, Capitaine, Commandant, Lieutenant-colonel, Colonel</div>'
    +'<div style="background:#fff;border:1px solid #eee;border-radius:14px;padding:16px;"><div style="font-size:14px;font-weight:700;margin-bottom:10px;">Historique conservé</div><div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:11px;min-width:980px;"><thead><tr style="background:#f5f5f5;"><th style="padding:8px;text-align:left;">Mise en place</th><th style="padding:8px;text-align:left;">Mise à jour</th><th style="padding:8px;">Sapeur</th><th style="padding:8px;">Caporal</th><th style="padding:8px;">Sous-officier</th><th style="padding:8px;">Officier</th><th style="padding:8px;text-align:left;">Complément</th></tr></thead><tbody>'+rows+'</tbody></table></div></div>';
}
function saveIndemnityScale(){
  if(!isSuperAdmin())return;
  const effective=document.getElementById('ind-effective')?.value||'',updated=document.getElementById('ind-update')?.value||'';
  const get=function(id){return Number(String(document.getElementById(id)?.value||'').replace(',','.'));};
  const rates={sapeur:get('ind-sapeur'),caporal:get('ind-caporal'),sousOfficier:get('ind-sousoff'),officier:get('ind-officier')};
  if(!effective){showToast('Renseignez la date de mise en place','warn');return;}
  if(Object.keys(rates).some(function(k){return !Number.isFinite(rates[k])||rates[k]<0;})){showToast('Vérifiez les quatre montants','warn');return;}
  const history=getIndemnityHistory();if(history.some(function(item){return item.effectiveDate===effective;})){showToast('Un barème existe déjà à cette date de mise en place','warn');return;}
  history.push({id:'indem-'+effective+'-'+Date.now(),effectiveDate:effective,updateDate:updated,complement:document.getElementById('ind-complement')?.value.trim()||'',rates:rates});
  CASERNE_DATA._global.indemnityHistory=history.sort(function(a,b){return a.effectiveDate.localeCompare(b.effectiveDate);});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();saveData(true);showToast('Nouveau barème enregistré','success');showIndemnityParams();
}

function formatCaserneAstreintePhone(value){
  const digits=String(value||'').replace(/\D/g,'').slice(0,10);
  return digits.replace(/(\d{2})(?=\d)/g,'$1 ').trim();
}
function saSaveAstreintePhone(cid){
  const input=document.getElementById('astreinte-phone-'+cid);
  const cas=CASERNES.find(function(item){return item.id===cid;});
  if(!input||!cas)return;
  const digits=String(input.value||'').replace(/\D/g,'');
  if(digits&&digits.length!==10){showToast('Le portable d’astreinte doit contenir 10 chiffres.','warn');input.focus();return;}
  cas.astreintePhone=formatCaserneAstreintePhone(digits);
  input.value=cas.astreintePhone;
  saveData(true);
  showToast('Portable d’astreinte sauvegardé pour '+cas.nom,'success');
}


function saSaveFourriereEmail(){
  const email=(document.getElementById('sa-fourriere-email')||{}).value||'';
  if(!CASERNE_DATA._global)CASERNE_DATA._global={};
  CASERNE_DATA._global._emailFourriere=email;
  saveData();
  showToast('Email fourrière sauvegardé','success');
}

function saIsCompletedNumberedIv(iv){
  return !!iv&&iv.s==='terminee'
    && ((Number.isInteger(Number(iv._numCaserne))&&Number(iv._numCaserne)>0)
      || (Number.isInteger(Number(iv._numMois))&&Number(iv._numMois)>0));
}

async function saResetIvs(cid){
  const d=CASERNE_DATA[cid];if(!d)return;
  if([...(d.ivs||[]),...(d.pilpIvs||[])].some(saIsCompletedNumberedIv)){
    showToast('Suppression bloquée : cette caserne contient des interventions terminées et numérotées.','warn');
    return;
  }
  if(!window.confirm('⚠️ Supprimer TOUTES les interventions de cette caserne ? Cette action est irréversible.')){return;}
  if(!await agaiRequireRecoveryCheckpoint('Avant remise à zéro des interventions de '+((CASERNES.find(function(item){return item.id===cid;})||{}).nom||cid)))return;
  const allIvIds=(d.ivs||[]).map(function(iv){return iv.id;});
  const allPilpIds=(d.pilpIvs||[]).map(function(iv){return iv.id;});
  d.ivs=[];d.pilpIvs=[];
  if(cid===CURRENT_CASERNE_ID){IVS=[];PILP_IVS=[];}
  let synced=true;
  if(USE_RECORDS){
    const ivSynced=await _rcMarkDeleted(cid,'iv',allIvIds);
    const pilpSynced=await _rcMarkDeleted(cid,'pilp',allPilpIds);
    synced=ivSynced&&pilpSynced;
  }
  saveData();cM();
  saPostDeleteRefresh(cid);
  showToast(synced?'Toutes les interventions ont été supprimées':'Suppression en attente de synchronisation : ne videz pas les données locales',synced?'success':'warn');
}

function saPostDeleteRefresh(cid){
  // Recharger les variables globales si la caserne supprimée est la caserne active
  if(CURRENT_CASERNE_ID===cid)syncCaserneContext();
  // Mettre à jour tous les affichages concernés
  renderSuperAdmin();
  rAccueil();
  rStatsHeader();
  // Réinitialiser les stats si on y est
  if(stVue)try{rStats();}catch(e){}
  // Réinitialiser la liste des interventions
  try{rI();}catch(e){}
}

function saDeleteIvModal(cid){
  const d=CASERNE_DATA[cid];if(!d)return;
  const cas=CASERNES.find(c=>c.id===cid);
  const ivs=[...(d.ivs||[]),...(d.pilpIvs||[])].sort(function(a,b){return (b.h||'').localeCompare(a.h||'');});
  if(!ivs.length){showToast('Aucune intervention pour cette caserne.','warn');return;}
  document.getElementById('mt').textContent='Supprimer des interventions — '+(cas?cas.nom:cid);
  document.getElementById('mi').textContent='';
  const listHtml=ivs.map(function(iv){
    const date=iv.h?iv.h.slice(0,4)+'-'+iv.h.slice(4,6)+'-'+iv.h.slice(6,8):'?';
    const heure=iv.h&&iv.h.length>9?iv.h.slice(9,11)+':'+iv.h.slice(11,13):'';
    const appel=String(iv._numApl||(/^APL_/.test(String(iv.id||''))?iv.id:'')||iv.id||'—');
    const searchText=[appel,iv.n||'',iv.addr||'',iv.com||'',date,heure,iv.s||''].join(' ');
    return '<label class="sa-iv-delete-row" data-search="'+escHtml(searchText)+'" style="display:flex;align-items:center;gap:8px;padding:6px;border-bottom:1px solid #f5f5f5;cursor:pointer;">'
      +'<input type="checkbox" class="sa-iv-chk" value="'+iv.id+'" style="accent-color:#E24B4A;"/>'
      +'<span style="font-size:11px;flex:1;min-width:0;"><span style="display:inline-block;font-family:monospace;font-weight:700;color:#B42318;background:#FEF3F2;border-radius:5px;padding:1px 5px;margin-right:5px;">Appel '+escHtml(appel)+'</span><strong>'+date+(heure?' '+heure:'')+'</strong> '+(iv.id.startsWith('PILP')?'🎯 ':'')+escHtml(iv.n||'')+(iv.addr?' — '+escHtml(iv.addr):'')+(iv.com?', '+escHtml(iv.com):'')+'</span>'
      +'<span style="font-size:10px;color:#999;">'+iv.s+'</span>'
      +'</label>';
  }).join('');
  document.getElementById('mb').innerHTML=
    '<div>'
    +'<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;"><input class="fi" type="search" style="flex:1;min-width:220px;margin:0;" placeholder="Rechercher par n° d’appel, nature, adresse ou commune…" oninput="saFilterDeleteIvs(this.value)"><span id="sa-delete-visible-count" style="font-size:11px;color:var(--t2);">'+ivs.length+' résultat'+(ivs.length>1?'s':'')+'</span></div>'
    +'<div style="display:flex;gap:8px;margin-bottom:8px;">'
    +'<button class="btn sm" onclick="document.querySelectorAll(\'.sa-iv-chk\').forEach(c=>c.checked=true)">Tout sélectionner</button>'
    +'<button class="btn sm" onclick="document.querySelectorAll(\'.sa-iv-chk\').forEach(c=>c.checked=false)">Tout décocher</button>'
    +'</div>'
    +'<div style="max-height:300px;overflow-y:auto;border:1px solid #eee;border-radius:8px;">'+listHtml+'</div>'
    +'<div class="brow" style="margin-top:10px;">'
    +'<button class="btn sm" style="background:#E24B4A;color:#fff;" onclick="saConfirmDeleteIvs(\''+cid+'\')">&#x1F5D1;️ Supprimer la sélection</button>'
    +'<button class="btn sm" onclick="cM()">Annuler</button>'
    +'</div></div>';
  document.getElementById('mo').style.display='flex';
}

function saFilterDeleteIvs(value){
  const query=nm(value).trim();
  let visible=0;
  document.querySelectorAll('.sa-iv-delete-row').forEach(function(row){
    const match=!query||nm(row.dataset.search||'').includes(query);
    row.style.display=match?'flex':'none';
    if(match)visible++;
  });
  const count=document.getElementById('sa-delete-visible-count');
  if(count)count.textContent=visible+' résultat'+(visible>1?'s':'');
}

async function saConfirmDeleteIvs(cid){
  const checked=Array.from(document.querySelectorAll('.sa-iv-chk:checked')).map(function(c){return c.value;});
  if(!checked.length){showToast('Aucune intervention sélectionnée.','warn');return;}
  const d=CASERNE_DATA[cid];if(!d)return;
  if([...(d.ivs||[]),...(d.pilpIvs||[])].some(function(iv){return checked.includes(iv.id)&&saIsCompletedNumberedIv(iv);})){
    showToast('Suppression bloquée : une intervention terminée et numérotée figure dans la sélection.','warn');
    return;
  }
  if(!window.confirm('Supprimer '+checked.length+' intervention(s) ? Cette action est irréversible.')){return;}
  if(!await agaiRequireRecoveryCheckpoint('Avant suppression de '+checked.length+' intervention(s)'))return;
  // Séparer ivs et pilpIvs supprimées pour marquer deleted dans records
  const delIvs=(d.ivs||[]).filter(function(iv){return checked.includes(iv.id);}).map(function(iv){return iv.id;});
  const delPilp=(d.pilpIvs||[]).filter(function(iv){return checked.includes(iv.id);}).map(function(iv){return iv.id;});
  d.ivs=(d.ivs||[]).filter(function(iv){return !checked.includes(iv.id);});
  d.pilpIvs=(d.pilpIvs||[]).filter(function(iv){return !checked.includes(iv.id);});
  if(cid===CURRENT_CASERNE_ID){IVS=d.ivs;PILP_IVS=d.pilpIvs;}
  let synced=true;
  if(USE_RECORDS){
    const ivSynced=await _rcMarkDeleted(cid,'iv',delIvs);
    const pilpSynced=await _rcMarkDeleted(cid,'pilp',delPilp);
    synced=ivSynced&&pilpSynced;
  }
  saveData();cM();saPostDeleteRefresh(cid);
  showToast(synced?checked.length+' intervention(s) supprimée(s)':'Suppression en attente de synchronisation : ne videz pas les données locales',synced?'success':'warn');
}

function renderGlobalStats(){
  const annee=new Date().getFullYear();
  const mois=new Date().getMonth()+1;
  const moisStr=annee+'-'+String(mois).padStart(2,'0');
  const globalCasernes=sortedCasernesForDisplay(CASERNES);
  const rows=globalCasernes.map(c=>{
    const d=CASERNE_DATA[c.id]||{ivs:[]};
    const ivs=statsCountableInterventions(d.ivs,d.pilpIvs);
    const nbAnn=ivs.filter(iv=>statsInterventionInPeriod(iv,String(annee))).length;
    const nbMois=ivs.filter(iv=>statsInterventionInPeriod(iv,moisStr.replace('-',''))).length;
    const nbJour=ivs.filter(iv=>statsInterventionInPeriod(iv,String(annee)+String(mois).padStart(2,'0')+String(new Date().getDate()).padStart(2,'0'))).length;
    return `<tr>
      <td style="padding:8px;font-weight:500;"><span style="background:${c.couleur};color:#fff;padding:2px 8px;border-radius:10px;font-size:11px;">${c.code}</span> ${c.nom}</td>
      <td style="padding:8px;text-align:center;font-weight:700;">${nbJour}</td>
      <td style="padding:8px;text-align:center;font-weight:700;">${nbMois}</td>
      <td style="padding:8px;text-align:center;font-weight:700;">${nbAnn}</td>
    </tr>`;
  }).join('');
  const totD=globalCasernes.reduce((s,c)=>{const d=CASERNE_DATA[c.id]||{ivs:[]};return s+statsCountableInterventions(d.ivs,d.pilpIvs).filter(iv=>statsInterventionInPeriod(iv,String(annee)+String(mois).padStart(2,'0')+String(new Date().getDate()).padStart(2,'0'))).length;},0);
  const totM=globalCasernes.reduce((s,c)=>{const d=CASERNE_DATA[c.id]||{ivs:[]};return s+statsCountableInterventions(d.ivs,d.pilpIvs).filter(iv=>statsInterventionInPeriod(iv,moisStr.replace('-',''))).length;},0);
  const totA=globalCasernes.reduce((s,c)=>{const d=CASERNE_DATA[c.id]||{ivs:[]};return s+statsCountableInterventions(d.ivs,d.pilpIvs).filter(iv=>statsInterventionInPeriod(iv,String(annee))).length;},0);
  return `<table style="width:100%;border-collapse:collapse;font-size:12px;">
    <thead><tr style="background:#f5f5f5;">
      <th style="padding:8px;text-align:left;">Caserne</th>
      <th style="padding:8px;text-align:center;">Aujourd'hui</th>
      <th style="padding:8px;text-align:center;">Ce mois</th>
      <th style="padding:8px;text-align:center;">Cette année</th>
    </tr></thead>
    <tbody>${rows}
    <tr style="background:#1c1c1e;color:#fff;font-weight:700;">
      <td style="padding:8px;">TOTAL</td>
      <td style="padding:8px;text-align:center;">${totD}</td>
      <td style="padding:8px;text-align:center;">${totM}</td>
      <td style="padding:8px;text-align:center;">${totA}</td>
    </tr></tbody>
  </table>`;
}

let ccAnnee=new Date().getFullYear();
let ccMois=0;
let ccVue='annuel';
let ccCaserne='all';
let CC_STATS_ROWS=[];
let CC_STATS_YEAR=null;
let CC_STATS_LOADING=false;
let CC_STATS_ERROR=false;

const MOIS_NOMS=['Janvier','F\u00e9vrier','Mars','Avril','Mai','Juin','Juillet','Ao\u00fbt','Septembre','Octobre','Novembre','D\u00e9cembre'];

function renderChefCorps(){
  const body=document.getElementById('gv-body');
  if(!body)return;
  body.innerHTML='<div id="cc-nav"></div><div id="cc-body"></div><div id="cc-staffing" aria-live="polite"></div>';
  renderChefCorpsBody();
  refreshChefCorpsStaffing();
}

async function etatMajorReadRpc(name,params){
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token)throw new Error('Session absente');
  const response=await _agaiAuthFetchWithTimeout(SB_URL.replace(/\/$/,'')+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(params||{})
  },10000);
  if(!response.ok)throw new Error('Lecture refusée (HTTP '+response.status+')');
  return response.json();
}
async function refreshChefCorpsStats(force){
  if(CC_STATS_LOADING)return;
  const year=ccAnnee,login=CU&&CU.l;
  if(force)CC_STATS_YEAR=null;
  CC_STATS_LOADING=true;
  try{
    const data=await etatMajorReadRpc('agai_chef_corps_aggregate_stats',{p_year:year});
    if(!CU||CU.l!==login||ccAnnee!==year)return;
    if(!Array.isArray(data))throw new Error('Données statistiques invalides');
    CC_STATS_ROWS=data.map(function(row){
      const month=Number(row.month),total=Number(row.total);
      if(!/^CIS[0-9]{2,}$/.test(row.caserne_id)||month<1||month>12
        ||!Number.isSafeInteger(total)||total<0)return null;
      return {_casId:row.caserne_id,n:String(row.nature||''),
        com:String(row.commune||''),h:String(year)+String(month).padStart(2,'0')+'01_0000',total:total};
    }).filter(Boolean);
    CC_STATS_YEAR=year;CC_STATS_ERROR=false;
  }catch(error){
    if(CU&&CU.l===login&&ccAnnee===year){CC_STATS_ROWS=[];CC_STATS_YEAR=year;CC_STATS_ERROR=true;}
  }finally{
    CC_STATS_LOADING=false;
    if(document.getElementById('cc-body'))renderChefCorpsBody();
  }
}
function ccStatCount(rows){
  return (rows||[]).reduce(function(total,row){return total+Number(row.total||0);},0);
}
async function refreshChefCorpsStaffing(){
  const panel=document.getElementById('cc-staffing');
  if(!panel)return;
  panel.innerHTML='<div class="panel" style="margin-top:12px;">Chargement des effectifs…</div>';
  const login=CU&&CU.l;
  try{
    const data=await etatMajorReadRpc('agai_staffing_overview');
    if(!CU||CU.l!==login||!document.getElementById('cc-staffing'))return;
    const byStation=new Map((Array.isArray(data)?data:[]).map(function(item){return [item.caserne_id,item];}));
    const stations=sortedCasernesForDisplay(OP_CASERNES());
    panel.innerHTML='<div class="panel" style="margin-top:12px;">'
      +'<div class="panel-title">👥 Effectifs des casernes <button type="button" class="btn sm" onclick="refreshChefCorpsStaffing()">Actualiser</button></div>'
      +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;">'
      +stations.map(function(station){
        const row=byStation.get(station.id)||{};
        const count=function(key){return Math.max(0,Number(row[key])||0);};
        const color=/^#[0-9a-f]{6}$/i.test(station.couleur||'')?station.couleur:'#64748B';
        return '<div style="border:1px solid var(--brd);border-left:4px solid '+color+';border-radius:8px;padding:9px;">'
          +'<strong>'+escHtml(station.nom)+'</strong><div style="font-size:12px;margin-top:5px;">'
          +'Actifs : '+count('actifs')+' · Arrêt de travail : '+count('arrets')
          +' · Mise en disponibilité : '+count('disponibilites')
          +(count('autres')?' · Autres situations : '+count('autres'):'')+'</div></div>';
      }).join('')+'</div></div>';
  }catch(error){
    if(!CU||CU.l!==login||!document.getElementById('cc-staffing'))return;
    panel.innerHTML='<div class="panel" style="margin-top:12px;color:#B45309;">Effectifs indisponibles. Vérifiez la connexion avant de les consulter. '
      +'<button type="button" class="btn sm" onclick="refreshChefCorpsStaffing()">Réessayer</button></div>';
  }
}

function getIvsForCC(){
  if(CC_STATS_YEAR!==ccAnnee)return [];
  const annStr=String(ccAnnee);
  const prefix=ccMois>0?annStr+String(ccMois).padStart(2,'0'):annStr;
  const cas=ccCaserne==='all'?OP_CASERNES():OP_CASERNES().filter(function(c){return c.id===ccCaserne;});
  const allowed=new Set(cas.map(function(c){return c.id;}));
  return CC_STATS_ROWS.filter(function(row){return allowed.has(row._casId)&&statsInterventionInPeriod(row,prefix);});
}

function renderChefCorpsBody(){
  // Reconstruire la nav avec l'état courant des boutons
  const nav=document.getElementById('cc-nav');
  if(nav){
    const vues=[['annuel','Annuel'],['nat-mois','Nature/mois'],['com-mois','Commune/mois'],['nat-com','Nature\u00d7Commune']];
    const btnHtml=vues.map(function(vl){
      const v=vl[0],l=vl[1],actif=ccVue===v;
      return '<button onclick="ccVue=\''+v+'\';if(ccVue===\'annuel\')ccMois=0;renderChefCorpsBody()" style="padding:5px 11px;border-radius:8px;border:1px solid #ccc;cursor:pointer;font-size:11px;font-weight:'+(actif?'700':'400')+';background:'+(actif?'#C0392B':'#f5f5f5')+';color:'+(actif?'#fff':'#333')+';">'+l+'</button>';
    }).join('');
    const moisOpts='<option value="0">Toute l\u2019ann\u00e9e</option>'+MOIS_NOMS.map(function(m,i){
      return '<option value="'+(i+1)+'"'+(ccMois===i+1?' selected':'')+'>'+m+'</option>';
    }).join('');
    const casOpts='<option value="all">Toutes les casernes</option>'+sortedCasernesForDisplay(OP_CASERNES()).map(function(c){
      return '<option value="'+c.id+'"'+(ccCaserne===c.id?' selected':'')+'>'+c.nom+'</option>';
    }).join('');
    nav.innerHTML='<div style="background:#fff;border-radius:12px;padding:10px 14px;border:1px solid #ddd;margin-bottom:12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">'
      +'<button onclick="ccAnnee--;ccMois=0;renderChefCorpsBody()" style="background:#f5f5f5;border:1px solid #ddd;border-radius:8px;padding:5px 12px;cursor:pointer;">&larr;</button>'
      +'<span style="font-size:16px;font-weight:700;min-width:50px;text-align:center;">'+ccAnnee+'</span>'
      +'<button onclick="ccAnnee++;ccMois=0;renderChefCorpsBody()" style="background:#f5f5f5;border:1px solid #ddd;border-radius:8px;padding:5px 12px;cursor:pointer;">&rarr;</button>'
      +'<select onchange="ccMois=parseInt(this.value);if(ccVue===\'annuel\'&&ccMois>0)ccVue=\'nat-mois\';renderChefCorpsBody()" style="padding:5px 10px;border-radius:8px;border:1px solid #ddd;font-size:12px;">'+moisOpts+'</select>'
      +'<div style="display:flex;gap:3px;flex-wrap:wrap;">'+btnHtml+'</div>'
      +'<select onchange="ccCaserne=this.value;renderChefCorpsBody()" style="padding:5px 10px;border-radius:8px;border:1px solid #ddd;font-size:12px;">'+casOpts+'</select>'
      +'<button class="btn sm" onclick="refreshChefCorpsStats(true)">Actualiser les statistiques</button>'
      +'</div>';
  }
  const body=document.getElementById('cc-body');if(!body)return;
  if(CC_STATS_YEAR!==ccAnnee){
    body.innerHTML='<div class="panel">Chargement des statistiques agrégées…</div>';
    if(!CC_STATS_LOADING)refreshChefCorpsStats();
    return;
  }
  if(CC_STATS_ERROR){
    body.innerHTML='<div class="panel" role="alert">Statistiques indisponibles. Aucune valeur n’est supposée égale à zéro. '
      +'<button class="btn sm" onclick="refreshChefCorpsStats(true)">Réessayer</button></div>';
    return;
  }
  const ivs=getIvsForCC();
  const total=ccStatCount(ivs);
  const natures=statsInterventionNatures();
  const cas=ccCaserne==='all'?OP_CASERNES():OP_CASERNES().filter(function(c){return c.id===ccCaserne;});
  const periodeLabel=ccMois>0?MOIS_NOMS[ccMois-1]+' '+ccAnnee:String(ccAnnee);

  // Carte total + cartes par caserne
  let cartes='<div style="background:var(--t);color:#fff;border-radius:12px;padding:12px 16px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;">'
    +'<div style="font-size:12px;opacity:.8;">'+periodeLabel+'</div>'
    +'<div style="font-size:32px;font-weight:700;">'+total+'</div>'
    +'<div style="font-size:11px;opacity:.7;">intervention'+(total>1?'s':'')+'</div></div>';
  cartes+='<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-bottom:12px;">'
    +cas.map(function(c){const nb=ccStatCount(ivs.filter(function(iv){return iv._casId===c.id;}));
      return '<div style="background:#fff;border-radius:10px;padding:10px;text-align:center;border-left:4px solid '+c.couleur+';">'
        +'<div style="font-size:22px;font-weight:700;color:'+c.couleur+';">'+nb+'</div>'
        +'<div style="font-size:10px;color:var(--t2);margin-top:2px;">'+c.nom+'</div></div>';}).join('')+'</div>';

  let html='';

  if(ccVue==='annuel'){
    // Tableau mois × casernes — clic sur un mois → nat-mois
    let rows='';
    MOIS_NOMS.forEach(function(nom,mi){
      const mStr=String(ccAnnee)+String(mi+1).padStart(2,'0');
      const nbTot=ccStatCount(ivs.filter(function(iv){return statsInterventionInPeriod(iv,mStr);}));
      const cols=cas.map(function(c){const nb=ccStatCount(ivs.filter(function(iv){return iv._casId===c.id&&statsInterventionInPeriod(iv,mStr);}));return '<td style="padding:6px 8px;text-align:center;">'+(nb||'—')+'</td>';}).join('');
      rows+='<tr style="border-bottom:1px solid #f5f5f5;cursor:pointer;" onclick="ccMois='+(mi+1)+';ccVue=\'nat-mois\';renderChefCorpsBody()">'
        +'<td style="padding:6px 10px;font-size:12px;font-weight:500;">'+nom+'</td>'+cols
        +'<td style="padding:6px 8px;text-align:center;font-weight:700;">'+(nbTot||'—')+'</td></tr>';
    });
    const ths=cas.map(function(c){return '<th style="padding:5px 8px;text-align:center;font-size:10px;"><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:'+c.couleur+';margin-right:3px;"></span>'+c.code+'</th>';}).join('');
    html='<p style="font-size:11px;color:var(--t2);margin:0 0 8px;">Cliquez sur un mois pour le d\u00e9tail par nature.</p>'
      +'<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">'
      +'<thead><tr style="background:#f5f5f5;"><th style="padding:6px 10px;text-align:left;">Mois</th>'+ths+'<th style="padding:6px 8px;text-align:center;">Total</th></tr></thead>'
      +'<tbody>'+rows+'</tbody>'
      +'<tfoot><tr style="background:var(--t);color:#fff;font-weight:700;"><td style="padding:6px 10px;">TOTAL</td>'
      +cas.map(function(c){return '<td style="padding:6px 8px;text-align:center;">'+ccStatCount(ivs.filter(function(iv){return iv._casId===c.id;}))+'</td>';}).join('')
      +'<td style="padding:6px 8px;text-align:center;">'+total+'</td></tr></tfoot></table></div>';

  } else if(ccVue==='nat-mois'){
    // Toutes les natures × mois (même les 0)
    const moisActifs=ccMois>0?[ccMois]:Array.from({length:12},function(_,i){return i+1;});
    const thMois=moisActifs.map(function(mi){return '<th style="padding:4px 5px;text-align:center;font-size:10px;min-width:28px;">'+MOIS_NOMS[mi-1].slice(0,3)+'</th>';}).join('');
    let rowsNM='';
    natures.forEach(function(n){
      let cols='';
      moisActifs.forEach(function(mi){
        const mStr=String(ccAnnee)+String(mi).padStart(2,'0');
        const nb=ccStatCount(ivs.filter(function(iv){return iv.n===n.l&&statsInterventionInPeriod(iv,mStr);}));
        cols+='<td style="padding:4px 5px;text-align:center;font-size:11px;'+(nb?'font-weight:700;background:#EAF3DE;':'')+'">'+(nb||'—')+'</td>';
      });
      const tot=ccStatCount(ivs.filter(function(iv){return iv.n===n.l;}));
      rowsNM+='<tr style="border-bottom:1px solid #f5f5f5;'+(tot===0?'opacity:.4;':'')+'">'
        +'<td style="padding:5px 8px;font-size:11px;">'+n.i+' '+(n.label||n.l)+'</td>'+cols
        +'<td style="padding:4px 6px;text-align:center;font-weight:700;background:#f9f9f9;">'+(tot||'—')+'</td></tr>';
    });
    html='<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">'
      +'<thead><tr style="background:#f5f5f5;"><th style="padding:5px 8px;text-align:left;min-width:150px;font-size:11px;">Nature</th>'+thMois+'<th style="padding:4px 6px;text-align:center;font-size:11px;background:#f0f0f0;">Tot.</th></tr></thead>'
      +'<tbody>'+rowsNM+'</tbody></table></div>';

  } else if(ccVue==='com-mois'){
    // Toutes les communes × mois (même les 0)
    const moisActifs=ccMois>0?[ccMois]:Array.from({length:12},function(_,i){return i+1;});
    const thMois=moisActifs.map(function(mi){return '<th style="padding:4px 5px;text-align:center;font-size:10px;min-width:28px;">'+MOIS_NOMS[mi-1].slice(0,3)+'</th>';}).join('');
    const allComs=statsCommunesIntervenuesEnPremier(ivs);
    let rowsCM='';
    allComs.forEach(function(com){
      let cols='';
      moisActifs.forEach(function(mi){
        const mStr=String(ccAnnee)+String(mi).padStart(2,'0');
        const nb=ccStatCount(ivs.filter(function(iv){return iv.com===com&&statsInterventionInPeriod(iv,mStr);}));
        cols+='<td style="padding:4px 5px;text-align:center;font-size:11px;'+(nb?'font-weight:700;background:#EAF3DE;':'')+'">'+(nb||'—')+'</td>';
      });
      const tot=ccStatCount(ivs.filter(function(iv){return iv.com===com;}));
      rowsCM+='<tr style="border-bottom:1px solid #f5f5f5;'+(tot===0?'opacity:.35;':'')+'">'
        +'<td style="padding:5px 8px;font-size:11px;">'+com+'</td>'+cols
        +'<td style="padding:4px 6px;text-align:center;font-weight:700;background:#f9f9f9;">'+(tot||'—')+'</td></tr>';
    });
    html='<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">'
      +'<thead><tr style="background:#f5f5f5;"><th style="padding:5px 8px;text-align:left;min-width:140px;font-size:11px;">Commune</th>'+thMois+'<th style="padding:4px 6px;text-align:center;font-size:11px;background:#f0f0f0;">Tot.</th></tr></thead>'
      +'<tbody>'+rowsCM+'</tbody></table></div>';

  } else if(ccVue==='nat-com'){
    // Communes en lignes, natures en colonnes
    const allComsCC=statsCommunesIntervenuesEnPremier(ivs);
    const thNatCC=natures.map(function(n){return '<th style="padding:3px 4px;text-align:center;font-size:9px;writing-mode:vertical-lr;transform:rotate(180deg);height:64px;max-width:20px;white-space:nowrap;">'+n.i+' '+(n.label||n.l)+'</th>';}).join('');
    let rowsCN='';
    allComsCC.forEach(function(com){
      const tot=ccStatCount(ivs.filter(function(iv){return iv.com===com;}));
      const cols=natures.map(function(n){
        const nb=ccStatCount(ivs.filter(function(iv){return iv.com===com&&iv.n===n.l;}));
        return '<td style="padding:3px 4px;text-align:center;font-size:11px;'+(nb?'font-weight:700;background:#EAF3DE;':'')+'">'+(nb||'—')+'</td>';
      }).join('');
      rowsCN+='<tr style="border-bottom:1px solid #f5f5f5;'+(tot===0?'opacity:.35;':'')+'">'
        +'<td style="padding:5px 8px;font-size:11px;white-space:nowrap;">'+com+'</td>'+cols
        +'<td style="padding:3px 6px;text-align:center;font-weight:700;background:#f9f9f9;">'+(tot||'—')+'</td></tr>';
    });
    html=rowsCN?'<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">'
      +'<thead><tr style="background:#f5f5f5;"><th style="padding:5px 8px;text-align:left;min-width:140px;font-size:11px;">Commune</th>'+thNatCC+'<th style="padding:3px 6px;text-align:center;font-size:11px;background:#f0f0f0;">Tot.</th></tr></thead>'
      +'<tbody>'+rowsCN+'</tbody></table></div>'
      :'<div style="padding:24px;text-align:center;color:var(--t2);">Aucune intervention pour cette période.</div>';
  }

  const wrapper='<div style="background:#fff;border-radius:12px;padding:12px;">'+(total===0&&ccVue!=='annuel'?'<div style="padding:24px;text-align:center;color:var(--t2);">Aucune intervention pour cette p\u00e9riode.</div>':html)+'</div>';
  body.innerHTML=cartes+wrapper;
}


// Gestion comptes spéciaux
function setChefCorpsAccount(login){
  if(!isSuperAdmin()){showToast('Seul le super-administrateur peut d\u00e9signer le chef de corps.','warn');return;}
  if(!login){showToast('Le chef de corps ne peut pas \u00eatre retir\u00e9 sans rempla\u00e7ant.','warn');renderSuperAdmin();return;}
  const selected=getChefCorpsCandidates().find(function(user){return user&&user.l===login;});
  if(!selected){showToast('Compte introuvable.','warn');renderSuperAdmin();return;}
  let account=getChefCorpsAccount();
  if(!account){account={};GLOBAL_ACCOUNTS.push(account);}
  const rightsCC=Array.isArray(account.rightsCC)?account.rightsCC.slice():["Interventions","Formation","Chef d'agrès","Historique complet"];
  ['l','p','prenom','nom','grade','fonction','fonction2','matricule','fonctionsFormateur'].forEach(function(key){
    if(selected[key]!==undefined)account[key]=Array.isArray(selected[key])?selected[key].slice():selected[key];
  });
  account.role='chef_corps';account.appRole='chef_corps';account.caserneId='EMAJ';
  account.homeCaserneId=selected._sourceCaserneId||selected.homeCaserneId||'EMAJ';
  account.homeCaserneNom=selected._sourceCaserneNom||selected.homeCaserneNom||'État-Major';
  account.rightsCC=rightsCC;account._assignmentProtectedV85=true;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);renderSuperAdmin();
  showToast('Chef de corps enregistr\u00e9 : '+fullName(account),'success');
}
function setCaserneAdmin(caserneId,login,enabled){
  if(GLOBAL_ROLE!=='superadmin'){showToast('Seul le super-administrateur peut d\u00e9signer les administrateurs de caserne.','warn');return;}
  const data=CASERNE_DATA[caserneId];
  if(!data||!Array.isArray(data.users))return;
  const selected=login&&data.users.find(function(user){return user&&user.l===login&&!user._isSA;});
  if(login&&!selected){showToast('Compte introuvable dans cette caserne.','warn');renderSuperAdmin();return;}
  const current=new Set(getCaserneAdmins(caserneId).map(function(admin){return admin.l;}));
  const shouldEnable=typeof enabled==='boolean'?enabled:!current.has(login);
  if(selected&&shouldEnable){delete selected._personnelLocalRolesReset;current.add(selected.l);}
  else if(login)current.delete(login);
  data.adminLogins=[...current];
  data.adminLogin=data.adminLogins[0]||'';
  data.users.forEach(function(user){
    user.rights=Array.isArray(user.rights)?user.rights:[];
    if(user._isSA){
      ["Prise d'appel","Interventions","Historique complet","Chef d'agrès","Tireur PILP","Administration"].forEach(function(right){if(!user.rights.includes(right))user.rights.push(right);});
    } else if(current.has(user.l)){if(!user.rights.includes('Administration'))user.rights.push('Administration');}
    else user.rights=user.rights.filter(function(right){return right!=='Administration';});
    user.caserneId=caserneId;user.appRole=deriveAccountRole(user);
    _agaiSyncLinkedAccount(user);
  });
  if(CURRENT_CASERNE_ID===caserneId)syncCaserneContext();
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);
  const globalView=document.getElementById('global-view');
  if(globalView&&globalView.style.display!=='none')renderSuperAdmin();else rAdm();
  showToast(selected&&shouldEnable?'Administrateur ajout\u00e9 : '+fullName(selected):'Administrateur retir\u00e9 : '+(selected?fullName(selected):login),'success');
}
function setCaserneRetroactiveInterventions(caserneId,enabled){
  if(!isSuperAdmin()){showToast('Seul le superadmin peut modifier cette autorisation.','warn');return;}
  const station=CASERNES.find(function(item){return item&&item.id===caserneId;});
  if(!station){showToast('Caserne introuvable.','warn');return;}
  if(station.retroactiveInterventionsEnabled===enabled)return;
  station.retroactiveInterventionsAudit=Array.isArray(station.retroactiveInterventionsAudit)?station.retroactiveInterventionsAudit:[];
  station.retroactiveInterventionsAudit.push({at:getH(N()),by:CU&&CU.l||'',enabled:enabled===true});
  station.retroactiveInterventionsEnabled=enabled===true;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);renderSuperAdmin();
  showToast('Saisie rétroactive '+(enabled?'autorisée':'désactivée')+' pour '+station.nom+'.','success');
}
function setResponsableFormation(caserneId,login){
  if(!isSuperAdmin()){showToast('Seul le super-administrateur peut d\u00e9finir le responsable formation.','warn');return;}
  const data=CASERNE_DATA[caserneId];
  if(!data||!Array.isArray(data.users))return;
  data.users.forEach(u=>{u.responsableFormation=false;u.appRole=deriveAccountRole(u);_agaiSyncLinkedAccount(u);});
  if(login){
    const selected=data.users.find(u=>u.l===login);
    if(!selected){showToast('Compte introuvable dans cette caserne.','warn');renderSuperAdmin();return;}
    selected.responsableFormation=true;
    selected.caserneId=caserneId;
    selected.rights=Array.isArray(selected.rights)?selected.rights:[];
    if(!selected.rights.includes('Formation'))selected.rights.push('Formation');
    selected.appRole=deriveAccountRole(selected);
    _agaiSyncLinkedAccount(selected);
  }
  if(CURRENT_CASERNE_ID===caserneId)syncCaserneContext();
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);renderSuperAdmin();
  showToast(login?'Responsable formation enregistr\u00e9 \u2713':'Responsable formation retir\u00e9','success');
}
function changeSACaserne(cid){
  const sa=getSuperAdminAccount();
  if(sa){sa.caserneId=cid;sa.appRole='superadmin';}
  if(isSuperAdmin()&&CU){
    CURRENT_CASERNE_ID=cid;
    initCaserneData(cid);
    syncCaserneContext();
    const c=CC();
    if(c){
      document.getElementById('t2u').textContent=CU.l+' — '+c.nom;
      document.getElementById('t2r').textContent='Super Admin · '+c.code;
    }
  }
  renderSuperAdmin();
  if(typeof _rcRefreshRealtimeScope==='function')_rcRefreshRealtimeScope();
}
// Superadmin accède directement à une caserne depuis la vue globale
function saAccederCaserne(cid){
  if(!isSuperAdmin())return;
  const c=CASERNES.find(x=>x.id===cid);
  if(!c)return;
  CURRENT_CASERNE_ID=cid;
  initCaserneData(cid);
  syncCaserneContext();
  // Mettre à jour la barre de titre avec la nouvelle caserne
  document.getElementById('t2u').textContent=CU.l+' — '+c.nom;
  document.getElementById('t2r').textContent='Super Admin · '+c.code;
  // Revenir à l'app et rafraîchir
  document.getElementById('global-view').style.display='none';
  if(typeof _rcRefreshRealtimeScope==='function')_rcRefreshRealtimeScope();
  const ap=document.getElementById('app');ap.style.display='flex';
  GRADES.forEach(g=>{['prof-grade-sel','nu-grade'].forEach(id=>{const el=document.getElementById(id);if(el&&![...el.options].find(o=>o.textContent===g)){const o=document.createElement('option');o.textContent=g;el.appendChild(o);}});});
  // Rafraîchir toutes les vues pour refléter la nouvelle caserne
  applyNavRights();
  rAccueil();rI();
  if(hasRight('Administration'))rAdm();
  rProfil();
  // Réinitialiser les sous-onglets actifs
  const stStd=document.getElementById('subtab-btn-std');
  const stPilp=document.getElementById('subtab-btn-pilp');
  if(stStd){stStd.classList.add('active');if(stPilp)stPilp.classList.remove('active');}
  document.getElementById('subtab-std').style.display='';
  document.getElementById('subtab-pilp').style.display='none';
  document.getElementById('subtab-hist').style.display='none';
  // Aller à l'accueil
  document.querySelectorAll('.sec').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nb').forEach(b=>b.classList.remove('active'));
  document.getElementById('tab-home').classList.add('active');
  const navHome=document.getElementById('nav-home');
  if(navHome)navHome.classList.add('active');
  // Afficher le bonjour avec le prénom
  const elBonj=document.getElementById('acc-bonjour');
  if(elBonj&&CU){const hh=new Date().getHours();const salut=hh>=18?'Bonsoir':hh>=12?'Bon apr\u00e8s-midi':'Bonjour';elBonj.textContent=salut+', '+(CU.prenom||CU.l)+'\u00a0!';}
}
// Superadmin accède à l'espace chef de corps
function saAccederChefCorps(){
  if(!isSuperAdmin())return;
  renderChefCorps();
  document.getElementById('gv-title').textContent='Chef de Corps — Tableau de bord';
  document.getElementById('gv-role').textContent='Statistiques consolidées (vue superadmin)';
  const gvNav=document.getElementById('gv-nav-extra');
  if(gvNav){
    const rc2=CC()?'<button onclick="retourCaserne()" style="background:rgba(255,255,255,.15);border:none;color:#fff;padding:6px 14px;border-radius:8px;cursor:pointer;font-size:12px;">← '+CC().nom+'</button>':'';
    gvNav.innerHTML=rc2+'<button onclick="showGlobalView(\'superadmin\')" style="background:rgba(255,255,255,.25);border:none;color:#fff;padding:6px 14px;border-radius:8px;cursor:pointer;font-size:12px;font-weight:600;">&#x1F310; Vue globale</button>';
  }
}

// Superadmin accède directement à l'espace de saisie État-Major
function saAccederEtatMajor(){
  if(!isSuperAdmin())return;
  ccAccederEspaceSaisie();
  const backBtn=document.getElementById('cc-back-dash');
  if(backBtn){backBtn.innerHTML='🌐 Gestion globale';backBtn.onclick=saRetourEtatMajor;}
}
function saRetourEtatMajor(){
  if(!isSuperAdmin())return;
  CURRENT_CASERNE_ID=null;
  const backBtn=document.getElementById('cc-back-dash');
  if(backBtn)backBtn.classList.add('hidden');
  showGlobalView('superadmin');
}

// ── Chef de corps : accès à son espace de saisie (caserne État-Major) ──
function ccAccederEspaceSaisie(){
  if(GLOBAL_ROLE!=='chef_corps'&&!isSuperAdmin())return;
  const superAdminWorkspace=isSuperAdmin();
  CURRENT_CASERNE_ID='EMAJ';
  initCaserneData('EMAJ');
  // Donner au chef de corps les droits de saisie dans cet espace
  if(CU&&!superAdminWorkspace){
    const acc=GLOBAL_ACCOUNTS.find(function(a){return a.role==='chef_corps';});
    CU.rights=(acc&&Array.isArray(acc.rightsCC))?acc.rightsCC.slice():["Interventions","Formation","Chef d'agrès","Historique complet"];
    if(!CU.rights.includes('Administration'))CU.rights.push('Administration');
  }
  syncCaserneContext();
  if(typeof loadEtatMajorRoleRoster==='function')loadEtatMajorRoleRoster();
  const c=CASERNES.find(x=>x.id==='EMAJ');
  const t2u=document.getElementById('t2u'),t2r=document.getElementById('t2r');
  if(t2u)t2u.textContent=(CU?CU.l:'')+' — '+(c?c.nom:'État-Major');
  if(t2r)t2r.textContent=(superAdminWorkspace?'Super Administrateur':'Chef de Corps')+' · '+(c?c.nom:'État-Major');
  // Basculer de la vue globale vers l'app
  document.getElementById('global-view').style.display='none';
  if(typeof _rcRefreshRealtimeScope==='function')_rcRefreshRealtimeScope();
  const ap=document.getElementById('app');ap.style.display='flex';
  GRADES.forEach(g=>{['prof-grade-sel','nu-grade'].forEach(id=>{const el=document.getElementById(id);if(el&&![...el.options].find(o=>o.textContent===g)){const o=document.createElement('option');o.textContent=g;el.appendChild(o);}});});
  applyNavRights();
  // Afficher le bouton de retour au tableau de bord dans la barre de l'app
  let backBtn=document.getElementById('cc-back-dash');
  if(!backBtn){
    const nav=document.getElementById('nav-global');
    if(nav&&nav.parentNode){
      backBtn=document.createElement('button');
      backBtn.id='cc-back-dash';
      backBtn.className='nb';
      backBtn.style.cssText='background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3);color:#fff;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:600;cursor:pointer;';
      backBtn.innerHTML='📊 Tableau de bord';
      backBtn.onclick=ccRetourTableauBord;
      nav.parentNode.insertBefore(backBtn,nav);
    }
  }
  if(backBtn)backBtn.classList.remove('hidden');
  rAccueil();rI();
  rProfil();
  const stStd=document.getElementById('subtab-btn-std');
  const stPilp=document.getElementById('subtab-btn-pilp');
  if(stStd){stStd.classList.add('active');if(stPilp)stPilp.classList.remove('active');}
  const ssStd=document.getElementById('subtab-std');if(ssStd)ssStd.style.display='';
  const ssPilp=document.getElementById('subtab-pilp');if(ssPilp)ssPilp.style.display='none';
  const ssHist=document.getElementById('subtab-hist');if(ssHist)ssHist.style.display='none';
  document.querySelectorAll('.sec').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nb').forEach(b=>b.classList.remove('active'));
  const th=document.getElementById('tab-home');if(th)th.classList.add('active');
  const navHome=document.getElementById('nav-home');if(navHome)navHome.classList.add('active');
  const elBonj=document.getElementById('acc-bonjour');
  if(elBonj&&CU){const hh=new Date().getHours();const salut=hh>=18?'Bonsoir':hh>=12?'Bon apr\u00e8s-midi':'Bonjour';elBonj.textContent=salut+', '+(CU.prenom||CU.l)+'\u00a0!';}
}

// ── Chef de corps : retour à son tableau de bord ──
function ccRetourTableauBord(){
  CURRENT_CASERNE_ID=null;
  if(CU&&GLOBAL_ROLE==='chef_corps')CU.rights=[];
  const backBtn=document.getElementById('cc-back-dash');
  if(backBtn)backBtn.classList.add('hidden');
  showGlobalView(GLOBAL_ROLE==='superadmin'?'superadmin':'chef_corps');
}

// Le compte global et la fiche Lapugnoy ne se modifient pas par saveData :
// la synchronisation protège ces lignes. Cette édition ciblée est confirmée
// par le serveur avant que l'interface affiche le succès.
let EMAJ_SPECIAL_PROFILE_EDIT=null;
function agaiEtatMajorProfileRoleLabel(role){
  return role==='chef_corps'?'Chef de corps':'Responsable formation';
}
function agaiEtatMajorProfileTrainerRows(profile,editable){
  const selected=Array.isArray(profile.fonctionsFormateur)?profile.fonctionsFormateur:[];
  return [
    ['Sport',FONCTIONS_FORMATEUR_SPORT],
    ['Formation',FONCTIONS_FORMATEUR_FORM],
    ['Secours à la personne',FONCTIONS_FORMATEUR_SAP]
  ].map(function(group){
    return '<div style="margin:8px 0;"><strong>'+escHtml(group[0])+'</strong><div style="display:flex;flex-wrap:wrap;gap:7px;margin-top:4px;">'
      +group[1].map(function(role){return '<label style="font-size:12px;white-space:nowrap;">'
        +'<input type="checkbox" class="cc-ff" value="'+escHtml(role)+'"'
        +(selected.includes(role)?' checked':'')+(editable?'':' disabled')+'> '+escHtml(role)+'</label>';}).join('')
      +'</div></div>';
  }).join('');
}
function agaiShowEtatMajorProfile(profile,editable){
  const name=[profile.prenom,profile.nom].filter(Boolean).join(' ');
  document.getElementById('mt').textContent=editable?'Modifier les fonctions':'Mes informations';
  document.getElementById('mi').textContent=agaiEtatMajorProfileRoleLabel(profile.role)+' · '+name;
  const options=["Chef d'agrès tout engin","Chef d'agrès 1 équipe","Chef d'équipe","Équipier"];
  const secondary=editable?'<select class="fi" id="cc-fonction2"><option value="">— Aucune —</option>'
    +options.map(function(option){return '<option'+(option===profile.fonction2?' selected':'')+'>'+escHtml(option)+'</option>';}).join('')+'</select>'
    :'<div class="fi">'+escHtml(profile.fonction2||'—')+'</div>';
  document.getElementById('mb').innerHTML='<div><div class="fg"><div class="fgl">Grade</div><div class="fi">'+escHtml(profile.grade||'—')+'</div></div>'
    +'<div class="fg"><div class="fgl">Identifiant</div><div class="fi">'+escHtml(profile.login||'—')+'</div></div>'
    +'<div class="fg"><div class="fgl">Matricule</div><div class="fi">'+escHtml(profile.matricule||'—')+'</div></div>'
    +'<div class="fg"><div class="fgl">Fonction principale</div><div class="fi">'+agaiEtatMajorProfileRoleLabel(profile.role)+'</div></div>'
    +'<div class="fg"><div class="fgl">Fonction secondaire</div>'+secondary+'</div>'
    +'<div class="fg"><div class="fgl">Rôles de formateur</div>'+agaiEtatMajorProfileTrainerRows(profile,editable)+'</div>'
    +(editable?'<div style="font-size:11px;color:var(--t2);margin:8px 0;">Le rattachement opérationnel et la fonction principale restent inchangés.</div>'
      +'<div class="brow"><button class="btn pr sm" id="cc-profile-save" onclick="ccSaveMesInfos()">Enregistrer</button><button class="btn sm" onclick="cM()">Annuler</button></div>'
      :'<div class="brow"><button class="btn sm" onclick="cM()">Fermer</button></div>')+'</div>';
  document.getElementById('mo').style.display='flex';
}
async function ccEditMesInfos(){
  const chief=GLOBAL_ACCOUNTS.find(function(account){return account.role==='chef_corps'&&(isSuperAdmin()||CU&&account.l===CU.l);});
  if(!chief)return;
  if(!isSuperAdmin()){
    if(GLOBAL_ROLE!=='chef_corps'||!CU||CU.l!==chief.l)return;
    const login=CU.l;
    if(!await agaiPinAuthorize('profile',true)||!CU||CU.l!==login)return;
    try{
      const profile=await etatMajorReadRpc('agai_emaj_profile_get',{p_login:login});
      if(CU&&CU.l===login)agaiShowEtatMajorProfile(profile,false);
    }catch(_error){showToast('Informations indisponibles. Vérifiez la connexion.','warn');}
    return;
  }
  await agaiOpenEtatMajorProfileEditor(chief.l);
}
async function saEditEtatMajorTrainingLead(){
  if(!isSuperAdmin())return;
  const lead=etatMajorTrainingLead();
  if(lead&&lead.user)await agaiOpenEtatMajorProfileEditor(lead.user.l);
}
async function agaiOpenEtatMajorProfileEditor(login){
  if(!isSuperAdmin())return;
  try{
    const profile=await etatMajorReadRpc('agai_emaj_profile_get',{p_login:login});
    if(!isSuperAdmin()||!CU)return;
    EMAJ_SPECIAL_PROFILE_EDIT=profile;
    agaiShowEtatMajorProfile(profile,true);
  }catch(_error){showToast('Fiche État-Major indisponible. Aucune modification effectuée.','warn');}
}
async function ccSaveMesInfos(){
  const original=EMAJ_SPECIAL_PROFILE_EDIT;
  if(!isSuperAdmin()||!original)return;
  const button=document.getElementById('cc-profile-save');
  if(button)button.disabled=true;
  try{
    const updated=await etatMajorReadRpc('agai_emaj_profile_update',{
      p_login:original.login,
      p_fonction2:document.getElementById('cc-fonction2')?.value||'',
      p_fonctions_formateur:[...document.querySelectorAll('.cc-ff:checked')].map(function(item){return item.value;}),
      p_expected_fonction2:original.fonction2||'',
      p_expected_fonctions_formateur:original.fonctionsFormateur||[]
    });
    if(!CU)return;
    if(updated.role==='chef_corps'){
      const account=GLOBAL_ACCOUNTS.find(function(item){return item.l===updated.login&&item.role==='chef_corps';});
      if(account){account.fonction2=updated.fonction2;account.fonctionsFormateur=updated.fonctionsFormateur;}
    }else if(updated.role==='responsable_formation'){
      const roster=Array.isArray(EMAJ_ROLE_ROSTER)?EMAJ_ROLE_ROSTER:[];
      const found=roster.find(function(item){return item.login===updated.login;});
      if(found){found.fonction2=updated.fonction2;found.fonctions=updated.fonctionsFormateur;}
      else roster.push({login:updated.login,role:'responsable_formation',firstName:updated.prenom,
        lastName:updated.nom,fonction2:updated.fonction2,fonctions:updated.fonctionsFormateur});
      EMAJ_ROLE_ROSTER=roster;
    }
    EMAJ_SPECIAL_PROFILE_EDIT=null;
    cM();
    if(CURRENT_CASERNE_ID==='EMAJ')syncCaserneContext();
    if(CURRENT_CASERNE_ID==='EMAJ')rAdm();
    else if(document.getElementById('global-view')?.style.display!=='none')renderSuperAdmin();
    if(typeof _rcRequestRealtimePull==='function')_rcRequestRealtimePull(100);
    showToast('Fonctions confirmées par le serveur.','success');
  }catch(_error){
    showToast('Enregistrement refusé ou fiche modifiée ailleurs. Rouvrez la fiche avant de réessayer.','warn');
  }finally{if(button)button.disabled=false;}
}

function editCompteSpecial(role){
  if(!isSuperAdmin()){showToast('Modification r\u00e9serv\u00e9e au super-administrateur.','warn');return;}
  const acc=GLOBAL_ACCOUNTS.find(a=>a.role===role);
  if(!acc)return;
  const label=role==='superadmin'?'Super Administrateur':'Chef de Corps';
  document.getElementById('mt').textContent='Modifier — '+label;
  document.getElementById('mi').textContent='';
  // Section droits, uniquement pour le chef de corps
  const curRights=acc.rightsCC||["Interventions","Formation","Chef d'agrès","Historique complet"];
  const rightsSection=(role==='chef_corps')?`
    <div class="fg"><div class="fgl">Fonctions dans l'espace de saisie</div>
      <div style="background:#F8F9FA;border:1px solid var(--brd);border-radius:8px;padding:8px;">
        ${ALL_RIGHTS.map(r=>`<label style="display:flex;align-items:center;gap:8px;margin:4px 0;font-size:13px;cursor:pointer;"><input type="checkbox" class="ec-cc-right" value="${r.replace(/"/g,'&quot;')}"${curRights.includes(r)?' checked':''}/> ${r}</label>`).join('')}
      </div>
      <div style="font-size:10px;color:var(--t2);margin-top:4px;">Détermine ce que le chef de corps peut faire dans son espace de saisie (État-Major).</div>
    </div>`:'';
  document.getElementById('mb').innerHTML=`<div>
    <div class="fg"><div class="fgl">Prénom</div><input class="fi" type="text" id="ec-prenom" value="${acc.prenom}" oninput="prevEcLogin()"/></div>
    <div class="fg"><div class="fgl">Nom</div><input class="fi" type="text" id="ec-nom" value="${acc.nom}" oninput="prevEcLogin()"/></div>
    <div class="fg"><div class="fgl">Grade</div><select class="fi" id="ec-grade">${GRADES.map(g=>`<option${g===acc.grade?' selected':''}>${g}</option>`).join('')}</select></div>
    <div class="fg"><div class="fgl">Date de mise en place du nouveau grade</div><input class="fi" type="date" id="ec-grade-effective"/><div style="font-size:10px;color:var(--t2);margin-top:3px;">Obligatoire si le grade est modifié.</div></div>
    <div class="fg"><div class="fgl">Identifiant (auto)</div><input class="fi" type="text" id="ec-login" value="${acc.l}" style="font-family:monospace;font-size:12px;"/></div>
    ${acc.l===CU.l?'<div class="fg"><div class="fgl">Mot de passe actuel (si changement)</div><input class="fi" type="password" id="ec-current-mdp" autocomplete="current-password"/></div>':''}
    ${acc.l===CU.l?'<div class="fg"><div class="fgl">Nouveau mot de passe</div><input class="fi" type="password" id="ec-mdp" placeholder="Laisser vide pour ne pas changer"/></div>':'<div class="fg"><button type="button" class="btn sm" onclick="agaiAdminResetPassword('+escHtml(JSON.stringify(acc.l))+')">Générer un mot de passe provisoire (24 h)</button></div>'}
    ${rightsSection}
    <div id="ec-err" style="font-size:12px;color:#E24B4A;display:none;margin-bottom:8px;"></div>
    <div class="brow">
      <button class="btn pr sm" onclick="saveCompteSpecial('${role}')">&#x1F4BE; Enregistrer</button>
      <button class="btn sm" onclick="cM()">Annuler</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
function prevEcLogin(){
  const p=nm(document.getElementById('ec-prenom')?.value.trim()||'');
  const n=nm(document.getElementById('ec-nom')?.value.trim()||'');
  const el=document.getElementById('ec-login');
  if(p&&n&&el)el.value=n+'.'+p;
}
async function saveCompteSpecial(role){
  if(!isSuperAdmin()){showToast('Modification r\u00e9serv\u00e9e au super-administrateur.','warn');return;}
  const acc=GLOBAL_ACCOUNTS.find(a=>a.role===role);
  if(!acc)return;
  const prenom=document.getElementById('ec-prenom').value.trim();
  const nom=document.getElementById('ec-nom').value.trim();
  const grade=document.getElementById('ec-grade').value;
  const gradeEffective=document.getElementById('ec-grade-effective').value;
  const login=document.getElementById('ec-login').value.trim().toLowerCase();
  const mdp=document.getElementById('ec-mdp')?.value||'';
  const err=document.getElementById('ec-err');
  if(!prenom||!nom||!login){err.style.display='block';err.textContent='Champs obligatoires.';return;}
  const gradeChanged=grade!==String(acc.grade||'');
  if(gradeChanged&&!gradeEffective){err.style.display='block';err.textContent='La date de mise en place est obligatoire pour modifier le grade.';return;}
  const pwdErr=mdp?passwordPolicyError(mdp):'';
  if(pwdErr){err.style.display='block';err.textContent=pwdErr;return;}
  const oldLogin=acc.l;
  if(mdp&&acc.l===CU.l){
    if(!document.getElementById('ec-current-mdp')?.value){err.style.display='block';err.textContent='Mot de passe actuel requis.';return;}
    if(!await agaiPinAuthorize('profile'))return;
  }
  if(mdp&&(acc.l!==CU.l||!await _agaiLinkedPasswordChange('change_password',acc.l,mdp,document.getElementById('ec-current-mdp')?.value||''))){err.style.display='block';err.textContent='Le mot de passe n’a pas pu être sécurisé sur le serveur.';return;}
  if(gradeChanged)recordPersonnelGradeChange(acc,grade,gradeEffective,CU&&CU.l);
  acc.prenom=prenom;acc.nom=nom;acc.l=login;
  if(mdp){acc.p=await hashPassword(mdp);} // P1
  // Droits du chef de corps (définis par le superadmin)
  if(role==='chef_corps'){
    const checked=[...document.querySelectorAll('.ec-cc-right:checked')].map(function(c){return c.value;});
    acc.rightsCC=checked;
  }
  if(CU&&(CU.l===oldLogin||CU.l===login)){CU.prenom=prenom;CU.nom=nom;CU.l=login;CU.grade=acc.grade;CU.gradeHistory=JSON.parse(JSON.stringify(normalizePersonnelGradeHistory(acc)));CU._gradeHistoryUpdatedAt=Number(acc._gradeHistoryUpdatedAt||0);
    const t2u=document.getElementById('t2u');
    if(t2u)t2u.textContent=login+(CC()?' \u2014 '+CC().nom:'');
  }
  saveData();cM();renderSuperAdmin();
}
function editAdminCaserne(cid,adminLogin){
  const d=CASERNE_DATA[cid]||{users:[]};
  const admin=(adminLogin&&d.users.find(function(user){return user&&user.l===adminLogin&&!user._isSA;}))||getCaserneAdmin(cid);
  const cas=CASERNES.find(c=>c.id===cid);
  if(!admin||!cas)return;
  document.getElementById('mt').textContent='Admin — '+cas.nom;
  document.getElementById('mi').textContent=cid;
  document.getElementById('mb').innerHTML=`<div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="fg"><div class="fgl">Prénom</div><input class="fi" type="text" id="adm-prenom" value="${admin.prenom||''}"/></div>
      <div class="fg"><div class="fgl">Nom</div><input class="fi" type="text" id="adm-nom" value="${admin.nom||''}"/></div>
    </div>
    <div class="fg"><div class="fgl">Grade</div>
      <select class="fi" id="adm-grade">${GRADES.map(g=>`<option${g===admin.grade?' selected':''}>${g}</option>`).join('')}</select>
    </div>
    <div class="fg"><div class="fgl">Date de mise en place du nouveau grade</div><input class="fi" type="date" id="adm-grade-effective"/><div style="font-size:10px;color:var(--t2);margin-top:3px;">Obligatoire si le grade est modifié.</div></div>
    <div class="fg"><div class="fgl">Identifiant (généré auto)</div>
      <input class="fi" type="text" id="adm-login" value="${admin.l}" style="font-family:monospace;font-size:12px;"/>
    </div>
    <div class="fg"><button type="button" class="btn sm" onclick="agaiAdminResetPassword(${escHtml(JSON.stringify(admin.l))})">Générer un mot de passe provisoire (24 h)</button></div>
    <div class="fg"><div class="fgl">Couleur de l'UT</div>
      <div style="display:flex;align-items:center;gap:8px;">
        <input type="color" id="adm-couleur" value="${cas.couleur}" style="width:40px;height:32px;border:1px solid var(--brd);border-radius:6px;cursor:pointer;"/>
        <span style="font-size:11px;color:var(--t2);">Couleur affichée dans l'application pour tous les agents de ${cas.nom}</span>
      </div>
    </div>
    <div id="adm-err" style="font-size:12px;color:#E24B4A;display:none;margin-bottom:8px;"></div>
    <div class="brow">
      <button class="btn pr sm" onclick="saveAdminCaserne('${cid}','${admin.l}')">&#x1F4BE; Enregistrer</button>
      <button class="btn sm" onclick="cM()">Annuler</button>
    </div>
  </div>`;
  // Régénérer login si prenom/nom change
  document.getElementById('adm-prenom').oninput=document.getElementById('adm-nom').oninput=function(){
    const p=nm(document.getElementById('adm-prenom').value.trim());
    const n=nm(document.getElementById('adm-nom').value.trim());
    if(p&&n)document.getElementById('adm-login').value=n+'.'+p;
  };
  document.getElementById('mo').style.display='flex';
}
function renameEquipeLoginAlias(eq,oldLogin,login){
  if(!eq||!oldLogin||!login||oldLogin===login)return;
  const members=Array.isArray(eq.membres)?eq.membres:[];
  const aliases=eq.loginAliases&&typeof eq.loginAliases==='object'&&!Array.isArray(eq.loginAliases)
    ?Object.assign({},eq.loginAliases):{};
  Object.keys(aliases).forEach(function(source){if(aliases[source]===oldLogin)aliases[source]=login;});
  if(eq.resp===oldLogin||members.includes(oldLogin)
    ||Array.isArray(eq.compositionHistory)&&eq.compositionHistory.some(function(entry){
      return entry.resp===oldLogin||(entry.membres||[]).includes(oldLogin);
    })){
    aliases[oldLogin]=login;eq.loginAliases=aliases;
  }
  if(eq.resp===oldLogin)eq.resp=login;
  eq.membres=members.map(member=>member===oldLogin?login:member);
}
async function saveAdminCaserne(cid,adminLogin){
  const d=CASERNE_DATA[cid]||{users:[]};
  const admin=(adminLogin&&d.users.find(function(user){return user&&user.l===adminLogin&&!user._isSA;}))||getCaserneAdmin(cid);
  const cas=CASERNES.find(c=>c.id===cid);
  if(!admin||!cas)return;
  const prenom=document.getElementById('adm-prenom').value.trim();
  const nom=document.getElementById('adm-nom').value.trim();
  const grade=document.getElementById('adm-grade').value;
  const gradeEffective=document.getElementById('adm-grade-effective').value;
  const login=document.getElementById('adm-login').value.trim().toLowerCase();
  const couleur=document.getElementById('adm-couleur').value;
  const err=document.getElementById('adm-err');
  if(!prenom||!nom||!login){err.style.display='block';err.textContent='Prénom, nom et identifiant sont obligatoires.';return;}
  const gradeChanged=grade!==String(admin.grade||'');
  if(gradeChanged&&!gradeEffective){err.style.display='block';err.textContent='La date de mise en place est obligatoire pour modifier le grade.';return;}
  const oldLogin=admin.l;
  if(gradeChanged)recordPersonnelGradeChange(admin,grade,gradeEffective,CU&&CU.l);
  admin.prenom=prenom;admin.nom=nom;admin.l=login;
  const adminLogins=getCaserneAdmins(cid).map(function(item){return item.l===oldLogin?login:item.l;});
  d.adminLogins=[...new Set(adminLogins)];
  d.adminLogin=d.adminLogins[0]||'';
  cas.couleur=couleur;
  if(oldLogin!==login){
    CASERNE_DATA[cid].equipes?.forEach(eq=>renameEquipeLoginAlias(eq,oldLogin,login));
  }
  saveData();cM();renderSuperAdmin();
}
// ── Référentiel Communes + Natures ──
function showReferentiel(initialTab){
  const body=document.getElementById('gv-body');
  const today=new Date();
  const localToday=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
  body.innerHTML=`
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
      <button class="btn sm" onclick="renderSuperAdmin()">← Retour</button>
      <h2 style="font-size:16px;font-weight:700;">&#x1F4CB; Référentiel</h2>
      <div style="display:flex;gap:6px;margin-left:auto;flex-wrap:wrap;">
        <button id="ref-btn-communes" class="btn pr" onclick="showRefTab('communes',this)">&#x1F5FA;️ Communes</button>
        <button id="ref-btn-natures" class="btn" onclick="showRefTab('natures',this)">&#x1F3F7;️ Natures</button>
        <button id="ref-btn-activites" class="btn" onclick="showRefTab('activites',this)">📋 Activités de service</button>
        <button id="ref-btn-rapports" class="btn" onclick="showRefTab('rapports',this)">📄 Rapports</button>
        <button id="ref-btn-taux" class="btn" onclick="showRefTab('taux',this)">📊 Taux</button>
        <button id="ref-btn-historique" class="btn" onclick="showRefTab('historique',this)">🕘 Historique</button>
      </div>
    </div>
    <div style="background:#fff;border:1px solid var(--brd);border-radius:10px;padding:10px 12px;margin-bottom:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;">
      <label for="ref-effective-date" style="font-weight:700;">Date de mise en place des changements</label>
      <input id="ref-effective-date" class="fi" type="date" value="${localToday}" min="${localToday}" style="width:170px;"/>
      <span style="color:var(--t2);">Une date future programme le changement ; les valeurs actuelles restent actives jusque-là.</span>
    </div>
    <div id="ref-body"></div>`;
  const tab=initialTab||'communes';
  showRefTab(tab,document.getElementById('ref-btn-'+tab));
}
function showRefTab(tab,btn){
  document.querySelectorAll('[id^="ref-btn-"]').forEach(b=>{b.className='btn';});
  btn.className='btn pr';
  if(tab==='communes')renderRefCommunes();
  else if(tab==='natures')renderRefNatures();
  else if(tab==='activites')renderRefActivites();
  else if(tab==='rapports')renderRefRapports();
  else if(tab==='taux')renderRefTaux();
  else if(tab==='historique')renderRefHistorique();
}
function refArray(kind){return ({COM:COM,NAT:NAT,ACT_TYPES:ACT_TYPES,REPORT_TYPES:REPORT_TYPES})[kind];}
function refRenderKind(kind){
  if(kind==='COM')renderRefCommunes();
  else if(kind==='NAT')renderRefNatures();
  else if(kind==='ACT_TYPES')renderRefActivites();
  else if(kind==='REPORT_TYPES')renderRefRapports();
}
async function submitReferenceChange(kind,before,after){
  if(!isSuperAdmin())return false;
  if(before&&after&&JSON.stringify(before)===JSON.stringify(after))return true;
  const dateInput=document.getElementById('ref-effective-date');
  const effectiveDate=dateInput&&dateInput.value;
  if(!effectiveDate){showToast('Choisissez une date de mise en place.','error');return false;}
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token){showToast('Connexion superadmin requise.','error');return false;}
  try{
    const response=await _agaiAuthFetchWithTimeout(SB_URL.replace(/\/$/,'')+'/rest/v1/rpc/agai_schedule_reference_change',{
      method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({p_kind:kind,p_before:before,p_after:after,p_effective_date:effectiveDate})
    },15000);
    if(!response.ok){
      const detail=await response.text().catch(function(){return '';});
      if(/AGAI_REFERENCE_CONFLICT/.test(detail))throw new Error('Le référentiel a changé depuis votre affichage. Vérifiez la liste avant de réessayer.');
      if(/AGAI_REFERENCE_DUPLICATE/.test(detail))throw new Error('Cette entrée existe déjà dans le référentiel.');
      throw new Error('Changement non enregistré sur le serveur ('+response.status+').');
    }
    const result=await response.json();
    if(!result||!result.id)throw new Error('Confirmation serveur incomplète.');
    if(result.status==='applied'){
      const current=refArray(kind);
      if(!Array.isArray(result.values))throw new Error('Liste mise à jour, mais réponse serveur incomplète : actualisez le référentiel.');
      current.length=0;result.values.forEach(function(item){current.push(item);});
      if(typeof _writeLocalCache==='function')_writeLocalCache(_buildDataObject());
      refRenderKind(kind);
      showToast('Changement appliqué et historisé.','success');
    }else{
      refRenderKind(kind);
      showToast('Changement programmé pour le '+new Date(effectiveDate+'T12:00:00').toLocaleDateString('fr-FR')+'.','success');
    }
    return true;
  }catch(error){showToast(error&&error.message||'Enregistrement impossible.','error');return false;}
}
async function renderRefHistorique(){
  const body=document.getElementById('ref-body');
  body.innerHTML='<div style="background:#fff;border-radius:12px;padding:16px;">Chargement de l’historique…</div>';
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token){body.textContent='Connexion superadmin requise pour consulter l’historique.';return;}
  try{
    const url=SB_URL.replace(/\/$/,'')+'/rest/v1/agai_reference_changes?select=id,kind,before_value,after_value,effective_date,requested_at,requested_by,applied_at,status,error_code&order=requested_at.desc,id.desc&limit=200';
    const response=await _agaiAuthFetchWithTimeout(url,{headers:{apikey:SB_KEY,Authorization:'Bearer '+token}},15000);
    if(!response.ok)throw new Error('Historique indisponible ('+response.status+').');
    const rows=await response.json();
    const kindNames={COM:'Commune',NAT:'Nature',ACT_TYPES:'Activité',REPORT_TYPES:'Rapport'};
    const label=function(value,kind){return value&&String(value[kind==='COM'?'nom':kind==='REPORT_TYPES'?'l':'l']||'')||'—';};
    body.innerHTML='<div style="background:#fff;border-radius:12px;padding:16px;">'
      +'<div style="font-weight:700;margin-bottom:8px;">Historique des référentiels</div>'
      +'<div style="font-size:12px;color:var(--t2);margin-bottom:12px;">Date d’effet, auteur et anciennes valeurs conservés sur le serveur. Les données antérieures à cet historique n’ont pas de date d’origine vérifiable.</div>'
      +(rows.length?rows.map(function(row){
        const action=!row.before_value?'Ajout':!row.after_value?'Suppression':'Modification';
        const before=label(row.before_value,row.kind),after=label(row.after_value,row.kind);
        const state={planned:'Programmé',applied:'Appliqué',conflict:'À vérifier',cancelled:'Annulé'}[row.status]||row.status;
        const detail=row.before_value&&row.after_value&&JSON.stringify(row.before_value)!==JSON.stringify(row.after_value)
          ?'<div style="color:var(--t2);font-size:11px;overflow-wrap:anywhere;">Avant : '+escHtml(JSON.stringify(row.before_value))+'<br>Après : '+escHtml(JSON.stringify(row.after_value))+'</div>':'';
        return '<div style="border-top:1px solid var(--brd);padding:10px 0;font-size:12px;">'
          +'<strong>'+escHtml(kindNames[row.kind]||row.kind)+' — '+escHtml(action)+'</strong> · '+escHtml(before)
          +(row.before_value&&row.after_value?' → '+escHtml(after):!row.before_value?' → '+escHtml(after):'')
          +'<div style="margin-top:4px;">Effet : '+escHtml(new Date(row.effective_date+'T12:00:00').toLocaleDateString('fr-FR'))
          +' · '+escHtml(state)+' · demandé par '+escHtml(row.requested_by||'—')
          +' le '+escHtml(new Date(row.requested_at).toLocaleString('fr-FR'))+'</div>'
          +detail+(row.status==='planned'?'<button class="btn sm" style="margin-top:6px;" onclick="cancelReferenceChange('+Number(row.id)+')">Annuler la programmation</button>':'')
          +'</div>';
      }).join(''):'<p style="font-size:12px;color:var(--t2);">Aucun changement enregistré depuis l’activation de l’historique.</p>')
      +'</div>';
  }catch(error){body.textContent=error&&error.message||'Historique indisponible.';}
}
async function cancelReferenceChange(id){
  if(!isSuperAdmin())return;
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!token)return;
  const response=await _agaiAuthFetchWithTimeout(SB_URL.replace(/\/$/,'')+'/rest/v1/rpc/agai_cancel_reference_change',{
    method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({p_id:id})
  },15000).catch(function(){return null;});
  if(!response||!response.ok||await response.json()!==true){showToast('Annulation non confirmée par le serveur.','error');return;}
  renderRefHistorique();showToast('Changement programmé annulé.','success');
}
function renderRefCommunes(){
  const coms=COM.map(c=>typeof c==='string'?{nom:c,secteur:''}:c);
  const secs=['Tous',...new Set(coms.map(c=>c.secteur).filter(Boolean))].sort((a,b)=>a==='Tous'?-1:a.localeCompare(b,'fr'));
  const fs=window._rfcf||'Tous';
  const vis=fs==='Tous'?coms:coms.filter(c=>c.secteur===fs);
  function secSel(ri,cur){return '<select style="width:100%;padding:3px 7px;border:1px solid var(--brd);border-radius:5px;font-size:12px;" onchange="updateComSecteur('+ri+',this.value)"><option value="">— Secteur —</option>'+sortedCasernesForDisplay(CASERNES).map(c=>{const v='UT '+c.nom.replace('UT ','');return '<option value="'+v+'"'+(v===cur?' selected':'')+'>'+c.nom+'</option>';}).join('')+'</select>';}
  const rows=vis.map(c=>{const ri=coms.indexOf(c);return `<tr style="border-bottom:1px solid #f0f0f0;">
    <td style="padding:5px 8px;"><input type="text" value="${c.nom.replace(/"/g,'&quot;')}" style="width:100%;padding:3px 7px;border:1px solid var(--brd);border-radius:5px;font-size:12px;font-weight:500;" onchange="updateComNom(${ri},this.value)"/></td>
    <td style="padding:5px 8px;">${secSel(ri,c.secteur||'')} </td>
    <td style="padding:5px 6px;text-align:center;"><button class="btn sm" style="font-size:10px;color:#E24B4A;" onclick="delCommune(${ri})">&#x2715;</button></td>
  </tr>`;}).join('');
  const sOpts=secs.map(s=>`<option value="${s}"${s===fs?' selected':''}>  ${s==='Tous'?'Tous les secteurs':s}</option>`).join('');
  const newSecOpts='<option value="">— Secteur —</option>'+sortedCasernesForDisplay(CASERNES).map(c=>{const v='UT '+c.nom.replace('UT ','');return `<option value="${v}">${c.nom}</option>`;}).join('');
  document.getElementById('ref-body').innerHTML=`
    <div style="background:#fff;border-radius:12px;padding:16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <div style="font-size:13px;font-weight:600;">${coms.length} communes <span style="font-size:11px;color:var(--t2);font-weight:400;">&#x2014; modifiables directement</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select class="fi" style="width:180px;" onchange="window._rfcf=this.value;renderRefCommunes()">${sOpts}</select>
          <input type="text" id="new-com-nom" placeholder="Nom de la commune" class="fi" style="width:150px;"/>
          <select id="new-com-sec" class="fi" style="width:160px;">${newSecOpts}</select>
          <button class="btn pr sm" onclick="addCommune()">+ Ajouter</button>
        </div>
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead><tr style="background:#f5f5f5;">
          <th style="padding:6px 10px;text-align:left;min-width:140px;">Commune</th>
          <th style="padding:6px 10px;text-align:left;min-width:180px;">Secteur d'intervention</th>
          <th style="padding:6px 10px;width:36px;"></th>
        </tr></thead><tbody>${rows}</tbody>
      </table></div>
      ${vis.length<coms.length?`<div style="font-size:11px;color:var(--t2);margin-top:8px;">${vis.length}/${coms.length} communes aff.</div>`:''}
    </div>`;
}
async function updateComNom(i,v){
  const before=COM[i];v=String(v||'').trim();
  if(!before||!v){renderRefCommunes();return;}
  await submitReferenceChange('COM',typeof before==='string'?{nom:before,secteur:''}:before,
    Object.assign({},typeof before==='string'?{nom:before,secteur:''}:before,{nom:v}));
  renderRefCommunes();
}
async function updateComSecteur(i,v){
  const before=COM[i];if(!before){renderRefCommunes();return;}
  await submitReferenceChange('COM',typeof before==='string'?{nom:before,secteur:''}:before,
    Object.assign({},typeof before==='string'?{nom:before,secteur:''}:before,{secteur:v}));
  renderRefCommunes();
}
async function addCommune(){
  const nom=document.getElementById('new-com-nom').value.trim();
  const sec=document.getElementById('new-com-sec').value;
  if(!nom)return;
  if(COM.some(c=>(typeof c==='string'?c:c.nom).toLocaleLowerCase('fr')===nom.toLocaleLowerCase('fr'))){showToast('Cette commune existe déjà.','info');return;}
  await submitReferenceChange('COM',null,{nom,secteur:sec});
  renderRefCommunes();
}
function delCommune(i){confirmModal('Supprimer cette commune ?',async function(){
  const item=COM[i];if(item)await submitReferenceChange('COM',typeof item==='string'?{nom:item,secteur:''}:item,null);
  renderRefCommunes();
});}
function renderRefNatures(){
  const grps=['⭐ Prioritaires','Secours','Feux','Risques','Opérations diverses'];
  const fg=window._rfnf||'Tous';
  const vis=fg==='Tous'?NAT:NAT.filter(n=>n.g===fg);
  const rows=vis.map(n=>{const ri=NAT.indexOf(n);return `<tr style="border-bottom:1px solid #f0f0f0;">
    <td style="padding:5px 8px;text-align:center;"><input type="text" value="${escHtml(n.i)}" style="width:44px;padding:3px 5px;border:1px solid var(--brd);border-radius:5px;font-size:15px;text-align:center;" onchange="updateRefNature(${ri},'i',this.value)"/></td>
    <td style="padding:5px 8px;"><input type="text" value="${escHtml(n.l)}" style="width:100%;padding:3px 7px;border:1px solid var(--brd);border-radius:5px;font-size:12px;font-weight:500;" onchange="updateRefNature(${ri},'l',this.value)"/></td>
    <td style="padding:5px 8px;"><select style="padding:3px 6px;border:1px solid var(--brd);border-radius:5px;font-size:11px;width:100%;" onchange="updateRefNature(${ri},'g',this.value)">${grps.map(g=>`<option value="${g}"${g===n.g?' selected':''}>  ${g}</option>`).join('')}</select></td>
    <td style="padding:5px 6px;text-align:center;"><button class="btn sm" style="font-size:10px;color:#E24B4A;" onclick="delNature(${ri})">&#x2715;</button></td>
  </tr>`;}).join('');
  const gOpts=['Tous',...grps].map(g=>`<option value="${g}"${g===fg?' selected':''}>  ${g==='Tous'?'Tous les groupes':g}</option>`).join('');
  document.getElementById('ref-body').innerHTML=`
    <div style="background:#fff;border-radius:12px;padding:16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <div style="font-size:13px;font-weight:600;">${NAT.length} natures <span style="font-size:11px;color:var(--t2);font-weight:400;">&#x2014; modifiables directement</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select class="fi" style="width:165px;" onchange="window._rfnf=this.value;renderRefNatures()">${gOpts}</select>
          <input type="text" id="new-nat-ico" placeholder="&#128293;" class="fi" style="width:52px;text-align:center;"/>
          <input type="text" id="new-nat-nom" placeholder="Libellé de la nature" class="fi" style="width:200px;"/>
          <select id="new-nat-grp" class="fi" style="width:155px;">${grps.map(g=>`<option>${g}</option>`).join('')}</select>
          <button class="btn pr sm" onclick="addNature()">+ Ajouter</button>
        </div>
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead><tr style="background:#f5f5f5;">
          <th style="padding:6px 10px;width:52px;text-align:center;">Icône</th>
          <th style="padding:6px 10px;text-align:left;">Libellé</th>
          <th style="padding:6px 10px;text-align:left;min-width:155px;">Groupe</th>
          <th style="padding:6px 10px;width:36px;"></th>
        </tr></thead><tbody>${rows}</tbody>
      </table></div>
    </div>`;
}
async function updateRefNature(index,field,value){
  const before=NAT[index],next=String(value||'').trim();
  if(!before||!next){renderRefNatures();return;}
  await submitReferenceChange('NAT',before,Object.assign({},before,{[field]:next}));
  renderRefNatures();
}
async function addNature(){
  const l=document.getElementById('new-nat-nom').value.trim();
  const i=document.getElementById('new-nat-ico').value.trim()||'&#128203;';
  const g=document.getElementById('new-nat-grp').value;
  if(!l)return;
  await submitReferenceChange('NAT',null,{l,i,g});
  renderRefNatures();
}
function delNature(i){confirmModal('Supprimer cette nature ?',async function(){
  if(NAT[i])await submitReferenceChange('NAT',NAT[i],null);
  renderRefNatures();
});}

// ── Référentiel Activités de service ──
function actIconOptions(selected){
  const icons=ACT_ICON_LIBRARY.slice();
  if(selected&&!icons.some(x=>x.i===selected))icons.unshift({i:selected,l:'Ic\u00f4ne personnalis\u00e9e'});
  return icons.map(x=>`<option value="${escHtml(x.i)}"${x.i===selected?' selected':''}>${x.i} ${escHtml(x.l)}</option>`).join('');
}
function actCategoryOptions(selected){
  const value=selected||'Activit\u00e9s de service';
  return ACT_CATEGORIES.map(cat=>`<option value="${escHtml(cat)}"${cat===value?' selected':''}>${escHtml(cat)}</option>`).join('');
}
function renderRefActivites(){
  const rows=ACT_TYPES.map((a,i)=>`<tr style="border-bottom:1px solid #f0f0f0;">
    <td style="padding:5px 8px;"><select class="fi" style="width:190px;font-size:12px;" onchange="updateActType(${i},'i',this.value)">${actIconOptions(a.i)}</select></td>
    <td style="padding:5px 8px;"><input type="text" value="${a.l.replace(/"/g,'&quot;')}" style="width:100%;padding:3px 7px;border:1px solid var(--brd);border-radius:5px;font-size:12px;font-weight:500;" onchange="updateActType(${i},'l',this.value)"/></td>
    <td style="padding:5px 8px;"><select class="fi" style="width:190px;font-size:12px;" onchange="updateActType(${i},'cat',this.value)">${actCategoryOptions(a.cat)}</select></td>
    <td style="padding:5px 6px;text-align:center;"><button class="btn sm" style="font-size:10px;color:#E24B4A;" onclick="delActType(${i})">&#x2715;</button></td>
  </tr>`).join('');
  document.getElementById('ref-body').innerHTML=`
    <div style="background:#fff;border-radius:12px;padding:16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <div style="font-size:13px;font-weight:600;">${ACT_TYPES.length} activit\u00e9s <span style="font-size:11px;color:var(--t2);font-weight:400;">&#x2014; modifiables directement</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select id="new-act-ico" class="fi" style="width:190px;">${actIconOptions('\uD83D\uDCCB')}</select>
          <input type="text" id="new-act-nom" placeholder="Libell\u00e9 de l\u2019activit\u00e9" class="fi" style="width:240px;"/>
          <select id="new-act-cat" class="fi" style="width:190px;">${actCategoryOptions('Activit\u00e9s de service')}</select>
          <button class="btn pr sm" onclick="addActType()">+ Ajouter</button>
        </div>
      </div>
      <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead><tr style="background:#f5f5f5;">
          <th style="padding:6px 10px;width:190px;text-align:left;">Ic\u00f4ne</th>
          <th style="padding:6px 10px;text-align:left;">Libell\u00e9</th>
          <th style="padding:6px 10px;width:190px;text-align:left;">Cat\u00e9gorie</th>
          <th style="padding:6px 10px;width:36px;"></th>
        </tr></thead><tbody>${rows}</tbody>
      </table></div>
    </div>`;
}
async function updateActType(index,field,value){
  const item=ACT_TYPES[index];if(!item)return;
  const next=String(value||'').trim();
  if(field==='l'&&!next){renderRefActivites();return;}
  const updated=Object.assign({},item);
  if(field==='l')updated.l=next;
  else if(field==='i')updated.i=next||'\uD83D\uDCCB';
  else if(field==='cat')updated.cat=ACT_CATEGORIES.includes(next)?next:'Activit\u00e9s de service';
  await submitReferenceChange('ACT_TYPES',item,updated);
  renderRefActivites();
}
async function addActType(){
  const l=document.getElementById('new-act-nom').value.trim();
  const i=document.getElementById('new-act-ico').value||'\uD83D\uDCCB';
  const cat=document.getElementById('new-act-cat').value||'Activit\u00e9s de service';
  if(!l)return;
  if(ACT_TYPES.find(a=>a.l.toLocaleLowerCase('fr')===l.toLocaleLowerCase('fr'))){showToast('Cette activit\u00e9 existe d\u00e9j\u00e0.','info');return;}
  await submitReferenceChange('ACT_TYPES',null,{l,i,cat});
  renderRefActivites();
}
function delActType(i){confirmModal('Supprimer cette activit\u00e9 ?',async function(){
  if(ACT_TYPES[i])await submitReferenceChange('ACT_TYPES',ACT_TYPES[i],null);
  renderRefActivites();
});}

function reportTypeCode(key){
  const item=REPORT_TYPES.find(r=>r.k===key);
  return item?item.code:String(key||'').toUpperCase();
}
function renderRefRapports(){
  const rows=REPORT_TYPES.map((r,i)=>`<tr style="border-bottom:1px solid #f0f0f0;">
    <td style="padding:7px 8px;"><input class="fi" value="${escHtml(r.l)}" onchange="updateReportTypeLabel(${i},this.value)" style="width:100%;"/></td>
    <td style="padding:7px 8px;width:150px;"><span style="display:inline-block;min-width:70px;text-align:center;font-family:monospace;font-weight:700;background:#F3F4F6;border:1px solid var(--brd);border-radius:7px;padding:6px 10px;">${escHtml(r.code)}</span></td>
  </tr>`).join('');
  document.getElementById('ref-body').innerHTML=`<div style="background:#fff;border-radius:12px;padding:16px;">
    <div style="font-size:13px;font-weight:700;margin-bottom:4px;">R\u00e9f\u00e9rentiel des rapports</div>
    <div style="font-size:11px;color:var(--t2);margin-bottom:12px;">Les libell\u00e9s sont modifiables. Les codes restent fixes afin de garantir la coh\u00e9rence des exports.</div>
    <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead><tr style="background:#f5f5f5;"><th style="padding:7px 8px;text-align:left;">Rapports</th><th style="padding:7px 8px;text-align:left;width:150px;">Types_Rapports</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </div>`;
}
async function updateReportTypeLabel(index,value){
  const item=REPORT_TYPES[index],next=String(value||'').trim();
  if(!item||!next){renderRefRapports();return;}
  await submitReferenceChange('REPORT_TYPES',item,Object.assign({},item,{l:next}));
  renderRefRapports();
}
function reportRateDefinitions(){
  return [
    {label:'Taux de base',id:'sdisJour',code:'SDIS',def:100},
    {label:'Heures de nuits',id:'sdisNuit',code:'SDIS',def:200},
    {label:'Dimanches/jours f\u00e9ri\u00e9s',id:'sdisDimFerie',code:'SDIS',def:150},
    {label:'Taux de base',id:'interJour',code:'INTER',def:100},
    {label:'Heures de nuits',id:'interNuit',code:'INTER',def:200},
    {label:'Dimanches/jours f\u00e9ri\u00e9s',id:'interDimFerie',code:'INTER',def:150},
    {label:'Taux de base',id:'renfJour',code:'RENF',def:100},
    {label:'Heures de nuits',id:'renfNuit',code:'RENF',def:200},
    {label:'Dimanches/jours f\u00e9ri\u00e9s',id:'renfDimFerie',code:'RENF',def:150},
    {label:'Activit\u00e9s de service',id:'actSvc',code:'AC',def:75},
    {label:'Formateurs',id:'formRate',code:'FORM',def:100},
    {label:'Formations',id:'formStag',code:'FOR',def:100},
    {label:'Frais administratifs',id:'fraisAdmin',code:'FA',def:100},
    {label:'Astreintes t\u00e9l\u00e9phoniques',id:'astrTel',code:'AST',def:5}
  ];
}
function renderRefTaux(){
  const t=getStatsTaux();
  const rows=reportRateDefinitions().map(r=>`<tr style="border-bottom:1px solid #f0f0f0;">
    <td style="padding:6px 8px;">${escHtml(r.label)}</td>
    <td style="padding:6px 8px;width:130px;"><div style="display:flex;align-items:center;gap:5px;"><input class="fi" type="number" id="ref-rate-${r.id}" value="${t[r.id]??r.def}" min="0" max="200" step="1" style="width:80px;"/><span>%</span></div></td>
    <td style="padding:6px 8px;width:150px;font-family:monospace;font-weight:700;">${escHtml(r.code)}</td>
  </tr>`).join('');
  document.getElementById('ref-body').innerHTML=`<div style="background:#fff;border-radius:12px;padding:16px;">
    <div style="font-size:13px;font-weight:700;margin-bottom:4px;">R\u00e9f\u00e9rentiel des taux</div>
    <div style="font-size:11px;color:var(--t2);margin-bottom:12px;">Les taux enregistr\u00e9s s\u2019appliquent \u00e0 toutes les casernes et aux exports mensuels.</div>
    <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead><tr style="background:#f5f5f5;"><th style="padding:7px 8px;text-align:left;">D\u00e9signation</th><th style="padding:7px 8px;text-align:left;width:130px;">Taux</th><th style="padding:7px 8px;text-align:left;width:150px;">Types_Rapports</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <label style="display:flex;align-items:flex-start;gap:10px;background:#F0FDF4;border:1px solid #86EFAC;border-radius:9px;padding:10px 12px;margin:14px 0 8px;cursor:pointer;">
      <input type="checkbox" id="ref-export-admins" ${t.exportAdmins===true?'checked':''} style="width:18px;height:18px;accent-color:#166534;margin-top:1px;"/>
      <span><strong style="font-size:12px;color:#166534;">Autoriser l\u2019export mensuel aux administrateurs</strong></span>
    </label>
    <label style="display:flex;align-items:flex-start;gap:10px;background:#EFF6FF;border:1px solid #93C5FD;border-radius:9px;padding:10px 12px;margin:8px 0 14px;cursor:pointer;">
      <input type="checkbox" id="ref-export-round" ${t.exportRoundQuarter!==false?'checked':''} style="width:18px;height:18px;accent-color:#1D4ED8;margin-top:1px;"/>
      <span><strong style="font-size:12px;color:#1D4ED8;">Arrondir les interventions non SDIS au quart d\u2019heure sup\u00e9rieur</strong></span>
    </label>
    <button class="btn pr" onclick="saveReportRatesFromRef()">\uD83D\uDCBE Enregistrer les taux</button>
  </div>`;
}
function saveReportRatesFromRef(){
  const current=getStatsTaux(),next=Object.assign({},current);
  reportRateDefinitions().forEach(r=>{
    const value=parseInt(document.getElementById('ref-rate-'+r.id)?.value,10);
    next[r.id]=Math.max(0,Math.min(200,Number.isFinite(value)?value:r.def));
  });
  next.fmpaStag=next.actSvc;
  next.fmpaForm=next.formRate;
  next.formForm=next.formRate;
  next.exportAdmins=document.getElementById('ref-export-admins')?.checked===true;
  next.exportRoundQuarter=document.getElementById('ref-export-round')?.checked!==false;
  saveStatsTaux(next);
  renderRefTaux();showToast('R\u00e9f\u00e9rentiel des taux enregistr\u00e9 \u2713','success');
}

// Ajouter un autre superadmin
function addSuperAdmin(){
  document.getElementById('mt').textContent='Ajouter un Super Administrateur';
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML=`<div>
    <div style="font-size:12px;color:#666;background:#FEF3C7;border-radius:8px;padding:8px;margin-bottom:10px;">
      ⚠️ Un superadmin a accès à toutes les casernes et peut tout modifier. Utilisez avec précaution.
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="fg"><div class="fgl">Prénom</div><input class="fi" type="text" id="nsa-prenom" oninput="prevSALogin()"/></div>
      <div class="fg"><div class="fgl">Nom</div><input class="fi" type="text" id="nsa-nom" oninput="prevSALogin()"/></div>
    </div>
    <div class="fg"><div class="fgl">Grade</div>
      <select class="fi" id="nsa-grade">${GRADES.map(g=>`<option>${g}</option>`).join('')}</select>
    </div>
    <div class="fg"><div class="fgl">Caserne de rattachement</div>
      <select class="fi" id="nsa-caserne">${sortedCasernesForDisplay(CASERNES).map(c=>`<option value="${c.id}">${c.nom}</option>`).join('')}</select>
    </div>
    <div class="fg"><div class="fgl">Identifiant (auto)</div>
      <input class="fi" type="text" id="nsa-login" style="font-family:monospace;font-size:12px;"/>
    </div>
    <div class="fg"><div class="fgl">Mot de passe</div><input class="fi" type="password" id="nsa-mdp"/></div>
    <div id="nsa-err" style="font-size:12px;color:#E24B4A;display:none;margin-bottom:8px;"></div>
    <div class="brow">
      <button class="btn pr sm" onclick="confirmAddSuperAdmin()">Créer</button>
      <button class="btn sm" onclick="cM()">Annuler</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
function prevSALogin(){
  const p=nm(document.getElementById('nsa-prenom').value.trim());
  const n=nm(document.getElementById('nsa-nom').value.trim());
  if(p&&n)document.getElementById('nsa-login').value=n+'.'+p;
}
async function confirmAddSuperAdmin(){
  const prenom=document.getElementById('nsa-prenom').value.trim();
  const nom=document.getElementById('nsa-nom').value.trim();
  const grade=document.getElementById('nsa-grade').value;
  const caserneId=document.getElementById('nsa-caserne').value;
  const login=document.getElementById('nsa-login').value.trim().toLowerCase();
  const mdp=document.getElementById('nsa-mdp').value.trim();
  const err=document.getElementById('nsa-err');
  if(!prenom||!nom||!login||!mdp){err.style.display='block';err.textContent='Tous les champs sont obligatoires.';return;}
  const pwdErr=passwordPolicyError(mdp);
  if(pwdErr){err.style.display='block';err.textContent=pwdErr;return;}
  GLOBAL_ACCOUNTS.push({l:login,p:await hashPassword(mdp),role:'superadmin',appRole:'superadmin',prenom,nom,grade,caserneId});
  saveData();cM();renderSuperAdmin();
}
// Gestion casernes (superadmin)
function addCaserne(){
  if(!isSuperAdmin())return;
  const colors=['#C0392B','#2980B9','#1ABC9C','#8E44AD','#E67E22','#16A085','#D35400','#2C3E50'];
  const mb=document.getElementById('mb'),mt=document.getElementById('mt'),mo=document.getElementById('mo');
  mt.textContent='Nouvelle caserne';
  document.getElementById('mi').textContent='';
  mb.innerHTML=`<div>
    <div class="fg"><div class="fgl">Nom</div><input class="fi" type="text" id="nc-nom" placeholder="ex. CIS Saint-Venant"/></div>
    <div class="fg"><div class="fgl">Code (3 lettres)</div><input class="fi" type="text" id="nc-code" placeholder="ex. STV" maxlength="5"/></div>
    <div class="fg"><div class="fgl">Portable d’astreinte</div><input class="fi" type="tel" inputmode="tel" id="nc-astreinte-phone" placeholder="06 00 00 00 00"/></div>
    <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:10px;padding:10px;margin-bottom:10px;">
      <div style="font-size:11px;font-weight:700;color:#1D4ED8;margin-bottom:7px;">📍 POSITION GPS DE LA CASERNE</div>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;">
        <div class="fg" style="margin:0;"><div class="fgl">Latitude</div><input class="fi" type="text" inputmode="decimal" id="nc-latitude" placeholder="50.51653098506787"/></div>
        <div class="fg" style="margin:0;"><div class="fgl">Longitude</div><input class="fi" type="text" inputmode="decimal" id="nc-longitude" placeholder="2.5428357204025933"/></div>
      </div>
      <button type="button" class="btn sm" style="width:100%;margin-top:8px;background:#1D4ED8;color:#fff;border-color:#1D4ED8;" onclick="findCaserneAddressFromCoordinates('nc')">🔎 Trouver l’adresse avec ces coordonnées</button>
      <div id="nc-coordinate-status" style="font-size:10px;color:#64748B;margin-top:5px;">La latitude et la longitude sont prioritaires pour le contrôle des 2 km.</div>
    </div>
    <div class="fg"><div class="fgl">Adresse trouvée ou saisie manuellement</div><input class="fi" type="text" id="nc-adresse" placeholder="Numéro, rue, code postal et commune"/></div>
    <div class="fg"><div class="fgl">Couleur</div><div style="display:flex;gap:8px;flex-wrap:wrap;">${colors.map(col=>`<div onclick="this.parentElement.querySelectorAll('div').forEach(d=>d.style.outline='none');this.style.outline='3px solid #333';document.getElementById('nc-color').value='${col}';" style="width:28px;height:28px;border-radius:50%;background:${col};cursor:pointer;"></div>`).join('')}<input type="hidden" id="nc-color" value="${colors[0]}"/></div></div>
    <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;padding:9px;margin-bottom:10px;font-size:11px;color:#166534;">Aucun administrateur n’est nécessaire pour créer la caserne. Le superadmin pourra ensuite désigner un administrateur local ou autoriser un administrateur d’une autre caserne, sans créer de second compte.</div>
    <div id="nc-err" style="font-size:12px;color:#E24B4A;display:none;margin-bottom:8px;"></div>
    <div class="brow"><button class="btn pr sm" id="nc-create" onclick="confirmAddCaserne()">Créer</button><button class="btn sm" onclick="cM()">Annuler</button></div>
  </div>`;
  mo.style.display='flex';
}
async function confirmAddCaserne(){
  if(!isSuperAdmin())return;
  const nom=document.getElementById('nc-nom').value.trim();
  const code=document.getElementById('nc-code').value.trim().toUpperCase();
  const couleur=document.getElementById('nc-color').value;
  const astreintePhone=formatCaserneAstreintePhone((document.getElementById('nc-astreinte-phone')||{}).value||'');
  const adresse=((document.getElementById('nc-adresse')||{}).value||'').trim();
  const err=document.getElementById('nc-err');
  if(!nom||!code){err.style.display='block';err.textContent='Le nom et le code sont obligatoires.';return;}
  if(!/^[A-Z]{3}$/.test(code)||CASERNES.some(function(station){return station.code===code;})){
    err.style.display='block';err.textContent='Utilisez un code unique de trois lettres.';return;
  }
  const button=document.getElementById('nc-create');
  if(button&&button.disabled)return;
  if(button)button.disabled=true;
  err.style.display='none';
  try{
    const position=await resolveCaserneLocation('nc',adresse);
    const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
    if(!token)throw new Error('Connexion superadmin requise. Aucune caserne créée.');
    const response=await _agaiAuthFetchWithTimeout(SB_URL.replace(/\/$/,'')+'/rest/v1/rpc/agai_create_station',{
      method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({p_nom:nom,p_code:code,p_couleur:couleur,p_astreinte_phone:astreintePhone,
        p_adresse:position.label||adresse,p_latitude:position.latitude,p_longitude:position.longitude})
    },15000);
    if(!response.ok){
      const detail=await response.text().catch(function(){return '';});
      if(/AGAI_STATION_(CODE|NAME)_EXISTS/.test(detail))throw new Error('Cette caserne ou ce code existe déjà.');
      throw new Error('Création non confirmée par le serveur. Aucune caserne annoncée comme créée.');
    }
    const result=await response.json();
    if(!result||!result.id||!result.station||result.station.id!==result.id)throw new Error('Réponse du serveur incomplète. Vérifiez la liste avant de réessayer.');
    if(!CASERNES.some(function(station){return station.id===result.id;}))CASERNES.push(result.station);
    initCaserneData(result.id);
    setCaserneStationLocation(result.id,position);
    // Le catalogue est déjà confirmé côté serveur ; seule la configuration
    // locale de cette caserne reste à synchroniser. Aucun admin n'est créé.
    saveData(true);cM();renderSuperAdmin();
    showToast('Caserne enregistrée sur le serveur.','success');
  }catch(error){
    err.style.display='block';err.textContent=error&&error.message||'Création non confirmée.';
  }finally{if(button)button.disabled=false;}
}
function editCaserne(id){
  const c=CASERNES.find(x=>x.id===id);if(!c)return;
  const stationLocation=getCaserneStationLocation(id);
  document.getElementById('mt').textContent='Modifier '+c.nom;
  document.getElementById('mi').textContent=id;
  document.getElementById('mb').innerHTML=`<div>
    <div class="fg"><div class="fgl">Nom</div><input class="fi" type="text" id="ec-nom" value="${c.nom}"/></div>
    <div class="fg"><div class="fgl">Code</div><input class="fi" type="text" id="ec-code" value="${c.code}" maxlength="5"/></div>
    <div class="fg"><div class="fgl">Portable d’astreinte</div><input class="fi" type="tel" inputmode="tel" id="ec-astreinte-phone" value="${escHtml(c.astreintePhone||'')}" placeholder="06 00 00 00 00"/></div>
    <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:10px;padding:10px;margin-bottom:10px;">
      <div style="font-size:11px;font-weight:700;color:#1D4ED8;margin-bottom:7px;">📍 POSITION GPS DE LA CASERNE</div>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;">
        <div class="fg" style="margin:0;"><div class="fgl">Latitude</div><input class="fi" type="text" inputmode="decimal" id="ec-latitude" value="${stationLocation.latitude==null?'':stationLocation.latitude}" placeholder="50.51653098506787"/></div>
        <div class="fg" style="margin:0;"><div class="fgl">Longitude</div><input class="fi" type="text" inputmode="decimal" id="ec-longitude" value="${stationLocation.longitude==null?'':stationLocation.longitude}" placeholder="2.5428357204025933"/></div>
      </div>
      <button type="button" class="btn sm" style="width:100%;margin-top:8px;background:#1D4ED8;color:#fff;border-color:#1D4ED8;" onclick="findCaserneAddressFromCoordinates('ec')">🔎 Trouver l’adresse avec ces coordonnées</button>
      <div id="ec-coordinate-status" style="font-size:10px;color:#64748B;margin-top:5px;">Les coordonnées sont utilisées directement pour le contrôle des 2 km.</div>
    </div>
    <div class="fg"><div class="fgl">Adresse trouvée ou saisie manuellement</div><input class="fi" type="text" id="ec-adresse" value="${escHtml(stationLocation.address||'')}" placeholder="Numéro, rue, code postal et commune"/></div>
    <div class="fg"><div class="fgl">Couleur</div><input class="fi" type="color" id="ec-col" value="${c.couleur}"/></div>
    <div class="brow"><button class="btn pr sm" onclick="confirmEditCaserne('${id}')">&#x1F4BE; Enregistrer</button><button class="btn sm" onclick="cM()">Annuler</button></div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
async function geocodeCaserneAddress(address){
  const query=String(address||'').trim();if(!query)return null;
  const params=new URLSearchParams({q:query,limit:'1'});
  const response=await fetch(ADDRESS_SEARCH_URL+'?'+params.toString(),{headers:{'Accept-Language':'fr'}});
  if(!response.ok)throw new Error('geocodage '+response.status);
  const data=await response.json(),feature=data&&Array.isArray(data.features)?data.features[0]:null;
  const coordinates=feature&&feature.geometry&&feature.geometry.coordinates;
  if(!Array.isArray(coordinates)||coordinates.length<2)return null;
  const longitude=Number(coordinates[0]),latitude=Number(coordinates[1]);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return null;
  return {latitude:latitude,longitude:longitude,label:feature.properties&&feature.properties.label||query};
}
function parseCaserneCoordinate(value){
  const text=String(value==null?'':value).trim().replace(',','.');
  return text===''?null:Number(text);
}
function validCaserneCoordinates(latitude,longitude){
  return Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude>=-90&&latitude<=90&&longitude>=-180&&longitude<=180;
}
async function reverseGeocodeCaserneCoordinates(latitude,longitude){
  if(!validCaserneCoordinates(latitude,longitude))return null;
  const params=new URLSearchParams({lat:String(latitude),lon:String(longitude),type:'StreetAddress'});
  let response=await fetch(ADDRESS_REVERSE_URL+'?'+params.toString(),{headers:{'Accept-Language':'fr'}});
  if(!response.ok)throw new Error('géocodage inverse '+response.status);
  let data=await response.json(),feature=data&&Array.isArray(data.features)?data.features[0]:null;
  if(!feature){
    const fallbackParams=new URLSearchParams({lat:String(latitude),lon:String(longitude)});
    response=await fetch(ADDRESS_REVERSE_URL+'?'+fallbackParams.toString(),{headers:{'Accept-Language':'fr'}});
    if(response.ok){data=await response.json();feature=data&&Array.isArray(data.features)?data.features[0]:null;}
  }
  if(!feature)return null;
  const properties=feature.properties||{};
  const label=properties.label||[properties.name,properties.postcode,properties.city].filter(Boolean).join(', ');
  return {latitude:latitude,longitude:longitude,label:label||''};
}
async function findCaserneAddressFromCoordinates(prefix){
  const latitude=parseCaserneCoordinate((document.getElementById(prefix+'-latitude')||{}).value);
  const longitude=parseCaserneCoordinate((document.getElementById(prefix+'-longitude')||{}).value);
  const status=document.getElementById(prefix+'-coordinate-status');
  if(!validCaserneCoordinates(latitude,longitude)){
    if(status){status.style.color='#B91C1C';status.textContent='Latitude ou longitude invalide.';}return;
  }
  if(status){status.style.color='#1D4ED8';status.textContent='Recherche de l’adresse…';}
  try{
    const position=await reverseGeocodeCaserneCoordinates(latitude,longitude);
    if(!position||!position.label)throw new Error('Adresse non trouvée');
    const addressField=document.getElementById(prefix+'-adresse');if(addressField)addressField.value=position.label;
    if(status){status.style.color='#047857';status.textContent='Adresse trouvée : '+position.label;}
  }catch(error){if(status){status.style.color='#B45309';status.textContent='Adresse non trouvée automatiquement. Les coordonnées peuvent quand même être enregistrées.';}}
}
async function resolveCaserneLocation(prefix,address){
  const latitude=parseCaserneCoordinate((document.getElementById(prefix+'-latitude')||{}).value);
  const longitude=parseCaserneCoordinate((document.getElementById(prefix+'-longitude')||{}).value);
  const hasLatitude=latitude!==null,hasLongitude=longitude!==null;
  if(hasLatitude||hasLongitude){
    if(!validCaserneCoordinates(latitude,longitude))throw new Error('Renseignez une latitude et une longitude valides.');
    let reverse=null;
    try{reverse=await reverseGeocodeCaserneCoordinates(latitude,longitude);}catch(error){}
    return {latitude:latitude,longitude:longitude,label:reverse&&reverse.label||String(address||'').trim()||('Position GPS '+latitude+', '+longitude)};
  }
  const manual=String(address||'').trim();
  if(!manual)throw new Error('Renseignez les coordonnées GPS ou l’adresse de la caserne.');
  const position=await geocodeCaserneAddress(manual);
  if(!position)throw new Error('Adresse introuvable. Vous pouvez saisir directement la latitude et la longitude.');
  return position;
}
async function confirmEditCaserne(id){
  const c=CASERNES.find(x=>x.id===id);if(!c)return;
  const address=((document.getElementById('ec-adresse')||{}).value||'').trim();
  let position;
  try{position=await resolveCaserneLocation('ec',address);}catch(error){showToast(error.message||'Impossible de localiser cette caserne.','warn');return;}
  c.nom=document.getElementById('ec-nom').value.trim()||c.nom;
  c.code=document.getElementById('ec-code').value.trim().toUpperCase()||c.code;
  c.astreintePhone=formatCaserneAstreintePhone((document.getElementById('ec-astreinte-phone')||{}).value||'');
  setCaserneStationLocation(id,position);
  c.couleur=document.getElementById('ec-col').value;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);cM();renderSuperAdmin();showToast('Caserne localisée et enregistrée.','success');
}
function delCaserne(id){
  // Interdire la suppression de la caserne d'un superadmin
  const saBlocked=GLOBAL_ACCOUNTS.filter(a=>a.role==='superadmin'&&a.caserneId===id);
  if(saBlocked.length){
    showToast('Impossible de supprimer cette caserne : rattachée à un superadmin. Changez sa caserne d\'abord.','error');
    return;
  }
  confirmModal('Supprimer cette caserne et toutes ses données ?',function(){CASERNES=CASERNES.filter(c=>c.id!==id);delete CASERNE_DATA[id];saveData();renderSuperAdmin();});
}

async function _restoreSessionAfterLoad(){
  if(CU&&isSessionValid())return true;
  const stored=_readStoredSession();
  if(!stored||!stored.token||!stored.login||!Number.isFinite(Number(stored.expiresAt)))return false;
  const now=Date.now();
  if(now>=Number(stored.expiresAt)){
    try{localStorage.removeItem(SESSION_STORAGE_KEY);}catch(e){}
    const expiredEntry=LOGIN_HISTORY.find(function(entry){return entry.id===stored.token;});
    if(expiredEntry&&!expiredEntry.hDeconnexion){
      expiredEntry.hDeconnexion=new Date(Number(stored.expiresAt)).toISOString();
      expiredEntry.actif=false;
      expiredEntry.fermetureAuto='Session arrivée à expiration';
    }
    return false;
  }
  // Le réglage de la caserne n'est connu qu'après le chargement authentifié.
  // Ne pas appliquer ici les 15 minutes par défaut à une caserne réglée à 40.
  const restoredAccess=PERSONNEL_ONLINE_GATE
    ?await _agaiOnlineCheckSavedSession(stored.login,stored.caserneId):'allowed';
  const checkedStored=_readStoredSession();
  if(!checkedStored||checkedStored.token!==stored.token||checkedStored.login!==stored.login||checkedStored.caserneId!==stored.caserneId)return false;
  if(restoredAccess!=='allowed'){
    if(restoredAccess==='denied'){
      try{localStorage.removeItem(SESSION_STORAGE_KEY);}catch(error){}
      _agaiStoreAuthSession(null);
    }
    const error=document.getElementById('lerr');
    if(error){error.style.display='block';error.textContent=restoredAccess==='denied'
      ?'Accès suspendu ou refusé par le serveur. Contactez votre administrateur.'
      :'AGAI ne peut pas encore vérifier votre accès. Votre session locale est conservée ; la reprise automatique réessaie lorsque le réseau revient.';}
    return false;
  }
  if(PERSONNEL_ONLINE_GATE){
    let loaded=false;
    try{loaded=await _agaiLoadSavedSessionData(stored);}catch(error){console.warn('[AGAI] Reprise des données impossible:',error);}
    if(!loaded){
      const error=document.getElementById('lerr');
      if(error){error.style.display='block';error.textContent='Votre accès est vérifié, mais les données ne chargent pas. Votre session locale est conservée ; reprise automatique en cours.';}
      return false;
    }
  }

  const currentStored=_readStoredSession();
  if(!currentStored||currentStored.token!==stored.token||currentStored.login!==stored.login
    ||currentStored.caserneId!==stored.caserneId||(CU&&SESSION_TOKEN!==stored.token))return false;
  if(Date.now()>=Number(stored.expiresAt)){
    try{localStorage.removeItem(SESSION_STORAGE_KEY);}catch(error){}
    if(PERSONNEL_ONLINE_GATE)_agaiStoreAuthSession(null);
    return false;
  }
  if(document.hidden)return false;
  let restoredUser=null;
  if(stored.globalRole){
    const account=GLOBAL_ACCOUNTS.find(function(item){return item.l===stored.login&&item.role===stored.globalRole;});
    if(!account)return false;
    GLOBAL_ROLE=account.role;
    if(account.role==='superadmin'&&account.caserneId){
      CURRENT_CASERNE_ID=account.caserneId;
      initCaserneData(account.caserneId);syncCaserneContext();
      restoredUser={l:account.l,prenom:account.prenom,nom:account.nom,grade:account.grade,
        rights:["Prise d'appel","Interventions","Historique complet","Chef d'agrès","Tireur PILP","Administration"],
        rl:'Super Administrateur',fonction:'Chef de centre',caserneId:account.caserneId,appRole:'superadmin'};
    }else{
      CURRENT_CASERNE_ID=null;syncCaserneContext();
      restoredUser={l:account.l,prenom:account.prenom,nom:account.nom,grade:account.grade,rights:[],rl:'Chef de Corps',caserneId:'EMAJ',appRole:'chef_corps'};
    }
  }else{
    const caserneId=stored.caserneId;
    if(!caserneId||!CASERNE_DATA[caserneId])return false;
    GLOBAL_ROLE=null;CURRENT_CASERNE_ID=caserneId;syncCaserneContext();
    restoredUser=USERS.find(function(user){return user.l===stored.login;})||null;
    if(!restoredUser){CURRENT_CASERNE_ID=null;syncCaserneContext();return false;}
    if(!personnelCanLogin(restoredUser)){
      try{localStorage.removeItem(SESSION_STORAGE_KEY);}catch(error){}
      CURRENT_CASERNE_ID=null;syncCaserneContext();return false;
    }
    restoredUser.caserneId=caserneId;
    restoredUser.appRole=deriveAccountRole(restoredUser);
  }

  const backgroundLimit=_getBgLogoutMs();
  const backgroundAt=Number(stored.backgroundAt)||0;
  if(backgroundLimit>0&&backgroundAt&&now-backgroundAt>=backgroundLimit){
    const entry=LOGIN_HISTORY.find(function(item){return item.id===stored.token;});
    if(entry&&!entry.hDeconnexion){
      entry.hDeconnexion=new Date(backgroundAt+backgroundLimit).toISOString();
      entry.actif=false;
      entry.fermetureAuto='Inactivité en arrière-plan';
    }
    try{localStorage.removeItem(SESSION_STORAGE_KEY);}catch(e){}
    if(PERSONNEL_ONLINE_GATE)_agaiStoreAuthSession(null);
    CU=null;GLOBAL_ROLE=null;CURRENT_CASERNE_ID=null;syncCaserneContext();
    saveData(true);
    return false;
  }

  CU=restoredUser;
  SESSION_TOKEN=stored.token;
  SESSION_EXPIRY=Number(stored.expiresAt);
  const restoredNow=new Date().toISOString();
  let restoredHistoryEntry=LOGIN_HISTORY.find(function(item){return item&&item.id===SESSION_TOKEN;});
  if(!restoredHistoryEntry){
    const ua=String(navigator.userAgent||'');
    restoredHistoryEntry={id:SESSION_TOKEN,login:CU.l,prenom:CU.prenom,nom:CU.nom,
      caserneId:CURRENT_CASERNE_ID||CU.caserneId||(GLOBAL_ROLE?'EMAJ':''),caserne:(CC()&&CC().nom)||(GLOBAL_ROLE?'État-Major':'Global'),
      hConnexion:new Date(Number(stored.lastSeenAt)||Date.now()).toISOString(),hDeconnexion:null,actif:true,lastSeenAt:restoredNow,
      support:/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)?'Tablette':/iPhone|Android.*Mobile|Mobile/i.test(ua)?'Smartphone':'Ordinateur',
      navigateur:/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/CriOS|Chrome\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'Navigateur',appVersion:APP_VERSION,deviceId:agaiDeviceId()};
    LOGIN_HISTORY.unshift(restoredHistoryEntry);
  }else{
    restoredHistoryEntry.lastSeenAt=restoredNow;restoredHistoryEntry.actif=true;restoredHistoryEntry.hDeconnexion=null;restoredHistoryEntry.appVersion=APP_VERSION;restoredHistoryEntry.deviceId=restoredHistoryEntry.deviceId||agaiDeviceId();
  }
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  window.setTimeout(function(){saveData(true);},0);
  const cas=CC();if(cas)setCaserneTheme(cas.couleur);
  document.getElementById('lw').style.display='none';
  const app=document.getElementById('app');app.style.display='flex';app.style.flexDirection='column';
  document.getElementById('t2u').textContent=CU.l+(cas?' — '+cas.nom:'');
  document.getElementById('t2r').textContent=CU.rl||'';
  const hop=document.getElementById('hop');if(hop)hop.textContent='Opérateur : '+CU.l;
  GRADES.forEach(function(grade){
    ['prof-grade-sel','nu-grade'].forEach(function(id){
      const select=document.getElementById(id);
      if(select&&![...select.options].some(function(option){return option.textContent===grade;})){
        const option=document.createElement('option');option.textContent=grade;select.appendChild(option);
      }
    });
  });
  _persistSessionState({backgroundAt:0});
  _armSessionTimers();
  if(PERSONNEL_ONLINE_GATE)_agaiScheduleAuthRefresh();
  _agaiOnlineArmChecks();
  doLoginSuccess();
  if(PERSONNEL_ONLINE_GATE){
    _rcStartRealtime();_rcStartPolling();
    if(_rcPendingDirty.size)_rcScheduleRetry(0);
  }
  return true;
}

function doLoginSuccess(){
  if(PERSONNEL_ONLINE_GATE)agaiPinRequireEnrollment();
  dismissAppKeyboard();
  const loginPassword=document.getElementById('lp');if(loginPassword)loginPassword.value='';
  // Synchroniser fonctionsFormateur sur CU depuis USERS (au cas où CU est une copie)
  if(CU){
    const u=USERS.find(x=>x.l===CU.l);
    if(u){
      if(!CU.fonctionsFormateur&&u.fonctionsFormateur)CU.fonctionsFormateur=u.fonctionsFormateur;
      if(!CU.rights&&u.rights)CU.rights=u.rights;
    }
    // Migrer les anciens libellés sur CU directement
    const MFF={'EAP 1 (Op\u00e9rateur des Activit\u00e9s Physiques)':'EAP 1','EAP 2 (\u00c9ducateur des Activit\u00e9s Physiques)':'EAP 2','EAP 3 (Conseiller des Activit\u00e9s Physiques)':'EAP 3','ACCPRO (Accompagnateur de Proximit\u00e9)':'ACCPRO','FOR ACC (Formateur Accompagnateur)':'FOR ACC','FPS (Formateur Premier Secours)':'FPS','FFPS (Formateur de formateur de premiers secours)':'FFPS'};
    if(CU.fonctionsFormateur)CU.fonctionsFormateur=[...new Set(CU.fonctionsFormateur.map(f=>MFF[f]||f))];
  }
  try{applyNavRights();}catch(e){}
  if(GLOBAL_ROLE==='chef_corps'){showGlobalView('chef_corps');return;}
  if(typeof _rcRefreshRealtimeScope==='function')_rcRefreshRealtimeScope();
  try{rNatures(NAT);}catch(e){}
  try{rAdm();}catch(e){}
  try{rProfil();}catch(e){}
  try{rAccueil();}catch(e){}
  document.querySelectorAll('.sec').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nb').forEach(b=>b.classList.remove('active'));
  document.getElementById('tab-home').classList.add('active');
  document.getElementById('nav-home').classList.add('active');
  const stStd=document.getElementById('subtab-btn-std');
  const stPilp=document.getElementById('subtab-btn-pilp');
  if(stStd){stStd.classList.add('active');if(stPilp)stPilp.classList.remove('active');}
  document.getElementById('subtab-std').style.display='';
  document.getElementById('subtab-pilp').style.display='none';
  document.getElementById('subtab-hist').style.display='none';
  const pbProfil=document.getElementById('params-btn-profil');
  if(pbProfil)pbProfil.classList.add('active');
  document.getElementById('params-profil').style.display='';
  document.getElementById('params-admin').style.display='none';
  // Sur mobile, scroller vers le haut pour voir l'accueil
  if(window.innerWidth<=480){window.scrollTo(0,0);}
}
function doLogout(){
  _agaiOnlineStopChecks();
  if(PERSONNEL_ONLINE_GATE&&typeof _rcStopPolling==='function')_rcStopPolling();
  const authToken=_agaiAuthAccessToken();
  if(authToken)fetch(SB_URL+'/auth/v1/logout?scope=local',{method:'POST',headers:{'apikey':SB_KEY,'Authorization':'Bearer '+authToken}}).catch(function(){});
  _agaiStoreAuthSession(null);
  // Marquer la déconnexion dans l'historique
  if(SESSION_TOKEN){
    const entry=LOGIN_HISTORY.find(e=>e.id===SESSION_TOKEN);
    if(entry){entry.hDeconnexion=new Date().toISOString();entry.lastSeenAt=entry.hDeconnexion;entry.actif=false;}
    saveData(true); // push immédiat : l'historique de connexion est partagé
  }
  _clearSession(); // P2 : invalider la session
  CU=null;GLOBAL_ROLE=null;CURRENT_CASERNE_ID=null;
  if(typeof agaiApplyAdminStationHeader==='function')agaiApplyAdminStationHeader();
  if(typeof _agaiAdminStationOptions!=='undefined'){_agaiAdminStationOptions=null;_agaiAdminStationOptionsAt=0;}
  syncCaserneContext();
  if(typeof _rcStopRealtime==='function')_rcStopRealtime();
  // Masquer la vue globale si visible
  const gv=document.getElementById('global-view');if(gv)gv.style.display='none';
  document.getElementById('lw').style.display='flex';
  document.getElementById('app').style.display='none';
  document.getElementById('lu').value='';document.getElementById('lp').value='';
  document.getElementById('lerr').style.display='none';
  // Reset grade selects
  ['prof-grade-sel','nu-grade'].forEach(id=>{const el=document.getElementById(id);if(el)el.innerHTML='';});
  rF();selEng=null;parcConfirmed.clear();
}
