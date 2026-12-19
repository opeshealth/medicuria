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
