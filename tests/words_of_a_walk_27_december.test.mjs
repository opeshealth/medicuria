// 27 December 2026, faults of a walk of the demo as staff: words that were not true while a page was still reading, or not true at all.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const at=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),read=p=>at("apps/web/"+p);

test("the note says that it is being read until it is there, before any word about saving",()=>{
 const page=read("components/consultation/ConsultationOnePage.tsx");
 assert.match(page,/s\.phase==="loading"\?t\.readingNote:s\.phase==="saving"/);
 assert.match(page,/readingNote:"Reading the note…"/);assert.match(page,/readingNote:"Lecture de la note…"/);
});
test("a signed document never says that its visit did not start, and a note in parts is not said to be empty",()=>{
 const page=read("components/clinical-documents/ClinicalDocuments.tsx");
 assert.match(page,/d\.visitAt===null&&!SIGNED_STATES\.has\(d\.status\)\?t\.notStarted:"—"/);
 assert.equal(page.match(/fact\(t\.visit,visitWords\(d\)\)/g).length,3);
 // Opened from "my documents" the row brings no visit: its date is read with the note.
 assert.match(page,/doc\.visitAt===undefined\?bff<\{items:EncounterRow\[\]\}>\("beds","GET","encounter-worklist-chart\/"\+owner\)/);
 assert.match(page,/note\.body\.trim\(\)\|\|!Object\.values\(note\.sections\)\.some\(v=>v\.trim\(\)\)/);
});
test("the public page says who gets an answer, never names a patient, and has the styles of its frame",()=>{
 const page=read("app/verify/page.tsx"),panel=read("components/billing-and-cashier/VerifyPanel.tsx");
 // A page made on the server sees no names of a "use client" module: the class was empty and the page had no margins.
 assert.match(page,/import styles from "[^"]*billing\.module\.css"/);assert.doesNotMatch(page,/^import \{styles\}/m);
 assert.match(read("components/billing-and-cashier/billing.module.css"),/\.publicVerifyShell\{[^}]*padding:/);
 assert.match(panel,/publicMode && <p className=\{styles\.hint\}>\{tx\.staffOnly\}/);assert.equal(panel.match(/ staffOnly: "/g).length,2);
 assert.doesNotMatch(panel.slice(panel.indexOf("  return (\n".replace("\n",panel.includes("\r\n")?"\r\n":"\n"))),/result\.patient(Name|Ref)/);
 // The billing check stays closed to people without a sign-in.
 const security=at("services/operations-core/src/main/java/org/medicuria/operations/OperationsSecurity.java");
 assert.doesNotMatch(security,/M19\/billing\/verify[^\n]*permitAll/);
});
test("a referral is an Orientation in French, also in the reminder",()=>{
 const relay=at("services/referrals-core/src/main/java/org/medicuria/referrals/RegisterReminderRelay.java");
 assert.match(relay,/Referral waiting for an answer \/ Orientation en attente de r\\u00e9ponse/);
});
