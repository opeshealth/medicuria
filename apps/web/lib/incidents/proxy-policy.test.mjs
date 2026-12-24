/**
 * The incident proxy: assigning and closing one incident reach the service, and nothing else beside them.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {policy,scopedQuery,upstreamRoute,validSegments} from "./proxy-policy.ts";

const ID="11111111-1111-4111-8111-111111111111";
test("V1120 incident follow-up: POST assign and close of one incident reach the clinical service; nothing else",()=>{
 assert.equal(validSegments([ID,"assign"]),true);
 assert.equal(policy("POST",ID+"/assign"),true);
 assert.equal(policy("POST",ID+"/close"),true);
 assert.equal(policy("GET",ID+"/close"),false);
 assert.equal(policy("POST",ID+"/delete"),false);
 assert.equal(policy("POST","nope/close"),false);
 assert.equal(upstreamRoute(ID+"/close"),"/api/v1/clinical/incidents/"+ID+"/close");
 assert.equal(upstreamRoute("reports"),"/api/v1/clinical/incidents");
 assert.equal(upstreamRoute("settings"),"/api/v1/clinical/incidents/settings");
});
test("a person can ask for the incidents given to them; an unknown scope never leaves the browser proxy",()=>{
 assert.equal(String(scopedQuery("GET","reports",new URLSearchParams("scope=assigned&limit=100"))),"scope=assigned&limit=100");
 assert.equal(scopedQuery("GET","reports",new URLSearchParams("scope=everything")),null);
});
