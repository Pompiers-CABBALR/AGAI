// === MODULE: formations.js ===
// ══════════════════════════════════════════════════════
// FORMATION
// ══════════════════════════════════════════════════════
function rFormation() {
  const repertoire=document.getElementById('form-btn-repertoire');
  const canRead=!!(CU&&['responsable_formation','superadmin'].includes(CU.appRole));
  if(repertoire)repertoire.style.display=canRead?'':'none';
  const canManage=hasFormationManageRight();
  ['fmpa','stagiaires','formateurs'].forEach(function(tab){
    const button=document.getElementById('form-btn-'+tab);
    if(button)button.style.display=canManage?'':'none';
  });
  // Conserver le sous-onglet actif si possible, sinon calendrier par défaut.
  const activeBtn=document.querySelector('#form-subtabs .btn.pr');
  if(activeBtn){
    const m=activeBtn.getAttribute('onclick').match(/'([^']+)'/);
    if(m){
      const selected=m[1],allowed=selected==='calendrier'||selected==='repertoire'&&canRead||canManage;
      return showFormTab(allowed?selected:'calendrier',allowed?activeBtn:document.getElementById('form-btn-calendrier'));
    }
  }
  showFormTab('calendrier', document.getElementById('form-btn-calendrier'));
}

function showFormTab(tab, btn) {
  if(tab==='repertoire'&&!(CU&&['responsable_formation','superadmin'].includes(CU.appRole)))return;
  if(!['calendrier','repertoire'].includes(tab)&&!hasFormationManageRight())return;
  document.querySelectorAll('#form-subtabs .btn').forEach(b => b.classList.remove('pr'));
  if (btn) btn.classList.add('pr');
  document.getElementById('form-tab-calendrier').style.display = tab === 'calendrier' ? '' : 'none';
  document.getElementById('form-tab-fmpa').style.display = tab === 'fmpa' ? '' : 'none';
  document.getElementById('form-tab-stagiaires').style.display = tab === 'stagiaires' ? '' : 'none';
  document.getElementById('form-tab-formateurs').style.display = tab === 'formateurs' ? '' : 'none';
  document.getElementById('form-tab-repertoire').style.display = tab === 'repertoire' ? '' : 'none';
  if (tab === 'calendrier') rFmpaPlan();
  else if (tab === 'fmpa') rFmpaInit();
  else if (tab === 'stagiaires') rFormStagiaires();
  else if (tab === 'formateurs') rFormFormateurs();
  else if (tab === 'repertoire') refreshEtatMajorTrainers();
}

// ── Heures stagiaires ──
function fmpaMinutes(f){
  if(!f.hDebut||!f.hFin)return 0;
  const [h,m]=f.hDebut.split(':').map(Number),[h2,m2]=f.hFin.split(':').map(Number);
  let mins=(h2*60+m2)-(h*60+m);if(mins<0)mins+=1440;return mins;
}
function fmpaMinToStr(mins){return dureeMinutesHHMM(mins);}

// ══════════════════════════════════════════════════════
// FORMATIONS STAGIAIRES & FORMATEURS
// ══════════════════════════════════════════════════════
function formStagGetData(){
  return (CURRENT_CASERNE_ID&&CASERNE_DATA[CURRENT_CASERNE_ID])
    ?(CASERNE_DATA[CURRENT_CASERNE_ID].formStag||(CASERNE_DATA[CURRENT_CASERNE_ID].formStag=[]))
    :[];
}
function formFormGetData(){
  return (CURRENT_CASERNE_ID&&CASERNE_DATA[CURRENT_CASERNE_ID])
    ?(CASERNE_DATA[CURRENT_CASERNE_ID].formForm||(CASERNE_DATA[CURRENT_CASERNE_ID].formForm=[]))
    :[];
}

function formationVisibleInHistory(f,includeFormateurs){
  if(hasAdministrativeAccount())return true;
  if(!CU||!f)return false;
  if(f.auteur===CU.l)return true;
  if(Array.isArray(f.participants)&&f.participants.includes(CU.l))return true;
  return includeFormateurs===true&&Array.isArray(f.formateurs)&&f.formateurs.includes(CU.l);
}

// ── Helper ──
function formSlotMins(hd,hf){
  if(!hd||!hf)return 0;
  const [h,m]=hd.split(':').map(Number),[h2,m2]=hf.split(':').map(Number);
  const mins=(h2*60+m2)-(h*60+m);
  return mins>0?mins:0;
}
function formMinsToHStr(mins){return dureeMinutesHHMM(mins);}

