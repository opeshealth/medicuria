// The drawn Test Catalog details on a TEST proposal (V523): optional, but one that is given must be well formed, and nothing is defaulted.
// Run: node --test apps/web/lib/lab/settings.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {labSettingBody} from "./settings.ts";

const base={testCode:"T1",display:"Test one",terminologySystem:"urn:x",terminologyCode:"C1",specimenTypeCode:"SERUM",requiredAnalytes:"A1, A2",sourceRef:"Committee 03/12/2026"};

test("a test proposal without the catalogue details is unchanged",()=>{
 assert.deepEqual(labSettingBody("TEST",base),{testCode:"T1",display:"Test one",terminologySystem:"urn:x",terminologyCode:"C1",specimenTypeCode:"SERUM",requiredAnalytes:["A1","A2"],sourceRef:"Committee 03/12/2026"});
});

test("the details that are given go with the proposal, as typed",()=>{
 const b=labSettingBody("TEST",{...base,sectionCode:"HEMATOLOGY",readyInMinutes:"120",containerText:"Purple tube",volumeMl:"3",collectionNote:"Label at the bedside"});
 assert.equal(b.sectionCode,"HEMATOLOGY");
 assert.equal(b.readyInMinutes,120);
 assert.equal(b.containerText,"Purple tube");
 assert.equal(b.volumeMl,"3");
 assert.equal(b.collectionNote,"Label at the bedside");
});

test("a malformed detail refuses the whole proposal",()=>{
 for(const bad of [{readyInMinutes:"0"},{readyInMinutes:"1.5"},{readyInMinutes:"x"},{volumeMl:"0"},{volumeMl:"2000"},{volumeMl:"abc"},{containerText:"x".repeat(81)},{collectionNote:"x".repeat(401)}])
  assert.equal(labSettingBody("TEST",{...base,...bad}),null,JSON.stringify(bad));
});

test("the details belong to a test only",()=>{
 const b=labSettingBody("REJECTION_REASON",{reasonCode:"HEMOLYSED",display:"Haemolysed",sectionCode:"HEMA",sourceRef:"SRC-1"});
 assert.equal("sectionCode" in b,false);
});

test("a decimal comma, as typed in French, is sent as a point; words are refused",()=>{
 const range={testCode:"T1",analyteCode:"A1",unit:"g/L",sourceRef:"SRC-1"};
 assert.equal(labSettingBody("REFERENCE_INTERVAL",{...range,lowerBound:"3,9",upperBound:"5.6"}).lowerBound,"3.9");
 assert.equal(labSettingBody("REFERENCE_INTERVAL",{...range,lowerBound:"low"}),null);
 assert.equal(labSettingBody("REFERENCE_INTERVAL",{...range,lowerBound:"9",upperBound:"5"}),null,"lower above upper");
});
