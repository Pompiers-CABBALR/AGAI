// === MODULE: appel.js ===
// ────────────────── ÉTAPES APPEL ──────────────────
function gS(n){
  document.getElementById('e1').style.display=n===1?'':'none';
  document.getElementById('e2').style.display=n===2?'':'none';
  document.getElementById('sa1').style.background=n>=1?'var(--red)':'var(--brd)';
  document.getElementById('sa2').style.background=n>=2?'var(--red)':'var(--brd)';
  document.getElementById('slbl').innerHTML=n===1?'<span style="color:var(--red);font-weight:600;">Étape 1</span> — Nature':'<span style="color:var(--red);font-weight:600;">Étape 2</span> — Localisation &amp; détails';
  if(n===2){const h=hoA?getH(hoA):'—';document.getElementById('nr').textContent=selNat;document.getElementById('hr').innerHTML='&#x1F4C5; '+escHtml(h);showSM(selNat);}
  requestAnimationFrame(syncAppelNatureViewport);
}
function syncAppelNatureViewport(){
  const root=document.documentElement,tab=document.getElementById('tab-appel'),step=document.getElementById('e1');
  if(!tab||!step)return;
  const active=tab.classList.contains('active')&&step.style.display!=='none';
  if(!active){
    root.classList.remove('appel-nature-locked','appel-nature-fallback');
    step.style.removeProperty('height');step.style.removeProperty('max-height');
    root.style.removeProperty('--appel-nature-height');
    return;
  }
  const viewport=window.visualViewport;
  const viewportBottom=Math.round(viewport&&viewport.height?(viewport.offsetTop||0)+viewport.height:window.innerHeight);
  const top=Math.max(0,Math.round(step.getBoundingClientRect().top));
  const available=viewportBottom-top-2;
  if(available<340){
    root.classList.remove('appel-nature-locked');
    root.classList.add('appel-nature-fallback');
    step.style.removeProperty('height');step.style.removeProperty('max-height');
    root.style.removeProperty('--appel-nature-height');
    return;
  }
  root.classList.remove('appel-nature-fallback');
  root.classList.add('appel-nature-locked');
  root.style.setProperty('--appel-nature-height',available+'px');
  step.style.height=available+'px';step.style.maxHeight=available+'px';
  if(document.getElementById('nl').getBoundingClientRect().height<160){
    root.classList.remove('appel-nature-locked');
    root.classList.add('appel-nature-fallback');
    step.style.removeProperty('height');step.style.removeProperty('max-height');
    root.style.removeProperty('--appel-nature-height');
  }
}
function showSM(nat){
  ['g','f','a','n','e'].forEach(k=>document.getElementById('sm-'+k).style.display='none');
  if(nat==='Nid de guêpes et frelons')document.getElementById('sm-g').style.display='';
  else if(nat==='Nid de frelons asiatiques')document.getElementById('sm-f').style.display='';
  else if(nat==="Essaim d'abeilles")document.getElementById('sm-a').style.display='';
  else if(nat==="Sauvetage et capture d'animaux")document.getElementById('sm-n').style.display='';
  else if(nat==='Épuisement et assèchement')document.getElementById('sm-e').style.display='';
}
function sr(g,el,v){
  document.querySelectorAll('#'+g+' .smopt').forEach(o=>o.classList.remove('sel'));el.classList.add('sel');
  el.dataset.val=v; // stocke la valeur propre (sans emoji) pour la capture des détails
  if(g==='lg'){
    document.getElementById('hgb').style.display=(v==='Toiture'||v==='Arbre/Haie'||v==='Mur')?'':'none';
    document.getElementById('lgab').style.display=v==='Autre'?'':'none';
  }
  if(g==='lf'){document.getElementById('lfab').style.display=v==='Autre'?'':'none';document.getElementById('hfb').style.display='';}
  if(g==='la'){document.getElementById('laab').style.display=v==='Autre'?'':'none';document.getElementById('hab').style.display=(v==='Arbre'||v==='Haie'||v==='Mur'||v==='Toiture')?'':'none';}
  if(g==='ta'){document.getElementById('tapb').style.display=(v==='NAC'||v==='Autre')?'':'none';}
  if(g==='lg'||g==='lf'||g==='la')setPrimaryNidRainDefault(g);
}
function sz(el,v){document.querySelectorAll('.szo').forEach(o=>o.classList.remove('sel'));el.classList.add('sel');nidSize=v;}

function findHistoricalAccountByLogin(login){
  if(!login)return null;
  const current=(USERS||[]).find(function(user){return user.l===login;});
  if(current)return current;
  const global=(GLOBAL_ACCOUNTS||[]).find(function(user){return user.l===login;});
  if(global)return global;
  for(const data of Object.values(CASERNE_DATA||{})){
    const found=data&&Array.isArray(data.users)?data.users.find(function(user){return user.l===login;}):null;
    if(found)return found;
  }
  return null;
}

function getHistoricalInterventionChiefs(iv){
  const chiefs=[];
  const seen=new Set();
  const add=function(login,embedded){
    if(!login||seen.has(login))return;
    seen.add(login);
    const account=findHistoricalAccountByLogin(login);
    const name=account?fullName(account):embedded&&((embedded.nom||'')+' '+(embedded.prenom||'')).trim();
    chiefs.push(name||login);
  };
  add(iv&&iv.agr,null);
  add(iv&&iv._agr2,null);
  [iv&&iv._equipage1,iv&&iv._equipage2].forEach(function(equipage){
    (Array.isArray(equipage)?equipage:[]).forEach(function(member){
      const role=String(member&&member.role||'').toLowerCase();
      if(role==='ca'||role.includes('chef d')&&role.includes('agr'))add(member.login,member);
    });
  });
  return chiefs;
}

function getHistoricalInterventionWhen(iv){
  const timeline=Array.isArray(iv&&iv.tl)?iv.tl:[];
  const departure=timeline.find(function(entry){return entry&&entry.s==='en-cours'&&entry.h;});
  const stamp=String(departure&&departure.h||iv&&iv.h||'');
  const digits=stamp.replace(/\D/g,'');
  let date='Date non renseignée';
  let stampTime='';
  if(digits.length>=8)date=digits.slice(6,8)+'/'+digits.slice(4,6)+'/'+digits.slice(0,4);
  if(digits.length>=12)stampTime=digits.slice(8,10)+':'+digits.slice(10,12);
  const start=iv&&iv._hDebut||stampTime;
  const end=iv&&iv._hFin||'';
  return date+(start?' · '+start+(end?' → '+end:''):'');
}

function renderPreviousInterventionDetails(interventions){
  const statusLabels={'en-attente':'En attente','selectionne':'Sélectionnée','en-cours':'En cours','terminee':'Terminée','avis-passage':'Avis de passage'};
  return interventions.slice().sort(function(a,b){
    return String(b.h||'').localeCompare(String(a.h||''));
  }).map(function(iv){
    const chiefs=getHistoricalInterventionChiefs(iv);
    return '<div style="background:rgba(255,255,255,.72);border:1px solid #FCD34D;border-radius:7px;padding:7px 9px;margin-top:6px;">'
      +'<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">'
      +'<strong style="font-size:11px;">&#x1F4C5; '+escHtml(getHistoricalInterventionWhen(iv))+'</strong>'
      +'<span style="font-size:10px;background:#FFF7ED;color:#9A3412;border-radius:8px;padding:1px 6px;">'+escHtml(statusLabels[iv.s]||iv.s||'—')+'</span></div>'
      +'<div style="font-size:11px;margin-top:3px;">&#x1F9D1;&#x200D;&#x1F692; Chef'+(chiefs.length>1?'s':'')+' d’agrès : <strong>'+escHtml(chiefs.length?chiefs.join(' · '):'Non renseigné')+'</strong></div>'
      +'</div>';
  }).join('');
}

// ── Détection : déjà une intervention (surtout avis de passage) à cette adresse pour le même type ──
function checkDejaIntervenu(){
  const box=document.getElementById('deja-intervenu-alert');if(!box)return;
  const addr=(document.getElementById('fa')?.value||'').trim();
  const nat=selNat||'';
  if(!selC2||!addr||addr.length<4||!nat){box.innerHTML='';box.style.display='none';return;}
  const nn=nm(nat), nc=nm(selC2);
  const memes=[].concat(IVS||[],PILP_IVS||[]).filter(function(x){
    return sameInterventionAddress(interventionBaseAddressForDuplicate(x),addr) && nm(x.com)===nc && interventionNatureForDuplicate(x.n)===interventionNatureForDuplicate(nn) && x.s!=='annulee';
  });
  if(!memes.length){box.innerHTML='';box.style.display='none';return;}
  const avisAttente=memes.filter(function(x){return x._avisEnAttente;});
  let msg;
  if(avisAttente.length){
    // Cas prioritaire : un avis de passage a été laissé ici, on attend le rappel.
    msg='&#x1F7E3; <strong>Avis de passage en attente</strong> à cette adresse pour «&nbsp;'+escHtml(nat)+'&nbsp;». Il s\u2019agit probablement du rappel du requérant.';
  } else {
    msg='&#x26A0;&#xFE0F; <strong>'+memes.length+' intervention'+(memes.length>1?'s':'')+'</strong> d\u00e9j\u00e0 enregistr\u00e9e'+(memes.length>1?'s':'')+' \u00e0 cette adresse pour «&nbsp;'+escHtml(nat)+'&nbsp;».';
  }
  box.innerHTML=msg+'<div style="max-height:190px;overflow-y:auto;margin-top:6px;padding-right:2px;">'+renderPreviousInterventionDetails(memes)+'</div>';
  box.style.display='block';
}
function showActiveDuplicateCallModal(iv){
  if(!iv)return;
  const status={'en-attente':'En attente','selectionne':'Sélectionnée','en-cours':'En cours'}[iv.s]||iv.s;
  document.getElementById('mt').textContent='Intervention déjà enregistrée';
  document.getElementById('mi').textContent=interventionDisplayCallNumber(iv);
  document.getElementById('mb').innerHTML='<div style="background:#FEF2F2;border:1px solid #FCA5A5;border-radius:10px;padding:12px;color:#991B1B;font-size:13px;line-height:1.45;">'
    +'<strong>Le nouvel appel n’a pas été enregistré.</strong><br>Une intervention de même nature est déjà active à cette adresse, même si le requérant ou le numéro de téléphone est différent.</div>'
    +'<div style="margin-top:10px;background:#fff;border:1px solid var(--brd);border-radius:9px;padding:10px;font-size:12px;"><strong>'+escHtml(iv.n||'')+'</strong> · '+escHtml(status)+'<br>📍 '+escHtml(interventionAddressLabel(iv))+(iv.req?'<br>Requérant enregistré : '+escHtml(iv.req):'')+'</div>'
    +'<div class="brow"><button class="btn pr sm" onclick="oM(\''+iv.id+'\')">Voir l’intervention existante</button><button class="btn sm" onclick="cM()">Fermer</button></div>';
  document.getElementById('mo').style.display='flex';
}
function cv(){
  const h=parseFloat(document.getElementById('he').value),s=parseFloat(document.getElementById('se').value);
  const b=document.getElementById('vb3');
  if(!isNaN(h)&&!isNaN(s)&&h>0&&s>0){b.style.display='';document.getElementById('vv').textContent=(h*s).toFixed(1)+' m³';}else b.style.display='none';
}

function sortInterventionsForOwnRoute(interventions){
  return (interventions||[]).slice().sort(function(a,b){
    const ao=Number(a._routeOrder)||9999,bo=Number(b._routeOrder)||9999;
    if(ao!==bo)return ao-bo;
    const as=String(a._selectedAt||a.h||''),bs=String(b._selectedAt||b.h||'');
    return as.localeCompare(bs);
  });
}
// L'itinéraire ne reprend que les interventions sélectionnées par le chef
// d'agrès connecté. Aucune intervention en attente ou sélectionnée par un autre
// équipage ne doit être ajoutée automatiquement.
function lancerItineraireTournee(){
  const base=sortInterventionsForOwnRoute(IVS.filter(function(iv){
    return iv.s==='selectionne'&&iv.agr===CU.l&&!iv._isPilip&&iv.addr;
  }));
  if(!base.length){showToast('Sélectionnez d\u2019abord vos interventions avant de créer l\u2019itinéraire.','warn');return;}
  if(base.length>1)showToast('Itinéraire de votre sélection ('+base.length+') ouvert dans Google Maps.','info');
  openMapsItineraire(base.map(iv=>iv.id));
}
function lancerItinerairePilp(){
  const base=sortInterventionsForOwnRoute(PILP_IVS.filter(function(iv){
    return iv.s==='selectionne'&&iv.agr===CU.l&&iv.addr;
  }));
  if(!base.length){showToast('Sélectionnez d\u2019abord vos interventions PILP avant de créer l\u2019itinéraire.','warn');return;}
  if(base.length>1)showToast('Itinéraire de votre sélection PILP ('+base.length+') ouvert dans Google Maps.','info');
  openMapsItineraire(base.map(iv=>iv.id));
}

