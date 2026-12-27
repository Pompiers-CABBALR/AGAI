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
  const existingForPlan=options.ignoreExisting?(PIQUETS[wk]||[]).filter(function(p){return !/^VTU\b/i.test(String(p.engin||''));}):(PIQUETS[wk]||[]);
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
  let carriedCrew=new Map();
  JOURS_FULL.forEach(function(jour,di){
    // La continuité vaut pour toute la journée, y compris entre deux périodes.
    // Au changement de jour, répartir la charge après les deux premières heures
    // d'un éventuel binôme commencé juste avant la relève.
    const firstMinute=di*1440+periods[0].from;
    const previousCrew=new Map(Array.from(carriedCrew).filter(function(entry){
      const old=entry[1];return old.until===firstMinute&&firstMinute-old.since<120;
    }));
    const daySlices=[];
    periods.forEach(function(period){
      for(let from=period.from;from<period.to;from+=gran){
        const to=Math.min(from+gran,period.to);
        daySlices.push({period,from,to,debut:pqDraftClock(from),fin:pqDraftClock(to)});
      }
    });
    const availableByUser=new Map();
    USERS.forEach(function(u){
        const dispo=DISPOS[wk]?.[u.l];
        const userGran=typeof dispoGranularityFor==='function'?dispoGranularityFor(u.l,wk):gran;
        availableByUser.set(u.l,daySlices.map(function(slice){
          if(!dispo||!Number.isInteger(userGran)||userGran<=0||1440%userGran)return false;
          for(let minute=slice.from;minute<slice.to;){
            const relative=(minute-start+1440)%1440,slot=Math.floor(relative/userGran);
            if(dispo[di+'_'+slot]!==true||!personnelDispoSlotAllowed(wk,u.l,di,slot,userGran))return false;
            minute+=Math.min(slice.to-minute,userGran-relative%userGran);
          }
          return options.ignoreExisting?!pqPlanningExistingConflict(wk,u.l,jour,slice.debut,slice.fin,existingForPlan)
            :!hasConflitPiquet(wk,u.l,jour,slice.debut,slice.fin,-1);
        }));
    });
    periods.forEach(function(period){
      const slices=daySlices.filter(function(slice){return slice.period===period;});
      const lastSegment=new Map();
      slices.forEach(function(slice){
        const sliceIndex=daySlices.indexOf(slice);
        const remaining=new Map(USERS.map(function(u){
          const availability=availableByUser.get(u.l);
          let minutes=0,until=slice.from;
          for(let index=sliceIndex;index<daySlices.length&&availability[index]&&daySlices[index].from===until;index++){
            minutes+=daySlices[index].to-daySlices[index].from;until=daySlices[index].to;
          }
          return [u.l,minutes];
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
        function put(s,role,u){
          s[role]=u.l;allocated.add(u.l);
          const burden=load.get(u.l);burden.minutes+=slice.to-slice.from;
          if(night)burden.nights++;
        }
        function assign(s,role,agents){
          const previous=previousCrew.get(s.engin)?.[role]||'';
          const reserved=new Set(Array.from(previousCrew.entries())
            .filter(function(entry){return entry[0]!==s.engin;})
            .flatMap(function(entry){return [entry[1].chief,entry[1].driver];}).filter(Boolean));
          const u=pick(agents.filter(function(agent){return !allocated.has(agent.l);}),
            night,role==='driver',true,remaining,previous,reserved);
          if(!u)return;
          put(s,role,u);
        }
        // Un second départ incomplet ne doit pas priver le premier de son conducteur.
        // Garder toutefois les chefs nécessaires aux départs suivants quand des
        // conducteurs non chefs sont disponibles sur cette même tranche.
        const pending=slotDrafts.filter(function(s){return !s.state.startsWith('existing');});
        const pool=USERS.filter(function(u){return availableByUser.get(u.l)[sliceIndex];});
        function capacity(list,departures){return Math.min(departures,Math.floor(list.length/2),list.filter(isChefAgresByGrade).length);}
        const held=new Set();
        pending.forEach(function(s){
          const old=previousCrew.get(s.engin);
          const minute=di*1440+slice.from;
          if(!old?.chief||!old.driver||old.until!==minute||minute-old.since>=120
            ||allocated.has(old.chief)||allocated.has(old.driver)||!s.chiefEligible.includes(old.chief)||!s.eligible.includes(old.driver))return;
          put(s,'chief',USERS.find(function(u){return u.l===old.chief;}));
          put(s,'driver',USERS.find(function(u){return u.l===old.driver;}));held.add(s);
        });
        const unheld=pending.filter(function(s){return !held.has(s);});
        unheld.forEach(function(s,index){
          const available=pool.filter(function(u){return !allocated.has(u.l);});
          const stablePool=available.filter(function(u){return remaining.get(u.l)>=120;});
          const stableTarget=capacity(stablePool,unheld.length-index);
          const instantTarget=capacity(available,unheld.length-index);
          const old=previousCrew.get(s.engin);
          const reserved=new Set(Array.from(previousCrew.entries()).filter(function(e){return e[0]!==s.engin;})
            .flatMap(function(e){return [e[1].chief,e[1].driver];}).filter(Boolean));
          const pairs=[];
          available.filter(isChefAgresByGrade).forEach(function(chief){available.forEach(function(driver){
            if(chief===driver)return;
            const stable=Math.min(remaining.get(chief.l),remaining.get(driver.l))>=120;
            if(stable&&1+capacity(stablePool.filter(function(u){return u!==chief&&u!==driver;}),unheld.length-index-1)<stableTarget)return;
            if(!stable&&!stableTarget&&1+capacity(available.filter(function(u){return u!==chief&&u!==driver;}),unheld.length-index-1)<instantTarget)return;
            pairs.push({chief,driver,stable,
              continuous:Number(chief.l===old?.chief)+Number(driver.l===old?.driver),
              reserved:Number(reserved.has(chief.l))+Number(reserved.has(driver.l)),
              duration:Math.min(remaining.get(chief.l),remaining.get(driver.l)),
              burden:load.get(chief.l).minutes+load.get(driver.l).minutes
                +(night?(load.get(chief.l).nights+load.get(driver.l).nights)*240:0)});
          });});
          pairs.sort(function(a,b){return Number(b.stable)-Number(a.stable)
            ||tier(a.chief)-tier(b.chief)||tier(a.driver)-tier(b.driver)
            ||b.continuous-a.continuous||a.reserved-b.reserved||b.duration-a.duration||a.burden-b.burden
            ||Number(isChefAgresByGrade(a.driver))-Number(isChefAgresByGrade(b.driver))
            ||String(a.chief.l).localeCompare(String(b.chief.l),'fr')||String(a.driver.l).localeCompare(String(b.driver.l),'fr');});
          if(pairs.length){put(s,'chief',pairs[0].chief);put(s,'driver',pairs[0].driver);return;}
          assign(s,'chief',USERS.filter(function(u){return s.chiefEligible.includes(u.l);}));
          let drivers=USERS.filter(function(u){return s.eligible.includes(u.l)&&!allocated.has(u.l);});
          const later=unheld.slice(index+1);
          const remainingChiefs=USERS.filter(function(u){return !allocated.has(u.l)
            &&later.some(function(other){return other.chiefEligible.includes(u.l);});}).length;
          if(later.length&&remainingChiefs<=later.length){
            const nonChiefs=drivers.filter(function(u){return !isChefAgresByGrade(u);});
            if(nonChiefs.length)drivers=nonChiefs;
          }
          assign(s,'driver',drivers);
        });
        slotDrafts.forEach(function(s){
          if(!s.state.startsWith('existing'))s.state=s.chief&&s.driver?'ready':s.chief||s.driver?'partial':'empty';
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
          const old=previousCrew.get(s.engin),minute=di*1440+slice.from;
          const continuous=old&&old.until===minute&&old.chief===s.chief&&old.driver===s.driver;
          previousCrew.set(s.engin,{chief:s.chief,driver:s.driver,since:continuous?old.since:minute,until:di*1440+slice.to});
        });
      });
    });
    carriedCrew=previousCrew;
  });
  pqWeeklyTagShortCrews(draft);
  return pqWeeklyLeaveShortCrews(draft,wk,options,existingForPlan);
}
function pqWeeklyTagShortCrews(draft){
  const chains=new Map();
  draft.forEach(function(s){
    s.shortCrew=false;s.crewDurationMinutes=0;
    if(!s.chief||!s.driver||s.state.startsWith('existing'))return;
    const chief=pqWeeklyRange({wk:s.wk,jour:s.jour,debut:s.chiefHDebut||s.debut,fin:s.chiefHFin||s.fin});
    const driver=pqWeeklyRange({wk:s.wk,jour:s.jour,debut:s.driverHDebut||s.debut,fin:s.driverHFin||s.fin});
    const from=Math.max(chief[0],driver[0]),to=Math.min(chief[1],driver[1]);
    if(from>=to)return;
    const key=s.engin+'|'+s.chief+'|'+s.driver;
    if(!chains.has(key))chains.set(key,[]);chains.get(key).push({s,from,to});
  });
  chains.forEach(function(entries){
    entries.sort(function(a,b){return a.from-b.from;});
    let group=[],from=0,to=0;
    function finish(){group.forEach(function(e){e.s.crewDurationMinutes=to-from;e.s.shortCrew=to-from<120;});}
    entries.forEach(function(e){if(!group.length||e.from>to){finish();group=[e];from=e.from;to=e.to;}else{group.push(e);to=Math.max(to,e.to);}});finish();
  });
}
function pqWeeklyLeaveShortCrews(draft,wk,options,existingForPlan){
  const result=draft.flatMap(function(s){
    if(!s.shortCrew)return [s];
    const global=pqWeeklyRange(s);
    const chief=pqWeeklyRange({wk,jour:s.jour,debut:s.chiefHDebut||s.debut,fin:s.chiefHFin||s.fin});
    const driver=pqWeeklyRange({wk,jour:s.jour,debut:s.driverHDebut||s.debut,fin:s.driverHFin||s.fin});
    const joint=[Math.max(chief[0],driver[0]),Math.min(chief[1],driver[1])];
    const points=[...new Set([global[0],global[1],chief[0],chief[1],driver[0],driver[1]])]
      .filter(function(at){return at>=global[0]&&at<=global[1];}).sort(function(a,b){return a-b;});
    return points.slice(0,-1).map(function(from,index){
      const to=points[index+1],short=from<joint[1]&&to>joint[0];
      const part=Object.assign({},s,{debut:pqDraftClock(from),fin:pqDraftClock(to),
        chief:!short&&from>=chief[0]&&to<=chief[1]?s.chief:'',
        driver:!short&&from>=driver[0]&&to<=driver[1]?s.driver:'',coverageGap:false,
        minimumDurationUnfilled:short,omittedCrewMinutes:short?s.crewDurationMinutes:0});
      for(const key of ['chiefHDebut','chiefHFin','driverHDebut','driverHFin','partialChief','partialDriver',
        'partialChiefHDebut','partialChiefHFin','partialDriverHDebut','partialDriverHFin'])delete part[key];
      part.state=part.chief&&part.driver?'ready':part.chief||part.driver?'partial':'empty';
      part.eligible=USERS.filter(function(u){return pqPlanningMemberAllowed(wk,part,{login:u.l})
        &&(options.ignoreExisting?!pqPlanningExistingConflict(wk,u.l,part.jour,part.debut,part.fin,existingForPlan)
          :!hasConflitPiquet(wk,u.l,part.jour,part.debut,part.fin,-1));}).map(function(u){return u.l;});
      part.chiefEligible=USERS.filter(function(u){return part.eligible.includes(u.l)&&isChefAgresByGrade(u);}).map(function(u){return u.l;});
      return part;
    });
  });
  pqWeeklyTagShortCrews(result);
  return result;
}
// Remplace l'ancienne suggestion limitée à huit créneaux.
function suggestCreneaux(wk,engin,options){
  if(typeof PERSONNEL_ONLINE_GATE!=='undefined'&&PERSONNEL_ONLINE_GATE)
    return pqPlanningPrepare(wk,engin,options||{});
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
  slot.minimumDurationUnfilled=false;
  pqWeeklyTagShortCrews(_pqWeeklyDraft);
  pqWeeklyRenderDraft();
}
function pqWeeklyRenderDraft(){
  if(_pqWeeklySnapshot?.authoritative&&!_pqPlanningInside)
    return pqPlanningWith(_pqWeeklySnapshot.authoritative,pqWeeklyRenderDraft);
  const target=document.getElementById('pq-suggestions');
  if(!target)return;
  const scrollTop=target.querySelector('.pq-weekly-list')?.scrollTop||0;
  const ready=_pqWeeklyDraft.filter(function(s){return s.state==='ready';}).length;
  const partialCount=_pqWeeklyDraft.filter(function(s){return s.state==='partial';}).length;
  const completeCount=_pqWeeklyDraft.filter(function(s){return s.state==='ready'&&!s.coverageGap;}).length;
  const incompleteCount=_pqWeeklyDraft.filter(function(s){return s.state==='partial'||s.coverageGap;}).length;
  const existing=_pqWeeklyDraft.filter(function(s){return s.state==='existing';}).length;
  const blocked=_pqWeeklyDraft.length-ready-partialCount-existing;
  const validShape=_pqWeeklyDraft.length>0&&!!_pqWeeklySnapshot?.engins.length;
  const toSave=ready+partialCount;
  const reviewOnly=_pqWeeklySnapshot?.reviewOnly===true;
  const leftAside=_pqWeeklyDraft.filter(function(s){return s.state==='empty'||s.state==='existing-partial';});
  const leftAsideLabels=leftAside.slice(0,8).map(function(s){
    return escHtml(s.jour+' '+s.label+' · '+piquetDepartureLabel(s.engin));
  }).join(' ; ')+(leftAside.length>8?' ; … +'+(leftAside.length-8):'');
  let html='<div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:10px;margin-bottom:8px;">'
    +'<div style="font-weight:700;font-size:13px;">'+(reviewOnly?'Nouvelle proposition — feuille actuelle conservée':'Proposition sur toute la semaine')+' — '+(_pqWeeklySnapshot?.engins.length||0)+' départ(s) VTU</div>'
    +(_pqWeeklySnapshot?.authoritative?'<p style="font-size:11px;color:#1D4ED8;">Données relues sur le serveur · journée à partir de '+String(_pqWeeklySnapshot.authoritative.rule.weekStartHour).padStart(2,'0')+' h · aperçu du '+escHtml(new Date(_pqWeeklySnapshot.authoritative.loadedAt).toLocaleString('fr-FR'))+'.</p>':'')
    +(reviewOnly?'<p style="font-size:12px;color:#9A3412;font-weight:600;">Aperçu en lecture seule. La feuille enregistrée et ses validations restent conservées.</p>':'')
    +(_pqWeeklySnapshot?.issues?.length?'<p style="font-size:11px;color:#991B1B;">'+_pqWeeklySnapshot.issues.length+' piquet(s) actuel(s) à vérifier. Cet aperçu ne les remplace pas.</p>':'')
    +'<div style="font-size:11px;color:#475569;margin:4px 0 8px;">Chef d’agrès et conducteur distincts. '
    +'Les binômes proposés automatiquement tiennent au moins 2 h, et plus longtemps si possible. Priorité à l’astreinte forte, puis faible et aux renforts parmi ces binômes. '
    +'Un binôme commencé reste en place 2 h tant que ses membres sont disponibles. Les plages où le même binôme ne tient pas 2 h restent à compléter. '+existing+' créneaux déjà couverts ; '
    +completeCount+' piquets avec binôme complet ; '+incompleteCount+' piquets incomplets (rôle ou plage horaire) ; '+blocked+' créneaux sans proposition enregistrable. Aucun enregistrement automatique.</div>'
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
        :s.minimumDurationUnfilled?'À compléter — binôme de moins de 2 h écarté'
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
      if(s.shortCrew)html+='<p style="margin:5px 0;color:#9A3412;font-weight:600;">Créneau court : même binôme pendant '+s.crewDurationMinutes+' min (moins de 2 h). Vérifiez le relais.</p>';
      if(s.minimumDurationUnfilled)html+='<p style="margin:5px 0;color:#9A3412;">Plage laissée à compléter : binôme disponible '+s.omittedCrewMinutes+' min seulement. Aucune affectation automatique.</p>';
      if(!reviewOnly&&['ready','partial','empty'].includes(s.state)){
        html+='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:5px;margin-top:5px;">'
          +select('chief')+select('driver')+'</div>'
          +'<button type="button" class="btn sm" style="margin-top:5px;" onclick="applySuggestion('+index+')">Préremplir ce créneau</button>';
      }else if(reviewOnly){html+='<div style="margin-top:5px;">Chef : '+name(s.chief)+(s.chief?' · '+(s.chiefHDebut||s.debut)+'–'+(s.chiefHFin||s.fin):'')+'<br>Conducteur : '+name(s.driver)+(s.driver?' · '+(s.driverHDebut||s.debut)+'–'+(s.driverHFin||s.fin):'')+'</div>';}
      html+='</div>';
    });
  });
  html+='</div>'
    +(reviewOnly?'<div style="margin-top:8px;font-size:12px;font-weight:600;">Aucun enregistrement ni remplacement automatique.</div>':validShape&&toSave?'<button type="button" class="btn pr sm" style="margin-top:9px;" onclick="pqWeeklySaveWeek()">Enregistrer en groupe les '+toSave+' créneaux proposés'+(partialCount?' ('+partialCount+' incomplets)':'')+'</button>'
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
  if(replacements.length&&!reviewOnly){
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
  if(snapshot?.reviewOnly)return {error:'Cet aperçu est en lecture seule. La feuille actuelle est conservée.'};
  if(snapshot?.authoritative&&!_pqPlanningInside){
    if(pqPlanningPending(snapshot.caserneId,snapshot.wk)||pqPlanningCanonical(PIQUETS[snapshot.wk]||[])!==pqPlanningCanonical(snapshot.authoritative.piquets))
      return {error:'Des piquets ou des saisies locales ont changé. Synchronisez puis relancez la proposition.'};
    if(pqPlanningCanonical(astrScheduleForWeek(snapshot.wk))!==pqPlanningCanonical(snapshot.authoritative.rule)
      ||pqPlanningCanonical(pqWeeklyVtuEngins())!==pqPlanningCanonical(snapshot.engins))
      return {error:'Les réglages locaux diffèrent des réglages confirmés. Rechargez AGAI avant tout enregistrement.'};
    return pqPlanningWith(snapshot.authoritative,function(){return pqWeeklyWrites();});
  }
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
function pqWeeklySaveWeek(verified){
  if(_pqWeeklySnapshot?.authoritative&&verified!==_pqWeeklySnapshot)
    return pqPlanningRecheck(function(){return pqWeeklySaveWeek(_pqWeeklySnapshot);});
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
  const shortCrews=_pqWeeklyDraft.filter(function(s){return s.shortCrew;}).length;
  confirmModal('Ajouter '+checked.entries.length+' créneaux VTU ? '
    +(partial?partial+' resteront incomplets et empêcheront la validation de la semaine. ':'')
    +(uncovered?uncovered+' auront une présence partielle : vérifiez les heures sans binôme avant validation. ':'')
    +(shortCrews?shortCrews+' créneau(x) comprennent un binôme de moins de 2 h : vérifiez les relais signalés. ':'')
    +(checked.skipped.length?checked.skipped.length+' autres créneaux seront laissés de côté et resteront à traiter. ':'')
    +'Les piquets existants ne seront pas modifiés. Vérifiez ensuite « Sync OK ».',async function(){
    if(snapshot.authoritative&&!await pqPlanningRecheck())return;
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
function applySuggestion(index,verified){
  if(_pqWeeklySnapshot?.reviewOnly){showToast('Aperçu en lecture seule : feuille conservée.','info');return;}
  if(_pqWeeklySnapshot?.authoritative&&verified!==_pqWeeklySnapshot)
    return pqPlanningRecheck(function(){return applySuggestion(index,_pqWeeklySnapshot);});
  const previous=_pqWeeklyDraft[index];
  if(!previous)return;
  if(!pqWeeklyCanEdit(previous.wk)||CURRENT_CASERNE_ID!==_pqWeeklySnapshot?.caserneId
    ||!pqWeeklyVtuEngins().includes(previous.engin)){
    showToast('Cette proposition n’est plus disponible. Relancez la préparation.','warn');return;
  }
  // Recontrôler les disponibilités et les piquets avant le préremplissage.
  const calculate=function(){return pqDraftPlan(previous.wk,_pqWeeklySnapshot.engins);};
  const fresh=(_pqWeeklySnapshot.authoritative?pqPlanningWith(_pqWeeklySnapshot.authoritative,calculate):calculate()).find(function(s){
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

// Préparation en ligne : une lecture ciblée ne remplace jamais le cache ni la feuille.
let _pqPlanningRequest=0;
let _pqPlanningInside=false;
let _pqPlanningChecking=false;
let _pqPlanningValidationPermit=null;
let _pqPlanningValidationBusy=false;
function pqPlanningCanonical(value){
  if(typeof _rcCanonicalSyncValue==='function')return JSON.stringify(_rcCanonicalSyncValue(value));
  function ordered(v){return Array.isArray(v)?v.map(ordered):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(function(k){return [k,ordered(v[k])];})):v;}
  return JSON.stringify(ordered(value));
}
function pqPlanningPending(cid,wk){
  if(typeof _rcPendingDirty==='undefined')return false;
  return Array.from(_rcPendingDirty).some(function(id){return typeof id==='string'&&(id===cid+'__config__main'
    ||id.startsWith(cid+'__dispo__'+wk+'__')||id.startsWith(cid+'__equipe__')||id.startsWith(cid+'__user__')
    ||id.includes('__formStag__')||id.includes('__formForm__'));});
}
function pqPlanningSameOwner(owner,cid){return !!CU&&CU===owner&&CU.l===owner.l&&CURRENT_CASERNE_ID===cid;}
async function pqPlanningReadRows(filters,owner,cid){
  const rows=[],seen=new Set();let total=null;
  for(let page=0;page<10;page++){
    if(!pqPlanningSameOwner(owner,cid))throw new Error('La session ou la caserne a changé.');
    const query=new URLSearchParams(Object.assign({select:'id,caserne,type,data,updated_at',deleted:'eq.false',order:'id.asc',limit:'500',offset:String(page*500)},filters));
    const response=await _agaiFetchWithTimeout(RC_REST+'?'+query.toString(),{method:'GET',headers:Object.assign({},_sbHeaders,{Prefer:'count=exact'}),cache:'no-store'},15000);
    if(!pqPlanningSameOwner(owner,cid))throw new Error('La session ou la caserne a changé.');
    if(!response.ok)throw new Error('Lecture des données de piquet impossible. Réessayez après synchronisation.');
    const count=/\/(\d+)$/.exec(response.headers.get('Content-Range')||'');
    const batch=await response.json();
    if(!Array.isArray(batch)||!count)throw new Error('Lecture incomplète : aucune proposition calculée.');
    const currentTotal=Number(count[1]);
    if(currentTotal>5000||total!==null&&total!==currentTotal)throw new Error('Les données ont changé pendant la lecture. Relancez la préparation.');
    total=currentTotal;
    for(const row of batch){if(!row||!row.id||seen.has(row.id))throw new Error('Lecture incohérente. Relancez la préparation.');seen.add(row.id);rows.push(row);}
    if(rows.length===total)return rows;
    if(batch.length!==500||rows.length>total)throw new Error('Lecture incomplète : aucune proposition calculée.');
  }
  throw new Error('Lecture trop volumineuse : aucune proposition calculée.');
}
function pqPlanningConfigPart(row,wk){
  const data=row&&row.data||{};
  return {astrConfig:data.astrConfig,piquets:data.piquets?.[wk]||[],rotation:data.planningRotations?.[wk]||null,validated:data.piquetsValidated?.[wk]===true};
}
function pqPlanningSnapshot(rows,wk,cid,owner){
  const configs=rows.filter(function(r){return r.id===cid+'__config__main'&&r.caserne===cid&&r.type==='config'&&!r.deleted;});
  if(configs.length!==1)throw new Error('Les réglages de la caserne ne sont pas confirmés. Aucun calcul par défaut.');
  const part=pqPlanningConfigPart(configs[0],wk),config=part.astrConfig;
  if(!config||!Number.isInteger(config.weekStartHour)||config.weekStartHour<0||config.weekStartHour>23
    ||!Number.isInteger(config.weekStartDay)||config.weekStartDay<0||config.weekStartDay>6
    ||!Array.isArray(config.engins)||!config.engins.length||config.engins.some(function(e){return typeof e!=='string'||!e.trim();})
    ||!Array.isArray(part.piquets))throw new Error('Réglages horaires ou départs incomplets. Aucun calcul par défaut.');
  const snapshot={owner,cid,wk,astrConfig:JSON.parse(JSON.stringify(config)),piquets:JSON.parse(JSON.stringify(part.piquets)),
    rotation:part.rotation,validated:part.validated,users:[],teams:[],dispos:{},trainings:[],loadedAt:new Date().toISOString()};
  rows.forEach(function(r){
    if(r.deleted||!r.data)return;
    if(r.caserne===cid&&r.type==='user'){
      const user=typeof _rcAccountWithoutCredential==='function'?_rcAccountWithoutCredential(r.data):Object.assign({},r.data);
      for(const key of ['p','password','password_hash','passwordHash','pin','pinHash'])delete user[key];
      if(user.l)snapshot.users.push(user);
    }else if(r.caserne===cid&&r.type==='equipe')snapshot.teams.push(JSON.parse(JSON.stringify(r.data)));
    else if(r.caserne===cid&&r.type==='dispo'&&r.data.wk===wk&&r.data.login)snapshot.dispos[r.data.login]=JSON.parse(JSON.stringify(r.data.slots||{}));
    else if(['formStag','formForm'].includes(r.type))snapshot.trainings.push({type:r.type,data:JSON.parse(JSON.stringify(r.data))});
  });
  if(!snapshot.users.length||!snapshot.teams.length)throw new Error('Personnel ou équipes non confirmés. Aucun calcul par défaut.');
  snapshot.rule=pqPlanningWith(snapshot,function(){return astrScheduleForWeek(wk);});
  const rule=snapshot.rule,gran=snapshot.astrConfig.granularity??60;
  if(!Number.isInteger(gran)||gran<=0||1440%gran||!Number.isInteger(rule.weekStartHour)||rule.weekStartHour<0||rule.weekStartHour>23
    ||!(rule.morningStart<rule.afternoonStart&&rule.afternoonStart<rule.eveningStart&&rule.eveningStart<rule.nightStart&&rule.nightStart<=24))
    throw new Error('Les périodes horaires ne sont pas cohérentes. Aucun calcul par défaut.');
  snapshot.signature=pqPlanningCanonical({part,users:snapshot.users,teams:snapshot.teams,dispos:snapshot.dispos,trainings:snapshot.trainings});
  return snapshot;
}
async function pqPlanningLoad(wk){
  if(!/^\d{8}$/.test(String(wk||''))||!CU||!_agaiAuthAccessToken())throw new Error('Connexion authentifiée nécessaire pour préparer la semaine.');
  const owner=CU,cid=CURRENT_CASERNE_ID;
  const from=wk.slice(0,4)+'-'+wk.slice(4,6)+'-'+wk.slice(6,8),last=new Date(from+'T12:00:00');
  if(!Number.isFinite(last.getTime()))throw new Error('Semaine invalide.');last.setDate(last.getDate()+7);
  const through=last.getFullYear()+'-'+String(last.getMonth()+1).padStart(2,'0')+'-'+String(last.getDate()).padStart(2,'0');
  const configFilter={id:'eq.'+cid+'__config__main'};
  const results=await Promise.all([
    pqPlanningReadRows(configFilter,owner,cid),
    pqPlanningReadRows({caserne:'eq.'+cid,type:'eq.dispo','data->>wk':'eq.'+wk},owner,cid),
    pqPlanningReadRows({caserne:'eq.'+cid,type:'in.(user,equipe)'},owner,cid),
    pqPlanningReadRows({type:'in.(formStag,formForm)','data->>ddebut':'lte.'+through,'data->>dfin':'gte.'+from},owner,cid)
  ]);
  const confirmed=await pqPlanningReadRows(configFilter,owner,cid);
  if(results[0].length!==1||confirmed.length!==1||pqPlanningCanonical(pqPlanningConfigPart(results[0][0],wk))!==pqPlanningCanonical(pqPlanningConfigPart(confirmed[0],wk)))
    throw new Error('Les réglages ou la feuille ont changé pendant la lecture. Relancez la préparation.');
  if(!pqPlanningSameOwner(owner,cid))throw new Error('La session ou la caserne a changé.');
  return pqPlanningSnapshot(results.flat(),wk,cid,owner);
}
function pqPlanningWith(snapshot,compute){
  // Portée strictement synchrone : les objets de la feuille et du cache restent intacts.
  const previous={USERS,EQUIPES,DISPOS,PIQUETS,ASTR_CONFIG,PLANNING_ROTATIONS,PIQUETS_VALIDATED,inside:_pqPlanningInside};
  const cache=typeof personnelPlanningCheckContext==='function'?personnelPlanningCheckContext.cache:null;
  try{
    USERS=snapshot.users;EQUIPES=snapshot.teams;DISPOS={[snapshot.wk]:snapshot.dispos};PIQUETS={[snapshot.wk]:snapshot.piquets};
    ASTR_CONFIG=snapshot.astrConfig;PLANNING_ROTATIONS={[snapshot.wk]:snapshot.rotation};PIQUETS_VALIDATED={[snapshot.wk]:snapshot.validated};_pqPlanningInside=true;
    if(typeof personnelPlanningCheckContext==='function'){
      const context={training:new Map(),dates:new Map(),lifecycle:new Map(),users:new Map()};
      const range=personnelPlanningSlotRange(snapshot.wk,0,0,8*1440);
      snapshot.trainings.forEach(function(row){
        const kind=row.type==='formStag'?'Formation':'Formation formateur';
        const windows=personnelScheduleWindows(kind,row.data,range.start,range.end);
        personnelScheduleLogins(kind,row.data).forEach(function(login){
          if(!context.training.has(login))context.training.set(login,[]);
          windows.forEach(function(w){context.training.get(login).push({start:w.start,end:w.end,label:'En formation'});});
        });
      });
      personnelPlanningCheckContext.cache=new Map([[snapshot.wk,context]]);
    }
    const result=compute();if(result&&typeof result.then==='function')throw new Error('La portée de calcul doit rester synchrone.');return result;
  }finally{
    USERS=previous.USERS;EQUIPES=previous.EQUIPES;DISPOS=previous.DISPOS;PIQUETS=previous.PIQUETS;ASTR_CONFIG=previous.ASTR_CONFIG;
    PLANNING_ROTATIONS=previous.PLANNING_ROTATIONS;PIQUETS_VALIDATED=previous.PIQUETS_VALIDATED;_pqPlanningInside=previous.inside;
    if(typeof personnelPlanningCheckContext==='function')personnelPlanningCheckContext.cache=cache;
  }
}
function pqPlanningMembers(p){
  return Array.isArray(p.membres)&&p.membres.length?p.membres:[
    p.chefAgres?{login:p.chefAgres,role:'Chef d’agrès'}:null,p.conducteur?{login:p.conducteur,role:'Conducteur'}:null,
    p.chefEquipe?{login:p.chefEquipe,role:'Chef d’équipe'}:null,p.stagiaire?{login:p.stagiaire,role:'Équipier'}:null].filter(Boolean);
}
function pqPlanningExistingConflict(wk,login,jour,debut,fin,piquets){
  const range=pqWeeklyRange({wk,jour,debut,fin});
  return piquets.some(function(p){return pqPlanningMembers(p).some(function(m){return m.login===login
    &&pqWeeklyRangesOverlap(range,pqWeeklyRange({wk,jour:p.jour,debut:m.hDebut||p.debut,fin:m.hFin||p.fin}));});});
}
function pqPlanningMemberAllowed(wk,p,member){
  if(!member.login||!USERS.some(function(u){return u.l===member.login;}))return false;
  const begin=member.hDebut||p.debut,end=member.hFin||p.fin;
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(begin||'')||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end||'')||!JOURS_FULL.includes(p.jour))return false;
  const range=pqWeeklyRange({wk,jour:p.jour,debut:begin,fin:end}),start=astrScheduleForWeek(wk).weekStartHour*60;
  const gran=typeof dispoGranularityFor==='function'?dispoGranularityFor(member.login,wk):ASTR_CONFIG.granularity||60;
  if(!Number.isInteger(gran)||gran<=0||1440%gran)return false;
  for(let at=range[0];at<range[1];){
    const relative=at-start,day=Math.floor(relative/1440),minute=((relative%1440)+1440)%1440,slot=Math.floor(minute/gran);
    if(day<0||day>6||DISPOS[wk]?.[member.login]?.[day+'_'+slot]!==true||!personnelDispoSlotAllowed(wk,member.login,day,slot,gran))return false;
    at+=Math.min(range[1]-at,gran-minute%gran);
  }
  return true;
}
function pqPlanningIssues(snapshot,piquets){
  return pqPlanningWith(snapshot,function(){return piquets.flatMap(function(p,index){
    const members=pqPlanningMembers(p),bad=members.filter(function(m){return !pqPlanningMemberAllowed(snapshot.wk,p,m);});
    const configured=snapshot.astrConfig.engins.includes(p.engin);
    return configured&&!bad.length?[]:[{index,engin:p.engin,jour:p.jour,debut:p.debut,fin:p.fin,configured,
      logins:bad.map(function(m){return m.login;})}];
  });});
}
async function pqPlanningPrepare(wk,engin,options){
  const target=document.getElementById('pq-suggestions');if(!target)return;
  const request=++_pqPlanningRequest,owner=CU,cid=CURRENT_CASERNE_ID;
  _pqWeeklySnapshot=null;_pqWeeklyDraft=[];_pqWeeklyRepriseDraft=[];
  target.innerHTML='<p role="status">Lecture des réglages et des disponibilités confirmés…</p>';
  try{
    const authoritative=await pqPlanningLoad(wk);
    if(request!==_pqPlanningRequest||!pqPlanningSameOwner(owner,cid)||document.getElementById('pq-suggestions')!==target)return;
    if(!pqPlanningWith(authoritative,function(){return pqWeeklyCanEdit(wk);}))throw new Error('Cette semaine ne peut pas être modifiée.');
    const engins=pqPlanningWith(authoritative,pqWeeklyVtuEngins);
    if(!engins.length)throw new Error('Aucun départ VTU configuré sur le serveur.');
    const issues=pqPlanningIssues(authoritative,authoritative.piquets);
    const reviewOnly=options.reviewOnly===true||issues.length>0;
    _pqWeeklyDraft=pqPlanningWith(authoritative,function(){return pqDraftPlan(wk,engins,{ignoreExisting:reviewOnly});});
    _pqWeeklyRepriseDraft=!reviewOnly&&authoritative.piquets.length?pqPlanningWith(authoritative,function(){return pqDraftPlan(wk,engins,{ignoreExisting:true});}):[];
    _pqWeeklySnapshot={wk,engins,caserneId:cid,authoritative,issues,reviewOnly,
      granularity:authoritative.astrConfig.granularity||60,schedule:JSON.stringify(authoritative.rule),
      piquets:JSON.stringify(authoritative.piquets),rotation:JSON.stringify(authoritative.rotation)};
    pqWeeklyRenderDraft();
  }catch(error){
    if(request===_pqPlanningRequest&&pqPlanningSameOwner(owner,cid)&&document.getElementById('pq-suggestions')===target)
      target.innerHTML='<p role="alert" style="color:#991B1B;">'+escHtml(error.message||'Préparation indisponible.')+' La feuille actuelle est conservée.</p>';
  }
}
async function pqPlanningRecheck(continueAction){
  const expected=_pqWeeklySnapshot;if(!expected?.authoritative||expected.reviewOnly||_pqPlanningChecking)return false;
  _pqPlanningChecking=true;
  try{
    const fresh=await pqPlanningLoad(expected.wk);
    if(_pqWeeklySnapshot!==expected||!pqPlanningSameOwner(expected.authoritative.owner,expected.caserneId)
      ||fresh.signature!==expected.authoritative.signature||pqPlanningPending(expected.caserneId,expected.wk))
      throw new Error('Les réglages, disponibilités ou piquets ont changé. Relancez la proposition.');
    if(continueAction){_pqPlanningChecking=false;continueAction();}return true;
  }catch(error){showToast(error.message||'Vérification indisponible. Aucun piquet ajouté.','warn');return false;}
  finally{_pqPlanningChecking=false;}
}
function openPiquetWeeklyReview(wk){
  if(!pqWeeklyCanEdit(wk)){showToast('Cette semaine ne peut pas être préparée.','warn');return;}
  document.getElementById('mt').textContent='Nouvelle proposition — lecture seule';
  document.getElementById('mi').textContent='La feuille actuelle est conservée.';
  document.getElementById('mb').innerHTML='<div id="pq-suggestions"></div>'
    +'<div class="brow"><button class="btn sm" onclick="cM()">Fermer</button></div>';
  document.getElementById('mo').style.display='flex';
  const engin=pqWeeklyVtuEngins()[0]||'VTU';
  return suggestCreneaux(wk,engin,{reviewOnly:true});
}
async function pqPlanningValidateCurrent(wk,expected){
  try{
    const snapshot=await pqPlanningLoad(wk);
    if(JSON.stringify(PIQUETS[wk]||[])!==expected||pqPlanningPending(snapshot.cid,wk)
      ||pqPlanningCanonical(PIQUETS[wk]||[])!==pqPlanningCanonical(snapshot.piquets))
      throw new Error('La feuille ou les disponibilités ne sont pas synchronisées. Aucune validation effectuée.');
    if(pqPlanningIssues(snapshot,snapshot.piquets).length)
      throw new Error('Des piquets utilisent des départs non configurés ou des heures non disponibles. Recalculez la proposition avant validation.');
    return true;
  }catch(error){showToast(error.message||'Contrôle indisponible. Aucun piquet validé.','warn',7000);return false;}
}
async function pqPlanningValidateBefore(wk){
  if(_pqPlanningValidationBusy)return;
  _pqPlanningValidationBusy=true;
  const expected=JSON.stringify(PIQUETS[wk]||[]);
  try{
    if(!await pqPlanningValidateCurrent(wk,expected))return;
    _pqPlanningValidationPermit={wk,expected};validerPiquets(_pqPlanningValidationPermit);
  }finally{_pqPlanningValidationPermit=null;_pqPlanningValidationBusy=false;}
}
