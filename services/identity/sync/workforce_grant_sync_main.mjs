/**
 * Process that runs the M33 grant sync: identity feed -> operations-core workforce_grants. See deploy/production/M33_GRANT_SYNC.md.
 *   run    one pass per interval; exits 1 when no pass has succeeded within the staleness limit
 *   once   one pass, exit 0 or 1
 *   check  read-only preflight of both logins, roles and grants, exit 0 or 1
 *   status reads the last success written by run, exit 0 or 1 (health probe)
 * Passwords come from files only. Logs carry counts and error codes, never grants, names or connection strings.
 */
import {existsSync,readFileSync,writeFileSync,renameSync} from "node:fs";
import {pathToFileURL} from "node:url";
import pg from "pg";
import {syncWorkforceGrantFeed} from "./workforce_grant_feed_sync.mjs";

const LANES={FEED:"medicuria_identity_grant_feed_reader",OPERATIONS:"medicuria_operations_grant_sync",CLINICAL:"medicuria_clinical_grant_sync"};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fail=code=>{throw new Error(code);};

function seconds(env,key,fallback,min,max){
 const raw=env[key]??"";
 const n=raw===""?fallback:/^\d{1,6}$/.test(raw)?Number(raw):NaN;
 return n>=min&&n<=max?n:fail("invalid_setting:"+key);
}
/** Interval 5 to 300 s (default 15). Staleness limit 2 intervals to 900 s (default 120). */
export function settings(env){
 const interval=seconds(env,"MEDICURIA_GRANT_SYNC_INTERVAL_SECONDS",15,5,300);
 const maxAge=seconds(env,"MEDICURIA_GRANT_SYNC_MAX_AGE_SECONDS",120,interval*2,900);
 const deactivate=env.MEDICURIA_GRANT_SYNC_DEACTIVATE_NOT_IN_FEED||"false";
 if(!["true","false"].includes(deactivate))fail("invalid_setting:MEDICURIA_GRANT_SYNC_DEACTIVATE_NOT_IN_FEED");
 const keep=env.MEDICURIA_GRANT_SYNC_KEEP_SOURCE_REF||"";
 if(keep.length>160)fail("invalid_setting:MEDICURIA_GRANT_SYNC_KEEP_SOURCE_REF");
 return {interval,maxAge,deactivateUnfed:deactivate==="true",keepSourceRef:keep||null,statusFile:env.MEDICURIA_GRANT_SYNC_STATUS_FILE||"/tmp/grant-sync-status.json"};
}
/** ssl is only replaced by the disposable database tests. The process always verifies the server certificate. */
function connections(env,ssl){
 const cells=(env.MEDICURIA_GRANT_SYNC_CELLS||"").split(",");
 if(!cells.every(c=>UUID.test(c))||new Set(cells).size!==cells.length)fail("invalid_setting:MEDICURIA_GRANT_SYNC_CELLS");
 const placements=env.MEDICURIA_CELL_PLACEMENTS||"";
 if(placements&&(!UUID.test(env.MEDICURIA_CELL_ID||"")||!/^[a-z0-9.=,-]{5,4000}$/.test(placements)))fail("invalid_setting:MEDICURIA_CELL_PLACEMENTS");
 const tls=ssl===undefined?{rejectUnauthorized:true,ca:readFileSync(env.MEDICURIA_GRANT_SYNC_CA_FILE||fail("missing_setting:MEDICURIA_GRANT_SYNC_CA_FILE"),"utf8")}:ssl;
 const of=lane=>{
  const need=k=>env["MEDICURIA_GRANT_SYNC_"+lane+"_"+k]||fail("missing_setting:MEDICURIA_GRANT_SYNC_"+lane+"_"+k);
  const password=readFileSync(need("PASSWORD_FILE"),"utf8").replace(/\r?\n$/,"");
  return {host:need("HOST"),port:Number(need("PORT")),database:need("DATABASE"),user:need("USER"),password:password||fail("empty_password:"+lane),ssl:tls,
   connectionTimeoutMillis:5000,query_timeout:15000,statement_timeout:10000,lock_timeout:5000,idle_in_transaction_session_timeout:15000,
   application_name:"medicuria-grant-sync",
   // A hospital in an M39 fleet declares its cell and placement epochs, like every other writer of the operations database.
   options:lane!=="FEED"&&placements?"-c app.m39_cell_id="+env.MEDICURIA_CELL_ID+" -c app.m39_cell_placements="+placements:undefined};
 };
 const feed=of("FEED"),operations=of("OPERATIONS");
 // Optional third lane (V208): with its host set, a revocation also closes the person's clinical ward and authority grants. An installation whose
 // init step has not made the login yet has no password file: the two other lanes go on without it.
 const clinical=env.MEDICURIA_GRANT_SYNC_CLINICAL_HOST&&existsSync(env.MEDICURIA_GRANT_SYNC_CLINICAL_PASSWORD_FILE||"")?of("CLINICAL"):null;
 if(feed.user===operations.user||(clinical&&(clinical.user===feed.user||clinical.user===operations.user)))fail("distinct_logins_required");
 return {cells,feed,operations,clinical};
}
// The session must be a restricted login whose only membership is the lane's role, on a primary: a standby may lag behind a revocation.
const SAFE=`SELECT r.rolcanlogin AND NOT (r.rolinherit OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
  AND (SELECT count(*)=1 AND bool_and(g.rolname=$1 AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option AND NOT (g.rolcanlogin OR g.rolsuper OR g.rolbypassrls))
       FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.roleid WHERE m.member=r.oid)
  AND NOT EXISTS(SELECT 1 FROM pg_auth_members x JOIN pg_roles g ON g.oid=x.member WHERE g.rolname=$1) AS restricted,
  NOT pg_is_in_recovery() AS is_primary FROM pg_roles r WHERE r.rolname=session_user`;

