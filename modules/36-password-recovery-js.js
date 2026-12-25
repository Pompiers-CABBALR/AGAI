// Provisoire : droit limité au changement du mot de passe, sans session Auth.
let AGAI_PASSWORD_RECOVERY=null;
let AGAI_PASSWORD_ISSUE_OPEN=false;
let AGAI_PASSWORD_ISSUE_DIALOG=null;
const AGAI_PASSWORD_RECOVERY_MESSAGES={
  password_reset_expired:'Le mot de passe provisoire a expiré. Demandez-en un nouveau à un administrateur.',
  password_reset_invalid:'Cette demande n’est plus valable. Si vous venez d’enregistrer votre nouveau mot de passe, utilisez-le à la connexion. Sinon, reconnectez-vous avec le provisoire.',
  password_reset_busy:'Un changement est déjà en cours. Patientez une minute avant de réessayer.',
  password_confirmation_mismatch:'Les deux mots de passe ne correspondent pas.',
  password_must_differ:'Choisissez un mot de passe différent du provisoire.',
  password_policy:'Choisissez au moins 12 caractères avec une minuscule, une majuscule et un chiffre.',
  forbidden:'Cette réinitialisation n’est pas autorisée avec vos droits actuels.',
  identity_link_missing:'Le compte doit être lié à son identité serveur avant la réinitialisation.',
  password_reset_issuing_disabled:'Les nouvelles réinitialisations sont temporairement suspendues.',
  account_unavailable:'Ce compte n’est pas disponible. Contactez un administrateur.'
};
async function agaiPasswordRecoveryRequest(payload,authenticated){
  const token=authenticated?_agaiAuthAccessToken():SB_KEY;
  if(!token)throw Error('Connexion vérifiée nécessaire.');
  const headers={apikey:SB_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json','x-device-id':agaiDeviceId()};
  const response=await _agaiAuthFetchWithTimeout(AUTH_LINK_ENDPOINT,{
    method:'POST',headers:authenticated?_agaiAdminStationEdgeHeaders(headers):headers,
    body:JSON.stringify(payload),cache:'no-store'
  },15000);
  const data=await response.json().catch(function(){return {};});
  if(!response.ok)throw Error(AGAI_PASSWORD_RECOVERY_MESSAGES[data.error]||'Service de récupération indisponible. Réessayez dans quelques instants.');
  return data;
}
function agaiPasswordRecoveryDiscard(){
  AGAI_PASSWORD_RECOVERY=null;
  for(const id of ['agai-recovery-new','agai-recovery-confirm']){const field=document.getElementById(id);if(field)field.value='';}
  const panel=document.getElementById('agai-password-recovery');if(panel)panel.hidden=true;
  if(document.body)document.body.classList.remove('password-recovery-active');
  if(AGAI_PASSWORD_ISSUE_DIALOG){
    const secret=AGAI_PASSWORD_ISSUE_DIALOG.querySelector('#agai-password-issue-secret');if(secret)secret.value='';
    if(AGAI_PASSWORD_ISSUE_DIALOG.open)AGAI_PASSWORD_ISSUE_DIALOG.close();
  }
}
function agaiPasswordRecoveryStart(data){
  if(typeof _agaiOnlineDiscardPreparedLogin==='function')_agaiOnlineDiscardPreparedLogin();
  if(typeof _rcStopRealtime==='function')_rcStopRealtime();
  if(typeof _rcStopPolling==='function')_rcStopPolling();
  AGAI_PASSWORD_RECOVERY={login:data.login,token:data.resetToken,busy:false};
  document.getElementById('lp').value='';
  document.getElementById('app').style.display='none';
  const globalView=document.getElementById('global-view');if(globalView)globalView.style.display='none';
  document.getElementById('lw').style.display='flex';
  document.body.classList.add('password-recovery-active');
  const panel=document.getElementById('agai-password-recovery');panel.hidden=false;
  document.getElementById('agai-recovery-login').textContent=data.login;
  document.getElementById('agai-recovery-new').value='';document.getElementById('agai-recovery-confirm').value='';
  document.getElementById('agai-recovery-message').textContent='';
  document.getElementById('agai-recovery-new').focus();
}
function agaiPasswordRecoveryCancel(){
  if(AGAI_PASSWORD_RECOVERY?.busy)return;
  AGAI_PASSWORD_RECOVERY=null;
  document.getElementById('agai-recovery-new').value='';document.getElementById('agai-recovery-confirm').value='';
  document.getElementById('agai-password-recovery').hidden=true;
  document.body.classList.remove('password-recovery-active');
  document.getElementById('lp').focus();
}
async function agaiPasswordRecoveryComplete(event){
  if(event)event.preventDefault();
  const state=AGAI_PASSWORD_RECOVERY;if(!state||state.busy)return;
  const password=document.getElementById('agai-recovery-new').value;
  const confirm=document.getElementById('agai-recovery-confirm').value;
  const message=document.getElementById('agai-recovery-message');
  const error=passwordPolicyError(password)||(password!==confirm?AGAI_PASSWORD_RECOVERY_MESSAGES.password_confirmation_mismatch:'');
  if(error){message.textContent=error;return;}
  state.busy=true;document.getElementById('agai-recovery-submit').disabled=true;message.textContent='Enregistrement sécurisé…';
  try{
    const data=await agaiPasswordRecoveryRequest({mode:'complete_password_reset',login:state.login,
      resetToken:state.token,newPassword:password,confirmPassword:confirm},false);
    if(AGAI_PASSWORD_RECOVERY!==state)return;
    if(data.status!=='password_updated'||data.requireLogin!==true)throw Error('Le changement n’a pas pu être confirmé.');
    state.busy=false;agaiPasswordRecoveryCancel();
    document.getElementById('lu').value=state.login;
    const loginError=document.getElementById('lerr');loginError.textContent='Mot de passe enregistré. Connectez-vous avec votre nouveau mot de passe.';loginError.style.display='block';
  }catch(error){if(AGAI_PASSWORD_RECOVERY===state)message.textContent=error.message||'Enregistrement indisponible.';}
  finally{state.busy=false;document.getElementById('agai-recovery-submit').disabled=false;}
}
async function agaiAdminResetPassword(login){
  if(AGAI_PASSWORD_ISSUE_OPEN||!CU||login===CU.l||!(isSuperAdmin()||isAdminModeActive()))return;
  AGAI_PASSWORD_ISSUE_OPEN=true;
  try{
    if(typeof agaiPinAuthorize==='function'&&!await agaiPinAuthorize(isSuperAdmin()?'superadmin':'admin'))return;
    const owner=CU;
    const dialog=document.createElement('dialog');dialog.className='agai-password-dialog';
    AGAI_PASSWORD_ISSUE_DIALOG=dialog;
    dialog.setAttribute('aria-labelledby','agai-password-issue-title');
    dialog.innerHTML='<h2 id="agai-password-issue-title">Mot de passe provisoire</h2>'
      +'<p>Compte : <strong id="agai-password-issue-login"></strong></p>'
      +'<p>Après vérification de l’identité de l’agent, générez un provisoire valable 24 heures. Il devra choisir son mot de passe à sa connexion. Les anciennes sessions du compte perdront leur accès.</p>'
      +'<div id="agai-password-issue-result" hidden><label for="agai-password-issue-secret">À communiquer confidentiellement à l’agent</label>'
      +'<textarea id="agai-password-issue-secret" readonly autocomplete="off" spellcheck="false"></textarea>'
      +'<p id="agai-password-issue-expiry"></p><p>Ce mot de passe ne sera plus affiché après fermeture.</p>'
      +'<button type="button" class="btn sm" id="agai-password-issue-copy">Copier le provisoire</button></div>'
      +'<p id="agai-password-issue-message" role="status"></p>'
      +'<div class="brow"><button type="button" class="btn pr" id="agai-password-issue-generate">Générer le provisoire</button>'
      +'<button type="button" class="btn" id="agai-password-issue-close">Fermer</button></div>';
    document.body.appendChild(dialog);
    const find=function(id){return dialog.querySelector('#agai-password-issue-'+id);};
    find('login').textContent=login;
    let busy=false;
    find('generate').onclick=async function(){
      if(CU!==owner){dialog.close();return;}
      if(busy)return;busy=true;find('generate').disabled=true;find('close').disabled=true;find('message').textContent='Génération…';
      try{
        const data=await agaiPasswordRecoveryRequest({mode:'admin_reset_provisional',login:login},true);
        if(CU!==owner||!dialog.open)return;
        if(data.status!=='provisional_password_issued'||typeof data.temporaryPassword!=='string')throw Error('La génération n’a pas pu être confirmée.');
        find('secret').value=data.temporaryPassword;find('result').hidden=false;find('generate').hidden=true;
        find('expiry').textContent='Valable jusqu’au '+new Date(data.expiresAt).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})+' (heure de Paris).';
        find('message').textContent='Le changement sera obligatoire à la prochaine connexion.';
      }catch(error){if(dialog.open)find('message').textContent=error.message||'Génération indisponible.';find('generate').disabled=false;}
      finally{busy=false;find('close').disabled=false;}
    };
    find('copy').onclick=async function(){
      try{await navigator.clipboard.writeText(find('secret').value);find('message').textContent='Provisoire copié. Transmettez-le confidentiellement.';}
      catch(_error){find('secret').focus();find('secret').select();find('message').textContent='Sélectionnez puis copiez le provisoire.';}
    };
    dialog.addEventListener('cancel',function(event){if(busy)event.preventDefault();});
    find('close').onclick=function(){if(!busy)dialog.close();};
    await new Promise(function(resolve){dialog.addEventListener('close',function(){find('secret').value='';dialog.remove();resolve();},{once:true});dialog.showModal();});
  }finally{AGAI_PASSWORD_ISSUE_OPEN=false;AGAI_PASSWORD_ISSUE_DIALOG=null;}
}
