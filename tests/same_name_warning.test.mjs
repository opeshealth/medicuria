// HAZ-24 (22 December 2026): two patients of the same list who share a name both carry a plain warning with the record number and the birth date or age,
// in the doctor's queue, the triage queue, the ward list, the laboratory lists and the pharmacy queue. One rule and one mark for all of them.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {rememberPatientNumbers} from "../apps/web/lib/registry/patient-number.mjs";
import {sameNames} from "../apps/web/lib/registry/same-name.ts";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const web=f=>readFileSync(path.join(root,"apps/web",f),"utf8");
const app=createRequire(path.join(root,"apps/web/package.json")),ts=app("typescript"),React=app("react"),{renderToStaticMarkup}=app("react-dom/server");
const file=path.join(root,"apps/web/components/dashboards/kit/Kit.tsx"),kit={exports:{}};
new Function("require","module","exports",ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>
 name==="next/link"?{__esModule:true,default:p=>React.createElement("a",p)}:name.endsWith(".css")?{__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})}:app(name),kit,kit.exports);
const id=n=>`${String(n).repeat(8)}-0000-4000-8000-000000000001`;
const people={[id(1)]:{name:"Synthetic Éric Nkolo",dob:"1980-03-12",age:46},[id(2)]:{name:"NKOLO Synthetic Eric",dob:null,age:9},[id(3)]:{name:"Synthetic Alone",age:30},[id(4)]:{name:null},[id(5)]:{name:null}};
const same=ids=>sameNames(ids,x=>people[x]);

test("both rows are marked, whatever the capitals, the accents or the order of the names",()=>{
 globalThis.window??={};rememberPatientNumbers({patientId:id(1),patientNumber:"SPH-0000123"});delete globalThis.window;
 const found=same([id(1),id(2),id(3)]);
 assert.deepEqual([...found.keys()],[id(1),id(2)]);
 assert.deepEqual(found.get(id(1)),{number:"SPH-0000123",dob:"1980-03-12",age:46});
});
test("one patient with two orders is not two patients, and names not read are not the same name",()=>{
 assert.equal(same([id(1),id(1)]).size,0);assert.equal(same([id(4),id(5),null,undefined]).size,0);
});
test("the warning says the record number and the birth date, or the age, or that neither is recorded",()=>{
 const show=(is,lang)=>renderToStaticMarkup(React.createElement(kit.exports.SameNameNote,{is,lang})).replace(/<svg.*?<\/svg>/g,"");
 assert.match(show({number:"11111111",dob:"1980-03-12",age:46},"en"),/Same name as another patient in this list.*No\. 11111111 · born 12 March 1980/);
 assert.match(show({number:"11111111",dob:"1980-03-12",age:46},"fr"),/Même nom qu’un autre patient de cette liste.*N° 11111111 · date de naissance : 12 mars 1980/);
 assert.match(show({number:"22222222",dob:null,age:9},"en"),/No\. 22222222 · 9 years/);assert.match(show({number:"22222222",dob:null,age:1},"fr"),/N° 22222222 · 1 an</);
 assert.match(show({number:"22222222",dob:null,age:40,ageEstimated:true},"en"),/40 years \(est\.\)</);assert.match(show({number:"22222222",dob:null,age:40,ageEstimated:true},"fr"),/40 ans \(estimé\)</);
 assert.equal(sameNames([id(1),id(2)],()=>({name:"Synthetic Same",age:40,ageEstimated:true})).get(id(1)).ageEstimated,true,"the estimate reaches the warning");
 assert.match(show({number:"22222222",dob:null,age:null},"en"),/birth date not recorded/);
 assert.equal(show(undefined,"en"),"");
});
test("every one of the lists uses it",()=>{
 for(const f of ["components/triage/ConsultationQueue.tsx","components/dashboards/doctor/drawn/DoctorPatientQueue.tsx","app/workforce/clinical/TriageQueueWorkspace.tsx","components/wards-maternity/WardScreens.tsx",
  "components/lab/drawn/LabFlow.tsx","components/pharmacy/drawn/PharmacyDrawnPages.tsx","components/dashboards/diagnostics/DiagnosticsDashboard.tsx"]){
  assert.match(web(f),/sameNames\(/,f);assert.match(web(f),/<SameNameNote is=/,f);
 }
 assert.match(web("components/shared-pickers/pickers.tsx"),/dob:birth/);
});
