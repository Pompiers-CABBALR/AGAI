// === MODULE: ui.js + accueil.js ===
// ────────────────── ACCUEIL ──────────────────
function accueilInterventionStatCard(count,label,scope,status){
  const pilp=scope==='pilp';
  const canOpen=hasRight('Interventions')&&(!pilp||canSeePILP());
  const className='acc-stat'+(pilp?' pilp':' acc-stat-status')+(canOpen?' acc-stat-link':'');
  const content='<div class="acc-stat-val">'+count+'</div><div class="acc-stat-lbl">'+label+'</div>';
  return canOpen
    ?'<button type="button" class="'+className+'" onclick="openAccueilInterventionFilter(\''+scope+'\',\''+status+'\')" aria-label="Afficher : '+label+'">'+content+'</button>'
    :'<div class="'+className+'">'+content+'</div>';
}
function openAccueilInterventionFilter(scope,status){
  if(!CU||!hasRight('Interventions')||!['std','pilp'].includes(scope)
    ||!['en-attente','en-cours'].includes(status)||scope==='pilp'&&!canSeePILP())return;
  const pilp=scope==='pilp';
  const filter=document.getElementById((pilp?'pilp-':'')+'fb-'+status);
  const subtab=document.getElementById('subtab-btn-'+scope);
  const nav=document.getElementById('nav-interv');
  const row=document.getElementById(pilp?'pilp-filter-row':'intervention-filter-row');
  if(!filter||!subtab||!nav||!row)return;
  if(pilp)fltPilp=status;else flt=status;
  row.querySelectorAll('.fb').forEach(function(button){button.classList.remove('active');});
  filter.classList.add('active');
  showSubtab(scope,subtab,true);
  showT('interv',nav);
}
function accOpenEtatMajorTrainers(){
  if(!CU||CU.appRole!=='responsable_formation')return;
  const nav=document.getElementById('nav-formation');
  if(nav)showT('formation',nav);
  const button=document.getElementById('form-btn-repertoire');
  if(button)showFormTab('repertoire',button);
}
function rAccueil(){
  if(!CU)return;
  const training=document.getElementById('acc-etat-major-formation');
  if(training)training.hidden=CU.appRole!=='responsable_formation';
  if(typeof agaiChiefPhoneDutiesRender==='function')agaiChiefPhoneDutiesRender();
  if(typeof agaiChiefPhoneDutiesLoad==='function')agaiChiefPhoneDutiesLoad();
  if(typeof agaiKeyboxHomeRender==='function')agaiKeyboxHomeRender();
  if(typeof agaiStationOptionsLoad==='function')agaiStationOptionsLoad();
  const h=N().getHours();
  const salut=h>=18?'Bonsoir':h>=12?'Bon après-midi':'Bonjour';
  const prenomAff=CU.prenom||(CU.nom||CU.l);
  const elBonj=document.getElementById('acc-bonjour');
  if(elBonj)elBonj.textContent=salut+', '+prenomAff+' !';
  const jours=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
  const mois=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const d=N();
  document.getElementById('acc-date').textContent=`${jours[d.getDay()]} ${d.getDate()} ${mois[d.getMonth()]} ${d.getFullYear()}`;
  const annee=String(d.getFullYear());
  const moisStr=annee+String(d.getMonth()+1).padStart(2,'0');
  const jourStr=moisStr+String(d.getDate()).padStart(2,'0');
  // Les PILP terminées sont des interventions à part entière pour tous les
  // utilisateurs. Les copies techniques créées uniquement pour l'historique
  // sont exclues afin de ne jamais compter deux fois la même PILP.
  const ivStats=IVS.filter(iv=>!iv._isPilip&&!iv._lienPilpSourceId&&isInterventionComptabilisee(iv));
  const pilpStats=PILP_IVS.filter(isInterventionComptabilisee);
  const nbAnnee=ivStats.filter(iv=>statsInterventionInPeriod(iv,annee)).length+pilpStats.filter(iv=>statsInterventionInPeriod(iv,annee)).length;
  const nbMois=ivStats.filter(iv=>statsInterventionInPeriod(iv,moisStr)).length+pilpStats.filter(iv=>statsInterventionInPeriod(iv,moisStr)).length;
  const nbJour=ivStats.filter(iv=>statsInterventionInPeriod(iv,jourStr)).length+pilpStats.filter(iv=>statsInterventionInPeriod(iv,jourStr)).length;
  const nbAttente=IVS.filter(iv=>!iv._isPilip&&iv.s==='en-attente').length;
  const nbEnCours=IVS.filter(iv=>!iv._isPilip&&iv.s==='en-cours').length;
  const nbPilpAtt=PILP_IVS.filter(iv=>iv.s==='en-attente').length;
  const nbPilpEnCours=PILP_IVS.filter(iv=>iv.s==='en-cours').length;
  let statsHtml=`
    ${accueilInterventionStatCard(nbAttente,'En attente','std','en-attente')}
    ${accueilInterventionStatCard(nbEnCours,'En cours','std','en-cours')}
    <div class="acc-stat acc-stat-summary"><div class="acc-stat-val" style="color:var(--blu);">${nbJour}</div><div class="acc-stat-lbl">Interventions aujourd'hui</div></div>
    <div class="acc-stat acc-stat-summary"><div class="acc-stat-val">${nbMois}</div><div class="acc-stat-lbl">Ce mois de ${['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'][d.getMonth()]}</div></div>
    <div class="acc-stat acc-stat-summary"><div class="acc-stat-val">${nbAnnee}</div><div class="acc-stat-lbl">Depuis le début de l'année ${annee}</div></div>`;
  if(canSeePILP()){
    statsHtml+=accueilInterventionStatCard(nbPilpAtt,'Interventions PILP en attente','pilp','en-attente');
    statsHtml+=accueilInterventionStatCard(nbPilpEnCours,'En cours PILP','pilp','en-cours');
  }
  document.getElementById('acc-stats').innerHTML=statsHtml;
  // ── Messages astreinte ──
  try{rAccueilAstreinte();}catch(e){}
  try{rAccueilAstreinteActions();}catch(e){console.warn('[AGAI] Demandes d’astreinte indisponibles',e);}
  try{rAccueilDispoNotices();}catch(e){console.warn('[AGAI] Avis de disponibilité indisponibles',e);}
  try{if(typeof agaiNotificationsHomeLoad==='function')agaiNotificationsHomeLoad();}
  catch(e){console.warn('[AGAI] Notifications indisponibles',e);}
  try{rAccueilRapports();}catch(e){console.warn('[AGAI] Rappels de rapports indisponibles',e);}
  try{if(typeof renderHomeAdminReportBanner==='function')renderHomeAdminReportBanner();}
  catch(e){console.warn('[AGAI] Suivi des rapports indisponible',e);}
  try{rAccueilDepartsHorsCaserne();}catch(e){console.warn('[AGAI] Suivi des départs hors caserne indisponible',e);}
  try{rStatsHeader();}catch(e){}
}

