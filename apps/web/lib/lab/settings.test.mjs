// The drawn Test Catalog details on a TEST proposal (V523): optional, but one that is given must be well formed, and nothing is defaulted.
// Run: node --test apps/web/lib/lab/settings.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {LOCAL_CODE_SYSTEM,labSettingBody,labSettingProblems} from "./settings.ts";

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

test("a hospital's own code is enough: the standard code is optional and never made up",()=>{
 const {terminologySystem:_s,terminologyCode:_c,...own}=base;
 const b=labSettingBody("TEST",own);
 assert.equal(b.terminologySystem,LOCAL_CODE_SYSTEM);assert.equal(b.terminologyCode,"T1");
 assert.deepEqual(labSettingProblems("TEST",own),{missing:[],wrong:[]});
 assert.equal(labSettingBody("TEST",{...own,terminologyCode:"718-7"}),null,"a standard code needs its system");
 assert.deepEqual(labSettingProblems("TEST",{...own,terminologyCode:"718-7"}).missing,["terminologySystem"]);
});

test("the fields still to fill and the ones written wrongly are named",()=>{
 assert.deepEqual(labSettingProblems("TEST",{}).missing,["testCode","display","specimenTypeCode","requiredAnalytes","sourceRef"]);
 assert.deepEqual(labSettingProblems("TEST",{...base,testCode:"Full blood count",volumeMl:"0"}).wrong,["testCode","volumeMl"]);
 assert.deepEqual(labSettingProblems("REFERENCE_INTERVAL",{testCode:"T1",analyteCode:"A1",unit:"g/L",sourceRef:"S"}).missing,["lowerBound"]);
 assert.deepEqual(labSettingProblems("REFERENCE_INTERVAL",{testCode:"T1",analyteCode:"A1",unit:"g/L",sourceRef:"S",lowerBound:"9",upperBound:"5"}).wrong,["upperBound"]);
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
