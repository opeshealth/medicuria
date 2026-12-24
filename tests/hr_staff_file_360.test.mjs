// Staff file (22 December 2026): week and month arithmetic, the two reads it adds, and what each job is told when a part is not shown.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as work from "../apps/web/lib/hr/people/staff-work.ts";
import {isAllowed,safeQuery} from "../apps/web/lib/hr/proxy-policy.ts";
import {policy,scopedQuery} from "../apps/web/lib/nursing/proxy-policy.ts";
const read=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
const U="123e4567-e89b-42d3-a456-426614174000",ZONE="Africa/Douala";
const answer={from:"2026-12-21",to:"2026-12-27",timeZone:ZONE,accountRef:null,shifts:[{id:"a",startsAt:"2026-12-21T23:30:00Z",endsAt:"2026-12-22T07:30:00Z"}],
 leave:[{id:"l",status:"APPROVED",fromDate:"2026-12-24",toDate:"2026-12-25"},{id:"m",status:"SUBMITTED",fromDate:"2026-12-26",toDate:"2026-12-26"}]};

test("a week starts on Monday, also over the new year; a month ends on its own last day",()=>{
 assert.equal(work.mondayOf("2026-12-22"),"2026-12-21");assert.equal(work.mondayOf("2026-12-27"),"2026-12-21");assert.equal(work.mondayOf("2027-01-01"),"2026-12-28");
 assert.equal(work.weekDays("2026-12-28").at(-1),"2027-01-03");
 assert.deepEqual(work.monthOf("2026-12-22",2),{from:"2027-02-01",to:"2027-02-28"});assert.deepEqual(work.monthOf("2026-01-31",-1),{from:"2025-12-01",to:"2025-12-31"});
});
test("a shift belongs to the hospital's day, not to the browser's or to UTC",()=>{
 assert.equal(work.shiftsOn(answer,"2026-12-22").length,1);assert.equal(work.shiftsOn(answer,"2026-12-21").length,0);
 assert.equal(work.clockOf(answer.shifts[0].startsAt,ZONE),"00:30");
 assert.equal(work.leaveOn(answer,"2026-12-25").id,"l");assert.equal(work.leaveOn(answer,"2026-12-26"),null,"leave that is only asked for is not leave");
});
test("a figure that was not sent is a dash, never a zero",()=>{
 assert.equal(work.hoursOf(undefined),"—");assert.equal(work.hoursOf(0),"0 h 00");assert.equal(work.hoursOf(468),"7 h 48");
 assert.equal(work.parseTaskTotals({assigned:1,done:0}),null);assert.equal(work.parseTaskTotals(null),null);
 assert.deepEqual(work.parseTaskTotals({assigned:1,done:0,notDone:0,openNow:1,lateNow:0,extra:"x"}),{assigned:1,done:0,notDone:0,openNow:1,lateNow:0});
});
test("the licence that ends first is named; a refused one does not count",()=>{
 const c=[{kind:"LICENCE",status:"VERIFIED",expiresOn:"2027-05-01"},{kind:"REGISTRATION",status:"PENDING",expiresOn:"2027-02-01"},{kind:"LICENCE",status:"REJECTED",expiresOn:"2026-01-01"},{kind:"CERTIFICATE",status:"VERIFIED",expiresOn:"2026-02-01"}];
 assert.equal(work.nextExpiry(c).expiresOn,"2027-02-01");assert.equal(work.nextExpiry([]),null);
});
test("a hire date that is not confirmed gives no length of service",()=>{
 assert.equal(work.serviceYears("2026-12-22",false,"2027-12-23"),null);assert.equal(work.serviceYears("2020-12-23",true,"2026-12-22"),5);assert.equal(work.serviceYears("2020-12-22",undefined,"2026-12-22"),6);
});
test("the proxies let exactly these two reads through",()=>{
 assert.ok(isAllowed("GET",`staff/${U}/work`));assert.ok(!isAllowed("POST",`staff/${U}/work`));
 assert.ok(safeQuery(new URLSearchParams({from:"2026-12-21",to:"2026-12-27"}),`staff/${U}/work`));
 const url=new URL(work.taskTotalsUrl(U,answer),"https://x.example");
 assert.equal(url.searchParams.get("from"),"2026-12-20T23:00:00Z");assert.equal(url.searchParams.get("to"),"2026-12-27T23:00:00Z");
 assert.ok(policy("GET","staff-task-totals"));assert.ok(!policy("POST","staff-task-totals"));
 assert.ok(scopedQuery("GET","staff-task-totals",url.searchParams));
 assert.equal(scopedQuery("GET","staff-task-totals",new URLSearchParams({staffId:"x"})),null);assert.equal(scopedQuery("GET","staff-task-totals",new URLSearchParams({zone:"UTC"})),null);
});
test("the task counts are a right of the director and the administrator, and both services keep their own check",()=>{
 const roles=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>!l.startsWith("#")&&l.includes("nursing_task:staff_totals")).map(l=>l.split("|")[0]);
 assert.deepEqual(roles.sort(),["actingdirector","hospitaldirector","orgeditor"]);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/nursing/StaffTaskTotalsJdbc.java"),/NursingDb\.need\(a,READ\);/);
 assert.match(read("services/hr-payroll-core/src/main/java/org/medicuria/hr/TimeService.java"),/if\(!own\)db\.auditPrivateRead\(a,staffId,full\?"work":"roster,leave"\);/);
});
test("the page reads its lists only when their tab is opened, and the weekly summary says where it comes from",()=>{
 const file=read("apps/web/components/hr/people/StaffFile.tsx"),week=read("apps/web/components/hr/people/StaffWork.tsx");
 assert.match(file,/case "week":return <WeeklySummary/);assert.match(week,/Weekly summary from records/);assert.match(week,/Résumé de la semaine d’après les enregistrements/);
 assert.match(week,/No sign-in account linked yet/);assert.match(file,/Only Human Resources, payroll and the director see pay\./);
});