let _formationDayChoices={};
function formResetTrainingDays(pfx,record){
  _formationDayChoices[pfx]={};
  if(record&&Array.isArray(record.joursFormation))formationCalendarDays(record).forEach(function(day){_formationDayChoices[pfx][day.date]=day.selected;});
}
function formSelectedTrainingDays(pfx,record){
  const choices=_formationDayChoices[pfx]||{};
  return formationCalendarDays(record).filter(function(day){return Object.prototype.hasOwnProperty.call(choices,day.date)?choices[day.date]:day.selected;}).map(function(day){return day.date;});
}
function formChooseTrainingDay(pfx,date,checked){
  if(!_formationDayChoices[pfx])_formationDayChoices[pfx]={};
  _formationDayChoices[pfx][date]=!!checked;
  formCalcDuree(pfx);
}
function formRenderTrainingDays(pfx,record){
  const host=document.getElementById('f'+pfx+'-days');if(!host)return;
  const days=formationCalendarDays(record),selected=new Set(formSelectedTrainingDays(pfx,record));
  host.innerHTML='<div class="fgl">Jours comptés dans les heures</div><p style="font-size:12px;color:var(--t2);margin:5px 0;">Jours ouvrés cochés par défaut, hors jours fériés. Cochez une journée exceptionnelle si nécessaire, par exemple un samedi. L’indisponibilité reste continue du début du premier jour retenu à la fin du dernier, nuits et jours intermédiaires compris.</p>'
    +(days.length?'<div style="display:flex;flex-wrap:wrap;gap:6px;max-height:220px;overflow:auto;">'+days.map(function(day){
      const label=new Date(day.date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit'});
      return '<label style="display:flex;align-items:center;gap:4px;padding:6px;border:1px solid var(--brd);border-radius:6px;'+(!day.working?'background:#FFF7ED;':'')+'"><input type="checkbox" data-formation-day="'+day.date+'"'+(selected.has(day.date)?' checked':'')+' onchange="formChooseTrainingDay(\''+pfx+'\',\''+day.date+'\',this.checked)"><span>'+escHtml(label)+(day.holiday?' (férié)':'')+'</span></label>';
    }).join('')+'</div>':'<div style="font-size:12px;color:var(--t2);">Renseignez une période de dates valide (dix ans maximum).</div>');
}

// ── Calcul durée (matin + après-midi, multi-jours) ──
function formCalcDuree(pfx){
  const dd=document.getElementById('f'+pfx+'-ddebut')?.value;
  const df=document.getElementById('f'+pfx+'-dfin')?.value;
  const hmd=document.getElementById('f'+pfx+'-hmatin-d')?.value;
  const hmf=document.getElementById('f'+pfx+'-hmatin-f')?.value;
  const had=document.getElementById('f'+pfx+'-haprem-d')?.value;
  const haf=document.getElementById('f'+pfx+'-haprem-f')?.value;
  const elJour=document.getElementById('f'+pfx+'-hjour');
  const elTotal=document.getElementById('f'+pfx+'-htotal');
  if(!elJour||!elTotal)return;
  const record={ddebut:dd,dfin:df};
  formRenderTrainingDays(pfx,record);
  if(!dd||!df){elJour.value='';elTotal.value='';return;}
  const d1=new Date(dd+'T00:00:00'),d2=new Date(df+'T00:00:00');
  if(d2<d1){elJour.value='\u26a0 Dates invalides';elTotal.value='';return;}
  const nbJours=formSelectedTrainingDays(pfx,record).length;
  const minsMatin=formSlotMins(hmd,hmf);
  const minsAprem=formSlotMins(had,haf);
  const minsJour=minsMatin+minsAprem;
  const parts=[];
  if(minsMatin>0)parts.push('Matin '+formMinsToHStr(minsMatin));
  if(minsAprem>0)parts.push('AM '+formMinsToHStr(minsAprem));
  elJour.value=minsJour>0?(parts.join(' + ')+' = '+formMinsToHStr(minsJour)+'/j'):'(heures non renseignées)';
  elTotal.value=nbJours+'j × '+formMinsToHStr(minsJour)+' = '+formMinsToHStr(minsJour*nbJours);
}

function formMinsTotal(f){
  const nbJ=formationTrainingDays(f).length;
  const minsMatin=formSlotMins(f.hmatind,f.hmatinf);
  const minsAprem=formSlotMins(f.hapremd,f.hapremf);
  return (minsMatin+minsAprem)*nbJ;
}
function formMinsToStr(m){return dureeMinutesHHMM(m);}

// ── Chargement participants ──
function formLoadAgents(containerId, existingList, accentColor){
  const el=document.getElementById(containerId);
  if(!el)return;
  const agents=[...(USERS||[])].sort((a,b)=>a.nom.localeCompare(b.nom,'fr')||a.prenom.localeCompare(b.prenom,'fr'));
  if(!agents.length){el.innerHTML='<div style="color:var(--t2);">Aucun agent disponible.</div>';return;}
  el.innerHTML=agents.map(u=>`<label style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--brd);cursor:pointer;font-size:12px;">
    <input type="checkbox" value="${u.l}" ${(existingList||[]).includes(u.l)?'checked':''} style="width:15px;height:15px;accent-color:${accentColor||'var(--red)'};">
    <span>${u.nom} ${u.prenom}</span>
    <span style="font-size:11px;color:var(--t3);margin-left:auto;">${u.grade||'—'}</span>
  </label>`).join('');
}
function declaredFormateurUsers(){
  return [...(USERS||[])].filter(function(user){
    return user&&Array.isArray(user.fonctionsFormateur)&&user.fonctionsFormateur.length>0;
  }).sort(function(a,b){return a.nom.localeCompare(b.nom,'fr')||a.prenom.localeCompare(b.prenom,'fr');});
}
function formLoadFormateurs(containerId,existingList){
  const el=document.getElementById(containerId);if(!el)return;
  const formateurs=declaredFormateurUsers();
  if(!formateurs.length){
    el.innerHTML='<div style="color:var(--t2);">Aucun formateur déclaré.</div>';
    return;
  }
  el.innerHTML=formateurs.map(function(user){
    const fonctions=user.fonctionsFormateur.join(', ');
    return `<label style="display:flex;align-items:flex-start;gap:8px;padding:5px 0;border-bottom:1px solid var(--brd);cursor:pointer;font-size:12px;">
      <input type="checkbox" value="${user.l}" ${(existingList||[]).includes(user.l)?'checked':''} style="width:15px;height:15px;accent-color:var(--grn);margin-top:2px;flex-shrink:0;">
      <span style="min-width:0;"><span>${user.nom} ${user.prenom}</span><br><span style="font-size:10px;color:var(--t2);">${fonctions}</span></span>
      <span style="font-size:11px;color:var(--t3);margin-left:auto;">${user.grade||'—'}</span>
    </label>`;
  }).join('');
}

// ── Toggle formulaire ──
function formStagToggleForm(){
  const panel=document.getElementById('formstag-form-panel');
  const btn=document.getElementById('formstag-new-btn');
  const open=panel.style.display==='none'||!panel.style.display;
  panel.style.display=open?'block':'none';
  if(btn){btn.style.display=open?'none':'';btn.textContent='+ Nouvelle formation';}
  if(open){
    formResetTrainingDays('stag');
    const days=document.getElementById('fstag-days');if(days)days.innerHTML='';
    ['fstag-titre','fstag-ref','fstag-lieu','fstag-ddebut','fstag-dfin','fstag-hmatin-d','fstag-hmatin-f','fstag-haprem-d','fstag-haprem-f','fstag-hjour','fstag-htotal'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    formLoadAgents('fstag-participants',[],'var(--blu)');
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }
}
function formFormToggleForm(){
  const panel=document.getElementById('formform-form-panel');
  const btn=document.getElementById('formform-new-btn');
  const open=panel.style.display==='none'||!panel.style.display;
  panel.style.display=open?'block':'none';
  if(btn){btn.style.display=open?'none':'';btn.textContent='+ Nouvelle formation';}
  if(open){
    formResetTrainingDays('form');
    const days=document.getElementById('fform-days');if(days)days.innerHTML='';
    ['fform-titre','fform-ref','fform-lieu','fform-ddebut','fform-dfin','fform-hmatin-d','fform-hmatin-f','fform-haprem-d','fform-haprem-f','fform-hjour','fform-htotal'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    formLoadFormateurs('fform-participants',[]);
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }
}

// ── Rendu liste + récap ──
function rFormStagiaires(){
  const panel=document.getElementById('formstag-form-panel');
  if(panel)panel.style.display='none';
  const btn=document.getElementById('formstag-new-btn');
  if(btn){btn.style.display='';btn.textContent='+ Nouvelle formation';}
  rFormStagList();
  rFormStagRecap();
}
function rFormFormateurs(){
  const panel=document.getElementById('formform-form-panel');
  if(panel)panel.style.display='none';
  const btn=document.getElementById('formform-new-btn');
  if(btn){btn.style.display='';btn.textContent='+ Nouvelle formation';}
  rFormFormList();
  rFormFormRecap();
}

async function refreshEtatMajorTrainers(){
  const panel=document.getElementById('etat-major-trainers-panel');
  if(!panel)return;
  const allowed=CU&&['responsable_formation','superadmin'].includes(CU.appRole);
  panel.style.display=allowed?'':'none';
  if(!allowed)return;
  panel.innerHTML='<div class="panel-title">👨‍🏫 Formateurs par caserne</div><div>Chargement…</div>';
  const login=CU.l;
  try{
    const rows=await etatMajorReadRpc('agai_training_roster');
    if(!CU||CU.l!==login||!document.getElementById('etat-major-trainers-panel'))return;
    const byStation=new Map();
    (Array.isArray(rows)?rows:[]).forEach(function(person){
      if(!byStation.has(person.caserne_id))byStation.set(person.caserne_id,[]);
      byStation.get(person.caserne_id).push(person);
    });
    panel.innerHTML='<div class="panel-title">👨‍🏫 Formateurs par caserne <button type="button" class="btn sm" onclick="refreshEtatMajorTrainers()">Actualiser</button></div>'
      +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;">'
      +[{id:'EMAJ',nom:'État-Major'},...sortedCasernesForDisplay(OP_CASERNES()).filter(function(station){return station.id!=='EMAJ';})].map(function(station){
        const trainers=byStation.get(station.id)||[];
        return '<div style="border:1px solid var(--brd);border-radius:8px;padding:9px;">'
          +'<strong>'+escHtml(station.nom)+'</strong>'
          +(trainers.length?trainers.map(function(person){
            const functions=Array.isArray(person.fonctions)?person.fonctions.join(', '):'';
            return '<div style="font-size:12px;border-top:1px solid var(--brd);margin-top:5px;padding-top:5px;">'
              +escHtml([person.grade,person.nom,person.prenom].filter(Boolean).join(' '))
              +(person.fonction?'<div style="font-size:11px;color:var(--t2);">'+escHtml(person.fonction)+'</div>':'')
              +(station.id==='EMAJ'&&person.caserne_exercice&&person.caserne_exercice!=='EMAJ'?'<div style="font-size:11px;color:#92400E;">Rattachement opérationnel actuel : '+escHtml((CASERNES.find(function(item){return item.id===person.caserne_exercice;})||{}).nom||person.caserne_exercice)+'</div>':'')
              +(functions?'<div style="font-size:11px;color:var(--t2);">'+escHtml(functions)+'</div>':'')+'</div>';
          }).join(''):'<div style="font-size:11px;color:var(--t2);margin-top:5px;">Aucun formateur déclaré</div>')
          +'</div>';
      }).join('')+'</div>';
  }catch(error){
    if(!CU||CU.l!==login||!document.getElementById('etat-major-trainers-panel'))return;
    panel.innerHTML='<div class="panel-title">👨‍🏫 Formateurs par caserne</div>'
      +'<div style="color:#B45309;">Liste indisponible. Vérifiez la connexion avant de la consulter. '
      +'<button type="button" class="btn sm" onclick="refreshEtatMajorTrainers()">Réessayer</button></div>';
  }
}

function rFormStagList(){
  const el=document.getElementById('formstag-list');
  if(!el)return;
  const data=formStagGetData().filter(function(f){return formationVisibleInHistory(f,false);});
  const isAdmin=isAdminModeActive();
  if(!data.length){el.innerHTML='<div style="text-align:center;padding:16px;color:var(--t2);font-size:13px;">Aucune formation enregistrée.</div>';return;}
  const sorted=[...data].sort((a,b)=>b.ddebut.localeCompare(a.ddebut));
  const MO=['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const grp={};
  sorted.forEach(f=>{
    const y=f.ddebut.slice(0,4),m=f.ddebut.slice(5,7);
    if(!grp[y])grp[y]={};
    if(!grp[y][m])grp[y][m]=[];
    grp[y][m].push(f);
  });
  const ys=Object.keys(grp).sort((a,b)=>b-a);
  el.innerHTML=ys.map(y=>{
    const ms=Object.keys(grp[y]).sort((a,b)=>b-a);
    const tot=ms.reduce((s,m)=>s+grp[y][m].length,0);
    return `<div class="hgrp"><div class="hgh" onclick="tg('fstagy${y}','afstagy${y}')">📅 ${y}<span class="bdg bgr" style="margin-left:auto;">${tot}</span><span id="afstagy${y}" style="margin-left:6px;">▼</span></div>
    <div id="fstagy${y}" class="hgb">${ms.map(m=>{
      const tm=grp[y][m].length;
      return `<div class="hsub" onclick="tg('fstm${y}${m}','afstm${y}${m}')">${MO[parseInt(m)]}<span class="bdg bgr" style="margin-left:6px;">${tm}</span><span id="afstm${y}${m}" style="margin-left:auto;">▼</span></div>
      <div id="fstm${y}${m}">${grp[y][m].map(f=>{
        const nbP=(f.participants||[]).length;
        const mins=formMinsTotal(f);
        return `<div class="hm" onclick="formVoirDetail('stag','${f.id}')">
          <span style="font-family:monospace;font-size:10px;color:var(--t3);">${f.ddebut.slice(8,10)}/${m}/${y}${f.dfin!==f.ddebut?' → '+f.dfin.slice(8,10)+'/'+f.dfin.slice(5,7):''}</span>
          <span style="flex:1;font-size:12px;color:var(--t);">👨‍🎓 ${f.titre}${f.ref?' <small style="color:var(--t2);">['+f.ref+']</small>':''}</span>
          <span style="font-size:11px;color:var(--t2);">${formMinsToStr(mins)} · ${nbP}p${f.lieu?' · '+f.lieu:''}</span>
          ${isAdmin?`<button class="btn sm" style="font-size:10px;padding:1px 5px;" onclick="event.stopPropagation();formEditEntry('stag','${f.id}')">✏️ Modifier</button>`:''}
          ${isSuperAdmin()?`<button class="btn sm danger" style="font-size:10px;padding:1px 5px;margin-left:4px;" onclick="event.stopPropagation();deleteFormEntry('stag','${f.id}')">🗑</button>`:''}
        </div>`;
      }).join('')}</div>`;
    }).join('')}</div></div>`;
  }).join('');
}

function rFormFormList(){
  const el=document.getElementById('formform-list');
  if(!el)return;
  const data=formFormGetData().filter(function(f){return formationVisibleInHistory(f,false);});
  const isAdmin=isAdminModeActive();
  if(!data.length){el.innerHTML='<div style="text-align:center;padding:16px;color:var(--t2);font-size:13px;">Aucune formation enregistrée.</div>';return;}
  const sorted=[...data].sort((a,b)=>b.ddebut.localeCompare(a.ddebut));
  const MO=['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const grp={};
  sorted.forEach(f=>{
    const y=f.ddebut.slice(0,4),m=f.ddebut.slice(5,7);
    if(!grp[y])grp[y]={};
    if(!grp[y][m])grp[y][m]=[];
    grp[y][m].push(f);
  });
  const ys=Object.keys(grp).sort((a,b)=>b-a);
  el.innerHTML=ys.map(y=>{
    const ms=Object.keys(grp[y]).sort((a,b)=>b-a);
    const tot=ms.reduce((s,m)=>s+grp[y][m].length,0);
    return `<div class="hgrp"><div class="hgh" onclick="tg('fformy${y}','afformy${y}')">📅 ${y}<span class="bdg bgr" style="margin-left:auto;">${tot}</span><span id="afformy${y}" style="margin-left:6px;">▼</span></div>
    <div id="fformy${y}" class="hgb">${ms.map(m=>{
      const tm=grp[y][m].length;
      return `<div class="hsub" onclick="tg('fform${y}${m}','afform${y}${m}')">${MO[parseInt(m)]}<span class="bdg bgr" style="margin-left:6px;">${tm}</span><span id="afform${y}${m}" style="margin-left:auto;">▼</span></div>
      <div id="fform${y}${m}">${grp[y][m].map(f=>{
        const nbP=(f.participants||[]).length;
        const mins=formMinsTotal(f);
        return `<div class="hm" onclick="formVoirDetail('form','${f.id}')">
          <span style="font-family:monospace;font-size:10px;color:var(--t3);">${f.ddebut.slice(8,10)}/${m}/${y}${f.dfin!==f.ddebut?' → '+f.dfin.slice(8,10)+'/'+f.dfin.slice(5,7):''}</span>
          <span style="flex:1;font-size:12px;color:var(--t);">👨‍🏫 ${f.titre}${f.ref?' <small style="color:var(--t2);">['+f.ref+']</small>':''}</span>
          <span style="font-size:11px;color:var(--t2);">${formMinsToStr(mins)} · ${nbP}f${f.lieu?' · '+f.lieu:''}</span>
          ${isAdmin?`<button class="btn sm" style="font-size:10px;padding:1px 5px;" onclick="event.stopPropagation();formEditEntry('form','${f.id}')">✏️ Modifier</button>`:''}
          ${isSuperAdmin()?`<button class="btn sm danger" style="font-size:10px;padding:1px 5px;margin-left:4px;" onclick="event.stopPropagation();deleteFormEntry('form','${f.id}')">🗑</button>`:''}
        </div>`;
      }).join('')}</div>`;
    }).join('')}</div></div>`;
  }).join('');
}

function rFormStagRecap(){
  const el=document.getElementById('formstag-recap');
  if(!el)return;
  const data=formStagGetData().filter(function(f){return formationVisibleInHistory(f,false);});
  const byAgent={};
  data.forEach(f=>{
    const mins=formMinsTotal(f);
    (f.participants||[]).forEach(l=>{
      if(!byAgent[l])byAgent[l]={total:0,sessions:[]};
      byAgent[l].total+=mins;
      byAgent[l].sessions.push({titre:f.titre,ddebut:f.ddebut,dfin:f.dfin,duree:formMinsToStr(mins),ref:f.ref});
    });
  });
  const agents=[...(USERS||[])].filter(function(u){return hasAdministrativeAccount()||CU&&u.l===CU.l;}).sort((a,b)=>a.nom.localeCompare(b.nom,'fr'));
  const rows=agents.filter(u=>byAgent[u.l]).map(u=>{
    const d=byAgent[u.l];
    return `<div class="ivr" style="border-left-color:var(--blu);">
      <div class="ivrl" onclick="formToggleDetail(this)" style="cursor:pointer;">
        <div class="ivrn"><strong>${u.nom} ${u.prenom}</strong></div>
        <div class="ivrc">${d.sessions.length} formation${d.sessions.length>1?'s':''} · Total : <strong>${formMinsToStr(d.total)}</strong></div>
      </div>
      <span class="bdg bb">${formMinsToStr(d.total)}</span>
      <div class="form-detail" style="display:none;width:100%;margin-top:6px;padding-top:6px;border-top:1px solid var(--brd);">
        ${d.sessions.map(s=>`<div style="font-size:11px;color:var(--t2);padding:2px 0;">${s.ddebut}${s.dfin!==s.ddebut?' → '+s.dfin:''} — ${s.titre}${s.ref?' ['+s.ref+']':''} (${s.duree})</div>`).join('')}
      </div>
    </div>`;
  }).join('');
  el.innerHTML=rows||'<div style="text-align:center;padding:16px;color:var(--t2);font-size:13px;">Aucun stagiaire enregistré.</div>';
}

function rFormFormRecap(){
  const el=document.getElementById('formform-recap');
  if(!el)return;
  const data=formFormGetData().filter(function(f){return formationVisibleInHistory(f,false);});
  const byAgent={};
  data.forEach(f=>{
    const mins=formMinsTotal(f);
    (f.participants||[]).forEach(l=>{
      if(!byAgent[l])byAgent[l]={total:0,sessions:[]};
      byAgent[l].total+=mins;
      byAgent[l].sessions.push({titre:f.titre,ddebut:f.ddebut,dfin:f.dfin,duree:formMinsToStr(mins),ref:f.ref});
    });
  });
  const agents=[...(USERS||[])].filter(function(u){return hasAdministrativeAccount()||CU&&u.l===CU.l;}).sort((a,b)=>a.nom.localeCompare(b.nom,'fr'));
  const rows=agents.filter(u=>byAgent[u.l]).map(u=>{
    const d=byAgent[u.l];
    return `<div class="ivr" style="border-left-color:var(--grn);">
      <div class="ivrl" onclick="formToggleDetail(this)" style="cursor:pointer;">
        <div class="ivrn"><strong>${u.nom} ${u.prenom}</strong></div>
        <div class="ivrc">${d.sessions.length} formation${d.sessions.length>1?'s':''} · Total : <strong>${formMinsToStr(d.total)}</strong></div>
      </div>
      <span class="bdg bg2">${formMinsToStr(d.total)}</span>
      <div class="form-detail" style="display:none;width:100%;margin-top:6px;padding-top:6px;border-top:1px solid var(--brd);">
        ${d.sessions.map(s=>`<div style="font-size:11px;color:var(--t2);padding:2px 0;">${s.ddebut}${s.dfin!==s.ddebut?' → '+s.dfin:''} — ${s.titre}${s.ref?' ['+s.ref+']':''} (${s.duree})</div>`).join('')}
      </div>
    </div>`;
  }).join('');
  el.innerHTML=rows||'<div style="text-align:center;padding:16px;color:var(--t2);font-size:13px;">Aucun formateur enregistré.</div>';
}

function formToggleDetail(ivrl){
  const det=ivrl.closest('.ivr').querySelector('.form-detail');
  if(det)det.style.display=det.style.display==='none'?'':'none';
}

// ── Enregistrement ──
// === P9 : Factorisation — saveFormStag et saveFormForm partagent la même logique ===
function _saveFormEntry(pfx,idPrefix,getDataFn,toggleFn,listFn,recapFn){
  const titre=(document.getElementById(pfx+'-titre')?.value||'').trim();
  const ref=(document.getElementById(pfx+'-ref')?.value||'').trim();
  const lieu=(document.getElementById(pfx+'-lieu')?.value||'').trim();
  const ddebut=document.getElementById(pfx+'-ddebut')?.value;
  const dfin=document.getElementById(pfx+'-dfin')?.value;
  const hmatind=document.getElementById(pfx+'-hmatin-d')?.value;
  const hmatinf=document.getElementById(pfx+'-hmatin-f')?.value;
  const hapremd=document.getElementById(pfx+'-haprem-d')?.value;
  const hapremf=document.getElementById(pfx+'-haprem-f')?.value;
  const err=document.getElementById(pfx+'-err');
  err.style.display='none';
  if(!titre||!ddebut||!dfin){err.style.display='block';err.textContent='Intitulé, date début et date fin sont obligatoires.';return;}
  if(dfin<ddebut){err.style.display='block';err.textContent='La date de fin ne peut pas être avant la date de début.';return;}
  let participants=Array.from(document.querySelectorAll('#'+pfx+'-participants input:checked')).map(cb=>cb.value);
  // Le sous-menu Formateurs ne doit jamais enregistrer une personne qui n'est
  // plus déclarée formateur, même si une ancienne case subsiste dans la page.
  if(pfx==='fform'){
    const allowed=new Set(declaredFormateurUsers().map(function(user){return user.l;}));
    participants=participants.filter(function(login){return allowed.has(login);});
  }
  const unavailable=personnelUnavailableForPeriod(participants,ddebut,dfin);
  if(unavailable){err.style.display='block';err.textContent=personnelScheduleName(unavailable.login)+' ne peut pas être inscrit à cette formation pendant son indisponibilité.';return;}
  const proposed={ddebut:ddebut,dfin:dfin,hmatind:hmatind,hmatinf:hmatinf,hapremd:hapremd,hapremf:hapremf,participants:participants};
  proposed.joursFormation=formSelectedTrainingDays(pfx.slice(1),proposed);
  if(!proposed.joursFormation.length){err.style.display='block';err.textContent='Cochez au moins une journée de formation dans une période valide (dix ans maximum).';return;}
  const hoursError=personnelFormationHoursError(proposed);
  if(hoursError){err.style.display='block';err.textContent=hoursError;return;}
  const kind=pfx==='fform'?'Formation formateur':'Formation';
  const interventionConflict=findInterventionConflictForSchedule(kind,proposed);
  if(interventionConflict){err.style.display='block';err.textContent=personnelScheduleConflictMessage(interventionConflict,'Cette formation');return;}
  const id=idPrefix+'_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
  const hjour=formMinsToStr(formSlotMins(hmatind,hmatinf)+formSlotMins(hapremd,hapremf)),htotal=formMinsToStr(formMinsTotal(proposed));
  getDataFn().push({id,titre,ref,lieu,ddebut,dfin,hmatind,hmatinf,hapremd,hapremf,hjour,htotal,joursFormation:proposed.joursFormation,participants,auteur:CU?CU.l:'',ts:Date.now()});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true); // push immédiat : sinon risque d'écrasement au prochain pull
  toggleFn();
  listFn();recapFn();
  showToast('Formation enregistrée ✓','success');
}
function saveFormStag(){_saveFormEntry('fstag','FSTAG',formStagGetData,formStagToggleForm,rFormStagList,rFormStagRecap);}
function saveFormForm(){_saveFormEntry('fform','FFORM',formFormGetData,formFormToggleForm,rFormFormList,rFormFormRecap);}

// ── Correction d'une formation existante par un administrateur actif ──
let _formationEditContext=null;
const FORMATION_EDIT_FIELDS=['titre','ref','lieu','ddebut','dfin','hmatind','hmatinf','hapremd','hapremf','participants','joursFormation'];
function formationEditSnapshot(entry){
  const snapshot={};
  FORMATION_EDIT_FIELDS.forEach(function(key){snapshot[key]=key==='joursFormation'?formationTrainingDays(entry):key==='participants'?[...(entry[key]||[])].sort():entry[key]||'';});
  return JSON.stringify(snapshot);
}
function formationHistoryHTML(entry){
  if(!Array.isArray(entry.historique)||!entry.historique.length)return '';
  return '<details style="margin-top:10px;"><summary>Historique des modifications ('+entry.historique.length+')</summary>'
    +entry.historique.map(function(change){return '<div style="font-size:12px;margin-top:6px;">'
      +escHtml(change.date||'')+' · '+escHtml(change.auteurNom||change.auteur||'')+' — '+escHtml(change.champs||'')+'</div>';}).join('')+'</details>';
}
function formationEditParticipantsHTML(type,existing){
  const pool=type==='form'?declaredFormateurUsers():[...(USERS||[])];
  const selected=new Set(existing||[]);
  selected.forEach(function(login){
    if(!pool.some(function(user){return user.l===login;})){
      const user=(USERS||[]).find(function(item){return item.l===login;});
      pool.push(user?Object.assign({},user,{_historical:true}):{l:login,nom:login,prenom:'',_historical:true});
    }
  });
  pool.sort(function(a,b){return (a.nom||a.l).localeCompare(b.nom||b.l,'fr');});
  return pool.map(function(user){return '<label style="display:flex;gap:8px;padding:5px;">'
    +'<input type="checkbox" value="'+escHtml(user.l)+'"'+(selected.has(user.l)?' checked':'')+'>'
    +'<span>'+escHtml([user.nom,user.prenom].filter(Boolean).join(' '))+(user._historical?' (participant historique)':'')+'</span></label>';}).join('');
}
function formEditEntry(type,id){
  if(!CU||!isAdminModeActive()||!CURRENT_CASERNE_ID){showToast('Activez vos pouvoirs administrateur pour modifier une formation.','warn');return;}
  if(!['stag','form'].includes(type))return;
  const entry=(type==='stag'?formStagGetData():formFormGetData()).find(function(item){return item.id===id;});
  if(!entry)return;
  _formationEditContext={type:type,id:id,station:CURRENT_CASERNE_ID,snapshot:formationEditSnapshot(entry)};
  formResetTrainingDays('edit',entry);
  document.getElementById('mt').textContent=type==='stag'?'Modifier la formation':'Modifier la formation des formateurs';
  document.getElementById('mi').textContent=entry.titre||'';
  const field=function(label,id,value,inputType){return '<div class="fg"><label class="fgl" for="'+id+'">'+label+'</label><input class="fi" id="'+id+'" type="'+(inputType||'text')+'" value="'+escHtml(value||'')+'"'+(inputType==='date'||inputType==='time'?' oninput="formCalcDuree(\'edit\')"':'')+'></div>';};
  document.getElementById('mb').innerHTML=field('Intitulé','fedit-titre',entry.titre)+field('Référence','fedit-ref',entry.ref)+field('Lieu','fedit-lieu',entry.lieu)
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">'
    +field('Date de début','fedit-ddebut',entry.ddebut,'date')+field('Date de fin','fedit-dfin',entry.dfin,'date')
    +field('Matin : début','fedit-hmatin-d',entry.hmatind,'time')+field('Matin : fin','fedit-hmatin-f',entry.hmatinf,'time')
    +field('Après-midi : début','fedit-haprem-d',entry.hapremd,'time')+field('Après-midi : fin','fedit-haprem-f',entry.hapremf,'time')+'</div>'
    +'<div class="fg" id="fedit-days"></div>'
    +'<div class="fg"><label class="fgl">Heures par jour</label><input class="fi" id="fedit-hjour" readonly></div>'
    +'<div class="fg"><label class="fgl">Total</label><input class="fi" id="fedit-htotal" readonly></div>'
    +'<div class="fgl">'+(type==='form'?'Formateurs':'Participants')+'</div><div id="fedit-participants" style="max-height:220px;overflow:auto;">'+formationEditParticipantsHTML(type,entry.participants)+'</div>'
    +field('Motif de modification obligatoire','fedit-motif','')
    +'<div id="fedit-err" style="display:none;color:#B91C1C;margin:8px 0;"></div>'
    +'<div class="brow"><button class="btn pr" id="fedit-save">Enregistrer les modifications</button><button class="btn" onclick="cM()">Annuler</button></div>';
  document.getElementById('fedit-save').onclick=function(){formSaveEdit(type,id);};
  formCalcDuree('edit');
  document.getElementById('mo').style.display='flex';
}
function formSaveEdit(type,id){
  if(!CU||!isAdminModeActive()){showToast('Activez vos pouvoirs administrateur pour modifier une formation.','warn');return;}
  if(!['stag','form'].includes(type))return;
  const context=_formationEditContext;
  if(!context||context.id!==id||context.type!==type||context.station!==CURRENT_CASERNE_ID){showToast('Rouvrez la formation avant de la modifier.','warn');return;}
  const entry=(type==='stag'?formStagGetData():formFormGetData()).find(function(item){return item.id===id;});
  if(!entry)return;
  if(context.snapshot!==formationEditSnapshot(entry)){showToast('Cette formation a changé. Rouvrez-la pour reprendre la correction.','warn');return;}
  const value=function(id){return (document.getElementById(id)?.value||'').trim();};
  const err=document.getElementById('fedit-err');err.style.display='none';
  const fail=function(message){err.style.display='block';err.textContent=message;};
  const motif=value('fedit-motif');if(!motif){fail('Le motif de modification est obligatoire.');return;}
  const next={titre:value('fedit-titre'),ref:value('fedit-ref'),lieu:value('fedit-lieu'),ddebut:value('fedit-ddebut'),dfin:value('fedit-dfin'),
    hmatind:value('fedit-hmatin-d'),hmatinf:value('fedit-hmatin-f'),hapremd:value('fedit-haprem-d'),hapremf:value('fedit-haprem-f')};
  const validDate=function(value){const date=new Date(value+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;};
  if(!next.titre||!validDate(next.ddebut)||!validDate(next.dfin)||next.dfin<next.ddebut){fail('Renseignez un intitulé et une période de dates valide.');return;}
  next.joursFormation=formSelectedTrainingDays('edit',next);
  if(!next.joursFormation.length){fail('Cochez au moins une journée de formation dans une période valide (dix ans maximum).');return;}
  next.participants=[...new Set(Array.from(document.querySelectorAll('#fedit-participants input:checked')).map(function(cb){return cb.value;}))];
  const allowed=new Set((type==='form'?declaredFormateurUsers():USERS||[]).map(function(user){return user.l;}).concat(entry.participants||[]));
  if(next.participants.some(function(login){return !allowed.has(login);})){fail('La liste des participants contient une personne non autorisée pour cette formation.');return;}
  const hoursError=personnelFormationHoursError(next);if(hoursError){fail(hoursError);return;}
  const unavailable=personnelUnavailableForPeriod(next.participants,next.ddebut,next.dfin);
  if(unavailable){fail(personnelScheduleName(unavailable.login)+' ne peut pas participer pendant son indisponibilité.');return;}
  const conflict=findInterventionConflictForSchedule(type==='form'?'Formation formateur':'Formation',next);
  if(conflict){fail(personnelScheduleConflictMessage(conflict,'Cette formation'));return;}
  const before=JSON.parse(formationEditSnapshot(entry)),after=JSON.parse(formationEditSnapshot(next));
  const labels={titre:'intitulé',ref:'référence',lieu:'lieu',ddebut:'date début',dfin:'date fin',hmatind:'début matin',hmatinf:'fin matin',hapremd:'début après-midi',hapremf:'fin après-midi',participants:type==='form'?'formateurs':'participants',joursFormation:'jours de formation'};
  const changed=FORMATION_EDIT_FIELDS.filter(function(key){return JSON.stringify(before[key])!==JSON.stringify(after[key]);});
  if(!changed.length){showToast('Aucun changement à enregistrer.','info');return;}
  const dayMins=formSlotMins(next.hmatind,next.hmatinf)+formSlotMins(next.hapremd,next.hapremf);
  next.hjour=formMinsToStr(dayMins);next.htotal=formMinsToStr(formMinsTotal(next));
  if(!Array.isArray(entry.historique))entry.historique=[];
  const now=new Date();entry.historique.push({date:now.toLocaleString('fr-FR'),auteur:CU.l,auteurNom:[CU.prenom,CU.nom].filter(Boolean).join(' '),champs:changed.map(function(key){return labels[key];}).join(', ')+' — '+motif,motif:motif,avant:before,apres:after});
  Object.assign(entry,next);_formationEditContext=null;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);cM();
  if(type==='stag'){rFormStagList();rFormStagRecap();}else{rFormFormList();rFormFormRecap();}
  showToast('Formation modifiée et ajoutée à l’historique.','success');
}

// ── Détail modal ──
function formVoirDetail(type,id){
  const data=type==='stag'?formStagGetData():formFormGetData();
  const f=data.find(x=>x.id===id);
  if(!f)return;
  if(!formationVisibleInHistory(f,false)){showToast('AccÃ¨s rÃ©servÃ© aux personnes inscrites Ã  cette formation','warn');return;}
  const sortedP=[...(f.participants||[])].sort((la,lb)=>{const ua=USERS.find(x=>x.l===la),ub=USERS.find(x=>x.l===lb);return (ua?ua.nom:la).localeCompare(ub?ub.nom:lb,'fr');});
  const presListe=sortedP.map(l=>{const u=USERS.find(x=>x.l===l);return u?((u.grade?u.grade+' ':'')+u.nom+' '+u.prenom):l;}).join('<br>');
  const mins=formMinsTotal(f);
  document.getElementById('mt').textContent=(type==='stag'?'👨‍🎓':'👨‍🏫')+' '+f.titre;
  document.getElementById('mi').textContent=f.ddebut+(f.dfin!==f.ddebut?' → '+f.dfin:'')+(f.lieu?' · '+f.lieu:'');
  document.getElementById('mb').innerHTML=`<div>
    ${f.ref?`<div class="mr"><div class="ml">Référence</div><div class="mv2">${f.ref}</div></div>`:''}
    <div class="mr"><div class="ml">Période</div><div class="mv2">${f.ddebut}${f.dfin!==f.ddebut?' → '+f.dfin:''}</div></div>
    <div class="mr"><div class="ml">Jours de formation</div><div class="mv2">${formationTrainingDays(f).length} jour(s) — ${formationTrainingDays(f).map(function(day){return day.slice(8,10)+'/'+day.slice(5,7);}).join(', ')}</div></div>
    ${(f.hmatind||f.hmatinf)?`<div class="mr"><div class="ml">Matin</div><div class="mv2">${f.hmatind||'—'} → ${f.hmatinf||'—'}</div></div>`:''}
    ${(f.hapremd||f.hapremf)?`<div class="mr"><div class="ml">Après-midi</div><div class="mv2">${f.hapremd||'—'} → ${f.hapremf||'—'}</div></div>`:''}
    <div class="mr"><div class="ml">Heures/jour</div><div class="mv2">${formMinsToStr(formSlotMins(f.hmatind,f.hmatinf)+formSlotMins(f.hapremd,f.hapremf))}</div></div>
    <div class="mr"><div class="ml">Total créneau</div><div class="mv2"><strong>${formMinsToStr(mins)}</strong></div></div>
    ${f.lieu?`<div class="mr"><div class="ml">Lieu</div><div class="mv2">${f.lieu}</div></div>`:''}
    <div class="msep"></div>
    <div class="mr"><div class="ml">${type==='stag'?'Stagiaires':'Formateurs'} (${sortedP.length})</div><div class="mv2" style="font-size:12px;line-height:1.8;">${presListe||'—'}</div></div>
    ${formationHistoryHTML(f)}
    <div class="brow" style="margin-top:12px;">
      ${isAdminModeActive()?`<button class="btn sm" onclick="formEditEntry('${type}','${id}')">✏️ Modifier</button>`:''}
      ${isSuperAdmin()?`<button class="btn sm danger" onclick="cM();deleteFormEntry('${type}','${id}')">🗑 Supprimer</button>`:''}
      <button class="btn sm" onclick="cM()">Fermer</button>
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}

// ── Suppression ──
function deleteFormEntry(type,id){
  if(!isSuperAdmin()){showToast('Accès réservé au super-administrateur','warn');return;}
  const data=type==='stag'?formStagGetData():formFormGetData();
  const idx=data.findIndex(x=>x.id===id);
  if(idx>=0){
    confirmModal('Supprimer définitivement cette formation ?',async function(){
      // Propager la suppression au serveur, sinon la formation revient au prochain pull
      const recType=(type==='stag')?'formStag':'formForm';
      if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcMarkDeleted==='function'&&CURRENT_CASERNE_ID){
        try{await _rcMarkDeleted(CURRENT_CASERNE_ID,recType,[id]);}catch(e){}
      }
      data.splice(idx,1);
      if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
      saveData(true);
      if(type==='stag'){rFormStagList();rFormStagRecap();}
      else{rFormFormList();rFormFormRecap();}
      showToast('Formation supprimée','success');
    });
  }
}

// ══════════════════════════════════════════════════════
// FMPA — Formation de Maintien et de Perfectionnement des Acquis
// ══════════════════════════════════════════════════════
function fmpaGetData(){
  return (CURRENT_CASERNE_ID&&CASERNE_DATA[CURRENT_CASERNE_ID])
    ?(CASERNE_DATA[CURRENT_CASERNE_ID].fmpas||(CASERNE_DATA[CURRENT_CASERNE_ID].fmpas=[]))
    :[];
}

// ── Numérotation ──
function fmpaNextNum(date){
  const data=fmpaGetData();
  const y=date.slice(0,4);
  return (data.filter(f=>f.date&&f.date.startsWith(y)).map(f=>f.numAnnuel||0).reduce((mx,v)=>Math.max(mx,v),0))+1;
}
function fmpaFmtAn(f){ return f.date.slice(0,4)+'-FMPA-'+String(f.numAnnuel).padStart(4,'0'); }
function fmpaNumStr(f){ return fmpaFmtAn(f); }

// ── Calcul durée ──
function fmpaCalcDuree(){
  const hd=document.getElementById('fmpa-hdebut')?.value;
  const hf=document.getElementById('fmpa-hfin')?.value;
  const el=document.getElementById('fmpa-duree');
  if(!el)return;
  if(hd&&hf){
    const [h,m]=hd.split(':').map(Number),[h2,m2]=hf.split(':').map(Number);
    let mins=(h2*60+m2)-(h*60+m);if(mins<0)mins+=1440;
    el.value=dureeMinutesHHMM(mins);
  }else el.value='';
}

// ── Aperçu numéro ──
function fmpaDateChange(){
  const d=document.getElementById('fmpa-date')?.value;
  const p=document.getElementById('fmpa-num-preview');
  if(!p)return;
  if(!d){p.textContent='';return;}
  const now=new Date();now.setHours(0,0,0,0);
  const sel=new Date(d+'T00:00:00');
  if(sel>now){p.textContent='\u26a0 La date ne peut pas \u00eatre dans le futur.';p.style.color='#E24B4A';return;}
  const numAnnuel=fmpaNextNum(d);
  p.style.color='var(--t2)';
  p.textContent='\u2192 '+d.slice(0,4)+'-FMPA-'+String(numAnnuel).padStart(4,'0');
}

// ── Chargement participants triés alpha ──
function fmpaAgentCheckboxes(containerId, existingList, accentColor, excludeIds){
  const el=document.getElementById(containerId);
  if(!el)return;
  const excluded=excludeIds||[];
  const agents=[...(USERS||[])].filter(u=>!excluded.includes(u.l))
    .sort((a,b)=>a.nom.localeCompare(b.nom,'fr')||a.prenom.localeCompare(b.prenom,'fr'));
  if(!agents.length){el.innerHTML='<div style="color:var(--t2);font-size:12px;">Aucun agent disponible.</div>';return;}
  el.innerHTML=agents.map(u=>`<label style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--brd);cursor:pointer;font-size:12px;">
    <input type="checkbox" value="${u.l}" ${(existingList||[]).includes(u.l)?'checked':''} style="width:15px;height:15px;accent-color:${accentColor||'var(--red)'};" onchange="fmpaSyncLists()">
    <span>${u.nom} ${u.prenom}</span>
    <span style="font-size:11px;color:var(--t3);margin-left:auto;">${u.grade||'—'}</span>
  </label>`).join('');
}

function fmpaFormateurCheckboxes(containerId, existingList, excludeIds){
  const el=document.getElementById(containerId);
  if(!el)return;
  const excluded=excludeIds||[];
  const formateurs=[...(USERS||[])].filter(u=>u.fonctionsFormateur&&u.fonctionsFormateur.length>0&&!excluded.includes(u.l))
    .sort((a,b)=>a.nom.localeCompare(b.nom,'fr')||a.prenom.localeCompare(b.prenom,'fr'));
  if(!formateurs.length){el.innerHTML='<div style="color:var(--t2);font-size:12px;">Aucun formateur défini.<br><span style="font-size:11px;">Assignez des fonctions formateur dans ⚙️ Paramètres → Admin.</span></div>';return;}
  el.innerHTML=formateurs.map(u=>{
    const fns=(u.fonctionsFormateur||[]).join(', ');
    return `<label style="display:flex;align-items:flex-start;gap:8px;padding:5px 0;border-bottom:1px solid var(--brd);cursor:pointer;font-size:12px;">
      <input type="checkbox" value="${u.l}" ${(existingList||[]).includes(u.l)?'checked':''} style="width:15px;height:15px;accent-color:var(--grn);margin-top:2px;flex-shrink:0;" onchange="fmpaSyncLists()">
      <div style="min-width:0;">
        <div>${u.nom} ${u.prenom} <span style="font-size:11px;color:var(--t3);">${u.grade||''}</span></div>
        <div style="font-size:10px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${fns}</div>
      </div>
    </label>`;
  }).join('');
}

// Synchronise les deux listes : un formateur coché disparaît des stagiaires et vice-versa
function fmpaSyncLists(){
  const checkedForm=Array.from(document.querySelectorAll('#fmpa-formateurs input[type=checkbox]:checked')).map(cb=>cb.value);
  const checkedPart=Array.from(document.querySelectorAll('#fmpa-participants input[type=checkbox]:checked')).map(cb=>cb.value);
  fmpaAgentCheckboxes('fmpa-participants', checkedPart, 'var(--red)', checkedForm);
  fmpaFormateurCheckboxes('fmpa-formateurs', checkedForm, checkedPart);
}

// ── Initialisation onglet ──
function fmpaToggleForm(){
  const panel=document.getElementById('fmpa-form-panel');
  const btn=document.getElementById('fmpa-new-btn');
  const willOpen=panel.style.display==='none'||panel.style.display==='';
  panel.style.display=willOpen?'block':'none';
  if(btn){btn.style.display=willOpen?'none':'';btn.textContent='+ Nouvelle FMPA';}
  if(willOpen){
    const now=new Date();
    const today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
    const dateEl=document.getElementById('fmpa-date');
    if(dateEl){dateEl.value=today;fmpaDateChange();}
    document.getElementById('fmpa-theme').value='';
    document.getElementById('fmpa-hdebut').value='';
    document.getElementById('fmpa-hfin').value='';
    document.getElementById('fmpa-duree').value='';
    fmpaAgentCheckboxes('fmpa-participants',[],'var(--red)');
    fmpaFormateurCheckboxes('fmpa-formateurs',[]);
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }
}

function rFmpaInit(){
  const panel=document.getElementById('fmpa-form-panel');
  if(panel)panel.style.display='none';
  const btn=document.getElementById('fmpa-new-btn');
  if(btn){btn.style.display='';btn.textContent='+ Nouvelle FMPA';}
  rFmpaList();
}

// ── Liste ──
function rFmpaList(){
  const list=document.getElementById('fmpa-list');
  if(!list)return;
  const data=fmpaGetData().filter(function(f){return formationVisibleInHistory(f,true);});
  if(!data.length){list.innerHTML='<div style="text-align:center;padding:20px;color:var(--t2);font-size:13px;">Aucune FMPA enregistrée.</div>';return;}
  const sorted=[...data].sort((a,b)=>b.date.localeCompare(a.date)||b.ts-a.ts);
  const isAdmin=isAdminModeActive();
  const MO=['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const grp={};
  sorted.forEach(f=>{
    const y=f.date.slice(0,4),m=f.date.slice(5,7);
    if(!grp[y])grp[y]={};
    if(!grp[y][m])grp[y][m]=[];
    grp[y][m].push(f);
  });
  const ys=Object.keys(grp).sort((a,b)=>b-a);
  list.innerHTML=ys.map(y=>{
    const ms=Object.keys(grp[y]).sort((a,b)=>b-a);
    const tot=ms.reduce((s,m)=>s+grp[y][m].length,0);
    return `<div class="hgrp"><div class="hgh" onclick="tg('fmpay${y}','afmpay${y}')">📅 ${y}<span class="bdg bgr" style="margin-left:auto;">${tot}</span><span id="afmpay${y}" style="margin-left:6px;">▼</span></div>
    <div id="fmpay${y}" class="hgb">${ms.map(m=>{
      const tm=grp[y][m].length;
      return `<div class="hsub" onclick="tg('fmpam${y}${m}','afmpam${y}${m}')">${MO[parseInt(m)]}<span class="bdg bgr" style="margin-left:6px;">${tm}</span><span id="afmpam${y}${m}" style="margin-left:auto;">▼</span></div>
      <div id="fmpam${y}${m}">${grp[y][m].map(f=>{
        const nbP=(f.participants||[]).length;
        const nbF=(f.formateurs||[]).length;
        const numStr=f.numAnnuel?fmpaNumStr(f):'—';
        return `<div class="hm" onclick="fmpaVoirDetail('${f.id}')">
          <span style="font-family:monospace;font-size:10px;color:var(--t3);">${f.date.slice(8,10)}/${m}/${y}</span>
          <span style="flex:1;font-size:12px;color:var(--t);">🚒 ${f.theme}</span>
          <span style="font-size:11px;color:var(--t2);">${f.hDebut||''}${f.hFin?' → '+f.hFin:''} ${(f.duree||f.hDebut&&f.hFin)?'· '+dureeFormatHHMM(f.duree,f.hDebut,f.hFin):''} · ${nbP}s/${nbF}f</span>

          ${isAdmin?`<button class="btn sm" style="font-size:10px;padding:1px 5px;" onclick="event.stopPropagation();fmpaEditer('${f.id}')">✏️</button>`:''}
          ${isSuperAdmin()?`<button class="btn sm danger" style="font-size:10px;padding:1px 5px;" onclick="event.stopPropagation();deleteFmpa('${f.id}')">🗑</button>`:''}
        </div>`;
      }).join('')}</div>`;
    }).join('')}</div></div>`;
  }).join('');
}

// ── Enregistrement ──
function saveFmpa(){
  const date=document.getElementById('fmpa-date')?.value;
  const theme=(document.getElementById('fmpa-theme')?.value||'').trim();
  const hd=document.getElementById('fmpa-hdebut')?.value;
  const hf=document.getElementById('fmpa-hfin')?.value;
  const duree=document.getElementById('fmpa-duree')?.value||'';
  const err=document.getElementById('fmpa-err');
  err.style.display='none';
  if(!date||!theme||!hd||!hf){err.style.display='block';err.textContent='Date, thème et heures sont obligatoires.';return;}
  const now=new Date();now.setHours(0,0,0,0);
  if(new Date(date+'T00:00:00')>now){err.style.display='block';err.textContent='La date ne peut pas être dans le futur.';return;}
  const participants=Array.from(document.querySelectorAll('#fmpa-participants input[type=checkbox]:checked')).map(cb=>cb.value);
  const formateurs=Array.from(document.querySelectorAll('#fmpa-formateurs input[type=checkbox]:checked')).map(cb=>cb.value);
  const unavailable=personnelUnavailableForPeriod(participants.concat(formateurs),date,date);
  if(unavailable){err.style.display='block';err.textContent=personnelScheduleName(unavailable.login)+' ne peut pas être inscrit à cette FMPA pendant son indisponibilité.';return;}
  if(hhmmToMinutes(hd)===null||hhmmToMinutes(hf)===null||hd===hf){err.style.display='block';err.textContent='Renseignez des heures de début et de fin distinctes et valides.';return;}
  const interventionConflict=findInterventionConflictForSchedule('FMPA',{date:date,hDebut:hd,hFin:hf,participants:participants,formateurs:formateurs});
  if(interventionConflict){err.style.display='block';err.textContent=personnelScheduleConflictMessage(interventionConflict,'Cette FMPA');return;}
  const numAnnuel=fmpaNextNum(date);
  const id='FMPA_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
  const entry={id,date,theme,hDebut:hd,hFin:hf,duree,participants,formateurs,numAnnuel,
    auteur:CU?CU.l:'',auteurNom:CU?(CU.prenom+' '+CU.nom):'',ts:Date.now(),historique:[],impressions:[]};
  fmpaGetData().push(entry);
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true); // push immédiat
  // Reset
  ['fmpa-date','fmpa-theme','fmpa-hdebut','fmpa-hfin'].forEach(i=>{const e=document.getElementById(i);if(e)e.value='';});
  document.getElementById('fmpa-duree').value='';
  document.getElementById('fmpa-num-preview').textContent='';
  document.querySelectorAll('#fmpa-participants input[type=checkbox]').forEach(cb=>cb.checked=false);
  document.querySelectorAll('#fmpa-formateurs input[type=checkbox]').forEach(cb=>cb.checked=false);
  rFmpaList();
  const fp=document.getElementById('fmpa-form-panel');if(fp)fp.style.display='none';
  const fb=document.getElementById('fmpa-new-btn');if(fb){fb.style.display='';fb.textContent='+ Nouvelle FMPA';}
  showToast('FMPA '+fmpaFmtAn(entry)+' enregistr\u00e9e \u2713','success');
}

// ── Voir détail ──
function fmpaVoirDetail(id){
  const a=fmpaGetData().find(x=>x.id===id);
  if(!a)return;
  if(!formationVisibleInHistory(a,true)){showToast('AccÃ¨s rÃ©servÃ© aux stagiaires et formateurs de cette FMPA','warn');return;}
  const isAdmin=isAdminModeActive();
  const nbP=(a.participants||[]).length;
  const sortedPart=[...(a.participants||[])].sort((la,lb)=>{
    const ua=USERS.find(x=>x.l===la),ub=USERS.find(x=>x.l===lb);
    return (ua?ua.nom:la).localeCompare(ub?ub.nom:lb,'fr');
  });
  const presListe=sortedPart.map(l=>{const u=USERS.find(x=>x.l===l);return u?((u.grade?u.grade+' ':'')+u.nom+' '+u.prenom):l;}).join('<br>');
  const sortedForm=[...(a.formateurs||[])].sort((la,lb)=>{const ua=USERS.find(x=>x.l===la),ub=USERS.find(x=>x.l===lb);return (ua?ua.nom:la).localeCompare(ub?ub.nom:lb,'fr');});
  const formListe=sortedForm.map(l=>{const u=USERS.find(x=>x.l===l);return u?((u.grade?u.grade+' ':'')+u.nom+' '+u.prenom):l;}).join('<br>');
  const nbF=sortedForm.length;
  const histHtml=(a.historique&&a.historique.length)?`<div style="background:var(--al);border-radius:8px;padding:10px;margin-top:8px;">
    <div style="font-size:11px;font-weight:700;color:#854F0B;text-transform:uppercase;margin-bottom:4px;">📝 Modifications</div>
    ${a.historique.map(h=>`<div style="font-size:11px;color:var(--t2);padding:2px 0;border-bottom:1px solid var(--brd);">${h.date} par ${h.auteurNom} — ${h.champs}</div>`).join('')}
  </div>`:'';
  const impressions=a.impressions||[];
  const printHtml=impressions.length?`<div style="background:var(--bg);border-radius:8px;padding:8px 10px;margin-top:8px;">
    <div style="font-size:11px;font-weight:700;color:var(--t2);text-transform:uppercase;margin-bottom:4px;">🖨 Impressions (${impressions.length})</div>
    ${impressions.map(p=>`<div style="font-size:11px;color:var(--t2);padding:2px 0;">${p.date} par ${p.auteurNom}</div>`).join('')}
  </div>`:'<div style="font-size:11px;color:var(--t3);margin-top:4px;">Rapport non encore imprimé.</div>';
  document.getElementById('mt').textContent='FMPA — '+fmpaNumStr(a);
  document.getElementById('mi').textContent=a.theme+' · '+a.date;
  document.getElementById('mb').innerHTML=`<div>
    <div class="mr"><div class="ml">Date</div><div class="mv2">${a.date}</div></div>
    <div class="mr"><div class="ml">Thème</div><div class="mv2">${a.theme}</div></div>
    <div class="mr"><div class="ml">Heures</div><div class="mv2">${a.hDebut||'—'} → ${a.hFin||'—'} (${dureeFormatHHMM(a.duree,a.hDebut,a.hFin)||'—'})</div></div>
    <div class="mr"><div class="ml">Stagiaires (${nbP})</div><div class="mv2" style="font-size:12px;line-height:1.8;">${presListe||'—'}</div></div>
    <div class="mr"><div class="ml">Formateurs (${nbF})</div><div class="mv2" style="font-size:12px;line-height:1.8;">${formListe||'—'}</div></div>
    <div class="msep"></div>
    ${printHtml}
    ${histHtml}
    <div class="brow" style="margin-top:12px;">

      ${isAdmin?`<button class="btn sm" onclick="cM();fmpaEditer('${id}')">✏️ Modifier</button>`:''}
      ${canOpenInterventionPdfOnThisDevice()?`<button class="btn sm" onclick="cM();fmpaImprimerRapport('${id}')">🖨 Imprimer rapport</button>`:''}
      ${isSuperAdmin()?`<button class="btn sm danger" onclick="cM();deleteFmpa('${id}')">🗑 Supprimer</button>`:''}
    </div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}

// ── Modifier (admin uniquement) ──
function fmpaEditer(id){
  if(!isAdminModeActive()){showToast('Accès réservé aux administrateurs','warn');return;}
  const a=fmpaGetData().find(x=>x.id===id);
  if(!a)return;
  const mkParticipantsOpts=function(existing){return formationEditParticipantsHTML('stag',existing);};
  const mkFormateursOpts=function(existing){return formationEditParticipantsHTML('form',existing);};
  document.getElementById('mt').textContent='Modifier FMPA — '+fmpaNumStr(a);
  document.getElementById('mi').textContent='';
  document.getElementById('mb').innerHTML=`<div>
    <div class="fg"><div class="fgl">Thème</div><input class="fi" type="text" id="fmedit-theme" value="${a.theme.replace(/"/g,'&quot;')}"/></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="fg"><div class="fgl">Heure début</div><input class="fi" type="time" id="fmedit-hd" value="${a.hDebut||''}" oninput="fmeditCalcDuree()"/></div>
      <div class="fg"><div class="fgl">Heure fin</div><input class="fi" type="time" id="fmedit-hf" value="${a.hFin||''}" oninput="fmeditCalcDuree()"/></div>
    </div>
    <div class="fg"><div class="fgl">Durée calculée</div><input class="fi" type="text" id="fmedit-duree" value="${dureeFormatHHMM(a.duree,a.hDebut,a.hFin)}" readonly style="background:#f5f5f7;color:var(--t2);"/></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="fg"><div class="fgl">Stagiaires</div><div style="background:var(--bg);border-radius:10px;padding:8px;border:1px solid var(--brd);max-height:160px;overflow-y:auto;" id="fmedit-participants">${mkParticipantsOpts(a.participants||[])}</div></div>
      <div class="fg"><div class="fgl">Formateurs</div><div style="background:var(--bg);border-radius:10px;padding:8px;border:1px solid var(--brd);max-height:160px;overflow-y:auto;" id="fmedit-formateurs">${mkFormateursOpts(a.formateurs||[])}</div></div>
    </div>
    <div class="fg"><div class="fgl">Motif de modification <span class="req">*</span></div><input class="fi" type="text" id="fmedit-motif" placeholder="Ex : correction liste présents..."/></div>
    <div id="fmedit-err" style="font-size:12px;color:#E24B4A;display:none;margin-bottom:8px;"></div>
    <div class="brow"><button class="btn pr sm" onclick="fmpaSaveEdit('${id}')">💾 Enregistrer</button><button class="btn sm" onclick="cM()">Annuler</button></div>
  </div>`;
  document.getElementById('mo').style.display='flex';
}
function fmeditCalcDuree(){
  const hd=document.getElementById('fmedit-hd')?.value,hf=document.getElementById('fmedit-hf')?.value;
  const el=document.getElementById('fmedit-duree');if(!el)return;
  if(hd&&hf)el.value=dureeHHMM(hd,hf)||'';else el.value='';
}
function fmpaSaveEdit(id){
  if(!CU||!isAdminModeActive()){showToast('Activez vos pouvoirs administrateur pour modifier une FMPA.','warn');return;}
  const a=fmpaGetData().find(x=>x.id===id);
  if(!a)return;
  const motif=(document.getElementById('fmedit-motif')?.value||'').trim();
  const err=document.getElementById('fmedit-err');
  if(!motif){err.style.display='block';err.textContent='Le motif de modification est obligatoire.';return;}
  const newTheme=(document.getElementById('fmedit-theme')?.value||'').trim();
  if(!newTheme){err.style.display='block';err.textContent='Le thème est obligatoire.';return;}
  const newHd=document.getElementById('fmedit-hd')?.value;
  const newHf=document.getElementById('fmedit-hf')?.value;
  const newDuree=dureeHHMM(newHd,newHf)||'';
  const newPart=Array.from(document.querySelectorAll('#fmedit-participants input[type=checkbox]:checked')).map(cb=>cb.value);
  const newForm=Array.from(document.querySelectorAll('#fmedit-formateurs input[type=checkbox]:checked')).map(cb=>cb.value);
  if(hhmmToMinutes(newHd)===null||hhmmToMinutes(newHf)===null||newHd===newHf){err.style.display='block';err.textContent='Renseignez des heures de début et de fin distinctes et valides.';return;}
  const unavailable=personnelUnavailableForPeriod(newPart.concat(newForm),a.date,a.date);
  if(unavailable){err.style.display='block';err.textContent=personnelScheduleName(unavailable.login)+' ne peut pas participer à cette formation durant son indisponibilité.';return;}
  const interventionConflict=findInterventionConflictForSchedule('FMPA',{date:a.date,hDebut:newHd,hFin:newHf,participants:newPart,formateurs:newForm});
  if(interventionConflict){err.style.display='block';err.textContent=personnelScheduleConflictMessage(interventionConflict,'Cette FMPA');return;}
  const champs=[];
  if(newTheme!==a.theme)champs.push('thème');
  if(newHd!==a.hDebut)champs.push('heure début');
  if(newHf!==a.hFin)champs.push('heure fin');
  if(JSON.stringify(newPart.slice().sort())!==JSON.stringify((a.participants||[]).slice().sort()))champs.push('stagiaires');
  if(JSON.stringify(newForm.slice().sort())!==JSON.stringify((a.formateurs||[]).slice().sort()))champs.push('formateurs');
  if(!a.historique)a.historique=[];
  const now=new Date();
  a.historique.push({date:now.toLocaleDateString('fr-FR')+' '+now.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}),auteur:CU?CU.l:'',auteurNom:CU?(CU.prenom+' '+CU.nom):'',champs:(champs.length?champs.join(', '):'(aucun champ modifié)')+' — '+motif});
  a.theme=newTheme;a.hDebut=newHd;a.hFin=newHf;a.duree=newDuree;a.participants=newPart;a.formateurs=newForm;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);cM();rFmpaList();showToast('FMPA modifiée \u2713','success'); // push immédiat
}

