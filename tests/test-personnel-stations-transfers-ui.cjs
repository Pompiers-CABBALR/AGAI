const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const bundle=process.env.AGAI_TEST_BUNDLE==='1';
const src=bundle?read('app.js'):read('modules/37-personnel-stations-transfers-js.js');
const start=src.indexOf('let PERSONNEL_STATION_STATE=');assert.ok(start>=0);const feature=src.slice(start);
function node(){return {textContent:'',innerHTML:'',value:'',hidden:false,disabled:false,style:{display:'none'},options:[],
  replaceChildren(){this.options=[];},appendChild(item){this.options.push(item);},insertAdjacentHTML(_where,html){this.innerHTML+=html;}};}
function setup(){
  const elements=Object.fromEntries(['operational-station-switch','mo','mt','mi','mb','t2u','personnel-transfer-target','personnel-transfer-date','personnel-transfer-request','personnel-transfer-approve','personnel-career-feedback'].map(id=>[id,node()]));
  const events=[],ctx={CU:{l:'lead.test',appRole:'responsable_formation',caserneId:'CIS01',rights:["Prise d'appel",'Interventions']},SESSION_TOKEN:'one',CURRENT_CASERNE_ID:'CIS01',
    CASERNES:[{id:'CIS01',nom:'Source'},{id:'CIS02',nom:'Accueil'},{id:'CIS03',nom:'Autre'}],CASERNE_DATA:{CIS01:{users:[],piquets:{keep:'source'},piquetsValidated:{keep:true}}},USERS:[],
    PERSONNEL_ONLINE_GATE:true,_rcSaving:false,_rcPulling:false,_appelEnrInFlight:false,navigator:{onLine:true},
    document:{getElementById:id=>elements[id]||null,createElement:()=>node(),addEventListener(){},hidden:false},
    _rcHasActivePending:()=>false,_saisieEnCours:()=>false,_verSyncBusyOrPending:()=>false,
    _agaiAuthAccessToken:()=> 'fictitious-token',SB_REST:'https://test.invalid/rest/v1',SB_KEY:'fictitious-public',
    _agaiAuthFetchWithTimeout:async()=>({ok:true,json:async()=>({})}),
    sortedCasernesForDisplay:list=>list,OP_CASERNES:()=>ctx.CASERNES,
    escHtml:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
    isSuperAdmin:()=>ctx.CU?.appRole==='superadmin',canManageUsersNow:()=>ctx.CU&&['superadmin','administrateur_caserne'].includes(ctx.CU.appRole),
    personnelLocalDate:()=> '2027-01-02',personnelIsoDate:value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value:'',
    showToast:(message,type)=>events.push({message,type}),confirmModal:(_message,fn)=>fn(),
    agaiApplyAdminStationHeader:()=>events.push({header:ctx.CURRENT_CASERNE_ID}),
    _rcPull:async()=>{ctx.CASERNE_DATA[ctx.CURRENT_CASERNE_ID]||={users:[],piquets:{keep:'target'}};return true;},
    syncCaserneContext:()=>{ctx.USERS=ctx.CASERNE_DATA[ctx.CURRENT_CASERNE_ID]?.users||[];},_rcRefreshRealtimeScope(){},applyNavRights(){},_reloadActiveView(){},cM(){},
    localStorage:{data:new Map(),getItem(key){return this.data.get(key)||null;},setItem(key,value){this.data.set(key,value);}},crypto:{randomUUID:()=> '20000000-0000-4000-8000-000000000001'},Date,console
  };
  vm.createContext(ctx);vm.runInContext(feature,ctx);return {ctx,elements,events,state:()=>ctx.personnelStateForOwner()};
}
function activate(ctx,state){state.home='CIS01';state.stations=['CIS01','CIS02'];ctx.personnelRefreshExternalRoster=async()=>{};}

