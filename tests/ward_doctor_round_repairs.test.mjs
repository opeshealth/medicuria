// The ward's warning score, the checks of today in the nurse's handover, and the imaging a doctor still waits for in the doctor's handover.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {parseAwaitedImaging,withAwaitedImaging} from "../apps/web/lib/dashboards/awaited-imaging.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8").replaceAll("\r\n","\n");
const ID="11111111-1111-4111-8111-11111111111",row=(n,more)=>({requestId:ID+n,encounterId:ID+"9",procedureDisplay:"Chest X-ray",lifecycleState:"SCHEDULED",requestedByMe:true,...more});

test("only the doctor's own imaging that has no verified report yet is awaited",()=>{
 const got=parseAwaitedImaging({items:[row(1),row(2,{requestedByMe:false}),row(3,{lifecycleState:"VERIFIED"}),row(4,{cancelledAt:"2026-12-24T08:00:00Z"}),
  {request_id:ID+"5",encounter_id:ID+"9",procedure_display:"Head CT",lifecycle_state:"REPORTED",requested_by_me:true}]});
 assert.deepEqual(got,[{encounterId:ID+"9",study:"Chest X-ray"},{encounterId:ID+"9",study:"Head CT"}]);
 assert.equal(parseAwaitedImaging({error:"x"}),null,"an unread list is never an empty one");
});
test("awaited imaging is added to what the doctor wrote, once, and never cut in silence",()=>{
 assert.equal(withAwaitedImaging("",["Chest X-ray","Head CT"],500),"Chest X-ray, Head CT");
 assert.equal(withAwaitedImaging("Blood culture",["Chest X-ray"],500),"Blood culture; Chest X-ray");
 assert.equal(withAwaitedImaging("Blood culture; chest x-ray",["Chest X-ray"],500),"Blood culture; chest x-ray");
 assert.equal(withAwaitedImaging("",[],500),"");
 assert.equal(withAwaitedImaging("",["A".repeat(8),"B".repeat(8),"C".repeat(8)],15),"AAAAAAAA, +2");
 const full="x".repeat(15);assert.equal(withAwaitedImaging(full,["A"],15),null,"no room: the page has to say it");
});
test("the doctor's handover fills in the awaited imaging and says when the list could not be read",()=>{
 const src=read("apps/web/components/dashboards/doctor/drawn/DoctorHandover.tsx");
 assert.match(src,/worklists\/requests",parseAwaitedImaging/);
 assert.doesNotMatch(src,/Imaging is not offered|L’imagerie n’est pas proposée/);
 assert.equal(src.split("imagingUnread:").length,3,"English and French");
});
test("a nurse's saved vital signs also record the ward round with the warning score, and a failure is said",()=>{
 const form=read("apps/web/components/nursing/NurseVitalsRecord.tsx"),round=read("apps/web/components/nursing/WardRound.tsx");
 for(const src of [form,round]){assert.match(src,/recordVitalRound\(/);assert.match(src,/ROUND_NOT_NOTED/);}
 assert.match(form,/if\(!saved\.noted\)flash\+=/,"the sentence survives the closing of the form");
 assert.match(read("apps/web/components/nursing/NurseHandoverRound.tsx"),/checksMadeToday\(/);
});
