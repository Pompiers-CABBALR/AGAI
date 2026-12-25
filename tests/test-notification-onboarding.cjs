const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE?'app.js':'modules/33-notifications-js.js'),'utf8');
const start=source.indexOf('// Notifications réelles : règles serveur'),end=source.indexOf('// Code personnel : aucune valeur',start);
const code=source.slice(start,end<0?undefined:end);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function harness(options={}){
 const calls=[],events=[],elements=Object.fromEntries(['acc-notifications','agai-notifications-inbox','agai-notifications-count',
  'agai-notif-device-status','agai-notif-enable-device','agai-notif-test-device','agai-notif-disable-device'].map(id=>[id,{innerHTML:'',textContent:'',hidden:false,disabled:false}]));
 let permission=options.permission||'default',subscription=options.existing?{endpoint:'https://push.example.invalid/fixture',toJSON(){return {endpoint:this.endpoint,keys:{auth:'fixture',p256dh:'fixture'}};}}:null;
 const notification={get permission(){return permission;},requestPermission(){
  calls.push(['permission']);events.push('permission');
  return options.request?options.request().then(value=>{permission=value;return value;}):Promise.resolve(permission=options.grant||'granted');
 }};
 const registration={active:{postMessage(){}},pushManager:{
  async getSubscription(){calls.push(['getSubscription']);return subscription;},
  async subscribe(){calls.push(['browser_subscribe']);events.push('browser_subscribe');return subscription={endpoint:'https://push.example.invalid/new-fixture',toJSON(){return {endpoint:this.endpoint,keys:{auth:'fixture',p256dh:'fixture'}};}};}
 }};
 const context={CU:options.noUser?null:{l:'agent.test'},CURRENT_CASERNE_ID:'CIS05',CASERNES:[],URL,Date,Set,Promise,console,escHtml:escape,
  navigator:{userAgent:options.ua||'Android',platform:options.platform||'Linux',maxTouchPoints:options.touch||0,standalone:!!options.standalone,serviceWorker:{addEventListener(){}}},
  window:{PushManager:function(){},Notification:notification,matchMedia:()=>({matches:!!options.standalone}),location:{href:'https://example.test/AGAI/'},
   history:{},addEventListener(){},setInterval(){}},Notification:notification,
  document:{hidden:false,getElementById:id=>elements[id]||null,addEventListener(){}},
  showToast:(...args)=>calls.push(['toast',...args]),atob:value=>Buffer.from(value,'base64').toString('binary'),Uint8Array};
 if(options.unsupported)delete context.window.PushManager;
 vm.createContext(context);vm.runInContext(code,context);
 const realCall=context.agaiNotificationCall;
 context.agaiNotificationWorker=async()=>{calls.push(['worker']);events.push('worker');return registration;};
 context.agaiNotificationCall=async(action,data)=>{
  calls.push([action,data]);events.push(action);
  if(options.api)return options.api(action,data);
  if(action==='key')return {publicKey:'AQID'};
  if(action==='status')return {active:true};
  return {inbox:[]};
 };
 return {c:context,e:elements,calls,events,realCall,setPermission:v=>{permission=v;},subscription:()=>subscription,
  home:()=>elements['acc-notifications'].innerHTML,count:action=>calls.filter(c=>c[0]===action).length};
}

test('la connexion propose le bouton sans demander la permission, inscrire ou appeler le serveur en arrière-plan',async()=>{
 const h=harness();h.c.agaiNotificationsHomeLoad();await h.c.agaiNotificationsDeviceCheck();
 assert.match(h.home(),/Activer les notifications/);
 for(let i=0;i<20;i++)h.c.agaiNotificationsHomeLoad();
 assert.equal(h.count('permission'),0);assert.equal(h.count('browser_subscribe'),0);
 assert.equal(h.count('subscribe'),0);assert.equal(h.count('status'),0);assert.equal(h.count('inbox'),1);
});

test('Plus tard masque la proposition pour la session puis la connexion suivante la rétablit',async()=>{
 const h=harness();await h.c.agaiNotificationsDeviceCheck();h.c.agaiNotificationsActivationLater();
 for(let i=0;i<5;i++)h.c.agaiNotificationsHomeLoad();
 assert.doesNotMatch(h.home(),/Activer les notifications/);
 h.c.CU=null;h.c.agaiNotificationsHomeLoad();assert.equal(h.e['acc-notifications'].hidden,true);
 h.c.CU={l:'agent.test'};h.c.agaiNotificationsHomeLoad();await h.c.agaiNotificationsDeviceCheck();
 assert.match(h.home(),/Activer les notifications/);assert.equal(h.count('permission'),0);
});

