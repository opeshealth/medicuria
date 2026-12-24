/**
 * "Prescribe again" fills the form from an earlier order with today's approved version; a medicine no longer approved must be chosen
 * anew.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {prescribeAgain} from "../apps/web/lib/medication/prescribe-again.mjs";

const id="11111111-1111-4111-8111-111111111111";
const order={formularyEntryId:id,formularyVersion:1,dose:{value:"5",unitSystem:"U",unitCode:"MG"},route:{system:"R",code:"ORAL"},frequency:{system:"F",code:"OD"},asNeeded:false,
 duration:{value:"30",unitSystem:"U",unitCode:"DAY"},dispenseQuantity:{value:"30",unitSystem:"U",unitCode:"TABLET"},indicationText:"High blood pressure",weight:{value:"70",unitSystem:"U",unitCode:"kg"}};
test("the form is filled from the earlier prescription, with the version approved today",()=>{
 const {found,form}=prescribeAgain(order,[{id,versionNo:3,formulation:"TABLET"}]);
 assert.equal(found,true);
 assert.deepEqual([form.entry,form.version,form.dose,form.routeCode,form.freqCode,form.duration,form.qty,form.qtyUnit,form.indication],[id,"3","5","ORAL","OD","30","30","TABLET","High blood pressure"]);
 assert.ok(!("weight" in form));
});
test("a medicine that is no longer approved is chosen again",()=>{
 const {found,form}=prescribeAgain(order,[{id:"22222222-2222-4222-8222-222222222222",versionNo:1}]);
 assert.equal(found,false);
 assert.deepEqual([form.entry,form.version,form.routeCode,form.dose],["","","","5"]);
});
test("an unread order fills nothing",()=>assert.equal(prescribeAgain(null,null).form.dose,""));
