/**
 * Who stands in for the hospital director, one step for every service (services/identity/db/director_stand_in_v1.sql), on a real disposable database.
 * Requires MEDICURIA_POSTGRES_INTEGRATION=1, a superuser in PG* env and an identity database built from restore-order.txt.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import pg from "pg";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const pool=new pg.Pool({max:4});
test.after(()=>pool.end());
const cell=randomUUID(),fac=randomUUID(),other=randomUUID(),tenant=randomUUID(),first=randomUUID(),second=randomUUID(),department=randomUUID();
const OPS="medicuria-synthetic-operations",CLINICAL="medicuria-synthetic-clinical",HR="medicuria-synthetic-hr",PHARMACY="medicuria-synthetic-pharmacy";
const P="medicuria_identity.",S="m33_screens_runtime",ZONE="Africa/Douala",WHY="Synthetic absence";
/** One transaction in the scope of a hospital; role null: as the superuser. */
async function run(role,sql,params=[],facility=fac){
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  if(role)await c.query("SET LOCAL ROLE medicuria_identity_"+role);
  await c.query("SELECT set_config('medicuria.cell',$1,true),set_config('medicuria.facility',$2,true)",[cell,facility]);
  const r=await c.query(sql,params);
  await c.query("COMMIT");
  return r.rows;
 }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
const one=async(role,sql,params,facility)=>Object.values((await run(role,sql,params,facility))[0]??{})[0];
const call=(role,fn,...args)=>one(role,`SELECT ${P}${fn}(${args.map((_,i)=>"$"+(i+1)).join(",")})`,args);
const refused=(code,work)=>assert.rejects(work,e=>{assert.match(String(e.message),new RegExp(code));return true;});
const job=(code,permissions,audience=OPS)=>({code,category:"OPERATIONS",name_en:code,name_fr:code,menu_key:code.toLowerCase().replace(/_/g,""),password_only:false,
 clinical_steps:"",patient_scope:false,head:false,audience,permissions});
let count=0;
async function hire(code,given){
 const n=++count,account=await one(S,`SELECT ${P}create_staff_account($1,$2,$3,$4,$5,$6,NULL::text,false,'STN',0,$7,$8::jsonb,now(),NULL::timestamptz,$9,NULL::text)::text`,
  [randomUUID(),cell,fac,first,given??"Person"+n,"Test",department,JSON.stringify([{code,department_head:false}]),"SECOND_ADMINISTRATOR"]);
 await call(S,"decide_staff_account",randomUUID(),cell,fac,account,second,true,"Checked with the file");
 const person=await one(null,`SELECT subject_id FROM ${P}workforce_accounts WHERE account_id=$1`,[account]);
 await call(null,"staff_access_current",cell,person);
 return {account,person};
}
/** The hospital's day, so many days from today. */
const day=n=>one(null,"SELECT to_char((now() AT TIME ZONE $1)::date+$2::int,'YYYY-MM-DD')",[ZONE,n]);
const name=(by,person,from,to,decisions,{cmd=randomUUID(),why=WHY}={})=>call(S,"name_director_stand_in",cmd,cell,fac,by,person,from,to,ZONE,decisions,why);
const end=(by,x,cmd=randomUUID())=>call(S,"end_director_stand_in",cmd,cell,fac,by,x.id,x.version);
/** Every right of a person, per service, as the sign-in reads them. */
const rights=async(person,facility=fac)=>Object.fromEntries((await run(null,`SELECT * FROM ${P}staff_audience_rights($1,$2,$3)`,[cell,facility,person],facility)).map(r=>[r.audience,r.permissions]));
const granted=person=>one(null,`SELECT permissions FROM ${P}workforce_grants WHERE cell_id=$1 AND facility_id=$2 AND actor_id=$3`,[cell,fac,person]);
const number=(table,where,...p)=>one(null,`SELECT count(*)::int FROM ${P}${table} WHERE cell_id=$1 AND ${where}`,[cell,...p]);
let it,director,nurse,clerk;

