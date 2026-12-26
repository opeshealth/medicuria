/**
 * Who decides about access, and an access that is ended really ends (services/identity/db/access_decisions_v1.sql), on a real disposable database.
 * Requires MEDICURIA_POSTGRES_INTEGRATION=1, a superuser in PG* env and an identity database built from restore-order.txt.
 * Everybody in it is hired through the system: nobody but the first administrator and the first approver has an authority row.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import pg from "pg";
import {createGrantAdminService} from "../apps/web/lib/identity-and-access/grant-admin-service.mjs";
import {createScreensService} from "../apps/web/lib/identity-and-access/screens-service.mjs";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const pool=new pg.Pool({max:4});
test.after(()=>pool.end());
const cell=randomUUID(),fac=randomUUID(),tenant=randomUUID(),first=randomUUID(),second=randomUUID(),department=randomUUID();
const OPS="medicuria-synthetic-operations",CLINICAL="medicuria-synthetic-clinical",WHY="The person left the ward";
const P="medicuria_identity.";
/** One transaction in the scope of the hospital; role null: as the superuser. */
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
const S="m33_screens_runtime",A="admin_runtime";
const call=(role,fn,...args)=>one(role,`SELECT ${P}${fn}(${args.map((_,i)=>"$"+(i+1)).join(",")})`,args);
const refused=(code,work)=>assert.rejects(work,e=>{assert.match(String(e.message)+" "+String(e.code),new RegExp(code));return true;});
const id=adminId=>({adminId,cell,facility:fac});
const grants=createGrantAdminService({pool}),screens=createScreensService({pool});
const job=(code,permissions,audience=OPS)=>({code,category:"OPERATIONS",name_en:code,name_fr:code,menu_key:code.toLowerCase().replace(/_/g,""),password_only:false,
 clinical_steps:"",patient_scope:false,head:false,audience,permissions});
let count=0;
/** A person hired the ordinary way: prepared by one, approved by another, and signed in once. */
async function hire(code,by=first,approver=second,kind="SECOND_ADMINISTRATOR"){
 const cmd=randomUUID(),n=++count;
 const account=await one(S,`SELECT ${P}create_staff_account($1,$2,$3,$4,$5,$6,NULL::text,false,'ACC',0,$7,$8::jsonb,now(),NULL::timestamptz,$9,NULL::text)::text`,
  [cmd,cell,fac,by,"Person"+n,"Test",department,JSON.stringify([{code,department_head:false}]),kind]).catch(e=>{throw new Error(e.message,{cause:e});});
 await call(S,"decide_staff_account",randomUUID(),cell,fac,account,approver,true,"Checked with the file");
 const person=await one(null,`SELECT subject_id FROM ${P}workforce_accounts WHERE account_id=$1`,[account]);
 await signIn(person);
 return {account,person};
}
const signIn=person=>one(null,`SELECT ${P}staff_access_current($1,$2)`,[cell,person]);
const active=async person=>(await one(null,`SELECT active FROM ${P}workforce_grants WHERE cell_id=$1 AND actor_id=$2`,[cell,person]))===true;
const number=(table,where,...p)=>one(null,`SELECT count(*)::int FROM ${P}${table} WHERE cell_id=$1 AND ${where}`,[cell,...p]);
const setting=(approver,director=false)=>call(S,"set_access_deciders",cell,approver,director);
let it,it2,hr,nurse,director;

