// A new hospital has no blood bank rules: the usual ones are prepared together. They must satisfy the service (BloodStore.policyBody) and never widen compatibility.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {FIRST_PRODUCTS,FIRST_TESTS,GROUPS,placesFrom,ruleLabel,rulesToPropose,testsToPrepare} from "../apps/web/lib/blood-bank/first-rules.ts";
const all={places:["FR-1"],products:FIRST_PRODUCTS,tests:FIRST_TESTS,ownGroup:true};
test("one press prepares places, the four screening tests and own-group rules with a cross-match",()=>{
 const r=rulesToPropose(all,[],[]),of=k=>r.filter(x=>x.kind===k).map(x=>x.body);
 assert.deepEqual([of("STORAGE").length,of("SCREENING").length,of("COMPATIBILITY").length],[1,8,16]);
 for(const x of of("SCREENING"))assert.deepEqual([Object.keys(x).sort().join(),x.acceptedResultCode],["acceptedResultCode,productCode,testCode","NEGATIVE"]);
 for(const x of of("COMPATIBILITY")){assert.equal(x.recipientGroupCode,x.unitGroupCode);assert.equal(x.crossmatchRequired,true);assert.equal(x.crossmatchAcceptedResult,"COMPATIBLE");assert.ok(GROUPS.includes(x.unitGroupCode));}
});
test("rules in force, waiting, rejected or removed are not proposed again; a second press after a stop continues",()=>{
 const first=rulesToPropose(all,[],[]);
 const live=first.slice(0,5).map(x=>({kind:x.kind,label:ruleLabel(x.kind,x.body)}));
 const said=first.slice(5,9).map((x,i)=>({kind:x.kind,action:"ADD",status:i%2?"REJECTED":"PROPOSED",body:x.body}));
 assert.deepEqual(rulesToPropose(all,live,said),first.slice(9));
 // A rule that ended is offered again; one still in force is not.
 const dated=d=>[{...live[0],validUntil:d}];
 assert.equal(rulesToPropose(all,dated("2020-01-01T00:00:00Z"),[{kind:"STORAGE",action:"ADD",status:"APPROVED",body:first[0].body,validUntil:"2020-01-01T00:00:00Z"}]).length,first.length);
 assert.equal(rulesToPropose(all,dated("2999-01-01T00:00:00Z"),[]).length,first.length-1);
 // The label is the one the service writes.
 assert.equal(ruleLabel("COMPATIBILITY",first.at(-1).body),"PACKED_RED_CELLS · AB- ← AB- · crossmatch COMPATIBLE");
 assert.match(readFileSync("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java","utf8"),/' ← '\|\|unit_group_code\|\|CASE WHEN crossmatch_required THEN ' · crossmatch '/);
});
test("places are the hospital's words; one that cannot be a code is refused, and nothing is filled in for it",()=>{
 assert.deepEqual(placesFrom("fr 1, FR-2\nfr-2"),["FR-1","FR-2"]);assert.deepEqual(placesFrom("  "),[]);assert.equal(placesFrom("Réfrigérateur"),null);
 const ui=readFileSync("apps/web/components/blood-bank/BloodFirstSetup.tsx","utf8");
 assert.ok(ui.includes('[places,setPlaces]=useState("")')&&ui.includes('[source,setSource]=useState("")')&&ui.includes('[until,setUntil]=useState("")'));
});
test("every test the hospital requires is prepared, whatever is ticked; the four usual ones stand while the list is not read",()=>{
 assert.deepEqual(testsToPrepare(["HIV","MALARIA"],[]),["HIV","MALARIA"]);assert.deepEqual(testsToPrepare(["HIV","MALARIA"],["HCV","HIV"]),["HIV","MALARIA","HCV"]);
 assert.deepEqual(testsToPrepare([],FIRST_TESTS),[...FIRST_TESTS]);
 assert.match(readFileSync("apps/web/components/blood-bank/BloodFirstSetup.tsx","utf8"),/blood_screening_tests_required\?\?\[\]/);
});