function pendingAstreinteRequests(){
  if(!CU||!(isRespEquipe()||isAdminModeActive()))return [];
  const current=weekKey(getMondayOfWeek(0));
  return Object.keys(DISPO_REQUESTS||{}).filter(function(wk){return wk>=current;})
    .flatMap(function(wk){return (DISPO_REQUESTS[wk]||[]).filter(function(req){
      return req&&req.statut==='en-attente'&&(!req.caserneId||req.caserneId===CURRENT_CASERNE_ID)
        &&USERS.some(function(user){return user.l===req.login;})
        &&(req.kind!=='erreur'||CU.l===astrReplacementStrongLead(wk))
        &&dispoRequestVisibleTo(req,wk,CU.l);
    }).map(function(req){return {wk,req};});});
}
function openAccueilAstreinteRequest(wk){
  if(!pendingAstreinteRequests().some(function(item){return item.wk===wk;}))return;
  astrDispoWeek=getWeekOffset(wk);
  showT('astreintes',document.getElementById('nav-astreintes'));
  showAstrTab('dispo',document.getElementById('astr-btn-dispo'));
}
function rAccueilAstreinteActions(){
  const panel=document.getElementById('acc-astreinte-actions');
  const badge=document.getElementById('astr-requests-nav-count');
  const pending=pendingAstreinteRequests();
  if(badge){badge.style.display=pending.length?'inline-flex':'none';badge.textContent=String(pending.length);}
  if(!panel)return;
  if(!pending.length){panel.innerHTML='';return;}
  const weeks=[...new Set(pending.map(function(item){return item.wk;}))];
  panel.innerHTML='<div style="border:1px solid #C4B5FD;background:#F5F3FF;border-radius:10px;padding:10px;color:#5B21B6;">'
    +'<strong>📨 '+pending.length+' demande'+(pending.length>1?'s':'')+' d’astreinte à traiter</strong>'
    +weeks.map(function(wk){return '<button type="button" class="btn sm" style="margin:5px 5px 0 0;" onclick="openAccueilAstreinteRequest(\''+wk+'\')">Semaine du '+wk.slice(6,8)+'/'+wk.slice(4,6)+' · '+pending.filter(function(item){return item.wk===wk;}).length+'</button>';}).join('')
    +'</div>';
}

const _accDispoNoticeState={key:'',fetchedAt:0,loading:false,items:[]};
function renderAccueilDispoNotices(){
  const panel=document.getElementById('acc-dispo-notices');if(!panel)return;
  const unread=_accDispoNoticeState.items.filter(function(item){return !item.readAt;});
  if(!unread.length){panel.innerHTML='';return;}
  panel.innerHTML='<div style="border:1px solid #93C5FD;background:#EFF6FF;border-radius:10px;padding:10px;color:#1E40AF;">'
    +'<strong>📨 '+unread.length+' information'+(unread.length>1?'s':'')+' de disponibilité à lire</strong>'
    +unread.slice(0,8).map(function(item){
      const idx=_accDispoNoticeState.items.indexOf(item);
      const user=USERS.find(function(u){return u.l===item.login;});
      const label=item.kind==='remplacement'?'Remplacement'
        :item.kind==='erreur'?'Erreur de disponibilité':'Disponibilité';
      const wk=String(item.week||'');
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;padding:6px;background:#fff;border-radius:7px;">'
        +'<span>'+escHtml(label)+' · '+escHtml(user?fullName(user):item.login||'Agent')
        +' · '+escHtml(wk.length===8?wk.slice(6,8)+'/'+wk.slice(4,6):wk)
        +' · '+escHtml(item.statut||'')+'</span>'
        +'<label style="white-space:nowrap;"><input type="checkbox" aria-label="J’ai lu cette information" onchange="markAccueilDispoNoticeRead('+idx+')"/> Lu</label></div>';
    }).join('')
    +(unread.length>8?'<div style="font-size:11px;margin-top:5px;">'+(unread.length-8)+' autre(s) information(s).</div>':'')
    +'</div>';
}
async function rAccueilDispoNotices(force){
  const panel=document.getElementById('acc-dispo-notices');if(!panel)return;
  if(!CU||!isRespEquipe()||!CURRENT_CASERNE_ID||!_agaiAuthAccessToken()){
    panel.innerHTML='';_accDispoNoticeState.key='';_accDispoNoticeState.items=[];return;
  }
  const key=CURRENT_CASERNE_ID+'__'+CU.l;
  if(_accDispoNoticeState.key!==key){
    _accDispoNoticeState.key=key;_accDispoNoticeState.fetchedAt=0;
    _accDispoNoticeState.items=[];
  }
  renderAccueilDispoNotices();
  if(_accDispoNoticeState.loading||!force&&Date.now()-_accDispoNoticeState.fetchedAt<30000)return;
  _accDispoNoticeState.loading=true;
  try{
    const response=await _agaiFetchWithTimeout(SB_URL+'/rest/v1/rpc/agai_dispo_request_notices',{
      method:'POST',headers:_sbHeaders,body:'{}'
    },15000);
    if(!response.ok)return;
    const items=await response.json();
    if(_accDispoNoticeState.key===key&&Array.isArray(items)){
      _accDispoNoticeState.items=items;_accDispoNoticeState.fetchedAt=Date.now();
      renderAccueilDispoNotices();
    }
  }catch(error){console.warn('[AGAI] Avis non chargés',error);}
  finally{_accDispoNoticeState.loading=false;}
}
async function markAccueilDispoNoticeRead(index){
  const item=_accDispoNoticeState.items[index];
  if(!item||item.readAt||!CU||!isRespEquipe())return;
  try{
    const response=await _agaiFetchWithTimeout(SB_URL+'/rest/v1/rpc/agai_mark_dispo_request_read',{
      method:'POST',headers:_sbHeaders,body:JSON.stringify({
        p_request_id:item.recordId,p_signature:item.signature
      })
    },15000);
    if(!response.ok){showToast('Information modifiée ou accusé de lecture refusé.','warn');rAccueilDispoNotices(true);return;}
    const result=await response.json();
    if(result.signature===item.signature){item.readAt=result.readAt;renderAccueilDispoNotices();}
  }catch(error){
    showToast('Connexion indisponible : information non marquée comme lue.','warn');
    renderAccueilDispoNotices();
  }
}

function rAccueilDepartsHorsCaserne(){
  const el=document.getElementById('acc-offsite-departures');
  if(!el)return;
  if(typeof hasAdministrativeAccount!=='function'||!hasAdministrativeAccount()){
    el.style.display='none';el.innerHTML='';return;
  }
  const seen=new Set();
  const departures=[].concat(IVS||[],PILP_IVS||[]).filter(function(iv){
    if(!iv||!iv.id||seen.has(iv.id))return false;
    seen.add(iv.id);
    const control=iv._departGeoControle||{};
    const review=iv._departGeoReview||{};
    return operationalStartOffsiteConfirmed(control)
      &&!(review.sourceDate===control.date&&['justifie','refuse'].includes(review.status));
  }).sort(function(a,b){return String(b._departGeoControle.date).localeCompare(String(a._departGeoControle.date));});
  if(!departures.length){el.style.display='none';el.innerHTML='';return;}
  el.style.display='block';
  el.innerHTML='<div style="border:1px solid #FDBA74;background:#FFF7ED;border-radius:10px;padding:12px;color:#92400E;">'
    +'<strong>⚠️ Départs hors caserne à contrôler — '+departures.length+'</strong>'
    +departures.slice(0,5).map(function(iv){
      const control=iv._departGeoControle||{};
      const stamp=String(control.date||'');
      const parts=stamp.match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})$/);
      const when=parts?parts[3]+'/'+parts[2]+'/'+parts[1]+' '+parts[4]+':'+parts[5]:stamp;
      return '<button type="button" class="btn sm" data-id="'+escHtml(iv.id)+'" onclick="oM(this.dataset.id)" '
        +'style="display:block;text-align:left;width:100%;margin-top:6px;white-space:normal;">'
        +escHtml(interventionDisplayCallNumber(iv)||iv.id)+' · '+escHtml(iv.n||'Intervention')
        +' · '+escHtml(when)+' · '+escHtml(String(control.distanceMetres??'—'))+' m de la caserne'
        +'</button>';
    }).join('')
    +(departures.length>5?'<div style="font-size:11px;margin-top:6px;">Cinq départs affichés ; les autres restent signalés dans les interventions.</div>':'')
    +'</div>';
}