test("a hospital starts: two people with a row, everybody else hired through the system",async()=>{
 await run(null,`INSERT INTO ${P}m33_authorities VALUES($1,$2,$3,true,false,false,false,false,true,now()+interval '1 year'),($1,$2,$4,false,true,false,false,false,true,now()+interval '1 year')`,[cell,fac,first,second]);
 await run(null,`INSERT INTO ${P}admin_authorities(cell_id,facility_id,admin_id,can_request,active,valid_until) VALUES($1,$2,$3,true,true,now()+interval '1 year')`,[cell,fac,first]);
 await run(null,`INSERT INTO ${P}admin_authorities(cell_id,facility_id,admin_id,can_approve,can_revoke,active,valid_until) VALUES($1,$2,$3,true,true,true,now()+interval '1 year')`,[cell,fac,second]);
 await call(null,"install_job_access",cell,fac,tenant,JSON.stringify([
  job("JOB_IT","m33:account_onboard,m33:privilege_request,m33:grant_request,m33:session_revoke,m33:read"),
  job("JOB_HR","m33:staff_account_approve,m33:read"),job("JOB_NURSE","m22:read,m22:create"),job("JOB_NURSE","patient:read",CLINICAL),
  job("JOB_DIRECTOR","identity:emergency_access_overview,m33:read"),job("JOB_CLERK","m22:read"),job("JOB_CLERK","m34:read","medicuria-synthetic-audit")]),OPS,CLINICAL);
 await run(null,`INSERT INTO ${P}m33_procedure_catalog VALUES($1,'suture')`,[cell]);
 it=await hire("JOB_IT");it2=await hire("JOB_IT");hr=await hire("JOB_HR");nurse=await hire("JOB_NURSE");director=await hire("JOB_DIRECTOR");
 assert.ok(await active(nurse.person));
});

test("an administrator hired through the system holds what the first one holds; a nurse holds nothing",async()=>{
 assert.deepEqual((await screens.screensAuthority(id(it.person))).sort(),["ONBOARD","PRIV_REQUEST","SESSION_REVOKE"]);
 assert.equal(await grants.canRead(id(it.person)),true);
 assert.deepEqual(await screens.breakGlassAuthority(id(it.person)),["VIEW"]);
 assert.deepEqual((await screens.screensAuthority(id(hr.person))).sort(),["PRIV_APPROVE","VERIFY"]);
 assert.deepEqual(await screens.screensAuthority(id(nurse.person)),[]);
 assert.equal(await grants.canRead(id(nurse.person)),false);
 await refused("AUTHORITY_DENIED",()=>run(S,`SELECT * FROM ${P}access_people($1,$2,$3)`,[cell,fac,nurse.person]));
 const people=await run(S,`SELECT * FROM ${P}access_people($1,$2,$3)`,[cell,fac,it.person]);
 assert.ok(people.some(p=>p.person_id===nurse.person&&/^Person\d+ Test$/.test(p.name)));
});

test("the approver setting decides a reactivation and a role; nobody decides their own proposal",async()=>{
 const x=await hire("JOB_NURSE");
 await call(S,"m33_change_account",randomUUID(),cell,fac,x.account,"SUSPEND",null,null,"On long leave",it.person);
 const change=randomUUID();
 await call(S,"m33_change_account",change,cell,fac,x.account,"REACTIVATE",null,null,"Back from leave",it.person);
 const why=who=>call(S,"access_decision_block",cell,fac,who,it.person,x.person);
 assert.equal(await why(it.person),"YOU_PREPARED_IT");
 assert.equal(await why(x.person),"IT_IS_YOURS");
 assert.equal(await why(it2.person),"HUMAN_RESOURCES_DECIDES");
 assert.equal(await why(hr.person),null);
 assert.ok(await number("staff_notices","recipient=$2 AND kind='REQUEST' AND facts->>'request'='REACTIVATE'",hr.person));
 await refused("MAKER_CHECKER|AUTHORITY_DENIED",()=>call(S,"m33_decide_account_change",randomUUID(),cell,fac,change,it.person,true,"Agreed by me"));
 await refused("AUTHORITY_DENIED",()=>call(S,"m33_decide_account_change",randomUUID(),cell,fac,change,it2.person,true,"Agreed by me"));
 await call(S,"m33_decide_account_change",randomUUID(),cell,fac,change,hr.person,true,"Seen the return note");
 assert.equal(await one(null,`SELECT status FROM ${P}workforce_accounts WHERE account_id=$1`,[x.account]),"ACTIVE");
 assert.equal(await number("staff_notices","recipient=$2 AND kind='DECISION' AND facts->>'request'='REACTIVATE' AND facts->>'outcome'='APPROVED'",it.person),1);
 const role=randomUUID();
 await call(S,"m33_propose_role",role,cell,fac,"night_helper","Night helper","Reads the ward","Ward",null,null,it.person);
 await call(S,"m33_decide_role",randomUUID(),cell,fac,role,hr.person,true,"Agreed");
 // With the other choice Human Resources no longer decide.
 await setting("SECOND_ADMINISTRATOR");
 assert.equal(await why(hr.person),"SECOND_ADMINISTRATOR_DECIDES");
 await setting("HUMAN_RESOURCES");
});

