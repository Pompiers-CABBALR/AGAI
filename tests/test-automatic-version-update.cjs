const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const field=(extra={})=>({tagName:'INPUT',type:'text',value:'',defaultValue:'',disabled:false,readOnly:false,
  getClientRects:()=>[{}],...extra});

for(const file of ['modules/15-storage-js.js','app.js']){
 const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const code=source.slice(source.indexOf("const APP_VERSION="),source.indexOf("const STORAGE_KEY="));
 const version=code.match(/const APP_VERSION='(V\d{6}_)(\d{4})'/);
 assert.ok(version,'la version publiée est identifiable');
 const currentVersion=version[1]+version[2];
 const nextVersion=version[1]+String(Number(version[2])+1).padStart(4,'0');
 const previousVersion=version[1]+String(Number(version[2])-1).padStart(4,'0');
 function harness(options={}){
  const jobs=new Map(),events={},nodes=new Map(),fields=[],requests=[],navigation=[],storage=new Map();
  const local=new Map([['brouillon','Saisie fictive conservée'],['file-historique','intacte']]);
  let sequence=0,clock=10000,context,confirmations=0,reads=0,remote=options.remote||nextVersion;
  const add=(name,callback)=>{(events[name]||(events[name]=[])).push(callback);};
  const node=()=>({style:{},textContent:'',disabled:false,setAttribute(){}});
  for(const name of ['login-app-version','top-app-version','login-version-status','lbtn','lw'])nodes.set(name,node());
  const timer=(fn,ms)=>{const id=++sequence;jobs.set(id,{fn,due:clock+ms});return id;};
  const db={transaction(name,mode){
   reads++;assert.equal(name,'records');assert.equal(mode,'readonly');const tx={};
   tx.objectStore=()=>({count(){const request={};queueMicrotask(()=>{
    if(options.duringCount)options.duringCount(context,fields);
    if(options.countHang)return;
    if(options.countError){if(request.onerror)request.onerror();return;}
    request.result=options.durableRows||0;if(request.onsuccess)request.onsuccess();
    queueMicrotask(()=>options.abortAfterCount?tx.onabort&&tx.onabort():tx.oncomplete&&tx.oncomplete());
   });return request;}});return tx;
  }};
  context={URL,Promise,Set,Array,JSON,Number,String,Date:{now:()=>clock},
   CU:options.loggedOut?null:{l:'agent.fictif'},PERSONNEL_ONLINE_GATE:true,USE_RECORDS:true,
   _rcQueueOwner:'CIS05__agent.fictif',_rcQueueReady:true,_agaiLastDataSnapshot:{ready:true},_rcDirtyGeneration:1,
   _rcPendingDirty:new Set(options.pending?['CIS05__iv__fictif']:[]),RC_OUTBOX_STORE:'records',
   _rcHasLegacyPending:()=>!!options.legacy,
   _rcOpenOutboxDb:async()=>{if(options.dbThrow)throw Error('Stockage indisponible');return options.dbNull?null:db;},
   navigator:{onLine:true,userAgent:options.userAgent||'test',serviceWorker:{getRegistration:async()=>({update:async()=>{
    if(options.duringWorker)return options.duringWorker(context,fields);
   }})}},
   document:{readyState:'complete',hidden:false,visibilityState:'visible',activeElement:null,
    baseURI:'https://example.test/AGAI/',getElementById:id=>nodes.get(id)||null,
    querySelectorAll:()=>fields,addEventListener:(name,fn)=>add('doc:'+name,fn),
    createElement:()=>node(),body:{appendChild:element=>nodes.set(element.id,element)}},
   window:{location:{href:'https://example.test/AGAI/?page=home',replace:url=>{
    if(options.navigationError)throw Error('Navigation impossible');navigation.push(url);
   }},addEventListener:(name,fn)=>add('win:'+name,fn),setTimeout:timer,
    confirm:()=>{confirmations++;return !!options.confirm;}},
   sessionStorage:{getItem:key=>{if(options.storageReadError)throw Error('Stockage refusé');return storage.get(key)||null;},
    setItem:(key,value)=>{if(options.storageWriteError)throw Error('Quota');if(!options.storageNoop)storage.set(key,value);}},
   localStorage:{getItem:key=>local.get(key)||null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)},
   setTimeout:timer,clearTimeout:id=>jobs.delete(id),setInterval:()=>1,
   fetch:async(url,request)=>{
    if(options.duringFetch)options.duringFetch(context);
    requests.push({url,request});if(options.fetchError)throw Error('Hors ligne');
    return String(url).includes('version.json')?{ok:true,json:async()=>({version:remote})}
      :{ok:true,text:async()=>'<link href="style.css?v='+remote+'">'};
   },...options.overrides};
  vm.createContext(context);vm.runInContext(code,context);
  vm.runInContext('globalThis.api={start:_startVersionCheck,check:_checkVersion,reload:_verReload,typing:()=>{_verActivitySequence++;},state:()=>({reloading:_verReloading,opening:!!_verAutoOpeningPromise})};',context);
  const settle=async promise=>{
   let done=false,value,error;Promise.resolve(promise).then(result=>{value=result;done=true;},failure=>{error=failure;done=true;});
   for(let i=0;i<80;i++){
    await new Promise(setImmediate);if(done){if(error)throw error;return value;}
    const next=[...jobs.entries()].sort((a,b)=>a[1].due-b[1].due)[0];
    if(next){jobs.delete(next[0]);clock=next[1].due;next[1].fn();}
   }
   throw Error('Tentative non terminée');
  };
  return {context,nodes,fields,requests,navigation,storage,local,events,jobs,settle,
   open:()=>settle(context.api.check(true)),remote:value=>{remote=value;},
   confirmations:()=>confirmations,reads:()=>reads};
 }
 function stayed(h){assert.equal(h.navigation.length,0);assert.equal(h.confirmations(),0);}

 for(const userAgent of ['iPhone Safari','Android Chrome'])test(file+' : ouverture au repos sur '+userAgent,async()=>{
  const h=harness({userAgent});await h.settle(h.context.api.start());
  assert.equal(h.navigation.length,1);assert.equal(new URL(h.navigation[0]).searchParams.get('appVersion'),nextVersion);
  assert.equal(h.reads(),1);assert.equal(h.confirmations(),0);
 });
 test(file+' : la page de connexion vide peut se mettre à jour avant authentification',async()=>{
  const h=harness({loggedOut:true});await h.settle(h.context.api.start());assert.equal(h.navigation.length,1);
 });
 test(file+' : toutes les familles de formulaires ouverts diffèrent la mise à jour',async()=>{
  for(const id of ['mo','act-form-panel','fmpa-form-panel','formstag-form-panel','formform-form-panel']){
   const h=harness();h.nodes.set(id,{style:{display:id==='mo'?'flex':'block'}});await h.open();stayed(h);
  }
 });
 test(file+' : les champs vides ayant le focus et une prise d’appel commencée sont protégés',async()=>{
  for(const tagName of ['INPUT','TEXTAREA','SELECT']){
   const h=harness();h.context.document.activeElement={tagName,value:''};await h.open();stayed(h);
  }
  const h=harness({overrides:{selNat:'Nature fictive'}});await h.open();stayed(h);
 });
 test(file+' : un texte modifié reste protégé après perte du focus',async()=>{
  const h=harness();h.fields.push(field({tagName:'TEXTAREA',value:'Texte non enregistré'}));
  await h.open();stayed(h);assert.equal(h.fields[0].value,'Texte non enregistré');
 });
 test(file+' : checkbox, fichier et contenu éditable sont reconnus sans focus',async()=>{
  for(const control of [field({type:'checkbox',checked:true,defaultChecked:false}),field({type:'file',files:['photo']}),field({isContentEditable:true})]){
   const h=harness();h.fields.push(control);await h.open();stayed(h);
  }
 });
 test(file+' : un sélecteur conserve correctement sa sélection implicite par défaut',async()=>{
  const h=harness();h.fields.push(field({tagName:'SELECT',options:[{selected:true,defaultSelected:false},{selected:false,defaultSelected:false}]}));
  await h.open();assert.equal(h.navigation.length,1);
 });
 test(file+' : une sélection modifiée n’est pas perdue',async()=>{
  const h=harness();h.fields.push(field({tagName:'SELECT',options:[{selected:false,defaultSelected:false},{selected:true,defaultSelected:false}]}));
  await h.open();stayed(h);
 });
 test(file+' : les valeurs initiales et contrôles cachés ou en lecture seule ne bloquent pas le repos',async()=>{
  const h=harness();h.fields.push(field({value:'Valeur initiale',defaultValue:'Valeur initiale'}),field({value:'Caché',getClientRects:()=>[]}),field({value:'Lecture seule',readOnly:true}));
  await h.open();assert.equal(h.navigation.length,1);
 });
 for(const options of [{pending:true},{legacy:true},{durableRows:1}])test(file+' : une action locale ou historique en attente reste intacte '+JSON.stringify(options),async()=>{
  const h=harness(options),before=JSON.stringify([...h.local]);await h.open();stayed(h);assert.equal(JSON.stringify([...h.local]),before);
 });
 for(const options of [{dbNull:true},{dbThrow:true},{countError:true},{abortAfterCount:true},{countHang:true}])test(file+' : une lecture durable non confirmée interdit le rechargement '+JSON.stringify(options),async()=>{
  const h=harness(options);await h.open();stayed(h);
 });
 test(file+' : écritures, opérations et propositions non enregistrées restent protégées',async()=>{
  for(const overrides of [{_rcSaving:true},{_rcPulling:true},{_jbSaveTimer:1},{_rcQueueSelecting:true},
   {_agaiSessionRestorePromise:Promise.resolve()},{_appelEnrInFlight:true},{_reportEditionBusy:new Set(['fictif'])},
   {_sdisPersonnelRenfortFinalizing:new Set(['fictif'])},{WEEKEND_FORECAST_BUSY:true},{_pqWeeklyDraft:[{state:'ready'}]}]){
   const h=harness({overrides});await h.open();stayed(h);
  }
 });
 test(file+' : une synchronisation déjà engagée peut se terminer pendant le délai d’ouverture',async()=>{
  const h=harness({pending:true});h.context.window.setTimeout(()=>h.context._rcPendingDirty.clear(),200);
  await h.open();assert.equal(h.navigation.length,1);
 });
 test(file+' : un changement de titulaire ou de génération pendant la lecture suspend la reprise',async()=>{
  for(const duringCount of [c=>{c._rcQueueOwner='autre-compte';},c=>{c._rcDirtyGeneration++;},(c,fields)=>fields.push(field({value:'Saisie tardive'}))]){
   const h=harness({duringCount});await h.open();stayed(h);
  }
 });
 test(file+' : une saisie ou action en attente pendant la mise à jour du service worker n’est pas écrasée',async()=>{
  for(const duringWorker of [(c,fields)=>fields.push(field({value:'Texte tardif'})),c=>{c._rcPendingDirty.add('nouvelle-action');},c=>c.api.typing()]){
   const h=harness({duringWorker});await h.open();stayed(h);assert.equal(h.context.api.state().reloading,false);
  }
 });
 test(file+' : l’absence du service worker ou son attente prolongée ne bloque pas une mise à jour sûre',async()=>{
  const absent=harness();delete absent.context.navigator.serviceWorker;await absent.open();assert.equal(absent.navigation.length,1);
  const slow=harness({duringWorker:()=>new Promise(()=>{})});await slow.open();assert.equal(slow.navigation.length,1);
 });
 for(const options of [{storageReadError:true},{storageWriteError:true},{storageNoop:true}])test(file+' : une protection anti-boucle non conservée impose le bouton manuel '+JSON.stringify(options),async()=>{
  const h=harness(options);await h.open();stayed(h);
 });
 test(file+' : la même version encore servie après un essai ne provoque aucune boucle',async()=>{
  const h=harness();h.storage.set('agai_auto_update_attempt_v1',JSON.stringify({from:currentVersion,to:nextVersion}));
  await h.open();stayed(h);assert.equal(h.reads(),0);
 });
 test(file+' : un essai ancien n’empêche pas une version ultérieure',async()=>{
  const h=harness();h.storage.set('agai_auto_update_attempt_v1',JSON.stringify({from:previousVersion,to:currentVersion}));
  await h.open();assert.equal(h.navigation.length,1);
 });
 test(file+' : version identique, version plus ancienne et panne réseau ne déclenchent pas de navigation',async()=>{
  for(const options of [{remote:currentVersion},{remote:previousVersion},{fetchError:true}]){const h=harness(options);await h.open();stayed(h);}
 });
 test(file+' : hors ligne et arrière-plan interdisent une actualisation automatique',async()=>{
  for(const setting of ['offline','hidden']){const h=harness();if(setting==='offline')h.context.navigator.onLine=false;else h.context.document.hidden=true;await h.open();stayed(h);}
 });
 test(file+' : le contrôle périodique informe sans remplacer une page ouverte',async()=>{
  const h=harness();await h.settle(h.context.api.check());stayed(h);assert.ok(h.nodes.has('ver-banner'));
 });
 test(file+' : pageshow, retour visible et retour réseau utilisent le parcours d’ouverture',async()=>{
  for(const event of ['win:pageshow','doc:visibilitychange','win:online']){
   const h=harness({remote:currentVersion});await h.settle(h.context.api.start());h.remote(nextVersion);
   h.events[event][0]();await h.settle(h.context.api.check(true));assert.equal(h.navigation.length,1);
  }
 });
 test(file+' : une interaction pendant les contrôles met fin à la tentative sans la relancer périodiquement',async()=>{
  const h=harness({remote:currentVersion});await h.settle(h.context.api.start());h.remote(nextVersion);
  h.context.navigator.serviceWorker.getRegistration=async()=>{h.events['doc:input'][0]();return null;};
  await h.open();stayed(h);await h.settle(h.context.api.check());stayed(h);
 });
  test(file+' : une interaction pendant la recherche réseau annule aussi la mise à jour automatique',async()=>{
   const h=harness({duringFetch:c=>c.api.typing()});await h.open();stayed(h);
  });
 test(file+' : plusieurs ouvertures concurrentes partagent une seule lecture et une seule navigation',async()=>{
  const h=harness();await h.settle(Promise.all([h.context.api.check(true),h.context.api.check(true),h.context.api.check(true)]));
  assert.equal(h.requests.length,2);assert.equal(h.navigation.length,1);
 });
 test(file+' : le démarrage attend la fin de chargement des scripts',async()=>{
  const h=harness();h.context.document.readyState='interactive';
  h.context.window.setTimeout(()=>{h.context.document.readyState='complete';},200);
  await h.open();assert.equal(h.navigation.length,1);
 });
 test(file+' : les brouillons, caches et requêtes métier restent inchangés',async()=>{
  const h=harness(),before=JSON.stringify([...h.local]);await h.open();assert.equal(JSON.stringify([...h.local]),before);
  assert.ok(h.requests.every(row=>!row.request.method&&!row.request.body));
  assert.deepEqual([...h.storage.keys()],['agai_auto_update_attempt_v1']);
 });
 test(file+' : un refus de navigation rend le bouton de nouveau disponible',async()=>{
  const h=harness({navigationError:true});await h.open();stayed(h);assert.equal(h.context.api.state().reloading,false);
 });
 test(file+' : le bouton manuel conserve sa confirmation lorsqu’une saisie est ouverte',async()=>{
  const h=harness();h.fields.push(field({value:'À conserver'}));await h.settle(h.context.api.reload());
  assert.equal(h.confirmations(),1);assert.equal(h.navigation.length,0);
 });
}
