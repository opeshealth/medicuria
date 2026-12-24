/**
 * Notes signed today and the consultation summary: a row or question of another shape is refused.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {validSignedTodayPage,readNotesSignedToday} from "./staff-worklists.mjs";
const id="3f1c2a4b-5d6e-4f70-8a91-b2c3d4e5f607";
const row={patientId:id,encounterId:id,noteId:id,kind:"SIGNED",since:"2026-12-19T08:00:00Z",signedAt:"2026-12-19T09:00:00Z"};
test("accepts a signed-today page",()=>assert.equal(validSignedTodayPage({items:[row],page:0,size:25,total:1}),true));
test("refuses a row without signedAt or with another kind",()=>{
 const {signedAt,...noTime}=row;
 assert.equal(validSignedTodayPage({items:[noTime],page:0,size:25,total:1}),false);
 assert.equal(validSignedTodayPage({items:[{...row,kind:"SIGN"}],page:0,size:25,total:1}),false);
 assert.equal(validSignedTodayPage({items:[{...row,extra:1}],page:0,size:25,total:1}),false);
});
test("refuses any browser query other than page and size",async()=>{
 const r=await readNotesSignedToday(new Request("https://x.test/api/clinical/notes/signed-today?scope=all"));
 assert.equal(r.status,400);
});
import {validConsultationSummary,readConsultationSummary} from "./staff-worklists.mjs";
const week=["2026-12-14","2026-12-15","2026-12-16","2026-12-17","2026-12-18","2026-12-19","2026-12-20"].map((day,i)=>({day,count:i}));
const summary={zone:"Etc/UTC",monthStart:"2026-12-01",weekStart:"2026-12-14",diagnosesThisMonth:[{codeSystem:"ICD-10",code:"B54",display:"Malaria",count:3}],consultationsThisWeek:week};
test("accepts a consultation summary",()=>assert.equal(validConsultationSummary(summary),true));
test("refuses a summary with six days, a patient id or a negative count",()=>{
 assert.equal(validConsultationSummary({...summary,consultationsThisWeek:week.slice(1)}),false);
 assert.equal(validConsultationSummary({...summary,diagnosesThisMonth:[{...summary.diagnosesThisMonth[0],patientId:id}]}),false);
 assert.equal(validConsultationSummary({...summary,consultationsThisWeek:week.map(d=>({...d,count:-1}))}),false);
});
test("refuses any query on the summary",async()=>assert.equal((await readConsultationSummary(new Request("https://x.test/api/clinical/consultations/summary?all=1"))).status,400));
