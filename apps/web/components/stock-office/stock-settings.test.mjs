// Run: node --test apps/web/components/stock-office/stock-settings.test.mjs
// The reasons of a correction, the cold limits, the count plan and the recount hint follow the hospital's M22 settings.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {coldHeading,coldLimits,reasonChoices,storageWords} from "./stock-settings.ts";
import {wireFor,wireRequest} from "./stock-form-wiring.ts";

const ID="33333333-3333-4333-8333-333333333333",CMD="44444444-4444-4444-8444-444444444444";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const list=version=>[{key:"adjustment_reasons",version,value:[{code:"LEAK",en:"Leak",fr:"Fuite"},{code:"COUNT_VARIANCE",en:"Count variance",fr:"Écart de comptage"}]}];
const limits=(min,max,freezer)=>[{key:"cold_chain_min_celsius",value:min},{key:"cold_chain_max_celsius",value:max},{key:"cold_chain_freezer_celsius",value:freezer}];

test("the hospital's own reasons are offered once it saved a list; before that, or unread, the drawn ones stay",()=>{
 for(const s of [null,[],list(0)])for(const f of ["adjustments/newadj","stock-counts/countok"])assert.equal(reasonChoices(f,s,false),null);
 assert.deepEqual(reasonChoices("adjustments/newadj",list(1),true),[["LEAK","Fuite"]],"the difference of a count is refused there");
 assert.deepEqual(reasonChoices("stock-counts/countok",list(1),false),[["No difference","No difference"],["LEAK","Leak"],["COUNT_VARIANCE","Count variance"]]);
 assert.equal(reasonChoices("disposal/dspok",list(1),false),null);
});
test("a reason of the hospital is sent by its code, with the direction the person chose",()=>{
 const send=v=>wireRequest(wireFor("adjustments","newadj"),"",{lot:ID+"|B1|L1",q:"2",note:"pipe burst",...v},{},CMD);
 assert.equal(send({why:"LEAK",dir:"DECREASE"}).body.reasonCode,"LEAK");
 assert.equal(send({why:"GIFT",dir:"INCREASE"}).body.direction,"INCREASE");
 assert.equal(send({why:"Theft"}).body.reasonCode,"LOST","the drawn reason still works");assert.equal(send({why:"Found"}).body.direction,"INCREASE");
 assert.equal(send({why:""}),"reason_required");
 assert.equal(wireRequest(wireFor("stock-counts","countok"),ID,{code:"LEAK"},{},CMD).body.reasonCode,"LEAK");
 assert.equal(wireRequest(wireFor("stock-counts","countok"),ID,{code:"No difference"},{},CMD).body.reasonCode,"NO_DIFFERENCE");
});
test("the cold chain words name the limits in force, or none when they cannot be read",()=>{
 const own=coldLimits(limits(3,7,-25));
 assert.equal(coldHeading(coldLimits(limits(2,8,-20)),false),"Cold room must stay between 2 and 8 °C (setting)");
 assert.match(coldHeading(own,true),/entre 3 et 7 °C/);assert.equal(coldLimits(null),null);assert.equal(coldLimits(limits(null,8,-20)),null);
 assert.doesNotMatch(coldHeading(null,false),/\d/);
 assert.equal(storageWords("Cold 2 to 8 °C",own,false),"Cold 3 to 7 °C");assert.equal(storageWords("Frozen -20 °C or colder",own,true),"Congelé -25 °C ou moins");
 assert.equal(storageWords("Cold 2 to 8 °C",null,true),"Froid");assert.equal(storageWords("Locked cupboard",own,true),"Locked cupboard");
 const drawn=read("./stock-forms-generated.ts");for(const w of ["Cold 2 to 8 °C","Frozen -20 °C or colder"])assert.ok(drawn.includes(`"${w}"`),w);
});
test("the count plan shows the days and what is due, and a large difference suggests a recount without stopping the approval",()=>{
 const live=read("./StockLivePages.tsx"),forms=read("./StockDrawnForms.tsx");
 assert.match(live,/r\.frequencyDays/);assert.match(live,/r\.everCounted===true&&r\.due!==true\?""/);
 assert.match(live,/recount:r=>r\.recountSuggested===true&&\(alone\|\|/,"a counter is not told of the difference of their own count");
 assert.match(forms,/form\.id==="countok"&&row\?\.recountSuggested===true/);assert.match(read("./StockDetailPages.tsx"),/recountSuggested === true && <Line>/);
});
