const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'../..');
const migration='20261223142031_weekend_forecast_multiple_years.sql';
const up=fs.readFileSync(path.join(root,'supabase/migrations',migration),'utf8');
const down=fs.readFileSync(path.join(root,'supabase/rollback',migration),'utf8');
const baseFiles=fs.readdirSync(path.join(root,'supabase/migrations'))
  .filter(name=>/^202612210930/.test(name)).sort();
const dateKey=d=>d.toISOString().slice(0,10);
function saturday(year){
  const date=new Date(Date.UTC(year,0,15,12));
  while(date.getUTCDay()!==6)date.setUTCDate(date.getUTCDate()+1);
  return dateKey(date);
}
function week(date){
  const value=new Date(date+'T12:00:00Z');
  value.setUTCDate(value.getUTCDate()-(value.getUTCDay()+6)%7);
  return dateKey(value).replaceAll('-','');
}
async function setup(patched=true){
  const db=new PGlite();
  try{
    await db.exec(`create role anon;create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key,caserne text,type text,data jsonb,
        deleted boolean not null default false);
      grant select on public.records to authenticated;
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,can_login boolean,can_operate boolean)
      language sql stable security definer set search_path='' as $$
        select current_setting('agai.test_login',true),current_setting('agai.test_station',true),
          current_setting('agai.test_role',true),current_setting('agai.test_login_ok',true)='true',
          current_setting('agai.test_operate_ok',true)='true' $$;
      grant usage on schema agai_private to authenticated;
      grant execute on function agai_private.current_access() to authenticated;`);
    for(const file of baseFiles)await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',file),'utf8'));
    const futureYear=Math.max(2028,new Date().getUTCFullYear()+2),future=saturday(futureYear);
    const later=saturday(futureYear+1);
    const config={astrConfig:{weekStartDay:1,weekStartHour:7},
      planningRotations:{[week(future)]:['E1'],[week(later)]:['E1']}};
    const records=[['CIS05__config__main','config',config],
      ['CIS05__equipe__E1','equipe',{caserneId:'CIS05',resp:'responsable.test',membres:['chief.test','driver.test']}],
      ['CIS05__user__chief.test','user',{grade:'Sergent'}],
      ['CIS05__user__driver.test','user',{grade:'Caporal'}],
      ['CIS05__user__candidate.test','user',{grade:'Sergent'}]];
    for(const [id,type,data] of records)await db.query(
      "insert into public.records(id,caserne,type,data) values($1,'CIS05',$2,$3::jsonb)",[id,type,JSON.stringify(data)]);
    // Historical fixture exists before the change; the migration must preserve it.
    await db.exec(`insert into public.agai_weekend_crews
      (caserne_id,service_date,week_key,team_id,chief_login,driver_login,updated_by)
      values('CIS05','2027-01-09','20270104','E1','chief.test','driver.test','fictitious-seed')`);
    if(patched)await db.exec(up);
    return {db,future,later};
  }catch(error){await db.close();throw error;}
}
async function isolated(run,patched=true){
  const ctx=await setup(patched);
  try{await run(ctx);}finally{await ctx.db.close();}
}
async function actorQuery(db,sql,params=[],actor={}){
  await db.exec('reset role;begin');
  try{
    const claims={login:'responsable.test',station:'CIS05',role:'agent',login_ok:'true',operate_ok:'true',...actor};
    for(const [key,value] of Object.entries(claims))await db.query('select set_config($1,$2,true)',
      ['agai.test_'+key,String(value)]);
    await db.exec('set local role authenticated');
    const value=await db.query(sql,params);
    await db.exec('commit');return value;
  }catch(error){await db.exec('rollback');throw error;}
}
const save=(ctx,date=ctx.future,chief='chief.test',driver='driver.test',revision=0,actor={})=>
  actorQuery(ctx.db,'select public.agai_weekend_save_station($1,$2::date,$3,$4,$5) as data',
    ['CIS05',date,chief,driver,revision],actor);