test("a hospital with a director, an administrator and two others",async()=>{
 await run(null,`INSERT INTO ${P}m33_authorities VALUES($1,$2,$3,true,false,false,false,false,true,now()+interval '1 year'),($1,$2,$4,false,true,false,false,false,true,now()+interval '1 year')`,[cell,fac,first,second]);
 await run(null,`INSERT INTO ${P}admin_authorities(cell_id,facility_id,admin_id,can_request,can_approve,can_revoke,active,valid_until) VALUES($1,$2,$3,true,false,false,true,now()+interval '1 year'),($1,$2,$4,false,true,true,true,now()+interval '1 year')`,[cell,fac,first,second]);
 await call(null,"install_job_access",cell,fac,tenant,JSON.stringify([
  job("JOB_IT_ADMINISTRATOR","m33:account_onboard,m33:read"),job("JOB_NURSE","m22:read"),job("JOB_NURSE","patient:read",CLINICAL),job("JOB_CLERK","m22:read"),
  job("JOB_HOSPITAL_DIRECTOR","gov:read,gov:director,m21:read,m21:approve,m22:read,m22:disposal_approve,m33:settings_manage,identity:emergency_access_overview"),
  job("JOB_HOSPITAL_DIRECTOR","m24:staff_read,m24:staff_approve,m24:department_head_manage",HR),job("JOB_HOSPITAL_DIRECTOR","pharmacy.read,pharmacy.config.review",PHARMACY)]),OPS,CLINICAL);
 it=await hire("JOB_IT_ADMINISTRATOR");director=await hire("JOB_HOSPITAL_DIRECTOR");nurse=await hire("JOB_NURSE");clerk=await hire("JOB_CLERK");
 assert.deepEqual(await call(S,"stand_in_leader_jobs",cell,fac,director.person).catch(e=>e.code),"42501","the work function is not open to the service");
 assert.deepEqual(await call(null,"stand_in_leader_jobs",cell,fac,director.person),["DIRECTOR"]);
 assert.deepEqual(await call(null,"stand_in_leader_jobs",cell,fac,it.person),["ADMINISTRATOR"]);
});

test("one naming opens the picked decisions in every service at once, and the person keeps their own job",async()=>{
 const today=await day(0),before=await rights(nurse.person);
 const x=await name(director.person,nurse.person,today,await day(2),["STAFF_CHANGES","PURCHASES","MEDICINES"]);
 assert.equal(x.state,"ACTIVE");assert.equal(x.named_as,"DIRECTOR");
 const held=await rights(nurse.person);
 for(const [audience,own] of Object.entries(before))for(const p of own)assert.ok(held[audience].includes(p),"own right kept: "+p);
 assert.ok(held[OPS].includes("m21:approve"));assert.ok(held[HR].includes("m24:stand_in_staff_changes"));assert.ok(held[PHARMACY].includes("pharmacy.config.review"));
 // picked decisions only, and never the director's own marks or the management of staff
 const all=Object.values(held).flat();
 for(const p of ["m22:disposal_approve","m24:stand_in_leave","gov:director","m33:settings_manage","m24:staff_approve","m24:department_head_manage","identity:emergency_access_overview"])assert.ok(!all.includes(p),p);
 assert.ok((await granted(nurse.person)).includes("m21:approve"),"the grant that operations and clinical care read follows in the same step");
 assert.ok((await one(S,`SELECT ${P}staff_current_jobs($1,$2,$3)`,[cell,fac,nurse.person])).includes("JOB_HOSPITAL_DIRECTOR"),"the pharmacy's settings name jobs");
 assert.equal(await number("staff_notices","recipient=$2 AND facts->>'request'='STAND_IN' AND facts->>'outcome'='NAMED'",nurse.person),1);
 assert.equal(await number("m33_outbox","subject_ref=$2 AND event_type='DIRECTOR_STAND_IN_NAMED'",x.id),1);
 const holders=await run("grant_feed_reader",`SELECT profile_code FROM ${P}stand_in_holders($1,$2)`,[cell,fac]);
 assert.deepEqual(holders.map(h=>h.profile_code).sort(),["JOB_STAND_IN_MEDICINES","JOB_STAND_IN_PURCHASES","JOB_STAND_IN_STAFF_CHANGES"],"one name for each picked decision, and never the director's own job");

 const done=await end(director.person,x);
 assert.equal(done.state,"ENDED");assert.deepEqual(await rights(nurse.person),before,"gone in every service at once");
 assert.ok(!(await granted(nurse.person)).includes("m21:approve"));
 assert.deepEqual(await run("grant_feed_reader",`SELECT profile_code FROM ${P}stand_in_holders($1,$2)`,[cell,fac]),[]);
 await refused("INVALID_TRANSITION",()=>end(director.person,{id:x.id,version:2}));
});

