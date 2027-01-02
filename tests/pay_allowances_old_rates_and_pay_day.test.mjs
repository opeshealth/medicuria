// 2 January 2027: an allowance says its tax and CNPS marks and how long it is paid, rates of the old meaning are told before a payroll starts, and the pay
// day and the 13th month follow the hospital's settings.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;try{return next(name+".ts",context);}catch{return next(name+".tsx",context);}}}});
const {onlyOldRates,ratesInUse,ratesStart,repeatMonths,stopMonths}=await import("../apps/web/components/hr/pay/data.ts");
const {payslipDoc}=await import("../apps/web/components/hr/pay/docs.ts");
const {allowanceMonths}=await import("../apps/web/lib/hr/pay-items.ts");
const {isAllowed}=await import("../apps/web/lib/hr/proxy-policy.ts");
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");

test("the payslip shows both marks of an allowance",()=>{
 const line={id:"l",staffId:"s",staffNumber:"T1",familyName:"TEST",currency:"XAF",gross:"1",totalDeductions:"0",net:"1",breakdown:[
  {kind:"EARNING",code:"ADJ_ALLOWANCE",amount:"1",taxable:false},{kind:"EARNING",code:"ADJ_ALLOWANCE",amount:"1"},{kind:"EARNING",code:"ADJ_THIRTEENTH_MONTH",amount:"1"}]};
 const run={id:"r",runNo:1,periodStart:"2026-12-01",periodEnd:"2026-12-31",status:"APPROVED",currency:"XAF",totalNet:"1",staffCount:1};
 const words=lang=>payslipDoc(lang,run,line).sections[1].rows.map(r=>r[0]);
 assert.deepEqual(words("en"),["Allowance (taxed: no, CNPS: yes)","Allowance (taxed: yes, CNPS: yes)","13th month"]);
 assert.deepEqual(words("fr"),["Indemnité (imposable : non, CNPS : oui)","Indemnité (imposable : oui, CNPS : oui)","13e mois"]);
});
test("an allowance says for how long it is paid",()=>{
 assert.equal(allowanceMonths("en",{}),"this month only");assert.equal(allowanceMonths("fr",{repeatUntil:"2027-03-31"}),"chaque mois jusqu’à 2027-03");
 assert.match(allowanceMonths("en",{repeatUntil:"2027-03-31",repeatStoppedFrom:"2027-02-01"}),/until 2027-03, stopped from 2027-02/);
 assert.deepEqual(repeatMonths("2026-12-31",3),["2027-01-31","2027-02-28","2027-03-31"]);
 assert.deepEqual(stopMonths("2026-12-31","2027-02-28"),["2027-01-01","2027-02-01"]);
});
test("a month that only rates of the old meaning cover is told before a payroll starts, and new rates may start in the same month",()=>{
 const rule=(effectiveFrom,ruleVersion,oldMeaning,status="APPROVED")=>({employerCode:"E",countryCode:"CM",effectiveFrom,ruleVersion,oldMeaning,status}),p={employerCode:"E",countryCode:"CM",periodEnd:"2026-12-31"};
 const old=rule("2026-12-01",1,true),good=rule("2026-12-01",2,false);
 assert.equal(onlyOldRates(p,[old]),true);assert.equal(onlyOldRates(p,[old,good]),false);assert.equal(onlyOldRates(p,[old,{...good,status:"DRAFT"}]),true);
 assert.equal(onlyOldRates(p,[]),false,"without rates the service says so itself");assert.equal(onlyOldRates(p,[old,rule("2027-01-01",2,false)]),true);
 assert.equal(ratesInUse([rule("2027-01-01",3,true),good]).ruleVersion,2);
 assert.equal(ratesStart("2026-12-20",old),"2026-12-01");assert.equal(ratesStart("2026-12-20",good),"2027-01-01");
 const kit=read("apps/web/components/hr/pay/kit.tsx");assert.match(kit,/pay_rates_old_meaning:\[".*propose the rates again.*proposez de nouveau les taux/);
});
test("the preview and the stop pass the web server, nothing beside them does",()=>{
 const id="00000000-0000-4000-8000-000000000001";
 assert.ok(isAllowed("GET",`periods/${id}/preview`));assert.ok(!isAllowed("POST",`periods/${id}/preview`));assert.ok(isAllowed("POST",`adjustments/${id}/stop`));assert.ok(!isAllowed("POST",`adjustments/${id}/delete`));
});
test("the database keeps the same rules",()=>{
 const a=read("services/hr-payroll-core/db/migration/V1592__m24_allowance_marks_and_repeat.sql"),b=read("services/hr-payroll-core/db/migration/V1593__m24_pay_day_and_thirteenth_month.sql");
 assert.match(a,/refuse_decider_is_subject\('approved_by','stopped_by'\)/);assert.match(a,/BEFORE INSERT ON medicuria_hr\.payroll_runs[^;]+refuse_old_pay_rates/);assert.doesNotMatch(a,/UPDATE medicuria_hr\.rule_sets SET|DELETE FROM/);
 assert.match(b,/pay_calendar_setting\('thirteenth_month_enabled','0'\)<>'1'/);
});
test("the 13th month is off as shipped, and each choice of it waits for the accountant",()=>{
 const all=JSON.parse(read("registers/facility-settings.d/payroll-calendar.json")),of=k=>all.find(x=>x.key===k);
 assert.equal(of("thirteenth_month_enabled").default,0);
 for(const k of ["thirteenth_month_enabled","thirteenth_month_pay_month","thirteenth_month_base","thirteenth_month_prorata"]){assert.match(of(k).helpEn,/confirm with the accountant/i,k);assert.match(of(k).helpFr,/comptable/,k);}
});

test("a returned roster can be corrected, a replaced one takes no swap, and overtime is marked on the roster in force", async () => {
 const fs = await import("node:fs/promises"), read = (p) => fs.readFile(new URL("../" + p, import.meta.url), "utf8");
 const roster = await read("apps/web/components/hr/Roster.tsx"), swaps = await read("apps/web/components/hr/Swaps.tsx"), words = await read("apps/web/lib/hr/i18n.ts");
 assert.ok(roster.includes('label={t("ro.revise")} reason={why(["PUBLISHED","REJECTED"])}'));
 assert.ok(swaps.includes('safetyLabel(lang,"ROSTER_REPLACED")') && swaps.includes("x.colleagueAcceptedAt"));
 for (const code of ["SWAP_ASKED", "ROSTER_REPLACED", "ROSTER_NOT_IN_FORCE", "OVERTIME_ALREADY_PAID"]) assert.equal(words.split(`"code.${code}"`).length, 3, code + " in two languages");
 const sql = await read("services/hr-payroll-core/db/migration/V1593__m24_pay_day_and_thirteenth_month.sql");
 assert.match(sql, /roster_shifts_04_marked_once BEFORE UPDATE ON medicuria_hr\.roster_shifts/);
});

test("after the last day for changes the next open month is proposed", async () => {
 const {changeMonth} = await import("../apps/web/components/hr/pay/data.ts");
 const jan = {id: "jan", periodEnd: "2027-01-31"}, feb = {id: "feb", periodEnd: "2027-02-28"}, open = [feb, jan];
 assert.equal(changeMonth(open, "2027-01-20", 20).first, "jan");
 assert.equal(changeMonth(open, "2027-01-21", 20).first, "feb");
 assert.equal(changeMonth(open, "2027-01-21", 20).closed(jan), true);
 assert.equal(changeMonth([jan], "2027-01-21", 20).first, "", "no next month is open");
 assert.equal(changeMonth([feb], "2027-02-28", 31).first, "feb", "a short month ends on its last day");
 assert.equal(changeMonth(open, "2027-01-21", null).first, "", "unknown setting: nothing is proposed");
});
