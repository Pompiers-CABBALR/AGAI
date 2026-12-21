const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const migration=path.join(__dirname,'../../supabase/migrations/20261221234500_emaj_special_profile_edit.sql');
const uid='11111111-1111-4111-8111-111111111111';
const sid='22222222-2222-4222-8222-222222222222';

test('fonctions État-Major : sauvegarde serveur ciblée, conflit et lecture personnelle protégée',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema auth; create schema agai_private;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('agai.test_uid',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,can_login boolean,can_operate boolean)
      language sql stable as $$ select current_setting('agai.test_login',true)::text,
        current_setting('agai.test_station',true)::text,current_setting('agai.test_role',true)::text,
        true,true $$;
      create table agai_private.profile_pin_grants(login text,auth_user_id uuid,
        session_id uuid,scope text,expires_at timestamptz);
      create table public.agai_identity_credentials(login text primary key,caserne_id text,
        app_role text,active boolean);
      create table public.records(id text primary key,caserne text,type text,
        data jsonb,deleted boolean default false,updated_at timestamptz default now(),updated_by text);
      create table public.agai_personnel_audit(caserne_id text,target_login text,
        actor_login text,action text,changes jsonb);
      insert into public.agai_identity_credentials values
        ('chef.test','EMAJ','chef_corps',true),
        ('formateur.test','CIS05','responsable_formation',true);
      insert into public.records(id,caserne,type,data) values
        ('_GLOBAL__global__main','_GLOBAL','global',
          '{"GLOBAL_ACCOUNTS":[{"l":"chef.test","role":"chef_corps","prenom":"Vincent","nom":"Test"}],"CASERNES":[]}'::jsonb),
        ('CIS05__user__formateur.test','CIS05','user',
          '{"l":"formateur.test","responsableFormation":true,"prenom":"Valéry","nom":"Test","fonctionsFormateur":["FPS"]}'::jsonb);`);
    await db.exec(fs.readFileSync(migration,'utf8'));
    await db.query('select set_config($1,$2,false)',['agai.test_login','super.test']);
    await db.query('select set_config($1,$2,false)',['agai.test_station','CIS05']);
    await db.query('select set_config($1,$2,false)',['agai.test_role','superadmin']);
    const update=(login,secondary,roles,expectedSecondary,expectedRoles)=>db.query(
      'select public.agai_emaj_profile_update($1,$2,$3,$4,$5) as profile',
      [login,secondary,JSON.stringify(roles),expectedSecondary,JSON.stringify(expectedRoles)]);
    let response=(await update('chef.test',"Chef d'agrès 1 équipe",['FOR ACC'],'',[])).rows[0].profile;
    assert.equal(response.fonction2,"Chef d'agrès 1 équipe");
    assert.deepEqual(response.fonctionsFormateur,['FOR ACC']);
    response=(await update('formateur.test',"Chef d'agrès tout engin",['FPS','FFPS'],'',['FPS'])).rows[0].profile;
    assert.equal(response.fonction2,"Chef d'agrès tout engin");
    assert.deepEqual(response.fonctionsFormateur,['FPS','FFPS']);
    const global=(await db.query(`select data from public.records where id='_GLOBAL__global__main'`)).rows[0].data;
    assert.deepEqual(global.CASERNES,[]);
    assert.equal(global.GLOBAL_ACCOUNTS[0].fonction2,"Chef d'agrès 1 équipe");
    assert.equal((await db.query('select count(*)::integer as n from public.agai_personnel_audit')).rows[0].n,1);
    await assert.rejects(update('chef.test','Équipier',[],'',[]),/AGAI_EMAJ_PROFILE_CHANGED/);
    await assert.rejects(update('chef.test','Équipier',['INCONNU'],"Chef d'agrès 1 équipe",['FOR ACC']),
      /AGAI_EMAJ_PROFILE_INVALID/);
    await db.query('select set_config($1,$2,false)',['agai.test_login','chef.test']);
    await db.query('select set_config($1,$2,false)',['agai.test_station','EMAJ']);
    await db.query('select set_config($1,$2,false)',['agai.test_role','chef_corps']);
    await db.query('select set_config($1,$2,false)',['agai.test_uid',uid]);
    await db.query('select set_config($1,$2,false)',
      ['request.jwt.claims',JSON.stringify({session_id:sid})]);
    await assert.rejects(db.query('select public.agai_emaj_profile_get($1)',['chef.test']),
      /AGAI_EMAJ_PROFILE_FORBIDDEN/);
    await db.query('insert into agai_private.profile_pin_grants values($1,$2,$3,$4,now()+interval \'10 minutes\')',
      ['chef.test',uid,sid,'profile']);
    assert.equal((await db.query('select public.agai_emaj_profile_get($1) as profile',
      ['chef.test'])).rows[0].profile.fonction2,"Chef d'agrès 1 équipe");
    await assert.rejects(update('chef.test','Équipier',[],"Chef d'agrès 1 équipe",['FOR ACC']),
      /AGAI_EMAJ_PROFILE_FORBIDDEN/);
    await assert.rejects(db.query('select public.agai_emaj_profile_get($1)',['formateur.test']),
      /AGAI_EMAJ_PROFILE_FORBIDDEN/);
  }finally{await db.close();}
});
