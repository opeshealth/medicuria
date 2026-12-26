// A changed medicine carries its own dose and quantity to the label and the ward; a name on the fixed controlled list is never "not controlled"; the stop after changed
// safety data ends when the new check passes; the form says when nothing limits a dose; one interaction list, and its reasons stay.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CONTROLLED_NAMES,isControlledName} from "../apps/web/lib/pharmacy/controlled-names.mjs";
import {asGiven,changeBody,changeMissing,newDoseWords} from "../apps/web/lib/pharmacy/changed-medicine.mjs";
import {doseLine} from "../apps/web/lib/pharmacy/dose-line.mjs";
import {controlProposal} from "../apps/web/lib/clinical/first-day-setup.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const PHARMACY="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",CLINICAL="services/clinical-core/src/main/java/org/medicuria/medication/";
const rx={dose:{value:"1",unitCode:"TABLET"},route:"ORAL",frequency:"TDS",duration:{value:"5",unitCode:"DAY"}};

test("a change is not proposed without the dose, its unit and the quantity",()=>{
 assert.equal(changeMissing({dose:"1",unit:"TABLET",quantity:"5"},"en"),"");
 for(const gap of [{dose:""},{unit:""},{quantity:""},{dose:"0"},{quantity:"abc"}])for(const lang of ["en","fr"])assert.ok(changeMissing({dose:"1",unit:"TABLET",quantity:"5",...gap},lang));
 assert.deepEqual(changeBody("B"," Out of stock ",{dose:"0.5",unit:"TABLET",quantity:"5"}),{substituteProductCode:"B",reason:"Out of stock",doseValue:"0.5",doseUnitCode:"TABLET",quantity:"5"});
});
test("the label prints the dose of the medicine given, never the old one",()=>{
 const changed={substitutionId:"x",newDoseValue:"0.5000",newDoseUnitCode:"TABLET"};
 assert.match(doseLine(asGiven(rx,changed),"en"),/^0\.5 tablet/);
 assert.doesNotMatch(doseLine(asGiven(rx,changed),"en"),/^1 tablet/);
 assert.match(doseLine(asGiven(rx,{substitutionId:"x"}),"en"),/not stated/,"a change without a dose never prints the prescribed one");
 assert.equal(doseLine(asGiven(rx,{substitutionId:null}),"en"),doseLine(rx,"en"));
 assert.equal(asGiven(null,changed),null);
 assert.equal(newDoseWords({approvedDoseValue:"2.0000",approvedDoseUnitCode:"MG"},"fr"),"2 mg");
 assert.equal((read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx").match(/doseLine\(asGiven\(how\.data,x\),"(fr|en)"\)/g)??[]).length,2);
});
test("the pharmacy asks for the dose and the ward is told of the medicine given",()=>{
 assert.match(read(PHARMACY+"DispenseService.java"),/substitution_dose_required/);
 assert.match(read(PHARMACY+"HttpReleaseAuthority.java"),/"productGiven"/);
 assert.match(read(CLINICAL+"MedicationDoses.java"),/medication_given_product/);
 const schema=JSON.parse(read("contracts/openapi/medicuria-m13-pharmacy-v1.json")).paths["/api/v1/pharmacy/orders/{order}/substitutions"].post.requestBody.content["application/json"].schema;
 for(const f of ["doseValue","doseUnitCode","quantity"])assert.ok(schema.required.includes(f),f);
});
test("the ward, the pharmacy and the imports use the same fixed list",()=>{
 const sql=read("services/clinical-core/db/migration/V1390__m08_m09_doses_controlled_and_second_person.sql"),body=/FUNCTION medication_controlled_names\(\)[\s\S]*?\$n\$([\s\S]*?)\$n\$/.exec(sql)[1];
 const words=t=>[...t.matchAll(/['"]([a-z]+)['"]/g)].map(m=>m[1]).sort(),java=read(PHARMACY+"ControlledNames.java");
 const want=[...CONTROLLED_NAMES].sort();
 assert.equal(want.length,60);
 assert.deepEqual(words(body),want);
 assert.deepEqual(words(/WORDS=List\.of\(([\s\S]*?)\);/.exec(java)[1]),want);
});
test("a controlled name is never proposed or imported as not controlled",()=>{
 for(const n of ["MORPHINE 10MG INJ","Péthidine","Paracetamol + codéine"])assert.ok(isControlledName(n),n);
 for(const n of ["Paracetamol","Tramadol 50 mg","Diazepam",null])assert.ok(!isControlledName(n),String(n));
 const entry={id:"a",productCode:"M",productDisplayEn:"Morphine",productDisplayFr:"Morphine"};
 assert.deepEqual({...controlProposal(entry,{controlled:false,maxQty:"10"}).body.body},{controlled:true,witnessRequired:true,maxDispenseQuantity:"10",unit:"UNIT"});
 assert.equal(controlProposal({...entry,productDisplayEn:"Paracetamol",productDisplayFr:"Paracétamol"},{controlled:false,maxQty:"10"}).body.body.controlled,false);
 assert.equal(controlProposal(entry,{controlled:undefined,maxQty:"10"}),null,"every medicine is still classified by a person");
 for(const f of ["padre-pio-medicines.mjs","formulary-cm-demo.mjs"]){const t=read("deploy/synthetic/import/"+f);assert.match(t,/isControlledName\(/);assert.doesNotMatch(t,/controlled: false/);}
 assert.match(read(PHARMACY+"ConfigService.java"),/controlled_by_name/);
});
test("the form says when nothing limits the dose, and only then",()=>{
 const t=read("apps/web/components/medication/RoutePicker.tsx");
 assert.match(t,/doseLimit===false&&/);assert.match(t,/No dose limit exists for this medicine/);assert.match(t,/Aucune limite de dose n’existe/);
 assert.match(read(CLINICAL+"MedicationJdbc.java"),/"doseLimit",r\.doseLimit\(\)/);
});
test("a passed new check lifts the stop and tells the pharmacy; nothing else does",()=>{
 const sql=read("services/clinical-core/db/migration/V1516__m08_stop_lifted_after_the_new_check.sql");
 assert.match(sql,/OLD\.reason_code <> 'SAFETY_REVISION_ADVANCED'/);assert.match(sql,/medication_release_handovers/);
 assert.match(read(CLINICAL+"MedicationJdbc.java"),/liftStops\(/);
 assert.match(read(PHARMACY+"FeedRelay.java"),/LIFT/);
 assert.ok(JSON.parse(read("contracts/openapi/medicuria-m13-pharmacy-v1.json")).paths["/api/v1/pharmacy/feed/stop-lifts"]);
});
test("a new version of the interaction list keeps the reasons, and there is one list only",()=>{
 for(const f of ["drawn/PharmacyDrawnPages.tsx","PharmacyStockPages.tsx"]){const t=read("apps/web/components/pharmacy/"+f);assert.doesNotMatch(t,/overrideReasonCodes:\[\]/,f);assert.equal((t.match(/overrideReasonCodes:reasons/g)??[]).length,2,f);}
 const t=read("apps/web/components/pharmacy/MedicineReferenceForms.tsx");
 assert.doesNotMatch(t,/<option value="INTERACTION"/);assert.match(t,/interactionListHref\(\)/);assert.match(t,/the safety check does not use them/);
});
