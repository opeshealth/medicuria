/** Repairs of the walk through wards, theatre, reception, laboratory and gate: what a page says and opens, read from its source. */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const web=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");

test("the theatre schedule asks for the case of the link once more after the first drawing",()=>{
 const s=web("surgery-and-theatre/M14Workbench.tsx");
 assert.match(s,/useEffect\(\(\)=>\{const asked=askedCase\(\);if\(asked&&asked!==selectedRef\.current\)setSelected\(asked\);\},\[\]\)/);
});
test("a ward record that could not be read never says that nothing is recorded",()=>{
 const s=web("wards-maternity/InpatientRecord.tsx");
 assert.match(s,/:unread\?tr\(l,\["Could not be read, so nothing is shown here\.","Lecture impossible : rien n’est affiché ici\."\]\):tr\(l,c\.empty\)/);
 assert.match(s,/stay==="none"\|\|notes==="unavailable":T\.key==="history"&&\(stay==="none"\|\|sd==="unavailable"\)/);
 assert.match(s,/fluids are counted for a patient who holds a bed/);
 assert.match(s,/historyWords\(l,h\.detail\)/);
});
test("the drawn dialogs stand above the bar at the top",()=>{
 for(const f of ["dashboards/dw/dw.tsx","drawn-work/DrawnKit.tsx","hr/pay/kit.tsx","programmes/drawn/FormDrawer.tsx","support-clinics/register/FormDialog.tsx"])
  assert.match(web(f),/id="veil" style=\{\{display:"block",zIndex:"var\(--layer-modal\)"/,f);
});
test("a label has its words in the On screen view too",()=>{
 const s=web("print/print-engine.ts");
 assert.equal(s.match(/root\.append\(readView\(d,job\)\);/g).length,2);
});
test("a refusal of the identity service is not called an outage, and duplicates are asked only by who may review them",()=>{
 assert.match(web("registry/PatientAttributes.tsx"),/failed&&denied\.current\?<p[^>]*role="status">\{t\.unavailable\}/);
 const s=web("registry/PatientIdentityPanel.tsx");
 assert.match(s,/useMayRead\("duplicates"\)/);
 assert.match(s,/screen==="M01-S03"&&DUPLICATE_CANDIDATE_ROUTE_CONNECTED&&mayDuplicates&&/);
});
test("Open on a referral form opens that referral",()=>{
 assert.match(web("dashboards/doctor/pages/ReferralsPage.tsx"),/FORM_HREF\+"\?record="\+encodeURIComponent\(r\.id\)/);
});
test("a ward chart that could not be read prints no empty table",()=>{
 const s=web("wards-maternity/InpatientRecord.tsx");
 assert.equal(s.match(/table:r\.connected\?/g).length,3);
});
