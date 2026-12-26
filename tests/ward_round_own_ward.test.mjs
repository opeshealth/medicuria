/** The ward round opens on the nurse's own ward; a frequency the hospital's rules do not name is refused in words that say so. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {startWard} from "../apps/web/lib/nursing/my-ward.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const wards=[{wardId:"a",occupied:2},{wardId:"b",occupied:1}];
test("the ward chosen last comes before the first ward with patients",()=>{
 const before=globalThis.window;let kept="B";
 globalThis.window={localStorage:{getItem:()=>kept}};
 try{assert.equal(startWard(wards),"b");kept="gone";assert.equal(startWard(wards),"a");}finally{globalThis.window=before;}
});
test("a nurse with no last ward still gets a ward: the first with patients, else the first, also when the device keeps nothing",()=>{
 const before=globalThis.window;
 try{
  for(const getItem of [()=>null,()=>{throw new Error("private mode");}]){
   globalThis.window={localStorage:{getItem}};
   assert.equal(startWard([{wardId:"a",occupied:0},{wardId:"b",occupied:1}]),"b");
   assert.equal(startWard([{wardId:"a",occupied:0},{wardId:"b",occupied:0}]),"a");
   assert.equal(startWard([]),"");   // the page then says that no ward is listed
  }
 }finally{globalThis.window=before;}
});
test("the bedside names the patient and the ward, and no width hides or cuts them",()=>{
 const x=read("apps/web/components/nursing/WardRound.tsx"),css=read("apps/web/components/nursing/ward-round.module.css");
 assert.match(x,/id="ward-round-patient" title=\{name\} sub=\{where/);
 const rules=css.split("}").filter(r=>/\.(head|titleBox|title|sub)\b/.test(r.split("{").at(-2)??""));
 assert.ok(rules.length>=4);for(const r of rules)assert.doesNotMatch(r,/display:none|ellipsis|nowrap|overflow:hidden/);
});
test("the ward round uses that rule and keeps the ward chosen under More",()=>{
 const x=read("apps/web/components/nursing/WardRound.tsx");
 assert.match(x,/\?\?startWard\(rows\)/);assert.match(x,/setWard\(w\.wardId\);saveWard\(w\.wardId\)/);
});
test("a prescription outside the hospital's rules is refused in its own words, English and French",()=>{
 const x=read("apps/web/components/consultation/ConsultationDrawers.tsx");
 assert.match(x,/o\.code==="invalid_order"\)\{setFeedback/);assert.match(x,/medicine rules do not accept this frequency/);assert.match(x,/n’acceptent pas encore cette fréquence/);
});
