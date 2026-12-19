import {test} from "node:test";
import assert from "node:assert/strict";
import {isAllowed} from "./proxy-policy.ts";

const ID="11111111-1111-4111-8111-111111111111";
test("shift swap routes are reachable and nothing else under them",()=>{
 assert.equal(isAllowed("GET","roster-swaps"),true);
 assert.equal(isAllowed("POST","roster-swaps"),true);
 assert.equal(isAllowed("POST",`roster-swaps/${ID}/decision`),true);
 assert.equal(isAllowed("GET",`roster-swaps/${ID}`),false);
 assert.equal(isAllowed("POST",`roster-swaps/${ID}/delete`),false);
 assert.equal(isAllowed("POST","roster-swaps/not-an-id/decision"),false);
});
test("read-only HR lists are reachable by GET only",()=>{
 for(const p of ["contracts","credentials","badges",`staff/${ID}/account-link`,"roster-revisions","attendance/imports","overtime","visitors/on-site","visitors/blocked"]){
  assert.equal(isAllowed("GET",p),true,p);
 }
 assert.equal(isAllowed("POST","badges"),false);
 assert.equal(isAllowed("POST","overtime"),false);
 assert.equal(isAllowed("POST",`staff/${ID}/account-link`),false);
 assert.equal(isAllowed("GET","staff/not-an-id/account-link"),false);
 assert.equal(isAllowed("GET","attendance/imports/x"),false);
});
test("expiry and kind filters pass, unknown keys do not",async()=>{
 const {safeQuery}=await import("./proxy-policy.ts");
 assert.equal(safeQuery(new URLSearchParams("kind=LICENCE,REGISTRATION&expiringWithinDays=90"),"credentials")?.get("kind"),"LICENCE,REGISTRATION");
 assert.equal(safeQuery(new URLSearchParams("sql=1"),"credentials"),null);
});
test("staff records register routes (V510) are reachable and nothing else under them",async()=>{
 const {safeQuery}=await import("./proxy-policy.ts");
 assert.equal(isAllowed("GET","staff-records"),true);
 assert.equal(isAllowed("POST","staff-records"),true);
 assert.equal(isAllowed("POST",`staff-records/${ID}/steps`),true);
 assert.equal(isAllowed("POST",`staff-records/${ID}`),false);
 assert.equal(isAllowed("GET",`staff-records/${ID}/steps`),false);
 assert.equal(safeQuery(new URLSearchParams("kind=leave-plan,absences&staffId="+ID),"staff-records")?.get("kind"),"leave-plan,absences");
});
test("payroll register routes (V525-V529) are reachable and nothing else under them",()=>{
 for(const p of ["advances",`advances/${ID}`,"part-month-pay",`part-month-pay/${ID}`,"final-settlements",`final-settlements/${ID}`,"pay-questions",`pay-questions/${ID}`])assert.equal(isAllowed("GET",p),true,p);
 for(const p of ["advances",`advances/${ID}/decision`,`advances/${ID}/stop`,`advances/${ID}/repayments`,"part-month-pay",`part-month-pay/${ID}/check`,
  "final-settlements",`final-settlements/${ID}/check`,`final-settlements/${ID}/decision`,"pay-questions",`pay-questions/${ID}/answer`])assert.equal(isAllowed("POST",p),true,p);
 assert.equal(isAllowed("POST",`advances/${ID}/delete`),false);
 assert.equal(isAllowed("POST",`pay-questions/${ID}`),false);
 for(const p of ["allowance-types",`allowance-types/${ID}`,"overtime-rates",`overtime-rates/${ID}`,"declarations",`declarations/${ID}`,"payroll-reports/summary",`runs/${ID}/declaration-return`,`runs/${ID}/journal`])assert.equal(isAllowed("GET",p),true,p);
 for(const p of ["allowance-types",`allowance-types/${ID}/decision`,"overtime-rates",`overtime-rates/${ID}/decision`,"declarations",`declarations/${ID}/filing`])assert.equal(isAllowed("POST",p),true,p);
 assert.equal(isAllowed("POST",`declarations/${ID}/delete`),false);
 assert.equal(isAllowed("GET","advances/not-an-id"),false);
});
test("a person's own requests (pay query) are reachable, and only that path",()=>{
 assert.equal(isAllowed("GET","me/requests"),true);
 assert.equal(isAllowed("POST","me/requests"),true);
 assert.equal(isAllowed("POST",`me/requests/${ID}`),false);
 assert.equal(isAllowed("POST","self-requests"),false);
});
