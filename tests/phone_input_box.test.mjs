// The one phone box (owner, 28 December 2026): the hospital's dialling code before the number, "Other" for another country, and a saved number
// that nobody touched is never rewritten. Drawn in a real DOM with the harness of the reception tests.
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {load,mount,change,h} from "./one_press_harness.mjs";

const {PhoneInput}=load("apps/web/components/ui/PhoneInput.tsx");
const {useState}=createRequire(new URL("../apps/web/package.json",import.meta.url))("react");
async function box(start,lang="en"){
 const sent=[];
 function Page(){const [v,setV]=useState(start);return h("label",null,"Phone",h(PhoneInput,{id:"ph",lang,value:v,required:true,"aria-invalid":true,"data-hook":"x",onValueChange:x=>{sent.push(x);setV(x);}}));}
 const page=await mount(h(Page));
 const input=()=>document.querySelector("#ph"),code=()=>document.querySelector("[data-phone-code]"),wrap=()=>document.querySelector("[data-phone-input]");
 return {sent,input,code,wrap,close:page.close};
}

test("the number box keeps the id, is first in the page, and the code stands in the same box",async()=>{
 const b=await box("");
 assert.equal(b.input().type,"tel");assert.equal(b.input().required,true);assert.equal(b.input().getAttribute("aria-invalid"),"true");assert.equal(b.input().dataset.hook,"x");
 assert.equal(b.wrap().querySelector("input,select"),b.input(),"a label around the field names the number, not the code");
 assert.equal(b.code().tagName,"SELECT");assert.equal(b.code().getAttribute("aria-label"),"Country code");
 assert.deepEqual([...b.code().options].map(o=>o.textContent),["+237","Other"]);assert.equal(b.code().value,"code");
 assert.equal(b.wrap().dataset.phoneInput,"code");
});

test("a national number is saved with the code; the typed digits stay in the box",async()=>{
 const b=await box("");await change(b.input(),"677112233");
 assert.deepEqual(b.sent,["+237 677112233"]);assert.equal(b.input().value,"677112233");
});

test("a pasted full number of the hospital's country gives up its code",async()=>{
 for(const pasted of ["+237 677 11 22 33","00237677112233","+237677112233"]){
  const b=await box("");await change(b.input(),pasted);
  assert.equal(b.sent.at(-1),"+237 677112233",pasted);assert.equal(b.code().value,"code");assert.ok(!b.input().value.includes("237"),pasted);
  await b.close();
 }
});

test("a number of another country moves the box to Other and is saved as typed",async()=>{
 const b=await box("");await change(b.input(),"+33612345678");
 assert.equal(b.sent.at(-1),"+33612345678");assert.equal(b.code().value,"other");assert.equal(b.input().value,"+33612345678");assert.equal(b.wrap().dataset.phoneInput,"other");
});

test("Other is chosen by hand: the whole number is typed, and + is added to it",async()=>{
 const b=await box("");await change(b.code(),"other");
 assert.equal(b.code().value,"other");assert.deepEqual(b.sent,[],"nothing is saved for an empty box");
 await change(b.input(),"33612345678");assert.equal(b.sent.at(-1),"+33612345678");
});

test("a number saved before the code existed is shown as it is and is not rewritten until somebody edits it",async()=>{
 const b=await box("677112233");
 assert.equal(b.input().value,"677112233");assert.equal(b.code().value,"code");assert.deepEqual(b.sent,[]);
 await change(b.input(),"677112234");assert.deepEqual(b.sent,["+237 677112234"]);
});

test("a saved number with the code is shown without it; one of another country opens under Other",async()=>{
 const own=await box("+237 677112233");assert.equal(own.input().value,"677112233");assert.equal(own.code().value,"code");assert.deepEqual(own.sent,[]);await own.close();
 const far=await box("+33 6 12 34 56 78");assert.equal(far.input().value,"+33 6 12 34 56 78");assert.equal(far.code().value,"other");assert.deepEqual(far.sent,[]);
});

test("French words",async()=>{
 const b=await box("","fr");
 assert.equal(b.code().getAttribute("aria-label"),"Indicatif du pays");assert.deepEqual([...b.code().options].map(o=>o.textContent),["+237","Autre"]);
});
