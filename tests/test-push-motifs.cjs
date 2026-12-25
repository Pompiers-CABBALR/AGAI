const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
function harness(windows=[]){
  const handlers={},shown=[],opened=[];
  const self={location:{origin:'https://example.test'},navigator:{},
    addEventListener:(name,fn)=>{handlers[name]=fn;},registration:{showNotification:async(...args)=>{shown.push(args);}},
    clients:{matchAll:async()=>windows,openWindow:async url=>{opened.push(url);}}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'agai-push-sw.js'),'utf8'),{self,URL});
  async function fire(name,data={}){let done;handlers[name]({...data,waitUntil:p=>{done=p;}});await done;}
  return {shown,opened,fire};
}
test('Apple et Android reçoivent un motif explicite parmi les catégories autorisées',async()=>{
  const h=harness();
  const labels={dispo_reminder:'Disponibilités à saisir',week_validation_reminder:'Semaine à valider',piquet_validation_reminder:'Piquets à valider',device_test:'Test de notification'};
  for(const [type,label] of Object.entries(labels)){
    await h.fire('push',{data:{json:()=>({v:1,type,title:'Adresse privée',body:'Nom privé',details:{address:'Adresse privée'}})}});
    const [title,options]=h.shown.at(-1);
    assert.equal(title,'AGAI — '+label);
    assert.doesNotMatch(JSON.stringify(options),/Adresse privée|Nom privé/);
    assert.equal(options.data.url,'/AGAI/?notifications=1');
  }
});
test('une ancienne alerte vide ou un contenu inconnu produit toujours un bandeau sûr',async()=>{
  const h=harness();
  for(const data of [null,{json:()=>{throw Error('old');}},{json:()=>null},
    {json:()=>({v:1,type:'__proto__',body:'Texte privé'})},{json:()=>({v:2,type:'dispo_reminder'})}]){
    await h.fire('push',{data});
    assert.equal(h.shown.at(-1)[0],'AGAI — Nouvelle notification');
    assert.doesNotMatch(JSON.stringify(h.shown.at(-1)),/Texte privé/);
  }
});
test('le clic réutilise AGAI ou ouvre son accueil avec un repère de notifications',async()=>{
  const messages=[];let focused=false,closed=false;
  const h=harness([{url:'https://example.test/AGAI/',postMessage:m=>messages.push(m),focus:async()=>{focused=true;}}]);
  const notification={data:{url:'https://attacker.invalid'},close:()=>{closed=true;}};
  await h.fire('notificationclick',{notification});
  assert.equal(closed,true);assert.equal(focused,true);
  assert.equal(messages[0].type,'AGAI_NOTIFICATION_OPEN');assert.equal(h.opened.length,0);
  const newWindow=harness();await newWindow.fire('notificationclick',{notification});
  assert.equal(newWindow.opened[0],'https://example.test/AGAI/?notifications=1');
});