test('un appareil déjà autorisé et inscrit est vérifié une seule fois sans proposer de réactivation',async()=>{
 const h=harness({permission:'granted',existing:true});h.c.agaiNotificationsHomeLoad();await h.c.agaiNotificationsDeviceCheck();
 for(let i=0;i<20;i++)h.c.agaiNotificationsHomeLoad();
 assert.doesNotMatch(h.home(),/Activer les notifications/);assert.equal(h.count('status'),1);
 assert.equal(h.count('permission'),0);assert.equal(h.count('subscribe'),0);assert.equal(h.count('browser_subscribe'),0);
});

test('le clic demande d’abord la permission puis inscrit et confirme l’appareil sans modifier les préférences',async()=>{
 const h=harness();await h.c.agaiNotificationsDeviceCheck();h.events.length=0;
 await h.c.agaiNotificationDeviceEnable();
 assert.equal(h.events[0],'permission');assert.equal(h.count('permission'),1);
 assert.equal(h.count('browser_subscribe'),1);assert.equal(h.count('subscribe'),1);assert.equal(h.count('status'),1);
 assert.equal(h.count('preference_save'),0);assert.match(h.home(),/Notifications activées sur cet appareil/);
 assert.doesNotMatch(h.home(),/Activer les notifications/);
});

test('une permission existante sans abonnement permet une activation explicite sans redemander l’accord',async()=>{
 const h=harness({permission:'granted'});await h.c.agaiNotificationsDeviceCheck();assert.match(h.home(),/Activer les notifications/);
 assert.equal(h.count('browser_subscribe'),0);await h.c.agaiNotificationDeviceEnable();
 assert.equal(h.count('permission'),0);assert.equal(h.count('browser_subscribe'),1);assert.match(h.home(),/Notifications activées/);
});

test('un refus reste respecté sans réinscription ni nouvelles demandes automatiques',async()=>{
 const h=harness({grant:'denied'});await h.c.agaiNotificationsDeviceCheck();await h.c.agaiNotificationDeviceEnable();
 assert.match(h.home(),/Notifications bloquées/);assert.doesNotMatch(h.home(),/Notifications activées/);
 for(let i=0;i<20;i++)h.c.agaiNotificationsHomeLoad();await h.c.agaiNotificationDeviceEnable();
 assert.equal(h.count('permission'),1);assert.equal(h.count('key'),0);assert.equal(h.count('subscribe'),0);
 h.setPermission('granted');await h.c.agaiNotificationsDeviceCheck(true);
 assert.match(h.home(),/Activer les notifications/);
});

test('iPhone et iPad en navigateur reçoivent le guide d’installation, y compris iPad avec identité Mac',async()=>{
 for(const options of [{ua:'iPhone',unsupported:true},{ua:'iPad',unsupported:true},{ua:'Macintosh',platform:'MacIntel',touch:5,unsupported:true}]){
  const h=harness(options);await h.c.agaiNotificationsDeviceCheck();assert.match(h.home(),/Ajouter à l’écran d’accueil/);
  assert.doesNotMatch(h.home(),/id="agai-notif-home-enable"/);assert.equal(h.count('permission'),0);assert.equal(h.count('subscribe'),0);
 }
 const h=harness({ua:'iPhone',standalone:true});await h.c.agaiNotificationsDeviceCheck();assert.match(h.home(),/Activer les notifications/);
});

test('un navigateur incompatible est expliqué sans demande d’autorisation ni boucle',async()=>{
 const h=harness({unsupported:true});await h.c.agaiNotificationsDeviceCheck();
 assert.match(h.home(),/pas disponibles dans ce navigateur/);assert.equal(h.count('permission'),0);
 for(let i=0;i<20;i++)h.c.agaiNotificationsHomeLoad();assert.equal(h.count('subscribe'),0);
});

test('un abonnement absent du compte courant reste inactif sans transfert silencieux',async()=>{
 const h=harness({permission:'granted',existing:true,api:async action=>{if(action==='status')throw Object.assign(Error('Appareil non inscrit'),{status:404});return {inbox:[]};}});
 await h.c.agaiNotificationsDeviceCheck();assert.match(h.home(),/Activer les notifications/);
 assert.equal(h.count('subscribe'),0);assert.equal(h.count('browser_subscribe'),0);
});

