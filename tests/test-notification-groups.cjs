const test=require('node:test'),assert=require('node:assert/strict');
const {harness,fixture}=require('./helpers/notifications-ui-harness.cjs');
const rows=()=>[fixture(1,'week_validation_reminder'),fixture(2,'piquet_validation_reminder')];
test('semaine et piquets : une carte, une non-lue, un badge et la semaine explicitement indiquée',async()=>{
 const h=harness({rows:rows()});await h.c.agaiNotificationsInboxLoad();
 assert.equal(h.c.agaiNotificationRows(h.c.agaiNotificationsState()).length,1);
 assert.equal(h.e['acc-notifications-button-count'].textContent,'1');assert.equal(h.messages.at(-1).count,1);
 const html=h.e['acc-notifications'].innerHTML;assert.equal((html.match(/<article /g)||[]).length,1);
 assert.match(html,/Validation de la semaine et des piquets/);assert.match(html,/28\/12\/2026/);assert.match(html,/03\/01\/2027/);
 assert.equal(h.calls.filter(c=>c[0]==='mark_read').length,0);
});
test('deux semaines, deux casernes et des dates invalides ne fusionnent jamais par accident',async()=>{
 const source=rows();source[1].event.details.week_key='20270104';
 source.push({...fixture(3,'week_validation_reminder'),event:{event_type:'week_validation_reminder',caserne_id:'CIS06',details:{week_key:'20261228'}}});
 source.push({...fixture(4,'week_validation_reminder'),event:{event_type:'week_validation_reminder',caserne_id:'CIS05',details:{week_key:'20260230'}}});
 source.push({...fixture(5,'piquet_validation_reminder'),event:{event_type:'piquet_validation_reminder',caserne_id:'CIS05',details:{week_key:'20260230'}}});
 const h=harness({rows:source});await h.c.agaiNotificationsInboxLoad();assert.equal(h.c.agaiNotificationRows(h.c.agaiNotificationsState()).length,5);
});
test('les interventions et demandes gardent chacune leur action même dans une seule rubrique',async()=>{
 const h=harness({rows:[fixture(1,'intervention_pending'),fixture(2,'intervention_pending'),fixture(3,'astreinte_change_requested'),fixture(4,'unknown_type')]});
 await h.c.agaiNotificationsInboxLoad();assert.equal(h.c.agaiNotificationRows(h.c.agaiNotificationsState()).length,4);
 assert.match(h.e['agai-notifications-inbox'].innerHTML,/Interventions et PILP/);assert.match(h.e['agai-notifications-inbox'].innerHTML,/Autres notifications/);
});
test('le dépliage des rubriques est indépendant entre accueil et historique, sans lecture ni requête',async()=>{
 const h=harness({rows:rows()});await h.c.agaiNotificationsInboxLoad();const before=h.calls.length;
 h.c.agaiNotificationsToggleCategory('home','validation');assert.match(h.e['acc-notifications'].innerHTML,/aria-expanded="true" aria-controls="agai-notification-group-home-validation"/);
 assert.match(h.e['agai-notifications-inbox'].innerHTML,/aria-expanded="false" aria-controls="agai-notification-group-inbox-validation"/);
 await h.c.agaiNotificationsInboxLoad();assert.match(h.e['acc-notifications'].innerHTML,/aria-expanded="true" aria-controls="agai-notification-group-home-validation"/);
 h.c.agaiNotificationsToggleCategory('home','validation');assert.match(h.e['acc-notifications'].innerHTML,/aria-expanded="false" aria-controls="agai-notification-group-home-validation"/);
 assert.equal(h.calls.length,before+1);assert.equal(h.calls.filter(c=>c[0]==='mark_read').length,0);
});
test('lire une carte de validation marque ses deux rappels après confirmation et met tous les compteurs à zéro',async()=>{
 const h=harness({rows:rows()});await h.c.agaiNotificationsInboxLoad();await h.c.agaiNotificationsMarkRead(2);
 assert.deepEqual(h.calls.filter(c=>c[0]==='mark_read').map(c=>c[1].eventId).sort(),[1,2]);
 assert.equal(h.e['agai-notifications-count'].textContent,'0');assert.equal(h.messages.at(-1).count,0);
 assert.equal(h.c.agaiNotificationRows(h.c.agaiNotificationsState()).length,1);assert.equal((h.e['agai-notifications-inbox'].innerHTML.match(/<article /g)||[]).length,1);
});
test('une lecture partiellement refusée conserve le rappel non confirmé dans le groupe',async()=>{
 const h=harness({rows:rows()});await h.c.agaiNotificationsInboxLoad();
 h.c.agaiNotificationCall=async(action,data)=>{if(action==='mark_read'&&data.eventId===1)throw Error('Lecture refusée');return {};};
 await h.c.agaiNotificationsMarkRead(2);const state=h.c.agaiNotificationsState();
 assert.equal(state.rows.find(r=>r.event_id===1).read_at,null);assert.ok(state.rows.find(r=>r.event_id===2).read_at);
 assert.equal(h.e['agai-notifications-count'].textContent,'1');assert.match(h.e['acc-notifications'].innerHTML,/agaiNotificationConsult\(1\)/);
});
test('un nouveau rappel reçu pendant la lecture du groupe reste non lu',async()=>{
 const h=harness({rows:rows()});await h.c.agaiNotificationsInboxLoad();let release,first=true;
 h.c.agaiNotificationCall=async action=>{if(action==='mark_read')return {};if(first){first=false;return new Promise(resolve=>release=resolve);}throw Error('offline');};
 const poll=h.c.agaiNotificationsInboxLoad(),mark=h.c.agaiNotificationsMarkRead(2);
 release({inbox:[...rows(),fixture(3,'week_validation_reminder')]});await poll;await mark;
 const state=h.c.agaiNotificationsState();assert.ok(state.rows.find(r=>r.event_id===1).read_at);assert.ok(state.rows.find(r=>r.event_id===2).read_at);assert.equal(state.rows.find(r=>r.event_id===3).read_at,null);
 assert.equal(h.e['agai-notifications-count'].textContent,'1');
});
test('changer de compte entre les deux lectures annule les actions restantes du précédent compte',async()=>{
 const h=harness({rows:rows()});await h.c.agaiNotificationsInboxLoad();const calls=[];
 h.c.agaiNotificationCall=async(action,data)=>{calls.push([action,data]);h.c.CU={l:'autre'};h.c.agaiNotificationsState();return {};};
 await h.c.agaiNotificationsMarkRead(2);assert.equal(calls.length,1);assert.equal(h.c.agaiNotificationsState().rows.length,0);assert.equal(h.e['agai-notifications-count'].textContent,'0');
});
test('consulter le groupe ouvre les piquets de la bonne semaine sans changer ni valider la feuille',async()=>{
 const h=harness({rows:rows()});const piquets={20261228:[{id:'unchanged'}]};h.c.PIQUETS=piquets;
 h.c.saveData=h.c.validerPiquets=()=>{throw Error('Aucune écriture de planning autorisée');};
 await h.c.agaiNotificationsInboxLoad();await h.c.agaiNotificationConsult(2);
 assert.equal(h.c.astrPiquetWeek,1);assert.ok(h.calls.some(c=>c[0]==='astr'&&c[1]==='piquets'));assert.equal(piquets['20261228'][0].id,'unchanged');
 assert.deepEqual(h.calls.filter(c=>c[0]==='mark_read').map(c=>c[1].eventId).sort(),[1,2]);
});
test('archivage à 30 jours après lecture : frontière exacte, non-lues et horodatages incertains conservés',async()=>{
 const now='2027-02-01T12:00:00Z',cutoff=Date.parse(now)-30*86400000;
 const data=[{...fixture(1),read_at:new Date(cutoff-1).toISOString()},
  {...fixture(2),read_at:new Date(cutoff).toISOString()},
  {...fixture(3),read_at:null,created_at:'2025-01-01T00:00:00Z'},
  {...fixture(4),read_at:'unknown-date'}];
 const h=harness({rows:data,now});await h.c.agaiNotificationsInboxLoad();
 assert.equal(h.c.agaiNotificationRows(h.c.agaiNotificationsState()).length,3);assert.equal(h.e['agai-notifications-count'].textContent,'1');
 assert.doesNotMatch(h.e['agai-notifications-inbox'].innerHTML,/agaiNotificationConsult\(1\)/);assert.match(h.e['agai-notifications-inbox'].innerHTML,/anciennes notifications lues/);
 const before=h.calls.length;h.c.agaiNotificationsToggleArchive();assert.equal(h.c.agaiNotificationRows(h.c.agaiNotificationsState()).length,4);assert.equal(h.calls.length,before);
 assert.match(h.e['agai-notifications-inbox'].innerHTML,/agaiNotificationConsult\(1\)/);h.c.agaiNotificationsToggleArchive();assert.equal(h.c.agaiNotificationsState().rows.length,4);
});
test('une carte partiellement lue reste non lue et une nouvelle session replie rubriques et archives',async()=>{
 const h=harness({rows:[fixture(1,'week_validation_reminder',true),fixture(2,'piquet_validation_reminder')]});await h.c.agaiNotificationsInboxLoad();
 assert.equal(h.e['agai-notifications-count'].textContent,'1');h.c.agaiNotificationsToggleCategory('inbox','validation');h.c.agaiNotificationsToggleArchive();h.c.CU={l:'nouveau'};
 const state=h.c.agaiNotificationsState();assert.equal(state.showArchived,undefined);assert.equal(state.expandedCategories,undefined);assert.equal(state.rows.length,0);
});
