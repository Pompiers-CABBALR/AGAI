const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),lib=require('../vendor/pdf-lib-1.17.1.min.js');
test('le vrai PDF conserve X1 et X2 à 15 minutes, y compris deux rangs dans la même cellule',async()=>{
 const text=fs.readFileSync(path.join(root,process.env.AGAI_TEST_BUNDLE==='1'?'app.js':'modules/27-planning-pdf-js.js'),'utf8');
 const from=text.indexOf('async function exportAstrPlanningPDF(){'),end=text.indexOf('// Contrôle a posteriori des départs hors caserne.',from);
 const drawn=[],days=Array.from({length:7},(_,i)=>({label:'Jour '+i}));let blob,downloaded=false;
 const pdfLib={...lib,PDFDocument:{create:async()=>{const doc=await lib.PDFDocument.create(),add=doc.addPage.bind(doc);doc.addPage=(...args)=>{const page=add(...args.map(x=>Array.isArray(x)?Array.from(x):x)),draw=page.drawText.bind(page);page.drawText=(value,options)=>{drawn.push(value);draw(value,options);};return page;};return doc;}}};
 const c={CURRENT_CASERNE_ID:'CIS05',console:{error:(_message,error)=>{throw error;}},canExportAstrPlanningPDF:()=>true,astrPlanningPdfBusy:false,loadAstrPlanningPdfLib:async()=>pdfLib,
  astrPlanningPdfSnapshotDay:day=>({label:day.label,bg:'#fff',fg:'#000',slotCount:96,hours:Array(96).fill('08h'),ends:Array(96).fill('09h'),rows:[{kind:'agent',name:'Agent fictif',role:'Eq',slots:Array.from({length:96},(_,i)=>({text:i===0?'X1':i===1?'X2':i===2?'X1/X2':i===3?'X2!':'',bg:'#DCFCE7',fg:'#166534'}))}]}),
  document:{getElementById:id=>id==='astr-planning-grid'?{querySelectorAll:()=>days}:id==='astr-week-label'?{textContent:'Semaine fictive'}:{textContent:'PDF'},createElement:()=>({click(){downloaded=true;},remove(){}}),body:{appendChild(){}}},
  window:{setTimeout:fn=>fn()},URL:{createObjectURL:value=>{blob=value;return 'blob:fixture';},revokeObjectURL(){}},Blob,
  showToast:(message,type)=>{if(type==='error')throw Error(message);},weekKey:()=> '20270104',getMondayOfWeek:()=>new Date(2027,0,4),astrPlanningWeek:0};
 vm.createContext(c);vm.runInContext(text.slice(from,end<0?undefined:end),c);await c.exportAstrPlanningPDF();
 assert.equal(downloaded,true);assert.ok(blob);const pdf=await lib.PDFDocument.load(await blob.arrayBuffer());assert.equal(pdf.getPageCount(),7);
 assert.equal(drawn.filter(x=>x==='X1').length,14);assert.equal(drawn.filter(x=>x==='X2').length,14);assert.equal(drawn.filter(x=>x==='X2!').length,7);
 assert.ok(drawn.some(x=>x.includes('X1 : 1er départ')&&x.includes('X2 : 2e départ')));
});
