// V1209 tasks of a hospital department: request shape, buttons per person, words in both languages, and the browser allow-list. Synthetic ids only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as d from "../apps/web/lib/nursing/department-tasks.ts";
import {policy,scopedQuery} from "../apps/web/lib/nursing/proxy-policy.ts";

const D="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",S="1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const form=o=>({...d.EMPTY_FORM,description:" Count the gloves ",dueAt:"2026-12-23T08:00:00Z",...o});
const task=o=>({status:"ASSIGNED",mine:false,startedAt:null,repeatInterval:null,repeatTotal:null,repeatIndex:1,repeatStopped:false,...o});

test("a task carries only what the head wrote; nobody and no repeat are left out",()=>{
 const r=d.createBody(form({}));
 assert.deepEqual(r,{ok:true,body:{description:"Count the gloves",priority:"ROUTINE",dueAt:"2026-12-23T08:00:00.000Z"}});
 assert.deepEqual(d.createBody(form({assignee:S,repeat:"DAILY",times:"5",instructions:" x "})).body,{description:"Count the gloves",priority:"ROUTINE",dueAt:"2026-12-23T08:00:00.000Z",instructions:"x",assigneeStaffId:S,repeatInterval:"DAILY",repeatTotal:5});
});
test("what is missing is named",()=>{
 assert.deepEqual(d.createBody(form({description:" ",dueAt:"",priority:"SOON",assignee:"me",repeat:"WEEKLY",times:"1"})).missing,["description","priority","dueAt","assignee","times"]);
});
test("only a working colleague with an account can be chosen",()=>{
 const p={id:S,givenName:"A",familyName:"B",status:"ACTIVE",hasAccount:true};
 assert.deepEqual(d.assignable([p,{...p,hasAccount:false},{...p,status:"ONBOARDING"},null]),[{id:S,name:"A B"}]);
 assert.deepEqual(d.assignable(undefined),[]);
});
test("the holder works, the head directs, a finished task offers nothing",()=>{
 assert.deepEqual(d.actionsOf(task({mine:true}),false),{start:true,complete:true,assign:false,cancel:false,stopRepeating:false});
 assert.deepEqual(d.actionsOf(task({mine:true,startedAt:"x"}),false).start,false);
 assert.deepEqual(d.actionsOf(task({}),true),{start:false,complete:false,assign:true,cancel:true,stopRepeating:false});
 assert.equal(d.actionsOf(task({repeatInterval:"DAILY",repeatTotal:3}),true).stopRepeating,true);
 assert.equal(d.actionsOf(task({repeatInterval:"DAILY",repeatTotal:3,repeatIndex:3}),true).stopRepeating,false);
 for(const status of ["PERFORMED","CANCELLED"])assert.ok(Object.values(d.actionsOf(task({status,mine:true}),true)).every(x=>!x));
 assert.deepEqual(["PLANNED","ASSIGNED","PERFORMED","CANCELLED"].map(status=>d.stepOf({status,startedAt:null})),["unassigned","todo","done","cancelled"]);
});
test("every word and refusal exists in English and French",()=>{
 assert.deepEqual(Object.keys(d.WORDS.fr).sort(),Object.keys(d.WORDS.en).sort());
 const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/nursing/DepartmentTaskJdbc.java",import.meta.url),"utf8");
 for(const code of ["not_department_lead","assignee_not_in_department","assignee_without_account"]){
  assert.ok(java.includes(code));for(const l of ["en","fr"])assert.notEqual(d.taskRefusal(code,l,()=>"?"),"?");
 }
 assert.notEqual(d.taskRefusal("department_leads_unavailable","fr",()=>"?"),"?");
});
test("the browser reaches the department routes and nothing wider",()=>{
 for(const [m,r] of [["GET",`departments/${D}/tasks`],["POST",`departments/${D}/tasks`],["GET","my-department-tasks"],...["assign","start","complete","cancel","stop-repeating"].map(v=>["POST",`department-tasks/${D}/${v}`])])assert.equal(policy(m,r),true,m+" "+r);
 for(const [m,r] of [["POST","my-department-tasks"],["GET",`department-tasks/${D}`],["POST",`department-tasks/${D}/perform`],["GET","departments"],["GET","department-leads"]])assert.equal(policy(m,r),false,m+" "+r);
 assert.equal(scopedQuery("GET","my-department-tasks",new URLSearchParams("scope=finished&limit=50"))?.get("scope"),"finished");
 assert.equal(scopedQuery("GET",`departments/${D}/tasks`,new URLSearchParams("scope=all")),null);
 assert.equal(scopedQuery("GET","my-department-tasks",new URLSearchParams("actorId="+S)),null);
 assert.equal(scopedQuery("GET","my-tasks",new URLSearchParams("scope=open")),null);
});
