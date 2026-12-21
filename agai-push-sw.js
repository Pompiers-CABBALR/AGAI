/* Notifications AGAI : aucune donnée d'intervention sur l'écran verrouillé. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

self.addEventListener('push',event=>event.waitUntil((async()=>{
  await self.registration.showNotification('AGAI · nouvelle notification',{
    body:'Ouvrez AGAI pour consulter votre notification.',
    icon:'assets/branding/agai-android-192-v1.png',
    badge:'assets/branding/agai-android-192-v1.png',
    data:{url:'/AGAI/'}
  });
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  windows.forEach(client=>client.postMessage({type:'AGAI_NOTIFICATION_NEW'}));
})()));

self.addEventListener('notificationclick',event=>event.waitUntil((async()=>{
  event.notification.close();
  const url=new URL('/AGAI/',self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=windows.find(client=>client.url.startsWith(url));
  if(existing)return existing.focus();
  return self.clients.openWindow(url);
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
