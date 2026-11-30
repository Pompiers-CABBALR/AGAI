const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

test('les situations programmées précèdent le tableau du personnel actif',()=>{
  const markup=read('index.html');
  const summary=markup.indexOf('id="admin-personnel-summary"');
  const upcoming=markup.indexOf('id="admin-personnel-upcoming"');
  const outside=markup.indexOf('id="admin-personnel-outside"');
  const roster=markup.indexOf('id="admin-tbl"');
  assert.ok(summary>=0&&summary<upcoming&&upcoming<outside&&outside<roster);
  assert.match(read('style.css'),/\.admin-personnel-upcoming\{/);
  assert.match(read('style.css'),/\.admin-personnel-outside\{/);
});

for(const file of ['modules/11-admin-js-partie-2-2-gestion-utilisateurs.js','app.js']){
  const source=read(file);
  test(file+' : le superadmin voit Suivi et les situations sont séparées',()=>{
    const start=source.indexOf('function rAdm(){');
    const end=source.indexOf('function personnelLifecycleHistoryRows(',start);
    assert.ok(start>=0&&end>start);
    const elements={
      'admin-tbody':{innerHTML:''},
      'admin-personnel-summary':{innerHTML:'',style:{}},
      'admin-personnel-upcoming':{innerHTML:'',style:{}},
      'admin-personnel-outside':{innerHTML:'',style:{}},
      'admin-personnel-archives':{innerHTML:'',style:{}},
    };
    const users=[
      {l:'agent.actif',nom:'Actif',prenom:'A',_status:'actif'},
      {l:'agent.arret',nom:'Arret',prenom:'B',_status:'arret'},
      {l:'agent.dispo',nom:'Dispo',prenom:'C',_status:'disponibilite'},
      {l:'agent.suspendu',nom:'Suspendu',prenom:'D',_status:'suspension'},
      {l:'agent.retraite',nom:'Retraite',prenom:'E',_status:'retraite'},
      {l:'agent.programme',nom:'Exemple',prenom:'Agent',_status:'actif',
        _personnelPeriods:[{kind:'disponibilite',start:'2026-12-10',end:'2027-12-09'}]},
    ].map(user=>({...user,rights:[],fonctionsFormateur:[],grade:'',fonction:'Équipier'}));
    const ctx={
      document:{getElementById:id=>elements[id]||null},
      PERSONNEL_ONLINE_GATE:true,USERS:users,CURRENT_CASERNE_ID:'CIS05',CU:{l:'superadmin'},
      GRADES:[],FONCTIONS:[],FONCTIONS_FORMATEUR_SPORT:[],FONCTIONS_FORMATEUR_FORM:[],FONCTIONS_FORMATEUR_SAP:[],
      GLOBAL_ACCOUNTS:[],GLOBAL_ROLE:'superadmin',
      PERSONNEL_STATUS_LABELS:{actif:'Actif',arret:'Arrêt de travail',disponibilite:'Mise en disponibilité',
        suspension:'Suspension administrative',retraite:'Retraite'},
      getCaserneAdmins:()=>[],getChefCorpsAccount:()=>null,
      personnelStatusAt:user=>user._status,sortByName:list=>list,sortByGradeThenName:list=>list,
      personnelLocalDate:()=> '2026-11-30',
      personnelIsoDate:value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))?value:'',
      canManageUsersNow:()=>true,isSuperAdmin:()=>true,hasRight:()=>false,
      escHtml:escape,fullName:user=>user.nom+' '+user.prenom,fullNameAff:user=>user.nom+' '+user.prenom,
      encodeURIComponent,
    };
    vm.runInNewContext(source.slice(start,end)+'\nglobalThis.render=rAdm;',ctx);
    ctx.render();
    const main=elements['admin-tbody'].innerHTML;
    assert.match(main,/agent\.actif/);
    assert.match(main,/agent\.arret/);
    assert.match(main,/agent\.programme/,'la personne reste active avant la date d’effet');
    assert.match(main,/Mise en disponibilité dès le 10\/12\/2026/);
    assert.doesNotMatch(main,/agent\.dispo|agent\.suspendu|agent\.retraite/);
    assert.match(main,/openPersonnelLifecycle\('agent\.arret'\)/,'Suivi disponible avec le seul pouvoir SA');
    const outside=elements['admin-personnel-outside'].innerHTML;
    assert.match(outside,/Hors effectif actif temporairement \(2\)/);
    assert.match(outside,/agent\.dispo/);
    assert.match(outside,/agent\.suspendu/);
    const archived=elements['admin-personnel-archives'].innerHTML;
    assert.match(archived,/Personnel sorti \(1\)/);
    assert.match(archived,/agent\.retraite/);
    assert.match(elements['admin-personnel-summary'].innerHTML,/Mise en disponibilité/);
    assert.match(elements['admin-personnel-summary'].innerHTML,/<strong>1<\/strong><span>À venir<\/span>/);
    const upcoming=elements['admin-personnel-upcoming'].innerHTML;
    assert.match(upcoming,/Situations programmées \(1\)/);
    assert.match(upcoming,/Exemple Agent/);
    assert.match(upcoming,/du 10\/12\/2026 au 09\/12\/2027/);
    assert.match(upcoming,/Voir le suivi/);
    ctx.personnelLocalDate=()=> '2026-12-10';
    ctx.personnelStatusAt=user=>user.l==='agent.programme'?'disponibilite':user._status;
    ctx.render();
    assert.doesNotMatch(elements['admin-tbody'].innerHTML,/agent\.programme/);
    assert.match(elements['admin-personnel-outside'].innerHTML,/Exemple Agent/);
    assert.match(elements['admin-personnel-outside'].innerHTML,/Jusqu’au 09\/12\/2027/);
    assert.doesNotMatch(elements['admin-personnel-upcoming'].innerHTML,/Exemple Agent/);
  });
}

