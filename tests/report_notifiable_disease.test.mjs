import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {conditionFor,diagnosisSource} from "../apps/web/lib/programmes/notifiable.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const list=[{id:"1",code:"IDSR-CHOLERA",status:"ACTIVE",icdPrefixes:["A00"]},{id:"2",code:"IDSR-MEASLES",status:"DRAFT",icdPrefixes:["B05"]},{id:"3",code:"OWN",status:"ACTIVE"}];
test("a recorded diagnosis is recognised by its ICD-10 code, only against approved conditions",()=>{
 assert.equal(conditionFor("A00.9",list)?.id,"1");assert.equal(conditionFor("a009",list)?.id,"1");assert.equal(conditionFor("A00",list)?.id,"1");
 assert.equal(conditionFor("A01.0",list),null);assert.equal(conditionFor("B05.9",list),null,"a draft is not in force");assert.equal(conditionFor("",list),null);
 assert.equal(diagnosisSource("AB-1"),"diagnosis:ab-1");
});
test("the consultation offers the report, and the shipped list is reachable from the browser",()=>{
 assert.match(read("apps/web/components/consultation/ConsultationOverview.tsx"),/<ReportDisease lang=/);
 assert.match(read("apps/web/lib/programmes/proxy-policy.ts"),/sur\/conditions\/shipped-list/);
 assert.match(read("contracts/openapi/medicuria-programmes-v1.yaml"),/\/sur\/conditions\/shipped-list:/);
});
