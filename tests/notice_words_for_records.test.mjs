// 27 December 2026 (walk of the demo, doctor's and director's bell): a notice showed "m11:critical/<id>" and "activity-log:late", its words were squeezed
// into narrow columns because the styles of its parts were missing, and the laboratory's alerts were English only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json")),ts=app("typescript");
const read=file=>readFileSync(path.join(root,"apps/web",file),"utf8");
function load(file,mocks={}){
 const module={exports:{}},out=ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(name=>mocks[name]??(name==="react"?app("react"):{}),module,module.exports);return module.exports;
}
const {noticeRecord,criticalFacts,criticalWords}=load("lib/app-shell/notice-record.ts",{"../dashboards/plain-code":{plainCode:v=>v==="POTASSIUM"?"Potassium":v}});
const {ownWords}=load("lib/app-shell/notice-words.ts",{"../facility-profile":{},"../facility-format":{}});
const N="cc95c8e0-f612-43f7-b747-7287683f8072",P="11111111-1111-4111-8111-111111111111";

test("a reference for the machine is never shown; a number people use stays",()=>{
 for(const lang of ["en","fr"])for(const ref of ["m11:critical/"+N,"m11:order/"+N+"/returned","activity-log:late","m99:unknown/"+N]){
  const said=noticeRecord(ref,lang);assert.ok(!said.includes(N)&&!/m11:|m99:|activity-log/.test(said),said);}
 assert.match(noticeRecord("m11:critical/"+N,"en"),/see the patient and the test/);assert.match(noticeRecord("activity-log:late","fr"),/journal d’activité/);
 assert.equal(noticeRecord("RQ-2026-0012","en"),"RQ-2026-0012");assert.equal(noticeRecord(null,"en"),"");
});
test("a critical laboratory alert names the patient's number and the test, for a reader the laboratory answers",()=>{
 const facts=criticalFacts({notifications:[{notificationId:N.toUpperCase(),patientId:P,testCode:"POTASSIUM",value:"6.9"},{notificationId:"x"},null]});
 assert.deepEqual(Object.keys(facts),[N]);
 assert.equal(criticalWords(facts[N],"SPH-0000123","en"),"Patient SPH-0000123 · Potassium");assert.equal(criticalWords(facts[N],"","fr"),"Potassium");
 assert.deepEqual(criticalFacts({error:"forbidden"}),{});
});
test("the laboratory's alerts are read in French too, also those already stored",()=>{
 for(const title of ["Critical laboratory result, not yet validated","Critical laboratory result awaiting acknowledgement","Critical laboratory result escalated","Laboratory request returned to you","Laboratory sample rejected, a new sample is needed","Laboratory analyser fault: XN-1"]){
  assert.equal(ownWords(title,"en","M11"),title);assert.notEqual(ownWords(title,"fr","M11"),title);
  // The titles are the ones the service writes.
  assert.ok(readFileSync(path.join(root,"services/clinical-core/src/main/java/org/medicuria/laboratory/LabNotificationRelay.java"),"utf8").includes(title.replace("XN-1","")),title);}
 assert.equal(ownWords("Laboratory analyser fault: XN-1","fr","M11"),"Panne d’un automate du laboratoire : XN-1");
});
test("a referral reminder stored with the old French word is read with the right one",()=>{
 for(const word of ["Référence","Orientation"])assert.equal(ownWords("Referral waiting for an answer / "+word+" en attente de réponse","fr","M16"),"Orientation en attente de réponse");
});
test("every style the bell names exists, and no screen draws the reference itself",()=>{
 const bell=read("components/app-shell/NotificationBell.tsx"),css=read("components/app-shell/app-shell.module.css");
 for(const [,name] of bell.matchAll(/styles\.([A-Za-z]+)/g))assert.match(css,new RegExp("\\."+name+"\\b"),name);
 assert.doesNotMatch(bell,/>\{(item|selected)\.severity\}</);
 assert.doesNotMatch(read("components/dashboards/doctor/drawn/DoctorNotifications.tsx"),/pick\.reference\|\|/);
});
