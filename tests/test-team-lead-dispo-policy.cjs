const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');

const sql=fs.readFileSync(path.join(__dirname,'..','supabase','migrations','20261028194602_permit_team_lead_station_dispo.sql'),'utf8');

test('le droit du responsable est limité aux disponibilités de sa caserne',()=>{
  assert.match(sql,/if p_caserne<>actor\.caserne_id then return false/);
  assert.match(sql,/if p_type='dispo' then[\s\S]*?team\.caserne=p_caserne and team\.type='equipe' and not team\.deleted/);
  assert.match(sql,/team\.data->>'resp'=actor\.login/);
  assert.match(sql,/personnel\.id=p_caserne\|\|'__user__'\|\|\(p_data->>'login'\)/);
  assert.match(sql,/p_id=p_caserne\|\|'__dispo__'\|\|\(p_data->>'wk'\)\|\|'__'\|\|\(p_data->>'login'\)/);
});

test('les réglages et les comptes conservent leurs protections distinctes',()=>{
  assert.match(sql,/if p_type='global' then[\s\S]*?actor\.app_role<>'superadmin'/);
  assert.match(sql,/if p_type in \('user','config','equipe','astrTelDuty'\) then[\s\S]*?actor\.app_role='administrateur_caserne'/);
  assert.match(sql,/p_data \?\| array\['p','password_hash','passwordHash'\]/);
});

test('Mon équipe affiche le responsable connecté en premier en mode normal, sans doublon ni changement des membres',()=>{
  const vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'..',process.env.AGAI_TEST_BUNDLE?'app.js':'modules/12-astreintes-js.js'),'utf8');
  const start=source.indexOf('function rAstrDispo(){'),end=source.indexOf('let _dispoRevisionSequence=',start);
  assert.ok(start>=0&&end>start);
  const team={id:'E1',nom:'Equipe 1',membres:['chef.autre','moi.responsable','agent.autre'],resp:'moi.responsable'};
  const users=[{l:'chef.autre',rank:1},{l:'moi.responsable',rank:3},{l:'agent.autre',rank:2}];
  const before=JSON.stringify({team,users}),grid={innerHTML:''},info={innerHTML:'',insertAdjacentHTML(){}};
  const nodes={'astr-dispo-week-label':{textContent:''},'astr-dispo-info':info,'astr-dispo-grid':grid};
  const c={CU:{l:'moi.responsable'},USERS:users,EQUIPES:[team],CURRENT_CASERNE_ID:'CIS05',
    astrDispoWeek:1,dispoSubMode:'equipe',DISPOS_UNLOCKED:{},DISPO_REQUESTS:{},ASTR_CONFIG:{deadline:{dayOfWeek:0,hour:18,minute:0}},
    TODAY:new Date('2026-12-30T12:00:00Z'),getMondayOfWeek:()=>new Date('2027-01-04T12:00:00Z'),weekKey:()=> '20270104',weekLabel:()=> 'Semaine',
    getEquipeOfUser:()=>team,isRespEquipe:()=>true,hasRight:()=>false,isSuperAdmin:()=>false,
    getDeadlineDate:()=>new Date('2027-01-03T18:00:00Z'),isDispoValidated:()=>false,
    planningEquipeGroups:()=>[{eq:team,tone:'forte'}],pad:x=>String(x).padStart(2,'0'),escHtml:String,
    sortByGradeThenName:list=>list.slice().sort((a,b)=>a.rank-b.rank),personnelPlanningWeekContext:()=>({}),
    renderDispoAgentBlock:login=>'<span data-login="'+login+'">'+login+'</span>',
    document:{getElementById:id=>nodes[id]||null}};
  vm.runInNewContext(source.slice(start,end),c);c.rAstrDispo();
  const order=[...grid.innerHTML.matchAll(/data-login="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(order,['moi.responsable','chef.autre','agent.autre']);
  assert.equal(order.filter(l=>l==='moi.responsable').length,1);
  assert.equal(JSON.stringify({team,users}),before);
});
