const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const auth=fs.readFileSync(path.join(root,'modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js'),'utf8');
const ui=fs.readFileSync(path.join(root,'modules/06-ui-js-accueil-js.js'),'utf8');
const notifications=fs.readFileSync(path.join(root,'modules/33-notifications-js.js'),'utf8');

test('la cloche ouvre un onglet Notifications distinct du profil protégé',()=>{
  assert.match(notifications,/function agaiNotificationsOpen\(\)[\s\S]*?showT\('params',nav,'notifications'\)/);
  assert.match(ui,/function showT\(id,btn,paramsSubtab\)/);
  assert.match(ui,/if\(id==='params'\)showParamsTab\(paramsSubtab==='notifications'\?'notifications':'profil'/);
  const profile=html.indexOf('id="params-profil"');
  const notificationsTab=html.indexOf('id="params-notifications"');
  const inbox=html.indexOf('id="agai-notifications-inbox-panel"');
  assert.ok(profile>=0&&notificationsTab>profile&&inbox>notificationsTab);
  assert.match(html,/id="params-btn-notifications"/);
});

test('ouvrir Notifications ne demande pas le code du profil et charge la boîte',()=>{
  const start=auth.indexOf('function showParamsTab(');
  const end=auth.indexOf('\n}',start)+2;
  assert.ok(start>=0&&end>start);
  const buttons=Array.from({length:3},()=>({classList:{add(){},remove(){}}}));
  const elements=Object.fromEntries(['params-profil','params-notifications','params-onedrive'].map(id=>[id,{style:{display:''}}]));
  let gate=0,preferences=0,inbox=0;
  const context=vm.createContext({document:{querySelectorAll:()=>buttons,getElementById:id=>elements[id]},
    isSuperAdmin:()=>false,agaiProfileGate:()=>{gate++;},
    agaiNotificationProfileLoad:()=>{preferences++;},agaiNotificationsInboxLoad:()=>{inbox++;}});
  vm.runInContext(auth.slice(start,end),context);
  context.showParamsTab('notifications',buttons[1]);
  assert.equal(elements['params-notifications'].style.display,'');
  assert.equal(elements['params-profil'].style.display,'none');
  assert.equal(gate,0);
  assert.equal(preferences,1);
  assert.equal(inbox,1);
  context.showParamsTab('profil',buttons[0]);
  assert.equal(gate,1);
});