test("End now ends the access: the next sign-in does not bring it back, and it is written once",async()=>{
 const x=await hire("JOB_NURSE");
 const end=()=>call(S,"revoke_workforce_grant_with_reason",cell,fac,x.person,it.person,WHY);
 await refused("AUTHORITY_DENIED",()=>call(S,"revoke_workforce_grant_with_reason",cell,fac,x.person,nurse.person,WHY));
 await refused("SELF_GRANT_FORBIDDEN",()=>call(S,"revoke_workforce_grant_with_reason",cell,fac,it.person,it.person,WHY));
 await refused("REASON_REQUIRED",()=>call(S,"revoke_workforce_grant_with_reason",cell,fac,x.person,it.person,"no"));
 assert.ok(await active(x.person));
 await end();
 assert.equal(await active(x.person),false);
 assert.equal(await signIn(x.person),null,"no facility to sign in to");
 assert.equal(await active(x.person),false);
 assert.equal(await number("staff_assignments","actor_id=$2 AND status='ACTIVE'",x.person),0);
 const written=()=>number("admin_audit","kind='GRANT_REVOKED' AND actor_id=$2",x.person);
 const before=await written();
 assert.equal(before,2,"one for the job, one for the access");
 await end();
 assert.equal(await written(),before,"a repeated request writes nothing");
});

test("a request for access keeps its reason; ending it takes only the extra access away",async()=>{
 const x=await hire("JOB_NURSE"),requestId=randomUUID(),h=3600e3;
 const wish={requestId,actorId:x.person,permissions:["m33:read","m34:read"],shiftFrom:new Date(Date.now()-h).toISOString(),shiftUntil:new Date(Date.now()+8*h).toISOString(),validUntil:new Date(Date.now()+24*h).toISOString(),reason:WHY};
 await grants.submit(id(it.person),wish);
 await refused("maker_checker_violation|authority_denied",()=>grants.decide(id(it.person),requestId,true));
 await run(null,`INSERT INTO ${P}permission_catalog(cell_id,permission) VALUES($1,'m22:nowhere') ON CONFLICT DO NOTHING`,[cell]);
 await refused("unknown_permission",()=>grants.submit(id(it.person),{...wish,requestId:randomUUID(),permissions:["m22:nowhere"]}));
 await grants.decide(id(hr.person),requestId,true);
 const JOB=["m22:create","m22:read","patient:read"],stored=()=>one(null,`SELECT permissions FROM ${P}workforce_grants WHERE cell_id=$1 AND actor_id=$2 AND active`,[cell,x.person]);
 const rights=async()=>Object.fromEntries((await run(null,`SELECT * FROM ${P}staff_audience_rights($1,$2,$3)`,[cell,fac,x.person])).map(r=>[r.audience.replace(/.*-/,""),r.permissions]));
 assert.equal(await signIn(x.person),fac,"the person can still sign in");
 assert.deepEqual(await stored(),[...JOB,"m33:read","m34:read"].sort(),"the request adds to the job");
 assert.deepEqual(await rights(),{operations:["m22:create","m22:read","m33:read"],clinical:["patient:read"],audit:["m34:read"]});
 const line=async()=>(await grants.listRequests(id(it.person))).find(r=>r.request_id===requestId);
 assert.deepEqual([(await line()).reason,(await line()).held],[WHY,true]);
 assert.equal(await call(S,"end_requested_access",requestId,cell,fac,it.person,WHY),"ENDED "+x.person);
 assert.deepEqual([(await line()).held,(await line()).ended_by],[false,it.person]);
 assert.deepEqual(await stored(),JOB,"the job's own access stays");
 assert.deepEqual(await rights(),{operations:["m22:create","m22:read"],clinical:["patient:read"]});
 assert.equal(await call(S,"end_requested_access",requestId,cell,fac,it.person,WHY),"ENDED "+x.person,"a retry answers the same");
});

