// PATIENT SAFETY: the warning "NOT on the allergy list" belongs to the tab, not to the page that asked the questions.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allergiesLeft} from "../apps/web/lib/imaging/allergy-left.ts";
const web=f=>readFileSync(new URL("../apps/web/components/imaging-drawn/"+f,import.meta.url),"utf8");
const later=()=>{let done,fail;const answer=new Promise((a,b)=>{done=a;fail=b;});return {answer,done,fail};};
const tab=()=>new EventTarget(),asks=t=>!t.dispatchEvent(new Event("beforeunload",{cancelable:true}));

test("an answer that comes after the page was left is kept for the next page, and closing the tab asks meanwhile",async()=>{
 const t=tab(),store=allergiesLeft(t),save=later(),leave=store.watch(()=>assert.fail("this page is gone"));
 const end=store.follow("p1",save.answer,[],["Latex"]);assert.equal(asks(t),true);
 leave();save.done(["Latex"]);await end;
 assert.deepEqual(store.read(),[{patientId:"p1",what:["Latex"]}]);assert.equal(asks(t),true);
 store.close(store.read()[0]);assert.equal(store.read().length,0);assert.equal(asks(t),false);
});
test("two patients keep two warnings, a saved allergy none, and a save that breaks is said",async()=>{
 const store=allergiesLeft();
 await store.follow("p1",Promise.resolve([]),[],["Latex"]);assert.equal(store.read().length,0);
 await store.follow("p1",Promise.resolve([]),["Medicine (name not given)"],[]);await store.follow("p2",Promise.reject(new Error("x")),[],["Iodine"]);
 assert.deepEqual(store.read().map(x=>[x.patientId,x.what[0]]),[["p1","Medicine (name not given)"],["p2","Iodine"]]);
});
test("another person never reads it, also when the answer comes after they signed in; the same person keeps it",async()=>{
 const t=tab(),store=allergiesLeft(t,"reset",e=>e.same===true),save=later(),reset=same=>t.dispatchEvent(Object.assign(new Event("reset"),{same}));
 await store.follow("p1",Promise.resolve(["Latex"]),[],[]);reset(true);assert.equal(store.read().length,1);
 const end=store.follow("p2",save.answer,[],[]);reset(false);save.done(["Iodine"]);await end;
 assert.equal(store.read().length,0);assert.equal(asks(t),false);
});
test("every imaging page shows it and the form hands its save over",()=>{
 assert.match(web("ImagingShell.tsx"),/<AllergyLeftNotice\/>\{children\}/);assert.match(web("ImagingDrawnForms.tsx"),/allergyLeft\.follow\(patientId,saveToldAllergies\(/);
 assert.doesNotMatch(web("ImagingDrawnPages.tsx"),/setAllergyLeft|onAllergyMissing/);
});
