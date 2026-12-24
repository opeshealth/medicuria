/**
 * Asking which rights a person holds in an operations service: only asked names come back, and an unknown list is not a refusal.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {answerFor,askedPermissions} from "./capabilities.mjs";

const q=(s)=>new URLSearchParams(s);

test("asked names are read for their own service only",()=>{
 assert.deepEqual(askedPermissions(q("p=m26:order_approve,m26:order_cancel"),"nutrition"),["m26:order_approve","m26:order_cancel"]);
 assert.equal(askedPermissions(q("p=m24:payroll_approve"),"nutrition"),null);
 assert.equal(askedPermissions(q("p=m26:order_approve&x=1"),"nutrition"),null);
 assert.equal(askedPermissions(q("p=a&p=b"),"nutrition"),null);
 assert.equal(askedPermissions(q(""),"nutrition"),null);
 assert.equal(askedPermissions(q("p=m26:x"),"unknown"),null);
 assert.deepEqual(askedPermissions(q("p=m15:intake"),"operations"),["m15:intake"]);
 assert.deepEqual(askedPermissions(q("p=m27:handover,m21:approve"),"operations"),["m27:handover","m21:approve"]);
});

test("too many names are refused",()=>{
 const many=Array.from({length:41},(_,i)=>"m26:p"+String.fromCharCode(97+(i%26))+String.fromCharCode(97+Math.floor(i/26))).join(",");
 assert.equal(askedPermissions(q("p="+many),"nutrition"),null);
});

test("only the asked names that are held are returned",()=>{
 const claims={medicuria_permissions:["m26:order_approve","m26:worklist_read","m24:other"]};
 assert.deepEqual(answerFor(claims,["m26:order_approve","m26:order_cancel"]),{granted:["m26:order_approve"]});
});

test("a token without a permission list is unknown, not refused",()=>{
 assert.deepEqual(answerFor({},["m26:order_approve"]),{granted:null});
 assert.deepEqual(answerFor(null,["m26:order_approve"]),{granted:null});
});
