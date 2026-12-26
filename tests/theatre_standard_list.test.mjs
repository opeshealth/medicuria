// A new hospital has no theatre entries: the usual ones are proposed together. They must satisfy the service (M14Service.KINDS, code rule) and every page.
import test from "node:test";
import assert from "node:assert/strict";
import {STANDARD_LIST,standardToPropose,codeFromName} from "../apps/web/lib/surgery-and-theatre/standard-list.ts";
import {CONFIG_CODE,CONFIG_KINDS,CONFIG_PHASES,REQUIRES} from "../apps/web/lib/surgery-and-theatre/theatre-workflow.ts";
test("the usual list makes every theatre page usable and follows the service's rules",()=>{
 const covered=new Set(STANDARD_LIST.map(e=>e.kind==="CHECKLIST_ITEM"?"CHECKLIST_"+e.phase:e.kind));
 for(const need of Object.values(REQUIRES).flat())assert.ok(covered.has(need),need);
 for(const e of STANDARD_LIST){assert.match(e.code,CONFIG_CODE);assert.ok(CONFIG_KINDS.includes(e.kind));assert.equal(e.kind==="CHECKLIST_ITEM",CONFIG_PHASES.includes(e.phase),e.code);assert.ok(e.labelEn&&e.labelFr&&e.labelEn.length<=200);}
 assert.equal(new Set(STANDARD_LIST.map(e=>e.kind+e.code)).size,STANDARD_LIST.length);
});
test("what the hospital already began is left alone",()=>{
 const left=standardToPropose([{kind:"ROOM",phase:null},{kind:"CHECKLIST_ITEM",phase:"SIGN_IN"}]);
 assert.ok(!left.some(e=>e.kind==="ROOM"||e.phase==="SIGN_IN"));assert.ok(left.some(e=>e.phase==="TIME_OUT")&&left.some(e=>e.kind==="PROCEDURE"));
});
test("the code comes from the English name",()=>{
 assert.equal(codeFromName("Theatre room 1"),"THEATRE_ROOM_1");assert.equal(codeFromName("2nd Césarienne (urgent)"),"ND_CESARIENNE_URGENT");assert.equal(codeFromName(""),"");
});
