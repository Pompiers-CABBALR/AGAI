/* Seul le motif générique est visible sur l'écran verrouillé. */
const AGAI_PUSH_MOTIFS=Object.freeze({
  intervention_pending:['Intervention en attente','Une intervention attend une prise en charge dans AGAI.'],
  pilp_pending:['PILP en attente','Une intervention PILP attend une prise en charge dans AGAI.'],
  intervention_started:['Intervention en cours','Consultez le suivi dans AGAI.'],
  pilp_started:['PILP en cours','Consultez le suivi PILP dans AGAI.'],
  intervention_review:['Intervention à contrôler','Un contrôle est demandé dans AGAI.'],
  astreinte_change_requested:['Changement de disponibilité','Une demande de changement est à consulter dans AGAI.'],
  renfort_requested:['Demande de renfort','Une demande de renfort est à consulter dans AGAI.'],
  relief_requested:['Demande de relève','Une demande de relève est à consulter dans AGAI.'],
  pending_threshold:['Interventions en attente','Le seuil d’alerte configuré est atteint. Consultez AGAI.'],
  dispo_reminder:['Disponibilités à saisir','Pensez à renseigner vos disponibilités dans AGAI.'],
  week_validation_reminder:['Semaine à valider','La semaine d’astreinte attend votre validation dans AGAI.'],
  piquet_validation_reminder:['Piquets à valider','Les piquets de la semaine attendent votre validation dans AGAI.'],
  fmpa_reminder:['Rappel FMPA','Consultez la date et les informations dans AGAI.'],
  inter_uti_reminder:['Rappel manœuvre inter-UTI','Consultez la date et les informations dans AGAI.'],
  sainte_barbe_reminder:['Rappel Sainte-Barbe','Consultez la date et les informations dans AGAI.'],
  common_event_reminder:['Rappel événement','Consultez la date et les informations dans AGAI.'],
  device_test:['Test de notification','Les notifications sont activées sur cet appareil.']
});
function agaiPushMotif(data){
  try{
    const payload=data&&data.json();
    if(payload?.v===1&&typeof payload.type==='string'
      &&Object.prototype.hasOwnProperty.call(AGAI_PUSH_MOTIFS,payload.type))return AGAI_PUSH_MOTIFS[payload.type];
  }catch(_error){/* Les anciennes alertes sans contenu restent visibles. */}
  return ['Nouvelle notification','Ouvrez AGAI pour consulter votre notification.'];
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

self.addEventListener('push',event=>event.waitUntil((async()=>{
  const motif=agaiPushMotif(event.data);
  await self.registration.showNotification('AGAI — '+motif[0],{
    body:motif[1],
    icon:'assets/branding/agai-android-192-v1.png',
    badge:'assets/branding/agai-android-192-v1.png',
    data:{url:'/AGAI/?notifications=1'}
  });
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  windows.forEach(client=>client.postMessage({type:'AGAI_NOTIFICATION_NEW'}));
})()));

self.addEventListener('notificationclick',event=>event.waitUntil((async()=>{
  event.notification.close();
  const url=new URL('/AGAI/',self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=windows.find(client=>client.url.startsWith(url));
  if(existing){existing.postMessage({type:'AGAI_NOTIFICATION_OPEN'});return existing.focus();}
  return self.clients.openWindow(url+'?notifications=1');
})()));

self.addEventListener('message',event=>{
  if(event.data?.type!=='AGAI_NOTIFICATION_COUNT')return;
  const count=Number(event.data.count);
  if(!Number.isSafeInteger(count)||count<0)return;
  event.waitUntil((async()=>{
    try{
      if(count&&typeof self.navigator.setAppBadge==='function')await self.navigator.setAppBadge(count);
      else if(!count&&typeof self.navigator.clearAppBadge==='function')await self.navigator.clearAppBadge();
    }catch(_error){/* Le badge facultatif ne bloque jamais une alerte. */}
  })());
});
