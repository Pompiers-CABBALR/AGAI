const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const auth=read(process.env.AGAI_TEST_BUNDLE?'app.js':'modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js');
const helpers=auth.slice(auth.indexOf('function isInterventionComptabilisee('),auth.indexOf('function statsCommunesIntervenuesEnPremier('));
const stats=read(process.env.AGAI_TEST_BUNDLE?'app.js':'modules/14-stats-js.js');
function statsContext(){const c={NAT:[{l:'Nid de frelons asiatiques',i:'🐝'},{l:"Essaim d'abeilles",i:'🐝'},{l:'Sauvetage',i:'🚒'}],stAnnee:2026,stMois:0,IVS:[],PILP_IVS:[],statsInterventionInPeriod:(iv,prefix)=>iv.h.startsWith(prefix)};vm.createContext(c);vm.runInContext(helpers+stats.slice(stats.indexOf('function getStIvs(){'),stats.indexOf('function canViewDetailedStatistics(){')),c);return c;}
test('les PILP dédiées et sur place ont une catégorie distincte, sans copies techniques ni renforts',()=>{
 const c=statsContext(),base={s:'terminee',h:'20261228',n:'Nid de frelons asiatiques'};
 const normal={...base,id:'normal'},onsite={...base,id:'onsite',_pilpSurPlace:true,n:'Nid de frelons asiatiques — PILP'},dedicated={...base,id:'dedicated'};
 c.IVS=[normal,onsite,{...base,id:'archive',_isPilip:true},{...base,id:'alias',_lienPilpSourceId:'dedicated'},dedicated,{...base,id:'renfort',_isRenfort:true}];c.PILP_IVS=[dedicated,{...base,id:'pending',s:'en-cours'}];
 const before=JSON.stringify([c.IVS,c.PILP_IVS]),rows=c.getStIvs();assert.equal(rows.length,3);assert.equal(rows.filter(x=>x.n==='Nid de frelons asiatiques — PILP').length,2);assert.equal(JSON.stringify([c.IVS,c.PILP_IVS]),before);
 const originalNatures=JSON.stringify(c.NAT);
 assert.deepEqual(Array.from(c.statsInterventionNatures(),x=>x.l),['Nid de frelons asiatiques','Nid de frelons asiatiques — PILP',"Essaim d'abeilles",'Sauvetage']);assert.equal(c.NAT.length,3);assert.equal(c.statsInterventionNatures()[1].label,'Nid de frelons asiatiques - PILP');assert.equal(JSON.stringify(c.NAT),originalNatures);
});
test('la date et le mois restent filtrés, avec deux passages réels conservés pour un même appel',()=>{
 const c=statsContext(),base={s:'terminee',n:'Nid de frelons asiatiques',_numApl:'APL_2026_000777'};
 c.IVS=[{...base,id:'recon',h:'20261101'}];c.PILP_IVS=[{...base,id:'traitement',h:'20261201'},{...base,id:'later',h:'20270101'}];assert.equal(c.getStIvs().length,2);c.stMois=12;assert.equal(c.getStIvs().length,1);c.stAnnee=2027;c.stMois=0;assert.equal(c.getStIvs().length,1);
});
const operations=read(process.env.AGAI_TEST_BUNDLE?'app.js':'modules/08-interventions-js.js'),onsite=operations.slice(operations.indexOf('function pilpOnsiteCrewLogins('),operations.indexOf('function reclasser('));
function ui(){
 const iv={id:'onsite',s:'en-cours',n:'Nid de guêpes',agr:'chief',_serverRevision:7,_hDebut:'09:00',_equipage1:[{login:'chief',role:'ca'},{login:'shooter',role:'eq'}]};
 const e={'pilp-onsite-shooter':{value:'shooter'},'pilp-onsite-equipment':{checked:true},'pilp-onsite-confirm':{disabled:false}},calls=[],toasts=[];
 const c={CU:{l:'chief',caserneId:'CIS05'},CURRENT_CASERNE_ID:'CIS05',USERS:[{l:'chief',rights:["Chef d'agrès"]},{l:'shooter',rights:['Tireur PILP']}],navigator:{onLine:true},USE_RECORDS:true,SB_URL:'https://example.test',SB_KEY:'public-fixture',Set,Promise,
 document:{getElementById:id=>e[id]||null},interventionById:()=>iv,isPilpIntervention:()=>false,canCurrentUserManageOperationalOptions:()=>true,personnelCanOperate:u=>!u.inactive,
 _agaiAuthAccessToken:()=> 'fictitious-token',_rcPendingCountInScope:()=>0,_rcId:(s,t,id)=>s+'__'+t+'__'+id,aplCreationActionKey:()=> '11111111-1111-4111-8111-111111111111',clearAplCreationActionKey:()=>calls.push('clear'),showToast:(m,l)=>toasts.push([m,l]),
 _agaiAuthFetchWithTimeout:async(url,options)=>{calls.push({url,options});return{ok:true,json:async()=>({ok:true,id:'CIS05__iv__onsite'})};},_rcPull:async()=>{calls.push('pull');return true;},cM:()=>calls.push('close'),refreshOperationalInterventionViews:()=>calls.push('refresh'),rAccueil:()=>calls.push('home'),oM:id=>calls.push(['open',id])};
 vm.createContext(c);vm.runInContext(onsite,c);return{c,iv,e,calls,toasts};
}
test('l’option exige un responsable autorisé et un tireur actif dans l’équipage actuel',()=>{
 const h=ui();assert.equal(h.c.canReclassifyPilpOnsite(h.iv),true);h.iv._equipage1=[{login:'chief'}];h.iv._releves=[{nouvelEquipage:[{login:'shooter'}]}];assert.equal(h.c.canReclassifyPilpOnsite(h.iv),false);
 h.iv._equipage2=[{login:'shooter'}];assert.equal(h.c.canReclassifyPilpOnsite(h.iv),true);h.iv._equipage2[0].hRetour='10:00';assert.equal(h.c.canReclassifyPilpOnsite(h.iv),false);
 h.iv._equipage2[0].hRetour='';h.c.USERS[1].inactive=true;assert.equal(h.c.canReclassifyPilpOnsite(h.iv),false);h.c.USERS[1].inactive=false;h.c.canCurrentUserManageOperationalOptions=()=>false;assert.equal(h.c.canReclassifyPilpOnsite(h.iv),false);
});
test('aucune requête hors ligne, avec saisies non synchronisées ou sans confirmation du matériel',async()=>{
 const h=ui();h.e['pilp-onsite-equipment'].checked=false;await h.c.confirmPilpOnsiteReclassification('onsite');h.e['pilp-onsite-equipment'].checked=true;h.c.navigator.onLine=false;await h.c.confirmPilpOnsiteReclassification('onsite');h.c.navigator.onLine=true;h.c._rcPendingCountInScope=()=>1;await h.c.confirmPilpOnsiteReclassification('onsite');assert.equal(h.calls.length,0);
});
test('le serveur reçoit l’id existant, le tireur et la révision, sans modification optimiste ni double envoi',async()=>{
 const h=ui(),before=JSON.stringify(h.iv);let release;
 h.c._agaiAuthFetchWithTimeout=async(url,options)=>{h.calls.push({url,options});return new Promise(r=>release=r);};
 const pending=h.c.confirmPilpOnsiteReclassification('onsite');await h.c.confirmPilpOnsiteReclassification('onsite');assert.equal(h.calls.length,1);assert.equal(JSON.stringify(h.iv),before);
 const payload=JSON.parse(h.calls[0].options.body);assert.equal(payload.p_record_id,'CIS05__iv__onsite');assert.equal(payload.p_shooter,'shooter');assert.equal(payload.p_expected_revision,7);assert.equal(payload.p_equipment_available,true);
 release({ok:true,json:async()=>({ok:true,id:'CIS05__iv__onsite'})});await pending;assert.ok(h.calls.includes('pull'));assert.equal(h.e['pilp-onsite-confirm'].disabled,false);
});
test('un refus ne modifie pas la fiche et une réponse tardive ne rouvre pas celle d’une ancienne session',async()=>{
 const h=ui(),before=JSON.stringify(h.iv);h.c._agaiAuthFetchWithTimeout=async()=>({ok:false,json:async()=>({message:'AGAI_PILP_ONSITE_CHANGED'})});await h.c.confirmPilpOnsiteReclassification('onsite');assert.equal(JSON.stringify(h.iv),before);assert.match(h.toasts[0][0],/fiche a changé/);
 let release;h.c._agaiAuthFetchWithTimeout=async()=>new Promise(r=>release=r);const pending=h.c.confirmPilpOnsiteReclassification('onsite');h.c.CU={l:'other',caserneId:'CIS05'};release({ok:true,json:async()=>({ok:true,id:'CIS05__iv__onsite'})});await pending;assert.ok(!h.calls.includes('pull'));assert.ok(!h.calls.includes('close'));
});
