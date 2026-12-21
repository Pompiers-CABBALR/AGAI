const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

const sql=fs.readFileSync(path.join(__dirname,'../../supabase/migrations/20261221070551_chef_corps_aggregate_stats.sql'),'utf8');

test('les statistiques globales sont agrégées sans fiches nominatives',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`create role anon; create role authenticated;
      create schema agai_private;
      create table public.records(id text primary key,caserne text not null,
        type text not null,data jsonb not null,deleted boolean not null default false);
      create function agai_private.current_access()
      returns table(login text,caserne_id text,app_role text,
        can_login boolean,can_operate boolean)
      language sql stable as $$ select 'viewer'::text,'EMAJ'::text,
        current_setting('agai.test_role',true)::text,true,true $$;`);
    const insert=async(id,station,data)=>db.query(
      'insert into public.records(id,caserne,type,data) values($1,$2,$3,$4::jsonb)',
      [station+'__iv__'+id,station,'iv',JSON.stringify(data)]);
    const base={s:'terminee',n:'Sauvetage',com:'Exempleville',
      addr:'adresse privée',req:'requérant privé',_hDebut:'23:50',
      h:'20261231_2340',tl:[{s:'en-cours',h:'20261231_2350'}]};
    await insert('one','CIS05',base);
    await insert('two','CIS05',{...base});
    await insert('next','CIS05',{...base,h:'20261231_2340',
      _hDebut:'00:05',tl:[{s:'en-cours',h:'20270101_0005'}]});
    await insert('previous','CIS02',{...base,h:'20270101_0000',
      _hDebut:'23:55',tl:[{s:'en-cours',h:'20270101_0005'}]});
    await insert('renfort','CIS05',{...base,_isRenfort:true});
    await insert('pilp','CIS05',{...base,_isPilip:true});
    await db.exec(sql);
    await db.query("select set_config('agai.test_role','agent',false)");
    await assert.rejects(db.query('select public.agai_chef_corps_aggregate_stats(2026)'),
      /AGAI_CHEF_CORPS_STATS_FORBIDDEN/);
    await db.query("select set_config('agai.test_role','chef_corps',false)");
    const result=(await db.query('select public.agai_chef_corps_aggregate_stats(2026) as data')).rows[0].data;
    assert.equal(result.length,2);
    assert.equal(result.find(row=>row.caserne_id==='CIS05').total,2);
    assert.equal(result.find(row=>row.caserne_id==='CIS02').total,1);
    assert.doesNotMatch(JSON.stringify(result),/adresse privée|requérant privé|"id"/);
    const next=(await db.query('select public.agai_chef_corps_aggregate_stats(2027) as data')).rows[0].data;
    assert.equal(next.find(row=>row.caserne_id==='CIS05').total,1);
    assert.equal(next.find(row=>row.caserne_id==='CIS02'),undefined);
    assert.equal((await db.query("select has_function_privilege('anon','public.agai_chef_corps_aggregate_stats(integer)','EXECUTE') as allowed")).rows[0].allowed,false);
  }finally{await db.close();}
});