async function withClients(cfg,fn){
 const open=[];
 const connect=async lane=>{
  const c=new pg.Client(cfg[lane.toLowerCase()]);
  c.on("error",()=>{}); // a dropped connection also fails the running query
  open.push(c);
  try{await c.connect();}catch{fail(lane.toLowerCase()+"_unavailable");}
  const [row]=(await c.query(SAFE,[LANES[lane]])).rows;
  if(!row?.restricted)fail(lane.toLowerCase()+"_login_not_restricted");
  if(!row.is_primary)fail(lane.toLowerCase()+"_not_primary");
  return c;
 };
 try{
  const feed=await connect("FEED"),operations=await connect("OPERATIONS");
  // A clinical database that does not answer never holds a revocation back from operations: the pass runs, and then says that it failed.
  let clinical=null,missing=null;
  if(cfg.clinical)try{clinical=await connect("CLINICAL");}catch(e){missing=e;}
  const out=await fn(feed,operations,clinical);
  if(missing)throw missing;
  return out;
 }
 finally{await Promise.allSettled(open.map(c=>c.end()));}
}
const CHECKS={
 FEED:`SELECT has_table_privilege(current_user,'medicuria_identity.workforce_grants_feed','SELECT')
  AND NOT has_table_privilege(current_user,'medicuria_identity.workforce_grants','INSERT,UPDATE,DELETE,TRUNCATE')
  AND (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='medicuria_identity.workforce_grants'::regclass) AS ok`,
 OPERATIONS:`SELECT has_function_privilege(current_user,'medicuria_operations.apply_workforce_grant_feed_row(uuid,uuid,uuid,bigint,text[],boolean,timestamptz,timestamptz,timestamptz,uuid,text,timestamptz)','EXECUTE')
  AND has_table_privilege(current_user,'medicuria_operations.workforce_grants','SELECT')
  AND has_table_privilege(current_user,'medicuria_operations.workforce_grants','INSERT')
  AND NOT has_table_privilege(current_user,'medicuria_operations.workforce_grants','DELETE,TRUNCATE')
  AND NOT has_table_privilege('medicuria_operations_runtime','medicuria_operations.workforce_grants','INSERT,UPDATE,DELETE,TRUNCATE')
  AND (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='medicuria_operations.workforce_grants'::regclass)
  AND (SELECT count(*)=3 FROM pg_policies WHERE schemaname='medicuria_operations' AND tablename='workforce_grants' AND 'medicuria_operations_grant_sync'=ANY(roles)) AS ok`,
 CLINICAL:`SELECT has_function_privilege(current_user,'close_clinical_grants_after_m33_revocation(uuid,uuid,uuid,timestamptz)','EXECUTE')
  AND NOT has_table_privilege(current_user,'ward_staff_grants','INSERT,DELETE,TRUNCATE')
  AND NOT has_table_privilege(current_user,'professional_authority_grants','INSERT,DELETE,TRUNCATE')
  AND (SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class WHERE oid IN ('ward_staff_grants'::regclass,'professional_authority_grants'::regclass)) AS ok`,
};
async function check(cfg){
 await withClients(cfg,async(feed,operations,clinical)=>{
  for(const [lane,client] of [["FEED",feed],["OPERATIONS",operations],...(clinical?[["CLINICAL",clinical]]:[])]){
   let ok=false;
   await client.query("BEGIN READ ONLY");
   try{
    await client.query("SET LOCAL ROLE "+LANES[lane]);
    ok=(await client.query(CHECKS[lane])).rows[0]?.ok===true;
   }catch{/* a missing relation, function or role is a failed check */}
   await client.query("ROLLBACK");
   if(!ok)fail(lane.toLowerCase()+"_grants");
  }
 });
}

