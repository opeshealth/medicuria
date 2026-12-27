// The ward forms ask once for what the hospital already keeps: a patient, a doctor, a test and a stock item are chosen from a list, never typed exactly.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const dialogs=read("apps/web/components/wards-maternity/WardDialogs.tsx"),screens=read("apps/web/components/wards-maternity/WardScreens.tsx"),status=read("apps/web/lib/app-shell/module-status.mjs");
const spec=k=>{const a=dialogs.indexOf("\n "+k+":{title:");assert.ok(a>0,k);return dialogs.slice(a,dialogs.indexOf("\n  }},",a));};

test("an admission asks for the patient once and for nothing the registration holds",()=>{
 const s=spec("admission");
 assert.match(s,/patient:true/);assert.match(s,/name:"doctor"[^}]*type:"select"[^}]*options:DOCTORS/);
 for(const again of ["record","sex","age"])assert.doesNotMatch(s,new RegExp('name:"'+again+'"'),again);
 // The request still goes for approval by another person and still names the ward and the doctor.
 assert.match(s,/encounter\.request_admission/);assert.match(s,/wardId:v\.ward/);assert.match(s,/responsibleDoctorId:v\.doctor/);
});

test("a stock item and a laboratory test are chosen from the hospital's lists",()=>{
 assert.match(spec("stock"),/name:"item"[^}]*type:"select"[^}]*options:ITEMS/);assert.match(spec("stock"),/stockItemId:item/);
 assert.match(spec("order"),/patient:true/);assert.match(spec("order"),/name:"what"[^}]*options:TESTS/);
 assert.doesNotMatch(dialogs,/type the exact|exactly as in/);
});

