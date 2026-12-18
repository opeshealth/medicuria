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