test("a request that runs out leaves the job, one that starts later waits, and ending all access ends the requests too",async()=>{
 const x=await hire("JOB_NURSE"),h=3600e3,at=ms=>new Date(Date.now()+ms).toISOString();
 const ask=async(from,until)=>{const requestId=randomUUID();
  await grants.submit(id(it.person),{requestId,actorId:x.person,permissions:["m33:read"],shiftFrom:at(from),shiftUntil:at(until),validUntil:at(until),reason:WHY});
  await grants.decide(id(hr.person),requestId,true);return requestId;};
 const has=async()=>(await one(null,`SELECT permissions FROM ${P}workforce_grants WHERE cell_id=$1 AND actor_id=$2 AND active`,[cell,x.person]))?.includes("m33:read");
 const short=await ask(-h,h);
 assert.equal(await has(),true);
 // Its time runs out; nobody signs in, the regular step does it.
 await run(null,`UPDATE ${P}grant_requests SET shift_until=now()-interval '1 second',valid_until=now()-interval '1 second' WHERE request_id=$1`,[short]);
 await run(null,`UPDATE ${P}workforce_grants SET shift_from=now()-interval '1 hour',valid_until=now()-interval '1 second' WHERE cell_id=$1 AND actor_id=$2`,[cell,x.person]);
 await call(S,"renew_ended_access",cell);
 assert.equal(await has(),false);assert.equal(await active(x.person),true,"the job goes on");
 await refused("INVALID_TRANSITION",()=>call(S,"end_requested_access",short,cell,fac,it.person,WHY));
 const later=await ask(h,2*h);
 assert.equal(await signIn(x.person),fac);assert.equal(await has(),false);
 await run(null,`UPDATE ${P}grant_requests SET shift_from=now()-interval '1 second' WHERE request_id=$1`,[later]);
 assert.equal(await signIn(x.person),fac);assert.equal(await has(),true,"it starts by itself");
 await call(S,"revoke_workforce_grant_with_reason",cell,fac,x.person,it.person,WHY);
 assert.equal(await number("grant_requests","request_id=$2 AND ended_at IS NOT NULL",later),1);
});

test("a person whose job rights were replaced by an earlier approval gets both back at the next sign-in",async()=>{
 const x=await hire("JOB_NURSE"),requestId=randomUUID(),h=3600e3;
 await run(null,`INSERT INTO ${P}grant_requests(request_id,cell_id,facility_id,actor_id,permissions,shift_from,shift_until,valid_until,requested_by,status,decided_by,decided_at)
  VALUES($1,$2,$3,$4,'{m33:read}',now()-interval '1 hour',now()+interval '1 hour',now()+interval '1 hour',$5,'APPROVED',$6,now())`,[requestId,cell,fac,x.person,it.person,hr.person]);
 await run(null,`UPDATE ${P}workforce_grants SET permissions='{m33:read}',source_ref='maker-checker:'||$3::text,grant_revision=grant_revision+1 WHERE cell_id=$1 AND actor_id=$2`,[cell,x.person,requestId]);
 assert.equal(await signIn(x.person),fac);
 assert.deepEqual(await one(null,`SELECT permissions FROM ${P}workforce_grants WHERE cell_id=$1 AND actor_id=$2`,[cell,x.person]),["m22:create","m22:read","m33:read","patient:read"]);
});

test("a clinical privilege is withdrawn once, never by its holder",async()=>{
 const p=randomUUID(),cmd=randomUUID();
 await call(S,"request_clinical_privilege",p,cell,fac,nurse.person,"suture","CRED-1","EVID-1",new Date(),new Date(Date.now()+864e5*30),it.person);
 await refused("INVALID_TRANSITION",()=>call(S,"withdraw_clinical_privilege",randomUUID(),cell,fac,p,it.person,WHY));
 await call(S,"decide_clinical_privilege",p,cell,fac,hr.person,true,"Seen the certificate");
 await refused("AUTHORITY_DENIED",()=>call(S,"withdraw_clinical_privilege",randomUUID(),cell,fac,p,nurse.person,WHY));
 assert.equal(await call(S,"withdraw_clinical_privilege",cmd,cell,fac,p,it.person,WHY),"WITHDRAWN");
 assert.equal(await call(S,"withdraw_clinical_privilege",cmd,cell,fac,p,it.person,WHY),"WITHDRAWN");
 assert.equal(await number("m33_screens_audit","kind='PRIVILEGE_WITHDRAWN' AND subject_ref=$2",p),1);
 const row=(await screens.listPrivileges(id(it.person))).find(r=>r.privilege_id===p);
 assert.deepEqual([row.status,row.withdrawn_by,row.withdraw_reason],["WITHDRAWN",it.person,WHY]);
});

