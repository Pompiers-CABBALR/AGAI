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


const fixName='20261223194656_weekend_forecast_conflicts_no_retry.sql';
const fix=fs.readFileSync(path.join(root,'supabase/migrations',fixName),'utf8');
const fallback=fs.readFileSync(path.join(root,'supabase/rollback',fixName),'utf8');
async function functions(db){return (await db.query("select p.oid,p.proname,p.prosrc,p.proacl,p.proowner,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','agai_private') and p.proname in ('weekend_save','weekend_decide','agai_weekend_save_station','agai_weekend_decide') order by n.nspname,p.proname")).rows;}
async function data(db){return (await db.query("select jsonb_build_object('crews',(select coalesce(jsonb_agg(to_jsonb(c) order by caserne_id,service_date),'[]') from public.agai_weekend_crews c),'requests',(select coalesce(jsonb_agg(to_jsonb(r) order by id),'[]') from public.agai_weekend_requests r),'audit',(select coalesce(jsonb_agg(to_jsonb(a) order by id),'[]') from agai_private.weekend_audit a)) as data")).rows[0].data;}
async function seedRequest(ctx,expected=0,team='E1'){
  return (await ctx.db.query("insert into public.agai_weekend_requests(caserne_id,service_date,role_key,team_id,source_login,candidate_login,expected_revision,reason,status,created_by) values('CIS05',$1::date,'chief',$2,'chief.test','candidate.test',$3,'Fixture replacement','approval_pending','chief.test') returning id",[ctx.future,team,expected])).rows[0].id;
}
const decide=(ctx,id)=>actorQuery(ctx.db,'select public.agai_weekend_decide($1::uuid,true) as data',[id]);

test('baseline SQL conflicts use 40001; fix changes only error codes and preserves data, owners, ACLs and dates',()=>isolated(async ctx=>{
  await save(ctx);await assert.rejects(save(ctx),e=>e.code==='40001'&&/AGAI_WEEKEND_STALE/.test(e.message));
  const before=await functions(ctx.db),rows=await data(ctx.db);
  assert.equal(before.length,4);await ctx.db.exec(fix);
  const after=await functions(ctx.db);
  assert.deepEqual(after,before.map(f=>({...f,prosrc:f.prosrc.replaceAll("'40001'","'PT409'")})));
  assert.deepEqual(await data(ctx.db),rows);
  await ctx.db.exec(fix);assert.deepEqual(await functions(ctx.db),after);assert.deepEqual(await data(ctx.db),rows);
}));
test('stale save is a nonretryable PT409 and cannot overwrite a successful concurrent save',()=>isolated(async ctx=>{
  await ctx.db.exec(fix);const first=await save(ctx);assert.equal(first.rows[0].data.revision,1);
  const before=await data(ctx.db);
  await assert.rejects(save(ctx),e=>e.code==='PT409'&&/AGAI_WEEKEND_STALE/.test(e.message));
  assert.deepEqual(await data(ctx.db),before);
  const updated=await save(ctx,ctx.future,'chief.test','driver.test',1);assert.equal(updated.rows[0].data.revision,2);
}));
test('stale replacement and changed team return PT409 without modifying crew, request or audit',()=>isolated(async ctx=>{
  await ctx.db.exec(fix);await save(ctx);
  // Un dimanche strictement futur évite le samedi déjà commencé et la fiche
  // historique du samedi 09/01/2027 conservée par setup().
  const replacementDay=(await ctx.db.query("select (current_date+1+((7-extract(isodow from (current_date+1))::integer+7)%7))::text as day")).rows[0].day;
  await ctx.db.query("update public.records set data=jsonb_set(data,array['planningRotations',$1],'[\"E1\"]',true) where id='CIS05__config__main'",[week(replacementDay)]);
  await ctx.db.query("update public.agai_weekend_crews set service_date=$1::date,week_key=$2 where service_date=$3::date",[replacementDay,week(replacementDay),ctx.future]);
  ctx.future=replacementDay;const id=await seedRequest(ctx);
  const before=await data(ctx.db);await assert.rejects(decide(ctx,id),e=>e.code==='PT409'&&/STALE/.test(e.message));
  assert.deepEqual(await data(ctx.db),before);
  await ctx.db.query("update public.agai_weekend_requests set team_id='another-team' where id=$1",[id]);
  const changed=await data(ctx.db);await assert.rejects(decide(ctx,id),e=>e.code==='PT409'&&/TEAM_CHANGED/.test(e.message));
  assert.deepEqual(await data(ctx.db),changed);
  await ctx.db.query("update public.agai_weekend_requests set team_id='E1',expected_revision=1 where id=$1",[id]);
  const ok=await decide(ctx,id);assert.equal(ok.rows[0].data.status,'approved');
  const saved=await data(ctx.db);assert.equal(saved.crews.find(c=>c.service_date===ctx.future).chief_login,'candidate.test');
}));
test('permissions, inactive accounts, past dates and the J-7 window remain enforced',()=>isolated(async ctx=>{
  await ctx.db.exec(fix);const before=await data(ctx.db);
  await assert.rejects(save(ctx,ctx.future,'chief.test','driver.test',0,{station:'CIS06'}),e=>e.code==='42501');
  await assert.rejects(save(ctx,ctx.future,'chief.test','driver.test',0,{login_ok:'false'}),e=>e.code==='42501');
  const soon=(await ctx.db.query("select (current_date+((6-extract(dow from current_date)::integer+7)%7))::text as day")).rows[0].day;
  await assert.rejects(save(ctx,soon,'chief.test','driver.test',0,{role:'superadmin'}),e=>e.code==='22023');
  await assert.rejects(save(ctx,'2026-01-03','chief.test','driver.test',0,{role:'superadmin'}),e=>e.code==='22023');
  assert.deepEqual(await data(ctx.db),before);
}));
test('safe fallback uses P0001, preserves rows and can be reapplied to PT409 without restoring the retry bug',()=>isolated(async ctx=>{
  await ctx.db.exec(fix);await save(ctx);const before=await data(ctx.db),attributes=await functions(ctx.db);
  await ctx.db.exec(fallback);await assert.rejects(save(ctx),e=>e.code==='P0001'&&/STALE/.test(e.message));
  assert.deepEqual(await data(ctx.db),before);await ctx.db.exec(fix);
  assert.deepEqual(await functions(ctx.db),attributes);assert.deepEqual(await data(ctx.db),before);
  await assert.rejects(save(ctx),e=>e.code==='PT409');
}));
test('source drift aborts the entire migration instead of overwriting an unreviewed server change',()=>isolated(async ctx=>{
  const def=(await ctx.db.query("select pg_get_functiondef('public.agai_weekend_save_station(text,date,text,text,integer)'::regprocedure) as sql")).rows[0].sql;
  await ctx.db.exec(def.replace('declare actor record;','-- fixture drift\ndeclare actor record;'));
  const before=await functions(ctx.db),rows=await data(ctx.db);
  await assert.rejects(ctx.db.exec(fix),/AGAI_WEEKEND_CONFLICT_BASELINE_CHANGED/);await ctx.db.exec('rollback');
  assert.deepEqual(await functions(ctx.db),before);assert.deepEqual(await data(ctx.db),rows);
}));
