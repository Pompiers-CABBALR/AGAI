const assert=require('node:assert/strict');
// Les créneaux d'astreinte sont des heures civiles de la caserne (Europe/Paris),
// y compris sur les agents CI dont le fuseau système est UTC.
process.env.TZ='Europe/Paris';
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'../..',p),'utf8');
const bundleMode=process.env.AGAI_TEST_BUNDLE==='1';
const planning=read(bundleMode?'app.js':'modules/12-astreintes-js.js');
function load(c,source,name){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0,name);
  const next=source.indexOf('\nfunction ',start+1);
  vm.runInContext(source.slice(start,next<0?undefined:next),c);
}
function harness(){
  const users=[{l:'alice',nom:'Alice',prenom:'Test',grade:'Sap'},{l:'bob',nom:'Bob',prenom:'Test',grade:'Sap'}];
  const data={users,formStag:[],formForm:[],fmpas:[],activites:[]};
  const wk='20261019',dispos={};
  for(const user of users){dispos[user.l]={};for(let d=0;d<7;d++)for(let s=0;s<24;s++)dispos[user.l][d+'_'+s]=true;}
  const elements=new Map(),events=[];
  const element=id=>{if(!elements.has(id))elements.set(id,{style:{},clientWidth:1000});return elements.get(id);};
  const eq={id:'eq',nom:'Équipe',color:'#225588',granularity:60,membres:users.map(u=>u.l)};
  const c=vm.createContext({
    USERS:users,CASERNE_DATA:{CIS05:data},CU:{l:'alice'},PERSONNEL_ONLINE_GATE:true,
    ASTR_CONFIG:{weekStartHour:8},EQUIPES:[eq],DISPOS:{[wk]:dispos},DISPOS_UNLOCKED:{},DISPO_REQUESTS:{},DISPOS_VALIDATED:{},
    astrScheduleForWeek:()=>({weekStartHour:8,morningStart:8,afternoonStart:12,eveningStart:18,nightStart:24}),
    PIQUETS:{},PLANNING_ROTATIONS:{},JOURS:['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'],JOURS_FULL:['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'],
    TODAY:new Date(2026,9,23,12),astrPlanningWeek:0,astrPlanningNowTimer:null,astrPlanningFilter:new Set(['all']),
    document:{getElementById:element},window:{matchMedia:()=>({matches:false})},
    setTimeout:()=>1,clearTimeout(){},isDispoValidated:()=>false,isRespEqForte:()=>true,isRespEquipe:()=>false,
    isSuperAdmin:()=>true,isAdminModeActive:()=>true,hasRight:()=>true,getDeadlineDate:()=>new Date(2026,9,28),getWeekOffset:()=>1,
    getMondayOfWeek:()=>new Date(2026,9,19),weekLabel:()=> 'Semaine',getEquipeById:()=>eq,getEquipeOfUser:()=>eq,
    equipeCompositionForWeek:team=>({membres:team.membres,resp:team.resp||''}),
    sortEquipes:x=>x,sortByGradeThenName:x=>x,gradeAbbr:String,fullName:u=>u.nom+' '+u.prenom,
    getDS:d=>d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0'),
    pad:x=>String(x).padStart(2,'0'),escHtml:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),
    showToast:(...args)=>events.push(['toast',...args]),saveData:()=>events.push(['save']),markDispoSlotsChanged:()=>events.push(['dirty']),
    rAstrDispo:()=>events.push(['refresh']),_jbEditLock:0,
  });
  const auth=read(bundleMode?'app.js':'modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js');
  for(const name of ['personnelLocalDate','personnelIsoDate','personnelCanOperateForPeriod','personnelCurrentRecord'])load(c,auth,name);
  load(c,read(bundleMode?'app.js':'modules/16-email-js.js'),'hhmmToMinutes');
  load(c,read(bundleMode?'app.js':'modules/14-stats-js.js'),'getJoursFeries');
  const schedule=read(bundleMode?'app.js':'modules/09-pilp-js.js');
  for(const name of ['personnelScheduleDay','personnelScheduleRecords','formationCalendarDays','formationTrainingDays','formationUnavailableWindow','personnelScheduleWindows','personnelScheduleLogins','findPersonnelScheduleConflict'])load(c,schedule,name);
  for(const name of ['weekKey','validDispoGranularity','dispoGranularityFor','getSlotsPerDay','getSlotsForDay','jourLabel','slotToLabelDay','dispoDayLabel','planningEquipeGroups','canExportAstrPlanningPDF','personnelPlanningSlotRange','personnelPlanningWeekContext','personnelPlanningSlotState','personnelPlanningLegendHTML','personnelPlanningCheckContext','personnelDispoSlotAllowed','renderDispoAgentBlock','rAstrPlanning','setAllDispoFor'])load(c,planning,name);
  c.timeToMin=c.hhmmToMinutes;
  const context=()=>c.personnelPlanningWeekContext(wk);
  for(const name of ['astrWeekIsPublishedFromData','astrWeekIsPublished','canReadAstrWeek','canReadAstrDispo','visiblePiquetsForWeek'])load(c,planning,name);
  const state=(login,day,minute,duration=60,ctx=context())=>{const r=c.personnelPlanningSlotRange(wk,day,minute,duration);return c.personnelPlanningSlotState(login,r.start,r.end,ctx);};
  const form=(extra={})=>({id:'formation',titre:'Formation test',ddebut:'2026-10-19',dfin:'2026-10-19',hmatind:'09:00',hmatinf:'12:00',hapremd:'14:00',hapremf:'17:00',participants:['bob'],...extra});
  return {c,users,data,wk,dispos,events,element,context,state,form};
}

module.exports={harness,load};