test('périmètre opérationnel : aucun en-tête à domicile ni pour un agent ordinaire',()=>{
  const {ctx}=setup();assert.deepEqual({...ctx.personnelContextHeaders({Accept:'application/json'})},{Accept:'application/json'});
  ctx.CURRENT_CASERNE_ID='CIS02';assert.equal(ctx.personnelContextHeaders({})['x-agai-operational-caserne'],'CIS02');
  ctx.CU.appRole='agent';assert.equal(ctx.personnelContextHeaders({})['x-agai-operational-caserne'],undefined);
});
for(const flag of ['saisie','pending','saving','pulling','modal','call','globalPending'])test('le changement de caserne conserve le contexte avec '+flag,async()=>{
  const {ctx,elements,state}=setup();activate(ctx,state());
  if(flag==='saisie')ctx._saisieEnCours=()=>true;
  if(flag==='pending')ctx._rcHasActivePending=()=>true;
  if(flag==='saving')ctx._rcSaving=true;
  if(flag==='pulling')ctx._rcPulling=true;
  if(flag==='modal')elements.mo.style.display='flex';
  if(flag==='call')ctx._appelEnrInFlight=true;
  if(flag==='globalPending')ctx._verSyncBusyOrPending=()=>true;
  let calls=0;ctx._rcPull=async()=>{calls++;return true;};
  assert.equal(await ctx.personnelSwitchOperationalStation('CIS02'),false);assert.equal(calls,0);assert.equal(ctx.CURRENT_CASERNE_ID,'CIS01');
});
test('un changement réussi ne déplace ni le compte principal ni les piquets',async()=>{
  const {ctx,state}=setup();activate(ctx,state());const before=JSON.stringify(ctx.CASERNE_DATA.CIS01),account=JSON.stringify(ctx.CU);
  assert.equal(await ctx.personnelSwitchOperationalStation('CIS02'),true);assert.equal(ctx.CURRENT_CASERNE_ID,'CIS02');
  assert.equal(JSON.stringify(ctx.CU),account);assert.equal(JSON.stringify(ctx.CASERNE_DATA.CIS01),before);
});
test('une mutation ne force pas la fermeture d’une saisie sur l’appareil de l’agent',()=>{
  const {ctx,events}=setup();ctx._saisieEnCours=()=>true;
  assert.equal(ctx.personnelBeforeAutomaticLogout(),false);assert.equal(ctx.personnelBeforeAutomaticLogout(),false);
  assert.equal(events.length,1);ctx._saisieEnCours=()=>false;assert.equal(ctx.personnelBeforeAutomaticLogout(),true);
});
test('un refus revient au contexte précédent sans perdre les copies locales',async()=>{
  const {ctx,state}=setup();activate(ctx,state());ctx._rcPull=async()=>false;
  assert.equal(await ctx.personnelSwitchOperationalStation('CIS02'),false);assert.equal(ctx.CURRENT_CASERNE_ID,'CIS01');assert.ok(ctx.CASERNE_DATA.CIS01);
});
test('une réponse tardive de changement ne remplace pas le nouveau compte',async()=>{
  const {ctx,state}=setup();activate(ctx,state());let resolve;ctx._rcPull=()=>new Promise(r=>resolve=r);
  const pending=ctx.personnelSwitchOperationalStation('CIS02');ctx.CU={l:'different.test',appRole:'agent',caserneId:'CIS03'};ctx.CURRENT_CASERNE_ID='CIS03';ctx.SESSION_TOKEN='new';
  resolve(true);assert.equal(await pending,false);assert.equal(ctx.CURRENT_CASERNE_ID,'CIS03');assert.equal(ctx.CU.l,'different.test');
});
test('projection externe unique et amovible sans changer un dossier local',()=>{
  const {ctx,state}=setup();const local={l:'local.test',nom:'Local'},data={users:[local]};
  state().rosters.CIS02={rows:[{l:'lead.test',nom:'Externe'}]};ctx.personnelInjectExternalRoster('CIS02',data);ctx.personnelInjectExternalRoster('CIS02',data);
  assert.equal(data.users.length,2);assert.equal(data.users[0],local);assert.equal(data.users[1]._operationalExternal,true);
  state().rosters.CIS02.rows=[];ctx.personnelInjectExternalRoster('CIS02',data);assert.deepEqual(data.users,[local]);
});
test('une réponse de projection arrivée après changement de compte ne change pas les données du nouveau titulaire',async()=>{
  const {ctx}=setup();ctx.CURRENT_CASERNE_ID='CIS02';ctx.CASERNE_DATA.CIS02={users:[]};let resolve;
  ctx._agaiAuthFetchWithTimeout=()=>new Promise(r=>resolve=r);const pending=ctx.personnelRefreshExternalRoster(true);
  ctx.CU={l:'different.test',appRole:'agent',caserneId:'CIS02'};ctx.SESSION_TOKEN='new';ctx.CASERNE_DATA.CIS02.users=[{l:'different.test',_operationalExternal:true}];
  resolve({ok:true,json:async()=>[{l:'lead.test'}]});await pending;assert.equal(ctx.CASERNE_DATA.CIS02.users[0].l,'different.test');
});
test('un refus serveur conserve la date et la caserne saisies, et remet le bouton disponible',async()=>{
  const {ctx,elements,state}=setup();ctx.CU={l:'admin.test',appRole:'administrateur_caserne',caserneId:'CIS01'};
  state().career={login:'other.test',station:'CIS01',data:{}};elements['personnel-transfer-target'].value='CIS02';elements['personnel-transfer-date'].value='2027-01-02';
  ctx.personnelRpc=async()=>{throw new Error('AGAI_PERSONNEL_STALE_DOSSIER');};await ctx.personnelRequestTransfer();
  assert.equal(elements['personnel-transfer-target'].value,'CIS02');assert.equal(elements['personnel-transfer-date'].value,'2027-01-02');assert.equal(elements['personnel-transfer-request'].disabled,false);
  assert.equal(ctx.localStorage.data.size,1,'la clé de reprise reste sur cet appareil');
});
test('une nouvelle tentative après réponse perdue réutilise la même demande',async()=>{
  const {ctx,elements,state}=setup();ctx.CU={l:'admin.test',appRole:'administrateur_caserne',caserneId:'CIS01'};
  state().career={login:'other.test',station:'CIS01',data:{}};elements['personnel-transfer-target'].value='CIS02';elements['personnel-transfer-date'].value='2027-01-02';
  const keys=[];ctx.personnelLoadTransfers=async()=>{};ctx.personnelRpc=async(_name,args)=>{keys.push(args.p_action_key);if(keys.length===1)throw new Error('network');return {status:'requested'};};
  await ctx.personnelRequestTransfer();await ctx.personnelRequestTransfer();assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
});
test('une réponse de dossier tardive n’écrase pas la fiche d’un autre agent',async()=>{
  const {ctx,elements}=setup();ctx.CU={l:'admin.test',appRole:'administrateur_caserne',caserneId:'CIS01'};
  const resolvers={};ctx.personnelRpc=(_name,args)=>new Promise(resolve=>resolvers[args.p_login]=resolve);
  const first=ctx.personnelOpenCareer('first.test'),second=ctx.personnelOpenCareer('second.test');
  resolvers['second.test']({profile:{l:'second.test',nom:'Second'},audit:[],visits:[]});await second;
  resolvers['first.test']({profile:{l:'first.test',nom:'First'},audit:[],visits:[]});await first;
  assert.match(elements.mb.innerHTML,/Second/);assert.doesNotMatch(elements.mb.innerHTML,/First/);
});
test('la consultation échappe les éléments du dossier et du journal',()=>{
  const {ctx}=setup();const html=ctx.personnelCareerMarkup({profile:{nom:'<script>bad</script>',_personnelPeriods:[{kind:'<img onerror=bad>'}]},audit:[{changes:{unsafe:'<img>'}}],visits:[]});
  assert.doesNotMatch(html,/<script>|<img/);assert.match(html,/&lt;script&gt;/);
});
test('la validation attend la fin de la file de synchronisation',async()=>{
  const {ctx,state}=setup();ctx.CU={l:'sa.test',appRole:'superadmin',caserneId:'CIS01'};
  state().career={review:{id:'fixture',effective_on:'2027-01-02'},data:{updatedAt:'2027-01-02T00:00:00Z'}};ctx._rcHasActivePending=()=>true;
  let calls=0;ctx.personnelRpc=async()=>{calls++;};await ctx.personnelApproveTransfer();assert.equal(calls,0);
});