async function snapshot(db){
  await db.exec('reset role');
  return (await db.query('select to_jsonb(c) as data from public.agai_weekend_crews c order by caserne_id,service_date')).rows;
}
async function failedDDL(db,sql,pattern){
  await assert.rejects(db.exec(sql),pattern);await db.exec('rollback');
}

test('baseline reproduces the 2027 limit; migration preserves existing crews and allows the responsible team to save another year',()=>isolated(async ctx=>{
  const before=await snapshot(ctx.db);
  await assert.rejects(save(ctx),/AGAI_WEEKEND_LOCKED/);
  const acl=(await ctx.db.query(`select proacl::text,proowner from pg_proc where
    oid='public.agai_weekend_save_station(text,date,text,text,integer)'::regprocedure`)).rows;
  await ctx.db.exec(up);assert.deepEqual(await snapshot(ctx.db),before);
  const result=await save(ctx);
  assert.equal(result.rows[0].data.service_date,ctx.future);
  assert.equal(result.rows[0].data.updated_by,'responsable.test');
  assert.deepEqual((await ctx.db.query(`select proacl::text,proowner from pg_proc where
    oid='public.agai_weekend_save_station(text,date,text,text,integer)'::regprocedure`)).rows,acl);
  const saved=await snapshot(ctx.db);await ctx.db.exec(up);assert.deepEqual(await snapshot(ctx.db),saved);
},false));

test('another station, unassigned agent and inactive account cannot change the future crew',()=>isolated(async ctx=>{
  const before=await snapshot(ctx.db);
  await assert.rejects(save(ctx,ctx.future,'chief.test','driver.test',0,{station:'CIS06'}),/MANAGER_REQUIRED/);
  await assert.rejects(save(ctx,ctx.future,'chief.test','driver.test',0,{login:'other.test'}),/MANAGER_REQUIRED/);
  await assert.rejects(save(ctx,ctx.future,'chief.test','driver.test',0,{login_ok:'false'}),/LOGIN_REQUIRED/);
  assert.deepEqual(await snapshot(ctx.db),before);
  const visible=await actorQuery(ctx.db,'select service_date from public.agai_weekend_crews',[],{station:'CIS06'});
  assert.equal(visible.rows.length,0);
}));

test('qualification, partial crews and revision checks remain effective for another year',()=>isolated(async ctx=>{
  await assert.rejects(save(ctx,ctx.future,'driver.test',null),/CREW_INVALID/);
  const first=await save(ctx,ctx.future,'chief.test',null);
  assert.equal(first.rows[0].data.driver_login,null);
  await assert.rejects(save(ctx),/STALE/);
  const next=await save(ctx,ctx.future,'chief.test','driver.test',1);
  assert.equal(next.rows[0].data.revision,2);
  await assert.rejects(save(ctx,null),/LOCKED/);
  await assert.rejects(save(ctx,'2100-01-16'),/LOCKED/);
}));

test('past dates and J-7 remain locked even for a superadministrator',()=>isolated(async ctx=>{
  const past=(await ctx.db.query(`select (current_date-7)::text as day`)).rows[0].day;
  await assert.rejects(save(ctx,past,'chief.test','driver.test',0,{role:'superadmin'}),/LOCKED/);
  const soon=(await ctx.db.query(`select (current_date+((6-extract(dow from current_date)::integer+7)%7))::text as day`)).rows[0].day;
  await assert.rejects(save(ctx,soon,'chief.test','driver.test',0,{role:'superadmin'}),/LOCKED/);
}));

test('database date guard allows today and refuses yesterday using the Paris calendar day',()=>isolated(async ctx=>{
  await ctx.db.exec(`create temporary table weekend_guard_fixture(service_date date,note text);
    create trigger guard_fixture before insert or update or delete on weekend_guard_fixture
      for each row execute function agai_private.weekend_block_past_changes();
    insert into weekend_guard_fixture values((now() at time zone 'Europe/Paris')::date,'today');
    update weekend_guard_fixture set note='same-day update';`);
  await assert.rejects(ctx.db.exec(`insert into weekend_guard_fixture
    values((now() at time zone 'Europe/Paris')::date-1,'yesterday')`),/PAST_DATE_READ_ONLY/);
  assert.equal((await ctx.db.query('select note from weekend_guard_fixture')).rows[0].note,'same-day update');
}));

