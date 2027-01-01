const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {harness,load}=require('./planning-display-harness.cjs');
const root=path.join(__dirname,'../..');
function setup(){
 const h=harness();h.c.ASTR_CONFIG.engins=['VTU-02','VTU-01','VPI-01'];
 const auth=fs.readFileSync(path.join(root,'modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js'),'utf8');
 for(const name of ['vehicleTypeRank','compareVehicleNames','sortVehicleNames'])if(auth.includes('function '+name+'('))load(h.c,auth,name);
 const source=fs.readFileSync(path.join(root,'modules/12-astreintes-js.js'),'utf8');load(h.c,source,'piquetDepartureLabel');
 return h;
}
const p=(engin,extra={})=>({engin,jour:'Lundi',debut:'08:00',fin:'10:00',chefAgres:'alice',...extra});
function render(h){const before=JSON.stringify({piquets:h.c.PIQUETS,dispos:h.c.DISPOS,config:h.c.ASTR_CONFIG,validations:h.c.DISPOS_VALIDATED});h.c.rAstrPlanning();assert.equal(JSON.stringify({piquets:h.c.PIQUETS,dispos:h.c.DISPOS,config:h.c.ASTR_CONFIG,validations:h.c.DISPOS_VALIDATED}),before);assert.equal(h.events.some(x=>x[0]==='save'||x[0]==='dirty'),false);return h.element('astr-planning-grid').innerHTML;}
function rowCells(html,day=0,person='Alice Test'){const rows=[...html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].map(x=>x[0]).filter(x=>x.includes(person));assert.equal(rows.length,7);return [...rows[day].matchAll(/<td\b[^>]*>[\s\S]*?<\/td>/g)].slice(2).map(x=>({html:x[0],text:(x[0].match(/<span class="astr-departure-marker"[^>]*>([\s\S]*?)<\/td>$/)?.[1]||x[0]).replace(/<[^>]*>/g,'').trim()}));}

module.exports={setup,render,rowCells,p};