test('le modèle local corrige les rôles, l’arrivée future et le retour, sans modifier la source',()=>{
  const auth=bundle?read('app.js'):read('modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js');
  const start=auth.indexOf('function personnelLocalDate('),end=auth.indexOf('// Helpers',start),rs=auth.indexOf('function deriveAccountRole('),re=auth.indexOf('function normalizeAllAccountMetadata(',rs);
  const ctx={CASERNES:[{id:'CIS01'},{id:'CIS02'}],CASERNE_DATA:{CIS01:{users:[]},CIS02:{users:[]}}};vm.createContext(ctx);vm.runInContext(auth.slice(start,end)+auth.slice(rs,re),ctx);
  const user={l:'fictif',caserneId:'CIS01',responsableFormation:true,rights:['Administration','Interventions'],gradeHistory:[{effectiveDate:'2024-01-01',grade:'Caporal'}],_personnelPeriods:[{kind:'arret',start:'2027-01-01',end:'2027-01-30'}]};
  const before=JSON.stringify(user),pair=ctx.personnelBuildTransferRecords(user,'CIS02','2027-01-10','sa','one');
  assert.equal(JSON.stringify(user),before);assert.equal(ctx.deriveAccountRole(pair.target),'agent');
  assert.equal(ctx.personnelCanOperate(pair.target,'2027-01-09'),false);assert.equal(ctx.personnelCanOperateForPeriod(pair.target,'2027-01-08','2027-01-09'),false);
  assert.equal(ctx.personnelStatusAt(pair.target,'2027-01-10'),'arret');assert.deepEqual(JSON.parse(JSON.stringify(pair.target.gradeHistory)),user.gradeHistory);
  ctx.CASERNE_DATA.CIS01.users=[pair.source];assert.ok(ctx.personnelBuildTransferRecords(pair.target,'CIS01','2027-02-01','sa','two'));
});

