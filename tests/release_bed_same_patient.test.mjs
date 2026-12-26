// "Release bed" frees the bed of the patient the question named, never of the one who came after. Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {askedRelease,stillThere} from "../apps/web/lib/beds/release-question.ts";

const bed=(assignmentId,patientId,encounterId)=>({bedId:"b1",assignmentId,patientId,encounterId});
test("the question belongs to one stay",()=>{
 const asked=askedRelease(bed("a1","p1","e1"));
 assert.equal(stillThere(asked,[bed("a1","p1","e1")]),true);
 assert.equal(stillThere(asked,[bed("a2","p2","e2")]),false,"another patient");
 assert.equal(stillThere(asked,[bed("a2","p1","e2")]),false,"the same patient, another stay");
 assert.equal(stillThere(asked,[bed(null,null,null)]),false,"empty");
 assert.equal(stillThere(asked,[]),false,"the bed is no longer on the board");
 assert.equal(askedRelease(bed(null,null,null)),null);
});
test("the board sends the stay of the question, after looking again, and says so when it changed",()=>{
 const s=readFileSync(new URL("../apps/web/components/beds/BedBoard.tsx",import.meta.url),"utf8").replace(/\r\n/g,"\n");
 const go=s.slice(s.indexOf("const executeRelease="),s.indexOf("const service="));
 assert.ok(go.indexOf("if(!stillThere(asked,beds)){setNotice(t.releaseChanged);return;}")>0);
 assert.match(go,/run\("release\/"\+asked\.assignmentId/);assert.doesNotMatch(go,/bed\.assignmentId/);
 assert.equal(s.match(/releaseChanged:"/g).length,2,"English and French");
});
