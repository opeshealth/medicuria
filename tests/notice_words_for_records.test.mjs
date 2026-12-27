// 27 December 2026 (walk of the demo, doctor's and director's bell): a notice showed "m11:critical/<id>" and "activity-log:late", its words were squeezed
// into narrow columns because the styles of its parts were missing, and the laboratory's alerts were English only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import * as testNames from "../apps/web/lib/consultation/lab-test-names.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json")),ts=app("typescript");
const read=file=>readFileSync(path.join(root,"apps/web",file),"utf8");
function load(file,mocks={}){
 const module={exports:{}},out=ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(name=>mocks[name]??(name==="react"?app("react"):{}),module,module.exports);return module.exports;
}
const {noticeRecord,criticalFacts,criticalWords}=load("lib/app-shell/notice-record.ts",{"../dashboards/plain-code":{plainCode:v=>v==="POTASSIUM"?"Potassium":v},"../consultation/lab-test-names.mjs":testNames});
const {ownWords,noticeKind}=load("lib/app-shell/notice-words.ts",{"../facility-profile":{},"../facility-format":{}});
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
test("a critical alert shows the name of the hospital's test list, not the code of the test",()=>{
 const fact={patientId:P,test:"SYNTH-GLU"},names=testNames.testNameMap([{testCode:"SYNTH-GLU",display:"Blood glucose",status:"ACTIVE"}]);
 assert.equal(criticalWords(fact,"SPH-0000204","en",names),"Patient SPH-0000204 · Blood glucose");
 assert.equal(criticalWords(fact,"","en"),"SYNTH-GLU","a test that is not listed keeps its code");
 const src=read("lib/app-shell/notice-record.ts");assert.ok(src.includes("/api/lab/proxy/config/TEST"));assert.match(src,/criticalWords\(fact,patientNumber\(fact\.patientId\),lang,names\)/);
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
const java=file=>readFileSync(path.join(root,"services",file),"utf8"),J="operations-core/src/main/java/org/medicuria/operations/";
const HR="hr-payroll-core/src/main/java/org/medicuria/hr/DecisionNotices.java";
test("a notice in two languages is read in one, joined as now, with the old line break, or stored on one line without a mark",()=>{
 for(const [en,fr] of [
  ["Somebody asked for this. Open the page to read it and decide.","Quelqu’un a fait cette demande. Ouvrez la page pour la lire et décider."],
  ["Your request was refused. Open the page to read the reason.","Votre demande a été refusée. Ouvrez la page pour lire le motif."],
  ["Suspected transfusion reaction with bag U-1. See the patient now, then review it in Blood bank > Transfusion reactions.","Réaction transfusionnelle suspectée avec la poche U-1. Voir le patient maintenant, puis faire la revue dans Banque de sang > Réactions transfusionnelles."],
  ["Blood request BR-7 was refused. Reason: no O- bag / groupe épuisé.","La demande de sang BR-7 a été refusée. Motif : no O- bag / groupe épuisé."],
  ["The doctor cancelled blood request BR-7. Bags put back in stock: 2.","Le médecin a annulé la demande de sang BR-7. Poches remises en stock : 2."],
  ["Your request was refused: Discount, 5,000 FCFA. Note: ask / demander again","Votre demande a été refusée : Remise, 5 000 FCFA. Note : ask / demander again"]])
  for(const mark of [" / ","\n"," "]){assert.equal(ownWords(en+mark+fr,"en","system"),en);assert.equal(ownWords(en+mark+fr,"fr","system"),fr);}
});
test("a text that is not certainly a pair stays whole, and so does a colleague's message",()=>{
 for(const text of ["Suspected transfusion reaction with bag U-1. See the patient now, then review it in Blood bank > Transfusion reactions. Réaction transfusionnelle suspectée avec la poche U-2. Voir le patient maintenant, puis faire la revue dans Banque de sang > Réactions transfusionnelles.",
  "Potassium is 6.9. Le patient est en salle 4.","Your request was refused: Discount. Note: Votre demande a été refusée : x. Votre demande a été refusée : Remise."])
  for(const lang of ["en","fr"])assert.equal(ownWords(text,lang,"system"),text);
 const both="Somebody asked for this. Open the page to read it and decide. Quelqu’un a fait cette demande. Ouvrez la page pour la lire et décider.";
 assert.equal(ownWords(both,"en","staff-message"),both);
 const reason="Your request was refused / Votre demande a été refusée · Reason / Motif : no budget";
 assert.equal(ownWords(reason,"en","system"),"Your request was refused · Reason: no budget");
});
test("the services put no line break between the two languages, because a stored text keeps none",()=>{
 for(const file of [HR,J+"blood/BloodRequestStore.java",J+"blood/BloodStayEnd.java",J+"blood/BloodStore.java",J+"mortuary/MortuaryRegisterStore.java",J+"billing/AskerNotice.java"])
  assert.doesNotMatch(java(file),/\\n(?:[A-ZÀ-Ý]|")/,file);
 assert.ok(java(HR).includes('Somebody asked for this. Open the page to read it and decide."+OR+"Quelqu’un a fait cette demande.'));
});
test("an emergency arrival names its case in both languages, also when it is already stored",()=>{
 const en="An emergency patient has arrived (463AFCC6)",fr="Un patient en urgence est arrivé (463AFCC6)";
 for(const title of [en+" / "+fr,"An emergency patient has arrived / "+fr]){assert.equal(ownWords(title,"en","system"),en);assert.equal(ownWords(title,"fr","system"),fr);}
 // The follow-up of a call carries the title of the alert in brackets.
 const again="Call a doctor directly now. / Appelez directement un médecin maintenant. ("+en+" / "+fr+")";
 assert.equal(ownWords(again,"en","system"),"Call a doctor directly now. ("+en+")");assert.equal(ownWords(again,"fr","system"),"Appelez directement un médecin maintenant. ("+fr+")");
});
test("every kind a service sends has its words in both languages",()=>{
 assert.equal(noticeKind("M16_REFERRAL_ANSWER","en"),"Referral reminder");assert.equal(noticeKind("M16_REFERRAL_ANSWER","fr"),"Rappel d’orientation");
 for(const ref of ["M03_QUEUE_CALLED","M06_CRITICAL_OBSERVATION","M10_TASK_REMINDER","M10_TASK_NOT_DONE","M14_HANDOVER_REQUEST","M20_PAYER_CHASE","M40_BACKUP_FAILED","OHN_CERTIFICATE_EXPIRY","HAND_OFF_UNDELIVERED"])
  for(const lang of ["en","fr"])assert.notEqual(noticeKind(ref,lang),ref.replace(/[-_]+/g," "),ref);
});
test("the director reads the word Requisition of a purchase in French",()=>{
 const pieces=read("components/analytics/director/pieces.tsx"),page=read("components/analytics/director/Supplies.tsx");
 assert.ok(pieces.includes('.replace(/^Requisition: /,()=>tr("Requisition: ","Demande d’achat : "))'));
 assert.doesNotMatch(page,/String\((?:x|r|suOne)\.title\?\?(?!r\.sku)/);
});
test("every style the bell names exists, and no screen draws the reference itself",()=>{
 const bell=read("components/app-shell/NotificationBell.tsx"),css=read("components/app-shell/app-shell.module.css");
 for(const [,name] of bell.matchAll(/styles\.([A-Za-z]+)/g))assert.match(css,new RegExp("\\."+name+"\\b"),name);
 assert.doesNotMatch(bell,/>\{(item|selected)\.severity\}</);
 assert.doesNotMatch(read("components/dashboards/doctor/drawn/DoctorNotifications.tsx"),/pick\.reference\|\|/);
});
