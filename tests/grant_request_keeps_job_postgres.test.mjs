/**
 * Approving an access request never takes a person's job away (services/identity/db/grant_request_keeps_job_v1.sql), on a real disposable database.
 * Requires MEDICURIA_POSTGRES_INTEGRATION=1, a superuser in PG* env and an identity database built from restore-order.txt. Holds with and without
 * access_decisions_v1.sql: without it the approval is refused, with it the request adds to the job.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import pg from "pg";
import {createGrantAdminService} from "../apps/web/lib/identity-and-access/grant-admin-service.mjs";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const pool=new pg.Pool({max:4});
test.after(()=>pool.end());
const cell=randomUUID(),fac=randomUUID(),tenant=randomUUID(),first=randomUUID(),second=randomUUID(),department=randomUUID();
const OPS="medicuria-synthetic-operations",CLINICAL="medicuria-synthetic-clinical";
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
const S="m33_screens_runtime";
const call=(role,fn,...args)=>one(role,`SELECT ${P}${fn}(${args.map((_,i)=>"$"+(i+1)).join(",")})`,args);
const id=adminId=>({adminId,cell,facility:fac});
const grants=createGrantAdminService({pool});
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

test("the person keeps the rights of the job and can still sign in after an approved request",async()=>{
 await run(null,`INSERT INTO ${P}m33_authorities VALUES($1,$2,$3,true,false,false,false,false,true,now()+interval '1 year'),($1,$2,$4,false,true,false,false,false,true,now()+interval '1 year')`,[cell,fac,first,second]);
 await run(null,`INSERT INTO ${P}admin_authorities(cell_id,facility_id,admin_id,can_request,active,valid_until) VALUES($1,$2,$3,true,true,now()+interval '1 year')`,[cell,fac,first]);
 await run(null,`INSERT INTO ${P}admin_authorities(cell_id,facility_id,admin_id,can_approve,can_revoke,active,valid_until) VALUES($1,$2,$3,true,true,true,now()+interval '1 year')`,[cell,fac,second]);
 await call(null,"install_job_access",cell,fac,tenant,JSON.stringify([job("JOB_NURSE","m22:read,m22:create"),job("JOB_NURSE","patient:read",CLINICAL),job("JOB_CLERK","m33:read")]),OPS,CLINICAL);
 const x=await hire("JOB_NURSE"),h=3600e3,at=ms=>new Date(Date.now()+ms).toISOString();
 const ask=async()=>{const requestId=randomUUID();
  await grants.submit(id(first),{requestId,actorId:x.person,permissions:["m33:read"],shiftFrom:at(-h),shiftUntil:at(8*h),validUntil:at(24*h),reason:"Covers the desk today"});return requestId;};
 await grants.decide(id(second),await ask(),true).catch(e=>assert.equal(e.code,"person_has_a_job"));
 const held=await one(null,`SELECT permissions FROM ${P}workforce_grants WHERE cell_id=$1 AND actor_id=$2 AND active`,[cell,x.person]);
 for(const right of ["m22:create","m22:read","patient:read"])assert.ok(held.includes(right),right+" stays");
 assert.equal(await signIn(x.person),fac,"the person can still sign in");
 await grants.decide(id(second),await ask(),false);
});
test("somebody without a staff account or a job still gets the access that was asked for",async()=>{
 const person=randomUUID(),requestId=randomUUID(),h=3600e3,at=ms=>new Date(Date.now()+ms).toISOString();
 await grants.submit(id(first),{requestId,actorId:person,permissions:["m33:read"],shiftFrom:at(-h),shiftUntil:at(8*h),validUntil:at(24*h),reason:"Covers the desk today"});
 await grants.decide(id(second),requestId,true);
 assert.deepEqual(await one(null,`SELECT permissions FROM ${P}workforce_grants WHERE cell_id=$1 AND actor_id=$2 AND active`,[cell,person]),["m33:read"]);
});