// Le suivi des comptes rendus existe depuis le début d'octobre. Le suivi de
// l'édition est indépendant et reste inactif tant que le superadmin n'a pas
// choisi sa date de départ.
const RAPPORTS_SUIVI_DEBUT='20261001';
function rapportsFinalisationDebut(){
  const value=String(CASERNE_DATA&&CASERNE_DATA._global&&CASERNE_DATA._global.reportFinalizeReminderStartDate||'');
  return /^\d{4}-\d{2}-\d{2}$/.test(value)?value.replace(/-/g,''):RAPPORTS_SUIVI_DEBUT;
}
// Ne pas afficher un état « original à éditer » tant que l'émission unique
// n'est pas verrouillée et vérifiée par le serveur entre les appareils.
const RAPPORT_EDITION_SUIVI_SECURISÉ=true;
function rapportsEditionDebut(){
  if(!RAPPORT_EDITION_SUIVI_SECURISÉ)return '';
  const state=globalThis._agaiReportEditionState;
  if(!state||state.enabled!==true)return '';
  const value=String(state.startDate||'');
  return /^\d{4}-\d{2}-\d{2}$/.test(value)?value.replace(/-/g,''):'';
}
function rapportEditionNonEmis(caserne,type,id){
  const state=globalThis._agaiReportEditionState;
  if(!state||!state.items)return false;
  const item=state.items[_rcId(caserne,type,id)];
  return !!item&&Number(item.count)===0;
}
function accueilRapportDate(iv,type){
  const depart=dernierDepartRapportPilp(iv,type);
  if(depart)return depart;
  if(typeof statsInterventionDateKey==='function')return statsInterventionDateKey(iv);
  return String(iv&&iv.h||'').replace(/\D/g,'').slice(0,8);
}
function accueilRapportNumero(iv){
  if(!iv)return '';
  const apl=interventionDisplayCallNumber(iv);
  const numeroApl=/^APL_\d{4}_\d{6,}$/.test(apl)?apl:'';
  const utConfirme=iv._numCaserne
    &&!(iv._numberingScheme==='dual-v1'&&iv.s==='terminee'&&iv._numberFinalized!==true);
  const numeroLocal=iv._isSdisPersonnelRenfort
    ?(utConfirme?'UT '+interventionDisplayUTNumber(iv):'')
    :iv._isRenfort
    ?(iv._numRenfort?'n° '+iv._numRenfort:'')
    :(utConfirme?'UT '+interventionDisplayUTNumber(iv):'');
  return [numeroLocal,numeroApl].filter(Boolean).join(' · ');
}
function accueilRapportOwner(iv,login){
  if(!iv||!login)return false;
  // Sur un renfort, agr désigne le premier agent choisi au départ, même
  // lorsqu'il n'a pas le droit « Chef d'agrès ».
  if(iv._isRenfort)return iv.agr===login||iv._agr2===login;
  return isInterventionReportChef(iv,login);
}
function collectAccueilReportReminders(login,printStart){
  const finaliser=[],editer=[];
  const seen=new Set();
  [].concat(IVS||[],PILP_IVS||[]).forEach(function(iv){
    if(!iv||!iv.id||seen.has(iv.id)||iv._lienPilpSourceId||iv._isPilip)return;
    seen.add(iv.id);
    const key=accueilRapportDate(iv);
    if(iv.s!=='terminee'||!accueilRapportOwner(iv,login))return;
    const numero=accueilRapportNumero(iv);
    const label=(iv._isRenfort?'Renfort':'Intervention')+' · '+(numero?numero+' · ':'')
      +(iv.n||iv.id)+(iv.com?' — '+iv.com:'');
    const item={kind:'iv',id:iv.id,label,date:key};
    if(key>=rapportsFinalisationDebut()&&!iv._crValide)finaliser.push(Object.assign({stage:'finaliser'},item));
    if(printStart&&key>=printStart&&iv._crValide
       &&rapportEditionNonEmis(CURRENT_CASERNE_ID,isPilpIntervention(iv)?'pilp':'iv',iv.id))
      editer.push(Object.assign({stage:'editer'},item));
  });
  if(printStart){
    (actGetData()||[]).forEach(function(a){
      if(!a||a.auteur!==login||String(a.date||'').replace(/-/g,'')<printStart||!a.cr)return;
      if(rapportEditionNonEmis(CURRENT_CASERNE_ID,'activite',a.id))
        editer.push({kind:'act',stage:'editer',id:a.id,label:'Activité · '+(a.type||a.id),date:String(a.date||'').replace(/-/g,'')});
    });
    (fmpaGetData()||[]).forEach(function(f){
      if(!f||f.auteur!==login||String(f.date||'').replace(/-/g,'')<printStart)return;
      if(rapportEditionNonEmis(CURRENT_CASERNE_ID,'fmpa',f.id))
        editer.push({kind:'fmpa',stage:'editer',id:f.id,label:'Formation · '+(f.theme||f.id),date:String(f.date||'').replace(/-/g,'')});
    });
  }
  const byDate=function(a,b){return a.date.localeCompare(b.date)||a.label.localeCompare(b.label,'fr');};
  return {finaliser:finaliser.sort(byDate),editer:editer.sort(byDate)};
}
function ouvrirAccueilRappelRapport(button){
  if(!button)return;
  const kind=button.dataset.kind,id=button.dataset.id,stage=button.dataset.stage;
  if(kind==='iv'){
    showT('interv',document.getElementById('nav-interv'));
    if(stage==='editer'){
      if(canOpenInterventionPdfOnThisDevice())voirRapportIntervention(id);
      else oM(id);
    }else showCompteRenduModal(id);
  }else if(kind==='act'){
    showT('activite',document.getElementById('nav-activite'));
    actVoirDetail(id);
  }else if(kind==='fmpa'){
    if(hasFormationRight())showT('formation',document.getElementById('nav-formation'));
    fmpaVoirDetail(id);
  }
}
let _accueilRapportsPanel=null;
function accueilRapportsPanelState(){
  if(!CU){_accueilRapportsPanel=null;return null;}
  if(!_accueilRapportsPanel||_accueilRapportsPanel.owner!==CU
    ||_accueilRapportsPanel.login!==CU.l||_accueilRapportsPanel.station!==CURRENT_CASERNE_ID)
    _accueilRapportsPanel={owner:CU,login:CU.l,station:CURRENT_CASERNE_ID,expanded:false,rendered:false};
  return _accueilRapportsPanel;
}
function accueilRapportsToggle(){
  const state=accueilRapportsPanelState();if(!state)return;
  if(!state.rendered)rAccueilRapports(true);
  state.expanded=!state.expanded;
  const panel=document.getElementById('acc-rapports'),button=document.getElementById('acc-rapports-toggle');
  if(panel)panel.hidden=!state.expanded;
  if(button){button.setAttribute('aria-expanded',String(state.expanded));button.focus();}
}
function rAccueilRapports(renderOnly){
  const el=document.getElementById('acc-rapports');
  const state=accueilRapportsPanelState();
  if(!el||!state)return;
  const start=rapportsEditionDebut();
  const items=collectAccueilReportReminders(CU.l,start);
  const total=items.finaliser.length+items.editer.length;
  const badge=document.getElementById('acc-rapports-count'),toggle=document.getElementById('acc-rapports-toggle');
  if(badge)badge.textContent=String(total);
  if(toggle){toggle.setAttribute('aria-expanded',String(state.expanded));toggle.setAttribute('aria-label','Mes rapports : '+total+' à faire');}
  state.rendered=true;el.hidden=!state.expanded;
  const line=function(item){
    return '<button type="button" class="btn" data-kind="'+escHtml(item.kind)+'" data-stage="'+escHtml(item.stage)+'" data-id="'+escHtml(item.id)+'" onclick="ouvrirAccueilRappelRapport(this)" '
      +'style="display:block;width:100%;text-align:left;margin-top:6px;white-space:normal;overflow-wrap:anywhere;">'
      +escHtml(item.label)+'</button>';
  };
  el.innerHTML='<section style="background:#fff;border:1px solid var(--brd);border-radius:12px;padding:14px;">'
    +(items.finaliser.length?'<h3 style="font-size:13px;font-weight:700;margin:0 0 7px;">À finaliser · '+items.finaliser.length+'</h3>'+items.finaliser.map(line).join(''):'')
    +(RAPPORT_EDITION_SUIVI_SECURISÉ&&start?items.editer.length?'<h3 style="font-size:13px;font-weight:700;margin:12px 0 7px;">À éditer · '+items.editer.length+'</h3>'+items.editer.map(line).join(''):'':'')
    +(!total?'<p style="margin:0;font-size:12px;color:var(--t2);">Aucun rapport à faire.</p>':'')
    +'</section>';
  if(!renderOnly&&typeof reportEditionScheduleHomeStatus==='function')reportEditionScheduleHomeStatus();
}

