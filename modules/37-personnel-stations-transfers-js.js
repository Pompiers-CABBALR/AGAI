// Casernes d'activité du responsable formation et dossier de mutation.
// Préparation isolée : les écritures passent uniquement par les RPC dédiés.
let PERSONNEL_STATION_STATE={owner:'',home:'',stations:[],at:0,loading:false,grants:{},rosters:{},transfers:[],career:null,busy:false};
function personnelOperationalContext(){
  return !!(CU&&CU.appRole==='responsable_formation'&&CURRENT_CASERNE_ID&&CURRENT_CASERNE_ID!==CU.caserneId);
}
function personnelContextHeaders(headers){
  const result=Object.assign({},headers||{});
  delete result['x-agai-operational-caserne'];
  if(personnelOperationalContext())result['x-agai-operational-caserne']=CURRENT_CASERNE_ID;
  return result;
}
function personnelStateForOwner(){
  const owner=CU?CU.l+'|'+String(typeof SESSION_TOKEN!=='undefined'?SESSION_TOKEN:''):'';
  if(PERSONNEL_STATION_STATE.owner!==owner){
    PERSONNEL_STATION_STATE={owner:owner,home:'',stations:[],at:0,loading:false,grants:{},rosters:{},transfers:[],career:null,busy:false};
  }
  return PERSONNEL_STATION_STATE;
}
function personnelErrorMessage(code){
  return ({
    AGAI_PERSONNEL_STALE_GRANT:'Ce rattachement a changé. Rechargez les autorisations avant de confirmer à nouveau.',
    AGAI_PERSONNEL_STALE_DOSSIER:'Le dossier a changé. Rouvrez sa consultation avant de valider la mutation.',
    AGAI_PERSONNEL_EFFECTIVE_DATE_REQUIRED:'La validation doit être faite le jour de la mutation. Une demande future reste en préparation.',
    AGAI_PERSONNEL_FUTURE_PIQUETS_REVIEW_REQUIRED:'Cet agent a encore des piquets concernés par le départ. Ils restent inchangés : examinez-les séparément avant la mutation.',
    AGAI_PERSONNEL_OPEN_OPERATION:'L’agent est encore affecté à une intervention ouverte. La mutation reste en attente.',
    AGAI_PERSONNEL_FUTURE_PHONE_REVIEW_REQUIRED:'Une permanence téléphonique reste prévue dans la caserne de départ. Examinez-la séparément avant la mutation.',
    AGAI_PERSONNEL_TARGET_TEAM_ROLE_REVIEW_REQUIRED:'Une ancienne responsabilité d’équipe existe dans la caserne d’accueil. Faites vérifier cette désignation avant la mutation.',
    AGAI_PERSONNEL_TARGET_ALREADY_ACTIVE:'Un dossier actif existe déjà dans la caserne d’accueil. Aucun dossier n’a été remplacé.',
    AGAI_PERSONNEL_SUPERADMIN_REQUIRED:'Cette décision exige le mode superadmin actif.',
    AGAI_PERSONNEL_FORBIDDEN:'Votre compte ne permet pas cette opération dans cette caserne.',
    AGAI_PERSONNEL_STATION_NOT_GRANTED:'Le rattachement à cette caserne n’est plus autorisé. Votre saisie reste à l’écran.',
    AGAI_PERSONNEL_ACCOUNT_CHANGED:'Le rattachement de l’agent a changé. Rechargez son dossier.',
    AGAI_PERSONNEL_ACCOUNT_REACTIVATION_REQUIRED:'Ce dossier est sorti de l’effectif. Sa situation doit être examinée avant une mutation.',
    AGAI_PERSONNEL_AUTH_LINK_CHANGED:'Le compte de connexion nécessite une vérification avant la mutation.',
    AGAI_PERSONNEL_DISABLED:'Ce parcours est temporairement désactivé. Les dossiers restent conservés.',
    session_changed:'Le compte ou la caserne a changé pendant le chargement. Rouvrez cette consultation.',
    offline:'Connexion nécessaire. Aucun dossier n’a été modifié.'
  })[code]||'Le serveur n’a pas confirmé cette opération. Votre saisie reste conservée ; vérifiez avant de réessayer.';
}
async function personnelRpc(name,args){
  const token=typeof _agaiAuthAccessToken==='function'?_agaiAuthAccessToken():'';
  if(!CU||!token||navigator.onLine===false)throw new Error('offline');
  const state=personnelStateForOwner(),owner=state.owner,station=CURRENT_CASERNE_ID;
  const response=await _agaiAuthFetchWithTimeout(SB_REST+'/rpc/agai_'+name,{
    method:'POST',headers:personnelContextHeaders(typeof _agaiAdminStationEdgeHeaders==='function'
      ?_agaiAdminStationEdgeHeaders({apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'})
      :{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'}),
    body:JSON.stringify(args||{}),cache:'no-store'
  },15000);
  const result=await response.json();
  if(personnelStateForOwner().owner!==owner||CURRENT_CASERNE_ID!==station)throw new Error('session_changed');
  if(!response.ok)throw new Error(result.message||'request_failed');
  return result;
}
function personnelRenderStationPicker(){
  const select=document.getElementById('operational-station-switch');if(!select)return;
  const state=personnelStateForOwner();
  select.hidden=!(CU&&CU.appRole==='responsable_formation'&&state.home===CU.caserneId&&state.stations.length>1);
  if(select.hidden)return;
  select.replaceChildren();
  sortedCasernesForDisplay(CASERNES.filter(function(s){return state.stations.includes(s.id);})).forEach(function(station){
    const option=document.createElement('option');option.value=station.id;option.textContent=station.nom;option.defaultSelected=station.id===CURRENT_CASERNE_ID;select.appendChild(option);
  });
  select.value=CURRENT_CASERNE_ID;
}
async function personnelRefreshStationPicker(force){
  const state=personnelStateForOwner();
  if(!CU||CU.appRole!=='responsable_formation'){personnelRenderStationPicker();return;}
  if(state.loading||!force&&Date.now()-state.at<60000){personnelRenderStationPicker();return;}
  state.loading=true;
  try{
    const data=await personnelRpc('personnel_station_grants',{});
    if(data.login!==CU.l||data.homeStation!==CU.caserneId||!Array.isArray(data.stations))throw new Error('invalid_stations');
    state.home=data.homeStation;state.stations=[...new Set(data.stations.filter(function(id){return CASERNES.some(function(s){return s.id===id;});}))];
    state.at=Date.now();personnelRenderStationPicker();
    if(personnelOperationalContext()&&!state.stations.includes(CURRENT_CASERNE_ID)){
      showToast('Votre autorisation sur cette caserne a été retirée. Les saisies locales restent conservées.','warn');
      if(!personnelHasPendingWork())await personnelSwitchOperationalStation(state.home);
    }
  }catch(error){
    state.stations=[];state.at=0;personnelRenderStationPicker();
  }finally{state.loading=false;}
}
function personnelHasPendingWork(){
  if(typeof _rcSaving!=='undefined'&&_rcSaving||typeof _rcPulling!=='undefined'&&_rcPulling)return true;
  if(typeof _rcHasActivePending==='function'&&_rcHasActivePending())return true;
  if(typeof _appelEnrInFlight!=='undefined'&&_appelEnrInFlight)return true;
  if(document.getElementById('mo')?.style.display==='flex')return true;
  if(typeof _saisieEnCours==='function'&&_saisieEnCours('operational-station-switch'))return true;
  if(typeof _verSyncBusyOrPending==='function'&&_verSyncBusyOrPending(true))return true;
  return false;
}
function personnelBeforeAutomaticLogout(){
  // Le serveur a déjà retiré l'accès à l'ancienne caserne. Ne pas effacer un
  // formulaire ou une file locale en forçant sa fermeture sur cet appareil.
  if(!personnelHasPendingWork()&&!(typeof _verSyncBusyOrPending==='function'&&_verSyncBusyOrPending()))return true;
  const state=personnelStateForOwner();
  if(!state.reconnectNotice){
    state.reconnectNotice=true;
    showToast('Votre accès doit être reconnecté. Des saisies restent ouvertes ou en attente sur cet appareil : conservez-les avant de fermer la session et contactez un administrateur si elles ne peuvent pas être transmises.','warn');
  }
  return false;
}
async function personnelSwitchOperationalStation(target){
  const state=personnelStateForOwner(),previous=CURRENT_CASERNE_ID,owner=state.owner;
  personnelRenderStationPicker();
  if(!CU||CU.appRole!=='responsable_formation'||!state.stations.includes(target)||state.busy||target===previous)return false;
  if(personnelHasPendingWork()){
    showToast('Terminez la saisie et la synchronisation, puis fermez la fiche ouverte avant de changer de caserne.','warn');return false;
  }
  state.busy=true;
  try{
    CURRENT_CASERNE_ID=target;agaiApplyAdminStationHeader();
    const loaded=await _rcPull(true,false,true);
    if(personnelStateForOwner().owner!==owner)throw new Error('session_changed');
    if(!loaded||!CASERNE_DATA[target])throw new Error('station_pull_failed');
    syncCaserneContext();await personnelRefreshExternalRoster(true);
    _rcRefreshRealtimeScope();applyNavRights();
    const station=CASERNES.find(function(s){return s.id===target;});
    const label=document.getElementById('t2u');if(label)label.textContent=CU.l+' — '+(station?.nom||target);
    personnelRenderStationPicker();_reloadActiveView();
    showToast('Caserne d’activité chargée.','success');return true;
  }catch(error){
    if(personnelStateForOwner().owner===owner){
      CURRENT_CASERNE_ID=previous;agaiApplyAdminStationHeader();syncCaserneContext();personnelRenderStationPicker();
      showToast('Cette caserne n’a pas pu être chargée. Votre contexte précédent et vos saisies sont conservés.','error');
    }
    return false;
  }finally{state.busy=false;}
}
function personnelInjectExternalRoster(station,data){
  if(!data||!Array.isArray(data.users))return;
  for(let i=data.users.length-1;i>=0;i--)if(data.users[i]?._operationalExternal)data.users.splice(i,1);
  const rows=personnelStateForOwner().rosters[station]?.rows||[];
  rows.forEach(function(row){
    if(!data.users.some(function(user){return user.l===row.l;}))data.users.push(Object.assign({},row,{_operationalExternal:true,appRole:'agent'}));
  });
}
async function personnelRefreshExternalRoster(force){
  if(!CU||!CURRENT_CASERNE_ID||!/^CIS[0-9]{2,}$/.test(CURRENT_CASERNE_ID)||!PERSONNEL_ONLINE_GATE)return;
  const state=personnelStateForOwner(),station=CURRENT_CASERNE_ID,cache=state.rosters[station];
  state.rosterPromises=state.rosterPromises||{};
  if(cache?.loading)return state.rosterPromises[station];
  if(cache&&!force&&Date.now()-cache.at<60000)return;
  state.rosters[station]={rows:cache?.rows||[],at:cache?.at||0,loading:true};
  const task=(async function(){try{
    const rows=await personnelRpc('personnel_external_roster',{p_station:station});
    if(!Array.isArray(rows))throw new Error('invalid_roster');
    state.rosters[station]={rows:rows,at:Date.now(),loading:false};
    const data=CASERNE_DATA[station];personnelInjectExternalRoster(station,data);
    if(CURRENT_CASERNE_ID===station&&data)USERS=data.users;
    if(!personnelHasPendingWork()&&typeof _reloadActiveView==='function')_reloadActiveView();
  }catch(error){
    if(personnelStateForOwner()!==state||CURRENT_CASERNE_ID!==station)return;
    state.rosters[station]={rows:[],at:0,loading:false};
    const data=CASERNE_DATA[station];personnelInjectExternalRoster(station,data);
  }finally{delete state.rosterPromises[station];}})();
  state.rosterPromises[station]=task;
  return task;
}
function personnelTrainingLeadLogin(){
  const account=typeof SUPERADMIN_ACCESS_AUDIT!=='undefined'&&SUPERADMIN_ACCESS_AUDIT?.accounts?.find(function(a){return a.appRole==='responsable_formation';});
  if(account)return account.login;
  for(const station of OP_CASERNES()){
    const user=CASERNE_DATA[station.id]?.users?.find(function(u){return !u._operationalExternal&&!u._personnelTransferredOut&&u.responsableFormation===true;});
    if(user)return user.l;
  }
  return '';
}
function personnelTrainingStationsCard(){
  if(!isSuperAdmin())return '';
  const login=personnelTrainingLeadLogin(),data=personnelStateForOwner().grants[login];
  return '<div style="background:#fff;border:1px solid #DBEAFE;border-radius:10px;padding:12px;margin-bottom:10px;">'
    +'<strong>Casernes d’activité · responsable formation</strong>'
    +'<p style="font-size:12px;">Un seul compte pour l’astreinte téléphonique, les appels et les interventions des casernes autorisées.</p>'
    +(!login?'<p>Aucun responsable formation désigné.</p>':!data?'<p>Autorisation en cours de vérification…</p>':
      sortedCasernesForDisplay(OP_CASERNES()).map(function(s){
        const home=s.id===data.homeStation,row=data.grants.find(function(g){return g.caserne_id===s.id;});
        return '<label style="display:block;padding:5px;font-size:12px;"><input type="checkbox" '+(home||row?.active?'checked ':'')+(home?'disabled ':'')
          +'onchange="personnelConfirmStationGrant(\''+encodeURIComponent(login)+'\',\''+s.id+'\',this.checked)"> '
          +escHtml(s.nom)+(home?' · caserne de rattachement':'')+'</label>';
      }).join('')+'<details style="margin-top:8px;"><summary>Historique des rattachements</summary>'
        +(data.history||[]).map(function(h){return '<div style="font-size:11px;padding:4px;">'+escHtml(h.caserne_id)+' · '+(h.new_active?'autorisé':'retiré')+' · '+escHtml(h.changed_at)+' · '+escHtml(h.changed_by)+'</div>';}).join('')+'</details>')+'</div>';
}
function personnelRefreshTrainingCard(){
  const card=document.getElementById('sa-training-stations-card');if(card)card.innerHTML=personnelTrainingStationsCard();
}
async function personnelLoadTrainingStations(force){
  if(!isSuperAdmin())return;
  const state=personnelStateForOwner(),login=personnelTrainingLeadLogin();if(!login)return;
  if(state.grants[login]&&!force){personnelRefreshTrainingCard();return;}
  state.grantRequests=state.grantRequests||{};
  const request=(state.grantRequests[login]||0)+1;state.grantRequests[login]=request;
  try{
    const data=await personnelRpc('personnel_station_grants',{p_login:login});
    if(personnelStateForOwner()!==state||state.grantRequests[login]!==request||personnelTrainingLeadLogin()!==login)return;
    if(data.login!==login||!Array.isArray(data.grants))throw new Error('invalid_grants');
    state.grants[login]=data;personnelRefreshTrainingCard();
  }catch(error){
    if(personnelStateForOwner()!==state||state.grantRequests[login]!==request)return;
    const card=document.getElementById('sa-training-stations-card');if(card)card.textContent='Rattachements indisponibles. Aucun droit n’a été modifié.';
  }
}
function personnelConfirmStationGrant(encodedLogin,station,enabled){
  personnelRefreshTrainingCard();if(!isSuperAdmin())return;
  const login=decodeURIComponent(encodedLogin),state=personnelStateForOwner(),data=state.grants[login];
  if(!data||station===data.homeStation)return;
  const prior=data.grants.find(function(g){return g.caserne_id===station;});
  const name=CASERNES.find(function(s){return s.id===station;})?.nom||station;
  confirmModal((enabled?'Autoriser':'Retirer')+' l’activité de '+escHtml(login)+' pour '+escHtml(name)+' ? Les activités déjà enregistrées restent conservées.',async function(){
    if(state.busy)return;state.busy=true;
    state.grantRequests=state.grantRequests||{};state.grantRequests[login]=(state.grantRequests[login]||0)+1;
    try{
      const result=await personnelRpc('personnel_station_grant_set',{p_login:login,p_station:station,p_enabled:enabled,p_expected_revision:prior?.revision||0});
      state.grants[login]=result;personnelRefreshTrainingCard();showToast('Rattachement enregistré.','success');
    }catch(error){showToast(personnelErrorMessage(error.message),'error');await personnelLoadTrainingStations(true);}
    finally{state.busy=false;}
  });
}
function personnelTransfersCard(){
  if(!isSuperAdmin())return '';
  const rows=personnelStateForOwner().transfers.filter(function(t){return t.status==='requested';});
  return '<div style="background:#fff;border:1px solid #E5E7EB;border-radius:10px;padding:12px;margin-bottom:10px;">'
    +'<strong>Mutations à examiner · '+rows.length+'</strong><p style="font-size:12px;">La caserne de départ garde son archive ; la caserne d’accueil reçoit le dossier de carrière.</p>'
    +rows.map(function(t){return '<p style="font-size:12px;">'+escHtml([t.nom,t.prenom].filter(Boolean).join(' ')||t.login)+' · '
      +escHtml(t.source)+' → '+escHtml(t.target)+' · '+escHtml(t.effective_on)
      +' <button class="btn sm" onclick="personnelReviewTransfer(\''+t.id+'\')">Examiner</button></p>';}).join('')
    +'<button class="btn sm" onclick="personnelLoadTransfers(true)">Actualiser les demandes</button></div>';
}
async function personnelLoadTransfers(showError){
  if(!CU||!canManageUsersNow())return;
  try{
    const rows=await personnelRpc('personnel_transfers_read',{});if(!Array.isArray(rows))throw new Error('invalid_transfers');
    personnelStateForOwner().transfers=rows;
    const card=document.getElementById('sa-personnel-transfers-card');if(card)card.innerHTML=personnelTransfersCard();
  }catch(error){if(showError)showToast(personnelErrorMessage(error.message),'error');}
}
function personnelCareerMarkup(data){
  const profile=data.profile||{};
  const rows=function(items,fields){return (items||[]).map(function(item){return '<tr>'+fields.map(function(f){return '<td style="padding:5px;">'+escHtml(item[f]??'—')+'</td>';}).join('')+'</tr>';}).join('')||'<tr><td>Aucun élément enregistré.</td></tr>';};
  return '<p><strong>'+escHtml([profile.nom,profile.prenom].filter(Boolean).join(' ')||profile.l)+'</strong> · '+escHtml(profile.grade||'')+'</p>'
    +'<h4>Grades et dates d’effet</h4><table>'+rows(profile.gradeHistory,['effectiveDate','grade'])+'</table>'
    +'<h4>Arrêts et autres périodes</h4><table>'+rows(profile._personnelPeriods,['kind','start','end','cancelledFrom'])+'</table>'
    +'<h4>Passages entre casernes</h4><table>'+rows(data.visits,['source_caserne','target_caserne','effective_on','approved_by'])+'</table>'
    +'<h4>Historique des décisions</h4><table>'+rows(profile._personnelHistory,['start','status','end','actor'])+'</table>'
    +'<h4>Journal du dossier</h4><div id="personnel-career-audit">'+personnelAuditMarkup(data.audit)+'</div>'
    +'<button type="button" class="btn sm" id="personnel-career-more" '+(data.nextBefore?'':'hidden')+' onclick="personnelLoadMoreCareer()">Voir les événements précédents</button>';
}
function personnelAuditMarkup(rows){
  return (rows||[]).map(function(row){return '<div style="font-size:11px;padding:5px;border-bottom:1px solid #eee;">'
    +escHtml(row.occurred_at)+' · '+escHtml(row.caserne_id)+' · '+escHtml(row.action)+' · '+escHtml(row.actor_login)
    +'<div>'+escHtml(JSON.stringify(row.changes||{}))+'</div></div>';}).join('')||'<p>Aucun événement enregistré.</p>';
}
async function personnelOpenCareer(encodedLogin){
  if(!canManageUsersNow())return;
  const login=decodeURIComponent(encodedLogin),station=CURRENT_CASERNE_ID;
  const state=personnelStateForOwner(),request=(state.careerRequest||0)+1;state.careerRequest=request;
  document.getElementById('mt').textContent='Dossier de carrière';document.getElementById('mi').textContent='Consultation et mutation';
  document.getElementById('mb').textContent='Chargement du dossier confirmé par le serveur…';document.getElementById('mo').style.display='flex';
  try{
    const data=await personnelRpc('personnel_career_read',{p_login:login,p_station:station});
    if(personnelStateForOwner()!==state||state.careerRequest!==request||document.getElementById('mt').textContent!=='Dossier de carrière')return;
    state.career={login,station,data,review:null};
    const canTransfer=!data.profile?._personnelTransferredOut&&data.profile?.l!==CU.l&&!data.profile?._isSA;
    document.getElementById('mb').innerHTML=personnelCareerMarkup(data)+(canTransfer?
      '<hr><h4>Préparer une mutation</h4><label>Vers la caserne <select class="fi" id="personnel-transfer-target">'
        +sortedCasernesForDisplay(OP_CASERNES()).filter(function(s){return s.id!==station;}).map(function(s){return '<option value="'+s.id+'">'+escHtml(s.nom)+'</option>';}).join('')+'</select></label>'
        +'<label>Date d’effet <input class="fi" type="date" id="personnel-transfer-date" min="'+personnelLocalDate()+'" value="'+personnelLocalDate()+'"></label>'
        +'<p style="font-size:12px;">La demande sera examinée par le superadmin. La validation se fait le jour du départ, sans modifier les piquets.</p>'
        +'<button class="btn pr" id="personnel-transfer-request" onclick="personnelRequestTransfer()">Enregistrer la demande</button>':'<p>Dossier archivé, conservé en lecture.</p>')
      +'<div id="personnel-career-feedback" role="status"></div>';
  }catch(error){if(personnelStateForOwner()===state&&state.careerRequest===request&&document.getElementById('mt').textContent==='Dossier de carrière')document.getElementById('mb').textContent=personnelErrorMessage(error.message);}
}
async function personnelLoadMoreCareer(){
  const state=personnelStateForOwner(),career=state.career;if(!career?.data.nextBefore||state.busy)return;
  state.busy=true;
  try{
    const data=await personnelRpc('personnel_career_read',{p_login:career.login,p_station:career.station,p_before:career.data.nextBefore});
    if(state.career!==career)return;
    const box=document.getElementById('personnel-career-audit');if(box)box.insertAdjacentHTML('beforeend',personnelAuditMarkup(data.audit));
    career.data.nextBefore=data.nextBefore;const more=document.getElementById('personnel-career-more');if(more)more.hidden=!data.nextBefore;
  }catch(error){showToast(personnelErrorMessage(error.message),'error');}
  finally{state.busy=false;}
}
async function personnelRequestTransfer(){
  const state=personnelStateForOwner(),career=state.career;if(!career||state.busy)return;
  const target=document.getElementById('personnel-transfer-target')?.value,date=document.getElementById('personnel-transfer-date')?.value;
  if(!personnelIsoDate(date)||date<personnelLocalDate()||!target||target===career.station){showToast('Choisissez une caserne et une date valides.','warn');return;}
  const storageKey='agai_transfer_request_'+CU.l+'_'+career.login+'_'+career.station+'_'+(career.data.profile?._personnelArrivalId||'initial')+'_'+target+'_'+date;
  let actionKey;try{actionKey=localStorage.getItem(storageKey);if(!actionKey){actionKey=crypto.randomUUID();localStorage.setItem(storageKey,actionKey);}}catch(error){showToast('La demande doit pouvoir être conservée sur cet appareil avant son envoi.','error');return;}
  state.busy=true;const button=document.getElementById('personnel-transfer-request');if(button)button.disabled=true;
  try{
    let result=await personnelRpc('personnel_transfer_request',{p_login:career.login,p_target:target,p_date:date,p_action_key:actionKey});
    if(result.status==='cancelled'){
      actionKey=crypto.randomUUID();localStorage.setItem(storageKey,actionKey);
      result=await personnelRpc('personnel_transfer_request',{p_login:career.login,p_target:target,p_date:date,p_action_key:actionKey});
    }
    if(!['requested','approved'].includes(result.status))throw new Error('invalid_transfer_response');
    const feedback=document.getElementById('personnel-career-feedback');if(feedback)feedback.textContent=result.status==='approved'
      ?'Cette mutation a déjà été confirmée. Rechargez le dossier pour consulter son état actuel.':'Demande enregistrée. Aucun dossier n’a encore été transféré.';
    await personnelLoadTransfers();showToast(result.status==='approved'?'Mutation déjà confirmée.':'Demande de mutation enregistrée.','success');
  }catch(error){showToast(personnelErrorMessage(error.message),'error');}
  finally{state.busy=false;if(button)button.disabled=false;}
}
async function personnelReviewTransfer(id){
  if(!isSuperAdmin())return;
  await personnelLoadTransfers(true);
  if(!isSuperAdmin())return;
  const state=personnelStateForOwner(),transfer=state.transfers.find(function(t){return t.id===id&&t.status==='requested';});if(!transfer)return;
  const request=(state.careerRequest||0)+1;state.careerRequest=request;
  document.getElementById('mt').textContent='Examiner une mutation';document.getElementById('mi').textContent='Archive au départ et continuité du dossier à l’arrivée';
  document.getElementById('mb').textContent='Chargement…';document.getElementById('mo').style.display='flex';
  try{
    const data=await personnelRpc('personnel_career_read',{p_login:transfer.login,p_station:transfer.source});
    if(personnelStateForOwner()!==state||state.careerRequest!==request||document.getElementById('mt').textContent!=='Examiner une mutation')return;
    state.career={login:transfer.login,station:transfer.source,data,review:transfer};
    document.getElementById('mb').innerHTML='<p><strong>'+escHtml(transfer.source)+' → '+escHtml(transfer.target)+' · '+escHtml(transfer.effective_on)+'</strong></p>'
      +personnelCareerMarkup(data)+'<hr><p>Le compte et les historiques restent conservés. Les responsabilités de l’ancienne caserne sont retirées. Les piquets et validations restent inchangés.</p>'
      +(transfer.effective_on===personnelLocalDate()?'<button class="btn pr" id="personnel-transfer-approve" onclick="personnelApproveTransfer()">Valider la mutation</button>'
        :'<p>La validation sera possible le jour prévu. Si la date est dépassée, annulez cette demande et préparez-en une nouvelle.</p>')
      +'<button class="btn" onclick="personnelCancelTransfer()">Annuler la demande</button><div id="personnel-career-feedback" role="status"></div>';
  }catch(error){if(personnelStateForOwner()===state&&state.careerRequest===request&&document.getElementById('mt').textContent==='Examiner une mutation')document.getElementById('mb').textContent=personnelErrorMessage(error.message);}
}
async function personnelApproveTransfer(){
  const state=personnelStateForOwner(),career=state.career,review=career?.review;
  if(!isSuperAdmin()||!review||state.busy||review.effective_on!==personnelLocalDate())return;
  if(typeof _rcHasActivePending==='function'&&_rcHasActivePending()||typeof _rcSaving!=='undefined'&&_rcSaving||typeof _rcPulling!=='undefined'&&_rcPulling){
    showToast('Attendez la fin de la synchronisation avant de confirmer la mutation.','warn');return;
  }
  state.busy=true;const button=document.getElementById('personnel-transfer-approve');if(button)button.disabled=true;
  try{
    await personnelRpc('personnel_transfer_approve',{p_id:review.id,p_expected_updated_at:career.data.updatedAt});
    const feedback=document.getElementById('personnel-career-feedback');if(feedback)feedback.textContent='Mutation confirmée. L’archive et le dossier d’accueil sont conservés sur le serveur.';
    if(button)button.hidden=true;
    await _rcPull(true);await personnelLoadTransfers();
    if(typeof loadSuperAdminAccessAudit==='function')loadSuperAdminAccessAudit();
    showToast('Mutation confirmée, historiques conservés.','success');
  }catch(error){showToast(personnelErrorMessage(error.message),'error');}
  finally{state.busy=false;if(button)button.disabled=false;}
}
async function personnelCancelTransfer(){
  const state=personnelStateForOwner(),review=state.career?.review;if(!review||state.busy)return;
  state.busy=true;
  try{await personnelRpc('personnel_transfer_cancel',{p_id:review.id});await personnelLoadTransfers();cM();showToast('Demande annulée. Les dossiers restent inchangés.','success');}
  catch(error){showToast(personnelErrorMessage(error.message),'error');}finally{state.busy=false;}
}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function')document.addEventListener('visibilitychange',function(){
  if(!document.hidden&&CU){personnelRefreshStationPicker(true);personnelRefreshExternalRoster(true);}
});
