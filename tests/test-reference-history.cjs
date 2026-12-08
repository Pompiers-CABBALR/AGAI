const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const ui=fs.readFileSync(path.join(root,'modules/05-admin-js-partie-1-2-vues-globales-superadmin.js'),'utf8');
const sync=fs.readFileSync(path.join(root,'modules/17-animal-js.js'),'utf8');
const sql=fs.readFileSync(path.join(root,'supabase/migrations/20261208230000_reference_effective_history.sql'),'utf8');

function referenceClient(response){
  const calls=[];
  const context={
    COM:[{nom:'Auchel',secteur:'UT Lapugnoy'}],NAT:[],ACT_TYPES:[],REPORT_TYPES:[],
    isSuperAdmin:()=>true,
    document:{getElementById:id=>id==='ref-effective-date'?{value:'2026-12-10'}:null},
    _agaiAuthAccessToken:()=> 'test-token',
    _agaiAuthFetchWithTimeout:async(url,request)=>{calls.push({url,request});return response;},
    _writeLocalCache:()=>{},_buildDataObject:()=>({}),
    renderRefCommunes:()=>{},renderRefNatures:()=>{},renderRefActivites:()=>{},renderRefRapports:()=>{},
    showToast:()=>{},SB_URL:'https://example.supabase.co',SB_KEY:'public-key',
    Date,JSON,Array,Object,String
  };
  const section=ui.slice(ui.indexOf('function refArray(kind){'),ui.indexOf('async function renderRefHistorique(){'));
  vm.createContext(context);
  vm.runInContext(section+'\nglobalThis.run=submitReferenceChange;',context);
  return {context,calls};
}

test('un changement immédiat prend seulement la liste confirmée par le serveur',async()=>{
  const {context,calls}=referenceClient({ok:true,json:async()=>({id:12,status:'applied',values:[{nom:'Auchel',secteur:'UT Divion'}]})});
  const ok=await context.run('COM',{nom:'Auchel',secteur:'UT Lapugnoy'},{nom:'Auchel',secteur:'UT Divion'});
  assert.equal(ok,true);
  assert.equal(context.COM[0].secteur,'UT Divion');
  assert.equal(JSON.parse(calls[0].request.body).p_effective_date,'2026-12-10');
  assert.match(calls[0].url,/rpc\/agai_schedule_reference_change$/);
});

test('une date future ne modifie pas le référentiel actif',async()=>{
  const {context}=referenceClient({ok:true,json:async()=>({id:13,status:'planned',values:null})});
  await context.run('COM',null,{nom:'Nouvelle commune',secteur:'UT Lapugnoy'});
  assert.equal(context.COM.length,1);
  assert.equal(context.COM[0].nom,'Auchel');
});

test('un refus serveur conserve la liste locale inchangée',async()=>{
  const {context}=referenceClient({ok:false,status:409,text:async()=> 'AGAI_REFERENCE_CONFLICT'});
  const ok=await context.run('COM',{nom:'Auchel',secteur:'UT Lapugnoy'},null);
  assert.equal(ok,false);
  assert.equal(context.COM.length,1);
});

test('les quatre listes éditables ont une date d’effet et un historique serveur',()=>{
  assert.match(ui,/ref-effective-date/);
  assert.match(ui,/ref-btn-historique/);
  for(const kind of ['COM','NAT','ACT_TYPES','REPORT_TYPES'])assert.match(sql,new RegExp("'"+kind+"'"));
  assert.match(sql,/effective_date date not null/);
  assert.match(sql,/requested_by text not null/);
  assert.match(sql,/status text not null default 'planned'/);
  assert.match(sql,/alter table public\.agai_reference_changes enable row level security/);
  assert.match(sql,/app_role='superadmin'/);
  assert.match(sql,/AGAI_REFERENCE_CHANGE_REQUIRES_RPC/);
  assert.match(sql,/Europe\/Paris/);
  assert.match(sql,/cron\.schedule/);
  assert.match(sync,/if\(Array\.isArray\(data\.COM\)\)/);
});
