/**
 * A diagnosis or laboratory result on the hospital's list proposes a report to the health authority. Only a person's press sends it.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {conditionFor,conditionForResult,diagnosisSource,maySuggest,resultSource} from "../apps/web/lib/programmes/notifiable.mjs";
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
test("a verified laboratory result proposes the report when it names an approved disease, never when it is negative",()=>{
 const cholera={id:"1",code:"IDSR-CHOLERA",status:"ACTIVE",icdPrefixes:["A00"],labelEn:"Cholera",labelFr:"Choléra"},measles={id:"2",code:"IDSR-MEASLES",status:"ACTIVE",icdPrefixes:["B05"],labelEn:"Measles",labelFr:"Rougeole"},
  own={id:"3",code:"OWN",status:"ACTIVE",labelEn:"Buruli ulcer",labelFr:"Ulcère de Buruli"},all=[cholera,measles,own];
 const of=(testCode,analyteCode,value,list=all)=>conditionForResult({testCode,analyteCode,value},list)?.id??null;
 assert.equal(of("STOOL_CULTURE","CULTURE","Vibrio cholerae O1 isolated"),"1");assert.equal(of("SELLES","CULTURE","Présence de Vibrio cholerae, pas de salmonelle"),"1");
 assert.equal(of("CHOLERA_RDT","RESULT","POSITIVE"),"1");assert.equal(of("ROUGEOLE_IGM","RESULT","Positif"),"2");assert.equal(of("PCR","RESULT","Ulcère de Buruli : positif"),"3");
 for(const v of ["Negative","NOT_DETECTED","No Vibrio cholerae isolated","Absence de Vibrio cholerae","Aucun germe",""])assert.equal(of("CHOLERA_RDT","RESULT",v),null,v);
 assert.equal(of("MEASLES_IGG","RESULT","Positive"),null,"an antibody of a vaccine is no case");assert.equal(of("MALARIA_RDT","RESULT","Positive"),null);assert.equal(of("CHOLERA_RDT","RESULT","12.5"),null);
 assert.equal(of("CHOLERA_RDT","RESULT","Positive",[{...cholera,status:"DRAFT"}]),null,"only an approved list counts");
 assert.equal(maySuggest({testCode:"X",analyteCode:"Y",value:"Positive"}),true);assert.equal(maySuggest({testCode:"X",analyteCode:"Y",value:"5"}),false);
 assert.equal(resultSource("AB-1"),"lab-result:ab-1");
});
test("the laboratory order and the consultation ask, and only a press of the button sends",()=>{
 const c=read("apps/web/components/consultation/ReportDisease.tsx");
 assert.match(read("apps/web/components/lab/drawn/LabFlow.tsx"),/<ReportDisease [^>]*results=\{naming\} promptOnly/);assert.match(read("apps/web/components/consultation/ConsultationOverview.tsx"),/<ReportDisease [^\n]*results=\{labOrders/);
 for(const m of c.matchAll(/void send\(/g))assert.match(c.slice(Math.max(0,m.index-120),m.index),/onClick|onSubmit/);
});
