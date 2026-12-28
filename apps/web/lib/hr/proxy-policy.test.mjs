/**
 * Which HR addresses a browser may use, and with which method: lists are read only, and people reach their own requests.
 * Needs no database, browser or running service.
 */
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
test("the held-out pay of an approver is approved by POST only (V1546)",()=>{
 assert.equal(isAllowed("POST",`runs/${ID}/held-pay/approval`),true);
 assert.equal(isAllowed("GET",`runs/${ID}/held-pay/approval`),false);
 assert.equal(isAllowed("POST",`runs/${ID}/held-pay`),false);
});
test("read-only HR lists are reachable by GET only",()=>{
 for(const p of ["contracts","credentials","badges",`staff/${ID}/account-link`,"roster-revisions","attendance/imports","overtime","visitors/on-site","visitors/blocked"]){
  assert.equal(isAllowed("GET",p),true,p);
 }
 // The gate's list of people not allowed in: added to and taken off, never deleted.
 assert.equal(isAllowed("POST","visitors/blocked"),true);assert.equal(isAllowed("POST",`visitors/blocked/${ID}/remove`),true);
 for(const p of [`visitors/blocked/${ID}`,`visitors/blocked/${ID}/delete`,"visitors/blocked/x/remove"])assert.equal(isAllowed("POST",p),false,p);
 assert.equal(isAllowed("POST","badges"),false);
 assert.equal(isAllowed("POST","overtime"),false);
 for(const p of ["me/request-choices","overtime/requests"])assert.equal(isAllowed("GET",p),true,p);
 assert.equal(isAllowed("POST","overtime/requests"),true);assert.equal(isAllowed("POST","me/request-choices"),false);
 // V1540: the administrator who prepared the account asks for its link; the service still wants a second person of HR.
 assert.equal(isAllowed("POST",`staff/${ID}/account-link`),true);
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
 for(const p of [`self-requests/${ID}/decision`,`me/leave-requests/${ID}/withdraw`,`me/staff-records/${ID}/steps`,"me/advances"])assert.equal(isAllowed("POST",p),true,p);
 assert.equal(isAllowed("GET","self-requests"),true);
 for(const p of ["me/advances/"+ID,`me/leave-requests/${ID}/decision`,`me/staff-records/${ID}`])assert.equal(isAllowed("POST",p),false,p);
});
test("V1552: a final settlement is recorded as paid; one staff record is read by its id",()=>{
 assert.equal(isAllowed("POST",`final-settlements/${ID}/payment`),true);
 assert.equal(isAllowed("GET",`final-settlements/${ID}/payment`),false);
 assert.equal(isAllowed("GET",`staff-records/${ID}`),true);
 assert.equal(isAllowed("POST",`staff-records/${ID}`),false);
});
test("V1500 pay attachments: the list is reachable through the JSON proxy, nothing else",()=>{
 assert.equal(isAllowed("GET",`pay-attachments/runs/${ID}`),true);
 assert.equal(isAllowed("GET","pay-attachments/staff/x"),false);
 assert.equal(isAllowed("POST",`pay-attachments/runs/${ID}`),false);
 assert.equal(isAllowed("GET",`pay-attachments/runs/${ID}/${ID}/file`),false);
});
test("my signed documents are a GET of the caller's own list only (2-X028)",()=>{
 assert.equal(isAllowed("GET","me/documents"),true);
 assert.equal(isAllowed("POST","me/documents"),false);
 assert.equal(isAllowed("GET",`me/documents/${ID}`),false);
});

test("V1520 head of department routes: list, name, second person's decision; nothing more",()=>{
 assert.equal(isAllowed("GET","departments/heads"),true);
 assert.equal(isAllowed("POST","departments/"+ID+"/head"),true);
 assert.equal(isAllowed("POST","department-head-changes/"+ID+"/decision"),true);
 assert.equal(isAllowed("GET","departments/"+ID+"/head"),false);
 assert.equal(isAllowed("POST","departments/heads"),false);
});

test("V1538 department heads and rosters: my departments, staff, what is missing, assistant, department and post; nothing more",async()=>{
 const {safeQuery}=await import("./proxy-policy.ts");
 for(const p of ["me/departments","departments/gaps",`departments/${ID}/staff`,`departments/${ID}/lead-history`,"rosters/awaiting-approval"])assert.equal(isAllowed("GET",p),true,p);
 for(const p of [`departments/${ID}/assistant`,`departments/${ID}/assistant/end`,`department-assistant-changes/${ID}/decision`,`staff/${ID}/department-role`,
  `rosters/${ID}/review`,`rosters/${ID}/submit`,`rosters/${ID}/copy-last-week`])assert.equal(isAllowed("POST",p),true,p);
 for(const p of ["me/departments","departments/gaps",`departments/${ID}/staff`,"rosters/awaiting-approval"])assert.equal(isAllowed("POST",p),false,p);
 assert.equal(isAllowed("GET",`staff/${ID}/department-role`),false);
 assert.equal(safeQuery(new URLSearchParams("date=2026-12-22&unit=MED-1"),"rosters/shifts")?.toString(),"date=2026-12-22&unit=MED-1");
 assert.equal(safeQuery(new URLSearchParams("date=22/12/2026"),"rosters/shifts"),null);
 assert.equal(safeQuery(new URLSearchParams("date=2026-12-22&staffId="+ID),"rosters/shifts"),null);
 assert.equal(safeQuery(new URLSearchParams("date=2026-12-22"),"rosters"),null);
});

test("V1539 people who leave: list, case, start and the drawn steps; nothing more",()=>{
 for(const p of ["leavings",`leavings/${ID}`,`staff/${ID}/leaving`])assert.equal(isAllowed("GET",p),true,p);
 for(const p of [`staff/${ID}/leaving`,`leavings/${ID}/steps/FINAL_PAY`,...["decision","urgent","vacate-shifts","cancel","complete","ask-access-again"].map(x=>`leavings/${ID}/${x}`)])assert.equal(isAllowed("POST",p),true,p);
 for(const p of ["leavings",`leavings/${ID}`,`leavings/${ID}/delete`,`leavings/${ID}/steps/x`,"leavings/not-an-id/urgent"])assert.equal(isAllowed("POST",p),false,p);
});
