const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./personnel-test-db.cjs');
const key=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');

test('rattachements et mutations : SQL réel sur données fictives, archives et absence de modification des piquets',async t=>{
  const c=await setup(),{db,actor,rootMode,rpc,today,insert,profile}=c;
  const one=async(sql,args=[])=> (await db.query(sql,args)).rows[0];
  const request=(login,target,date=today,n=1)=>rpc('personnel_transfer_request',{p_login:login,p_target:target,p_date:date,p_action_key:key(n)});
  const approve=async(id,login,station)=>{const p=await profile(login,station);return rpc('personnel_transfer_approve',{p_id:id,p_expected_updated_at:p.updated_at});};
  const businessSnapshot=async()=>{
    await rootMode();return (await db.query("select jsonb_agg(to_jsonb(r) order by id) as rows from public.records r where type<>'user'")).rows[0].rows;
  };
  let migrationRequest,sourceBefore,identityBefore,historyBefore,protectedBefore;
  try{
    await t.test('installation sans modification d’un dossier, compte, piquet ou validation',async()=>{
      assert.equal(c.initialEnabled,false,'la migration seule ne met pas les mutations en service');
      assert.deepEqual((await one('select jsonb_agg(to_jsonb(r) order by id) as rows from public.records r')).rows,c.before);
      assert.deepEqual((await one("select jsonb_agg(to_jsonb(r)-'auth_email_station' order by login) as rows from public.agai_identity_credentials r")).rows,c.credBefore);
    });
    await t.test('aucun droit superadmin issu d’une revendication modifiable du client',async()=>{
      await actor('other.test',{}, {app_role:'superadmin'});
      await assert.rejects(rpc('personnel_station_grant_set',{p_login:'lead.test',p_station:'CIS02',p_enabled:true,p_expected_revision:0}),/SUPERADMIN_REQUIRED/);
      assert.equal((await one('select app_role from agai_private.current_access()')).app_role,'agent');
    });
    await t.test('un rattachement supplémentaire exige le vrai mode superadmin actif',async()=>{
      await actor('admin.source');
      await assert.rejects(rpc('personnel_station_grant_set',{p_login:'lead.test',p_station:'CIS02',p_enabled:true,p_expected_revision:0}),/SUPERADMIN_REQUIRED/);
      await rootMode();await db.exec("update agai_private.profile_pin_grants set expires_at=now()-interval '1 minute' where login='sa.test'");
      await actor('sa.test');
      await assert.rejects(rpc('personnel_station_grant_set',{p_login:'lead.test',p_station:'CIS02',p_enabled:true,p_expected_revision:0}),/SUPERADMIN_REQUIRED/);
      await rootMode();await db.exec("update agai_private.profile_pin_grants set expires_at=now()+interval '1 hour' where login='sa.test'");
    });
    await t.test('une caserne non accordée est refusée avant et après fabrication d’un en-tête',async()=>{
      await actor('lead.test');assert.deepEqual((await rpc('personnel_station_grants')).stations,['CIS01']);
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});
      assert.equal((await one('select count(*)::int as n from agai_private.current_access()')).n,0);
      assert.equal((await one("select count(*)::int as n from public.records where caserne='CIS02'")).n,0);
    });
    await t.test('attribution, rejeu d’une réponse perdue et refus d’une révision périmée',async()=>{
      await actor('sa.test');
      const args={p_login:'lead.test',p_station:'CIS02',p_enabled:true,p_expected_revision:0};
      assert.deepEqual((await rpc('personnel_station_grant_set',args)).stations,['CIS01','CIS02']);
      await rpc('personnel_station_grant_set',args);
      await assert.rejects(rpc('personnel_station_grant_set',{...args,p_enabled:false}),/STALE_GRANT/);
      await rootMode();assert.equal((await one('select count(*)::int as n from agai_private.training_station_grant_audit')).n,1);
    });
    await t.test('dans une caserne supplémentaire, les pouvoirs restent ceux d’un agent opérationnel',async()=>{
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});
      assert.deepEqual(await one('select * from agai_private.current_access()'),{login:'lead.test',caserne_id:'CIS02',app_role:'agent',can_login:true,can_operate:true});
      for(const type of ['config','user','equipe','fmpa','dispo'])assert.equal((await one('select agai_private.personnel_operational_write($1,$2) as ok',['CIS02',type])).ok,false,type);
      assert.equal((await one("select agai_private.personnel_operational_write('CIS02','iv') as ok")).ok,true);
      const result=await db.query("update public.records set data=data||'{\"intrusion\":true}' where id='CIS02__config__main' returning id");
      assert.equal(result.rows.length,0);
      assert.equal((await one("select count(*)::int as n from public.agai_records_sync where type='dispo' and data->>'login'='someone.else'")).n,0,'la semaine non publiée reste confidentielle');
    });
    await t.test('projection de sélection minimale, sans copie de compte ni périodes privées',async()=>{
      await actor('admin.target');const roster=await rpc('personnel_external_roster',{p_station:'CIS02'});
      assert.equal(roster.length,1);assert.equal(roster[0].l,'lead.test');assert.equal(roster[0]._operationalExternal,true);
      for(const field of ['password_hash','p','email','_personnelPeriods','_personnelHistory','responsableFormation'])assert.equal(field in roster[0],false,field);
      assert.deepEqual(roster[0].rights,["Prise d'appel",'Interventions',"Chef d'agrès"]);
      await rootMode();assert.equal((await one("select count(*)::int as n from public.records where id='CIS02__user__lead.test'")).n,0);
    });
    await t.test('permanence et équipage autorisés, puis retrait sans effacer leur historique',async()=>{
      await actor('admin.target');await db.exec('reset role'); // contexte interne des RPC opérationnels existants
      await insert('CIS02','astrTelDuty','phone-fiction',{login:'lead.test',start:today+'T07:00:00',end:today+'T19:00:00'});
      await insert('CIS02','iv','iv-fiction',{s:'en-attente',agr:'lead.test',_equipage1:[{login:'lead.test'}]});
      await actor('sa.test');await rpc('personnel_station_grant_set',{p_login:'lead.test',p_station:'CIS02',p_enabled:false,p_expected_revision:1});
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});assert.equal((await one('select count(*)::int as n from agai_private.current_access()')).n,0);
      await actor('admin.target');await db.exec('reset role');
      await assert.rejects(insert('CIS02','astrTelDuty','phone-refused',{login:'lead.test'}),/STATION_NOT_GRANTED/);
      await db.exec("update public.records set data=data||'{\"note\":\"historique conservé\"}' where id='CIS02__iv__iv-fiction'");
      assert.equal((await one("select count(*)::int as n from public.records where id in ('CIS02__astrTelDuty__phone-fiction','CIS02__iv__iv-fiction')")).n,2);
    });
    await t.test('arrêt de travail appliqué aussi dans la caserne supplémentaire',async()=>{
      await actor('sa.test');await rpc('personnel_station_grant_set',{p_login:'lead.test',p_station:'CIS02',p_enabled:true,p_expected_revision:2});
      await rootMode();await db.query('insert into public.agai_personnel_access values($1,$2,$3,null,1)',['lead.test','arret',today]);
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});assert.equal((await one('select can_operate from agai_private.current_access()')).can_operate,false);
      await actor('admin.target');const roster=await rpc('personnel_external_roster',{p_station:'CIS02'});assert.equal(roster[0]._operationalBlocked,true);
      await db.exec('reset role');await assert.rejects(insert('CIS02','iv','iv-arret',{s:'en-cours',agr:'lead.test'}),/STATION_NOT_GRANTED/);
      await rootMode();await db.exec("delete from public.agai_personnel_access where login='lead.test'");
    });
    await t.test('une session sous mot de passe provisoire ne contourne pas le nouveau contrôle',async()=>{
      await rootMode();await db.query("insert into agai_private.password_recoveries values($1,'pending')",[c.ids['lead.test'].uid]);
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});assert.equal((await one('select count(*)::int as n from agai_private.current_access()')).n,0);
      await rootMode();await db.exec('delete from agai_private.password_recoveries');
    });
    await t.test('vrais RPC opérationnels : appel et départ dans la caserne accordée, refus d’un double engagement',async()=>{
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});
      const call={id:'call-fixture',h:today.replaceAll('-','')+'_1200',s:'en-attente',op:'lead.test'};
      const added=await rpc('atomic_upsert_record_auth',{p_id:'CIS02__iv__call-fixture',p_caserne:'CIS02',p_type:'iv',p_data:JSON.stringify(call)});
      assert.equal(added.ok,true);assert.equal((await one("select updated_by from public.records where id='CIS02__iv__call-fixture'")).updated_by,'lead.test');
      const data={...added.data,s:'en-cours',agr:'lead.test',_equipage1:[{login:'lead.test'}],_statusRevision:1};
      const started=await rpc('atomic_upsert_record_auth',{p_id:'CIS02__iv__call-fixture',p_caserne:'CIS02',p_type:'iv',p_data:JSON.stringify(data),p_expected_record_revision:added.recordRevision});
      assert.equal(started.status,'en-cours');
      await actor('lead.test');await assert.rejects(rpc('atomic_upsert_record_auth',{p_id:'CIS01__iv__double-fixture',p_caserne:'CIS01',p_type:'iv',
        p_data:JSON.stringify({id:'double-fixture',s:'en-cours',agr:'lead.test',_statusRevision:1})}),/PERSON_ALREADY_ENGAGED/);
      await rootMode();await db.exec("update public.records set data=jsonb_set(data,'{s}','\"terminee\"') where id='CIS02__iv__call-fixture'");
    });
    await t.test('le vrai départ en renfort accepte le rattachement et conserve le nom et le grade de l’agent',async()=>{
      await rootMode();await insert('CIS01','iv','source-renfort-fixture',{id:'source-renfort-fixture',s:'en-cours',agr:'other.test'});
      const id=key(91);await db.query("insert into public.agai_renfort_requests(id,request_key,source_record_id,source_caserne,destination_caserne,kind,source_snapshot,status,requested_by) values($1,$2,'CIS01__iv__source-renfort-fixture','CIS01','CIS02','personnel',$3,'accepte','admin.source')",[id,key(92),JSON.stringify({ivId:'source-renfort-fixture',ivNature:'Fictif',ivCommune:'Fictive'})]);
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});
      const start=()=>db.query('select agai_private.start_renfort($1,$2,$3,$4) as data',[id,['lead.test'],'',key(93)]);
      const result=(await start()).rows[0].data;assert.equal(result.status,'en-cours');assert.deepEqual((await start()).rows[0].data,result);
      const crew=(await one('select data from public.records where id=$1',[result.localRecordId])).data._equipage1;
      assert.equal(crew[0].nom,'lead.test');assert.equal(crew[0].grade,'Sergent');
      await rootMode();await db.exec("update public.records set data=jsonb_set(data,'{s}','\"terminee\"') where id in ('CIS01__iv__source-renfort-fixture','"+result.localRecordId+"')");
    });
    await t.test('demande de mutation idempotente et limitée à la caserne de départ',async()=>{
      await actor('admin.target');await assert.rejects(request('migrant.test','CIS03'),/INVALID_TRANSFER/);
      await actor('admin.source');migrationRequest=await request('migrant.test','CIS02');assert.equal(migrationRequest.status,'requested');
      assert.deepEqual(await request('migrant.test','CIS02'),migrationRequest);
      await assert.rejects(request('migrant.test','CIS03'),/ACTION_KEY_REUSED/);
      await rootMode();sourceBefore=(await profile('migrant.test','CIS01')).data;
      identityBefore=await one("select c.password_hash,l.auth_user_id,c.caserne_id,c.app_role from public.agai_identity_credentials c join public.agai_auth_links l using(login) where c.login='migrant.test'");
      historyBefore=(await one("select jsonb_agg(to_jsonb(a)) as data from public.agai_personnel_access a where login='migrant.test'")).data;
      protectedBefore=await businessSnapshot();
    });
    await t.test('préparation future sans création ni accès prématuré au dossier destination',async()=>{
      await actor('admin.source');const future=(await one("select ((now() at time zone 'Europe/Paris')::date+10)::text as day")).day;
      const req=await request('other.test','CIS02',future,2);
      await actor('sa.test');await assert.rejects(approve(req.id,'other.test','CIS01'),/EFFECTIVE_DATE_REQUIRED/);
      await rootMode();assert.equal((await one("select count(*)::int as n from public.records where id='CIS02__user__other.test'")).n,0);
      await actor('admin.source');await rpc('personnel_transfer_cancel',{p_id:req.id});
    });
    await t.test('validation réservée au superadmin et refus d’un dossier périmé',async()=>{
      await actor('admin.source');await assert.rejects(approve(migrationRequest.id,'migrant.test','CIS01'),/SUPERADMIN_REQUIRED/);
      await actor('sa.test');const p=await profile('migrant.test','CIS01');
      await rootMode();await db.exec("update public.records set updated_at=clock_timestamp() where id='CIS01__user__migrant.test'");
      await actor('sa.test');await assert.rejects(rpc('personnel_transfer_approve',{p_id:migrationRequest.id,p_expected_updated_at:p.updated_at}),/STALE_DOSSIER/);
    });
    await t.test('des piquets futurs bloquent la mutation et restent strictement identiques',async()=>{
      await rootMode();const original=(await one("select data from public.records where id='CIS01__config__main'")).data;
      const next={...original,piquets:{...original.piquets,[today.replaceAll('-','')]:[{jour:0,debut:'07:00',fin:'19:00',membres:[{login:'migrant.test'}]}]}};
      await db.query("update public.records set data=$1 where id='CIS01__config__main'",[JSON.stringify(next)]);
      const before=await businessSnapshot();await actor('sa.test');await assert.rejects(approve(migrationRequest.id,'migrant.test','CIS01'),/FUTURE_PIQUETS_REVIEW_REQUIRED/);
      assert.deepEqual(await businessSnapshot(),before);
      await db.query("update public.records set data=$1 where id='CIS01__config__main'",[JSON.stringify(original)]);
      protectedBefore=await businessSnapshot();
    });
    await t.test('intervention en cours et dossier destination actif empêchent un transfert partiel',async()=>{
      await rootMode();await insert('CIS01','iv','busy-fixture',{s:'en-cours',agr:'migrant.test'});
      await actor('sa.test');await assert.rejects(approve(migrationRequest.id,'migrant.test','CIS01'),/OPEN_OPERATION/);
      await rootMode();await db.exec("delete from public.records where id='CIS01__iv__busy-fixture'");
      await insert('CIS02','user','migrant.test',{l:'migrant.test',nom:'Collision fictive'});
      await actor('sa.test');await assert.rejects(approve(migrationRequest.id,'migrant.test','CIS01'),/TARGET_ALREADY_ACTIVE/);
      await rootMode();await db.exec("delete from public.records where id='CIS02__user__migrant.test'");
    });
    await t.test('une permanence téléphonique à venir bloque la mutation sans effacer cette permanence',async()=>{
      await rootMode();await insert('CIS01','astrTelDuty','migrant-phone-fixture',{login:'migrant.test',start:today+'T07:00',end:today+'T19:00'});
      await actor('sa.test');await assert.rejects(approve(migrationRequest.id,'migrant.test','CIS01'),/FUTURE_PHONE_REVIEW_REQUIRED/);
      assert.equal((await one("select count(*)::int as n from public.records where id='CIS01__astrTelDuty__migrant-phone-fixture'")).n,1);
      await rootMode();await db.exec("delete from public.records where id='CIS01__astrTelDuty__migrant-phone-fixture'");
    });
    await t.test('validation atomique : grades, qualifications, arrêt, accès et identité sont conservés',async()=>{
      await actor('sa.test');const result=await approve(migrationRequest.id,'migrant.test','CIS01');assert.equal(result.status,'approved');
      const src=(await profile('migrant.test','CIS01')).data,dst=(await profile('migrant.test','CIS02')).data;
      for(const field of ['gradeHistory','_personnelPeriods','_personnelExits','fonctionsFormateur']){
        assert.deepEqual(src[field],sourceBefore[field]);assert.deepEqual(dst[field],sourceBefore[field]);
      }
      assert.equal(dst.responsableFormation,false);assert.equal(dst.appRole,'agent');assert.equal(dst.rights.includes('Administration'),false);
      assert.equal(src._personnelTransferredOut.requestId,migrationRequest.id);assert.equal(dst._personnelTransferredIn.source,'CIS01');
      await rootMode();const identity=await one("select c.password_hash,l.auth_user_id,c.caserne_id,c.app_role,c.auth_email_station from public.agai_identity_credentials c join public.agai_auth_links l using(login) where c.login='migrant.test'");
      assert.equal(identity.password_hash,identityBefore.password_hash);assert.equal(identity.auth_user_id,identityBefore.auth_user_id);
      assert.equal(identity.caserne_id,'CIS02');assert.equal(identity.app_role,'agent');assert.equal(identity.auth_email_station,'CIS01');
      assert.deepEqual((await one("select jsonb_agg(to_jsonb(a)) as data from public.agai_personnel_access a where login='migrant.test'")).data,historyBefore);
      assert.deepEqual(await businessSnapshot(),protectedBefore);
    });
    await t.test('rejouer une confirmation ne produit ni double archive ni double mutation',async()=>{
      await actor('sa.test');const data=await rpc('personnel_transfer_approve',{p_id:migrationRequest.id,p_expected_updated_at:'2000-01-01T00:00:00Z'});
      assert.equal(data.status,'approved');await rootMode();assert.equal((await one("select count(*)::int as n from agai_private.career_transfers where id=$1",[migrationRequest.id])).n,1);
    });
    await t.test('l’ancienne session lit le nouveau statut et ne reprend pas les pouvoirs de l’ancienne caserne',async()=>{
      await actor('migrant.test',{}, {app_role:'administrateur_caserne',caserne_id:'CIS01'});
      assert.deepEqual(await one('select * from agai_private.current_access()'),{login:'migrant.test',caserne_id:'CIS02',app_role:'agent',can_login:true,can_operate:false});
      await assert.rejects(rpc('personnel_career_read',{p_login:'other.test',p_station:'CIS01'}),/FORBIDDEN/);
      await actor('migrant.test',{'x-agai-admin-caserne':'CIS01'});assert.equal((await one('select count(*)::int as n from agai_private.current_access()')).n,0);
    });
    await t.test('une archive et une ancienne copie locale ne peuvent pas écraser le dossier officiel',async()=>{
      await actor('sa.test');
      await assert.rejects(db.query("update public.records set data=data||'{\"grade\":\"Caporal\"}' where id='CIS01__user__migrant.test'"),/ARCHIVE_IMMUTABLE/);
      await assert.rejects(db.query("update public.records set data=$1 where id='CIS02__user__migrant.test'",[JSON.stringify(sourceBefore)]),/STALE_DOSSIER/);
      await assert.rejects(db.query("update public.records set data=data-'_personnelHistory' where id='CIS02__user__migrant.test'"),/MUTATION_HISTORY_IMMUTABLE/);
    });
    await t.test('un collègue ne télécharge pas le journal ni le motif des arrêts importés',async()=>{
      await actor('last.test');
      assert.equal((await one("select count(*)::int as n from public.records where id='CIS01__user__migrant.test'")).n,0,'archive brute protégée');
      const safe=await one("select data from public.agai_records_sync where id='CIS01__user__migrant.test'");
      assert.equal(safe.data.l,'migrant.test');assert.equal(safe.data._personnelReadRestricted,true);
      assert.equal('_personnelHistory' in safe.data,false);assert.equal('_personnelArrivalId' in safe.data,false);
      assert.doesNotMatch(JSON.stringify(safe.data._personnelPeriods),/arret|actor|recordedAt/);
      await assert.rejects(rpc('personnel_career_read',{p_login:'migrant.test',p_station:'CIS01'}),/FORBIDDEN/);
    });
    await t.test('source et accueil consultent le dossier utile, sans révéler un autre agent ni le suivi postérieur au départ',async()=>{
      await rootMode();await db.exec("insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action,changes) values('CIS02','migrant.test','admin.target','update','{\"new_station_only\":true}'),('CIS01','other.test','admin.source','update','{\"other_agent_secret\":true}')");
      await actor('admin.source');const archived=await rpc('personnel_career_read',{p_login:'migrant.test',p_station:'CIS01'});
      assert.equal(archived.profile._personnelTransferredOut.target,'CIS02');assert.doesNotMatch(JSON.stringify(archived),/new_station_only|other_agent_secret/);
      await actor('admin.target');const active=await rpc('personnel_career_read',{p_login:'migrant.test',p_station:'CIS02'});
      assert.match(JSON.stringify(active),/new_station_only/);assert.doesNotMatch(JSON.stringify(active),/other_agent_secret/);
      assert.deepEqual(active.profile.gradeHistory,sourceBefore.gradeHistory);assert.equal(active.visits.length,1);
      await assert.rejects(rpc('personnel_career_read',{p_login:'other.test',p_station:'CIS01'}),/FORBIDDEN/);
    });
    await t.test('journal paginé complet au-delà des 150 dernières actions de caserne',async()=>{
      await rootMode();await db.exec("insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action,changes) select 'CIS02','migrant.test','admin.target','update',jsonb_build_object('sequence',i) from generate_series(1,205) i");
      await actor('admin.target');const first=await rpc('personnel_career_read',{p_login:'migrant.test',p_station:'CIS02'});
      assert.equal(first.audit.length,200);assert.ok(first.nextBefore);
      const next=await rpc('personnel_career_read',{p_login:'migrant.test',p_station:'CIS02',p_before:first.nextBefore});
      const all=first.audit.concat(next.audit);assert.ok(all.length>=205);assert.equal(new Set(all.map(a=>a.id)).size,all.length);assert.equal(next.nextBefore,null);
    });
    await t.test('transfert successif puis retour dans l’ancienne caserne, sans remplacer l’ancien passage historique',async()=>{
      await actor('sa.test');const second=await request('migrant.test','CIS03',today,3);await approve(second.id,'migrant.test','CIS02');
      const back=await request('migrant.test','CIS01',today,4);await approve(back.id,'migrant.test','CIS03');
      const active=await rpc('personnel_career_read',{p_login:'migrant.test',p_station:'CIS01'});assert.equal(active.visits.length,3);
      assert.deepEqual(active.profile.gradeHistory,sourceBefore.gradeHistory);assert.equal(active.profile._personnelHistory.filter(h=>h.status==='mutation').length,3);
      await rootMode();const initial=await one('select source_snapshot,previous_destination_snapshot from agai_private.career_transfers where id=$1',[back.id]);
      assert.equal(initial.previous_destination_snapshot._personnelTransferredOut.requestId,migrationRequest.id);
      assert.equal((await one("select auth_email_station from public.agai_identity_credentials where login='migrant.test'")).auth_email_station,'CIS01');
      assert.deepEqual(await businessSnapshot(),protectedBefore);
    });
    await t.test('échec après la première écriture : aucun départ partiel ni perte de dossier',async()=>{
      await actor('sa.test');const req=await request('last.test','CIS02',today,5);const before=(await profile('last.test','CIS01')).data;
      await rootMode();await db.exec("create function public.fixture_fail_transfer() returns trigger language plpgsql as $$begin if new.id='CIS02__user__last.test' then raise exception 'FIXTURE_AFTER_SOURCE';end if;return new;end$$;create trigger zz_fixture_fail_transfer before insert on public.records for each row execute function public.fixture_fail_transfer();");
      await actor('sa.test');await assert.rejects(approve(req.id,'last.test','CIS01'),/FIXTURE_AFTER_SOURCE/);
      assert.deepEqual((await profile('last.test','CIS01')).data,before);
      await rootMode();assert.equal((await one('select status from agai_private.career_transfers where id=$1',[req.id])).status,'requested');
      assert.equal((await one("select caserne_id from public.agai_identity_credentials where login='last.test'")).caserne_id,'CIS01');
      assert.equal((await one("select count(*)::int as n from public.records where id='CIS02__user__last.test'")).n,0);
      await db.exec('drop trigger zz_fixture_fail_transfer on public.records;drop function public.fixture_fail_transfer();');
      await actor('sa.test');assert.equal((await approve(req.id,'last.test','CIS01')).status,'approved');
    });
    await t.test('les tables privées et les fonctions ne sont pas ouvertes aux visiteurs anonymes',async()=>{
      await rootMode();await db.exec('set role anon');
      await assert.rejects(rpc('personnel_station_grants'),e=>e.code==='42501');
      await assert.rejects(db.query('select * from agai_private.career_transfers'),e=>e.code==='42501');
      await db.exec('reset role;set role authenticated');await assert.rejects(db.query('select * from agai_private.career_transfers'),e=>e.code==='42501');
    });
    await t.test('retirer puis redonner le rôle formation ne réactive pas les anciennes casernes',async()=>{
      await rootMode();await db.exec("update public.agai_identity_credentials set app_role='agent' where login='lead.test';update public.agai_auth_links set app_role='agent' where login='lead.test';");
      assert.equal((await one("select count(*)::int as n from agai_private.training_station_grants where login='lead.test' and active")).n,0);
      await db.exec("update public.agai_identity_credentials set app_role='responsable_formation' where login='lead.test';update public.agai_auth_links set app_role='responsable_formation' where login='lead.test';");
      await actor('lead.test',{'x-agai-operational-caserne':'CIS02'});assert.equal((await one('select count(*)::int as n from agai_private.current_access()')).n,0);
    });
    await t.test('retour arrière : historique et comptes transférés conservés, nouvelles mutations bloquées',async()=>{
      await rootMode();const before=(await one('select jsonb_agg(to_jsonb(t) order by id) as data from agai_private.career_transfers t')).data;
      const protectedRows=await businessSnapshot();await db.exec(c.read('supabase/rollback/'+c.migration));
      assert.deepEqual((await one('select jsonb_agg(to_jsonb(t) order by id) as data from agai_private.career_transfers t')).data,before);
      assert.deepEqual(await businessSnapshot(),protectedRows);
      await actor('sa.test');await assert.rejects(request('other.test','CIS02',today,6),/INVALID_TRANSFER/);
      await actor('migrant.test');assert.equal((await one('select caserne_id from agai_private.current_access()')).caserne_id,'CIS01');
      await actor('admin.target');assert.equal((await rpc('personnel_career_read',{p_login:'last.test',p_station:'CIS02'})).profile.l,'last.test');
    });
  }finally{await db.close();}
});
