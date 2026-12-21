const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.join(__dirname,'..');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261221102150_real_notifications_core.sql'),'utf8');
const pilpMigration=fs.readFileSync(path.join(root,'supabase/migrations/20261221203130_pilp_notification_recipients.sql'),'utf8');
const options=fs.readFileSync(path.join(root,'supabase/migrations/20261221100442_station_options_secure.sql'),'utf8');
const worker=fs.readFileSync(path.join(root,'supabase/functions/agai-notifications/index.mjs'),'utf8');
const ui=fs.readFileSync(path.join(root,'modules/33-notifications-js.js'),'utf8');

test('les nouvelles notifications restent opt-in et ne bloquent pas les interventions',()=>{
  assert.match(options,/notifications_enabled boolean not null default false/);
  assert.match(migration,/enabled boolean not null default false/);
  assert.match(migration,/exception when others then return new/);
  assert.match(migration,/exception when others then null; -- ne bloque jamais une intervention/);
  assert.match(migration,/create trigger z_agai_notification_record_event/);
  assert.match(migration,/create trigger z_agai_notification_event_ping/);
  assert.match(migration,/create policy agai_notification_inbox_own/);
  assert.match(migration,/grant execute on function agai_private\.notification_rule_set/);
  assert.doesNotMatch(migration,/grant (?:select|insert|update|delete) on public\.agai_notification_subscriptions to authenticated/);
  assert.doesNotMatch(worker,/console\.log\([^)]*(?:endpoint|private_jwk|auth_secret)/);
});

test('les tireurs PILP sont sélectionnables sans activer de notification par défaut',()=>{
  assert.match(ui,/\['tireur_pilp','Tireurs PILP'\]/);
  assert.match(pilpMigration,/cardinality\(p_roles\)>11/);
  assert.match(pilpMigration,/'tireur_pilp'/);
  assert.match(pilpMigration,/create or replace function agai_private\.notification_rule_set/);
});