test("the same press again gives the one record; other content under it is refused",async()=>{
 const cmd=randomUUID(),today=await day(0),events=()=>number("m33_outbox","event_type='DIRECTOR_STAND_IN_NAMED'"),was=await events();
 const a=await name(director.person,nurse.person,today,today,["LEAVE"],{cmd}),b=await name(director.person,nurse.person,today,today,["LEAVE"],{cmd});
 assert.equal(a.id,b.id);assert.equal(await number("director_stand_ins","command_id=$2",cmd),1);assert.equal(await events(),was+1);
 await refused("IDEMPOTENCY_CONFLICT",()=>name(director.person,clerk.person,today,today,["LEAVE"],{cmd}));
 const stop=randomUUID();
 assert.equal((await end(director.person,a,stop)).version,(await end(director.person,a,stop)).version);
});

test("nobody names themselves, and nobody without the picked job names anybody",async()=>{
 const today=await day(0);
 await refused("SELF_GRANT_FORBIDDEN",()=>name(director.person,director.person,today,today,["LEAVE"]));
 await refused("SELF_GRANT_FORBIDDEN",()=>name(it.person,it.person,today,today,["LEAVE"]));
 await refused("AUTHORITY_DENIED",()=>name(nurse.person,clerk.person,today,today,["LEAVE"]));
 const x=await name(it.person,nurse.person,today,today,["PURCHASES","HOSPITAL_RULES"]);assert.equal(x.named_as,"ADMINISTRATOR");
 await refused("AUTHORITY_DENIED",()=>name(nurse.person,clerk.person,today,today,["LEAVE"]));
 await refused("AUTHORITY_DENIED",()=>end(nurse.person,x));
 await end(it.person,x);
 await refused("stand_in_not_self",()=>run(null,`INSERT INTO ${P}director_stand_ins(stand_in_id,cell_id,facility_id,actor_id,account_id,starts_on,ends_on,time_zone,begins_at,ends_at,decisions,reason,max_days,second_person,status,command_id,named_by,named_as)
  VALUES(gen_random_uuid(),$1,$2,$3,$4,'2027-02-01','2027-02-01','UTC','2027-02-01T00:00:00Z','2027-02-02T00:00:00Z','{LEAVE}','Synthetic own gain',366,false,'ACTIVE',gen_random_uuid(),$3,'DIRECTOR')`,[cell,fac,nurse.person,nurse.account]));
});

test("nobody gains through somebody they were named by, or through a second account of their own",async()=>{
 const today=await day(0),later=await day(1),it2=await hire("JOB_IT_ADMINISTRATOR");
 const x=await name(it.person,it2.person,today,today,["LEAVE"]);
 await refused("STAND_IN_NAMED_BACK",()=>name(it2.person,it.person,later,later,["PURCHASES"]));
 await end(it.person,x);
 await end(it2.person,await name(it2.person,it.person,later,later,["PURCHASES"]));
 // the same person under a second account: capitals do not matter
 const own=await one(null,`SELECT given_name FROM ${P}staff_account_people WHERE account_id=$1`,[it.account]),again=await hire("JOB_CLERK",own.toUpperCase());
 await refused("STAND_IN_SAME_NAME",()=>name(it.person,again.person,today,today,["LEAVE"]));
 const y=await name(director.person,again.person,today,today,["LEAVE"]);assert.equal(y.state,"ACTIVE","somebody else may still name them");
 await end(director.person,y);
});

test("the release of a patient who cannot pay is a decision of its own, and no other one brings it",async()=>{
 const today=await day(0),named=async list=>{const x=await name(director.person,nurse.person,today,today,list);
  const codes=(await run("grant_feed_reader",`SELECT profile_code FROM ${P}stand_in_holders($1,$2)`,[cell,fac])).map(h=>h.profile_code);await end(director.person,x);return codes;};
 assert.deepEqual(await named(["PRICES_REFUNDS"]),["JOB_STAND_IN_PRICES_REFUNDS"]);
 assert.deepEqual(await named(["RELEASE_UNPAID"]),["JOB_STAND_IN_RELEASE_UNPAID"]);
});

