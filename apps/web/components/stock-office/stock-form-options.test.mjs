// Run: node --test apps/web/components/stock-office/stock-form-options.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {OPTION_SOURCES,settingOptions,toOptions} from "./stock-form-options.ts";

test("options come from service rows, unique, never invented",()=>{
 const I="33333333-3333-4333-8333-333333333333";
 assert.deepEqual(toOptions("batches",[{itemId:I,bin:"B1",sku:"G1",lot:"L1",expiryDate:"2027-01-01"},{itemId:I,bin:"B1",lot:"L1"},{lot:"L2"}]),[[I+"|B1|L1","G1 · L1 · B1 · 2027-01-01"]]);
 assert.deepEqual(toOptions("departments",[{unitCode:"WARD-A",en:"Ward A"}]),[["WARD-A","Ward A"]]);
 // A French screen names the department and the kit in French; the English name stands in when there is none.
 assert.deepEqual(toOptions("departments",[{unitCode:"WARD-A",en:"Ward A",fr:"Service A"},{unitCode:"W2",en:"Ward B"}],false,true),[["WARD-A","Service A"],["W2","Ward B"]]);
 assert.deepEqual(toOptions("kits",[{kitId:"k1",nameEn:"Dressing",nameFr:"Pansement"}],false,true),[["k1","Pansement"]]);
 assert.deepEqual(toOptions("staff",[{actorId:"a-1",label:"STAFF-1"}]),[["a-1","STAFF-1"]]);
 assert.deepEqual(toOptions("stores",[{formId:"f1",fields:"{\"n\":\"Main store\"}"},{formId:"f2",fields:"bad"}]),[["f1","Main store"]]);
 assert.deepEqual(toOptions("departments",[{x:1}]),[]);
 assert.deepEqual(toOptions("nowhere",[{x:1}]),[]);
 assert.deepEqual(toOptions("items","nope"),[]);
 for(const s of Object.values(OPTION_SOURCES))assert.ok(/^M2[12]\//.test(s.path));
});

test("the hospital's own lists fill the return and the supplier paper; an unread list gives none",()=>{
 const settings=[{key:"return_reasons",value:[{code:"BROKEN",en:"Broken",fr:"Cassé"}]},{key:"supplier_document_kinds",value:[{code:"REGISTRATION",en:"Registration",fr:"Immatriculation"},{code:"HYGIENE",en:"Hygiene paper",fr:"Certificat d’hygiène"}]}];
 assert.deepEqual(settingOptions("return-reasons",settings,true),[["BROKEN","Cassé"]]);
 // Tax and quality papers are not offered: the hospital took their kinds out of the list.
 assert.deepEqual(settingOptions("document-kinds",settings),[["Business registration","Business registration"],["HYGIENE","Hygiene paper"]]);
 assert.equal(settingOptions("return-reasons",[]),null);assert.equal(settingOptions("return-reasons",undefined),null);
});
