// The laboratory's test list: what is shown, printed and exported, and what a proposal changes.
// Run: node --test apps/web/lib/lab/test-list.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {changesOf,criticalText,csvOf,criticalLeftBehind,withoutCritical,listTable,matchesTest,pageOf,rangeText,testLines} from "./test-list.ts";

const FBC={testCode:"FBC",display:"Numération formule sanguine",specimenTypeCode:"EDTA",sectionCode:"HEMA",readyInMinutes:120,requiredAnalytes:["HB","PLT"]};
const HIV={testCode:"HIV",display:"=HIV screening",specimenTypeCode:"EDTA",requiredAnalytes:["HIV12"]};
const REFS=[{testCode:"FBC",analyteCode:"HB",unit:"g/dL",lowerBound:"12.0",upperBound:"17.0"},{testCode:"FBC",analyteCode:"PLT",unit:"G/L",upperBound:"400"}];
const CRITS=[{testCode:"FBC",analyteCode:"HB",unit:"g/dL",lowerBound:"7.0",upperBound:"20"}];
const INPUT={tests:[FBC,HIV],refs:REFS,crits:CRITS,prices:new Map([["FBC",{text:"4,000 XAF",amount:"4000",currency:"XAF"}]]),word:x=>x,ready:r=>r.readyInMinutes?"2 h":"—",lang:"en"};

test("a range with one bound says which side it limits",()=>{
 assert.equal(rangeText(REFS[0]),"12.0–17.0");assert.equal(rangeText(REFS[1]),"≤ 400");assert.equal(rangeText({lowerBound:"3"}),"≥ 3");assert.equal(rangeText({}),"—");
});
test("every result line of a test is given, also one without a range",()=>{
 assert.deepEqual(testLines(FBC,REFS,CRITS).map(l=>[l.analyte,l.unit,l.ref?.upperBound,l.crit?.upperBound]),[["HB","g/dL","17.0","20"],["PLT","G/L","400",undefined]]);
 assert.deepEqual(testLines(HIV,REFS,CRITS).map(l=>[l.analyte,l.unit,l.ref]),[["HIV12","",undefined]]);
});
test("a line with ranges in two units shows both: neither is hidden",()=>{
 const two=[...REFS,{testCode:"FBC",analyteCode:"HB",unit:"g/L",lowerBound:"120",upperBound:"170"}];
 assert.deepEqual(testLines(FBC,two,CRITS).map(l=>l.analyte+" "+l.unit),["HB g/dL","HB g/L","PLT G/L"]);
});
test("search finds a test by code, name without accents, or result line",()=>{
 for(const q of ["fbc","numeration","PLT",""])assert.ok(matchesTest(FBC,q),q);
 assert.ok(!matchesTest(FBC,"malaria"));
});
test("pages together hold every row, and a page past the end shows the last one",()=>{
 const all=Array.from({length:114},(_,i)=>i),seen=[0,1,2].flatMap(p=>pageOf(all,p,50).rows);
 assert.deepEqual(seen,all);assert.deepEqual(pageOf(all,9,50),{rows:all.slice(100),page:2,pages:3,from:101,to:114});
 assert.deepEqual(pageOf([],0,50),{rows:[],page:0,pages:1,from:0,to:0});
});
test("the list with ranges has one row per result line, with prices one row per test",()=>{
 const both=listTable({...INPUT,columns:"both"});
 assert.equal(both.rows.length,3);assert.ok(both.rows.every(r=>r.length===both.head.length));
 assert.deepEqual(both.rows[1].slice(0,2),["",""],"the test is written once on paper");
 const prices=listTable({...INPUT,columns:"prices"});
 assert.equal(prices.rows.length,2);assert.ok(prices.rows[0].includes("4,000 XAF"));assert.ok(!prices.head.includes("Normal range"));
 const ranges=listTable({...INPUT,columns:"ranges"});
 assert.ok(!ranges.head.includes("Price"));assert.ok(ranges.rows[0].includes("12.0–17.0"));
});
test("the list says when a result is critical, and names every line without a critical limit",()=>{
 const t=listTable({...INPUT,columns:"ranges"}),at=t.head.indexOf("Critical when");
 assert.deepEqual(t.rows.map(r=>r[at]),["<7.0 or >20","No critical limits set","No critical limits set"]);
 assert.equal(listTable({...INPUT,columns:"ranges",lang:"fr"}).rows[0][at],"<7.0 ou >20");
 assert.equal(criticalText({upperBound:"20"},"or"),">20");
 assert.ok(!listTable({...INPUT,columns:"ranges",crits:null}).head.includes("Critical when"),"limits that could not be read are not called missing");
 assert.ok(!listTable({...INPUT,columns:"prices"}).head.includes("Critical when"));
});
test("a test is without critical limits while one of its lines has none in its unit",()=>{
 assert.equal(withoutCritical(FBC,REFS,CRITS),true);
 assert.equal(withoutCritical({...FBC,requiredAnalytes:["HB"]},REFS,CRITS),false);
 assert.equal(withoutCritical({...FBC,requiredAnalytes:["HB"]},REFS,[{...CRITS[0],unit:"g/L"}]),true,"a limit in another unit protects nobody");
});
test("the file repeats the test on every row and gives the price as a number with its currency",()=>{
 const t=listTable({...INPUT,columns:"both",file:true});
 assert.equal(t.rows[1][0],"FBC");
 assert.equal(t.rows[0][t.head.indexOf("Price")],"4000");assert.equal(t.rows[0][t.head.indexOf("Currency")],"XAF");
 assert.equal(t.rows[2][t.head.indexOf("Price")],"","no price is empty, never zero");
});
test("the file opens in Excel with accents and never runs a formula",()=>{
 const csv=csvOf(["Analyse"],[["=1+1"],[" @x"],["\tcmd"],['é "q"'],["-5"],["-5–5"]],";");
 assert.ok(csv.startsWith("\uFEFF"));
 assert.deepEqual(csv.slice(1).split("\r\n"),['"Analyse"','"\'=1+1"','"\' @x"','"\'\tcmd"','"é ""q"""','"-5"','"\'-5–5"']);
});
test("the approver sees the old and the new value, also when the unit changes",()=>{
 const now={kind:"REFERENCE_INTERVAL",testCode:"FBC",analyteCode:"HB",unit:"g/dL",lowerBound:"12.0",upperBound:"17.0"};
 assert.deepEqual(changesOf({...now,upperBound:"16"},[now]),[{field:"range",from:"12.0–17.0",to:"12.0–16"}]);
 assert.deepEqual(changesOf({...now,unit:"g/L",lowerBound:"120",upperBound:"170"},[now]).map(c=>c.field),["unit","range"]);
 assert.equal(changesOf({...now,analyteCode:"NEW"},[now]),null,"nothing to compare with: it is new");
 const t={kind:"TEST",...FBC};
 assert.deepEqual(changesOf({...t,readyInMinutes:60,requiredAnalytes:["HB"]},[t]),[{field:"analytes",from:"HB, PLT",to:"HB"},{field:"readyIn",from:"120",to:"60"}]);
});
test("a new unit without a critical limit in that unit is told: such results raise no critical alert",()=>{
 assert.equal(criticalLeftBehind({testCode:"FBC",analyteCode:"HB",unit:"g/L"},CRITS)?.unit,"g/dL");
 assert.equal(criticalLeftBehind({testCode:"FBC",analyteCode:"HB",unit:"g/dL"},CRITS),null);
 assert.equal(criticalLeftBehind({testCode:"FBC",analyteCode:"PLT",unit:"x"},CRITS),null);
});
