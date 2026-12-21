// Aide au piquet VTU : aperçu complet avant confirmation, sans écraser l'existant.
let _pqWeeklyDraft=[];
let _pqWeeklySnapshot=null;
let _pqWeeklyRepriseDraft=[];
function pqWeeklyVtuEngins(){
  return [...new Set(sortVehicleNames((ASTR_CONFIG.engins||[]).filter(function(e){return /^VTU\b/i.test(String(e));})))];
}
function pqWeeklyCanEdit(wk){
  return astrPiquetWeek>=0
    &&wk===weekKey(getMondayOfWeek(astrPiquetWeek))
    &&(isAdminModeActive()||(isRespEquipe()&&PIQUETS_VALIDATED[wk]!==true));
}
function openPiquetWeekly(wk){
  if(!pqWeeklyCanEdit(wk)){showToast('Cette semaine ne peut pas être modifiée.','warn');return;}
  const engin=pqWeeklyVtuEngins()[0];
  if(!engin){showToast('Aucun VTU configuré pour cette caserne.','warn');return;}
  addPiquet(wk,engin,JOURS_FULL[0]);
  suggestCreneaux(wk,engin);
}
function pqDraftClock(minutes){
  const m=((minutes%1440)+1440)%1440;
  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
}
function pqWeeklyRange(slot){
  const day=JOURS_FULL.indexOf(slot.jour);
  const start=astrScheduleForWeek(slot.wk).weekStartHour*60;
  return piquetToAbsRangeIdx(day+(timeToMin(slot.debut)<start?1:0),slot.debut,slot.fin);
}
function pqWeeklyOverlaps(a,b){
  const ar=pqWeeklyRange(a),br=pqWeeklyRange(b);
  return ar[0]<br[1]&&br[0]<ar[1];
}
function pqWeeklyMemberRange(slot,role,login){
  const chief=role==='chief';
  const partialLogin=chief?slot.partialChief:slot.partialDriver;
  const from=login===partialLogin
    ?(chief?slot.partialChiefHDebut:slot.partialDriverHDebut)||slot.debut:slot.debut;
  const to=login===partialLogin
    ?(chief?slot.partialChiefHFin:slot.partialDriverHFin)||slot.fin:slot.fin;
  return pqWeeklyRange({wk:slot.wk,jour:slot.jour,debut:from,fin:to});
}
function pqWeeklyRangesOverlap(a,b){return a[0]<b[1]&&b[0]<a[1];}
function pqDraftPlan(wk,engin,options={}){
  const engins=Array.isArray(engin)?engin:[engin];
  const existingForPlan=options.ignoreExisting?[]:(PIQUETS[wk]||[]);
  const gran=ASTR_CONFIG.granularity||60;
  const start=astrScheduleForWeek(wk).weekStartHour*60;
  const slots=getSlotsPerDay(gran);
  const periods=astrPeriodsForWeek(wk);
  const groups=planningEquipeGroups(wk);
  const tiers=new Map(groups.map(function(g,i){return [g.eq.id,i];}));
  const load=new Map();
  USERS.forEach(function(u){
    const existing=existingForPlan.filter(function(p){
      return (p.membres||[]).some(function(m){return m.login===u.l;})
        ||[p.chefAgres,p.conducteur,p.chefEquipe,p.stagiaire].includes(u.l);
    });
    const minutes=existing.reduce(function(total,p){
      const member=(p.membres||[]).find(function(m){return m.login===u.l;});
      const begin=member?.hDebut||p.debut,end=member?.hFin||p.fin;
      if(!begin||!end)return total;
      const from=timeToMin(begin),to=timeToMin(end);
      return total+(to<=from?to+1440-from:to-from);
    },0);
    load.set(u.l,{
      minutes,
      nights:existing.filter(function(p){const h=timeToMin(p.debut||'08:00');return h>=1320||h<480;}).length
    });
  });
  function tier(u){
    const eq=getEquipeOfUser(u.l,wk);
    return eq&&tiers.has(eq.id)?tiers.get(eq.id):groups.length;
  }
  function pick(list,night,driver,strictTeamPriority,remaining,previous,reserved){
    return list.slice().sort(function(a,b){
      const al=load.get(a.l),bl=load.get(b.l);
      const scoreA=al.minutes+tier(a)*720+(night?al.nights*240:0);
      const scoreB=bl.minutes+tier(b)*720+(night?bl.nights*240:0);
      return (strictTeamPriority?tier(a)-tier(b):0)
        ||(previous?Number(b.l===previous)-Number(a.l===previous):0)
        ||Number(reserved?.has(a.l))-Number(reserved?.has(b.l))
        ||(remaining?.get(b.l)??0)-(remaining?.get(a.l)??0)
        ||scoreA-scoreB
        ||(driver?Number(isChefAgresByGrade(a))-Number(isChefAgresByGrade(b)):0)
        ||tier(a)-tier(b)
        ||String(a.l).localeCompare(String(b.l),'fr');
    })[0]||null;
  }
  function coverage(targetEngin,di,debut,fin){
    const effective=di+(timeToMin(debut)<start?1:0);
    const proposed=piquetToAbsRangeIdx(effective,debut,fin);
    const complete=[];
    let overlaps=false;
    existingForPlan.forEach(function(p){
      if(p.engin!==targetEngin||!p.debut||!p.fin)return;
      const pdi=JOURS_FULL.indexOf(p.jour);
      if(pdi<0)return;
      const effectiveExisting=pdi+(timeToMin(p.debut)<start?1:0);
      const range=piquetToAbsRangeIdx(effectiveExisting,p.debut,p.fin);
      if(proposed[0]>=range[1]||range[0]>=proposed[1])return;
      overlaps=true;
      if(p.chefAgres&&p.conducteur&&p.chefAgres!==p.conducteur){
        const memberRange=function(login){
          const member=(p.membres||[]).find(function(m){return m.login===login;});
          const begin=member?.hDebut||p.debut,end=member?.hFin||p.fin;
          return piquetToAbsRangeIdx(pdi+(timeToMin(begin)<start?1:0),begin,end);
        };
        const chiefRange=memberRange(p.chefAgres),driverRange=memberRange(p.conducteur);
        const from=Math.max(proposed[0],range[0],chiefRange[0],driverRange[0]);
        const to=Math.min(proposed[1],range[1],chiefRange[1],driverRange[1]);
        if(from<to)complete.push([from,to]);
      }
    });
    if(!overlaps)return '';
    complete.sort(function(a,b){return a[0]-b[0];});
    let until=proposed[0];
    complete.forEach(function(range){if(range[0]<=until)until=Math.max(until,range[1]);});
    return until>=proposed[1]?'existing':'existing-partial';
  }
  const draft=[];
  JOURS_FULL.forEach(function(jour,di){
    // La continuité vaut pour toute la journée, y compris entre deux périodes.
    // Le lendemain, le cumul hebdomadaire reprend la main pour répartir la charge.
    const previousCrew=new Map();
    periods.forEach(function(period){
      const slices=[];
      for(let from=period.from;from<period.to;from+=gran){
        const to=Math.min(from+gran,period.to);
        slices.push({from,to,debut:pqDraftClock(from),fin:pqDraftClock(to)});
      }
      const availableByUser=new Map();
      USERS.forEach(function(u){
        const dispo=DISPOS[wk]?.[u.l];
        availableByUser.set(u.l,slices.map(function(slice){
          const clock=slice.from%1440;
          const slot=Math.floor(((clock-start+1440)%1440)/gran);
          return !!dispo&&slot<slots&&dispo[di+'_'+slot]===true
            &&personnelDispoSlotAllowed(wk,u.l,di,slot,gran)
            &&(options.ignoreExisting||!hasConflitPiquet(wk,u.l,jour,slice.debut,slice.fin,-1));
        }));
      });
      const lastSegment=new Map();
      slices.forEach(function(slice,sliceIndex){
        const remaining=new Map(USERS.map(function(u){
          const availability=availableByUser.get(u.l);
          let length=0;
          while(sliceIndex+length<availability.length&&availability[sliceIndex+length])length++;
          return [u.l,length];
        }));
        const slotDrafts=engins.map(function(targetEngin){
          const s={wk,engin:targetEngin,jour,label:period.label,
            debut:slice.debut,fin:slice.fin,chief:'',driver:'',
            eligible:[],chiefEligible:[],state:'empty'};
          const existing=coverage(targetEngin,di,slice.debut,slice.fin);
          if(existing){s.state=existing;return s;}
          const available=USERS.filter(function(u){return availableByUser.get(u.l)[sliceIndex];});
          s.eligible=available.slice().sort(function(a,b){return tier(a)-tier(b)||String(a.l).localeCompare(String(b.l),'fr');}).map(function(u){return u.l;});
          s.chiefEligible=available.filter(isChefAgresByGrade).map(function(u){return u.l;});
          return s;
        });
        const night=period.label==='Nuit',allocated=new Set();
        function assign(s,role,agents){
          const previous=previousCrew.get(s.engin)?.[role]||'';
          const reserved=new Set(Array.from(previousCrew.entries())
            .filter(function(entry){return entry[0]!==s.engin;})
            .flatMap(function(entry){return [entry[1].chief,entry[1].driver];}).filter(Boolean));
          const u=pick(agents.filter(function(agent){return !allocated.has(agent.l);}),
            night,role==='driver',true,remaining,previous,reserved);
          if(!u)return;
          s[role]=u.l;allocated.add(u.l);
          const burden=load.get(u.l);
          burden.minutes+=slice.to-slice.from;
          if(night)burden.nights++;
        }
        // Un second départ incomplet ne doit pas priver le premier de son conducteur.
        // Garder toutefois les chefs nécessaires aux départs suivants quand des
        // conducteurs non chefs sont disponibles sur cette même tranche.
        const pending=slotDrafts.filter(function(s){return !s.state.startsWith('existing');});
        pending.forEach(function(s,index){
          assign(s,'chief',USERS.filter(function(u){return s.chiefEligible.includes(u.l);}));
          let drivers=USERS.filter(function(u){return s.eligible.includes(u.l)&&!allocated.has(u.l);});
          const later=pending.slice(index+1);
          const remainingChiefs=USERS.filter(function(u){return !allocated.has(u.l)
            &&later.some(function(other){return other.chiefEligible.includes(u.l);});}).length;
          if(later.length&&remainingChiefs<=later.length){
            const nonChiefs=drivers.filter(function(u){return !isChefAgresByGrade(u);});
            if(nonChiefs.length)drivers=nonChiefs;
          }
          assign(s,'driver',drivers);
          s.state=s.chief&&s.driver?'ready':s.chief||s.driver?'partial':'empty';
        });
        slotDrafts.forEach(function(s){
          const last=lastSegment.get(s.engin);
          const adjacent=last&&last.label===s.label&&last.fin===s.debut
            &&!last.state.startsWith('existing')&&!s.state.startsWith('existing');
          const continuousChief=adjacent&&last.chief&&last.chief===s.chief&&!last.chiefHFin;
          const continuousDriver=adjacent&&last.driver&&last.driver===s.driver&&!last.driverHFin;
          const chiefChanges=adjacent&&last.chief!==s.chief&&(!last.chief||!s.chief);
          const driverChanges=adjacent&&last.driver!==s.driver&&(!last.driver||!s.driver);
          if((continuousChief&&driverChanges&&!chiefChanges)
            ||(continuousDriver&&chiefChanges&&!driverChanges)){
            // Garder un seul piquet pour la période, avec les horaires réels de
            // chaque membre. Les heures sans binôme restent visibles dans l'aperçu.
            if(chiefChanges){
              if(!last.chief){last.chief=s.chief;last.chiefHDebut=s.debut;}
              else last.chiefHFin=last.chiefHFin||s.debut;
              last.partialChief=last.chief;
              last.partialChiefHDebut=last.chiefHDebut||'';
              last.partialChiefHFin=last.chiefHFin||'';
            }
            if(driverChanges){
              if(!last.driver){last.driver=s.driver;last.driverHDebut=s.debut;}
              else last.driverHFin=last.driverHFin||s.debut;
              last.partialDriver=last.driver;
              last.partialDriverHDebut=last.driverHDebut||'';
              last.partialDriverHFin=last.driverHFin||'';
            }
            last.fin=s.fin;
            last.eligible=last.eligible.filter(function(login){return s.eligible.includes(login);});
            last.chiefEligible=last.chiefEligible.filter(function(login){return s.chiefEligible.includes(login);});
            if(last.partialDriver&&!last.eligible.includes(last.partialDriver))last.eligible.push(last.partialDriver);
            if(last.partialChief&&!last.chiefEligible.includes(last.partialChief))last.chiefEligible.push(last.partialChief);
            last.coverageGap=!!(last.chiefHDebut||last.chiefHFin||last.driverHDebut||last.driverHFin);
            last.state=last.chief&&last.driver?'ready':last.chief||last.driver?'partial':'empty';
          }else if(last&&last.fin===s.debut&&last.state===s.state
            &&last.chief===s.chief&&last.driver===s.driver
            &&!last.chiefHFin&&!last.driverHFin){
            last.fin=s.fin;
            last.eligible=last.eligible.filter(function(login){return s.eligible.includes(login);});
            last.chiefEligible=last.chiefEligible.filter(function(login){return s.chiefEligible.includes(login);});
            if(last.partialDriver&&!last.eligible.includes(last.partialDriver))last.eligible.push(last.partialDriver);
            if(last.partialChief&&!last.chiefEligible.includes(last.partialChief))last.chiefEligible.push(last.partialChief);
          }else{
            draft.push(s);lastSegment.set(s.engin,s);
          }
          previousCrew.set(s.engin,{chief:s.chief,driver:s.driver});
        });
      });
    });
  });
  return draft;
}
// Remplace l'ancienne suggestion limitée à huit créneaux.
function suggestCreneaux(wk,engin){
  const target=document.getElementById('pq-suggestions');
  if(!target)return;
  if(!/^VTU\b/i.test(String(engin||''))){
    target.innerHTML='<div style="padding:10px;background:#FEF3C7;border-radius:8px;">Cette aide hebdomadaire concerne le VTU. Préparez les autres engins manuellement.</div>';
    return;
  }
  const engins=pqWeeklyVtuEngins();
  if(!engins.length)return;
  _pqWeeklyDraft=pqDraftPlan(wk,engins);
  _pqWeeklyRepriseDraft=(PIQUETS[wk]||[]).length
    ?pqDraftPlan(wk,engins,{ignoreExisting:true}):[];
  _pqWeeklySnapshot={wk,engins,caserneId:CURRENT_CASERNE_ID,
    granularity:ASTR_CONFIG.granularity||60,schedule:JSON.stringify(astrScheduleForWeek(wk)),
    piquets:JSON.stringify(PIQUETS[wk]||[]),rotation:JSON.stringify(PLANNING_ROTATIONS[wk]||null)};
  pqWeeklyRenderDraft();
}
function pqWeeklySetChoice(index,role,login){
  const slot=_pqWeeklyDraft[index];
  if(!slot||!['ready','partial','empty'].includes(slot.state)||!['chief','driver'].includes(role))return;
  const permitted=role==='chief'?slot.chiefEligible:slot.eligible;
  if(login&&!permitted.includes(login))return;
  if(login&&_pqWeeklyDraft.some(function(other){
    if(other===slot)return false;
    const proposed=pqWeeklyMemberRange(slot,role,login);
    return ['chief','driver'].some(function(otherRole){
      return other[otherRole]===login&&pqWeeklyRangesOverlap(proposed,
        pqWeeklyMemberRange(other,otherRole,login));
    });
  })){
    showToast('Cet agent est déjà proposé sur un autre départ VTU au même horaire.','warn');
    pqWeeklyRenderDraft();return;
  }
  slot[role]=login;
  if(login&&slot.chief&&slot.chief===slot.driver)slot[role==='chief'?'driver':'chief']='';
  slot.chiefHDebut=slot.chief&&slot.chief===slot.partialChief?slot.partialChiefHDebut||'':'';
  slot.chiefHFin=slot.chief&&slot.chief===slot.partialChief?slot.partialChiefHFin||'':'';
  slot.driverHDebut=slot.driver&&slot.driver===slot.partialDriver?slot.partialDriverHDebut||'':'';
  slot.driverHFin=slot.driver&&slot.driver===slot.partialDriver?slot.partialDriverHFin||'':'';
  slot.coverageGap=!!(slot.chiefHDebut||slot.chiefHFin||slot.driverHDebut||slot.driverHFin);
  slot.state=slot.chief&&slot.driver?'ready':slot.chief||slot.driver?'partial':'empty';
  pqWeeklyRenderDraft();
}
function pqWeeklyRenderDraft(){
  const target=document.getElementById('pq-suggestions');
  if(!target)return;
  const scrollTop=target.querySelector('.pq-weekly-list')?.scrollTop||0;
  const ready=_pqWeeklyDraft.filter(function(s){return s.state==='ready';}).length;
  const partialCount=_pqWeeklyDraft.filter(function(s){return s.state==='partial';}).length;
  const existing=_pqWeeklyDraft.filter(function(s){return s.state==='existing';}).length;
  const blocked=_pqWeeklyDraft.length-ready-partialCount-existing;
  const validShape=_pqWeeklyDraft.length>0&&!!_pqWeeklySnapshot?.engins.length;
  const toSave=ready+partialCount;
  const leftAside=_pqWeeklyDraft.filter(function(s){return s.state==='empty'||s.state==='existing-partial';});
  const leftAsideLabels=leftAside.slice(0,8).map(function(s){
    return escHtml(s.jour+' '+s.label+' · '+piquetDepartureLabel(s.engin));
  }).join(' ; ')+(leftAside.length>8?' ; … +'+(leftAside.length-8):'');
  let html='<div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;margin-bottom:8px;">'
    +'<div style="font-weight:700;font-size:13px;">Proposition sur toute la semaine — '+(_pqWeeklySnapshot?.engins.length||0)+' départ(s) VTU, 2 agents par créneau</div>'
    +'<div style="font-size:11px;color:#475569;margin:4px 0 8px;">Chef d’agrès et conducteur distincts. Équipe principale prioritaire, puis secondaire, autres équipes et sans équipe. '
    +'Binômes conservés tant qu’ils sont disponibles ; à priorité égale, les longues plages et la charge hebdomadaire départagent. '+existing+' créneaux déjà couverts ; '
    +ready+' binômes proposés ; '+partialCount+' piquets incomplets ; '+blocked+' créneaux sans proposition enregistrable. Aucun enregistrement automatique.</div>'
    +'<div class="pq-weekly-list" style="max-height:50vh;overflow-y:auto;">';
  JOURS_FULL.forEach(function(jour){
    html+='<div style="font-weight:700;font-size:12px;margin:8px 0 4px;">'+escHtml(jour)+'</div>';
    _pqWeeklyDraft.forEach(function(s,index){
      if(s.jour!==jour)return;
      const ready=s.state==='ready',partial=s.state==='partial',coverageGap=!!s.coverageGap;
      const bg=coverageGap||partial?'#FFF7ED':ready?'#F0FDF4':'#F1F5F9';
      const border=coverageGap||partial?'#FDBA74':ready?'#86EFAC':'#CBD5E1';
      const missing=[];
      if(s.chiefHDebut)missing.push(s.debut+'–'+s.chiefHDebut+' sans chef');
      if(s.chiefHFin)missing.push(s.chiefHFin+'–'+s.fin+' sans chef');
      if(s.driverHDebut)missing.push(s.debut+'–'+s.driverHDebut+' sans conducteur');
      if(s.driverHFin)missing.push(s.driverHFin+'–'+s.fin+' sans conducteur');
      const status=coverageGap?'Présence partielle · '+missing.join(' ; ')
        :ready?'Chef et conducteur proposés'
        :partial?'Incomplet — départ non garanti'
        :s.state==='existing'?'Piquet déjà présent'
        :s.state==='existing-partial'?'Piquet existant incomplet — départ non garanti'
        :s.eligible.length?'Aucun agent libre pour ce départ':'Aucun agent disponible';
      const name=function(login){
        const u=USERS.find(function(agent){return agent.l===login;});
        return login?escHtml(u?fullName(u):login):'À compléter';
      };
      const select=function(role){
        const candidates=role==='chief'?s.chiefEligible:s.eligible;
        const options='<option value="">À compléter</option>'+candidates.map(function(login){
          return '<option value="'+escHtml(login)+'"'+(s[role]===login?' selected':'')+'>'+name(login)+'</option>';
        }).join('');
        return '<label style="display:flex;align-items:center;gap:4px;min-width:0;">'
          +'<span style="white-space:nowrap;">'+(role==='chief'?'Chef':'Conducteur')+' :</span>'
          +'<select class="fi" style="min-width:0;flex:1;font-size:11px;padding:3px 5px;" '
          +'aria-label="'+(role==='chief'?'Chef d’agrès':'Conducteur')+' du '+escHtml(s.jour)+' '+escHtml(s.label)+'" '
          +'onchange="pqWeeklySetChoice('+index+',\''+role+'\',this.value)">'+options+'</select>'
          +((role==='chief'&&(s.chiefHDebut||s.chiefHFin))
            ?'<span>'+(s.chiefHDebut||s.debut)+'–'+(s.chiefHFin||s.fin)+'</span>'
            :role==='driver'&&(s.driverHDebut||s.driverHFin)
              ?'<span>'+(s.driverHDebut||s.debut)+'–'+(s.driverHFin||s.fin)+'</span>':'')+'</label>';
      };
      html+='<div style="background:'+bg+';border:1px solid '+border+';border-radius:7px;padding:6px;margin:4px 0;font-size:11px;">'
        +'<div style="font-weight:700;">'+escHtml(piquetDepartureLabel(s.engin))+' · '+escHtml(s.label)+' · '+s.debut+'–'+s.fin+' · '+status+'</div>';
      if(['ready','partial','empty'].includes(s.state)){
        html+='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:5px;margin-top:5px;">'
          +select('chief')+select('driver')+'</div>'
          +'<button type="button" class="btn sm" style="margin-top:5px;" onclick="applySuggestion('+index+')">Préremplir ce créneau</button>';
      }
      html+='</div>';
    });
  });
  html+='</div>'
    +(validShape&&toSave?'<button type="button" class="btn pr sm" style="margin-top:9px;" onclick="pqWeeklySaveWeek()">Enregistrer en groupe les '+toSave+' créneaux proposés'+(partialCount?' ('+partialCount+' incomplets)':'')+'</button>'
      :validShape&&blocked===0?'<div style="margin-top:8px;color:#166534;font-size:11px;font-weight:600;">La semaine est déjà couverte par les piquets existants.</div>'
      :validShape?'<div style="margin-top:8px;color:#9A3412;font-size:11px;font-weight:600;">Aucun nouveau créneau enregistrable pour le moment.</div>'
      :'<div style="margin-top:8px;color:#9A3412;font-size:11px;font-weight:600;">Proposition incomplète : relancez la préparation.</div>')
    +(validShape&&blocked?'<div style="margin-top:8px;color:#9A3412;font-size:11px;">'
      +blocked+' créneau(x) laissé(s) de côté (sans agent ou piquet existant partiel) : '+leftAsideLabels+'. '
      +'Ils ne seront pas modifiés et la semaine ne sera pas validée automatiquement.</div>':'')
    +'</div>';
  const existingPiquets=PIQUETS[_pqWeeklySnapshot?.wk]||[];
  const replacements=_pqWeeklyRepriseDraft.filter(function(s){
    if(!s.chief&&!s.driver)return false;
    return existingPiquets.some(function(p){
      return p.engin===s.engin&&pqWeeklyOverlaps(p,s)
        &&(p.chefAgres!==s.chief||p.conducteur!==s.driver);
    });
  });
  if(replacements.length){
    html+='<details style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:10px;margin-bottom:8px;font-size:11px;">'
      +'<summary style="cursor:pointer;font-weight:700;">Aperçu de reprise des piquets déjà enregistrés ('+replacements.length+' plages à examiner)</summary>'
      +'<p>Simulation en lecture seule : ces propositions supposent une nouvelle répartition de la semaine. '
      +'Les piquets actuels, leurs agents et leurs horaires restent inchangés. Aucun bouton ne les remplace automatiquement.</p>'
      +'<div style="max-height:220px;overflow-y:auto;">'
      +replacements.map(function(s){
        const person=function(login){
          const user=USERS.find(function(u){return u.l===login;});
          return login?(user?fullName(user):login):'—';
        };
        const overlaps=existingPiquets.filter(function(p){return p.engin===s.engin&&pqWeeklyOverlaps(p,s);});
        const old=overlaps.map(function(p){return [person(p.chefAgres),person(p.conducteur)].join(' / ');}).join(' ; ');
        return '<div style="border-top:1px solid #BFDBFE;padding:4px 0;">'
          +escHtml(s.jour+' '+s.label+' '+s.debut+'–'+s.fin+' · '+s.engin)
          +' : '+escHtml(old)+' → '+escHtml(person(s.chief)+' / '+person(s.driver))
          +(s.state!=='ready'?' · équipage incomplet':'')+'</div>';
      }).join('')+'</div></details>';
  }
  target.innerHTML=html;
  const list=target.querySelector('.pq-weekly-list');
  if(list)list.scrollTop=scrollTop;
}
function pqWeeklyWrites(){
  const snapshot=_pqWeeklySnapshot;
  if(!snapshot||!pqWeeklyCanEdit(snapshot.wk)
    ||!snapshot.engins.length||!_pqWeeklyDraft.length)
    return {error:'Cette proposition n’est plus disponible. Rouvrez la préparation de semaine.'};
  if(CURRENT_CASERNE_ID!==snapshot.caserneId
    ||JSON.stringify(pqWeeklyVtuEngins())!==JSON.stringify(snapshot.engins)
    ||(ASTR_CONFIG.granularity||60)!==snapshot.granularity
    ||JSON.stringify(astrScheduleForWeek(snapshot.wk))!==snapshot.schedule
    ||JSON.stringify(PLANNING_ROTATIONS[snapshot.wk]||null)!==snapshot.rotation)
    return {error:'La caserne ou les équipes ont changé. Relancez la proposition.'};
  if(JSON.stringify(PIQUETS[snapshot.wk]||[])!==snapshot.piquets)
    return {error:'Les piquets ont changé. Relancez la proposition avant d’enregistrer.'};
  const current=pqDraftPlan(snapshot.wk,snapshot.engins);
  if(current.length!==_pqWeeklyDraft.length)
    return {error:'Les créneaux ont changé. Relancez la proposition.'};
  const entries=[],skipped=[],usedByAgent=new Map();
  for(let i=0;i<_pqWeeklyDraft.length;i++){
    const selected=_pqWeeklyDraft[i],fresh=current[i];
    if(!fresh||selected.engin!==fresh.engin||selected.jour!==fresh.jour
      ||selected.label!==fresh.label||selected.debut!==fresh.debut||selected.fin!==fresh.fin)
      return {error:'Les créneaux ont changé. Relancez la proposition.'};
    if(selected.state==='existing'){
      if(fresh.state!=='existing')return {error:'Un piquet existant a changé. Relancez la proposition.'};
      continue;
    }
    if(selected.state==='existing-partial'){
      if(fresh.state!=='existing-partial')
        return {error:'Un piquet existant a changé. Relancez la proposition.'};
      skipped.push({engin:selected.engin,jour:selected.jour,label:selected.label,reason:'existing-partial'});
      continue;
    }
    if(selected.state==='empty'&&!selected.chief&&!selected.driver){
      if(fresh.state==='existing'||fresh.state==='existing-partial')
        return {error:'Un piquet existant a changé. Relancez la proposition.'};
      skipped.push({engin:selected.engin,jour:selected.jour,label:selected.label,reason:'empty'});
      continue;
    }
    if(!['ready','partial'].includes(selected.state)||fresh.state==='existing'||fresh.state==='existing-partial'
      ||(!selected.chief&&!selected.driver)
      ||(selected.chief&&!fresh.chiefEligible.includes(selected.chief))
      ||(selected.driver&&!fresh.eligible.includes(selected.driver))
      ||(selected.chief&&selected.chief===selected.driver))
      return {error:'La semaine comporte un créneau non enregistrable. Aucun piquet ajouté.'};
    const chiefStart=selected.chief===fresh.partialChief?fresh.partialChiefHDebut||selected.debut:selected.debut;
    const chiefEnd=selected.chief===fresh.partialChief?fresh.partialChiefHFin||selected.fin:selected.fin;
    const driverStart=selected.driver===fresh.partialDriver?fresh.partialDriverHDebut||selected.debut:selected.debut;
    const driverEnd=selected.driver===fresh.partialDriver?fresh.partialDriverHFin||selected.fin:selected.fin;
    if((selected.chiefHDebut||selected.debut)!==chiefStart
      ||(selected.chiefHFin||selected.fin)!==chiefEnd
      ||(selected.driverHDebut||selected.debut)!==driverStart
      ||(selected.driverHFin||selected.fin)!==driverEnd)
      return {error:'Les horaires individuels ont changé. Relancez la proposition.'};
    for(const [role,login] of [['chief',selected.chief],['driver',selected.driver]]){
      if(!login)continue;
      const range=pqWeeklyMemberRange(fresh,role,login);
      const prior=usedByAgent.get(login)||[];
      const conflict=prior.find(function(other){return pqWeeklyRangesOverlap(other.range,range);});
      if(conflict){
        const person=USERS.find(function(u){return u.l===login;});
        return {error:'Un agent figure sur deux départs VTU simultanés : '
          +(person?fullName(person):login)+' ('+conflict.jour+' '+conflict.engin+' '+pqDraftClock(conflict.range[0])+'–'+pqDraftClock(conflict.range[1])
          +' et '+selected.jour+' '+selected.engin+' '+pqDraftClock(range[0])+'–'+pqDraftClock(range[1])+'). Aucun piquet ajouté.'};
      }
      prior.push({range:range,engin:selected.engin,jour:selected.jour});usedByAgent.set(login,prior);
    }
    const uncovered=[];
    if(selected.chief&&chiefStart!==selected.debut)uncovered.push(selected.debut+'–'+chiefStart+' sans chef');
    if(selected.chief&&chiefEnd!==selected.fin)uncovered.push(chiefEnd+'–'+selected.fin+' sans chef');
    if(selected.driver&&driverStart!==selected.debut)uncovered.push(selected.debut+'–'+driverStart+' sans conducteur');
    if(selected.driver&&driverEnd!==selected.fin)uncovered.push(driverEnd+'–'+selected.fin+' sans conducteur');
    entries.push({engin:selected.engin,jour:selected.jour,debut:selected.debut,fin:selected.fin,
      note:uncovered.length?'Présence partielle : '+uncovered.join(' ; '):'',
      membres:[
        selected.chief?{role:'Chef d’agrès',login:selected.chief,hDebut:chiefStart,hFin:chiefEnd}:null,
        selected.driver?{role:'Conducteur',login:selected.driver,hDebut:driverStart,hFin:driverEnd}:null
      ].filter(Boolean),chefAgres:selected.chief,conducteur:selected.driver,chefEquipe:'',stagiaire:''});
  }
  return {entries,skipped};
}
function pqWeeklySaveWeek(){
  const checked=pqWeeklyWrites();
  if(checked.error){showToast(checked.error,'warn');return;}
  if(!checked.entries.length){
    showToast(checked.skipped.length?'Aucun nouveau créneau enregistrable ; des créneaux restent à traiter.':'La semaine est déjà couverte.','warn');
    return;
  }
  const snapshot=_pqWeeklySnapshot;
  const entriesAtConfirmation=JSON.stringify(checked.entries);
  const skippedAtConfirmation=JSON.stringify(checked.skipped);
  const partial=checked.entries.filter(function(p){return !p.chefAgres||!p.conducteur;}).length;
  const uncovered=checked.entries.filter(function(p){return p.note.startsWith('Présence partielle : ');}).length;
  confirmModal('Ajouter '+checked.entries.length+' créneaux VTU ? '
    +(partial?partial+' resteront incomplets et empêcheront la validation de la semaine. ':'')
    +(uncovered?uncovered+' auront une présence partielle : vérifiez les heures sans binôme avant validation. ':'')
    +(checked.skipped.length?checked.skipped.length+' autres créneaux seront laissés de côté et resteront à traiter. ':'')
    +'Les piquets existants ne seront pas modifiés. Vérifiez ensuite « Sync OK ».',function(){
    const fresh=pqWeeklyWrites();
    if(fresh.error||_pqWeeklySnapshot!==snapshot
      ||JSON.stringify(fresh.entries)!==entriesAtConfirmation
      ||JSON.stringify(fresh.skipped)!==skippedAtConfirmation){
      showToast(fresh.error||'La proposition a changé. Relancez-la sans rien enregistrer.','warn');return;
    }
    const wk=_pqWeeklySnapshot.wk;
    if(!PIQUETS[wk])PIQUETS[wk]=[];
    fresh.entries.forEach(function(p){
      PIQUETS[wk].push(p);
      logPiquetChange(wk,'ajout',p,'Proposition hebdomadaire VTU');
    });
    saveData(true);
    cM();rAstrPiquets();
    showToast(fresh.entries.length+' créneaux enregistrés localement'
      +(fresh.skipped.length?' ; '+fresh.skipped.length+' laissés à traiter':'')
      +'. Attendez « Sync OK ».','success');
  });
}
function applySuggestion(index){
  const previous=_pqWeeklyDraft[index];
  if(!previous)return;
  if(!pqWeeklyCanEdit(previous.wk)||CURRENT_CASERNE_ID!==_pqWeeklySnapshot?.caserneId
    ||!pqWeeklyVtuEngins().includes(previous.engin)){
    showToast('Cette proposition n’est plus disponible. Relancez la préparation.','warn');return;
  }
  // Recontrôler les disponibilités et les piquets avant le préremplissage.
  const fresh=pqDraftPlan(previous.wk,_pqWeeklySnapshot.engins).find(function(s){
    return s.engin===previous.engin&&s.jour===previous.jour&&s.label===previous.label
      &&s.debut===previous.debut&&s.fin===previous.fin;
  });
  if(!fresh||(fresh.state!=='ready'&&fresh.state!=='partial')
    ||(previous.chief&&!fresh.chiefEligible.includes(previous.chief))
    ||(previous.driver&&!fresh.eligible.includes(previous.driver))){
    showToast('Ce créneau a changé. Relancez la proposition.','warn');return;
  }
  fresh.chief=previous.chief;fresh.driver=previous.driver;
  fresh.chiefHDebut=fresh.chief===fresh.partialChief?fresh.partialChiefHDebut||'':'';
  fresh.chiefHFin=fresh.chief===fresh.partialChief?fresh.partialChiefHFin||'':'';
  fresh.driverHDebut=fresh.driver===fresh.partialDriver?fresh.partialDriverHDebut||'':'';
  fresh.driverHFin=fresh.driver===fresh.partialDriver?fresh.partialDriverHFin||'':'';
  fresh.state=fresh.chief&&fresh.driver?'ready':'partial';
  // Le formulaire initial peut concerner le premier départ alors que ce
  // créneau appartient à un autre VTU : ouvrir celui du bon rang.
  addPiquet(previous.wk,previous.engin,previous.jour);
  const jour=document.getElementById('pq-jour');
  const debut=document.getElementById('pq-debut');
  const fin=document.getElementById('pq-fin');
  if(!jour||!debut||!fin)return;
  jour.value=fresh.jour;debut.value=fresh.debut;fin.value=fresh.fin;
  pqSyncTimes('debut',fresh.debut);pqSyncTimes('fin',fresh.fin);
  debut.dataset.prev=fresh.debut;fin.dataset.prev=fresh.fin;
  pqFinHint(fin);
  const sels=Array.from(document.querySelectorAll('.pq-agent-sel'));
  sels.forEach(function(sel){sel.value='';});
  pqRefreshDispos();
  [
    [_encodeRole('Chef d’agrès'),fresh.chief],
    [_encodeRole('Conducteur'),fresh.driver]
  ].forEach(function(entry){
    if(!entry[1])return;
    const sel=sels.find(function(candidate){return candidate.dataset.role===entry[0];});
    if(!sel)return;
    sel.value=entry[1];
    const lineId=String(sel.id||'').replace('pq-agent-','');
    const memberStart=document.getElementById('pq-hdebut-'+lineId);
    const memberEnd=document.getElementById('pq-hfin-'+lineId);
    const isChief=entry[0]===_encodeRole('Chef d’agrès');
    if(memberStart)memberStart.value=(isChief?fresh.chiefHDebut:fresh.driverHDebut)||fresh.debut;
    if(memberEnd)memberEnd.value=(isChief?fresh.chiefHFin:fresh.driverHFin)||fresh.fin;
  });
  pqRefreshDispos();
  const target=document.getElementById('pq-suggestions');
  if(target)target.innerHTML='<div style="padding:8px;background:#EFF6FF;border-radius:7px;font-size:12px;">'
    +'Créneau prérempli, non enregistré. Vérifiez les rôles et les heures avant « Valider ». '
    +(fresh.state==='partial'?'<strong>Incomplet : départ non garanti.</strong>':'')+'</div>';
}
