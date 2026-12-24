/**
 * A person who leaves: an access not confirmed as closed is never shown as done, and an open step is named.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {accessProblem,daysLeft,hospitalMoment,leavingRefusal,LEAVING_ACCESS,LEAVING_REASONS,LEAVING_STATUS,LEAVING_STEPS} from "./leaving.ts";

test("every word exists in English and French",()=>{
 for(const [,en,fr] of LEAVING_REASONS)assert.ok(en&&fr);
 for(const w of [...Object.values(LEAVING_STATUS),...Object.values(LEAVING_ACCESS),...Object.values(LEAVING_STEPS)])assert.ok(w[0]&&w[1]);
});
test("an access that is not confirmed closed is never shown in the tone of a finished thing",()=>{
 for(const [k,w] of Object.entries(LEAVING_ACCESS))assert.equal(w[2]==="ok",k==="CLOSED",k);
 assert.match(accessProblem("sign_in_not_configured")[0],/by hand/);assert.equal(accessProblem(null),null);assert.ok(accessProblem("anything_else")[1]);
});
test("an open step is named in the refusal",()=>{
 assert.match(leavingRefusal("leaving_steps_open",["EQUIPMENT"],false),/keys and badge/);
 assert.match(leavingRefusal("leaving_steps_open",["EQUIPMENT"],true),/clés et badge/);
 assert.equal(leavingRefusal("something_else",[],true),null);
});
test("times are the hospital's",()=>{
 assert.match(hospitalMoment("2026-12-31T23:00:00Z","Etc/GMT-1",false),/01\/01\/2027/);
 assert.match(hospitalMoment("2026-12-31T23:00:00Z","",false),/UTC$/);assert.equal(hospitalMoment(null,"UTC",false),"—");
 assert.equal(daysLeft("2027-01-02","2026-12-31"),2);
});