test("whoever loses their last job no longer stands in, and a later job does not bring it back",async()=>{
 const today=await day(0),gone=await hire("JOB_NURSE"),x=await name(director.person,gone.person,today,await day(5),["PURCHASES"]);
 const jobs=await run(null,`SELECT assignment_id FROM ${P}staff_assignments WHERE cell_id=$1 AND actor_id=$2 AND status='ACTIVE'`,[cell,gone.person]);
 const copy=`INSERT INTO ${P}staff_assignments(assignment_id,cell_id,facility_id,actor_id,profile_code,department,starts_at,ends_at,status,requested_by,decided_by,decided_at)
  SELECT gen_random_uuid(),cell_id,facility_id,actor_id,profile_code,department,now()-interval '1 minute',ends_at,'ACTIVE',requested_by,decided_by,now() FROM ${P}staff_assignments WHERE assignment_id=$1`,
  stop=`UPDATE ${P}staff_assignments SET status='ENDED',ended_by=$2,ended_at=clock_timestamp() WHERE assignment_id=$1`,state=()=>one(null,`SELECT status FROM ${P}director_stand_ins WHERE stand_in_id=$1`,[x.id]);
 assert.equal(jobs.length,1);
 // one job for another in one transaction: nothing changes
 const c=await pool.connect();
 try{await c.query("BEGIN");await c.query("SELECT set_config('medicuria.cell',$1,true),set_config('medicuria.facility',$2,true)",[cell,fac]);
  await c.query(stop,[jobs[0].assignment_id,first]);await c.query(copy,[jobs[0].assignment_id]);await c.query("COMMIT");}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
 assert.equal(await state(),"ACTIVE");
 const now=(await run(null,`SELECT assignment_id FROM ${P}staff_assignments WHERE cell_id=$1 AND actor_id=$2 AND status='ACTIVE'`,[cell,gone.person]))[0].assignment_id;
 await run(null,stop,[now,first]);
 assert.equal(await state(),"ENDED");assert.equal(await one(null,`SELECT ended_by FROM ${P}director_stand_ins WHERE stand_in_id=$1`,[x.id]),first);
 assert.equal(await number("m33_outbox","subject_ref=$2 AND event_type='DIRECTOR_STAND_IN_ENDED'",x.id),1);
 await run(null,copy,[now]);
 assert.ok(!Object.values(await rights(gone.person)).flat().includes("m21:approve"));
});

test("a job that may not go together with the director's ends the decisions, also when it is ruled out after the naming",async()=>{
 const today=await day(0),x=await name(director.person,nurse.person,today,today,["PURCHASES"]);
 assert.ok((await rights(nurse.person))[OPS].includes("m21:approve"));
 await run(null,`INSERT INTO ${P}job_conflicts(cell_id,facility_id,profile_a,profile_b,updated_by) VALUES($1,$2,'JOB_HOSPITAL_DIRECTOR','JOB_NURSE',$3)`,[cell,fac,first]);
 assert.ok(!Object.values(await rights(nurse.person)).flat().includes("m21:approve"));
 await refused("STAND_IN_JOB_CONFLICT",()=>name(director.person,nurse.person,today,today,["LEAVE"]));
 await run(null,`UPDATE ${P}job_conflicts SET active=false WHERE cell_id=$1 AND facility_id=$2`,[cell,fac]);
 await end(director.person,x);
});

test("outside the days there is nothing: not before, not after, and never longer than the hospital allows",async()=>{
 const before=await rights(nurse.person);
 const later=await name(director.person,nurse.person,await day(3),await day(5),["PURCHASES"]);
 assert.equal(later.state,"UPCOMING");assert.deepEqual(await rights(nurse.person),before);
 await refused("STAND_IN_OVERLAP",async()=>name(director.person,clerk.person,await day(5),await day(6),["PURCHASES","LEAVE"]));
 await end(director.person,later);
 await run(null,`INSERT INTO ${P}director_stand_ins(stand_in_id,cell_id,facility_id,actor_id,account_id,starts_on,ends_on,time_zone,begins_at,ends_at,decisions,reason,max_days,second_person,status,command_id,named_by,named_as)
  SELECT gen_random_uuid(),$1,$2,$3,$4,d-3,d-1,'UTC',(d-3)::timestamp AT TIME ZONE 'UTC',d::timestamp AT TIME ZONE 'UTC','{PURCHASES}','Synthetic absence',366,false,'ACTIVE',gen_random_uuid(),$5,'DIRECTOR' FROM (SELECT (now() AT TIME ZONE 'UTC')::date AS d) x`,
  [cell,fac,nurse.person,nurse.account,director.person]);
 assert.deepEqual(await rights(nurse.person),before,"a period that is over");
 await refused("STAND_IN_PERIOD",async()=>name(director.person,nurse.person,await day(-1),await day(1),["LEAVE"]));
 await refused("STAND_IN_TOO_LONG",async()=>name(director.person,nurse.person,await day(0),await day(366),["LEAVE"]));
 await refused("STAND_IN_DECISIONS",async()=>name(director.person,nurse.person,await day(0),await day(1),["EVERYTHING"]));
});

