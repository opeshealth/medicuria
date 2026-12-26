// A refused maternity value is named to the midwife, with the limits the service itself uses; and no ward text sends staff to a place that is not there.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const client=read("apps/web/lib/maternity/client.ts"),java=read("services/clinical-core/src/main/java/org/medicuria/nursing/MaternityJdbc.java"),rules=read("services/clinical-core/src/main/java/org/medicuria/nursing/MaternityRules.java");

test("every value the maternity forms can get wrong has its own words, in English and French",()=>{
 for(const code of ["invalid_blood_pressure","invalid_dilation","invalid_reading","invalid_pregnancy","invalid_visit","invalid_birth","invalid_check","invalid_time"]){
  assert.ok((java+rules).includes('"'+code+'"'),"the service no longer sends "+code);
  assert.match(client,new RegExp("\\n  "+code+':\\["[^"]+","[^"]+"\\]'),code);
 }
});

test("the limits in the words are the limits of the service",()=>{
 assert.match(java,/range\(fhr,0,260,"invalid_reading"\)/);assert.match(java,/range\(contractions,0,15,"invalid_reading"\)/);
 assert.match(client,/invalid_reading:\["[^"]*0 to 260[^"]*0 to 15/);
 assert.match(java,/range\(in\.weightGrams\(\),200,7000,"invalid_birth"\)/);assert.match(client,/invalid_birth:\["[^"]*200 to 7000 g/);
});

test("the maternity pages do not say that a birth is recorded somewhere else",()=>{
 const page=read("apps/web/components/wards-maternity/MaternityDrawn.tsx");
 assert.doesNotMatch(page,/not connected yet|Record the delivery on the obstetrics|The antenatal list above/);
 assert.match(page,/wardViewPath\("registers"\)/);
});
