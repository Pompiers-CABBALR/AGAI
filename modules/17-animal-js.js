// === MODULE: animal.js ===
// ═══════════════════════════════════════════════════════════
// PRISE EN CHARGE ANIMAL — Formulaire + PDF + Mail
// ═══════════════════════════════════════════════════════════

function getPrisesEnChargeAnimal(iv){
  if(!iv)return[];
  if(Array.isArray(iv._prisesEnCharge))return iv._prisesEnCharge;
  if(iv._priseEnCharge&&Object.keys(iv._priseEnCharge).length){
    iv._prisesEnCharge=[iv._priseEnCharge];
    return iv._prisesEnCharge;
  }
  const animaux=Array.isArray(iv._animauxAppel)?iv._animauxAppel:[];
  iv._prisesEnCharge=animaux.map(function(animal,index){
    const type=animal.type||'';
    return{ficheId:'AN-'+(index+1),espece:type==='Chien'||type==='Chat'?type:'Autre',race:type&&type!=='Chien'&&type!=='Chat'?(animal.precision||type):'',etat:animal.situation||'',_brouillon:true};
  });
  if(!iv._prisesEnCharge.length)iv._prisesEnCharge=[{ficheId:'AN-1',_brouillon:true}];
  return iv._prisesEnCharge;
}
function showPrisesEnChargeManager(ivId){
  const iv=IVS.find(function(v){return v.id===ivId;});if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La prise en charge animale'))return;
  const fiches=getPrisesEnChargeAnimal(iv);
  document.getElementById('mt').textContent='Prises en charge des animaux';
  document.getElementById('mi').textContent=iv.n+' — '+iv.com;
  document.getElementById('mb').innerHTML='<div style="font-size:12px;color:var(--t2);margin-bottom:10px;">Une fiche distincte doit être complétée pour chaque animal.</div>'
    +'<div style="display:flex;flex-direction:column;gap:8px;">'
    +fiches.map(function(f,index){
      const titre=(f.espece||f.race||'Animal')+(f.race&&f.espece!=='Autre'?' — '+f.race:'');
      return'<div style="border:1px solid var(--brd);border-radius:10px;padding:10px;background:#fff;display:flex;align-items:center;gap:8px;">'
        +'<div style="flex:1;min-width:0;"><div style="font-size:13px;font-weight:700;">Fiche '+(index+1)+' — '+escHtml(titre)+'</div>'
        +'<div style="font-size:11px;color:var(--t2);">'+(f._brouillon?'À compléter':'Enregistrée')+(f.telephone?' · '+escHtml(f.telephone):'')+'</div></div>'
        +'<button class="btn sm" onclick="showPriseEnChargeModal(\''+ivId+'\','+index+')">✏️ Ouvrir</button>'
        +(fiches.length>1?'<button class="btn sm danger" onclick="deletePriseEnChargeAnimal(\''+ivId+'\','+index+')">🗑️</button>':'')
        +'</div>';
    }).join('')
    +'</div><button class="btn sm" style="width:100%;margin-top:10px;color:#E67E22;border-color:#E67E22;" onclick="addPriseEnChargeAnimal(\''+ivId+'\')">＋ Nouvelle fiche animal</button>';
  prepareAnimalModal(false);
  openModalAtTop();
}
function addPriseEnChargeAnimal(ivId){
  const iv=IVS.find(function(v){return v.id===ivId;});if(!iv)return;
  const fiches=getPrisesEnChargeAnimal(iv),index=fiches.length;
  fiches.push({ficheId:'AN-'+(index+1),_brouillon:true});saveData();
  showPriseEnChargeModal(ivId,index);
}
function deletePriseEnChargeAnimal(ivId,index){
  const iv=IVS.find(function(v){return v.id===ivId;});if(!iv)return;
  confirmModal('Supprimer cette fiche de prise en charge ?',function(){
    const fiches=getPrisesEnChargeAnimal(iv);fiches.splice(index,1);saveData();showPrisesEnChargeManager(ivId);
  });
}
function showPriseEnChargeModal(ivId,ficheIndex) {
  const iv = IVS.find(function(v){return v.id===ivId;});if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La prise en charge animale'))return;
  if(ficheIndex===undefined||ficheIndex===null){showPrisesEnChargeManager(ivId);return;}
  const fiches=getPrisesEnChargeAnimal(iv);
  ficheIndex=Math.max(0,Number(ficheIndex)||0);
  const cas = CC();
  const saved = fiches[ficheIndex] || {};
  const today = new Date();
  const dateDefault = today.getFullYear()+'-'+pad(today.getMonth()+1)+'-'+pad(today.getDate());
  const heureDefault = pad(today.getHours())+':'+pad(today.getMinutes());
  // Mémoriser la première heure d'ouverture si pas encore renseigné
  if(!saved.heureOuverture) {
    saved.heureOuverture = heureDefault;
    fiches[ficheIndex]=saved;
    saveData();
  }
  const heureInit = saved.heureOuverture || heureDefault;

  document.getElementById('mt').textContent = 'Prise en charge animal — fiche '+(ficheIndex+1);
  document.getElementById('mi').textContent = iv.n + ' \u2014 ' + iv.com;
  document.getElementById('mb').innerHTML =
    '<div class="pec-form-scroll">'
    // Renseignements administratifs
    + '<div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--t2);margin-bottom:8px;letter-spacing:.04em;">Renseignements administratifs</div>'
    + '<div class="pec-form-grid">'
    + '<div class="fg"><div class="fgl">Date intervention</div><input class="fi" id="pec-date" type="date" value="'+(saved.date||dateDefault)+'"/></div>'
    + '<div class="fg"><div class="fgl">Heure</div><input class="fi" id="pec-heure" type="time" value="'+(saved.heure||heureInit)+'"/></div>'
    + '</div>'
    + '<div class="pec-two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">'
    + '<div class="fg"><div class="fgl">Nom du requérant</div><input class="fi" id="pec-requerant" type="text" value="'+escHtml(saved.requerant||iv.req||'')+'" placeholder="Nom"/></div>'
    + '<div class="fg"><div class="fgl">Numéro de téléphone</div><input class="fi" id="pec-telephone" type="tel" value="'+escHtml(saved.telephone||iv.tel||'')+'" placeholder="06 XX XX XX XX"/></div>'
    + '</div>'
    + '<div class="fg"><div class="fgl">Adresse intervention</div><input class="fi" id="pec-adresse" type="text" value="'+(saved.adresse||iv.addr||iv.adr||'')+'"/></div>'
    + '<div class="fg"><div class="fgl">Commune</div><input class="fi" id="pec-commune" type="text" value="'+(saved.commune||iv.com||'')+'"/></div>'

    // Description animal
    + '<div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--t2);margin:10px 0 8px;letter-spacing:.04em;">Description de l\'animal</div>'
    + '<div class="pec-form-grid">'
    + '<div class="fg"><label class="fgl" for="pec-espece">Type d’animal</label>'
    + '<select class="fi" id="pec-espece" onchange="pecSpeciesChanged()">'+pecSpeciesOptions(saved.espece||'Chien')+'</select></div>'
    + '<div class="fg"><div class="fgl">Sexe</div>'
    + '<div class="pec-choice-row" style="margin-top:4px;">'
    + '<label style="display:flex;align-items:center;gap:4px;font-size:13px;cursor:pointer;"><input type="radio" name="pec-sexe" value="M" '+(saved.sexe==='M'?'checked':'')+' style="accent-color:var(--red);"> Mâle</label>'
    + '<label style="display:flex;align-items:center;gap:4px;font-size:13px;cursor:pointer;"><input type="radio" name="pec-sexe" value="F" '+(saved.sexe==='F'?'checked':'')+' style="accent-color:var(--red);"> Femelle</label>'
    + '<label style="display:flex;align-items:center;gap:4px;font-size:13px;cursor:pointer;"><input type="radio" name="pec-sexe" value="Inconnu" '+(saved.sexe==='Inconnu'||!saved.sexe?'checked':'')+' style="accent-color:var(--red);"> Inconnu</label>'
    + '</div></div>'
    + '</div>'
    + '<div class="pec-form-grid">'
    + '<div class="fg"><label class="fgl" for="pec-race">Race ou type apparent</label>'
    + '<input class="fi" id="pec-race" type="text" value="'+escHtml(saved.race||'')+'" placeholder="Ex. Labrador, croisé, non déterminé" oninput="pecRaceChanged()"/>'
    + '<button type="button" class="pec-catalog-toggle" onclick="pecToggleCatalog(\'race\')">🔎 Choisir une race · voir les photos</button>'
    + pecCatalogPanel('race')+'</div>'
    + '<div class="fg"><label class="fgl" for="pec-couleur">Couleur ou robe</label>'
    + '<input class="fi" id="pec-couleur" type="text" value="'+escHtml(saved.couleur||'')+'" placeholder="Ex. Sable, bai, pie noire"/>'
    + '<button type="button" class="pec-catalog-toggle" onclick="pecToggleCatalog(\'couleur\')">🎨 Choisir une robe · voir les photos</button>'
    + pecCatalogPanel('couleur')+'</div>'
    + '</div>'
    + '<div class="fg"><div class="fgl">N° identification (puce/tatouage)</div><input class="fi" id="pec-identification" type="text" value="'+(saved.identification||'')+'"/></div>'

    // Statut animal
    + '<div class="fg"><div class="fgl" style="margin-bottom:6px;">Statut de l\'animal</div>'
    + '<div style="display:flex;flex-direction:column;gap:4px;">'
    + ['Errant','Gravement blessé','Décédé','Dangereux (sauf chiens de 1ère catégorie)','Gardes sociales'].map(function(s){
        const chk = saved.statuts && saved.statuts.includes(s);
        return '<label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;">'
          +'<input type="checkbox" name="pec-statut" value="'+s+'" '+(chk?'checked':'')+' style="accent-color:var(--red);width:15px;height:15px;"> '+s+'</label>';
      }).join('')
    + '<div id="pec-proprio-bloc" style="'+(saved.statuts&&saved.statuts.includes('Gardes sociales')?'':'display:none;')+'">'
    + '<input class="fi" id="pec-proprio" type="text" placeholder="Nom du propriétaire" value="'+(saved.proprietaire||'')+'"/></div>'
    + '</div></div>'

    // État sanitaire
    + '<div class="fg"><div class="fgl">État sanitaire et comportement</div>'
    + '<textarea class="fi" id="pec-etat" rows="2" style="resize:vertical;">'+(saved.etat||'')+'</textarea></div>'

    // Destination
    + '<div class="fg"><div class="fgl" style="margin-bottom:6px;">Animal déposé</div>'
    + '<div class="pec-choice-row" style="gap:16px;">'
    + '<label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;"><input type="checkbox" id="pec-fourriere" '+(saved.fourriere?'checked':'')+' style="accent-color:var(--red);width:15px;height:15px;"> À la fourrière</label>'
    + '<label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;"><input type="checkbox" id="pec-veterinaire" '+(saved.veterinaire?'checked':'')+' style="accent-color:var(--red);width:15px;height:15px;"> Chez le vétérinaire</label>'
    + '</div></div>'

    // Mail vétérinaire si coché
    + '<div id="pec-vet-email-bloc" style="'+(saved.veterinaire?'':'display:none;')+'">'
    + '<div class="fg"><div class="fgl">Email du vétérinaire</div><input class="fi" id="pec-vet-email" type="email" placeholder="veterinaire@exemple.fr" value="'+(saved.vetEmail||'')+'"/></div>'
    + '</div>'

    // Boutons
    + '<div class="brow" style="margin-top:12px;flex-wrap:wrap;gap:6px;">'
    + (canOpenInterventionPdfOnThisDevice()?'<button class="btn sm" style="background:#185FA5;color:#fff;" onclick="previewPriseEnCharge(\''+ivId+'\','+ficheIndex+')">&#x1F5A8; Aperçu PDF</button>':desktopOnlyInterventionPdfMessageHTML())
    + '<button class="btn sm" style="background:#E67E22;color:#fff;" onclick="envoyerPriseEnCharge(\''+ivId+'\','+ficheIndex+')">&#x2709;&#xFE0F; Envoyer</button>'
    + '<button class="btn sm" onclick="savePriseEnCharge(\''+ivId+'\','+ficheIndex+')">&#x1F4BE; Sauvegarder</button>'
    + '<button class="btn sm" onclick="showPrisesEnChargeManager(\''+ivId+'\')">← Toutes les fiches</button>'
    + '</div></div>';

  prepareAnimalModal(true);
  openModalAtTop();
  registerMobileModalFields(document.querySelector('#mb .pec-form-scroll'));

  // Listeners dynamiques
  setTimeout(function(){
    document.querySelectorAll('input[name="pec-statut"]').forEach(function(cb){
      cb.addEventListener('change', function(){
        const pecProprio = document.getElementById('pec-proprio-bloc');
        const gardesSociales = document.querySelector('input[name="pec-statut"][value="Gardes sociales"]');
        if(pecProprio && gardesSociales) pecProprio.style.display = gardesSociales.checked ? '' : 'none';
      });
    });
    const cbVet = document.getElementById('pec-veterinaire');
    if(cbVet) cbVet.addEventListener('change', function(){
      const bloc = document.getElementById('pec-vet-email-bloc');
      if(bloc) bloc.style.display = cbVet.checked ? '' : 'none';
    });
  }, 100);
}


// Données d'aide prise en charge animal
const PEC_RACES = {
  'Chien': ['Berger Allemand','Berger Belge','Border Collie','Bouledogue Français','Boxer','Briard','Caniche','Cavalier King Charles','Chihuahua','Cocker Spaniel','Dalmatien','Golden Retriever','Husky Sibérien','Jack Russell','Labrador','Malinois','Pitbull','Rottweiler','Shih Tzu','Yorkshire','Croisé / Sans race'],
  'Chat':  ['Bengal','Birman','British Shorthair','Chartreux','Européen','Maine Coon','Persan','Ragdoll','Siamois','Sphynx','Croisé / Sans race'],
  'Autre': ['Non identifié']
};
const PEC_COULEURS = {
  'Chien': ['Noir','Blanc','Fauve','Brun / Marron','Gris','Beige / Crème','Roux','Bicolore noir et blanc','Bicolore fauve et noir','Tricolore','Arlequin','Merle','Tigré'],
  'Chat':  ['Noir','Blanc','Gris / Bleu','Roux / Orange','Crème','Tabby (rayé)','Bicolore noir et blanc','Bicolore roux et blanc','Tricolore (calico)','Écaille de tortue'],
  'Autre': ['Noir','Blanc','Gris','Brun','Roux','Beige','Multicolore']
};

function ouvrirGaleriePec(type) {
  const especeEl = document.querySelector('input[name="pec-espece"]:checked');
  const espece = especeEl ? especeEl.value : 'Chien';
  const inputId = type==='race' ? 'pec-race' : 'pec-couleur';
  const titre = type==='race' ? 'Races — '+espece : 'Couleurs — '+espece;

  const RACES = {
    'Chien': ['Berger Allemand','Berger Belge Malinois','Border Collie','Bouledogue Français','Boxer','Caniche','Chihuahua','Cocker Spaniel','Golden Retriever','Husky Sibérien','Jack Russell','Labrador','Rottweiler','Yorkshire Terrier','Croisé'],
    'Chat':  ['Bengal','British Shorthair','Chartreux','Européen commun','Maine Coon','Persan','Ragdoll','Siamois','Croisé'],
    'Autre': ['Inconnu']
  };
  const COULEURS = {
    'Chien': ['Chien noir','Chien blanc','Chien fauve','Chien brun marron','Chien gris','Chien beige crème','Chien roux','Chien bicolore noir blanc','Chien bicolore fauve noir','Chien tricolore','Chien tigré bringé'],
    'Chat':  ['Chat noir','Chat blanc','Chat gris bleu','Chat roux orange','Chat crème beige','Chat tabby rayé','Chat bicolore noir blanc','Chat tricolore calico','Chat écaille tortue'],
    'Autre': ['Animal noir','Animal blanc','Animal gris','Animal brun','Animal roux','Animal multicolore']
  };
  const NOMS_COULEURS = {
    'Chien': ['Noir','Blanc','Fauve','Brun / Marron','Gris','Beige / Crème','Roux','Bicolore noir et blanc','Bicolore fauve et noir','Tricolore','Tigré / Bringé'],
    'Chat':  ['Noir','Blanc','Gris / Bleu','Roux / Orange','Crème / Beige','Tabby rayé','Bicolore noir et blanc','Tricolore calico','Écaille de tortue'],
    'Autre': ['Noir','Blanc','Gris','Brun','Roux','Multicolore']
  };

  const searchTerms = type==='race' ? (RACES[espece]||RACES['Chien']) : (COULEURS[espece]||COULEURS['Chien']);
  const noms = type==='race' ? searchTerms : (NOMS_COULEURS[espece]||NOMS_COULEURS['Chien']);

  let cards = '';
  searchTerms.forEach(function(q, i){
    const nom = noms[i] || q;
    const url = 'https://www.google.com/search?tbm=isch&q='+encodeURIComponent(q+' animal domestique');
    cards += '<div class="card">'
      +'<a href="'+url+'" target="_blank" class="card-img-link">'
      +'<div class="card-img">'
      +'<div style="font-size:11px;color:#555;text-align:center;padding:8px;">🔍<br>Voir photos<br><em style=\"font-size:10px;color:#888;\">'+q+'</em></div>'
      +'</div></a>'
      +'<div class="card-label">'+nom+'</div>'
      +'<button class="card-btn" data-nom="'+nom+'">✓ Choisir</button>'
      +'</div>';
  });

  const html = '<!DOCTYPE html><html><head><meta charset=\"UTF-8\"><title>'+titre+'</title>'
    +'<style>*{box-sizing:border-box;margin:0;padding:0;}'
    +'body{font-family:Calibri,Arial,sans-serif;background:#f4f4f4;padding:14px;}'
    +'h2{font-size:15px;font-weight:700;color:#222;margin-bottom:4px;}'
    +'.sub{font-size:11px;color:#666;margin-bottom:10px;}'
    +'.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;}'
    +'.card{background:#fff;border:1px solid #ddd;border-radius:8px;overflow:hidden;display:flex;flex-direction:column;}'
    +'.card-img-link{text-decoration:none;}'
    +'.card-img{height:80px;background:#EFF6FF;border-bottom:1px solid #BFDBFE;display:flex;align-items:center;justify-content:center;}'
    +'.card-img:hover{background:#DBEAFE;}'
    +'.card-label{padding:5px 6px;font-size:11px;font-weight:600;text-align:center;flex:1;display:flex;align-items:center;justify-content:center;line-height:1.3;}'
    +'.card-btn{background:#C0392B;color:#fff;border:none;padding:6px;font-size:11px;font-weight:700;cursor:pointer;width:100%;}'
    +'.card-btn:hover{background:#922B21;}'
    +'</style>'
    +'<base target=\"_blank\">'
    +'</head><body>'
    +'<h2>'+titre+'</h2>'
    +'<div class="sub">🔍 Clic sur la carte = voir photos Google Images. ✓ Choisir = remplir le champ.</div>'
    +'<div class="grid">'+cards+'</div>'
    +'<script>'
    +'document.querySelectorAll(".card-btn").forEach(function(btn){'
    +'  btn.addEventListener("click",function(){'
    +'    var val=this.getAttribute("data-nom");'
    +'    try{window.parent.document.getElementById("'+inputId+'").value=val;'
    +'    window.parent.closeIframeModal();}catch(e){alert("Sélectionné: "+val);}'
    +'  });'
    +'});'
    +'<\/script>'
    +'</body></html>';

  openIframeModal(html);
}

function togglePecAide(type) {
  const div = document.getElementById('pec-'+type+'-aide');
  if(!div) return;
  const visible = div.style.display !== 'none';
  if(visible) { div.style.display='none'; return; }
  // Récupérer l'espèce sélectionnée
  const especeEl = document.querySelector('input[name="pec-espece"]:checked');
  const espece = especeEl ? especeEl.value : 'Chien';
  const data = type==='race' ? (PEC_RACES[espece]||PEC_RACES['Chien']) : (PEC_COULEURS[espece]||PEC_COULEURS['Chien']);
  const chips = document.getElementById('pec-'+type+'-chips');
  if(chips) {
    chips.innerHTML = data.map(function(v) {
      return '<span onclick="pecChipClick(\''+type+'\',\''+v.replace(/'/g,"\\'")+'\')" style="cursor:pointer;background:#fff;border:1px solid #93C5FD;border-radius:12px;padding:2px 8px;font-size:10px;color:#1E40AF;white-space:nowrap;">'+v+'</span>';
    }).join('');
  }
  div.style.display = 'block';
}
function pecChipClick(type, val) {
  const el = document.getElementById('pec-'+type);
  if(el) el.value = val;
  const div = document.getElementById('pec-'+type+'-aide');
  if(div) div.style.display='none';
}

// Catalogue d'essai : les valeurs restent du texte libre dans les fiches existantes.
// Les photos CC0 sont des exemples illustratifs, jamais une preuve de race.
const PEC_TYPES = [
  ['Chiens et chats', ['Chien','Chat']],
  ['Animaux d’élevage', ['Bovin','Ovin','Caprin','Porcin']],
  ['Équidés', ['Cheval','Âne']],
  ['NAC', ['Lapin','Furet','Cobaye','Hamster','Oiseau','Reptile']],
  ['Autre', ['Autre']]
];
const PEC_RACE_CATALOG = {
  Chien: ['Akita Inu','American Staffordshire Terrier','Beagle','Berger allemand','Berger australien','Berger belge Malinois','Bichon frisé','Border Collie','Bouledogue français','Boxer','Braque allemand','Briard','Cane Corso','Caniche','Cavalier King Charles','Chihuahua','Cocker Spaniel anglais','Dalmatien','Épagneul breton','Golden Retriever','Husky sibérien','Jack Russell Terrier','Labrador','Rottweiler','Saint-Bernard','Shih Tzu','Spitz allemand','Teckel','Terre-Neuve','Yorkshire Terrier','Croisé / type apparent','Non déterminé'],
  Chat: ['Abyssin','Bengal','British Shorthair','Chartreux','Européen','Maine Coon','Norvégien','Persan','Ragdoll','Sacré de Birmanie','Siamois','Sphynx','Croisé / type apparent','Non déterminé'],
  Bovin: ['Aubrac','Blonde d’Aquitaine','Charolaise','Holstein','Limousine','Montbéliarde','Normande','Salers','Simmental française','Croisé / type apparent','Non déterminé'],
  Ovin: ['Berrichon du Cher','Île-de-France','Lacaune','Mérinos d’Arles','Suffolk','Croisé / type apparent','Non déterminé'],
  Caprin: ['Alpine','Anglo-nubienne','Poitevine','Saanen','Croisé / type apparent','Non déterminé'],
  Porcin: ['Duroc','Large White','Landrace français','Piétrain','Croisé / type apparent','Non déterminé'],
  Cheval: ['Arabe','Camargue','Connemara','Frison','Haflinger','Percheron','Pur-sang','Selle français','Shetland','Trotteur français','Croisé / type apparent','Non déterminé'],
  Âne: ['Âne de Provence','Âne du Cotentin','Baudet du Poitou','Grand noir du Berry','Croisé / type apparent','Non déterminé'],
  Lapin: ['Bélier','Fauve de Bourgogne','Géant des Flandres','Nain de couleur','Rex','Croisé / type apparent','Non déterminé'],
  Furet: ['Furet domestique','Non déterminé'],
  Cobaye: ['Abyssinien','Péruvien','Rex','Rosette','Shelty','Non déterminé'],
  Hamster: ['Doré / syrien','Nain de Campbell','Nain russe','Roborovski','Non déterminé'],
  Oiseau: ['Canari','Inséparable','Perruche ondulée','Perroquet gris du Gabon','Non déterminé'],
  Reptile: ['Agame barbu','Gecko léopard','Python royal','Tortue d’Hermann','Non déterminé'],
  Autre: ['Non déterminé']
};
const PEC_ROBE_CATALOG = {
  Chien: ['Noir','Blanc','Fauve','Sable','Brun / chocolat','Gris','Roux','Bringé','Merle','Bicolore','Tricolore'],
  Chat: ['Noir','Blanc','Bleu / gris','Roux','Crème','Tigré / tabby','Écaille de tortue','Bicolore','Tricolore'],
  Bovin: ['Noir','Blanc','Rouge','Fauve','Froment','Pie noire','Pie rouge','Bringé'],
  Ovin: ['Blanc','Noir','Brun','Gris','Pie'],
  Caprin: ['Blanc','Noir','Brun','Chamoisé','Pie'],
  Porcin: ['Blanc','Noir','Roux','Pie'],
  Cheval: ['Bai','Alezan','Noir','Gris','Isabelle','Palomino','Pie','Rouan'],
  Âne: ['Gris','Bai','Noir','Brun','Pie'],
  Lapin: ['Blanc','Noir','Gris','Fauve','Chamois','Havane','Pie'],
  Furet: ['Albinos','Putoisé','Sable','Champagne','Noir','Blanc'],
  Cobaye: ['Blanc','Noir','Fauve','Roux','Tricolore','Agouti'],
  Hamster: ['Doré','Blanc','Gris','Noir','Bicolore'],
  Oiseau: ['Vert','Bleu','Jaune','Blanc','Gris','Multicolore'],
  Reptile: ['Vert','Brun','Gris','Jaune','Noir','Tacheté'],
  Autre: ['Noir','Blanc','Gris','Brun','Roux','Multicolore']
};
const PEC_ROBES_PAR_RACE = {
  'Chien|Labrador': ['Noir','Jaune / sable','Chocolat'],
  'Chien|Golden Retriever': ['Doré','Crème'],
  'Chien|Berger belge Malinois': ['Fauve charbonné'],
  'Chat|Chartreux': ['Bleu / gris'],
  'Chat|Maine Coon': ['Roux tigré','Noir','Bleu / gris','Bicolore'],
  'Bovin|Limousine': ['Froment'],
  'Bovin|Holstein': ['Pie noire','Pie rouge'],
  'Cheval|Frison': ['Noir'],
  'Cheval|Haflinger': ['Alezan crins lavés']
};
const PEC_PHOTOS_CC0 = {
  'race|Chien|Labrador': ['Labrador kutya.jpg','Hári Zalán','labrador-jaune.jpg'],
  'race|Chien|Golden Retriever': ['Golden Retriever adult.jpg','Johan Spaedtke','golden-retriever.jpg'],
  'race|Chat|Chartreux': ['Safira Chartreux cat.jpg','Bobkovka','chartreux.jpg'],
  'race|Chat|Maine Coon': ['Cat MaineCoon.jpg','Dartuchi','maine-coon.jpg'],
  'race|Bovin|Limousine': ['Chamborand (Creuse, Fr), vaches limousines.JPG','Henk van Gaal','bovin-limousin.jpg'],
  'race|Cheval|Shetland': ['Shetland Pony at Avon Valley.jpg','Rodw','poney-shetland.jpg'],
  'race|Lapin|Bélier': ['Lopeared rabbit in Artis themepark, South Korea.jpg','Drcbrothephotographer','lapin-belier.jpg'],
  'couleur|Chien|Labrador|Noir': ['Labrador.retriever.jpg','C.cantile','labrador-noir.jpg'],
  'couleur|Chien|Labrador|Jaune / sable': ['Labrador kutya.jpg','Hári Zalán','labrador-jaune.jpg'],
  'couleur|Chat|Chartreux|Bleu / gris': ['Safira Chartreux cat.jpg','Bobkovka','chartreux.jpg'],
  'couleur|Chat|Maine Coon|Roux tigré': ['Cat MaineCoon.jpg','Dartuchi','maine-coon.jpg'],
  'couleur|Bovin|Limousine|Froment': ['Chamborand (Creuse, Fr), vaches limousines.JPG','Henk van Gaal','bovin-limousin.jpg']
};

function pecSpeciesOptions(selected) {
  const values=PEC_TYPES.flatMap(function(group){return group[1];});
  let html=PEC_TYPES.map(function(group){
    return '<optgroup label="'+escHtml(group[0])+'">'+group[1].map(function(value){
      return '<option value="'+escHtml(value)+'"'+(value===selected?' selected':'')+'>'+escHtml(value)+'</option>';
    }).join('')+'</optgroup>';
  }).join('');
  if(selected&&!values.includes(selected)) html+='<option value="'+escHtml(selected)+'" selected>'+escHtml(selected)+'</option>';
  return html;
}
function pecCatalogPanel(type) {
  const label=type==='race'?'une race':'une couleur ou robe';
  return '<div class="pec-catalog" id="pec-'+type+'-catalog" hidden>'
    +'<label class="fgl" for="pec-'+type+'-search">Rechercher '+label+'</label>'
    +'<input class="fi" id="pec-'+type+'-search" type="search" autocomplete="off" oninput="pecRenderCatalog(\''+type+'\')"/>'
    +'<div class="pec-catalog-layout"><div class="pec-catalog-list" id="pec-'+type+'-list"></div>'
    +'<div class="pec-catalog-preview" id="pec-'+type+'-preview" aria-live="polite">Survolez un nom ou touchez « Photo ».</div></div>'
    +'<div class="pec-catalog-note">Photo illustrative, identification à confirmer. La saisie libre reste possible.</div></div>';
}
function pecCatalogSpecies() {
  return (document.getElementById('pec-espece')||{}).value||'Chien';
}
function pecCatalogEntries(type) {
  const species=pecCatalogSpecies();
  if(type==='race') return PEC_RACE_CATALOG[species]||PEC_RACE_CATALOG.Autre;
  const race=(document.getElementById('pec-race')||{}).value||'';
  const key=Object.keys(PEC_ROBES_PAR_RACE).find(function(item){return item.toLocaleLowerCase('fr')===(species+'|'+race.trim()).toLocaleLowerCase('fr');});
  return Array.from(new Set([...(PEC_ROBES_PAR_RACE[key]||[]),...(PEC_ROBE_CATALOG[species]||PEC_ROBE_CATALOG.Autre)]));
}
function pecToggleCatalog(type) {
  const panel=document.getElementById('pec-'+type+'-catalog');
  if(!panel)return;
  const opening=panel.hidden;
  ['race','couleur'].forEach(function(other){
    const el=document.getElementById('pec-'+other+'-catalog');
    if(el){el.hidden=true;const field=el.closest('.fg');if(field)field.classList.remove('pec-catalog-expanded');}
  });
  panel.hidden=!opening;
  const field=panel.closest('.fg');
  if(field)field.classList.toggle('pec-catalog-expanded',opening);
  if(opening){
    pecRenderCatalog(type);
    const search=document.getElementById('pec-'+type+'-search');
    if(search&&typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(hover:hover) and (pointer:fine)').matches)search.focus();
  }
}
function pecRenderCatalog(type) {
  const list=document.getElementById('pec-'+type+'-list');
  if(!list)return;
  const query=((document.getElementById('pec-'+type+'-search')||{}).value||'').toLocaleLowerCase('fr');
  const names=pecCatalogEntries(type).filter(function(name){return name.toLocaleLowerCase('fr').includes(query);});
  list.replaceChildren();
  if(!names.length){list.textContent='Aucun résultat. Saisissez directement le nom dans le champ.';return;}
  names.forEach(function(name){
    const row=document.createElement('div');row.className='pec-catalog-row';
    const select=document.createElement('button');select.type='button';select.className='pec-catalog-name';select.textContent=name;
    select.addEventListener('mouseenter',function(){pecPreviewCatalog(type,name);});
    select.addEventListener('focus',function(){pecPreviewCatalog(type,name);});
    select.addEventListener('click',function(){pecChooseCatalog(type,name);});
    const photo=document.createElement('button');photo.type='button';photo.className='pec-catalog-photo';photo.textContent='Photo';
    photo.setAttribute('aria-label','Aperçu de '+name);
    photo.addEventListener('click',function(){pecPreviewCatalog(type,name);});
    row.append(select,photo);list.appendChild(row);
  });
}
function pecPreviewCatalog(type,name) {
  const preview=document.getElementById('pec-'+type+'-preview');if(!preview)return;
  const species=pecCatalogSpecies();
  const race=((document.getElementById('pec-race')||{}).value||'').trim();
  const key=type==='race'?'race|'+species+'|'+name:'couleur|'+species+'|'+race+'|'+name;
  const photo=PEC_PHOTOS_CC0[key];
  preview.replaceChildren();
  const title=document.createElement('strong');title.textContent=name;preview.appendChild(title);
  if(!photo){const note=document.createElement('p');note.textContent='Photo de référence à compléter pour cette entrée.';preview.appendChild(note);return;}
  const fileUrl='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(photo[0]).replace(/%20/g,'_');
  const img=document.createElement('img');img.alt='Exemple illustratif : '+name;img.loading='lazy';img.referrerPolicy='no-referrer';
  img.onerror=function(){this.replaceWith(document.createTextNode('Photo indisponible hors connexion.'));};
  img.src='assets/animal/'+photo[2];
  preview.appendChild(img);
  const credit=document.createElement('a');credit.href=fileUrl;credit.target='_blank';credit.rel='noopener noreferrer';
  credit.textContent='Photo : '+photo[1]+' · Wikimedia Commons · CC0';preview.appendChild(credit);
}
function pecChooseCatalog(type,name) {
  const input=document.getElementById('pec-'+type);if(input)input.value=name;
  const panel=document.getElementById('pec-'+type+'-catalog');
  if(panel){panel.hidden=true;const field=panel.closest('.fg');if(field)field.classList.remove('pec-catalog-expanded');}
  if(type==='race')pecRaceChanged();
}
function pecRaceChanged() {
  const panel=document.getElementById('pec-couleur-catalog');
  if(panel&&!panel.hidden)pecRenderCatalog('couleur');
}
function pecSpeciesChanged() {
  ['race','couleur'].forEach(function(type){
    const panel=document.getElementById('pec-'+type+'-catalog');
    if(panel&&!panel.hidden)pecRenderCatalog(type);
  });
}

function savePriseEnCharge(ivId,ficheIndex) {
  const iv = IVS.find(function(v){return v.id===ivId;});if(!iv)return;
  if(!requireCurrentUserOperationalManager(iv,'La prise en charge animale'))return;
  const fiches=getPrisesEnChargeAnimal(iv);
  ficheIndex=Math.max(0,Number(ficheIndex)||0);
  const statuts = Array.from(document.querySelectorAll('input[name="pec-statut"]:checked')).map(function(c){return c.value;});
  const especeEl = document.getElementById('pec-espece');
  const sexeEl   = document.querySelector('input[name="pec-sexe"]:checked');
  const savedBefore=fiches[ficheIndex]||{};
  const fiche = {
    ficheId:        savedBefore.ficheId||('AN-'+(ficheIndex+1)),
    date:           (document.getElementById('pec-date')||{}).value||'',
    heure:          (document.getElementById('pec-heure')||{}).value||'',
    heureOuverture: savedBefore.heureOuverture||'',
    requerant:      (document.getElementById('pec-requerant')||{}).value||'',
    telephone:      (document.getElementById('pec-telephone')||{}).value||'',
    adresse:        (document.getElementById('pec-adresse')||{}).value||'',
    commune:        (document.getElementById('pec-commune')||{}).value||'',
    espece:         especeEl ? especeEl.value : 'Chien',
    sexe:           sexeEl ? sexeEl.value : 'M',
    race:           (document.getElementById('pec-race')||{}).value||'',
    couleur:        (document.getElementById('pec-couleur')||{}).value||'',
    identification: (document.getElementById('pec-identification')||{}).value||'',
    statuts:        statuts,
    proprietaire:   (document.getElementById('pec-proprio')||{}).value||'',
    etat:           (document.getElementById('pec-etat')||{}).value||'',
    fourriere:      !!(document.getElementById('pec-fourriere')||{}).checked,
    veterinaire:    !!(document.getElementById('pec-veterinaire')||{}).checked,
    vetEmail:       (document.getElementById('pec-vet-email')||{}).value||'',
    _brouillon:     false
  };
  fiches[ficheIndex]=fiche;
  iv._prisesEnCharge=fiches;
  iv._priseEnCharge=fiche; // compatibilité avec les anciennes éditions et rapports
  saveData();
  showToast('Fiche animal '+(ficheIndex+1)+' sauvegardée','success');
}


function _buildPriseEnChargeHTML(ivId,ficheIndex) {
  const iv = IVS.find(function(v){return v.id===ivId;});if(!iv)return '';
  const cas = CC();
  const utNom = cas ? cas.nom.replace(/^UT\s+/i,'').trim() : '';
  const fiches=getPrisesEnChargeAnimal(iv);
  ficheIndex=Math.max(0,Number(ficheIndex)||0);
  const d = fiches[ficheIndex] || iv._priseEnCharge || {};
  const dateFr = d.date ? d.date.split('-').reverse().join('/') : '';
  const logo = _getLogoSrc();

  // Case à cocher : carré avec ✓ gras si coché
  function cb(v) {
    return v
      ? '<span style="display:inline-block;width:13px;height:13px;border:1.5px solid #000;vertical-align:middle;margin-right:3px;text-align:center;line-height:13px;font-size:11px;font-weight:bold;">&#x2718;</span>'
      : '<span style="display:inline-block;width:13px;height:13px;border:1.5px solid #000;vertical-align:middle;margin-right:3px;"></span>';
  }
  function cbv(v,arr){return cb((arr||[]).includes(v));}

  // CSS global
  const css = '<style>'
    +'@page{size:A4 portrait;margin:0;}'
    +'*{box-sizing:border-box;margin:0;padding:0;}'
    +'body{font-family:Calibri,Arial,sans-serif;font-size:12pt;color:#000;background:#666;padding:15px 0;}'
    +'.page{width:210mm;min-height:297mm;margin:0 auto 20px auto;padding:10mm;background:#fff;box-shadow:0 4px 20px rgba(0,0,0,.4);}'
    +'table{border-collapse:collapse;width:100%;}'
    +'p{margin:0;}'
    +'.no-print{position:fixed;top:10px;right:10px;z-index:999;background:rgba(255,255,255,.95);padding:6px;border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.3);}'
    +'.no-print button{padding:6px 14px;border:none;border-radius:5px;cursor:pointer;font-size:12px;background:#C0392B;color:#fff;font-weight:700;}'
    +'@media print{.no-print{display:none !important;}body{background:none;padding:0;}.page{width:210mm;margin:0;padding:10mm;box-shadow:none;page-break-after:always;}.page:last-child{page-break-after:auto;}}'
    +'</style>';

  // ══ EN-TÊTE (identique pages 1 et 2) ══
  function hdr() {
    return '<div style="position:relative;min-height:19mm;margin-bottom:1mm;">'
      +'<img src="'+logo+'" style="position:absolute;left:0;top:0;width:83.1mm;height:20mm;object-fit:contain;">'
      +'<div style="margin-left:90mm;">'
      +'<div style="font-size:18pt;font-weight:bold;text-decoration:underline;text-align:center;font-family:Calibri,Arial,sans-serif;">Prise en charge</div>'
      +'<div style="font-size:14pt;text-align:justify;font-family:Calibri,Arial,sans-serif;">d\'un animal domestique en <strong>URGENCE</strong> pour la fourrière de la Communauté d\'Agglomération Béthune-Bruay, Artois Lys Romane</div>'
      +'</div></div>'
      // Fiche encadrée
      +'<div style="border:1.5pt solid #000;text-align:center;padding:2px 5px;margin-bottom:1mm;">'
      +'<span style="font-size:20pt;font-weight:bold;font-style:italic;text-decoration:underline;font-family:Calibri,Arial,sans-serif;">Fiche de renseignements et de transfert</span>'
      +'</div>'
      // 2 phrases intro
      +'<p style="font-size:14pt;font-family:Calibri,Arial,sans-serif;text-align:center;margin-top:0.5mm;margin-bottom:0;">Pour tout dépôt d\'un animal domestique à la fourrière animale ou chez le vétérinaire <sup>(1)</sup></p>'
      +'<p style="font-size:14pt;font-weight:bold;font-family:Calibri,Arial,sans-serif;text-align:center;margin-top:0;margin-bottom:1.5mm;">Cette fiche doit <u>obligatoirement</u> être donnée en même temps que le dépôt de l\'animal.</p>';
  }

  // Styles cellules
  const H0 = 'background:#D9D9D9;font-size:16pt;font-weight:bold;font-style:italic;font-family:Calibri,Arial,sans-serif;text-align:center;padding:3px 5px;border:1pt solid #000;';
  const H1 = 'background:#D9D9D9;font-size:14pt;font-weight:bold;font-style:italic;font-family:Calibri,Arial,sans-serif;text-align:center;padding:2px 5px;border:1pt solid #000;';
  const LB = 'font-size:12pt;font-style:italic;font-family:Calibri,Arial,sans-serif;padding:2px 5px;border:1pt solid #000;vertical-align:top;';
  const LM = 'font-size:12pt;font-style:italic;font-family:Calibri,Arial,sans-serif;padding:2px 5px;border:1pt solid #000;vertical-align:middle;';
  const CE = 'padding:2px 5px;border:1pt solid #000;vertical-align:top;overflow:hidden;';
  const VAL = 'font-size:14pt;font-weight:bold;font-style:normal;font-family:Calibri,Arial,sans-serif;';

  // ══ PAGE 1 — TABLE SAPEURS-POMPIERS ══
  const t1 = '<table style="width:100%;table-layout:fixed;">'
    +'<colgroup><col style="width:95mm;"><col style="width:95mm;"></colgroup>'
    // R0 titre
    +'<tr><td colspan="2" style="'+H0+'">Partie à remplir par les sapeurs-pompiers volontaires</td></tr>'
    // R1 en-têtes
    +'<tr><td style="'+H1+'">Renseignements administratifs</td><td style="'+H1+'">Description de l\'animal</td></tr>'
    // R2 UT / Espèce
    +'<tr style="height:16mm;">'
    +'<td style="'+LB+'">Unité territoriale de :<br><div style="text-align:center;margin-top:2mm;"><span style="font-size:18pt;font-weight:bold;font-style:normal;">'+utNom+'</span></div></td>'
    +'<td style="'+LB+'">Espèce :<br><table style="width:100%;border:none;margin-top:2mm;"><tr>'
    +'<td style="border:none;width:50%;"><span style="'+VAL+'">'+cb(d.espece==='Chien')+'</span> <span style="font-size:11pt;">Chien</span></td>'
    +'<td style="border:none;width:50%;"><span style="'+VAL+'">'+cb(d.espece==='Chat')+'</span> <span style="font-size:11pt;">Chat</span></td>'
    +'</tr></table>'
    +(d.espece&&d.espece!=='Chien'&&d.espece!=='Chat'?'<span style="font-size:10pt;">Autre : '+escHtml(d.espece)+'</span>':'')+'</td>'
    +'</tr>'
    // R3 Nom/Tel / Sexe
    +'<tr style="height:14mm;">'
    +'<td style="'+LB+'">Nom de la personne / Numéro de téléphone :'+((d.requerant||d.telephone)?'<br><span style="'+VAL+'">'+(d.requerant||'')+(d.telephone?' — '+d.telephone:'')+'</span>':'')+'</td>'
    +'<td style="'+LB+'">Sexe :<br><table style="width:100%;border:none;margin-top:2mm;"><tr>'
    +'<td style="border:none;width:50%;"><span style="'+VAL+'">'+cb(d.sexe==='M')+'</span> <span style="font-size:11pt;">Mâle</span></td>'
    +'<td style="border:none;width:50%;"><span style="'+VAL+'">'+cb(d.sexe==='F')+'</span> <span style="font-size:11pt;">Femelle</span></td>'
    +'</tr></table></td>'
    +'</tr>'
    // R4 Date / Race
    +'<tr style="height:14mm;">'
    +'<td style="'+LB+'">Date et heure de prise en charge de l\'animal :'+(dateFr?'<br><span style="'+VAL+'">'+dateFr+(d.heure?' à '+d.heure:'')+'</span>':'')+'</td>'
    +'<td style="'+LB+'">Race :'+(d.race?'<br><span style="'+VAL+'">'+d.race+'</span>':'')+'</td>'
    +'</tr>'
    // R5 Statut / Couleur+N°id
    +'<tr style="height:32mm;">'
    +'<td style="'+LB+'">Statut de l\'animal :<br>'
    +'<table style="width:100%;border:none;margin-top:2mm;"><tr>'
    +'<td style="border:none;width:50%;padding:1px 0;">'+cb(d.statuts&&d.statuts.includes('Errant'))+' <span style="font-size:11pt;">Errant</span></td>'
    +'<td style="border:none;width:50%;padding:1px 0;">'+cb(d.statuts&&d.statuts.includes('Gravement blessé'))+' <span style="font-size:11pt;">Gravement blessé</span></td>'
    +'</tr><tr>'
    +'<td style="border:none;padding:1px 0;">'+cb(d.statuts&&d.statuts.includes('Décédé'))+' <span style="font-size:11pt;">Décédé</span></td>'
    +'<td style="border:none;padding:1px 0;">'+cb(d.statuts&&d.statuts.includes('Dangereux (sauf chiens de 1ère catégorie)'))+' <span style="font-size:11pt;">Dangereux</span> <em style="font-size:9pt;">(sauf chiens de 1<sup>ère</sup> catégorie)</em></td>'
    +'</tr><tr>'
    +'<td colspan="2" style="border:none;padding:1px 0;">'+cb(d.statuts&&d.statuts.includes('Gardes sociales'))+' <span style="font-size:11pt;">Gardes sociales*</span></td>'
    +'</tr></table>'
    +'<div style="font-size:9pt;font-style:italic;margin-top:3mm;">* Nom du propriétaire : <span style="font-style:normal;border-bottom:1pt solid #000;display:inline-block;width:150px;">'+(d.proprietaire||'')+'</span></div>'
    +'</td>'
    +'<td style="'+LB+'vertical-align:top;">Couleur :'+(d.couleur?'<br><span style="'+VAL+'">'+d.couleur+'</span>':'')
    +'<div style="border-top:0.5pt solid #000;margin:4mm 0 2mm;"></div>'
    +'N° identification :'+(d.identification?'<br><span style="'+VAL+'">'+d.identification+'</span>':'')+'</td>'
    +'</tr>'
    // R6 Commune / État sanitaire (rowspan 2)
    +'<tr style="height:14mm;">'
    +'<td style="'+LB+'">Dans la commune de :'+(d.commune?'<br><span style="'+VAL+'">'+d.commune+'</span>':'')+'</td>'
    +'<td style="'+LB+'" rowspan="2">État sanitaire et comportement de l\'animal :'+(d.etat?'<br><span style="'+VAL+'">'+d.etat+'</span>':'')+'</td>'
    +'</tr>'
    // R7 Adresse / (état continue)
    +'<tr style="height:20mm;">'
    +'<td style="'+LB+'">Adresse de l\'intervention :'+(d.adresse?'<br><span style="'+VAL+'">'+d.adresse+'</span>':'')+'</td>'
    +'</tr>'
    // R8 Animal déposé
    +'<tr style="height:9mm;">'
    +'<td colspan="2" style="'+LM+'"><em style="font-size:10pt;">Animal déposé :</em>'
    +'&emsp;&emsp;'+cb(d.fourriere)+' <span style="font-size:11pt;">À la fourrière</span>'
    +'&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;&emsp;'
    +cb(d.veterinaire)+' Chez le vétérinaire <sup>(1)</sup>'
    +'</td></tr>'
    +'</table>';

  // Communes 6 colonnes (comme dans le PDF)
  const comLst=['Allouagne','Ames','Amettes','Annequin','Annezin','Auchel','Auchy-au-bois','Auchy-les-Mines','Bajus','Barlin','Béthune','Beugin','Beuvry','Billy-Berclau','Blessy','Bourecq','Bruay-la-Buissière','Burbure','Busnes','Calonne-Ricouart','Calonne-sur-la-Lys','Camblain-Châtelain','Cambrin','Cauchy-à-la-Tour','Caucourt','Chocques','Cuinchy','Diéval','Divion','Douvrin','Drouvin-le-Marais','Ecquedecques','Essars','Estrée-Blanche','Estrée-Cauchy','Ferfay','Festubert','Fouquereuil','Fouquières-lès-Béthune','Fresnicourt-le-Dolmen','Gauchin-Légal','Givenchy-lès-la-Bassée','Gonnehem','Gosnay','Guarbecque','Haillicourt','Haisnes','Ham-en-Artois','Hermin','Hersin-Coupigny','Hesdigneul-lès-Béthune','Hinges','Houchin','Houdain','Isbergues','La Comté','La Couture','Labeuvrière','Labourse','Lambres','Lapugnoy','Lespesses','Lières','Liettres','Ligny-lès-Aire','Lillers','Linghem','Locon','Lorgies','Lozinghem','Maisnil-lès-Ruitz','Marles-les-Mines','Mazinghem','Mont-Bernanchon','Neuve-Chapelle','Nœux-les-Mines','Norrent-Fontes','Noyelles-lès-Vermelles','Oblinghem','Ourton','Quernes','Rebreuve-Ranchicourt','Rely','Richebourg','Robecq','Rombly','Ruitz','Sailly-Labourse','Saint-Floris','Saint-Hiliaire-Cottes','Saint-Venant','Vaudricourt','Vendin-lès-Béthune','Vermelles','Verquigneul','Verquin','Vieille-Chapelle','Violaines','Westrehem','Witterness'];
  const NB_COLS = 6;
  const comCols = [];
  for(var i=0;i<NB_COLS;i++) comCols.push([]);
  comLst.forEach(function(c,i){comCols[i%NB_COLS].push(c);});
  const maxR = Math.max.apply(null,comCols.map(function(c){return c.length;}));
  let comRows='';
  for(var ri=0;ri<maxR;ri++){
    comRows+='<tr>';
    for(var ci=0;ci<NB_COLS;ci++){
      comRows+='<td style="font-size:8pt;padding:0 1mm;line-height:1.5;">'+(comCols[ci][ri]||'')+'</td>';
    }
    comRows+='</tr>';
  }
  const comHtml = '<p style="font-size:10pt;font-weight:bold;font-style:italic;text-decoration:underline;font-family:Calibri,Arial,sans-serif;text-align:center;margin:1mm 0 0.5mm;">Liste des communes de la Communauté d\'Agglomération Béthune-Bruay, Artois Lys Romane :</p>'
    +'<table style="width:100%;border-collapse:collapse;">'+comRows+'</table>'
    +'<p style="font-size:8pt;font-style:italic;margin-top:0.5mm;"><sup>(1)</sup> Animal blessé uniquement</p>';

  // ══ PAGE 2 — TABLE VÉTÉRINAIRE ══
  const t2 = '<table style="width:100%;table-layout:fixed;">'
    +'<colgroup><col style="width:95mm;"><col style="width:95mm;"></colgroup>'
    +'<tr><td colspan="2" style="'+H0+'">Partie à remplir par le vétérinaire</td></tr>'
    +'<tr><td style="'+H1+'">Description de l\'animal</td><td style="'+H1+'">Soins réalisés</td></tr>'
    // R Espèce | Soins rowspan=3
    +'<tr style="height:12mm;">'
    +'<td style="'+LB+'">Espèce :<br><table style="width:100%;border:none;margin-top:1mm;"><tr>'
    +'<td style="border:none;width:50%;">'+cb(false)+' <span style="font-size:11pt;">Chien</span></td>'
    +'<td style="border:none;width:50%;">'+cb(false)+' <span style="font-size:11pt;">Chat</span></td>'
    +'</tr></table></td>'
    +'<td style="border:1pt solid #000;padding:2px 5px;vertical-align:top;" rowspan="3"></td>'
    +'</tr>'
    // R Sexe
    +'<tr style="height:12mm;">'
    +'<td style="'+LB+'">Sexe :<br><table style="width:100%;border:none;margin-top:1mm;"><tr>'
    +'<td style="border:none;width:50%;">'+cb(false)+' <span style="font-size:11pt;">Mâle</span></td>'
    +'<td style="border:none;width:50%;">'+cb(false)+' <span style="font-size:11pt;">Femelle</span></td>'
    +'</tr></table></td>'
    +'</tr>'
    // R Race — fin rowspan soins
    +'<tr style="height:10mm;"><td style="'+LB+'">Race :</td></tr>'
    // R Couleur | Montant des actes
    +'<tr style="height:28mm;">'
    +'<td style="'+LB+'vertical-align:top;">Couleur :</td>'
    +'<td style="border:1pt solid #000;padding:4px 6px;vertical-align:top;">'
    +'<div style="font-size:12pt;font-weight:bold;font-style:italic;font-family:Calibri,Arial,sans-serif;text-align:center;margin-bottom:2mm;">Montant des actes</div>'
    +'<div style="font-size:8.5pt;font-family:Calibri,Arial,sans-serif;text-align:center;margin-bottom:3mm;">(Frais conservatoires de 100 € HT et au-delà sur accord du responsable de la fourrière)</div>'
    +'<div style="font-size:11pt;font-family:Calibri,Arial,sans-serif;text-align:center;margin-bottom:4mm;">__________ <span style="font-size:14pt;">€</span> __________ (Euros HT)</div>'
    +'<div style="font-size:11pt;font-style:italic;font-family:Calibri,Arial,sans-serif;">Date :</div>'
    +'<div style="font-size:11pt;font-style:italic;font-family:Calibri,Arial,sans-serif;margin-top:2mm;">Cachet et signature :</div>'
    +'</td>'
    +'</tr>'
    // R N° identification | vide (suite colonne droite vide)
    +'<tr style="height:10mm;">'
    +'<td style="'+LB+'">N° identification :</td>'
    +'<td style="border-left:1pt solid #000;border-right:1pt solid #000;border-bottom:none;border-top:none;"></td>'
    +'</tr>'
    // R Statut | (colonne droite vide continue)
    +'<tr style="height:36mm;">'
    +'<td style="'+LB+'vertical-align:top;">Statut de l\'animal :<br>'
    +'<table style="width:100%;border:none;margin-top:1mm;"><tr>'
    +'<td style="border:none;width:50%;padding:1px 0;">'+cb(false)+' <span style="font-size:11pt;">Errant</span></td>'
    +'<td style="border:none;width:50%;padding:1px 0;">'+cb(false)+' <span style="font-size:11pt;">Gravement blessé</span></td>'
    +'</tr><tr>'
    +'<td style="border:none;padding:1px 0;">'+cb(false)+' <span style="font-size:11pt;">Décédé</span></td>'
    +'<td style="border:none;padding:1px 0;">'+cb(false)+' <strong style="font-size:11pt;">Dangereux</strong> <em style="font-size:9pt;">(sauf chiens de 1<sup>ère</sup> catégorie)</em></td>'
    +'</tr><tr>'
    +'<td colspan="2" style="border:none;padding:1px 0;">'+cb(false)+' <span style="font-size:11pt;">Gardes sociales*</span></td>'
    +'</tr></table>'
    +'<div style="font-size:9pt;font-style:italic;font-family:Calibri,Arial,sans-serif;margin-top:2mm;">* Nom du propriétaire : <span style="border-bottom:1pt solid #000;display:inline-block;width:140px;"></span></div>'
    +'</td>'
    +'<td style="border-left:1pt solid #000;border-right:1pt solid #000;border-bottom:1pt solid #000;border-top:none;overflow:hidden;"></td>'
    +'</tr>'
    // R État sanitaire | Téléphone fourrière
    +'<tr style="height:20mm;">'
    +'<td style="'+LB+'vertical-align:top;">État sanitaire et comportement de l\'animal :</td>'
    +'<td style="'+LB+'vertical-align:top;">Téléphoné à la fourrière le :<br>'
    +'<div style="margin-top:2mm;">'+cb(false)+' <span style="font-size:11pt;">Pour reprise de l\'animal</span></div>'
    +'<div style="margin-top:1mm;">'+cb(false)+' <span style="font-size:11pt;">Pour reprise de cadavre</span></div>'
    +'</td>'
    +'</tr>'
    // R État (suite vide) | Adresse facturation
    +'<tr style="height:36mm;">'
    +'<td style="border:1pt solid #000;padding:2px 5px;overflow:hidden;"></td>'
    +'<td style="border:1pt solid #000;padding:4px 6px;font-family:Calibri,Arial,sans-serif;font-size:10pt;text-align:center;vertical-align:top;">'
    +'<strong style="font-style:italic;">Adresse de facturation :</strong><br>'
    +'<span style="font-size:8.5pt;">Le montant des frais conservatoires est communiqué par le groupe SACPA.<br>'
    +'Aucun règlement ne pourra être effectué sans l\'attestation de prise en charge, un RIB et la facture libellée à :</span><br>'
    +'<strong>GROUPE SACPA<br>À l\'attention de M. SABIT<br>Avenue Washington<br>62400 BÉTHUNE</strong><br>'
    +'<span style="font-size:8.5pt;">Courriel : bethune@sacpa.fr</span>'
    +'</td>'
    +'</tr>'
    // Footer
    +'<tr><td colspan="2" style="border:1pt solid #000;padding:3px 5px;font-family:Calibri,Arial,sans-serif;font-size:9pt;text-align:center;">'
    +'Ouverture de la fourrière animale de BÉTHUNE gérée par le groupe SACPA<br>'
    +'Du lundi au samedi : 9 h – 12 h / 14 h – 18 h (hors jours fériés)'
    +'</td></tr>'
    +'</table>'
    +'<p style="font-size:8pt;font-style:italic;font-family:Calibri,Arial,sans-serif;margin-top:1mm;"><sup>(1)</sup> Animal blessé uniquement</p>';

  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Prise en charge animal</title>'+css+'</head><body>'
    +''
    +'<div class="page">'+hdr()+t1+comHtml+'</div>'
    +'<div class="page">'+hdr()+t2+'</div>'
    +'</body></html>';
}


function previewPriseEnCharge(ivId,ficheIndex) {
  if(!requireInterventionPdfDesktop())return;
  savePriseEnCharge(ivId,ficheIndex);
  const html = _buildPriseEnChargeHTML(ivId,ficheIndex);
  if(!html){showToast('Remplissez le formulaire','warn');return;}
  openIframeModal(html);
}

function envoyerPriseEnCharge(ivId,ficheIndex) {
  savePriseEnCharge(ivId,ficheIndex);
  const iv = IVS.find(function(v){return v.id===ivId;});if(!iv)return;
  const d = getPrisesEnChargeAnimal(iv)[Math.max(0,Number(ficheIndex)||0)] || {};
  const cas = CC();
  const casData = cas ? (CASERNE_DATA[cas.id]||{}) : {};

  // Déterminer destinataires
  const emailFourriere = (casData._emailFourriere) || ((CASERNE_DATA._global||{})._emailFourriere) || '';
  const emailVet = d.vetEmail || '';

  if(!d.fourriere && !d.veterinaire){
    showToast('Cochez fourrière et/ou vétérinaire','warn'); return;
  }
  if(d.fourriere && !emailFourriere){
    showToast('Aucun email fourrière configuré — allez dans la vue \uD83C\uDF10 Global','warn'); return;
  }
  if(d.veterinaire && !emailVet){
    showToast('Saisissez l\'email du vétérinaire dans le formulaire','warn'); return;
  }

  // Construire liste destinataires
  const tos = [];
  if(d.fourriere && emailFourriere) tos.push({email: emailFourriere, label: 'la fourrière'});
  if(d.veterinaire && emailVet)     tos.push({email: emailVet,       label: 'le vétérinaire'});

  const html = _buildPriseEnChargeHTML(ivId,ficheIndex);
  const dateFr = d.date ? d.date.split('-').reverse().join('-') : 'document';
  const subj = 'Attestation de prise en charge animal — ' + (d.commune||iv.com||'') + ' — ' + (d.date?d.date.split('-').reverse().join('/'):'-');

  const statusEl = document.createElement('div');
  statusEl.id = 'pec-send-status';
  statusEl.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:9999;background:#1a1a2e;color:#fff;padding:12px 16px;border-radius:10px;font-size:13px;min-width:260px;';
  statusEl.textContent = '\u23F3 Génération du PDF...';
  document.body.appendChild(statusEl);

  _modalLocked = true;
  _genPdfHaute(html, function(pdfB64) {
    if(!pdfB64){
      statusEl.textContent = '\u274C Erreur génération PDF';
      setTimeout(function(){document.body.removeChild(statusEl);}, 3000);
      _modalLocked = false; return;
    }

    let sent = 0;
    const total = tos.length;
    tos.forEach(function(to) {
      statusEl.textContent = '\u23F3 Envoi à '+to.label+'...';
      const corps = 'Madame, Monsieur,\n\nVeuillez trouver en pièce jointe l\'attestation de prise en charge d\'un animal.\n'
        + (d.espece||'Animal') + ' — ' + (d.commune||iv.com||'') + ' — ' + (d.date?d.date.split('-').reverse().join('/'):'-') + '\n\n'
        + 'Cordialement,\n' + (cas ? cas.nom : 'Les sapeurs-pompiers');

      _sendMailSecure({
          sender: {name: BREVO_FROM_NAME, email: BREVO_FROM_EMAIL},
          to: [{email: to.email}],
          subject: subj,
          textContent: corps,
          attachment: [{content: pdfB64, name: 'PriseEnCharge_Animal'+(Number(ficheIndex)+1)+'_'+dateFr+'.pdf'}]
      })
      .then(function(r){return r.ok?r.json():r.text().then(function(t){throw new Error(t);});})
      .then(function(){
        sent++;
        statusEl.textContent = '\u2705 Envoyé à '+to.label + (sent<total?' — en attente...':'');
        if(sent===total){
          showToast('Document envoyé \u2714','success');
          _modalLocked = false;
          const _iv2=IVS.find(function(v){return v.id===ivId;});
          if(_iv2){if(!_iv2._mailsEnvoyes)_iv2._mailsEnvoyes=[];_iv2._mailsEnvoyes.push({date:new Date().toISOString(),type:'prise-en-charge'});saveData();rI();rHist();}
          setTimeout(function(){if(statusEl.parentNode)document.body.removeChild(statusEl);},3000);
        }
      })
      .catch(function(err){
        statusEl.textContent = '\u274C Erreur envoi '+to.label+': '+err.message;
        _modalLocked = false;
        setTimeout(function(){if(statusEl.parentNode)document.body.removeChild(statusEl);},5000);
      });
    });
  });
}


function isReportPrintingAllowed(){
  const ua=String(navigator.userAgent||'');
  const mobile=/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle/i.test(ua);
  const ipadDesktop=/Macintosh/i.test(ua)&&Number(navigator.maxTouchPoints||0)>1;
  let finePointer=true;
  try{finePointer=window.matchMedia?window.matchMedia('(hover:hover) and (pointer:fine)').matches:true;}catch(e){}
  return !mobile&&!ipadDesktop&&finePointer;
}
function disableIframePrintButtons(html){
  const notice='<span style="display:inline-flex;align-items:center;padding:7px 10px;border-radius:6px;background:#FFF7ED;color:#9A3412;font:600 12px Arial,sans-serif;">\ud83d\udcf1 Impression disponible uniquement sur ordinateur</span>';
  return String(html||'').replace(/<button\b[^>]*onclick=["']window\.print\(\)["'][^>]*>[\s\S]*?<\/button>/gi,notice);
}
function _onIframePrint() {
  if(!isReportPrintingAllowed()){
    showToast('L\u2019impression des rapports est autoris\u00e9e uniquement sur un ordinateur.','warn');
    return;
  }
  document.getElementById('iframe-content').contentWindow.print();
  const btn = document.getElementById('iframe-print-btn');
  const ivId = btn ? btn.getAttribute('data-ivid') : '';
  const type = btn ? btn.getAttribute('data-type') : '';
  if(ivId && type === 'rapport') {
    const iv = IVS.find(function(v){return v.id===ivId;});
    if(iv){
      if(!iv._impressions) iv._impressions = [];
      iv._impressions.push({date: new Date().toISOString(), type: 'rapport'});
      saveData();
      rI();rHist();
    }
  }
}

function openIframeModal(html, ivId) {
  const modal = document.getElementById('iframe-modal');
  const iframe = document.getElementById('iframe-content');
  const printAllowed=isReportPrintingAllowed();
  modal.style.display = 'flex';
  iframe.srcdoc = printAllowed?html:disableIframePrintButtons(html);
  // Afficher bouton imprimer pour les PDFs (contient @page)
  const printBtn = document.getElementById('iframe-print-btn');
  if(printBtn){
    printBtn.style.display = printAllowed&&html.includes('@page') ? 'inline-block' : 'none';
    printBtn.setAttribute('data-ivid', ivId||'');
    printBtn.setAttribute('data-type', html.includes('Rapport d') ? 'rapport' : 'other');
  }
}
function closeIframeModal() {
  const modal = document.getElementById('iframe-modal');
  const iframe = document.getElementById('iframe-content');
  modal.style.display = 'none';
  iframe.srcdoc = 'about:blank';
}

// ── P3 : Chiffrement AES-GCM du localStorage ──
// Clé dérivée d'une passphrase fixe par origine (protège contre lecture directe du LS)
// Pour un niveau supérieur, dériver depuis SESSION_TOKEN après connexion.
const _STORAGE_PASSPHRASE='agai-local-enc-v1';
const _ENC_STORAGE_KEY=STORAGE_KEY+'_enc';

async function _getStorageKey(){
  const enc=new TextEncoder();
  const km=await crypto.subtle.importKey('raw',enc.encode(_STORAGE_PASSPHRASE),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2',salt:enc.encode('agai-storage-salt'),iterations:10000,hash:'SHA-256'},
    km,{name:'AES-GCM',length:256},false,['encrypt','decrypt']
  );
}

async function _encryptData(plaintext){
  const key=await _getStorageKey();
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const enc=new TextEncoder();
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(plaintext));
  return _toHex(iv)+':'+_toHex(ct);
}

async function _decryptData(stored){
  const idx=stored.indexOf(':');
  if(idx<0)throw new Error('Format chiffrement invalide');
  const iv=_fromHex(stored.slice(0,idx));
  const ct=_fromHex(stored.slice(idx+1));
  const key=await _getStorageKey();
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ct);
  return new TextDecoder().decode(plain);
}

function _buildDataObject(){
  normalizeAllAccountMetadata();
  const data={
    v:18,
    CASERNES:JSON.parse(JSON.stringify(CASERNES)),
    GLOBAL_ACCOUNTS:GLOBAL_ACCOUNTS.map(a=>({...a})),
    CASERNE_DATA:{},
    NAT:JSON.parse(JSON.stringify(NAT)),
    ACT_TYPES:JSON.parse(JSON.stringify(ACT_TYPES)),
    REPORT_TYPES:JSON.parse(JSON.stringify(REPORT_TYPES)),
    COM:JSON.parse(JSON.stringify(COM)),
    ENGIN_TYPES:JSON.parse(JSON.stringify(ENGIN_TYPES)),
    APL_COUNTER:{...APL_COUNTER},
    INT_GLOBAL_COUNTER:{...INT_GLOBAL_COUNTER},
    INT_CAS_COUNTER:{...INT_CAS_COUNTER},
    PILP_COUNTER:{...PILP_COUNTER},
    DISPOS_UNLOCKED:{...DISPOS_UNLOCKED},
    DISPO_REQUESTS:{...DISPO_REQUESTS},
    LOGIN_HISTORY:[...LOGIN_HISTORY],
    LOGIN_HISTORY_DELETED:{...LOGIN_HISTORY_DELETED},
  };
  Object.keys(CASERNE_DATA).forEach(cid=>{
    const d=CASERNE_DATA[cid];
    // Clés globales (non liées à une caserne)
    if(cid==='_cabbalrActif'||cid==='_initCabbalr'||cid==='_global'){
      data.CASERNE_DATA[cid]=d;
      return;
    }
    data.CASERNE_DATA[cid]={
      users:(d.users||[]).filter(u=>!u._isGlobalChefCorps&&!u._operationalExternal).map(u=>({...u})),
      ivs:(d.ivs||[]).map(iv=>({...iv})),
      pilpIvs:(d.pilpIvs||[]).map(iv=>({...iv})),
      equipes:(d.equipes||[]).map(e=>({...e})),
      dispos:{...(d.dispos||{})},
      piquets:{...(d.piquets||{})},
      planningRotations:{...(d.planningRotations||{})},
      astrConfig:{...(d.astrConfig||{})},
      disposValidated:{...(d.disposValidated||{})},
      piquetsValidated:{...(d.piquetsValidated||{})},
      renforts:[...(d.renforts||[])],
      activites:JSON.parse(JSON.stringify(d.activites||[])),
      fmpas:JSON.parse(JSON.stringify(d.fmpas||[])),
      formStag:JSON.parse(JSON.stringify(d.formStag||[])),
      formForm:JSON.parse(JSON.stringify(d.formForm||[])),
      astrTelDuties:JSON.parse(JSON.stringify(d.astrTelDuties||[])),
      astrTelData:JSON.parse(JSON.stringify(d.astrTelData||{})),
      astrTelParams:{...(d.astrTelParams||{})},
      statsTaux:{...(d.statsTaux||{})},
      _stationLocation:d._stationLocation?JSON.parse(JSON.stringify(d._stationLocation)):null,
      _operationalStartGeolocationEnabled:typeof d._operationalStartGeolocationEnabled==='boolean'?d._operationalStartGeolocationEnabled:undefined,
      _rainModeAllowed:d._rainModeAllowed===true,
      rainMode:JSON.parse(JSON.stringify(d.rainMode||{active:false,until:null,history:[]})),
      _statsPersonnelHoursReal:d._statsPersonnelHoursReal===true,
      _indemnitesAdmins:d._indemnitesAdmins===true,
      adminLogins:Array.isArray(d.adminLogins)?[...d.adminLogins]:(d.adminLogin?[d.adminLogin]:[]),
      adminLogin:d.adminLogin||'',
      formations:JSON.parse(JSON.stringify(d.formations||[])),
    };
  });
  return data;
}

function _applyDataObject(data){
  const activeReportId=typeof window!=='undefined'?window._activeReportDraftIvId:null;
  const activeReportCaserne=activeReportId&&CURRENT_CASERNE_ID?CASERNE_DATA[CURRENT_CASERNE_ID]:null;
  const activeReportSnapshot=activeReportCaserne&&Array.isArray(activeReportCaserne.ivs)
    ?activeReportCaserne.ivs.find(function(iv){return iv&&iv.id===activeReportId;}):null;
  if(data.CASERNES&&data.CASERNES.length){CASERNES.length=0;data.CASERNES.forEach(c=>CASERNES.push(c));}
  // Migration douce : les sauvegardes antérieures ne possèdent pas encore
  // le portable d'astreinte. Conserver l'ancien numéro de Lapugnoy et laisser
  // les autres casernes le renseigner dans l'espace superadmin.
  CASERNES.forEach(function(c){
    if(c&&typeof c.astreintePhone==='undefined')c.astreintePhone=c.id==='CIS05'?'06 32 13 28 53':'';
  });
  // Garantir la présence de la caserne État-Major (espace de saisie du chef de corps)
  if(!CASERNES.find(c=>c.id==='EMAJ')){
    CASERNES.push({id:'EMAJ',nom:'État-Major',code:'EMA',couleur:'#1D4ED8',email:'',_emaj:true});
  }
  initCaserneData('EMAJ');
  // Nettoyer un éventuel compte admin auto-créé pour l'État-Major (ne doit pas exister)
  if(data.CASERNE_DATA&&data.CASERNE_DATA.EMAJ&&Array.isArray(data.CASERNE_DATA.EMAJ.users)){
    data.CASERNE_DATA.EMAJ.users=data.CASERNE_DATA.EMAJ.users.filter(u=>u&&u.l!=='emaj.admin');
  }
  if(data.GLOBAL_ACCOUNTS&&data.GLOBAL_ACCOUNTS.length){GLOBAL_ACCOUNTS.length=0;data.GLOBAL_ACCOUNTS.forEach(a=>GLOBAL_ACCOUNTS.push(a));}
  if(data.CASERNE_DATA){
    Object.keys(data.CASERNE_DATA).forEach(cid=>{
      // Clés globales — ne pas traiter comme des casernes
      if(cid==='_cabbalrActif'||cid==='_initCabbalr'||cid==='_global'){
        CASERNE_DATA[cid]=data.CASERNE_DATA[cid];
        return;
      }
      const src=data.CASERNE_DATA[cid];
      if(!src||typeof src!=='object'){CASERNE_DATA[cid]=src;return;}
      // Mettre à jour en place si l'objet existe déjà (préserve les références)
      if(!CASERNE_DATA[cid]||typeof CASERNE_DATA[cid]!=='object'){
        CASERNE_DATA[cid]=src;
      } else {
        // Mettre à jour chaque propriété en place pour préserver les références
        const dst=CASERNE_DATA[cid];
        // Tableaux : vider et repeupler pour préserver la référence
        if(src.users){dst.users=dst.users||[];dst.users.length=0;src.users.forEach(u=>dst.users.push(u));}
        if(src.ivs){dst.ivs=dst.ivs||[];dst.ivs.length=0;src.ivs.filter(iv=>iv&&iv.id).forEach(iv=>dst.ivs.push(iv));}
        if(src.pilpIvs){dst.pilpIvs=dst.pilpIvs||[];dst.pilpIvs.length=0;src.pilpIvs.forEach(iv=>dst.pilpIvs.push(iv));}
        if(src.equipes){dst.equipes=dst.equipes||[];dst.equipes.length=0;src.equipes.forEach(e=>dst.equipes.push(e));}
        if(src.renforts){dst.renforts=dst.renforts||[];dst.renforts.length=0;src.renforts.forEach(r=>dst.renforts.push(r));}
        if(src.activites){dst.activites=dst.activites||[];dst.activites.length=0;src.activites.forEach(a=>dst.activites.push(a));}
        if(src.fmpas){dst.fmpas=dst.fmpas||[];dst.fmpas.length=0;src.fmpas.forEach(f=>dst.fmpas.push(f));}
        if(src.formStag){dst.formStag=dst.formStag||[];dst.formStag.length=0;src.formStag.forEach(f=>dst.formStag.push(f));}
        if(src.formForm){dst.formForm=dst.formForm||[];dst.formForm.length=0;src.formForm.forEach(f=>dst.formForm.push(f));}
        if(src.astrTelDuties){dst.astrTelDuties=dst.astrTelDuties||[];dst.astrTelDuties.length=0;src.astrTelDuties.forEach(function(duty){dst.astrTelDuties.push(duty);});}
        if(src.formations){dst.formations=dst.formations||[];dst.formations.length=0;src.formations.forEach(f=>dst.formations.push(f));}
        // Objets : ne pas écraser les dispos/piquets si une édition est en cours
        const dispoLocked = Date.now()-_jbEditLock < 15000;
        if(src.dispos && !dispoLocked){
          dst.dispos=src.dispos;
        }
        if(src.piquets && !dispoLocked){
          dst.piquets=src.piquets;
        }
        if(src.planningRotations)dst.planningRotations=src.planningRotations;
        if(src.astrConfig)dst.astrConfig=_rcSafeAstrConfig(Object.assign({},src,{ivs:src.ivs||dst.ivs||[],pilpIvs:src.pilpIvs||dst.pilpIvs||[],piquets:src.piquets||dst.piquets||{}}));
        if(src.disposValidated)dst.disposValidated=src.disposValidated;
        if(src.piquetsValidated)dst.piquetsValidated=src.piquetsValidated;
        if(src.astrTelData&&!dispoLocked)dst.astrTelData=src.astrTelData;
        if(src.astrTelParams)dst.astrTelParams=src.astrTelParams;
        if(src.statsTaux)dst.statsTaux=src.statsTaux;
        if(src._stationLocation!==undefined)dst._stationLocation=src._stationLocation;
        if(src._operationalStartGeolocationEnabled!==undefined)dst._operationalStartGeolocationEnabled=src._operationalStartGeolocationEnabled!==false;
        if(src._rainModeAllowed!==undefined)dst._rainModeAllowed=src._rainModeAllowed===true;
        if(src.rainMode!==undefined)dst.rainMode=JSON.parse(JSON.stringify(src.rainMode||{active:false,until:null,history:[]}));
        if(src._statsPersonnelHoursReal!==undefined)dst._statsPersonnelHoursReal=src._statsPersonnelHoursReal===true;
        if(src._indemnitesAdmins!==undefined)dst._indemnitesAdmins=src._indemnitesAdmins===true;
        if(src.adminLogins!==undefined)dst.adminLogins=Array.isArray(src.adminLogins)?[...src.adminLogins]:[];
        else if(src.adminLogin!==undefined)dst.adminLogins=src.adminLogin?[src.adminLogin]:[];
        if(src.adminLogin!==undefined)dst.adminLogin=src.adminLogin;
        if(src._initCompteurs!==undefined)dst._initCompteurs=src._initCompteurs;
      }
      const stationData=CASERNE_DATA[cid];
      const legacyStation=CASERNES.find(function(item){return item.id===cid;});
      const legacyLat=parseCaserneCoordinate(legacyStation&&legacyStation.latitude),legacyLon=parseCaserneCoordinate(legacyStation&&legacyStation.longitude);
      const localLat=parseCaserneCoordinate(stationData&&stationData._stationLocation&&stationData._stationLocation.latitude),localLon=parseCaserneCoordinate(stationData&&stationData._stationLocation&&stationData._stationLocation.longitude);
      if(stationData&&!validCaserneCoordinates(localLat,localLon)&&validCaserneCoordinates(legacyLat,legacyLon)){
        stationData._stationLocation={latitude:legacyLat,longitude:legacyLon,address:String(legacyStation.adresse||'')};
      }
      if(stationData&&stationData._operationalStartGeolocationEnabled===undefined&&legacyStation&&typeof legacyStation._operationalStartGeolocationEnabled==='boolean')stationData._operationalStartGeolocationEnabled=legacyStation._operationalStartGeolocationEnabled;
      if(stationData&&stationData._stationLocation&&validCaserneCoordinates(parseCaserneCoordinate(stationData._stationLocation.latitude),parseCaserneCoordinate(stationData._stationLocation.longitude))){
        const station=CASERNES.find(function(item){return item.id===cid;});
        if(station){station.latitude=parseCaserneCoordinate(stationData._stationLocation.latitude);station.longitude=parseCaserneCoordinate(stationData._stationLocation.longitude);station.adresse=stationData._stationLocation.address||station.adresse||'';station._operationalStartGeolocationEnabled=stationData._operationalStartGeolocationEnabled!==false;}
      }
    });
  }
  if(activeReportSnapshot&&Date.now()-_jbEditLock<15000&&CASERNE_DATA[CURRENT_CASERNE_ID]){
    const target=CASERNE_DATA[CURRENT_CASERNE_ID].ivs||(CASERNE_DATA[CURRENT_CASERNE_ID].ivs=[]);
    const index=target.findIndex(function(iv){return iv&&iv.id===activeReportId;});
    if(index>=0)target[index]=activeReportSnapshot;else target.push(activeReportSnapshot);
  }
  if(Array.isArray(data.NAT)){NAT.length=0;data.NAT.forEach(n=>NAT.push(n));}
  if(Array.isArray(data.ACT_TYPES)){ACT_TYPES.length=0;data.ACT_TYPES.forEach(a=>ACT_TYPES.push(a));}
  const normalizedActTypes=[],normalizedActLabels=new Set();
  ACT_TYPES.forEach(a=>{
    a.l=normalizeAdminExpenseType(a.l);
    a.cat=isAdminExpenseCategory(a.cat)||defaultActivityCategory(a.l)===ADMIN_EXPENSE_CATEGORY?ADMIN_EXPENSE_CATEGORY:(a.cat||defaultActivityCategory(a.l));
    const key=a.l.toLocaleLowerCase('fr');
    if(!normalizedActLabels.has(key)){normalizedActLabels.add(key);normalizedActTypes.push(a);}
  });
  ACT_TYPES.length=0;normalizedActTypes.forEach(a=>ACT_TYPES.push(a));
  Object.values(CASERNE_DATA).forEach(cd=>{
    (cd&&Array.isArray(cd.activites)?cd.activites:[]).forEach(a=>{
      const normalizedType=normalizeAdminExpenseType(a.type);
      if(normalizedType!==a.type||isAdminExpenseCategory(a.categorie)||defaultActivityCategory(normalizedType)===ADMIN_EXPENSE_CATEGORY){
        a.type=normalizedType;a.categorie=ADMIN_EXPENSE_CATEGORY;
      }
    });
  });
  if(Array.isArray(data.REPORT_TYPES)){REPORT_TYPES.length=0;data.REPORT_TYPES.forEach(r=>REPORT_TYPES.push(r));}
  if(data.ENGIN_TYPES&&data.ENGIN_TYPES.length){ENGIN_TYPES.length=0;data.ENGIN_TYPES.forEach(t=>ENGIN_TYPES.push(t));}
  if(Array.isArray(data.COM)){COM.length=0;data.COM.forEach(c=>COM.push(c));}
  if(data.APL_COUNTER)Object.assign(APL_COUNTER,data.APL_COUNTER);
  if(data.INT_GLOBAL_COUNTER)Object.assign(INT_GLOBAL_COUNTER,data.INT_GLOBAL_COUNTER);
  if(data.INT_CAS_COUNTER)Object.assign(INT_CAS_COUNTER,data.INT_CAS_COUNTER);
  if(data.PILP_COUNTER)Object.assign(PILP_COUNTER,data.PILP_COUNTER);
  if(data.DISPOS_UNLOCKED)Object.assign(DISPOS_UNLOCKED,data.DISPOS_UNLOCKED);
  if(data.DISPO_REQUESTS)Object.assign(DISPO_REQUESTS,data.DISPO_REQUESTS);
  if(data.LOGIN_HISTORY_DELETED)LOGIN_HISTORY_DELETED={...data.LOGIN_HISTORY_DELETED};
  if(data.LOGIN_HISTORY)LOGIN_HISTORY=loginHistoryRetentionPartition(data.LOGIN_HISTORY.filter(function(entry){return!LOGIN_HISTORY_DELETED[entry.id];})).kept;
  // Migration fonctions formateur
  const MFF={'EAP 1 (Op\u00e9rateur des Activit\u00e9s Physiques)':'EAP 1','EAP 2 (\u00c9ducateur des Activit\u00e9s Physiques)':'EAP 2','EAP 3 (Conseiller des Activit\u00e9s Physiques)':'EAP 3','ACCPRO (Accompagnateur de Proximit\u00e9)':'ACCPRO','FOR ACC (Formateur Accompagnateur)':'FOR ACC','FPS (Formateur Premier Secours)':'FPS','FFPS (Formateur de formateur de premiers secours)':'FFPS'};
  function migrateUser(u){if(u.fonctionsFormateur&&u.fonctionsFormateur.length){const m=u.fonctionsFormateur.map(f=>MFF[f]||f);u.fonctionsFormateur=[...new Set(m)];}}
  CASERNES.forEach(cas=>(cas.users||[]).forEach(migrateUser));
  Object.values(CASERNE_DATA).forEach(cd=>{if(cd&&typeof cd==='object'&&cd.users)(cd.users||[]).forEach(migrateUser);});
  Object.keys(CASERNE_DATA).forEach(cid=>{
    const cd=CASERNE_DATA[cid];if(!cd||!Array.isArray(cd.users))return;
    let responsableTrouve=false;
    cd.users.forEach(u=>{
      if(u.responsableFormation===true&&!responsableTrouve){
        responsableTrouve=true;u.caserneId=cid;u.rights=Array.isArray(u.rights)?u.rights:[];
        if(!u.rights.includes('Formation'))u.rights.push('Formation');
      }else if(u.responsableFormation===true)u.responsableFormation=false;
    });
  });
  // Réhydrater les photos (exclues du push JSONBin) depuis localStorage local
  try{
    Object.keys(CASERNE_DATA).forEach(function(cid){
      const cas=CASERNE_DATA[cid];
      if(!cas||typeof cas!=='object')return;
      ['ivs','pilpIvs'].forEach(function(coll){
        if(Array.isArray(cas[coll]))cas[coll].forEach(_rehydratePhoto);
      });
    });
  }catch(e){console.warn('[AGAI] rehydrate photo error:',e);}
  normalizeAllAccountMetadata();
  // Resynchroniser les variables globales si une caserne est active
  if(CURRENT_CASERNE_ID&&typeof syncCaserneContext==='function')syncCaserneContext();
}
// ══════════════════════════════════════════════════════
// Ancien connecteur conservé uniquement pour permettre une migration explicite.
// Les identifiants privés ne sont jamais intégrés au fichier distribué.
const JSONBIN_ID  = AGAI_RUNTIME_CONFIG.jsonbinId||'';
const JSONBIN_KEY = '';
const JSONBIN_URL = JSONBIN_ID ? 'https://api.jsonbin.io/v3/b/' + JSONBIN_ID : '';
let JB_CACHE_KEY = 'agai_jb_cache';
let _jbSaveTimer  = null;
let _jbSaving     = false;
let _jbPollTimer  = null;
let _jbLastPush   = 0;
let _jbEditLock   = 0; // timestamp de la dernière modification — bloque le pull pendant 15s
window._agaiSyncHealth=window._agaiSyncHealth||{lastOkAt:null,lastErrorAt:null,lastError:'',state:'loading'};

function _jbSetStatus(state){
  let el=document.getElementById('jb-status');
  if(!el){el=document.createElement('div');el.id='jb-status';document.body.appendChild(el);}
  const queued=typeof _rcPendingCountInScope==='function'?_rcPendingCountInScope():0;
  const queuedElsewhere=typeof _rcPendingDirty!=='undefined'?Math.max(0,_rcPendingDirty.size-queued):0;
  const rejected=typeof _rcRejectedSummary==='function'?_rcRejectedSummary():{count:0,conflicts:0,types:[]};
  const conflictCount=Number(rejected.conflicts)||0;
  const configCount=Number(rejected.configs)||0;
  // Une file différée de la caserne active reste non synchronisée. Une ligne
  // d'une autre caserne est signalée, mais ne bloque pas la session courante.
  if(state==='ok'&&queued)state='pending';
  if(rejected.count&&state!=='saving'&&state!=='loading')state='error';
  const cfg={ok:{txt:'☁️ Sync OK',bg:'#ECFDF5',color:'#065F46'},saving:{txt:'⏳ Sync...',bg:'#FFF7ED',color:'#92400E'},pending:{txt:'⏳ Sync en attente',bg:'#FFF7ED',color:'#92400E'},error:{txt:'⚠️ Sync KO',bg:'#FEF2F2',color:'#991B1B'},loading:{txt:'⏳ Chargement',bg:'#EFF6FF',color:'#1D4ED8'}};
  const c=cfg[state]||cfg.ok;
  const syncError=typeof _rcLastSyncError!=='undefined'?_rcLastSyncError:'';
  window._agaiSyncHealth.state=state;
  if(state==='ok'&&!queued){window._agaiSyncHealth.lastOkAt=Date.now();window._agaiSyncHealth.lastError='';}
  if(state==='error'){window._agaiSyncHealth.lastErrorAt=Date.now();window._agaiSyncHealth.lastError=syncError||'Erreur de synchronisation';}
  const lastOkLabel=state==='ok'&&window._agaiSyncHealth.lastOkAt?' · '+new Date(window._agaiSyncHealth.lastOkAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'';
  el.textContent=c.txt+lastOkLabel+((state==='pending'||state==='error')&&queued?' ('+queued+' en attente)':'')+(conflictCount?' · '+conflictCount+' en conflit':'')+(rejected.count-conflictCount?' · '+(rejected.count-conflictCount)+' refusée(s)':'')+(queuedElsewhere?' · '+queuedElsewhere+' autre caserne en attente':'');
  if(typeof agaiScheduleLegacyCheck==='function')agaiScheduleLegacyCheck();
  const legacyLabel=typeof agaiLegacyPendingLabel==='function'?agaiLegacyPendingLabel():'';
  const legacyPending=!!legacyLabel;
  if(legacyPending)el.textContent+=' · '+legacyLabel;
  // Rester visible sur l'application, mais sous les fenêtres de saisie (z-index 200).
  el.style.cssText='position:fixed;bottom:8px;right:8px;z-index:150;padding:4px 10px;border-radius:20px;font-size:11px;font-weight:600;background:'+c.bg+';color:'+c.color+';box-shadow:0 1px 4px rgba(0,0,0,.15);cursor:pointer;';
  el.title=(conflictCount?'Conflit entre appareils : saisie locale conservée, sans écrasement du serveur. Contactez un administrateur ; ne videz pas les données de cet appareil.':rejected.count?'Action refusée par le serveur, conservée sur cet appareil ('+rejected.types.join(', ')+'). Touchez pour une nouvelle tentative ; si le refus persiste, contactez un administrateur.':state==='error'&&syncError?syncError:(state==='pending'?'Des actions de cette caserne restent à transmettre — cliquer pour les relancer maintenant':state==='ok'&&window._agaiLocalCacheLimited?'Supabase synchronisé — cache hors ligne limité sur cet appareil':'Dernière synchronisation réussie : '+(window._agaiSyncHealth.lastOkAt?new Date(window._agaiSyncHealth.lastOkAt).toLocaleString('fr-FR'):'—')+' — cliquer pour synchroniser maintenant'))+(queuedElsewhere?' Une action d’une autre caserne reste conservée sur cet appareil ; revenir à cette caserne pour la transmettre.':'');
  el.onclick=function(){
    if(legacyPending&&state==='ok'&&typeof agaiShowLegacyPending==='function'){agaiShowLegacyPending();return;}
    if(configCount){agaiOpenStationConfigRecovery();return;}
    if(conflictCount&&typeof agaiShowLocalConflictResolution==='function'){
      agaiShowLocalConflictResolution();return;
    }
    if(conflictCount)alert('Conflit de synchronisation\n\n'+conflictCount+' intervention(s) modifiée(s) sur deux appareils. La saisie locale est conservée et ne remplacera pas automatiquement la version du serveur. Contactez un administrateur ; ne videz pas les données de cet appareil.\n\nVersion : '+APP_VERSION);
    else if(rejected.count)alert('Diagnostic de synchronisation\n\n'+rejected.count+' action(s) refusée(s) par le serveur et conservée(s) sur cet appareil. Type(s) : '+rejected.types.join(', ')+'.\nUne nouvelle tentative va être lancée. Si le refus persiste, contactez un administrateur.\n\nVersion : '+APP_VERSION);
    else if(state==='error'&&syncError)alert('Diagnostic de synchronisation\n\n'+syncError+'\n\nVersion : '+APP_VERSION);
    jbSyncNow();
  };
  if(configCount)el.title='Configuration locale à vérifier. Touchez pour comparer avec le serveur et sauvegarder avant toute reprise. Les piquets du serveur restent protégés.';
}

function saveData(immediate){
  try{
    // Forcer la resynchronisation des variables globales avant sauvegarde
    if(CURRENT_CASERNE_ID&&typeof syncCaserneContext==='function')syncCaserneContext();
    // Reparer avant la mise en cache un ancien doublon d'id qui ferait fusionner
    // deux interventions distinctes lors de la synchronisation Supabase.
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcRepairDuplicateLocalRecordIds==='function'){
      _rcRepairDuplicateLocalRecordIds();
    }
    const data=_buildDataObject();
    let queued=Promise.resolve(true);
    if(typeof USE_RECORDS!=='undefined'&&USE_RECORDS&&typeof _rcTrackChangedRecords==='function'){
      let previous=_agaiLastDataSnapshot;
      if(!previous)try{const raw=localStorage.getItem(JB_CACHE_KEY);if(raw)previous=JSON.parse(raw);}catch(e){}
      // Sans référence fiable, ne jamais classer toute la base comme modifiée.
      // Les actions critiques sont déjà inscrites explicitement dans la file.
      if(previous)queued=_rcTrackChangedRecords(previous,data);
    }
    _writeLocalCache(data);
    if(_jbSaveTimer)clearTimeout(_jbSaveTimer);
    // Push immédiat pour les opérations critiques (changements de statut, etc.)
    if(immediate===true){
      _jbSaveTimer=null;
      // Ne pas acquitter puis supprimer une ligne avant la fin de son écriture IndexedDB.
      if(USE_RECORDS)return Promise.resolve(queued)
        .catch(function(error){console.warn('[AGAI] File locale indisponible :',error);return false;})
        .then(function(){return _rcPush(false);});
      return USE_SUPABASE?_sbPush(data):_jbPush(data);
    }
    _jbSaveTimer=window.setTimeout(function(){
      _jbSaveTimer=null;
      Promise.resolve(queued).catch(function(error){
        console.warn('[AGAI] File locale indisponible :',error);
      }).then(function(){
        // Reconstruire les données fraîches au moment du push.
        if(CURRENT_CASERNE_ID&&typeof syncCaserneContext==='function')syncCaserneContext();
        const freshData=_buildDataObject();
        _writeLocalCache(freshData);
        if(USE_RECORDS){_rcPush(false);}else if(USE_SUPABASE){_sbPush(freshData);}else{_jbPush(freshData);}
      }).catch(function(error){console.warn('[AGAI] Envoi différé impossible :',error);});
    },2000);
  }catch(e){console.warn('[AGAI] saveData error:',e);return Promise.resolve(false);}
}

// ── PUSH : écrit uniquement la caserne active ──
async function _jbPush(data){
  if(_jbSaving){window.setTimeout(function(){_jbPush(data);},1000);return;}
  _jbSaving=true;_jbSetStatus('saving');
  try{
    // Lire d'abord les données actuelles du Bin
    const getResp=await fetch(JSONBIN_URL+'?meta=false',{headers:{'X-Master-Key':JSONBIN_KEY,'X-Access-Key':JSONBIN_KEY}});
    if(!getResp.ok)throw new Error('GET HTTP '+getResp.status);
    const current=await getResp.json();
    // Fusionner : garder les données des autres casernes, merger intelligemment la nôtre
    const merged=Object.assign({},current,data);
    merged.CASERNE_DATA=Object.assign({},current.CASERNE_DATA||{});
    Object.keys(data.CASERNE_DATA||{}).forEach(cid=>{
      const remCas=current.CASERNE_DATA&&current.CASERNE_DATA[cid];
      const myCas=data.CASERNE_DATA[cid];
      if(!remCas||typeof remCas!=='object'){
        merged.CASERNE_DATA[cid]=myCas;
        return;
      }
      // Fusion au niveau des enregistrements pour la même caserne
      const mergeById=(loc,rem)=>{
        const map={};
        (rem||[]).forEach(x=>{if(x&&x.id)map[x.id]=x;});
        (loc||[]).forEach(x=>{if(x&&x.id)map[x.id]=x;});
        return Object.values(map).sort((a,b)=>(b.h||'').localeCompare(a.h||''));
      };
      merged.CASERNE_DATA[cid]=Object.assign({},remCas,myCas);
      merged.CASERNE_DATA[cid].ivs=mergeById(myCas.ivs,remCas.ivs);
      merged.CASERNE_DATA[cid].pilpIvs=mergeById(myCas.pilpIvs,remCas.pilpIvs);
      merged.CASERNE_DATA[cid].equipes=mergeById(myCas.equipes,remCas.equipes);
      merged.CASERNE_DATA[cid].activites=mergeById(myCas.activites,remCas.activites);
      merged.CASERNE_DATA[cid].fmpas=mergeById(myCas.fmpas,remCas.fmpas);
      merged.CASERNE_DATA[cid].formStag=mergeById(myCas.formStag,remCas.formStag);
      merged.CASERNE_DATA[cid].formForm=mergeById(myCas.formForm,remCas.formForm);
      // Dispos : fusionner par semaine et par login
      const remDispos=remCas.dispos||{};
      const myDispos=myCas.dispos||{};
      const mergedDispos=Object.assign({},remDispos);
      Object.keys(myDispos).forEach(wk=>{
        mergedDispos[wk]=Object.assign({},remDispos[wk]||{},myDispos[wk]);
      });
      merged.CASERNE_DATA[cid].dispos=mergedDispos;
      // Users : la version locale prime (seul l'admin modifie les users)
      merged.CASERNE_DATA[cid].users=myCas.users||remCas.users;
    });
    // Fusionner les données globales
    // Pendant une édition locale récente (ex. changement de mot de passe superadmin),
    // conserver la version locale pour ne pas l'écraser avec la version distante.
    if(typeof _jbEditLock!=='undefined' && (Date.now()-_jbEditLock < 15000) && typeof GLOBAL_ACCOUNTS!=='undefined' && GLOBAL_ACCOUNTS.length){
      merged.GLOBAL_ACCOUNTS=GLOBAL_ACCOUNTS.map(a=>({...a}));
    } else {
      merged.GLOBAL_ACCOUNTS=data.GLOBAL_ACCOUNTS;
    }
    merged.NAT=data.NAT;
    merged.ACT_TYPES=data.ACT_TYPES;
    merged.REPORT_TYPES=data.REPORT_TYPES;
    merged.COM=data.COM;
    merged.APL_COUNTER=Object.assign({},current.APL_COUNTER||{},data.APL_COUNTER||{});
    merged.INT_GLOBAL_COUNTER=Object.assign({},current.INT_GLOBAL_COUNTER||{},data.INT_GLOBAL_COUNTER||{});
    merged.INT_CAS_COUNTER=Object.assign({},current.INT_CAS_COUNTER||{},data.INT_CAS_COUNTER||{});
    merged.PILP_COUNTER=Object.assign({},current.PILP_COUNTER||{},data.PILP_COUNTER||{});
    merged.DISPO_REQUESTS=Object.assign({},current.DISPO_REQUESTS||{},data.DISPO_REQUESTS||{});
    merged.DISPOS_UNLOCKED=Object.assign({},current.DISPOS_UNLOCKED||{},data.DISPOS_UNLOCKED||{});
    merged.LOGIN_HISTORY_DELETED=Object.assign({},current.LOGIN_HISTORY_DELETED||{},data.LOGIN_HISTORY_DELETED||{});
    merged.LOGIN_HISTORY=loginHistoryRetentionPartition((data.LOGIN_HISTORY||current.LOGIN_HISTORY||[]).filter(function(entry){return!merged.LOGIN_HISTORY_DELETED[entry.id];})).kept;
    merged.v=data.v;
    // Sauvegarder le merge — version allégée pour le PUT (réduit le payload sous
    // la limite JSONBin). On ne touche PAS à `merged` : le cache local garde tout.
    const lite=_stripHeavyForPush(merged);
    const putResp=await fetch(JSONBIN_URL,{method:'PUT',headers:{'Content-Type':'application/json','X-Master-Key':JSONBIN_KEY,'X-Access-Key':JSONBIN_KEY,'X-Bin-Versioning':'false'},body:JSON.stringify(lite)});
    if(!putResp.ok)throw new Error('PUT HTTP '+putResp.status);
    // Mettre à jour le cache local avec la version mergée COMPLÈTE (avec photos)
    _writeLocalCache(merged);
    _jbLastPush=Date.now();
    _jbSetStatus('ok');
  }catch(e){console.warn('[AGAI] Push error:',e);_jbSetStatus('error');}
  finally{_jbSaving=false;}
}

// ── Allègement du payload pour le PUT JSONBin ──
// Retire UNIQUEMENT des champs de cache régénérables et les photos base64.
// WHITELIST INVERSÉE STRICTE : ne JAMAIS toucher _autorisationData, logoB64,
// ni aucune donnée structurée. Ces champs sont les seuls supprimés :
//   - iv._pdfAutorisation / iv._pdfAttestation : HTML régénérable par
//     _buildAutorisationHTML() à partir de iv._autorisationData (conservé).
//   - iv._frelonData.photo : image base64, conservée en localStorage local
//     (clé agai_photo_<ivId>) et donc consultable sur l'appareil d'origine.
const _PHOTO_LS_PREFIX='agai_photo_';
function _stripHeavyForPush(src){
  // Clone profond pour ne jamais altérer la source.
  const out=JSON.parse(JSON.stringify(src));
  if(out.CASERNE_DATA){
    Object.keys(out.CASERNE_DATA).forEach(function(cid){
      const cas=out.CASERNE_DATA[cid];
      if(!cas||typeof cas!=='object')return;
      ['ivs','pilpIvs'].forEach(function(coll){
        if(!Array.isArray(cas[coll]))return;
        cas[coll].forEach(function(iv){
          if(!iv||typeof iv!=='object')return;
          // Cache PDF régénérable
          delete iv._pdfAutorisation;
          delete iv._pdfAttestation;
          delete iv._pdfAutorisations;
          delete iv._pdfAttestations;
          delete iv._pdfCache;
          delete iv.frelonPhotos;
          // Photo frelon : conserver en localStorage local, retirer du push
          if(iv._frelonData&&iv._frelonData.photo&&iv.id){
            try{localStorage.setItem(_PHOTO_LS_PREFIX+iv.id,iv._frelonData.photo);}catch(e){}
            iv._frelonData=Object.assign({},iv._frelonData);
            delete iv._frelonData.photo;
          }
        });
      });
    });
  }
  return out;
}

// Safari iOS limite fortement localStorage. La copie locale est seulement un
// cache : elle peut donc exclure les documents régénérables sans retirer leurs
// données sources. Si Safari exige temporairement la place de l'ancienne et de
// la nouvelle valeur, retirer uniquement l'ancien cache puis réessayer.
function _writeLocalCache(data){
  let compact;
  try{compact=_stripHeavyForPush(data);}
  catch(error){console.warn('[AGAI] Allègement du cache impossible :',error);return false;}
  if(PERSONNEL_ONLINE_GATE){
    if(Array.isArray(compact.GLOBAL_ACCOUNTS))compact.GLOBAL_ACCOUNTS=compact.GLOBAL_ACCOUNTS.map(_rcAccountWithoutCredential);
    Object.values(compact.CASERNE_DATA||{}).forEach(function(caserne){
      if(caserne&&Array.isArray(caserne.users))caserne.users=caserne.users.map(_rcAccountWithoutCredential);
    });
  }
  const serialized=JSON.stringify(compact);
  try{_agaiLastDataSnapshot=JSON.parse(serialized);}catch(snapshotError){_agaiLastDataSnapshot=null;}
  try{localStorage.setItem(JB_CACHE_KEY,serialized);window._agaiLocalCacheLimited=false;return true;}
  catch(firstError){
    try{
      localStorage.removeItem(JB_CACHE_KEY);
      localStorage.setItem(JB_CACHE_KEY,serialized);
      window._agaiLocalCacheLimited=false;
      return true;
    }catch(secondError){
      // La synchronisation distante reste valide même si le cache hors ligne
      // ne tient pas sur cet appareil. Ne jamais transformer ce cas en Sync KO.
      console.warn('[AGAI] Cache local saturé, données conservées dans Supabase :',secondError);
      window._agaiLocalCacheLimited=true;
      return false;
    }
  }
}
function _isLocalStorageQuotaError(error){
  const name=String(error&&error.name||''),message=String(error&&error.message||error||'');
  return /quota|storage.*exceed|exceed.*storage/i.test(name+' '+message)||Number(error&&error.code)===22||Number(error&&error.code)===1014;
}

// Réhydrate une photo depuis localStorage si absente après un pull.
function _rehydratePhoto(iv){
  if(!iv||!iv.id)return;
  if(iv._frelonData&&!iv._frelonData.photo){
    try{
      const p=localStorage.getItem(_PHOTO_LS_PREFIX+iv.id);
      if(p)iv._frelonData.photo=p;
    }catch(e){}
  }
}


// ── PULL : met à jour uniquement les casernes des autres utilisateurs ──
async function _jbPull(silent){
  if(_jbSaving||_jbSaveTimer)return true;
  try{
    if(!silent)_jbSetStatus('loading');
    const resp=await fetch(JSONBIN_URL+'?meta=false',{headers:{'X-Master-Key':JSONBIN_KEY,'X-Access-Key':JSONBIN_KEY}});
    if(!resp.ok)throw new Error('HTTP '+resp.status);
    const remote=await resp.json();
    if(!remote||typeof remote!=='object')throw new Error('Données invalides');
    // Fusionner intelligemment : ne pas écraser la caserne active
    const activeCid=CURRENT_CASERNE_ID;
    if(remote.CASERNE_DATA&&activeCid){
      // Sauvegarder les données locales de la caserne active
      const myData=JSON.parse(JSON.stringify(CASERNE_DATA[activeCid]||{}));
      // Appliquer toutes les données distantes
      _applyDataObject(remote);
      const remoteData=CASERNE_DATA[activeCid]||{};
      // Fusion au niveau des enregistrements individuels
      // IVS : garder toutes les interventions des deux, la version locale prime
      const mergeById=(local,remote)=>{
        const map={};
        (remote||[]).forEach(x=>{if(x&&x.id)map[x.id]=x;});
        (local||[]).forEach(x=>{if(x&&x.id)map[x.id]=x;}); // local écrase remote
        return Object.values(map).sort((a,b)=>(b.h||'').localeCompare(a.h||''));
      };
      CASERNE_DATA[activeCid].ivs=mergeById(myData.ivs,remoteData.ivs);
      CASERNE_DATA[activeCid].pilpIvs=mergeById(myData.pilpIvs,remoteData.pilpIvs);
      CASERNE_DATA[activeCid].equipes=mergeById(myData.equipes,remoteData.equipes);
      CASERNE_DATA[activeCid].activites=mergeById(myData.activites,remoteData.activites);
      CASERNE_DATA[activeCid].fmpas=mergeById(myData.fmpas,remoteData.fmpas);
      CASERNE_DATA[activeCid].formStag=mergeById(myData.formStag,remoteData.formStag);
      CASERNE_DATA[activeCid].formForm=mergeById(myData.formForm,remoteData.formForm);
      // Dispos : fusionner par semaine et par login
      const myDispos=myData.dispos||{};
      const remDispos=remoteData.dispos||{};
      const mergedDispos=Object.assign({},remDispos);
      Object.keys(myDispos).forEach(wk=>{
        mergedDispos[wk]=Object.assign({},remDispos[wk]||{},myDispos[wk]);
      });
      // Si édition en cours, garder les dispos locales
      if(Date.now()-_jbEditLock < 15000){
        CASERNE_DATA[activeCid].dispos=myDispos;
      } else {
        CASERNE_DATA[activeCid].dispos=mergedDispos;
      }
      // Users : garder la version locale (seul l'admin modifie les users)
      if(myData.users&&myData.users.length>0){
        CASERNE_DATA[activeCid].users=myData.users;
      }
    } else {
      _applyDataObject(remote);
    }
    _postLoadInit();
    if(activeCid)syncCaserneContext();
    // Mettre à jour le cache avec la version fusionnée
    const merged=JSON.parse(JSON.stringify(remote));
    if(activeCid&&CASERNE_DATA[activeCid])merged.CASERNE_DATA[activeCid]=CASERNE_DATA[activeCid];
    _writeLocalCache(merged);
    try{rI();}catch(e){}try{rPilp();}catch(e){}try{rAccueil();}catch(e){}try{rHist();}catch(e){}try{rAstrDispo();}catch(e){}try{rAstrEquipes();}catch(e){}
    const isTyping=document.getElementById('admin-add')&&document.getElementById('admin-add').style.display!=='none'
      &&(document.getElementById('nu-prenom')?.value||document.getElementById('nu-nom')?.value||document.getElementById('nu-mdp')?.value);
    if(!isTyping){try{rAdm();}catch(e){}}
    _jbSetStatus('ok');return true;
  }catch(e){console.warn('[AGAI] Pull error:',e);_jbSetStatus('error');return false;}
}

// ── Polling toutes les 15s ──
function _jbStartPolling(){
  if(_jbPollTimer)clearInterval(_jbPollTimer);
  _jbPollTimer=window.setInterval(function(){
    if(_jbSaving||_jbSaveTimer)return;
    if(Date.now()-_jbLastPush < 10000)return;
    if(Date.now()-_jbEditLock < 15000)return;
    _jbPull(true);
  },15000);
}

async function _rcBootstrapSync(){
  const durableRows=await _rcOutboxGetRows();
  if(durableRows.length||_rcPendingDirty.size){
    const recovered=await _rcRecoverPendingQueue(durableRows);
    if(recovered)await _rcPush(false);
  }
  // Même si une écriture reste différée, charger ensuite le serveur. Sans ce
  // passage, un appareil neuf affichait des équipes et véhicules vides jusqu'à
  // la disparition complète de sa file locale.
  return _rcPull(false);
}

function loadData(){
  // Avec le nouveau controle d'acces, aucune fiche ni cache ne doit etre lu
  // avant que le serveur ait authentifie le personnel.
  if(PERSONNEL_ONLINE_GATE){
    // Au rechargement, attendre la fin des scripts différés, puis reprendre
    // une session encore valide sans demander à nouveau le mot de passe.
    if(document.readyState==='complete')_agaiQueueSessionRestore();
    else document.addEventListener('DOMContentLoaded',_agaiQueueSessionRestore,{once:true});
    return;
  }
  const cache=localStorage.getItem(JB_CACHE_KEY);
  if(cache){
    try{
      const data=JSON.parse(cache);
      _applyDataObject(data);_postLoadInit();
      if(CURRENT_CASERNE_ID)syncCaserneContext();
    }catch(e){}
  }
  if(USE_RECORDS){
    _rcBootstrapSync().then(function(){_rcStartRealtime();_rcStartPolling();});
  }else if(USE_SUPABASE){
    _sbPull(false).then(function(){_sbStartRealtime();_sbStartPolling();});
  }else{
    _jbPull(false).then(function(){_jbStartPolling();});
  }
}

function _loadClear(){
  try{
    let raw=localStorage.getItem(STORAGE_KEY);
    if(!raw){const oldKeys=['agai_v14','agai_v13'];for(const k of oldKeys){const r=localStorage.getItem(k);if(r){raw=r;break;}}}
    if(raw){const data=JSON.parse(raw);_applyDataObject(data);_postLoadInit();saveData();showToast('Données migrées ✓','success');}
  }catch(e){console.warn('[AGAI] Chargement impossible:',e);}
  if(USE_RECORDS){
    _rcBootstrapSync().then(function(){_rcStartRealtime();_rcStartPolling();});
  }else if(USE_SUPABASE){
    _sbPull(false).then(function(){_sbStartRealtime();_sbStartPolling();});
  }else{
    _jbPull(false).then(function(){_jbStartPolling();});
  }
}

async function _agaiLoadSavedSessionData(stored){
  // L'identité a déjà été vérifiée par _agaiOnlineCheckSavedSession.
  await _rcSelectAuthenticatedQueue({login:stored.login,caserneId:stored.caserneId});
  const previous={user:CU,role:GLOBAL_ROLE,station:CURRENT_CASERNE_ID};
  CU={l:stored.login,caserneId:stored.caserneId,
    appRole:stored.globalRole==='chef_corps'?'chef_corps':stored.globalRole==='superadmin'?'superadmin':'agent'};
  GLOBAL_ROLE=stored.globalRole||null;
  CURRENT_CASERNE_ID=stored.globalRole==='chef_corps'?null:stored.caserneId;
  agaiApplyAdminStationHeader();
  try{
    const durableRows=await _rcOutboxGetRows();
    // Une ancienne trace de connexion d'un autre titulaire ne doit jamais
    // être envoyée sous la session que l'on reprend.
    _rcForeignLoginPendingIds=new Set(durableRows.filter(function(row){
      return row&&row.type==='login'&&(!row.data||row.data.login!==stored.login);
    }).map(function(row){return row.id;}));
    // La réception précède tout envoi de la file locale. La reprise complète
    // validera ensuite le rôle avant que la synchronisation redémarre.
    return await _rcPull(false,true,true);
  }finally{
    CU=previous.user;GLOBAL_ROLE=previous.role;CURRENT_CASERNE_ID=previous.station;
    agaiApplyAdminStationHeader();
    syncCaserneContext();
  }
}

let _agaiSessionRestorePromise=null;
let _agaiSessionRestoreRetryTimer=null,_agaiSessionRestoreRetryCount=0;
function _agaiStopSessionRestoreRetry(){
  if(_agaiSessionRestoreRetryTimer){clearTimeout(_agaiSessionRestoreRetryTimer);_agaiSessionRestoreRetryTimer=null;}
  _agaiSessionRestoreRetryCount=0;
}
function _agaiCanRetrySessionRestore(){
  if(!PERSONNEL_ONLINE_GATE||CU||document.hidden||(typeof navigator!=='undefined'&&navigator.onLine===false))return false;
  const stored=_readStoredSession();
  return !!(stored&&stored.token&&stored.login&&Number(stored.expiresAt)>Date.now());
}
function _agaiScheduleSessionRestoreRetry(){
  if(_agaiSessionRestoreRetryTimer||!_agaiCanRetrySessionRestore())return;
  const waits=[1000,3000,5000,10000,30000];
  const wait=waits[Math.min(_agaiSessionRestoreRetryCount++,waits.length-1)];
  _agaiSessionRestoreRetryTimer=setTimeout(function(){
    _agaiSessionRestoreRetryTimer=null;
    if(_agaiCanRetrySessionRestore())_agaiQueueSessionRestore();
  },wait);
}
function _agaiQueueSessionRestore(){
  if(CU||_agaiSessionRestorePromise||(PERSONNEL_ONLINE_GATE&&document.hidden))return;
  if(_agaiSessionRestoreRetryTimer){clearTimeout(_agaiSessionRestoreRetryTimer);_agaiSessionRestoreRetryTimer=null;}
  _agaiSessionRestorePromise=Promise.resolve().then(_restoreSessionAfterLoad)
    .catch(function(error){console.warn('[AGAI] Restauration de session impossible:',error);})
    .finally(function(){
      document.documentElement.classList.remove('agai-restoring-session');
      _agaiSessionRestorePromise=null;
      if(CU)_agaiStopSessionRestoreRetry();else _agaiScheduleSessionRestoreRetry();
    });
  return _agaiSessionRestorePromise;
}
window.addEventListener('online',function(){
  if(PERSONNEL_ONLINE_GATE&&!CU&&_readStoredSession())_agaiQueueSessionRestore();
});
document.addEventListener('visibilitychange',function(){
  if(!document.hidden&&_agaiCanRetrySessionRestore())_agaiQueueSessionRestore();
});
window.addEventListener('pageshow',function(){
  if(_agaiCanRetrySessionRestore())_agaiQueueSessionRestore();
});
function _postLoadInit(){
  if(CASERNE_DATA._global&&CASERNE_DATA._global.logoB64){
    window._LOGO_OVERRIDE='data:'+(CASERNE_DATA._global.logoMime||'image/jpeg')+';base64,'+CASERNE_DATA._global.logoB64;
  }
  try{agaiMigrateOperationalStatusMetadata();}catch(error){console.warn('[AGAI] Mise à niveau des statuts historiques impossible:',error);}
  if(!CU)_agaiQueueSessionRestore();
}

function jbSyncNow(){
  if(typeof _agaiAllowServerProbeNow==='function')_agaiAllowServerProbeNow();
  if(USE_RECORDS&&typeof _rcPendingCountInScope==='function'&&_rcPendingCountInScope()){
    // Un clic utilisateur signifie « réessayer maintenant » : ne pas attendre
    // la fin du délai de cinq minutes des lignes temporairement isolées.
    if(typeof _rcClearDeferred==='function')_rcClearDeferred(Array.from(_rcPendingDirty).filter(function(id){return _rcPendingIdInScope(id)&&!(_rcDeferredDirty[id]&&_rcDeferredDirty[id].kind==='local-conflict');}));
    _jbSetStatus('pending');
    // Toujours recevoir et rapprocher avant le moindre renvoi. Une ancienne
    // file volumineuse ne doit jamais saturer le serveur ni les autres appareils.
    Promise.resolve(_rcRecoverPendingQueue()).then(function(ok){
      if(ok)return _rcPush(false);
    }).finally(function(){_rcRequestRealtimePull(150);});
    showToast('Nouvelle tentative de synchronisation lancée','info');
    return;
  }
  const puller = USE_RECORDS ? _rcPull : (USE_SUPABASE ? _sbPull : _jbPull);
  puller(false).then(function(ok){
    if(ok)showToast(USE_RECORDS&&_rcPendingDirty.size>_rcPendingCountInScope()?'Cette caserne est synchronisée ; une action d’une autre caserne reste en attente sur cet appareil.':'Données synchronisées ✓','success');
    else showToast('Erreur de synchronisation','error');
  });
}

function _agaiCanManageBackups(){
  return isSuperAdmin()||hasRight('Administration');
}

const AGAI_RECOVERY_DB='agai-recovery';
const AGAI_RECOVERY_STORE='snapshots';
const AGAI_RECOVERY_LIMIT=5;
function _agaiRecoveryOpen(){
  return new Promise(function(resolve,reject){
    if(!window.indexedDB){reject(new Error('Stockage de récupération indisponible'));return;}
    const request=indexedDB.open(AGAI_RECOVERY_DB,1);
    request.onupgradeneeded=function(){const db=request.result;if(!db.objectStoreNames.contains(AGAI_RECOVERY_STORE))db.createObjectStore(AGAI_RECOVERY_STORE,{keyPath:'id'});};
    request.onsuccess=function(){resolve(request.result);};
    request.onerror=function(){reject(request.error||new Error('Ouverture impossible'));};
  });
}
async function agaiListRecoveryCheckpoints(){
  const db=await _agaiRecoveryOpen();
  try{return await new Promise(function(resolve,reject){const request=db.transaction(AGAI_RECOVERY_STORE,'readonly').objectStore(AGAI_RECOVERY_STORE).getAll();request.onsuccess=function(){resolve((request.result||[]).sort(function(a,b){return Number(b.createdAt)-Number(a.createdAt);}));};request.onerror=function(){reject(request.error);};});}
  finally{db.close();}
}
async function _agaiDeleteRecoveryCheckpoint(id){
  const db=await _agaiRecoveryOpen();
  try{await new Promise(function(resolve,reject){const request=db.transaction(AGAI_RECOVERY_STORE,'readwrite').objectStore(AGAI_RECOVERY_STORE).delete(id);request.onsuccess=function(){resolve();};request.onerror=function(){reject(request.error);};});}
  finally{db.close();}
}
async function agaiCreateRecoveryCheckpoint(reason,quiet){
  if(!_agaiCanManageBackups())return false;
  try{
    const previous=await agaiListRecoveryCheckpoints();
    for(const extra of previous.slice(AGAI_RECOVERY_LIMIT-1))await _agaiDeleteRecoveryCheckpoint(extra.id);
    const now=Date.now(),record={id:'recovery-'+now+'-'+Math.random().toString(36).slice(2,8),createdAt:now,reason:String(reason||'Sauvegarde manuelle'),createdBy:CU&&CU.l||'',appVersion:APP_VERSION,data:_buildDataObject()};
    const db=await _agaiRecoveryOpen();
    try{await new Promise(function(resolve,reject){const request=db.transaction(AGAI_RECOVERY_STORE,'readwrite').objectStore(AGAI_RECOVERY_STORE).put(record);request.onsuccess=function(){resolve();};request.onerror=function(){reject(request.error);};});}
    finally{db.close();}
    if(!quiet)showToast('Point de restauration créé','success');
    refreshRecoveryCheckpointsPanel();
    return true;
  }catch(error){console.warn('[AGAI] Point de restauration impossible',error);if(!quiet)showToast('Point de restauration impossible sur cet appareil','warn');return false;}
}
async function agaiRequireRecoveryCheckpoint(reason){
  const created=await agaiCreateRecoveryCheckpoint(reason,true);
  if(created)return true;
  return window.confirm('Le point de restauration n’a pas pu être créé sur cet appareil. Continuer malgré tout ?');
}
async function agaiRestoreRecoveryCheckpoint(id){
  if(!isSuperAdmin()){showToast('Accès réservé au super-administrateur','warn');return;}
  const entries=await agaiListRecoveryCheckpoints(),entry=entries.find(function(item){return item.id===id;});
  if(!entry||!entry.data){showToast('Point de restauration introuvable','error');return;}
  if(!window.confirm('Restaurer ce point ? Un point de sécurité de la situation actuelle sera créé avant la restauration.'))return;
  if(!await agaiRequireRecoveryCheckpoint('Avant restauration du '+new Date(entry.createdAt).toLocaleString('fr-FR')))return;
  _applyDataObject(entry.data);_postLoadInit();_writeLocalCache(entry.data);saveData(true);if(CURRENT_CASERNE_ID)syncCaserneContext();
  showToast('Données restaurées et synchronisation lancée','success');renderSuperAdmin();
}
async function agaiRemoveRecoveryCheckpoint(id){
  if(!isSuperAdmin())return;
  if(!window.confirm('Supprimer ce point de restauration local ?'))return;
  await _agaiDeleteRecoveryCheckpoint(id);refreshRecoveryCheckpointsPanel();
}
function renderRecoveryCheckpointsPanel(){
  return '<div style="background:#fff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #E2E8F0;"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><h3 style="font-size:15px;font-weight:700;margin:0;">🛟 Points de restauration</h3><button class="btn sm" style="margin-left:auto;" onclick="agaiCreateRecoveryCheckpoint(\'Sauvegarde manuelle\')">＋ Créer maintenant</button></div><div style="font-size:11px;color:#64748B;margin:6px 0 10px;">Les 5 derniers points sont conservés uniquement sur cet appareil. Un point est créé avant une suppression ou une restauration.</div><div id="sa-recovery-list" style="font-size:11px;color:#64748B;">Chargement…</div></div>';
}
async function refreshRecoveryCheckpointsPanel(){
  const target=document.getElementById('sa-recovery-list');if(!target)return;
  try{const entries=await agaiListRecoveryCheckpoints();target.innerHTML=entries.length?entries.map(function(entry){return '<div style="display:flex;align-items:center;gap:8px;border-top:1px solid #F1F5F9;padding:8px 0;"><span style="flex:1;"><strong>'+escHtml(new Date(entry.createdAt).toLocaleString('fr-FR'))+'</strong><br>'+escHtml(entry.reason||'Sauvegarde')+(entry.createdBy?' · '+escHtml(entry.createdBy):'')+'</span><button class="btn sm" onclick="agaiRestoreRecoveryCheckpoint(\''+entry.id+'\')">Restaurer</button><button class="btn sm" style="color:#B42318;" onclick="agaiRemoveRecoveryCheckpoint(\''+entry.id+'\')">Supprimer</button></div>';}).join(''):'Aucun point de restauration sur cet appareil.';}catch(error){target.textContent='Stockage de récupération indisponible sur cet appareil.';}
}

function agaiExportBackup(){
  if(!_agaiCanManageBackups()){showToast('Accès refusé','error');return;}
  const envelope={
    format:'AGAI_BACKUP',
    version:1,
    exportedAt:new Date().toISOString(),
    exportedBy:CU&&CU.l?CU.l:'',
    data:_buildDataObject()
  };
  const blob=new Blob([JSON.stringify(envelope,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download='AGAI_sauvegarde_'+new Date().toISOString().slice(0,10)+'.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast('Sauvegarde exportée ✓','success');
}

function agaiImportBackup(input){
  if(!_agaiCanManageBackups()){showToast('Accès refusé','error');input.value='';return;}
  const file=input.files&&input.files[0];
  if(!file)return;
  if(file.size>25*1024*1024){showToast('Sauvegarde trop volumineuse (25 Mo maximum)','error');input.value='';return;}
  const reader=new FileReader();
  reader.onload=function(){
    try{
      const envelope=JSON.parse(String(reader.result||''));
      if(!envelope||envelope.format!=='AGAI_BACKUP'||envelope.version!==1||!envelope.data)throw new Error('Format de sauvegarde non reconnu');
      if(!Array.isArray(envelope.data.CASERNES)||!envelope.data.CASERNE_DATA||typeof envelope.data.CASERNE_DATA!=='object')throw new Error('Contenu incomplet');
      confirmModal('Restaurer cette sauvegarde ? Les données locales actuelles seront remplacées.',async function(){
        if(!await agaiRequireRecoveryCheckpoint('Avant import d’une sauvegarde'))return;
        _applyDataObject(envelope.data);
        _postLoadInit();
        _writeLocalCache(envelope.data);
        saveData(true);
        if(CURRENT_CASERNE_ID)syncCaserneContext();
        showToast('Sauvegarde restaurée ✓','success');
        cM();
      });
    }catch(e){
      showToast('Restauration impossible : '+e.message,'error');
    }finally{
      input.value='';
    }
  };
  reader.onerror=function(){showToast('Lecture de la sauvegarde impossible','error');input.value='';};
  reader.readAsText(file);
}

// ══════════════════════════════════════════════════════
// MODULE SUPABASE (bascule prudente)
// ══════════════════════════════════════════════════════
// Le drapeau USE_SUPABASE et les constantes SB_* sont déclarés plus haut
// (près des variables globales) pour éviter tout risque de zone morte temporelle.

let _sbSaving    = false;
let _sbSaveTimer = null;
let _sbRealtime  = null;
let _sbPollTimer = null;

function _agaiDataAccessToken(){
  return PERSONNEL_ONLINE_GATE?_agaiAuthAccessToken():SB_KEY;
}
const _sbHeaders = {
  'apikey': SB_KEY,
  // La bascule reste inactive tant que PERSONNEL_ONLINE_GATE est désactivé.
  // Ensuite chaque requête de données doit porter le jeton Auth du titulaire.
  get Authorization(){return 'Bearer '+(_agaiDataAccessToken()||'session-indisponible');},
  'Content-Type': 'application/json'
};
function agaiApplyAdminStationHeader(){
  if(CU&&CU.appRole==='administrateur_caserne'&&CURRENT_CASERNE_ID&&CURRENT_CASERNE_ID!==CU.caserneId)
    _sbHeaders['x-agai-admin-caserne']=CURRENT_CASERNE_ID;
  else delete _sbHeaders['x-agai-admin-caserne'];
  delete _sbHeaders['x-agai-operational-caserne'];
  if(typeof personnelOperationalContext==='function'&&personnelOperationalContext())_sbHeaders['x-agai-operational-caserne']=CURRENT_CASERNE_ID;
}

// ── Découpe l'objet global en lignes par caserne + 1 ligne _GLOBAL ──
function _sbSplitRows(data){
  const rows = [];
  // Ligne globale : tout ce qui n'est pas dans CASERNE_DATA
  const globalPayload = {
    v: data.v,
    CASERNES: data.CASERNES,
    GLOBAL_ACCOUNTS: data.GLOBAL_ACCOUNTS,
    NAT: data.NAT,
    ACT_TYPES: data.ACT_TYPES,
    REPORT_TYPES: data.REPORT_TYPES,
    COM: data.COM,
    ENGIN_TYPES: data.ENGIN_TYPES,
    APL_COUNTER: data.APL_COUNTER,
    INT_GLOBAL_COUNTER: data.INT_GLOBAL_COUNTER,
    INT_CAS_COUNTER: data.INT_CAS_COUNTER,
    PILP_COUNTER: data.PILP_COUNTER,
    DISPOS_UNLOCKED: data.DISPOS_UNLOCKED,
    DISPO_REQUESTS: data.DISPO_REQUESTS,
    LOGIN_HISTORY: data.LOGIN_HISTORY,
    LOGIN_HISTORY_DELETED: data.LOGIN_HISTORY_DELETED
  };
  rows.push({ caserne: SB_GLOBAL_ROW, data: globalPayload });
  // Clés globales rangées dans CASERNE_DATA (ex. _cabbalrActif, _global)
  const globalCdKeys = {};
  Object.keys(data.CASERNE_DATA || {}).forEach(cid => {
    if (cid === '_cabbalrActif' || cid === '_initCabbalr' || cid === '_global') {
      globalCdKeys[cid] = data.CASERNE_DATA[cid];
    } else {
      rows.push({ caserne: cid, data: data.CASERNE_DATA[cid] });
    }
  });
  // Stocker les clés globales de CASERNE_DATA dans la ligne _GLOBAL
  if (Object.keys(globalCdKeys).length) {
    globalPayload._CD_GLOBAL = globalCdKeys;
  }
  return rows;
}

// ── Reconstruit l'objet global à partir des lignes Supabase ──
function _sbAssembleRows(rows){
  const data = { CASERNE_DATA: {} };
  rows.forEach(r => {
    if (r.caserne === SB_GLOBAL_ROW) {
      const g = r.data || {};
      Object.assign(data, {
        v: g.v, CASERNES: g.CASERNES, GLOBAL_ACCOUNTS: g.GLOBAL_ACCOUNTS,
        NAT: g.NAT, ACT_TYPES: g.ACT_TYPES, REPORT_TYPES: g.REPORT_TYPES, COM: g.COM, ENGIN_TYPES: g.ENGIN_TYPES, APL_COUNTER: g.APL_COUNTER,
        INT_GLOBAL_COUNTER: g.INT_GLOBAL_COUNTER, INT_CAS_COUNTER: g.INT_CAS_COUNTER,
        PILP_COUNTER: g.PILP_COUNTER, DISPOS_UNLOCKED: g.DISPOS_UNLOCKED,
        DISPO_REQUESTS: g.DISPO_REQUESTS, LOGIN_HISTORY: g.LOGIN_HISTORY,
        LOGIN_HISTORY_DELETED: g.LOGIN_HISTORY_DELETED
      });
      if (g._CD_GLOBAL) Object.keys(g._CD_GLOBAL).forEach(k => { data.CASERNE_DATA[k] = g._CD_GLOBAL[k]; });
    } else {
      data.CASERNE_DATA[r.caserne] = r.data;
    }
  });
  return data;
}

// ── PUSH Supabase : upsert ligne par ligne ──
async function _sbPush(data){
  if(PERSONNEL_ONLINE_GATE)return;
  if (_sbSaving) { window.setTimeout(function(){ _sbPush(data); }, 1000); return; }
  _sbSaving = true; _jbSetStatus('saving');
  try {
    // Allègement identique à JSONBin (photos + PDF régénérables)
    const lite = _stripHeavyForPush(data);
    let rows = _sbSplitRows(lite);
    // ── SÉCURITÉ MULTI-UTILISATEURS ──
    // Un utilisateur ne pousse QUE les lignes qu'il a le droit de modifier :
    // sa caserne active + la ligne globale. Sinon il écraserait les casernes
    // des autres avec sa copie locale (potentiellement périmée).
    // Le superadmin (qui édite légitimement plusieurs casernes) pousse tout.
    if (!(typeof isSuperAdmin === 'function' && isSuperAdmin())) {
      const allowed = new Set([SB_GLOBAL_ROW]);
      if (CURRENT_CASERNE_ID) allowed.add(CURRENT_CASERNE_ID);
      rows = rows.filter(function(r){ return allowed.has(r.caserne); });
    }
    const currentUser = (typeof CU !== 'undefined' && CU) ? (CU.l || '') : '';
    const payload = rows.map(r => ({
      caserne: r.caserne,
      data: r.data,
      updated_by: currentUser
    }));
    const resp = await fetch(SB_REST + '/caserne_data', {
      method: 'POST',
      headers: Object.assign({}, _sbHeaders, { 'Prefer': 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(payload)
    });
    if (!resp.ok) throw new Error('Supabase POST HTTP ' + resp.status);
    // Cache local complet (avec photos)
    if(_rcDirtyGeneration===generationAtStart){
      _writeLocalCache(data);
    }
    _jbLastPush = Date.now();
    _jbSetStatus('ok');
  } catch(e) {
    console.warn('[AGAI][SB] Push error:', e); _jbSetStatus('error');
  } finally {
    _sbSaving = false;
  }
}

// ── PULL Supabase : lit toutes les lignes et fusionne ──
async function _sbPull(silent){
  if(PERSONNEL_ONLINE_GATE)return false;
  if (_sbSaving) return true;
  try {
    if (!silent) _jbSetStatus('loading');
    const resp = await fetch(SB_REST + '/caserne_data?select=caserne,data', { headers: _sbHeaders });
    if (!resp.ok) throw new Error('Supabase GET HTTP ' + resp.status);
    const rows = await resp.json();
    if (!Array.isArray(rows)) throw new Error('Données invalides');
    const remote = _sbAssembleRows(rows);
    // Réutilise EXACTEMENT la même logique de fusion que JSONBin
    const activeCid = CURRENT_CASERNE_ID;
    if (remote.CASERNE_DATA && activeCid) {
      const myData = JSON.parse(JSON.stringify(CASERNE_DATA[activeCid] || {}));
      _applyDataObject(remote);
      const remoteData = CASERNE_DATA[activeCid] || {};
      const mergeById = (local, rem) => {
        const map = {};
        (rem || []).forEach(x => { if (x && x.id) map[x.id] = x; });
        (local || []).forEach(x => { if (x && x.id) map[x.id] = x; });
        return Object.values(map).sort((a,b) => (b.h||'').localeCompare(a.h||''));
      };
      CASERNE_DATA[activeCid].ivs      = mergeById(myData.ivs, remoteData.ivs);
      CASERNE_DATA[activeCid].pilpIvs  = mergeById(myData.pilpIvs, remoteData.pilpIvs);
      CASERNE_DATA[activeCid].equipes  = mergeById(myData.equipes, remoteData.equipes);
      CASERNE_DATA[activeCid].activites= mergeById(myData.activites, remoteData.activites);
      CASERNE_DATA[activeCid].fmpas    = mergeById(myData.fmpas, remoteData.fmpas);
      CASERNE_DATA[activeCid].formStag = mergeById(myData.formStag, remoteData.formStag);
      CASERNE_DATA[activeCid].formForm = mergeById(myData.formForm, remoteData.formForm);
      const myDispos = myData.dispos || {};
      const remDispos = remoteData.dispos || {};
      const mergedDispos = Object.assign({}, remDispos);
      Object.keys(myDispos).forEach(wk => {
        mergedDispos[wk] = Object.assign({}, remDispos[wk] || {}, myDispos[wk]);
      });
      if (Date.now() - _jbEditLock < 15000) {
        CASERNE_DATA[activeCid].dispos = myDispos;
      } else {
        CASERNE_DATA[activeCid].dispos = mergedDispos;
      }
      if (myData.users && myData.users.length > 0) {
        CASERNE_DATA[activeCid].users = myData.users;
      }
    } else {
      _applyDataObject(remote);
    }
    _postLoadInit();
    if (activeCid) syncCaserneContext();
    const merged = JSON.parse(JSON.stringify(remote));
    if (activeCid && CASERNE_DATA[activeCid]) merged.CASERNE_DATA[activeCid] = CASERNE_DATA[activeCid];
    _writeLocalCache(merged);
    try{rI();}catch(e){}try{rPilp();}catch(e){}try{rAccueil();}catch(e){}try{rHist();}catch(e){}try{rAstrDispo();}catch(e){}try{rAstrEquipes();}catch(e){}
    const isTyping = document.getElementById('admin-add') && document.getElementById('admin-add').style.display !== 'none'
      && (document.getElementById('nu-prenom')?.value || document.getElementById('nu-nom')?.value || document.getElementById('nu-mdp')?.value);
    if (!isTyping) { try{rAdm();}catch(e){} }
    _jbSetStatus('ok'); return true;
  } catch(e) {
    console.warn('[AGAI][SB] Pull error:', e); _jbSetStatus('error'); return false;
  }
}

// ── Temps réel Supabase via WebSocket ──
function _sbStartRealtime(){
  if(PERSONNEL_ONLINE_GATE)return;
  try {
    if (_sbRealtime) { try{ _sbRealtime.close(); }catch(e){} _sbRealtime = null; }
    const dataToken=_agaiDataAccessToken();
    if(PERSONNEL_ONLINE_GATE&&!dataToken)return;
    const wsUrl = SB_URL.replace('https://', 'wss://') + '/realtime/v1/websocket?apikey=' + SB_KEY + '&vsn=1.0.0';
    const ws = new WebSocket(wsUrl);
    _sbRealtime = ws;
    ws.onopen = function(){
      // S'abonner aux changements de la table caserne_data
      ws.send(JSON.stringify({
        topic: 'realtime:public:caserne_data',
        event: 'phx_join',
        payload: { config: { postgres_changes: [{ event: '*', schema: 'public', table: 'caserne_data' }] }, access_token:dataToken },
        ref: '1'
      }));
      // Heartbeat toutes les 25s pour garder la connexion vivante
      ws._hb = setInterval(function(){
        try { ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: 'hb' })); } catch(e){}
      }, 25000);
    };
    ws.onmessage = function(msg){
      try {
        const m = JSON.parse(msg.data);
        if (m.event === 'postgres_changes') {
          // Un autre utilisateur a modifié quelque chose → on tire les données
          if (_sbSaving) return;
          if (Date.now() - _jbLastPush < 3000) return; // ignorer notre propre écho
          if (Date.now() - _jbEditLock < 15000) return; // édition en cours
          _sbPull(true);
        }
      } catch(e){}
    };
    ws.onclose = function(){
      if (ws._hb) clearInterval(ws._hb);
      // Reconnexion auto après 5s si Supabase toujours actif
      if (USE_SUPABASE) window.setTimeout(_sbStartRealtime, 5000);
    };
    ws.onerror = function(){ try{ ws.close(); }catch(e){} };
  } catch(e) {
    console.warn('[AGAI][SB] Realtime error:', e);
    // Repli sur polling si le temps réel échoue
    _sbStartPolling();
  }
}

// ── Polling de secours (si WebSocket indisponible) ──
function _sbStartPolling(){
  if(PERSONNEL_ONLINE_GATE)return;
  if (_sbPollTimer) clearInterval(_sbPollTimer);
  _sbPollTimer = window.setInterval(function(){
    if (_sbSaving) return;
    if (Date.now() - _jbLastPush < 10000) return;
    if (Date.now() - _jbEditLock < 15000) return;
    _sbPull(true);
  }, 30000); // 30s : filet de sécurité, le temps réel fait le gros du travail
}


// ── MIGRATION : copie le bin JSONBin complet vers Supabase ──
async function _sbMigrateFromJsonbin(){
  if(PERSONNEL_ONLINE_GATE)return;
  if(!confirm('Migrer toutes les données JSONBin vers Supabase ?\n\nCela COPIE les données (rien n\'est supprimé côté JSONBin).\nÀ faire une seule fois, avant de basculer en mode Supabase.'))return;
  _jbSetStatus('saving');
  try{
    // 1) Lire le bin JSONBin complet
    const getResp=await fetch(JSONBIN_URL+'?meta=false',{headers:{'X-Master-Key':JSONBIN_KEY,'X-Access-Key':JSONBIN_KEY}});
    if(!getResp.ok)throw new Error('Lecture JSONBin HTTP '+getResp.status);
    const full=await getResp.json();
    if(!full||typeof full!=='object')throw new Error('Données JSONBin invalides');
    // 2) Découper en lignes (sans allègement : on migre tout ce que JSONBin contient)
    const rows=_sbSplitRows(full);
    const payload=rows.map(r=>({caserne:r.caserne,data:r.data,updated_by:'migration'}));
    // 3) Upsert vers Supabase
    const resp=await fetch(SB_REST+'/caserne_data',{
      method:'POST',
      headers:Object.assign({},_sbHeaders,{'Prefer':'resolution=merge-duplicates,return=minimal'}),
      body:JSON.stringify(payload)
    });
    if(!resp.ok)throw new Error('Écriture Supabase HTTP '+resp.status);
    _jbSetStatus('ok');
    showToast('Migration réussie ✓ ('+rows.length+' lignes)','success');
    alert('Migration terminée avec succès !\n\n'+rows.length+' lignes copiées vers Supabase.\n\nVous pouvez maintenant vérifier dans Supabase, puis basculer USE_SUPABASE sur true quand vous êtes prêt.');
  }catch(e){
    console.warn('[AGAI][SB] Migration error:',e);
    _jbSetStatus('error');
    showToast('Erreur de migration','error');
    alert('Erreur lors de la migration :\n'+e.message);
  }
}

// ══════════════════════════════════════════════════════
// MODULE RECORDS (Option 3 : une ligne par enregistrement)
// Drapeau USE_RECORDS déclaré près des globales.
// ══════════════════════════════════════════════════════

const RC_SEP = '__'; // séparateur d'id : CIS02__iv__APL_2026_000009
const RC_REST = SB_URL + '/rest/v1/records';
// La vue conserve les règles de lecture des fiches et ne transmet au
// personnel que ses disponibilités et les semaines publiées.
const RC_READ_REST = SB_URL + '/rest/v1/agai_records_sync';
const RC_ATOMIC_RPC = SB_URL + '/rest/v1/rpc/'
  + (PERSONNEL_ONLINE_GATE?'agai_atomic_upsert_record_auth':'agai_atomic_upsert_record');
const RC_NOTICE_CLASSIFY_RPC = SB_URL + '/rest/v1/rpc/agai_classify_completed_notice';
const RC_ATOMIC_HEALTH_RPC = SB_URL + '/rest/v1/rpc/agai_atomic_health';
const RC_TEAM_PIQUET_RPC = SB_URL + '/rest/v1/rpc/agai_save_unvalidated_piquet_week';
const RC_TEAM_PIQUET_VALIDATE_RPC = SB_URL + '/rest/v1/rpc/agai_validate_piquet_week';
async function _rcValidateTeamPiquetWeek(week,piquets){
  if(!CU||!_rcCanWriteTeamPiquetConfig())throw new Error('Droit de validation indisponible.');
  const expected=JSON.parse(JSON.stringify(piquets||[]));
  if(!expected.length||expected.some(function(p){return !p||typeof p!=='object'||Array.isArray(p);}))
    throw new Error('Aucun piquet valide à transmettre pour cette semaine.');
  const response=await _agaiFetchWithTimeout(RC_TEAM_PIQUET_VALIDATE_RPC,{
    method:'POST',headers:_sbHeaders,body:JSON.stringify({p_week:week,p_expected:expected})
  },45000);
  if(!response.ok){
    let detail='';try{detail=await response.text();}catch(error){}
    if(/AGAI_PIQUET_REVISION_CONFLICT/.test(detail))
      throw new Error('Les piquets ne sont pas encore identiques sur le serveur. La saisie locale est conservée ; attendez la synchronisation.');
    if(/AGAI_PIQUET_INCOMPLETE/.test(detail))
      throw new Error('La semaine ne contient aucun piquet valide sur le serveur.');
    throw new Error('Validation refusée (HTTP '+response.status+'). Aucun piquet local supprimé.');
  }
  return true;
}
let _rcAtomicServerState='unknown';
let _rcAtomicServerCheckedAt=0;
let _rcAtomicServerHealth=null;
async function _rcCheckAtomicServer(force){
  if(!USE_RECORDS)return false;
  if(!force&&_rcAtomicServerCheckedAt&&Date.now()-_rcAtomicServerCheckedAt<5*60*1000)return _rcAtomicServerState==='active';
  _rcAtomicServerCheckedAt=Date.now();
  try{
    const response=await _agaiFetchWithTimeout(RC_ATOMIC_HEALTH_RPC,{method:'POST',headers:_sbHeaders,body:'{}'},10000);
    _rcAtomicServerState=response.ok?'active':(response.status===404?'missing':'error');
    if(response.ok)try{_rcAtomicServerHealth=await response.json();}catch(error){_rcAtomicServerHealth=null;}
  }catch(error){_rcAtomicServerState='error';}
  const target=document.getElementById('sa-atomic-state');
  if(target){
    const labels={active:'Active',missing:'Script v238 à installer',error:'Vérification impossible',unknown:'Vérification…'};
    const anomalies=_rcAtomicServerHealth?Number(_rcAtomicServerHealth.duplicateVehicles||0)+Number(_rcAtomicServerHealth.duplicatePersonnel||0)+Number(_rcAtomicServerHealth.duplicateNumbers||0):0;
    target.textContent=(_rcAtomicServerState==='active'&&anomalies?'Active · '+anomalies+' anomalie(s) historique(s)':labels[_rcAtomicServerState]||labels.unknown);
    target.style.color=_rcAtomicServerState==='active'?(anomalies?'#B45309':'#047857'):_rcAtomicServerState==='missing'?'#B45309':'#B91C1C';
  }
  return _rcAtomicServerState==='active';
}
let _rcSaving = false;
let _rcPulling = false;
let _rcRealtime = null;
let _rcPollTimer = null;
let _rcLastPush = 0;
let _rcRetryTimer = null;
let _rcRetryDelay = 2500;
let _rcDirtyGeneration = 0;
let _rcLastSyncError = '';
let _rcRealtimeReady = false;
let _rcRealtimePullTimer = null;
let _rcRealtimePullPending = false;
let _rcRealtimeReconnectTimer = null;
let _rcRealtimeReconnectDelay = 30000;
let _rcRealtimeJoinSequence = 0;
let _rcNeedsRecoveryPull = false;
let _rcInitialReconciliationDone = false;
let _rcRecoveryPromise = null;
const RC_FALLBACK_POLL_MS = 5*60*1000;
const RC_REALTIME_SAFETY_PULL_MS = 15*60*1000;
let _rcLastSafetyPullAt=Date.now();
// Pages réduites pour rester utilisable lorsque l'API Supabase est dégradée.
// Rester sous la limite usuelle de 1000 lignes de l'API, tout en réduisant
// le nombre d'allers-retours nécessaires au chargement d'une grosse caserne.
const RC_PULL_PAGE_SIZE = 500;
let RC_PENDING_DIRTY_KEY = 'agai_rc_pending_dirty';
let RC_PENDING_SINCE_KEY = 'agai_rc_pending_since';
let RC_DEFERRED_DIRTY_KEY = 'agai_rc_deferred_dirty';
let RC_OUTBOX_DB_NAME = 'agai-sync-outbox';
const RC_OUTBOX_STORE = 'records';
let _rcOutboxDbPromise = null;
let _rcOutboxSnapshotTimer = null;
function _rcResetOutboxDb(db){
  try{if(db)db.close();}catch(e){}
  _rcOutboxDbPromise=null;
}
function _rcOpenOutboxDb(){
  if(_rcOutboxDbPromise)return _rcOutboxDbPromise;
  _rcOutboxDbPromise=new Promise(function(resolve,reject){
    if(!window.indexedDB){reject(new Error('IndexedDB indisponible'));return;}
    const request=indexedDB.open(RC_OUTBOX_DB_NAME,1);
    request.onupgradeneeded=function(){
      const db=request.result;
      if(!db.objectStoreNames.contains(RC_OUTBOX_STORE))db.createObjectStore(RC_OUTBOX_STORE,{keyPath:'id'});
    };
    request.onsuccess=function(){
      const db=request.result;
      db.onversionchange=function(){_rcResetOutboxDb(db);};
      if('onclose' in db)db.onclose=function(){_rcOutboxDbPromise=null;};
      resolve(db);
    };
    request.onerror=function(){reject(request.error||new Error('Ouverture IndexedDB impossible'));};
  }).catch(function(error){
    _rcOutboxDbPromise=null;
    console.warn('[AGAI][RC] File durable indisponible :',error);
    return null;
  });
  return _rcOutboxDbPromise;
}
async function _rcOutboxPutRows(rows){
  const safeRows=_rcUniqueRowsById((rows||[]).filter(function(row){return row&&row.id;}));
  if(!safeRows.length)return true;
  // Capturer avant tout await : une nouvelle saisie ne peut mélanger sa base
  // avec le contenu d'un instantané plus ancien. Les métadonnées restent locales.
  const queuedAt=Date.now();
  const entries=safeRows.map(function(row){return JSON.parse(JSON.stringify({id:row.id,
    row:_rcTransportRow(row),queuedAt:queuedAt,
    piquetPending:typeof _rcTeamPiquetSnapshot==='function'?_rcTeamPiquetSnapshot(row):null}));});
  const db=await _rcOpenOutboxDb();if(!db)return false;
  return new Promise(function(resolve){
    let tx,store;
    try{tx=db.transaction(RC_OUTBOX_STORE,'readwrite');store=tx.objectStore(RC_OUTBOX_STORE);}catch(error){_rcResetOutboxDb(db);resolve(false);return;}
    entries.forEach(function(entry){store.put(entry);});
    tx.oncomplete=function(){resolve(true);};
    tx.onerror=function(){console.warn('[AGAI][RC] Écriture file durable impossible :',tx.error);resolve(false);};
    tx.onabort=function(){resolve(false);};
  });
}
async function _rcOutboxGetRows(){
  const db=await _rcOpenOutboxDb();if(!db)return [];
  return new Promise(function(resolve){
    let tx,request;
    try{tx=db.transaction(RC_OUTBOX_STORE,'readonly');request=tx.objectStore(RC_OUTBOX_STORE).getAll();}catch(error){_rcResetOutboxDb(db);resolve([]);return;}
    request.onsuccess=function(){
      (request.result||[]).forEach(function(entry){if(typeof _rcTeamPiquetRestore==='function')_rcTeamPiquetRestore(entry);});
      resolve((request.result||[]).map(function(entry){return entry&&entry.row;}).filter(Boolean));
    };
    request.onerror=function(){console.warn('[AGAI][RC] Lecture file durable impossible :',request.error);resolve([]);};
  });
}
async function _rcOutboxDelete(ids){
  const unique=Array.from(new Set((ids||[]).filter(Boolean)));if(!unique.length)return true;
  const db=await _rcOpenOutboxDb();if(!db)return false;
  return new Promise(function(resolve){
    let tx,store;
    try{tx=db.transaction(RC_OUTBOX_STORE,'readwrite');store=tx.objectStore(RC_OUTBOX_STORE);}catch(error){_rcResetOutboxDb(db);resolve(false);return;}
    unique.forEach(function(id){store.delete(id);});
    tx.oncomplete=function(){resolve(true);};
    tx.onerror=function(){console.warn('[AGAI][RC] Nettoyage file durable impossible :',tx.error);resolve(false);};
    tx.onabort=function(){resolve(false);};
  });
}
// Les pierres tombales de l'historique sont un entretien automatique, pas des
// saisies opérationnelles. En mode Auth, le navigateur ne peut pas supprimer
// les journaux d'autres agents ; retirer seulement ces essais de sa file.
async function _rcDiscardPilotLoginTombstones(rows){
  if(!PERSONNEL_SECURE_CIS05_PILOT&&!PERSONNEL_ONLINE_GATE)return rows;
  const obsolete=(rows||[]).filter(function(row){return row&&row.type==='login'&&row.deleted===true;});
  if(!obsolete.length)return rows;
  const ids=obsolete.map(function(row){return row.id;});
  if(!await _rcOutboxDelete(ids))return rows;
  ids.forEach(function(id){_rcPendingDirty.delete(id);});
  _rcPersistPendingDirty();
  return rows.filter(function(row){return !(row&&row.type==='login'&&row.deleted===true);});
}
async function _rcReconcileOutboxWithRemote(remoteRows,durableRows){
  const remoteById={};
  (remoteRows||[]).forEach(function(row){if(row&&row.id)remoteById[row.id]=row;});
  const acknowledged=[];
  const memoryRows=typeof _buildDataObject==='function'&&typeof _rcSplitAll==='function'
    &&(typeof _agaiLastDataSnapshot==='undefined'||_agaiLastDataSnapshot!==null)?_rcSplitAll(_buildDataObject()):[];
  (durableRows||[]).forEach(function(row){
    if(!row||!row.id)return;
    const remote=remoteById[row.id];
    // Un ancien refus dû au mode admin peut reprendre automatiquement si sa
    // base ciblée est connue. Le RPC vérifiera encore la semaine sous verrou.
    if(remote&&row.type==='config'&&typeof _rcTeamPiquetPlan==='function'&&_rcTeamPiquetPlan(row)
      &&typeof _rcUseTeamPiquetRpc==='function'&&_rcUseTeamPiquetRpc(row)
      &&/AGAI_WRITE_FORBIDDEN|AGAI_PIQUET_STALE_REPLACEMENT/.test(String(_rcDeferredDirty[row.id]?.reason||''))){
      _rcClearDeferred([row.id],true);
    }
    if(row.type==='config'&&remote&&remote.type==='config'&&remote.caserne===row.caserne
      &&!remote.deleted&&!row.deleted
      &&String((row.data&&row.data.piquets&&row.data.piquets._replacementRevision)??'0')
        !==String((remote.data&&remote.data.piquets&&remote.data.piquets._replacementRevision)??'0')
      &&_rcPendingIdInScope(row.id)
      &&!(typeof _rcTeamPiquetPlan==='function'&&_rcTeamPiquetPlan(row)&&_rcUseTeamPiquetRpc(row))){
      _rcDeferFailedRow({row:row,status:400,detail:'AGAI_PIQUET_STALE_REPLACEMENT'});
    }
    if(row.deleted){
      if(remote&&remote.deleted&&remote.caserne===row.caserne&&remote.type===row.type)acknowledged.push(row.id);
      return;
    }
    const memory=memoryRows.find(function(item){return item.id===row.id;});
    if(memory&&_rcSyncSignature(memory)!==_rcSyncSignature(row))return;
    if(remote&&!remote.deleted&&_rcSyncSignature(remote)===_rcSyncSignature(row)){
      acknowledged.push(row.id);_rcRememberCallReceipt(row);
      if(row.type==='config'&&typeof _rcTeamPiquetPending!=='undefined'){
        delete _rcTeamPiquetPending[_rcTeamPiquetPendingKey(row.caserne)];_rcTeamPiquetPersist(_rcTeamPiquetPendingKey(row.caserne));
      }
    }
  });
  if(acknowledged.length){
    acknowledged.forEach(function(id){_rcPendingDirty.delete(id);});
    _rcClearDeferred(acknowledged,true);
    await _rcOutboxDelete(acknowledged);
    _rcPersistPendingDirty();
    console.info('[AGAI][RC] File nettoyée après confirmation distante :',acknowledged.length);
  }
  const acknowledgedSet=new Set(acknowledged);
  return (durableRows||[]).filter(function(row){return row&&row.id&&!acknowledgedSet.has(row.id);});
}
async function _rcFetchRemoteRowsForPending(durableRows){
  const ids=Array.from(new Set((durableRows||[]).map(function(row){return row&&row.id;}).filter(Boolean)));
  const remoteRows=[];
  // Les filtres contenant trop d'identifiants peuvent être rejetés en 503 par
  // le proxy Supabase lorsqu'il est sous charge. Cinq fiches suffisent pour
  // rapprocher progressivement la file sans fabriquer une URL volumineuse.
  for(let index=0;index<ids.length;index+=5){
    const chunk=ids.slice(index,index+5);
    const filter='('+chunk.map(function(id){return '"'+String(id).replace(/"/g,'')+'"';}).join(',')+')';
    const response=await _agaiFetchWithTimeout(RC_REST+'?id=in.'+encodeURIComponent(filter)+'&select=id,caserne,type,data,deleted',{headers:_sbHeaders},45000);
    if(!response.ok)throw new Error('reprise ciblée GET HTTP '+response.status);
    const rows=await response.json();
    if(Array.isArray(rows))remoteRows.push.apply(remoteRows,rows);
  }
  return _rcUniqueRowsById(remoteRows);
}
async function _rcRecoverPendingQueue(knownRows){
  if(_rcInitialReconciliationDone)return true;
  if(_rcRecoveryPromise)return _rcRecoveryPromise;
  _rcRecoveryPromise=(async function(){
    try{
      let localRows=knownRows||await _rcOutboxGetRows();
      localRows=await _rcDiscardPilotLoginTombstones(localRows);
      localRows=await _rcDiscardForeignSuperAdminDispoRows(localRows);
      localRows.forEach(function(row){if(row&&row.id)_rcPendingDirty.add(row.id);});
      _rcPersistPendingDirty();
      const durableRows=localRows.filter(_rcRowWritableHere);
      if(!durableRows.length){_rcInitialReconciliationDone=true;return true;}
      _jbSetStatus('loading');
      const remoteRows=await _rcFetchRemoteRowsForPending(durableRows);
      await _rcReconcileOutboxWithRemote(remoteRows,durableRows);
      _rcInitialReconciliationDone=true;
      _rcLastSyncError='';
      _jbSetStatus(_rcHasActivePending()?'pending':'ok');
      return true;
    }catch(error){
      const detail=String(error&&error.message||error||'Erreur inconnue');
      // Une indisponibilité 5xx de la lecture de contrôle ne doit pas bloquer
      // toutes les écritures locales. Les envois restent idempotents et sont
      // déjà protégés individuellement ; on autorise donc leur reprise puis la
      // prochaine réception réessaiera le rapprochement avec Supabase.
      if(/HTTP 50[234]|délai|timeout/i.test(detail)){
        console.warn('[AGAI][RC] Rapprochement Supabase indisponible, reprise directe de la file :',detail);
        _rcInitialReconciliationDone=true;
        _rcLastSyncError='';
        _jbSetStatus(_rcHasActivePending()?'pending':'ok');
        return true;
      }
      _rcLastSyncError='Reprise ciblée — '+detail;
      _jbSetStatus('error');
      return false;
    }finally{_rcRecoveryPromise=null;}
  })();
  return _rcRecoveryPromise;
}
function _rcScheduleOutboxSnapshot(){
  // Pendant une réception authentifiée, la mémoire n'est pas encore hydratée.
  // Ne pas remplacer une saisie durable par les valeurs initiales de l'interface.
  if(_rcPulling||(typeof _agaiLastDataSnapshot!=='undefined'&&_agaiLastDataSnapshot===null))return;
  if(_rcOutboxSnapshotTimer)clearTimeout(_rcOutboxSnapshotTimer);
  _rcOutboxSnapshotTimer=window.setTimeout(function(){
    _rcOutboxSnapshotTimer=null;
    try{
      const rows=_rcSplitAll(_buildDataObject()).filter(function(row){return _rcPendingDirty.has(row.id);});
      if(rows.length)_rcOutboxPutRows(rows);
    }catch(error){console.warn('[AGAI][RC] Instantané de la file impossible :',error);}
  },0);
}
function _rcRequestPersistentStorage(){
  try{
    if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){});
  }catch(e){}
}
function _rcLoadPendingDirty(){
  try{
    const saved=JSON.parse(localStorage.getItem(RC_PENDING_DIRTY_KEY)||'[]');
    return Array.isArray(saved)?saved.filter(Boolean):[];
  }catch(e){return [];}
}
const _rcPendingDirty = new Set(_rcLoadPendingDirty());
// Reçu mémoire distinct du marqueur « dirty » : un nettoyage local seul ne
// doit jamais être pris pour un acquittement de prise d'appel par le serveur.
const _rcServerReceipts=new Set();
function _rcRememberCallReceipt(row){
  if(row&&!row.deleted&&(row.type==='iv'||row.type==='pilp')&&row.data&&row.data._aplReservationKey)
    _rcServerReceipts.add(row.id);
}
let _rcForeignLoginPendingIds=new Set();
function _rcLoadPendingSince(){
  try{
    const saved=JSON.parse(localStorage.getItem(RC_PENDING_SINCE_KEY)||'{}');
    return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
  }catch(e){return {};}
}
const _rcPendingSince=_rcLoadPendingSince();
Array.from(_rcPendingDirty).forEach(function(id){if(!_rcPendingSince[id])_rcPendingSince[id]=Date.now();});
function _rcLoadDeferredDirty(){
  try{
    const saved=JSON.parse(localStorage.getItem(RC_DEFERRED_DIRTY_KEY)||'{}');
    return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
  }catch(e){return {};}
}
const _rcDeferredDirty=_rcLoadDeferredDirty();
let _rcQueueOwner='';
let _rcQueueReady=false;
let _rcQueueSelecting=false;
function _rcHasLegacyPending(){
  if(!_rcQueueOwner)return false;
  try{
    const saved=JSON.parse(localStorage.getItem('agai_rc_pending_dirty')||'[]');
    return Array.isArray(saved)&&saved.length>0;
  }catch(error){return true;}
}
async function _rcSelectAuthenticatedQueue(profile){
  if(!PERSONNEL_ONLINE_GATE)return;
  const login=String(profile&&profile.login||'').trim().toLowerCase();
  const station=String(profile&&profile.caserneId||'').trim();
  if(!login||!station)throw new Error('Identité de synchronisation absente');
  const owner=encodeURIComponent(station+'__'+login);
  if(_rcQueueOwner===owner&&_rcQueueReady)return;
  if(_rcQueueSelecting||_rcSaving||_rcPulling||_rcRecoveryPromise||(typeof _appelEnrInFlight!=='undefined'&&_appelEnrInFlight))
    throw new Error('Synchronisation en cours');
  _rcQueueSelecting=true;
  try{
    _rcStopPolling();_rcStopRealtime();
    if(_rcRetryTimer){clearTimeout(_rcRetryTimer);_rcRetryTimer=null;}
    if(_rcOutboxSnapshotTimer){clearTimeout(_rcOutboxSnapshotTimer);_rcOutboxSnapshotTimer=null;}
    if(_jbSaveTimer){clearTimeout(_jbSaveTimer);_jbSaveTimer=null;}
    // Terminer les écritures de l'ancien compte dans SON ancienne base.
    // Au premier passage, ne jamais écrire dans la file historique partagée.
    if(_rcQueueReady&&_rcQueueOwner&&CU){
      const rows=_rcSplitAll(_buildDataObject()).filter(function(row){return _rcPendingDirty.has(row.id);});
      if(rows.length&&!await _rcOutboxPutRows(rows))throw new Error('Conservation de la file précédente impossible');
    }
    if(_rcOutboxDbPromise){
      const previousDb=await _rcOutboxDbPromise;
      if(previousDb)previousDb.close();
      _rcOutboxDbPromise=null;
    }
    // Les anciennes clés, la base agai-sync-outbox et son cache restent
    // intacts et consultables par le diagnostic historique. Leur auteur n'est
    // pas établi : ne jamais les rejouer sous l'identité qui vient de s'ouvrir.
    RC_PENDING_DIRTY_KEY='agai_rc_pending_dirty_v2:'+owner;
    RC_PENDING_SINCE_KEY='agai_rc_pending_since_v2:'+owner;
    RC_DEFERRED_DIRTY_KEY='agai_rc_deferred_dirty_v2:'+owner;
    RC_OUTBOX_DB_NAME='agai-sync-outbox-v2-'+owner;
    JB_CACHE_KEY='agai_jb_cache_v2:'+owner;
    _rcPendingDirty.clear();
    _rcServerReceipts.clear();
    _rcLoadPendingDirty().forEach(function(id){_rcPendingDirty.add(id);});
    Object.keys(_rcPendingSince).forEach(function(id){delete _rcPendingSince[id];});
    Object.assign(_rcPendingSince,_rcLoadPendingSince());
    Object.keys(_rcDeferredDirty).forEach(function(id){delete _rcDeferredDirty[id];});
    Object.assign(_rcDeferredDirty,_rcLoadDeferredDirty());
    _rcForeignLoginPendingIds=new Set();
    _rcInitialReconciliationDone=false;_rcNeedsRecoveryPull=false;
    _rcLastSyncError='';_rcDirtyGeneration++;
    _agaiLastDataSnapshot=null;
    _rcQueueOwner=owner;_rcQueueReady=false;
    // Une interruption a pu laisser un marqueur et un cache plus récents que
    // l'instantané IndexedDB. Les conserver avant le premier chargement serveur.
    const raw=localStorage.getItem(JB_CACHE_KEY);
    if(raw&&_rcPendingDirty.size){
      const rows=_rcSplitAll(JSON.parse(raw)).filter(function(row){return _rcPendingDirty.has(row.id);});
      if(rows.length&&!await _rcOutboxPutRows(rows))throw new Error('Conservation des saisies du compte impossible');
    }
    _rcQueueReady=true;
  }finally{_rcQueueSelecting=false;}
}
function _rcPersistDeferredDirty(){
  try{localStorage.setItem(RC_DEFERRED_DIRTY_KEY,JSON.stringify(_rcDeferredDirty));}catch(e){}
}
function _rcConfigRecoveryHeld(id){
  const entry=_rcDeferredDirty[id];
  return !!(entry&&entry.type==='config'&&(entry.kind==='config-conflict'
    ||entry.kind==='server-refused'&&/AGAI_PIQUET_STALE_REPLACEMENT|AGAI_WRITE_FORBIDDEN/.test(String(entry.reason||''))));
}
async function _rcProtectStationConfigRows(rows){
  const configs=(rows||[]).filter(function(row){return row&&row.type==='config';});
  if(!configs.length)return rows;
  let remoteRows=[];
  try{remoteRows=await _rcFetchRemoteRowsForPending(configs);}
  catch(error){
    configs.forEach(function(row){_rcDeferFailedRow({row:row,status:503,detail:'Lecture de contrôle de la configuration indisponible'});});
    return rows.filter(function(row){return row.type!=='config';});
  }
  const blocked=new Set();
  configs.forEach(function(row){
    if(_rcConfigRecoveryHeld(row.id)){blocked.add(row.id);return;}
    const remote=remoteRows.find(function(item){return item.id===row.id;});
    if(!remote||remote.deleted||remote.caserne!==row.caserne||remote.type!=='config'||!remote.data){
      blocked.add(row.id);
      _rcDeferFailedRow({row:row,status:503,detail:'Configuration serveur non vérifiable ; saisie conservée'});
      return;
    }
    const revision=function(data){return String((data&&data.piquets&&data.piquets._replacementRevision)??'0');};
    if(revision(row.data)!==revision(remote.data)
      &&!(typeof _rcTeamPiquetPlan==='function'&&_rcTeamPiquetPlan(row)&&_rcUseTeamPiquetRpc(row))){
      blocked.add(row.id);
      _rcDeferFailedRow({row:row,status:400,detail:'AGAI_PIQUET_STALE_REPLACEMENT'});
    }
  });
  return rows.filter(function(row){return !blocked.has(row.id);});
}
function _rcIsDeferred(id){
  const entry=_rcDeferredDirty[id];
  // Un conflit soumis à arbitrage n'expire jamais au bout de 24 heures :
  // la reprise automatique ne doit pas rejouer le brouillon officiel.
  if(entry&&entry.kind==='local-conflict'||_rcConfigRecoveryHeld(id))return true;
  const until=Number(entry&&entry.until||0);
  if(!until)return false;
  if(until>Date.now())return true;
  delete _rcDeferredDirty[id];_rcPersistDeferredDirty();
  return false;
}
function _rcHasActivePending(){
  return Array.from(_rcPendingDirty).some(function(id){return _rcPendingIdInScope(id)&&!_rcIsDeferred(id);});
}
function _rcPendingCountInScope(){
  return Array.from(_rcPendingDirty).filter(_rcPendingIdInScope).length;
}
function _rcRejectedSummary(){
  const types=new Set();let count=0,conflicts=0,configs=0;
  Array.from(_rcPendingDirty).filter(_rcPendingIdInScope).forEach(function(id){
    const entry=_rcDeferredDirty[id];
    if(entry&&(entry.kind==='server-refused'||entry.kind==='local-conflict'||_rcConfigRecoveryHeld(id))&&_rcIsDeferred(id)){
      count++;if(entry.kind==='local-conflict')conflicts++;
      if(_rcConfigRecoveryHeld(id))configs++;
      types.add(String(entry.type||'action'));
    }
  });
  return {count:count,conflicts:conflicts,configs:configs,types:Array.from(types).sort()};
}
function _rcClearDeferred(ids,confirmed){
  let changed=false;
  (ids||[]).forEach(function(id){if(_rcDeferredDirty[id]&&(confirmed===true||!_rcConfigRecoveryHeld(id))){delete _rcDeferredDirty[id];changed=true;}});
  if(changed)_rcPersistDeferredDirty();
}
function _rcDeferFailedRow(failure){
  const row=failure&&failure.row;if(!row||!row.id)return false;
  const serverRefused=(Number(failure.status||0)===400||Number(failure.status||0)===409)
    &&row.type!=='iv'&&row.type!=='pilp'
    &&/AGAI_WRITE_FORBIDDEN|AGAI_PIQUET_STALE_REPLACEMENT|AGAI_PIQUET_REVISION_CONFLICT|AGAI_PIQUET_ALREADY_VALIDATED|AGAI_PIQUET_ACCESS_DENIED|AGAI_PIQUET_LOCAL_CHANGE_REQUIRES_REVIEW/.test(String(failure.detail||''));
  _rcDeferredDirty[row.id]={
    until:serverRefused&&row.type==='config'?0:Date.now()+(serverRefused?24*60*60*1000:5*60*1000),
    kind:serverRefused?(row.type==='config'?'config-conflict':'server-refused'):'temporary',
    type:String(row.type||'action'),
    reason:String(failure.detail||'Délai serveur dépassé').slice(0,300)
  };
  _rcPersistDeferredDirty();
  return true;
}
function _rcPersistPendingDirty(){
  const ids=Array.from(_rcPendingDirty),active=new Set(ids),now=Date.now();
  ids.forEach(function(id){if(!_rcPendingSince[id])_rcPendingSince[id]=now;});
  Object.keys(_rcPendingSince).forEach(function(id){if(!active.has(id))delete _rcPendingSince[id];});
  try{
    localStorage.setItem(RC_PENDING_DIRTY_KEY,JSON.stringify(ids));
    localStorage.setItem(RC_PENDING_SINCE_KEY,JSON.stringify(_rcPendingSince));
  }catch(e){}
  if(_rcPendingDirty.size)_rcScheduleOutboxSnapshot();
}
function _rcCanWriteStationConfig(){
  if(!PERSONNEL_ONLINE_GATE)return true;
  return !!(CU&&(CU.appRole==='superadmin'||CU.appRole==='administrateur_caserne')
    &&typeof isAdminModeActive==='function'&&isAdminModeActive());
}
function _rcCanWriteFullStationConfig(){
  return _rcCanWriteStationConfig();
}
function _rcCanWriteTeamPiquetConfig(){
  return PERSONNEL_ONLINE_GATE&&typeof isRespEquipe==='function'&&isRespEquipe();
}
const RC_TEAM_PIQUET_PENDING_KEY='agai_team_piquet_pending_v1';
const _rcTeamPiquetPending=(function(){
  try{
    const saved=JSON.parse(localStorage.getItem(RC_TEAM_PIQUET_PENDING_KEY)||'{}');
    return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
  }catch(error){return {};}
})();
function _rcTeamPiquetPendingKey(caserne){return String(caserne||'')+'__'+String(CU&&CU.l||'');}
let _rcTeamPiquetRevision=Object.values(_rcTeamPiquetPending).reduce(function(max,pending){return Math.max(max,Number(pending&&pending.version)||0);},0);
function _rcTeamPiquetPersist(key){
  _rcTeamPiquetRevision=Math.max(Date.now(),_rcTeamPiquetRevision+1);
  if(key&&_rcTeamPiquetPending[key])_rcTeamPiquetPending[key].version=_rcTeamPiquetRevision;
  try{localStorage.setItem(RC_TEAM_PIQUET_PENDING_KEY,JSON.stringify(_rcTeamPiquetPending));}catch(error){}
}
function _rcTeamPiquetOtherSignature(data){
  const other=Object.assign({},data||{});
  const piquets=Object.assign({},other.piquets||{});
  Object.keys(piquets).forEach(function(key){if(/^\d{8}$/.test(key))delete piquets[key];});
  other.piquets=piquets;
  return JSON.stringify(_rcCanonicalSyncValue(other));
}
function _rcTrackTeamLeadPiquetEdits(before,after,caserne){
  if(!before||!after||!caserne)return;
  const prior=before.piquets||{},next=after.piquets||{};
  const weeks=Array.from(new Set(Object.keys(prior).concat(Object.keys(next))))
    .filter(function(week){return /^\d{8}$/.test(week);});
  const pendingKey=_rcTeamPiquetPendingKey(caserne);
  let pending=_rcTeamPiquetPending[pendingKey];
  weeks.forEach(function(week){
    if(_rcPiquetWeekSignature(prior[week])===_rcPiquetWeekSignature(next[week]))return;
    if(!pending)pending=_rcTeamPiquetPending[pendingKey]={weeks:{},otherBaseline:_rcTeamPiquetOtherSignature(before)};
    if(!pending.weeks[week])pending.weeks[week]={expected:prior[week]===undefined?null:JSON.parse(JSON.stringify(prior[week]))};
  });
  if(pending)_rcTeamPiquetPersist(pendingKey);
}
// L'ordre des créneaux n'est pas une donnée métier. L'ordre des membres et
// toutes les autres listes restent significatifs et ne sont jamais triés.
function _rcPiquetWeekSignature(value){
  if(value===undefined||value===null)return 'null';
  const canonical=_rcCanonicalSyncValue(value);
  return JSON.stringify(Array.isArray(canonical)?canonical.map(function(p){return JSON.stringify(p);}).sort():canonical);
}
function _rcTeamPiquetPlan(row){
  const pending=row&&_rcTeamPiquetPending[_rcTeamPiquetPendingKey(row.caserne)];
  return pending&&pending.weeks&&Object.keys(pending.weeks).length
    &&_rcTeamPiquetOtherSignature(row.data)===pending.otherBaseline?pending:null;
}
function _rcUseTeamPiquetRpc(row){
  if(!PERSONNEL_ONLINE_GATE||!row||row.type!=='config')return false;
  if(!_rcCanWriteFullStationConfig())return true;
  const pending=_rcTeamPiquetPlan(row);
  return !!(_rcCanWriteTeamPiquetConfig()&&pending&&Object.keys(pending.weeks).every(function(week){
    return !(row.data.piquetsValidated&&row.data.piquetsValidated[week]===true);
  }));
}
function _rcTeamPiquetSnapshot(row){
  if(!row||row.type!=='config')return null;
  const key=_rcTeamPiquetPendingKey(row.caserne),pending=_rcTeamPiquetPending[key];
  return JSON.parse(JSON.stringify({key:key,pending:pending||null,revision:pending?pending.version:_rcTeamPiquetRevision}));
}
function _rcTeamPiquetRestore(entry){
  const row=entry&&entry.row,saved=entry&&entry.piquetPending;
  if(!row||row.type!=='config'||!saved||saved.key!==_rcTeamPiquetPendingKey(row.caserne)
    ||saved.pending&&!saved.pending.weeks)return;
  const current=_rcTeamPiquetPending[saved.key],revision=Number(saved.revision||saved.pending&&saved.pending.version)||0;
  if(current&&revision<=(Number(current.version)||0))return;
  if(saved.pending)_rcTeamPiquetPending[saved.key]=JSON.parse(JSON.stringify(saved.pending));
  else delete _rcTeamPiquetPending[saved.key];
  _rcTeamPiquetRevision=Math.max(_rcTeamPiquetRevision,revision);
}
async function _rcTeamPiquetSaveAttempt(row){
  // Ne jamais remplacer une édition arrivée pendant l'envoi par son ancien
  // instantané. Le contenu courant et sa base sont conservés ensemble en IDB.
  const fresh=_rcSplitAll(_buildDataObject()).find(function(item){return item.id===row.id;});
  return !!(fresh&&await _rcOutboxPutRows([fresh]));
}
function _rcRowWritableHere(row){
  if(!row)return false;
  if(row.data&&row.data._operationalExternal)return false;
  if(row.data&&row.data._personnelReadRestricted)return false;
  if(row.type==='user'&&row.data&&row.data._personnelTransferredOut)return false;
  if(typeof personnelOperationalContext==='function'&&personnelOperationalContext()
    &&!['iv','pilp','renfort','login'].includes(row.type))return false;
  // La politique serveur refuse la configuration aux agents. Ne jamais
  // recréer sur leur appareil une ligne impossible à transmettre.
  if(row.type==='config'&&!_rcCanWriteStationConfig()&&!_rcCanWriteTeamPiquetConfig())return false;
  // Le pilote n'autorise pas la réécriture des comptes historiques : leur
  // projection Auth ne contient plus les mots de passe de l'ancien système.
  if(PERSONNEL_SECURE_CIS05_PILOT&&(row.type==='global'||row.type==='user'))return false;
  if(PERSONNEL_SECURE_CIS05_PILOT&&row.type==='login'&&row.deleted)return false;
  const scopedCaserne=_rcSyncScopeCaserne();
  if(PERSONNEL_ONLINE_GATE&&row.type==='login'){
    return !!(CU&&row.data&&row.data.login===CU.l
      &&(row.caserne===scopedCaserne
        ||row.caserne==='_GLOBAL'&&CU.appRole==='superadmin'));
  }
  if(typeof isSuperAdmin==='function'&&isSuperAdmin()){
    return !scopedCaserne||row.caserne===scopedCaserne||row.caserne==='_GLOBAL';
  }
  // Chaque utilisateur peut publier uniquement sa propre ligne de présence.
  // L'historique n'est ainsi plus bloqué par la protection de la ligne globale.
  if(row.type==='login'&&row.data&&CU&&row.data.login===CU.l)return true;
  // La politique Supabase réserve _GLOBAL au superadmin. Un utilisateur de caserne
  // ne doit jamais laisser cette ligne bloquer l'envoi de ses interventions.
  return !!(scopedCaserne&&row.caserne===scopedCaserne);
}
function _rcPendingIdInScope(id){
  if(PERSONNEL_ONLINE_GATE&&_rcForeignLoginPendingIds.has(id))return false;
  const scopedCaserne=_rcSyncScopeCaserne();
  if(typeof isSuperAdmin==='function'&&isSuperAdmin()&&!scopedCaserne)return true;
  if(!scopedCaserne)return false;
  return String(id||'').startsWith(scopedCaserne+RC_SEP)
    ||String(id||'').startsWith('_GLOBAL'+RC_SEP+'login'+RC_SEP)
    ||(typeof isSuperAdmin==='function'&&isSuperAdmin()&&String(id||'').startsWith('_GLOBAL'+RC_SEP));
}
function _rcPrunePendingDirty(candidateRows){
  const validIds=new Set((candidateRows||[]).map(function(row){return row&&row.id;}).filter(Boolean));
  let changed=false;
  Array.from(_rcPendingDirty).forEach(function(id){
    if(!validIds.has(id)){_rcPendingDirty.delete(id);changed=true;}
  });
  if(changed)_rcPersistPendingDirty();
  return changed;
}
function _rcUniqueRowsById(rows){
  const unique=new Map();
  (rows||[]).forEach(function(row){
    if(row&&row.id)unique.set(row.id,row);
  });
  return Array.from(unique.values());
}

// Migration locale pour les appels crees avant les identifiants techniques
// uniques. L'intervention la plus ancienne conserve l'ancien id ; chaque
// doublon plus recent recoit une nouvelle cle avant tout envoi a Supabase.
function _rcRepairDuplicateLocalRecordIds(){
  const cid=CURRENT_CASERNE_ID;
  const d=cid&&CASERNE_DATA&&CASERNE_DATA[cid];
  if(!cid||!d)return [];
  const repairs=[];
  const listTypes={ivs:'iv',pilpIvs:'pilp'};
  Object.keys(listTypes).forEach(function(listKey){
    const list=Array.isArray(d[listKey])?d[listKey]:[];
    const groups={};
    list.forEach(function(item,index){
      if(!item||!item.id)return;
      (groups[item.id]||(groups[item.id]=[])).push({item:item,index:index});
    });
    Object.keys(groups).forEach(function(oldId){
      const group=groups[oldId];
      if(group.length<2)return;
      group.sort(function(a,b){
        const ah=String(a.item.h||'');
        const bh=String(b.item.h||'');
        if(ah!==bh)return ah.localeCompare(bh);
        // Les nouveaux appels sont ajoutes au debut de la liste.
        return b.index-a.index;
      });
      group.slice(1).forEach(function(entry){
        const item=entry.item;
        if(!item._numApl&&String(oldId).indexOf('APL_')===0)item._numApl=oldId;
        const newId=makeInterventionRecordId(item._numApl||oldId);
        item.id=newId;
        repairs.push({type:listTypes[listKey],oldId:oldId,newId:newId});
      });
    });
  });
  if(!repairs.length)return repairs;
  repairs.forEach(function(repair){
    const oldRowId=_rcId(cid,repair.type,repair.oldId);
    const newRowId=_rcId(cid,repair.type,repair.newId);
    _rcPendingDirty.delete(oldRowId);
    _rcPendingDirty.add(newRowId);
  });
  _rcDirtyGeneration++;
  _rcPersistPendingDirty();
  console.warn('[AGAI][RC] Identifiants d interventions dupliques repares :',repairs.length);
  return repairs;
}
function _rcScheduleRetry(delay){
  if(!USE_RECORDS||!Array.from(_rcPendingDirty).some(_rcPendingIdInScope))return;
  if(_rcRetryTimer)clearTimeout(_rcRetryTimer);
  let wait=typeof delay==='number'?Math.max(0,delay):_rcRetryDelay;
  const circuitWait=typeof _agaiServerCircuitWaitMs==='function'?_agaiServerCircuitWaitMs():0;
  if(circuitWait>0)wait=Math.max(wait,circuitWait);
  if(!_rcHasActivePending()){
    const future=Array.from(_rcPendingDirty).filter(function(id){return _rcPendingIdInScope(id)&&!_rcConfigRecoveryHeld(id)&&_rcDeferredDirty[id]?.kind!=='local-conflict';}).map(function(id){return Number(_rcDeferredDirty[id]&&_rcDeferredDirty[id].until||0);}).filter(function(until){return until>Date.now();});
    if(!future.length){_rcRetryTimer=null;return;}
    wait=Math.max(1000,Math.min.apply(Math,future)-Date.now());
  }
  _rcRetryTimer=window.setTimeout(function(){
    _rcRetryTimer=null;
    if(_rcSaving)return;
    if(!_rcInitialReconciliationDone){
      Promise.resolve(_rcRecoverPendingQueue()).then(function(ok){if(ok)_rcPush(false);});
      return;
    }
    _rcPush(false);
  },wait);
}
// Les photos originales et les aperçus PDF sont volontairement locaux. Ils ne
// doivent ni être envoyés à Supabase, ni maintenir une fiche dans la file parce
// que sa version locale est nécessairement plus lourde que la version envoyée.
function _rcTransportRow(row){
  if(!row)return row;
  if(PERSONNEL_ONLINE_GATE&&row.type==='user'&&row.data){
    return Object.assign({},row,{data:_rcAccountWithoutCredential(row.data)});
  }
  if(PERSONNEL_ONLINE_GATE&&row.type==='global'&&row.data){
    const globalData=Object.assign({},row.data);
    if(Array.isArray(globalData.GLOBAL_ACCOUNTS))globalData.GLOBAL_ACCOUNTS=globalData.GLOBAL_ACCOUNTS.map(_rcAccountWithoutCredential);
    return Object.assign({},row,{data:globalData});
  }
  if((row.type==='iv'||row.type==='pilp')&&row.data){
    const lite=Object.assign({},row.data);
    delete lite.frelonPhotos;
    delete lite._pdfCache;
    delete lite._pdfAutorisation;
    delete lite._pdfAttestation;
    delete lite._pdfAutorisations;
    delete lite._pdfAttestations;
    if(lite._frelonData&&lite._frelonData.photo){
      lite._frelonData=Object.assign({},lite._frelonData);
      delete lite._frelonData.photo;
    }
    return Object.assign({},row,{data:lite});
  }
  return row;
}
// PostgreSQL stocke `data` en JSONB et peut renvoyer les propriétés dans un
// ordre différent de celui d'IndexedDB. Une comparaison JSON.stringify directe
// maintenait alors une action en attente alors que Supabase contenait déjà la
// même donnée (cas observé sur les disponibilités Safari/iPhone).
function _rcCanonicalSyncValue(value){
  if(Array.isArray(value))return value.map(_rcCanonicalSyncValue);
  if(value&&typeof value==='object'){
    const ordered={};
    Object.keys(value).sort().forEach(function(key){
      if(value[key]!==undefined)ordered[key]=_rcCanonicalSyncValue(value[key]);
    });
    return ordered;
  }
  return value;
}
function _rcSyncSignature(row){
  const transport=_rcTransportRow(row);
  let data=transport&&transport.data;
  if(transport&&transport.type==='config'&&data&&data.piquets){
    data=Object.assign({},data,{piquets:Object.assign({},data.piquets)});
    Object.keys(data.piquets).filter(function(week){return /^\d{8}$/.test(week)&&Array.isArray(data.piquets[week]);})
      .forEach(function(week){data.piquets[week]=data.piquets[week].slice().sort(function(a,b){
        const x=JSON.stringify(_rcCanonicalSyncValue(a)),y=JSON.stringify(_rcCanonicalSyncValue(b));return x<y?-1:x>y?1:0;
      });});
  }
  return JSON.stringify(_rcCanonicalSyncValue({data:data,deleted:!!(transport&&transport.deleted)}));
}
function _rcSentSignatureAfterProtectedPush(row,sourceSignatures){
  // L'accusé de réception concerne la version locale envoyée, pas les champs
  // distants ajoutés juste avant l'envoi pour protéger les comptes et l'historique.
  if(row&&row.type==='global'&&row.caserne==='_GLOBAL'
    &&sourceSignatures&&Object.prototype.hasOwnProperty.call(sourceSignatures,row.id)){
    return sourceSignatures[row.id];
  }
  return _rcSyncSignature(row);
}
function _rcTrackChangedRecords(previousData,nextData){
  if(!USE_RECORDS||!nextData)return Promise.resolve(true);
  const previousRows=previousData?_rcSplitAll(previousData):[];
  const previousMap={};
  previousRows.forEach(function(row){
    previousMap[row.id]=_rcSyncSignature(row);
  });
  let changed=false;
  const changedRows=[];
  _rcSplitAll(nextData).filter(_rcRowWritableHere).forEach(function(row){
    const serialized=_rcSyncSignature(row);
    if(previousMap[row.id]!==serialized){
      if(row.type==='config'&&(_rcCanWriteTeamPiquetConfig()||!_rcCanWriteFullStationConfig())){
        const before=previousRows.find(function(entry){return entry.id===row.id;});
        // Une ancienne trace localStorage peut survivre à un quota après un
        // acquittement. Une ligne propre repart toujours de sa base courante.
        if(!_rcPendingDirty.has(row.id))delete _rcTeamPiquetPending[_rcTeamPiquetPendingKey(row.caserne)];
        _rcTrackTeamLeadPiquetEdits(before&&before.data,row.data,row.caserne);
      }
      _rcPendingDirty.add(row.id);changedRows.push(row);changed=true;
    }
  });
  if(changed)_rcDirtyGeneration++;
  if(changedRows.length)_rcClearDeferred(changedRows.map(function(row){return row.id;}));
  _rcPersistPendingDirty();
  return changedRows.length?_rcOutboxPutRows(changedRows):Promise.resolve(true);
}
function _rcOverlayPendingLocalRows(rows,durableRows){
  if(!Array.isArray(rows)||!_rcPendingDirty.size)return rows;
  const scopedCaserne=_rcSyncScopeCaserne();
  const inScope=function(row){return row&&(!scopedCaserne||row.caserne===scopedCaserne||row.caserne==='_GLOBAL');};
  const durable=(durableRows||[]).filter(function(row){return inScope(row)&&_rcPendingDirty.has(row.id);});
  // La sélection Auth remet cette référence à null. Tant que la première
  // réception ne l'a pas hydratée, les valeurs initiales de l'écran ne sont
  // pas une nouvelle saisie et ne doivent pas remplacer la file durable.
  const memoryReady=typeof _agaiLastDataSnapshot==='undefined'||_agaiLastDataSnapshot!==null;
  const localRows=memoryReady?_rcSplitAll(_buildDataObject()).filter(function(row){return inScope(row)&&row.caserne!=='_GLOBAL'&&_rcPendingDirty.has(row.id);}):[];
  const indexes={};
  rows.forEach(function(row,index){if(row&&row.id)indexes[row.id]=index;});
  durable.concat(localRows).forEach(function(localRow){
    if(Object.prototype.hasOwnProperty.call(indexes,localRow.id))rows[indexes[localRow.id]]=localRow;
    else{indexes[localRow.id]=rows.length;rows.push(localRow);}
  });
  return rows;
}
const RC_OPERATIONAL_STATUSES=['en-attente','selectionne','en-cours','terminee','annulee','avis-passage'];
const RC_OPERATIONAL_PROTECTED_FIELDS=[
  's','agr','tireur','eng','_engin1','_engin2','_equipage1','_equipage2','_agr2',
  '_hDebut','_hDebutReelle','_hDebutInitiale','_dateDebut','_hFin','_hFinReelle','_closeClientAtIso','_duree',
  '_numGlobal','_numCaserne','_numMois','_numSDIS','_numRenfort','_numberingScheme','_numberFinalized',
  '_routeBatchId','_routeOrder','_routeConfirmedAt','_routeConfirmedBy',
  '_retourAttenteDepuis','_hDebutAvantRetourAttente','_dateDebutAvantRetourAttente','_retourAttenteAt','_retourAttentePar',
  '_startLockedByChain','_chainedFromInterventionId','_chainPreviousInterventionId','_departGeoControle',
  '_statusUpdatedAt','_statusRevision','_statusChangeId'
];
const RC_PILP_PLANNING_FIELDS=['axeTir','_axeTirEtat','_pilpPeriode','_pilpPeriodePrecision','_pilpPlanningUpdatedAt','_pilpPlanningUpdatedBy'];
function _rcMergePilpPlanningFields(current,incoming,target){
  const currentRevision=Number(current&&current._pilpPlanningUpdatedAt)||0;
  const incomingRevision=Number(incoming&&incoming._pilpPlanningUpdatedAt)||0;
  if(!currentRevision&&!incomingRevision)return false;
  const keepCurrent=currentRevision>incomingRevision;
  const source=keepCurrent?current:incoming;
  RC_PILP_PLANNING_FIELDS.forEach(function(key){
    if(Object.prototype.hasOwnProperty.call(source,key)){
      const value=source[key];target[key]=value===undefined?undefined:JSON.parse(JSON.stringify(value));
    }else delete target[key];
  });
  if(source&&source._appelDetails&&typeof source._appelDetails==='object'){
    target._appelDetails=Object.assign({},target._appelDetails||{});
    ['Axe de tir','Période PILP'].forEach(function(key){
      if(Object.prototype.hasOwnProperty.call(source._appelDetails,key))target._appelDetails[key]=source._appelDetails[key];
    });
  }
  return keepCurrent;
}
function _rcOperationalStatusSequence(iv){
  return (iv&&Array.isArray(iv.tl)?iv.tl:[]).filter(function(entry){return entry&&RC_OPERATIONAL_STATUSES.includes(entry.s);}).map(function(entry){return {s:entry.s,h:String(entry.h||'')};});
}
function _rcStatusSequencePrefix(shorter,longer){
  if(shorter.length>=longer.length)return false;
  return shorter.every(function(entry,index){return longer[index]&&longer[index].s===entry.s&&longer[index].h===entry.h;});
}
function _rcOperationalStatusSource(current,incoming){
  if(!current)return'incoming';
  if(!incoming)return'current';
  // Chaque vraie transition reçoit désormais une révision croissante. Cette
  // valeur ne dépend pas de l'heure de l'appareil et empêche une ancienne
  // copie hors ligne de remettre une intervention dans son état précédent.
  const currentStatusRevision=Number(current._statusRevision)||0;
  const incomingStatusRevision=Number(incoming._statusRevision)||0;
  if(currentStatusRevision!==incomingStatusRevision&&(currentStatusRevision||incomingStatusRevision))return currentStatusRevision>incomingStatusRevision?'current':'incoming';
  // Deux appareils peuvent partir de la même révision et agir au même instant.
  // L'identifiant de changement fournit alors un départage stable sur tous les
  // appareils, ce qui évite les oscillations entre deux versions concurrentes.
  const currentChangeId=String(current._statusChangeId||''),incomingChangeId=String(incoming._statusChangeId||'');
  if(currentChangeId&&incomingChangeId&&currentChangeId!==incomingChangeId)return currentChangeId>incomingChangeId?'current':'incoming';
  if(current.s===incoming.s)return'incoming';
  const currentSeq=_rcOperationalStatusSequence(current),incomingSeq=_rcOperationalStatusSequence(incoming);
  if(_rcStatusSequencePrefix(currentSeq,incomingSeq))return'incoming';
  if(_rcStatusSequencePrefix(incomingSeq,currentSeq))return'current';
  const currentRevision=Number(current._statusUpdatedAt)||0,incomingRevision=Number(incoming._statusUpdatedAt)||0;
  if(currentRevision&&incomingRevision&&currentRevision!==incomingRevision)return currentRevision>incomingRevision?'current':'incoming';
  const currentLast=currentSeq.length?currentSeq[currentSeq.length-1].h:'',incomingLast=incomingSeq.length?incomingSeq[incomingSeq.length-1].h:'';
  if(currentLast!==incomingLast)return currentLast>incomingLast?'current':'incoming';
  if(currentSeq.length!==incomingSeq.length)return currentSeq.length>incomingSeq.length?'current':'incoming';
  // Sécurité pour les anciennes fiches sans historique exploitable : un état
  // En cours ou Terminé ne peut pas être écrasé par une simple sélection.
  const rank={'terminee':5,'en-cours':4,'selectionne':2,'en-attente':1,'avis-passage':1,'annulee':1};
  return (rank[current.s]||0)>(rank[incoming.s]||0)?'current':'incoming';
}
function _rcMergeOffsiteReviewFields(current,incoming,target){
  const a=current&&current._departGeoReview,b=incoming&&incoming._departGeoReview;
  if(!a&&!b)return false;
  const aCount=Array.isArray(current._departGeoReviewHistory)?current._departGeoReviewHistory.length:0;
  const bCount=Array.isArray(incoming._departGeoReviewHistory)?incoming._departGeoReviewHistory.length:0;
  const useCurrent=!!a&&(!b||aCount>bCount||aCount===bCount
    &&Number(current._serverRevision||0)>Number(incoming._serverRevision||0));
  const source=useCurrent?current:incoming;
  for(const key of ['_departGeoReview','_departGeoReviewHistory']){
    if(Object.prototype.hasOwnProperty.call(source,key))target[key]=JSON.parse(JSON.stringify(source[key]));
    else delete target[key];
  }
  if((useCurrent&&!b)||(!useCurrent&&!a)||a&&b&&a.actionId!==b.actionId){
    for(const key of ['_hDebut','_hDebutReelle','_hDebutInitiale','_heureDebutModifiee','_heureDebutModifs']){
      if(Object.prototype.hasOwnProperty.call(source,key))target[key]=JSON.parse(JSON.stringify(source[key]));
      else delete target[key];
    }
  }
  return useCurrent;
}
function _rcMergeOperationalInterventionVersions(current,incoming){
  if(current)ensureOperationalStatusMetadata(current);
  if(incoming)ensureOperationalStatusMetadata(incoming);
  if(!current)return {value:incoming,keptCurrentStatus:false};
  if(!incoming)return {value:current,keptCurrentStatus:true};
  // Un numéro définitif confirmé par Supabase ne peut être remplacé par la
  // copie provisoire restée dans la file d'un autre appareil.
  if(current.s==='terminee'&&current._numberFinalized===true){
    ['_numGlobal','_numCaserne','_numMois','_numberingScheme','_numberFinalized'].forEach(function(key){
      if(Object.prototype.hasOwnProperty.call(current,key))incoming[key]=current[key];
      else delete incoming[key];
    });
  }
  if(_rcOperationalStatusSource(current,incoming)!=='current'){
    const merged=Object.assign({},incoming);
    const keptCurrentPlanning=_rcMergePilpPlanningFields(current,incoming,merged);
    const keptCurrentReview=_rcMergeOffsiteReviewFields(current,incoming,merged);
    if(keptCurrentPlanning||keptCurrentReview){
      const timeline=[],seen=new Set();
      [].concat(incoming.tl||[],current.tl||[]).forEach(function(entry){
        const signature=JSON.stringify(entry||{});if(seen.has(signature))return;seen.add(signature);timeline.push(entry);
      });
      timeline.sort(function(a,b){return String(a&&a.h||'').localeCompare(String(b&&b.h||''));});
      merged.tl=timeline;
    }
    return {value:merged,keptCurrentStatus:keptCurrentPlanning||keptCurrentReview};
  }
  // Conserver les éventuels compléments reçus, mais reprendre intégralement
  // l'état opérationnel le plus récent afin d'éviter tout retour visuel.
  const merged=Object.assign({},incoming);
  RC_OPERATIONAL_PROTECTED_FIELDS.forEach(function(key){
    if(Object.prototype.hasOwnProperty.call(current,key)){
      const value=current[key];merged[key]=value===undefined?undefined:JSON.parse(JSON.stringify(value));
    }
    else delete merged[key];
  });
  const timeline=[],seen=new Set();
  [].concat(incoming.tl||[],current.tl||[]).forEach(function(entry){
    const signature=JSON.stringify(entry||{});if(seen.has(signature))return;seen.add(signature);timeline.push(entry);
  });
  timeline.sort(function(a,b){return String(a&&a.h||'').localeCompare(String(b&&b.h||''));});
  merged.tl=timeline;
  _rcMergePilpPlanningFields(current,incoming,merged);
  _rcMergeOffsiteReviewFields(current,incoming,merged);
  return {value:merged,keptCurrentStatus:true};
}
function _rcReplaceLocalOperationalRecord(caserne,type,value){
  if(!value||!value.id||!CASERNE_DATA[caserne])return;
  const key=type==='pilp'?'pilpIvs':'ivs',list=CASERNE_DATA[caserne][key]||(CASERNE_DATA[caserne][key]=[]);
  const index=list.findIndex(function(item){return item&&item.id===value.id;});
  if(index>=0)list[index]=value;else list.push(value);
  if(caserne===CURRENT_CASERNE_ID)syncCaserneContext();
}
function _rcSameOperationalDataExceptServerRevision(left,right){
  if(!left||!right)return false;
  const a=Object.assign({},left),b=Object.assign({},right);
  delete a._serverRevision;delete b._serverRevision;
  return JSON.stringify(_rcCanonicalSyncValue(a))===JSON.stringify(_rcCanonicalSyncValue(b));
}
function _rcReportValidationReceiptComplete(data){
  return !!data&&data._crValide===true
    &&typeof data._crValideAt==='string'&&!!data._crValideAt.trim()
    &&typeof data._crValidePar==='string'&&!!data._crValidePar.trim()
    &&/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}$/.test(data._crDateValidation||'')
    &&/^20\d{2}-\d{2}-\d{2}$/.test(data._crValidationDateLimite||'');
}
function _rcConfirmedReportValidationData(local,confirmed){
  // Ces quatre champs sont attribués par le serveur pour UNE même demande de
  // validation. Aucun texte, horaire opérationnel, auteur ou équipage n'est
  // ignoré dans la comparaison qui suit.
  if(!local||!confirmed||!local.id||local.id!==confirmed.id
    ||local._crValide!==true||!_rcReportValidationReceiptComplete(confirmed)
    ||typeof local._crClientValideAt!=='string'||!local._crClientValideAt.trim()
    ||local._crClientValideAt!==confirmed._crClientValideAt)return null;
  for(const key of ['_crValideAt','_crValidePar']){
    if(local[key]!==undefined&&local[key]!==null&&local[key]!==''
      &&local[key]!==confirmed[key])return null;
  }
  const adopted=Object.assign({},local);
  for(const key of ['_crValideAt','_crValidePar','_crDateValidation','_crValidationDateLimite'])
    adopted[key]=confirmed[key];
  return adopted;
}
function _rcDeferOperationalConflict(row,serverRevision){
  const previous=_rcDeferredDirty[row.id];
  const signature=typeof _rcSyncSignature==='function'?_rcSyncSignature(row):'';
  const sameDraft=previous&&previous.kind==='local-conflict'&&previous.localSignature===signature;
  const first=!sameDraft;
  _rcDeferredDirty[row.id]={until:Date.now()+24*60*60*1000,kind:'local-conflict',type:'intervention',
    localSignature:signature,
    actionKey:sameDraft?previous.actionKey:(globalThis.crypto&&crypto.randomUUID?crypto.randomUUID():''),
    draftId:sameDraft?previous.draftId:null,
    draftState:sameDraft?previous.draftState:'local',
    reason:'Copie locale à la révision '+(Number(row.data&&row.data._serverRevision)||0)
      +', serveur à la révision '+serverRevision+'. Saisie locale conservée.'};
  _rcPersistDeferredDirty();
  if(typeof agaiSubmitConflictDraft==='function'){
    Promise.resolve(agaiSubmitConflictDraft(row)).catch(function(error){
      console.warn('[AGAI] Brouillon de conflit non transmis :',error);
    });
  }
  if(first)showToast('Modification simultanée : la saisie locale est conservée, sans écraser celle de l’autre appareil. Contactez un administrateur.','error',10000);
}
async function _rcProtectOperationalStatusRows(rows){
  const operational=(rows||[]).filter(function(row){return row&&(row.type==='iv'||row.type==='pilp')&&!row.deleted;});
  if(!operational.length)return rows;
  const skipped=new Set();
  operational.forEach(function(row){
    row._atomicEligible=true;
    row._expectedStatusRevision=0;
    row._expectedRecordRevision=0;
    row._atomicActionId=String(row.data&&row.data._statusChangeId||agaiDeviceId()+'-'+Date.now());
  });
  const ids=operational.map(function(row){return row.id;});
  const filter='('+ids.map(function(id){return '"'+String(id).replace(/"/g,'')+'"';}).join(',')+')';
  let resp;
  try{resp=await _agaiFetchWithTimeout(RC_REST+'?id=in.'+encodeURIComponent(filter)+'&select=id,data,deleted',{headers:_sbHeaders},45000);}
  catch(error){console.warn('[AGAI][RC] Contrôle des statuts indisponible, protection atomique conservée :',error);return rows;}
  if(!resp.ok){
    if(resp.status===502||resp.status===503||resp.status===504){console.warn('[AGAI][RC] Contrôle des statuts HTTP '+resp.status+', protection atomique conservée.');return rows;}
    throw new Error('status guard GET HTTP '+resp.status);
  }
  const remoteRows=await resp.json(),remoteById={};
  (Array.isArray(remoteRows)?remoteRows:[]).forEach(function(row){if(row&&row.id&&!row.deleted)remoteById[row.id]=row;});
  operational.forEach(function(row){
    const remote=remoteById[row.id];if(!remote||!remote.data)return;
    // La révision attendue est celle réellement stockée par Supabase. Une
    // ancienne fiche peut ne pas avoir _statusRevision : la normalisation
    // ci-dessous lui en attribue une localement, sans l'avoir encore écrite.
    const storedStatusRevision=Number(remote.data._statusRevision)||0;
    const storedRecordRevision=Number(remote.data._serverRevision)||0;
    if(storedRecordRevision>(Number(row.data&&row.data._serverRevision)||0)){
      const validatedCopy=_rcConfirmedReportValidationData(row.data,remote.data);
      if(_rcSameOperationalDataExceptServerRevision(remote.data,row.data)
        ||validatedCopy&&_rcSameOperationalDataExceptServerRevision(remote.data,validatedCopy)){
        // Réponse HTTP perdue : la même fiche existe déjà. Rejouer sur son
        // identifiant stable avec la révision courante, sans supprimer la file.
        // Le reçu n'est émis qu'après la réponse du RPC.
        const latest=_rcSplitAll(_buildDataObject()).find(function(candidate){return candidate&&candidate.id===row.id;});
        if(!latest||!_rcSameOperationalDataExceptServerRevision(_rcTransportRow(latest).data,row.data)){
          skipped.add(row.id);return;
        }
        row.data=remote.data;
        row._expectedStatusRevision=storedStatusRevision;
        row._expectedRecordRevision=storedRecordRevision;
      }else{
        skipped.add(row.id);_rcDeferOperationalConflict(row,storedRecordRevision);
      }
      return;
    }
    ensureOperationalStatusMetadata(remote.data);
    row._expectedStatusRevision=storedStatusRevision;
    row._expectedRecordRevision=storedRecordRevision;
    const resolved=_rcMergeOperationalInterventionVersions(remote.data,row.data);
    row.data=resolved.value;
    if(resolved.keptCurrentStatus)_rcReplaceLocalOperationalRecord(row.caserne,row.type,resolved.value);
  });
  return rows.filter(function(row){return !skipped.has(row.id);});
}
function _rcDispoSlotKeys(slots){
  const values=slots&&typeof slots==='object'?slots:{};
  const direct=Object.keys(values).filter(function(key){return /^\d+_\d+$/.test(key);});
  const tracked=Object.keys(values._slotUpdatedAt||{}).filter(function(key){return /^\d+_\d+$/.test(key);});
  return Array.from(new Set(direct.concat(tracked)));
}
function _rcMergeDispoRows(current,incoming){
  if(!current)return {value:incoming,keptCurrentData:false};
  if(!incoming)return {value:current,keptCurrentData:true};
  const currentSlots=current.slots&&typeof current.slots==='object'?current.slots:{};
  const incomingSlots=incoming.slots&&typeof incoming.slots==='object'?incoming.slots:{};
  const currentMeta=currentSlots._slotUpdatedAt||{},incomingMeta=incomingSlots._slotUpdatedAt||{};
  const mergedSlots={},mergedMeta={},currentRowRevision=Number(currentSlots._updatedAt)||0,incomingRowRevision=Number(incomingSlots._updatedAt)||0;
  let keptCurrentData=false;
  const keys=Array.from(new Set(_rcDispoSlotKeys(currentSlots).concat(_rcDispoSlotKeys(incomingSlots))));
  keys.forEach(function(key){
    const currentRevision=Number(currentMeta[key])||0,incomingRevision=Number(incomingMeta[key])||0;
    let useCurrent=false;
    if(currentRevision||incomingRevision)useCurrent=currentRevision>incomingRevision;
    else useCurrent=currentRowRevision>incomingRowRevision;
    const source=useCurrent?currentSlots:incomingSlots;
    const revision=useCurrent?currentRevision:incomingRevision;
    if(Object.prototype.hasOwnProperty.call(source,key))mergedSlots[key]=source[key];
    if(revision)mergedMeta[key]=revision;
    if(useCurrent)keptCurrentData=true;
  });
  if(Object.keys(mergedMeta).length)mergedSlots._slotUpdatedAt=mergedMeta;
  const maxRevision=Math.max(currentRowRevision,incomingRowRevision,Object.values(mergedMeta).reduce(function(max,value){return Math.max(max,Number(value)||0);},0));
  if(maxRevision)mergedSlots._updatedAt=maxRevision;
  mergedSlots._updatedBy=currentRowRevision>incomingRowRevision?(currentSlots._updatedBy||''):(incomingSlots._updatedBy||currentSlots._updatedBy||'');
  return {value:Object.assign({},incoming,{wk:incoming.wk||current.wk,login:incoming.login||current.login,slots:mergedSlots}),keptCurrentData:keptCurrentData};
}
async function _rcProtectDispoRows(rows){
  rows=await _rcDiscardForeignSuperAdminDispoRows(rows||[]);
  const availability=(rows||[]).filter(function(row){return row&&row.type==='dispo'&&!row.deleted;});
  if(!availability.length)return rows;
  const ids=availability.map(function(row){return row.id;});
  const filter='('+ids.map(function(id){return '"'+String(id).replace(/"/g,'')+'"';}).join(',')+')';
  let resp;
  try{resp=await _agaiFetchWithTimeout(RC_REST+'?id=in.'+encodeURIComponent(filter)+'&select=id,data,deleted',{headers:_sbHeaders},45000);}
  catch(error){availability.forEach(function(row){_rcDeferFailedRow({row:row,status:0,detail:String(error)});});return (rows||[]).filter(function(row){return !availability.includes(row);});}
  if(!resp.ok){
    if(resp.status===502||resp.status===503||resp.status===504){availability.forEach(function(row){_rcDeferFailedRow({row:row,status:resp.status,detail:'dispo guard HTTP '+resp.status});});return (rows||[]).filter(function(row){return !availability.includes(row);});}
    throw new Error('dispo guard GET HTTP '+resp.status);
  }
  const remoteRows=await resp.json(),remoteById={};
  (Array.isArray(remoteRows)?remoteRows:[]).forEach(function(row){if(row&&row.id&&!row.deleted)remoteById[row.id]=row;});
  availability.forEach(function(row){
    const remote=remoteById[row.id];if(!remote||!remote.data)return;
    const resolved=_rcMergeDispoRows(remote.data,row.data);row.data=resolved.value;
    if(resolved.keptCurrentData&&CASERNE_DATA[row.caserne]){
      const slots=row.data.slots||{},wk=row.data.wk,login=row.data.login;
      CASERNE_DATA[row.caserne].dispos=CASERNE_DATA[row.caserne].dispos||{};
      CASERNE_DATA[row.caserne].dispos[wk]=CASERNE_DATA[row.caserne].dispos[wk]||{};
      CASERNE_DATA[row.caserne].dispos[wk][login]=slots;
      if(row.caserne===CURRENT_CASERNE_ID)syncCaserneContext();
    }
  });
  return rows;
}
async function _rcProtectPersonnelGradeRows(rows){
  const users=(rows||[]).filter(function(row){return row&&row.type==='user'&&!row.deleted;});
  if(!users.length)return rows;
  const ids=users.map(function(row){return row.id;}),filter='('+ids.map(function(id){return '"'+String(id).replace(/"/g,'')+'"';}).join(',')+')';
  let resp;
  try{resp=await _agaiFetchWithTimeout(RC_REST+'?id=in.'+encodeURIComponent(filter)+'&select=id,data,deleted',{headers:_sbHeaders},45000);}
  catch(error){users.forEach(function(row){_rcDeferFailedRow({row:row,status:0,detail:String(error)});});return (rows||[]).filter(function(row){return !users.includes(row);});}
  if(!resp.ok){
    if(resp.status===502||resp.status===503||resp.status===504){users.forEach(function(row){_rcDeferFailedRow({row:row,status:resp.status,detail:'grade guard HTTP '+resp.status});});return (rows||[]).filter(function(row){return !users.includes(row);});}
    throw new Error('grade history guard GET HTTP '+resp.status);
  }
  const remoteRows=await resp.json(),remoteById={};
  (Array.isArray(remoteRows)?remoteRows:[]).forEach(function(row){if(row&&row.id&&!row.deleted)remoteById[row.id]=row;});
  users.forEach(function(row){
    const remote=remoteById[row.id];if(!remote||!remote.data)return;
    const merged=mergePersonnelGradeData(remote.data,row.data);row.data=merged;
    if(merged._keptLocalGradeHistory){
      delete merged._keptLocalGradeHistory;
      const station=CASERNE_DATA[row.caserne],list=station&&station.users||[],index=list.findIndex(function(user){return user&&user.l===merged.l;});
      if(index>=0)list[index]=Object.assign({},merged);
      if(row.caserne===CURRENT_CASERNE_ID)syncCaserneContext();
    }
  });
  return rows;
}
function _rcRenderRealtimeViews(){
  try{rI();}catch(e){}
  try{rAccueil();}catch(e){}
  try{rHist();}catch(e){}
  try{rPilp();}catch(e){}
  try{
    const globalView=document.getElementById('global-view');
    if(globalView&&globalView.style.display!=='none'&&GLOBAL_ROLE==='superadmin')refreshLoginHistoryPanel();
  }catch(e){}
}
function _rcRequestRealtimePull(delay){
  // Les événements pageshow/online peuvent survenir avant la connexion.
  // En mode sécurisé, aucune lecture ne doit partir avec un faux jeton.
  if(PERSONNEL_ONLINE_GATE&&!_agaiAuthAccessToken())return;
  _rcRealtimePullPending=true;
  if(_rcRealtimePullTimer)clearTimeout(_rcRealtimePullTimer);
  const circuitWait=typeof _agaiServerCircuitWaitMs==='function'?_agaiServerCircuitWaitMs():0;
  const wait=Math.max(typeof delay==='number'?Math.max(0,delay):0,circuitWait);
  _rcRealtimePullTimer=window.setTimeout(function attemptRealtimePull(){
    _rcRealtimePullTimer=null;
    if(!_rcRealtimePullPending)return;
    // Une file locale ne bloque plus la réception. La fusion protège les
    // changements en attente tout en laissant arriver les nouvelles alertes.
    const lockRemaining=Math.max(0,12000-(Date.now()-_jbEditLock));
    if(_rcSaving||lockRemaining>0){
      if(_rcHasActivePending())_rcScheduleRetry(0);
      const retryIn=lockRemaining>0?Math.min(1200,Math.max(250,lockRemaining+30)):600;
      _rcRealtimePullTimer=window.setTimeout(attemptRealtimePull,retryIn);
      return;
    }
    _rcRealtimePullPending=false;
    Promise.resolve(_rcPull(true)).then(function(ok){
      if(ok===false)_rcRequestRealtimePull(Math.max(AGAI_SERVER_CIRCUIT_MS,_agaiServerCircuitWaitMs()));
    });
  },wait);
}
function _rcRealtimeRecordFromMessage(message){
  const change=message&&message.payload&&message.payload.data;
  return change&&change.record?change.record:null;
}
function _rcParseRealtimeData(record){
  let incoming=record&&record.data;
  if(typeof incoming==='string'){
    try{incoming=JSON.parse(incoming);}catch(e){return null;}
  }
  return incoming||null;
}
function _rcApplyRealtimeRecord(record){
  if(!record||!record.caserne||!record.type)return false;
  const scopedCaserne=_rcSyncScopeCaserne();
  if(scopedCaserne&&record.caserne!==scopedCaserne&&record.caserne!=='_GLOBAL')return true;
  // Une modification locale pas encore envoyée reste prioritaire. L'événement
  // distant est ignoré sans provoquer une relecture complète de la table.
  if(_rcPendingDirty.has(record.id))return true;
  const incoming=_rcParseRealtimeData(record);
  if(!incoming)return false;

  if(record.caserne==='_GLOBAL'&&record.type==='global'&&record.deleted!==true){
    const globalData=Object.assign({},incoming);
    globalData.LOGIN_HISTORY_DELETED=Object.assign({},LOGIN_HISTORY_DELETED||{},incoming.LOGIN_HISTORY_DELETED||{});
    globalData.LOGIN_HISTORY=_mergeLoginHistory(LOGIN_HISTORY||[],incoming.LOGIN_HISTORY||[],globalData.LOGIN_HISTORY_DELETED);
    globalData.CASERNE_DATA={};
    ['_cabbalrActif','_initCabbalr','_global'].forEach(function(key){
      if(incoming[key]!==undefined)globalData.CASERNE_DATA[key]=incoming[key];
    });
    _applyDataObject(globalData);
    _writeLocalCache(_buildDataObject());
    _rcRenderRealtimeViews();
    _jbSetStatus(_rcHasActivePending()?'pending':'ok');
    return true;
  }
  if(record.type==='login'){
    if(record.deleted===true){
      LOGIN_HISTORY_DELETED[incoming.id]=true;
      LOGIN_HISTORY=(LOGIN_HISTORY||[]).filter(function(entry){return entry&&entry.id!==incoming.id;});
    }else{
      LOGIN_HISTORY=_mergeLoginHistory(LOGIN_HISTORY||[],[incoming],LOGIN_HISTORY_DELETED);
    }
  }else{
    if(record.caserne==='_GLOBAL')return false;
    initCaserneData(record.caserne);
    const d=CASERNE_DATA[record.caserne];
    const listMap={iv:'ivs',pilp:'pilpIvs',equipe:'equipes',fmpa:'fmpas',formStag:'formStag',formForm:'formForm',renfort:'renforts',activite:'activites',astrTelDuty:'astrTelDuties'};
    const listKey=listMap[record.type]||'';
    if(listKey){
      if(!incoming.id)return false;
      if((record.type==='iv'||record.type==='pilp')&&window._activeReportDraftIvId===incoming.id)return true;
      const list=d[listKey]||(d[listKey]=[]);
      const index=list.findIndex(function(item){return item&&item.id===incoming.id;});
      if(record.deleted===true){
        if(index>=0)list.splice(index,1);
      }else{
        const current=index>=0?list[index]:null;
        let next=Object.assign({},incoming);
        if(record.type==='iv'||record.type==='pilp')ensureOperationalStatusMetadata(next);
        const statusResolution=(record.type==='iv'||record.type==='pilp')&&current?_rcMergeOperationalInterventionVersions(current,next):null;
        if(statusResolution)next=statusResolution.value;
        if(current&&current.frelonPhotos&&!next.frelonPhotos)next.frelonPhotos=current.frelonPhotos;
        if(current&&current._pdfCache&&!next._pdfCache)next._pdfCache=current._pdfCache;
        if(index>=0)list[index]=next;else list.push(next);
        if(statusResolution&&statusResolution.keptCurrentStatus){
          _rcPendingDirty.add(record.id);_rcDirtyGeneration++;_rcPersistPendingDirty();_rcScheduleRetry(0);
        }
      }
    }else if(record.type==='user'){
      if(!incoming.l)return false;
      const users=d.users||(d.users=[]);
      const index=users.findIndex(function(user){return user&&user.l===incoming.l;});
      if(record.deleted===true){if(index>=0)users.splice(index,1);}
      else if(index>=0){
        const mergedUser=mergePersonnelGradeData(users[index],incoming);users[index]=mergedUser;
        if(mergedUser._keptLocalGradeHistory){delete mergedUser._keptLocalGradeHistory;_rcPendingDirty.add(record.id);_rcDirtyGeneration++;_rcPersistPendingDirty();_rcScheduleRetry(0);}
      }
      else users.push(Object.assign({},incoming));
    }else if(record.type==='dispo'){
      if(!incoming.wk||!incoming.login)return false;
      d.dispos=d.dispos||{};
      if(record.deleted===true){
        if(d.dispos[incoming.wk])delete d.dispos[incoming.wk][incoming.login];
      }else{
        if(!d.dispos[incoming.wk])d.dispos[incoming.wk]={};
        const currentSlots=d.dispos[incoming.wk][incoming.login]||{};
        const resolved=_rcMergeDispoRows({wk:incoming.wk,login:incoming.login,slots:currentSlots},incoming);
        d.dispos[incoming.wk][incoming.login]=resolved.value.slots;
        if(resolved.keptCurrentData){_rcPendingDirty.add(record.id);_rcDirtyGeneration++;_rcPersistPendingDirty();_rcScheduleRetry(0);}
      }
    }else if(record.type==='config'){
      const keys=['piquets','planningRotations','disposValidated','piquetsValidated','astrConfig','astrTelData','astrTelParams','statsTaux','rainMode','adminLogins','adminLogin','_stationLocation','_numberingStartOrderVersion','_ut188ChainStartRepairVersion','_pilpUt185ChronologyRepairVersion'];
      keys.forEach(function(key){if(incoming[key]!==undefined)d[key]=incoming[key];});
      if(incoming._operationalStartGeolocationEnabled!==undefined)d._operationalStartGeolocationEnabled=incoming._operationalStartGeolocationEnabled!==false;
      if(incoming._rainModeAllowed!==undefined)d._rainModeAllowed=incoming._rainModeAllowed===true;
      if(incoming._statsPersonnelHoursReal!==undefined)d._statsPersonnelHoursReal=incoming._statsPersonnelHoursReal===true;
      if(incoming._indemnitesAdmins!==undefined)d._indemnitesAdmins=incoming._indemnitesAdmins===true;
      if(d._stationLocation){
        const station=CASERNES.find(function(item){return item.id===record.caserne;});
        const stationLat=parseCaserneCoordinate(d._stationLocation.latitude),stationLon=parseCaserneCoordinate(d._stationLocation.longitude);
        if(station&&validCaserneCoordinates(stationLat,stationLon)){station.latitude=stationLat;station.longitude=stationLon;station.adresse=d._stationLocation.address||station.adresse||'';station._operationalStartGeolocationEnabled=d._operationalStartGeolocationEnabled!==false;}
      }
    }else return false;
  }
  if(record.caserne===CURRENT_CASERNE_ID)syncCaserneContext();
  _writeLocalCache(_buildDataObject());
  _rcRenderRealtimeViews();
  if(record.caserne===CURRENT_CASERNE_ID){
    if(record.type==='dispo'||record.type==='config'){try{rAstrDispo();}catch(e){}}
    if(record.type==='equipe'||record.type==='user'||record.type==='config'){try{rAstrEquipes();}catch(e){}}
    if(record.type==='astrTelDuty'){
      try{
        const tel=document.getElementById('astr-tel'),form=document.getElementById('astrtel-duty-admin');
        const editing=form&&form.contains(document.activeElement);
        if(tel&&tel.style.display!=='none'&&!editing)rAstrTel();
      }catch(e){}
    }
  }
  _jbSetStatus(_rcHasActivePending()?'pending':'ok');
  return true;
}
window.addEventListener('online',function(){
  if(!USE_RECORDS)return;
  if(PERSONNEL_ONLINE_GATE&&!_agaiAuthAccessToken())return;
  if(_rcPendingDirty.size)_rcScheduleRetry(0);
  _rcNeedsRecoveryPull=true;
  _rcRequestRealtimePull(150);
  if(!_rcRealtime||_rcRealtime.readyState!==WebSocket.OPEN)_rcStartRealtime();
});
document.addEventListener('visibilitychange',function(){
  if(!USE_RECORDS||document.visibilityState!=='visible')return;
  if(PERSONNEL_ONLINE_GATE&&!_agaiAuthAccessToken())return;
  // Safari iOS peut conserver un WebSocket apparemment ouvert après la mise
  // en veille tout en ayant perdu des événements. Une relecture paginée remet
  // alors immédiatement l'appareil au même niveau que le PC.
  // Après une mise à jour iOS/Android, l'ancienne connexion IndexedDB peut
  // sembler ouverte mais refuser toute transaction. La rouvrir évite de
  // demander à l'utilisateur de vider l'historique du navigateur.
  _rcResetOutboxDb();
  _rcNeedsRecoveryPull=true;
  _rcRequestRealtimePull(150);
  if(!_rcRealtimeReady){
    if(!_rcRealtime||_rcRealtime.readyState!==WebSocket.OPEN)_rcStartRealtime();
  }
});
window.addEventListener('pageshow',function(){
  if(USE_RECORDS&&(!PERSONNEL_ONLINE_GATE||_agaiAuthAccessToken())){
    _rcResetOutboxDb();_rcRequestRealtimePull(200);
  }
},{passive:true});

// Construit un id global unique
function _rcId(caserne, type, key){ return caserne + RC_SEP + type + RC_SEP + key; }
function _rcAccountWithoutCredential(account){
  const result=Object.assign({},account||{});
  delete result.p;
  delete result.password_hash;
  delete result.passwordHash;
  return result;
}

// ── Découpe une caserne en lignes records ──
// Renvoie un tableau {id,caserne,type,data,deleted}
function _rcSplitCaserne(cid, d){
  const rows = [];
  if(!d) return rows;
  const listTypes = {ivs:'iv', pilpIvs:'pilp', equipes:'equipe', fmpas:'fmpa', formStag:'formStag', formForm:'formForm', renforts:'renfort', activites:'activite', astrTelDuties:'astrTelDuty'};
  Object.keys(listTypes).forEach(function(listKey){
    const type = listTypes[listKey];
    (d[listKey]||[]).forEach(function(item){
      if(!item || !item.id) return;
      rows.push({ id:_rcId(cid,type,item.id), caserne:cid, type:type, data:item, deleted:!!item._deleted });
    });
  });
  // Users : une ligne par login
  (d.users||[]).forEach(function(u){
    if(!u || !u.l) return;
    if(u._isGlobalChefCorps||u._operationalExternal)return;
    rows.push({ id:_rcId(cid,'user',u.l), caserne:cid, type:'user',
      data:PERSONNEL_ONLINE_GATE?_rcAccountWithoutCredential(u):u, deleted:!!u._deleted });
  });
  // Dispos : une ligne par (semaine, login)
  const dispos = d.dispos||{};
  Object.keys(dispos).forEach(function(wk){
    const week = dispos[wk]||{};
    Object.keys(week).forEach(function(login){
      if(_rcIsForeignSuperAdminDispoIdentity(cid,login))return;
      rows.push({ id:_rcId(cid,'dispo',wk+RC_SEP+login), caserne:cid, type:'dispo', data:{wk:wk, login:login, slots:week[login]}, deleted:false });
    });
  });
  // Config caserne : tout le reste (structures non-listes) dans une ligne unique
  const cfg = {
    piquets: d.piquets||{},
    planningRotations: d.planningRotations||{},
    disposValidated: d.disposValidated||{},
    piquetsValidated: d.piquetsValidated||{},
    astrConfig: _rcSafeAstrConfig(d),
    astrTelData: JSON.parse(JSON.stringify(d.astrTelData||{})),
    astrTelParams: Object.assign({},d.astrTelParams||{}),
    statsTaux: Object.assign({},d.statsTaux||{}),
    _stationLocation:d._stationLocation?JSON.parse(JSON.stringify(d._stationLocation)):null,
    _operationalStartGeolocationEnabled:typeof d._operationalStartGeolocationEnabled==='boolean'?d._operationalStartGeolocationEnabled:undefined,
    _rainModeAllowed:d._rainModeAllowed===true,
    rainMode:JSON.parse(JSON.stringify(d.rainMode||{active:false,until:null,history:[]})),
    _statsPersonnelHoursReal:d._statsPersonnelHoursReal===true,
    _indemnitesAdmins:d._indemnitesAdmins===true,
    _numberingStartOrderVersion:d._numberingStartOrderVersion||'',
    _ut188ChainStartRepairVersion:d._ut188ChainStartRepairVersion||'',
    _pilpUt185ChronologyRepairVersion:d._pilpUt185ChronologyRepairVersion||'',
    adminLogins: Array.isArray(d.adminLogins)?[...d.adminLogins]:(d.adminLogin?[d.adminLogin]:[]),
    adminLogin: d.adminLogin||''
  };
  rows.push({ id:_rcId(cid,'config','main'), caserne:cid, type:'config', data:cfg, deleted:false });
  return rows;
}

// ── Reconstruit l'objet CASERNE_DATA[cid] à partir de lignes records ──
function _rcAssembleCaserne(rows,cid){
  const out = { users:[], ivs:[], pilpIvs:[], equipes:[], fmpas:[], formStag:[], formForm:[], renforts:[], activites:[], astrTelDuties:[],
                dispos:{}, piquets:{}, planningRotations:{}, disposValidated:{}, piquetsValidated:{}, astrConfig:{},
                astrTelData:{}, astrTelParams:{}, statsTaux:{}, _stationLocation:null, _operationalStartGeolocationEnabled:undefined, _rainModeAllowed:false, rainMode:{active:false,until:null,history:[]}, _statsPersonnelHoursReal:false, _indemnitesAdmins:false,
                _numberingStartOrderVersion:'', _ut188ChainStartRepairVersion:'', _pilpUt185ChronologyRepairVersion:'', adminLogins:[], adminLogin:'' };
  const listMap = {iv:'ivs', pilp:'pilpIvs', equipe:'equipes', fmpa:'fmpas', formStag:'formStag', formForm:'formForm', renfort:'renforts', activite:'activites', astrTelDuty:'astrTelDuties'};
  rows.forEach(function(r){
    if(r.deleted) return; // on ignore les enregistrements supprimés à la reconstruction
    if(listMap[r.type]){
      out[listMap[r.type]].push(r.data);
    } else if(r.type==='user'){
      out.users.push(r.data);
    } else if(r.type==='dispo'){
      const dd = r.data||{};
      if(_rcIsForeignSuperAdminDispoIdentity(cid||r.caserne,dd.login))return;
      if(dd.wk && dd.login){ if(!out.dispos[dd.wk]) out.dispos[dd.wk]={}; out.dispos[dd.wk][dd.login]=dd.slots; }
    } else if(r.type==='config'){
      const c = r.data||{};
      out.piquets=c.piquets||{}; out.planningRotations=c.planningRotations||{};
      out.disposValidated=c.disposValidated||{}; out.piquetsValidated=c.piquetsValidated||{};
      out._planningRead=c._planningRead||null;
      out.astrConfig=c.astrConfig||{};
      out.astrTelData=c.astrTelData||{};
      out.astrTelParams=c.astrTelParams||{};
      out.statsTaux=c.statsTaux||{};
      out._stationLocation=c._stationLocation||null;
      out._operationalStartGeolocationEnabled=typeof c._operationalStartGeolocationEnabled==='boolean'?c._operationalStartGeolocationEnabled:undefined;
      out._rainModeAllowed=c._rainModeAllowed===true;
      out.rainMode=c.rainMode||{active:false,until:null,history:[]};
      out._statsPersonnelHoursReal=c._statsPersonnelHoursReal===true;
      out._indemnitesAdmins=c._indemnitesAdmins===true;
      out._numberingStartOrderVersion=c._numberingStartOrderVersion||'';
      out._ut188ChainStartRepairVersion=c._ut188ChainStartRepairVersion||'';
      out._pilpUt185ChronologyRepairVersion=c._pilpUt185ChronologyRepairVersion||'';
      out.adminLogins=Array.isArray(c.adminLogins)?[...c.adminLogins]:(c.adminLogin?[c.adminLogin]:[]);
      out.adminLogin=c.adminLogin||out.adminLogins[0]||'';
    }
  });
  // Une ligne config incomplète ne doit jamais faire disparaître tous les
  // véhicules. Le catalogue est reconstruit à partir des interventions et des
  // piquets déjà enregistrés, puis sera resynchronisé au prochain envoi.
  out.astrConfig=_rcSafeAstrConfig(out);
  return out;
}

function _rcVehicleCatalogFromCaserneData(data){
  const vehicles=[];
  const add=function(value){
    const name=String(value||'').trim();
    if(name&&!vehicles.some(function(existing){return nm(existing)===nm(name);}))vehicles.push(name);
  };
  const config=data&&data.astrConfig;
  (config&&Array.isArray(config.engins)?config.engins:[]).forEach(add);
  Object.keys(data&&data.piquets||{}).forEach(function(week){
    (Array.isArray(data.piquets[week])?data.piquets[week]:[]).forEach(function(item){add(item&&item.engin);});
  });
  ['ivs','pilpIvs'].forEach(function(key){
    (data&&Array.isArray(data[key])?data[key]:[]).forEach(function(iv){
      if(!iv)return;
      add(iv._engin1||iv.eng);add(iv._engin2);
      (Array.isArray(iv._renfortsInternes)?iv._renfortsInternes:[]).forEach(function(renfort){add(renfort&&renfort.engin);});
    });
  });
  return sortVehicleNames(vehicles);
}
function _rcSafeAstrConfig(data){
  const source=data&&data.astrConfig&&typeof data.astrConfig==='object'?data.astrConfig:{};
  const safe=Object.assign({},source);
  const configured=Array.isArray(source.engins)?source.engins.map(function(value){return String(value||'').trim();}).filter(Boolean):[];
  safe.engins=configured.length?Array.from(new Set(configured)):_rcVehicleCatalogFromCaserneData(data||{});
  return safe;
}

function _rcIsForeignSuperAdminDispoIdentity(caserneId,login){
  const account=(GLOBAL_ACCOUNTS||[]).find(function(item){return item&&item.role==='superadmin'&&item.l===login;});
  return !!(account&&account.caserneId&&caserneId&&account.caserneId!==caserneId);
}
function _rcIsForeignSuperAdminDispoRow(row){
  return !!(row&&row.type==='dispo'&&row.data&&_rcIsForeignSuperAdminDispoIdentity(row.caserne,row.data.login));
}
async function _rcDiscardForeignSuperAdminDispoRows(rows){
  const rejected=(rows||[]).filter(_rcIsForeignSuperAdminDispoRow);
  if(!rejected.length)return rows||[];
  const ids=rejected.map(function(row){return row.id;});
  rejected.forEach(function(row){
    _rcPendingDirty.delete(row.id);
    const data=CASERNE_DATA[row.caserne],wk=row.data&&row.data.wk,login=row.data&&row.data.login;
    if(data&&data.dispos&&data.dispos[wk]){
      delete data.dispos[wk][login];
      if(!Object.keys(data.dispos[wk]).length)delete data.dispos[wk];
    }
  });
  _rcClearDeferred(ids);
  await _rcOutboxDelete(ids);
  _rcPersistPendingDirty();
  console.warn('[AGAI][RC] Disponibilité superadmin étrangère abandonnée :',ids);
  return (rows||[]).filter(function(row){return !ids.includes(row&&row.id);});
}

// ── Découpe TOUTES les casernes + global en lignes records ──
function _rcSplitAll(data){
  let rows = [];
  // Ligne globale unique (compteurs, comptes, NAT/COM, etc.) — type 'global'
  rows.push({ id:'_GLOBAL'+RC_SEP+'global'+RC_SEP+'main', caserne:'_GLOBAL', type:'global', data:{
    v:data.v, CASERNES:data.CASERNES, GLOBAL_ACCOUNTS:PERSONNEL_ONLINE_GATE?(data.GLOBAL_ACCOUNTS||[]).map(_rcAccountWithoutCredential):data.GLOBAL_ACCOUNTS, NAT:data.NAT, ACT_TYPES:data.ACT_TYPES, REPORT_TYPES:data.REPORT_TYPES, COM:data.COM, ENGIN_TYPES:data.ENGIN_TYPES,
    APL_COUNTER:data.APL_COUNTER, INT_GLOBAL_COUNTER:data.INT_GLOBAL_COUNTER, INT_CAS_COUNTER:data.INT_CAS_COUNTER,
    PILP_COUNTER:data.PILP_COUNTER, DISPOS_UNLOCKED:data.DISPOS_UNLOCKED, DISPO_REQUESTS:{},
    LOGIN_HISTORY:data.LOGIN_HISTORY,
    LOGIN_HISTORY_DELETED:data.LOGIN_HISTORY_DELETED,
    _cabbalrActif:(data.CASERNE_DATA&&data.CASERNE_DATA._cabbalrActif),
    _initCabbalr:(data.CASERNE_DATA&&data.CASERNE_DATA._initCabbalr),
    _global:(data.CASERNE_DATA&&data.CASERNE_DATA._global)
  }, deleted:false });
  // Les demandes de disponibilité ont leur propre ligne par demande. Elles ne
  // peuvent pas être publiées dans la ligne _GLOBAL par un agent ou un chef
  // d'équipe. Une identité sans caserne certaine reste locale plutôt que
  // d'être envoyée à la mauvaise caserne.
  Object.keys(data.DISPO_REQUESTS||{}).forEach(function(wk){
    (Array.isArray(data.DISPO_REQUESTS[wk])?data.DISPO_REQUESTS[wk]:[]).forEach(function(request){
      if(!request||!request.id||!request.login)return;
      let cid=request.caserneId||'';
      if(!cid){
        const candidates=Object.keys(data.CASERNE_DATA||{}).filter(function(station){
          return Array.isArray(data.CASERNE_DATA[station]&&data.CASERNE_DATA[station].users)
            &&data.CASERNE_DATA[station].users.some(function(user){return user&&user.l===request.login;});
        });
        if(candidates.length===1)cid=candidates[0];
      }
      if(!cid||!data.CASERNE_DATA||!data.CASERNE_DATA[cid])return;
      rows.push({id:_rcId(cid,'dispoRequest',request.id),caserne:cid,type:'dispoRequest',
        data:Object.assign({},request,{wk:wk,caserneId:cid}),deleted:false});
    });
  });
  // Une ligne autonome par session permet aux comptes de caserne d'enregistrer
  // leur connexion et leur présence sans droit d'écriture sur la ligne globale.
  (data.LOGIN_HISTORY||[]).forEach(function(entry){
    if(!entry||!entry.id||!entry.login)return;
    const sessionCaserne=entry.caserneId||'_GLOBAL';
    rows.push({id:_rcId(sessionCaserne,'login',entry.id),caserne:sessionCaserne,type:'login',data:entry,deleted:!!(data.LOGIN_HISTORY_DELETED&&data.LOGIN_HISTORY_DELETED[entry.id])});
  });
  Object.keys(data.CASERNE_DATA||{}).forEach(function(cid){
    if(cid==='_cabbalrActif'||cid==='_initCabbalr'||cid==='_global') return;
    rows = rows.concat(_rcSplitCaserne(cid, data.CASERNE_DATA[cid]));
  });
  return rows;
}

// ── Pousse une liste d'enregistrements précis vers Supabase ──
// Utilisé quand on écrit dans une caserne autre que la caserne active
// (ex. demande de renfort distribuée à plusieurs casernes destinataires).
async function _rcPushRecords(records){
  if(!USE_RECORDS) return;
  if(!records || !records.length) return;
  records=_rcUniqueRowsById(records);
  records.forEach(function(row){_rcPendingDirty.add(row.id);});
  _rcDirtyGeneration++;
  _rcPersistPendingDirty();
  await _rcOutboxPutRows(records);
  try {
    const currentUser = (typeof CU!=='undefined' && CU) ? (CU.l||'') : '';
    const result=await _rcSendRowsWithIsolation(records,currentUser);
    result.succeeded.forEach(function(row){_rcPendingDirty.delete(row.id);_rcRememberCallReceipt(row);});
    await _rcOutboxDelete(result.succeeded.map(function(row){return row.id;}));
    _rcPersistPendingDirty();
    if(result.failures.length)throw new Error('records push HTTP '+result.failures[0].status);
    _rcLastPush = Date.now();
  } catch(e){
    console.warn('[AGAI][RC] PushRecords error:', e);
    _rcLastSyncError='Envoi ciblé — '+String(e&&e.message||e||'Erreur inconnue');
    _jbSetStatus('error');
    _rcScheduleRetry();
    showToast('Erreur d\'envoi (sync)','error');
  }
}

// ── Marque des enregistrements comme supprimés (suppression douce) ──
// Envoie deleted=true à Supabase pour chaque id. À appeler AVANT de retirer
// les éléments des listes locales, sinon la suppression ne se propage pas.
async function _rcMarkDeleted(caserne, type, recordIds){
  if(!USE_RECORDS) return true; // en mode normal, rien à faire
  if((PERSONNEL_SECURE_CIS05_PILOT||PERSONNEL_ONLINE_GATE)&&type==='login')return true;
  if(!recordIds || !recordIds.length) return true;
  const rows=recordIds.map(function(rid){
    return {id:_rcId(caserne,type,rid),caserne:caserne,type:type,data:{id:rid,_deleted:true},deleted:true};
  });
  rows.forEach(function(row){_rcPendingDirty.add(row.id);});
  _rcDirtyGeneration++;
  // Ne pas fabriquer ici un instantané depuis la liste locale : la fonction
  // est volontairement appelée avant le retrait visuel de l'élément. La
  // pierre tombale complète ci-dessous est la seule version à conserver.
  try{localStorage.setItem(RC_PENDING_DIRTY_KEY,JSON.stringify(Array.from(_rcPendingDirty)));}catch(e){}
  await _rcOutboxPutRows(rows);
  try {
    const currentUser = (typeof CU!=='undefined' && CU) ? (CU.l||'') : '';
    const result=await _rcSendRowsWithIsolation(rows,currentUser);
    result.succeeded.forEach(function(row){_rcPendingDirty.delete(row.id);});
    await _rcOutboxDelete(result.succeeded.map(function(row){return row.id;}));
    _rcPersistPendingDirty();
    const unresolved=[];
    result.failures.forEach(function(failure){
      const status=Number(failure&&failure.status||0);
      if((status===0||status===502||status===503||status===504)&&_rcDeferFailedRow(failure))return;
      unresolved.push(failure);
    });
    if(unresolved.length)throw new Error('records delete HTTP '+unresolved[0].status);
    _rcLastPush = Date.now();
    if(result.failures.length){
      // La suppression est conservée dans la file durable et sera retentée.
      // Les lectures restent disponibles afin de ne pas priver les équipes des
      // nouvelles interventions pendant une indisponibilité Supabase.
      _rcLastSyncError='';
      _jbSetStatus('pending');
      _rcScheduleRetry();
      return false;
    }
    _jbSetStatus(_rcPendingDirty.size?'pending':'ok');
    return true;
  } catch(e){
    console.warn('[AGAI][RC] MarkDeleted error:', e);
    _rcLastSyncError='Suppression — '+String(e&&e.message||e||'Erreur inconnue');
    _jbSetStatus('error');
    _rcScheduleRetry();
    showToast('Erreur lors de la suppression (sync)','error');
    return false;
  }
}

// ── En-têtes Supabase (réutilise _sbHeaders défini dans le module Supabase) ──

// ── PUSH : envoie uniquement les enregistrements modifiés (dirty) ──
// Si fullPush=true, envoie tout (utilisé pour la migration et le 1er chargement).
// ── Fusionne deux historiques de connexion par id de session ──
// Garde l'entrée la plus complète : une déconnexion renseignée prime sur "actif".
function _mergeLoginHistory(localArr, remoteArr, deletedMap,unbounded){
  const deleted=deletedMap||LOGIN_HISTORY_DELETED||{};
  const map={};
  const add=function(e){
    if(!e||!e.id||deleted[e.id])return;
    const ex=map[e.id];
    if(!ex){map[e.id]=e;return;}
    // Priorité à l'entrée qui a une heure de déconnexion
    const exHas=!!ex.hDeconnexion, eHas=!!e.hDeconnexion;
    if(eHas&&!exHas){map[e.id]=e;}
    else if(eHas&&exHas){ if((e.hDeconnexion||'')>(ex.hDeconnexion||''))map[e.id]=e; }
    // sinon on garde l'existant
  };
  (remoteArr||[]).forEach(add);
  (localArr||[]).forEach(add);
  // Trier par heure de connexion décroissante (plus récent d'abord).
  // La limite élargie évite qu'une caserne active fasse disparaître les
  // anciennes connexions des autres casernes.
  const out=Object.keys(map).map(function(k){return map[k];});
  out.sort(function(a,b){return (b.hConnexion||'').localeCompare(a.hConnexion||'');});
  return unbounded?out.slice(0,LOGIN_HISTORY_MAX):loginHistoryRetentionPartition(out).kept;
}

// ── Pousse uniquement la ligne globale (LOGIN_HISTORY, etc.) avec keepalive ──
// Utilisé à la fermeture de page pour enregistrer la déconnexion de façon fiable,
// sans écraser le reste (on n'envoie QUE la ligne globale).
function _rcPushGlobalRowKeepalive(){
  if(!USE_RECORDS)return;
  try{
    const data=_buildDataObject();
    const rows=_rcSplitAll(data).filter(function(r){return r.type==='global';});
    if(!rows.length)return;
    const currentUser=(typeof CU!=='undefined'&&CU)?(CU.l||''):'';
    const payload=rows.map(function(r){return {id:r.id,caserne:r.caserne,type:r.type,data:r.data,deleted:!!r.deleted,updated_by:currentUser};});
    _agaiFetchWithTimeout(RC_REST,{
      method:'POST',
      headers:Object.assign({},_sbHeaders,{'Prefer':'resolution=merge-duplicates,return=minimal'}),
      body:JSON.stringify(payload),
      keepalive:true
    },45000).catch(function(){});
  }catch(e){}
}

async function _rcProtectSensitiveGlobalRow(rows){
  // Un envoi global en mode pilote (notamment un fullPush) détruirait les
  // empreintes des comptes encore utilisées par l'application normale.
  if(PERSONNEL_SECURE_CIS05_PILOT){
    return (rows||[]).filter(function(row){return !(row&&row.type==='global'&&row.caserne==='_GLOBAL');});
  }
  const globalRow=(rows||[]).find(function(row){return row&&row.type==='global'&&row.caserne==='_GLOBAL';});
  if(!globalRow)return rows;
  try{
    const globalId=_rcId('_GLOBAL','global','main');
    const resp=await _agaiFetchWithTimeout(RC_REST+'?id=eq.'+encodeURIComponent(globalId)+'&select=data&limit=1',{headers:_sbHeaders},45000);
    if(!resp.ok)throw new Error('global GET HTTP '+resp.status);
    const records=await resp.json();
    const remote=Array.isArray(records)&&records[0]&&records[0].data||null;
    if(!remote||!Array.isArray(remote.GLOBAL_ACCOUNTS))throw new Error('comptes globaux distants absents');
    const protectedKeys=['GLOBAL_ACCOUNTS','CASERNES','NAT','ACT_TYPES','REPORT_TYPES','COM','ENGIN_TYPES','_cabbalrActif','_initCabbalr','_global'];
    protectedKeys.forEach(function(key){if(remote[key]!==undefined)globalRow.data[key]=remote[key];});
    globalRow.data.LOGIN_HISTORY_DELETED=Object.assign({},remote.LOGIN_HISTORY_DELETED||{},globalRow.data.LOGIN_HISTORY_DELETED||{});
    globalRow.data.LOGIN_HISTORY=_mergeLoginHistory(globalRow.data.LOGIN_HISTORY||[],remote.LOGIN_HISTORY||[],globalRow.data.LOGIN_HISTORY_DELETED);
    return rows;
  }catch(error){
    console.warn('[AGAI][RC] Protection comptes privil\u00e9gi\u00e9s : ligne globale non envoy\u00e9e',error);
    return (rows||[]).filter(function(row){return !(row&&row.type==='global'&&row.caserne==='_GLOBAL');});
  }
}

async function _rcSendAtomicOperationalRow(row,currentUser){
  if(_rcAtomicServerState==='missing'&&Date.now()-_rcAtomicServerCheckedAt<5*60*1000)return {ok:false,fallback:true,status:404,detail:'Protection v238 non installée'};
  // Le RPC renvoie les données AVANT le déclencheur qui horodate la validation.
  // Chaque rapport fraîchement validé doit recevoir aussi sa date complète et
  // son échéance. Un reçu partiel ne doit pas créer un faux conflit au prochain
  // envoi, y compris pour un rapport SDIS ou PILP.
  const needsReportReceipt=!row.deleted&&(row.type==='iv'||row.type==='pilp')&&row.data
    &&row.data._crValide===true&&!!row.data._crClientValideAt
    &&!_rcReportValidationReceiptComplete(row.data);
  const payload={
    p_id:row.id,p_caserne:row.caserne,p_type:row.type,p_data:row.data,
    p_deleted:!!row.deleted,p_updated_by:currentUser||'',
    p_expected_revision:Number(row._expectedStatusRevision)||0,
    p_expected_record_revision:Number(row._expectedRecordRevision)||0,
    p_device_id:agaiDeviceId(),p_app_version:APP_VERSION,
    p_action_id:String(row._atomicActionId||row.data&&row.data._statusChangeId||'')
  };
  let response;
  try{response=await _agaiFetchWithTimeout(RC_ATOMIC_RPC,{method:'POST',headers:_sbHeaders,body:JSON.stringify(payload)},45000);}
  catch(error){
    // Une fonction RPC peut avoir terminé côté Supabase alors que sa réponse
    // arrive trop tard (verrou, redémarrage ou charge ponctuelle). L'écriture
    // standard qui suit est idempotente grâce à l'id stable de la fiche : elle
    // confirme la même version sans créer de doublon et empêche une seule
    // intervention de bloquer indéfiniment toute la file de synchronisation.
    return {ok:false,fallback:true,status:0,detail:String(error&&error.message||error||'Erreur réseau')};
  }
  if(response.ok){
    _rcAtomicServerState='active';_rcAtomicServerCheckedAt=Date.now();
    function applyReceiptWithoutErasingLaterEdit(confirmed){
      const current=row._localSignatureAtSend?_rcSplitAll(_buildDataObject()).find(function(candidate){return candidate&&candidate.id===row.id;}):null;
      if(current&&_rcSyncSignature(current)!==row._localSignatureAtSend){
        // Une nouvelle saisie a eu lieu pendant le RPC. Conserver cette copie
        // et ne reprendre que les révisions attribuées à notre propre envoi.
        if(current.data){
          const preserved=_rcConfirmedReportValidationData(current.data,confirmed)||Object.assign({},current.data);
          if(Number(confirmed._serverRevision)>Number(preserved._serverRevision||0))preserved._serverRevision=confirmed._serverRevision;
          if(Number(confirmed._statusRevision)>Number(preserved._statusRevision||0))preserved._statusRevision=confirmed._statusRevision;
          _rcReplaceLocalOperationalRecord(row.caserne,row.type,preserved);
        }
        return;
      }
      const adopted=Object.assign({},confirmed);
      // Les pièces jointes restent sur l'appareil et ne figurent pas dans le
      // reçu allégé. Leur absence au serveur n'est pas une suppression locale.
      for(const key of ['frelonPhotos','_pdfCache','_pdfAutorisation','_pdfAttestation','_pdfAutorisations','_pdfAttestations']){
        if(current&&current.data&&Object.prototype.hasOwnProperty.call(current.data,key))adopted[key]=current.data[key];
      }
      if(current&&current.data&&current.data._frelonData&&current.data._frelonData.photo)
        adopted._frelonData=Object.assign({},adopted._frelonData||{},{photo:current.data._frelonData.photo});
      _rcReplaceLocalOperationalRecord(row.caserne,row.type,adopted);
    }
    let confirmedData=null;
    try{
      const result=await response.json();
      if(result&&result.data&&typeof result.data==='object'){
        confirmedData=result.data;
        row.data=result.data;
      }
    }catch(error){}
    if(needsReportReceipt){
      if(!_rcReportValidationReceiptComplete(confirmedData)){
        try{
          const receipt=await _agaiFetchWithTimeout(RC_REST+'?id=eq.'+encodeURIComponent(row.id)+'&select=id,caserne,type,data,deleted&limit=1',{headers:_sbHeaders},8000);
          if(receipt.ok){
            const records=await receipt.json(),record=records&&records[0],data=record&&record.data;
            if(record&&record.id===row.id&&record.caserne===row.caserne&&record.type===row.type&&!record.deleted
              &&data&&data.id===row.data.id&&data._crValide===true
              &&data._crClientValideAt===row.data._crClientValideAt&&_rcReportValidationReceiptComplete(data)){
              confirmedData=data;row.data=data;
            }
          }
        }catch(error){console.warn('[AGAI][RC] Reçu de validation du rapport indisponible :',error);}
      }
      if(_rcReportValidationReceiptComplete(confirmedData))row._reportReceiptRefreshed=true;
      else _rcRequestRealtimePull(0);
    }
    // Appliquer UNE fois le reçu final : appliquer d'abord le RPC partiel
    // faisait passer notre propre réception pour une nouvelle édition locale.
    // Une suppression confirmée ne doit jamais recréer la fiche localement.
    if(confirmedData&&!row.deleted)applyReceiptWithoutErasingLaterEdit(confirmedData);
    if(row.data&&row.data._numberingScheme==='dual-v1'&&row.data.s==='terminee'&&row.data._isRenfort!==true&&!row.data._lienPilpSourceId
       &&(!confirmedData||confirmedData._numberFinalized!==true)){
      // Si le SQL V0014 n'est pas encore installé, l'ancienne fonction peut
      // accepter la clôture sans numéro définitif. Ne pas acquitter la file.
      return {ok:false,status:503,detail:'Numérotation définitive non confirmée par Supabase'};
    }
    return {ok:true};
  }
  let detail='';
  try{detail=String(await response.text()||'').replace(/\s+/g,' ').slice(0,500);}catch(error){}
  if(response.status===404||/PGRST202|agai_atomic_upsert_record.*not found/i.test(detail)){
    _rcAtomicServerState='missing';_rcAtomicServerCheckedAt=Date.now();return {ok:false,fallback:true,status:response.status,detail:detail};
  }
  if(response.status===502||response.status===503||response.status===504){
    return {ok:false,fallback:true,status:response.status,detail:detail||'Protection Supabase temporairement indisponible'};
  }
  _rcAtomicServerState='active';_rcAtomicServerCheckedAt=Date.now();
  return {ok:false,status:response.status,detail:detail||'Conflit atomique Supabase'};
}
async function _rcResolveAtomicRejection(failure){
  const row=failure&&failure.row,detail=String(failure&&failure.detail||'');
  if(!row||!row._atomicEligible||!/AGAI_[A-Z_]+/.test(detail))return false;
  if(/AGAI_PURGED_RECORD/.test(detail)){
    // Une suppression physique décidée en Maintenance est définitive. Une
    // ancienne copie hors ligne ne doit ni la recréer ni bloquer la synchro.
    const station=CASERNE_DATA[row.caserne];
    if(station){
      const field=row.type==='pilp'?'pilpIvs':'ivs';
      station[field]=(station[field]||[]).filter(function(iv){return iv&&iv.id!==row.data.id;});
      if(row.caserne===CURRENT_CASERNE_ID)syncCaserneContext();
    }
    _rcPendingDirty.delete(row.id);
    await _rcOutboxDelete([row.id]);
    _rcClearDeferred([row.id]);
    _rcPersistPendingDirty();
    _rcRequestRealtimePull(0);
    showToast('Cette intervention d’essai a été supprimée en Maintenance. La copie locale a été retirée.','warn');
    return true;
  }
  if(/AGAI_(?:RECORD_)?REVISION_CONFLICT|AGAI_STALE_STATUS_REVISION|AGAI_STATUS_REVISION_REQUIRED/.test(detail)){
    showToast('Conflit entre appareils : votre saisie reste sur cet appareil, sans écraser la fiche distante. Contactez un administrateur.','error',10000);
    return false;
  }
  let remoteData=null;
  try{
    const response=await _agaiFetchWithTimeout(RC_REST+'?id=eq.'+encodeURIComponent(row.id)+'&select=data,deleted&limit=1',{headers:_sbHeaders},45000);
    if(response.ok){const records=await response.json();if(records&&records[0]&&!records[0].deleted)remoteData=records[0].data||null;}
  }catch(error){}
  if(remoteData){
    ensureOperationalStatusMetadata(remoteData);
    _rcReplaceLocalOperationalRecord(row.caserne,row.type,remoteData);
    _rcPendingDirty.delete(row.id);await _rcOutboxDelete([row.id]);_rcPersistPendingDirty();
  }else{
    const data=CASERNE_DATA[row.caserne]||{},list=row.type==='pilp'?(data.pilpIvs||[]):(data.ivs||[]),local=list.find(function(item){return item&&item.id===row.data.id;});
    if(local&&local.s==='en-cours'){
      local.s='en-attente';clearInterventionDepartureForPending(local,'Protection serveur',{createHandoff:false});clearInterventionNumbersForPending(local);local.agr=null;if(row.type==='pilp')local.tireur=null;
      pushTL(local,'en-attente','Protection serveur','Départ annulé après détection d’un conflit simultané');
      markOperationalInterventionDirty(local);
    }
  }
  const messages={
    AGAI_VEHICLE_ALREADY_ENGAGED:'Départ refusé : ce véhicule vient d’être engagé sur une autre intervention.',
    AGAI_PERSON_ALREADY_ENGAGED:'Départ refusé : un membre de l’équipage vient d’être engagé sur une autre intervention.',
    AGAI_UT_NUMBER_CONFLICT:'Départ refusé : le numéro UT venait d’être attribué. La fiche a été actualisée.',
    AGAI_GLOBAL_NUMBER_CONFLICT:'Départ refusé : le numéro intercommunal venait d’être attribué. La fiche a été actualisée.',
    AGAI_MONTH_NUMBER_CONFLICT:'Départ refusé : le numéro mensuel venait d’être attribué. La fiche a été actualisée.',
    AGAI_REVISION_CONFLICT:'Conflit de version : votre modification n’a pas été enregistrée. La fiche a été actualisée.',
    AGAI_RECORD_REVISION_CONFLICT:'Conflit de version : votre modification n’a pas été enregistrée. Les dernières données ont été rechargées.',
    AGAI_STALE_STATUS_REVISION:'Une version plus récente de cette intervention existe déjà. La fiche a été actualisée.',
    AGAI_STATUS_REVISION_REQUIRED:'Le changement de statut a été refusé car une version plus récente existe déjà.',
    AGAI_FINAL_NUMBER_IMMUTABLE:'Suppression ou modification refusée : cette intervention terminée conserve son numéro définitif.',
    AGAI_FINAL_NUMBER_NOT_CONFIRMED:'Clôture en attente : le numéro définitif n’a pas été confirmé.',
    AGAI_FINAL_NUMBER_SEQUENCE_CONFLICT:'Clôture en attente : les numéros et les compteurs doivent être vérifiés.'
  };
  const code=(detail.match(/AGAI_[A-Z_]+/)||[])[0]||'';
  showToast(messages[code]||'Action refusée par la protection serveur. La fiche a été actualisée.','warn');
  refreshOperationalInterventionViews();
  return true;
}

async function _rcSendRowsWithIsolation(rows,currentUser){
  const succeeded=[],failures=[];
  async function sendTeamLeadConfig(row){
    const pendingKey=_rcTeamPiquetPendingKey(row.caserne);
    const pending=_rcTeamPiquetPlan(row);
    const sameOwner=function(){return _rcTeamPiquetPendingKey(row.caserne)===pendingKey
      &&CU&&CU.l===currentUser;};
    if(!pending||!sameOwner()){
      failures.push({row:row,status:409,detail:'AGAI_PIQUET_LOCAL_CHANGE_REQUIRES_REVIEW'});return;
    }
    let remote;
    try{
      remote=(await _rcFetchRemoteRowsForPending([row])).find(function(item){return item.id===row.id;});
      _rcConfigRecoveryValidateRemote(remote,row.id,row.caserne);
    }catch(error){failures.push({row:row,status:0,detail:'Lecture de contrôle indisponible ; piquets conservés'});return;}
    for(const week of Object.keys(pending.weeks).sort()){
      const state=pending.weeks[week];
      const next=row.data&&row.data.piquets&&row.data.piquets[week];
      if(!sameOwner()||!Array.isArray(next)){
        failures.push({row:row,status:409,detail:'AGAI_PIQUET_LOCAL_CHANGE_REQUIRES_REVIEW'});return;
      }
      const server=remote.data.piquets[week]===undefined?null:remote.data.piquets[week];
      const received=_rcPiquetWeekSignature(server)===_rcPiquetWeekSignature(next);
      if(!received){
        // Une réponse perdue après COMMIT ne doit pas devenir un faux conflit
        // si l'utilisateur a poursuivi sa saisie. Seule notre tentative durable
        // ou notre base initiale permet cette reprise automatique.
        if(_rcPiquetWeekSignature(server)!==_rcPiquetWeekSignature(state.expected)
          &&(!Object.prototype.hasOwnProperty.call(state,'attempt')
            ||_rcPiquetWeekSignature(server)!==_rcPiquetWeekSignature(state.attempt))){
          failures.push({row:row,status:409,detail:'AGAI_PIQUET_REVISION_CONFLICT'});return;
        }
        if(remote.data.piquetsValidated&&remote.data.piquetsValidated[week]===true){
          failures.push({row:row,status:409,detail:'AGAI_PIQUET_ALREADY_VALIDATED'});return;
        }
        state.expected=JSON.parse(JSON.stringify(server));
        state.attempt=JSON.parse(JSON.stringify(next));_rcTeamPiquetPersist(pendingKey);
        if(!await _rcTeamPiquetSaveAttempt(row)||!sameOwner()){
          failures.push({row:row,status:0,detail:'Sauvegarde locale non confirmée ; garder AGAI ouverte'});return;
        }
        let response;
        try{
          response=await _agaiFetchWithTimeout(RC_TEAM_PIQUET_RPC,{
            method:'POST',headers:_sbHeaders,
            body:JSON.stringify({p_week:week,p_expected:state.expected,p_next:next})
          },45000);
        }catch(error){failures.push({row:row,status:0,detail:'Réseau indisponible ; piquets sauvegardés sur cet appareil'});return;}
        if(!response.ok){
          let detail='';try{detail=String(await response.text()||'').replace(/\s+/g,' ').slice(0,300);}catch(error){}
          failures.push({row:row,status:response.status||0,detail:detail||'AGAI_PIQUET_SAVE_FAILED'});return;
        }
      }
      if(!sameOwner()){
        failures.push({row:row,status:409,detail:'AGAI_PIQUET_LOCAL_CHANGE_REQUIRES_REVIEW'});return;
      }
      const now=CASERNE_DATA[row.caserne]&&CASERNE_DATA[row.caserne].piquets
        &&CASERNE_DATA[row.caserne].piquets[week];
      if(_rcPiquetWeekSignature(now)===_rcPiquetWeekSignature(next))delete pending.weeks[week];
      else {state.expected=JSON.parse(JSON.stringify(next));delete state.attempt;}
      if(!Object.keys(pending.weeks).length)delete _rcTeamPiquetPending[pendingKey];
      _rcTeamPiquetPersist(pendingKey);
      if(!await _rcTeamPiquetSaveAttempt(row)){
        failures.push({row:row,status:0,detail:'Envoi reçu ; confirmation locale à reprendre'});return;
      }
    }
    succeeded.push(row);_rcRequestRealtimePull(150);
  }
  async function send(group){
    if(!group.length)return;
    const payload=group.map(function(r){return {id:r.id,caserne:r.caserne,type:r.type,data:r.data,deleted:r.deleted,updated_by:currentUser};});
    let resp;
    try{
      resp=await _agaiFetchWithTimeout(RC_REST,{method:'POST',headers:Object.assign({},_sbHeaders,{'Prefer':'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify(payload)},45000);
    }catch(error){
      resp={ok:false,status:0,_agaiDetail:String(error&&error.message||error||'Erreur réseau')};
    }
    if(resp.ok){succeeded.push.apply(succeeded,group);return;}
    if((resp.status===0||resp.status===502||resp.status===503||resp.status===504)&&group.length>1){
      group.forEach(function(row){failures.push({row:row,status:resp.status||0,detail:resp._agaiDetail||'Service Supabase indisponible'});});
      return;
    }
    if(group.length>1){
      const middle=Math.ceil(group.length/2);
      await send(group.slice(0,middle));
      await send(group.slice(middle));
      return;
    }
    let detail=resp._agaiDetail||'';
    if(!detail)try{detail=String(await resp.text()||'').replace(/\s+/g,' ').slice(0,180);}catch(readError){}
    failures.push({row:group[0],status:resp.status||0,detail:detail});
  }
  // Les anciennes versions ont laissé des pierres tombales d'intervention dans
  // la file durable. Récupérer la fiche et ses révisions AVANT le RPC ; ne
  // jamais envoyer une suppression opérationnelle par l'upsert REST standard.
  const resolvedDeletes=new Set();
  if(PERSONNEL_ONLINE_GATE){
    for(const row of rows||[]){
      if(!row||!row.deleted||(row.type!=='iv'&&row.type!=='pilp'))continue;
      resolvedDeletes.add(row);
      let response;
      try{response=await _agaiFetchWithTimeout(RC_REST+'?id=eq.'+encodeURIComponent(row.id)+'&select=id,caserne,type,data,deleted&limit=1',{headers:_sbHeaders},45000);}
      catch(error){failures.push({row:row,status:0,detail:String(error&&error.message||error)});continue;}
      if(!response.ok){failures.push({row:row,status:response.status||0,detail:'AGAI_DELETE_PREFLIGHT_FAILED'});continue;}
      let remote;
      try{remote=(await response.json()||[])[0];}
      catch(error){failures.push({row:row,status:0,detail:'AGAI_DELETE_PREFLIGHT_INVALID'});continue;}
      if(!remote&&row.deleted){
        // Ne pas acquitter sur la seule absence (la RLS peut aussi masquer la
        // fiche). Le RPC confirme l'identifiant purgé, sinon la file reste sûre.
        row._atomicEligible=true;
        row._expectedStatusRevision=0;
        row._expectedRecordRevision=0;
        row._atomicActionId='delete-'+row.id;
        continue;
      }
      if(!remote||remote.id!==row.id||remote.caserne!==row.caserne||remote.type!==row.type){
        failures.push({row:row,status:409,detail:'AGAI_DELETE_TARGET_NOT_VISIBLE'});continue;
      }
      if(remote.deleted){succeeded.push(row);continue;}
      if(!remote.data||remote.data.id!==row.data.id){
        failures.push({row:row,status:409,detail:'AGAI_DELETE_TARGET_MISMATCH'});continue;
      }
      if(remote.data.s==='terminee'&&(Number(remote.data._numCaserne)>0||Number(remote.data._numMois)>0)){
        failures.push({row:row,status:409,detail:'AGAI_DELETE_NUMBERED_RECORD_REQUIRES_REVIEW'});continue;
      }
      row.data=remote.data;
      row._atomicEligible=true;
      row._expectedStatusRevision=Number(remote.data._statusRevision)||0;
      row._expectedRecordRevision=Number(remote.data._serverRevision)||0;
      row._atomicActionId='delete-'+row.id;
    }
  }
  const sendable=(rows||[]).filter(function(row){return !resolvedDeletes.has(row)||row._atomicEligible;});
  const atomicRows=sendable.filter(function(row){return row&&row._atomicEligible&&(row.type==='iv'||row.type==='pilp');});
  const standardRows=sendable.filter(function(row){return !atomicRows.includes(row);});
  const teamPiquetRows=standardRows.filter(function(row){
    return _rcUseTeamPiquetRpc(row);
  });
  teamPiquetRows.forEach(function(row){standardRows.splice(standardRows.indexOf(row),1);});
  // Ne jamais contourner le RPC opérationnel après la bascule Auth.
  if(PERSONNEL_ONLINE_GATE){
    for(let index=standardRows.length-1;index>=0;index--){
      const row=standardRows[index];
      if(row&&(row.type==='iv'||row.type==='pilp')){
        failures.push({row:row,status:403,detail:'AGAI_SECURE_OPERATION_REQUIRES_RPC'});
        standardRows.splice(index,1);
      }
    }
  }
  for(const row of atomicRows){
    const result=await _rcSendAtomicOperationalRow(row,currentUser);
    if(result.ok)succeeded.push(row);
    // Un dossier à numérotation provisoire ne doit jamais contourner la
    // transaction serveur : la clôture doit attribuer son numéro définitif.
    // En cas de panne, on garde seulement cette fiche dans la file locale.
    else if(result.fallback&&!PERSONNEL_ONLINE_GATE&&!(row.data&&row.data._numberingScheme==='dual-v1'))await send([row]);
    else failures.push({row:row,status:result.status||0,detail:result.detail||''});
  }
  for(const row of teamPiquetRows)await sendTeamLeadConfig(JSON.parse(JSON.stringify(row)));
  for(let index=0;index<standardRows.length;index+=10)await send(standardRows.slice(index,index+10));
  return {succeeded:succeeded,failures:failures};
}

async function _rcPush(fullPush){
  if(PERSONNEL_ONLINE_GATE&&!_agaiAuthAccessToken())return;
  // Après sélection Auth, attendre la réception initiale avant tout envoi.
  // Le cache peut être absent (quota) alors que la file durable contient une
  // vraie saisie : les valeurs d'initialisation ne doivent jamais la remplacer.
  if(PERSONNEL_ONLINE_GATE&&typeof _agaiLastDataSnapshot!=='undefined'&&_agaiLastDataSnapshot===null){
    _rcRequestRealtimePull(0);return;
  }
  if(_rcSaving){ _rcScheduleRetry(800); return; }
  // Une file issue d'une ancienne version doit d'abord être comparée au serveur.
  // Cette barrière empêche notamment les centaines de lignes fantômes de partir
  // en rafale dès l'ouverture de l'application.
  if(!fullPush&&!_rcInitialReconciliationDone){
    const reconciled=await _rcRecoverPendingQueue();
    if(!reconciled||!_rcInitialReconciliationDone){_rcScheduleRetry(5000);return;}
  }
  _rcSaving = true; _jbSetStatus('saving');
  let generationAtStart=_rcDirtyGeneration;
  try {
    _rcRepairDuplicateLocalRecordIds();
    generationAtStart=_rcDirtyGeneration;
    let durableRows=await _rcOutboxGetRows();
    durableRows=await _rcDiscardPilotLoginTombstones(durableRows);
    durableRows=await _rcDiscardForeignSuperAdminDispoRows(durableRows);
    durableRows.forEach(function(row){if(row&&row.id)_rcPendingDirty.add(row.id);});
    _rcPersistPendingDirty();
    const data = _buildDataObject();
    let rows;
    const allRows=_rcSplitAll(data);
    // Les lignes durables sont ajoutées avant l'état courant : si la fiche a
    // encore évolué depuis sa mise en file, sa version actuelle reste prioritaire.
    const availableRows=_rcUniqueRowsById(durableRows.concat(allRows));
    const candidate=fullPush?availableRows:availableRows.filter(_rcRowWritableHere);
    const pendingBeforePrune=_rcPendingDirty.size;
    // Ne pas supprimer la file d'une autre caserne lors d'un changement de
    // contexte : seules les lignes réellement absentes de l'état ET de la
    // file durable sont considérées comme obsolètes.
    _rcPrunePendingDirty(availableRows);
    if(!fullPush&&pendingBeforePrune>0&&!_rcPendingDirty.size){
      _jbSetStatus('ok');
      return;
    }
    if(fullPush){
      rows = candidate.filter(function(row){return !_rcConfigRecoveryHeld(row.id);});
    } else {
      // Ne pousser que la caserne active + les enregistrements marqués dirty
      // Si des ids dirty sont connus, envoyer uniquement ces lignes. Ajouter la
      // configuration à chaque appel rendait tout le lot vulnérable à une erreur annexe.
      if(_rcPendingDirty.size>0){
        rows = candidate.filter(function(r){ return _rcPendingDirty.has(r.id)&&!_rcIsDeferred(r.id); });
      } else {
        // Aucun changement suivi : ne jamais renvoyer toute la caserne. Ce cas
        // se produisait notamment lors du simple affichage de l'historique et
        // recréait une file de synchronisation entière sur iPhone.
        rows = [];
      }
    }
    if(!rows.length){
      _jbSetStatus(_rcHasActivePending()?'pending':'ok');
      if(_rcPendingDirty.size)_rcScheduleRetry();
      return;
    }
    // La protection de la ligne globale fusionne des valeurs du serveur avant
    // l'envoi. Garder la signature locale d'origine pour reconnaître l'envoi
    // confirmé sans confondre cette fusion avec une nouvelle édition locale.
    const sourceSignatures={};
    rows.forEach(function(row){sourceSignatures[row.id]=_rcSyncSignature(row);});
    // Allègement : retirer photos lourdes des interventions (réutilise la logique existante)
    rows = rows.map(_rcTransportRow);
    const hadGlobalRow=rows.some(function(row){return row&&row.type==='global'&&row.caserne==='_GLOBAL';});
    rows=await _rcProtectSensitiveGlobalRow(rows);
    if(hadGlobalRow&&!rows.some(function(row){return row&&row.type==='global'&&row.caserne==='_GLOBAL';}))throw new Error('protection de la ligne globale indisponible');
    rows=_rcUniqueRowsById(rows);
    if(!fullPush)rows=await _rcProtectOperationalStatusRows(rows);
    if(!fullPush)rows=await _rcProtectDispoRows(rows);
    if(!fullPush)rows=await _rcProtectPersonnelGradeRows(rows);
    if(PERSONNEL_ONLINE_GATE&&rows.some(function(row){return row.type==='config';}))rows=await _rcProtectStationConfigRows(rows);
    if(!rows.length){_jbSetStatus(_rcHasActivePending()?'pending':'ok');if(_rcPendingDirty.size)_rcScheduleRetry();return;}
    // Reprise progressive : même en présence de plusieurs centaines d'actions,
    // ne jamais monopoliser le réseau ni bloquer les autres utilisateurs.
    if(!fullPush&&rows.length>25){
      rows.sort(function(a,b){
        function priority(row){
          if(row&&(row.type==='iv'||row.type==='pilp')&&row.data&&RC_OPERATIONAL_STATUSES.includes(row.data.s))return 0;
          if(row&&(row.type==='iv'||row.type==='pilp'))return 1;
          if(row&&(row.type==='dispo'||row.type==='login'))return 2;
          return 3;
        }
        return priority(a)-priority(b);
      });
      rows=rows.slice(0,25);
    }
    const currentUser = (typeof CU!=='undefined' && CU) ? (CU.l||'') : '';
    const sentSignatures={};
    rows.forEach(function(row){
      sentSignatures[row.id]=_rcSyncSignature(row);
      if(row&&row._atomicEligible&&(row.type==='iv'||row.type==='pilp'))row._localSignatureAtSend=sourceSignatures[row.id];
    });
    const sendResult=await _rcSendRowsWithIsolation(rows,currentUser);
    if(sendResult.failures.length){
      const unresolved=[];
      for(const failure of sendResult.failures){
        if(!await _rcResolveAtomicRejection(failure))unresolved.push(failure);
      }
      sendResult.failures=unresolved;
    }
    // Une panne transitoire est retentée plus tard. Un refus de droit explicite
    // sur une action non opérationnelle est conservé sans marteler le serveur :
    // l'utilisateur peut relancer manuellement ou modifier sa saisie locale.
    if(sendResult.failures.length){
      const stillBlocking=[];
      sendResult.failures.forEach(function(failure){
        const status=Number(failure.status||0);
        const transient=status===0||status===502||status===503||status===504;
        const forbidden=(status===400||status===409)&&failure.row&&failure.row.type!=='iv'&&failure.row.type!=='pilp'
          &&/AGAI_WRITE_FORBIDDEN|AGAI_PIQUET_STALE_REPLACEMENT|AGAI_PIQUET_REVISION_CONFLICT|AGAI_PIQUET_ALREADY_VALIDATED|AGAI_PIQUET_ACCESS_DENIED|AGAI_PIQUET_LOCAL_CHANGE_REQUIRES_REVIEW/.test(String(failure.detail||''));
        if((transient||forbidden)&&_rcDeferFailedRow(failure)){
          console.warn('[AGAI][RC] Action conservée après refus ou panne :',failure.row&&failure.row.type);
        }else stillBlocking.push(failure);
      });
      sendResult.failures=stillBlocking;
    }
    const pushedRows=sendResult.succeeded;
    pushedRows.forEach(function(row){sentSignatures[row.id]=_rcSentSignatureAfterProtectedPush(row,sourceSignatures);});
    _writeLocalCache(_buildDataObject());
    _rcLastPush = Date.now();
    // Une modification indépendante pendant l'envoi ne doit plus maintenir
    // tout le lot en attente. On conserve uniquement les lignes dont le
    // contenu local a réellement changé depuis leur départ vers Supabase.
    const freshSignatures={};
    _rcSplitAll(_buildDataObject()).forEach(function(row){freshSignatures[row.id]=_rcSyncSignature(row);});
    const acknowledgedIds=[];
    pushedRows.forEach(function(row){
      if(!Object.prototype.hasOwnProperty.call(freshSignatures,row.id)||freshSignatures[row.id]===sentSignatures[row.id]){
        _rcRememberCallReceipt(row);
        _rcPendingDirty.delete(row.id);acknowledgedIds.push(row.id);
      }
    });
    await _rcOutboxDelete(acknowledgedIds);
    _rcClearDeferred(acknowledgedIds,true);
    _rcPersistPendingDirty();
    if(pushedRows.some(function(row){return row.type==='equipe';})&&typeof loadTeamAudit==='function'){
      const panel=document.getElementById('astr-team-audit-panel');
      if(panel&&panel.style.display!=='none')loadTeamAudit();
    }
    if(pushedRows.some(function(row){return row._reportReceiptRefreshed;})){
      try{rI();}catch(error){}
      try{rHist();}catch(error){}
    }
    if(sendResult.failures.length){
      const first=sendResult.failures[0];
      throw new Error('HTTP '+first.status+' — type '+String(first.row&&first.row.type||'action')+(first.detail?' — '+first.detail:''));
    }
    const rejected=_rcRejectedSummary();
    _rcLastSyncError=rejected.conflicts?'Modification concurrente : saisie locale conservée, vérification administrateur requise.'
      :rejected.count?'Action refusée par le serveur et conservée localement : '+rejected.types.join(', '):'';
    window._agaiSyncHealth.lastPushOkAt=Date.now();
    window._agaiSyncHealth.lastPushError=_rcLastSyncError;
    if(rejected.count)window._agaiSyncHealth.lastErrorAt=Date.now();
    _rcRetryDelay=2500;
    if(_rcRetryTimer){clearTimeout(_rcRetryTimer);_rcRetryTimer=null;}
    _jbSetStatus(_rcHasActivePending()?'pending':'ok');
    if(_rcPendingDirty.size)_rcScheduleRetry();
  } catch(e){
    console.warn('[AGAI][RC] Push error:', e);
    _rcLastSyncError=String(e&&e.message||e||'Erreur inconnue');
    window._agaiSyncHealth.lastPushError=_rcLastSyncError;
    window._agaiSyncHealth.lastErrorAt=Date.now();
    _rcPersistPendingDirty();
    _jbSetStatus('error');
    _rcRetryDelay=Math.min(30000,Math.max(2500,_rcRetryDelay*2));
    _rcScheduleRetry();
  } finally {
    _rcSaving = false;
  }
}

// Supabase/PostgREST limite le nombre de lignes renvoyées par une requête.
// Un appareil neuf (notamment un iPhone sans cache complet) doit donc lire
// toutes les pages avant de reconstruire les interventions de la caserne.
function _rcSyncScopeCaserne(){
  const globalView=document.getElementById('global-view');
  if(globalView&&globalView.style.display!=='none'&&GLOBAL_ROLE==='superadmin')return '';
  // Le chef de corps lit les totaux globaux par RPC : la synchro des fiches
  // reste limitée à l'État-Major, même lorsque son tableau de bord est ouvert.
  const activeId=CURRENT_CASERNE_ID||(CU&&CU.caserneId)||
    (GLOBAL_ROLE==='chef_corps'?'EMAJ':'');
  return String(activeId).replace(/[^A-Za-z0-9_-]/g,'');
}
function _rcPullScopeFilter(){
  const caserneId=_rcSyncScopeCaserne();
  return caserneId?'&caserne=in.(_GLOBAL,'+caserneId+')':'';
}
async function _rcFetchAllActiveRows(scopeFilter,parallelLogin){
  const fixedScope=typeof scopeFilter==='string'?scopeFilter:_rcPullScopeFilter();
  async function readPartition(typeFilter){
    const rows=[];
    let lastId='';
    // Un nouveau dossier inséré pendant une lecture ne doit pas décaler les
    // pages et faire disparaître temporairement des équipes ou interventions.
    for(let page=0;page<200;page++){
      const query='?deleted=eq.false&select=id,caserne,type,data,deleted&order=id.asc&limit='+RC_PULL_PAGE_SIZE
        +fixedScope+typeFilter+(lastId?'&id=gt.'+encodeURIComponent(lastId):'');
      const resp=await _agaiFetchWithTimeout(RC_READ_REST+query,{headers:_sbHeaders},45000);
      if(!resp.ok){
        if(PERSONNEL_SECURE_CIS05_PILOT){
          const detail=await resp.json().catch(function(){return{};});
          const session=_agaiReadAuthSession();
          console.warn('[AGAI][PILOTE] Lecture Auth refusée : '+JSON.stringify({
            status:resp.status,code:String(detail.code||''),message:String(detail.message||'').slice(0,160),
            tokenPresent:!!_agaiAuthAccessToken(),sessionPresent:!!session,
            expiresInSeconds:session?Math.round(Number(session.expires_at||0)-Date.now()/1000):null,
            loginPresent:!!(CU&&CU.l),scope:_rcSyncScopeCaserne()
          }));
        }
        throw new Error('records GET HTTP '+resp.status+' (page '+(page+1)+')');
      }
      const batch=await resp.json();
      if(!Array.isArray(batch))throw new Error('Données records invalides (page '+(page+1)+')');
      rows.push.apply(rows,batch);
      // La limite réelle du serveur peut être inférieure à celle demandée.
      // Seule une page vide prouve que la lecture est terminée.
      if(!batch.length)return rows;
      const nextId=String(batch[batch.length-1]&&batch[batch.length-1].id||'');
      if(!nextId||nextId===lastId)throw new Error('Pagination records incohérente (page '+(page+1)+')');
      lastId=nextId;
    }
    throw new Error('Chargement records incomplet : trop de pages');
  }
  if(!parallelLogin)return _rcUniqueRowsById(await readPartition(''));
  // La connexion lit les mêmes lignes, mais les traces de connexion (plus de
  // la moitié des lignes CIS05) et les autres données partent simultanément.
  // Un échec dans l'une des deux lectures bloque toujours l'ouverture.
  const parts=await Promise.all([readPartition('&type=eq.login'),readPartition('&type=neq.login')]);
  return _rcUniqueRowsById(parts[0].concat(parts[1])).sort(function(a,b){
    return a.id<b.id?-1:a.id>b.id?1:0;
  });
}

function _rcCanMergeCachedDispo(station,wk,login){
  if(!(station&&station._planningRead&&station._planningRead.restricted===true))return true;
  return !!(CU&&login===CU.l)||astrWeekIsPublishedFromData(wk,station.disposValidated,station.piquetsValidated,station.piquets);
}

function _rcRenderViewsAfterPull(deferViewsUntilLogin){
  if(deferViewsUntilLogin)return;
  try{rI();}catch(e){}try{rPilp();}catch(e){}try{rAccueil();}catch(e){}try{rHist();}catch(e){}try{rAstrDispo();}catch(e){}try{rAstrEquipes();}catch(e){}
  const isTyping = document.getElementById('admin-add') && document.getElementById('admin-add').style.display!=='none'
    && (document.getElementById('nu-prenom')?.value || document.getElementById('nu-nom')?.value || document.getElementById('nu-mdp')?.value);
  if(!isTyping){ try{rAdm();}catch(e){} }
}

// ── PULL : lit tous les enregistrements et reconstruit l'état ──
async function _rcPull(silent,deferViewsUntilLogin,skipPendingPush){
  if(PERSONNEL_ONLINE_GATE&&!_agaiAuthAccessToken())return false;
  if(_rcSaving||_rcPulling) return !PERSONNEL_ONLINE_GATE;
  // Traiter d'abord la file locale, puis poursuivre la réception. L'overlay
  // protège les modifications locales : une action bloquée ne doit plus cacher
  // les nouvelles interventions reçues par la caserne.
  if(_rcHasActivePending()&&!skipPendingPush){
    if(!_rcInitialReconciliationDone)await _rcRecoverPendingQueue();
    await _rcPush(false);
  }
  _rcPulling=true;
  let requestedScope=null;
  try {
    _rcRequestPersistentStorage();
    // Restaurer la file complète avant la réception. Un envoi bloqué ne doit
    // jamais empêcher l'iPhone de recevoir les nouvelles interventions.
    let durableRows=await _rcOutboxGetRows();
    durableRows=await _rcDiscardForeignSuperAdminDispoRows(durableRows);
    durableRows.forEach(function(row){if(row&&row.id)_rcPendingDirty.add(row.id);});
    _rcPersistPendingDirty();
    if(!silent) _jbSetStatus('loading');
    requestedScope=_rcPullScopeFilter();
    if(deferViewsUntilLogin)_agaiLoginTimingFetchBegin();
    const rows = await _rcFetchAllActiveRows(requestedScope,!!deferViewsUntilLogin);
    if(deferViewsUntilLogin)_agaiLoginTimingFetchEnd();
    if(requestedScope!==_rcPullScopeFilter()){
      _rcRequestRealtimePull(250);
      return true;
    }
    // Une interruption après un envoi peut laisser des centaines de lignes
    // pourtant déjà présentes sur le serveur. Les confirmer avant l'overlay
    // empêche une file fantôme de 500+ actions de bloquer l'application.
    durableRows=await _rcReconcileOutboxWithRemote(rows,durableRows);
    _rcInitialReconciliationDone=true;
    // Un pull peut avoir commencé juste avant une clôture. Les lignes locales
    // marquées en attente d'envoi restent prioritaires sur ce résultat distant.
    _rcOverlayPendingLocalRows(rows,durableRows);
    // Reconstruire l'objet complet
    const data = { CASERNE_DATA:{} };
    const byCaserne = {};
    const loginSessionRows=[];
    const dispoRequestRows=[];
    rows.forEach(function(r){
      if(r.type==='login'){
        if(!r.deleted&&r.data&&r.data.id)loginSessionRows.push(r.data);
        return;
      }
      if(r.type==='dispoRequest'){
        if(!r.deleted&&r.data&&r.data.id)dispoRequestRows.push(r);
        return;
      }
      if(r.caserne==='_GLOBAL'){
        if(r.type==='global' && !r.deleted){
          const g=r.data||{};
          Object.assign(data, {v:g.v, CASERNES:g.CASERNES, GLOBAL_ACCOUNTS:g.GLOBAL_ACCOUNTS, NAT:g.NAT, ACT_TYPES:g.ACT_TYPES, REPORT_TYPES:g.REPORT_TYPES, COM:g.COM, ENGIN_TYPES:g.ENGIN_TYPES,
            APL_COUNTER:g.APL_COUNTER, INT_GLOBAL_COUNTER:g.INT_GLOBAL_COUNTER, INT_CAS_COUNTER:g.INT_CAS_COUNTER,
            PILP_COUNTER:g.PILP_COUNTER, DISPOS_UNLOCKED:g.DISPOS_UNLOCKED, DISPO_REQUESTS:g.DISPO_REQUESTS, LOGIN_HISTORY:g.LOGIN_HISTORY,
            LOGIN_HISTORY_DELETED:g.LOGIN_HISTORY_DELETED});
          // Si une modification locale récente est en cours (ex. changement de mot de
          // passe superadmin), on conserve la version locale de GLOBAL_ACCOUNTS pour
          // ne pas l'écraser avec la version distante avant que le push soit confirmé.
          if(typeof _jbEditLock!=='undefined' && (Date.now()-_jbEditLock < 15000) && typeof GLOBAL_ACCOUNTS!=='undefined' && GLOBAL_ACCOUNTS.length){
            data.GLOBAL_ACCOUNTS=GLOBAL_ACCOUNTS.map(a=>({...a}));
          }
          // Fusion de l'historique de connexion : on combine remote et local par id
          // de session, en gardant l'entrée la plus complète (déconnexion renseignée
          // l'emporte). Évite qu'une connexion d'un autre poste efface une déconnexion.
          data.LOGIN_HISTORY_DELETED=Object.assign({},g.LOGIN_HISTORY_DELETED||{},typeof LOGIN_HISTORY_DELETED!=='undefined'?LOGIN_HISTORY_DELETED:{});
          data.LOGIN_HISTORY=_mergeLoginHistory(typeof LOGIN_HISTORY!=='undefined'?LOGIN_HISTORY:[], g.LOGIN_HISTORY||[],data.LOGIN_HISTORY_DELETED);
          // Clés globales rangées dans CASERNE_DATA (réglages superadmin partagés)
          if(!data.CASERNE_DATA)data.CASERNE_DATA={};
          if(g._cabbalrActif!==undefined)data.CASERNE_DATA._cabbalrActif=g._cabbalrActif;
          if(g._initCabbalr!==undefined)data.CASERNE_DATA._initCabbalr=g._initCabbalr;
          if(g._global!==undefined)data.CASERNE_DATA._global=g._global;
        }
        return;
      }
      if(!byCaserne[r.caserne]) byCaserne[r.caserne]=[];
      byCaserne[r.caserne].push(r);
    });
    // La ligne globale historique reste lisible, mais les lignes individuelles
    // font foi et ne s'écrasent pas entre collègues. L'overlay local appliqué
    // plus haut protège une réponse encore en attente d'envoi.
    data.DISPO_REQUESTS=Object.assign({},data.DISPO_REQUESTS||{});
    dispoRequestRows.forEach(function(row){
      const request=row.data,wk=request.wk;
      if(!wk)return;
      const items=Array.isArray(data.DISPO_REQUESTS[wk])?data.DISPO_REQUESTS[wk].slice():[];
      const index=items.findIndex(function(item){return item&&item.id===request.id;});
      if(index>=0)items[index]=request;else items.push(request);
      data.DISPO_REQUESTS[wk]=items;
    });
    data.LOGIN_HISTORY_DELETED=Object.assign({},data.LOGIN_HISTORY_DELETED||{},typeof LOGIN_HISTORY_DELETED!=='undefined'?LOGIN_HISTORY_DELETED:{});
    const mergedLoginHistory=_mergeLoginHistory(
      _mergeLoginHistory(typeof LOGIN_HISTORY!=='undefined'?LOGIN_HISTORY:[],data.LOGIN_HISTORY||[],data.LOGIN_HISTORY_DELETED,true),
      loginSessionRows,
      data.LOGIN_HISTORY_DELETED,
      true
    );
    const loginRetention=loginHistoryRetentionPartition(mergedLoginHistory);
    data.LOGIN_HISTORY=loginRetention.kept;
    if(loginRetention.removed.length&&GLOBAL_ROLE==='superadmin'&&!PERSONNEL_ONLINE_GATE){
      const deletedAt=new Date().toISOString(),deleteGroups={};
      loginRetention.removed.forEach(function(entry){
        data.LOGIN_HISTORY_DELETED[entry.id]=deletedAt;
        const caserneId=entry.caserneId||'_GLOBAL';
        (deleteGroups[caserneId]||(deleteGroups[caserneId]=[])).push(entry.id);
      });
      Object.keys(deleteGroups).forEach(function(caserneId){_rcMarkDeleted(caserneId,'login',deleteGroups[caserneId]);});
    }
    Object.keys(byCaserne).forEach(function(cid){
      const stationRows=byCaserne[cid];
      const configRow=stationRows.find(function(row){return row.type==='config'&&!row.deleted;});
      const remoteEngins=configRow&&configRow.data&&configRow.data.astrConfig&&configRow.data.astrConfig.engins;
      data.CASERNE_DATA[cid] = _rcAssembleCaserne(stationRows,cid);
      // Réparer durablement uniquement la caserne active : les véhicules
      // retrouvés dans son historique sont renvoyés dans sa configuration.
      if(cid===CURRENT_CASERNE_ID&&_rcCanWriteStationConfig()
        &&(!Array.isArray(remoteEngins)||!remoteEngins.filter(Boolean).length)&&data.CASERNE_DATA[cid].astrConfig.engins.length){
        _rcPendingDirty.add(_rcId(cid,'config','main'));_rcDirtyGeneration++;
      }
    });
    // Protéger les modifications locales en cours et récupérer les anciennes
    // heures locales si elles étaient absentes de l'ancien format "records".
    const activeCid = CURRENT_CASERNE_ID;
    // Une demande créée avant cette version pouvait n'exister que dans le
    // navigateur. La conserver uniquement si elle appartient au compte actif
    // (ou si ce compte y a répondu) et si aucune ligne serveur ne la couvre.
    if(activeCid&&CU&&CU.l){
      Object.keys(DISPO_REQUESTS||{}).forEach(function(wk){
        (Array.isArray(DISPO_REQUESTS[wk])?DISPO_REQUESTS[wk]:[]).forEach(function(local){
          if(!local||!local.id||!(local.login===CU.l||local.reponduPar===CU.l)
            ||(local.caserneId&&local.caserneId!==activeCid))return;
          const existing=data.DISPO_REQUESTS[wk]||[];
          if(existing.some(function(request){return request&&request.id===local.id;}))return;
          const copy=Object.assign({},local,{wk:wk,caserneId:activeCid});
          data.DISPO_REQUESTS[wk]=existing.concat([copy]);
          _rcPendingDirty.add(_rcId(activeCid,'dispoRequest',copy.id));
          _rcDirtyGeneration++;
        });
      });
      _rcPersistPendingDirty();
    }
    if(activeCid&&CASERNE_DATA[activeCid]&&data.CASERNE_DATA[activeCid]){
      [['ivs','iv'],['pilpIvs','pilp']].forEach(function(pair){
        const localList=CASERNE_DATA[activeCid][pair[0]]||[],remoteList=data.CASERNE_DATA[activeCid][pair[0]]||[];
        const localById={};localList.forEach(function(iv){if(iv&&iv.id)localById[iv.id]=iv;});
        remoteList.forEach(function(remote,index){
          const local=remote&&localById[remote.id];if(!local)return;
          const resolved=_rcMergeOperationalInterventionVersions(local,remote);
          remoteList[index]=resolved.value;
          if(resolved.keptCurrentStatus){_rcPendingDirty.add(_rcId(activeCid,pair[1],remote.id));_rcDirtyGeneration++;}
        });
      });
      const localDispos=CASERNE_DATA[activeCid].dispos||{},remoteDispos=data.CASERNE_DATA[activeCid].dispos||{};
      Object.keys(localDispos).forEach(function(wk){
        if(!remoteDispos[wk])remoteDispos[wk]={};
        Object.keys(localDispos[wk]||{}).forEach(function(login){
          // Une ancienne copie de lecture ne doit ni réapparaître ni être
          // réenvoyée comme une saisie. Les lignes en attente restent dans
          // leur file durable, sans suppression ni arbitrage automatique.
          if(!_rcCanMergeCachedDispo(data.CASERNE_DATA[activeCid],wk,login))return;
          const localRow={wk:wk,login:login,slots:localDispos[wk][login]||{}};
          const remoteRow={wk:wk,login:login,slots:remoteDispos[wk][login]||{}};
          const resolved=_rcMergeDispoRows(localRow,remoteRow);
          remoteDispos[wk][login]=resolved.value.slots;
          if(resolved.keptCurrentData){_rcPendingDirty.add(_rcId(activeCid,'dispo',wk+RC_SEP+login));_rcDirtyGeneration++;}
        });
      });
      data.CASERNE_DATA[activeCid].dispos=remoteDispos;
      const localUsers=CASERNE_DATA[activeCid].users||[],remoteUsers=data.CASERNE_DATA[activeCid].users||[],localUsersByLogin={};
      localUsers.forEach(function(user){if(user&&user.l)localUsersByLogin[user.l]=user;});
      remoteUsers.forEach(function(remote,index){
        const local=remote&&localUsersByLogin[remote.l];if(!local)return;
        const merged=mergePersonnelGradeData(local,remote);remoteUsers[index]=merged;
        if(merged._keptLocalGradeHistory){delete merged._keptLocalGradeHistory;_rcPendingDirty.add(_rcId(activeCid,'user',remote.l));_rcDirtyGeneration++;}
      });
      data.CASERNE_DATA[activeCid].users=remoteUsers;
      _rcPersistPendingDirty();
    }
    if(activeCid && CASERNE_DATA[activeCid]){
      const localTel=JSON.parse(JSON.stringify(CASERNE_DATA[activeCid].astrTelData||{}));
      const remoteTel=(data.CASERNE_DATA[activeCid]&&data.CASERNE_DATA[activeCid].astrTelData)||{};
      if(_rcCanWriteStationConfig()
        &&((Date.now()-_jbEditLock < 15000)||(!Object.keys(remoteTel).length&&Object.keys(localTel).length))){
        if(!data.CASERNE_DATA[activeCid])data.CASERNE_DATA[activeCid]={};
        data.CASERNE_DATA[activeCid].astrTelData=localTel;
        data.CASERNE_DATA[activeCid].astrTelParams=Object.assign({},CASERNE_DATA[activeCid].astrTelParams||{});
        _rcPendingDirty.add(_rcId(activeCid,'config','main'));
      }
    }
    // Le changement de caserne ne doit jamais effacer la copie et la file
    // locale d'une autre caserne qui n'était pas incluse dans ce pull ciblé.
    if(CU&&(CU.appRole==='administrateur_caserne'||CU.appRole==='responsable_formation'))Object.keys(CASERNE_DATA||{}).forEach(function(cid){
      if(!Object.prototype.hasOwnProperty.call(data.CASERNE_DATA,cid))data.CASERNE_DATA[cid]=CASERNE_DATA[cid];
    });
    _applyDataObject(data);
    if(loginRetention.removed.length&&GLOBAL_ROLE==='superadmin'&&!PERSONNEL_ONLINE_GATE){
      window.setTimeout(function(){if(typeof _jbEditLock!=='undefined')_jbEditLock=Date.now();saveData(true);},0);
    }
    _postLoadInit();
    if(activeCid) syncCaserneContext();
    if(typeof personnelRefreshExternalRoster==='function')personnelRefreshExternalRoster();
    if(requestedScope===''&&GLOBAL_ROLE==='superadmin'
      &&document.getElementById('global-view')?.style.display!=='none'
      &&typeof refreshSuperAdminStationRoster==='function')refreshSuperAdminStationRoster();
    _writeLocalCache(data);
    _rcRenderViewsAfterPull(deferViewsUntilLogin);
    if(_rcPendingDirty.size&&!skipPendingPush)_rcScheduleRetry(0);
    _rcLastSyncError='';
    window._agaiSyncHealth.lastPullOkAt=Date.now();
    window._agaiSyncHealth.lastPullError='';
    _jbSetStatus(_rcHasActivePending()?'pending':'ok'); return true;
  } catch(e){
    console.warn('[AGAI][RC] Pull error:', e);
    if(requestedScope===''&&GLOBAL_ROLE==='superadmin'
      &&document.getElementById('global-view')?.style.display!=='none'
      &&typeof superAdminStationRosterLoadFailed==='function')superAdminStationRosterLoadFailed();
    if(_isLocalStorageQuotaError(e)){
      // Une limite propre au téléphone ne doit jamais annuler une réception
      // distante ni afficher Sync KO. Supabase reste la source de vérité.
      window._agaiLocalCacheLimited=true;
      _rcLastSyncError='';
      window._agaiSyncHealth.lastPullOkAt=Date.now();
      window._agaiSyncHealth.lastPullError='Cache hors ligne limité sur cet appareil';
      _jbSetStatus(_rcHasActivePending()?'pending':'ok');
      return true;
    }
    _rcLastSyncError='Réception — '+String(e&&e.message||e||'Erreur inconnue');
    window._agaiSyncHealth.lastPullError=_rcLastSyncError;
    window._agaiSyncHealth.lastErrorAt=Date.now();
    _jbSetStatus('error'); return false;
  } finally {
    _rcPulling=false;
  }
}

// ── Temps réel records ──
function _rcStopRealtime(){
  if(_rcRealtimeReconnectTimer){clearTimeout(_rcRealtimeReconnectTimer);_rcRealtimeReconnectTimer=null;}
  if(_rcRealtimePullTimer){clearTimeout(_rcRealtimePullTimer);_rcRealtimePullTimer=null;}
  _rcRealtimePullPending=false;
  if(_rcRealtime){
    const ws=_rcRealtime;
    ws._agaiManualClose=true;
    _rcRealtime=null;
    try{ws.close();}catch(e){}
  }
  _rcRealtimeReady=false;
}
function _rcRefreshRealtimeScope(){
  if(!USE_RECORDS||!CU)return;
  const scopeKey=_rcSyncScopeCaserne()||'_ALL';
  if(_rcRealtime&&_rcRealtime._agaiScopeKey===scopeKey&&_rcRealtime.readyState<=WebSocket.OPEN)return;
  _rcInitialReconciliationDone=false;
  _rcNeedsRecoveryPull=true;
  _rcStartRealtime();
  _rcRequestRealtimePull(250);
  if(_rcHasActivePending())_rcScheduleRetry(0);
}
function _rcStartRealtime(){
  if(!USE_RECORDS||!CU)return;
  const dataToken=_agaiDataAccessToken();
  if(PERSONNEL_ONLINE_GATE&&!dataToken)return;
  try {
    if(_rcRealtimeReconnectTimer){clearTimeout(_rcRealtimeReconnectTimer);_rcRealtimeReconnectTimer=null;}
    if(_rcRealtime){
      _rcRealtime._agaiManualClose=true;
      try{_rcRealtime.close();}catch(e){}
      _rcRealtime=null;
    }
    _rcRealtimeReady=false;
    const scopedCaserne=_rcSyncScopeCaserne();
    const subscription={event:'*',schema:'public',table:'records'};
    if(scopedCaserne)subscription.filter='caserne=in.(_GLOBAL,'+scopedCaserne+')';
    const wsUrl = SB_URL.replace('https://','wss://') + '/realtime/v1/websocket?apikey=' + SB_KEY + '&vsn=1.0.0';
    const ws = new WebSocket(wsUrl);
    ws._agaiScopeKey=scopedCaserne||'_ALL';
    _rcRealtime = ws;
    ws.onopen = function(){
      const joinRef=String(++_rcRealtimeJoinSequence);
      ws._agaiJoinRef=joinRef;
      ws.send(JSON.stringify({ topic:'realtime:public:records', event:'phx_join',
        payload:{ config:{ postgres_changes:[subscription] }, access_token:dataToken },
        ref:joinRef, join_ref:joinRef }));
      ws._agaiJoinTimer=window.setTimeout(function(){
        if(!_rcRealtimeReady&&ws.readyState===WebSocket.OPEN)try{ws.close();}catch(e){}
      },8000);
      ws._hb=setInterval(function(){
        try{ws.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:'hb-'+Date.now()}));}catch(e){}
      },25000);
    };
    ws.onmessage = function(msg){
      try {
        const m = JSON.parse(msg.data);
        if(m.event==='phx_reply'&&m.ref===ws._agaiJoinRef){
          if(ws._agaiJoinTimer){clearTimeout(ws._agaiJoinTimer);ws._agaiJoinTimer=null;}
          const subscriptions=m.payload&&m.payload.response&&m.payload.response.postgres_changes;
          if(m.payload&&m.payload.status==='ok'&&Array.isArray(subscriptions)&&subscriptions.length){
            ws._agaiSubscriptionIds=subscriptions.map(function(subscription){return subscription.id;});
            _rcRealtimeReady=true;
            _rcRealtimeReconnectDelay=30000;
            // Le chargement initial vient déjà d'être effectué. Une relecture
            // complète n'est utile qu'après une vraie coupure, afin de récupérer
            // les événements éventuellement manqués pendant la déconnexion.
            if(_rcNeedsRecoveryPull){
              _rcNeedsRecoveryPull=false;
              _rcRequestRealtimePull(0);
            }
          }else{
            ws._agaiJoinRejected=true;
            try{ws.close();}catch(e){}
          }
          return;
        }
        if(m.event==='postgres_changes'){
          if(Array.isArray(m.payload&&m.payload.ids)&&Array.isArray(ws._agaiSubscriptionIds)
            &&!m.payload.ids.some(function(id){return ws._agaiSubscriptionIds.includes(id);})){
            return;
          }
          const applied=_rcApplyRealtimeRecord(_rcRealtimeRecordFromMessage(m));
          if(!applied)_rcRequestRealtimePull(0);
        }else if(m.event==='system'&&m.payload&&m.payload.status==='error'){
          try{ws.close();}catch(e){}
        }
      } catch(e){}
    };
    ws.onclose = function(){
      if(ws._hb)clearInterval(ws._hb);
      if(ws._agaiJoinTimer)clearTimeout(ws._agaiJoinTimer);
      if(_rcRealtime===ws){_rcRealtime=null;_rcRealtimeReady=false;}
      if(USE_RECORDS&&!ws._agaiManualClose){
        _rcNeedsRecoveryPull=true;
        if(_rcRealtimeReconnectTimer)clearTimeout(_rcRealtimeReconnectTimer);
        const circuitWait=typeof _agaiServerCircuitWaitMs==='function'?_agaiServerCircuitWaitMs():0;
        const retryWait=Math.max(circuitWait,ws._agaiJoinRejected?60000:_rcRealtimeReconnectDelay);
        _rcRealtimeReconnectDelay=Math.min(5*60*1000,_rcRealtimeReconnectDelay*2);
        _rcRealtimeReconnectTimer=window.setTimeout(_rcStartRealtime,retryWait);
      }
    };
    ws.onerror = function(){ try{ws.close();}catch(e){} };
  } catch(e){
    console.warn('[AGAI][RC] Realtime error:', e); _rcStartPolling();
  }
}

function _rcStopPolling(){
  if(_rcPollTimer){clearInterval(_rcPollTimer);_rcPollTimer=null;}
}
function _rcStartPolling(){
  _rcStopPolling();
  _rcPollTimer = window.setInterval(function(){
    if(!CU)return;
    if(document.visibilityState==='hidden')return;
    _rcRefreshRealtimeScope();
    // Le temps réel est le mécanisme normal. Le polling ne sert que de secours
    // lorsque la connexion WebSocket n'est pas opérationnelle.
    if(_rcRealtimeReady&&Date.now()-_rcLastSafetyPullAt<RC_REALTIME_SAFETY_PULL_MS)return;
    if(_rcSaving) return;
    if(Date.now()-_rcLastPush < 10000) return;
    if(Date.now()-_jbEditLock < 12000) return;
    _rcLastSafetyPullAt=Date.now();
    _rcPull(true);
  }, RC_FALLBACK_POLL_MS);
}

// ── Migration : copie les données actuelles (cache local) vers la table records ──
async function _rcMigrate(){
  if(PERSONNEL_ONLINE_GATE)return;
  if(!confirm('Migrer toutes les données actuelles vers le nouveau système (records) ?\n\nCela COPIE les données, rien n\'est supprimé.\nÀ faire une seule fois avant de basculer USE_RECORDS.')) return;
  _jbSetStatus('saving');
  try {
    const data = _buildDataObject();
    const rows = _rcSplitAll(data);
    const currentUser = 'migration';
    // Envoyer par paquets de 200 lignes pour éviter une requête trop grosse
    let sent = 0;
    for(let i=0;i<rows.length;i+=200){
      const chunk = rows.slice(i,i+200).map(function(r){ return {id:r.id,caserne:r.caserne,type:r.type,data:r.data,deleted:r.deleted,updated_by:currentUser}; });
      const resp = await _agaiFetchWithTimeout(RC_REST, { method:'POST', headers:Object.assign({},_sbHeaders,{'Prefer':'resolution=merge-duplicates,return=minimal'}), body:JSON.stringify(chunk) },45000);
      if(!resp.ok) throw new Error('records POST HTTP '+resp.status);
      sent += chunk.length;
    }
    _jbSetStatus('ok');
    showToast('Migration records réussie ✓ ('+sent+' lignes)','success');
    alert('Migration terminée !\n\n'+sent+' enregistrements copiés vers la table records.\n\nVous pouvez vérifier dans Supabase, puis basculer USE_RECORDS sur true.');
  } catch(e){
    console.warn('[AGAI][RC] Migration error:', e); _jbSetStatus('error');
    showToast('Erreur migration records','error');
    alert('Erreur lors de la migration records :\n'+e.message);
  }
}


function saveAndRefresh(){saveData();}
function _odSyncAfterSave(){if(typeof odScheduleSync==='function')odScheduleSync();}

// === REPRISE LOCALE DE CONFIGURATION ===
// Reprise exclusivement locale : aucune écriture réseau ni restauration de piquets.
const RC_CONFIG_RECOVERY_DB='agai-config-recovery-v1';
const RC_CONFIG_RECOVERY_STORE='snapshots';
function _rcConfigRecoveryIdentity(){
  if(!CU||!PERSONNEL_ONLINE_GATE||!_agaiAuthAccessToken()||!_rcQueueReady||_rcQueueSelecting)
    throw new Error('Connexion authentifiée requise');
  const owner=encodeURIComponent(String(CU.caserneId||'')+'__'+String(CU.l||'').trim().toLowerCase());
  if(!CURRENT_CASERNE_ID||!CU.caserneId||owner!==_rcQueueOwner)
    throw new Error('Le titulaire de la file a changé');
  return {owner:owner,station:CURRENT_CASERNE_ID};
}
function _rcConfigRecoveryLocalRow(id){
  return _rcSplitAll(_buildDataObject()).find(function(row){return row.id===id;});
}
function _rcConfigRecoveryAssert(stage){
  const identity=_rcConfigRecoveryIdentity();
  if(!stage||identity.owner!==stage.owner||identity.station!==stage.station
    ||stage.id!==_rcId(identity.station,'config','main')||!_rcPendingIdInScope(stage.id)
    ||!_rcPendingDirty.has(stage.id)||!_rcConfigRecoveryHeld(stage.id))
    throw new Error('La configuration en attente a changé');
  if(Date.now()-stage.createdAt>5*60*1000||Date.now()<stage.createdAt)
    throw new Error('La comparaison a expiré ; recommencez');
  const local=_rcConfigRecoveryLocalRow(stage.id);
  if(!local||_rcSyncSignature(local)!==stage.memorySignature)
    throw new Error('Une nouvelle saisie locale existe ; elle est conservée');
  return local;
}
function _rcConfigRecoveryValidateRemote(remote,id,station){
  if(!remote||remote.id!==id||remote.caserne!==station||remote.type!=='config'
    ||remote.deleted||!remote.data||typeof remote.data!=='object'||Array.isArray(remote.data)
    ||!remote.data.piquets||typeof remote.data.piquets!=='object'||Array.isArray(remote.data.piquets))
    throw new Error('Configuration serveur absente ou incomplète');
}
async function _rcPrepareStationConfigRecovery(){
  if(_rcSaving||_rcPulling)throw new Error('Synchronisation en cours ; réessayez ensuite');
  const identity=_rcConfigRecoveryIdentity(),id=_rcId(identity.station,'config','main');
  if(!_rcPendingDirty.has(id)||!_rcConfigRecoveryHeld(id))
    throw new Error('Aucune configuration refusée pour cette caserne');
  const durable=(await _rcOutboxGetRows()).find(function(row){return row.id===id;})||null;
  const memory=_rcConfigRecoveryLocalRow(id);
  if(!memory||memory.deleted)throw new Error('Copie locale indisponible ; aucune reprise effectuée');
  const stage={id:id,owner:identity.owner,station:identity.station,createdAt:Date.now(),
    memory:JSON.parse(JSON.stringify(memory)),memorySignature:_rcSyncSignature(memory),
    durable:durable&&JSON.parse(JSON.stringify(durable)),durableSignature:durable?_rcSyncSignature(durable):null};
  _rcConfigRecoveryAssert(stage);
  const remote=(await _rcFetchRemoteRowsForPending([{id:id}])).find(function(row){return row.id===id;});
  _rcConfigRecoveryValidateRemote(remote,id,stage.station);
  _rcConfigRecoveryAssert(stage);
  stage.remote=JSON.parse(JSON.stringify(remote));stage.remoteSignature=_rcSyncSignature(remote);
  return stage;
}
function _rcConfigRecoveryOpenDb(){
  return new Promise(function(resolve,reject){
    if(!window.indexedDB){reject(new Error('Sauvegarde locale indisponible'));return;}
    const request=indexedDB.open(RC_CONFIG_RECOVERY_DB,1);
    request.onupgradeneeded=function(){
      const db=request.result;
      if(!db.objectStoreNames.contains(RC_CONFIG_RECOVERY_STORE))db.createObjectStore(RC_CONFIG_RECOVERY_STORE,{keyPath:'id'});
    };
    request.onsuccess=function(){resolve(request.result);};
    request.onerror=function(){reject(request.error||new Error('Sauvegarde locale inaccessible'));};
  });
}
async function _rcReadConfigRecoveryBackup(id){
  const identity=_rcConfigRecoveryIdentity(),db=await _rcConfigRecoveryOpenDb();
  try{
    const result=await new Promise(function(resolve,reject){
      const request=db.transaction(RC_CONFIG_RECOVERY_STORE,'readonly').objectStore(RC_CONFIG_RECOVERY_STORE).get(id);
      request.onsuccess=function(){resolve(request.result);};request.onerror=function(){reject(request.error);};
    });
    if(!result||result.owner!==identity.owner||_rcConfigRecoveryIdentity().owner!==identity.owner)
      throw new Error('Sauvegarde du titulaire introuvable');
    return result;
  }finally{db.close();}
}
async function _rcSaveConfigRecoveryBackup(stage){
  _rcConfigRecoveryAssert(stage);
  const backup={format:'AGAI_CONFIG_RECOVERY',version:1,
    id:'config-'+crypto.randomUUID(),owner:stage.owner,station:stage.station,createdAt:Date.now(),
    appVersion:APP_VERSION,memory:stage.memory,durable:stage.durable,
    pendingSince:_rcPendingSince[stage.id]||null,deferred:_rcDeferredDirty[stage.id],
    serverAtReview:stage.remote};
  const db=await _rcConfigRecoveryOpenDb();
  try{
    await new Promise(function(resolve,reject){
      const tx=db.transaction(RC_CONFIG_RECOVERY_STORE,'readwrite');
      tx.oncomplete=function(){resolve();};
      tx.onerror=tx.onabort=function(){reject(tx.error||new Error('Sauvegarde non confirmée'));};
      tx.objectStore(RC_CONFIG_RECOVERY_STORE).add(JSON.parse(JSON.stringify(backup)));
    });
  }finally{db.close();}
  const verified=await _rcReadConfigRecoveryBackup(backup.id);
  if(JSON.stringify(_rcCanonicalSyncValue(verified))!==JSON.stringify(_rcCanonicalSyncValue(backup)))
    throw new Error('La relecture de sauvegarde ne correspond pas');
  return backup.id;
}
// La vérification et le retrait portent sur la même transaction IndexedDB.
// Un nouvel instantané du même identifiant interdit l'acquittement ancien.
async function _rcAcknowledgeConfigRecovery(stage,adopt){
  const db=await _rcOpenOutboxDb();if(!db)throw new Error('File locale inaccessible');
  return new Promise(function(resolve,reject){
    let refused=null;
    const tx=db.transaction(RC_OUTBOX_STORE,'readwrite'),store=tx.objectStore(RC_OUTBOX_STORE);
    tx.onerror=tx.onabort=function(){reject(refused||tx.error||new Error('File locale inchangée : reprise interrompue'));};
    const request=store.get(stage.id);
    request.onsuccess=function(){
      try{
        _rcConfigRecoveryAssert(stage);
        const row=request.result&&request.result.row;
        if((row?_rcSyncSignature(row):null)!==stage.durableSignature)
          throw new Error('Une nouvelle action durable existe ; elle est conservée');
        store.delete(stage.id);
      }catch(error){refused=error;tx.abort();}
    };
    tx.oncomplete=function(){
      try{_rcConfigRecoveryAssert(stage);adopt();resolve();}
      catch(error){reject(error);}
    };
  });
}
async function _rcApplyStationConfigRecovery(stage){
  if(_rcSaving||_rcPulling)throw new Error('Synchronisation en cours ; aucune reprise effectuée');
  _rcConfigRecoveryAssert(stage);
  _rcSaving=true;
  if(_rcOutboxSnapshotTimer){clearTimeout(_rcOutboxSnapshotTimer);_rcOutboxSnapshotTimer=null;}
  try{
    const backupId=await _rcSaveConfigRecoveryBackup(stage);
    _rcConfigRecoveryAssert(stage);
    const remote=(await _rcFetchRemoteRowsForPending([{id:stage.id}])).find(function(row){return row.id===stage.id;});
    _rcConfigRecoveryValidateRemote(remote,stage.id,stage.station);
    _rcConfigRecoveryAssert(stage);
    if(_rcSyncSignature(remote)!==stage.remoteSignature)
      throw new Error('La configuration serveur a changé ; recommencez la comparaison');
    const projection=_rcAssembleCaserne([remote],stage.station);
    const keys=Object.keys(_rcSplitCaserne(stage.station,{}).find(function(row){return row.type==='config';}).data);
    await _rcAcknowledgeConfigRecovery(stage,function(){
      // Reprendre uniquement les champs de configuration. Les tableaux de
      // disponibilités, personnels, interventions et les autres casernes restent en place.
      const current=CASERNE_DATA[stage.station];
      keys.forEach(function(key){current[key]=projection[key]===undefined?undefined:JSON.parse(JSON.stringify(projection[key]));});
      syncCaserneContext();
      _rcPendingDirty.delete(stage.id);delete _rcDeferredDirty[stage.id];
      if(typeof _rcTeamPiquetPending!=='undefined'){
        delete _rcTeamPiquetPending[_rcTeamPiquetPendingKey(stage.station)];_rcTeamPiquetPersist(_rcTeamPiquetPendingKey(stage.station));
      }
      _rcPersistDeferredDirty();_rcPersistPendingDirty();
      _writeLocalCache(_buildDataObject());
    });
    _rcLastSyncError='';
    _jbSetStatus(_rcPendingCountInScope()?'pending':'ok');
    return {backupId:backupId,pending:_rcPendingCountInScope()};
  }catch(error){
    // Une édition apparue pendant la transaction ne doit jamais disparaître,
    // même si le retrait ancien vient de finir. Sa copie fraîche reste en file.
    if(_rcPendingDirty.has(stage.id)){
      const current=_rcConfigRecoveryLocalRow(stage.id);
      if(current&&_rcSyncSignature(current)!==stage.memorySignature){
        if(!await _rcOutboxPutRows([current]))
          showToast('Nouvelle saisie conservée en mémoire ; stockage local à vérifier avant de fermer AGAI.','error',10000);
      }
    }
    throw error;
  }finally{_rcSaving=false;}
}
async function _rcResumeReviewedPiquets(stage){
  if(_rcSaving||_rcPulling)throw new Error('Synchronisation en cours ; réessayez ensuite');
  _rcConfigRecoveryAssert(stage);
  const pending=_rcTeamPiquetPlan(stage.memory);
  if(!_rcCanWriteTeamPiquetConfig()||!pending)throw new Error('Reprise ciblée indisponible pour cette saisie');
  const weeks=Object.keys(pending.weeks),signature=JSON.stringify(pending);
  if(weeks.some(function(week){return !Array.isArray(stage.memory.data.piquets[week])
    ||stage.remote.data.piquetsValidated&&stage.remote.data.piquetsValidated[week]===true;}))
    throw new Error('Une semaine a été validée ; sa feuille officielle reste protégée');
  _rcSaving=true;
  try{
    const backupId=await _rcSaveConfigRecoveryBackup(stage);
    _rcConfigRecoveryAssert(stage);
    const remote=(await _rcFetchRemoteRowsForPending([{id:stage.id}])).find(function(row){return row.id===stage.id;});
    _rcConfigRecoveryValidateRemote(remote,stage.id,stage.station);_rcConfigRecoveryAssert(stage);
    if(_rcSyncSignature(remote)!==stage.remoteSignature||JSON.stringify(pending)!==signature)
      throw new Error('La feuille a changé ; recommencez la comparaison');
    weeks.forEach(function(week){
      pending.weeks[week]={expected:remote.data.piquets[week]===undefined?null:JSON.parse(JSON.stringify(remote.data.piquets[week]))};
    });
    _rcTeamPiquetPersist(_rcTeamPiquetPendingKey(stage.station));
    if(!await _rcTeamPiquetSaveAttempt(stage.memory))throw new Error('Sauvegarde de la reprise non confirmée');
    _rcConfigRecoveryAssert(stage);
    _rcClearDeferred([stage.id],true);_rcLastSyncError='';_jbSetStatus('pending');
    return {backupId:backupId,weeks:weeks.length};
  }finally{_rcSaving=false;}
}
function _rcShowPiquetReview(modal,stage,state,apply,close){
  const pending=typeof _rcTeamPiquetPlan==='function'?_rcTeamPiquetPlan(stage.memory):null;
  if(!pending||!_rcCanWriteTeamPiquetConfig())return;
  const weeks=Object.keys(pending.weeks).sort();
  if(weeks.some(function(week){return stage.remote.data.piquetsValidated&&stage.remote.data.piquetsValidated[week]===true;})){
    state.textContent='Une semaine a été validée sur un autre appareil. Vos saisies restent sauvegardées ; la feuille officielle est protégée.';return;
  }
  const panel=document.createElement('div');panel.style.cssText='max-height:45vh;overflow:auto;margin:10px 0;';
  function person(login){
    const user=typeof USERS!=='undefined'&&USERS.find(function(u){return u.l===login;});
    return user&&typeof fullName==='function'?fullName(user):String(login||'à compléter');
  }
  function listing(piquets){return (piquets||[]).map(function(p){
    return String(p.jour||'')+' '+String(p.debut||'')+'–'+String(p.fin||'')+' · '+String(p.engin||'')
      +' · CA : '+person(p.chefAgres)+' · Conducteur : '+person(p.conducteur)
      +(p.membres&&p.membres.length?' · Équipage : '+p.membres.map(function(m){return person(m.login)+' '+String(m.role||'')+' '+String(m.hDebut||p.debut||'')+'–'+String(m.hFin||p.fin||'');}).join(', '):'')
      +(p.note?' · '+p.note:'');
  }).join('\n')||'Aucun créneau';}
  weeks.forEach(function(week){
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='Semaine du '+week.slice(6,8)+'/'+week.slice(4,6)+'/'+week.slice(0,4)+' — comparer les deux feuilles';
    details.appendChild(summary);
    for(const side of [['Mes piquets sur cet appareil',stage.memory],['Feuille actuelle du serveur',stage.remote]]){
      const title=document.createElement('strong'),text=document.createElement('pre');
      title.textContent=side[0];text.style.cssText='white-space:pre-wrap;font:inherit;font-size:12px;';text.textContent=listing(side[1].data.piquets[week]);
      details.appendChild(title);details.appendChild(text);
    }
    panel.appendChild(details);
  });
  const button=document.createElement('button');button.className='btn pr';button.textContent='Conserver et envoyer mes piquets';
  panel.appendChild(button);apply.parentNode.insertBefore(panel,apply.parentNode.firstChild);
  state.textContent='Un autre appareil a modifié la feuille. Comparez les deux versions ci-dessous. AGAI conserve vos saisies et sauvegarde les deux feuilles avant votre choix.';
  modal.querySelector('#agai-config-recovery-title').textContent='Comparer les piquets à synchroniser';
  modal.querySelector('#agai-config-recovery-help').textContent='« Conserver et envoyer mes piquets » concerne uniquement les semaines comparées. Les autres semaines et les validations restent protégées. « Garder la feuille du serveur » reprend sa copie après sauvegarde de vos saisies.';
  apply.textContent='Garder la feuille du serveur';
  button.onclick=function(){confirmModal('Envoyer mes piquets pour '+weeks.length+' semaine(s) après comparaison ? Les autres semaines et les validations restent protégées. Les deux versions seront sauvegardées sur cet appareil.',async function(){
    button.disabled=true;apply.disabled=true;close.disabled=true;
    try{
      await _rcResumeReviewedPiquets(stage);modal.remove();
      showToast('Les deux feuilles sont sauvegardées. Envoi de vos piquets en cours.','info');_rcScheduleRetry(0);
    }catch(error){state.textContent=error.message+'. Vos piquets sont conservés. Fermez puis rouvrez la comparaison.';}
    finally{close.disabled=false;}
  });};
}
async function agaiOpenStationConfigRecovery(){
  let modal=document.getElementById('agai-config-recovery');
  if(modal)return;
  modal=document.createElement('div');modal.id='agai-config-recovery';
  modal.style.cssText='position:fixed;inset:0;z-index:11000;background:rgba(15,23,42,.65);padding:12px;overflow:auto;';
  modal.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="agai-config-recovery-title" style="max-width:640px;margin:5vh auto;background:white;border-radius:12px;padding:18px;">'
    +'<h3 id="agai-config-recovery-title">Reprendre la configuration du serveur</h3>'
    +'<p id="agai-config-recovery-state">Comparaison en cours…</p><p id="agai-config-recovery-diff" style="overflow-wrap:anywhere;"></p>'
    +'<p id="agai-config-recovery-help">L’ancienne configuration sera sauvegardée et vérifiée sur cet appareil avant la reprise. Les piquets du serveur ne seront pas modifiés. Les autres saisies locales restent conservées.</p>'
    +'<div style="display:flex;flex-wrap:wrap;gap:8px;"><button class="btn pr" id="agai-config-recovery-apply" disabled>Sauvegarder puis reprendre le serveur</button>'
    +'<button class="btn" id="agai-config-recovery-history">Sauvegardes locales</button>'
    +'<button class="btn" id="agai-config-recovery-close">Fermer</button></div></section>';
  document.body.appendChild(modal);
  const state=modal.querySelector('#agai-config-recovery-state'),diff=modal.querySelector('#agai-config-recovery-diff');
  const apply=modal.querySelector('#agai-config-recovery-apply'),close=modal.querySelector('#agai-config-recovery-close');
  modal.querySelector('#agai-config-recovery-history').addEventListener('click',agaiOpenConfigRecoveryBackups);
  close.addEventListener('click',function(){modal.remove();});close.focus();
  try{
    const stage=await _rcPrepareStationConfigRecovery();
    const labels={piquets:'Piquets',planningRotations:'Rotation des équipes',piquetsValidated:'Validations des piquets',disposValidated:'Validations des disponibilités',astrConfig:'Paramètres d’astreinte',astrTelData:'Astreinte téléphonique',astrTelParams:'Paramètres téléphoniques'};
    const keys=Array.from(new Set(Object.keys(stage.memory.data).concat(Object.keys(stage.remote.data))));
    const changed=keys.filter(function(key){return JSON.stringify(_rcCanonicalSyncValue(stage.memory.data[key]))!==JSON.stringify(_rcCanonicalSyncValue(stage.remote.data[key]));});
    state.textContent='Configuration locale différente de celle du serveur. Vérifiez les rubriques concernées avant de choisir la copie serveur.';
    diff.textContent='Rubriques différentes : '+(changed.map(function(key){return labels[key]||key;}).join(', ')||'aucune');
    _rcShowPiquetReview(modal,stage,state,apply,close);
    apply.disabled=false;
    apply.addEventListener('click',async function(){
      apply.disabled=true;close.disabled=true;state.textContent='Sauvegarde et vérification en cours…';
      try{
        const result=await _rcApplyStationConfigRecovery(stage);
        state.textContent='Configuration serveur reçue sur cet appareil. Ancienne configuration sauvegardée : '+result.backupId+'. '+(result.pending?'D’autres actions locales restent à synchroniser.':'Aucune action en attente.');
        apply.textContent='Télécharger la configuration sauvegardée';
        apply.onclick=async function(){
          try{
            const backup=await _rcReadConfigRecoveryBackup(result.backupId);
            const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
            const link=document.createElement('a');link.href=url;link.download=result.backupId+'.json';link.click();
            window.setTimeout(function(){URL.revokeObjectURL(url);},1000);
          }catch(error){state.textContent='Export indisponible : '+error.message;}
        };
        apply.disabled=false;
      }catch(error){state.textContent='Reprise interrompue : '+error.message+'. Fermez puis rouvrez la comparaison pour réessayer.';}
      finally{close.disabled=false;}
    },{once:true});
  }catch(error){state.textContent='Comparaison indisponible : '+error.message+'. Aucune donnée remplacée.';}
}

async function _rcListConfigRecoveryBackups(){
  const identity=_rcConfigRecoveryIdentity(),db=await _rcConfigRecoveryOpenDb();
  try{
    const records=await new Promise(function(resolve,reject){
      const request=db.transaction(RC_CONFIG_RECOVERY_STORE,'readonly').objectStore(RC_CONFIG_RECOVERY_STORE).getAll();
      request.onsuccess=function(){resolve(request.result||[]);};request.onerror=function(){reject(request.error);};
    });
    if(_rcConfigRecoveryIdentity().owner!==identity.owner)throw new Error('Le titulaire a changé');
    return records.filter(function(record){return record.owner===identity.owner;}).sort(function(a,b){return b.createdAt-a.createdAt;});
  }finally{db.close();}
}
async function agaiOpenConfigRecoveryBackups(){
  if(document.getElementById('agai-config-recovery-backups'))return;
  const modal=document.createElement('div');modal.id='agai-config-recovery-backups';
  modal.style.cssText='position:fixed;inset:0;z-index:11010;background:rgba(15,23,42,.65);padding:12px;overflow:auto;';
  modal.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="agai-config-backup-title" style="max-width:640px;margin:5vh auto;background:white;border-radius:12px;padding:18px;">'
    +'<h3 id="agai-config-backup-title">Configurations sauvegardées sur cet appareil</h3>'
    +'<p>Ces copies appartiennent au compte connecté. Leur téléchargement ne restaure aucune donnée sur le serveur.</p>'
    +'<div id="agai-config-backup-list">Chargement…</div><button class="btn" id="agai-config-backup-close">Fermer</button></section>';
  document.body.appendChild(modal);
  const close=modal.querySelector('#agai-config-backup-close'),list=modal.querySelector('#agai-config-backup-list');
  close.addEventListener('click',function(){modal.remove();});close.focus();
  try{
    const records=await _rcListConfigRecoveryBackups();list.textContent=records.length?'':'Aucune configuration sauvegardée pour ce compte.';
    records.forEach(function(record){
      const button=document.createElement('button');button.className='btn sm';button.style.cssText='display:block;margin:8px 0;max-width:100%;overflow-wrap:anywhere;white-space:normal;';
      button.textContent='Télécharger · '+record.station+' · '+new Date(record.createdAt).toLocaleString('fr-FR');
      button.addEventListener('click',async function(){
        try{
          const backup=await _rcReadConfigRecoveryBackup(record.id);
          const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
          const link=document.createElement('a');link.href=url;link.download=record.id+'.json';link.click();
          window.setTimeout(function(){URL.revokeObjectURL(url);},1000);
        }catch(error){list.textContent='Export indisponible : '+error.message;}
      });list.appendChild(button);
    });
  }catch(error){list.textContent='Sauvegardes indisponibles : '+error.message;}
}
// === FIN REPRISE LOCALE DE CONFIGURATION ===