// ────────────────── OUTILS MOBILES : GOOGLE MAPS & APPEL MASQUÉ ──────────────────
// Codes postaux officiels des communes actuellement desservies dans le
// Pas-de-Calais. Le département et le pays restent présents dans le libellé
// pour éviter toute confusion avec une rue homonyme d'une autre commune.
const COMMUNE_POSTAL_CODES={
  '62113':['Labourse','Sailly-Labourse','Verquigneul'],'62120':['Blessy','Lambres','Linghem','Mazinghem','Norrent-Fontes','Quernes','Rely','Rombly','Saint-Hilaire-Cottes','Witternesse'],'62122':['Labeuvrière','Lapugnoy'],'62131':['Drouvin-le-Marais','Vaudricourt','Verquin'],'62136':['La Couture','Richebourg','Vieille-Chapelle'],'62138':['Auchy-les-Mines','Billy-Berclau','Douvrin','Haisnes','Violaines'],'62145':['Estrée-Blanche','Liettres'],'62149':['Annequin','Cambrin','Cuinchy','Festubert','Givenchy-lès-la-Bassée'],'62150':['Bajus','Beugin','Caucourt','Fresnicourt-le-Dolmen','Gauchin-Légal','Hermin','Houdain','La Comté','Rebreuve-Ranchicourt'],'62151':['Burbure'],'62157':['Allouagne'],'62190':['Ames','Auchy-au-bois','Bourecq','Ecquedecques','Ham-en-Artois','Lespesses','Lillers','Lières'],'62196':['Hesdigneul-lès-Béthune'],'62199':['Gosnay'],'62232':['Annezin','Fouquereuil','Fouquières-lès-Béthune','Hinges','Vendin-lès-Béthune'],'62260':['Amettes','Auchel','Cauchy-à-la-Tour','Ferfay'],'62290':['Noeux-les-Mines'],'62330':['Guarbecque','Isbergues'],'62350':['Busnes','Calonne-sur-la-Lys','Mont-Bernanchon','Robecq','Saint-Floris','Saint-Venant'],'62400':['Béthune','Essars','Locon'],'62460':['Divion','Diéval','Ourton'],'62470':['Calonne-Ricouart','Camblain-Châtelain'],'62530':['Hersin-Coupigny'],'62540':['Lozinghem','Marles-les-Mines'],'62620':['Barlin','Houchin','Maisnil-lès-Ruitz','Ruitz'],'62660':['Beuvry'],'62690':['Estrée-Cauchy'],'62700':['Bruay-la-Buissière'],'62840':['Lorgies','Neuve-Chapelle'],'62920':['Chocques','Gonnehem','Oblinghem'],'62940':['Haillicourt'],'62960':['Ligny-lès-Aire','Westrehem'],'62980':['Noyelles-lès-Vermelles','Vermelles']
};
function interventionCommunePostalCode(commune){
  const expected=addrNorm(commune);
  const code=Object.keys(COMMUNE_POSTAL_CODES).find(function(postalCode){return COMMUNE_POSTAL_CODES[postalCode].some(function(name){return addrNorm(name)===expected;});});
  return code||'';
}
function mapsDestinationLabel(address,commune,postalCode){
  const code=String(postalCode||interventionCommunePostalCode(commune)||'').trim();
  const street=formatInterventionStreetAddress(interventionBaseAddressForDuplicate(address));
  return [street,code,String(commune||'').trim(),'Pas-de-Calais','Hauts-de-France','France'].filter(Boolean).join(', ');
}
function mapsDirectionsUrl(address,commune,postalCode){
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent(mapsDestinationLabel(address,commune,postalCode));
}
function interventionGpsCoordinates(iv){
  const pair=iv&&iv._gpsCoordinates;
  if(!Array.isArray(pair)||pair.length!==2)return null;
  const latitude=Number(pair[0]),longitude=Number(pair[1]);
  return Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180?[latitude,longitude]:null;
}
function interventionMapsDestination(iv){
  const gps=interventionGpsCoordinates(iv);
  return gps?gps.join(','):mapsDestinationLabel(iv&&iv.addr,iv&&iv.com,iv&&(iv.cp||iv.codePostal));
}
function interventionMapsDirectionsUrl(iv){
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent(interventionMapsDestination(iv));
}
// Ouvre une adresse dans Google Maps (navigation vers ce point).
function openMaps(id){
  const iv=IVS.find(v=>v.id===id)||PILP_IVS.find(v=>v.id===id);
  if(!iv){showToast('Intervention introuvable.','warn');return;}
  if(!iv.addr||!iv.com){showToast('Adresse manquante.','warn');return;}
  window.open(interventionMapsDirectionsUrl(iv),'_blank','noopener');
}
// Construit un itinéraire multi-points avec les interventions actives sélectionnées.
function openMapsItineraire(ids){
  const cibles=(ids||[]).map(id=>IVS.find(v=>v.id===id)||PILP_IVS.find(v=>v.id===id)).filter(Boolean);
  const points=cibles.map(interventionMapsDestination).filter(Boolean);
  if(!points.length){showToast('Aucune adresse à ajouter à l\u2019itinéraire.','warn');return;}
  // Google Maps : destination = dernier point, waypoints = points intermédiaires.
  const destination=encodeURIComponent(points[points.length-1]);
  let url='https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+destination;
  if(points.length>1){
    const waypoints=points.slice(0,-1).map(p=>encodeURIComponent(p)).join('%7C'); // %7C = |
    url+='&waypoints='+waypoints;
  }
  window.open(url,'_blank');
}
// Appel du requérant en tentant de masquer le numéro (préfixe #31# en France).
// Le masquage n'est PAS garanti : il dépend de l'opérateur et du téléphone.
function callRequerantMasque(id,index){
  const iv=IVS.find(v=>v.id===id)||PILP_IVS.find(v=>v.id===id);
  if(!iv){showToast('Intervention introuvable.','warn');return;}
  const phones=getInterventionPhones(iv);
  const num=(phones[Number(index)||0]||'').replace(/\s/g,'');
  if(!num){showToast('Numéro manquant.','warn');return;}
  // #31# masque le numéro pour cet appel (France). Encodé pour le lien tel:.
  showToast('Appel avec masquage du numéro (#31#). Si le masquage ne fonctionne pas, activez-le dans les réglages de votre téléphone.','info');
  setTimeout(function(){window.location.href='tel:'+encodeURIComponent('#31#')+num;},400);
}