for(const file of ['modules/12-astreintes-js.js','app.js']){
  test(file+' : l’historique des équipes montre qui, quand, par qui et échappe les noms',async()=>{
    const source=read(file);
    const start=source.indexOf('let _teamAuditRequest=0;');
    const end=source.indexOf('function rAstrEquipes(){',start);
    assert.ok(start>=0&&end>start);
    const elements={
      'astr-team-audit-panel':{style:{display:''}},
      'astr-team-audit-state':{textContent:''},
      'astr-team-audit-list':{innerHTML:''},
    };
    let requested;
    const ctx={
      document:{getElementById:id=>elements[id]||null},
      isAdminModeActive:()=>true,_agaiAuthAccessToken:()=> 'token',
      CURRENT_CASERNE_ID:'CIS06',CU:{appRole:'administrateur_caserne',caserneId:'CIS05'},
      SB_KEY:'public',SB_REST:'https://example.invalid/rest/v1',
      USERS:[{l:'agent.test',nom:'Agent',prenom:'Test'}],
      fullName:user=>user.nom+' '+user.prenom,escHtml:escape,Date,Intl,encodeURIComponent,
      _agaiAuthFetchWithTimeout:async(url,options)=>{
        requested={url,options};
        return {ok:true,json:async()=>[{occurred_at:'2026-11-30T10:00:00Z',
          target_login:'eq1',actor_login:'admin.test',action:'team_composition',
          changes:{equipe_nom:'Équipe <script>',effectiveWeek:'20261207',
            after:{membres:['agent.test'],resp:'agent.test'}}}]};
      },
    };
    vm.runInNewContext(source.slice(start,end)+'\nglobalThis.load=loadTeamAudit;',ctx);
    await ctx.load();
    assert.match(requested.url,/action=in\.\(team_composition,team_identity_alias\)/);
    assert.equal(requested.options.headers['x-agai-admin-caserne'],'CIS06');
    assert.match(elements['astr-team-audit-list'].innerHTML,/Agent Test/);
    assert.match(elements['astr-team-audit-list'].innerHTML,/07\/12\/2026/);
    assert.match(elements['astr-team-audit-list'].innerHTML,/admin\.test/);
    assert.match(elements['astr-team-audit-list'].innerHTML,/Équipe &lt;script&gt;/);
    assert.doesNotMatch(elements['astr-team-audit-list'].innerHTML,/<script>/);
  });
}

test('le déclencheur serveur journalise uniquement les changements d’équipe confirmés',()=>{
  const sql=read('supabase/migrations/20261130100000_audit_team_membership_changes.sql');
  assert.match(sql,/after insert or update of data,deleted on public\.records/);
  assert.match(sql,/when \(new\.type='equipe'\)/);
  assert.match(sql,/team_composition/);
  assert.match(sql,/AGAI_TEAM_COMPOSITION_PAST_IMMUTABLE/);
  assert.match(sql,/AGAI_TEAM_COMPOSITION_SNAPSHOT_MISSING/);
  assert.match(sql,/AGAI_TEAM_COMPOSITION_STALE_COPY/);
  assert.match(sql,/AGAI_TEAM_ALIAS_SUPERADMIN_REQUIRED/);
  assert.match(sql,/AGAI_TEAM_DELETE_REQUIRES_ARCHIVE/);
  assert.match(sql,/AGAI_TEAM_COMPOSITION_WEEK_INVALID/);
  assert.match(sql,/team_roster_at\(team\.data,p_data->>'wk'\)/);
  assert.match(sql,/team_current_week\(p_caserne\)/);
  assert.match(sql,/transfer_events event/,'les transferts inter-casernes gardent leur contrôle');
  assert.match(sql,/from agai_private\.current_access\(\)/);
  assert.match(sql,/revoke all on function agai_private\.audit_team_composition\(\)/);
  assert.doesNotMatch(sql,/grant (insert|update|delete) on public\.agai_personnel_audit to authenticated/i);
});