test('past crews and replacement approvals cannot be changed or deleted through a privileged SQL writer',()=>isolated(async ctx=>{
  const past=(await ctx.db.query(`select ((now() at time zone 'Europe/Paris')::date
    -((extract(dow from now() at time zone 'Europe/Paris')::integer+1)%7)-7)::text as day`)).rows[0].day;
  // Trusted local fixture setup only. Both date guards are re-enabled before every attempted edit.
  await ctx.db.exec(`alter table public.agai_weekend_crews disable trigger agai_weekend_no_past_changes;
    alter table public.agai_weekend_requests disable trigger agai_weekend_no_past_changes;`);
  await ctx.db.query(`insert into public.agai_weekend_crews
    (caserne_id,service_date,week_key,team_id,chief_login,driver_login,updated_by)
    values('CIS05',$1::date,$2,'E1','chief.test','driver.test','fictitious-history')`,[past,week(past)]);
  await ctx.db.query(`insert into public.agai_weekend_requests(caserne_id,service_date,role_key,team_id,
    source_login,candidate_login,expected_revision,reason,created_by,status)
    values('CIS05',$1::date,'chief','E1','chief.test','candidate.test',1,'Fictitious history','chief.test','approval_pending')`,[past]);
  await ctx.db.exec(`alter table public.agai_weekend_crews enable trigger agai_weekend_no_past_changes;
    alter table public.agai_weekend_requests enable trigger agai_weekend_no_past_changes;`);
  const before=await snapshot(ctx.db);
  for(const sql of [
    `update public.agai_weekend_crews set driver_login=null where service_date='${past}'`,
    `update public.agai_weekend_crews set service_date='${ctx.future}' where service_date='${past}'`,
    `delete from public.agai_weekend_crews where service_date='${past}'`,
    `update public.agai_weekend_requests set status='approved' where service_date='${past}'`,
    `delete from public.agai_weekend_requests where service_date='${past}'`,
  ])await assert.rejects(ctx.db.exec(sql),/PAST_DATE_READ_ONLY/);
  assert.deepEqual(await snapshot(ctx.db),before);
  assert.equal((await ctx.db.query(`select status from public.agai_weekend_requests where service_date=$1::date`,[past])).rows[0].status,'approval_pending');
  const visible=await actorQuery(ctx.db,'select service_date from public.agai_weekend_crews where service_date=$1::date',[past]);
  assert.equal(visible.rows.length,1,'Past crew remains readable');
}));

test('safe rollback restores the old API and keeps 2027 data when no other year has been saved',()=>isolated(async ctx=>{
  const original=(await ctx.db.query(`select pg_get_functiondef(
    'public.agai_weekend_save_station(text,date,text,text,integer)'::regprocedure) as definition`)).rows[0].definition;
  const before=await snapshot(ctx.db);await ctx.db.exec(up);await ctx.db.exec(down);
  assert.deepEqual(await snapshot(ctx.db),before);
  assert.equal((await ctx.db.query(`select pg_get_functiondef(
    'public.agai_weekend_save_station(text,date,text,text,integer)'::regprocedure) as definition`)).rows[0].definition.replace(/\r\n/g,'\n'),original.replace(/\r\n/g,'\n'));
  await ctx.db.exec(up);await save(ctx);
},false));

test('rollback refuses to discard saved crews from another year and remains atomic',()=>isolated(async ctx=>{
  await save(ctx);const before=await snapshot(ctx.db);
  await failedDDL(ctx.db,down,/ROLLBACK_HAS_OTHER_YEARS/);
  assert.deepEqual(await snapshot(ctx.db),before);
  assert.equal((await ctx.db.query(`select count(*)::int as n from pg_trigger where
    tgname='agai_weekend_no_past_changes' and not tgisinternal`)).rows[0].n,2);
  await save(ctx,ctx.later);
}));
