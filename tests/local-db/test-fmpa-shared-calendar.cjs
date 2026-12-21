const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const sql=fs.readFileSync(path.join(__dirname,
  '../../supabase/migrations/20261220202951_fmpa_shared_calendar.sql'),'utf8');
const call=(db,name,args)=>db.query(`select public.${name}(${args}) as data`);

test('FMPA : mois pedagogique, droits par caserne, horaires et historique',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key,caserne text,type text,
        data jsonb not null,deleted boolean not null default false);
      insert into public.records values('_GLOBAL__global__main','_GLOBAL','global',
        '{"CASERNES":[{"id":"CIS02"},{"id":"CIS05"}]}',false);
      insert into public.records values('CIS02__user__viewer','CIS02','user',
        '{"l":"viewer","fonction":"Chef de centre"}',false);
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,
        can_login boolean,can_operate boolean)
      language sql stable as $$ select 'viewer'::text,
        current_setting('agai.station',true)::text,
        current_setting('agai.role',true)::text,true,true $$;`);
    await db.exec(sql);
    const privilege=(await db.query("select "
      +"has_column_privilege('authenticated','public.agai_fmpa_dates','requested_by','SELECT') as private_read, "
      +"has_column_privilege('authenticated','public.agai_fmpa_dates','session_date','SELECT') as calendar_read"))
      .rows[0];
    assert.equal(privilege.private_read,false);
    assert.equal(privilege.calendar_read,true);
    const as=async(role,station)=>{
      await db.query('select set_config($1,$2,false)', ['agai.role',role]);
      await db.query('select set_config($1,$2,false)', ['agai.station',station]);
    };

    await as('agent','CIS02');
    await assert.rejects(call(db,'agai_fmpa_set_theme',"2099,2,'ARI'"),/AGAI_FMPA_FORBIDDEN/);
    await assert.rejects(call(db,'agai_fmpa_submit_date',
      "'CIS02','2099-01-30',2099,2,'request'"),/AGAI_FMPA_FORBIDDEN/);

    await as('chef_centre','CIS02');
    const requested=(await call(db,'agai_fmpa_submit_date',
      "'CIS02','2099-01-30',2099,2,'request'")).rows[0].data;
    assert.equal(requested.status,'requested');
    assert.equal(requested.program_month,2);
    assert.equal(requested.session_date,'2099-01-30');
    await assert.rejects(call(db,'agai_fmpa_submit_date',
      "'CIS05','2099-01-31',2099,2,'request'"),/AGAI_FMPA_FORBIDDEN/);
    await assert.rejects(call(db,'agai_fmpa_submit_date',
      "'CIS02','2099-01-31',2099,2,'publish'"),/AGAI_FMPA_FORBIDDEN/);
    await as('administrateur_caserne','CIS02');
    const adminRequest=(await call(db,'agai_fmpa_submit_date',
      "'CIS02','2099-02-01',2099,2,'request'")).rows[0].data;
    assert.equal(adminRequest.status,'requested');
    await db.query(`update public.records set data=jsonb_set(data,'{fonction}',
      '"Equipier"'::jsonb) where id='CIS02__user__viewer'`);
    await assert.rejects(call(db,'agai_fmpa_submit_date',
      "'CIS02','2099-02-02',2099,2,'request'"),/AGAI_FMPA_FORBIDDEN/);

    await as('responsable_formation','CIS05');
    const theme=(await call(db,'agai_fmpa_set_theme',"2099,2,'Secourisme'"))
      .rows[0].data;
    assert.equal(theme.theme,'Secourisme');
    const approved=(await db.query(
      'select public.agai_fmpa_update_date($1,$2,$3) as data',
      [requested.id,requested.updated_at,'approve'])).rows[0].data;
    assert.equal(approved.status,'confirmed');
    await assert.rejects(db.query(
      'select public.agai_fmpa_update_date($1,$2,$3) as data',
      [requested.id,requested.updated_at,'revise']),/AGAI_FMPA_DATE_CHANGED/);

    await as('administrateur_caserne','CIS05');
    await assert.rejects(db.query(
      'select public.agai_fmpa_update_date($1,$2,$3,null,null,null,$4,$5,$6)',
      [approved.id,approved.updated_at,'hours','08:00','12:00','Divion']),/AGAI_FMPA_FORBIDDEN/);
    await as('administrateur_caserne','CIS02');
    const timed=(await db.query(
      'select public.agai_fmpa_update_date($1,$2,$3,null,null,null,$4,$5,$6) as data',
      [approved.id,approved.updated_at,'hours','08:00','12:00',''])).rows[0].data;
    assert.equal(timed.lieu,'');
    assert.equal(timed.start_time,'08:00:00');

    await as('responsable_formation','CIS05');
    const revised=(await db.query(
      'select public.agai_fmpa_update_date($1,$2,$3,$4,$5,$6) as data',
      [timed.id,timed.updated_at,'revise','2099-01-31',2099,2])).rows[0].data;
    assert.equal(revised.session_date,'2099-01-31');
    assert.equal(revised.program_month,2);
    assert.equal((await db.query('select count(*)::integer as n from agai_private.fmpa_calendar_audit')).rows[0].n,6);
  }finally{await db.close();}
});

test('FMPA : lecture par RLS, aucune ecriture directe du navigateur',()=>{
  assert.match(sql,/alter table public\.agai_fmpa_dates enable row level security/);
  assert.match(sql,/grant select \(program_year,program_month,theme\)[\s\S]*?on public\.agai_fmpa_themes to authenticated/);
  assert.match(sql,/grant select \(id,caserne_id,session_date,[\s\S]*?updated_at\)[\s\S]*?on public\.agai_fmpa_dates to authenticated/);
  assert.doesNotMatch(sql,/grant select on public\.agai_fmpa_themes, public\.agai_fmpa_dates/);
  assert.doesNotMatch(sql,/grant (insert|update|delete) on public\.agai_fmpa_/i);
  assert.match(sql,/revoke all on function public\.agai_fmpa_update_date\([\s\S]*?from public, anon, authenticated/);
});