test('les projections et archives sont exclues des écritures de synchronisation',()=>{
  const source=bundle?read('app.js'):read('modules/17-animal-js.js'),a=source.indexOf('function _rcRowWritableHere(row){'),b=source.indexOf('function _rcPendingIdInScope(',a);
  const ctx={PERSONNEL_ONLINE_GATE:true,PERSONNEL_SECURE_CIS05_PILOT:false,CU:{l:'admin',appRole:'superadmin'},
    _rcCanWriteStationConfig:()=>true,_rcCanWriteTeamPiquetConfig:()=>false,_rcSyncScopeCaserne:()=> 'CIS01',isSuperAdmin:()=>true};
  vm.createContext(ctx);vm.runInContext(source.slice(a,b),ctx);
  assert.equal(ctx._rcRowWritableHere({caserne:'CIS01',type:'user',data:{_operationalExternal:true}}),false);
  assert.equal(ctx._rcRowWritableHere({caserne:'CIS01',type:'user',data:{_personnelTransferredOut:{start:'2027-01-02'}}}),false);
});
test('une file d’une autre caserne n’empêche pas d’y retourner pour la reprendre',()=>{
  const source=bundle?read('app.js'):read('modules/15-storage-js.js'),a=source.indexOf('function _verSyncBusyOrPending(){'),b=source.indexOf('function _verAutoContextSafe(',a);
  const ctx={_rcPendingDirty:new Set(['CIS02__iv__draft']),_rcPendingIdInScope:id=>id.startsWith('CIS01__'),CU:null};
  vm.createContext(ctx);vm.runInContext(source.slice(a,b),ctx);
  assert.equal(ctx._verSyncBusyOrPending(),true,'une actualisation ou déconnexion reste protégée');
  assert.equal(ctx._verSyncBusyOrPending(true),false,'le retour à la caserne du brouillon reste possible');
  ctx._rcPendingDirty.add('CIS01__iv__draft');assert.equal(ctx._verSyncBusyOrPending(true),true,'la caserne active doit être sauvegardée avant de la quitter');
});
