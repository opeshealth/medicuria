/**
 * Laboratory test names on the consultation page come from the order or the active test list. Otherwise the code is shown; nothing is
 * guessed.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {testNameMap,orderTests,testLabel} from "../apps/web/lib/consultation/lab-test-names.mjs";

test("names come from the active laboratory test list only",()=>{
 assert.deepEqual(testNameMap([{testCode:"FBC",display:"Full blood count",status:"ACTIVE"},{testCode:"OLD",display:"Retired",status:"RETIRED"},{testCode:"NO_NAME",status:"ACTIVE"}]),{FBC:"Full blood count"});
 assert.deepEqual(testNameMap(null),{});
});

test("order rows give codes, and a name only when the row carries one",()=>{
 assert.deepEqual(orderTests({testCodes:["FBC"," "]}),[{code:"FBC",name:""}]);
 assert.deepEqual(orderTests({tests:[{testCode:"MAL_RDT",display:"Malaria rapid test"}]}),[{code:"MAL_RDT",name:"Malaria rapid test"}]);
 assert.deepEqual(orderTests({}),[]);
});

test("a test is shown by its row name, then the list name, then its own code",()=>{
 const names={FBC:"Full blood count"};
 assert.equal(testLabel({code:"MAL_RDT",name:"Malaria rapid test"},names),"Malaria rapid test");
 assert.equal(testLabel({code:"FBC",name:""},names),"Full blood count");
 assert.equal(testLabel({code:"CRP",name:""},names),"CRP");
 assert.equal(testLabel("FBC",names),"Full blood count");
 assert.equal(testLabel("CRP",{}),"CRP");
});
