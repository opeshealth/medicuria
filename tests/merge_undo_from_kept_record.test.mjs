/** Undoing a merge starts from the record that was kept: the search never shows the closed one, and the service undoes a merge by the closed one. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {closedRecord,mergesToUndo} from "../apps/web/lib/registry/merge-undo.ts";
const merge=(requestId,sourcePatientId,status="APPROVED")=>({requestId,sourcePatientId,targetPatientId:"kept",status});

test("the only merge of the kept record names the closed record",()=>{
 const open=mergesToUndo("kept",{merges:[merge("m1","closed")],unmerges:[]});
 assert.equal(closedRecord(open,""),"closed");
 assert.equal(closedRecord(mergesToUndo("closed",{merges:[merge("m1","closed")],unmerges:[]}),""),"closed");
});
test("of several merges the person chooses, nothing is guessed",()=>{
 const open=mergesToUndo("kept",{merges:[merge("m1","a"),merge("m2","b")],unmerges:[]});
 assert.deepEqual(open.map(m=>m.requestId),["m2","m1"]);
 assert.equal(closedRecord(open,""),"");assert.equal(closedRecord(open,"m1"),"a");
});
test("a waiting, refused or already undone merge is not offered",()=>{
 const lineage={merges:[merge("m1","a","PENDING"),merge("m2","b","REJECTED"),merge("m3","c")],unmerges:[{mergeRequestId:"m3",status:"APPROVED"}]};
 assert.deepEqual(mergesToUndo("kept",lineage),[]);
 assert.equal(mergesToUndo("kept",{...lineage,unmerges:[{mergeRequestId:"m3",status:"REJECTED"}]}).length,1);
 assert.deepEqual(mergesToUndo("",lineage),[]);assert.deepEqual(mergesToUndo("kept",null),[]);
});
test("the page reads the effect and asks for the undo with the closed record",()=>{
 const s=readFileSync(new URL("../apps/web/components/registry/MergeGovernance.tsx",import.meta.url),"utf8");
 assert.match(s,/loadPreview\(closed\)/);assert.match(s,/sourcePatientId:closed,evidenceRef/);
 assert.doesNotMatch(s,/loadPreview\(source\)|sourcePatientId:source,/);
});
