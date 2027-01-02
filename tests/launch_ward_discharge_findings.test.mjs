// Launch test of 28 December 2026, ward discharge: NW3, NW12, NW13, NW14/SY5, NW15. Source-text checks, no browser.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const doctor=read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx");
const handoffs=read("apps/web/components/dashboards/doctor/drawn/ward-handoffs.ts");
const record=read("apps/web/components/wards-maternity/InpatientRecord.tsx");
const names=read("apps/web/components/wards-maternity/use-ward-names.ts");
const home=read("apps/web/components/wards-maternity/WardsHome.tsx");
const sign=doctor.slice(doctor.indexOf("const signDischarge="),doctor.indexOf("const bedBusyRef="));

test("NW3: the follow-up date the doctor signs reaches the plan the ward reads",()=>{
 assert.match(handoffs,/export async function sendDischargeFollowUp\(/);
 assert.match(handoffs,/"discharge-plan\/"\+/);
 assert.match(handoffs,/followUp:/);
 assert.match(sign,/sendDischargeFollowUp\(v,disFollow,encounters\)/);
 // Sent while the patient still holds the bed: before the outcome is confirmed.
 assert.ok(sign.indexOf("sendDischargeFollowUp(")<sign.indexOf("confirmStayOutcome("));
 // The ward shows a bare date in the hospital's format.
 assert.match(record,/planDay\(plan\?\.followUp\)/);
});

test("NW3: a name on the ward pages also comes from the names every member of staff may read",()=>{
 assert.match(names,/colleague\(/);
 assert.doesNotMatch(names,/people\.find\(/);
});

test("the ward's own page, the patients waiting for a bed and the patients who left are read again by themselves",()=>{
 const lists=read("apps/web/components/wards-maternity/WardLists.tsx");
 assert.match(home,/useAutoRefresh\(load,phase!=="loading"&&phase!=="denied"\)/);
 assert.match(home,/\},\[mayOutcomes,turn\]\)/);                       // vital-sign alerts and discharges to authorise
 assert.match(home,/"admission-requests"\)[\s\S]{0,200}\},\[turn\]\)/);
 // A beat without an answer keeps the patients on the page.
 assert.match(home,/setPhase\(p=>p==="ready"\?p:"unavailable"\)/);
 const waiting=lists.slice(lists.indexOf("export function WaitingForBed"),lists.indexOf("export function WardNurses"));
 assert.match(waiting,/useAutoRefresh\(/);assert.match(waiting,/\},\[turn\]\)/);
 const left=record.slice(record.indexOf("function useLeft("),record.indexOf("const OUTCOME_LABEL"));
 assert.match(left,/useAutoRefresh\(/);assert.match(left,/\},\[on,turn\]\)/);
});

test("a signed death whose stay outcome is refused is never called not saved",()=>{
 const death=record.slice(record.indexOf('if(k==="death")'),record.indexOf('if(k==="dcok")'));
 assert.match(death,/The death is signed\. How the stay ended was not recorded/);assert.match(death,/Le décès est signé\./);
});

test("NW14: signing a discharge is confirmed in the main-action tone, and the plan's moment is in the hospital's date format",()=>{
 assert.doesNotMatch(sign,/tone:"danger"/);
 assert.match(sign,/confirmAccessible\(t\.confirmDischarge,lang,\{title:t\.discharge,confirmLabel:t\.sign,tone:"primary"\}\)/);
 const dc=record.slice(record.indexOf('}else if(tab==="dc"){'),record.indexOf('}else if(tab==="fluids"){'));
 assert.doesNotMatch(dc,/hhmm\(/);
 assert.match(dc,/showTime\(od\.confirmedAt\?\?od\.proposedAt\)/);
});

test("NW13: the row buttons of Transfers and Discharges keep their words on one line",()=>{
 const css="apps/web/components/wards-maternity/ward-stay-list.module.css";
 assert.ok(existsSync(new URL("../"+css,import.meta.url)));
 const sheet=read(css);
 assert.match(sheet,/td\[data-action\][^{]*:is\(a,button\)[^{]*\{[^}]*white-space:nowrap/);
 assert.match(sheet,/flex-wrap:nowrap/);
 assert.match(record,/import stayList from "\.\/ward-stay-list\.module\.css"/);
 assert.match(record,/className=\{stayList\.list\} data-ward-view=\{kind\}/);
});

test("NW12: the tile Discharges to authorise opens the Discharges list; the older page stays",()=>{
 assert.match(home,/label:w\("Discharges to authorise"\),value:toAuthorise\?\?"—",tone:"warn",href:wardViewPath\("discharges"\)/);
 assert.match(read("apps/web/components/wards-maternity/ward-routes.ts"),/"discharges"/);
});

test("NW15: after signing, the doctor's lists are read again",()=>{
 assert.match(sign,/freshBoards\(\);\s*\r?\n?\s*setDrawerMsg\(\(end\.ok\?t\.dischargedDone/);
});
