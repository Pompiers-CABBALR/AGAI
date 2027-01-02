// === MODULE: auth.js (partie 1/2 — structure casernes + numérotation) ===
// ══════════════════════════════════════════════════════
// ARCHITECTURE MULTI-CASERNES
// ══════════════════════════════════════════════════════
// GLOBAL_ACCOUNTS : comptes spéciaux hors casernes ordinaires
// superadmin.caserneId = la caserne dont il fait partie (accès normal + accès global)
// Aucun compte privilégié ne doit être livré dans le code source.
// Les comptes existants sont chargés depuis le stockage configuré.
const GLOBAL_ACCOUNTS=[];
// Suivi daté du personnel. Les décisions d'accès sont également vérifiées
// côté serveur avant activation du dispositif ; ces fonctions évitent que
// l'interface propose une personne indisponible.
function personnelLocalDate(date){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date||new Date());
  const value=function(type){return (parts.find(function(part){return part.type===type;})||{}).value||'';};
  return value('year')+'-'+value('month')+'-'+value('day');
}
function personnelIsoDate(value){
  const text=String(value||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return'';
  const parsed=new Date(text+'T00:00:00Z');
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===text?text:'';
}
function personnelStatusAt(user,date){
  if(!user)return'actif';
  const day=personnelIsoDate(date)||personnelLocalDate();
  if(user._operationalExternal&&user._operationalBlocked)return'arret';
  const arrival=personnelIsoDate(user._personnelTransferredIn&&user._personnelTransferredIn.start);
  if(arrival&&day<arrival)return'avant_arrivee';
  const exits=(Array.isArray(user._personnelExits)?user._personnelExits:[]).concat(user._personnelExit?[user._personnelExit]:[]);
  const activeExit=exits.filter(function(exit){
    const start=personnelIsoDate(exit&&exit.start),cancelled=personnelIsoDate(exit&&exit.cancelledFrom);
    return !!start&&start<=day&&(!cancelled||day<cancelled)&&['demission','licenciement','retraite'].includes(exit.kind);
  }).sort(function(a,b){return b.start.localeCompare(a.start);})[0];
  if(activeExit)return activeExit.kind;
  const transfer=user._personnelTransferredOut;
  if(transfer&&personnelIsoDate(transfer.start)&&personnelIsoDate(transfer.start)<=day)return'mutation';
  const periods=Array.isArray(user._personnelPeriods)?user._personnelPeriods:[];
  const active=periods.filter(function(period){
    if(!period||period.cancelledAt||!['arret','disponibilite','suspension'].includes(period.kind))return false;
    const start=personnelIsoDate(period.start),end=personnelIsoDate(period.end),cancelled=personnelIsoDate(period.cancelledFrom);
    return !!start&&start<=day&&(!end||day<=end)&&(!cancelled||day<cancelled);
  });
  if(active.some(function(period){return period.kind==='suspension';}))return'suspension';
  if(active.some(function(period){return period.kind==='disponibilite';}))return'disponibilite';
  if(active.length)return'arret';
  return'actif';
}
function personnelCanExtendPeriod(user,status,startDate,today){
  const start=personnelIsoDate(startDate),day=personnelIsoDate(today);
  if(!user||!start||!day||start<=day||status!=='arret'
    ||personnelStatusAt(user,day)!==status)return false;
  const previousDay=new Date(Date.parse(start+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  return (Array.isArray(user._personnelPeriods)?user._personnelPeriods:[]).some(function(period){
    return period&&period.kind===status&&!period.cancelledAt&&!period.cancelledFrom
      &&personnelIsoDate(period.start)<=day&&personnelIsoDate(period.end)===previousDay;
  });
}
function personnelCanLogin(user,date){
  const status=personnelStatusAt(user,date);
  return status==='actif'||status==='arret';
}
function personnelCanOperate(user,date){return personnelStatusAt(user,date)==='actif';}
function personnelCanOperateForPeriod(user,startDate,endDate){
  const start=personnelIsoDate(startDate),end=personnelIsoDate(endDate||startDate);
  if(!start||!end||end<start)return false;
  if(!user)return false;
  const arrival=personnelIsoDate(user._personnelTransferredIn&&user._personnelTransferredIn.start);
  if(arrival&&start<arrival||user._operationalExternal&&user._operationalBlocked)return false;
  const blockedFrom=function(record){
    const date=personnelIsoDate(record&&record.start),cancelled=personnelIsoDate(record&&record.cancelledFrom);
    return !!date&&date<=end&&(!cancelled||cancelled>start);
  };
  if((Array.isArray(user._personnelExits)?user._personnelExits:[]).some(blockedFrom)
    ||blockedFrom(user._personnelExit)||blockedFrom(user._personnelTransferredOut))return false;
  return !(Array.isArray(user._personnelPeriods)?user._personnelPeriods:[]).some(function(period){
    if(!period||period.cancelledAt||!['arret','disponibilite','suspension'].includes(period.kind))return false;
    const from=personnelIsoDate(period.start),through=personnelIsoDate(period.end),cancelled=personnelIsoDate(period.cancelledFrom);
    return !!from&&from<=end&&(!through||through>=start)&&(!cancelled||cancelled>start);
  });
}
function personnelIsOnActiveRoster(user,date){
  return !['demission','licenciement','retraite','mutation','avant_arrivee'].includes(personnelStatusAt(user,date));
}
function personnelCurrentRecord(login){
  const wanted=String(login||'').trim().toLowerCase();if(!wanted)return null;
  const current=(typeof USERS!=='undefined'&&Array.isArray(USERS)?USERS:[]).find(function(user){
    return user&&user.l===wanted&&!user._personnelTransferredOut;
  });
  if(current)return current;
  for(const caserneId of Object.keys(CASERNE_DATA||{})){
    const user=((CASERNE_DATA[caserneId]||{}).users||[]).find(function(item){
      return item&&item.l===wanted&&!item._personnelTransferredOut;
    });
    if(user)return user;
  }
  return null;
}
function personnelUnavailableForPeriod(logins,startDate,endDate){
  for(const login of [...new Set((logins||[]).filter(Boolean))]){
    const user=personnelCurrentRecord(login);
    if(user&&!personnelCanOperateForPeriod(user,startDate,endDate)){
      return {login:login,status:personnelStatusAt(user,startDate)};
    }
  }
  return null;
}
function personnelApplyDecision(user,status,startDate,endDate,actor,recordedAt){
  const start=personnelIsoDate(startDate),end=endDate?personnelIsoDate(endDate):'';
  if(!user||!start||!['actif','arret','disponibilite','suspension','demission','licenciement','retraite'].includes(status)
    ||(endDate&&!end)||(end&&end<start)||(status==='disponibilite'&&!end)
    ||(['demission','licenciement','retraite'].includes(status)&&end))return false;
  if(!Array.isArray(user._personnelPeriods))user._personnelPeriods=[];
  if(!Array.isArray(user._personnelExits))user._personnelExits=[];
  if(user._personnelExit&&!user._personnelExits.some(function(exit){return exit.kind===user._personnelExit.kind&&exit.start===user._personnelExit.start;})){
    user._personnelExits.push(user._personnelExit);
  }
  user._personnelPeriods.forEach(function(period){
    if(!period.cancelledAt&&(!period.cancelledFrom||period.cancelledFrom>start))period.cancelledFrom=start;
  });
  user._personnelExits.forEach(function(exit){
    if(!exit.cancelledFrom||exit.cancelledFrom>start)exit.cancelledFrom=start;
  });
  user._personnelExit=null;
  if(['arret','disponibilite','suspension'].includes(status))user._personnelPeriods.push({kind:status,start:start,end:end||null});
  else if(status!=='actif'){
    user._personnelExit={kind:status,start:start};
    user._personnelExits.push(user._personnelExit);
  }
  if(!Array.isArray(user._personnelHistory))user._personnelHistory=[];
  user._personnelHistory.push({status:status,start:start,end:end||null,actor:String(actor||''),recordedAt:String(recordedAt||new Date().toISOString())});
  return true;
}
// Prépare les deux fiches d'une mutation approuvée sans modifier les données.
// Le transfert effectif doit être atomique côté serveur et approuvé par le SA.
function personnelBuildTransferRecords(user,targetCaserneId,startDate,approvedBy,requestId,recordedAt){
  const source=String(user&&user.caserneId||''),target=String(targetCaserneId||'');
  const start=personnelIsoDate(startDate);
  const targetKnown=typeof CASERNES!=='undefined'&&CASERNES.some(function(c){return c&&c.id===target&&c.id!=='EMAJ';});
  const targetUsers=CASERNE_DATA&&CASERNE_DATA[target]&&CASERNE_DATA[target].users;
  if(!user||!user.l||user._isSA||!source||source===target||!targetKnown||!Array.isArray(targetUsers)
    ||targetUsers.some(function(item){return item&&item.l===user.l&&!item._personnelTransferredOut;})||!start
    ||!String(approvedBy||'').trim()||!String(requestId||'').trim()
    ||!personnelIsOnActiveRoster(user,start)||user._personnelTransferredOut)return null;
  const historical=JSON.parse(JSON.stringify(user));
  const active=JSON.parse(JSON.stringify(user));
  const event={status:'mutation',start:start,target:target,source:source,
    actor:String(approvedBy),requestId:String(requestId),recordedAt:String(recordedAt||new Date().toISOString())};
  historical._personnelTransferredOut={start:start,target:target,approvedBy:event.actor,requestId:event.requestId,recordedAt:event.recordedAt};
  historical._personnelHistory=(Array.isArray(historical._personnelHistory)?historical._personnelHistory:[]).concat([event]);
  active.caserneId=target;
  active._personnelTransferredIn={start:start,source:source,approvedBy:event.actor,requestId:event.requestId,recordedAt:event.recordedAt};
  active._personnelHistory=(Array.isArray(active._personnelHistory)?active._personnelHistory:[]).concat([event]);
  delete active._personnelTransferredOut;
  delete active._personnelTransferRequest;
  delete active._isSA;
  delete active.role;
  active.responsableFormation=false;
  active._personnelLocalRolesReset=true;
  active.appRole='agent';
  active.rl='Utilisateur';
  active.rights=(Array.isArray(active.rights)?active.rights:[]).filter(function(right){return right!=='Administration';});
  if(active.fonction==='Chef de centre'||active.fonction==='Adjoint au chef de centre'){
    active.fonction='Équipier';active.fonction2='';
  }
  return {source:historical,target:active};
}
// Helpers
function isSuperAdmin(){return GLOBAL_ROLE==='superadmin'&&!window._superAdminDisabled;}
function isChefCorps(){return GLOBAL_ROLE==='chef_corps';}
function isInterventionComptabilisee(iv){
  // Une mission de renfort possède son propre rapport mais ne doit pas
  // augmenter le nombre d'interventions opérationnelles.
  return !!(iv&&iv.s==='terminee'&&!iv._refugeAnimalier&&!iv._isRenfort);
}
function isInterventionPersonnelComptabilisee(iv){
  // Les renforts restent pris en compte pour les agents, leurs heures et
  // leurs indemnités, même s'ils sont exclus des autres statistiques.
  return !!(iv&&iv.s==='terminee'&&!iv._refugeAnimalier
    &&(iv._isSdisPersonnelRenfort!==true||iv._crValide===true));
}
const PILP_STAT_NATURE='Nid de frelons asiatiques — PILP';
function statsInterventionNatures(){
  const natures=NAT.filter(function(n){return n.l!==PILP_STAT_NATURE;});
  const frelons=natures.findIndex(function(n){return n.l==='Nid de frelons asiatiques';});
  const abeilles=natures.findIndex(function(n){return n.l==="Essaim d'abeilles"||n.l==='Essaim d’abeilles';});
  const position=frelons>=0?frelons+1:abeilles>=0?abeilles:natures.length;
  natures.splice(position,0,{l:PILP_STAT_NATURE,i:'🎯',label:'Nid de frelons asiatiques - PILP'});
  return natures;
}
function statsCountableInterventions(standard,pilp){
  const result=[],seen=new Set(),pilpRows=Array.isArray(pilp)?pilp:[];
  pilpRows.concat(Array.isArray(standard)?standard:[]).forEach(function(iv){
    const dedicated=pilpRows.includes(iv);
    if(!iv||!isInterventionComptabilisee(iv)||!dedicated&&(iv._isPilip||iv._lienPilpSourceId))return;
    // Les copies techniques partagent un id. Deux passages réels liés au
    // même appel gardent leurs propres ids et restent deux interventions.
    if(iv.id&&seen.has(iv.id))return;
    if(iv.id)seen.add(iv.id);
    const isPilp=dedicated||iv._pilpSurPlace===true||/[—–-]\s*PILP\s*$/i.test(String(iv.n||''));
    result.push(isPilp?Object.assign({},iv,{n:PILP_STAT_NATURE}):iv);
  });
  return result;
}
function statsCommunesIntervenuesEnPremier(interventions){
  const actives=new Set((interventions||[]).map(function(iv){return String(iv&&iv.com||'').trim();}).filter(Boolean));
  return COM.map(function(commune){return typeof commune==='string'?commune:commune.nom;}).sort(function(a,b){
    const activeA=actives.has(a)?1:0,activeB=actives.has(b)?1:0;
    return activeB-activeA||String(a).localeCompare(String(b),'fr',{sensitivity:'base'});
  });
}
function isResponsableFormation(user){
  const account=user||CU;
  if(!account)return false;
  if(account.responsableFormation===true)return true;
  const stored=(USERS||[]).find(u=>u.l===account.l);
  return !!(stored&&stored.responsableFormation===true);
}
function canAccessFraisAdministratifs(){
  if(isSuperAdmin()||isChefCorps())return true;
  if(!CU)return false;
  return CU.fonction==='Chef de centre'||CU.fonction==='Adjoint au chef de centre'||isResponsableFormation(CU);
}
function getSuperAdminAccount(){return GLOBAL_ACCOUNTS.find(a=>a.role==='superadmin');}
function getChefCorpsAccount(){return GLOBAL_ACCOUNTS.find(a=>a.role==='chef_corps');}
function getChefCorpsCandidates(){
  const candidates=[];const seen={};
  OP_CASERNES().forEach(function(caserne){
    const data=CASERNE_DATA[caserne.id];
    (data&&Array.isArray(data.users)?data.users:[]).forEach(function(user){
      if(!user||!user.l||user._isSA||seen[user.l])return;
      seen[user.l]=true;
      candidates.push(Object.assign({},user,{_sourceCaserneId:caserne.id,_sourceCaserneNom:caserne.nom}));
    });
  });
  const current=getChefCorpsAccount();
  if(current&&current.l&&!seen[current.l]){
    candidates.push(Object.assign({},current,{_sourceCaserneId:current.homeCaserneId||'EMAJ',_sourceCaserneNom:current.homeCaserneNom||'État-Major'}));
  }
  return candidates.sort(function(a,b){return String(a.nom||'').localeCompare(String(b.nom||''),'fr')||String(a.prenom||'').localeCompare(String(b.prenom||''),'fr');});
}
function repairKnownChefCorpsAssignment(){
  const account=getChefCorpsAccount();
  if(!account||account._assignmentProtectedV85===true)return false;
  account.prenom='Vincent';account.nom='Fabre';
  const desiredLogin='fabre.vincent';
  const collision=GLOBAL_ACCOUNTS.some(function(other){return other!==account&&other.l===desiredLogin;});
  if(!collision)account.l=desiredLogin;
  account.role='chef_corps';account.appRole='chef_corps';account.caserneId='EMAJ';account._assignmentProtectedV85=true;
  return true;
}
function accountNameKey(account){
  return String((account&&account.prenom||'')+' '+(account&&account.nom||'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
}
function getCaserneAdmins(caserneId){
  const data=CASERNE_DATA[caserneId];
  if(!data||!Array.isArray(data.users))return [];
  const declared=[];
  (Array.isArray(data.adminLogins)?data.adminLogins:[]).forEach(function(login){
    if(login&&!declared.includes(login))declared.push(login);
  });
  // Compatibilité avec les anciennes sauvegardes qui ne contenaient qu'un adminLogin.
  if(data.adminLogin&&!declared.includes(data.adminLogin))declared.push(data.adminLogin);
  data.users.forEach(function(user){
    if(user&&!user._isSA&&Array.isArray(user.rights)&&user.rights.includes('Administration')&&!declared.includes(user.l))declared.push(user.l);
  });
  // Migration corrective connue : Pascal Douvrin reste administrateur de Lapugnoy.
  if(!declared.length&&caserneId==='CIS05'){
    const pascal=data.users.find(function(user){return accountNameKey(user)==='pascaldouvrin';});
    if(pascal)declared.push(pascal.l);
  }
  const admins=declared.map(function(login){
    return data.users.find(function(user){return user&&user.l===login&&!user._isSA&&!user._personnelTransferredOut&&!user._personnelLocalRolesReset&&!user._operationalExternal;});
  }).filter(Boolean);
  data.adminLogins=admins.map(function(admin){return admin.l;});
  data.adminLogin=data.adminLogins[0]||'';
  return admins;
}
function getCaserneAdmin(caserneId){return getCaserneAdmins(caserneId)[0]||null;}
function normalizeCaserneAdminAssignments(){
  OP_CASERNES().forEach(function(caserne){
    const data=CASERNE_DATA[caserne.id];if(!data||!Array.isArray(data.users))return;
    const admins=getCaserneAdmins(caserne.id);
    const adminLogins=new Set(admins.map(function(admin){return admin.l;}));
    data.adminLogins=[...adminLogins];
    data.adminLogin=data.adminLogins[0]||'';
    data.users.forEach(function(user){
      if(user._personnelTransferredOut||user._operationalExternal)return;
      user.rights=Array.isArray(user.rights)?user.rights:[];
      if(user._isSA){
        ["Prise d'appel","Interventions","Historique complet","Chef d'agrès","Tireur PILP","Administration"].forEach(function(right){if(!user.rights.includes(right))user.rights.push(right);});
      } else if(adminLogins.has(user.l)){if(!user.rights.includes('Administration'))user.rights.push('Administration');}
      else user.rights=user.rights.filter(function(right){return right!=='Administration';});
      user.appRole=deriveAccountRole(user);
    });
  });
}

function deriveAccountRole(account){
  if(!account)return 'agent';
  if(account._operationalExternal)return 'agent';
  if(account.role==='superadmin'||account._isSA)return 'superadmin';
  if(account.role==='chef_corps')return 'chef_corps';
  if(Array.isArray(account.rights)&&account.rights.includes('Administration'))return 'administrateur_caserne';
  if(account.responsableFormation===true)return 'responsable_formation';
  if(account.fonction==='Chef de centre')return 'chef_centre';
  if(account.fonction==='Adjoint au chef de centre')return 'adjoint_chef_centre';
  return 'agent';
}

function normalizeAllAccountMetadata(){
  GLOBAL_ACCOUNTS.forEach(function(account){
    normalizePersonnelGradeHistory(account);
    account.grade=personnelGradeForDate(account,personnelGradeTodayIso())||account.grade;
    account.appRole=deriveAccountRole(account);
    if(!account.caserneId&&account.role==='chef_corps')account.caserneId='EMAJ';
  });
  Object.keys(CASERNE_DATA).forEach(function(cid){
    if(cid.startsWith('_'))return;
    const data=CASERNE_DATA[cid];
    (data&&Array.isArray(data.users)?data.users:[]).forEach(function(user){
      if(user._personnelTransferredOut||user._operationalExternal)return;
      normalizePersonnelGradeHistory(user);
      user.grade=personnelGradeForDate(user,personnelGradeTodayIso())||user.grade;
      user.caserneId=cid;
      user.appRole=deriveAccountRole(user);
    });
  });
  normalizeCaserneAdminAssignments();
}

function getCurrentAccessScope(){
  if(!CU)return null;
  return {
    login:CU.l,
    caserneId:CU.caserneId||CURRENT_CASERNE_ID||'',
    appRole:CU.appRole||deriveAccountRole(CU)
  };
}
let CASERNES=[
  {id:'CIS01',nom:'UT Cuinchy',                   code:'CUI',couleur:'#C0392B',email:'',astreintePhone:'',adresse:'',latitude:null,longitude:null},
  {id:'CIS02',nom:'UT Divion',                    code:'DIV',couleur:'#2980B9',email:'',astreintePhone:'',adresse:'',latitude:null,longitude:null},
  {id:'CIS03',nom:'UT Hersin-Coupigny',           code:'HER',couleur:'#1ABC9C',email:'',astreintePhone:'',adresse:'',latitude:null,longitude:null},
  {id:'CIS04',nom:'UT Isbergues',                 code:'ISB',couleur:'#8E44AD',email:'',astreintePhone:'',adresse:'',latitude:null,longitude:null},
  {id:'CIS05',nom:'UT Lapugnoy',                  code:'LAP',couleur:'#E67E22',email:'',astreintePhone:'06 32 13 28 53',adresse:'',latitude:null,longitude:null},
  {id:'CIS06',nom:'UT Noyelles-lès-Vermelles',code:'NOY',couleur:'#16A085',email:'',astreintePhone:'',adresse:'',latitude:null,longitude:null},
  {id:'CIS07',nom:'UT Sailly-Labourse',           code:'SAI',couleur:'#D35400',email:'',astreintePhone:'',adresse:'',latitude:null,longitude:null},
  {id:'EMAJ',nom:'État-Major',                     code:'EMA',couleur:'#1D4ED8',email:'',astreintePhone:'',adresse:'',latitude:null,longitude:null,_emaj:true},
];
const CASERNE_DATA={};
function initCaserneData(cid){
  if(CASERNE_DATA[cid])return;
  const c=CASERNES.find(x=>x.id===cid);
  // L'État-Major est l'espace de saisie du chef de corps : pas de compte admin dédié
  // Aucun administrateur avec un mot de passe connu n'est créé automatiquement.
  const defaultUsers=[];
  CASERNE_DATA[cid]={
    users:defaultUsers,adminLogins:[],adminLogin:'',
    ivs:[],pilpIvs:[],equipes:[],dispos:{},piquets:{},planningRotations:{},disposValidated:{},piquetsValidated:{},renforts:[],astrTelDuties:[],
    astrConfig:{granularity:60,engins:['VTU-01','VTU-02','VTU-03','VPI'],deadline:{dayOfWeek:5,hour:23,minute:59},deadlinePiquet:{dayOfWeek:0,hour:18,minute:0},weekStartDay:1,weekStartHour:0},
    _stationLocation:null,_operationalStartGeolocationEnabled:undefined,_rainModeAllowed:false,rainMode:{active:false,until:null,history:[]},
  };
}
CASERNES.forEach(c=>initCaserneData(c.id));
// Casernes opérationnelles (exclut l'État-Major, qui est l'espace de saisie du chef de corps)
function OP_CASERNES(){return CASERNES.filter(c=>c.id!=='EMAJ');}
// Trier uniquement les choix affichés, sans réordonner le catalogue synchronisé.
// L'État-Major reste en tête lorsqu'il figure dans la liste.
function sortedCasernesForDisplay(stations){
  return (stations||[]).slice().sort(function(a,b){
    if(a.id==='EMAJ')return b.id==='EMAJ'?0:-1;
    if(b.id==='EMAJ')return 1;
    return String(a.nom||'').localeCompare(String(b.nom||''),'fr',{sensitivity:'base'});
  });
}
let CURRENT_CASERNE_ID=null;
// Configuration globale des types d'engins (nombre de places + rôles), partagée entre casernes.
// Chaque rôle : {role:'...', n:nombre}. Modifiable par le superadmin.
let ENGIN_TYPES=[
  {type:'VTU',roles:[{role:"Chef d\u2019agrès",n:1},{role:'Conducteur',n:1},{role:'Équipier',n:1}]},
  {type:'VPI',roles:[{role:"Chef d\u2019agrès",n:1},{role:'Conducteur',n:1},{role:"Chef d\u2019équipe",n:1},{role:'Équipier',n:1}]},
  {type:'VL', roles:[{role:"Chef d\u2019agrès",n:1}]},
];
const ENGIN_ROLES_DISPONIBLES=["Chef d\u2019agrès","Conducteur","Chef d\u2019équipe","Équipier"];
// ── Configuration Supabase (bascule prudente) ──
// USE_SUPABASE : false = JSONBin (comportement actuel), true = Supabase temps réel.
// Bascule toute la synchro d'un seul mot. Tant que false, RIEN ne change.
const USE_SUPABASE = true;
const USE_RECORDS = true;
const AGAI_RUNTIME_CONFIG=Object.freeze(window.AGAI_CONFIG||{});
const SB_URL  = AGAI_RUNTIME_CONFIG.supabaseUrl||'https://lpzblzqxmoiwghvkhqnt.supabase.co';
const SB_KEY  = AGAI_RUNTIME_CONFIG.supabasePublishableKey||'sb_publishable_dkzyaOmA-FeBhL4c1z_KZw_nOdOTWuL';
const SB_REST = SB_URL + '/rest/v1';
const SB_GLOBAL_ROW = '_GLOBAL';
const PERSONNEL_SECURE_CIS05_PILOT=typeof location!=='undefined'
  &&AGAI_RUNTIME_CONFIG.personnelOnlineGateEnabled!==true
  &&new URLSearchParams(location.search).get('secureCis05Pilot')==='1';
const AUTH_LINK_MODE = PERSONNEL_SECURE_CIS05_PILOT?'on'
  :['off','canary','on'].includes(AGAI_RUNTIME_CONFIG.accountLinkMode)
    ? AGAI_RUNTIME_CONFIG.accountLinkMode
    : (AGAI_RUNTIME_CONFIG.accountLinkEnabled===true?'on':'off');
const AUTH_LINK_ENABLED = AUTH_LINK_MODE!=='off';
// Le seul réglage public ne doit jamais pouvoir activer la fonction tant que
// le chargement et les écritures des données utilisent encore l'accès anon.
// Passer ce verrou à true seulement après migration et tests Auth/RLS complets.
const PERSONNEL_AUTH_CUTOVER_SUPPORTED=true;
const PERSONNEL_ONLINE_GATE=PERSONNEL_AUTH_CUTOVER_SUPPORTED
  &&(AGAI_RUNTIME_CONFIG.personnelOnlineGateEnabled===true||PERSONNEL_SECURE_CIS05_PILOT);
const SECURE_RENFORTS_PILOT=typeof location!=='undefined'
  &&new URLSearchParams(location.search).get('secureRenfortPilot')==='1';
const SECURE_RENFORTS_ENABLED=PERSONNEL_ONLINE_GATE
  &&(AGAI_RUNTIME_CONFIG.secureRenfortsEnabled===true||SECURE_RENFORTS_PILOT);
const SECURE_TRANSFERS_PILOT=typeof location!=='undefined'
  &&new URLSearchParams(location.search).get('secureTransferPilot')==='1';
const SECURE_APL_PILOT=typeof location!=='undefined'
  &&(new URLSearchParams(location.search).get('secureAplPilot')==='1'||SECURE_TRANSFERS_PILOT);
const SECURE_APL_ENABLED=PERSONNEL_ONLINE_GATE
  &&(AGAI_RUNTIME_CONFIG.secureAplNumberingEnabled===true||SECURE_APL_PILOT);
const SECURE_TRANSFERS_ENABLED=PERSONNEL_ONLINE_GATE&&SECURE_APL_ENABLED
  &&(AGAI_RUNTIME_CONFIG.secureTransfersEnabled===true||SECURE_TRANSFERS_PILOT);
const AUTH_LINK_CANARY_LOGINS = new Set((Array.isArray(AGAI_RUNTIME_CONFIG.accountLinkCanaryLogins)?AGAI_RUNTIME_CONFIG.accountLinkCanaryLogins:[]).map(function(login){return String(login||'').trim().toLowerCase();}));
const AUTH_LINK_NEW_CANARY_LOGINS=new Set((Array.isArray(AGAI_RUNTIME_CONFIG.accountLinkNewCanaryLogins)?AGAI_RUNTIME_CONFIG.accountLinkNewCanaryLogins:[]).map(function(login){return String(login||'').trim().toLowerCase();}));
function _agaiIsNewLinkPilot(login){return AUTH_LINK_NEW_CANARY_LOGINS.has(String(login||'').trim().toLowerCase());}
const AUTH_LINK_ENDPOINT = AGAI_RUNTIME_CONFIG.accountLinkEndpoint||SB_URL+'/functions/v1/agai-account-link';
const AUTH_LINK_SESSION_KEY='agai_supabase_auth_v239';
let _agaiAuthSession=null;
let _agaiAuthBridgeState=AUTH_LINK_ENABLED?'unknown':'disabled';
let _agaiAuthBridgeHealth=null;
let _agaiAuthBridgeCheckedAt=0;
let _agaiAuthRefreshTimer=null;
let _agaiAuthRefreshFailureCount=0;
let _agaiAuthLinkRetryAfter=0;
let _agaiAuthPilotInFlight=false;
let _agaiPilotCreateOnlyAvailable=false;
let _agaiPilotCreateOnlyCheckedAt=0;
let _agaiPilotCreateOnlyCheckedLogin='';
const _agaiPilotNewLinkCompleteLogins=new Set();
if(AUTH_LINK_MODE==='canary')try{localStorage.removeItem(AUTH_LINK_SESSION_KEY);}catch(error){}
let _agaiLastDataSnapshot=null;
const AGAI_SERVER_CIRCUIT_KEY='agai_server_circuit_v1';
const AGAI_SERVER_CIRCUIT_MS=5*60*1000;
let _agaiServerFailureCount=0;
let _agaiServerCircuitOpenUntil=0;
let _agaiServerProbeInFlight=false;
try{
  const savedCircuit=JSON.parse(localStorage.getItem(AGAI_SERVER_CIRCUIT_KEY)||'null');
  if(savedCircuit&&Number(savedCircuit.until)>Date.now()){
    _agaiServerFailureCount=Math.max(2,Number(savedCircuit.failures)||2);
    _agaiServerCircuitOpenUntil=Number(savedCircuit.until)||0;
  }
}catch(error){}
function _agaiIsSupabaseRequest(url){return String(url||'').startsWith(SB_URL+'/');}
function _agaiPersistServerCircuit(){
  try{
    if(_agaiServerCircuitOpenUntil>Date.now())localStorage.setItem(AGAI_SERVER_CIRCUIT_KEY,JSON.stringify({until:_agaiServerCircuitOpenUntil,failures:_agaiServerFailureCount}));
    else localStorage.removeItem(AGAI_SERVER_CIRCUIT_KEY);
  }catch(error){}
}
function _agaiServerCircuitWaitMs(){return Math.max(0,_agaiServerCircuitOpenUntil-Date.now());}
function _agaiRegisterServerFailure(){
  _agaiServerFailureCount++;
  if(_agaiServerFailureCount>=2)_agaiServerCircuitOpenUntil=Date.now()+AGAI_SERVER_CIRCUIT_MS;
  _agaiPersistServerCircuit();
}
function _agaiRegisterServerSuccess(){
  _agaiServerFailureCount=0;_agaiServerCircuitOpenUntil=0;_agaiPersistServerCircuit();
}
function _agaiAllowServerProbeNow(){
  _agaiServerCircuitOpenUntil=0;_agaiServerFailureCount=Math.max(2,_agaiServerFailureCount);_agaiPersistServerCircuit();
}
async function _agaiFetchWithTimeout(url,options,timeoutMs){
  const supabaseRequest=_agaiIsSupabaseRequest(url),probe=supabaseRequest&&_agaiServerFailureCount>=2;
  if(supabaseRequest&&_agaiServerCircuitWaitMs()>0)throw new Error('Service Supabase en pause de protection');
  if(probe&&_agaiServerProbeInFlight)throw new Error('Vérification Supabase déjà en cours');
  if(probe)_agaiServerProbeInFlight=true;
  const controller=new AbortController(),delay=Math.max(3000,Number(timeoutMs)||15000);
  const timer=setTimeout(function(){controller.abort();},delay);
  try{
    const response=await fetch(url,Object.assign({},options||{},{signal:controller.signal}));
    if(supabaseRequest){
      if(response.status===0||response.status===502||response.status===503||response.status===504)_agaiRegisterServerFailure();
      else if(response.ok)_agaiRegisterServerSuccess();
    }
    return response;
  }
  catch(error){
    if(supabaseRequest)_agaiRegisterServerFailure();
    if(error&&error.name==='AbortError')throw new Error('Délai serveur dépassé après '+Math.round(delay/1000)+' s');
    throw error;
  }
  finally{clearTimeout(timer);if(probe)_agaiServerProbeInFlight=false;}
}
function CC(){return CASERNES.find(c=>c.id===CURRENT_CASERNE_ID)||null;}
function CD(){if(!CURRENT_CASERNE_ID)return null;initCaserneData(CURRENT_CASERNE_ID);return CASERNE_DATA[CURRENT_CASERNE_ID];}
function getCaserneStationLocation(caserneId){
  const id=caserneId||CURRENT_CASERNE_ID;
  const caserne=CASERNES.find(function(item){return item.id===id;})||{};
  const data=CASERNE_DATA[id]||{};
  const stored=data._stationLocation&&typeof data._stationLocation==='object'?data._stationLocation:{};
  const latitude=parseCaserneCoordinate(stored.latitude!=null?stored.latitude:caserne.latitude);
  const longitude=parseCaserneCoordinate(stored.longitude!=null?stored.longitude:caserne.longitude);
  return {latitude:latitude,longitude:longitude,address:String(stored.address||caserne.adresse||'')};
}
function setCaserneStationLocation(caserneId,position){
  const caserne=CASERNES.find(function(item){return item.id===caserneId;});if(!caserne||!position)return;
  initCaserneData(caserneId);
  const location={latitude:Number(position.latitude),longitude:Number(position.longitude),address:String(position.label||position.address||'')};
  caserne.latitude=location.latitude;caserne.longitude=location.longitude;caserne.adresse=location.address;
  CASERNE_DATA[caserneId]._stationLocation=location;
}
// Proxies
let USERS=[];let IVS=[];let PILP_IVS=[];let EQUIPES=[];let DISPOS={};let PIQUETS={};let DISPOS_VALIDATED={};let PIQUETS_VALIDATED={};let PLANNING_ROTATIONS={};let DISPOS_UNLOCKED={};let DISPO_REQUESTS={};let ASTR_CONFIG={granularity:60,engins:[],deadline:{dayOfWeek:5,hour:23,minute:59},deadlinePiquet:{dayOfWeek:0,hour:18,minute:0},weekStartDay:1,weekStartHour:0};
let LOGIN_HISTORY=[];
let LOGIN_HISTORY_DELETED={};
const LOGIN_HISTORY_MAX=5000;
const LOGIN_HISTORY_PER_ACCOUNT_MAX=6;
// Une présence partagée toutes les cinq minutes suffit pour l'exploitation.
// L'ancien rythme inférieur à une minute provoquait des écritures permanentes.
const LOGIN_PRESENCE_TIMEOUT_MS=12*60*1000;
let _equipeIsolationCleanupTimer=null;
const _equipeIsolationCleanupPending={};
function normalizeEquipesForCaserne(cid,d){
  const result={changed:false,removedIds:[]};
  if(!cid||!d)return result;
  d.users=Array.isArray(d.users)?d.users:[];
  d.equipes=Array.isArray(d.equipes)?d.equipes:[];
  const localLogins=new Set(d.users.filter(Boolean).map(function(user){return user.l;}).filter(Boolean));
  const foreignLogins=new Set();
  Object.keys(CASERNE_DATA).forEach(function(otherCid){
    if(otherCid===cid||otherCid.startsWith('_'))return;
    const other=CASERNE_DATA[otherCid];
    (other&&Array.isArray(other.users)?other.users:[]).forEach(function(user){
      if(user&&user.l&&!localLogins.has(user.l))foreignLogins.add(user.l);
    });
  });
  GLOBAL_ACCOUNTS.forEach(function(account){
    if(account&&account.l&&account.caserneId&&account.caserneId!==cid&&!localLogins.has(account.l))foreignLogins.add(account.l);
  });
  const kept=[];
  d.equipes.forEach(function(eq){
    if(!eq||!eq.id){result.changed=true;return;}
    const members=Array.isArray(eq.membres)?eq.membres.filter(Boolean):[];
    const refs=Array.from(new Set([eq.resp].concat(members).filter(Boolean)));
    const localCount=refs.filter(function(login){return localLogins.has(login);}).length;
    const foreignCount=refs.filter(function(login){return foreignLogins.has(login)&&!localLogins.has(login);}).length;
    const explicitlyForeign=!!(eq.caserneId&&eq.caserneId!==cid);
    // Ne jamais conclure qu'une équipe est étrangère uniquement parce que la
    // liste du personnel reçue est vide ou partielle. Lors d'une panne réseau,
    // cette ancienne déduction pouvait masquer l'équipe puis planifier sa
    // suppression sur le serveur. Seul un caserneId explicite fait foi.
    if(explicitlyForeign){
      result.changed=true;result.removedIds.push(eq.id);return;
    }
    if(eq.caserneId!==cid){eq.caserneId=cid;result.changed=true;}
    const scopedMembers=members.filter(function(login){return localLogins.has(login)||!foreignLogins.has(login);});
    if(scopedMembers.length!==members.length){eq.membres=scopedMembers;result.changed=true;}
    else if(!Array.isArray(eq.membres)){eq.membres=scopedMembers;result.changed=true;}
    if(eq.resp&&foreignLogins.has(eq.resp)&&!localLogins.has(eq.resp)){eq.resp='';result.changed=true;}
    kept.push(eq);
  });
  if(kept.length!==d.equipes.length){d.equipes=kept;result.changed=true;}
  if(result.removedIds.length&&d.planningRotations){
    const removed=new Set(result.removedIds);
    Object.keys(d.planningRotations).forEach(function(wk){
      const value=d.planningRotations[wk];
      if(Array.isArray(value)){
        const next=value.map(function(id){return removed.has(id)?'':id;});
        while(next.length&&!next[next.length-1])next.pop();
        if(next.length)d.planningRotations[wk]=next.length===1?next[0]:next;
        else delete d.planningRotations[wk];
      }else if(removed.has(value))delete d.planningRotations[wk];
    });
  }
  return result;
}
function scheduleEquipeIsolationCleanup(cid,result){
  if(!result||!result.changed||!cid)return;
  if(!_equipeIsolationCleanupPending[cid])_equipeIsolationCleanupPending[cid]=new Set();
  (result.removedIds||[]).forEach(function(id){_equipeIsolationCleanupPending[cid].add(id);});
  if(_equipeIsolationCleanupTimer)return;
  _equipeIsolationCleanupTimer=window.setTimeout(async function(){
    _equipeIsolationCleanupTimer=null;
    const pending=Object.keys(_equipeIsolationCleanupPending).map(function(caserneId){
      const ids=Array.from(_equipeIsolationCleanupPending[caserneId]||[]);
      delete _equipeIsolationCleanupPending[caserneId];
      return {caserneId:caserneId,ids:ids};
    });
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcMarkDeleted==='function'){
      for(const item of pending){if(item.ids.length)await _rcMarkDeleted(item.caserneId,'equipe',item.ids);}
    }
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    saveData(true);
  },0);
}
function syncCaserneContext(){
  const d=CD();
  if(!d){USERS=[];IVS=[];PILP_IVS=[];EQUIPES=[];DISPOS={};PIQUETS={};return;}
  // Le chef de corps reste un compte global. Une copie virtuelle le rend
  // sélectionnable dans son espace sans créer une deuxième fiche serveur.
  d.users=Array.isArray(d.users)?d.users:[];
  for(let i=d.users.length-1;i>=0;i--){
    if(d.users[i]&&d.users[i]._isGlobalChefCorps)d.users.splice(i,1);
  }
  const chief=CURRENT_CASERNE_ID==='EMAJ'&&typeof getChefCorpsAccount==='function'
    ?getChefCorpsAccount():null;
  if(chief&&chief.l){
    const virtual=Object.assign({},chief,{caserneId:'EMAJ',appRole:'chef_corps',
      fonction:'Chef de corps',_isGlobalChefCorps:true,
      rights:Array.isArray(chief.rightsCC)?chief.rightsCC.slice():[]});
    delete virtual.p;delete virtual.password_hash;delete virtual.passwordHash;
    const index=d.users.findIndex(function(user){return user&&user.l===chief.l;});
    if(index>=0)d.users[index]=virtual;else d.users.push(virtual);
  }
  // Chaque proxy est toujours relié uniquement aux données de la caserne active.
  // Ne jamais recopier le contexte précédent dans une caserne vide.
  const equipeScope=normalizeEquipesForCaserne(CURRENT_CASERNE_ID,d);
  scheduleEquipeIsolationCleanup(CURRENT_CASERNE_ID,equipeScope);
  d.astrConfig=_rcSafeAstrConfig(d);
  if(typeof personnelInjectExternalRoster==='function')personnelInjectExternalRoster(CURRENT_CASERNE_ID,d);
  USERS=d.users;IVS=d.ivs;PILP_IVS=d.pilpIvs||[];EQUIPES=d.equipes;DISPOS=d.dispos;PIQUETS=d.piquets;ASTR_CONFIG=d.astrConfig;DISPOS_VALIDATED=d.disposValidated||{};PIQUETS_VALIDATED=d.piquetsValidated||{};
  USERS.forEach(function(user){if(user._personnelTransferredOut)return;user.caserneId=CURRENT_CASERNE_ID;user.appRole=deriveAccountRole(user);});
  // Recharger PLANNING_ROTATIONS depuis les données caserne
  PLANNING_ROTATIONS=d.planningRotations||{};
  // Injecter le superadmin dans USERS s'il est rattaché à cette caserne
  GLOBAL_ACCOUNTS.filter(a=>a.role==='superadmin'&&a.caserneId===CURRENT_CASERNE_ID).forEach(sa=>{
    const existing=USERS.find(u=>u.l===sa.l);
    if(!existing){
      USERS.push({l:sa.l,prenom:sa.prenom,nom:sa.nom,grade:sa.grade||'Lieutenant',gradeHistory:JSON.parse(JSON.stringify(normalizePersonnelGradeHistory(sa))),_gradeHistoryUpdatedAt:Number(sa._gradeHistoryUpdatedAt||0),
        fonction:sa.fonction||'Chef de centre',fonction2:sa.fonction2||'',matricule:sa.matricule||'',
        p:sa.p, // le compte injecté partage le mot de passe du compte superadmin
        rights:["Prise d'appel","Interventions","Historique complet","Chef d'agrès","Tireur PILP","Administration"],
        _isSA:true,caserneId:CURRENT_CASERNE_ID,appRole:'superadmin'});
    } else {
      // Resynchroniser les champs modifiables depuis GLOBAL_ACCOUNTS
      existing.fonction=sa.fonction||'Chef de centre';
      existing.fonction2=sa.fonction2||'';
      existing.grade=sa.grade||existing.grade;
      existing.gradeHistory=JSON.parse(JSON.stringify(normalizePersonnelGradeHistory(sa)));
      existing._gradeHistoryUpdatedAt=Number(sa._gradeHistoryUpdatedAt||0);
      existing.prenom=sa.prenom||existing.prenom;
      existing.nom=sa.nom||existing.nom;
      existing.matricule=sa.matricule||'';
      existing.caserneId=CURRENT_CASERNE_ID;
      existing.appRole='superadmin';
      existing.rights=Array.isArray(existing.rights)?existing.rights:[];
      ["Prise d'appel","Interventions","Historique complet","Chef d'agrès","Tireur PILP","Administration"].forEach(function(right){if(!existing.rights.includes(right))existing.rights.push(right);});
      // Le mot de passe reste toujours aligné sur celui du compte superadmin,
      // pour qu'un seul et même mot de passe donne l'accès superadmin ET l'accès
      // utilisateur normal (évite toute divergence entre les deux).
      if(sa.p)existing.p=sa.p;
    }
  });
}
// ══════════════════════════════════════════════════════
// NUMÉROTATION — 3 compteurs atomiques indépendants
// ══════════════════════════════════════════════════════
// APL  : global toutes casernes → APL_2026_000001  (6 digits)
// INT global : global toutes casernes → INT_2026_00001  (5 digits, superadmin seul)
// INT caserne : par caserne → LAP_2026_0001  (3 lettres + année + 4 digits)

let APL_COUNTER={};          // {annee: N}
let INT_GLOBAL_COUNTER={};   // {annee: N}
let INT_CAS_COUNTER={};      // {cid_annee: N}
let PILP_COUNTER={};         // {annee: N} — num temporaire PILP avant cloture
let GLOBAL_CALL_COUNTERS={total:0};

function incCallCounter(){
  GLOBAL_CALL_COUNTERS.total=(GLOBAL_CALL_COUNTERS.total||0)+1;
  if(CURRENT_CASERNE_ID)GLOBAL_CALL_COUNTERS[CURRENT_CASERNE_ID]=(GLOBAL_CALL_COUNTERS[CURRENT_CASERNE_ID]||0)+1;
}
function getCallCount(cid){return cid?GLOBAL_CALL_COUNTERS[cid]||0:GLOBAL_CALL_COUNTERS.total||0;}

// PILP-2026-001 — numéro temporaire PILP (avant clôture)
function nextPilpId(annee){
  const y=String(annee);
  if(!PILP_COUNTER[y])PILP_COUNTER[y]=0;
  PILP_COUNTER[y]++;
  return 'PILP-'+y+'-'+String(PILP_COUNTER[y]).padStart(PILP_NUM_DIGITS,'0');
}
// APL_2026_000001 — numéro d'appel global
function nextAplNum(annee){
  const y=String(annee);
  let max=Number(APL_COUNTER[y])||0;
  const prefix='APL_'+y+'_';
  Object.keys(CASERNE_DATA||{}).forEach(function(cid){
    const d=CASERNE_DATA[cid]||{};
    [].concat(d.ivs||[],d.pilpIvs||[]).forEach(function(iv){
      const visible=String(iv&&(iv._numApl||iv.id)||'');
      if(visible.indexOf(prefix)!==0)return;
      const n=parseInt(visible.slice(prefix.length),10);
      if(Number.isFinite(n)&&n>max)max=n;
    });
  });
  APL_COUNTER[y]=max+1;
  return 'APL_'+y+'_'+String(APL_COUNTER[y]).padStart(APL_NUM_DIGITS,'0');
}

function aplCreationActionKey(purpose,context){
  const storageKey='agai_apl_action_'+purpose+'_'+context;
  let key='';
  try{key=localStorage.getItem(storageKey)||'';}catch(_error){}
  if(!key){
    if(!globalThis.crypto||typeof crypto.randomUUID!=='function')
      throw new Error('Numérotation sécurisée indisponible sur cet appareil.');
    key=crypto.randomUUID();
    try{localStorage.setItem(storageKey,key);}catch(_error){}
  }
  return key;
}
function clearAplCreationActionKey(purpose,context){
  try{localStorage.removeItem('agai_apl_action_'+purpose+'_'+context);}catch(_error){}
}
async function allocateNewApl(purpose,context){
  if(!SECURE_APL_ENABLED)return {apl:nextAplNum(new Date().getFullYear()),actionKey:null};
  const token=_agaiAuthAccessToken();
  if(!token||typeof navigator==='undefined'||navigator.onLine===false)
    throw new Error('Connexion requise pour obtenir un nouveau numéro APL.');
  const actionKey=aplCreationActionKey(purpose,context);
  let response;
  try{
    response=await _agaiAuthFetchWithTimeout(SB_URL+'/rest/v1/rpc/agai_reserve_apl',{
      method:'POST',
      headers:{'apikey':SB_KEY,'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({p_action_key:actionKey,p_purpose:purpose})
    },12000);
  }catch(_error){throw new Error('Attribution du numéro APL impossible. Réessayez avec la connexion active.');}
  if(!response.ok){
    if(response.status===401||response.status===403)
      throw new Error('Accès à la numérotation refusé. Reconnectez-vous.');
    throw new Error('Attribution du numéro APL refusée (HTTP '+response.status+').');
  }
  const result=await response.json();
  if(!result||!/^APL_[0-9]{4}_[0-9]{6,}$/.test(result.apl||'')
     ||result.actionKey!==actionKey)
    throw new Error('Réponse de numérotation invalide. Aucune fiche créée.');
  return {apl:result.apl,actionKey};
}

// Le numero APL reste lisible par les utilisateurs, mais ne sert plus de cle
// technique : deux appareils peuvent calculer le meme APL avant synchronisation.
function makeInterventionRecordId(displayNum){
  let random='';
  try{
    random=crypto.randomUUID().replace(/-/g,'').slice(0,10);
  }catch(e){
    random=Math.random().toString(36).slice(2,12);
  }
  return String(displayNum||'APL')+'-R'+Date.now().toString(36)+'-'+random;
}

// Numero lisible affiche aux utilisateurs. Les anciens enregistrements peuvent
// ne pas avoir _numApl et conserver uniquement l identifiant technique unique.
function interventionDisplayCallNumber(iv){
  const stored=String(iv&&iv._numApl||'').trim();
  if(stored)return stored;
  const technical=String(iv&&iv.id||'').trim();
  const match=technical.match(/^(APL_\d{4}_\d+)/);
  return match?match[1]:(technical||'\u2014');
}

// Indices purement visuels pour des doublons historiques précisément audités.
// _numCaserne reste numérique pour les compteurs et la synchronisation.
const HISTORICAL_UT_DISPLAY_SUFFIXES=Object.freeze({
  'APL_2026_000338-Rmtr4pr8v-b8a0ee910e':{number:'276',suffix:'1'}, // départ 09/09/2026 14:41
  'APL_2026_000354-Rmtsdguwz-fecf1988d8':{number:'278',suffix:'1'}  // départ 09/09/2026 15:45
});
function interventionDisplayUTNumber(iv){
  const value=iv&&iv._numCaserne;
  if(value===undefined||value===null||value==='')return '';
  const base=String(value);
  const historical=iv&&iv.s==='terminee'?HISTORICAL_UT_DISPLAY_SUFFIXES[String(iv.id||'')]:null;
  return historical&&historical.number===base?base+'-'+historical.suffix:base;
}

// Compteur Inter Renfort : par caserne, depuis début d'année
function nextRenfortNum(annee){
  const y=String(annee);
  const cid=CURRENT_CASERNE_ID;
  const ivsCas=[...(CASERNE_DATA[cid]&&CASERNE_DATA[cid].ivs||[])];
  let maxR=0;
  ivsCas.forEach(function(iv){
    if(iv._isRenfort&&['en-cours','terminee'].includes(iv.s)&&interventionNumberingDateKey(iv).startsWith(y)&&iv._numRenfort){
      const n=parseInt(iv._numRenfort)||0;if(n>maxR)maxR=n;
    }
  });
  return maxR+1;
}

function interventionNumberingDateKey(reference,annee){
  if(reference&&typeof reference==='object'&&/^\d{8}/.test(String(reference._numberedAtStart||''))){
    return String(reference._numberedAtStart).replace(/\D/g,'').slice(0,8);
  }
  if(reference&&typeof reference==='object'&&typeof adminExportInterventionStartDate==='function'){
    const actual=adminExportInterventionStartDate(reference);
    if(/^\d{8}$/.test(actual))return actual;
  }
  const raw=typeof reference==='string'?reference:String(reference&&reference.h||'');
  const digits=raw.replace(/\D/g,'');
  if(digits.length>=8)return digits.slice(0,8);
  const now=N();
  const year=String(annee||now.getFullYear());
  return year+String(now.getMonth()+1).padStart(2,'0')+String(now.getDate()).padStart(2,'0');
}

// Numérotation INT — 4 compteurs attribués à la clôture
// numGlobal  : Intercommunale (toutes casernes, début d'année)
// numCas     : UT (caserne courante, début d'année)
// numMois    : Du mois (caserne courante, repart à 0 chaque mois)
// _numSDIS   : saisi manuellement dans le CR SDIS
function nextIntNum(annee,reference){
  const referenceDate=interventionNumberingDateKey(reference,annee);
  const y=referenceDate.slice(0,4)||String(annee);
  const ymo=referenceDate.slice(0,6);
  const cid=CURRENT_CASERNE_ID;
  const initGlobal=CASERNE_DATA._initCabbalr||0;
  const initCas=(CASERNE_DATA[cid]&&CASERNE_DATA[cid]._initCompteurs&&CASERNE_DATA[cid]._initCompteurs.ut)||0;
  const initMois=(CASERNE_DATA[cid]&&CASERNE_DATA[cid]._initCompteurs&&CASERNE_DATA[cid]._initCompteurs.mois)||0;
  // Intercommunal : max toutes casernes (ou valeur init si supérieure)
  let maxGlobal=initGlobal;
  Object.values(CASERNE_DATA).forEach(function(cd){
    [...(cd.ivs||[]),...(cd.pilpIvs||[])].forEach(function(iv){
      if(['en-cours','terminee'].includes(iv.s)&&interventionNumberingDateKey(iv).startsWith(y)&&iv._numGlobal){
        const n=parseInt(iv._numGlobal)||0;if(n>maxGlobal)maxGlobal=n;
      }
    });
  });
  // UT : max caserne courante (ou valeur init si supérieure)
  const ivsCas=[...(CASERNE_DATA[cid]&&CASERNE_DATA[cid].ivs||[]),...(CASERNE_DATA[cid]&&CASERNE_DATA[cid].pilpIvs||[])];
  let maxCas=initCas,maxMois=initMois;
  ivsCas.forEach(function(iv){
    if(['en-cours','terminee'].includes(iv.s)&&!iv._isRenfort&&interventionNumberingDateKey(iv).startsWith(y)&&iv._numCaserne){const n=parseInt(iv._numCaserne)||0;if(n>maxCas)maxCas=n;}
    if(['en-cours','terminee'].includes(iv.s)&&!iv._isRenfort&&interventionNumberingDateKey(iv).startsWith(ymo)&&iv._numMois){const n=parseInt(iv._numMois)||0;if(n>maxMois)maxMois=n;}
  });
  return {numGlobal:maxGlobal+1,numCas:maxCas+1,numMois:maxMois+1};
}

function interventionNumberingStartStamp(iv){
  const starts=(Array.isArray(iv&&iv.tl)?iv.tl:[]).filter(function(entry){
    return entry&&entry.s==='en-cours'&&/^\d{8}_?\d{4}/.test(String(entry.h||''));
  });
  if(starts.length)return String(starts[starts.length-1].h).replace(/\D/g,'').slice(0,12);
  const date=interventionNumberingDateKey(iv);
  const time=String(iv&&iv._hDebut||'').replace(/\D/g,'').padStart(4,'0').slice(0,4);
  return date+(time||'0000');
}
function assignInterventionNumbersAtStart(iv){
  if(!iv)return;
  const stamp=interventionNumberingStartStamp(iv)||getH(N()).replace(/\D/g,'').slice(0,12);
  const year=parseInt(stamp.slice(0,4),10)||N().getFullYear();
  if(iv._isRenfort){
    if(!iv._numGlobal){
      const source=Object.values(CASERNE_DATA).flatMap(function(cd){return cd&&cd.ivs||[];}).find(function(item){return item&&item.id===iv._ivSourceId;});
      if(source&&source._numGlobal)iv._numGlobal=source._numGlobal;
    }
    if(!iv._numRenfort)iv._numRenfort=nextRenfortNum(year);
    iv._numCaserne=null;iv._numMois=null;iv._numberedAtStart=stamp;
    return;
  }
  if(!iv._numGlobal||!iv._numCaserne||!iv._numMois){
    const nums=nextIntNum(year,stamp);
    if(!iv._numGlobal&&cabbalrActif())iv._numGlobal=nums.numGlobal;
    if(!iv._numCaserne)iv._numCaserne=nums.numCas;
    if(!iv._numMois)iv._numMois=nums.numMois;
  }
  // Ces numéros servent au suivi pendant le départ. Le serveur attribue les
  // numéros définitifs lors de la clôture ; un retour en attente les libère.
  iv._numberingScheme='dual-v1';
  iv._numberFinalized=false;
  iv._numberedAtStart=stamp;
}
function clearInterventionNumbersForPending(iv){
  if(!iv)return;
  iv._numGlobal=null;
  iv._numCaserne=null;
  iv._numMois=null;
  if(iv._isRenfort)iv._numRenfort=null;
  if(iv._numberingScheme==='dual-v1')iv._numberFinalized=false;
  delete iv._numberedAtStart;
}
function clearInterventionOperationalAssignmentForPending(iv,who){
  if(!iv)return false;
  const hasAssignment=!!(iv.eng||iv._engin1||iv._engin2||(Array.isArray(iv._equipage1)&&iv._equipage1.length)||(Array.isArray(iv._equipage2)&&iv._equipage2.length)||(Array.isArray(iv._releves)&&iv._releves.length)||iv._agr2);
  if(!hasAssignment)return false;
  if(!Array.isArray(iv._engagementsInterrupted))iv._engagementsInterrupted=[];
  iv._engagementsInterrupted.push({
    date:getH(N()),auteur:who||CU&&CU.l||'',engin1:iv._engin1||iv.eng||'',engin2:iv._engin2||'',
    equipage1:Array.isArray(iv._equipage1)?JSON.parse(JSON.stringify(iv._equipage1)):[],
    equipage2:Array.isArray(iv._equipage2)?JSON.parse(JSON.stringify(iv._equipage2)):[],
    releves:Array.isArray(iv._releves)?JSON.parse(JSON.stringify(iv._releves)):[]
  });
  delete iv.eng;delete iv._engin1;delete iv._engin2;delete iv._equipage1;delete iv._equipage2;
  delete iv._engin1RoleConfig;delete iv._engin2RoleConfig;delete iv._agr2;delete iv._releves;
  return true;
}
function clearInterventionDepartureForPending(iv,who,options){
  if(!iv)return;
  const opts=options||{};
  const oldStart=iv._hDebut||iv._hDebutReelle||iv._hDebutInitiale||'';
  const oldDate=iv._dateDebut||statsInterventionDateKey(iv)||'';
  if(oldStart){
    if(!Array.isArray(iv._departuresInterrupted))iv._departuresInterrupted=[];
    iv._departuresInterrupted.push({heure:oldStart,date:oldDate,retourAttente:getH(N()),auteur:who||CU&&CU.l||''});
    // L’équipage est déjà parti : si une autre intervention prioritaire est
    // engagée juste après, elle doit reprendre ce départ réel.
    if(opts.createHandoff!==false)iv._departureHandoff={heure:oldStart,date:String(oldDate||'').replace(/\D/g,'').slice(0,8),chef:iv.agr||who||CU&&CU.l||'',sourceId:iv.id,createdAt:getH(N()),available:true};
  }
  clearInterventionOperationalAssignmentForPending(iv,who);
  delete iv._hDebut;delete iv._hDebutReelle;delete iv._hDebutInitiale;delete iv._dateDebut;
  delete iv._hFin;delete iv._duree;delete iv._startLockedByChain;delete iv._chainedFromInterventionId;
  delete iv._chainPreviousInterventionId;delete _pendingNextInterventionStarts[iv.id];
}
function agaiRepairPendingOperationalAssignments(){
  const repaired=[];
  [].concat(IVS||[],PILP_IVS||[]).forEach(function(iv){
    if(!iv||iv.s!=='en-attente')return;
    if(!clearInterventionOperationalAssignmentForPending(iv,'Correction automatique AGAI'))return;
    if(!Array.isArray(iv.tl))iv.tl=[];
    iv.tl.push({s:'modif-equipier',h:getH(N()),who:'Correction automatique AGAI',note:'Véhicule et équipage retirés après le retour en attente'});
    repaired.push(iv.id);
  });
  return repaired;
}
function pilpQualifiedLogin(login){
  if(!login)return false;
  const user=(USERS||[]).find(function(item){return item&&item.l===login;});
  return !!(user&&Array.isArray(user.rights)&&user.rights.includes('Tireur PILP'));
}
function agaiRepairPendingPilpAssignments(){
  const repaired=[];
  (PILP_IVS||[]).forEach(function(iv){
    if(!iv||!['en-attente','selectionne'].includes(iv.s))return;
    const invalidSelection=iv.s==='selectionne'&&!pilpQualifiedLogin(iv.agr);
    const waitingAssigned=iv.s==='en-attente'&&!!(iv.agr||iv.tireur||iv._routeBatchId||iv._routeOrder);
    if(!invalidSelection&&!waitingAssigned)return;
    if(invalidSelection)iv.s='en-attente';
    iv.agr=null;iv.tireur=null;
    delete iv._routeBatchId;delete iv._routeOrder;
    if(!Array.isArray(iv.tl))iv.tl=[];
    pushTL(iv,'en-attente','Correction automatique AGAI','Affectation PILP retirée : intervention disponible pour un tireur PILP');
    repaired.push(iv.id);
  });
  return repaired;
}
function interventionStampMillis(stamp){
  const d=String(stamp||'').replace(/\D/g,'');if(d.length<12)return 0;
  const date=new Date(Number(d.slice(0,4)),Number(d.slice(4,6))-1,Number(d.slice(6,8)),Number(d.slice(8,10)),Number(d.slice(10,12)));
  return Number.isFinite(date.getTime())?date.getTime():0;
}
function findInterruptedDepartureHandoff(chefLogin,targetId){
  const now=Date.now();
  return (IVS||[]).map(function(source){return {source:source,handoff:source&&source._departureHandoff};}).filter(function(item){
    const h=item.handoff,source=item.source;if(!h||h.available!==true||source.id===targetId||source.s!=='en-attente'||h.chef!==chefLogin)return false;
    const created=interventionStampMillis(h.createdAt);return created>0&&now-created>=0&&now-created<=6*60*60*1000;
  }).sort(function(a,b){return String(b.handoff.createdAt||'').localeCompare(String(a.handoff.createdAt||''));})[0]||null;
}

function agaiRepairIntervention188ChainedStart(){
  const data=CURRENT_CASERNE_ID&&CASERNE_DATA[CURRENT_CASERNE_ID];
  const version='20260827-apl-000263-ut188-chain-start-v2';
  if(!data||data._ut188ChainStartRepairVersion===version)return {applied:false,changed:false};
  const all=[].concat(data.ivs||[],data.pilpIvs||[]);
  const target=all.find(function(iv){return iv&&iv._numApl==='APL_2026_000263'&&Number(iv._numCaserne)===188;});
  if(!target)return {applied:false,changed:false};
  let changed=false;
  if(String(target._hDebut||'')!=='16:11'){
    target._hDebut='16:11';target._hDebutReelle='16:11';target._hDebutInitiale='16:11';
    target._startLockedByChain=true;
    if(!Array.isArray(target.tl))target.tl=[];
    target.tl.push({s:'modif-heure',h:getH(N()),who:'Correction automatique AGAI',note:'Départ corrigé à 16:11 — enchaînement après l’intervention UT 187 (APL_2026_000263)'});
    changed=true;
  }
  data._ut188ChainStartRepairVersion=version;
  return {applied:true,changed:changed};
}

function agaiRepairPilpUt185Chronology(){
  const data=CURRENT_CASERNE_ID&&CASERNE_DATA[CURRENT_CASERNE_ID];
  const version='20260827-apl-000232-ut185-between-184-186-v1';
  if(!data||data._pilpUt185ChronologyRepairVersion===version)return {applied:false,changed:false};
  const all=[].concat(data.ivs||[],data.pilpIvs||[]);
  const target=all.find(function(iv){return iv&&iv._numApl==='APL_2026_000232'&&Number(iv._numCaserne)===185;});
  const previous=all.find(function(iv){return iv&&Number(iv._numCaserne)===184;});
  const next=all.find(function(iv){return iv&&Number(iv._numCaserne)===186;});
  if(!target||!previous||!next||!previous._hFin||!next._hDebut)return {applied:false,changed:false};
  let changed=false;
  if(String(target._hDebut||'')!==String(previous._hFin)){
    target._hDebut=previous._hFin;target._hDebutReelle=previous._hFin;target._hDebutInitiale=previous._hFin;
    target._dateDebut=previous._dateFin||previous._dateDebut||target._dateDebut;
    changed=true;
  }
  if(String(target._hFin||'')!==String(next._hDebut)){
    target._hFin=next._hDebut;
    target._dateFin=next._dateDebut||target._dateFin||target._dateDebut;
    changed=true;
  }
  if(changed){
    target._startLockedByChain=true;target._chainedFromInterventionId=previous.id;target._chainPreviousInterventionId=previous.id;
    if(!Array.isArray(target.tl))target.tl=[];
    target.tl.push({s:'modif-heure',h:getH(N()),who:'Correction automatique AGAI',note:'Horaires replacés entre les interventions UT 184 et UT 186'});
  }
  data._pilpUt185ChronologyRepairVersion=version;
  return {applied:true,changed:changed,start:target._hDebut,end:target._hFin};
}

function agaiRepairNumberingByStartOrder(){
  const cid=CURRENT_CASERNE_ID;
  const data=cid&&CASERNE_DATA[cid];
  const version='20260811-start-order-v1';
  if(!data||data._numberingStartOrderVersion===version)return {applied:false,changes:[]};
  const records=[];
  const seen=new Set();
  [...(data.ivs||[]),...(data.pilpIvs||[])].forEach(function(iv){
    if(!iv||iv._isRenfort||iv._refugeAnimalier||iv._lienPilpSourceId)return;
    if(iv.s==='en-attente'||iv.s==='selectionne'){
      if(iv._numGlobal||iv._numCaserne||iv._numMois)clearInterventionNumbersForPending(iv);
      return;
    }
    if(iv.s!=='en-cours'&&iv.s!=='terminee')return;
    const identity=String(iv.id||'');
    if(!identity||seen.has(identity))return;
    seen.add(identity);records.push(iv);
  });
  const changes=[];
  const sortByStart=function(a,b){
    return interventionNumberingStartStamp(a).localeCompare(interventionNumberingStartStamp(b))||String(a.id||'').localeCompare(String(b.id||''),'fr',{numeric:true});
  };
  const renumber=function(list,field,scope){
    if(!list.length)return;
    const existing=list.map(function(iv){return parseInt(iv[field],10)||0;}).filter(function(value){return value>0;});
    const first=existing.length?Math.min.apply(Math,existing):1;
    list.sort(sortByStart).forEach(function(iv,index){
      const next=first+index;
      if(parseInt(iv[field],10)===next)return;
      changes.push({id:iv.id,champ:field,avant:iv[field]||null,apres:next,periode:scope});
      iv[field]=next;
    });
  };
  const years={},months={};
  records.forEach(function(iv){
    const stamp=interventionNumberingStartStamp(iv),year=stamp.slice(0,4),month=stamp.slice(0,6);
    if(!years[year])years[year]=[];years[year].push(iv);
    if(!months[month])months[month]=[];months[month].push(iv);
    iv._numberedAtStart=stamp;
  });
  Object.keys(years).forEach(function(year){renumber(years[year],'_numCaserne',year);});
  Object.keys(months).forEach(function(month){renumber(months[month],'_numMois',month);});
  data._numberingStartOrderVersion=version;
  return {applied:true,changes:changes};
}

function agaiCheckNumberingConflicts(notify){
  const indexes={global:new Map(),caserne:new Map(),mois:new Map()};
  const conflicts=[];
  const seenRecords=new Set();
  function add(index,key,label,record){
    if(!key)return;
    if(index.has(key)){
      const previous=index.get(key);
      if(previous.identity!==record.identity)conflicts.push({type:label,key:key,first:previous,second:record});
    }else index.set(key,record);
  }
  Object.keys(CASERNE_DATA).forEach(function(cid){
    if(cid.startsWith('_'))return;
    const data=CASERNE_DATA[cid]||{};
    [...(data.ivs||[]),...(data.pilpIvs||[])].forEach(function(iv){
      if(!iv||iv._isRenfort||iv._lienPilpSourceId||iv._numberingScheme==='dual-v1'&&iv._numberFinalized!==true)return;
      const identity=cid+'|'+String(iv.id||'');
      if(seenRecords.has(identity))return;
      seenRecords.add(identity);
      const numberingDate=interventionNumberingDateKey(iv);
      const year=numberingDate.slice(0,4);
      const month=numberingDate.slice(0,6);
      const record={identity:identity,caserneId:cid,id:String(iv.id||''),nature:String(iv.n||'')};
      if(iv._numGlobal)add(indexes.global,year+'|'+String(iv._numGlobal),'CABBALR',record);
      if(iv._numCaserne)add(indexes.caserne,cid+'|'+year+'|'+String(iv._numCaserne),'UT',record);
      if(iv._numMois)add(indexes.mois,cid+'|'+month+'|'+String(iv._numMois),'Mois',record);
    });
  });
  window.AGAI_NUMBERING_CONFLICTS=conflicts;
  if(notify){
    if(!conflicts.length){
      showToast('Aucun doublon de numérotation détecté ✓','success');
    }else{
      const details=conflicts.slice(0,20).map(function(c){return c.type+' '+c.key+' : '+c.first.id+' / '+c.second.id;}).join('\n');
      alert(conflicts.length+' conflit(s) de numérotation détecté(s).\n\n'+details+(conflicts.length>20?'\n…':''));
    }
  }
  return conflicts;
}
function agaiRepairMonthlyNumberingConflicts(){
  const cid=CURRENT_CASERNE_ID;
  const data=cid&&CASERNE_DATA[cid];
  if(!data)return [];
  const groups={};
  const seen=new Set();
  [...(data.ivs||[]),...(data.pilpIvs||[])].forEach(function(iv){
    if(!iv||iv._isRenfort||iv.s!=='terminee'||!iv._numMois)return;
    const identity=String(iv.id||'');if(!identity||seen.has(identity))return;seen.add(identity);
    const month=interventionNumberingDateKey(iv).slice(0,6);if(month.length!==6)return;
    if(!groups[month])groups[month]=[];groups[month].push(iv);
  });
  const changes=[];
  Object.keys(groups).forEach(function(month){
    const records=groups[month];
    const numbers=records.map(function(iv){return parseInt(iv._numMois,10)||0;}).filter(function(value){return value>0;});
    if(new Set(numbers).size===numbers.length)return;
    const firstNumber=Math.min.apply(Math,numbers);
    records.sort(function(a,b){
      const aTime=String(a._hDebut||'').replace(/\D/g,'').padStart(4,'0').slice(0,4);
      const bTime=String(b._hDebut||'').replace(/\D/g,'').padStart(4,'0').slice(0,4);
      const dateOrder=(interventionNumberingDateKey(a)+aTime).localeCompare(interventionNumberingDateKey(b)+bTime);
      if(dateOrder)return dateOrder;
      return String(a.id||'').localeCompare(String(b.id||''),'fr',{numeric:true});
    });
    records.forEach(function(iv,index){
      const next=firstNumber+index;
      if(parseInt(iv._numMois,10)===next)return;
      changes.push({id:iv.id,avant:iv._numMois,apres:next,mois:month});
      iv._numMois=next;
    });
  });
  return changes;
}
// setCaserneTheme désactivé — couleur bandeau fixe (--red original)
function setCaserneTheme(couleur){/* no-op : couleur bandeau fixe */}
let GLOBAL_ROLE=null;
window._adminRoleDisabled=true;  // admin inactif par defaut (mode normal)
window._superAdminDisabled=true; // superadmin inactif par defaut (mode normal)
let CU=null,selNat=null,selC2=null,hoA=null,cddi=-1,selEng=null,flt='all',fltPilp='all',parcConfirmed=new Set(),nidSize=null;
let appelResumeAvisId=null;

function pad(n){return String(n).padStart(2,'0');}
function getH(d){return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;}
function getDS(d){return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}`;}
function N(){return new Date();}
const TODAY=N(),TDP=getDS(TODAY);
function isTdy(iv){return (iv.h||'').startsWith(TDP);}
function hO(h){const d=new Date(TODAY);d.setHours(d.getHours()-h);return getH(d);}
function nm(s){return (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
function compareVehicleNames(a,b){
  function rank(value){
    const name=String(value||'').trim().toUpperCase();
    if(/^VTU(?:$|[-_\s]|\d)/.test(name))return 0;
    if(/^VPI(?:$|[-_\s]|\d)/.test(name))return 1;
    return 2;
  }
  return rank(a)-rank(b)||String(a).localeCompare(String(b),'fr',{numeric:true,sensitivity:'base'});
}
function sortVehicleNames(vehicles){return (Array.isArray(vehicles)?vehicles:[]).slice().sort(compareVehicleNames);}
function formatInterventionStreetAddress(value){
  let address=String(value||'').trim()
    // Ancienne mise en forme : « 35 Boulevard » devenait « 35 B oulevard ».
    .replace(/^(\d+)\s+b\s+(oulevard\b)/i,'$1 Boulevard')
    // Même découpage erroné pour le suffixe « bis » : « 16 b is ».
    .replace(/^(\d+)\s+b\s+is(?=\s|$)/i,'$1 bis');
  // Un suffixe collé n'est reconnu que devant un nom de voie complet.
  const suffixAndStreet=/^(\d+)\s*(bis|ter|quater|[a-z])(?=(?:rue|route|avenue|av|boulevard|bd|chemin|impasse|place|allee|allée|residence|résidence|cite|cité|faubourg)\b)/i;
  address=suffixAndStreet.test(address)
    ?address.replace(suffixAndStreet,(_,number,suffix)=>number+' '+(suffix.length===1?suffix.toUpperCase():suffix)+' ')
    :address.replace(/^(\d+)(?=[a-zà-ÿ])/i,'$1 ');
  address=address.replace(/^(\d+)\s+([a-z])(?=\s|$)/i,(_,number,suffix)=>number+' '+suffix.toUpperCase());
  return address.replace(/\s+/g,' ').trim();
}
// Comparaison tolérante des adresses saisies manuellement : « 12 bis »,
// « 12bis », « 12 BIS » et « 12 Bis » désignent la même adresse.
// Les autres éléments de l'adresse restent obligatoires afin de ne pas
// confondre deux rues ou deux communes différentes.
function normalizeInterventionAddressForMatch(value){
  return nm(formatInterventionStreetAddress(value))
    .replace(/[’']/g,' ')
    .replace(/[\-‐‑‒–—―,.;:()]/g,' ')
    .replace(/(\d)(?=[a-z])/g,'$1 ')
    .replace(/\b(\d+)\s*(bis|ter|quater)(?=(?:rue|avenue|av|route|chemin|impasse|boulevard|place|allee|residence|cite|faubourg)\b)/g,'$1$2 ')
    .replace(/\b(\d+)\s*b(?:is)?\b/g,'$1bis')
    .replace(/\b(\d+)\s*t(?:er)?\b/g,'$1ter')
    .replace(/\b(\d+)\s*q(?:uater)?\b/g,'$1quater')
    .replace(/\s+/g,' ')
    .trim();
}
function sameInterventionAddress(first,second){
  const a=normalizeInterventionAddressForMatch(first),b=normalizeInterventionAddressForMatch(second);
  return !!a&&a===b;
}
function interventionBaseAddressForDuplicate(interventionOrAddress){
  if(interventionOrAddress&&typeof interventionOrAddress==='object'){
    if(interventionOrAddress._addrBase)return String(interventionOrAddress._addrBase).trim();
    return String(interventionOrAddress.addr||'').split(/\s+—\s+/)[0].trim();
  }
  return String(interventionOrAddress||'').split(/\s+—\s+/)[0].trim();
}
function interventionNatureForDuplicate(value){
  return nm(String(value||'').replace(/\s*[—-]\s*PILP\s*$/i,'').trim());
}
function findMatchingPendingAvisPassages(interventions,address,nature,commune){
  const base=interventionBaseAddressForDuplicate(address);
  const normalizedNature=interventionNatureForDuplicate(nature),normalizedCommune=nm(commune);
  if(!base||!normalizedNature||!normalizedCommune)return [];
  return (interventions||[]).filter(function(iv){
    return iv&&iv._avisEnAttente&&iv.s!=='annulee'
      &&sameInterventionAddress(interventionBaseAddressForDuplicate(iv),base)
      &&nm(iv.com)===normalizedCommune
      &&interventionNatureForDuplicate(iv.n)===normalizedNature;
  });
}
function findActiveDuplicateIntervention(nature,address,commune,excludeId){
  const normalizedNature=interventionNatureForDuplicate(nature),normalizedCommune=nm(commune),baseAddress=interventionBaseAddressForDuplicate(address);
  if(!normalizedNature||!normalizedCommune||!baseAddress)return null;
  return [].concat(IVS||[],PILP_IVS||[]).filter(function(iv){
    return iv&&iv.id!==excludeId&&!iv._isRenfort&&!iv._isRenfortInterneMission&&['en-attente','selectionne','en-cours'].includes(iv.s)
      &&interventionNatureForDuplicate(iv.n)===normalizedNature&&nm(iv.com)===normalizedCommune
      &&sameInterventionAddress(interventionBaseAddressForDuplicate(iv),baseAddress);
  }).sort(function(a,b){return String(a.h||'').localeCompare(String(b.h||''));})[0]||null;
}
function mkTL(s,h,who){return {s,h,who};}
function canReadTrainerDirectory(){
  if(typeof personnelOperationalContext==='function'&&personnelOperationalContext())return false;
  return !!CU&&['responsable_formation','chef_corps','superadmin'].includes(CU.appRole);
}
function hasFormationRight(){
  // Le calendrier commun est dans son propre menu, ouvert à tout personnel.
  return !!CU&&(hasFormationManageRight()
    ||canReadTrainerDirectory());
}
function hasFormationManageRight(){
  if(!CU)return false;
  if(typeof personnelOperationalContext==='function'&&personnelOperationalContext())return false;
  if(isAdminModeActive()||isSuperAdmin())return true;
  if(CU.rights&&CU.rights.includes('Formation'))return true;
  // Vérifier aussi dans USERS (cas où CU est une référence directe)
  const u=USERS.find(x=>x.l===CU.l);
  if(u&&u.rights&&u.rights.includes('Formation'))return true;
  if(CU.fonctionsFormateur&&CU.fonctionsFormateur.length>0)return true;
  if(u&&u.fonctionsFormateur&&u.fonctionsFormateur.length>0)return true;
  return false;
}
function hasRight(r){
  if(typeof personnelOperationalContext==='function'&&personnelOperationalContext()
    &&!["Prise d'appel","Interventions","Historique complet","Chef d'agrès","Tireur PILP"].includes(r))return false;
  if(r==='Administration'&&window._adminRoleDisabled)return false;
  return CU&&CU.rights.includes(r);
}
// isAdminModeActive : vrai si l'utilisateur a le droit admin ET que le mode admin est actif
function isAdminModeActive(){return hasRight('Administration')||isSuperAdmin();}
function isAgres(){return hasRight('Chef d\'agrès');}
function isChef(){return hasRight('Historique complet');}
function isTireurPILP(){return hasRight('Tireur PILP');}
// Le secteur PILP est consultable par tout utilisateur connecté. Les droits
// opérationnels restent contrôlés séparément par canOperatePilp().
function canSeePILP(){return !!CU;}
function canOperatePilp(){return GLOBAL_ROLE==='superadmin'||isTireurPILP()||isAdminModeActive();}
function isPilpReadOnlyForCurrentUser(iv){return !!(iv&&isPilpIntervention(iv)&&!canOperatePilp());}

function isRespEquipe(){
  if(!CU)return false;
  // Uniquement le responsable d'une équipe peut modifier les piquets
  return EQUIPES.some(function(e){return equipeBelongsToCurrentCaserne(e)&&equipeCompositionForWeek(e).resp===CU.l;});
}
function isDispoValidated(wk){return DISPOS_VALIDATED[wk]===true;}
function isRespEqForte(wk){
  // Responsable de l'équipe astreinte forte (slot 0 du planning)
  const v=PLANNING_ROTATIONS[wk];
  const eqId=Array.isArray(v)?v[0]:(typeof v==='string'?v:null);
  if(!eqId)return isRespEquipe(); // fallback
  const eq=getEquipeById(eqId,wk);
  return CU&&eq&&eq.resp===CU.l;
}
function validerDispos(wk){
  DISPOS_VALIDATED[wk]=true;
  if(CD())CD().disposValidated=DISPOS_VALIDATED;
  saveData();
  rAstrPlanning();
  rAstrDispo();
}
function devaliderDispos(wk){
  delete DISPOS_VALIDATED[wk];
  if(CD())CD().disposValidated=DISPOS_VALIDATED;
  saveData();
  rAstrPlanning();
}
function canManageUsersNow(){
  // Le superadmin possède aussi le bouton A : chacun des deux pouvoirs actifs
  // doit ouvrir la gestion, même si l'autre reste désactivé.
  return isAdminModeActive();
}
function applyNavRights(){
  if(typeof agaiRefreshAdminStationPicker==='function')agaiRefreshAdminStationPicker();
  if(typeof personnelRefreshStationPicker==='function')personnelRefreshStationPicker();
  document.getElementById('nav-appel').classList.toggle('hidden',!hasRight('Prise d\'appel'));
  document.getElementById('nav-interv').classList.toggle('hidden',!hasRight('Interventions'));
  const pilpTab=document.getElementById('subtab-btn-pilp');
  if(pilpTab)pilpTab.style.display=canSeePILP()?'':'none';
  if(pilpTab&&!canSeePILP()&&pilpTab.classList.contains('active')){
    showSubtab('std',document.getElementById('subtab-btn-std'));
  }
  const usersTab=document.getElementById('nav-users');
  const canManage=canManageUsersNow();
  if(usersTab)usersTab.classList.toggle('hidden',!canManage);
  if(!canManage&&document.getElementById('tab-users')?.classList.contains('active'))
    showT('home',document.getElementById('nav-home'));
  const syncTab=document.getElementById('params-btn-onedrive');
  if(syncTab)syncTab.style.display=isSuperAdmin()?'':'none';
  document.getElementById('fb-mes-sel').style.display=(isAgres()||canOperatePilp())?'':'none';
  const fbResp=document.getElementById('fb-mes-resp');
  if(fbResp)fbResp.style.display=(isChef()||isAgres()||hasRight('Administration'))?'':'none';
  const pilpOwnSelection=document.getElementById('pilp-fb-mes-sel');
  const pilpOwnResponsibility=document.getElementById('pilp-fb-mes-resp');
  if(pilpOwnSelection)pilpOwnSelection.style.display=canOperatePilp()?'':'none';
  if(pilpOwnResponsibility)pilpOwnResponsibility.style.display=canOperatePilp()?'':'none';
  const isAdminActive=hasRight('Administration');
  const isResp=isRespEquipe();
  const piquetsBtn=document.getElementById('astr-btn-piquets');
  const equipesBtn=document.getElementById('astr-btn-equipes');
  if(piquetsBtn)piquetsBtn.style.display=''; // visible pour tous
  if(equipesBtn){
    equipesBtn.style.display=isAdminModeActive()?'':'none';
    if(!isAdminModeActive()&&equipesBtn.classList.contains('active'))
      showAstrTab('planning',document.getElementById('astr-btn-planning'));
  }
  const weekendBtn=document.getElementById('astr-btn-weekend');
  if(weekendBtn){
    const enabled=typeof weekendForecastScope==='function'&&weekendForecastScope();
    weekendBtn.style.display=enabled?'':'none';
    if(!enabled&&weekendBtn.classList.contains('active'))
      showAstrTab('planning',document.getElementById('astr-btn-planning'));
  }
  const navGlobal=document.getElementById('nav-global');
  if(navGlobal)navGlobal.classList.toggle('hidden',!isSuperAdmin());
  const navCalendrier=document.getElementById('nav-calendrier');
  if(navCalendrier)navCalendrier.classList.toggle('hidden',!CU);
  const navFormation=document.getElementById('nav-formation');
  if(navFormation)navFormation.classList.toggle('hidden',!hasFormationRight());
  const roleToggle=document.getElementById('nav-role-toggle');
  if(roleToggle){
    const hasAdm=CU&&CU.rights.includes('Administration');
    roleToggle.classList.toggle('hidden',!hasAdm);
    if(hasAdm){
      const active=!window._adminRoleDisabled;
      roleToggle.style.background=active?'rgba(39,174,96,.9)':'rgba(192,57,43,.8)';
      roleToggle.style.color='#fff';
      roleToggle.title=active?'Admin actif':'Admin désactivé';
    }
  }
  const saToggle=document.getElementById('nav-superadmin-toggle');
  if(saToggle){
    const hasSA=GLOBAL_ROLE==='superadmin';
    saToggle.classList.toggle('hidden',!hasSA);
    if(hasSA){
      const saActive=!window._superAdminDisabled;
      saToggle.style.background=saActive?'rgba(39,174,96,.9)':'rgba(192,57,43,.8)';
      saToggle.style.color='#fff';
      saToggle.title=saActive?'Super-Admin actif':'Super-Admin désactivé';
    }
  }
}
function showSubtab(sub,btn,deferRender){
  document.querySelectorAll('#interv-subtabs .subtab-btn').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  document.getElementById('subtab-std').style.display=sub==='std'?'':'none';
  document.getElementById('subtab-pilp').style.display=sub==='pilp'?'':'none';
  document.getElementById('subtab-hist').style.display=sub==='hist'?'':'none';
  if(deferRender)return;
  if(sub==='pilp'){rPilp();}
  else if(sub==='hist'){rHist();}
  else{rI();}
}
function showParamsTab(sub,btn){
  if(sub!=='profil'&&sub!=='notifications'&&sub!=='onedrive')return;
  if(sub==='onedrive'&&!isSuperAdmin())return;
  document.querySelectorAll('#tab-params .subtab-btn').forEach(b=>b.classList.remove('active'));
  if(btn)btn.classList.add('active');
  document.getElementById('params-profil').style.display=sub==='profil'?'':'none';
  document.getElementById('params-notifications').style.display=sub==='notifications'?'':'none';
  document.getElementById('params-onedrive').style.display=sub==='onedrive'?'':'none';
  if(sub==='onedrive'){var _sml=document.getElementById('sync-mode-label');if(_sml)_sml.textContent=(typeof USE_RECORDS!=='undefined'&&USE_RECORDS)?'Records (multi-utilisateurs temps réel)':((typeof USE_SUPABASE!=='undefined'&&USE_SUPABASE)?'Supabase (temps réel)':'JSONBin');}
  if(sub==='profil')agaiProfileGate();
  else if(sub==='notifications'){agaiNotificationProfileLoad();agaiNotificationsInboxLoad();}
  else if(sub==='onedrive')odRenderStatus();
}
