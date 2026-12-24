/**
 * Emergency handover: only fixed addresses and known fields pass, and accepting carries only the command number.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {handoverUpstream,parseHandoverCommand} from "./emergency-handover.mjs";

const C="00000000-0000-4000-8000-000000000001",P="00000000-0000-4000-8000-000000000011",K="00000000-0000-4000-8000-0000000000c1";

test("route table is fixed",()=>{
 assert.deepEqual(handoverUpstream("GET",["handovers"],""),{path:"/api/v1/triage/emergency/handovers",write:false});
 assert.equal(handoverUpstream("POST",["handovers"],"").action,"write");
 assert.equal(handoverUpstream("GET",["handovers",C],"").path,"/api/v1/triage/emergency/handovers/"+C);
 assert.equal(handoverUpstream("POST",["handovers",C,"accept"],"").action,"accept");
 assert.equal(handoverUpstream("GET",["handovers",C,"accept"],""),null);
 assert.equal(handoverUpstream("POST",["handovers",C],""),null);
 assert.equal(handoverUpstream("GET",["handovers",C.toUpperCase().replace(/0/g,"0")+"X"],""),null);
 assert.equal(handoverUpstream("GET",["handovers"],"x=1"),null);
 assert.equal(handoverUpstream("GET",["resuscitations"],""),null);
});

test("write body is allowlisted",()=>{
 assert.deepEqual(parseHandoverCommand("write",{commandId:K,message:"  Bed 3 for CT ",patients:C+":"+P}),{commandId:K,message:"Bed 3 for CT",patients:C+":"+P});
 assert.ok(parseHandoverCommand("write",{commandId:K,message:"m",patients:""}));
 assert.equal(parseHandoverCommand("write",{commandId:K,message:" ",patients:""}),null);
 assert.equal(parseHandoverCommand("write",{commandId:K,message:"x".repeat(4001),patients:""}),null);
 assert.equal(parseHandoverCommand("write",{commandId:K,message:"m",patients:"",extra:1}),null);
 assert.equal(parseHandoverCommand("write",{commandId:K,message:"m",patients:[C]}),null);
 assert.equal(parseHandoverCommand("write",{commandId:K,message:"m",patients:C}),null);
 assert.equal(parseHandoverCommand("write",{commandId:"x",message:"m",patients:""}),null);
});

test("accept body is the command id only",()=>{
 assert.deepEqual(parseHandoverCommand("accept",{commandId:K}),{commandId:K});
 assert.equal(parseHandoverCommand("accept",{commandId:K,by:P}),null);
});
