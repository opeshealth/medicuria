// A quantity on the pharmacy pages is written as staff read it, never as the record holds it (6.0000 UNIT).
import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import {otherRuleWords,otherUnitWords,quantityWords,sameUnit} from "../apps/web/lib/pharmacy/quantity-words.mjs";
test("the amount loses its empty decimals and the unit is a word",()=>{
 assert.equal(quantityWords("6.0000","UNIT","en"),"6 units");assert.equal(quantityWords("1.0000","UNIT","en"),"1 unit");
 assert.equal(quantityWords("6.0000","UNIT","fr"),"6 unités");assert.equal(quantityWords("2.5000","ML","fr"),"2,5 ml");
 assert.equal(quantityWords(0,"BOX","en"),"0 boxes");assert.equal(quantityWords("3","strip","en"),"3 strip","an unknown unit stays as written");
});
test("no quantity is no text, never a zero",()=>{for(const q of [null,undefined,""," "])assert.equal(quantityWords(q,"UNIT","en"),"");});
test("no pharmacy page puts the raw unit code beside a quantity, and a full expiry date is a hospital date",()=>{
 const read=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8");
 for(const f of ["pharmacy/drawn/PharmacyDrawnPages.tsx","pharmacy/PharmacyDetailPages.tsx","dashboards/diagnostics/DiagnosticsDashboard.tsx"])
  assert.doesNotMatch(read(f),/\{(?:s|show|qty)\((?:r|d|c|b|x|w)\.(?:quantity|available)\)\} \{(?:s|show)\(\w\.unit\)\}/,f);
 assert.doesNotMatch(read("pharmacy/drawn/PharmacyDrawnPages.tsx"),/<span>\{s\(b\.expiryDate\)|"Expire[sd] ","[^"]+"\)\+s\(b\.expiryDate\)/);
});
test("the pharmacy home asks for the cover only when the job may read billing",()=>{
 const home=readFileSync(new URL("../apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx",import.meta.url),"utf8");
 assert.match(home,/const mayCover=useMayRead\("billing"\);\s*const coverRef=mayCover&&/);assert.match(home,/\{mayCover&&<><button type="button" className=\{ph\.phCnps\}/);
});
test("the interaction list shows words, not the codes of the record",()=>{
 const page=readFileSync(new URL("../apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(page,/IX_(?:SEV|ACT)\.map\(v=><option key=\{v\} value=\{v\}>\{v\}/);assert.doesNotMatch(page,/text=\{p\.severity\}|,p\.action,/);
});
test("a pharmacy rule is decided with its own words on the form, and only offered to the pharmacist",()=>{
 const page=readFileSync(new URL("../apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx",import.meta.url),"utf8");
 assert.match(page,/<p><b>\{r\.rule\}<\/b><\/p>\{r\.status==="PROPOSED"/);assert.match(page,/r\.configId&&!technician\?<B/);
 assert.match(page,/quantityWords\(b\.maxDispenseQuantity,b\.unit,lang\)/,"at most 500 units, not 500 UNIT");
});
test("one batch is written as one batch",()=>{
 assert.match(readFileSync(new URL("../apps/web/components/pharmacy/PharmacyStockPages.tsx",import.meta.url),"utf8"),/all\.length===1\?y\.batchWord:y\.batchesWord/);
});
test("a batch in another unit is not offered as stock, and the drawer says what to do",()=>{
 assert.equal(sameUnit("TABLET","UNIT"),false);assert.equal(sameUnit("unit","UNIT"),true);assert.equal(sameUnit("",null),true,"an unwritten unit hides nothing");
 assert.equal(otherUnitWords("E-A1","TABLET","UNIT","en"),"Batch E-A1 is recorded in tablets, the prescription in units. It cannot be given. Take it out of stock, then receive it again in units.");
 assert.match(otherUnitWords("E-A1","TABLET","UNIT","fr"),/enregistré en comprimés, l’ordonnance en unités/);
 const drawer=readFileSync(new URL("../apps/web/components/pharmacy/drawn/dispense.tsx",import.meta.url),"utf8");
 assert.match(drawer,/onShelf\(b\)&&sameUnit\(b\.unit,row\.unit\)/);assert.match(drawer,/noStock=otherRule\?otherRuleWords\(s\(row\.unit\),ruleUnit,lang\):otherUnit\?otherUnitWords/);
 assert.match(drawer,/if\(!fefo\|\|otherRule\)return setErr\(noStock\)/,"nothing is reserved when the rule counts another unit");
});
test("a prescription in another unit than the medicine's rule names the doctor, never the stock",()=>{
 assert.equal(otherRuleWords("TABLET","UNIT","en"),'The prescription is written in tablets, this medicine is counted in units. It cannot be given like this. Press "Ask the doctor": the doctor stops it and writes it again in units.');
 assert.match(otherRuleWords("TABLET","UNIT","fr"),/écrite en comprimés, ce médicament est compté en unités/);
});
test("a new batch is offered only in the unit of the medicine's rule",()=>{
 const page=readFileSync(new URL("../apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx",import.meta.url),"utf8");
 assert.match(page,/forBatch=governed\?units\.filter\(\(\[v\]\)=>v===governed\):units/);assert.equal((page.match(/orBatch\.map\(/g)??[]).length,2);
});
test("the birth date in a drawer's title is a day, without a time zone",()=>{
 const data=readFileSync(new URL("../apps/web/components/pharmacy/drawn/data.ts",import.meta.url),"utf8");
 assert.match(data,/showDay\(s\(v\?\.dateOfBirth\)\)/);assert.doesNotMatch(data,/dateOfBirth\),\{part:"date",utc:true\}/);
});
test("a check left open after its stock was freed is explained, not shown as a code",()=>{
 const src=readFileSync(new URL("../apps/web/components/pharmacy/drawn/dispense.tsx",import.meta.url),"utf8");
 assert.match(src,/release_quantity_exceeded:\["An earlier check of this medicine is still open/);
});
test("counselling topics are words, and a refused return shows that it was refused",()=>{
 const src=readFileSync(new URL("../apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx",import.meta.url),"utf8");
 assert.match(src,/cell:c=>topicWord\(c\.topic,say\)/);
 const waste=src.slice(src.indexOf('label={say("Returns & Waste","Retours et pertes")}'));
 assert.match(waste.slice(0,1500),/text=\{word\(lang,moveState\(m\)\)\}/);
});
