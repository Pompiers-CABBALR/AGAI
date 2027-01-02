// === MODULE: admin.js (partie 2/2 — gestion utilisateurs) ===
// ────────────────── ADMIN ──────────────────
function showResetPwd(login){
  if(CU&&login===CU.l){showT('params',document.getElementById('nav-params'));return;}
  return agaiAdminResetPassword(login);
}
async function resetPwd(login){
  return agaiAdminResetPassword(login);
}
function isChefCentre(){return CU&&CU.fonction==='Chef de centre';}

// ── Utilitaires tri ──
function gradeIndex(grade){
  return GRADES.indexOf(grade); // -1 si inconnu → en bas
}
function sortByGradeThenName(list){
  return [...list].sort((a,b)=>{
    const ga=gradeIndex(a.grade),gb=gradeIndex(b.grade);
    if(gb!==ga)return gb-ga; // plus gradé d'abord (index plus élevé)
    const nc=a.nom.localeCompare(b.nom,'fr');
    return nc!==0?nc:a.prenom.localeCompare(b.prenom,'fr');
  });
}
function sortByName(list){
  return [...list].sort((a,b)=>{
    const nc=a.nom.localeCompare(b.nom,'fr');
    return nc!==0?nc:a.prenom.localeCompare(b.prenom,'fr');
  });
}
function fullName(u){return u?u.nom+' '+u.prenom:'';}
function fullNameAff(u){return u?(u.nom+' '+u.prenom).trim():'';}
function shortName(u){return u?u.nom+' '+u.prenom.charAt(0)+'.':'';}
const PERSONNEL_STATUS_LABELS={actif:'Actif',arret:'Arrêt de travail',disponibilite:'Mise en disponibilité',suspension:'Suspension administrative',demission:'Démission',licenciement:'Radiation',retraite:'Retraite',mutation:'Mutation'};
const PERSONNEL_AUDIT_FIELDS={nom:'nom',prenom:'prénom',matricule:'matricule',grade:'grade',fonction:'fonction',fonction2:'fonction secondaire',rights:'droits',fonctionsFormateur:'fonctions de formateur',responsableFormation:'responsable formation',appRole:'rôle applicatif',p:'mot de passe',status:'situation',starts_on:'début',ends_on:'fin'};
let _personnelAuditRequest=0;
function personnelAuditValue(value){
  if(value===null||value===undefined||value==='')return '—';
  if(Array.isArray(value))return value.length?value.join(', '):'—';
  if(typeof value==='boolean')return value?'oui':'non';
  if(typeof value==='object')return 'détails enregistrés';
  return String(value);
}
async function loadPersonnelAudit(){
  const state=document.getElementById('admin-audit-state'),list=document.getElementById('admin-audit-list');
  if(!state||!list||!canManageUsersNow())return;
  const token=_agaiAuthAccessToken(),caserne=CURRENT_CASERNE_ID;
  if(!token||!caserne){state.textContent='Historique indisponible : connexion serveur nécessaire.';list.innerHTML='';return;}
  const request=++_personnelAuditRequest;
  state.textContent='Chargement des actions confirmées par le serveur…';
  try{
    const url=SB_REST+'/agai_personnel_audit?caserne_id=eq.'+encodeURIComponent(caserne)
      +'&select=occurred_at,actor_login,target_login,action,changes&order=occurred_at.desc,id.desc&limit=150';
    const headers={apikey:SB_KEY,Authorization:'Bearer '+token};
    if(typeof CU!=='undefined'&&CU&&CU.appRole==='administrateur_caserne'&&caserne!==CU.caserneId)
      headers['x-agai-admin-caserne']=caserne;
    const response=await _agaiAuthFetchWithTimeout(url,{headers:headers},10000);
    if(!response.ok)throw new Error('HTTP '+response.status);
    const entries=await response.json();
    if(request!==_personnelAuditRequest||!canManageUsersNow()||CURRENT_CASERNE_ID!==caserne)return;
    state.textContent=entries.length?entries.length+' action'+(entries.length>1?'s':'')+' récente'+(entries.length>1?'s':'')+' (maximum 150).':'Aucune action enregistrée depuis l’activation du journal.';
    list.innerHTML=entries.map(function(entry){
      const action={create:'Compte ajouté',update:'Fiche modifiée',delete:'Compte retiré',status:'Situation modifiée',admin_grant:'Pouvoir administrateur accordé',admin_revoke:'Pouvoir administrateur retiré',
        team_composition:'Composition d’équipe programmée',team_identity_alias:'Identifiant d’équipe mis à jour'}[entry.action]||entry.action;
      const changes=entry.changes&&typeof entry.changes==='object'?entry.changes:{};
      const details=String(entry.action||'').startsWith('team_')
        ?'Équipe : '+String(changes.equipe_nom||changes.equipe_id||'—')
          +(entry.action==='team_lead'?' · responsable : '+String(changes.avant||'—')+' → '+String(changes.apres||'—'):'')
        :Object.entries(changes).map(function(pair){
        const label=PERSONNEL_AUDIT_FIELDS[pair[0]]||pair[0],delta=pair[1];
        if(pair[0]==='p')return 'mot de passe réinitialisé';
        if(delta&&typeof delta==='object'&&Object.prototype.hasOwnProperty.call(delta,'avant'))
          return label+' : '+personnelAuditValue(delta.avant)+' → '+personnelAuditValue(delta.apres);
        return label;
      }).join(' · ');
      const date=new Date(entry.occurred_at);
      const when=Number.isNaN(date.getTime())?'Date inconnue':new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(date);
      return '<div class="admin-audit-entry"><strong>'+escHtml(action)+'</strong> — '+escHtml(entry.target_login||'—')
        +'<div class="admin-audit-meta">'+escHtml(when)+' · par '+escHtml(entry.actor_login||'système')+'</div>'
        +(details?'<div class="admin-audit-details">'+escHtml(details)+'</div>':'')+'</div>';
    }).join('');
  }catch(error){
    if(request!==_personnelAuditRequest)return;
    state.textContent='Historique indisponible pour le moment ; aucune action locale n’a été effacée.';
    list.innerHTML='';
  }
}
function renderChefCorpsPersonnelRow(cc,rights,editable){
  const rightsCC=Array.isArray(cc.rightsCC)?cc.rightsCC:[];
  const rightCells=rights.map(function(right){
    return '<td style="text-align:center;"><input type="checkbox" '+(rightsCC.includes(right)?'checked ':'')+'disabled title="Droit du compte global — modification par le superadmin"></td>';
  }).join('');
  const trainer=(Array.isArray(cc.fonctionsFormateur)?cc.fonctionsFormateur:[]).join(', ')||'—';
  return '<tr style="background:#EFF6FF;">'
    +'<td style="font-size:12px;">'+escHtml(cc.matricule||'—')+'</td>'
    +'<td style="font-size:12px;font-weight:500;">'+escHtml(cc.nom||'')+' <span style="font-size:10px;background:#DBEAFE;color:#1D4ED8;padding:2px 7px;border-radius:8px;font-weight:600;">Chef de corps · compte global</span></td>'
    +'<td style="font-size:12px;">'+escHtml(cc.prenom||'')+'</td>'
    +'<td style="font-size:12px;color:var(--t2);">'+escHtml(cc.grade||'')+'</td>'
    +'<td style="font-size:12px;color:var(--t2);">Chef de corps</td>'
    +'<td style="font-size:12px;color:var(--t2);">'+escHtml(cc.fonction2||'—')+'</td>'
    +'<td style="font-family:monospace;font-size:11px;color:var(--t2);">'+escHtml(cc.l||'')+'</td>'
    +'<td style="color:var(--t2);font-size:11px;">—</td>'
    +rightCells
    +'<td style="font-size:11px;color:var(--t2);">'+escHtml(trainer)+'</td>'
    +'<td style="text-align:center;">'+(editable?'<button class="btn sm" onclick="ccEditMesInfos()">✏️ Modifier</button>':'—')+'</td>'
    +'</tr>';
}
let EMAJ_ROLE_ROSTER=null;
async function loadEtatMajorRoleRoster(){
  if(CURRENT_CASERNE_ID!=='EMAJ'||!CU)return;
  try{
    const rows=await etatMajorReadRpc('agai_emaj_role_roster');
    if(Array.isArray(rows)){
      EMAJ_ROLE_ROSTER=rows;
      if(CURRENT_CASERNE_ID==='EMAJ'&&document.getElementById('tab-users')?.classList.contains('active'))rAdm();
    }
  }catch(_error){}
}
function etatMajorTrainingLead(){
  // La lecture serveur fait foi : une fiche de caserne chargée plus tôt peut
  // encore contenir les anciennes fonctions après une édition État-Major.
  const official=EMAJ_ROLE_ROSTER?.find(function(item){return item.role==='responsable_formation';});
  if(official)return {user:{l:official.login,prenom:official.firstName,nom:official.lastName,
    fonction:'Responsable formation',fonction2:official.fonction2,grade:official.grade,
    fonctionsFormateur:official.fonctions},
    station:CASERNES.find(function(item){return item.id===official.stationId;})};
  for(const station of OP_CASERNES()){
    const user=(CASERNE_DATA[station.id]?.users||[]).find(function(item){return item&&item.responsableFormation===true;});
    if(user)return {user:user,station:station};
  }
  const account=SUPERADMIN_ACCESS_AUDIT?.accounts?.find(function(item){return item.appRole==='responsable_formation';});
  if(!account)return null;
  return {user:{l:account.login,prenom:account.firstName,nom:account.lastName,
    fonction:'Responsable formation',fonction2:''},station:CASERNES.find(function(item){return item.id===account.caserneId;})};
}
function renderEtatMajorTrainingLeadRow(entry,rights){
  const user=entry.user,station=entry.station;
  const readonly=rights.map(function(){return '<td style="text-align:center;">—</td>';}).join('');
  const manage=isSuperAdmin()&&station
    ?'<button type="button" class="btn sm" onclick="saEditEtatMajorTrainingLead()">Modifier les fonctions</button> '
      +'<button type="button" class="btn sm" onclick="saAccederCaserne(\''+escHtml(station.id)+'\');showT(\'users\',document.getElementById(\'nav-users\'))">Ouvrir '+escHtml(station.nom)+'</button>':'';
  return '<tr style="background:#F5F3FF;">'
    +'<td>—</td><td><strong>'+escHtml(user.nom||'')+'</strong> <span class="admin-person-badge">Responsable formation · État-Major</span></td>'
    +'<td>'+escHtml(user.prenom||'')+'</td><td>'+escHtml(user.grade||'—')+'</td>'
    +'<td>Responsable formation'+(station?'<div style="font-size:10px;color:var(--t2);">Activité : '+escHtml(station.nom)+'</div>':'')+'</td><td>'+escHtml(user.fonction2||'—')+'</td>'
    +'<td>'+escHtml(user.l||'')+'</td><td>—</td>'+readonly
    +'<td>'+escHtml((user.fonctionsFormateur||[]).join(', ')||'—')+'</td>'
    +'<td>'+manage+'</td></tr>';
}
function rAdm(){
  // Reconstruire les selects grade/fonction seulement si le formulaire est fermé
  const addFormOpen = document.getElementById('admin-add')&&document.getElementById('admin-add').style.display!=='none';
  const ng=document.getElementById('nu-grade');
  const nf=document.getElementById('nu-fonction');
  if(!addFormOpen){
    if(ng)ng.innerHTML=GRADES.map(g=>`<option>${g}</option>`).join('');
    if(nf)nf.innerHTML=FONCTIONS.map(f=>`<option>${f}</option>`).join('');
  } else {
    // Formulaire ouvert : reconstruire seulement si vide
    if(ng&&ng.options.length===0)ng.innerHTML=GRADES.map(g=>`<option>${g}</option>`).join('');
    if(nf&&nf.options.length===0)nf.innerHTML=FONCTIONS.map(f=>`<option>${f}</option>`).join('');
  }
  const tbody=document.getElementById('admin-tbody');if(!tbody)return;
  const RIGHTS_SHORT=['Prise d\'appel','Interventions','Historique complet','Chef d\'agrès','Tireur PILP','Administration','Formation'];
  // USERS contient déjà le superadmin via syncCaserneContext
  const cc=CURRENT_CASERNE_ID==='EMAJ'?getChefCorpsAccount():null;
  const trainingLead=CURRENT_CASERNE_ID==='EMAJ'?etatMajorTrainingLead():null;
  const linkedLead=CURRENT_CASERNE_ID!=='EMAJ'?USERS.find(function(user){return user&&(user.responsableFormation===true||user.appRole==='responsable_formation');}):null;
  const linkedBox=document.getElementById('admin-emaj-operational-link');
  if(linkedBox){
    linkedBox.hidden=!linkedLead;
    linkedBox.innerHTML=linkedLead?'<div style="margin:8px 0;padding:10px;border:1px solid #DDD6FE;border-radius:8px;background:#F5F3FF;font-size:12px;">'
      +escHtml(fullName(linkedLead))+' · Responsable formation géré dans l’État-Major. Son activité opérationnelle reste rattachée à cette caserne.'
      +(isSuperAdmin()?'<button type="button" class="btn sm" style="margin-left:8px;" onclick="saOpenTrainingLeadManagement()">Gérer dans l’État-Major</button>':'')+'</div>':'';
  }
  const sorted=sortByName((PERSONNEL_ONLINE_GATE?USERS.filter(function(user){
    return ['actif','arret'].includes(personnelStatusAt(user));
  }):USERS)
    .filter(function(user){return !user._operationalExternal&&(!cc||user.l!==cc.l)&&(!trainingLead||user.l!==trainingLead.user.l);}));
  const today=PERSONNEL_ONLINE_GATE?personnelLocalDate():'';
  const upcoming=PERSONNEL_ONLINE_GATE?USERS.flatMap(function(user){
    if(!user||cc&&user.l===cc.l)return [];
    const records=[...(Array.isArray(user._personnelPeriods)?user._personnelPeriods:[]),
      ...(Array.isArray(user._personnelExits)?user._personnelExits:[]),
      ...(user._personnelExit?[user._personnelExit]:[]),
      ...(user._personnelTransferredOut?[user._personnelTransferredOut]:[])];
    const seen=new Set();
    return records.flatMap(function(record){
      const start=personnelIsoDate(record&&record.start);
      const end=personnelIsoDate(record&&record.end);
      const cancelled=personnelIsoDate(record&&record.cancelledFrom);
      const status=String(record&&record.kind||'');
      const key=status+'|'+start+'|'+end;
      if(!start||start<=today||!PERSONNEL_STATUS_LABELS[status]
        ||record.cancelledAt||cancelled&&cancelled<=start||seen.has(key))return [];
      seen.add(key);
      return [{user:user,status:status,start:start,end:end}];
    });
  }).sort(function(a,b){return a.start.localeCompare(b.start)||fullName(a.user).localeCompare(fullName(b.user),'fr');}):[];
  const upcomingByLogin=new Map();
  upcoming.forEach(function(entry){if(!upcomingByLogin.has(entry.user.l))upcomingByLogin.set(entry.user.l,entry);});
  const shortDate=function(value){return value?value.slice(8,10)+'/'+value.slice(5,7)+'/'+value.slice(0,4):'';};
  const summary=document.getElementById('admin-personnel-summary');
  if(summary){
    const counts={actif:0,arret:0,disponibilite:0,suspension:0,sortis:0};
    USERS.filter(function(user){return user&&(!cc||user.l!==cc.l);}).forEach(function(user){
      const status=personnelStatusAt(user);
      if(Object.prototype.hasOwnProperty.call(counts,status))counts[status]++;
      else counts.sortis++;
    });
    summary.style.display=PERSONNEL_ONLINE_GATE?'':'none';
    summary.innerHTML=[['Actifs',counts.actif],['Arrêt de travail',counts.arret],
      ['Mise en disponibilité',counts.disponibilite],['Suspension',counts.suspension],['Sortis',counts.sortis],
      ['À venir',upcomingByLogin.size]]
      .map(function(item){return '<div class="admin-personnel-count"><strong>'+item[1]+'</strong><span>'+item[0]+'</span></div>';}).join('');
  }
  const upcomingBox=document.getElementById('admin-personnel-upcoming');
  if(upcomingBox){
    upcomingBox.style.display=upcoming.length?'':'none';
    upcomingBox.innerHTML=upcoming.length?'<div class="admin-personnel-upcoming-title">Situations programmées ('+upcoming.length+')</div>'
      +upcoming.map(function(entry){
        return '<div class="admin-personnel-upcoming-row"><strong>'+escHtml(fullName(entry.user))+'</strong>'
          +'<span>'+escHtml(PERSONNEL_STATUS_LABELS[entry.status])+' · du '+shortDate(entry.start)
          +(entry.end?' au '+shortDate(entry.end):'')+'</span>'
          +'<button type="button" class="btn sm" onclick="openPersonnelLifecycle(\''+encodeURIComponent(entry.user.l)+'\')">Voir le suivi</button></div>';
      }).join(''):'';
  }
  const caserneAdminLogins=new Set(getCaserneAdmins(CURRENT_CASERNE_ID).map(function(admin){return admin.l;}));
  tbody.innerHTML=sorted.map(u=>{
    const isSA=u._isSA===true;
    const personnelStatus=personnelStatusAt(u);
    // Le superadmin peut modifier sa propre ligne ; les autres ne peuvent pas toucher au SA
    const saEditable=isSA&&isSuperAdmin()&&u.l===CU.l;
    const roLbl=isSA?'<span class="admin-person-badge" style="font-size:10px;background:#FEF2F2;color:#C0392B;padding:2px 7px;border-radius:8px;font-weight:600;">Super Admin</span>':'';
    const rfLbl=u.responsableFormation===true?'<span class="admin-person-badge" style="font-size:9px;background:#F3E8FF;color:#6D28D9;padding:2px 6px;border-radius:8px;font-weight:700;">Responsable formation · État-Major</span>':'';
    const statusLbl=PERSONNEL_ONLINE_GATE&&personnelStatus!=='actif'?'<span class="admin-person-badge" style="font-size:9px;background:#FEF3C7;color:#92400E;padding:2px 6px;border-radius:8px;font-weight:700;">'+escHtml(PERSONNEL_STATUS_LABELS[personnelStatus]||personnelStatus)+'</span>':'';
    const future=upcomingByLogin.get(u.l);
    const futureLbl=future?'<span class="admin-person-badge admin-person-future-badge">'+escHtml(PERSONNEL_STATUS_LABELS[future.status])+' dès le '+shortDate(future.start)+'</span>':'';
    const badgesHtml=(roLbl||rfLbl||statusLbl||futureLbl)?`<div class="admin-person-badges">${roLbl}${rfLbl}${statusLbl}${futureLbl}</div>`:'';
    const nomCell=(isSA&&!saEditable)?`<td style="font-size:12px;font-weight:500;"><div class="admin-person-name"><span>${u.nom}</span>${badgesHtml}</div></td>`:`<td><div class="admin-person-name"><input type="text" value="${u.nom}" data-login="${u.l}" data-field="nom" onchange="updateUser(this.dataset.login,this.dataset.field,this.value)" style="width:80px;padding:3px 6px;border:1px solid var(--brd);border-radius:5px;font-size:12px;"/>${badgesHtml}</div></td>`;
    const prenomCell=(isSA&&!saEditable)?`<td style="font-size:12px;">${u.prenom}</td>`:`<td><input type="text" value="${u.prenom}" data-login="${u.l}" data-field="prenom" onchange="updateUser(this.dataset.login,this.dataset.field,this.value)" style="width:70px;padding:3px 6px;border:1px solid var(--brd);border-radius:5px;font-size:12px;"/></td>`;
    const gradeCell=(isSA&&!saEditable)?`<td style="font-size:12px;color:var(--t2);">${u.grade||''}</td>`:`<td><div style="display:flex;align-items:center;gap:3px;"><select data-login="${u.l}" onchange="requestPersonnelGradeChange(this)" style="width:110px;padding:3px 5px;border:1px solid var(--brd);border-radius:5px;font-size:11px;">${GRADES.map(g=>`<option${g===u.grade?' selected':''}>${g}</option>`).join('')}</select><button type="button" onclick="showPersonnelGradeHistory('${u.l}')" title="Historique des grades" style="padding:3px 5px;border:1px solid var(--brd);background:#fff;border-radius:5px;cursor:pointer;">📅</button></div></td>`;
    const fonctionCell=u.responsableFormation===true
      ?'<td style="font-size:12px;color:var(--t2);">'+escHtml(u.fonction||'—')+'</td>'
      :(isSA&&!saEditable)?`<td style="font-size:12px;color:var(--t2);">${u.fonction||''}</td>`:`<td><select data-login="${u.l}" data-field="fonction" onchange="updateUser(this.dataset.login,this.dataset.field,this.value)" style="width:160px;padding:3px 5px;border:1px solid var(--brd);border-radius:5px;font-size:11px;">${FONCTIONS.map(f=>`<option${f===(u.fonction||'Équipier')?' selected':''}>${f}</option>`).join('')}</select></td>`;
    // Fonction secondaire (pour Chef de centre et Adjoint au chef de centre)
    const showFonct2=u.fonction==='Chef de centre'||u.fonction==='Adjoint au chef de centre'||u.responsableFormation===true;
    const fonct2Opts=["Chef d'agrès tout engin","Chef d'agrès 1 équipe","Chef d'équipe","Équipier"];
    const fonct2Cell=showFonct2?(isSA&&!saEditable||u.responsableFormation===true)?`<td style="font-size:12px;color:var(--t2);">${escHtml(u.fonction2||'—')}</td>`:`<td><select onchange="updateUser('${u.l}','fonction2',this.value)" style="width:160px;padding:3px 5px;border:1px solid var(--brd);border-radius:5px;font-size:11px;"><option value="">— Aucune —</option>${fonct2Opts.map(f=>`<option${f===(u.fonction2||'')?' selected':''}>${f}</option>`).join('')}</select></td>`:`<td style="color:var(--t2);font-size:11px;text-align:center;">—</td>`;
    const pwdCell=(isSA&&!saEditable)?'<td style="color:var(--t2);font-size:11px;">—</td>':`<td style="white-space:nowrap;">
      <button style="background:var(--bg);color:var(--t2);border:1px solid var(--brd);border-radius:5px;padding:3px 8px;font-size:11px;cursor:pointer;" onclick="showResetPwd(${escHtml(JSON.stringify(u.l))})">&#x1F511; ${u.l===CU.l?'Mon mot de passe':'Provisoire 24 h'}</button>
      ${u.l!==CU.l?`<button type="button" class="btn sm" onclick="agaiPinResetOther('${u.l}')" title="Réinitialiser le code personnel à six chiffres">Code 6 chiffres</button>`:''}

    </td>`;
    const rightsCell=(isSA&&!saEditable)?RIGHTS_SHORT.map(()=>'<td style="text-align:center;"><input type="checkbox" checked disabled></td>').join('')
      :RIGHTS_SHORT.map(r=>{
        if(r==='Administration'){
          const adminChecked=caserneAdminLogins.has(u.l);
          const adminDisabled=isSA||GLOBAL_ROLE!=='superadmin';
          return `<td style="text-align:center;"><input type="checkbox" ${adminChecked?'checked':''} onchange="setCaserneAdmin('${CURRENT_CASERNE_ID}','${u.l}',this.checked)" ${adminDisabled?'disabled':''} title="${adminDisabled?'Seul le superadmin peut modifier les administrateurs locaux':'Ajouter ou retirer cet administrateur local'}"></td>`;
        }
        return `<td style="text-align:center;"><input type="checkbox" ${u.rights.includes(r)?'checked':''} onchange="updateRight('${u.l}','${r.replace(/'/g,"\\'")}',this.checked)" ${isSA?'disabled':''}></td>`;
      }).join('');
    const followButton=PERSONNEL_ONLINE_GATE&&!isSA&&canManageUsersNow()&&u.l!==CU.l
      ?'<button type="button" class="btn sm" onclick="openPersonnelLifecycle(\''+encodeURIComponent(u.l)+'\')">Suivi</button>':'';
    const deleteButton=isSuperAdmin()&&!isSA?`<button class="del-btn" onclick="delUser('${u.l}')" ${u.l===CU.l?'disabled':''} title="Retirer une fiche créée par erreur — superadministrateur uniquement">✕</button>`:'';
    const delCell='<td style="white-space:nowrap;">'+followButton+deleteButton+'</td>';
    const matriculeCell=(isSA&&!saEditable)?`<td style="font-size:11px;color:var(--t2);">${u.matricule||'—'}</td>`:`<td><input type="text" value="${u.matricule||''}" data-login="${u.l}" data-field="matricule" onchange="updateUser(this.dataset.login,this.dataset.field,this.value)" placeholder="Matricule" style="width:70px;padding:3px 6px;border:1px solid var(--brd);border-radius:5px;font-size:12px;"/></td>`;
    // Cellule Fonctions formateur
    const ffList=u.fonctionsFormateur||[];
    const ffGroups=[
      {label:'Sport',items:FONCTIONS_FORMATEUR_SPORT},
      {label:'Formation',items:FONCTIONS_FORMATEUR_FORM},
      {label:'Secours à personne',items:FONCTIONS_FORMATEUR_SAP}
    ];
    const colsHtml=ffGroups.map(grp=>`<div class="admin-trainer-group">
      <div class="admin-trainer-title">${grp.label}</div>
      <div class="admin-trainer-options">${grp.items.map((ff,index)=>`<label>
        <input type="checkbox" value="${ff.replace(/"/g,'&quot;')}" ${ffList.includes(ff)?'checked':''} onchange="updateFormateurFn('${u.l}',this.value,this.checked)" style="width:12px;height:12px;flex-shrink:0;accent-color:var(--grn);">
        <span>${ff==='ACCPRO'?'ACC PRO':ff}</span></label>${index<grp.items.length-1?'<span class="admin-trainer-separator">;</span>':''}`).join('')}</div>
    </div>`).join('');
    const formateurCell=u.responsableFormation===true
      ?'<td style="padding:4px 6px;font-size:11px;">'+escHtml(ffList.join(', ')||'—')+'<div style="font-size:10px;color:var(--t2);">Gestion dans l’État-Major</div></td>'
      :`<td style="padding:4px 6px;"><div class="admin-trainer-functions">${colsHtml}</div></td>`;
    return `<tr>${matriculeCell}${nomCell}${prenomCell}${gradeCell}${fonctionCell}${fonct2Cell}<td style="font-family:monospace;font-size:11px;color:var(--t2);">${u.l}</td>${pwdCell}${rightsCell}${formateurCell}${delCell}</tr>`;
  }).join('');
  // Compte global : visible dans l'État-major, sans créer une seconde fiche utilisateur.
  if(CURRENT_CASERNE_ID==='EMAJ'){
    tbody.innerHTML=(cc?renderChefCorpsPersonnelRow(cc,RIGHTS_SHORT,isSuperAdmin()):'')
      +(trainingLead?renderEtatMajorTrainingLeadRow(trainingLead,RIGHTS_SHORT):'')+tbody.innerHTML;
  }
  const outsideBox=document.getElementById('admin-personnel-outside');
  const archiveBox=document.getElementById('admin-personnel-archives');
  if(outsideBox||archiveBox){
    const outside=PERSONNEL_ONLINE_GATE?sortByName(USERS.filter(function(user){
      return user&&(!cc||user.l!==cc.l)&&['disponibilite','suspension'].includes(personnelStatusAt(user));
    })):[];
    const archived=PERSONNEL_ONLINE_GATE?sortByName(USERS.filter(function(user){
      return user&&(!cc||user.l!==cc.l)&&['demission','licenciement','retraite','mutation'].includes(personnelStatusAt(user));
    })):[];
    const outsideRows=function(users){return users.map(function(user){
      const status=personnelStatusAt(user),label=PERSONNEL_STATUS_LABELS[status]||status;
      const activePeriod=(Array.isArray(user._personnelPeriods)?user._personnelPeriods:[]).filter(function(period){
        const start=personnelIsoDate(period&&period.start),end=personnelIsoDate(period&&period.end);
        const cancelled=personnelIsoDate(period&&period.cancelledFrom);
        return period&&period.kind===status&&!period.cancelledAt&&start&&start<=today
          &&(!end||today<=end)&&(!cancelled||today<cancelled);
      }).sort(function(a,b){return b.start.localeCompare(a.start);})[0];
      const end=personnelIsoDate(activePeriod&&activePeriod.end);
      return '<div class="admin-personnel-outside-row"><span>'+escHtml(fullName(user))+' — '+escHtml(label)+'</span>'
        +(end?'<span>Jusqu’au '+shortDate(end)+'</span>':'')
        +'<button type="button" class="btn sm" onclick="openPersonnelLifecycle(\''+encodeURIComponent(user.l)+'\')">Voir le suivi</button></div>';
    }).join('');};
    if(outsideBox){
      outsideBox.style.display=outside.length?'':'none';
      outsideBox.innerHTML=outside.length?'<div class="admin-personnel-section-title">Hors effectif actif temporairement ('+outside.length+')</div>'
        +outsideRows(outside):'';
    }
    if(archiveBox){
      archiveBox.style.display=PERSONNEL_ONLINE_GATE?'':'none';
      archiveBox.innerHTML='<div class="admin-personnel-section-title">Personnel sorti ('+archived.length+')</div>'
        +(archived.length?outsideRows(archived):'<div class="admin-personnel-empty">Aucune sortie enregistrée.</div>');
    }
  }
}
function personnelLifecycleHistoryRows(user){
  const history=Array.isArray(user&&user._personnelHistory)?user._personnelHistory:[];
  return history.slice().reverse().map(function(entry){
    const label=PERSONNEL_STATUS_LABELS[entry.status]||entry.status;
    return '<tr style="border-bottom:1px solid #E5E7EB;">'
      +'<td style="padding:6px;">'+escHtml(entry.start||'')+'</td>'
      +'<td style="padding:6px;">'+escHtml(label)+'</td>'
      +'<td style="padding:6px;">'+escHtml(entry.end||'—')+'</td>'
      +'<td style="padding:6px;">'+escHtml(entry.actor||'—')+'</td></tr>';
  }).join('')||'<tr><td colspan="4" style="padding:8px;color:var(--t2);">Aucun changement de statut enregistré.</td></tr>';
}
function personnelLifecycleSyncFields(){
  const status=document.getElementById('personnel-lifecycle-status')?.value||'';
  const end=document.getElementById('personnel-lifecycle-end');
  if(end){
    end.disabled=!['arret','disponibilite','suspension'].includes(status);
    if(end.disabled)end.value='';
  }
  const hint=document.getElementById('personnel-lifecycle-hint');
  if(hint)hint.textContent=status==='arret'?'Fin facultative si elle n’est pas encore connue. Aucun motif médical n’est enregistré.'
    :status==='disponibilite'?'Une date de fin est obligatoire ; l’accès reprend automatiquement le lendemain.'
    :status==='suspension'?'Accès entièrement bloqué pendant la suspension. La date de fin est facultative si elle n’est pas connue.'
    :status==='actif'?'Réactivation immédiate uniquement. L’historique passé reste conservé.'
    :'Le dossier reste dans l’historique, mais quitte la liste active et perd son accès.';
}
function openPersonnelLifecycle(encodedLogin){
  if(!PERSONNEL_ONLINE_GATE||!CU||!canManageUsersNow())return;
  const login=decodeURIComponent(encodedLogin||'');
  const user=USERS.find(function(item){return item&&item.l===login;});
  if(!user||user._isSA)return;
  const current=personnelStatusAt(user),isTransfer=current==='mutation';
  const permanent=['demission','licenciement','retraite'].includes(current);
  const editable=!isTransfer&&(!permanent||isSuperAdmin())&&user.l!==CU.l;
  const today=personnelLocalDate();
  document.getElementById('mt').textContent='Suivi du personnel — '+fullName(user);
  document.getElementById('mi').textContent='Statut actuel : '+(PERSONNEL_STATUS_LABELS[current]||current);
  const options=['actif','arret','disponibilite','suspension','demission','licenciement','retraite'];
  document.getElementById('mb').innerHTML=(editable
    ?'<div style="font-size:12px;color:var(--t2);margin-bottom:10px;">Choisissez un statut et sa date d’effet. Les interventions et les autres activités passées restent dans l’historique.</div>'
      +'<label class="fg"><span class="fgl">Situation</span><select class="fi" id="personnel-lifecycle-status" onchange="personnelLifecycleSyncFields()">'
      +options.map(function(status){return '<option value="'+status+'"'+(status===current?' selected':'')+'>'+escHtml(PERSONNEL_STATUS_LABELS[status])+'</option>';}).join('')+'</select></label>'
      +'<label class="fg"><span class="fgl">Date d’effet</span><input class="fi" id="personnel-lifecycle-start" type="date" value="'+today+'"></label>'
      +'<label class="fg"><span class="fgl">Date de fin</span><input class="fi" id="personnel-lifecycle-end" type="date"></label>'
      +'<div id="personnel-lifecycle-hint" style="font-size:11px;color:var(--t2);margin-bottom:10px;"></div>'
      +'<div class="brow"><button type="button" class="btn pr sm" onclick="savePersonnelLifecycle(\''+encodeURIComponent(login)+'\')">Enregistrer le statut</button><button type="button" class="btn sm" onclick="cM()">Annuler</button></div>'
    :'<div style="font-size:12px;color:var(--t2);margin-bottom:10px;">'+(isTransfer?'Une mutation exige la validation du superadministrateur.':'La réactivation de ce dossier est réservée au superadministrateur.')+'</div>')
    +'<div style="font-size:12px;font-weight:700;margin:15px 0 5px;">Historique des décisions</div>'
    +'<div style="max-height:220px;overflow:auto;"><table style="width:100%;font-size:11px;border-collapse:collapse;"><thead><tr><th>Date d’effet</th><th>Situation</th><th>Fin</th><th>Enregistré par</th></tr></thead><tbody>'
    +personnelLifecycleHistoryRows(user)+'</tbody></table></div>'
    +(typeof personnelOpenCareer==='function'?'<button type="button" class="btn sm" style="margin-top:12px;" onclick="personnelOpenCareer(\''+encodeURIComponent(login)+'\')">Dossier de carrière et mutations</button>':'');
  document.getElementById('mo').style.display='flex';
  if(editable)personnelLifecycleSyncFields();
}
function personnelLifecycleFailureMessage(result){
  const code=result&&result.error||'';
  const messages={
    connection_unavailable:'Connexion au serveur indisponible. Le statut n’a pas été modifié.',
    session_expired:'Session expirée. Reconnectez-vous avant de modifier ce statut.',
    authentication_required:'Session expirée. Reconnectez-vous avant de modifier ce statut.',
    forbidden:'Modification refusée : vérifiez la caserne et les droits sur ce dossier. Le statut reste inchangé.',
    superadmin_approval_required:'Ce dossier nécessite l’accord d’un superadministrateur. Le statut reste inchangé.',
    unknown_account:'Ce compte n’est plus reconnu par le serveur. Le statut reste inchangé.',
    invalid_target:'Ce dossier ne peut pas être modifié depuis votre compte. Le statut reste inchangé.',
    personnel_status_rejected:'Dates ou situation refusées par le serveur. Vérifiez le dossier avant de réessayer ; rien n’a été enregistré.',
    network_error:'Le serveur n’a pas répondu. Le statut n’a pas été enregistré ; vérifiez la connexion avant de réessayer.'
  };
  return messages[code]||'Statut non modifié : le serveur n’a pas confirmé la décision. Vérifiez le dossier avant de réessayer.';
}
function savePersonnelLifecycle(encodedLogin){
  if(!PERSONNEL_ONLINE_GATE||!CU||!canManageUsersNow())return;
  const login=decodeURIComponent(encodedLogin||'');
  const user=USERS.find(function(item){return item&&item.l===login;});
  if(!user||user._isSA||user.l===CU.l)return;
  if(['demission','licenciement','retraite','mutation'].includes(personnelStatusAt(user))&&!isSuperAdmin())return;
  const status=document.getElementById('personnel-lifecycle-status')?.value||'';
  const start=personnelIsoDate(document.getElementById('personnel-lifecycle-start')?.value);
  const endValue=document.getElementById('personnel-lifecycle-end')?.value||'';
  const end=endValue?personnelIsoDate(endValue):'';
  const today=personnelLocalDate();
  if(!start||!['actif','arret','disponibilite','suspension','demission','licenciement','retraite'].includes(status)){
    showToast('Choisissez une situation et une date d’effet valides.','warn');return;
  }
  if(status==='disponibilite'&&!end){showToast('La mise en disponibilité exige une date de fin.','warn');return;}
  if(endValue&&!end||end&&end<start){showToast('La date de fin doit être valide et suivre la date d’effet.','warn');return;}
  if(['demission','licenciement','retraite'].includes(status)&&end){showToast('Cette sortie du personnel ne peut pas avoir de date de fin.','warn');return;}
  if(status==='actif'&&start!==today){showToast('La réactivation doit prendre effet aujourd’hui.','warn');return;}
  if(start>today&&personnelStatusAt(user,today)!=='actif'&&!personnelCanExtendPeriod(user,status,start,today)){
    showToast('Terminez d’abord la situation en cours avant d’en programmer une autre.','warn');return;
  }
  const futureDecision=[...(Array.isArray(user._personnelPeriods)?user._personnelPeriods:[]),
    ...(Array.isArray(user._personnelExits)?user._personnelExits:[])].some(function(record){
      return record&&personnelIsoDate(record.start)>today&&!record.cancelledFrom;
    });
  if(start>today&&futureDecision){showToast('Une situation est déjà programmée ; corrigez-la avant d’en ajouter une autre.','warn');return;}
  const label=PERSONNEL_STATUS_LABELS[status]||status;
  confirmModal('Confirmer « '+escHtml(label)+' » pour '+escHtml(fullName(user))+' à partir du '+escHtml(start)
    +(end?' jusqu’au '+escHtml(end):'')+' ?',async function(){
    const result=await _agaiSetPersonnelStatusServer(login,status,start,end);
    if(!result||result.error){showToast(personnelLifecycleFailureMessage(result),'error');return;}
    if(!personnelApplyDecision(user,status,start,end,CU.l,new Date().toISOString())){
      showToast('Le serveur a accepté le statut ; actualisez le dossier avant toute autre action.','warn');return;
    }
    user._personnelServerRevision=result.revision;
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    saveData(true);rAdm();showToast('Statut enregistré ; synchronisation du dossier en cours.','success');
  });
}
function genLogin(nom,prenom){
  // Génère un login unique : nom.prenom, puis nom.prenom2, nom.prenom3…
  // Vérifie dans toutes les casernes pour éviter tout doublon global
  const base=nm(nom)+'.'+nm(prenom);
  const allLogins=new Set();
  CASERNES.forEach(c=>{(CASERNE_DATA[c.id]?.users||[]).forEach(u=>allLogins.add(u.l));});
  if(!allLogins.has(base))return base;
  let i=2;
  while(allLogins.has(base+i))i++;
  return base+i;
}
function previewLogin(){
  const p=nm(document.getElementById('nu-prenom').value.trim()),n=nm(document.getElementById('nu-nom').value.trim());
  if(!p||!n){document.getElementById('nu-login-preview').textContent='—';return;}
  const login=genLogin(document.getElementById('nu-nom').value.trim(),document.getElementById('nu-prenom').value.trim());
  const isIncremented=login!==n+'.'+p;
  document.getElementById('nu-login-preview').innerHTML=`<strong>${login}</strong>${isIncremented?` <span style="font-size:10px;color:#E67E22;">⚠️ doublon — incrémenté</span>`:''}`;
}
function showAddUser(){
  const box=document.getElementById('admin-add');
  const isOpen=box.style.display!=='none';
  if(!isOpen){
    // Réinitialiser tous les champs à l'ouverture
    ['nu-matricule','nu-prenom','nu-nom','nu-mdp'].forEach(id=>{
      const el=document.getElementById(id); if(el) el.value='';
    });
    const gr=document.getElementById('nu-grade');if(gr)gr.selectedIndex=0;
    const fn=document.getElementById('nu-fonction');if(fn)fn.selectedIndex=0;
    const err=document.getElementById('nu-err');if(err)err.style.display='none';
    document.getElementById('nu-login-preview').textContent='—';
  }
  box.style.display=isOpen?'none':'block';
}
async function addUser(){
  const prenom=document.getElementById('nu-prenom').value.trim(),nom=document.getElementById('nu-nom').value.trim(),grade=document.getElementById('nu-grade').value,fonction=document.getElementById('nu-fonction').value,mdp=document.getElementById('nu-mdp').value.trim(),matricule=(document.getElementById('nu-matricule')?.value||'').trim();
  const err=document.getElementById('nu-err');
  if(!prenom||!nom||!mdp){err.style.display='block';err.textContent='Tous les champs sont obligatoires.';return;}
  const pwdErr=passwordPolicyError(mdp);
  if(pwdErr){err.style.display='block';err.textContent=pwdErr;return;}
  const login=genLogin(nom,prenom);
  err.style.display='none';
  const hashed=await hashPassword(mdp);
  const newUser={l:login,p:hashed,prenom,nom,grade,fonction,matricule,caserneId:CURRENT_CASERNE_ID,appRole:'agent',rights:['Prise d\'appel','Interventions'],rl:'Utilisateur'};
  if(!await _agaiProvisionLinkedAccount(newUser,mdp)){err.style.display='block';err.textContent='Le compte n’a pas pu être créé sur le serveur. Vérifiez la connexion puis réessayez.';return;}
  normalizePersonnelGradeHistory(newUser);newUser._gradeHistoryUpdatedAt=Date.now();USERS.push(newUser);
  // Réinitialiser tous les champs du formulaire
  ['nu-matricule','nu-prenom','nu-nom','nu-mdp'].forEach(id=>{
    const el=document.getElementById(id); if(el) el.value='';
  });
  document.getElementById('nu-login-preview').textContent='—';
  saveData();
  document.getElementById('admin-add').style.display='none';
  rAdm();
}
function personnelLoginAppearsInData(value,login){
  if(value===null||value===undefined)return false;
  try{return JSON.stringify(value).toLowerCase().includes(String(login).toLowerCase());}
  catch(error){return true;} // En cas de données illisibles, ne pas autoriser l'effacement.
}
function personnelCreationErrorHasLocalUse(login){
  if(GLOBAL_ACCOUNTS.some(account=>account&&account.l===login))return true;
  if(personnelLoginAppearsInData(LOGIN_HISTORY,login)||personnelLoginAppearsInData(DISPOS_UNLOCKED,login)||personnelLoginAppearsInData(DISPO_REQUESTS,login))return true;
  return Object.keys(CASERNE_DATA).some(function(caserneId){
    const data=CASERNE_DATA[caserneId];if(!data||typeof data!=='object')return false;
    if(caserneId!==CURRENT_CASERNE_ID&&personnelLoginAppearsInData(data.users,login))return true;
    if(caserneId===CURRENT_CASERNE_ID&&personnelLoginAppearsInData((data.users||[]).filter(user=>user&&user.l!==login),login))return true;
    return Object.keys(data).some(function(key){return key!=='users'&&personnelLoginAppearsInData(data[key],login);});
  });
}
async function personnelCreationErrorHasServerUse(login){
  if(!USE_RECORDS)return false;
  // Une fiche créée par erreur ne doit avoir aucune autre ligne liée, même dans une autre caserne.
  const rows=await _rcFetchAllActiveRows('');
  return rows.some(function(row){
    if(!row||row.deleted)return false;
    if(row.type==='user'&&row.caserne===CURRENT_CASERNE_ID&&row.data&&row.data.l===login)return false;
    return personnelLoginAppearsInData(row.data,login);
  });
}
async function delUser(login){
  if(!isSuperAdmin()){showToast('Suppression réservée au superadministrateur.','error');return;}
  const user=login&&USERS.find(u=>u.l===login);
  if(!user){showToast('Personnel introuvable.','error');return;}
  if(CU&&CU.l===login){showToast('Vous ne pouvez pas supprimer votre propre compte.','error');return;}
  if(GLOBAL_ACCOUNTS.find(a=>a.l===login&&a.role==='superadmin')){showToast('Impossible de supprimer le Super Administrateur.','error');return;}
  if(personnelCreationErrorHasLocalUse(login)){showToast('Ce personnel a déjà des données liées : archivez-le au lieu de le supprimer.','warn');return;}
  try{
    if(await personnelCreationErrorHasServerUse(login)){showToast('Ce personnel a déjà des données liées sur le serveur : suppression refusée.','warn');return;}
  }catch(error){showToast('Vérification serveur impossible : suppression annulée.','error');return;}
  confirmModal('Fiche créée par erreur : retirer définitivement '+escHtml(fullName(user))+' ? Vérifiez que cette personne n’a jamais été engagée ni planifiée.',async function(){
    if(!isSuperAdmin()){showToast('Suppression réservée au superadministrateur.','error');return;}
    if(personnelCreationErrorHasLocalUse(login)){showToast('Des données liées sont apparues : suppression annulée.','warn');return;}
    try{
      if(await personnelCreationErrorHasServerUse(login)){showToast('Des données liées sont apparues sur le serveur : suppression annulée.','warn');return;}
    }catch(error){showToast('Vérification serveur impossible : suppression annulée.','error');return;}
    if(!await _agaiDeactivateLinkedAccount(login)){showToast('Suppression annulée : liaison serveur indisponible.','error');return;}
    if(USE_RECORDS){
      const recordId=_rcId(CURRENT_CASERNE_ID,'user',login);
      const tombstone={id:recordId,caserne:CURRENT_CASERNE_ID,type:'user',data:{id:login,_deleted:true},deleted:true};
      const result=await _rcSendRowsWithIsolation([tombstone],CU.l);
      if(!result.succeeded.some(row=>row.id===recordId)){
        showToast('Suppression serveur impossible : fiche conservée.','error');return;
      }
      _rcPendingDirty.delete(recordId);
      try{await _rcOutboxDelete([recordId]);}catch(error){console.warn('[AGAI] Nettoyage de file après suppression :',error);}
      _rcPersistPendingDirty();
    }
    const data=CASERNE_DATA[CURRENT_CASERNE_ID];
    if(data){
      data.adminLogins=(data.adminLogins||[]).filter(item=>item!==login);
      if(data.adminLogin===login)data.adminLogin=data.adminLogins[0]||'';
      data.users=(data.users||[]).filter(item=>item.l!==login);
      USERS=data.users;
    }
    saveData();rAdm();
  });
}
function updateFormateurFn(login,fn,checked){
  const u=USERS.find(x=>x.l===login);if(!u)return;
  if(!u.fonctionsFormateur)u.fonctionsFormateur=[];
  if(checked&&!u.fonctionsFormateur.includes(fn))u.fonctionsFormateur.push(fn);
  else if(!checked)u.fonctionsFormateur=u.fonctionsFormateur.filter(f=>f!==fn);
  // Si au moins une fonction formateur, auto-cocher le droit Formation
  if(u.fonctionsFormateur.length>0&&!u.rights.includes('Formation'))u.rights.push('Formation');
  if(CU&&CU.l===login){CU.fonctionsFormateur=[...u.fonctionsFormateur];CU.rights=[...u.rights];applyNavRights();}
  saveData();
  // Rafraîchir la fiche profil si ouverte
  const profPanel=document.getElementById('params-profil');
  if(profPanel&&profPanel.style.display!=='none'&&CU&&CU.l===login)rProfil();
}
function updateRight(login,right,checked){
  if(right==='Administration'){
    setCaserneAdmin(CURRENT_CASERNE_ID,login,checked);return;
  }
  const u=USERS.find(x=>x.l===login);if(!u)return;
  if(checked&&!u.rights.includes(right))u.rights.push(right);
  else if(!checked)u.rights=u.rights.filter(r=>r!==right);
  u.caserneId=CURRENT_CASERNE_ID;
  u.appRole=deriveAccountRole(u);
  _agaiSyncLinkedAccount(u);
  if(CU&&CU.l===login){CU.rights=[...u.rights];applyNavRights();}
  saveData();
  rAdm();
}
function updateUser(login,field,val){
  if(field==='grade'){openPersonnelGradeChange(login,val);return;}
  const isSAAccount=GLOBAL_ACCOUNTS.find(a=>a.l===login&&a.role==='superadmin');
  if(isSAAccount&&!isSuperAdmin())return;
  if(isSAAccount&&isSuperAdmin()){
    isSAAccount[field]=val;
    if(CU&&CU.l===login)CU[field]=val;
    const uInUsers=USERS.find(x=>x.l===login);
    if(uInUsers){
      uInUsers[field]=val;
      if(field==='fonction'&&val!=='Chef de centre'&&val!=='Adjoint au chef de centre')uInUsers.fonction2='';
      uInUsers.appRole=deriveAccountRole(uInUsers);_agaiSyncLinkedAccount(uInUsers);
    }
    saveData();
    _updateUserRefresh(login,field);
    return;
  }
  const u=USERS.find(x=>x.l===login);
  if(u){
    u[field]=val;
    if(field==='fonction'&&val!=='Chef de centre'&&val!=='Adjoint au chef de centre')u.fonction2='';
    u.caserneId=CURRENT_CASERNE_ID;
    u.appRole=deriveAccountRole(u);
    _agaiSyncLinkedAccount(u);
  }
  if(CU&&CU.l===login){
    CU[field]=val;
    CU.caserneId=CURRENT_CASERNE_ID;
    CU.appRole=deriveAccountRole(CU);
  }
  saveData();
  _updateUserRefresh(login,field);
}