for(const file of ['modules/12-astreintes-js.js','app.js']){
  test(file+' : composition future, ancienne semaine et changement le jour de début',()=>{
    const source=read(file);
    const start=source.indexOf('function equipeBelongsToCurrentCaserne(');
    const end=source.indexOf('function sortEquipes(',start);
    assert.ok(start>=0&&end>start);
    let now='2026-11-30T09:00:00',saved=0,warnings=0;
    const eq={id:'eq1',caserneId:'CIS05',nom:'Équipe 1',membres:['nicolas'],resp:'nicolas'};
    const ctx={EQUIPES:[eq],CURRENT_CASERNE_ID:'CIS05',ASTR_CONFIG:{weekStartDay:1},CU:{l:'admin'},
      N:()=>new Date(now),weekKey:d=>d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0'),
      getMondayOfWeek:offset=>{const d=new Date(now);d.setDate(d.getDate()+offset*7);return d;},
      saveData:()=>saved++,rAstrEquipes:()=>{},showToast:()=>warnings++,document:{getElementById:()=>null},Date};
    ctx.isAdminModeActive=()=>true;
    vm.runInNewContext(source.slice(start,end)+'\nglobalThis.api={getEquipeById,teamCompositionChange,teamSetEditorWeek};',ctx);
    ctx.api.teamSetEditorWeek('2026-12-07');
    assert.equal(ctx.api.teamCompositionChange('eq1',next=>{next.membres.push('sebastien');next.resp='sebastien';}),true);
    assert.deepEqual(eq.membres,['nicolas'],'une programmation future ne change pas la composition courante');
    assert.equal(ctx.api.getEquipeById('eq1','20261130').resp,'nicolas');
    assert.equal(ctx.api.getEquipeById('eq1','20261207').resp,'sebastien');
    ctx.api.teamSetEditorWeek('2026-12-08');
    assert.equal(warnings,1,'un jour autre que le début de semaine est refusé');
    assert.equal(ctx.api.getEquipeById('eq1','20261207').resp,'sebastien');
    assert.equal(saved,1);
    now='2026-12-07T09:00:00';
    assert.equal(ctx.api.getEquipeById('eq1').resp,'sebastien','activation sans nouvelle saisie');
    assert.equal(ctx.api.teamCompositionChange('eq1',next=>{next.membres=['nicolas'];next.resp='nicolas';}),true);
    assert.equal(ctx.api.getEquipeById('eq1','20261130').resp,'nicolas');
    assert.equal(ctx.api.getEquipeById('eq1','20261207').resp,'nicolas');
    assert.equal(eq.compositionHistory.find(entry=>entry.effectiveWeek==='20261207').revision,2);
    eq.loginAliases={nicolas:'nicolas.nouveau'};
    eq.membres=['nicolas.nouveau'];eq.resp='nicolas.nouveau';
    assert.equal(ctx.api.getEquipeById('eq1','20261130').resp,'nicolas.nouveau');
    assert.equal(eq.compositionHistory[0].resp,'nicolas','la composition historique brute reste immuable');
    assert.equal(saved,2);
  });
}

test('le renommage d’un administrateur conserve un alias sans réécrire les anciennes compositions',()=>{
  const source=read('modules/05-admin-js-partie-1-2-vues-globales-superadmin.js');
  const start=source.indexOf('function renameEquipeLoginAlias(');
  const end=source.indexOf('async function saveAdminCaserne(',start);
  assert.ok(start>=0&&end>start);
  const context={};vm.runInNewContext(source.slice(start,end)+'\nglobalThis.rename=renameEquipeLoginAlias;',context);
  const team={membres:['ancien'],resp:'ancien',compositionHistory:[
    {effectiveWeek:'00000000',membres:['ancien'],resp:'ancien'}]};
  const history=JSON.stringify(team.compositionHistory);
  context.rename(team,'ancien','nouveau');
  assert.equal(team.resp,'nouveau');
  assert.deepEqual(team.membres,['nouveau']);
  assert.equal(team.loginAliases.ancien,'nouveau');
  assert.equal(JSON.stringify(team.compositionHistory),history);
  context.rename(team,'nouveau','final');
  assert.equal(team.loginAliases.ancien,'final');
  assert.equal(team.loginAliases.nouveau,'final');
});
