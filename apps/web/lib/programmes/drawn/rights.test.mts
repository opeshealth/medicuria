// T51: the programme lead's home asked for five lists the job has no right to and showed each as a red failure.
import test from "node:test";
import assert from "node:assert/strict";
import {CONNECTORS} from "./connectors.ts";
import {menuOf} from "./routes.ts";
import {reasonOf,rightFor,sortUnread} from "./rights.ts";
import {W} from "./words.ts";
import {featureStatuses} from "../../app-shell/module-status.mjs";

test("the five lists refused to the programme lead are the coverage and finance ones",()=>{
 const need=(id:string)=>rightFor(CONNECTORS[id].read);
 assert.deepEqual(["dash","access","support"].map(need),Array(3).fill("programmeCoverage"));
 assert.deepEqual(["costs","expend"].map(need),Array(2).fill("programmeFinance"));
 for(const id of ["mcase","signals","sdash","mreport","outbox","linkage"])assert.equal(need(id),null,id);
 assert.equal(rightFor({path:"claims",via:"insurance"}),null);assert.equal(rightFor({path:"uhc/tariffs"}),"programmeFinance");
 assert.equal(rightFor({path:"registers/lookup?page=0&size=100"}),"programmeCoverage");assert.equal(rightFor({path:"drawn/lookup?page=0&size=100"}),null);
 const lead=menuOf("lead").filter(id=>CONNECTORS[id]);
 assert.ok(lead.some(id=>need(id)===null)&&lead.some(id=>need(id)!==null));
});
test("the rights follow the permissions of the session, and an unknown answer still asks",()=>{
 const of=(permissions:string[])=>{const s=featureStatuses({programmes:{ok:true,permissions}});return [s["read.programmeCoverage"],s["read.programmeFinance"]];};
 assert.deepEqual(of(["programmes:inbox:read"]),["role","role"]);assert.deepEqual(of(["programmes:coverage:read"]),["available","role"]);
 assert.equal(featureStatuses({})["read.programmeCoverage"],"check");
});
test("a refused list, one switched off and one that failed are told apart",()=>{
 const p:Record<string,string>={dash:"denied",costs:"off",mcase:"unavailable",signals:"ready",sdash:"loading"};
 assert.deepEqual(sortUnread(Object.keys(p),id=>p[id]),{denied:["dash"],off:["costs"],failed:["mcase"]});
 assert.equal(reasonOf([{phase:"denied"},{phase:"unavailable"}]).phase,"unavailable");assert.equal(reasonOf([{phase:"denied"},{phase:"denied"}]).phase,"denied");
 for(const k of ["notYours","notOn","notGiven"] as const)assert.ok(W.en[k]&&W.fr[k]&&W.en[k]!==W.fr[k]);
});
