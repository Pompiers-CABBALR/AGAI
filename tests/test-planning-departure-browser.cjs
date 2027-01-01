const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{spawn}=require('node:child_process');
const {setup,render,p}=require('./helpers/planning-departure-fixture.cjs');
const root=path.join(__dirname,'..'),css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const pdf=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/27-planning-pdf-js.js'),'utf8');
const snapshot=pdf.slice(pdf.indexOf('function astrPlanningPdfSnapshotDay('),pdf.indexOf('async function exportAstrPlanningPDF('));
const candidates=process.platform==='win32'?[process.env.AGAI_BROWSER_PATH,'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']:[process.env.AGAI_BROWSER_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
const browser=candidates.find(p=>p&&fs.existsSync(p));
function html(width){
 const h=setup(),gran=width<=390?15:width===412?30:60;h.c.EQUIPES[0].granularity=gran;
 for(const user of h.users)for(let d=0;d<7;d++)for(let i=0;i<1440/gran;i++)h.dispos[user.l][d+'_'+i]=true;
 h.c.PIQUETS[h.wk]=[p('VTU-01'),p('VTU-02',{debut:'10:00',fin:'12:00'}),p('VTU-01',{debut:'12:00',fin:'14:00'}),p('VTU-02',{debut:'12:00',fin:'14:00'}),p('VTU-02',{debut:'14:00',fin:'15:00'})];
 h.dispos.alice['0_'+360/gran]=false;const grid=render(h),legend=h.element('astr-legende').innerHTML;
 const script=`window.addEventListener('load',async()=>{try{
  const day=document.querySelector('.astr-planning-day'),data=astrPlanningPdfSnapshotDay(day),agent=data.rows.find(r=>r.name?.includes('Alice Test'));
  if(!agent||!agent.slots.some(c=>c.text==='X1')||!agent.slots.some(c=>c.text==='X2')||!agent.slots.some(c=>c.text==='X1/X2')||!agent.slots.some(c=>c.text==='X2!'))throw Error('rang absent du planning ou du PDF');
  const markers=day.querySelectorAll('.astr-departure-marker');if(!markers.length)throw Error('marqueurs absents');
  for(const marker of markers){const cell=marker.closest('td');if(marker.getBoundingClientRect().width>cell.getBoundingClientRect().width+1)throw Error('marqueur débordant');}
  if(!document.getElementById('legend').textContent.includes('1er départ')||!document.getElementById('legend').textContent.includes('2e départ'))throw Error('légende incomplète');
  await fetch('/result',{method:'POST',body:JSON.stringify({ok:true,width:${width},granularity:${gran},snapshot:true})});
 }catch(error){await fetch('/result',{method:'POST',body:JSON.stringify({ok:false,error:error.message})});}});`;
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><style>body{margin:0}.scroll{max-width:100%;overflow-x:auto}main{width:calc(100% - 24px);max-width:'+width+'px;margin:auto}</style></head><body><main><div id="legend" style="display:flex;flex-wrap:wrap;gap:8px">'+legend+'</div><div class="scroll">'+grid+'</div></main><script>'+snapshot+script+'</script></body></html>';
}
test('navigateur isolé : X1 et X2 lisibles aux pas horaires et dans la capture PDF',{timeout:100000},async()=>{
 assert.ok(browser,'Chrome/Chromium requis');let active,width;const results=[];
 const server=http.createServer((req,res)=>{
  if(req.url==='/result'){let body='';req.on('data',x=>body+=x);req.on('end',()=>{res.end('ok');try{active.resolve(JSON.parse(body));}catch(e){active.reject(e);}});return;}
  if(req.url==='/style.css'){res.setHeader('content-type','text/css');res.end(css);return;}
  res.setHeader('content-type','text/html; charset=utf-8');res.end(html(width));
 });
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  for(width of [320,390,412,1200]){
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'agai-departure-browser-'));let child,timer;
   try{
    const result=new Promise((resolve,reject)=>{active={resolve,reject};timer=setTimeout(()=>reject(Error('Délai navigateur dépassé')),18000);});
    child=spawn(browser,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--no-sandbox','--user-data-dir='+profile,'--window-size='+Math.max(width,500)+',915','http://127.0.0.1:'+server.address().port],{windowsHide:true,detached:process.platform!=='win32',stdio:'ignore'});
    child.on('error',active.reject);const checked=await result;assert.equal(checked.ok,true,checked.error);results.push(checked);
   }finally{
    clearTimeout(timer);if(child&&child.exitCode===null){const closed=new Promise(resolve=>child.once('close',resolve));if(process.platform!=='win32'&&Number.isInteger(child.pid)&&child.pid>0){try{process.kill(-child.pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')throw e;}}else child.kill();await closed;}
    const actual=fs.realpathSync(profile),parent=fs.realpathSync(os.tmpdir());assert.ok(actual.startsWith(parent+path.sep)&&path.basename(actual).startsWith('agai-departure-browser-'));
    await fs.promises.rm(actual,{recursive:true,force:true,maxRetries:20,retryDelay:100});
   }
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
 assert.equal(results.length,4);
});
