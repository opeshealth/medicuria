// Launch test 28 December 2026 (M2, PV1, PV2, PV4): every line of an audit list names the person, with staff ID and job, the time and the record.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {actorLine} from "../apps/web/lib/audit/actor-line.ts";
import {readActorNames} from "../apps/web/lib/audit/actor-names.ts";

const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333";
const src=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

test("a line says the name, then the staff ID and the job", ()=>{
 const names=new Map([[A,{name:"Test Person",job:"Ward nurse",number:"S-014"}],[B,{name:"Statistician",job:"Statistician",number:null}],[C,{name:null,job:null,number:"S-020"}]]);
 assert.equal(actorLine(A.toUpperCase(),"NOTE_SIGNED",names,"en").text,"Test Person · S-014 · Ward nurse");
 assert.equal(actorLine(B,"X",names,"en").text,"Statistician","a job is not said twice");
 assert.equal(actorLine(C,"X",names,"fr").text,"Membre du personnel · S-020");
});
test("the system and an unknown account are said in words, never as a reference", ()=>{
 const names=new Map();
 assert.equal(actorLine(A,"RETENTION_SWEEP",names,"en").text,"Automatic, by the system");
 assert.equal(actorLine("4d333300-0000-4000-8000-000000000002","SIGNIN_GRANTED",names,"en").text,"The sign-in service");
 const unknown=actorLine(A,"X",names,"fr");
 assert.equal(unknown.known,false);assert.equal(unknown.text,"Nom non disponible");
 assert.equal(actorLine(A,"X",null,"en").text,"…","still reading is not 'not available'");
});
test("names and jobs come from the staff names; the audit service adds what this reader may see", async()=>{
 const named=async()=>[{userRef:A.toUpperCase(),displayName:"Test Person",role:"Ward nurse"}];
 let askedFor=null;
 const asked=async(people,refs)=>{askedFor=refs;const byRef=new Map(people.byRef);
  byRef.set(A,{...byRef.get(A),number:"S-014"});byRef.set(B,{ref:B,name:"Account Only",number:"S-099",department:null});return {...people,byRef};};
 const got=await readActorNames([A,B,"not-a-ref",null],undefined,named,asked);
 assert.deepEqual(askedFor,[A,B]);
 assert.deepEqual(got.get(A),{name:"Test Person",job:"Ward nurse",number:"S-014"});
 assert.deepEqual(got.get(B),{name:"Account Only",job:null,number:"S-099"});
 // A reader the audit service refuses keeps name and job.
 const refused=await readActorNames([A,B],undefined,named,async()=>null);
 assert.deepEqual(refused.get(A),{name:"Test Person",job:"Ward nurse",number:null});
 assert.equal(refused.has(B),false);
});
test("the director's audit card and the audit search use these names", ()=>{
 assert.match(src("components/analytics/director/AuditLatest.tsx"),/useActorNames\(/);
 assert.match(src("components/analytics/director/Quality.tsx"),/<AuditLatest /);
 assert.match(src("components/identity-and-access/admin-it/useAdminData.ts"),/useActorNames\(/);
 assert.match(src("lib/identity-and-access/admin-it/bindings/audit.ts"),/ctx\.actor/);
});
test("the audit search shows the time first and the record where the row carries it", ()=>{
 const binding=src("lib/identity-and-access/admin-it/bindings/audit.ts");
 assert.match(binding,/columns:\["at","who","action","patient","outcome"\]/);
 assert.match(binding,/ctx\.record/);
 assert.match(src("components/identity-and-access/admin-it/Register.tsx"),/listColumns\(/);
});
