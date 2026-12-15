// Nurse Medication round as drawn (3-nurse.html, <DOSE>). Screen only: the bedside witness PIN backend is not built yet.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {MED_ROUND_TEXT} from "../apps/web/components/nursing/nurse-medication-round-i18n.ts";
const read=p=>readFileSync(p,"utf8");
const SRC=read("apps/web/components/nursing/NurseMedicationRound.tsx");
const CSS=read("apps/web/components/nursing/nurse-medication-round.module.css");
const I18N=read("apps/web/components/nursing/nurse-medication-round-i18n.ts");
const PAGE=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");

test("screen: drawn round in English and French; the witness PIN is not connected and never sent",()=>{
 assert.match(SRC,/id="mr-wpin" ref=\{pinRef\} type="password"[^>]*autoComplete="off"/);
 assert.doesNotMatch(SRC,/useState[^;]*[Pp]in/,"no PIN in React state");
 assert.doesNotMatch(SRC,/localStorage|sessionStorage|indexedDB|offline-queue|enqueue/);
 assert.doesNotMatch(SRC,/witnessBedside|pinRef\.current\?\.value/,"the PIN is never read or sent (no backend yet)");
 assert.match(SRC,/clearPin\(\);\r?\n  toast\(t\("pinNot"\)\);\r?\n  return null;/,"no attestation from the witness's own list: nothing is recorded");
 assert.match(SRC,/"checkWitness\/"\+c\.checkId/,"Give uses only the existing real witness path");
 assert.ok(MED_ROUND_TEXT.en.notConnected==="Not connected to the hospital system yet: nothing was saved.");
 assert.ok(MED_ROUND_TEXT.fr.notConnected==="Pas encore relié au système de l'hôpital : rien n'a été enregistré.");
 assert.doesNotMatch(SRC,/ disabled[ >]| disabled:true/,"every drawn control is on");
 assert.match(SRC,/const key=JSON\.stringify\(\[verb,subject,body,opts\?\.ifMatch\]\)/);
 assert.match(SRC,/<CriticalAlert /,"a block shows in the one critical alert");
 assert.match(SRC,/"check",d\.doseId/,"the pre-administration check runs before administer");
 assert.ok(SRC.indexOf('send<{checkId:string')<SRC.indexOf('send("administer"'));
 const en=MED_ROUND_TEXT.en,fr=MED_ROUND_TEXT.fr;
 assert.deepEqual(Object.keys(en).sort(),Object.keys(fr).sort());
 for(const k of Object.keys(en))assert.ok(fr[k]&&fr[k]!==""&&en[k]!=="",k);
 const drawn=["Medication round","Start with the most urgent","Search this list","Ward and bed","Give dose","Print controlled register","Doses today","Doses by time due","Give medicines","Next patient","Allergies not asked yet","Ask the patient or carer, then record","Name and date of birth match","Scan wristband","Identity confirmed","Amount given","Time given","Batch number (scan or type)","Expiry (month/year)","Controlled medicine: a second staff member watches and signs","Witness staff ID","Witness PIN, typed by the witness","Amount thrown away","Comment or reason for a different amount","Not given","Record as given","Why is it not being given now?","Try again later (stays due)","Not given (doctor is told)","Try again at (if later)","Tell the doctor and hold","Effect after 30 minutes","Save check","Add a correction note","Correction or note (the record itself is never changed)","Add note"];
 const values=new Set(Object.values(en));for(const w of drawn)assert.ok(values.has(w),w);
 assert.doesNotMatch(SRC+I18N,/\b(mg|mcg|ml|paracetamol|insulin|morphine|oral|intravenous)\b/i,"no clinical vocabulary");
 assert.ok(PAGE.includes('if(nurse&&screen.module==="M09")return <NurseMedicationRound/>;'));
 assert.doesNotMatch(CSS.replace(/\/\*[\s\S]*?\*\//g,""),/#[0-9A-Fa-f]{3,6}\b/,"colours only through tokens");
 assert.doesNotMatch(CSS,/box-shadow|gradient/);
});
