/**
 * Opening and approving staff accounts: proposed job, one request each, and accounts with strong rights are never decided in a group.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {CLINICAL_STEPS,REFUSAL_CODES,canDecide,oneByOne,openedAlone,proposedJob,refusalText,requestsWaiting,rightsInWords,waitsForPassword,withoutAccount} from "./staff-accounts.ts";
import {readFileSync} from "node:fs";

const job=(code,name_en,name_fr)=>({code,name_en,name_fr,category:"CLINICAL",has_head_rights:false,password_only:false,clinical_steps:[]});
const account=x=>({account_id:"a",user_ref:"u",staff_id:"STF-1",given_name:"Awa",family_name:"Test",account_status:"ACTIVE",state:"active",can_be_decided_by_you:false,jobs:[],one_time_password:"none",still_needed:[],...x});

test("every refusal of the contract has its own words in both languages",()=>{
 const yaml=readFileSync(new URL("../../../../contracts/openapi/medicuria-staff-signin-v1.yaml",import.meta.url),"utf8");
 const part=yaml.slice(yaml.indexOf("/internal/workforce/staff-jobs:"),yaml.indexOf("/internal/workforce/staff-job-assignments/{assignmentId}/end:"));
 for(const code of ["human_resources_approves","second_administrator_approves","maker_checker_required","authority_denied","name_required","job_required","unknown_job","invalid_staff_id","invalid_date","invalid_dates","too_many_permissions","staff_id_taken","job_conflict","request_expired","invalid_transition","account_not_active","no_approved_job","already_active","already_issued","reason_required","not_found","idempotency_conflict","invalid_request"]){
  assert.ok(part.includes(code),code+" is in the contract");
  assert.ok(REFUSAL_CODES.includes(code),code);
  assert.notEqual(refusalText("en",code),refusalText("fr",code));
  assert.ok(!refusalText("en",code).includes("_"));
 }
});
test("rights are said by area, and approving is said",()=>{
 const r=rightsInWords(["m24:staff_read","m33:read","m33:staff_account_approve","xx:odd"],"en");
 assert.deepEqual(r,[{area:"Accounts and access",level:"sees, works and approves"},{area:"Human resources and pay",level:"sees"},{area:"Other rights",level:"1"}]);
});
test("the proposed job follows the HR position, and stays empty in doubt",()=>{
 const jobs=[job("JOB_NURSE","Nurse","Infirmier"),job("JOB_PHARMACIST","Pharmacist","Pharmacien"),job("JOB_THEATRE_NURSE","Theatre nurse","Infirmier de bloc")];
 assert.equal(proposedJob("Infirmier",jobs),"JOB_NURSE");
 assert.equal(proposedJob("Senior pharmacist",jobs),"JOB_PHARMACIST");
 assert.equal(proposedJob("Theatre nurse",jobs),"JOB_THEATRE_NURSE");
 assert.equal(proposedJob("Driver",jobs),"");
});
test("people who left, are linked or already have an account are not offered",()=>{
 const p=(id,staffId,status="ACTIVE")=>({id,staffId,staffNumber:id,givenName:"A",familyName:"B",status,departmentCode:"D",positionTitle:"Nurse"});
 assert.deepEqual(withoutAccount([p("1","STF-1"),p("2","STF-2"),p("3","STF-3","TERMINATED"),p("4","STF-4")],new Set(["4"]),[account({staff_id:"stf-1"})]).map(x=>x.id),["2"]);
 assert.deepEqual(withoutAccount([p("1","STF-1")],new Set(),[account({state:"refused"})]).map(x=>x.id),["1"],"refused: offered again");
});
test("a waiting account is one request; an added job is its own request; decided ones leave the list",()=>{
 const pending={assignment_id:"j",code:"JOB_NURSE",name_en:"Nurse",name_fr:"Infirmier",status:"PENDING",requested_at:"2026-12-22T10:00:00Z",can_be_decided_by_you:true};
 const list=requestsWaiting([account({account_id:"w",state:"waiting_for_approval",account_status:"PENDING_VERIFICATION",created_at:"2026-12-22T11:00:00Z",jobs:[pending]}),account({jobs:[pending]}),account({state:"refused",account_status:"REJECTED",jobs:[pending]})]);
 assert.deepEqual(list.map(r=>r.key),["j","w"]);
 assert.deepEqual(list.map(canDecide),[true,false]);
});
test("a job that may prescribe or runs accounts, or whose rights were not read, is never decided in a group",()=>{
 const with_=(code,permissions,more)=>({...job(code,code,code),...(permissions?{permissions}:{}),...more});
 const jobs=[with_("JOB_DOCTOR",["patient:read","medication:prescribe"]),with_("JOB_CASHIER",["m19:read"]),with_("JOB_DIET",["m26:order_prescribe"]),with_("JOB_IT",["m33:read"],{password_only:true}),with_("JOB_HR",["m33:staff_account_approve"]),
  with_("JOB_NURSE",["triage:sign"],{head_permissions:["medication:prescribe"]}),with_("JOB_UNREAD")];
 const ask=(code,head=false,status="PENDING")=>({key:"k",at:"",job:null,account:account({jobs:[{code,status,department_head:head},{code:"JOB_CASHIER",status:"PENDING"}]})});
 for(const c of ["JOB_DOCTOR","JOB_DIET","JOB_IT","JOB_HR","JOB_UNREAD","JOB_NOT_LISTED"])assert.equal(openedAlone(ask(c),jobs),true,c);
 for(const c of ["JOB_CASHIER","JOB_NURSE"])assert.equal(openedAlone(ask(c),jobs),false,c);
 assert.equal(openedAlone(ask("JOB_NURSE",true),jobs),true,"the rights of the head count");
 assert.equal(openedAlone(ask("JOB_DOCTOR",false,"REJECTED"),jobs),false,"a refused job asks for nothing");
 assert.equal(openedAlone({key:"j",at:"",account:account({}),job:{code:"JOB_DOCTOR",status:"PENDING"}},jobs),true,"another job for an open account");
 assert.equal(openedAlone(ask("JOB_CASHIER"),[]),true,"no rights read yet: nothing in a group");
});
test("who waits for a one-time password: approved, and none given or it ended unused",()=>{
 const w=(state,one_time_password)=>waitsForPassword(account({state,one_time_password}));
 assert.deepEqual([w("ready_for_first_sign_in","none"),w("not_started","none"),w("ready_for_first_sign_in","expired"),w("ready_for_first_sign_in","issued"),w("active","used"),w("waiting_for_approval","none"),w("suspended","none")],[true,true,true,false,false,false,false]);
});
test("both request lists keep such requests out of the group, and the administrator sees who waits for a password",()=>{
 const src=p=>readFileSync(new URL("../../components/"+p,import.meta.url),"utf8"),hr=src("hr/people/AccountRequests.tsx"),it=src("identity-and-access/admin-it/StaffAccounts.tsx");
 assert.match(hr,/group=mine\.filter\(r=>!openedAlone\(r,jobs\)\)/);assert.match(hr,/chosen=group\.filter/);
 assert.match(hr,/kinds=\{\["note"\]\}/,"the request shows what HR has to confirm");
 assert.match(it,/canDecide\(r\)&&!openedAlone\(r,st\.jobs\)/);assert.match(it,/Waiting for a one-time password/);assert.match(it,/En attente d’un mot de passe à usage unique/);
});
test("a group is sent one by one and goes on after a refusal",async()=>{
 const seen=[];const r=await oneByOne([1,2,3],async x=>{seen.push(x);return x===2?{ok:false,status:409,code:"staff_id_taken"}:{ok:true,status:200,data:x};});
 assert.deepEqual(seen,[1,2,3]);assert.deepEqual(r.map(x=>x.result.ok),[true,false,true]);
});
test("each clinical step has a screen",()=>{for(const s of Object.values(CLINICAL_STEPS))assert.match(s.screen,/^M\d\d-S\d\d$/);});