test("the ward's order page has no button that can never save, and offers an order only to who may order",()=>{
 assert.doesNotMatch(dialogs,/\n (?:send|attach):\{/);assert.doesNotMatch(screens,/k="(?:send|attach)"/);
 assert.match(screens,/mayOrder&&<WardFormButton k="order"/);assert.match(status,/"read\.labOrder":\["clinical",\["lab:order"\]\]/);
 // Every form that is left saves through a service.
 const forms=dialogs.slice(dialogs.indexOf("WARD_DIALOGS={"),dialogs.indexOf("satisfies Record"));
 assert.equal((forms.match(/\n [a-z]+:\{title:/g)??[]).length,(forms.match(/\n  save:async/g)??[]).length);
});

test("ward settings: a job that may not change them is offered no form, and a reason is chosen in words",()=>{
 const page=read("apps/web/components/wards-maternity/InpatientRecord.tsx"),java=read("services/clinical-core/src/main/java/org/medicuria/wardlist/WardListSettings.java");
 assert.match(java,/CHANGE="clinical:workflow_rules"/);assert.match(page,/CHANGE_RIGHT="clinical:workflow_rules"/);
 assert.match(page,/mayChange&&<div className="cx-row"><WardFormButton k="rule"/);assert.match(page,/cur&&mayChange&&<p/);
 // The task rules now come from the one nursing register; an earlier ward rule can only be retired, still by who may change the settings alone.
 assert.match(page,/mayChange&&x\.state==="ACTIVE"\?<RetireRuleButton/);assert.equal(page.match(/<RetireRuleButton/g).length,1);assert.match(page,/<NursingTaskRules key=\{n\} lang=\{l\} listOnly\/>/);
 assert.doesNotMatch(page+dialogs,/LOCAL_POLICY\)|capital letters/);
 for(const code of [...page.match(/CHANGE_REASONS=[^\n]+/)[0].matchAll(/\["([A-Z_]+)",tr/g)].map(m=>m[1]))assert.match(code,/^[A-Z][A-Z0-9_]{2,63}$/);
});

test("the kind of a task is written in words and kept as the code the service accepts",()=>{
 const body=dialogs.match(/export const ruleCode=\(words:string\)=>([^\n]+);/)[1],back=dialogs.match(/export const ruleWords=\(code:string\)=>([^\n]+);/)[1];
 const code=new Function("words","return "+body),words=new Function("code","return "+back);
 assert.equal(code("Fluid balance"),"FLUID_BALANCE");assert.equal(code(" Pansement – plaie opérée "),"PANSEMENT_PLAIE_OPEREE");assert.equal(words("FLUID_BALANCE"),"Fluid balance");
});

test("the bed board shows care plans, checks and a printable handover sheet, not empty cards",()=>{
 const board=read("apps/web/components/beds/BedBoard.tsx");
 assert.doesNotMatch(board,/NotYet|printLater|not available yet|Unbilled WIP|" OOS"/);
 assert.match(board,/<WardCarePlans /);assert.match(board,/<ChecksLeft /);assert.match(board,/<PrintListButton l=\{lang\} title=\{\["Handover sheet"/);
});

test("a new ward is opened at once, so its beds are not added to the ward that was open before",()=>{
 const panel=read("apps/web/components/beds/WardAdminPanel.tsx"),board=read("apps/web/components/beds/BedBoard.tsx");
 assert.match(panel,/await onCreated\?\.\(r\.data\.wardId\)/);assert.match(board,/onCreated=\{chooseWard\}/);assert.match(panel,/t\.bedSection\+\(chosenName/);
 assert.match(board,/mayNurse&&<WardCarePlans/);
});

test("maternity: the form a link asks for opens one time, and dates are written as dates",()=>{
 const page=read("apps/web/components/wards-maternity/MaternityDrawn.tsx");
 assert.match(page,/searchParams\.delete\("do"\);window\.history\.replaceState/);
 assert.doesNotMatch(page,/dueDate\?\?notRecorded|,x\.nextVisitOn\]|showDate\([^)]*,lang\)/);
});

test("a ward form shows its fields when its lists are read, so nothing typed is lost",()=>{
 assert.match(dialogs,/waiting=Boolean\(asksList\)&&!choices/);assert.match(dialogs,/fields=\{\(waiting\?\[\]:s\.fields\)\.map/);
});

test("staff on the ward pages have a name or words, and an empty register does not stop an admission",()=>{
 for(const f of ["InpatientRecord","WardScreens","WardsHome"])assert.match(read("apps/web/components/wards-maternity/"+f+".tsx"),/staff=useWardNames\(\)/);
 assert.match(read("apps/web/components/wards-maternity/use-ward-names.ts"),/"Nom non connu":"Name not known"/);
 assert.match(dialogs,/staff-directory/);assert.match(dialogs,/responsibleDoctorId:v\.doctor\|\|d\?\.responsibleDoctorId\|\|null/);
});

test("a stock request is made for a department of the stock office, not for a ward it does not know",()=>{
 assert.match(dialogs,/options:UNITS\},\{name:"item"/);assert.match(dialogs,/unitCode:v\.unit,/);assert.doesNotMatch(dialogs,/You may not request stock for this ward/);
});

test("a nurse can be assigned to the whole ward: the empty choice is not refused by the browser",()=>{
 assert.match(read("apps/web/components/beds/NurseAssignmentsPanel.tsx"),/<Field label=\{t\.bed\} lang=\{lang\}><select id="na-bed"/);
});

test("the writer of a ward handover is not offered Accept, everybody else is",()=>{
 const s=read("apps/web/components/wards-maternity/WardScreens.tsx");
 assert.match(s,/shown\.status==="OPEN"&&!mine\(shown\)/);assert.match(s,/me!==null&&x\.senderId\.toLowerCase\(\)===me/);
});

test("asking for an admission or a transfer is offered only to a job the service accepts",()=>{
 assert.match(read("apps/web/lib/app-shell/module-status.mjs"),/"read\.stayWrite":\["clinical",\["nursing_task:perform","medication:prescribe"\]\]/);
 assert.match(read("apps/web/components/beds/BedBoard.tsx"),/\{mayAskStay&&<WardFormButton k="admission"/);
 const r=read("apps/web/components/wards-maternity/InpatientRecord.tsx");
 assert.match(r,/STAY_WRITE=\["transfer","dcplan","care"\]/);assert.match(r,/MAIN_ACTIONS\.filter\(a=>offered\(a\)/);assert.match(r,/c\.actions\.filter\(offered\)/);
});

test("each row of the ward's lists opens its next step: the stock request, the result or the patient",()=>{
 const s=read("apps/web/components/wards-maternity/WardScreens.tsx"),orders=s.slice(s.indexOf("function WardOrders"),s.indexOf('* Drawn "Registers')),stock=s.slice(s.indexOf("function WardStock"),s.indexOf("function WardInpatients"));
 // Stock requests: the request's own page holds its items, Print, Cancel and Confirm receipt.
 assert.match(stock,/href=\{"\/workforce\/stock-requests\/"\+r\.requestNo\}/);assert.doesNotMatch(stock,/state\(r\.status\),""\]/);
 // Orders: "See the result" only where a verified result exists, else the patient; the names stay out of the address.
 assert.match(orders,/o\.status\.toUpperCase\(\)===HAS_RESULT\?/);assert.match(orders,/r\.result\?<button/);assert.match(orders,/:<WardRecordLink /);
 assert.match(orders,/"See the result","Voir le résultat"/);assert.match(orders,/"Open patient","Ouvrir le patient"/);
 assert.match(read("apps/web/components/wards-maternity/WardResult.tsx"),/<ResultPreview /);
});

test("the ward handover shows the bed and its alerts, and prints on the hospital's paper",()=>{
 const s=read("apps/web/components/wards-maternity/WardScreens.tsx"),page=s.slice(s.indexOf("function HandoverDetail"),s.indexOf("type WardPatient"));
 assert.doesNotMatch(page,/window\.print/);assert.match(page,/<DualPreview /);assert.doesNotMatch(page,/cells:\["—"/);
 // Beds come from the boards; the reason of every stay is not read here.
 assert.match(page,/useStayFacts\([^\n]*,true,false\)/);
});
