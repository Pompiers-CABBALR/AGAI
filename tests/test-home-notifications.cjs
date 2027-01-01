const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const {harness,fixture}=require('./helpers/notifications-ui-harness.cjs');

test('l’accueil replie les seules notifications non lues au-dessus des rapports, sans requête ni lecture au dépliage',async()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.ok(html.indexOf('id="acc-notifications"')<html.indexOf('id="acc-rapports"'));
  const h=harness({rows:[fixture(5,'dispo_reminder',true),fixture(1),fixture(3),fixture(2)]});
  await h.c.agaiNotificationsInboxLoad();
  const home=h.e['acc-notifications'].innerHTML;
  assert.equal(h.e['acc-notifications-button-count'].textContent,'3');assert.match(home,/Historique/);
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'false');assert.match(home,/id="acc-notifications-list" hidden/);
  assert.deepEqual([...home.matchAll(/agaiNotificationConsult\((\d+)\)/g)].map(m=>Number(m[1])),[3,2,1]);
  assert.match(h.e['agai-notifications-inbox'].innerHTML,/agaiNotificationConsult\(5\)/);
  assert.equal(h.e['agai-notifications-count'].textContent,'3');
  assert.equal(h.calls.filter(c=>c[0]==='mark_read').length,0);
  h.c.agaiNotificationsToggleHome();
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'true');
  assert.equal(h.e['acc-notifications-toggle'].focused,true);
  for(let i=0;i<20;i++)h.c.agaiNotificationsHomeLoad();
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'true');
  h.c.agaiNotificationsToggleHome();
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'false');
  assert.equal(h.calls.filter(c=>c[0]==='inbox').length,1);
  assert.equal(h.intervals.length,1);assert.equal(h.intervals[0].delay,120000);
});
test('les titres et noms affichés sont échappés et les états vide ou indisponible sont lisibles',async()=>{
  const row=fixture(1,'common_event_reminder');row.event.details.title='<img src=x onerror=alert(1)>';
  const h=harness({rows:[row]});h.c.CASERNES[0].nom='<svg onload=alert(2)>';
  await h.c.agaiNotificationsInboxLoad();
  assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/<img|<svg/);
  assert.match(h.e['acc-notifications'].innerHTML,/&lt;img/);
  h.setRows([]);await h.c.agaiNotificationsInboxLoad();
  assert.match(h.e['acc-notifications'].innerHTML,/Aucune notification non lue/);
  h.c.agaiNotificationCall=async()=>{h.calls.push(['failed-inbox']);throw Error('private server detail');};
  await h.c.agaiNotificationsInboxLoad();
  for(let i=0;i<20;i++)h.c.agaiNotificationsHomeLoad();
  assert.match(h.e['acc-notifications'].innerHTML,/Actualisation indisponible/);
  assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/private server detail/);
  assert.equal(h.calls.filter(c=>c[0]==='failed-inbox').length,1);
});
test('un compte différent ou une déconnexion annule les anciennes réponses, y compris pour le badge',async()=>{
  const h=harness();let release;
  h.c.agaiNotificationCall=()=>new Promise(resolve=>{release=resolve;});
  const old=h.c.agaiNotificationsInboxLoad();
  h.c.CU={l:'autre.test'};
  h.c.agaiNotificationCall=async()=>({inbox:[fixture(2)]});
  await h.c.agaiNotificationsInboxLoad();
  release({inbox:[fixture(1,'pilp_pending')]});await old;
  assert.match(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(2\)/);
  assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/PILP/);
  h.c.CU=null;h.c.agaiNotificationsHomeLoad();
  assert.equal(h.e['acc-notifications'].hidden,true);assert.equal(h.e['acc-notifications'].innerHTML,'');
  await Promise.resolve();
  assert.equal(h.messages.at(-1).count,0);
});
test('marquer une notification utilise son eventId et rafraîchit les deux emplacements',async()=>{
  const h=harness({rows:[fixture(1),fixture(2)]});await h.c.agaiNotificationsInboxLoad();
  h.c.agaiNotificationCall=async(action,data)=>{
    h.calls.push([action,data]);return {inbox:[fixture(1,'dispo_reminder',true),fixture(2)]};
  };
  await h.c.agaiNotificationsMarkRead(1);
  assert.equal(h.calls.find(c=>c[0]==='mark_read')[1].eventId,1);
  assert.equal(h.e['agai-notifications-count'].textContent,'1');
  assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(1\)/);
  assert.match(h.e['agai-notifications-inbox'].innerHTML,/agaiNotificationConsult\(1\)/);
  await h.c.agaiNotificationsMarkRead(999);
  assert.equal(h.calls.filter(c=>c[0]==='mark_read').length,1);
});
test('un worker encore en cours d’inscription ne bloque pas la boîte de réception',{timeout:1000},async()=>{
  const h=harness({rows:[fixture(1)]});h.c.agaiNotificationWorker=()=>new Promise(()=>{});
  await h.c.agaiNotificationsInboxLoad();
  assert.match(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(1\)/);
  h.setRows([fixture(2)]);await h.c.agaiNotificationsInboxLoad();
  assert.match(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(2\)/);
});
test('consulter les trois rappels ouvre la bonne semaine et enregistre la lecture sans valider le planning',async()=>{
  for(const [type,tab] of [['dispo_reminder','dispo'],['week_validation_reminder','piquets'],['piquet_validation_reminder','piquets']]){
    const h=harness({rows:[fixture(1,type)]});await h.c.agaiNotificationsInboxLoad();
    await h.c.agaiNotificationConsult(1);
    assert.ok(h.calls.some(c=>c[0]==='tab'&&c[1]==='astreintes'));
    assert.ok(h.calls.some(c=>c[0]==='astr'&&c[1]===tab));
    assert.equal(tab==='piquets'?h.c.astrPiquetWeek:h.c.astrDispoWeek,1);
    assert.equal(h.calls.filter(c=>c[0]==='mark_read').length,1);
    assert.equal(h.calls.find(c=>c[0]==='mark_read')[1].eventId,1);
    assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(1\)/);
  }
  const h=harness({rows:[fixture(1)]});h.c.CURRENT_CASERNE_ID='CIS01';await h.c.agaiNotificationsInboxLoad();
  await h.c.agaiNotificationConsult(1);
  assert.ok(h.calls.some(c=>c[0]==='tab'&&c[1]==='params'&&c[2]==='notifications'));
  assert.equal(h.c.agaiNotificationWeekOffset('20260230'),null);
  assert.equal(h.c.agaiNotificationWeekOffset('20261229'),null);
});

