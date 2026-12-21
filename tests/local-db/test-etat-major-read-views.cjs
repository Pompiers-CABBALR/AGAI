const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const migration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261220221832_etat_major_staffing_training_read_20261220.sql'),'utf8');
const rosterMigration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261221064252_emaj_trainer_roster.sql'),'utf8');

test('les effectifs et formateurs restent des vues minimales réservées aux rôles État-Major',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key,caserne text not null,
        type text not null,data jsonb not null,deleted boolean not null default false);
      create table public.agai_personnel_access(login text primary key,status text,
        starts_on date,ends_on date);
      create table public.agai_identity_credentials(login text primary key,caserne_id text,
        app_role text,first_name text,last_name text,active boolean not null default true);
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,
        can_login boolean,can_operate boolean)
      language sql stable as $$ select 'viewer'::text,'EMAJ'::text,
        current_setting('agai.test_role',true)::text,true,true $$;`);
    const insert=(station,login,extra={})=>db.query(
      'insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
      [station+'__user__'+login,station,'user',JSON.stringify({l:login,nom:login,
        prenom:'Agent',grade:'Sergent',email:'secret@example.test',...extra})]);
    await insert('CIS05','actif',{fonctionsFormateur:['Secourisme']});
    await insert('CIS05','arret');
    await insert('CIS02','dispo',{fonctionsFormateur:['ARI']});
    await insert('CIS05','formation',{nom:'Formateur',prenom:'Exemple',fonctionsFormateur:['Secourisme']});
    await db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
      ['_GLOBAL__global__main','_GLOBAL','global',JSON.stringify({GLOBAL_ACCOUNTS:[
        {l:'corps',nom:'Commandant',prenom:'Exemple',grade:'Lieutenant'}]})]);
    await db.exec(`insert into public.agai_identity_credentials
      (login,caserne_id,app_role,first_name,last_name) values
      ('corps','EMAJ','chef_corps','Exemple','Commandant'),
      ('formation','CIS05','responsable_formation','Exemple','Formateur');`);
    await db.exec(`insert into public.agai_personnel_access values
      ('arret','arret','2026-01-01',null),
      ('dispo','disponibilite','2026-01-01',null);`);
    await db.exec(migration);
    await db.exec(rosterMigration);

    await db.query("select set_config('agai.test_role','agent',false)");
    await assert.rejects(db.query('select public.agai_staffing_overview()'),/AGAI_STAFFING_READ_FORBIDDEN/);
    await assert.rejects(db.query('select public.agai_training_roster()'),/AGAI_TRAINING_ROSTER_FORBIDDEN/);

    await db.query("select set_config('agai.test_role','chef_corps',false)");
    const staffing=(await db.query('select public.agai_staffing_overview() as data')).rows[0].data;
    const byStation=Object.fromEntries(staffing.map(row=>[row.caserne_id,row]));
    assert.equal(byStation.CIS05.actifs,2);
    assert.equal(byStation.CIS05.arrets,1);
    assert.equal(byStation.CIS02.disponibilites,1);
    assert.doesNotMatch(JSON.stringify(staffing),/secret@example|"nom"/);
    await assert.rejects(db.query('select public.agai_training_roster()'),/AGAI_TRAINING_ROSTER_FORBIDDEN/);

    await db.query("select set_config('agai.test_role','responsable_formation',false)");
    await assert.rejects(db.query('select public.agai_staffing_overview()'),/AGAI_STAFFING_READ_FORBIDDEN/);
    const trainers=(await db.query('select public.agai_training_roster() as data')).rows[0].data;
    assert.equal(trainers.length,4);
    assert.deepEqual(trainers.map(row=>row.caserne_id).sort(),['CIS02','CIS05','EMAJ','EMAJ']);
    assert.equal(trainers.filter(row=>row.nom==='Formateur').length,1);
    assert.equal(trainers.find(row=>row.nom==='Formateur').caserne_id,'EMAJ');
    assert.equal(trainers.find(row=>row.nom==='Formateur').caserne_exercice,'CIS05');
    assert.equal(trainers.find(row=>row.nom==='Commandant').fonction,'Chef de corps');
    assert.doesNotMatch(JSON.stringify(trainers),/secret@example|"login"/);
  }finally{await db.close();}
});

test('les RPC exposés refusent anon et contrôlent le rôle serveur',()=>{
  assert.match(migration,/revoke all on function public\.agai_staffing_overview\(\) from public, anon/);
  assert.match(migration,/revoke all on function public\.agai_training_roster\(\) from public, anon/);
  assert.match(migration,/agai_private\.current_access\(\)/);
});
