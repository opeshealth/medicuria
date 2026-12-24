/**
 * After an emergency arrival is saved: the next step opens that case, the form clears for another patient, and errors are shown at their
 * field in both languages.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const ui=readFileSync("apps/web/components/triage/EmergencyIntakeWorkbench.tsx","utf8");
const css=readFileSync("apps/web/components/triage/EmergencyIntakeWorkbench.module.css","utf8");
const block=l=>{const i=ui.indexOf("\n "+l+":{");assert.ok(i>0,l);const j=l==="en"?ui.indexOf("\n fr:{",i+5):ui.indexOf("\n} as const",i+5);return ui.slice(i,j>0?j:undefined);};
const keys=b=>new Set([...b.matchAll(/(?:^|[,{\s])([a-zA-Z0-9]+):["{]/g)].map(m=>m[1]));
test("EN and FR dictionaries carry the same keys, including the confirmation and inline-error strings",()=>{
 const en=keys(block("en")),fr=keys(block("fr"));en.delete("en");fr.delete("fr");
 assert.deepEqual([...en].sort(),[...fr].sort());
 for(const k of ["resultTitle","sumName","unknownName","sumArrival","sumAt","assess","assessHint","another","errDob","errAge","errName"])assert.ok(en.has(k),k);
 assert.ok(ui.includes('assess:"Start triage assessment"')&&ui.includes('another:"Register another arrival"'));
 assert.ok(ui.includes("assess:\"Commencer l’évaluation de triage\"")&&ui.includes("another:\"Enregistrer une autre arrivée\""));
});
test("after success the primary action opens M03-S03 with the case selected and the secondary resets for another arrival",()=>{
 assert.ok(ui.includes('screenPath("M03-S03")+"?"+caseParams(d)')&&ui.includes('new URLSearchParams({patient:d.patientId,case:d.caseId})'));
 assert.ok(ui.includes('<Link className={styles.linkPrimary} href={assessHref(done)} onClick={handoff(done.patientId)}><ClipboardCheck aria-hidden="true"/>{t.assess}</Link>'));
 assert.ok(ui.includes('<button className={act.secondary} type="button" onClick={()=>void nextPatient()}><UserPlus aria-hidden="true"/>{t.another}</button>'));
 assert.ok(!/<dd>\{done\.(patientId|caseId)\}<\/dd>/.test(ui),"raw UUIDs are not displayed");
 assert.ok(!/clipboard/.test(ui));
});
test("inline field validation is announced per field and styled at 14px+ with 48px targets",()=>{
 for(const id of ["ei-dob-err","ei-age-err","ei-name-err"])assert.ok(ui.includes(`aria-describedby={err==="${id.split("-")[1]}"?"${id}":undefined}`),id);
 assert.ok(/\.fieldError\{[^}]*font-size:var\(--type-label\)/.test(css));
 assert.ok(css.includes(".root button{min-height:var(--control-height-touch)}")&&/@media\(max-width:700px\)/.test(css));
 assert.ok(!/synthetic|demo/i.test(ui));
});
