// A new hospital can prescribe "at once" and "a single dose": the usual lists fill in the import form and the rule package; nothing is published by itself.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {USUAL_LISTS,usualCodeRefs,usualCsv,usualList} from "../apps/web/lib/content/usual-lists.mjs";
import {frequencyWords} from "../apps/web/lib/consultation/prescription-paper.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("the times of day hold at once and a single dose, in English and French",()=>{
 const by=Object.fromEntries(USUAL_LISTS.frequencies.map(([c,en,fr])=>[c,[en,fr]]));
 assert.deepEqual(by.STAT,["at once, a single dose","immédiatement, dose unique"]);assert.deepEqual(by.ONCE,["a single dose","dose unique"]);
});
test("the clinical service turns every usual time into dose times, and the printed prescription has words for each",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/medication/DoseTimes.java");
 for(const [code] of USUAL_LISTS.frequencies){
  if(!/^EVERY_\d+_HOURS$/.test(code))assert.ok(java.includes(`"${code}"`),code);
  assert.notEqual(frequencyWords(code,"fr"),code,code);
 }
});
test("codes are unique, both languages are present and a comma in a word stays in one column",()=>{
 for(const [kind,list] of Object.entries(USUAL_LISTS)){
  assert.equal(new Set(list.map(x=>x[0])).size,list.length,kind);
  for(const x of list)assert.ok(x.length===3&&x.every(Boolean),String(x));
 }
 assert.match(usualCsv("frequencies"),/^STAT,ACTIVE,"at once, a single dose","immédiatement, dose unique"$/m);
});
test("only a list of units, routes or times is offered, and a package uses published lists only",()=>{
 assert.equal(usualList("urn:hospital:frequencies"),"frequencies");assert.equal(usualList("urn:hospital:allergens"),null);assert.equal(usualList(null),null);
 const {codeRefs,dependsOn,missing}=usualCodeRefs([{systemUri:"urn:h:units",effectiveVersion:{id:"1"}},{systemUri:"urn:h:frequencies",effectiveVersion:{id:"2"}},{systemUri:"urn:h:routes",effectiveVersion:null}]);
 assert.deepEqual(dependsOn,["urn:h:units","urn:h:frequencies"]);assert.deepEqual(missing,["routes"]);
 assert.ok(codeRefs.some(x=>x.kind==="FREQUENCY"&&x.code==="STAT"));assert.ok(!codeRefs.some(x=>x.kind==="ROUTE"));
 assert.equal(usualCodeRefs(null).codeRefs.length,0);
});
test("the demo offers the same times",()=>assert.match(read("deploy/synthetic/e2e/seed-demo-clinical-config.mjs"),/codes: USUAL_LISTS\.frequencies/));
