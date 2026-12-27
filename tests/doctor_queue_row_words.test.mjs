/**
 * Waiting time and the line under the patient's name in the doctor's queue, in English and French.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {waitParts,waitPhrase,rowFacts} from "../apps/web/lib/consultation/queue-row-words.mjs";

test("the waiting time reads as drawn: minutes, then hours and minutes, then days",()=>{
 assert.deepEqual(waitParts(28),[{value:28,unit:"min"}]);
 assert.deepEqual(waitParts(0),[{value:0,unit:"min"}]);
 assert.deepEqual(waitParts(59),[{value:59,unit:"min"}]);
 assert.deepEqual(waitParts(60),[{value:1,unit:"h"}],"no '0 min'");
 assert.deepEqual(waitParts(135),[{value:2,unit:"h"},{value:15,unit:"min"}]);
 assert.deepEqual(waitParts(24*60-1),[{value:23,unit:"h"},{value:59,unit:"min"}]);
 assert.deepEqual(waitParts(24*60),[{value:1,unit:"d"}]);
 assert.deepEqual(waitParts(133*60+38),[{value:5,unit:"d"}],"the demo's 133 h 38 min is 5 days, so it never overflows the column");
 assert.deepEqual(waitParts(133*60+38,"fr"),[{value:5,unit:"j"}]);
 for(const bad of [null,undefined,-1,1.5,Number.NaN])assert.deepEqual(waitParts(bad),[],String(bad));
 assert.equal(waitPhrase(135),"2 h 15 min");assert.equal(waitPhrase(3000,"fr"),"2 j");assert.equal(waitPhrase(null),"");
});

test("the line under the name reads 'Female · 34 years', male or female only, the day's number kept",()=>{
 assert.equal(rowFacts({administrativeSex:"FEMALE",ageYears:34}),"Female · 34 years");
 assert.equal(rowFacts({administrativeSex:"male",ageYears:58,queueNumber:6}),"Male · 58 years · No. 6");
 assert.equal(rowFacts({administrativeSex:"male",ageYears:58,queueNumber:6},"fr"),"Masculin · 58 ans · N° 6");
 assert.equal(rowFacts({ageYears:1}),"1 year");assert.equal(rowFacts({ageYears:1},"fr"),"1 an");
 assert.equal(rowFacts({ageYears:40,ageEstimated:true}),"40 years (est.)");
 assert.equal(rowFacts({administrativeSex:"OTHER",ageYears:3}),"3 years","a sex other than male or female is never shown");
 assert.equal(rowFacts({administrativeSex:null}),"");assert.equal(rowFacts(null),"");
});
