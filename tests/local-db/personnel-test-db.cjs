const fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.join(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const migration='20270102170659_personnel_station_grants_and_career_transfers.sql';
const ids={};
['sa.test','admin.source','admin.target','lead.test','migrant.test','other.test','last.test'].forEach((login,index)=>{
  ids[login]={uid:'00000000-0000-4000-8000-'+String(index+1).padStart(12,'0'),session:'10000000-0000-4000-8000-'+String(index+1).padStart(12,'0')};
});
function functionFrom(file,name){
  const found=[...read(file).matchAll(/create(?: or replace)? function\s+([\w.]+)\([\s\S]*?\bas\s+(\$[a-z_]*\$)[\s\S]*?\2\s*;/gim)].find(m=>m[1].toLowerCase()===name);
  if(!found)throw new Error('Missing function '+name);return found[0];
}
async function setup(){
  const db=new PGlite();
  await db.exec(`
    create role anon;create role authenticated;create role service_role bypassrls;
    create schema agai_private;create schema auth;
    grant usage on schema agai_private,auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
    create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
    create table auth.sessions(id uuid primary key,user_id uuid not null);
    create table agai_private.profile_pin_grants(login text,auth_user_id uuid,session_id uuid,scope text,expires_at timestamptz);
    create table agai_private.password_recoveries(auth_user_id uuid,state text);
    create table public.agai_identity_credentials(login text primary key,caserne_id text not null,app_role text not null,active boolean not null default true,
      password_hash text not null default 'fictional-hash-never-a-password',first_name text not null default '',last_name text not null default '',
      source_updated_at timestamptz not null default now(),created_at timestamptz not null default now());
    create table public.agai_auth_links(login text primary key,auth_user_id uuid unique not null,caserne_id text not null,app_role text not null,
      linked_at timestamptz not null default now(),last_login_at timestamptz,last_device_id text);
    create table public.agai_personnel_access(login text primary key,status text not null,starts_on date,ends_on date,revision bigint default 1);
    create table public.agai_admin_station_grants(login text,caserne_id text,active boolean);
    create table public.records(id text primary key,caserne text not null,type text not null,data jsonb not null,
      deleted boolean not null default false,updated_at timestamptz not null default clock_timestamp(),updated_by text);
    create table public.agai_personnel_audit(id bigint generated always as identity primary key,occurred_at timestamptz not null default clock_timestamp(),
      caserne_id text not null,target_login text not null,actor_login text not null,action text not null,changes jsonb not null default '{}');
    alter table public.agai_personnel_audit enable row level security;
    create table agai_private.transfer_events(destination_record_id text,destination_caserne text,source_caserne text,actor_login text,
      source_record_id text,apl text,reason text,action_key uuid);
    -- Ces deux chemins de piquet ne sont pas invoqués par ce parcours.
    create function agai_private.replacement_write_allowed(text,jsonb,jsonb,text) returns boolean language sql as $$select false$$;
    create function agai_private.team_lead_piquet_update(text,text,text,jsonb) returns boolean language sql as $$select false$$;
    create function agai_private.team_lead_piquet_scope(text,text) returns boolean language sql as $$select false$$;
    create function agai_private.team_roster_at(jsonb,text) returns jsonb language sql as $$select $1$$;
  `);
  await db.exec(functionFrom('supabase/migrations/20261225175838_password_recovery_24h.sql','agai_private.password_session_allowed'));
  for(const name of ['public.agai_personnel_can_login','public.agai_personnel_can_operate']){
    await db.exec(functionFrom('supabase/migrations/20261221160641_personnel_suspension_support.sql',name));
  }
  await db.exec(read('tests/local-db/personnel-baseline-v70.sql'));
  const atomicFile=read('supabase-atomic-operations-v238.sql');
  await db.exec(atomicFile.slice(0,atomicFile.indexOf('create or replace function public.agai_allocate_number')));
  await db.exec(functionFrom('supabase-atomic-operations-v238.sql','public.agai_allocate_number'));
  await db.exec(functionFrom('supabase-atomic-operations-v238.sql','public.agai_record_vehicles'));
  await db.exec("create table agai_private.purged_operational_record_ids(id text primary key);");
  const renfortFile=read('supabase/migrations/20261014224500_secure_renfort_requests.sql');
  const renfortTable=renfortFile.match(/create table public\.agai_renfort_requests[\s\S]*?\n\);/)[0];
  await db.exec(renfortTable);
  for(const name of ['agai_private.renfort_active_member_logins','agai_private.renfort_active_vehicle_names']){
    await db.exec(functionFrom('supabase/renfort-server-availability-review.sql',name));
  }
  await db.exec(read('tests/local-db/personnel-operation-baseline-v70.sql'));
  await db.exec("revoke all on function public.agai_atomic_upsert_record_auth(text,text,text,jsonb,boolean,text,bigint,bigint,text,text,text) from public,anon;grant execute on function public.agai_atomic_upsert_record_auth(text,text,text,jsonb,boolean,text,bigint,bigint,text,text,text) to authenticated;");
  await db.exec(`
    alter table public.records enable row level security;
    grant select,insert,update on public.records to authenticated;
    create policy station_read on public.records for select to authenticated using(exists(select 1 from agai_private.current_access() a
      where a.can_login and (a.caserne_id=records.caserne or records.caserne='_GLOBAL' or a.app_role in ('superadmin','chef_corps'))));
    create policy station_insert on public.records for insert to authenticated with check(agai_private.can_write_record(id,caserne,type,data));
    create policy station_update on public.records for update to authenticated using(agai_private.can_write_record(id,caserne,type,data))
      with check(agai_private.can_write_record(id,caserne,type,data));
    create trigger agai_stamp_record_writer before insert or update on public.records for each row execute function agai_private.stamp_record_writer();
    create trigger agai_audit_personnel_record after insert or update on public.records for each row when(new.type in ('user','config')) execute function agai_private.audit_personnel_record();
  `);
  await db.exec(read('supabase/migrations/20270101172557_planning_visibility_read_view.sql'));
  await db.exec(read('supabase/migrations/20270101172558_planning_visibility_enforce_reads.sql'));
  const today=(await db.query("select (now() at time zone 'Europe/Paris')::date::text as today")).rows[0].today;
  const insert=(station,type,id,data)=>db.query('insert into public.records(id,caserne,type,data) values($1,$2,$3,$4)',[station+'__'+type+'__'+id,station,type,JSON.stringify(data)]);
  await insert('_GLOBAL','global','main',{CASERNES:['CIS01','CIS02','CIS03'].map(id=>({id,nom:id})),GLOBAL_ACCOUNTS:[]});
  for(const station of ['CIS01','CIS02','CIS03'])await insert(station,'config','main',{
    piquets:{_log:{keep:'unchanged'},_replacementRevision:4},piquetsValidated:{20270104:true},disposValidated:{20270104:true},
    astrTelData:{historical:{hours:8}},adminLogins:[],fixture:'all-fields-preserved'
  });
  const accounts=[['sa.test','CIS01','superadmin'],['admin.source','CIS01','administrateur_caserne'],['admin.target','CIS02','administrateur_caserne'],
    ['lead.test','CIS01','responsable_formation'],['migrant.test','CIS01','administrateur_caserne'],['other.test','CIS01','agent'],['last.test','CIS01','agent']];
  for(const [login,station,role] of accounts){
    await db.query('insert into public.agai_identity_credentials(login,caserne_id,app_role,first_name,last_name) values($1,$2,$3,$4,$5)',[login,station,role,'Fictif',login]);
    await db.query('insert into public.agai_auth_links(login,auth_user_id,caserne_id,app_role) values($1,$2,$3,$4)',[login,ids[login].uid,station,role]);
    await db.query('insert into auth.sessions values($1,$2)',[ids[login].session,ids[login].uid]);
    if(role==='superadmin'||role==='administrateur_caserne')await db.query("insert into agai_private.profile_pin_grants values($1,$2,$3,$4,now()+interval '1 hour')",[login,ids[login].uid,ids[login].session,role==='superadmin'?'superadmin':'admin']);
    const data={l:login,nom:login,prenom:'Fictif',caserneId:station,appRole:role,rl:'Utilisateur',grade:'Sergent',fonction:'Chef d’agrès tout engin',
      rights:["Prise d'appel",'Interventions',"Chef d'agrès"],gradeHistory:[{effectiveDate:'2024-01-01',grade:'Caporal'},{effectiveDate:'2026-01-01',grade:'Sergent'}],
      fonctionsFormateur:['FORAC','FFPS'],_personnelPeriods:[],_personnelHistory:[]};
    if(login==='migrant.test')Object.assign(data,{responsableFormation:true,rights:[...data.rights,'Administration'],_personnelPeriods:[{kind:'arret',start:today,end:null}],
      _personnelHistory:[{status:'arret',start:today,end:null,actor:'admin.source'}],_personnelExits:[{kind:'demission',start:'2023-01-01',cancelledFrom:'2023-02-01'}]});
    await insert(station,'user',login,data);
  }
  await db.query('insert into public.agai_personnel_access values($1,$2,$3,null,1)',['migrant.test','arret',today]);
  await insert('CIS02','dispo','20990104__someone.else',{login:'someone.else',wk:'20990104',slots:[1,2]});
  const before=(await db.query("select jsonb_agg(to_jsonb(r) order by id) as rows from public.records r")).rows[0].rows;
  const credBefore=(await db.query('select jsonb_agg(to_jsonb(c) order by login) as rows from public.agai_identity_credentials c')).rows[0].rows;
  try{await db.exec(read('supabase/migrations/'+migration));}catch(e){throw new Error('Migration locale : '+e.message+' ('+e.code+', position '+e.position+')');}
  const initialEnabled=(await db.query('select enabled from agai_private.personnel_feature_policy where singleton')).rows[0].enabled;
  await db.exec(read('supabase/activation/personnel-stations-transfers.sql'));
  async function actor(login,headers={},claims={}){
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claims',$2,false),set_config('request.headers',$3,false)",
      [ids[login].uid,JSON.stringify({sub:ids[login].uid,session_id:ids[login].session,...claims}),JSON.stringify(headers)]);
    await db.exec('set role authenticated');
  }
  const rootMode=()=>db.exec("reset role;select set_config('request.jwt.claim.role','',false);select set_config('request.headers','{}',false);");
  async function rpc(name,args={}){
    const keys=Object.keys(args);return (await db.query('select public.agai_'+name+'('+keys.map((key,i)=>key+'=> $'+(i+1)).join(',')+') as data',Object.values(args))).rows[0].data;
  }
  async function profile(login,station){return (await db.query('select data,updated_at::text from public.records where id=$1',[station+'__user__'+login])).rows[0];}
  async function preserved(){
    await rootMode();return (await db.query("select jsonb_agg(to_jsonb(r) order by id) as rows from public.records r where type not in ('user')")).rows[0].rows;
  }
  return {db,root,read,migration,today,insert,actor,rootMode,rpc,profile,before,credBefore,preserved,ids,initialEnabled};
}
module.exports={setup,read,migration,ids};