// ────────────────── MESSAGES ASTREINTE ACCUEIL ──────────────────
function rAccueilAstreinte(){
  const el=document.getElementById('acc-astreinte-msg');
  if(!el||!CU)return;
  // Les synchronisations redessinent l'accueil : conserver les volets ouverts.
  const expandedCards=new Set(Array.from(el.querySelectorAll('details.acc-agenda-card[open]'))
    .map(function(card){return card.querySelector('.acc-agenda-title')?.textContent||'';}));
  // Pas de messages pour le chef de corps (pas d'astreintes)
  if(GLOBAL_ROLE==='chef_corps'){el.innerHTML='';return;}

  const now=N();
  const wk=weekKey(getMondayOfWeek(0));
  const gran=ASTR_CONFIG.granularity||60;
  const slotsParJour=Math.floor(1440/gran);
  const nowMin=now.getHours()*60+now.getMinutes();
  const dowJS=now.getDay(); // 0=dim
  const jourActuel=JOURS_FULL[dowJS===0?6:dowJS-1]; // 0=lun..6=dim
  const jourActuelIdx=dowJS===0?6:dowJS-1;

  const msgs=[];

  // ── 1. DISPONIBILITÉS ──────────────────────────────────────
  const dispoSemaine=DISPOS[wk]?.[CU.l]||{};
  const aNDispos=Object.values(dispoSemaine).some(function(v){return v===true;});

  if(!aNDispos){
    msgs.push({
      type:'warn',
      scope:'dispo',
      summary:'Aucune saisie cette semaine',
      text:'Aucune disponibilité saisie cette semaine.'
    });
  }

  // Trouver le créneau dispo actuel ou prochain
  // Chercher le prochain bloc contigu de dispos (en partant de maintenant)
  function slotToMinOfDay(s){return ((astrScheduleForWeek(wk).weekStartHour*60)+s*gran)%1440;}
  function slotAbsMin(dayIdx,slotIdx){
    // Minutes absolues depuis lundi 00h00
    // Sans %1440 pour garder les slots après minuit dans le bon jour
    const startHour=astrScheduleForWeek(wk).weekStartHour;
    const rawMin=startHour*60+slotIdx*gran;
    const dayOffset=Math.floor(rawMin/1440);
    return (dayIdx+dayOffset)*1440+(rawMin%1440);
  }
  // nowAbsMin : minutes absolues depuis le lundi 00h00
  const nowAbsMin=jourActuelIdx*1440+nowMin;

  // Construire liste de tous les slots dispos triés par temps absolu
  const slotsDispos=[];
  for(let d=0;d<7;d++){
    for(let s=0;s<slotsParJour;s++){
      if(dispoSemaine[`${d}_${s}`]===true){
        slotsDispos.push({d,s,abs:slotAbsMin(d,s)});
      }
    }
  }
  slotsDispos.sort(function(a,b){return a.abs-b.abs;});

  // Trouver le bloc contigu qui contient maintenant ou le prochain
  function formatSlotTime(d,s){
    const startHour=astrScheduleForWeek(wk).weekStartHour;
    const totalMin=(startHour*60+s*gran)%1440;
    return pad(Math.floor(totalMin/60))+'h'+((totalMin%60)?pad(totalMin%60):'');
  }
  function jourLabel2(d){
    const dowIdx=(((ASTR_CONFIG.weekStartDay||1)+d)%7);
    return JOURS_FULL[dowIdx===0?6:dowIdx-1];
  }

  // Grouper les slots en blocs contigus
  function grouperBlocs(slots){
    if(!slots.length)return [];
    const blocs=[];
    let debut=slots[0],fin=slots[0];
    for(let i=1;i<slots.length;i++){
      const prev=slots[i-1],cur=slots[i];
      // Contigu si la différence = gran minutes
      if(cur.abs-prev.abs<=gran){
        fin=cur;
      } else {
        blocs.push({debut,fin});
        debut=cur;fin=cur;
      }
    }
    blocs.push({debut,fin});
    return blocs;
  }

  const blocs=grouperBlocs(slotsDispos);

  // Bloc actuel = bloc dont debut.abs <= nowAbsMin <= fin.abs+gran
  const blocActuel=blocs.find(function(b){
    return b.debut.abs<=nowAbsMin&&nowAbsMin<b.fin.abs+gran;
  });
  const blocProchain=!blocActuel?blocs.find(function(b){return b.debut.abs>nowAbsMin;}):null;

  function formatBlocMsg(b,prefixe){
    const startHour=astrScheduleForWeek(wk).weekStartHour;

    // Heure du début d'un slot
    function slotHeure(s){
      const totalMin=(startHour*60+s*gran)%1440;
      return pad(Math.floor(totalMin/60))+'h'+(totalMin%60?pad(totalMin%60):'');
    }
    // Heure de fin = début du slot suivant
    function slotHeureFin(s){
      const totalMin=startHour*60+(s+1)*gran;
      const h=Math.floor((totalMin%1440)/60);
      const m=totalMin%60;
      return pad(h)+'h'+(m?pad(m):'');
    }
    // Date de fin : déborde sur le jour suivant si totalMin > 1440 (pas exactement 1440)
    // Avec startHour=8 : dernier slot finit à 1920min → 1920%1440=480=08h, jour+1 = correct
    // Avec startHour=0 : dernier slot finit à 1440min → 1440%1440=0=00h, même jour = correct
    function dateFinIdx(dayIdx,s){
      const totalMin=startHour*60+(s+1)*gran;
      return totalMin>1440?dayIdx+1:dayIdx;
    }

    // Date réelle du jour de début (en tenant compte du weekStartDay)
    function jourDate(dayIdx){
      const mon=getMondayOfWeek(0);
      const dt=new Date(mon);
      // weekStartDay: 1=lundi. Si startDay=1 (lundi), dayIdx=0=lundi, dayIdx=6=dimanche
      const startDayOffset=(ASTR_CONFIG.weekStartDay||1)-1; // 0 pour lundi
      dt.setDate(dt.getDate()+startDayOffset+dayIdx);
      return dt;
    }
    const dtDebut=jourDate(b.debut.d);
    const hDebut=slotHeure(b.debut.s);
    const hFin=slotHeureFin(b.fin.s);
    const finDayIdx=dateFinIdx(b.fin.d,b.fin.s);
    const dtFin=jourDate(finDayIdx);

    const memeJour=dtDebut.toDateString()===dtFin.toDateString();
    const jourCourt=function(dt){
      return ['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'][dt.getDay()]
        +' '+dt.getDate()+'/'+(dt.getMonth()+1);
    };

    if(prefixe==='actuel'){
      return {
        summary:'En cours · jusqu’à '+(dtFin.toDateString()===now.toDateString()?'':jourCourt(dtFin)+' ')+hFin,
        text:'En cours · '+jourCourt(dtDebut)+' '+hDebut
          +(memeJour?'–'+hFin:' → '+jourCourt(dtFin)+' '+hFin)
      };
    } else {
      return {
        summary:'Prochaine · '+jourCourt(dtDebut)+' '+hDebut
          +(memeJour?'–'+hFin:' → '+jourCourt(dtFin)+' '+hFin),
        text:'À venir · '+jourCourt(dtDebut)+' '+hDebut
          +(memeJour?'–'+hFin:' → '+jourCourt(dtFin)+' '+hFin)
      };
    }
  }

  if(blocActuel){
    msgs.push({type:'info',scope:'dispo',...formatBlocMsg(blocActuel,'actuel')});
  } else if(blocProchain&&aNDispos){
    msgs.push({type:'info',scope:'dispo',...formatBlocMsg(blocProchain,'prochain')});
  }

  // ── 2. PIQUETS ─────────────────────────────────────────────
  const piquetsSemaine=visiblePiquetsForWeek(wk);

  // Helper : est-ce que l'agent est dans ce piquet, et quel est son rôle et ses heures ?
  function agentDansPiquet(p,login){
    if(p.membres&&p.membres.length){
      const m=p.membres.find(function(x){return x.login===login;});
      if(m)return {role:m.role,hDebut:m.hDebut||p.debut,hFin:m.hFin||p.fin};
      return null;
    }
    // Fallback ancien format
    if(p.chefAgres===login)return {role:"Chef d'agr\u00e8s",hDebut:p.debut,hFin:p.fin};
    if(p.conducteur===login)return {role:'Conducteur',hDebut:p.debut,hFin:p.fin};
    if(p.chefEquipe===login)return {role:"Chef d'\u00e9quipe",hDebut:p.debut,hFin:p.fin};
    if(p.stagiaire===login)return {role:'\u00c9quipier',hDebut:p.debut,hFin:p.fin};
    return null;
  }
  function piquetAgendaRange(p,m){
    const jourIdx=JOURS_FULL.indexOf(p.jour);
    const debut=timeToMin(m.hDebut),fin=timeToMin(m.hFin);
    const startHour=astrScheduleForWeek(wk).weekStartHour*60;
    const effectifIdx=(jourIdx+(debut<startHour?1:0))%7;
    const finIdx=(effectifIdx+(fin<=debut?1:0))%7;
    const jourDebut=JOURS_FULL[effectifIdx].toLowerCase();
    return jourDebut+' '+m.hDebut
      +(fin<=debut?' → '+JOURS_FULL[finIdx].toLowerCase()+' '+m.hFin:'–'+m.hFin);
  }

  const piquetsAgent=piquetsSemaine.filter(function(p){return agentDansPiquet(p,CU.l)!==null;});

  // Piquet(s) actuel(s) — basé sur les heures individuelles de l'agent
  const piquetsActuels=piquetsAgent.filter(function(p){
    const jourIdx=JOURS_FULL.indexOf(p.jour);
    if(jourIdx<0)return false;
    const m=agentDansPiquet(p,CU.l);
    const dMin=timeToMin(m.hDebut),fMin=timeToMin(m.hFin);
    const overnight=fMin<=dMin;
    const startH=astrScheduleForWeek(wk).weekStartHour*60;
    // Si hDebut < startHour → appartient au jour suivant dans le planning
    const effectifJourIdx=dMin<startH?jourIdx+1:jourIdx;
    if(overnight){
      if(effectifJourIdx===jourActuelIdx&&nowMin>=dMin)return true;
      if((effectifJourIdx+1)%7===jourActuelIdx&&nowMin<fMin)return true;
    } else {
      if(effectifJourIdx===jourActuelIdx&&nowMin>=dMin&&nowMin<fMin)return true;
    }
    return false;
  });

  piquetsActuels.forEach(function(p){
    const m=agentDansPiquet(p,CU.l);
    const overnight=timeToMin(m.hFin)<=timeToMin(m.hDebut);
    const depart=piquetDepartureLabel(p.engin);
    msgs.push({
      type:'success',
      scope:'piquet',
      summary:depart+' · en cours jusqu’à '+(overnight?'demain ':'')+m.hFin,
      text:depart+' · '+piquetAgendaRange(p,m)
    });
  });

  // Piquet(s) prochain(s) (dans les 48h)
  const piquetsProchains=piquetsAgent.filter(function(p){
    if(piquetsActuels.includes(p))return false;
    const jourIdx=JOURS_FULL.indexOf(p.jour);if(jourIdx<0)return false;
    const m=agentDansPiquet(p,CU.l);
    const startH=astrScheduleForWeek(wk).weekStartHour*60;
    const dMin=timeToMin(m.hDebut);
    const effectifJourIdx=dMin<startH?jourIdx+1:jourIdx;
    const pAbsMin=effectifJourIdx*1440+dMin;
    return pAbsMin>nowAbsMin&&pAbsMin-nowAbsMin<=2880;
  }).sort(function(a,b){
    const ma=agentDansPiquet(a,CU.l),mb=agentDansPiquet(b,CU.l);
    const startH=astrScheduleForWeek(wk).weekStartHour*60;
    const ia=(JOURS_FULL.indexOf(a.jour)+(timeToMin(ma.hDebut)<startH?1:0))*1440+timeToMin(ma.hDebut);
    const ib=(JOURS_FULL.indexOf(b.jour)+(timeToMin(mb.hDebut)<startH?1:0))*1440+timeToMin(mb.hDebut);
    return ia-ib;
  });

  piquetsProchains.forEach(function(p){
    const m=agentDansPiquet(p,CU.l);
    const depart=piquetDepartureLabel(p.engin);
    msgs.push({
      type:'next',
      scope:'piquet',
      summary:depart+' · '+piquetAgendaRange(p,m),
      text:depart+' · '+piquetAgendaRange(p,m)
    });
  });

  // ── 3. PORTABLE D'ASTREINTE ───────────────────────────────
  const telephoneDuty=astrTelActiveDuty(now);
  function shortAgendaDateTime(value){
    const date=new Date(value);
    if(!Number.isFinite(date.getTime()))return'—';
    const jour=['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'][date.getDay()];
    return jour+' '+date.getDate()+'/'+(date.getMonth()+1)+' '
      +pad(date.getHours())+'h'+(date.getMinutes()?pad(date.getMinutes()):'');
  }
  const telephoneOwner=telephoneDuty?astrTelDutyOwnerName(telephoneDuty):'';
  msgs.push({
    type:telephoneDuty?(telephoneDuty.mode==='forward'?'forward':'telephone'):'warn',
    scope:'telephone',
    summary:telephoneDuty?telephoneOwner+' · '+shortAgendaDateTime(telephoneDuty.start)
      +' → '+shortAgendaDateTime(telephoneDuty.end):'Aucune astreinte en cours',
    text:telephoneDuty?telephoneOwner+' : du '+astrTelDutyDateLabel(telephoneDuty.start)
      +' au '+astrTelDutyDateLabel(telephoneDuty.end)+'.':astrTelDutyLabel(telephoneDuty)
  });

  // ── Rendu compact : une carte Disponibilité + une carte Piquet.
  // Le détail reste accessible en touchant la carte, sans repousser les
  // informations d'intervention vers le bas de l'écran d'accueil.
  const colors={
    warn:{bg:'#FEF9C3',border:'#F59E0B',icon:'&#x26A0;&#xFE0F;',color:'#713F12'},
    info:{bg:'#EFF6FF',border:'#3B82F6',icon:'&#x1F4C5;',color:'#1E3A5F'},
    telephone:{bg:'#F0FDFA',border:'#0F766E',icon:'&#x260E;&#xFE0F;',color:'#115E59'},
    success:{bg:'#F0FDF4',border:'#22C55E',icon:'&#x2705;',color:'#14532D'},
    next:{bg:'#F3EAF8',border:'#A855F7',icon:'&#x1F51C;',color:'#4A1D6D'},
    forward:{bg:'#FAF5FF',border:'#7C3AED',icon:'&#x21AA;&#xFE0F;',color:'#581C87'},
    piquet:{bg:'#F3E8FF',border:'#7E22CE',icon:'&#x1F692;',color:'#581C87'},
  };
  function renderAgendaCard(scope,title,emptyText,defaultType){
    const items=msgs.filter(function(m){return m.scope===scope;});
    const first=items[0]||{type:defaultType,text:emptyText,
      summary:scope==='dispo'?'Aucune prochaine disponibilité':scope==='piquet'?'Aucun piquet sous 48 h':emptyText};
    const c=scope==='piquet'?colors.piquet:(colors[first.type]||colors[defaultType]||colors.info);
    const details=items.length?items:[first];
    return '<details class="acc-agenda-card" style="--agenda-bg:'+c.bg+';--agenda-color:'+c.border+';--agenda-text:'+c.color+';">'
      +'<summary title="'+escHtml(first.text)+'"><span class="acc-agenda-icon">'+c.icon+'</span>'
      +'<span class="acc-agenda-main"><div class="acc-agenda-title">'+title+'</div>'
      +'<div class="acc-agenda-summary">'+escHtml(first.summary||first.text)+'</div></span>'
      +'<span class="acc-agenda-more">▼</span></summary>'
      +'<div class="acc-agenda-details">'+details.map(function(m){
        const mc=colors[m.type]||c;
        return '<div class="acc-agenda-detail"><span style="margin-right:4px;">'+mc.icon+'</span>'+escHtml(m.text)+'</div>';
      }).join('')+'</div></details>';
  }
  el.innerHTML='<div style="margin-bottom:8px;">'+renderAgendaCard('telephone','Astreinte téléphonique','Aucune astreinte téléphonique renseignée.','warn')+'</div>'
    +'<div class="acc-agenda-grid">'
    +renderAgendaCard('dispo','Disponibilité','Aucune prochaine disponibilité renseignée.','warn')
    +renderAgendaCard('piquet','Piquet','Aucun piquet sous 48 h.','next')
    +'</div>';
  if((typeof isSuperAdmin==='function'&&isSuperAdmin())
    ||(telephoneDuty&&telephoneDuty.mode==='person'&&telephoneDuty.login===CU.l)){
    const todayStart=new Date(now);
    todayStart.setHours(astrScheduleForWeek(wk).weekStartHour,0,0,0);
    if(now<todayStart){
      todayStart.setDate(todayStart.getDate()-1);
      const startWeek=todayStart.getDay()===0&&now.getDay()===1
        ?weekKey(getMondayOfWeek(-1)):wk;
      todayStart.setHours(astrScheduleForWeek(startWeek).weekStartHour,0,0,0);
    }
    const todayEnd=new Date(todayStart);todayEnd.setDate(todayEnd.getDate()+1);
    const endWeek=todayEnd.getDay()===1
      ?weekKey(getMondayOfWeek(now.getDay()===1?0:1)):wk;
    todayEnd.setHours(astrScheduleForWeek(endWeek).weekStartHour,0,0,0);
    const weeks=[weekKey(getMondayOfWeek(-1)),wk];
    const rows=[];
    weeks.forEach(function(week){
      const base=new Date(Number(week.slice(0,4)),Number(week.slice(4,6))-1,Number(week.slice(6,8)));
      const startMinute=astrScheduleForWeek(week).weekStartHour*60;
      visiblePiquetsForWeek(week).forEach(function(p){
        const dayIdx=JOURS_FULL.indexOf(p.jour);
        if(dayIdx<0||!p.debut||!p.fin)return;
        const from=timeToMin(p.debut),to=timeToMin(p.fin);
        const start=new Date(base);start.setDate(base.getDate()+dayIdx+(from<startMinute?1:0));
        start.setHours(Math.floor(from/60),from%60,0,0);
        const end=new Date(start);end.setMinutes(end.getMinutes()+(to<=from?to+1440-from:to-from));
        if(start>=todayEnd||end<=todayStart||end<=now)return;
        const displayStart=new Date(Math.max(start.getTime(),todayStart.getTime()));
        const displayEnd=new Date(Math.min(end.getTime(),todayEnd.getTime()));
        const clock=function(date){return pad(date.getHours())+':'+pad(date.getMinutes());};
        const name=function(login){const user=USERS.find(function(u){return u.l===login;});return user?fullNameAff(user):login||'—';};
        const depart=piquetDepartureLabel(p.engin);
        const rank=/1er départ/.test(depart)?'first':/2e départ/.test(depart)?'second':'other';
        const current=start<=now&&end>now;
        const members=Array.isArray(p.membres)&&p.membres.length?p.membres:[
          {role:"Chef d'agrès",login:p.chefAgres,hDebut:p.debut,hFin:p.fin},
          {role:'Conducteur',login:p.conducteur,hDebut:p.debut,hFin:p.fin},
          p.chefEquipe?{role:"Chef d'équipe",login:p.chefEquipe,hDebut:p.debut,hFin:p.fin}:null,
          p.stagiaire?{role:'Équipier',login:p.stagiaire,hDebut:p.debut,hFin:p.fin}:null
        ].filter(function(member){return member&&member.login;});
        const crew=members.map(function(m){
          const role=String(m.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
          const shortRole=role.includes('agres')?'CA':role.includes('conducteur')?'Cond.':role.includes('equipe')?'CE':'Éq.';
          const from=String(m.hDebut||p.debut),to=String(m.hFin||p.fin);
          const memberStart=new Date(start);
          const fromMinute=timeToMin(from),toMinute=timeToMin(to);
          memberStart.setHours(Math.floor(fromMinute/60),fromMinute%60,0,0);
          if(memberStart<start)memberStart.setDate(memberStart.getDate()+1);
          const memberEnd=new Date(memberStart);
          memberEnd.setHours(Math.floor(toMinute/60),toMinute%60,0,0);
          if(memberEnd<=memberStart)memberEnd.setDate(memberEnd.getDate()+1);
          return {role:shortRole,name:name(m.login),hours:from+'–'+to,partial:from!==p.debut||to!==p.fin,
            present:memberStart<=now&&memberEnd>now};
        });
        const partialNote=piquetPresenceWarning(p);
        rows.push({time:start.getTime(),end:displayEnd.getTime(),rank:rank,current:current,
          label:(current?'En cours · ':'À venir · ')+clock(displayStart)+'–'+clock(displayEnd),
          crew:crew,
          notice:partialNote||((!p.chefAgres||!p.conducteur)?'Départ non garanti':crew.some(function(m){return m.partial;})?'Horaires individuels différents':'')});
      });
    });
    rows.sort(function(a,b){return Number(b.current)-Number(a.current)||a.time-b.time||a.label.localeCompare(b.label,'fr');});
    const groups=[{rank:'first',title:'1er départ'},{rank:'second',title:'2e départ'},{rank:'other',title:'Autres départs'}];
    const activeRows=rows.filter(function(row){return row.current;});
    const nextTime=rows.filter(function(row){return !row.current;})
      .reduce(function(earliest,row){return Math.min(earliest,row.time);},Infinity);
    const focus=activeRows.length?activeRows:rows.filter(function(row){return row.time===nextTime;});
    const shortTime=function(value){
      const date=new Date(value);
      return pad(date.getHours())+'h'+(date.getMinutes()?pad(date.getMinutes()):'');
    };
    const sameDate=function(a,b){return a.toDateString()===b.toDateString();};
    const focused=groups.map(function(group){return focus.find(function(row){return row.rank===group.rank;});})
      .filter(Boolean);
    const daySummary=focused.length
      ?(activeRows.length?'En cours · ':'À venir · ')
        +focused.slice(0,2).map(function(row){
          const title=groups.find(function(group){return group.rank===row.rank;}).title;
          if(activeRows.length){
            const end=new Date(row.end);
            return title+' jusqu’à '+(sameDate(end,now)?'':'demain ')+shortTime(row.end);
          }
          const start=new Date(row.time);
          const end=new Date(row.end);
          return title+' '+(sameDate(start,now)?'':'demain ')
            +shortTime(row.time)
            +(sameDate(start,end)?'–':' → '+(sameDate(end,now)?'':'demain '))
            +shortTime(row.end);
        }).join(' · ')+(focused.length>2?' · +'+(focused.length-2):'')
      :'Aucun piquet en cours ou à venir';
    const liveCrews=activeRows.length?'<div class="acc-day-piquet-live-grid">'+groups.slice(0,2).map(function(group){
      const row=activeRows.find(function(item){return item.rank===group.rank;});
      const present=row?row.crew.filter(function(member){return member.present&&member.name!=='—';}):[];
      const missing=row?['CA','Cond.'].filter(function(role){return !present.some(function(member){return member.role===role;});}):[];
      return '<div class="acc-day-piquet-live">'
        +'<div class="acc-day-piquet-live-title">'+group.title+'</div>'
        +(row?'<div class="acc-day-piquet-live-hours">Jusqu’à '+(sameDate(new Date(row.end),now)?'':'demain ')+shortTime(row.end)+'</div>':'')
        +(row?present.map(function(member){return '<div class="acc-day-piquet-live-member">'
          +escHtml(member.role)+' · '+escHtml(member.name)+'</div>';}).join('')
          +missing.map(function(role){return '<div class="acc-day-piquet-live-missing">'
            +role+' · non couvert</div>';}).join('')
          :'<div class="acc-day-piquet-live-empty">Aucun équipage en cours</div>')
        +'</div>';
    }).join('')+'</div>':'';
    function renderDayPiquet(row){
      return '<div class="acc-day-piquet-slot">'
        +'<div class="acc-day-piquet-time">'+escHtml(row.label)+'</div>'
        +row.crew.map(function(member){return '<div class="acc-day-piquet-member">'
          +'<span>'+escHtml(member.role)+' · '+escHtml(member.name)+'</span>'
          +(member.partial?'<strong class="acc-day-piquet-hours">'+escHtml(member.hours)+'</strong>':'')
          +'</div>';}).join('')
        +(row.notice?'<div class="acc-day-piquet-notice">⚠ '+escHtml(row.notice)+'</div>':'')
        +'</div>';
    }
    const groupedHtml=rows.length?'<div class="acc-day-piquet-grid">'+groups.map(function(group){
      const items=rows.filter(function(row){return row.rank===group.rank;});
      if(group.rank==='other'&&!items.length)return '';
      return '<section class="acc-day-piquet-column'+(group.rank==='other'?' other':'')+'">'
        +'<div class="acc-day-piquet-heading">'+group.title+'</div>'
        +(items.length?items.map(renderDayPiquet).join(''):'<div class="acc-day-piquet-empty">Aucun piquet restant</div>')
        +'</section>';
    }).join('')+'</div>':'';
    el.innerHTML+='<details class="acc-agenda-card" style="margin-top:8px;--agenda-bg:#FFF1E8;--agenda-color:#C2410C;--agenda-text:#7C2D12;">'
      +'<summary><span class="acc-agenda-icon">🚒</span><span class="acc-agenda-main"><div class="acc-agenda-title">Piquets du jour</div>'
      +'<div class="acc-agenda-summary">'+escHtml(daySummary)+'</div>'+liveCrews+'</span><span class="acc-agenda-more">▼</span></summary>'
      +'<div class="acc-agenda-details">'+(groupedHtml||'Aucun piquet restant pour cette journée d’astreinte.')+'</div></details>';
  }
  el.querySelectorAll('details.acc-agenda-card').forEach(function(card){
    if(expandedCards.has(card.querySelector('.acc-agenda-title')?.textContent||''))card.open=true;
  });
}

// ── Toast notification (remplace alert() natif) ──
function showToast(msg, type, durationMs){
  type=type||'info';
  const colors={info:'#3B82F6',success:'#22C55E',warn:'#F59E0B',error:'#E24B4A'};
  const icons={info:'&#x2139;&#xFE0F;',success:'&#x2705;',warn:'&#x26A0;&#xFE0F;',error:'&#x274C;'};
  let t=document.getElementById('app-toast');
  if(!t){t=document.createElement('div');t.id='app-toast';
    t.style.cssText='position:fixed;bottom:24px;left:50%;transform:translateX(-50%) translateY(80px);background:#1c1c1e;color:#fff;padding:10px 18px;border-radius:12px;font-size:13px;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,.3);transition:transform .3s,opacity .3s;opacity:0;max-width:90vw;text-align:center;border-left:4px solid '+colors[type]+';';
    document.body.appendChild(t);}
  t.style.borderLeftColor=colors[type];
  t.innerHTML=icons[type]+' '+msg;
  t.style.opacity='1';t.style.transform='translateX(-50%) translateY(0)';
  clearTimeout(t._timer);
  t._timer=setTimeout(function(){t.style.opacity='0';t.style.transform='translateX(-50%) translateY(80px)';},durationMs||3000);
}

// ── Modale de confirmation (remplace confirm() natif) ──
function confirmModal(msg, onOk, onCancel){
  document.getElementById('mt').textContent='Confirmation';
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML=
    '<div style="padding:8px 0;">'
    +'<div style="font-size:13px;color:var(--t);margin-bottom:16px;line-height:1.5;">'+msg+'</div>'
    +'<div class="brow">'
    +'<button class="btn pr sm" id="confirm-ok-btn">Confirmer</button>'
    +'<button class="btn sm" onclick="cM()">Annuler</button>'
    +'</div></div>';
  document.getElementById('mo').style.display='flex';
  document.getElementById('confirm-ok-btn').onclick=function(){cM();if(onOk)onOk();};
}

// Une clôture exige deux gestes volontaires, distincts du défilement de la fiche.
function operationalCloseSnapshot(iv){
  return JSON.stringify([iv&&iv.s,iv&&iv._statusRevision,iv&&iv._serverRevision,iv&&iv.agr,iv&&iv._hDebut,iv&&iv.eng]);
}
function requestOperationalCloseConfirmation(iv,details,onConfirm){
  if(!iv||typeof onConfirm!=='function')return;
  const snapshot=operationalCloseSnapshot(iv);
  const mo=document.getElementById('mo'),title=document.getElementById('mt'),info=document.getElementById('mi'),body=document.getElementById('mb');
  if(!mo||!title||!info||!body)return;
  title.textContent='Vérifier avant de clôturer';
  info.textContent='Aucune clôture ne sera enregistrée sans votre confirmation.';
  body.innerHTML='<div style="padding:8px 0;line-height:1.5;">'
    +'<div style="font-weight:700;margin-bottom:8px;">'+escHtml(iv.n||'Intervention')+'</div>'
    +'<div style="font-size:12px;margin-bottom:12px;">'+escHtml(interventionDisplayCallNumber(iv)||iv.id||'')+' · '+escHtml(iv.addr||'')+'</div>'
    +'<div id="operational-close-details" style="font-size:12px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;margin-bottom:14px;"></div>'
    +'<label style="display:flex;align-items:flex-start;gap:9px;padding:12px;border:1px solid #F59E0B;border-radius:8px;margin-bottom:14px;cursor:pointer;">'
    +'<input type="checkbox" id="operational-close-check" style="margin-top:3px;accent-color:#B91C1C;">'
    +'<span>J’ai vérifié l’intervention, le véhicule et l’heure de retour. Je veux réellement la clôturer.</span></label>'
    +'<div class="brow" style="gap:8px;"><button type="button" class="btn sm" id="operational-close-cancel">Annuler — ne rien changer</button>'
    +'<button type="button" class="btn sm" id="operational-close-confirm" disabled style="background:#B91C1C;color:#fff;opacity:.45;">Clôturer définitivement</button></div></div>';
  document.getElementById('operational-close-details').textContent=String(details||'');
  mo.style.display='flex';
  const panel=mo.querySelector('.mod');if(panel)panel.scrollTop=0;
  const check=document.getElementById('operational-close-check'),confirm=document.getElementById('operational-close-confirm');
  confirm.disabled=true;
  check.onchange=function(){confirm.disabled=!check.checked;confirm.style.opacity=check.checked?'1':'.45';};
  document.getElementById('operational-close-cancel').onclick=function(){cM();};
  confirm.onclick=function(){
    if(confirm.disabled||!check.checked)return;
    confirm.disabled=true;
    const current=interventionById(iv.id);
    if(!current||operationalCloseSnapshot(current)!==snapshot){cM();showToast('La fiche a changé : rouvrez-la avant de clôturer.','warn');return;}
    cM();onConfirm(snapshot);
  };
}

// ────────────────── TABS ──────────────────
function showT(id,btn,paramsSubtab){
  if(id==='users'&&!canManageUsersNow()){
    showToast('Activez vos pouvoirs administrateur pour accéder à la gestion des utilisateurs.','warn');
    applyNavRights();
    return;
  }
  if(id==='formation'&&!hasFormationRight()){
    showToast('Accès réservé aux formateurs et aux responsables autorisés.','warn');
    applyNavRights();
    return;
  }
  dismissAppKeyboard();
  document.querySelectorAll('.sec').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nb').forEach(b=>b.classList.remove('active'));
  if(id==='users'){
    const management=document.getElementById('params-admin');
    document.getElementById('tab-users').appendChild(management);
    management.style.display='';
  }
  document.getElementById('tab-'+id).classList.add('active');
  if(btn)btn.classList.add('active');
  if(window.innerWidth<=480)window.scrollTo(0,0);
  if(id==='appel'){rF();gS(1);}
  if(id==='interv'){
    const activeSubtab=document.querySelector('#interv-subtabs .subtab-btn.active');
    const sub=activeSubtab&&activeSubtab.id==='subtab-btn-pilp'?'pilp':activeSubtab&&activeSubtab.id==='subtab-btn-hist'?'hist':'std';
    if(sub==='pilp')rPilp();else if(sub==='hist')rHist();else rI();
  }
  if(id==='astreintes')rAstreintes();
  if(id==='calendrier')rCalendrier();
  if(id==='params')showParamsTab(paramsSubtab==='notifications'?'notifications':'profil',
    document.getElementById(paramsSubtab==='notifications'?'params-btn-notifications':'params-btn-profil'));
  if(id==='users'){rAdm();loadPersonnelAudit();}
  if(id==='stats'){rStats();window.scrollTo(0,0);}
  if(id==='home')rAccueil();
  if(id==='activite'){rActivite();}
  if(id==='formation'){rFormation();}
  // Bandeau stats : visible sur tous les onglets sauf accueil
  rStatsHeader();
  requestAnimationFrame(syncAppelNatureViewport);
}

// ────────────────── NATURES ──────────────────
let _natureLastTapLabel='',_natureLastTapAt=0;
function rNatures(list){
  const c=document.getElementById('nl');
  if(!list.length){c.innerHTML='<div style="padding:12px;text-align:center;font-size:13px;color:var(--t2);">Aucun résultat</div>';return;}
  const g={};list.forEach(n=>{if(!g[n.g])g[n.g]=[];g[n.g].push(n);});
  const ord=["⭐ Prioritaires","Secours","Feux","Risques","Opérations diverses"];
  let h='';
  ord.forEach(gr=>{
    if(!g[gr])return;
    const P=gr==="⭐ Prioritaires";
    h+=`<div style="font-size:10px;font-weight:600;color:${P?'var(--rd)':'var(--t2)'};text-transform:uppercase;letter-spacing:.05em;padding:6px 8px 2px;">${gr}</div>`;
    g[gr].forEach(n=>{
      const sel=selNat===n.l;
      h+=`<div class="nature-option" style="padding:7px 10px;border-radius:7px;font-size:13px;cursor:pointer;user-select:none;display:flex;align-items:center;gap:8px;color:${sel?'var(--rd)':'var(--t)'};background:${sel?'var(--rl)':''};font-weight:${sel?'500':''};${P?'border-left:2px solid var(--red);padding-left:8px;':''}" onclick="sN('${n.l.replace(/'/g,"\\'")}',this)"><span style="font-size:15px;width:20px;text-align:center;flex-shrink:0;">${n.i}</span>${n.l}${P?'<span style="font-size:10px;background:var(--rl);color:var(--rd);padding:1px 6px;border-radius:10px;margin-left:auto;">Prioritaire</span>':''}</div>`;
    });
  });
  c.innerHTML=h;
}
function filtN(q){rNatures(q?NAT.filter(n=>n.l.toLowerCase().includes(q.toLowerCase())):NAT);}
function sN(label,el){
  const now=Date.now();
  const doubleTap=_natureLastTapLabel===label&&(now-_natureLastTapAt)<500;
  _natureLastTapLabel=label;_natureLastTapAt=now;
  if(!hoA)hoA=new Date();selNat=label;
  document.querySelectorAll('#nl [onclick]').forEach(i=>{i.style.background='';i.style.color='var(--t)';i.style.fontWeight='';});
  el.style.background='var(--rl)';el.style.color='var(--rd)';el.style.fontWeight='500';
  document.getElementById('bn').disabled=false;
  document.getElementById('pilp-appel-chk').style.display=label==='Nid de frelons asiatiques'?'':'none';
  if(label!=='Nid de frelons asiatiques')document.getElementById('chk-pilp-direct').checked=false;
  // Deux clics ou deux appuis rapprochés : fonctionne aussi sur iPhone et Android.
  if(doubleTap){_natureLastTapLabel='';_natureLastTapAt=0;gS(2);}
}

