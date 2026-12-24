// Owner order 14 Dec 2026: every drawn nurse control is on (the medication round is owned elsewhere). A control with no hospital
// service behind it runs on screen and says, in English and French, that nothing was saved.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const FILES=["apps/web/components/dashboards/nurse/NurseDashboard.tsx","apps/web/components/dashboards/nurse/NurseMorePages.tsx",
 "apps/web/components/nursing/NurseDoctorOrders.tsx","apps/web/components/nursing/NurseHandoverRound.tsx","apps/web/components/nursing/NurseIdentityProfile.tsx",
 "apps/web/components/nursing/NursePage.tsx","apps/web/components/nursing/NurseSamples.tsx","apps/web/components/nursing/NurseStockRequests.tsx",
 "apps/web/components/nursing/NurseTriage.tsx","apps/web/components/nursing/NurseTriageAgain.tsx","apps/web/components/nursing/WardRound.tsx"];

test("the not-connected sentence is said in English and French",()=>{
 const s=read("apps/web/components/nursing/NurseNotConnected.tsx");
 assert.ok(s.includes("Not connected to the hospital system yet: nothing was saved."));
 assert.ok(s.includes("Pas encore relié au système de l'hôpital : rien n'a été enregistré."));
 assert.match(s,/role="status" aria-live="polite"/);
});

test("no drawn nurse control is switched off for want of a service",()=>{
 for(const f of FILES){
  const s=read(f);
  assert.doesNotMatch(s,/ disabled aria-(describedby|label)=/,f+": a bare disabled control is left");
  assert.doesNotMatch(s,/<select[^>]*id="n[at]-to"[^>]*disabled/,f+": Send to is off");
 }
 const st=read("apps/web/components/nursing/NurseStockRequests.tsx");
 assert.doesNotMatch(st,/disabled=\{!real\}/,"stock status tabs are on");
 const dr=read("apps/web/components/nursing/NurseDoctorOrders.tsx");
 assert.match(dr,/onChip=\{setChip\}/,"Repeats hourly is pressable");
 // Since V1165 "Cannot do" on a medicine is told to the doctor; the form closes only when the server has the report, and the answer is always said.
 assert.match(dr,/why\.row\.kind==="med"\)\{[\s\S]{0,400}?await tellTheDoctor\(cmds\.id\("cannot-med",inputs\)/,"Cannot do on a medicine tells the doctor");
 assert.match(dr,/if\(sent==="delivered"\|\|sent==="kept"\)\{cmds\.done\("cannot-med",inputs\);setWhy\(null\);/,"the form stays open when the report was not taken");
 assert.match(dr,/setToast\(DOCTOR_REPORT_TEXT\[L\]\[sent\]/,"the person reads what became of the report");
 const sm=read("apps/web/components/nursing/NurseSamples.tsx");
 assert.match(sm,/id="ns-sc"[^>]*value=\{f\.com\}/,"the collection comment can be typed");
});
