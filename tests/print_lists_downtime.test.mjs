/** The paper sheets for a power cut: one per desk, blank lines to write on, the real time and the "entered in the system" column on each. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DOWNTIME_SHEETS,downtimeSheet} from "../apps/web/lib/print-lists/downtime.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("every desk has a sheet, with its own address and reference",()=>{
 assert.deepEqual(DOWNTIME_SHEETS.map(x=>x.id.slice(9)),["registration","triage","vital-signs","orders","results","notes","doses","cashier"]);
 assert.equal(new Set(DOWNTIME_SHEETS.map(x=>x.ref)).size,8);
 for(const x of DOWNTIME_SHEETS){assert.match(x.ref,/^[A-Z]{2,6}$/);assert.match(x.id,/^[a-z]+(-[a-z0-9]+)*$/);}
});
test("each line holds the real time first and the entry into the system last, blank and never a dash",()=>{
 for(const x of DOWNTIME_SHEETS)for(const lang of ["en","fr"]){
  const s=downtimeSheet(x,lang),i=lang==="fr"?1:0;
  assert.equal(s.blank,true);assert.equal(s.sections[0].rows.length,x.lines);
  assert.equal(s.cols[0].label[i],["Real date and time","Date et heure réelles"][i]);assert.match(s.cols.at(-1).label[i],/Entered in the system|Saisi dans le système/);
  for(const r of s.sections[0].rows){assert.equal(r.length,s.cols.length);assert.ok(r.every(c=>c==="\u00a0"));}
  assert.ok(s.cols.every(c=>c.label.every(Boolean)));
  assert.ok(s.cols.reduce((n,c)=>n+(parseFloat(c.width??"0")),0)<100,x.id);
 }
});
test("the sheets are in the list of printable lists and their lines are tall enough to write on",()=>{
 assert.match(read("apps/web/components/print-lists/registry.ts"),/GROUPS:PrintGroup\[\]=\[[^\]]*DOWNTIME[^\]]*\]/);
 assert.match(read("apps/web/components/print-lists/PrintSheet.tsx"),/sheet\.blank\?" pl-blank"/);
 assert.match(read("apps/web/components/print-lists/print-lists.css"),/\.pl-blank tbody td\{height:/);
});
test("vital signs copied from paper on the ward keep their real time and the number of the sheet",()=>{
 const t=read("apps/web/components/wards-maternity/InpatientRecord.tsx");
 // All the readings of a sheet are one command (observation.capture_vitals): the number goes with every reading, and the service keeps it.
 assert.match(t,/context:sheet\?"PAPER_SHEET "\+sheet:null\}\)\),measuredAt:at,/);
 assert.match(read("apps/web/lib/observations/vital-set.mjs"),/e\.context\?\{context:e\.context\}:\{\}/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/longitudinal/ObservationActions.java"),/if\(!reading\.context\(\)\.isEmpty\(\)\)o\.context=text\(reading\.context\(\),256\);/);
 assert.match(t,/Date\.parse\(at\)>Date\.now\(\)\+60_000/);
});