function personnelGradeHistoryRows(user){
  return normalizePersonnelGradeHistory(user).slice().reverse().map(function(entry){
    const date=entry.effectiveDate===PERSONNEL_GRADE_HISTORY_BASELINE?'Grade initial connu':entry.effectiveDate.split('-').reverse().join('/');
    const future=entry.effectiveDate>personnelGradeTodayIso()?' <span style="color:#B45309;font-weight:700;">À venir</span>':'';
    return '<tr style="border-bottom:1px solid #E5E7EB;"><td style="padding:7px 8px;">'+escHtml(date)+future+'</td><td style="padding:7px 8px;font-weight:700;">'+escHtml(entry.grade)+'</td></tr>';
  }).join('');
}
function requestPersonnelGradeChange(select){
  if(!select)return;
  const login=select.dataset.login||'',user=USERS.find(function(item){return item&&item.l===login;});if(!user)return;
  const requestedGrade=select.value;
  // La liste principale reflète uniquement le grade réellement validé.
  // Fermer la fenêtre, y compris avec sa croix, ne laisse donc aucun faux changement visible.
  select.value=user.grade||'';
  openPersonnelGradeChange(login,requestedGrade);
}
function openPersonnelGradeChange(login,newGrade){
  const user=USERS.find(function(item){return item&&item.l===login;});if(!user)return;
  document.getElementById('mt').textContent='Changement de grade — '+fullName(user);
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML='<div style="font-size:12px;color:var(--t2);margin-bottom:12px;">Le nouveau grade sera utilisé pour les indemnités uniquement à partir de sa date de mise en place.</div>'
    +'<label class="fg"><span class="fgl">Nouveau grade</span><select class="fi" id="personnel-grade-new">'+GRADES.map(function(grade){return '<option'+(grade===newGrade?' selected':'')+'>'+escHtml(grade)+'</option>';}).join('')+'</select></label>'
    +'<label class="fg"><span class="fgl">Date de mise en place *</span><input class="fi" id="personnel-grade-effective" type="date"></label>'
    +'<div style="margin-top:13px;font-weight:700;font-size:12px;">Historique conservé</div><div style="max-height:210px;overflow:auto;margin-top:5px;"><table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr style="background:#F3F4F6;"><th style="padding:7px 8px;text-align:left;">Mise en place</th><th style="padding:7px 8px;text-align:left;">Grade</th></tr></thead><tbody>'+personnelGradeHistoryRows(user)+'</tbody></table></div>'
    +'<div class="brow" style="margin-top:12px;"><button class="btn pr" onclick="savePersonnelGradeChange(\''+encodeURIComponent(login)+'\')">💾 Enregistrer</button><button class="btn" onclick="cM();rAdm();">Annuler</button></div>';
  document.getElementById('mo').style.display='flex';
}
function showPersonnelGradeHistory(login){const user=USERS.find(function(item){return item&&item.l===login;});if(user)openPersonnelGradeChange(login,user.grade||GRADES[0]);}
function savePersonnelGradeChange(encodedLogin){
  const login=decodeURIComponent(encodedLogin),user=USERS.find(function(item){return item&&item.l===login;});if(!user)return;
  const grade=document.getElementById('personnel-grade-new')?.value||'',effectiveDate=document.getElementById('personnel-grade-effective')?.value||'';
  if(!effectiveDate){showToast('Renseignez la date de mise en place du grade','warn');return;}
  if(!recordPersonnelGradeChange(user,grade,effectiveDate,CU&&CU.l))return;
  const globalAccount=GLOBAL_ACCOUNTS.find(function(account){return account&&account.l===login;});
  if(globalAccount){globalAccount.gradeHistory=JSON.parse(JSON.stringify(user.gradeHistory));globalAccount._gradeHistoryUpdatedAt=user._gradeHistoryUpdatedAt;globalAccount.grade=user.grade;}
  if(CU&&CU.l===login){CU.gradeHistory=JSON.parse(JSON.stringify(user.gradeHistory));CU._gradeHistoryUpdatedAt=user._gradeHistoryUpdatedAt;CU.grade=user.grade;}
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();saveData();cM();rAdm();showToast('Grade enregistré avec sa date de mise en place','success');
}

// Rafraîchit tous les affichages concernés après une modification admin
function _updateUserRefresh(login,field){
  // Toujours rafraîchir le tableau admin (la colonne fonction2 dépend de fonction)
  setTimeout(rAdm,50);
  // Si c'est l'agent connecté : mettre à jour le bandeau et la fiche profil
  if(CU&&CU.l===login){
    // Bandeau topbar
    const t2u=document.getElementById('t2u');
    if(t2u){const cas=CC();t2u.textContent=CU.l+(cas?' — '+cas.nom:'');}
    // Grade dans le sous-titre du bandeau
    const t2r=document.getElementById('t2r');
    if(t2r)t2r.textContent=CU.rl||'';
    // Fiche profil si ouverte
    const profPanel=document.getElementById('params-profil');
    if(profPanel&&profPanel.style.display!=='none')rProfil();
  }
}
