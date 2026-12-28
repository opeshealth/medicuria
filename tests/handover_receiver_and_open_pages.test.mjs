// A handover goes to a nurse first, a button never leads to a page the job may not open, and a nurse who plans a discharge is told the truth.
// Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {handoverReceivers,isNurseTitle} from "../apps/web/lib/nursing/handover-receivers.ts";
import {NURSE_INPATIENTS,nurseScreens} from "../apps/web/lib/app-shell/nurse-pages.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const C="apps/web/components/",nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));

test("nurses of the sender's department come first, only nursing staff are offered, the sender is not offered",()=>{
 const p=(userRef,role,department)=>({userRef,role,department,displayName:userRef??"-"});
 const all=[p("DRIVER","Driver","Transport"),p("ME","Nurse","Nursing and wards"),p("A","Infirmière","Nursing and Wards"),p("B","Nurse","Emergency"),p("C","Sage-femme","Nursing and wards"),p(null,"Nurse","Nursing and wards"),p("D","Doctor","Nursing and wards")];
 const g=handoverReceivers(all,"me"),ids=l=>l.map(e=>e.userRef);
 assert.deepEqual(ids(g.ward),["A","C"]);assert.deepEqual(ids(g.nurses),["B"]);assert.deepEqual(ids(g.others),[]); // launch test NW4: a driver or a doctor is not offered a nursing handover
 // The sender is not known: no department to compare, and still the nurses come before the rest.
 const u=handoverReceivers(all,null);assert.equal(u.ward.length,0);assert.deepEqual(ids(u.nurses),["ME","A","B","C"]);
});
test("a nursing title is known in English and French; an aide is not a nurse",()=>{
 for(const t of ["Nurse","Ward nurse","Midwife","Infirmier diplômé d’État","IDE","Sage femme","Ward manager","Maïeuticien"])assert.ok(isNurseTitle(t),t);
 for(const t of ["Doctor","Aide-soignant","Nursing assistant","Nurse aide","Guide","Cashier","",null])assert.ok(!isNurseTitle(t),String(t));
});
test("every place that hands patients over uses these groups",()=>{
 for(const f of ["NurseWriteHandover","NurseHandoverRound","NursingWorkbench"])assert.match(read(C+"nursing/"+f+".tsx"),/<ReceiverOptions entries=/,f);
 assert.match(read(C+"nursing/NursingWorkbench.tsx"),/<StaffSelect receiver id="nw-rcv"/);
});
test("the nurse's screens are the same for the page and for the buttons, and the bed board is not one of them",()=>{
 const own=nurseScreens(nav);
 for(const id of ["M04-S02","M10-S04","M40-S02","G-S11"])assert.ok(own.has(id),id);
 for(const id of ["M04-S04","M17-S02","M17-P01-S02","M17-P01-S03"])assert.ok(!own.has(id),id);
 assert.match(read("apps/web/app/workforce/clinical/[screenId]/page.tsx"),/if\(!nurseScreens\(roleNav\)\.has\(screenId\)\)redirect\("\/workforce\?refused=1"\)/);
 assert.match(read(C+"app-shell/AppShell.tsx"),/OnlyScreens\.Provider value=\{state\.signedIn&&designed==="R06"\?NURSE_SCREENS:null\}/);
 assert.ok(JSON.stringify(nav.drawn.R06).includes(NURSE_INPATIENTS),"her inpatients page is in her menu");
});
test("ward pages a nurse opens do not send her to the bed board",()=>{
 assert.doesNotMatch(read(C+"wards-maternity/MaternityDrawn.tsx"),/M04-S04"\)/);
 assert.doesNotMatch(read(C+"beds/HandedInpatientRecord.tsx"),/M04-S04"\)/);
 const record=read(C+"wards-maternity/InpatientRecord.tsx"),nurses=record.slice(record.indexOf('data-ward-view="record"'));
 assert.match(nurses,/here=\{name\} href=\{beds\.href\}/);
 for(const v of ["noEnrolment","noVisitScreen","noBirthScreen"])assert.ok(read(C+"wards-maternity/MaternityDrawn.tsx").includes("!"+v+"&&<Link"),v);
});
test("the ward manager writes the incident on the page itself",()=>{
 const page=read(C+"nursing/NursingWorkbench.tsx");
 assert.match(page,/reportsHere=!drawnOnly&&menu\.length>0&&!menu\.includes\(screenPath\("M40-S02"\)\)/);assert.match(page,/reportsHere\?<ReportIncident /);
});
test("a nurse who plans a discharge is not told that the patient left the bed",()=>{
 const record=read(C+"wards-maternity/InpatientRecord.tsx"),form=record.slice(record.indexOf("const notDoctor="),record.indexOf('if(k==="ama")'));
 assert.equal(form.split("if(!r.ok)return r.status===403||r.status===404?notDoctor:unsaved(r);").length,3,"both commands");
});
