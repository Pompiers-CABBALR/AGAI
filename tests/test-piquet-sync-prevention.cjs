const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {harness,clone,week,other,id}=require('./helpers/piquet-sync-harness.cjs');
const root=path.join(__dirname,'..');
for(const file of ['modules/17-animal-js.js','app.js']){
 const source=fs.readFileSync(path.join(root,file),'utf8');
 for(const role of ['agent','administrateur_caserne','superadmin'])for(const active of [false,true]){
  test(file+': responsable '+role+', mode admin '+active+' : enregistrement ciblé sans UPSERT',async()=>{
   const h=harness(source,{role,active}),before=clone(h.server().data);
   await h.edit(d=>d.piquets[week].push({id:'new'}));
   const r=await h.send();assert.equal(r.failures.length,0);assert.equal(r.succeeded.length,1);
   assert.equal(h.requests.length,1);assert.equal(h.requests[0].url,'/rpc/piquets');
   assert.equal(h.requests[0].body.p_expected.length,1);assert.equal(h.server().data.piquets[week].length,2);
   const after=clone(h.server().data);after.piquets[week]=before.piquets[week];assert.deepEqual(after,before);
   assert.equal(h.c.pending.CIS05__lead,undefined);
   assert.equal(h.c._rcCanWriteFullStationConfig(),role!=='agent'&&active);
  });
 }
 test(file+': expiration du mode admin après la saisie conserve la voie ciblée',async()=>{
  const h=harness(source,{role:'superadmin',active:true});await h.edit(d=>d.piquets[week].push({id:'new'}));h.options.active=false;
  assert.equal((await h.send()).failures.length,0);assert.equal(h.requests[0].url,'/rpc/piquets');
 });
 test(file+': admin non responsable conserve les écritures de configuration autorisées',async()=>{
  const h=harness(source,{role:'administrateur_caserne',active:true,lead:false});
  await h.edit(d=>{d.astrConfig.weekStartHour=8;});assert.equal((await h.send()).failures.length,0);assert.equal(h.requests[0].url,'/records');
 });
 test(file+': modifications de validation ou journal d’une feuille officielle gardent la voie admin',async()=>{
  const h=harness(source,{role:'superadmin',active:true});await h.edit(d=>{d.piquetsValidated[week]=true;d.disposValidated[week]=true;d.piquets._log={saved:'journal'};});
  assert.equal((await h.send()).failures.length,0);assert.equal(h.requests[0].url,'/records');
 });
 test(file+': réponse perdue après COMMIT et nouvelle édition : reprise sans faux conflit',async()=>{
  let lost=true;const h=harness(source,{afterCommit:()=>{if(lost){lost=false;throw Error('response lost');}}});
  await h.edit(d=>d.piquets[week].push({id:'second'}));assert.equal((await h.send()).failures[0].status,0);
  await h.edit(d=>d.piquets[week].push({id:'third'}));const r=await h.send();assert.equal(r.failures.length,0);
  assert.deepEqual(h.server().data.piquets[week].map(p=>p.id),['initial','second','third']);assert.equal(h.requests[1].body.p_expected.length,2);
 });
 test(file+': quota localStorage et redémarrage : feuille, base et tentative restaurées depuis IDB',async()=>{
  const h=harness(source,{quota:true,afterCommit:()=>{throw Error('response lost');}});await h.edit(d=>d.piquets[week].push({id:'second'}));await h.send();
  const re=harness(source,{quota:true,entries:h.entries});re.setServer(h.server());const rows=await re.c._rcOutboxGetRows();
  re.c.CASERNE_DATA.CIS05=clone(rows[0].data);assert.equal(re.c.pending.CIS05__lead.weeks[week].expected.length,1);assert.equal(re.c.pending.CIS05__lead.weeks[week].attempt.length,2);
  await re.edit(d=>d.piquets[week].push({id:'third'}));assert.equal((await re.send()).failures.length,0);assert.equal(re.server().data.piquets[week].length,3);
 });
 test(file+': panne avant envoi et stockage non confirmé n’effacent aucune saisie',async()=>{
  const h=harness(source,{offline:true});await h.edit(d=>d.piquets[week].push({id:'second'}));const before=clone(h.server());
  assert.equal((await h.send()).failures[0].status,0);assert.deepEqual(h.server(),before);assert.equal(h.entries.get(id).row.data.piquets[week].length,2);
  h.options.offline=false;h.failStorage();assert.equal((await h.send()).failures[0].status,0);assert.deepEqual(h.server(),before);assert.equal(h.c.pending.CIS05__lead.weeks[week].expected.length,1);
 });
 test(file+': localStorage ancien et IDB plus récent : la tentative confirmée durable fait foi',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'second'}));
  const stale=new Map(h.storage);h.options.afterCommit=()=>{throw Error('response lost');};await h.send();
  const re=harness(source,{storage:stale,entries:h.entries});re.setServer(h.server());const rows=await re.c._rcOutboxGetRows();re.c.CASERNE_DATA.CIS05=clone(rows[0].data);
  assert.equal(re.c.pending.CIS05__lead.weeks[week].attempt.length,2);await re.edit(d=>d.piquets[week].push({id:'third'}));assert.equal((await re.send()).failures.length,0);
 });
 test(file+': confirmation durable retire un ancien suivi localStorage sans effacer une nouvelle édition',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'second'}));const stale=new Map(h.storage);assert.equal((await h.send()).failures.length,0);
  const re=harness(source,{storage:stale,entries:h.entries});const rows=await re.c._rcOutboxGetRows();assert.equal(re.c.pending.CIS05__lead,undefined);
  re.c.CASERNE_DATA.CIS05=clone(rows[0].data);await re.edit(d=>d.piquets[week].push({id:'newer'}));const expected=clone(re.c.pending.CIS05__lead);
  await re.c._rcOutboxGetRows();assert.deepEqual(clone(re.c.pending.CIS05__lead),expected);
 });
 test(file+': édition pendant la réponse : seule la version envoyée est confirmée',async()=>{
  let once=true;const h=harness(source,{afterCommit:async()=>{if(once){once=false;await h.edit(d=>d.piquets[week].push({id:'third'}));}}});
  await h.edit(d=>d.piquets[week].push({id:'second'}));const first=await h.send();assert.equal(first.failures.length,0);assert.equal(first.succeeded[0].data.piquets[week].length,2);
  assert.equal(h.c.CASERNE_DATA.CIS05.piquets[week].length,3);assert.equal(h.c.pending.CIS05__lead.weeks[week].expected.length,2);assert.equal(h.entries.get(id).row.data.piquets[week].length,3);
  assert.equal((await h.send()).failures.length,0);assert.equal(h.server().data.piquets[week].length,3);
 });
 test(file+': nouvelle saisie après un acquittement et quota localStorage ne réutilise pas une vieille base',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'second'}));const stale=new Map(h.storage);await h.send();
  const re=harness(source,{storage:stale,quota:true});re.setServer(h.server());re.c.CASERNE_DATA.CIS05=clone(h.server().data);
  await re.edit(d=>d.piquets[week].push({id:'third'}));assert.equal(re.c.pending.CIS05__lead.weeks[week].expected.length,2);assert.equal((await re.send()).failures.length,0);
 });
 test(file+': conflit réel même semaine : serveur intact, saisie durable, pas de relance en boucle',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'mine'}));const remote=h.server();remote.data.piquets[week].push({id:'colleague'});
  const before=clone(remote);const r=await h.send();assert.equal(r.failures[0].detail,'AGAI_PIQUET_REVISION_CONFLICT');h.c._rcDeferFailedRow(r.failures[0]);
  assert.equal(h.c._rcConfigRecoveryHeld(id),true);assert.equal(h.c._rcIsDeferred(id),true);assert.equal(h.requests.length,0);assert.deepEqual(h.server(),before);assert.equal(h.entries.get(id).row.data.piquets[week].at(-1).id,'mine');
 });
 test(file+': course après lecture : le contrôle atomique serveur refuse la feuille périmée',async()=>{
  const h=harness(source,{beforeRpc:({server})=>server.data.piquets[week].push({id:'concurrent'})});await h.edit(d=>d.piquets[week].push({id:'mine'}));
  const r=await h.send();assert.match(r.failures[0].detail,/REVISION_CONFLICT/);assert.equal(h.server().data.piquets[week].at(-1).id,'concurrent');assert.equal(h.entries.get(id).row.data.piquets[week].at(-1).id,'mine');
 });
 test(file+': autre semaine remplacée et validation indépendante : aucun écrasement',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'mine'}));h.server().data.piquets[other]=[{id:'colleague'}];h.server().data.piquets._replacementRevision=2;h.server().data.disposValidated[other]=false;
  assert.equal((await h.c._rcProtectStationConfigRows([h.row()])).length,1);assert.equal((await h.send()).failures.length,0);
  assert.equal(h.server().data.piquets[other][0].id,'colleague');assert.equal(h.server().data.piquets._replacementRevision,2);assert.equal(h.server().data.disposValidated[other],false);
 });
 test(file+': ordre différent des 78 créneaux : reçu reconnu sans réécriture, membres inchangés',async()=>{
  const h=harness(source);await h.edit(d=>{d.piquets[week]=Array.from({length:78},(_,i)=>({id:'slot-'+i,membres:[{login:'a'},{login:'b'}]}));});
  h.server().data.piquets[week]=clone(h.c.CASERNE_DATA.CIS05.piquets[week]).reverse();const before=clone(h.server());
  assert.equal((await h.send()).failures.length,0);assert.equal(h.requests.length,0);assert.deepEqual(h.server(),before);
  const reorder=clone(h.row());reorder.data.piquets[week][0].membres.reverse();assert.notEqual(h.c._rcSyncSignature(reorder),h.c._rcSyncSignature(h.row()));
 });
 test(file+': plusieurs semaines dont une déjà reçue : reprise des seules semaines restantes',async()=>{
  let count=0;const h=harness(source,{afterCommit:()=>{if(++count===2)throw Error('lost');}});
  await h.edit(d=>{d.piquets[week].push({id:'one'});d.piquets[other].push({id:'two'});});assert.equal((await h.send()).failures.length,1);
  assert.equal(h.c.pending.CIS05__lead.weeks[week],undefined);assert.ok(h.c.pending.CIS05__lead.weeks[other]);
  assert.equal((await h.send()).failures.length,0);assert.equal(h.requests.length,2);assert.equal(h.server().data.piquets[week].length,2);assert.equal(h.server().data.piquets[other].length,2);
 });
 test(file+': vider explicitement un brouillon transmet un tableau vide, sans modifier les validations',async()=>{
  const h=harness(source);await h.edit(d=>{d.piquets[week]=[];});assert.equal((await h.send()).failures.length,0);assert.deepEqual(h.server().data.piquets[week],[]);assert.deepEqual(h.server().data.piquetsValidated,{});
 });
 test(file+': validation faite sur un autre appareil interdit la reprise automatique',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'mine'}));h.server().data.piquetsValidated[week]=true;const before=clone(h.server());
  assert.match((await h.send()).failures[0].detail,/ALREADY_VALIDATED/);assert.deepEqual(h.server(),before);assert.equal(h.requests.length,0);
 });
 test(file+': ancien refus de droits avec base durable connue : déblocage sûr',async()=>{
  const h=harness(source,{role:'superadmin'});await h.edit(d=>d.piquets[week].push({id:'mine'}));h.c._rcDeferFailedRow({row:h.row(),status:400,detail:'AGAI_WRITE_FORBIDDEN'});
  const rows=await h.c._rcReconcileOutboxWithRemote([h.server()],[h.row()]);assert.equal(rows.length,1);assert.equal(h.c._rcConfigRecoveryHeld(id),false);assert.equal((await h.send()).failures.length,0);
 });
 test(file+': ancien refus sans base connue : jamais de remplacement automatique',async()=>{
  const h=harness(source,{role:'superadmin'});h.c.CASERNE_DATA.CIS05.piquets[week].push({id:'legacy'});h.c._rcDeferFailedRow({row:h.row(),status:400,detail:'AGAI_WRITE_FORBIDDEN'});
  await h.c._rcReconcileOutboxWithRemote([h.server()],[h.row()]);assert.equal(h.c._rcConfigRecoveryHeld(id),true);assert.match((await h.send()).failures[0].detail,/REQUIRES_REVIEW/);assert.equal(h.requests.length,0);
 });
 test(file+': autre titulaire : métadonnées et accusé ne sont jamais repris',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'mine'}));h.c.CU={l:'other',appRole:'agent'};await h.c._rcOutboxGetRows();assert.equal(h.c.pending.CIS05__other,undefined);
  assert.match((await h.send()).failures[0].detail,/REQUIRES_REVIEW/);assert.equal(h.requests.length,0);
 });
 test(file+': une saisie ne rend pas artificiellement plus récent le suivi d’un autre titulaire',async()=>{
  const h=harness(source);h.c.pending.CIS06__other={version:42,weeks:{[week]:{expected:[]}},otherBaseline:'other'};
  await h.edit(d=>d.piquets[week].push({id:'mine'}));assert.equal(h.c.pending.CIS06__other.version,42);assert.equal((await h.send()).failures.length,0);assert.equal(h.c.pending.CIS06__other.version,42);
 });
 test(file+': réception confirmant un ancien instantané ne retire pas une nouvelle édition',async()=>{
  const h=harness(source);const old=h.row();h.server().data=clone(old.data);await h.edit(d=>d.piquets[week].push({id:'new'}));
  const rows=await h.c._rcReconcileOutboxWithRemote([h.server()],[old]);assert.equal(rows.length,1);assert.equal(h.c._rcPendingDirty.has(id),true);assert.equal(h.entries.get(id).row.data.piquets[week].length,2);
 });
 test(file+': arbitrage responsable : sauvegarde avant reprise ciblée, autres semaines et validations conservées',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'mine'}));h.server().data.piquets[week].push({id:'theirs'});h.c._rcDeferFailedRow((await h.send()).failures[0]);
  const before=clone(h.server());await h.c._rcResumeReviewedPiquets(h.stage());assert.deepEqual(h.server(),before);assert.equal(h.events.includes('backup'),true);assert.equal(h.c._rcConfigRecoveryHeld(id),false);
  assert.equal((await h.send()).failures.length,0);assert.equal(h.server().data.piquets[week].at(-1).id,'mine');assert.deepEqual(h.server().data.piquets[other],before.data.piquets[other]);assert.deepEqual(h.server().data.piquetsValidated,before.data.piquetsValidated);
 });
 for(const kind of ['backup','server','validated'])test(file+': arbitrage interrompu ('+kind+') conserve les deux feuilles',async()=>{
  const h=harness(source);await h.edit(d=>d.piquets[week].push({id:'mine'}));h.server().data.piquets[week].push({id:'theirs'});h.c._rcDeferFailedRow((await h.send()).failures[0]);const stage=h.stage();
  if(kind==='backup')h.options.backupFail=true;if(kind==='server')h.server().data.piquets[week].push({id:'latest'});if(kind==='validated'){h.server().data.piquetsValidated[week]=true;stage.remote=clone(h.server());}
  const before=clone(h.server());await assert.rejects(h.c._rcResumeReviewedPiquets(stage));assert.deepEqual(h.server(),before);assert.equal(h.c._rcConfigRecoveryHeld(id),true);assert.equal(h.entries.get(id).row.data.piquets[week].at(-1).id,'mine');
 });
}
