/** The buttons of an HR record follow what the service allows this person, because who decides is the hospital's choice. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";

// The web app writes its imports without an ending; Node needs one.
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;return next(name+".ts",context);}}});
const {col,offersFor,rowWaits,worksOn}=await import("./model.ts");

const keys=(list,status,role,may)=>offersFor(col(list),status,role,role==="self",may).map(a=>a.k);

test("the service decides who sees Approve on a vacancy, whatever the drawn job",()=>{
 assert.deepEqual(keys("vacancies","SUBMITTED","director",{approve:false,reject:false,close:false}),[]);
 assert.deepEqual(keys("vacancies","SUBMITTED","manager",{approve:true,reject:true,close:false}).sort(),["approve","reject"]);
 assert.ok(!keys("vacancies","OPEN","manager",{approve:true,close:false}).includes("approve"),"a step still starts from the right status");
});
test("without an answer of the service the drawn jobs decide, as before",()=>{
 assert.ok(keys("vacancies","SUBMITTED","director").includes("approve"));
 assert.ok(!keys("vacancies","SUBMITTED","officer").includes("approve"));
});
test("a step the service does not name keeps its drawn job",()=>{
 assert.deepEqual(keys("leave","SUBMITTED","manager",{head:false,hr:false,reject:false}).filter(k=>["head","reject"].includes(k)),[]);
 assert.ok(keys("leave","SUBMITTED","manager",{head:false,hr:false,reject:false}).includes("cancel"));
});
test("a person answers their own record, whatever their job, and nobody else's",()=>{
 const own=(role,isOwn,may)=>offersFor(col("absences"),"FLAGGED",role,isOwn,may).map(a=>a.k);
 assert.deepEqual(own("officer",true,{explain:true}),["explain"]);
 assert.deepEqual(own("officer",false,{explain:true}),[]);
 assert.deepEqual(own("self",true),["explain"]);
});
test("the HR manager's waiting list also asks for the lists the hospital may give to Human Resources",()=>{
 for(const list of ["vacancies","establishment","workforce-plan","offers"])assert.ok(worksOn(col(list),"manager"),list);
 assert.ok(!worksOn(col("establishment"),"officer"));
});
test("a record that is simply in use does not wait for anybody, and a new one does",()=>{
 const waits=(list,status,role="officer")=>rowWaits(col(list),{status},role);
 // An approved line of the time book or of the salary scale is finished: nobody has to open it.
 assert.equal(waits("attendance","APPROVED","self"),false);assert.equal(waits("salary-scales","APPROVED","director"),false);
 for(const [list,status] of [["shift-templates","ACTIVE"],["documents","VERIFIED"],["permits","VALID"],["keys","ISSUED"],["hr-rules","APPROVED"]]){
  assert.ok(!waits(list,status),`${list} ${status}`);
  assert.ok(keys(list,status,"officer").length>0,`${list}: the step stays on the record`);
 }
 for(const [list,status] of [["shift-templates","DRAFT"],["documents","FILED"],["permits","EXPIRED"],["applications","RECEIVED"]])assert.ok(waits(list,status),`${list} ${status}`);
});
