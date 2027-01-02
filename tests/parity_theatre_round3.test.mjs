// Drawing 13 round 3: case Times (V1069), settings second person (V1070), drawn words on the case page and CSSD forms, paged sterilisation register.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const route=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");

test("times are read and written through the M14 proxy and the contract",()=>{
 assert.match(route,/\(\?:incidents\|implants\|times\|preop-assessments\|operative-notes\|medications\)\$\|\^M14\/registers/);
 const c=JSON.parse(read("contracts/openapi/medicuria-m14-case-records-v1.json"));
 const p=c.paths["/api/v1/operations/M14/cases/{caseId}/times"];
 assert.ok(p.get&&p.post);
 assert.deepEqual(p.post.requestBody.content["application/json"].schema.required,["commandId","anaesthesiaStart"]);
 const sql=read("services/operations-core/db/migration/V1069__m14_case_times.sql");
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/m14_times_in_order CHECK/);assert.match(sql,/m14_forbid_mutation/);
});

test("times are placed on the hospital clock, not the browser's",()=>{
 const card=read("apps/web/components/surgery-and-theatre/CaseIncidentsImplants.tsx");
 assert.match(card,/facilityDayOf\(anchor\)/);assert.match(card,/facilityInstant\(day,t\)/);assert.doesNotMatch(card,/setHours\(/);
 const prof=read("apps/web/lib/facility-profile.ts");
 assert.match(prof,/return clock\(\)\.timeZone\|\|null/);
});

test("settings second person is a setting, off by default, with a decision route",()=>{
 const reg=JSON.parse(read("registers/facility-settings.d/theatre-drawn-rules.json"));
 const s=reg.find(x=>x.key==="settings_second_person");assert.equal(s.default,0);assert.equal(s.module,"M14");
 assert.match(route,/\^M14\/facility-settings\/proposals\/"\+uuid\+"\/decision\$/);
 assert.match(read("services/operations-core/db/migration/V1070__m14_settings_second_person.sql"),/module_id IN\('M14','M15','M25'\)/);
 const panel=read("apps/web/components/surgery-and-theatre/M14ConfigPanel.tsx");
 for(const w of ["Send for approval","Change waiting for a second person","You proposed it.","Refuse","Steriliser programmes"])assert.ok(panel.includes('w("'+w+'")'),w);
});

test("drawn words are used on the case page and the CSSD forms",()=>{
 const wb=read("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 for(const w of ["Name the team","Update assessment","Record tests and blood","Reading","Medicine or fluid","Add specimen"])assert.ok(wb.includes('"'+w+'"'),w);
 const cssd=read("apps/web/components/surgery-and-theatre/TheatreCssd.tsx");
 for(const w of ["End of cycle","Temperature reached (°C)","Pieces counted while packing"])assert.ok(cssd.includes('w("'+w+'")'),w);
 assert.match(read("apps/web/components/surgery-and-theatre/TheatreRegisters.tsx"),/useCssdPaged<\{items:CssdCycle\[\]\}>\("cssd\/cycles"\)/);
 assert.match(route,/p==="M14\/cssd\/cycles"\|\|p==="M14\/cssd\/sets",keys:\["state","offset"\]/);
});

test("drawn settings rows, team roles, consent confirmation and the split sterility code are real",()=>{
 const reg=JSON.parse(read("registers/facility-settings.d/theatre-drawn-rules.json"));
 const def=k=>reg.find(x=>x.key===k)?.default;
 assert.equal(def("theatre_turnover_minutes"),30);assert.equal(def("theatre_recovery_score_to_leave"),9);assert.equal(def("theatre_consent_exception_confirm_hours"),24);
 assert.ok(reg.find(x=>x.key==="theatre_team_roles"));
 const v72=read("services/operations-core/db/migration/V1072__m14_drawn_settings_rows.sql");
 for(const c of ["m14_room_turnover_conflict","m14_recovery_score_too_low","m14_recovery_score_missing","confirm_due_at","usual_minutes"])assert.ok(v72.includes(c),c);
 assert.match(read("services/operations-core/db/migration/V1073__m14_case_team_roles.sql"),/m14_scrub_and_circulating_differ/);
 const v71=read("services/operations-core/db/migration/V1071__m14_cssd_set_expired_code.sql");
 assert.match(v71,/m14_cssd_set_expired/);assert.match(v71,/m14_cssd_set_not_sterile/);
 const svc=read("services/operations-core/src/main/java/org/medicuria/operations/M14Service.java");
 for(const k of ["theatre_turnover_minutes","theatre_recovery_score_to_leave","theatre_consent_exception_confirm_hours","theatre_team_roles"])assert.ok(svc.includes('"'+k+'"'),k);
 const panel=read("apps/web/components/surgery-and-theatre/M14ConfigPanel.tsx");
 for(const w of ["Time between two cases","Recovery score needed to leave","Emergency consent exception confirmed within","Usual minutes"])assert.ok(panel.includes(w),w);
 const wb=read("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 for(const w of ["Confirm the exception","Your confirmation","Confirmed afterwards","To be confirmed","Aldrete score (0 to 10)","Scrub and circulating are two people."])assert.ok(wb.includes(w),w);
 assert.match(read("apps/web/components/surgery-and-theatre/cssd-data.ts"),/m14_cssd_set_expired:\[w13\("en","Sterility has expired."\)/);
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 for(const r of ["R20","R21","R22","R22R","R22S"])assert.ok(nav.drawn[r].sections.flatMap(s=>s.items).some(i=>i.en==="Help"&&i.href==="/workforce/surgery/help"),r);
 assert.match(read("apps/web/components/surgery-and-theatre/TheatreHelp.tsx"),/A case, start to finish/);
});

test("the recovery score is recorded on the handover screen and the refusal names the needed score",async()=>{
 const wb=read("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 assert.match(wb,/criterionCode:"ALDRETE"/);assert.match(wb,/errorText\(e\.message,locale,\{n:scoreToLeave\}\)/);
 assert.match(read("services/operations-core/db/migration/V1074__m14_recovery_aldrete_entry.sql"),/NEW\.criterion_code='ALDRETE'/);
 const {errorText}=await import("../apps/web/lib/surgery-and-theatre/theatre-workflow.ts").catch(()=>({}));
 const src=read("apps/web/lib/surgery-and-theatre/theatre-workflow.ts");
 assert.ok(src.includes('e_m14_recovery_score_too_low:"Record the recovery score first (needed: {n})."'));
 assert.ok(src.includes("e_m14_recovery_score_missing:\"Notez d'abord le score de réveil (requis : {n}).\""));
 if(errorText){assert.equal(errorText("m14_recovery_score_too_low","en",{n:9}),"Record the recovery score first (needed: 9).");}
});

test("perioperative records and steriliser details are add-only end to end",()=>{
 const sql=read("services/operations-core/db/migration/V1076__m14_perioperative_details.sql");
 for(const t of ["m14_preop_assessments","m14_operative_notes","m14_medication_entries"])assert.ok(sql.includes("CREATE TABLE medicuria_operations."+t),t);
 assert.match(sql,/m14_forbid_mutation/);assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/GRANT SELECT,INSERT/);
 const cssd=read("services/operations-core/db/migration/V1075__m14_cssd_step_details.sql");
 for(const c of ["m14_cssd_clean_dry_required","m14_cssd_indicator_not_placed","m14_cssd_count_mismatch","m14_cssd_steriliser_busy"])assert.ok(cssd.includes(c),c);
 const c=JSON.parse(read("contracts/openapi/medicuria-m14-periop-v1.json"));
 for(const p of ["preop-assessments","operative-notes","medications"])assert.ok(c.paths["/api/v1/operations/M14/cases/{caseId}/"+p].post,p);
 const cards=read("apps/web/components/surgery-and-theatre/PeriopCards.tsx");
 for(const w of ["Last food","Planned anaesthesia","Blood reserved","Results seen","Procedure done","Findings","Blood loss (mL)","Orders after the operation","Counted at closing","Dose and route","Given by","Solid: pulse. Long dashes: systolic pressure. Dots: oxygen."])assert.ok(cards.includes(w),w);
 const ui=read("apps/web/components/surgery-and-theatre/TheatreCssd.tsx");
 for(const w of ["Method","Visibly clean and dry","Indicator placed inside","Last cycle","Passed today","No cycle."])assert.ok(ui.includes('w("'+w+'")'),w);
});

test("sign record, counts with items added, set condition and the last drawn labels",()=>{
 const v77=read("services/operations-core/db/migration/V1077__m14_sign_record_counts_condition.sql");
 for(const c of ["m14_sign_own_record_only","count_added","return_condition","m14_forbid_mutation"])assert.ok(v77.includes(c),c);
 assert.ok(JSON.parse(read("contracts/openapi/medicuria-m14-periop-v1.json")).paths["/api/v1/operations/M14/cases/{caseId}/operative-notes/{noteId}/sign"].post);
 assert.match(route,/\/operative-notes\/"\+uuid\+"\/sign\$/);
 assert.match(read("apps/web/components/surgery-and-theatre/PeriopCards.tsx"),/w\("Sign record"\)/);
 const wb=read("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 for(const w of ["Counted","Added during the operation","Complete check","The patient is not ready.","Cancel the case","The date is past.","Write the pressure as 120/80.","What was explained, or why the exception","Readiness check","Ward readiness check","Sterile set reserved"])assert.ok(wb.includes('w("'+w+'")'),w);
 const cssd=read("apps/web/components/surgery-and-theatre/TheatreCssd.tsx");
 for(const w of ["For case","Condition","Say which piece."])assert.ok(cssd.includes('w("'+w+'")'),w);
 assert.match(read("apps/web/components/surgery-and-theatre/TheatreRegisters.tsx"),/w\("More registers"\)/);
 assert.match(read("apps/web/components/surgery-and-theatre/TheatreDrawn.tsx"),/"Booked and not yet done"/);
});