// ────────────────── AUTOCOMPLÉTION ADRESSE (Nominatim) ──────────────────
let addrTimer=null,addrRequest=null;
let addrSelected=false,addrSelectedValue='',addrSelectedCoords=null;
function extractNumero(q){
  const address=formatInterventionStreetAddress(q);
  const match=address.match(/^(\d+)(?:\s+(bis|ter|quater|[a-z]))?(?=\s|$)/i);
  return match?match[1]+(match[2]?' '+match[2]:'')+' ':'';
}
const ADDRESS_COMPLETION_URL='https://data.geopf.fr/geocodage/completion/';
const ADDRESS_SEARCH_URL='https://data.geopf.fr/geocodage/search';
const ADDRESS_REVERSE_URL='https://data.geopf.fr/geocodage/reverse';
const addressSearchCache=new Map();
function addrNorm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[-'’]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();}
function addrEsc(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function addrCityMatches(city,fulltext,commune){
  const expected=addrNorm(commune),actual=addrNorm(city);
  if(actual)return actual===expected;
  return addrNorm(fulltext).includes(expected);
}
function addrCandidate(raw,kind,commune,numero){
  let street='',city='',fulltext='',latitude=null,longitude=null;
  if(kind==='completion'){
    street=raw.street||((raw.names||[])[0])||'';
    city=raw.city||raw.municipality||'';
    fulltext=raw.fulltext||raw.label||'';
    latitude=Number(raw.y);longitude=Number(raw.x);
  }else if(kind==='search'){
    const p=(raw&&raw.properties)||{};
    street=p.street||((p.type==='street'||p.type==='locality')?p.name:'')||'';
    city=p.city||p.municipality||'';
    fulltext=p.label||p.name||'';
    const coordinates=raw&&raw.geometry&&raw.geometry.coordinates||[];
    latitude=Number(coordinates[1]);longitude=Number(coordinates[0]);
  }else{
    const a=(raw&&raw.address)||{};
    street=a.road||a.pedestrian||a.footway||a.street||a.place||'';
    city=a.city||a.town||a.village||a.municipality||'';
    fulltext=raw.display_name||'';
    latitude=Number(raw.lat);longitude=Number(raw.lon);
  }
  street=formatInterventionStreetAddress(street);
  const streetNumber=extractNumero(street);
  if(streetNumber)street=street.slice(streetNumber.length).trim();
  if(!street||!addrCityMatches(city,fulltext,commune))return null;
  return {address:(numero+street).trim(),detail:fulltext||((numero+street).trim()+', '+commune),latitude:Number.isFinite(latitude)?latitude:null,longitude:Number.isFinite(longitude)?longitude:null};
}
function addrCollect(target,seen,items,kind,commune,numero){
  (items||[]).forEach(function(raw){
    const candidate=addrCandidate(raw,kind,commune,numero);
    if(!candidate)return;
    const key=addrNorm(candidate.address);
    if(!key||seen.has(key))return;
    seen.add(key);target.push(candidate);
  });
}
async function addressSuggestions(q,commune,signal){
  const clean=String(q||'').trim(),cacheKey=addrNorm(commune)+'|'+addrNorm(clean);
  if(addressSearchCache.has(cacheKey))return addressSearchCache.get(cacheKey);
  const numero=extractNumero(clean),text=clean+', '+commune;
  const completionParams=new URLSearchParams({text:text,type:'StreetAddress',maximumResponses:'15'});
  const searchParams=new URLSearchParams({q:text,index:'address',limit:'30',autocomplete:'true'});
  const requests=[
    fetch(ADDRESS_COMPLETION_URL+'?'+completionParams.toString(),{signal:signal,headers:{'Accept-Language':'fr'}}).then(function(r){if(!r.ok)throw new Error('completion '+r.status);return r.json();}),
    fetch(ADDRESS_SEARCH_URL+'?'+searchParams.toString(),{signal:signal,headers:{'Accept-Language':'fr'}}).then(function(r){if(!r.ok)throw new Error('search '+r.status);return r.json();})
  ];
  const settled=await Promise.allSettled(requests),results=[],seen=new Set();
  if(settled[0].status==='fulfilled')addrCollect(results,seen,settled[0].value.results,'completion',commune,numero);
  if(settled[1].status==='fulfilled')addrCollect(results,seen,settled[1].value.features,'search',commune,numero);
  if(!results.length&&!signal.aborted){
    try{
      const fallbackParams=new URLSearchParams({q:text+', France',format:'json',addressdetails:'1',limit:'20',countrycodes:'fr'});
      const response=await fetch('https://nominatim.openstreetmap.org/search?'+fallbackParams.toString(),{signal:signal,headers:{'Accept-Language':'fr'}});
      if(response.ok)addrCollect(results,seen,await response.json(),'nominatim',commune,numero);
    }catch(fallbackError){if(fallbackError&&fallbackError.name==='AbortError')throw fallbackError;}
  }
  const finalResults=results.slice(0,30);
  addressSearchCache.set(cacheKey,finalResults);
  if(addressSearchCache.size>120)addressSearchCache.delete(addressSearchCache.keys().next().value);
  return finalResults;
}
function addrOptionsHtml(results,commune,attribute){
  if(!results.length)return '<div class="addr-opt"><div class="addr-sub">Aucune rue trouvée — vous pouvez conserver une saisie manuelle</div></div>';
  const attr=attribute||'data-addr';
  const rows=results.map(function(r){return `<div class="addr-opt" ${attr}="${addrEsc(r.address)}" data-lat="${r.latitude==null?'':r.latitude}" data-lon="${r.longitude==null?'':r.longitude}" style="cursor:pointer;padding:10px 12px;border-bottom:1px solid var(--brd);"><div style="font-weight:500;font-size:13px;">${addrEsc(r.address)}</div><div style="font-size:10px;color:var(--t2);margin-top:2px;">${addrEsc(r.detail)}</div></div>`;});
  rows.push(`<div class="addr-sub" style="padding:8px 12px;">${results.length} proposition${results.length>1?'s':''} dans ${addrEsc(commune)} — continuez à saisir pour affiner</div>`);
  return rows.join('');
}
function addrAutocompleteLegacy(q){
  const dd=document.getElementById('fa-dd');
  const spinner=document.getElementById('fa-spinner');
  const fa=document.getElementById('fa');
  if(!selC2){fa.placeholder='S\u00e9lectionnez d\u2019abord une commune\u2026';dd.style.display='none';return;}
  fa.placeholder='ex. 12 rue des Lilas';
  if(!q||q.trim().length<3){dd.style.display='none';addrSelected=false;return;}
  if(addrSelected){return;}
  clearTimeout(addrTimer);
  addrTimer=setTimeout(async()=>{
    spinner.style.display='inline';
    try{
      const query=encodeURIComponent(q+', '+selC2+', France');
      const url=`https://nominatim.openstreetmap.org/search?q=${query}&format=json&addressdetails=1&limit=6&countrycodes=fr`;
      const resp=await fetch(url,{headers:{'Accept-Language':'fr','User-Agent':'AGAI-pompiers/1.0'}});
      const data=await resp.json();
      if(!data.length){dd.innerHTML='<div class="addr-opt"><div class="addr-sub">Aucun r\u00e9sultat \u2014 saisie manuelle possible</div></div>';dd.style.display='block';spinner.style.display='none';return;}
      const numSaisi=extractNumero(q);
      const rulesVues=new Set();
      const opts=[];
      data.forEach(r=>{
        const a=r.address||{};
        const road=a.road||a.pedestrian||a.footway||a.street||'';
        if(!road||rulesVues.has(road))return;
        rulesVues.add(road);
        const suggestion=numSaisi+road;
        opts.push(`<div class="addr-opt" data-addr="${suggestion.replace(/"/g,'&quot;')}" style="cursor:pointer;padding:10px 12px;border-bottom:1px solid var(--brd);"><div style="font-weight:500;font-size:13px;">${suggestion}</div><div style="font-size:10px;color:var(--t2);margin-top:2px;">${r.display_name}</div></div>`);
      });
      dd.innerHTML=opts.length?opts.join(''):'<div class="addr-opt"><div class="addr-sub">Aucun r\u00e9sultat \u2014 saisie manuelle possible</div></div>';
      dd.style.display='block';
    }catch(e){dd.innerHTML='<div class="addr-opt"><div class="addr-sub">\u26a0\ufe0f Service indisponible \u2014 saisie manuelle</div></div>';dd.style.display='block';}
    spinner.style.display='none';
  },400);
}
function addrAutocomplete(q){
  const dd=document.getElementById('fa-dd');
  const spinner=document.getElementById('fa-spinner');
  const fa=document.getElementById('fa');
  if(!selC2){fa.placeholder='Sélectionnez d’abord une commune…';dd.style.display='none';return;}
  fa.placeholder='ex. 12 rue des Lilas';
  if(addrSelected&&q.trim()===addrSelectedValue)return;
  addrSelected=false;addrSelectedValue='';addrSelectedCoords=null;
  if(!q||q.trim().length<2){dd.style.display='none';return;}
  clearTimeout(addrTimer);
  if(addrRequest)addrRequest.abort();
  addrTimer=setTimeout(async function(){
    const searched=q.trim(),commune=selC2;
    addrRequest=new AbortController();
    spinner.style.display='inline';
    try{
      const results=await addressSuggestions(searched,commune,addrRequest.signal);
      if(fa.value.trim()!==searched||selC2!==commune)return;
      dd.innerHTML=addrOptionsHtml(results,commune,'data-addr');
      dd.style.display='block';
    }catch(e){
      if(!e||e.name!=='AbortError'){
        dd.innerHTML='<div class="addr-opt"><div class="addr-sub">⚠️ Service indisponible — saisie manuelle possible</div></div>';
        dd.style.display='block';
      }
    }finally{
      if(fa.value.trim()===searched)spinner.style.display='none';
    }
  },350);
}
function selectAddr(addr,latitude,longitude){
  const fa=document.getElementById('fa');
  fa.value=addr;
  document.getElementById('fa-dd').style.display='none';
  addrSelected=true;
  addrSelectedValue=addr;
  const hasCoordinates=latitude!==''&&longitude!==''&&latitude!=null&&longitude!=null;
  const lat=Number(latitude),lon=Number(longitude);
  addrSelectedCoords=hasCoordinates&&Number.isFinite(lat)&&Number.isFinite(lon)?[lat,lon]:null;
  ce('a');
  // Placer le curseur en fin de texte pour pouvoir compléter
  setTimeout(()=>{fa.focus();fa.setSelectionRange(fa.value.length,fa.value.length);},50);
}
// Gestion du dropdown adresse — délégation sur le conteneur
document.addEventListener('DOMContentLoaded',function(){
  const dd=document.getElementById('fa-dd');
  if(dd){
    // Sélection par clic ou touch sur n'importe quel enfant
    function pickAddr(e){
      const opt=e.target.closest('[data-addr]');
      if(opt){
        e.preventDefault();
        e.stopPropagation();
        selectAddr(opt.dataset.addr,opt.dataset.lat,opt.dataset.lon);
      }
    }
    dd.addEventListener('pointerdown',pickAddr);
  }
});

// ── Déconnexion automatique après inactivité en arrière-plan ──
// Si l'app reste en arrière-plan (quittée, autre app, écran verrouillé) plus
// longtemps que le délai configuré, l'utilisateur est déconnecté à son retour.
// Un retour rapide (réponse à un appel, photo…) ne déconnecte pas.
let _bgTimer=null,_bgHiddenAt=0;
function _getBgLogoutMs(){
  // Délai configurable (minutes) via ASTR_CONFIG.bgLogoutMin, défaut 15 min. 0 = désactivé.
  const min=(typeof ASTR_CONFIG!=='undefined'&&ASTR_CONFIG&&typeof ASTR_CONFIG.bgLogoutMin==='number')?ASTR_CONFIG.bgLogoutMin:15;
  return min>0?min*60*1000:0;
}
document.addEventListener('visibilitychange',function(){
  const ms=_getBgLogoutMs();
  if(document.hidden){
    // L'app passe en arrière-plan : mémoriser l'heure et armer le minuteur
    if(!_bgHiddenAt)_bgHiddenAt=Date.now();
    _persistSessionState({backgroundAt:_bgHiddenAt});
    if(ms>0 && CU && isSessionValid()){
      if(_bgTimer)clearTimeout(_bgTimer);
      const hiddenAt=_bgHiddenAt,token=SESSION_TOKEN;
      _bgTimer=setTimeout(function(){
        if(CU&&document.hidden&&_bgHiddenAt===hiddenAt&&SESSION_TOKEN===token&&Date.now()-hiddenAt>=ms){try{doLogout();}catch(e){}}
      },Math.max(0,ms-(Date.now()-hiddenAt)));
    }
  } else {
    // L'app revient au premier plan : annuler le minuteur en attente
    if(_bgTimer){clearTimeout(_bgTimer);_bgTimer=null;}
    // Ceinture-bretelles : sur iOS le minuteur peut être suspendu en arrière-plan.
    // On vérifie le temps réellement écoulé et on déconnecte si le délai est dépassé.
    if(ms>0 && _bgHiddenAt && CU && (Date.now()-_bgHiddenAt)>=ms){
      try{doLogout();}catch(e){}
      _bgHiddenAt=0;
      return;
    }
    _bgHiddenAt=0;
    _persistSessionState({backgroundAt:0});
  }
});
function _touchSessionActivity(){
  if(!CU||!isSessionValid()||document.hidden)return;
  if(Date.now()-_sessionLastPersist<30000)return;
  _persistSessionState({backgroundAt:0});
  const now=Date.now();
  const entry=LOGIN_HISTORY.find(function(item){return item&&item.id===SESSION_TOKEN;});
  if(entry){
    entry.lastSeenAt=new Date(now).toISOString();
    entry.actif=true;
    entry.hDeconnexion=null;
    if(now-_loginPresenceLastPush>=5*60*1000){
      _loginPresenceLastPush=now;
      if(typeof _jbEditLock!=='undefined')_jbEditLock=now;
      saveData(true);
    }
  }
}
['pointerdown','keydown','touchstart'].forEach(function(eventName){
  document.addEventListener(eventName,_touchSessionActivity,{passive:true});
});
window.setInterval(_touchSessionActivity,2*60*1000);
// Fermer le dropdown quand on clique ailleurs
document.addEventListener('click',function(e){
  const dd=document.getElementById('fa-dd');
  if(dd&&dd.style.display!=='none'&&!e.target.closest('#fa')&&!e.target.closest('#fa-dd')){
    dd.style.display='none';
  }
});

// ────────────────── COMMUNE ──────────────────
function comNom(c){return typeof c==='string'?c:c.nom;}
function comSec(c){return typeof c==='string'?'':c.secteur||'';}
function filtC(q){
  const dd=document.getElementById('cdd');const nq=nm(q);
  let list=q.trim()?COM.filter(c=>nm(comNom(c)).startsWith(nq)):[];
  if(!list.length&&q.trim())list=COM.filter(c=>nm(comNom(c)).includes(nq));
  if(!q.trim())list=COM.slice(0,30);
  if(!list.length){dd.style.display='none';return;}
  dd.innerHTML=list.slice(0,20).map(c=>{
    const nom=comNom(c);const sec=comSec(c);
    let d=escHtml(nom);
    if(q.trim()&&nm(nom).startsWith(nq))d='<strong>'+escHtml(nom.slice(0,q.length))+'</strong>'+escHtml(nom.slice(q.length));
    return '<div class="co" data-v="'+escHtml(nom)+'" onmousedown="sC(this.dataset.v,event)"><span class="commune-name">'+d+'</span>'+(sec?'<span class="commune-sector-badge">Secteur : '+escHtml(sec)+'</span>':'')+'</div>';
  }).join('');
  dd.style.display='block';cddi=-1;chkR(q);
}
function sC(v,e){
  if(e)e.preventDefault();selC2=v;
  document.getElementById('ci').value=v;
  document.getElementById('cdd').style.display='none';
  document.getElementById('ciw').style.display='none';
  document.getElementById('cs').style.display='flex';
  document.getElementById('cst').textContent=v;
  const commune=COM.find(function(c){return nm(comNom(c))===nm(v);});
  const sector=document.getElementById('csec');
  if(sector){const value=commune?comSec(commune):'';sector.textContent=value?'Secteur : '+value:'';sector.style.display=value?'inline-flex':'none';}
  ce('c');chkR(v);
}
function chkR(c){
  const exIv=IVS.filter(iv=>iv.s==='avis-passage'&&!iv._isPilip&&nm(iv.com)===nm(c));
  const exPilp=PILP_IVS.filter(iv=>iv.s==='avis-passage'&&nm(iv.com)===nm(c));
  const b=document.getElementById('rcb');
  const total=exIv.length+exPilp.length;
  if(total>0){b.style.display='flex';document.getElementById('rct').textContent=exIv.length+' avis de passage + '+exPilp.length+' avis PILP sur '+c;}
  else b.style.display='none';
}
function rc(){
  selC2=null;addrSelected=false;addrSelectedValue='';addrSelectedCoords=null;
  document.getElementById('ci').value='';
  document.getElementById('ciw').style.display='';
  document.getElementById('cs').style.display='none';
  document.getElementById('rcb').style.display='none';
  document.getElementById('fa').value='';
  document.getElementById('fa').placeholder='Sélectionnez d\'abord une commune…';
  document.getElementById('fa-dd').style.display='none';
  const deja=document.getElementById('deja-intervenu-alert');
  if(deja){deja.innerHTML='';deja.style.display='none';}
}
document.addEventListener('click',e=>{if(!e.target.closest('#cwr'))document.getElementById('cdd').style.display='none';});
document.addEventListener('keydown',e=>{
  const dd=document.getElementById('cdd');if(dd.style.display!=='block')return;
  const ops=dd.querySelectorAll('[data-v]');
  if(e.key==='ArrowDown'){cddi=Math.min(cddi+1,ops.length-1);ops.forEach((o,i)=>o.style.background=i===cddi?'var(--rl)':'');e.preventDefault();}
  else if(e.key==='ArrowUp'){cddi=Math.max(cddi-1,0);ops.forEach((o,i)=>o.style.background=i===cddi?'var(--rl)':'');e.preventDefault();}
  else if(e.key==='Enter'&&cddi>=0){sC(ops[cddi].getAttribute('data-v'),null);e.preventDefault();}
  else if(e.key==='Escape')dd.style.display='none';
});
function ce(f){const m={'a':'fa','r':'fr','t':'ft','c':'ci'};const el=document.getElementById(m[f]||f);if(el)el.classList.remove('err');const er=document.getElementById('e'+f);if(er)er.style.display='none';document.getElementById('vb2').style.display='none';}
function addAppelPhone(){
  const box=document.getElementById('appel-phones');if(!box)return;
  const row=document.createElement('div');row.className='appel-phone-row';
  const input=document.createElement('input');input.className='fi';input.type='tel';input.placeholder='Autre numéro';input.setAttribute('data-appel-phone','');input.addEventListener('input',()=>ce('t'));
  const remove=document.createElement('button');remove.type='button';remove.className='appel-phone-remove';remove.textContent='−';remove.title='Supprimer ce numéro';remove.setAttribute('aria-label','Supprimer ce numéro');remove.onclick=()=>row.remove();
  row.append(input,remove);box.appendChild(row);input.focus();
}
function getAppelPhones(){
  const seen=new Set();
  return [...document.querySelectorAll('#appel-phones [data-appel-phone]')].map(e=>e.value.trim()).filter(v=>v&&!seen.has(v)&&seen.add(v));
}
function reprendreAvisPassage(id){
  if(!hasRight('Prise d\'appel')){showToast('La reprise d’un avis est réservée à la prise d’appel.','warn');return;}
  const source=interventionById(id);
  if(!source||!source._avisEnAttente||source.s==='annulee'){
    showToast('Cet avis n’est plus en attente de rappel. Actualisez la liste.','warn');return;
  }
  showT('appel',document.getElementById('nav-appel'));
  appelResumeAvisId=id;
  selNat=String(source._natureAppelInitiale||source.n||'').replace(/\s*[—-]\s*PILP\s*$/i,'').trim();
  hoA=new Date();
  document.getElementById('bn').disabled=false;
  gS(2);
  sC(source.com);
  const base=interventionBaseAddressForDuplicate(source),parts=String(source.addr||'').split(/\s+—\s+/);
  document.getElementById('fa').value=formatInterventionStreetAddress(base);
  document.getElementById('fa2').value=source.addrComp||parts.slice(1).join(' — ');
  document.getElementById('fr').value=source.req||'';
  document.getElementById('fo').value=source.det||source.obs||'';
  const erpInput=document.getElementById('chk-erp');if(erpInput)erpInput.checked=!!source._erp;
  toggleErpUrgence();
  const priorityInput=document.getElementById('chk-prioritaire');if(priorityInput)priorityInput.checked=!!source._prioritaire;
  const priorityReason=document.getElementById('appel-priorite-motif');if(priorityReason)priorityReason.value=source._prioriteMotif||'';
  toggleAppelPriority();
  const phones=getInterventionPhones(source);
  if(phones.length)document.getElementById('ft').value=phones[0];
  phones.slice(1).forEach(function(phone){addAppelPhone();const fields=document.querySelectorAll('#appel-phones [data-appel-phone]');fields[fields.length-1].value=phone;});
  renderAdditionalRequesterFields('appel-extra-req',source._additionalRequesters||[]);
  if(Array.isArray(source._gpsCoordinates)&&source._gpsCoordinates.length===2){
    document.getElementById('fa-lat').value=source._gpsCoordinates[0];
    document.getElementById('fa-lon').value=source._gpsCoordinates[1];
  }
  addrSelectedCoords=Array.isArray(source._addressCoordinates)?source._addressCoordinates.slice():null;
  const primary=Array.isArray(source._nidsAppel)?source._nidsAppel[0]:null;
  const host=selNat==='Nid de frelons asiatiques'?'f':selNat==='Nid de guêpes et frelons'?'g':selNat==="Essaim d'abeilles"?'a':'';
  if(primary&&host){
    const group=document.getElementById(host==='g'?'lg':host==='f'?'lf':'la');
    let location=String(primary.localisation||'');
    let option=[...group.querySelectorAll('.smopt')].find(el=>el.getAttribute('onclick')?.includes("'"+location+"'"));
    if(!option&&location){option=[...group.querySelectorAll('.smopt')].find(el=>el.getAttribute('onclick')?.includes("'Autre'"));}
    if(option){sr(group.id,option,option.getAttribute('onclick')?.includes("'Autre'")?'Autre':location);if(option.getAttribute('onclick')?.includes("'Autre'")){const other=document.getElementById(host==='g'?'lg-autre-txt':host==='f'?'lf-autre-txt':'la-autre-txt');if(other)other.value=location;}}
    const height=document.getElementById(host==='g'?'hg-val':host==='f'?'hf-val':'ha-val');if(height)height.value=parseFloat(primary.hauteur)||'';
    const rain=document.querySelector('#sm-'+host+' [data-rain-value="'+rainCompatibilityState(primary.pluie)+'"]');if(rain)selectPrimaryNidRain(rain,rain.dataset.rainValue);
    if(host==='f'&&primary.taille){const size=[...document.querySelectorAll('#sm-f .szo')].find(el=>el.getAttribute('onclick')?.includes("'"+primary.taille+"'"));if(size)sz(size,primary.taille);}
    source._nidsAppel.slice(1).forEach(function(nid){
      addAppelExtraNid(host);
      const rows=document.querySelectorAll('#extra-nids-'+host+' .appel-extra-nid-row'),row=rows[rows.length-1];if(!row)return;
      const text=String(nid.nature||''),natureValue=/asiat/i.test(text)?'Frelons asiatiques':/europ/i.test(text)?'Frelons européens':/abeill/i.test(text)?'Abeilles':/gu[eê]p/i.test(text)?'Guêpes':text;
      const nature=[...row.querySelectorAll('[data-extra-nid-nature-choice]')].find(el=>el.getAttribute('onclick')?.includes("'"+natureValue+"'"));
      if(!nature){row.remove();return;}
      selectExtraNidOption(nature,'nature',natureValue);
      let location=[...row.querySelectorAll('[data-extra-nid-location-choice]')].find(el=>el.getAttribute('onclick')?.includes("'"+nid.localisation+"'"));
      if(!location)location=[...row.querySelectorAll('[data-extra-nid-location-choice]')].find(el=>el.getAttribute('onclick')?.includes("'Autre'"));
      if(location){const value=location.getAttribute('onclick')?.includes("'Autre'")?'Autre':nid.localisation;selectExtraNidOption(location,'location',value);if(value==='Autre'){const other=row.querySelector('[data-extra-nid-other]');if(other)other.value=nid.localisation||'';}}
      const height=row.querySelector('[data-extra-nid-height]');if(height)height.value=parseFloat(nid.hauteur)||'';
      const size=[...row.querySelectorAll('[data-extra-nid-size-choice]')].find(el=>el.getAttribute('onclick')?.includes("'"+nid.taille+"'"));if(size)selectExtraNidOption(size,'size',nid.taille);
      const rain=row.querySelector('[data-extra-nid-rain-choice="'+rainCompatibilityState(nid.pluie)+'"]');if(rain)selectExtraNidRain(rain,rainCompatibilityState(nid.pluie));
    });
  }
  const banner=document.getElementById('appel-reprise-avis');
  banner.style.display='block';
  banner.innerHTML='<strong>Reprise de l’avis '+escHtml(interventionDisplayCallNumber(source)||source.id)+'</strong><br>Adresse, contacts et informations préremplis. Vérifiez-les avec le requérant ; les disponibilités anciennes ne sont pas reprises.'+(isPilpIntervention(source)?'<br>Après validation, une nouvelle intervention PILP en attente sera créée. L’intervention d’origine restera terminée et liée à ce nouvel appel.':'')+'<label style="display:block;margin-top:8px;"><input type="checkbox" id="appel-reprise-verifie"> J’ai vérifié les informations avant le nouvel appel.</label>';
  window.scrollTo({top:0,behavior:'smooth'});
}
function finaliserAvisRappeles(avis,nouvelAppel,h){
  (avis||[]).forEach(function(source){
    if(!source||source.id===nouvelAppel.id||!source._avisEnAttente)return;
    source._avisEnAttente=false;source._avisRappele=true;source._avisRappelNouvelAppelId=nouvelAppel.id;
    source.rappels=(Number(source.rappels)||0)+1;
    if(isPilpIntervention(source)&&source.s==='avis-passage')source.s='terminee';
    if(!Array.isArray(source.tl))source.tl=[];
    // Un rappel ne constitue pas une nouvelle clôture de la fiche d'origine.
    // Son événement propre évite de la faire réapparaître parmi les terminées du jour.
    source.tl.push(Object.assign(mkTL('avis-rappel',h,CU.l),{note:'Rappel du requérant — nouvel appel '+(nouvelAppel._numApl||nouvelAppel.id)}));
    markOperationalInterventionDirty(source);
  });
  markOperationalInterventionDirty(nouvelAppel);
}
function resetAppelPhones(){
  const box=document.getElementById('appel-phones');if(!box)return;
  box.querySelectorAll('.appel-phone-row').forEach((row,i)=>{if(i>0)row.remove();});
  const first=document.getElementById('ft');if(first)first.value='';
}
function clearAppelAnimalsError(){const err=document.getElementById('appel-animals-error');if(err)err.style.display='none';}
function selectAppelAnimalOption(el,field,value){
  const row=el&&el.closest('.appel-animal-row');if(!row)return;
  row.querySelectorAll('[data-animal-field="'+field+'"]').forEach(function(option){option.classList.remove('sel');});
  el.classList.add('sel');
  if(field==='type')row.dataset.animalType=value;
  else row.dataset.animalSituation=value;
  toggleAppelAnimalPrecision(row);
  clearAppelAnimalsError();
}
function toggleAppelAnimalPrecision(source){
  const row=source&&source.classList&&source.classList.contains('appel-animal-row')?source:source&&source.closest('.appel-animal-row');
  const precision=row&&row.querySelector('[data-appel-animal-precision]');
  if(precision)precision.style.display=(row.dataset.animalType==='NAC'||row.dataset.animalType==='Autre')?'':'none';
}
function appelAnimalChoicesHtml(){
  return '<div class="appel-animal-section"><div class="smtit">Type d’animal</div><div class="appel-animal-options">'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="type" onclick="selectAppelAnimalOption(this,\'type\',\'Chien\')">🐕 Chien</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="type" onclick="selectAppelAnimalOption(this,\'type\',\'Chat\')">🐈 Chat</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="type" onclick="selectAppelAnimalOption(this,\'type\',\'Équidé\')">🐴 Équidé</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="type" onclick="selectAppelAnimalOption(this,\'type\',\'Bovin\')">🐄 Bovin</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="type" onclick="selectAppelAnimalOption(this,\'type\',\'NAC\')">🦎 NAC</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="type" onclick="selectAppelAnimalOption(this,\'type\',\'Autre\')">🐾 Autre</button>'
    +'</div></div><input class="fi" data-appel-animal-precision type="text" placeholder="Préciser le type d’animal…" style="display:none;margin-top:6px;"/>'
    +'<div class="appel-animal-section"><div class="smtit">Situation de l’animal</div><div class="appel-animal-options">'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="situation" onclick="selectAppelAnimalOption(this,\'situation\',\'Blessé\')">🩹 Blessé</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="situation" onclick="selectAppelAnimalOption(this,\'situation\',\'Piégé\')">🪤 Piégé</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="situation" onclick="selectAppelAnimalOption(this,\'situation\',\'Agressif\')">⚠️ Agressif</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="situation" onclick="selectAppelAnimalOption(this,\'situation\',\'Divagant VP\')">🛣️ Divagant VP</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="situation" onclick="selectAppelAnimalOption(this,\'situation\',\'Errant attrapé\')">🏠 Errant attrapé</button>'
    +'<button type="button" class="smopt appel-animal-choice" data-animal-field="situation" onclick="selectAppelAnimalOption(this,\'situation\',\'Autre\')">📋 Autre</button>'
    +'</div></div>';
}
function renumberAppelAnimals(){
  document.querySelectorAll('#appel-animals .appel-animal-row').forEach(function(row,index){
    const title=row.querySelector('.appel-animal-title');if(title)title.textContent='Animal '+(index+1);
    const remove=row.querySelector('.appel-animal-remove');if(remove)remove.style.display=index===0&&document.querySelectorAll('#appel-animals .appel-animal-row').length===1?'none':'';
  });
}
function addAppelAnimal(){
  const box=document.getElementById('appel-animals');if(!box)return;
  const row=document.createElement('div');row.className='appel-animal-row';
  row.innerHTML='<button type="button" class="appel-animal-remove" aria-label="Supprimer cet animal" title="Supprimer cet animal">×</button>'
    +'<div class="appel-animal-title"></div>'+appelAnimalChoicesHtml();
  row.querySelector('.appel-animal-remove').onclick=function(){row.remove();renumberAppelAnimals();};
  box.appendChild(row);renumberAppelAnimals();
  const firstChoice=row.querySelector('[data-animal-field="type"]');if(firstChoice)firstChoice.focus();
}
function getAppelAnimals(){
  return [...document.querySelectorAll('#appel-animals .appel-animal-row')].map(function(row){
    const type=row.dataset.animalType||'';
    const precision=row.querySelector('[data-appel-animal-precision]')?.value.trim()||'';
    const situation=row.dataset.animalSituation||'';
    return{type:type,precision:precision,situation:situation};
  }).filter(a=>a.type||a.precision||a.situation);
}
function validateAppelAnimals(){
  const isAnimal=selNat&&selNat.toLowerCase().includes('sauvetage et capture d');
  if(!isAnimal){clearAppelAnimalsError();return true;}
  const rows=[...document.querySelectorAll('#appel-animals .appel-animal-row')];
  const ok=rows.length>0&&rows.every(row=>!!row.dataset.animalType);
  const err=document.getElementById('appel-animals-error');if(err)err.style.display=ok?'none':'block';
  return ok;
}
function resetAppelAnimals(){
  const box=document.getElementById('appel-animals');if(!box)return;
  box.querySelectorAll('.appel-animal-row').forEach((row,index)=>{if(index>0)row.remove();});
  const row=box.querySelector('.appel-animal-row');
  if(row){delete row.dataset.animalType;delete row.dataset.animalSituation;row.querySelectorAll('.appel-animal-choice.sel').forEach(el=>el.classList.remove('sel'));const precision=row.querySelector('[data-appel-animal-precision]');if(precision){precision.value='';precision.style.display='none';}}
  clearAppelAnimalsError();renumberAppelAnimals();
}
function selectPrimaryNidRain(button,value){
  const box=button&&button.closest('.appel-primary-rain');if(!box)return;
  box.dataset.primaryNidRain=value||'inconnu';
  box.querySelectorAll('[data-rain-value]').forEach(function(choice){choice.classList.toggle('sel',choice===button);});
  const err=box.querySelector('[data-primary-nid-error]');if(err)err.style.display='none';
}
function setPrimaryNidRainDefault(groupId){
  const group=document.getElementById(groupId),box=group&&group.closest('.smbox')&&group.closest('.smbox').querySelector('.appel-primary-rain');if(!box)return;
  box.dataset.primaryNidRain='inconnu';
  box.querySelectorAll('[data-rain-value]').forEach(function(choice){choice.classList.toggle('sel',choice.dataset.rainValue==='inconnu');});
  const err=box.querySelector('[data-primary-nid-error]');if(err)err.style.display='none';
}
function selectExtraNidRain(button,value){
  const row=button&&button.closest('.appel-extra-nid-row');if(!row)return;
  row.dataset.rain=value||'inconnu';
  row.querySelectorAll('[data-extra-nid-rain-choice]').forEach(function(choice){choice.classList.toggle('sel',choice===button);});
}
function addAppelExtraNid(host){
  const box=document.getElementById('extra-nids-'+host);if(!box)return;
  const row=document.createElement('div');row.className='appel-extra-nid-row';
  row.style.cssText='background:#FFF7ED;border:1px solid #FDBA74;border-radius:9px;padding:9px;margin-top:8px;';
  row.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:7px;"><strong style="font-size:12px;color:#9A3412;">Nid supplémentaire</strong><button type="button" class="appel-phone-remove" title="Supprimer ce nid">−</button></div>'
    +'<div class="fgl">Nature *</div><div class="appel-extra-nid-options" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">'
    +'<button type="button" class="smopt" data-extra-nid-nature-choice onclick="selectExtraNidOption(this,\'nature\',\'Guêpes\')">🐝 Guêpes</button>'
    +'<button type="button" class="smopt" data-extra-nid-nature-choice onclick="selectExtraNidOption(this,\'nature\',\'Frelons européens\')">🐝 Frelons européens</button>'
    +'<button type="button" class="smopt" data-extra-nid-nature-choice onclick="selectExtraNidOption(this,\'nature\',\'Frelons asiatiques\')">🐝 Frelons asiatiques</button>'
    +'<button type="button" class="smopt" data-extra-nid-nature-choice onclick="selectExtraNidOption(this,\'nature\',\'Abeilles\')">🐝 Abeilles</button></div>'
    +'<div class="fgl">Localisation *</div><div class="appel-extra-nid-options" data-extra-nid-location-options style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;"><span style="font-size:11px;color:var(--t2);">Choisissez d’abord la nature.</span></div>'
    +'<div data-extra-nid-other-wrap style="display:none;margin-bottom:8px;"><input class="fi" data-extra-nid-other placeholder="Préciser la localisation…"></div>'
    +'<div data-extra-nid-height-wrap style="display:none;margin-bottom:8px;"><div class="fgl">Hauteur estimée</div><div class="urow"><input type="number" min="0" data-extra-nid-height placeholder="ex. 5"><span class="ul2">m</span></div></div>'
    +'<div data-extra-nid-size-wrap style="display:none;"><div class="fgl">Taille du nid (facultatif)</div><div style="display:flex;flex-wrap:wrap;gap:6px;">'
    +'<button type="button" class="smopt" data-extra-nid-size-choice onclick="selectExtraNidOption(this,\'size\',\'Petit\')">Petit</button><button type="button" class="smopt" data-extra-nid-size-choice onclick="selectExtraNidOption(this,\'size\',\'Moyen\')">Moyen</button><button type="button" class="smopt" data-extra-nid-size-choice onclick="selectExtraNidOption(this,\'size\',\'Gros\')">Gros</button><button type="button" class="smopt" data-extra-nid-size-choice onclick="selectExtraNidOption(this,\'size\',\'Inconnu\')">Inconnu</button></div>'
    +'</div><div style="margin-top:8px;"><div class="fgl">Exposition du nid aux précipitations</div><div style="display:flex;flex-wrap:wrap;gap:6px;"><button type="button" class="smopt" data-extra-nid-rain-choice="protege" onclick="selectExtraNidRain(this,\'protege\')">🏠 Protégé</button><button type="button" class="smopt" data-extra-nid-rain-choice="partiel" onclick="selectExtraNidRain(this,\'partiel\')">🌦️ Partiellement protégé</button><button type="button" class="smopt" data-extra-nid-rain-choice="expose" onclick="selectExtraNidRain(this,\'expose\')">🌧️ Exposé</button><button type="button" class="smopt sel" data-extra-nid-rain-choice="inconnu" onclick="selectExtraNidRain(this,\'inconnu\')">🔎 À confirmer</button></div></div>'
    +'<div class="ferr" data-extra-nid-error style="margin-top:5px;">Choisissez la nature et la localisation de ce nid.</div>';
  row.dataset.rain='inconnu';
  row.querySelector('button').onclick=function(){row.remove();};
  box.appendChild(row);
}
function selectExtraNidOption(button,field,value){
  const row=button.closest('.appel-extra-nid-row');if(!row)return;
  row.dataset[field]=value;
  row.querySelectorAll('[data-extra-nid-'+field+'-choice]').forEach(function(choice){choice.classList.toggle('sel',choice===button);});
  if(field==='nature')renderExtraNidLocationOptions(row,value);
  if(field==='location'){
    const other=row.querySelector('[data-extra-nid-other-wrap]');if(other)other.style.display=value==='Autre'?'':'none';
    const height=row.querySelector('[data-extra-nid-height-wrap]');if(height)height.style.display=extraNidNeedsHeight(row.dataset.nature,value)?'':'none';
    row.dataset.rain='inconnu';
    row.querySelectorAll('[data-extra-nid-rain-choice]').forEach(function(choice){choice.classList.toggle('sel',choice.dataset.extraNidRainChoice==='inconnu');});
  }
  const err=row.querySelector('[data-extra-nid-error]');if(err)err.style.display='none';
}
function extraNidLocationChoices(nature){
  if(nature==='Frelons asiatiques')return[['🌳','Arbre'],['🏠','Toiture'],['🧱','Mur'],['🐦','Nichoir'],['📋','Autre']];
  if(nature==='Abeilles')return[['🌳','Arbre'],['🌿','Haie'],['🧱','Mur'],['🏠','Toiture'],['📋','Autre']];
  return[['🌍','Sous terre'],['🏠','Toiture'],['🌳','Arbre/Haie'],['🧱','Mur'],['📋','Autre']];
}
function extraNidNeedsHeight(nature,location){
  if(nature==='Frelons asiatiques')return !!location;
  if(nature==='Abeilles')return ['Arbre','Haie','Mur','Toiture'].includes(location);
  return ['Toiture','Arbre/Haie','Mur'].includes(location);
}
function renderExtraNidLocationOptions(row,nature){
  row.dataset.location='';row.dataset.size='';
  const box=row.querySelector('[data-extra-nid-location-options]');
  if(box)box.innerHTML=extraNidLocationChoices(nature).map(function(choice){return '<button type="button" class="smopt" data-extra-nid-location-choice onclick="selectExtraNidOption(this,\'location\',\''+choice[1]+'\')">'+choice[0]+' '+choice[1]+'</button>';}).join('');
  const other=row.querySelector('[data-extra-nid-other-wrap]');if(other)other.style.display='none';
  const height=row.querySelector('[data-extra-nid-height-wrap]');if(height)height.style.display='none';
  const size=row.querySelector('[data-extra-nid-size-wrap]');if(size)size.style.display=nature==='Frelons asiatiques'?'':'none';
  row.querySelectorAll('[data-extra-nid-size-choice]').forEach(function(choice){choice.classList.remove('sel');});
}
function resetAppelNids(){
  ['g','f','a'].forEach(function(host){const box=document.getElementById('extra-nids-'+host);if(box)box.innerHTML='';});
  document.querySelectorAll('.appel-primary-rain').forEach(function(box){
    box.dataset.primaryNidRain='inconnu';
    box.querySelectorAll('[data-rain-value]').forEach(function(choice){choice.classList.toggle('sel',choice.dataset.rainValue==='inconnu');});
  });
}
function getAppelNids(){
  const result=[];
  const host=document.getElementById('sm-g')&&document.getElementById('sm-g').offsetParent!==null?'g':document.getElementById('sm-f')&&document.getElementById('sm-f').offsetParent!==null?'f':document.getElementById('sm-a')&&document.getElementById('sm-a').offsetParent!==null?'a':'';
  if(!host)return result;
  const group=document.getElementById(host==='g'?'lg':host==='f'?'lf':'la');
  const selected=group&&group.querySelector('.smopt.sel');
  if(selected){
    let localisation=selected.dataset.val||selected.textContent.trim();
    if(localisation==='Autre')localisation=((document.getElementById(host==='g'?'lg-autre-txt':host==='f'?'lf-autre-txt':'la-autre-txt')||{}).value||'Autre').trim();
    const nature=((document.getElementById('primary-nid-type-'+host)||{}).dataset||{}).nidNature||selNat||'Nature inconnue';
    const hauteur=((document.getElementById(host==='g'?'hg-val':host==='f'?'hf-val':'ha-val')||{}).value||'').trim();
    const rainBox=document.querySelector('#sm-'+host+' .appel-primary-rain');
    result.push({id:'nid-1',nature,localisation,hauteur:hauteur?hauteur+' m':'',taille:host==='f'?(nidSize||''):'',pluie:rainBox&&rainBox.dataset.primaryNidRain||'inconnu'});
  }
  document.querySelectorAll('#extra-nids-'+host+' .appel-extra-nid-row').forEach(function(row){
    const nature=row.dataset.nature||'';
    let localisation=row.dataset.location||'';
    if(localisation==='Autre')localisation=((row.querySelector('[data-extra-nid-other]')||{}).value||'Autre').trim();
    const hauteur=((row.querySelector('[data-extra-nid-height]')||{}).value||'').trim();
    const taille=row.dataset.size||'';
    result.push({id:'nid-'+(result.length+1),nature,localisation,hauteur:hauteur?hauteur+' m':'',taille,pluie:row.dataset.rain||'inconnu'});
  });
  return result;
}
function validateAppelNids(){
  let valid=true;
  const host=document.getElementById('sm-g')&&document.getElementById('sm-g').offsetParent!==null?'g':document.getElementById('sm-f')&&document.getElementById('sm-f').offsetParent!==null?'f':document.getElementById('sm-a')&&document.getElementById('sm-a').offsetParent!==null?'a':'';
  if(host){
    const group=document.getElementById(host==='g'?'lg':host==='f'?'lf':'la');
    const selected=group&&group.querySelector('.smopt.sel');
    const rainBox=document.querySelector('#sm-'+host+' .appel-primary-rain');
    const rain=rainBox&&rainBox.dataset.primaryNidRain||'';
    const rainValid=['protege','partiel','expose','inconnu'].includes(rainCompatibilityState(rain));
    if(rainBox){
      let err=rainBox.querySelector('[data-primary-nid-error]');
      if(!err){err=document.createElement('div');err.className='ferr';err.setAttribute('data-primary-nid-error','');err.textContent='Choisissez la localisation et indiquez obligatoirement l’exposition du nid aux précipitations.';rainBox.appendChild(err);}
      err.style.display=selected&&rainValid?'none':'block';
    }
    if(!selected||!rainValid)valid=false;
  }
  document.querySelectorAll('.appel-extra-nid-row').forEach(function(row){
    const nature=row.dataset.nature||'';
    let location=row.dataset.location||'';
    if(location==='Autre')location=((row.querySelector('[data-extra-nid-other]')||{}).value||'').trim();
    const rain=row.dataset.rain||'';
    const err=row.querySelector('[data-extra-nid-error]');
    const rainValid=['protege','partiel','expose','inconnu'].includes(rainCompatibilityState(rain));
    if(err){err.textContent='Choisissez la nature, la localisation et l’exposition aux précipitations de ce nid.';err.style.display=nature&&location&&rainValid?'none':'block';}
    if(!nature||!location||!rainValid)valid=false;
  });
  return valid;
}
function appelNaturePrioritaire(nids){
  return (nids||[]).some(function(nid){return /frelons? asiatiques?/i.test(String(nid&&nid.nature||''));})?'Nid de frelons asiatiques':selNat;
}
function nidAppelLabel(nid,index){
  if(!nid)return'Nid '+(index+1);
  return 'Nid '+(index+1)+' — '+[nid.nature,nid.localisation,nid.hauteur,nid.taille,rainCompatibilityText(nid.pluie)].filter(Boolean).join(' · ');
}
function rainCompatibilityState(value){
  const state=String(value||'').toLowerCase();
  if(state==='possible')return'protege';
  if(state==='impossible')return'expose';
  return ['protege','partiel','expose'].includes(state)?state:'inconnu';
}
function rainCompatibilityText(value){
  const state=rainCompatibilityState(value);
  return state==='protege'?'Nid protégé':state==='partiel'?'Nid partiellement protégé':state==='expose'?'Nid exposé':'À confirmer sur place';
}
function interventionRainSummary(iv){
  if(isPilpIntervention(iv))return null;
  const nids=interventionNids(iv);
  if(!nids.length)return null;
  const states=nids.map(function(nid){return rainCompatibilityState(nid&&nid.pluie);});
  const protectedCount=states.filter(function(state){return state==='protege';}).length;
  const partialCount=states.filter(function(state){return state==='partiel';}).length;
  const exposedCount=states.filter(function(state){return state==='expose';}).length;
  const unknown=states.length-protectedCount-partialCount-exposedCount;
  if(unknown)return{state:'inconnu',label:states.length>1?'Protection de certains nids à confirmer':'À confirmer sur place',icon:'❔'};
  if(protectedCount===states.length)return{state:'protege',label:'Nid protégé',icon:'🏠'};
  if(partialCount===states.length)return{state:'partiel',label:'Nid partiellement protégé',icon:'🌦️'};
  if(exposedCount===states.length)return{state:'expose',label:'Nid exposé',icon:'🌧️'};
  return{state:'mixte',label:'Exposition variable selon les nids',icon:'🌦️'};
}
function interventionRainBadgeHTML(iv){
  const summary=interventionRainSummary(iv);if(!summary)return'';
  const palette={protege:['#DCFCE7','#166534'],expose:['#FEE2E2','#991B1B'],partiel:['#E0F2FE','#075985'],mixte:['#E0F2FE','#075985'],inconnu:['#FEF3C7','#92400E']}[summary.state];
  return '<span style="padding:2px 6px;border-radius:6px;background:'+palette[0]+';color:'+palette[1]+';font-weight:600;">'+summary.icon+' '+escHtml(summary.label)+'</span>';
}
function canEditRainCompatibility(iv){
  if(isPilpIntervention(iv))return false;
  if(!iv||iv.s==='terminee')return isAdminModeActive();
  return isAdminModeActive()||(typeof canCurrentUserManageOperationalOptions==='function'&&canCurrentUserManageOperationalOptions(iv));
}
function interventionRainCardHTML(iv){
  const summary=interventionRainSummary(iv);if(!summary)return'';
  const nids=interventionNids(iv);
  const details=nids.length>1?nids.map(function(nid,index){return '<div style="font-size:11px;margin-top:4px;"><strong>Nid '+(index+1)+'</strong> · '+escHtml(nid.nature||iv.n||'Nid')+' : '+escHtml(rainCompatibilityText(nid.pluie))+'</div>';}).join(''):'';
  return '<div class="mr"><div class="ml">Exposition aux précipitations</div><div class="mv2">'+interventionRainBadgeHTML(iv)+details+(canEditRainCompatibility(iv)?'<div><button class="btn sm" style="font-size:10px;padding:3px 8px;margin-top:7px;" onclick="showRainCompatibilityModal(\''+iv.id+'\')">✏️ Corriger après reconnaissance</button></div>':'')+'</div></div>';
}
function selectRainCompatibilityEdit(button,value){
  const row=button&&button.closest('[data-rain-edit-row]');if(!row)return;
  row.dataset.rainEditValue=rainCompatibilityState(value);
  row.querySelectorAll('[data-rain-edit-choice]').forEach(function(choice){choice.classList.toggle('sel',choice===button);});
}
function showRainCompatibilityModal(ivId){
  const iv=interventionById(ivId);if(!iv||!canEditRainCompatibility(iv)){showToast('Modification réservée au chef d’agrès responsable et aux administrateurs.','warn');return;}
  const nids=interventionNids(iv);
  document.getElementById('mt').textContent='Exposition du nid aux précipitations';
  document.getElementById('mi').textContent=iv.n+' — '+iv.com;
  document.getElementById('mb').innerHTML='<div style="font-size:12px;color:var(--t2);margin-bottom:10px;">Indiquez si le nid et la zone de traitement sont réellement protégés de la pluie. Cette information ne décrit pas la difficulté de l’intervention.</div>'
    +nids.map(function(nid,index){const state=rainCompatibilityState(nid.pluie);return '<div data-rain-edit-row data-rain-edit-value="'+state+'" style="background:var(--bg);border:1px solid var(--brd);border-radius:9px;padding:10px;margin-bottom:8px;"><div style="font-size:12px;font-weight:700;margin-bottom:7px;">'+(nids.length>1?'Nid '+(index+1)+' — ':'')+escHtml([nid.nature,nid.localisation].filter(Boolean).join(' · ')||iv.n)+'</div><div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="smopt '+(state==='protege'?'sel':'')+'" data-rain-edit-choice onclick="selectRainCompatibilityEdit(this,\'protege\')">🏠 Protégé</button><button type="button" class="smopt '+(state==='partiel'?'sel':'')+'" data-rain-edit-choice onclick="selectRainCompatibilityEdit(this,\'partiel\')">🌦️ Partiellement protégé</button><button type="button" class="smopt '+(state==='expose'?'sel':'')+'" data-rain-edit-choice onclick="selectRainCompatibilityEdit(this,\'expose\')">🌧️ Exposé</button><button type="button" class="smopt '+(state==='inconnu'?'sel':'')+'" data-rain-edit-choice onclick="selectRainCompatibilityEdit(this,\'inconnu\')">🔎 À confirmer</button></div></div>';}).join('')
    +'<div class="brow"><button class="btn pr" onclick="saveRainCompatibility(\''+ivId+'\')">💾 Enregistrer</button><button class="btn" onclick="oM(\''+ivId+'\')">Annuler</button></div>';
  document.getElementById('mo').style.display='flex';
}
function saveRainCompatibility(ivId){
  const iv=interventionById(ivId);if(!iv||!canEditRainCompatibility(iv)){showToast('Modification non autorisée.','warn');return;}
  if(!Array.isArray(iv._nidsAppel)||!iv._nidsAppel.length)iv._nidsAppel=interventionNids(iv).map(function(nid,index){return Object.assign({},nid,{id:nid.id||'nid-'+(index+1)});});
  const rows=[...document.querySelectorAll('[data-rain-edit-row]')];
  iv._nidsAppel.forEach(function(nid,index){nid.pluie=rainCompatibilityState(rows[index]&&rows[index].dataset.rainEditValue);});
  if(!Array.isArray(iv.tl))iv.tl=[];
  iv.tl.push({s:'information',h:getH(N()),who:CU&&CU.l||'',note:'Exposition aux précipitations mise à jour : '+interventionRainSummary(iv).label});
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true);refreshOperationalInterventionViews();rAccueil();oM(ivId);showToast('Exposition aux précipitations enregistrée.','success');
}
function clearReqAvailabilityError(){const err=document.getElementById('req-dispo-error');if(err)err.style.display='none';}
function reqAvailabilityPeriodRows(){return[...document.querySelectorAll('#req-dispo-periods [data-req-dispo-period]')];}
function addReqAvailabilityPeriod(){
  const box=document.getElementById('req-dispo-periods');if(!box)return;
  const row=document.createElement('div');row.className='appel-dispo-period';row.setAttribute('data-req-dispo-period','');
  row.innerHTML='<div class="appel-dispo-period-grid"><div><div class="fgl">État</div><select class="fi" data-req-dispo-state onchange="toggleReqAvailability(this)"><option value="">Non précisé</option><option value="disponible">Disponible</option><option value="indisponible">Indisponible</option></select></div>'
    +'<div><div class="fgl">Jour concerné <span class="req">*</span></div><div class="appel-day-row"><input class="fi" type="date" data-req-dispo-day onchange="clearReqAvailabilityError()"/><button type="button" class="appel-phone-remove" data-req-dispo-remove aria-label="Supprimer cette disponibilité" title="Supprimer cette disponibilité">−</button></div></div></div>'
    +'<div class="appel-dispo-period-grid appel-dispo-time-grid"><div><div class="fgl">Précision horaire</div><select class="fi" data-req-dispo-mode onchange="toggleReqAvailability(this)" disabled><option value="journee">Toute la journée</option><option value="avant">Avant une heure</option><option value="entre">Entre deux heures</option><option value="apres">Après une heure</option></select></div>'
    +'<div data-req-dispo-hours style="display:none;"><div class="fgl" data-req-dispo-h1-label>Horaire</div><div class="appel-dispo-hours-row"><input class="fi" type="time" data-req-dispo-h1 onchange="clearReqAvailabilityError()"/><div data-req-dispo-h2-wrap style="display:none;"><input class="fi" type="time" data-req-dispo-h2 aria-label="Heure de fin" onchange="clearReqAvailabilityError()"/></div></div></div></div>';
  row.querySelector('[data-req-dispo-remove]').addEventListener('click',function(){row.remove();clearReqAvailabilityError();});
  box.appendChild(row);row.querySelector('[data-req-dispo-state]').focus();clearReqAvailabilityError();
}
function addReqAvailabilityDay(){addReqAvailabilityPeriod();}
function getReqAvailabilityDays(){return reqAvailabilityPeriodRows().map(row=>row.querySelector('[data-req-dispo-day]')?.value||'').filter(Boolean);}
function formatReqAvailabilityDay(value){
  if(!value)return'';
  const d=new Date(value+'T12:00:00');
  return isNaN(d.getTime())?value:d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
}
function resetReqAvailability(){
  const rows=reqAvailabilityPeriodRows();rows.slice(1).forEach(row=>row.remove());
  const first=rows[0];if(first){
    const state=first.querySelector('[data-req-dispo-state]'),day=first.querySelector('[data-req-dispo-day]'),mode=first.querySelector('[data-req-dispo-mode]'),h1=first.querySelector('[data-req-dispo-h1]'),h2=first.querySelector('[data-req-dispo-h2]');
    if(state)state.value='';if(day)day.value='';if(mode)mode.value='journee';if(h1)h1.value='';if(h2)h2.value='';toggleReqAvailability(first);
  }
  clearReqAvailabilityError();
}
function toggleReqAvailability(source){
  const row=source?.closest?.('[data-req-dispo-period]')||source||reqAvailabilityPeriodRows()[0];if(!row)return;
  const state=row.querySelector('[data-req-dispo-state]')?.value||'';
  const mode=row.querySelector('[data-req-dispo-mode]')?.value||'journee';
  const hours=row.querySelector('[data-req-dispo-hours]'),second=row.querySelector('[data-req-dispo-h2-wrap]'),label=row.querySelector('[data-req-dispo-h1-label]'),modeSelect=row.querySelector('[data-req-dispo-mode]');
  if(modeSelect)modeSelect.disabled=!state;
  if(hours)hours.style.display=state&&['avant','entre','apres'].includes(mode)?'block':'none';
  if(second)second.style.display=mode==='entre'?'':'none';
  const hoursRow=row.querySelector('.appel-dispo-hours-row');if(hoursRow)hoursRow.classList.toggle('single',mode!=='entre');
  if(label)label.textContent=mode==='avant'?'Avant':mode==='apres'?'Après':'À partir de';
  clearReqAvailabilityError();
}
function readReqAvailabilityPeriods(){
  return reqAvailabilityPeriodRows().map(function(row){return{
    state:row.querySelector('[data-req-dispo-state]')?.value||'',day:row.querySelector('[data-req-dispo-day]')?.value||'',mode:row.querySelector('[data-req-dispo-mode]')?.value||'journee',
    h1:row.querySelector('[data-req-dispo-h1]')?.value||'',h2:row.querySelector('[data-req-dispo-h2]')?.value||''
  };});
}
function reqAvailabilityPeriodLabel(period){
  const horaire=period.mode==='avant'?' avant '+period.h1:period.mode==='entre'?' entre '+period.h1+' et '+period.h2:period.mode==='apres'?' après '+period.h1:' toute la journée';
  return(period.state==='indisponible'?'Indisponible':'Disponible')+' le '+formatReqAvailabilityDay(period.day)+horaire;
}
function getReqAvailability(){
  const periods=readReqAvailabilityPeriods().filter(p=>p.state&&p.day);if(!periods.length)return null;
  const states=[...new Set(periods.map(p=>p.state))],first=periods[0];
  return{state:states.length===1?states[0]:'mixte',days:periods.map(p=>p.day),mode:first.mode,h1:first.h1,h2:first.h2,periods,label:periods.map(reqAvailabilityPeriodLabel).join(' ; ')};
}
function readInterventionGpsFields(latitudeValue,longitudeValue){
  const latText=String(latitudeValue||'').trim().replace(',','.'),lonText=String(longitudeValue||'').trim().replace(',','.');
  if(!latText&&!lonText)return {valid:true,coordinates:null};
  if(!latText||!lonText)return {valid:false,coordinates:null};
  const latitude=Number(latText),longitude=Number(lonText);
  return Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180
    ?{valid:true,coordinates:[latitude,longitude]}:{valid:false,coordinates:null};
}
function validateReqAvailability(){
  const periods=readReqAvailabilityPeriods(),started=periods.filter(p=>p.state||p.day||p.h1||p.h2);let message='';
  for(let i=0;i<started.length&&!message;i++){
    const p=started[i],prefix=started.length>1?'Disponibilité '+(i+1)+' : ':'';
    if(!p.state)message=prefix+'préciser si le requérant est disponible ou indisponible.';
    else if(!p.day)message=prefix+'renseigner le jour concerné.';
    else if(['avant','entre','apres'].includes(p.mode)&&!p.h1)message=prefix+"renseigner l'horaire.";
    else if(p.mode==='entre'&&!p.h2)message=prefix+"renseigner l'heure de fin.";
    else if(p.mode==='entre'&&p.h2<=p.h1)message=prefix+"l'heure de fin doit être après l'heure de début.";
  }
  const err=document.getElementById('req-dispo-error');if(err){err.textContent=message;err.style.display=message?'block':'none';}
  return!message;
}
function toggleErpUrgence(){
  const checked=!!document.getElementById('chk-erp')?.checked;
  const msg=document.getElementById('erp-urgence-msg');if(msg)msg.style.display=checked?'block':'none';
}
function toggleAppelPriority(){
  const checked=!!document.getElementById('chk-prioritaire')?.checked;
  const wrap=document.getElementById('appel-priorite-wrap');if(wrap)wrap.style.display=checked?'':'none';
  validateAppelPriority();
}
function validateAppelPriority(){
  const checked=!!document.getElementById('chk-prioritaire')?.checked;
  const motif=document.getElementById('appel-priorite-motif');
  const valid=!checked||!!motif?.value.trim();
  const error=document.getElementById('appel-priorite-error');if(error)error.style.display=valid?'none':'block';
  if(motif)motif.setAttribute('aria-invalid',valid?'false':'true');
  return valid;
}
function getInterventionPhones(iv){
  const vals=Array.isArray(iv&&iv.tels)&&iv.tels.length?iv.tels:iv&&iv.tel?[iv.tel]:[];
  return [...new Set(vals.map(v=>String(v||'').trim()).filter(Boolean))];
}
function vF(){let ok=true;[['a','ea'],['r','er'],['t','et']].forEach(([id,eid])=>{const el=document.getElementById('f'+id);if(!el.value.trim()){ok=false;el.classList.add('err');document.getElementById(eid).style.display='block';}});if(!selC2){ok=false;document.getElementById('ci').classList.add('err');document.getElementById('ec').style.display='block';}if(!validateReqAvailability())ok=false;if(!validateAppelAnimals())ok=false;if(!validateAppelNids())ok=false;if(!validateAppelPriority())ok=false;if(!ok)document.getElementById('vb2').style.display='block';return ok;}

// ────────────────── ENREGISTRER APPEL ──────────────────
// Capture les détails contextuels saisis dans les sous-menus de la prise d'appel.
// Lit uniquement les sous-menus visibles et les sélections actives, sans rien casser.
function _captureAppelDetails(){
  const d={};
  const txt=(id)=>{const e=document.getElementById(id);return e&&e.value?e.value.trim():'';};
  const selOf=(grpId)=>{const g=document.getElementById(grpId);if(!g)return'';const s=g.querySelector('.smopt.sel');if(!s)return'';return (s.dataset.val!==undefined&&s.dataset.val!=='')?s.dataset.val:s.textContent.replace(/^[^\w\u00C0-\u017F]+/,'').trim();};
  const vis=(id)=>{const e=document.getElementById(id);return e&&e.offsetParent!==null;};
  // Guêpes (sm-g) : localisation + hauteur
  if(vis('sm-g')){
    const loc=selOf('lg');if(loc)d['Localisation du nid']=loc==='Autre'?(txt('lg-autre-txt')||'Autre'):loc;
    const hg=txt('hg-val');if(hg)d['Hauteur']=hg+' m';
  }
  // Frelons (sm-f) : localisation + hauteur + taille
  if(vis('sm-f')){
    const loc=selOf('lf');if(loc)d['Localisation du nid']=loc==='Autre'?(txt('lf-autre-txt')||'Autre'):loc;
    const hf=txt('hf-val');if(hf)d['Hauteur']=hf+' m';
    if(nidSize)d['Taille du nid']=nidSize;
  }
  const nids=getAppelNids();
  if(nids.length)d['Nids à traiter']=nids.map(function(nid,index){return nidAppelLabel(nid,index);}).join(' ; ');
  // Essaim abeilles (sm-a) : localisation
  if(vis('sm-a')){
    const loc=selOf('la');if(loc)d['Localisation de l\u2019essaim']=loc==='Autre'?(txt('la-autre-txt')||'Autre'):loc;
  }
  // Animaux (sm-n) : type + situation
  if(vis('sm-n')){
    const animals=getAppelAnimals();
    if(animals.length)d['Animaux à prendre en charge']=animals.map(function(a,index){
      const type=(a.type==='Autre'||a.type==='NAC')&&a.precision?a.type+' ('+a.precision+')':a.type;
      return(index+1)+'. '+type+(a.situation?' — '+a.situation:'');
    }).join(' ; ');
  }
  // Inondation (sm-e) : hauteur + surface + volume
  if(vis('sm-e')){
    const he=txt('he'),se=txt('se');
    if(he)d['Hauteur d\u2019eau']=he+' m';
    if(se)d['Surface']=se+' m\u00b2';
    if(he&&se&&!isNaN(parseFloat(he))&&!isNaN(parseFloat(se)))d['Volume estim\u00e9']=(parseFloat(he)*parseFloat(se)).toFixed(1)+' m\u00b3';
  }
  const reqDispo=getReqAvailability();
  if(reqDispo)d['Disponibilité du requérant']=reqDispo.label;
  if(document.getElementById('chk-erp')?.checked)d['Établissement recevant du public']='Oui — prioritaire';
  if(document.getElementById('chk-prioritaire')?.checked)d['Priorité signalée']=document.getElementById('appel-priorite-motif').value.trim();
  return Object.keys(d).length?d:null;
}

let _appelEnrInFlight=false;
function _appelFormSnapshot(){
  const fields=Array.from(document.querySelectorAll('#tab-appel input, #tab-appel textarea, #tab-appel select'));
  return JSON.stringify([selNat,selC2,appelResumeAvisId,
    fields.map(function(field){return [field.id,field.value,field.checked];}),
    getAppelNids(),getAppelAnimals()]);
}
async function _appelQueueCreatedRecord(type,record,caserne){
  if(!USE_RECORDS)return null;
  const rowId=_rcId(caserne,type,record.id);
  const saved=await _rcOutboxPutRows([{id:rowId,caserne:caserne,type:type,data:record,deleted:false}]);
  if(!saved)throw new Error('Appel non enregistré : stockage local indisponible. Le formulaire est conservé ; réessayez sans le fermer.');
  _rcServerReceipts.delete(rowId);
  _rcPendingDirty.add(rowId);
  _rcDirtyGeneration++;
  _rcPersistPendingDirty();
  return rowId;
}
function _appelWatchServerReceipt(banner,rowId,successHtml,pendingHtml,displayId){
  banner.style.display='block';
  banner.style.background=rowId?'#FFFBEB':'';
  banner.style.color=rowId?'#92400E':'';
  banner.innerHTML=rowId?pendingHtml:successHtml;
  banner.dataset.agaiCallRecordId=rowId||'';
  if(!rowId){setTimeout(function(){if(banner.dataset.agaiCallRecordId==='')banner.style.display='none';},5000);return;}
  const started=Date.now();
  const queueOwner=_rcQueueOwner,login=CU&&CU.l;
  let warned=false;
  function check(){
    if(banner.dataset.agaiCallRecordId!==rowId)return;
    if(_rcQueueOwner!==queueOwner||!CU||CU.l!==login){banner.style.display='none';banner.dataset.agaiCallRecordId='';return;}
    if(_rcServerReceipts.has(rowId)){
      _rcServerReceipts.delete(rowId);
      banner.style.background='';banner.style.color='';
      banner.innerHTML=successHtml;
      showToast((displayId?'Appel '+escHtml(displayId)+' ':'Appel ')+'confirmé par le serveur.','success',5000);
      if(typeof rI==='function')try{rI();}catch(error){console.warn('[AGAI] Rafraîchissement de la liste des appels impossible :',error);}
      if(typeof rPilp==='function')try{rPilp();}catch(error){console.warn('[AGAI] Rafraîchissement PILP impossible :',error);}
      setTimeout(function(){if(banner.dataset.agaiCallRecordId===rowId){banner.style.display='none';banner.dataset.agaiCallRecordId='';}},5000);
      return;
    }
    if(!warned&&Date.now()-started>=10000){
      warned=true;
      banner.innerHTML='⚠️ Appel conservé sur cet appareil, non confirmé par le serveur. Ne le ressaisissez pas ; vérifiez le badge de synchronisation.';
      showToast('Appel en attente de synchronisation — ne le ressaisissez pas.','warn');
    }
    setTimeout(check,Date.now()-started<120000?1000:10000);
  }
  setTimeout(check,1000);
}
async function enr(){
  if(_appelEnrInFlight){showToast('Enregistrement déjà en cours.','warn');return;}
  if(!vF())return;
  const avisCible=appelResumeAvisId?interventionById(appelResumeAvisId):null;
  if(appelResumeAvisId&&(!avisCible||!avisCible._avisEnAttente||avisCible.s==='annulee')){showToast('Cet avis a déjà été traité. Actualisez la liste avant de reprendre un appel.','warn');return;}
  if(avisCible&&!document.getElementById('appel-reprise-verifie')?.checked){showToast('Vérifiez les informations reprises avec le requérant.','warn');return;}
  const gps=readInterventionGpsFields(document.getElementById('fa-lat')?.value,document.getElementById('fa-lon')?.value);
  const gpsError=document.getElementById('fa-gps-error');if(gpsError)gpsError.style.display=gps.valid?'none':'block';
  if(!gps.valid)return;
  const h=hoA?getH(hoA):getH(N());
  let annee=new Date().getFullYear();
  const addrBase=formatInterventionStreetAddress(document.getElementById('fa').value),addrComp=document.getElementById('fa2').value.trim(),addr=addrComp?addrBase+' — '+addrComp:addrBase,com=selC2;
  document.getElementById('fa').value=addrBase;
  const pilpDirect=!!(avisCible&&isPilpIntervention(avisCible))||!!(document.getElementById('chk-pilp-direct')&&document.getElementById('chk-pilp-direct').checked);
  // Avis en attente de rappel pour CETTE adresse et CE type : le requérant rappelle.
  const _adr=document.getElementById('fa')?document.getElementById('fa').value.trim():'';
  const nidsAppel=getAppelNids();
  const natureAppel=appelNaturePrioritaire(nidsAppel);
  if(document.getElementById('chk-pilp-direct')?.checked&&natureAppel==='Nid de frelons asiatiques'){
    const declaredHeight=pilpHeightNumber((nidsAppel[0]||{}).hauteur);
    if(!Number.isFinite(declaredHeight)||declaredHeight<=0){
      showToast('Indiquez la hauteur déclarée du nid avant de classer directement en PILP. La reconnaissance reste non réalisée.','warn');return;
    }
  }
  const activeDuplicate=findActiveDuplicateIntervention(natureAppel,addrBase,com);
  if(activeDuplicate){
    showActiveDuplicateCallModal(activeDuplicate);
    return;
  }
  const exIv=avisCible?(isPilpIntervention(avisCible)?[]:[avisCible]):findMatchingPendingAvisPassages(IVS,_adr,natureAppel,com).filter(iv=>!iv._isPilip);
  const exPilp=avisCible?(isPilpIntervention(avisCible)?[avisCible]:[]):findMatchingPendingAvisPassages(PILP_IVS,_adr,natureAppel,com);
  // Seul l'appel reçoit son numéro ici. Les numéros d'intervention sont attribués au passage En cours.
  _appelEnrInFlight=true;
  const aplContext='appel-'+CURRENT_CASERNE_ID;
  const sessionCaserne=CURRENT_CASERNE_ID,sessionLogin=CU&&CU.l;
  let queuedCallId=null;
  try{
  const formSnapshot=_appelFormSnapshot();
  const allocation=await allocateNewApl('appel',aplContext);
  if(CURRENT_CASERNE_ID!==sessionCaserne||!CU||CU.l!==sessionLogin){
    showToast('La session a changé. Recommencez cet appel.','warn');return;
  }
  if(_appelFormSnapshot()!==formSnapshot||!vF()){
    showToast('Le formulaire a changé pendant la numérotation. Vérifiez-le et réessayez.','warn');return;
  }
  const numApl=allocation.apl;
  annee=Number(numApl.slice(4,8));
  let det=document.getElementById('fo').value.trim();
  const appelDetails=_captureAppelDetails();
  const tels=getAppelPhones();
  const reqDispo=getReqAvailability();
  const additionalRequesters=readAdditionalRequesterFields('appel-extra-req');
  const erp=!!document.getElementById('chk-erp')?.checked;
  const prioritaire=!!document.getElementById('chk-prioritaire')?.checked;
  const prioriteMotif=prioritaire?document.getElementById('appel-priorite-motif').value.trim():'';
  const animauxAppel=getAppelAnimals();
  if(pilpDirect&&natureAppel==='Nid de frelons asiatiques'){
    const primaryNid=nidsAppel[0]||{};
    const primaryHeight=pilpHeightNumber(primaryNid.hauteur);
    const newPilp={
      id:nextPilpId(annee),ivRef:null,_numApl:numApl,_aplReservationKey:allocation.actionKey,
      // Aucun numéro d'intervention tant que la PILP reste en attente.
      n:'Nid de frelons asiatiques — PILP',addr,_addrBase:addrBase,_addressCoordinates:addrSelectedCoords?addrSelectedCoords.slice():null,_gpsCoordinates:gps.coordinates,com,h,
      req:document.getElementById('fr').value.trim(),tel:tels[0]||'',tels,_additionalRequesters:additionalRequesters,reqDispo,_nidsAppel:nidsAppel,_erp:erp,_prioritaire:prioritaire,_prioriteMotif:prioriteMotif,_urgence:erp||prioritaire,
      op:CU.l,localisation:primaryNid.localisation||null,hauteur:Number.isFinite(primaryHeight)?primaryHeight:null,reconnaissanceFaite:false,_pilpReconnaissanceChef:null,axeTir:null,_axeTirEtat:'a-verifier',_pilpPeriode:'a-determiner',_pilpPeriodePrecision:'',_pilpPlanningUpdatedAt:Date.now(),_pilpPlanningUpdatedBy:CU.l,obs:det,
      _appelDetails:Object.assign({},appelDetails||{},{'Hauteur déclarée':Number.isFinite(primaryHeight)?primaryHeight+' m':'Non renseignée','Reconnaissance':'Non réalisée'}),
      // Une PILP en attente reste libre : l'opérateur qui prend l'appel
      // n'est pas automatiquement le chef d'agrès ni le tireur.
      s:'en-attente',agr:null,tireur:null,rappels:exIv.length+exPilp.length,
      avisIds:exIv.concat(exPilp).map(iv=>iv.id),tl:[mkTL('en-attente',h,CU.l)]
    };
    const queuedId=queuedCallId=await _appelQueueCreatedRecord('pilp',newPilp,sessionCaserne);
    if(CURRENT_CASERNE_ID!==sessionCaserne||!CU||CU.l!==sessionLogin)throw new Error('Session modifiée pendant la conservation de l’appel');
    incCallCounter();
    PILP_IVS.unshift(newPilp);
    finaliserAvisRappeles(exIv.concat(exPilp),newPilp,h);
    if(CD())CD().pilpIvs=PILP_IVS;
    if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
    const cm=document.getElementById('cm');
    _appelWatchServerReceipt(cm,queuedId,
      '&#x1F3AF; PILP enregistrée — <strong>'+escHtml(newPilp.id)+'</strong><br><span style="font-family:monospace;font-size:11px;">'+escHtml(numApl)+'</span>',
      '⏳ PILP conservée sur cet appareil — confirmation serveur en cours.',numApl);
    saveData(true);
    clearAplCreationActionKey('appel',aplContext);
    rF();rI();rAccueil();gS(1);
    showToast('PILP '+escHtml(numApl)+' conservée localement ; confirmation serveur en cours.','info',5000);
    return;
  }
  // Enregistrement normal — id = numéro APL, numéro INT attribué à la clôture
  const newIv={id:makeInterventionRecordId(numApl),_numApl:numApl,_aplReservationKey:allocation.actionKey,
    n:natureAppel,_natureAppelInitiale:selNat,addr,_addrBase:addrBase,_addressCoordinates:addrSelectedCoords?addrSelectedCoords.slice():null,_gpsCoordinates:gps.coordinates,com,h,op:CU.l,s:'en-attente',det,eng:null,_sdis:document.getElementById('chk-sdis')?.checked||false,_erp:erp,_prioritaire:prioritaire,_prioriteMotif:prioriteMotif,_urgence:erp||prioritaire,_animauxAppel:animauxAppel,_nidsAppel:nidsAppel,
    req:document.getElementById('fr').value.trim(),tel:tels[0]||'',tels,_additionalRequesters:additionalRequesters,reqDispo,
    obs:'',agr:null,rappels:exIv.length+exPilp.length,avisIds:exIv.concat(exPilp).map(iv=>iv.id),_appelDetails:appelDetails,
    tl:[mkTL('en-attente',h,CU.l)]};
  const queuedId=queuedCallId=await _appelQueueCreatedRecord('iv',newIv,sessionCaserne);
  if(CURRENT_CASERNE_ID!==sessionCaserne||!CU||CU.l!==sessionLogin)throw new Error('Session modifiée pendant la conservation de l’appel');
  incCallCounter();
  IVS.unshift(newIv);
  finaliserAvisRappeles(exIv.concat(exPilp),newIv,h);
  if(CD())CD().ivs=IVS;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true); // push immédiat : sinon un pull peut écraser le nouvel appel avant sauvegarde
  clearAplCreationActionKey('appel',aplContext);
  const cm=document.getElementById('cm');
  _appelWatchServerReceipt(cm,queuedId,`✅ Appel enregistré — <strong>${escHtml(numApl)}</strong>
    <br><span style="font-family:monospace;font-size:11px;">&#x1F4C5; ${h} | ${CU.l}</span>
    <br><button class="btn sm" style="margin-top:6px;font-size:11px;color:#E24B4A;" onclick="annulerAppel('${newIv.id}')">✕ Annuler cet appel</button>`,
    '⏳ Appel conservé sur cet appareil — confirmation serveur en cours.',numApl);
  // Réinitialiser immédiatement le formulaire pour prendre un nouvel appel
  rF();rI();rAccueil();
  gS(1);
  showToast('Appel '+escHtml(numApl)+' conservé localement ; confirmation serveur en cours.','info',5000);
  }catch(error){showToast(queuedCallId
    ?'Appel conservé dans la file de synchronisation. Ne le ressaisissez pas ; vérifiez le badge Sync.'
    :error&&error.message||'Appel non enregistré : numéro APL indisponible.','warn');}
  finally{_appelEnrInFlight=false;}
}
function annulerAppel(ivId){
  const iv=IVS.find(v=>v.id===ivId);
  if(!iv||iv.s!=='en-attente')return;
  document.getElementById('mt').textContent='Annuler l’appel';
  document.getElementById('mi').textContent=iv._numApl||ivId;
  document.getElementById('mb').innerHTML=`<div>
    <div style="font-size:13px;margin-bottom:10px;">Motif d’annulation <span style="color:#E24B4A;">*</span></div>
    <textarea class="fta" id="cancel-appel-motif" placeholder="ex. Faux appel, requérant a raccroché, doublon…" style="height:70px;"></textarea>
    <div style="font-size:11px;color:var(--t2);margin:8px 0 12px;">ℹ️ L’appel sera archivé et rester dans l’historique.</div>
    <div class="brow">
      <button class="btn sm" style="background:#888;color:#fff;border-color:#888;" onclick="confirmerAnnulationAppel('${ivId}')">Confirmer l’annulation</button>
      <button class="btn pr sm" onclick="cM()">Conserver</button>
    </div>
  </div>`;
  document.getElementById('cm').style.display='none';
  openModalAtTop('cancel-appel-motif');
}
function confirmerAnnulationAppel(ivId){
  const iv=IVS.find(v=>v.id===ivId);
  if(!iv)return;
  const motif=document.getElementById('cancel-appel-motif')?.value.trim();
  if(!motif){document.getElementById('cancel-appel-motif').style.borderColor='#E24B4A';return;}
  iv.s='annulee';
  iv._annuleAppel=true; // marquer comme annulation au stade appel
  pushTL(iv,'annulee',CU.l);
  iv.tl[iv.tl.length-1].note='Appel annulé : '+motif;
  if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();
  saveData(true); // push immédiat : changement de statut partagé, sinon l'annulation est écrasée au prochain pull
  cM();rF();gS(1);rI();rAccueil();
}
function rF(){
  appelResumeAvisId=null;
  const resumeBanner=document.getElementById('appel-reprise-avis');if(resumeBanner){resumeBanner.style.display='none';resumeBanner.innerHTML='';}
  selNat=null;selC2=null;hoA=null;nidSize=null;addrSelected=false;addrSelectedValue='';addrSelectedCoords=null;
  _natureLastTapLabel='';_natureLastTapAt=0;
  document.getElementById('bn').disabled=true;
  document.getElementById('sn').value='';
  ['fa','fa2','fa-lat','fa-lon','fr','fo'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  renderAdditionalRequesterFields('appel-extra-req',[]);
  const gpsError=document.getElementById('fa-gps-error');if(gpsError)gpsError.style.display='none';
  resetAppelPhones();
  resetReqAvailability();
  resetAppelAnimals();
  resetAppelNids();
  document.getElementById('fa').placeholder='Sélectionnez d’abord une commune…';
  document.getElementById('fa-dd').style.display='none';
  ['sm-g','sm-f','sm-a','sm-n','sm-e'].forEach(id=>{const e=document.getElementById(id);if(e)e.style.display='none';});
  ['hg-val','hf-val','lf-autre-txt','lg-autre-txt','he','se'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  ['hgb','hfb','lfab','lgab','laab','tapb','vb3'].forEach(id=>{const e=document.getElementById(id);if(e)e.style.display='none';});
  document.querySelectorAll('.smopt.sel,.szo.sel').forEach(o=>o.classList.remove('sel'));
  rc();rNatures(NAT);
  document.getElementById('rcb').style.display='none';
  document.getElementById('pilp-appel-chk').style.display='none';
  const pc=document.getElementById('chk-pilp-direct');if(pc)pc.checked=false;
  const cm=document.getElementById('cm');if(cm&&!cm.dataset.agaiCallRecordId)cm.style.display='none';
  const sdis=document.getElementById('chk-sdis');if(sdis)sdis.checked=false;
  const erp=document.getElementById('chk-erp');if(erp)erp.checked=false;
  toggleErpUrgence();
  const priority=document.getElementById('chk-prioritaire');if(priority)priority.checked=false;
  const reason=document.getElementById('appel-priorite-motif');if(reason)reason.value='';
  toggleAppelPriority();
}
function updateH(){document.getElementById('hv').textContent=hoA?getH(hoA):getH(N());}
function cpH(){const v=document.getElementById('hv').textContent;if(navigator.clipboard)navigator.clipboard.writeText(v).catch(()=>{});const b=document.querySelector('.cpbtn');if(b){b.textContent='✅';setTimeout(()=>b.textContent='&#x1F4CB; Copier',1500);}}