// ── Impression rapport FMPA ──
function fmpaImprimerRapport(id){
  const a=fmpaGetData().find(x=>x.id===id);
  if(!a){showToast('FMPA introuvable','warn');return;}
  const html=genRapportFmpaHTML(a);
  if(!a.impressions)a.impressions=[];
  const now=new Date();
  a.impressions.push({date:now.toLocaleDateString('fr-FR')+' '+now.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}),auteur:CU?CU.l:'',auteurNom:CU?(CU.prenom+' '+CU.nom):''});
  saveData();rFmpaList();
  openIframeModal(html,null);
}

function genRapportFmpaHTML(a){
  const JOURS_FR=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];
  const MOIS_FR=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const d=new Date(a.date+'T00:00:00');
  const dateLongue='Le '+JOURS_FR[d.getDay()]+' '+d.getDate()+' '+MOIS_FR[d.getMonth()]+' '+d.getFullYear();
  const numStr=a.numAnnuel?fmpaFmtAn(a):'\u2014';
  const B='1px solid #000';

  // Présents triés alphabétiquement
  const participants=[...(a.participants||[])].sort((la,lb)=>{const ua=USERS.find(x=>x.l===la),ub=USERS.find(x=>x.l===lb);return (ua?ua.nom:la).localeCompare(ub?ub.nom:lb,'fr');});
  const formateurs=[...(a.formateurs||[])].sort((la,lb)=>{const ua=USERS.find(x=>x.l===la),ub=USERS.find(x=>x.l===lb);return (ua?ua.nom:la).localeCompare(ub?ub.nom:lb,'fr');});
  const PW='90px';

  function buildPresHtml(label, list){
    let h='<div style="display:flex;line-height:1.6;"><span style="min-width:'+PW+';font-weight:bold;">'+label+'\u00a0:</span>';
    if(list.length>0){const u0=USERS.find(x=>x.l===list[0]);h+='<span>'+(u0?(u0.grade?u0.grade+' ':'')+u0.nom+' '+u0.prenom:list[0])+'</span>';}
    h+='</div>';
    for(let i=1;i<list.length;i++){const u=USERS.find(x=>x.l===list[i]);h+='<div style="display:flex;line-height:1.6;"><span style="min-width:'+PW+';flex-shrink:0;"></span><span>'+(u?(u.grade?u.grade+' ':'')+u.nom+' '+u.prenom:list[i])+'</span></div>';}
    return h;
  }
  const presHtml=buildPresHtml('Participants',participants);
  const formHtml=formateurs.length?buildPresHtml('Formateurs',formateurs):'';

  const rows=[];
  rows.push(['',dateLongue]);
  rows.push(['','Thème de la manœuvre\u00a0: <strong>'+a.theme+'</strong>']);
  if(a.hDebut)rows.push([a.hDebut,'Début']);
  if(a.hFin)rows.push([a.hFin,'Fin']);
  rows.push(['','\u00a0']);
  rows.push(['',presHtml]);
  if(formHtml)rows.push(['',formHtml]);
  const idxH=a.hDebut?2:-1;
  let rowsBefore=idxH>=0?idxH:rows.length;
  if(rowsBefore===0)rowsBefore=1;

  const numCell='<td rowspan="'+rowsBefore+'" style="width:28mm;border-left:'+B+';border-right:'+B+';text-align:center;vertical-align:top;padding:4px 3px;font-size:9pt;">FMPA<br>'+numStr+'</td>';

  let rowsHtml='';
  rows.forEach(function(rd,i){
    const gh=rd[0],tx=rd[1];
    const isLast=(i===rows.length-1);
    const bb=isLast?'border-bottom:'+B+';':'';
    const ghStyle='style="width:28mm;border-left:'+B+';border-right:'+B+';'+bb+'text-align:center;vertical-align:top;padding:1px 3px;font-size:12pt;font-weight:bold;line-height:1.6;"';
    const txStyle='style="border-right:'+B+';'+bb+'vertical-align:top;padding:1px 5px;font-size:12pt;line-height:1.6;"';
    if(i<rowsBefore){
      if(i===0)rowsHtml+='<tr>'+numCell+'<td '+txStyle+'>'+tx+'</td></tr>';
      else rowsHtml+='<tr><td '+txStyle+'>'+tx+'</td></tr>';
    }else{
      rowsHtml+='<tr><td '+ghStyle+'>'+(gh||'')+'</td><td '+txStyle+'>'+tx+'</td></tr>';
    }
  });

  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Rapport FMPA</title>'
    +'<style>@page{size:A4 portrait;margin:0;}*{box-sizing:border-box;margin:0;padding:0;}html{background:#666;}'
    +'body{font-family:Calibri,Arial,sans-serif;font-size:10pt;color:#000;margin:0;padding:15px 0;background:#666;}'
    +'.page{width:210mm;min-height:297mm;margin:0 auto 20px auto;padding:10mm;background:#fff;box-shadow:0 4px 20px rgba(0,0,0,.4);}'
    +'table{border-collapse:collapse;width:100%;}p{margin:0;}'
    +'.no-print{position:fixed;top:10px;right:10px;z-index:999;display:flex;gap:6px;background:rgba(255,255,255,.95);padding:6px;border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.3);}'
    +'.no-print button{padding:6px 12px;border:none;border-radius:5px;cursor:pointer;font-size:12px;}'
    +'@media print{.no-print{display:none;}html,body{background:none;padding:0;}.page{width:100%;min-height:auto;margin:0;padding:10mm;box-shadow:none;}}'
    +'</style></head><body>'
    +'<div class="no-print"><button onclick="window.print()" style="background:#C0392B;color:#fff;">🖨 Imprimer</button></div>'
    +'<div class="page">'
    +'<table style="border-top:'+B+';border-left:0;border-right:0;">'
    +'<tr><td colspan="2" style="border-left:'+B+';border-right:'+B+';border-bottom:'+B+';text-align:center;font-size:13pt;font-weight:bold;padding:4px;">Formation de Maintien et de Perfectionnement des Acquis</td></tr>'
    +'<tr><td style="width:28mm;border-left:'+B+';border-right:'+B+';border-bottom:'+B+';text-align:center;font-weight:bold;padding:3px;font-size:9.5pt;">GH</td>'
    +'<td style="border-right:'+B+';border-bottom:'+B+';text-align:center;font-weight:bold;padding:3px;font-size:9.5pt;">Texte</td></tr>'
    +rowsHtml
    +'</table></div></body></html>';
}

// ══════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════
