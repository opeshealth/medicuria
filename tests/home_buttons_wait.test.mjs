// The head buttons of a home wait until the list they speak about has answered; a list that was not read is never called empty.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/components/dashboards/"+p,import.meta.url),"utf8");
test("reception: Take next and Resume are off while the day's arrivals are read",()=>{
 const s=read("office/ReceptionDesk.tsx");
 assert.match(s,/const reading=day\.kind==="loading";/);
 assert.match(s,/data-reception-next[^>]*disabled=\{!canIdentify\} aria-busy=\{reading\|\|undefined\}/);
 assert.match(s,/data-reception-action="resume" disabled=\{reading\} aria-busy=\{reading\|\|undefined\}/);
 assert.match(s,/setSaid\(arrival&&day\.kind!=="ready"\?why:t\.nothingHalf\)/,"a day that was not read is not 'nothing half done'");
});
test("doctor: Resume waits with Consult next patient while the queue is read",()=>{
 assert.match(read("doctor/DoctorDashboard.tsx"),/queuePhase==="loading"\?<button [^>]*data-doctor-resume disabled aria-busy="true"/);
});
test("nurse: a triage queue that was not read is not 'no triage in progress'",()=>{
 const s=read("nurse/NurseDashboard.tsx");
 assert.match(s,/noTriage\(h\.resumeNone\)/);assert.match(s,/triageRead&&hasRows\(triageRead\)\?none:h\.notYet/);
});
