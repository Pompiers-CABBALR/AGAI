// Code personnel : aucune valeur ni empreinte n'est conservée dans le navigateur.
// La fonction serveur vérifie la session Auth et limite les tentatives.
async function agaiPinCall(mode, fields){
  const token=_agaiAuthAccessToken();
  if(!token)throw new Error('Connexion vérifiée nécessaire.');
  const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{
    method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(Object.assign({mode:mode},fields||{}))
  },10000);
  const result=await response.json().catch(function(){return{};});
  if(!response.ok)throw new Error(result.error||'Service indisponible.');
  return result;
}
function agaiPinError(error){
  const code=String(error&&error.message||error);
  return ({invalid:'Code incorrect.',locked:'Trop d’essais. Réessayez dans 15 minutes.',
    setup_required:'Créez d’abord votre code personnel.',pin_policy:'Choisissez six chiffres non évidents.',
    current_password_invalid:'Mot de passe actuel incorrect.',profile_pin_required:'Code personnel requis.',
    pin_configuration_missing:'Service de code non configuré. Contactez un administrateur.',
    pin_service_unavailable:'Vérification indisponible. Aucun droit n’a été activé.',
    verification_required:'Vérifiez votre ancien code avant de le remplacer.',
    forbidden:'Cette action n’est pas autorisée.'})[code]||code;
}
let _agaiPinEnrollmentPromise=null,_agaiPinEnrollmentLogin='';
function agaiPinRequireEnrollment(){
  if(!CU||!PERSONNEL_ONLINE_GATE)return Promise.resolve(false);
  const login=CU.l;
  if(_agaiPinEnrollmentPromise&&_agaiPinEnrollmentLogin===login)return _agaiPinEnrollmentPromise;
  _agaiPinEnrollmentLogin=login;
  const blocker=document.createElement('div');
  blocker.style.cssText='position:fixed;inset:0;z-index:29999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px;';
  blocker.innerHTML='<div role="status" style="background:#fff;color:#222;border-radius:14px;padding:22px;max-width:380px;text-align:center;">Vérification du code personnel…</div>';
  document.body.appendChild(blocker);
  _agaiPinEnrollmentPromise=(async function(){
    try{
      const state=await agaiPinCall('pin_status');
      if(state.configured)return true;
      blocker.querySelector('[role=status]').textContent='Créez votre code personnel à six chiffres pour continuer.';
      const setup=await agaiPinDialog(true);
      if(!setup){doLogout();return false;}
      await agaiPinCall('pin_set',setup);
      showToast('Votre code personnel est enregistré. Il sera demandé pour le profil et les pouvoirs A/SA.','success');
      return true;
    }catch(error){
      showToast('Code personnel non enregistré : '+agaiPinError(error),'error');
      doLogout();return false;
    }finally{blocker.remove();_agaiPinEnrollmentPromise=null;}
  })();
  return _agaiPinEnrollmentPromise;
}
let _agaiPinPromptBusy=false;
function agaiPinDialog(setup){
  if(_agaiPinPromptBusy)return Promise.resolve(null);
  _agaiPinPromptBusy=true;
  return new Promise(function(resolve){
    const overlay=document.createElement('div');
    overlay.style.cssText='position:fixed;inset:0;z-index:30000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML='<form style="background:var(--card,#fff);color:var(--t,#222);border-radius:16px;padding:22px;width:min(100%,380px);box-shadow:0 12px 36px #0005;">'
      +'<h3 style="margin:0 0 8px;">'+(setup?'Créer mon code personnel':'Vérification du code personnel')+'</h3>'
      +'<p style="font-size:13px;margin:0 0 14px;">'+(setup?'Ce code à six chiffres protège votre profil et l’activation des pouvoirs A/SA.':'Saisissez votre code personnel à six chiffres.')+'</p>'
      +(setup?'<label>Mot de passe actuel<input name="password" type="password" autocomplete="current-password" required class="fi" style="width:100%;margin:5px 0 10px;"></label>':'')
      +'<label>Code à six chiffres<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" required class="fi" style="width:100%;margin:5px 0 10px;"></label>'
      +(setup?'<label>Confirmer le code<input name="confirmPin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" required class="fi" style="width:100%;margin:5px 0 10px;"></label>':'')
      +'<div data-error role="alert" style="font-size:12px;color:#b91c1c;min-height:18px;"></div>'
      +'<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px;"><button type="button" class="btn" data-cancel>Annuler</button><button type="submit" class="btn pr">Continuer</button></div></form>';
    const form=overlay.querySelector('form');
    const close=function(value){overlay.remove();_agaiPinPromptBusy=false;resolve(value);};
    overlay.querySelector('[data-cancel]').addEventListener('click',function(){close(null);});
    overlay.addEventListener('keydown',function(event){if(event.key==='Escape'){event.preventDefault();close(null);}});
    form.addEventListener('submit',function(event){
      event.preventDefault();
      const pin=form.elements.pin.value;
      if(setup&&pin!==form.elements.confirmPin.value){overlay.querySelector('[data-error]').textContent='Les deux codes diffèrent.';return;}
      if(setup&&(!/^\d{6}$/.test(pin)||/^(\d)\1{5}$/.test(pin)||'0123456789'.includes(pin)||'9876543210'.includes(pin))){
        overlay.querySelector('[data-error]').textContent='Choisissez six chiffres non évidents.';return;
      }
      const value={pin:pin,currentPassword:setup?form.elements.password.value:''};
      form.reset();close(value);
    });
    document.body.appendChild(overlay);
    form.elements[setup?'password':'pin'].focus();
  });
}
async function agaiPinAuthorize(scope,forcePrompt){
  try{
    const state=await agaiPinCall('pin_status');
    if(state[scope]===true&&!forcePrompt)return true;
    if(!state.configured){
      const setup=await agaiPinDialog(true);
      if(!setup)return false;
      await agaiPinCall('pin_set',setup);
      // Le code ne suffit pas à lui seul : chaque pouvoir a son propre octroi.
      const verified=await agaiPinCall('pin_verify',{scope:scope,pin:setup.pin});
      return verified.status==='verified';
    }
    const answer=await agaiPinDialog(false);
    if(!answer)return false;
    const verified=await agaiPinCall('pin_verify',{scope:scope,pin:answer.pin});
    return verified.status==='verified';
  }catch(error){showToast(agaiPinError(error),'error');return false;}
}
async function agaiPinRevoke(scope){
  try{await agaiPinCall('pin_revoke',{scope:scope});return true;}
  catch(error){
    // Sans accusé du serveur, ne jamais laisser le jeton Auth sur une tablette partagée.
    showToast('Révocation non confirmée : déconnexion de sécurité.','warn');
    doLogout();return false;
  }
}
async function agaiProfileGate(){
  const panel=document.getElementById('params-profil');
  if(!panel)return;
  panel.style.display='none';
  const login=CU&&CU.l;
  const allowed=await agaiPinAuthorize('profile',true);
  if(!CU||CU.l!==login||!document.getElementById('tab-params').classList.contains('active'))return;
  if(!allowed){showT('home',document.getElementById('nav-home'));return;}
  panel.style.display='';rProfil();
}
async function agaiPinChangeOwn(){
  if(!await agaiPinAuthorize('profile'))return;
  const answer=await agaiPinDialog(true);
  if(!answer)return;
  try{await agaiPinCall('pin_set',answer);showToast('Code personnel modifié. Revalidez-le pour accéder au profil.','success');
    agaiProfileGate();
  }catch(error){showToast(agaiPinError(error),'error');}
}
async function agaiPinResetOther(login){
  if(!login||!CU||login===CU.l||!isAdminModeActive())return;
  if(!confirm('Réinitialiser le code personnel de '+login+' ? Ses pouvoirs actifs seront révoqués. Son mot de passe reste inchangé.'))return;
  try{await agaiPinCall('pin_reset',{login:login});showToast('Code personnel réinitialisé. L’agent devra en créer un nouveau.','success');}
  catch(error){showToast(agaiPinError(error),'error');}
}
function agaiPinRenderSuperAdminReset(accounts){
  const panel=document.getElementById('sa-pin-reset-panel');
  if(!panel||!isSuperAdmin())return;
  panel.replaceChildren();
  const title=document.createElement('h3');title.textContent='Réinitialiser un code personnel';
  title.style.cssText='font-size:15px;margin:0 0 6px;';panel.appendChild(title);
  const note=document.createElement('p');note.textContent='Cette action révoque le code et les pouvoirs actifs du compte choisi. Elle ne modifie pas son mot de passe.';
  note.style.cssText='font-size:12px;color:#64748B;';panel.appendChild(note);
  const select=document.createElement('select');select.id='sa-pin-reset-target';select.className='fi';
  select.style.cssText='max-width:320px;margin-right:8px;';
  const empty=document.createElement('option');empty.value='';empty.textContent='Choisir un compte';select.appendChild(empty);
  (accounts||[]).filter(function(a){return a.login&&a.login!==CU.l;}).forEach(function(account){
    const option=document.createElement('option');option.value=account.login;
    option.textContent=[account.firstName,account.lastName].filter(Boolean).join(' ')+' · '+account.login;
    select.appendChild(option);
  });
  panel.appendChild(select);
  const button=document.createElement('button');button.type='button';button.className='btn sm';
  button.textContent='Réinitialiser le code';
  button.addEventListener('click',function(){if(select.value)agaiPinResetOther(select.value);});
  panel.appendChild(button);
}