test('la dernière lecture replie l’accueil, remet le compteur à zéro et conserve tout l’historique',async()=>{
  const h=harness({rows:[fixture(1),fixture(2,'dispo_reminder',true)]});await h.c.agaiNotificationsInboxLoad();
  h.c.agaiNotificationsToggleHome();await h.c.agaiNotificationsMarkRead(1);
  const home=h.e['acc-notifications'].innerHTML;
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'false');assert.match(home,/Aucune notification non lue/);
  assert.doesNotMatch(home,/<article/);assert.equal(h.e['agai-notifications-count'].textContent,'0');
  assert.match(h.e['agai-notifications-inbox'].innerHTML,/agaiNotificationConsult\(1\)/);
  assert.match(h.e['agai-notifications-inbox'].innerHTML,/agaiNotificationConsult\(2\)/);
  await Promise.resolve();assert.equal(h.messages.at(-1).count,0);
  assert.deepEqual([...new Set(h.calls.map(c=>c[0]))],['inbox','mark_read']);
});

test('une lecture refusée reste visible, mais une lecture confirmée disparaît même si le rafraîchissement échoue',async()=>{
  const h=harness({rows:[fixture(1)]});await h.c.agaiNotificationsInboxLoad();
  h.c.agaiNotificationCall=async()=>{throw Error('Indisponible');};
  await h.c.agaiNotificationsMarkRead(1);
  assert.match(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(1\)/);
  assert.equal(h.e['agai-notifications-count'].textContent,'1');
  h.c.agaiNotificationCall=async action=>{if(action==='mark_read')return {};throw Error('Indisponible');};
  await h.c.agaiNotificationsMarkRead(1);
  assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(1\)/);
  assert.equal(h.e['agai-notifications-count'].textContent,'0');
  assert.match(h.e['agai-notifications-inbox'].innerHTML,/agaiNotificationConsult\(1\)/);
  assert.match(h.e['acc-notifications'].innerHTML,/Actualisation indisponible/);
});

