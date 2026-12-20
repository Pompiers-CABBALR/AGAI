const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {PGlite}=require('@electric-sql/pglite');

const migration=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261220214047_call_manual_priority_guard_20261220.sql'),'utf8');

test('la priorité manuelle exige un motif et conserve les anciennes fiches',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key, caserne text not null,
        type text not null, data jsonb not null, deleted boolean not null default false);`);
    await db.exec(migration);
    const insert=(id,type,data)=>db.query(
      'insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
      [id,'CIS05',type,JSON.stringify(data)]);
    await insert('legacy','iv',{_urgence:true,_erp:true});
    await assert.rejects(insert('blank','iv',{_urgence:true,_prioritaire:true,_prioriteMotif:'  '}),
      /AGAI_PRIORITY_REASON_REQUIRED/);
    await assert.rejects(insert('inconsistent','pilp',{_urgence:false,_prioritaire:true,_prioriteMotif:'Détresse'}),
      /AGAI_PRIORITY_FLAG_INCONSISTENT/);
    await insert('valid','iv',{_urgence:true,_prioritaire:true,_prioriteMotif:'Personne âgée exposée'});
    await assert.rejects(db.query(
      `update public.records set data=jsonb_set(data,'{_prioriteMotif}','""'::jsonb) where id='valid'`),
      /AGAI_PRIORITY_REASON_REQUIRED/);
    const result=await db.query("select data->>'_prioriteMotif' as motif from public.records where id='valid'");
    assert.equal(result.rows[0].motif,'Personne âgée exposée');
  }finally{await db.close();}
});
