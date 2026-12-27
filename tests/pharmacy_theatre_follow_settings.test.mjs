// The pharmacy and theatre pages follow the hospital's settings: what a rule says is what the page asks and writes.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {nextListStart} from "../apps/web/lib/surgery-and-theatre/list-start.ts";
import {DISPENSING_KEYS,pharmacySettingBody} from "../apps/web/lib/pharmacy/settings.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const drawn=read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx");

test("a planned operation is offered the next list start of the hospital, today or tomorrow",()=>{
 assert.equal(nextListStart("2026-12-28T06:10",450),"2026-12-28T07:30");
 assert.equal(nextListStart("2026-12-28T07:30",450),"2026-12-29T07:30");
 assert.equal(nextListStart("2026-12-31T22:00",0),"2027-01-01T00:00");
 for(const wrong of [NaN,-1,1440,7.5])assert.equal(nextListStart("2026-12-28T06:10",wrong),"");
 assert.equal(nextListStart("",450),"");
});
test("the room and time form reads the list start, and an emergency gets no proposed time",()=>{
 assert.match(read("apps/web/components/surgery-and-theatre/ListStartInput.tsx"),/useM14Setting<number>\("theatre_list_start_minutes"\)/);
 assert.match(read("apps/web/components/surgery-and-theatre/M14Workbench.tsx"),/<ListStartInput name="start"[^\n]*offered=\{caseRow\.priority!=="EMERGENCY"/);
});
test("a new instrument set follows the hospital's largest number of pieces",()=>{
 const page=read("apps/web/components/surgery-and-theatre/TheatreCssd.tsx");
 assert.match(page,/useM14Setting<number>\("cssd_set_max_pieces"\)/);assert.match(page,/n<=maxPieces/);assert.doesNotMatch(page,/n<=500/);
});
test("every pharmacy rule the service saves has its words on the pharmacy settings page, and none that it refuses is offered",()=>{
 const words=drawn.slice(drawn.indexOf("const DISPENSING_WORDS"),drawn.indexOf("/** The DISPENSING rules that hold one of a few choices"));
 for(const key of DISPENSING_KEYS)assert.ok(words.includes(key+":["),key);
 assert.match(drawn,/Object\.entries\(DISPENSING_WORDS\)\.filter\(\(\[v\]\)=>v!=="ALLERGY_HOLD"\)/);
 for(const codes of ["NEW_MEDICINE,CONTROLLED","NEW_MEDICINE","CONTROLLED","NONE"]){
  assert.ok(drawn.includes('["'+codes+'",'),codes);
  assert.deepEqual(pharmacySettingBody("DISPENSING",{key:"COUNSELLING_REQUIRED_FOR",codes}),{codes:codes.split(",")});
 }
});
test("who approves a change of medicine is said from the hospital's rule",()=>{
 assert.match(drawn,/codesOf\(useRead<Row\[\]>\("config\/DISPENSING"\),"SUBSTITUTION_SECOND_PERSON"\)/);
 assert.match(drawn,/say\(\.\.\.changeWords\(changeRule\[0\]\)\)/);
 assert.doesNotMatch(read("apps/web/components/pharmacy/PharmacyStockPages.tsx"),/A substitute needs a second person/);
 assert.doesNotMatch(read("apps/web/components/pharmacy/PharmacyWorkbench.tsx"),/Approve substitution \(different person\)/);
});
test("the first booking form offers the list start once a room is chosen, and stays free of it otherwise",()=>{
 const bench=read("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 assert.match(bench,/<ListStartInput name="start" label=\{t\.start\} lang=\{locale\} required=\{false\} offered=\{!!roomChosen&&/);
});
test("whether another person releases a steriliser load is a setting; two people as shipped, and a failed load is never released",()=>{
 const s=JSON.parse(read("registers/facility-settings.d/theatre-cssd.json")).find(x=>x.key==="cssd_release_needs_second_person");
 assert.equal(s.default,1);assert.match(s.helpEn,/A load with a failed indicator is never released/);
 assert.match(read("apps/web/components/surgery-and-theatre/M14ConfigPanel.tsx"),/key:"cssd_release_needs_second_person"/);
 const sql=read("services/operations-core/db/migration/V1673__m14_steriliser_release_by_one_person_is_a_setting.sql");
 assert.match(sql,/hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M14','cssd_release_needs_second_person',1\)=0/);
 assert.match(sql,/decided_by<>started_by OR single_person_allowed/);
});