test('une ancienne réponse en vol ne réaffiche pas la lecture et tout marquer ne masque pas un nouvel événement',async()=>{
  const h=harness({rows:[fixture(1)]});await h.c.agaiNotificationsInboxLoad();let release,first=true;
  h.c.agaiNotificationCall=async action=>{
    if(action==='mark_read')return {};
    if(first){first=false;return new Promise(resolve=>{release=resolve;});}
    throw Error('Rafraîchissement indisponible');
  };
  const poll=h.c.agaiNotificationsInboxLoad(),mark=h.c.agaiNotificationsMarkRead();
  release({inbox:[fixture(1),fixture(2)]});await poll;await mark;
  assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(1\)/);
  assert.match(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(2\)/);
  assert.equal(h.e['agai-notifications-count'].textContent,'1');
});
test('le clic sur un bandeau attend la connexion puis ouvre le bloc sans effacer une saisie',async()=>{
  const h=harness({url:'https://example.test/AGAI/?notifications=1&autre=ok#test'});
  h.c.CU=null;h.listeners['sw:message']({data:{type:'AGAI_NOTIFICATION_OPEN'}});
  assert.equal(h.calls.filter(c=>c[0]==='tab').length,0);
  h.c.CU={l:'agent.test'};h.c.agaiNotificationsHomeLoad();
  assert.ok(h.calls.some(c=>c[0]==='tab'&&c[1]==='home'));
  assert.equal(h.e['acc-notifications'].scrolled,true);
  assert.equal(h.calls.find(c=>c[0]==='url')[1],'https://example.test/AGAI/?autre=ok#test');
  for(const editing of [{id:'tab-appel',querySelectorAll:()=>[]},
    {id:'tab-formation',querySelectorAll:()=>[{tagName:'TEXTAREA',value:'brouillon',defaultValue:''}]}]){
    h.setActive(editing);const before=h.calls.filter(c=>c[0]==='tab').length;
    h.listeners['sw:message']({data:{type:'AGAI_NOTIFICATION_OPEN'}});
    assert.equal(h.calls.filter(c=>c[0]==='tab').length,before);
  }
  h.e.mo.style.display='flex';h.setActive({id:'tab-interv',querySelectorAll:()=>[]});
  const before=h.calls.filter(c=>c[0]==='tab').length;
  h.listeners['sw:message']({data:{type:'AGAI_NOTIFICATION_OPEN'}});
  assert.equal(h.calls.filter(c=>c[0]==='tab').length,before);
});

test('le bouton affiche le nombre non lu et déplie toutes les lignes déjà chargées sans requête supplémentaire',async()=>{
  const h=harness({rows:[fixture(1),fixture(2),fixture(3),fixture(4),fixture(5),fixture(6,'dispo_reminder',true)]});
  await h.c.agaiNotificationsInboxLoad();
  assert.equal(h.e['acc-notifications-button-count'].textContent,'5');
  assert.doesNotMatch(h.e['acc-notifications'].innerHTML,/id="acc-notifications-toggle"/);
  h.c.agaiNotificationsToggleHome();
  assert.equal((h.e['acc-notifications'].innerHTML.match(/<article/g)||[]).length,5);
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'true');
  h.c.agaiNotificationsToggleHome();
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'false');
  assert.equal(h.calls.filter(c=>c[0]==='inbox').length,1);
  assert.equal(h.calls.filter(c=>c[0]==='mark_read').length,0);
});

test('zéro non-lue reste ouvrable et repliable sans masquer la proposition d’activation',async()=>{
  const h=harness();const state=h.c.agaiNotificationsState();
  Object.assign(state.device,{checked:true,status:'active',justActivated:false});await h.c.agaiNotificationsInboxLoad();
  assert.equal(h.e['acc-notifications'].hidden,true);assert.equal(h.e['acc-notifications-button-count'].textContent,'0');
  h.c.agaiNotificationsToggleHome();assert.equal(h.e['acc-notifications'].hidden,false);
  assert.equal(h.e['acc-notifications-toggle']['aria-expanded'],'true');
  h.c.agaiNotificationsToggleHome();assert.equal(h.e['acc-notifications'].hidden,true);
  Object.assign(state.device,{status:'inactive'});h.c.agaiNotificationsRender();
  assert.equal(h.e['acc-notifications'].hidden,false);assert.match(h.e['acc-notifications'].innerHTML,/Activer les notifications/);
});
