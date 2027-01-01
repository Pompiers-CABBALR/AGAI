const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const source=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE?'app.js':'modules/33-notifications-js.js'),'utf8');
const start=source.indexOf('// Notifications réelles : règles serveur');
const end=source.indexOf('// Code personnel : aucune valeur',start);
const code=source.slice(start,end<0?undefined:end);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fixture(id,type='dispo_reminder',read=false){return {event_id:id,read_at:read?'2026-12-25T18:01:00Z':null,
  created_at:'2026-12-25T18:'+String(id).padStart(2,'0')+':00Z',event:{event_type:type,caserne_id:'CIS05',details:{week_key:'20261228'}}};}
function harness(options={}){
  const now=Date.parse(options.now||'2027-01-01T22:00:00Z');
  class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
  const elements=Object.fromEntries(['acc-notifications','acc-notifications-toggle','acc-notifications-button-count','agai-notifications-inbox','agai-notifications-count','mo','nav-home','nav-params',
    'nav-astreintes','astr-btn-piquets','astr-btn-dispo'].map(id=>[id,{id,innerHTML:'',textContent:'',hidden:false,style:{display:id==='mo'?'none':''},setAttribute(name,value){this[name]=value;},focus(){this.focused=true;},scrollIntoView(){this.scrolled=true;}}]));
  let active={id:'tab-home',querySelectorAll:()=>[]};
  const listeners={},calls=[],messages=[],intervals=[];
  const context={CU:{l:'agent.test'},CURRENT_CASERNE_ID:'CIS05',CASERNES:[{id:'CIS05',nom:'Caserne test'}],
    URL,Date:Clock,Set,Promise,console,escHtml:escape,astrDispoWeek:0,astrPiquetWeek:0,
    weekKey:()=> '20261221',getMondayOfWeek:()=>new Date('2026-12-21T00:00:00Z'),
    navigator:{serviceWorker:{register:async()=>({active:{postMessage:m=>messages.push(m)}}),addEventListener:(name,fn)=>{listeners['sw:'+name]=fn;}}},
    document:{hidden:false,getElementById:id=>elements[id]||null,querySelector:()=>active,addEventListener:(name,fn)=>{listeners[name]=fn;}},
    window:{location:{href:options.url||'https://example.test/AGAI/'},history:{state:null,replaceState:(_s,_t,url)=>calls.push(['url',url])},
      addEventListener:(name,fn)=>{listeners[name]=fn;},setInterval:(fn,delay)=>{intervals.push({fn,delay});}},
    showToast:(...args)=>calls.push(['toast',...args]),showT:(tab,_nav,sub)=>{calls.push(['tab',tab,sub]);active={id:'tab-'+tab,querySelectorAll:()=>[]};},
    showAstrTab:tab=>{calls.push(['astr',tab]);if(tab==='piquets')context.astrPiquetWeek=0;},rAstrPiquets:()=>calls.push(['piquets',context.astrPiquetWeek])};
  vm.createContext(context);vm.runInContext(code,context);
  let inbox=options.rows||[];
  context.agaiNotificationCall=async(action,data)=>{
    calls.push([action,data]);
    if(action==='mark_read')inbox=inbox.map(row=>data?.eventId===undefined||row.event_id===data.eventId?{...row,read_at:new Clock().toISOString()}:row);
    return {inbox};
  };
  return {c:context,e:elements,calls,messages,listeners,intervals,setRows:r=>{inbox=r;},setActive:a=>{active=a;}};
}

module.exports={harness,fixture};
