const crypto=require('node:crypto');
exports.run=async function(c){
  const {assert,check,sql,query,one,quote,json,read,fixture,profile,protectedSnapshot,edge,rpc,get,request,ok,deny,login,elevate,users,sessions,gatewayUrl,traffic,migration,rollback}=c;
  const today=one("select (now() at time zone 'Europe/Paris')::date::text as day").day;
  const future=one("select ((now() at time zone 'Europe/Paris')::date+10)::text as day").day;
  const hdr={'x-agai-operational-caserne':'CIS02'};
  const acc=(name,headers={})=>rpc('agai_test_access',{},sessions[name],headers).then(ok);
  const grant=(enabled,revision,name='super.test')=>rpc('agai_personnel_station_grant_set',{p_login:'formation.test',p_station:'CIS02',p_enabled:enabled,p_expected_revision:revision},sessions[name]);
  const transfer=(name,target,day=today,actor='admin.source',key=crypto.randomUUID())=>rpc('agai_personnel_transfer_request',{p_login:name,p_target:target,p_date:day,p_action_key:key},sessions[actor]);
  const approve=(id,name,station,actor='super.test',stamp=profile(name,station).updated_at)=>rpc('agai_personnel_transfer_approve',{p_id:id,p_expected_updated_at:stamp},sessions[actor]);
  const patch=(id,data,session,headers={})=>request(gatewayUrl+'/rest/v1/records?id=eq.'+encodeURIComponent(id),{data},session.access_token,'PATCH',headers);
  const atomic=(id,station,data,session,headers={},revision=0)=>rpc('agai_atomic_upsert_record_auth',{p_id:station+'__iv__'+id,p_caserne:station,p_type:'iv',p_data:data,p_expected_record_revision:revision,p_action_id:crypto.randomUUID(),p_device_id:'fictional-real-auth',p_app_version:'prepared-v70'},session,headers);
  fixture('_GLOBAL','global','main',{CASERNES:['CIS01','CIS02','CIS03'].map(id=>({id,nom:'Centre fictif '+id})),GLOBAL_ACCOUNTS:[{l:'super.test',role:'superadmin',appRole:'superadmin',caserneId:'CIS01',nom:'Fictif',prenom:'Super'}]});
  for(const station of ['CIS01','CIS02','CIS03'])fixture(station,'config','main',{
    piquets:{_log:{keep:'fictional-preserved'},_replacementRevision:4,[future.replaceAll('-','')]:[{jour:0,debut:'07:00',fin:'19:00',membres:[{login:'last.test'}]}]},
    piquetsValidated:{20270104:true},disposValidated:{20270104:true},astrTelData:{historical:{hours:8}},adminLogins:[],fixture:'protected-exactly'});
  const accounts=[['super.test','CIS01','superadmin'],['admin.source','CIS01','administrateur_caserne'],['admin.target','CIS02','administrateur_caserne'],
    ['formation.test','CIS01','responsable_formation'],['migrant.test','CIS01','administrateur_caserne'],['other.test','CIS01','agent'],['last.test','CIS01','agent']];
  for(const [name,station,role] of accounts){
    const password=crypto.randomBytes(24).toString('base64url')+'!aA9',salt=crypto.randomBytes(16);
    const hash=salt.toString('hex')+':'+crypto.pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
    users[name]={password,pin:name==='super.test'?'581936':'749285'};
    sql(`insert into public.agai_identity_credentials(login,caserne_id,password_hash,app_role,first_name,last_name) values(${quote(name)},${quote(station)},${quote(hash)},${quote(role)},'Fictif',${quote(name)});`);
    const data={l:name,nom:name,prenom:'Fictif',caserneId:station,appRole:role,rl:'Utilisateur',grade:'Sergent',fonction:'Chef d’agrès tout engin',
      rights:["Prise d'appel",'Interventions',"Chef d'agrès"],gradeHistory:[{effectiveDate:'2024-01-01',grade:'Caporal'},{effectiveDate:'2026-01-01',grade:'Sergent'}],
      fonctionsFormateur:['FORAC','FFPS'],_personnelPeriods:[],_personnelHistory:[]};
    if(name==='formation.test')data.responsableFormation=true;
    if(name==='migrant.test')Object.assign(data,{responsableFormation:true,rights:[...data.rights,'Administration'],_personnelPeriods:[{kind:'arret',start:today,end:null}],
      _personnelHistory:[{status:'arret',start:today,end:null,actor:'admin.source'}],_personnelExits:[{kind:'demission',start:'2023-01-01',cancelledFrom:'2023-02-01'}]});
    fixture(station,'user',name,data);sessions[name]=await login(name);
  }
  sql(`insert into public.agai_personnel_access(login,status,starts_on,revision) values('migrant.test','arret',${quote(today)},1);`);
  fixture('CIS02','dispo','20990104__someone.else',{login:'someone.else',wk:'20990104',slots:[1,2]});
  const protectedBefore=protectedSnapshot(),recordsBefore=query('select * from public.records order by id'),credentialsBefore=query('select * from public.agai_identity_credentials order by login');
  let migrationRequest,sourceBefore,identityBefore,accessBefore,temporary,recoveryToken,oldMigrant=sessions['migrant.test'];
  await check('Seven fictional accounts log in through the real AGAI Edge and GoTrue; signed sessions exist in Auth',async()=>{
    for(const [name,session] of Object.entries(sessions)){
      const actual=ok(await request(gatewayUrl+'/auth/v1/user',undefined,session.access_token));assert.equal(actual.id,session.user.id);
      const claims=JSON.parse(Buffer.from(session.access_token.split('.')[1],'base64url').toString());
      assert.equal(one(`select user_id::text from auth.sessions where id=${quote(claims.session_id)}`).user_id,actual.id);
      assert.equal((await acc(name)).uid,actual.id);
    }
    assert.ok(one('select count(*)::int as n from auth.schema_migrations').n>20);
    assert.equal(one('select count(*)::int as n from auth.users').n,7);
  });
  await check('Migration alone is disabled and changes no account, business record, piquet or validation',async()=>{
    sql(read(migration));assert.equal(one('select enabled from agai_private.personnel_feature_policy where singleton').enabled,false);
    assert.deepEqual(query('select * from public.records order by id'),recordsBefore);
    assert.deepEqual(query("select c.* from (select to_jsonb(x)-'auth_email_station' as v from public.agai_identity_credentials x) r cross join lateral jsonb_to_record(r.v) as c(login text,caserne_id text,password_hash text,app_role text,first_name text,last_name text,active boolean,source_updated_at timestamptz,created_at timestamptz) order by login"),credentialsBefore);
    sql(read('supabase/activation/personnel-stations-transfers.sql'));
    // Explicit schema-cache reload is local only, after the new invoker APIs exist.
    sql("notify pgrst,'reload schema'");
  });
  await check('New RPCs require real authentication and the real session-bound superadmin PIN',async()=>{
    // PostgREST receives schema notifications asynchronously.
    for(let i=0;i<30;i++){const r=await rpc('agai_personnel_station_grants',{},sessions['formation.test']);if(r.status!==404)break;await new Promise(r=>setTimeout(r,100));}
    deny(await rpc('agai_personnel_station_grants',{}),/permission|denied|AUTH|FORBIDDEN/);
    deny(await grant(true,0),/SUPERADMIN_REQUIRED/);
    await elevate('super.test','superadmin');await elevate('admin.source');await elevate('admin.target');await elevate('migrant.test');
    deny(await grant(true,0,'admin.source'),/SUPERADMIN_REQUIRED/);
    assert.equal((await acc('super.test')).access.app_role,'superadmin');
    // Another real GoTrue session for the same superadmin does not inherit the PIN grant.
    const second=await login('super.test');deny(await rpc('agai_personnel_station_grant_set',{p_login:'formation.test',p_station:'CIS02',p_enabled:true,p_expected_revision:0},second),/SUPERADMIN_REQUIRED/);
  });
  await check('A forged station header alone gives no access; concurrent identical grants create one audit entry',async()=>{
    assert.equal((await acc('formation.test',hdr)).access,null);
    assert.deepEqual(ok(await get('records?caserne=eq.CIS02',sessions['formation.test'],hdr)),[]);
    const out=await Promise.all([grant(true,0),grant(true,0)]);out.forEach(ok);
    assert.equal(one('select count(*)::int as n from agai_private.training_station_grant_audit').n,1);
    deny(await grant(false,0),/STALE_GRANT/);
    const own=ok(await rpc('agai_personnel_station_grants',{},sessions['formation.test']));assert.deepEqual(own.stations,['CIS01','CIS02']);
  });
  await check('Additional station permits operations without administration or disclosure of unvalidated availability',async()=>{
    assert.deepEqual((await acc('formation.test',hdr)).access,{login:'formation.test',caserne_id:'CIS02',app_role:'agent',can_login:true,can_operate:true});
    const rows=ok(await get('agai_records_sync?caserne=eq.CIS02',sessions['formation.test'],hdr));
    assert.equal(rows.some(r=>r.type==='dispo'),false);
    assert.equal(rows.find(r=>r.type==='config').data._planningRead.restricted,true);
    const p=await patch('CIS02__config__main',{intrusion:true},sessions['formation.test'],hdr);assert.ok(p.status===204||p.status>=400);assert.deepEqual(protectedSnapshot(),protectedBefore);
    deny(await rpc('agai_personnel_transfer_request',{p_login:'other.test',p_target:'CIS03',p_date:today,p_action_key:crypto.randomUUID()},sessions['formation.test'],hdr),/FORBIDDEN|INVALID_TRANSFER/);
  });
  await check('External operational roster contains identity and qualifications, without private history or a second local account',async()=>{
    const roster=ok(await rpc('agai_personnel_external_roster',{p_station:'CIS02'},sessions['admin.target']));assert.equal(roster.length,1);
    assert.equal(roster[0].l,'formation.test');assert.equal(roster[0]._operationalExternal,true);assert.equal(roster[0].grade,'Sergent');
    for(const f of ['password_hash','p','email','_personnelPeriods','_personnelHistory','responsableFormation'])assert.equal(f in roster[0],false,f);
    assert.equal(one("select count(*)::int as n from public.records where id='CIS02__user__formation.test'").n,0);
  });
  await check('Phone duty and actual atomic call/departure accept the attached trainer and reject double engagement across stations',async()=>{
    const phone=await request(gatewayUrl+'/rest/v1/records',{id:'CIS02__astrTelDuty__fictional-phone',caserne:'CIS02',type:'astrTelDuty',data:{login:'formation.test',start:today+'T07:00:00',end:today+'T19:00:00'}},sessions['admin.target'].access_token);assert.equal(phone.status,201,JSON.stringify(phone.value));
    const allocation=ok(await rpc('agai_reserve_apl',{p_action_key:crypto.randomUUID(),p_purpose:'appel'},sessions['formation.test'],hdr));
    const call=ok(await atomic('attached-call','CIS02',{id:'attached-call',s:'en-attente',h:today.replaceAll('-','')+'0900',_statusRevision:0,_numApl:allocation.apl,_aplReservationKey:allocation.actionKey},sessions['formation.test'],hdr));assert.equal(call.ok,true);
    const started=ok(await atomic('attached-call','CIS02',{...call.data,s:'en-cours',agr:'formation.test',_equipage1:[{login:'formation.test',role:'ca'}],_statusRevision:1},sessions['formation.test'],hdr,call.recordRevision));assert.equal(started.status,'en-cours');
    deny(await atomic('double-call','CIS01',{id:'double-call',s:'en-cours',agr:'formation.test',_statusRevision:1},sessions['formation.test']),/PERSON_ALREADY_ENGAGED/);
    sql("update public.records set data=jsonb_set(data,'{s}','\"terminee\"') where id='CIS02__iv__attached-call'");
  });
  await check('Actual renfort departure uses the additional station and retains the trainer name and grade',async()=>{
    fixture('CIS01','iv','source-renfort',{id:'source-renfort',s:'en-cours',agr:'other.test'});
    const id=crypto.randomUUID(),key=crypto.randomUUID();sql(`insert into public.agai_renfort_requests(id,request_key,source_record_id,source_caserne,destination_caserne,kind,source_snapshot,status,requested_by) values(${quote(id)},${quote(crypto.randomUUID())},'CIS01__iv__source-renfort','CIS01','CIS02','personnel',${json({ivId:'source-renfort',ivNature:'Fictif',ivCommune:'Fictive'})},'accepte','admin.source')`);
    const args={p_id:id,p_members:['formation.test'],p_vehicle:'',p_action_key:key};
    const start=ok(await rpc('agai_test_start_renfort',args,sessions['formation.test'],hdr));assert.equal(start.status,'en-cours');
    assert.deepEqual(ok(await rpc('agai_test_start_renfort',args,sessions['formation.test'],hdr)),start);
    const crew=one('select data from public.records where id='+quote(start.localRecordId)).data._equipage1;assert.equal(crew[0].nom,'formation.test');assert.equal(crew[0].grade,'Sergent');
    sql("update public.records set data=jsonb_set(data,'{s}','\"terminee\"') where id in ('CIS01__iv__source-renfort',"+quote(start.localRecordId)+')');
  });
  await check('Revocation takes effect on an already-open real session, retaining past phone duty and intervention records',async()=>{
    ok(await grant(false,1));assert.equal((await acc('formation.test',hdr)).access,null);
    deny(await atomic('revoked-call','CIS02',{id:'revoked-call',s:'en-attente'},sessions['formation.test'],hdr),/WRITE_FORBIDDEN/);
    const assignment=await request(gatewayUrl+'/rest/v1/records',{id:'CIS02__astrTelDuty__revoked-phone',caserne:'CIS02',type:'astrTelDuty',data:{login:'formation.test'}},sessions['admin.target'].access_token);deny(assignment,/STATION_NOT_GRANTED/);
    assert.equal(one("select count(*)::int as n from public.records where id in ('CIS02__astrTelDuty__fictional-phone','CIS02__iv__attached-call')").n,2);
    ok(await grant(true,2));
  });
  await check('A current work stoppage blocks additional-station operational rights and roster assignments',async()=>{
    sql(`insert into public.agai_personnel_access(login,status,starts_on) values('formation.test','arret',${quote(today)})`);
    assert.equal((await acc('formation.test',hdr)).access.can_operate,false);
    const roster=ok(await rpc('agai_personnel_external_roster',{p_station:'CIS02'},sessions['admin.target']));assert.equal(roster[0]._operationalBlocked,true);
    deny(await atomic('sick-call','CIS02',{id:'sick-call',s:'en-cours',agr:'formation.test'},sessions['formation.test'],hdr),/WRITE_FORBIDDEN|STATION_NOT_GRANTED/);
    sql("delete from public.agai_personnel_access where login='formation.test'");
  });
  await check('Mutation request is source-scoped and safe to retry after an actual lost HTTP response',async()=>{
    deny(await transfer('migrant.test','CIS03',today,'admin.target'),/INVALID_TRANSFER/);
    const key=crypto.randomUUID();c.setDrop('/rest/v1/rpc/agai_personnel_transfer_request');
    const lost=await transfer('migrant.test','CIS02',today,'admin.source',key);assert.equal(lost.status,503);
    migrationRequest=ok(await transfer('migrant.test','CIS02',today,'admin.source',key));assert.equal(migrationRequest.status,'requested');
    deny(await transfer('migrant.test','CIS03',today,'admin.source',key),/ACTION_KEY_REUSED/);
    sourceBefore=profile('migrant.test','CIS01').data;
    identityBefore=one("select c.password_hash,l.auth_user_id::text,c.caserne_id,c.app_role,u.email,u.encrypted_password from public.agai_identity_credentials c join public.agai_auth_links l using(login) join auth.users u on u.id=l.auth_user_id where c.login='migrant.test'");
    accessBefore=query("select * from public.agai_personnel_access where login='migrant.test'");
  });
  await check('Future requests cannot be activated early, and an ordinary administrator cannot approve a mutation',async()=>{
    const futureRequest=ok(await transfer('other.test','CIS02',future));deny(await approve(futureRequest.id,'other.test','CIS01'),/EFFECTIVE_DATE_REQUIRED/);
    assert.equal(one("select count(*)::int as n from public.records where id='CIS02__user__other.test'").n,0);
    ok(await rpc('agai_personnel_transfer_cancel',{p_id:futureRequest.id},sessions['admin.source']));
    deny(await approve(migrationRequest.id,'migrant.test','CIS01','admin.source'),/SUPERADMIN_REQUIRED/);
    deny(await approve(migrationRequest.id,'migrant.test','CIS01','super.test','2000-01-01T00:00:00Z'),/STALE_DOSSIER/);
  });
  await check('Existing fictional piquets block a conflicting mutation and are never modified',async()=>{
    const req=ok(await transfer('last.test','CIS02'));deny(await approve(req.id,'last.test','CIS01'),/FUTURE_PIQUETS_REVIEW_REQUIRED/);
    assert.deepEqual(protectedSnapshot(),protectedBefore);ok(await rpc('agai_personnel_transfer_cancel',{p_id:req.id},sessions['admin.source']));
  });
  await check('Concurrent confirmations commit one mutation with preserved identity, password, grades, qualifications and work stoppage',async()=>{
    const stamp=profile('migrant.test','CIS01').updated_at;
    const responses=await Promise.all([approve(migrationRequest.id,'migrant.test','CIS01','super.test',stamp),approve(migrationRequest.id,'migrant.test','CIS01','super.test',stamp)]);responses.forEach(r=>assert.equal(ok(r).status,'approved'));
    const src=profile('migrant.test','CIS01').data,dst=profile('migrant.test','CIS02').data;
    for(const f of ['gradeHistory','_personnelPeriods','_personnelExits','fonctionsFormateur']){assert.deepEqual(src[f],sourceBefore[f]);assert.deepEqual(dst[f],sourceBefore[f]);}
    assert.equal(dst.responsableFormation,false);assert.equal(dst.appRole,'agent');assert.equal(dst.rights.includes('Administration'),false);
    assert.equal(src._personnelTransferredOut.requestId,migrationRequest.id);assert.equal(dst._personnelTransferredIn.source,'CIS01');
    assert.equal(dst._personnelHistory.filter(h=>h.status==='mutation').length,1);
    const identity=one("select c.password_hash,l.auth_user_id::text,c.caserne_id,c.app_role,c.auth_email_station,u.email,u.encrypted_password from public.agai_identity_credentials c join public.agai_auth_links l using(login) join auth.users u on u.id=l.auth_user_id where c.login='migrant.test'");
    for(const f of ['password_hash','auth_user_id','email','encrypted_password'])assert.equal(identity[f],identityBefore[f],f);
    assert.equal(identity.caserne_id,'CIS02');assert.equal(identity.auth_email_station,'CIS01');
    assert.deepEqual(query("select * from public.agai_personnel_access where login='migrant.test'"),accessBefore);assert.deepEqual(protectedSnapshot(),protectedBefore);
  });
  await check('Old real session immediately loses former station administrator rights after the transfer',async()=>{
    const a=await acc('migrant.test');assert.equal(a.uid,identityBefore.auth_user_id);assert.deepEqual(a.access,{login:'migrant.test',caserne_id:'CIS02',app_role:'agent',can_login:true,can_operate:false});
    assert.equal((await acc('migrant.test',{'x-agai-admin-caserne':'CIS01'})).access,null);
    deny(await rpc('agai_personnel_career_read',{p_login:'other.test',p_station:'CIS01'},oldMigrant),/FORBIDDEN/);
  });
  await check('Metadata repair failure leaves the official transfer and original Auth password intact; retry reconnects',async()=>{
    const beforePassword=traffic.passwordUpdates;c.setFailure('metadata');
    const failed=await edge('login',{login:'migrant.test',password:users['migrant.test'].password});deny(failed,/identity_update_failed/);
    c.setFailure('');sessions['migrant.test']=await login('migrant.test');const session=sessions['migrant.test'];
    assert.equal(session.user.id,identityBefore.auth_user_id);assert.equal(session.user.email,identityBefore.email);
    assert.equal(session.user.app_metadata.caserne_id,'CIS02');assert.equal(session.user.app_metadata.app_role,'agent');
    assert.equal(traffic.passwordUpdates,beforePassword);assert.equal(one('select encrypted_password from auth.users where id='+quote(session.user.id)).encrypted_password,identityBefore.encrypted_password);
    assert.equal(ok(await request(gatewayUrl+'/auth/v1/user',undefined,oldMigrant.access_token)).id,session.user.id);
    assert.equal(one('select count(*)::int as n from auth.users').n,7);
  });
  await check('A real refresh token remains usable after the move and retains the same identity and current rights',async()=>{
    const r=ok(await request(gatewayUrl+'/auth/v1/token?grant_type=refresh_token',{refresh_token:oldMigrant.refresh_token}));assert.equal(r.user.id,identityBefore.auth_user_id);
    const a=ok(await rpc('agai_test_access',{},r)).access;assert.equal(a.caserne_id,'CIS02');assert.equal(a.app_role,'agent');assert.equal(a.can_operate,false);
  });
  await check('Archived and imported records reject stale writes without erasing either history',async()=>{
    const archive=profile('migrant.test','CIS01').data,destination=profile('migrant.test','CIS02').data;
    deny(await patch('CIS01__user__migrant.test',{...archive,grade:'Caporal'},sessions['super.test']),/ARCHIVE_IMMUTABLE/);
    deny(await patch('CIS02__user__migrant.test',sourceBefore,sessions['super.test']),/STALE_DOSSIER/);
    const stripped={...destination};delete stripped._personnelHistory;deny(await patch('CIS02__user__migrant.test',stripped,sessions['super.test']),/MUTATION_HISTORY_IMMUTABLE/);
    assert.deepEqual(profile('migrant.test','CIS01').data,archive);assert.deepEqual(profile('migrant.test','CIS02').data,destination);
  });
  await check('Origin and destination managers retain appropriate career access; ordinary colleagues receive the private-data projection',async()=>{
    const source=ok(await rpc('agai_personnel_career_read',{p_login:'migrant.test',p_station:'CIS01'},sessions['admin.source']));assert.equal(source.profile._personnelTransferredOut.target,'CIS02');
    const dest=ok(await rpc('agai_personnel_career_read',{p_login:'migrant.test',p_station:'CIS02'},sessions['admin.target']));assert.deepEqual(dest.profile.gradeHistory,sourceBefore.gradeHistory);assert.deepEqual(dest.profile._personnelPeriods,sourceBefore._personnelPeriods);assert.equal(dest.visits.length,1);
    assert.deepEqual(ok(await get('records?id=eq.CIS01__user__migrant.test',sessions['other.test'])),[]);
    const peers=ok(await get('agai_records_sync?id=eq.CIS01__user__migrant.test',sessions['other.test']));assert.equal(peers.length,1);assert.equal(peers[0].data._personnelReadRestricted,true);
    assert.equal('_personnelHistory' in peers[0].data,false);assert.doesNotMatch(JSON.stringify(peers[0].data._personnelPeriods),/arret|actor|recordedAt/);
    deny(await rpc('agai_personnel_career_read',{p_login:'migrant.test',p_station:'CIS01'},sessions['other.test']),/FORBIDDEN/);
  });
  await check('Subsequent move and return preserve every visit and the stable technical Auth address',async()=>{
    const second=ok(await transfer('migrant.test','CIS03',today,'super.test'));ok(await approve(second.id,'migrant.test','CIS02'));
    const back=ok(await transfer('migrant.test','CIS01',today,'super.test'));ok(await approve(back.id,'migrant.test','CIS03'));
    const career=ok(await rpc('agai_personnel_career_read',{p_login:'migrant.test',p_station:'CIS01'},sessions['super.test']));assert.equal(career.visits.length,3);assert.equal(career.profile._personnelHistory.filter(h=>h.status==='mutation').length,3);
    sessions['migrant.test']=await login('migrant.test');assert.equal(sessions['migrant.test'].user.id,identityBefore.auth_user_id);assert.equal(sessions['migrant.test'].user.app_metadata.caserne_id,'CIS01');
    assert.equal(sessions['migrant.test'].user.email,identityBefore.email);assert.equal(traffic.passwordUpdates,0);assert.deepEqual(protectedSnapshot(),protectedBefore);
  });
  await check('A provisional password after mutation expires in 24 hours and grants no Auth session or data access',async()=>{
    const next=ok(await transfer('migrant.test','CIS02',today,'super.test'));ok(await approve(next.id,'migrant.test','CIS01'));
    const issued=ok(await edge('admin_reset_provisional',{login:'migrant.test'},sessions['super.test']));temporary=issued.temporaryPassword;
    assert.equal(one("select expires_at-issued_at=interval '24 hours' as exact from agai_private.password_recoveries where login='migrant.test'").exact,true);
    deny(await rpc('agai_test_access',{},sessions['migrant.test']),/password|PASSWORD/);
    const before=one('select count(*)::int as n from auth.sessions').n;
    const limited=ok(await edge('login',{login:'migrant.test',password:temporary}));assert.equal(limited.status,'password_change_required');assert.equal(limited.session,undefined);recoveryToken=limited.resetToken;
    assert.equal(one('select count(*)::int as n from auth.sessions').n,before);
    const direct=await request(gatewayUrl+'/auth/v1/token?grant_type=password',{email:identityBefore.email,password:temporary});deny(direct);
  });
  await check('A failed stable-identity lookup during password recovery releases the claim for safe retry',async()=>{
    const next=crypto.randomBytes(24).toString('base64url')+'!aA9';c.setFailure('identity_lookup');
    const failed=await edge('complete_password_reset',{login:'migrant.test',resetToken:recoveryToken,newPassword:next,confirmPassword:next});deny(failed,/password_reset_unavailable/);c.setFailure('');
    const state=one("select state,claim_id from agai_private.password_recoveries where login='migrant.test'");assert.equal(state.state,'pending');assert.equal(state.claim_id,null);
    assert.equal(traffic.passwordUpdates,0);assert.equal(one('select encrypted_password from auth.users where id='+quote(identityBefore.auth_user_id)).encrypted_password,identityBefore.encrypted_password);
  });
  await check('Completing recovery uses the original technical address, revokes old sessions and reconnects the same moved identity',async()=>{
    const next=crypto.randomBytes(24).toString('base64url')+'!aA9';const result=ok(await edge('complete_password_reset',{login:'migrant.test',resetToken:recoveryToken,newPassword:next,confirmPassword:next}));assert.equal(result.status,'password_updated');
    users['migrant.test'].password=next;sessions['migrant.test']=await login('migrant.test');
    assert.equal(sessions['migrant.test'].user.id,identityBefore.auth_user_id);assert.equal(sessions['migrant.test'].user.email,identityBefore.email);assert.equal(sessions['migrant.test'].user.app_metadata.caserne_id,'CIS02');
    assert.equal((await acc('migrant.test')).access.can_operate,false);deny(await rpc('agai_test_access',{},oldMigrant));
    assert.equal(traffic.passwordUpdates,1);assert.equal(one("select count(*)::int as n from agai_private.password_recovery_audit where action='completed'").n,1);
    assert.equal(one('select count(*)::int as n from auth.users').n,7);assert.deepEqual(protectedSnapshot(),protectedBefore);
  });
  await check('Withdrawal of the training role revokes the existing grant immediately without resurrection on reappointment',async()=>{
    sql("update public.agai_identity_credentials set app_role='agent' where login='formation.test';update public.agai_auth_links set app_role='agent' where login='formation.test'");
    assert.equal((await acc('formation.test',hdr)).access,null);
    sql("update public.agai_identity_credentials set app_role='responsable_formation' where login='formation.test';update public.agai_auth_links set app_role='responsable_formation' where login='formation.test'");
    assert.equal((await acc('formation.test',hdr)).access,null);assert.equal(one("select active from agai_private.training_station_grants where login='formation.test' and caserne_id='CIS02'").active,false);
  });
  await check('Rollback stops new actions while keeping all visits, Auth accounts, passwords, piquets and validations',async()=>{
    const archive=query('select * from public.records order by id'),transfers=query('select * from agai_private.career_transfers order by id');
    sql(read(rollback));assert.equal(one('select enabled from agai_private.personnel_feature_policy where singleton').enabled,false);
    deny(await transfer('other.test','CIS02',today,'super.test'),/INVALID_TRANSFER|DISABLED/);
    assert.deepEqual(query('select * from public.records order by id'),archive);assert.deepEqual(query('select * from agai_private.career_transfers order by id'),transfers);
    const session=await login('migrant.test');assert.equal(session.user.id,identityBefore.auth_user_id);assert.equal(session.user.email,identityBefore.email);
    assert.deepEqual(protectedSnapshot(),protectedBefore);assert.equal(one('select count(*)::int as n from auth.users').n,7);assert.equal(traffic.passwordUpdates,1);
  });
};