test('les filtres de sécurité et les rôles sont calculés avant tout envoi',async()=>{
  globalThis.Deno={env:{get:()=>''},serve:()=>{}};
  const mod=await import('../supabase/functions/agai-notifications/index.mjs');
  assert.equal(mod.endpointAllowed('https://fcm.googleapis.com/fcm/send/abc123456789012345678901'),true);
  assert.equal(mod.endpointAllowed('http://fcm.googleapis.com/fcm/send/abc123456789012345678901'),false);
  assert.equal(mod.endpointAllowed('https://attacker.example/push/abc123456789012345678901'),false);
  assert.equal(mod.currentPersonnelStatus({_personnelPeriods:[{kind:'arret',start:'2026-12-01',end:'2026-12-31'}]},new Date('2026-12-21T12:00:00Z')),'arret');
  assert.equal(mod.currentPersonnelStatus({_personnelPeriods:[{kind:'disponibilite',start:'2026-12-01',end:'2027-12-01'}]},new Date('2026-12-21T12:00:00Z')),'disponibilite');
  assert.equal(mod.currentPersonnelStatus({_personnelPeriods:[]},new Date('2026-12-21T12:00:00Z')),'actif');
  assert.equal(mod.currentAccessStatus({status:'arret',starts_on:'2026-12-01',ends_on:'2026-12-31'},new Date('2026-12-21T12:00:00Z')),'arret');
  assert.equal(mod.currentAccessStatus({status:'disponibilite',starts_on:'2026-12-01',ends_on:'2026-12-31'},new Date('2027-01-01T12:00:00Z')),'actif');
  assert.match(worker,/credential\?\.active!==true/);
  assert.match(worker,/currentAccessStatus\(access,now\)!=='actif'/);
  assert.deepEqual([...mod.crewLogins({agr:'chef',tireur:'tireur',_equipage1:[{login:'conducteur'}],_equipage2:[{login:'renfort'}]})].sort(),['chef','conducteur','renfort','tireur']);
  const roles=mod.rolesFor({login:'agent',app_role:'agent'},{fonction:"Chef d'agrès 1 équipe"},new Set(['agent']),'agent');
  assert.ok(roles.has('personnel'));
  assert.ok(roles.has('chef_agres'));
  assert.ok(roles.has('responsable_equipe'));
  assert.ok(roles.has('astreinte_telephonique'));
  const adjoint=mod.rolesFor({login:'adjointe',app_role:'administrateur_caserne'},
    {fonction:'Adjoint au chef de centre'},new Set(),'');
  assert.ok(adjoint.has('adjoint_chef_centre'));
  assert.equal(adjoint.has('chef_centre'),false);
  const pilp=mod.rolesFor({login:'pilp',app_role:'agent'},
    {fonction:'Équipier',rights:['Tireur PILP']},new Set(),'');
  assert.ok(pilp.has('tireur_pilp'));
  assert.equal(mod.rolesFor({login:'agent',app_role:'agent'},
    {fonction:'Équipier',rights:['Interventions']},new Set(),'').has('tireur_pilp'),false);
  const now=new Date('2026-12-21T12:00:00Z');
  const link={login:'agent',auth_user_id:'00000000-0000-0000-0000-000000000001',caserne_id:'CIS05',app_role:'agent'};
  const rule={role_codes:['personnel'],recipient_ids:[]};
  const receive=(profile,access,credential,crew=new Set(),whichRule=rule)=>
    mod.recipientAllowed(link,profile,access,credential,crew,whichRule,new Set(),'',now,'CIS05');
  assert.equal(receive({fonction:'Équipier'},undefined,{active:true}),true);
  assert.equal(receive({fonction:'Équipier'},undefined,{active:true},new Set(['agent'])),false);
  assert.equal(receive({fonction:'Équipier'},undefined,{active:false}),false);
  assert.equal(receive({fonction:'Équipier'}, {status:'arret',starts_on:'2026-12-01',ends_on:'2026-12-31'}, {active:true}),false);
  assert.equal(receive({_personnelPeriods:[{kind:'disponibilite',start:'2026-12-01',end:'2027-12-31'}]},undefined,{active:true}),false);
  assert.equal(receive({fonction:'Équipier'},undefined,{active:true},new Set(),{role_codes:['chef_centre'],recipient_ids:[]}),false);
  const pilpRule={role_codes:['tireur_pilp'],recipient_ids:[]};
  assert.equal(receive({fonction:'Équipier',rights:['Tireur PILP']},undefined,{active:true},new Set(),pilpRule),true);
  assert.equal(receive({fonction:'Équipier',rights:['Tireur PILP']},undefined,{active:true},new Set(['agent']),pilpRule),false);
  assert.equal(receive({fonction:'Équipier',rights:['Interventions']},undefined,{active:true},new Set(),pilpRule),false);
  const formationLink={login:'formation',auth_user_id:'00000000-0000-0000-0000-000000000002',
    caserne_id:'CIS05',app_role:'responsable_formation'};
  assert.equal(mod.recipientAllowed(formationLink,{fonction:'Responsable formation'},undefined,
    {active:true},new Set(),{role_codes:['responsable_formation'],recipient_ids:[]},
    new Set(),'',now,'EMAJ'),true);
  assert.equal(mod.recipientAllowed(formationLink,{fonction:'Responsable formation'},undefined,
    {active:true},new Set(),{role_codes:['personnel'],recipient_ids:[]},
    new Set(),'',now,'EMAJ'),false);
  assert.equal(mod.recipientAllowed(formationLink,{fonction:'Responsable formation'},undefined,
    {active:true},new Set(['formation']),{role_codes:['responsable_formation'],recipient_ids:[]},
    new Set(),'',now,'EMAJ'),false);
  assert.equal(mod.preferenceAllows({enabled:true,muted_types:[],mute_until:'2026-12-31T23:59:59Z'},'intervention_pending',now),false);
  assert.equal(mod.preferenceAllows({enabled:true,muted_types:['intervention_pending']},'intervention_pending',now),false);
  assert.equal(mod.preferenceAllows({enabled:false},'intervention_pending',now),false);
  assert.equal(mod.preferenceAllows({enabled:true,mute_until:'2026-12-20T23:59:59Z'},'intervention_pending',now),true);
  delete globalThis.Deno;
});
