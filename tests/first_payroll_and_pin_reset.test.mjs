// First payroll of a new hospital, own payslips, and the administrator's PIN reset.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {monthDays,payHome,ratesStart} from "../apps/web/components/hr/pay/data.ts";
import {canResetPin} from "../apps/web/lib/identity-and-access/staff-accounts.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const rule=x=>({id:"r",countryCode:"CM",employerCode:"HOSP",ruleVersion:1,currency:"XAF",effectiveFrom:"2026-12-01",rules:null,sourceReference:"s",status:"APPROVED",version:1,...x});

test("new rates start on the first day of a month, so that the month can be paid",()=>{
 assert.equal(ratesStart("2026-12-22"),"2026-12-01");
 assert.equal(ratesStart("2026-12-22",rule({effectiveFrom:"2026-06-01"})),"2026-12-01");
 assert.equal(ratesStart("2026-12-22",rule()),"2027-01-01","rates already start this month: the next one");
 assert.deepEqual(monthDays("2027-02-10"),{start:"2027-02-01",end:"2027-02-28"});
 assert.deepEqual(monthDays("2026-12-31",1),{start:"2027-01-01",end:"2027-01-31"});
});
test("a first month opens with the codes of the approved rates, and with nothing invented when there are none",()=>{
 assert.deepEqual(payHome([rule({status:"DRAFT",employerCode:"OTHER"}),rule({})]),{employer:"HOSP",country:"CM",currency:"XAF"});
 assert.deepEqual(payHome([]),{employer:"",country:"",currency:""});
});
test("the rates form works without an earlier rule set and never dates the rates today",()=>{
 const ui=read("apps/web/components/hr/pay/Deductions.tsx");
 assert.doesNotMatch(ui,/if\(!current\)return t\("ded\.none"\)/);
 assert.match(ui,/effectiveFrom:v\.from/);
});
test("own payslips are read from the service and can be printed",()=>{
 const pay=read("apps/web/components/profile/MyPay.tsx"),misc=read("apps/web/components/hr/pay/Misc.tsx");
 assert.match(pay,/"GET","me\/payslips"/);assert.match(pay,/payslipDoc\(lang,run,line\)/);
 const staff=misc.slice(misc.indexOf('if(role==="staff"){'),misc.indexOf("const paid="));
 assert.match(staff,/\{prev\.node\}/,"the print preview is on the page of the employee too");
});
test("Reset PIN is offered only when it can help",()=>{
 const jobs=[{code:"N",password_only:false},{code:"P",password_only:true}];
 const a=x=>({account_status:"ACTIVE",state:"active",one_time_password:"used",jobs:[{code:"N",status:"ACTIVE"}],...x});
 assert.equal(canResetPin(a({}),jobs),true);
 assert.equal(canResetPin(a({one_time_password:"waiting"}),jobs),false);
 assert.equal(canResetPin(a({state:"no_current_job"}),jobs),false);
 assert.equal(canResetPin(a({jobs:[{code:"P",status:"ACTIVE"}]}),jobs),false);
 assert.match(read("apps/web/components/identity-and-access/admin-it/StaffAccounts.tsx"),/Réinitialiser le PIN/);
});