test('une panne de vérification ne provoque aucune inscription et un réessai explicite suffit',async()=>{
 let failed=true;
 const h=harness({permission:'granted',existing:true,api:async()=>{if(failed)throw Object.assign(Error('Indisponible'),{status:503});return {active:true};}});
 await h.c.agaiNotificationsDeviceCheck();assert.match(h.home(),/Impossible de vérifier/);
 for(let i=0;i<10;i++)await h.c.agaiNotificationsDeviceCheck();assert.equal(h.count('status'),1);assert.equal(h.count('subscribe'),0);
 failed=false;await h.c.agaiNotificationsDeviceCheck(true);assert.doesNotMatch(h.home(),/Activer les notifications|Impossible de vérifier/);
});

test('un échec serveur ne confirme pas l’activation et le réessai conserve l’abonnement existant',async()=>{
 let failed=true;
 const h=harness({api:async action=>{if(action==='key')return {publicKey:'AQID'};if(action==='subscribe'&&failed)throw Error('Indisponible');return {active:true,inbox:[]};}});
 await h.c.agaiNotificationsDeviceCheck();await h.c.agaiNotificationDeviceEnable();
 assert.match(h.home(),/Activation non confirmée/);assert.doesNotMatch(h.home(),/✓ Notifications activées/);
 assert.ok(h.subscription());failed=false;await h.c.agaiNotificationDeviceEnable();
 assert.equal(h.count('browser_subscribe'),1);assert.match(h.home(),/✓ Notifications activées/);
});

test('changer de compte pendant la permission annule l’inscription et la confirmation de l’ancien compte',async()=>{
 let release;const h=harness({request:()=>new Promise(resolve=>{release=resolve;})});
 await h.c.agaiNotificationsDeviceCheck();const activation=h.c.agaiNotificationDeviceEnable();
 h.c.CU={l:'autre.test'};h.c.agaiNotificationsHomeLoad();release('granted');await activation;
 assert.equal(h.count('key'),0);assert.equal(h.count('subscribe'),0);assert.equal(h.count('browser_subscribe'),0);
 assert.doesNotMatch(h.home(),/✓ Notifications activées/);
});

test('une réponse de vérification tardive ne masque pas la proposition du nouveau compte',async()=>{
 let release,arrive;const entered=new Promise(resolve=>{arrive=resolve;});
 const h=harness({permission:'granted',existing:true,api:async()=>{arrive();return new Promise(resolve=>{release=resolve;});}});
 const checking=h.c.agaiNotificationsDeviceCheck();
 await entered;
 h.c.CU={l:'autre.test'};h.setPermission('default');await h.c.agaiNotificationsDeviceCheck();
 release({active:true});await checking;assert.match(h.home(),/Activer les notifications/);
});

test('deux clics rapprochés ne demandent qu’une permission et une inscription',async()=>{
 let release;const h=harness({request:()=>new Promise(resolve=>{release=resolve;})});await h.c.agaiNotificationsDeviceCheck();
 const first=h.c.agaiNotificationDeviceEnable(),second=h.c.agaiNotificationDeviceEnable();release('granted');await Promise.all([first,second]);
 assert.equal(h.count('permission'),1);assert.equal(h.count('subscribe'),1);assert.equal(h.count('browser_subscribe'),1);
});

test('sans connexion authentifiée aucun parcours d’activation ne démarre',async()=>{
 const h=harness({noUser:true});h.c.agaiNotificationsHomeLoad();await h.c.agaiNotificationsDeviceCheck();await h.c.agaiNotificationDeviceEnable();
 assert.equal(h.calls.length,0);assert.equal(h.home(),'');
});

test('le client distingue une inscription absente des erreurs du service',async()=>{
 const h=harness();h.c._agaiAuthAccessToken=()=> 'fictitious-token';h.c.SB_URL='https://example.invalid';h.c.SB_KEY='fictitious-key';
 h.c._agaiAuthFetchWithTimeout=async()=>({ok:false,status:404,json:async()=>({error:'Appareil non inscrit'})});
 await assert.rejects(h.realCall('status',{endpoint:'https://push.example.invalid/fixture'}),error=>error.status===404);
});