test("ending a sign-in is checked, written once and never done to oneself",async()=>{
 const cmd=randomUUID(),end=(c,who,by,why=WHY)=>call(S,"end_sign_in",c,cell,fac,who,by,why);
 await refused("AUTHORITY_DENIED",()=>end(randomUUID(),nurse.person,hr.person));
 await refused("SELF_CHANGE_FORBIDDEN",()=>end(randomUUID(),it.person,it.person));
 await refused("ACCOUNT_NOT_FOUND",()=>end(randomUUID(),randomUUID(),it.person));
 assert.equal(await end(cmd,nurse.person,it.person),"ENDED");
 assert.equal(await end(cmd,nurse.person,it.person),"REPLAYED");
 assert.equal(await number("m33_screens_audit","kind='SESSION_REVOKED' AND subject_ref=$2",nurse.person),1);
});

test("the director reviews an emergency access only when the hospital says so, and never their own",async()=>{
 const BG="break_glass_runtime",person=await hire("JOB_NURSE");
 await run(null,`INSERT INTO ${P}bg_eligible_permissions(cell_id,permission) VALUES($1,'patient:read') ON CONFLICT DO NOTHING`,[cell]);
 // A past access of each person, written as the owner of the tables would find it.
 const past=async actor=>{const g=randomUUID();
  await run(null,`INSERT INTO ${P}break_glass_grants(grant_id,cell_id,facility_id,actor_id,permissions,resource_ref,reason,granted_at,expires_at)
   VALUES($1,$2,$3,$4,'{patient:read}',$5,'Unconscious patient, no doctor of the ward',now()-interval '3 hours',now()-interval '150 minutes')`,[g,cell,fac,actor,"patient:"+randomUUID()]);return g;};
 const theirs=await past(person.person),own=await past(director.person);
 const review=(g,who)=>call(BG,"review_break_glass",g,cell,fac,who,"ACCEPTED","The record shows the need");
 const list=()=>run(BG,`SELECT * FROM ${P}read_break_glass_people($1,$2,$3,100)`,[cell,fac,director.person]);
 await refused("AUTHORITY_DENIED",()=>review(theirs,director.person));
 assert.deepEqual(await screens.breakGlassAuthority(id(director.person)),[]);
 await setting("HUMAN_RESOURCES",true);
 assert.deepEqual(await screens.breakGlassAuthority(id(director.person)),["REVIEW"]);
 const rows=await list(),line=rows.find(r=>r.grant_id===theirs);
 assert.match(line.actor_name,/^Person\d+ Test$/);assert.match(line.reason,/Unconscious/);assert.equal(line.may_review,true);
 assert.equal(rows.find(r=>r.grant_id===own).may_review,false);
 await call(null,"emergency_review_notices",cell);
 assert.equal(await number("staff_notices","recipient=$2 AND kind='EMERGENCY_REVIEW'",director.person),1,"told of the other one's access, not of their own");
 await refused("SELF_REVIEW_FORBIDDEN",()=>review(own,director.person));
 await review(theirs,director.person);
 await setting("HUMAN_RESOURCES",false);
 await refused("AUTHORITY_DENIED",()=>list());
});

