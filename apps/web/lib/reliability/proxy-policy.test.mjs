/**
 * The support proxy: any member of staff files a request and reads their own, and nothing else.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {isAllowed} from "./proxy-policy.ts";

test("support requests: any staff member files one (POST) and reads their own (GET mine), nothing else",()=>{
 assert.equal(isAllowed("POST","support-requests"),true);
 assert.equal(isAllowed("GET","support-requests/mine"),true);
 assert.equal(isAllowed("GET","support-requests"),false);
 assert.equal(isAllowed("POST","support-requests/mine"),false);
});
