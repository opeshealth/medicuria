/** The history of a staff file in words and dates, from the two lists the HR service really sends. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {staffTimeline} from "./staff-history.ts";

const changes=[{id:"1",kind:"TRANSFER",effectiveDate:"2026-05-01",status:"APPLIED",reason:"Ward opened"},{id:"2",kind:"SUSPEND",effectiveDate:"2026-06-01",status:"REQUESTED",reason:null}];
const history=[{action:"ONBOARD",occurredAt:"2026-01-02T08:00:00Z"},{action:"TRANSFER",occurredAt:"2026-05-01T08:00:00Z"},{action:"EDIT_DETAILS",occurredAt:"2026-03-02T08:00:00Z"},{action:"SOMETHING_NEW",occurredAt:"2026-02-02T08:00:00Z"}];
const o={fr:false,dayOf:at=>at.slice(0,10),show:d=>d};

test("every line has words and its day, newest first, and an applied change stands once with its reason",()=>{
 assert.deepEqual(staffTimeline(changes,history,o),[
  {title:"Suspension · waiting for approval",sub:"2026-06-01",note:undefined},{title:"Transfer",sub:"2026-05-01",note:"Ward opened"},
  {title:"Details changed",sub:"2026-03-02",note:undefined},{title:"Staff file changed",sub:"2026-02-02",note:undefined},{title:"File opened",sub:"2026-01-02",note:undefined}]);
});
test("the career holds only what happened, and French is French",()=>{
 assert.deepEqual(staffTimeline(changes,history,{...o,fr:true,applied:true}),[{title:"Mutation",sub:"2026-05-01",note:"Ward opened"}]);
 assert.deepEqual(staffTimeline(undefined,undefined,o),[]);
});
test("the kind and state of a licence are words, never codes",async()=>{
 const {paperWord}=await import("./staff-history.ts");
 assert.equal(paperWord("LICENCE",false),"Licence");assert.equal(paperWord("VERIFIED",true),"Vérifié");assert.equal(paperWord(null,false),"—");
});