test("an administrator may add an evidence right to a job, and the person gets it in that service only",async()=>{
 const x=await hire("JOB_CLERK");
 const audit=async()=>(await run(null,`SELECT permissions FROM ${P}staff_audience_rights($1,$2,$3) WHERE audience LIKE '%-audit'`,[cell,fac,x.person]))[0]?.permissions??[];
 assert.ok(!(await audit()).includes("m34:export_review"),"nobody new at the start");
 await run(null,`INSERT INTO ${P}permission_catalog(cell_id,permission) VALUES($1,'m34:export_review') ON CONFLICT DO NOTHING`,[cell]);
 await run(null,`UPDATE ${P}role_profiles SET permissions=permissions||'{m34:export_review}'::text[],version=version+1 WHERE cell_id=$1 AND profile_code='JOB_CLERK'`,[cell]);
 assert.ok((await audit()).includes("m34:export_review"));
});

test("the approver is told of an access request once, the person who asked is told the answer, and nobody is told about their own",async()=>{
 // The stack applies this file after the new sign-in service; here twice, because every update may apply it again.
 const file=readFileSync(new URL("../services/identity/db/access_request_notice_v1.sql",import.meta.url),"utf8"),c=await pool.connect();
 try{await c.query("SET ROLE medicuria_identity_owner");for(let i=0;i<2;i++)await c.query(file);await c.query("RESET ROLE");}finally{c.release(true);}
 await setting("HUMAN_RESOURCES");
 const it=await hire("JOB_IT"),hr=await hire("JOB_HR"),hr2=await hire("JOB_HR"),x=await hire("JOB_NURSE"),h=3600e3,at=ms=>new Date(Date.now()+ms).toISOString();
 const wish=(actorId,requestId=randomUUID())=>({requestId,actorId,permissions:["m33:read"],shiftFrom:at(-h),shiftUntil:at(h),validUntil:at(h),reason:WHY});
 const notices=(kind,request)=>run(null,`SELECT recipient,status,facts FROM ${P}staff_notices WHERE cell_id=$1 AND kind=$2 AND facts->>'request'='ACCESS' AND facts->>'access'=$3`,[cell,kind,request]);
 const told=async(kind,request)=>(await notices(kind,request)).map(n=>n.recipient);
 const one=wish(x.person);
 await grants.submit(id(it.person),one);await grants.submit(id(it.person),one);
 const asked=await told("REQUEST",one.requestId);
 assert.equal(new Set(asked).size,asked.length,"once for each approver, also after the same command again");
 assert.ok(asked.includes(hr.person)&&asked.includes(hr2.person));
 assert.ok(!asked.includes(it.person)&&!asked.includes(x.person));
 const [first1]=await notices("REQUEST",one.requestId);
 assert.equal(first1.facts.reason,WHY);assert.match(first1.facts.person,/^Person\d+ Test$/);
 assert.deepEqual(await told("DECISION",one.requestId),[]);
 await grants.decide(id(hr.person),one.requestId,true);
 await grants.decide(id(hr.person),one.requestId,true).catch(()=>{}); // a second answer, whatever the service says to it
 const answers=await notices("DECISION",one.requestId);
 assert.deepEqual(answers.map(n=>[n.recipient,n.facts.outcome]),[[it.person,"APPROVED"]]);
 assert.ok((await notices("REQUEST",one.requestId)).every(n=>n.status==="NOT_NEEDED"),"nobody is asked any more");
 // An approver for whom access is asked is not asked to decide it.
 const own=wish(hr2.person);
 await grants.submit(id(it.person),own);
 const others=await told("REQUEST",own.requestId);
 assert.ok(others.includes(hr.person)&&!others.includes(hr2.person));
 await grants.decide(id(hr.person),own.requestId,false);
 assert.deepEqual((await notices("DECISION",own.requestId)).map(n=>n.facts.outcome),["REFUSED"]);
 // Somebody without a staff account: no notice, and the request is kept and decided as before.
 const none=wish(randomUUID());
 await grants.submit(id(it.person),none);
 await grants.decide(id(hr.person),none.requestId,false);
 assert.equal(await number("grant_requests","request_id=$2 AND status='REJECTED'",none.requestId),1);
 assert.deepEqual([...await told("REQUEST",none.requestId),...await told("DECISION",none.requestId)],[]);
 // An administrator who asks without a staff account (the first one of a new hospital): the request works and the approvers are told.
 const early=wish(x.person);
 await grants.submit(id(first),early);
 assert.ok((await told("REQUEST",early.requestId)).includes(hr.person));
});