/** Returns the exit code. clock, sleep and ssl are test seams. */
export async function main(mode,env=process.env,{ssl,log=m=>console.log(JSON.stringify(m)),clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),stopped=()=>false}={}){
 let cfg,holdersSkipped=false;
 const safe=e=>/^[a-z_]+(:[A-Za-z0-9_]+)?(,[a-z_]+(:[A-Za-z0-9_]+)?)*$/.test(e?.message)?e.message:"feed_unreadable"+(/^[0-9A-Z]{5}$/.test(e?.code)?":"+e.code:"");
 const pass=()=>withClients(cfg,(feedClient,writerClient,clinicalClient)=>syncWorkforceGrantFeed({feedClient,writerClient,clinicalClient,cells:cfg.cells,deactivateUnfed:settings(env).deactivateUnfed,keepSourceRef:settings(env).keepSourceRef,
  onJobHolders:(facility,r)=>{ // the skip is said once, not every 15 seconds
   if(r.changed)log({event:"grant_sync_job_holders",facility,changed:r.changed});
   else if(r.skipped&&!holdersSkipped){holdersSkipped=true;log({event:"grant_sync_job_holders_skipped",code:r.skipped});}},
  onUnfed:(facility,rows,deactivated)=>log({event:deactivated?"grant_sync_rows_deactivated":"grant_sync_rows_not_in_feed",facility,rows})}));
 try{
  const s=settings(env);
  if(mode==="status"){
   const age=clock()-JSON.parse(readFileSync(s.statusFile,"utf8")).lastSuccess;
   return age>=0&&age<=s.maxAge*1000?0:1;
  }
  if(!["run","once","check"].includes(mode))fail("unknown_mode");
  cfg=connections(env,ssl);
  if(mode==="check"){await check(cfg);log({event:"grant_sync_check",ok:true});return 0;}
  if(mode==="once"){log({event:"grant_sync_pass",...await pass()});return 0;}
  if(!cfg.clinical)log({event:"grant_sync_clinical_not_connected"}); // when access ends, the ward and professional grants stay open, as before
  let last=clock(),warned=false;
  while(!stopped()){
   try{
    const total=await pass();
    last=clock();
    writeFileSync(s.statusFile+".new",JSON.stringify({lastSuccess:last}));
    renameSync(s.statusFile+".new",s.statusFile);
    if(!total.read&&!warned){warned=true;log({event:"grant_sync_feed_empty"});} // normal only before the first approved grant
    if(total.applied)log({event:"grant_sync_pass",...total});
   }catch(e){log({event:"grant_sync_failed",code:safe(e),secondsSinceSuccess:Math.round((clock()-last)/1000)});}
   if(clock()-last>s.maxAge*1000)fail("grant_sync_stale");
   if(!stopped())await sleep(s.interval*1000);
  }
  return 0;
 }catch(e){log({event:"grant_sync_stopped",code:safe(e)});return 1;}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 for(const signal of ["SIGTERM","SIGINT"])process.on(signal,()=>process.exit(0)); // an open transaction rolls back; the next pass repeats it
 process.exit(await main(process.argv[2]));
}
