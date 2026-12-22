/** The reminder where triage readings are signed, the hospital's own critical limits behind it, and the open alerts beyond the first fifty. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {LIMIT_REMINDER_TEXT,outsideLimits} from "../apps/web/lib/triage/limit-reminder.mjs";
import {readOpenAlerts} from "../apps/web/lib/nursing/patient-alerts.mjs";
const src=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const limits=[{code:"HEART_RATE",unit:"/min",lower:"40",upper:"130"},{code:"SPO2_ROOM_AIR",unit:"%",lower:"90",upper:null}];
const codes=rows=>outsideLimits(limits,rows).map(r=>r.code);

test("only a value beyond a limit the hospital entered is named",()=>{
 assert.deepEqual(codes([{code:"HEART_RATE",unit:"/min",value:"131"}]),["HEART_RATE"]);
 assert.deepEqual(codes([{code:"HEART_RATE",unit:"/min",value:"130"},{code:"HEART_RATE",unit:"/min",value:"40"}]),[]);
 assert.deepEqual(codes([{code:"SPO2_ROOM_AIR",unit:"%",value:"89,5"}]),["SPO2_ROOM_AIR"]);
 // No limit for the code or the unit, nothing typed, or a number still being typed: not judged.
 assert.deepEqual(codes([{code:"BODY_TEMPERATURE",unit:"°C",value:"42"},{code:"HEART_RATE",unit:"/s",value:"200"},{code:"HEART_RATE",unit:"/min",value:""},{code:"HEART_RATE",unit:"/min",value:"1"}]),[]);
 assert.deepEqual(outsideLimits([],[{code:"HEART_RATE",unit:"/min",value:"200"}]),[]);
});

test("the reminder is on every triage signing card, in both languages, and holds no limit of its own",()=>{
 for(const f of ["components/nursing/NurseTriage.tsx","components/nursing/NurseTriageAgain.tsx","components/triage/TriageAssessmentWorkspace.tsx"])assert.match(src(f),/<EscalationReminder /,f);
 for(const k of Object.keys(LIMIT_REMINDER_TEXT.en))assert.ok(LIMIT_REMINDER_TEXT.fr[k],k);
 for(const k of ["none","inside","unread","act"]){assert.match(LIMIT_REMINDER_TEXT.en[k],/press Escalate now or call the doctor/i);assert.match(LIMIT_REMINDER_TEXT.fr[k],/Escalader maintenant ou appelez le médecin/);}
 assert.doesNotMatch(src("lib/triage/limit-reminder.mjs").replace(/\/\*\*[\s\S]*?\*\//g,""),/(lower|upper):\s*["\d]/);
});

test("open alerts are read to the end, and a page that fails is never an empty list",async()=>{
 const pages={"":{items:[{alertId:"a"}],nextCursor:"c1"},c1:{items:[{alertId:"b"}],nextCursor:null}};
 const at=u=>new URL(u,"https://x").searchParams.get("afterId")??"";
 const ok=async u=>new Response(JSON.stringify(pages[at(u)]));
 assert.deepEqual((await readOpenAlerts(ok)).map(a=>a.alertId),["a","b"]);
 assert.equal(await readOpenAlerts(async u=>at(u)?new Response("",{status:503}):ok(u)),null);
 assert.equal(await readOpenAlerts(async()=>new Response(JSON.stringify({items:[],nextCursor:"same"}))),null);
 for(const f of ["components/nursing/NurseTellDoctor.tsx","components/wards-maternity/InpatientRecord.tsx"]){assert.match(src(f),/readOpenAlerts\(\)/,f);assert.doesNotMatch(src(f),/alerts\?limit=50/,f);}
});

test("names and lists that could not be read are said",()=>{
 assert.match(src("components/encounters/PatientContext.tsx"),/Name could not be read/);
 assert.match(src("components/encounters/PatientContext.tsx"),/Le nom n’a pas pu être lu/);
 assert.match(src("components/nursing/NurseTriage.tsx"),/data-nurse-triage-lists-unread/);
 for(const f of ["components/pharmacy/drawn/PharmacyDrawnPages.tsx","components/pharmacy/PharmacyStockPages.tsx"])assert.match(src(f),/medicine names could not be read/i,f);
});

test("the short list of diagnoses holds WHO ICD-10 codes",()=>{
 const list=src("components/consultation/ConsultationDrawers.tsx").match(/const ICD10_PRESETS=\[([\s\S]*?)\n\];/)[1];
 const found=[...list.matchAll(/code:"([^"]+)"/g)].map(m=>m[1]);
 assert.ok(found.length>5);for(const c of found)assert.match(c,/^[A-Z]\d\d(\.\d)?$/);
});