test("another hospital sees nothing of it and ends nothing",async()=>{
 const today=await day(0),x=await name(director.person,nurse.person,today,today,["PURCHASES"]);
 assert.deepEqual(await rights(nurse.person,other),{});
 await refused("REQUEST_NOT_FOUND",()=>one(S,`SELECT ${P}end_director_stand_in($1,$2,$3,$4,$5,$6)`,[randomUUID(),cell,other,director.person,x.id,x.version],other));
 const there=await one(S,`SELECT ${P}director_stand_in_page($1,$2,$3)`,[cell,other,director.person],other);
 assert.deepEqual([there.items,there.people,there.may_name,there.may_set],[[],[],false,false]);
 assert.deepEqual(await run("grant_feed_reader",`SELECT * FROM ${P}stand_in_holders($1,$2)`,[cell,other],other),[]);
 await end(director.person,x);
});

test("the hospital's four settings hold: who names, how long, what, and a second person",async()=>{
 const today=await day(0),set=(by,version,namers,days,decisions,confirm)=>call(S,"set_director_stand_in_rules",randomUUID(),cell,fac,by,version,namers,days,decisions,confirm,WHY);
 const page=by=>call(S,"director_stand_in_page",cell,fac,by),all=(await page(director.person)).decisions.map(d=>d.code);
 const shipped=(await page(director.person)).settings;
 assert.deepEqual([shipped.version,shipped.namers,shipped.max_days,shipped.decisions.length,shipped.second_person],[0,["DIRECTOR","ADMINISTRATOR"],366,all.length,false]);
 await refused("AUTHORITY_DENIED",()=>set(nurse.person,0,["DIRECTOR"],366,all,false));
 await set(director.person,0,["DIRECTOR"],2,["LEAVE","PURCHASES"],true);
 await refused("INVALID_TRANSITION",()=>set(director.person,0,["DIRECTOR"],366,all,false));
 await refused("AUTHORITY_DENIED",()=>name(it.person,nurse.person,today,today,["LEAVE"]));
 await refused("SELF_GRANT_FORBIDDEN",()=>set(it.person,1,["DIRECTOR","ADMINISTRATOR"],366,all,false));
 await refused("STAND_IN_TOO_LONG",async()=>name(director.person,nurse.person,today,await day(2),["LEAVE"]));
 await refused("STAND_IN_DECISIONS",()=>name(director.person,nurse.person,today,today,["STOCK"]));
 await set(director.person,1,["DIRECTOR","ADMINISTRATOR"],2,["LEAVE","PURCHASES"],true);

 const before=await rights(nurse.person),x=await name(director.person,nurse.person,today,today,["PURCHASES"]);
 assert.equal(x.state,"WAITING");assert.deepEqual(await rights(nurse.person),before,"nothing before the second person");
 const decide=(by,approve,note=null,id=x.id)=>call(S,"decide_director_stand_in",randomUUID(),cell,fac,by,id,approve,note);
 await refused("MAKER_CHECKER_VIOLATION",()=>decide(director.person,true));
 await refused("AUTHORITY_DENIED",()=>decide(nurse.person,true));
 assert.equal((await decide(it.person,true)).state,"ACTIVE");
 assert.ok((await rights(nurse.person))[OPS].includes("m21:approve"));
 await end(director.person,{id:x.id,version:2});
 const y=await name(director.person,nurse.person,today,today,["LEAVE"]);
 await refused("REASON_REQUIRED",()=>decide(it.person,false,null,y.id));
 assert.equal((await decide(it.person,false,"Somebody else is free",y.id)).state,"REFUSED");
});

test("the account that is closed or the job that ends takes the decisions with it; rows are never changed or removed",async()=>{
 await call(S,"set_director_stand_in_rules",randomUUID(),cell,fac,director.person,2,["DIRECTOR","ADMINISTRATOR"],366,["LEAVE","PURCHASES"],false,WHY);
 const today=await day(0),x=await name(director.person,clerk.person,today,today,["PURCHASES"]);
 assert.ok((await rights(clerk.person))[OPS].includes("m21:approve"));
 await refused(".",()=>run(null,`UPDATE ${P}director_stand_ins SET ends_on=ends_on+30,version=version+1 WHERE stand_in_id=$1`,[x.id]));
 await refused(".",()=>run(null,`DELETE FROM ${P}director_stand_ins WHERE stand_in_id=$1`,[x.id]));
 await call(S,"m33_change_account",randomUUID(),cell,fac,clerk.account,"SUSPEND",null,null,"On long leave",it.person);
 assert.ok(!Object.values(await rights(clerk.person)).flat().includes("m21:approve"));
});
